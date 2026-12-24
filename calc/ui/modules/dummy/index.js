// Aba Dummy: módulo opcional. Para tirar da página, apague esta pasta (ui/modules/dummy) e o nome dela em `MODULES`, em
// js/main.js. Nada fora daqui depende dele: lê o resultado do motor, tem estilo e tradução próprios e não muda a build.
import { h, fill, num, pct } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { state, hooks, engineBuild } from '../../js/state.js';
import { minionArt } from '../../js/skills.js';
import { attacker, Fight, TYPES } from './sim.js';

const HERE = new URL('.', import.meta.url);
document.head.append(h('link', { rel: 'stylesheet', href: new URL('dummy.css', HERE).href }));
let dict = {};
if (lang !== 'pt') dict = await fetch(new URL(`${lang}.json`, HERE)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const t = (s) => dict[s] || s;

const TARGETS = [['', 'Como na Config'], ['None', 'Monstro normal'], ['Boss', 'Boss'], ['Pinnacle', 'Pinnacle Boss'], ['Uber', 'Uber Pinnacle Boss']];
const SPEEDS = [1, 2, 5, 10];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const ui = { target: '', off: new Set(), speed: 1, life: 0, running: false };
let root = null;
let el = {};
let attackers = [];
let fight = null;
let floats = [];
let points = [];     // DPS por meio segundo, para o gráfico
let windowDamage = 0;
let last = 0;
let frame = 0;
let shake = 0;
let lanes = 0;
let lifeTable = null;
let enemyLevel = 0;
let problem = '';

const outputOf = (x) => (x ? x.output || x : {});
const short = (v) => (v >= 1e6 ? `${num(v / 1e6)}M` : v >= 1e4 ? `${num(Math.round(v / 100) / 10)}k` : num(Math.round(v * 10) / 10));

// ---------- quem bate ----------

function measure() {
  problem = '';
  let result = state.result;
  enemyLevel = result?.enemy?.level || state.build.level;
  if (result && ui.target) {
    try {
      const build = JSON.parse(JSON.stringify(engineBuild()));
      build.config = { ...build.config, enemyIsBoss: ui.target };
      result = JSON.parse(hooks.engine().preview(JSON.stringify(build), ''));
    } catch (e) { problem = String(e?.message || e); result = null; }
  }
  const names = state.result?.minions || [];
  const list = result ? [attacker('player', t('Você'), outputOf(result.output ? result : result.player))] : [];
  (result?.minions || []).forEach((m, i) => list.push(attacker(`minion:${i}`, m.name || names[i]?.name || `Minion ${i + 1}`, outputOf(m))));
  attackers = list.filter(Boolean);
  restart();
  drawControls();
}

function restart() {
  fight = new Fight(attackers.filter((a) => !ui.off.has(a.id)), { life: ui.life > 0 ? ui.life : Infinity });
  floats = []; points = []; windowDamage = 0; shake = 0;
  drawReadings();
  paint();
}

// ---------- o tempo ----------

function run(on) {
  ui.running = on && fight.units.length > 0;
  el.play.textContent = ui.running ? t('Pausar') : t('Atacar');
  cancelAnimationFrame(frame);
  last = performance.now();
  if (ui.running || floats.length) frame = requestAnimationFrame(tick);
}

function tick(now) {
  if (!root || root.hidden) { run(false); return; }
  const real = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (ui.running) advance(real * ui.speed);
  // Com o tempo acelerado os números somem mais depressa, senão a tela enche.
  for (const f of floats) f.age += real * Math.sqrt(ui.speed);
  floats = floats.filter((f) => f.age < f.life);
  shake = Math.max(0, shake - real * 5);
  paint();
  if (ui.running || floats.length || shake) frame = requestAnimationFrame(tick);
}

function advance(dt) {
  const before = fight.damage;
  const events = fight.step(dt);
  windowDamage += fight.damage - before;
  const slot = Math.floor(fight.time * 2);
  if (slot > points.length) { points.push(windowDamage * 2 / (slot - points.length)); while (points.length < slot) points.push(points[points.length - 1]); windowDamage = 0; }
  show(events);
  drawReadings();
}

function show(events) {
  for (const e of events.slice(-14)) {
    // Faixas alternadas: as duas mãos batem no mesmo instante e os números não podem cair um sobre o outro.
    lanes = (lanes + 1) % 5;
    const lane = [-85, 85, -165, 165, 0][lanes] + (Math.random() - 0.5) * 24;
    if (e.death) { floats = floats.filter((f) => f.kind !== 'death'); floats.push({ text: t('Morto'), kind: 'death', x: 0, age: 0, life: 1.3 }); continue; }
    if (e.miss) { floats.push({ text: t('Errou'), kind: 'miss', x: lane, age: 0, life: 0.9 }); continue; }
    const main = e.parts.reduce((a, b) => (b.amount > a.amount ? b : a));
    floats.push({ text: short(e.total), kind: main.type, crit: e.crit, x: lane, age: 0, life: e.crit ? 1.5 : 1.15 });
    if (!calm.matches) shake = Math.min(1, shake + (e.crit ? 0.9 : 0.5));
  }
  if (floats.length > 60) floats = floats.slice(-60);
}

function oneHit() {
  if (!fight.units.length) return;
  run(false);
  // Avança até o próximo golpe de quem estiver marcado.
  const next = Math.min(...fight.units.map((u) => u.next));
  if (Number.isFinite(next)) advance(Math.max(0, next - fight.time) + 1e-6); else advance(1);
  run(false);
}

// ---------- o palco ----------

const colour = (name) => getComputedStyle(root).getPropertyValue(name).trim();

function paint() {
  if (!el.canvas) return;
  const box = el.stage.getBoundingClientRect();
  const ratio = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(box.width * ratio); const hh = Math.round(box.height * ratio);
  if (el.canvas.width !== w || el.canvas.height !== hh) { el.canvas.width = w; el.canvas.height = hh; }
  const c = el.canvas.getContext('2d');
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, box.width, box.height);
  c.textAlign = 'center';
  const paints = { Physical: '#e8dcc4', Fire: colour('--fire'), Cold: colour('--cold'), Lightning: colour('--lightning'), Chaos: colour('--chaos'), miss: '#8f8571', death: colour('--gold-hi') };
  const serif = colour('--serif');
  for (const f of floats) {
    const p = f.age / f.life;
    const size = f.kind === 'death' ? 46 : f.crit ? 42 : f.kind === 'miss' ? 20 : 29;
    const pop = f.crit && !calm.matches ? 1 + Math.max(0, 0.18 - f.age) * 2.2 : 1;
    c.globalAlpha = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
    c.font = `${size * pop}px ${serif}`;
    const x = Math.max(60, Math.min(box.width - 60, box.width / 2 + f.x * Math.min(1, box.width / 520)));
    const y = box.height * 0.42 - (calm.matches ? 20 : f.age * 95);
    c.lineWidth = 5; c.lineJoin = 'round'; c.strokeStyle = 'rgb(0 0 0 / 85%)';
    c.strokeText(f.text, x, y);
    c.fillStyle = paints[f.kind];
    c.fillText(f.text, x, y);
  }
  c.globalAlpha = 1;
  el.body.style.transform = shake ? `rotate(${(Math.sin(performance.now() / 32) * shake * 3.2).toFixed(2)}deg)` : '';
}

