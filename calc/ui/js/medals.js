// As medalhas no peito da build: para que conteúdo ela serve, o que falta e o que não é para ela, com o porquê.
// As regras ficam em medal-rules.js; aqui só se mede (em segundo plano) e se desenha.
import { h, fill, num, $ } from './dom.js';
import { t } from './i18n.js';
import { GAME_ART } from './site.js';
import { glyph } from './glyphs.js';
import { state, hooks, engineBuild, suggestedPart } from './state.js';
import { fetchIndex } from './engine.js';
import { showView } from './views.js';
import { FIELDS, GROUP_NAMES, bareSquire, bestGroup, judge } from './medal-rules.js';

const ART = 'art/ui/';
const STATE_NAMES = {
  yes: () => t('Serve'), near: () => t('Quase'), unknown: () => t('Falta medir'), no: () => t('Não indicado'),
};
const PROOF_MARKS = { ok: '✓', near: '~', bad: '✕', unknown: '?' };
const PROOF_NAMES = { ok: () => t('passa'), near: () => t('quase'), bad: () => t('não passa'), unknown: () => t('falta medir') };

let tables = null;
let last = { key: '', results: null };
let timer = 0;
let anchor = null; // a medalha a que o cartão está preso na tela
let pinned = null; // id da medalha com o cartão preso

function picture(content) {
  const letter = () => h('span', { class: 'medal-letter' }, glyph(content.id, content.name()));
  if (!GAME_ART) return letter();
  const img = h('img', { src: `${ART}${content.art}.webp`, alt: '', draggable: false });
  img.addEventListener('error', () => img.replaceWith(letter()), { once: true });
  return img;
}

/** O motivo que mais pesa: a primeira prova reprovada (ou a que falta), com o que fazer. */
function reason(r) {
  const order = ['bad', 'unknown', 'near'];
  const p = order.map((s) => r.proofs.find((x) => x.state === s)).find(Boolean);
  if (!p) return '';
  const more = r.proofs.filter((x) => x.state === 'bad').length - 1;
  return (p.state === 'unknown' ? p.text : `${p.name}: ${p.fix || p.text}`) + (more > 0 ? t` E mais ${more}: ${r.proofs.filter((x) => x.state === 'bad' && x !== p).map((x) => x.name).join(', ')}.` : '');
}

function cardBody(r) {
  const { content } = r;
  return [
    h('header', { class: 'mc-head' }, h('strong', {}, content.name()), h('span', {}, STATE_NAMES[r.state]())),
    h('p', { class: 'mc-asks' }, content.asks()),
    h('ul', { class: 'mc-proofs' }, r.proofs.map((p) => h('li', { class: `is-${p.state}` },
      h('b', { title: PROOF_NAMES[p.state](), 'aria-label': PROOF_NAMES[p.state]() }, PROOF_MARKS[p.state]),
      h('div', {}, h('strong', {}, p.name), ' ', p.text, p.fix && (p.state === 'near' || p.state === 'bad') ? h('small', {}, p.fix) : null)))),
    content.missing ? h('p', { class: 'mc-missing' }, content.missing()) : null,
    h('p', { class: 'mc-foot' }, t`Medido com monstros de nível ${content.area}.`),
  ];
}

function place(card, el) {
  const a = el.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  const x = Math.max(8, Math.min(innerWidth - box.width - 8, a.left + a.width / 2 - box.width / 2));
  const below = a.bottom + 10;
  const y = below + box.height < innerHeight - 8 ? below : Math.max(8, a.top - box.height - 10);
  card.style.left = `${x}px`;
  card.style.top = `${y}px`;
}

function show(r, el) {
  const card = $('medalCard');
  card.className = `medal-card st-${r.state}`;
  fill(card, cardBody(r));
  card.hidden = false;
  anchor = el;
  place(card, el);
}
function hide(force = false) {
  if (pinned && !force) return;
  pinned = null;
  $('medalCard').hidden = true;
  for (const b of document.querySelectorAll('[data-medal]')) b.setAttribute('aria-expanded', 'false');
}

/** Passar o mouse ou focar mostra; clicar prende (e serve ao toque). */
function handlers(r) {
  return {
    'aria-expanded': String(pinned === r.content.id), 'aria-controls': 'medalCard', dataset: { medal: r.content.id },
    onmouseenter: (e) => { if (!pinned) show(r, e.currentTarget); },
    onmouseleave: () => hide(),
    onfocus: (e) => { if (!pinned) show(r, e.currentTarget); },
    onblur: () => hide(),
    onclick: (e) => {
      const same = pinned === r.content.id;
      hide(true);
      if (same) return;
      show(r, e.currentTarget);
      pinned = r.content.id;
      e.currentTarget.setAttribute('aria-expanded', 'true');
    },
  };
}

const medal = (r) => h('button', { type: 'button', class: `medal st-${r.state}`, 'aria-label': `${r.content.name()}: ${STATE_NAMES[r.state]()}`, ...handlers(r) },
  h('span', { class: 'medal-art' }, picture(r.content)), h('span', { class: 'medal-name' }, r.content.name()));

const skillName = (group) => (state.skillsInfo && state.skillsInfo.player[group - 1] && state.skillsInfo.player[group - 1].name)
  || (state.build.skills[group - 1] && state.build.skills[group - 1].gems[0] && state.build.skills[group - 1].gems[0].name) || t`grupo ${group}`;

