// Farm · Minha build: que conteúdo de farm a build de agora roda e o que a segura em cada um.
// Os limites são os das medalhas (js/medal-rules.js); o mapa mecânica -> medalhas e as contas ficam em fits-rules.js.
import { h, fill, num } from '../../js/dom.js';
import { state, hooks, engineBuild, describe } from '../../js/state.js';
import { fetchIndex } from '../../js/engine.js';
import { showView } from '../../js/views.js';
import { FIELDS } from '../../js/medal-rules.js';
import { GAME_ART } from '../../js/site.js';
import { HERE, load, style, translator } from './common.js';
import { TIERS, ORDER, measure, lines, blocker, told, hasMain } from './fits-rules.js';

style('fits.css');
const t = await translator('fits');
const game = await translator('strategies'); // os nomes das mecânicas já estão traduzidos lá

const VERDICT = { yes: t('Roda bem'), near: t('Roda com risco'), no: t('Ainda não'), unknown: t('Não dá para dizer') };
const MARK = { ok: '✓', near: '~', bad: '✕', unknown: '?' };
const SAID = { ok: t('passa'), near: t('quase'), bad: t('não passa'), unknown: t('sem número') };
const MARK_OF = { yes: 'ok', near: 'near', no: 'bad', unknown: 'unknown' };