const DUMMY = `<svg viewBox="0 0 240 330" aria-hidden="true">
<defs><linearGradient id="dmWood" x1="0" x2="1"><stop offset="0" stop-color="#2a1c10"/><stop offset=".45" stop-color="#6b4a2a"/><stop offset="1" stop-color="#21150b"/></linearGradient>
<radialGradient id="dmSack" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#b8955e"/><stop offset=".55" stop-color="#7a5b34"/><stop offset="1" stop-color="#33230f"/></radialGradient>
<linearGradient id="dmIron" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b8779"/><stop offset=".5" stop-color="#45423b"/><stop offset="1" stop-color="#1a1916"/></linearGradient></defs>
<path d="M110 176h20v142h-20z" fill="url(#dmWood)"/><path d="M58 322l54-42h16l54 42h-26l-36-26-36 26z" fill="url(#dmWood)" stroke="#120b05"/>
<path d="M18 112l204-9 2 17-205 11z" fill="url(#dmWood)" stroke="#120b05"/>
<path d="M30 106c-10 9-10 22 2 30l24-4 0-29zM210 99c11 8 12 21 1 30l-25 2 0-29z" fill="url(#dmSack)" stroke="#1d1207"/>
<path d="M76 96c10-13 78-15 90 0 9 24 8 66-7 96-17 13-59 13-76 0-15-30-17-70-7-96z" fill="url(#dmSack)" stroke="#1d1207" stroke-width="2"/>
<path d="M80 100c20 12 60 12 82 0l-4 58c-22 14-52 14-74 0z" fill="url(#dmIron)" stroke="#0f0e0c" stroke-width="2"/><path d="M121 109v58" stroke="#17150f" stroke-width="3"/>
<g fill="#a39c86"><circle cx="90" cy="112" r="2.6"/><circle cx="152" cy="112" r="2.6"/><circle cx="92" cy="151" r="2.6"/><circle cx="150" cy="151" r="2.6"/></g>
<path d="M82 180c22 11 56 11 78 0l-2 9c-20 11-54 11-74 0z" fill="#3b2513"/>
<path d="M92 50c0-24 14-38 30-38s30 14 29 38c0 20-11 35-29 35S92 70 92 50z" fill="url(#dmSack)" stroke="#1d1207" stroke-width="2"/>
<path d="M88 46c0-26 15-40 34-40s34 15 33 40l-13-6-4 30-10-9-6-20-6 20-10 9-4-30z" fill="url(#dmIron)" stroke="#0f0e0c" stroke-width="2"/>
<path d="M99 86c14 6 32 6 46 0" stroke="#d1b27a" stroke-width="4" fill="none"/>
<g stroke="#c9a463" stroke-width="2" fill="none" opacity=".75"><path d="M22 134l-7 12M31 138l-3 12M216 130l7 11M206 132l3 12M88 196l-5 12M150 196l6 11"/></g></svg>`;