/** Qual skill foi medida; e, se outra da build bate mais, o botão para medir com ela. */
function measured(better) {
  const main = state.build.main.group;
  if (bareSquire(state.build)) {
    return h('p', { class: 'medals-skill' }, t('O Squire está sem arma: o dano dele não entrou na conta.'), ' ',
      h('button', { type: 'button', onclick: () => showView('gear') }, t('Equipar o Squire')));
  }
  if (!state.build.skills.length) return null;
  return h('p', { class: 'medals-skill' }, t`Dano medido: ${skillName(main)}.`,
    better ? [' ', t`${skillName(better.group)} rende mais: ${num(Math.round(better.dps))} de DPS contra ${num(Math.round(better.current))}.`, ' ',
      h('button', { type: 'button', onclick: () => { state.build.main = { group: better.group, part: suggestedPart(better.group - 1) }; hooks.redrawEditors(); hooks.changed(); } }, t`Usar como principal`)] : null);
}

const OPEN = 'calc-ui:medals-open';
let open = false;
try { open = localStorage.getItem(OPEN) === '1'; } catch { /* sem armazenamento: começa fechado */ }

/** Fechado: só os ícones. Aberto: nomes, motivos e como é medido. */
function toggle() {
  open = !open;
  try { localStorage.setItem(OPEN, open ? '1' : '0'); } catch { /* vale só até recarregar */ }
  hide(true);
  draw($('medals'), last.results, last.better);
  $('medalsToggle').focus();
}

function draw(root, results, better) {
  const good = results.filter((r) => r.state !== 'no');
  // "Ainda cedo" é só falta de nível: não vira uma lista de defeitos da build.
  const early = results.filter((r) => r.state === 'no' && r.proofs.some((p) => p.id === 'level' && p.state === 'bad'));
  const no = results.filter((r) => r.state === 'no' && !early.includes(r));
  const count = results.filter((r) => r.state === 'yes').length;
  root.classList.toggle('is-open', open);
  fill(root,
    h('header', { class: 'medals-head' },
      h('h3', {}, t('Para que esta build serve')),
      h('span', { class: 'medals-count' }, count === 1 ? t('1 medalha') : t`${count} medalhas`),
      h('button', { type: 'button', class: 'ghost', id: 'medalsToggle', 'aria-expanded': String(open), 'aria-controls': 'medals', onclick: toggle }, open ? t('Recolher') : t('Detalhes'))),
    open ? h('ul', { class: 'medals-key' }, ['yes', 'near', 'unknown'].map((s) => h('li', { class: `st-${s}` }, STATE_NAMES[s]()))) : null,
    open || better || bareSquire(state.build) ? measured(better) : null,
    good.length
      ? h('div', { class: 'medal-rows' }, Object.keys(GROUP_NAMES).map((g) => {
        const list = good.filter((r) => r.content.group === g);
        return list.length ? h('section', { class: 'medal-group' }, h('h4', {}, GROUP_NAMES[g]()), h('div', { class: 'medal-line' }, list.map(medal))) : null;
      }))
      : h('p', { class: 'hint' }, t('Nenhuma medalha ainda: veja abaixo o que falta para cada conteúdo.')),
    no.length ? h('section', { class: 'medal-no' },
      h('h4', {}, t('Não indicado')),
      open
        ? h('ul', {}, no.map((r) => h('li', {}, h('button', { type: 'button', class: 'medal-row', ...handlers(r) },
          h('span', { class: 'medal-art' }, picture(r.content)), h('span', {}, h('strong', {}, r.content.name()), h('small', {}, reason(r)))))))
        : h('div', { class: 'medal-line' }, no.map(medal))) : null,
    early.length && open ? h('p', { class: 'hint' }, t`Ainda cedo pelo nível do personagem: ${early.map((r) => r.content.name()).join(', ')}.`) : null,
    open ? h('details', { class: 'medal-how' }, h('summary', {}, t('Como é medido')),
      h('p', { class: 'hint' }, t('O motor recalcula a build contra o monstro de cada conteúdo, com a penalidade de resistência daquela etapa; o tipo de inimigo da Config não entra. O dano é o da skill principal marcada em Skills, mais o dos minions: outras skills que você usa não somam. Vida e dano dos monstros vêm dos dados do jogo; os limites de "serve" e "quase" são critério deste projeto, não regra do jogo.'))) : null);
}

/** Chamado a cada resultado novo. Mede com folga, para não atrasar quem está digitando. */
export function refresh(visible) {
  const root = $('medals');
  root.hidden = !visible;
  if (!visible) { hide(true); return; }
  const build = engineBuild();
  const key = JSON.stringify(build);
  if (key === last.key) return;
  clearTimeout(timer);
  root.classList.add('is-old');
  timer = setTimeout(async () => {
    try {
      tables = tables || await fetchIndex('monster');
      const engine = hooks.engine();
      if (!engine || key !== JSON.stringify(engineBuild())) return;
      const run = (config) => JSON.parse(engine.preview(JSON.stringify({ ...build, config: { ...build.config, ...config } }), FIELDS));
      last = { key, results: judge(build, run, tables), better: bestGroup(build, (b) => JSON.parse(engine.preview(JSON.stringify(b), 'CombinedDPS,TotalDPS,PackTotalDPS')), suggestedPart) };
      hide(true);
      draw(root, last.results, last.better);
    } catch (e) {
      fill(root, h('p', { class: 'hint' }, t`Medalhas não calculadas: ${e.message || e}`));
    }
    root.classList.remove('is-old');
  }, state.result && last.results ? 350 : 0);
}

export function wire() {
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(true); });
  document.addEventListener('click', (e) => { if (pinned && !e.target.closest('[data-medal], #medalCard')) hide(true); });
  addEventListener('scroll', () => { if (anchor && !$('medalCard').hidden) place($('medalCard'), anchor); }, { capture: true, passive: true });
}

