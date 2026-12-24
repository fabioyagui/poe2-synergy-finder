// Vista "Gabarito": o relatório de oracle/parity.py --json, caso a caso, PoB contra motor.
import { t } from './i18n.js';
import { h, num, signed, pct } from './dom.js';
import { label } from './groups.js';
import { fetchReport, hasReport } from './engine.js';

const STATES = ['ok', 'difere', 'falta', t('sem gabarito')];
const ui = { state: 'todos', text: '' };
let report = null;

const stateClass = (s) => `st st-${s.replace(/\s+/g, '-')}`;

function caseStates(c) {
  const count = Object.fromEntries(STATES.map((s) => [s, 0]));
  for (const f of c.campos || []) count[f.estado] = (count[f.estado] || 0) + 1;
  return count;
}

function fieldRow(f) {
  const ref = f.pob ?? f.esperado ?? null;
  const both = typeof ref === 'number' && typeof f.motor === 'number';
  return h('tr', { class: f.estado === 'ok' ? '' : 'row-off' },
    h('th', { scope: 'row', title: f.campo }, label(f.campo)),
    h('td', { class: 'n' }, num(ref, true)),
    h('td', { class: 'n' }, f.motor == null ? h('span', { class: 'muted' }, t('não escreve')) : num(f.motor, true)),
    h('td', { class: 'n' }, both && f.motor !== ref ? `${signed(f.motor - ref, true)} ${pct(f.motor, ref) && `(${pct(f.motor, ref)})`}` : ''),
    h('td', {}, h('span', { class: stateClass(f.estado) }, f.estado)),
    h('td', { class: 'muted' }, f.fonte || ''),
  );
}

function caseTable(c) {
  return h('table', { class: 'grid-table' },
    h('thead', {}, h('tr', {},
      h('th', { scope: 'col' }, t('Campo')), h('th', { scope: 'col', class: 'n' }, t('Gabarito')),
      h('th', { scope: 'col', class: 'n' }, t('Motor')), h('th', { scope: 'col', class: 'n' }, t('Diferença')),
      h('th', { scope: 'col' }, t('Estado')), h('th', { scope: 'col' }, t('Fonte')))),
    h('tbody', {}, (c.campos || []).map(fieldRow)),
  );
}

function caseBlock(c) {
  const count = caseStates(c);
  const off = STATES.filter((s) => s !== 'ok' && count[s]);
  const unmodelled = c.sem_modelo || [];
  // Dezenas de milhares de linhas no relatório inteiro: a tabela de um caso só é montada quando ele abre.
  const body = h('div', { class: 'table-wrap' });
  const fill = () => { if (!body.firstChild) body.append(caseTable(c)); };
  if (off.length) fill();
  return h('details', { class: 'case', open: off.length > 0, ontoggle: (e) => { if (e.target.open) fill(); } },
    h('summary', {},
      h('span', { class: 'case-name' }, c.caso),
      h('span', { class: 'case-counts' },
        STATES.filter((s) => count[s]).map((s) => h('span', { class: stateClass(s) }, `${count[s]} ${s}`)),
        unmodelled.length ? h('span', { class: 'st st-warn' }, t`${unmodelled.length} não modelado`) : null,
        c.micros != null ? h('span', { class: 'muted' }, `${num(c.micros)} µs`) : null,
      ),
    ),
    c.nota ? h('p', { class: 'hint' }, c.nota) : null,
    c.erro ? h('p', { class: 'error-text' }, c.erro) : null,
    body,
    unmodelled.length
      ? h('ul', { class: 'plain' }, unmodelled.map((u) => h('li', {}, typeof u === 'string' ? u : `${u.source}: ${u.what}`)))
      : null,
  );
}

function draw(root) {
  root.replaceChildren();
  root.append(h('h2', { class: 'eyebrow' }, t('Gabarito')));
  if (!report) {
    root.append(h('div', { class: 'empty' },
      h('p', {}, t('Nenhum relatório do gabarito nesta cópia da página.')),
      h('p', { class: 'hint' }, t('Gere e copie: '), h('code', {}, 'python calc/oracle/parity.py --json'), t(' e depois '),
        h('code', {}, 'calc/ui/build.ps1 -DataOnly'), '.')));
    return;
  }
  const totals = report.totais || {};
  root.append(
    h('p', { class: 'lead' }, t('Cada caso é uma build montada no '), h('strong', {}, report.pob || 'PoB'),
      t(' e no motor, comparada campo a campo. Onde o PoB não modela, o gabarito é o valor esperado do caso, com a fonte.')),
    h('div', { class: 'totals' },
      STATES.map((s) => h('button', {
        type: 'button', class: `total ${ui.state === s ? 'on' : ''}`, 'aria-pressed': String(ui.state === s),
        onclick: () => { ui.state = ui.state === s ? 'todos' : s; draw(root); },
      }, h('strong', { class: stateClass(s) }, num(totals[s] ?? 0)), h('span', {}, s))),
      h('label', { class: 'filter' },
        h('span', { class: 'sr-only' }, t('Filtrar casos')),
        h('input', {
          type: 'search', placeholder: t('Filtrar casos ou campos'), value: ui.text,
          oninput: (e) => { ui.text = e.target.value; drawCases(root); },
        })),
    ),
    h('div', { id: 'caseList' }),
  );
  drawCases(root);
}

function drawCases(root) {
  const list = root.querySelector('#caseList');
  const text = ui.text.trim().toLowerCase();
  const cases = (report.casos || []).filter((c) => {
    if (ui.state !== 'todos' && !caseStates(c)[ui.state]) return false;
    if (!text) return true;
    return c.caso.toLowerCase().includes(text) || (c.campos || []).some((f) => f.campo.toLowerCase().includes(text));
  });
  list.replaceChildren(
    h('p', { class: 'hint' }, t`${cases.length} de ${(report.casos || []).length} casos`
      + (ui.state !== 'todos' ? t` com algum campo em "${ui.state}"` : '') + t('. Casos com diferença abrem sozinhos.')),
    ...cases.map(caseBlock),
  );
}

export async function showGabarito(root) {
  if (!report && hasReport()) {
    root.replaceChildren(h('p', { class: 'hint' }, t('Lendo o relatório…')));
    try {
      report = await fetchReport();
    } catch (e) {
      root.replaceChildren(h('div', { class: 'banner banner-error' }, t`Não consegui ler o relatório: ${e.message}`));
      return;
    }
  }
  draw(root);
}