// ---------- controles e leituras ----------

async function normalLife() {
  if (!lifeTable) {
    const version = state.result?.data_version || '1.0';
    lifeTable = (await fetch(`data/${version}/monster.json`).then((r) => r.json())).tables.life;
  }
  return Math.round(lifeTable[Math.max(1, Math.min(lifeTable.length, enemyLevel)) - 1]);
}

function art(a) {
  const found = a.id === 'player' ? null : minionArt(a.name, '');
  return h('span', { class: 'dm-face', 'aria-hidden': 'true' }, found ? h('img', { src: found.file, alt: '', loading: 'lazy' }) : a.name[0]);
}

function drawControls() {
  if (!root) return;
  fill(el.who, attackers.length
    ? attackers.map((a) => h('label', { class: 'dm-who' },
      h('input', { type: 'checkbox', checked: !ui.off.has(a.id), onchange: (e) => { if (e.target.checked) ui.off.delete(a.id); else ui.off.add(a.id); const go = ui.running; restart(); run(go); } }),
      art(a),
      h('span', {}, h('b', {}, a.count > 1 ? `${a.name} ×${a.count}` : a.name), h('small', {}, `${short(a.combined * a.count)} DPS · ${num(a.speed)}/s`))))
    : h('p', { class: 'hint' }, problem || t('O motor não calculou dano para esta build. Escolha uma skill de ataque ou um companion na Calculadora.')));
  for (const b of el.targets.children) b.setAttribute('aria-pressed', String(b.dataset.target === ui.target));
  for (const b of el.speeds.children) b.setAttribute('aria-checked', String(Number(b.dataset.speed) === ui.speed));
  for (const b of [el.play, el.one]) b.disabled = !attackers.length;
  el.level.textContent = `${t('Nível do alvo')}: ${enemyLevel}`;
}

const typeName = (x) => h('span', { class: `dm-type dm-${x.toLowerCase()}` }, x);

function bars(entries, total, name) {
  return entries.sort((a, b) => b[1] - a[1]).map(([k, v]) => h('div', { class: 'dm-bar' },
    h('span', {}, name(k)), h('span', { class: 'dm-track' }, h('i', { class: TYPES.includes(k) ? `dm-${k.toLowerCase()}` : '', style: `width:${(v / total) * 100}%` })), h('b', {}, `${num(Math.round((v / total) * 1000) / 10)}%`)));
}

function drawReadings() {
  if (!root) return;
  const f = fight;
  const expected = f.units.length ? [...new Set(f.units.map((u) => u.a))].reduce((s, a) => s + a.combined * a.count, 0) : 0;
  const kills = f.killTimes;
  const mean = kills.length ? kills.reduce((a, b) => a + b, 0) / kills.length : 0;
  el.dps.textContent = f.time ? short(f.dps) : '—';
  el.expected.textContent = expected ? `${t('Motor')}: ${short(expected)}${f.time > 3 ? ` (${pct(f.dps, expected)})` : ''}` : '';
  const row = (k, v) => [h('dt', {}, k), h('dd', {}, v)];
  fill(el.facts,
    row(t('Tempo'), `${num(Math.round(f.time * 10) / 10)} s`), row(t('Dano total'), short(f.damage)), row(t('Golpes'), num(f.hits)),
    row(t('Críticos'), f.hits ? `${num(f.crits)} (${num(Math.round((f.crits / f.hits) * 1000) / 10)}%)` : '—'),
    f.misses ? row(t('Erros'), num(f.misses)) : null,
    ui.life > 0 ? [row(t('Mortes'), num(f.deaths)), row(t('Tempo para matar'), kills.length ? `${num(mean)} s` : '—')] : null);
  fill(el.best, f.best ? [h('b', {}, short(f.best.total)), h('span', {}, `${f.best.name}${f.best.crit ? ` · ${t('crítico')}` : ''}`),
    h('ul', {}, f.best.parts.map((p) => h('li', {}, typeName(p.type), ' ', short(p.amount))))] : h('p', { class: 'hint' }, t('Nenhum golpe ainda.')));
  fill(el.types, f.damage ? bars([...f.byType], f.damage, typeName) : null);
  fill(el.sources, f.damage ? bars([...f.bySource], f.damage, (k) => k.replace('|', ' · ')) : null);
  const life = ui.life > 0 ? Math.max(0, f.left / f.life) : 1;
  el.life.style.width = `${life * 100}%`;
  el.lifeText.textContent = ui.life > 0 ? `${num(Math.max(0, Math.round(f.left)))} / ${num(f.life)}` : t('Vida infinita');
  const shown = points.slice(-120);
  const top = Math.max(expected * 1.2, ...shown, 1);
  const y = (v) => (58 - (v / top) * 54).toFixed(1);
  el.line.setAttribute('points', shown.map((v, i) => `${(i * (300 / 119)).toFixed(1)},${y(v)}`).join(' '));
  el.mean.setAttribute('d', expected ? `M0 ${y(expected)}H300` : '');
}