const json = (file) => fetch(new URL(file, HERE)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
let mechanics = null, icons = {}, host = null, timer = 0;
let last = { key: '', medals: null };
const opened = new Set();

const nameOf = (m) => game(m.name);
const start = (strategy) => dispatchEvent(new CustomEvent('farm:open', { detail: { part: 'session', strategy } }));

function figure(m) {
  if (!GAME_ART) return null;
  const letter = () => h('span', { class: 'ft-icon ft-letter', 'aria-hidden': 'true' }, nameOf(m)[0]);
  if (!icons[m.icon]) return letter();
  return h('img', { class: 'ft-icon', src: new URL(`art/${icons[m.icon]}`, HERE).href, alt: '', loading: 'lazy', onerror: (e) => e.target.replaceWith(letter()) });
}

const said = (p) => (p.missing.length ? t('O motor não calculou: {0}. Isso não quer dizer zero.', p.missing.join(', ')) : p.text);
const sessions = (n) => (n === 1 ? t('uma sessão: amostra') : t('{0} sessões', n));
const rate = (b) => h('span', { class: 'ft-rate' }, h('b', {}, `${num(b.median)} ${b.coin}/h`), h('small', {}, `${t('mediana')} · ${sessions(b.n)}${b.league ? ` · ${b.league}` : ''}`));

const target = (p) => t('Alvo: medalha {0}, monstros de nível {1}.', p.content.name(), p.content.area);
const proofLine = (p, single) => h('li', { class: `ft-is-${p.state}` },
  h('b', { class: 'ft-mark', 'aria-hidden': 'true' }, MARK[p.state]),
  h('div', {}, h('span', { class: 'sr-only' }, `${SAID[p.state]}: `), h('strong', {}, p.name), ' ', said(p), single ? null : h('small', {}, target(p))));

/** O que a calculadora não modela. Nunca conta como prova passada. */
function untested(row) {
  const notes = [...new Set(row.result.proofs.map((p) => p.content))].map((c) => c.missing?.());
  return [...new Set([...notes, t('Velocidade de limpeza, área coberta na tela e sobrevivência na prática.'),
    last.minions && t('Se os minions sobrevivem e acompanham você.')].filter(Boolean))];
}

function details(row) {
  const r = row.result;
  const single = r?.medals.length === 1;
  return h('div', { class: 'ft-more' },
    single && h('p', { class: 'ft-note' }, target(r.proofs[0])),
    r?.proofs.length > 0 && h('ul', { class: 'ft-proofs' }, r.proofs.map((p) => proofLine(p, single))),
    r && h('p', { class: 'ft-test' }, h('strong', {}, t('Teste no jogo')), ' ', untested(row).join(' ')),
    h('ul', { class: 'ft-start' }, row.items.map((x) => {
      const names = [...new Set([x.best?.strategy, ...x.strategies.map((s) => s.name)].filter(Boolean))];
      return (names.length ? names : [nameOf(x.mechanic)]).map((name) => h('li', {}, h('span', {}, name),
        h('button', { type: 'button', 'aria-label': t('Começar sessão: {0}', name), onclick: () => start(name) }, t('Começar sessão'))));
    })));
}

function reason(row, common) {
  const r = row.result;
  if (!r) return h('span', { class: 'ft-why' }, game(row.items[0].mechanic.entry));
  if (!r.proofs.length) return h('span', { class: 'ft-why' }, t('Mecânica ainda sem levantamento na 1.0: não há com o que comparar a build.'));
  const { why, next, rest, shared } = told(r, common);
  const fix = next && !next.missing.length && next.fix;
  return h('span', { class: 'ft-why' },
    shared ? h('small', {}, next ? t('Fora {0}, ainda falta:', common.proof.name) : t('Fora {0}, os números passam:', common.proof.name)) : null,
    why.map((p) => h('span', {}, h('strong', {}, `${p.name}: `), said(p))),
    fix ? h('span', { class: 'ft-fix' }, h('strong', {}, shared ? t('Melhore depois: ') : t('Melhore primeiro: ')), fix) : null,
    rest.length > 0 && h('small', {}, t('Também pesa: {0}.', rest.map((p) => p.name).join(', '))));
}

function item(row, common) {
  const { best, strategies } = row.items[0];
  return h('li', {}, h('details', { open: opened.has(row.id), dataset: { id: row.id }, ontoggle: (e) => {
    const box = e.currentTarget;
    if (box.open) opened.add(row.id); else opened.delete(row.id);
    if (box.open && !box.querySelector('.ft-more')) box.append(details(row));
  } },
  h('summary', {},
    figure(row.items[0].mechanic),
    h('span', { class: 'ft-name' }, h('strong', {}, row.items.map((x) => nameOf(x.mechanic)).join(' · ')),
      row.items.length > 1 && h('small', {}, t('as mesmas provas para as {0}', row.items.length)),
      best && rate(best),
      strategies.length > 0 && h('small', { class: 'ft-own' }, strategies.length === 1 ? t('1 estratégia sua') : t('{0} estratégias suas', strategies.length))),
    reason(row, common)),
  opened.has(row.id) ? details(row) : null));
}

function section(id, title, rows, note) {
  if (!rows.length) return null;
  const common = blocker(rows);
  return h('section', { class: `ft-group ft-is-${MARK_OF[id] || 'free'}` },
  h('h3', {}, MARK_OF[id] ? h('span', { class: 'ft-mark', 'aria-hidden': 'true' }, MARK[MARK_OF[id]]) : null, title),
    note ? h('p', { class: 'ft-note' }, note) : null,
    common ? h('p', { class: 'ft-common' }, h('strong', {}, t('O que segura {0} de {1} linhas: {2}.', common.n, rows.length, common.proof.name)), ' ', said(common.proof),
      common.proof.fix && !common.proof.missing.length ? h('span', { class: 'ft-fix' }, h('strong', {}, t('Melhore primeiro: ')), common.proof.fix) : null) : null,
    h('ul', { class: 'ft-list' }, rows.map((row) => item(row, common))));
}

function draw() {
  if (!host) return;
  const rows = lines(mechanics, last.medals, load('strategies', []), load('sessions', []), nameOf);
  const focused = host.contains(document.activeElement) ? document.activeElement.closest('details')?.dataset.id : null;
  fill(host,
    h('header', { class: 'ft-head' },
      h('h2', {}, t('O que a sua build roda')),
      h('p', {}, `${describe(state.build)}. `, last.minions ? t('O dano conta a skill principal e os minions ({0}).', last.minions) : t('O dano é o da skill principal marcada em Skills.')),
      h('ul', { class: 'ft-tiers', 'aria-label': t('Mapas') }, TIERS.map((id) => last.medals.get(id)).map((m) => h('li', { class: `ft-is-${MARK_OF[m.state]}` },
        h('b', { class: 'ft-mark', 'aria-hidden': 'true' }, MARK[MARK_OF[m.state]]), h('span', {}, m.content.name(), h('small', {}, VERDICT[m.state]))))),
      h('p', { class: 'ft-note' }, t('Os números são do motor e os alvos são os das medalhas, critério deste projeto. Quais provas cada mecânica pede é leitura nossa, não dado do jogo. O que vem de mapa é medido em T11 a T15, e Corrupted em T16.')),
      h('p', { class: 'ft-note' }, t('"Roda bem" quer dizer que os números passam. Limpeza de tela e sobrevivência na prática são teste no jogo.'))),
    ORDER.map((s) => section(s, VERDICT[s], rows.filter((r) => r.result?.state === s))),
    section('free', t('Não dependem da build'), rows.filter((r) => !r.result), t('Comércio e craft: nenhuma prova da build se aplica.')));
  if (focused) host.querySelector(`details[data-id="${CSS.escape(focused)}"] summary`)?.focus({ preventScroll: true });
}

const message = (...children) => fill(host, h('div', { class: 'ft-empty' }, children));

/** Mede só quando a build mudou; `force` redesenha mesmo assim (as sessões podem ter mudado). */
async function update(force) {
  const at = host;
  if (!hasMain(state.build)) {
    last = { key: '', medals: null };
    message(h('h2', {}, t('Falta a skill principal')), h('p', {}, t('Sem ela não há dano para comparar com o conteúdo. Monte a build ou importe do Path of Building.')),
      h('button', { type: 'button', class: 'primary', onclick: () => showView('calc') }, t('Montar a build')));
    return;
  }
  const engine = hooks.engine();
  if (!engine) { message(h('p', { role: 'status' }, t('Calculando a build…'))); return; } // refresh() volta aqui depois do cálculo
  const build = engineBuild();
  const key = JSON.stringify(build);
  if (key === last.key && last.medals) { if (force) draw(); return; }
  try {
    const [tables] = await Promise.all([fetchIndex('monster'), mechanics || Promise.all([json('data/mechanics.json'), GAME_ART ? json('art/index.json') : null]).then(([d, art]) => {
      if (!d?.mechanics) throw new Error('mechanics.json');
      mechanics = d.mechanics; icons = art || {};
    })]);
    if (at !== host || key !== JSON.stringify(engineBuild())) return; // mudou enquanto baixava: outro cálculo vem aí
    const names = new Set();
    const run = (config) => {
      const r = JSON.parse(hooks.engine().preview(JSON.stringify({ ...build, config: { ...build.config, ...config } }), FIELDS));
      for (const m of r.minions) names.add(m.name);
      return r;
    };
    const medals = measure(build, run, tables);
    last = { key, medals, minions: [...names].filter(Boolean).join(', ') };
    draw();
  } catch (e) {
    last = { key: '', medals: null };
    message(h('p', { role: 'alert' }, t('Não deu para medir a build: {0}', e.message || e)));
  }
  host.classList.remove('is-old');
}

export default {
  id: 'fits', label: 'Minha build',
  show(el) { host = el; el.classList.add('ft-root'); clearTimeout(timer); el.classList.remove('is-old'); return update(true); },
  /** Depois de cada cálculo: espera quem está digitando parar. */
  refresh() {
    if (!host) return;
    clearTimeout(timer);
    if (last.medals && JSON.stringify(engineBuild()) === last.key) { host.classList.remove('is-old'); return; }
    host.classList.add('is-old');
    timer = setTimeout(async () => { await update(false); host.classList.remove('is-old'); }, last.medals ? 350 : 0);
  },
  receive() {},
};