function build(host) {
  root = host;
  const setLife = (v) => { ui.life = Math.max(0, Number(v) || 0); el.lifeInput.value = ui.life || ''; const go = ui.running; restart(); run(go); };
  el = {
    who: h('div', { class: 'dm-list' }), level: h('p', { class: 'hint' }),
    targets: h('div', { class: 'dm-targets' }, TARGETS.map(([id, name]) => h('button', { type: 'button', dataset: { target: id }, onclick: () => { const go = ui.running; ui.target = id; measure(); run(go); } }, t(name)))),
    speeds: h('div', { class: 'seg', role: 'radiogroup', 'aria-label': t('Velocidade do tempo') }, SPEEDS.map((v) => h('button', { type: 'button', role: 'radio', dataset: { speed: v }, onclick: () => { ui.speed = v; drawControls(); } }, `${v}×`))),
    lifeInput: h('input', { type: 'number', min: 0, step: 1000, placeholder: t('infinita'), id: 'dmLife', onchange: (e) => setLife(e.target.value) }),
    play: h('button', { type: 'button', class: 'primary', onclick: () => run(!ui.running) }, t('Atacar')),
    one: h('button', { type: 'button', onclick: oneHit }, t('Um golpe')),
    canvas: h('canvas', { 'aria-hidden': 'true' }), body: h('div', { class: 'dm-body' }), life: h('i'), lifeText: h('span'),
    dps: h('strong'), expected: h('small'), facts: h('dl', { class: 'dm-facts' }), best: h('div', { class: 'dm-best' }), types: h('div'), sources: h('div'),
  };
  el.body.innerHTML = DUMMY;
  el.stage = h('div', { class: 'dm-stage' }, h('div', { class: 'dm-life' }, el.life, el.lifeText), el.body, el.canvas);
  const chart = document.createElement('div');
  chart.innerHTML = '<svg class="dm-chart" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path/><polyline/></svg>';
  el.line = chart.querySelector('polyline'); el.mean = chart.querySelector('path');
  fill(host,
    h('section', { class: 'pane dm-controls' },
      h('h2', {}, t('Quem ataca')), el.who,
      h('h2', {}, t('Alvo')), el.targets, el.level,
      h('h2', {}, t('Life do alvo')),
      h('div', { class: 'dm-life-row' }, el.lifeInput,
        h('button', { type: 'button', onclick: () => setLife(0) }, t('Infinita')),
        h('button', { type: 'button', onclick: () => normalLife().then(setLife, (e) => { el.level.textContent = String(e.message || e); }) }, t('Monstro normal'))),
      h('p', { class: 'hint' }, t('A Life de base por nível vem dos dados do jogo, sem os aumentos de raridade e de mapa. A de boss não está neles: escreva a que quiser.'))),
    h('section', { class: 'pane dm-middle' }, el.stage,
      h('div', { class: 'dm-actions' }, el.play, el.one, h('button', { type: 'button', onclick: () => { run(false); restart(); } }, t('Zerar')), el.speeds),
      h('p', { class: 'hint dm-note' }, t('Os golpes são sorteados com os números que o motor calculou. Isto mostra o motor em ação; não é uma medição do jogo.'))),
    h('section', { class: 'pane dm-readings', 'aria-label': t('Leituras') },
      h('h2', {}, 'DPS'), h('div', { class: 'dm-dps' }, el.dps, el.expected), chart, el.facts,
      h('h2', {}, t('Maior golpe')), el.best, h('h2', {}, t('Dano por tipo')), el.types, h('h2', {}, t('De onde vem')), el.sources));
  new ResizeObserver(paint).observe(el.stage);
}

export default {
  id: 'dummy', label: 'Dummy', before: 'gabarito',
  show(host) { if (!root) build(host); measure(); },
  refresh() { const go = ui.running; measure(); run(go); },
};
