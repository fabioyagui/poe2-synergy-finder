// Aba Dummy: módulo opcional. Para tirar da página, apague esta pasta (ui/modules/dummy) e o nome dela em `MODULES`, em
// js/main.js. Nada fora daqui depende dele: lê o resultado do motor, tem estilo e tradução próprios e não muda a build.
import { h, fill, num, pct } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { GAME_ART } from '../../js/site.js';
import { state, hooks, engineBuild, suggestedPart } from '../../js/state.js';
import { showView } from '../../js/views.js';
import { minionArt, gemIcon, gemOf, loadIndex } from '../../js/skills.js';
import { attacker, timing, kept, Fight, TYPES, DURATION } from './sim.js';
import { endure } from './endure.js';

const HERE = new URL('.', import.meta.url);
document.head.append(h('link', { rel: 'stylesheet', href: new URL('dummy.css', HERE).href }));
let dict = {};
if (lang !== 'pt') dict = await fetch(new URL(`${lang}.json`, HERE)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const t = (s) => dict[s] || s;

const [enemies, gemEffects] = await Promise.all(['enemies', 'effects'].map((n) => fetch(new URL(`${n}.json`, HERE)).then((r) => r.json())));

/** Ícones de debuff do cliente (build_icons.py, fora do git): nome -> arquivo. Vazio = a página mostra os nomes. */
const icons = GAME_ART ? await fetch(new URL('art/icons.json', HERE)).then((r) => (r.ok ? r.json() : {})).catch(() => ({})) : {};
const iconImg = (id, cls) => h('img', { src: new URL(`art/${icons[id]}`, HERE).href, alt: '', class: cls, draggable: false });

/** Estado do alvo -> a chave da config do motor. Os nomes são os do jogo. */
const STATES = {
  armour: ['Fully Broken Armour', 'conditionEnemyArmourBroken'], sundered: ['Sundered Armour', 'conditionEnemyArmourSundered'],
  intimidated: ['Intimidated', 'conditionEnemyIntimidated'], unnerved: ['Unnerved', 'conditionEnemyUnnerved'],
  maimed: ['Maimed', 'conditionEnemyMaimed'], blinded: ['Blinded', 'conditionEnemyBlinded'], dazed: ['Dazed', 'conditionEnemyDazed'],
  crushed: ['Crushed', 'conditionEnemyCrushed'], shocked: ['Shocked', 'conditionEnemyShocked'], chilled: ['Chilled', 'conditionEnemyChilled'],
  frozen: ['Frozen', 'conditionEnemyFrozen'], electrocuted: ['Electrocuted', 'conditionEnemyElectrocuted'], pinned: ['Pinned', 'conditionEnemyPinned'],
  stunned: ['Heavy Stunned', 'conditionEnemyHeavyStunned'], fire: ['Fire Exposure', 'conditionEnemyFireExposure'],
  cold: ['Cold Exposure', 'conditionEnemyColdExposure'], lightning: ['Lightning Exposure', 'conditionEnemyLightningExposure'],
};
/** Ailments com dano: o nome no motor, o do jogo e a chave da Config. */
const DOTS = { ignited: ['Ignite', 'Ignited', 'conditionEnemyIgnited'], bleeding: ['Bleed', 'Bleeding', 'conditionEnemyBleeding'], poisoned: ['Poison', 'Poisoned', 'conditionEnemyPoisoned'] };
const CURSES = ['Elemental Weakness', 'Despair', 'Enfeeble', 'Temporal Chains', 'Vulnerability'];
const RANKS = [['normal', 'Normal'], ['rare', 'Rare'], ['boss', 'Boss']];
const KEYS = ['q', 'w', 'e', 'r', 't', '1', '2', '3', '4', '5'];
const SPEEDS = [1, 2, 5, 10];
const STORE = 'calc-ui:dummy';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const ui = { mode: 'attack', place: 'config', rank: 'boss', boss: '', lifeMode: 'game', life: 0, slots: null, off: new Set(), speed: 1, running: false, edit: false };
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  for (const k of ['mode', 'place', 'rank', 'boss', 'lifeMode', 'life', 'slots']) if (saved[k] !== undefined) ui[k] = saved[k];
  if (!Array.isArray(ui.slots) || ui.slots.length !== KEYS.length) ui.slots = null;
} catch { /* sem armazenamento: começa do padrão */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ mode: ui.mode, place: ui.place, rank: ui.rank, boss: ui.boss, lifeMode: ui.lifeMode, life: ui.life, slots: ui.slots })); } catch { /* idem */ } };

let root = null;
let el = {};
let attackers = [];  // quem bate sozinho, com o alvo sem estado nenhum
let actions = [];    // a barra pronta para a luta
let silenced = new Set(); // grupos (banner, aura, curse) desligados pela barra
let base = null;     // a build com o alvo escolhido
let cache = new Map();
let enemyArmour = 0;
let fight = null;
let floats = [];
let points = [];     // DPS por meio segundo, para o gráfico
let windowDamage = 0;
let last = 0;
let frame = 0;
let shake = 0;
let bits = [];       // faíscas, cacos e palha no ar
let cuts = [];       // os riscos dos golpes
let blow = null;     // a reação do boneco: { side, crit, at }
let side = 0;
let lifeTable = null;
let problem = '';
let log = [];        // os últimos golpes, do mais novo para o mais velho
let counts = new Map(); // debuff -> em quantos golpes estava ativo
let queue = [];      // contas de "sem este debuff" que faltam
let drawn = 0;       // quando o histórico foi desenhado
let waiting = false;

const outputOf = (x) => (x ? x.output || x : {});
const short = (v) => (v >= 1e6 ? `${num(v / 1e6)}M` : v >= 1e4 ? `${num(Math.round(v / 100) / 10)}k` : num(v >= 100 ? Math.round(v) : Math.round(v * 10) / 10));

// ---------- o alvo ----------

const actOf = (place) => (place.startsWith('act:') ? enemies.acts[Number(place.slice(4)) - 1] : null);
const mapBosses = [...enemies.maps.bosses, ...enemies.endgame].sort((a, b) => b.life - a.life || a.name.localeCompare(b.name));
const bossesOf = (place) => { const act = actOf(place); return act ? [...act.bosses].sort((a, b) => b.level - a.level || b.life - a.life) : mapBosses; };
/** O boss que já vem escolhido: o que fecha o ato e, no Pinnacle, The Arbiter of Ash. */
const FIRST = ['Count Geonor', 'Jamanra, the Abomination', "Doryani's Triumph", 'Tavakai, the Chieftain', 'Lumerius, the Saviour', 'The Beast'];
const firstBoss = (act, list) => list.find((b) => b.name === (act ? FIRST[act.act - 1] : 'The Arbiter of Ash')) || list[0];
const pinnacle = () => ui.place === 'pinnacle' || ui.place === 'uber';
const rankOf = () => (pinnacle() ? 'boss' : ui.rank);

/** Quanto o ataque básico do alvo multiplica a tabela de dano do nível: variedade × raridade. Boss sem nome: a mediana dos de mapa. */
const middle = [...enemies.maps.bosses].map((b) => b.damage).sort((a, b) => a - b);
const damageOf = (rank, boss) => (rank === 'boss' ? (1 + enemies.rarity.Unique.damage / 100) * (boss ? boss.damage : middle[middle.length >> 1]) / 100 : rank === 'rare' ? 1 + enemies.rarity.Rare.damage / 100 : 1);

/** O alvo escolhido: nível, Life pelos dados do jogo e a config que o motor lê. */
function target() {
  if (ui.place === 'config') {
    const own = state.build.config || {};
    const boss = own.enemyIsBoss || 'Pinnacle';
    const level = state.result?.enemy?.level || Number(own.enemyLevel) || state.build.level;
    const rank = boss !== 'None' ? 'boss' : own.conditionEnemyRareOrUnique ? 'rare' : 'normal';
    // A Config não diz a Life: vale a do boss de mapa típico, ou a do The Arbiter of Ash para Pinnacle e Uber.
    const times = boss === 'Boss' ? enemies.maps.typical : firstBoss(null, bossesOf('pinnacle')).life;
    const factor = rank === 'boss' ? (1 + enemies.rarity.Unique.life / 100) * times / 100 : rank === 'rare' ? 1 + enemies.rarity.Rare.life / 100 : 1;
    return { level, rank, name: t('Alvo da Config'), damage: damageOf(rank, boss === 'Boss' ? null : firstBoss(null, bossesOf('pinnacle'))), life: lifeTable ? Math.round(lifeTable[level - 1] * factor) : 0, config: {} };
  }
  const act = actOf(ui.place);
  const rank = rankOf();
  let level = act ? act.max : pinnacle() ? 82 : 64 + Number(ui.place.slice(4));
  let name = rank === 'rare' ? t('Monstro raro') : t('Monstro normal');
  let factor = rank === 'rare' ? 1 + enemies.rarity.Rare.life / 100 : 1;
  let damage = damageOf(rank, null);
  if (rank === 'boss') {
    const list = bossesOf(ui.place);
    const chosen = list.find((b) => b.name === ui.boss) || (act || pinnacle() ? firstBoss(act, list) : null);
    if (act && chosen) level = chosen.level;
    name = chosen ? chosen.name : t('Boss de mapa típico');
    damage = damageOf(rank, chosen);
    factor = (1 + enemies.rarity.Unique.life / 100) * (chosen ? chosen.life : enemies.maps.typical) / 100;
  }
  const kind = rank !== 'boss' ? 'None' : ui.place === 'uber' ? 'Uber' : ui.place === 'pinnacle' ? 'Pinnacle' : 'Boss';
  return { level, rank, name, damage, life: lifeTable ? Math.round(lifeTable[level - 1] * factor) : 0,
    config: { enemyLevel: level, enemyIsBoss: kind, conditionEnemyRareOrUnique: rank !== 'normal' } };
}

const lifeNow = (tg) => (ui.lifeMode === 'custom' ? ui.life : ui.lifeMode === 'game' ? tg.life || 0 : 0);

// ---------- quem bate ----------

const mainGem = (group) => (group?.gems || []).map((g) => (g.enabled === false ? null : gemOf(g.name))).find((g) => g && !g.s) || null;
const groupOfGem = (name) => (base?.skills || []).findIndex((s) => s.enabled !== false && mainGem(s)?.n === name);

/** O que as gems de um grupo fazem no alvo (effects.json: lido dos stats de cada gem). */
function effectsOf(group) {
  const all = (group?.gems || []).filter((g) => g.enabled !== false).flatMap((g) => gemEffects[gemOf(g.name)?.n || g.name] || []);
  const more = all.filter((e) => e.state === 'armour-more').reduce((x, e) => x * (1 + e.more / 100), 1);
  return all.filter((e) => e.state !== 'armour-more').map((e) => ({ ...e, seconds: e.ms ? e.ms / 1000 : DURATION[e.state], ...(e.state === 'armour' ? { more } : {}) }));
}

function preview(change) {
  const build = JSON.parse(JSON.stringify(base));
  for (const i of silenced) if (build.skills[i]) build.skills[i].enabled = false;
  change(build);
  return JSON.parse(hooks.engine().preview(JSON.stringify(build), ''));
}

/** A saída do jogador com um grupo como principal. Skill presa ao outro weapon set: troca o set, como o jogo faz. */
function measureGroup(index, config = {}, set = undefined, also = () => {}) {
  const own = Boolean(base.config?.useSecondWeaponSet);
  for (const second of set === undefined ? [own, !own] : [set]) {
    const out = outputOf(preview((b) => { b.main = { group: index + 1, part: suggestedPart(index) }; b.config = { ...b.config, ...config, useSecondWeaponSet: second }; also(b); }).player);
    if (out.Speed > 0 || out.CombinedDPS > 0 || out.Cooldown > 0 || set !== undefined) return { out, second };
  }
  return { out: {}, second: own };
}

/** Todos os atacantes com um conjunto de estados no alvo; cada conjunto é calculado uma vez. */
function restate(on) {
  const key = `${[...silenced].sort().join(',')}|${on.join('+')}`;
  if (!cache.has(key)) cache.set(key, Object.assign(attackersWith(Object.fromEntries(on.map((s) => [STATES[s][1], true]))), { key, on: [...on], silenced: [...silenced], less: new Map() }));
  return cache.get(key);
}

function attackersWith(config, also = () => {}) {
  const result = preview((b) => { b.config = { ...b.config, ...config }; also(b); });
  const names = state.result?.minions || [];
  const list = [attacker('player', mainName(), outputOf(result.player)),
    ...(result.minions || []).map((m, i) => attacker(`minion:${i}`, m.name || names[i]?.name || `Minion ${i + 1}`, outputOf(m)))];
  for (const x of actions) if (x.a) list.push(attacker(x.id, x.name, measureGroup(x.group, config, x.second, also).out));
  const map = new Map(list.filter(Boolean).map((a) => [a.id, a]));
  map.armour = result.enemy?.Armour || 0;
  return map;
}

/** O mesmo conjunto `map` sem um debuff: o estado sai da config, ou a curse sai da Blasphemy. */
function without(map, id) {
  if (!map.less.has(id)) {
    const own = silenced;
    silenced = new Set(map.silenced);
    try {
      const config = Object.fromEntries(map.on.map((s) => [STATES[s][1], true]));
      if (STATES[id]) config[STATES[id][1]] = false;
      map.less.set(id, attackersWith(config, (b) => {
        if (CURSES.includes(id)) for (const group of b.skills) for (const g of group.gems) if ((gemOf(g.name)?.n || g.name) === id) g.enabled = false;
      }));
    } finally { silenced = own; }
  }
  return map.less.get(id);
}

const mainName = () => mainGem(base?.skills?.[(base.main?.group || 1) - 1])?.n || t('Você');

/** Primeira vez: põe na barra as skills que batem ou marcam o alvo, depois os banners, auras e curses. */
function fillSlots() {
  const seen = new Set();
  const found = base.skills.map((s, i) => ({ i, gem: s.enabled === false ? null : mainGem(s) })).filter((x) => x.gem && !seen.has(x.gem.n) && seen.add(x.gem.n))
    .map((x) => { const { out } = measureGroup(x.i); return { gem: x.gem.n, rank: effectsOf(base.skills[x.i]).length ? 0 : out.CombinedDPS > 0 ? 1 : 2 }; });
  found.sort((a, b) => a.rank - b.rank);
  return KEYS.map((key, i) => ({ key, gem: found[i]?.gem || '', auto: false, effects: null }));
}

/** Liga os slots às skills da build de agora. Skill que não bate nem marca o alvo vira liga/desliga (banner, aura, curse). */
function readSlots() {
  if (!ui.slots || (base.skills.length && !ui.slots.some((s) => s.gem && groupOfGem(s.gem) >= 0) && !ui.slots.some((s) => s.effects))) ui.slots = fillSlots();
  actions = [];
  ui.slots.forEach((slot, i) => {
    const group = slot.gem ? groupOfGem(slot.gem) : -1;
    if (group < 0) return;
    const { out, second } = measureGroup(group);
    const id = `slot:${i}`;
    const a = attacker(id, slot.gem, out);
    const effects = slot.effects || effectsOf(base.skills[group]);
    actions.push({ id, slot: i, name: slot.gem, group, second, a, effects, auto: slot.auto, buff: !a && !effects.length, ...timing(out) });
  });
}

function measure() {
  problem = '';
  attackers = []; actions = []; cache = new Map(); enemyArmour = 0;
  const tg = target();
  base = engineBuild();
  base.config = { ...base.config, ...tg.config };
  if (taking()) { drawTarget(); guard.measure(); return; }
  try {
    if (state.result && hooks.engine()) {
      readSlots();
      const now = restate([]);
      enemyArmour = now.armour;
      attackers = [...now.values()].filter((a) => !a.id.startsWith('slot:'));
    }
  } catch (e) { problem = String(e?.message || e); }
  if (actions.some((x) => x.effects.some((e) => e.state === 'armour'))) for (const s of ['left', 'right']) sheet(`broken-${s}`);
  restart();
  drawControls();
}

/** O Squire usa a primeira skill dele; o que ela faz no alvo vale para os golpes dele. */
function minionEffects() {
  const out = {};
  for (const a of attackers) if (/squire/i.test(a.name)) out[a.id] = effectsOf(base.companions?.[0]?.skills?.find((s) => s.enabled !== false));
  return out;
}

function restart() {
  const life = lifeNow(target());
  fight = new Fight(attackers.filter((a) => !ui.off.has(a.id)), {
    life: life > 0 ? life : Infinity, armour: enemyArmour, actions: actions.filter((x) => !x.buff), effects: minionEffects(),
    restate: (on) => { try { return restate(on); } catch (e) { problem = String(e?.message || e); return null; } },
  });
  floats = []; log = []; counts = new Map(); queue = []; drawn = 0; points = []; windowDamage = 0; shake = 0; bits = []; cuts = []; blow = null;
  drawReadings();
  drawBar();
  paint();
}

// ---------- o tempo ----------

function run(on) {
  ui.running = on && fight.units.length > 0;
  if (!on) for (const u of fight.actions) u.held = false;
  el.play.textContent = ui.running ? t('Pausar') : t('Atacar');
  cancelAnimationFrame(frame);
  last = performance.now();
  if (ui.running || floats.length || blow) frame = requestAnimationFrame(tick);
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
  drift(real);
  paint();
  tickBar();
  if (ui.running || floats.length || shake || bits.length || cuts.length || blow) frame = requestAnimationFrame(tick);
}

function advance(dt) {
  const before = fight.damage;
  const events = fight.step(dt);
  windowDamage += fight.damage - before;
  const slot = Math.floor(fight.time * 2);
  if (slot > points.length) { points.push(windowDamage * 2 / (slot - points.length)); while (points.length < slot) points.push(points[points.length - 1]); windowDamage = 0; }
  record(events);
  show(events);
  drawReadings();
}

function show(events) {
  for (const e of events) if (e.used) flash(e.used, 'dm-used');
  // Com o tempo acelerado só os maiores aparecem: o histórico guarda todos.
  const most = ui.speed > 2 ? 2 : 8;
  const big = new Set(events.filter((e) => e.parts).sort((a, b) => b.total - a.total).slice(0, most));
  for (const e of events.filter((x) => !x.used && (!x.parts || big.has(x)))) {
    if (e.death) { floats = floats.filter((f) => f.kind !== 'death'); floats.push({ text: t('Morto'), kind: 'death', x: 0, age: 0, life: 1.3 }); continue; }
    if (e.state) { floats.push({ text: STATES[e.state][0], kind: 'state', x: 0, age: 0, life: 1.6 }); continue; }
    if (e.miss) { floats.push({ text: t('Errou'), kind: 'miss', age: 0, life: 0.9, ...place(0.4) }); continue; }
    const main = e.parts.reduce((a, b) => (b.amount > a.amount ? b : a));
    floats.push({ text: short(e.total), kind: main.type, crit: e.crit, age: 0, life: e.crit ? 1.6 : 1.2, ...place(e.crit ? 1.5 : 1) });
    if (!calm.matches) strike(main.type, e.crit);
  }
  if (floats.length > 24) floats = floats.slice(-24);
}

// ---------- a pancada ----------

/** Os quadros do golpe, renderizados do modelo 3D (build_art.py --moves): 14 por folha, 4 por linha, 24 por segundo. */
const MOVE = { frames: 14, columns: 4, fps: 24 };
const sheets = new Map();
function sheet(name) {
  if (!sheets.has(name)) {
    const image = new Image();
    sheets.set(name, null);
    image.onload = () => sheets.set(name, image);
    image.src = new URL(`img/move-${name}.webp`, HERE).href;
  }
  return sheets.get(name);
}

/** Cada tipo de dano solta uma coisa: cor clara, cor, quanto pesa (negativo sobe), quanto dura e o tamanho do risco. */
const SPARKS = {
  Physical: ['#fff3d6', '#ffb45a', 900, 0.5, 1], Fire: ['#fff0b8', '#ff6a2a', -190, 0.75, 1.1], Cold: ['#f2fbff', '#7cc4ff', 620, 0.6, 1.5],
  Lightning: ['#ffffff', '#ffe36b', 120, 0.28, 1.7], Chaos: ['#ffdcff', '#c45ad6', -90, 0.85, 1.2],
};

function strike(type, crit) {
  const now = performance.now();
  // Golpes no mesmo instante (as duas mãos) são uma pancada só; o crítico sempre recomeça.
  if (!blow || now - blow.at > 110 || (crit && !blow.crit)) { side = 1 - side; blow = { side: side ? 'left' : 'right', crit, at: now }; }
  if (bits.length > 220) return;
  const from = blow.side === 'left' ? 1 : -1;
  const x = (Math.random() - 0.5) * 0.13; const y = 0.43 + Math.random() * 0.2;
  cuts.push({ x, y, from, crit, type, age: 0, life: crit ? 0.26 : 0.19, tilt: (Math.random() - 0.5) * 1.1 });
  const [, , weight, life, long] = SPARKS[type];
  const many = Math.round((crit ? 30 : 13) / Math.sqrt(ui.speed));
  for (let i = 0; i < many; i++) {
    const a = (Math.random() - 0.5) * 2.3 - 0.25; const v = 260 + Math.random() ** 1.6 * (crit ? 1350 : 900);
    bits.push({ x, y, dx: 0, dy: 0, vx: Math.cos(a) * v * from, vy: Math.sin(a) * v - 60, weight, type, long, size: 1 + Math.random() * (crit ? 2.8 : 1.9), age: 0, life: life * (0.45 + Math.random() * 0.75) });
  }
  // Palha e lascas do boneco, seja qual for o dano.
  for (let i = 0; i < (crit ? 9 : 4); i++) bits.push({ x, y, dx: 0, dy: 0, vx: (Math.random() * 460 + 40) * from, vy: -90 - Math.random() * 340, weight: 720, type: 'straw', long: 1, size: 1.2 + Math.random() * 1.6, age: 0, life: 0.6 + Math.random() * 0.5, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 18 });
  if (crit) shake = 1;
}

function drift(dt) {
  for (const b of bits) { b.age += dt; b.vy += b.weight * dt; b.vx *= 1 - 2.6 * dt; b.dx += b.vx * dt; b.dy += b.vy * dt; }
  bits = bits.filter((b) => b.age < b.life);
  for (const k of cuts) k.age += dt;
  cuts = cuts.filter((k) => k.age < k.life);
}

/** O boneco reagindo. O crítico segura o quadro de maior torção por um instante, como nos jogos de ação. */
function drawBlow() {
  const c = el.moves.getContext('2d');
  const name = blow && `${el.stage.classList.contains('dm-broken') ? 'broken' : 'whole'}-${blow.side}`;
  const image = blow && sheet(name);
  let t = blow ? (performance.now() - blow.at) / 1000 : 0;
  if (blow?.crit) t = t < 0.085 ? t : Math.max(0.085, t - 0.07);
  const n = Math.floor(t * MOVE.fps);
  const on = Boolean(image) && n < MOVE.frames;
  if (blow && t * MOVE.fps >= MOVE.frames) blow = null;
  el.body.classList.toggle('dm-moving', on);
  if (!on) return;
  const w = image.width / MOVE.columns; const hh = image.height / Math.ceil(MOVE.frames / MOVE.columns);
  if (el.moves.width !== w) { el.moves.width = w; el.moves.height = hh; }
  c.clearRect(0, 0, w, hh);
  c.drawImage(image, (n % MOVE.columns) * w, Math.floor(n / MOVE.columns) * hh, w, hh, 0, 0, w, hh);
}

/** Riscos, clarão e faíscas, somando luz por cima do palco. */
function drawSparks(c, box) {
  const scale = box.height / 700;
  const scene = el.scene.getBoundingClientRect();
  const at = (o) => [box.width / 2 + o.x * scene.width * fitted, (scene.top - box.top) + (FEET + (o.y - FEET) * fitted) * scene.height];
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  for (const k of cuts) {
    const [x, y] = at(k); const p = k.age / k.life; const [light, tone] = SPARKS[k.type];
    const size = (k.crit ? 250 : 165) * scale;
    const lit = c.createRadialGradient(x, y, 0, x, y, size);
    lit.addColorStop(0, tone); lit.addColorStop(1, 'transparent');
    c.globalAlpha = (k.crit ? 0.5 : 0.3) * (1 - p) ** 2;
    c.fillStyle = lit; c.fillRect(x - size, y - size, size * 2, size * 2);
    // O risco: um crescente que nasce de um lado e corre para o outro, fino nas pontas.
    const head = Math.min(1, p * 2.6); const tail = Math.max(0, (p - 0.28) / 0.72) ** 0.8;
    const long = (k.crit ? 1.5 : 1.05) * size; const bend = 0.32 * long; const thick = (k.crit ? 13 : 8) * scale * (1 - p * 0.6);
    c.save(); c.translate(x, y); c.rotate(k.tilt); c.scale(k.from, 1);
    const curve = (u) => [(u - 0.5) * long, bend * (4 * (u - 0.5) ** 2 - 0.45)];
    for (const [wide, paint, alpha] of [[1, tone, 0.75], [0.42, light, 1]]) {
      c.beginPath();
      const steps = 16; const line = [];
      for (let i = 0; i <= steps; i++) { const u = tail + (head - tail) * (i / steps); line.push([...curve(u), Math.sin(Math.PI * (i / steps)) * thick * wide]); }
      line.forEach(([px, py, r], i) => (i ? c.lineTo(px, py - r) : c.moveTo(px, py - r)));
      for (const [px, py, r] of line.reverse()) c.lineTo(px, py + r * 0.35);
      c.closePath(); c.globalAlpha = alpha * (1 - p) ** 0.7; c.fillStyle = paint; c.fill();
    }
    c.restore();
  }
  for (const b of bits) {
    if (b.type === 'straw') continue;
    const [x0, y0] = at(b); const x = x0 + b.dx * scale; const y = y0 + b.dy * scale; const p = b.age / b.life; const [light, tone] = SPARKS[b.type];
    c.globalAlpha = (1 - p) ** 0.8;
    c.strokeStyle = p < 0.3 ? light : tone; c.lineWidth = b.size * scale * (1 - p * 0.5);
    const tail = 0.026 * b.long * scale;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x - b.vx * tail, y - b.vy * tail); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
  for (const b of bits) {
    if (b.type !== 'straw') continue;
    const [x0, y0] = at(b); const x = x0 + b.dx * scale; const y = y0 + b.dy * scale; const a = b.turn + b.spin * b.age; const r = 5 * scale;
    c.globalAlpha = Math.min(1, (1 - b.age / b.life) * 2); c.strokeStyle = '#b98f49'; c.lineWidth = b.size * scale;
    c.beginPath(); c.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); c.stroke();
  }
  c.restore();
}

/** Onde nasce um número: o ponto mais longe dos que ainda estão na tela, para nunca cair um sobre o outro. */
const SPOTS = [[-95, 0], [95, 0], [0, -46], [-175, -30], [175, -30], [-60, 52], [70, 52], [-215, 38], [215, 38], [0, 8]];
const rise = (f) => (calm.matches ? 0 : 92 * (1 - (1 - Math.min(1, f.age / f.life)) ** 2.2));
function place(size) {
  const near = ([x, y]) => floats.reduce((s, f) => {
    if (f.kind === 'state' || f.kind === 'death') return s;
    return s + Math.max(0, 1 - Math.abs(f.x - x) / (72 * (size + (f.crit ? 1.5 : 1)))) * Math.max(0, 1 - Math.abs(f.y - rise(f) - y) / (24 * (size + (f.crit ? 1.5 : 1))));
  }, 0);
  const [x, y] = SPOTS.map((s) => [s, near(s) + Math.random() * 0.05]).sort((a, b) => a[1] - b[1])[0][0];
  return { x: x + (Math.random() - 0.5) * 16, y };
}

function oneHit() {
  run(false);
  // Avança até o próximo golpe de quem estiver marcado.
  const next = Math.min(Infinity, ...fight.units.map((u) => fight.due(u)));
  if (Number.isFinite(next)) advance(Math.max(0, next - fight.time) + 1e-6); else advance(1);
  run(false);
}

// ---------- o palco ----------

const colour = (name) => getComputedStyle(root).getPropertyValue(name).trim();

/** O boneco encolhe até a cabeça caber embaixo da placa: em tela larga a cena cresce e ele subiria para trás dela. */
const FEET = 0.88; const HORNS = 0.123; const PLATE = 104; // frações da altura da cena; px da placa com uma linha de estados
let fitted = 1;
function fit(stage = el.stage, body = el.body) {
  const { clientWidth: w, clientHeight: hh } = stage;
  if (!w || !hh) return;
  const scene = Math.max(1.07 * hh, w * 105 / 176);
  const feet = 1.07 * hh - (1 - FEET) * scene;
  const scale = Math.max(0.55, Math.min(1, (feet - PLATE) / ((FEET - HORNS) * scene)));
  if (body === el.body) fitted = scale;
  body.style.scale = scale;
}

function paint() {
  if (!el.canvas) return;
  const box = el.stage.getBoundingClientRect();
  const ratio = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(box.width * ratio); const hh = Math.round(box.height * ratio);
  if (el.canvas.width !== w || el.canvas.height !== hh) { el.canvas.width = w; el.canvas.height = hh; }
  const c = el.canvas.getContext('2d');
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, box.width, box.height);
  drawSparks(c, box);
  c.textAlign = 'center';
  const paints = { Physical: '#e8dcc4', Fire: colour('--fire'), Cold: colour('--cold'), Lightning: colour('--lightning'), Chaos: colour('--chaos'), miss: '#8f8571', state: '#f0b35a', death: colour('--gold-hi') };
  for (const f of floats) {
    const p = f.age / f.life;
    const word = f.kind === 'death' || f.kind === 'miss' || f.kind === 'state';
    const size = f.kind === 'death' ? 50 : f.crit ? 58 : f.kind === 'miss' ? 19 : f.kind === 'state' ? 23 : 34;
    const pop = calm.matches || word ? 1 : 1 + (f.crit ? 0.55 : 0.22) * Math.max(0, 1 - f.age / 0.13) ** 2;
    c.save();
    c.globalAlpha = Math.min(1, f.age / 0.05 + 0.3) * (p < 0.6 ? 1 : 1 - ((p - 0.6) / 0.4) ** 1.5);
    c.font = `${size}px ${word ? colour('--serif') : colour('--figures')}`;
    const half = c.measureText(f.text).width / 2 + 8;
    const x = Math.max(half, Math.min(box.width - half, box.width / 2 + f.x * Math.min(1, box.width / 520)));
    const y = word && f.kind !== 'miss' ? box.height * 0.32 - f.age * 26 : box.height * 0.46 + f.y - rise(f);
    c.translate(x, y); c.scale(pop, pop);
    // Contorno fino e escuro com sombra embaixo; por dentro, metal: claro em cima, a cor do tipo no meio, escuro na base.
    c.lineJoin = 'round'; c.shadowColor = 'rgb(0 0 0 / 90%)'; c.shadowBlur = 7; c.shadowOffsetY = 2 * ratio;
    c.lineWidth = f.crit ? 5 : 3.5; c.strokeStyle = '#0b0705';
    c.strokeText(f.text, 0, 0);
    c.shadowOffsetY = 0;
    c.shadowColor = f.crit ? paints[f.kind] : 'transparent'; c.shadowBlur = f.crit ? 20 : 0;
    const metal = c.createLinearGradient(0, -size * 0.72, 0, size * 0.06);
    metal.addColorStop(0, '#fffaf0'); metal.addColorStop(0.45, paints[f.kind]); metal.addColorStop(1, `color-mix(in srgb, ${paints[f.kind]} 62%, #2a0f08)`);
    c.fillStyle = metal;
    c.fillText(f.text, 0, 0);
    c.restore();
  }
  c.globalAlpha = 1;
  el.stage.classList.toggle('dm-broken', isOn('armour'));
  drawBlow();
  el.scene.style.translate = shake ? `${(Math.sin(performance.now() / 17) * shake * 5).toFixed(1)}px ${(Math.cos(performance.now() / 13) * shake * 3).toFixed(1)}px` : '';
}

/** Ativo agora: aplicado na luta ou ligado o tempo todo na Config. */
const always = (s) => Boolean(base?.config?.[STATES[s][1]]);
const isOn = (s) => fight.states.has(s) || always(s);

// ---------- a barra de ações ----------

function flash(id, name) {
  const b = el.bar.querySelector(`[data-id="${id}"]`);
  if (!b) return;
  b.classList.remove(name); void b.offsetWidth; b.classList.add(name);
}

function press(i, held) {
  const x = actions.find((a) => a.slot === i);
  if (!x) { openEditor(i); return; }
  if (x.buff) {
    if (silenced.has(x.group)) silenced.delete(x.group); else silenced.add(x.group);
    fight.changed();
    drawBar(); drawReadings();
    return;
  }
  const u = fight.actions.find((a) => a.id === x.id);
  if (held) u.held = true;
  if (!fight.ask(x.id)) flash(x.id, 'dm-wait');
  if (!ui.running) run(true);
}

function drawBar() {
  if (!root) return;
  fill(el.bar, ui.slots ? ui.slots.map((slot, i) => {
    const x = actions.find((a) => a.slot === i);
    const lit = x?.buff && !silenced.has(x.group);
    const title = !slot.gem ? t('Slot vazio: clique para escolher uma skill') : !x ? `${slot.gem}: ${t('não está nesta build')}`
      : x.buff ? `${slot.gem}: ${lit ? t('ligada; clique para desligar') : t('desligada; clique para ligar')}`
        : [slot.gem, ...x.effects.map((e) => STATES[e.state][0])].join(' · ');
    const button = h('button', {
      type: 'button', class: `dm-slot${x ? '' : ' dm-empty'}${lit ? ' dm-lit' : ''}${x?.buff && !lit ? ' dm-out' : ''}${x?.auto ? ' dm-auto' : ''}`, dataset: { id: `slot:${i}` }, title, 'aria-label': `${slot.key.toUpperCase()}: ${title}`,
      onclick: () => (ui.edit ? openEditor(i) : press(i, false)), oncontextmenu: (e) => { e.preventDefault(); openEditor(i); },
    }, slot.gem ? gemIcon(gemOf(slot.gem)) : null, slot.gem && !GAME_ART ? h('span', { class: 'dm-label' }, gemOf(slot.gem)?.n || slot.gem) : null, h('i', { class: 'dm-cool' }), h('b', { class: 'dm-count' }), h('kbd', {}, slot.key.toUpperCase()));
    return button;
  }) : null);
  el.edit.setAttribute('aria-pressed', String(ui.edit));
  el.bar.classList.toggle('dm-editing', ui.edit);
  tickBar();
}

function tickBar() {
  for (const u of fight.actions) {
    const b = el.bar.querySelector(`[data-id="${u.id}"]`);
    if (!b) continue;
    const left = Math.max(0, u.ready - fight.time);
    const whole = Math.max(u.use, u.cooldown || 0);
    const cooling = u.cooldown > u.use && left > 0;
    b.style.setProperty('--left', cooling ? left / whole : 0);
    b.querySelector('.dm-count').textContent = cooling ? (left >= 1 ? Math.ceil(left) : left.toFixed(1)) : '';
  }
  drawDebuffs();
  const part = fight.armour > 0 ? fight.armourLeft / fight.armour : 0;
  el.armour.style.width = `${isOn('armour') ? 0 : part * 100}%`;
  el.armour.parentNode.title = `${t('Armour do alvo')}: ${num(Math.round(isOn('armour') ? 0 : fight.armourLeft))} / ${num(Math.round(fight.armour))}`;
}

let plateKey = '';
/** Os debuffs do alvo, na ordem: os da luta com o tempo que falta, depois os que valem o tempo todo. */
function debuffs() {
  const list = [];
  const now = fight.time;
  if (!isOn('armour') && fight.armour > 0 && fight.armourLeft < fight.armour) list.push({ id: 'breaking', name: t('Armour quebrando'), text: `${Math.floor((1 - fight.armourLeft / fight.armour) * 100)}%` });
  for (const s of fight.active()) list.push({ id: s, name: STATES[s][0], left: fight.states.get(s) - now });
  for (const [id, [dot, name, key]] of Object.entries(DOTS)) {
    const until = Math.max(0, ...fight.units.filter((u) => u.a?.dots.some((d) => d.name === dot)).map((u) => u.until));
    if (until > now) list.push({ id, name, left: until - now });
    else if (base?.config?.[key]) list.push({ id, name });
  }
  for (const s of Object.keys(STATES)) if (always(s) && !fight.states.has(s)) list.push({ id: s, name: STATES[s][0] });
  (base?.skills || []).forEach((group, i) => {
    const names = group.gems.filter((g) => g.enabled !== false).map((g) => gemOf(g.name)?.n || g.name);
    if (group.enabled !== false && !silenced.has(i) && names.includes('Blasphemy')) for (const c of names) if (CURSES.includes(c)) list.push({ id: c, name: c });
  });
  return list;
}

function drawDebuffs() {
  const list = debuffs();
  const key = list.map((d) => `${d.id}${d.left === undefined && !d.text ? '=' : ''}`).join();
  if (key !== plateKey) {
    plateKey = key;
    fill(el.states, list.map((d) => {
      const fixed = d.left === undefined && !d.text;
      const title = fixed ? `${d.name}: ${t('vale o tempo todo')}` : d.name;
      if (!icons.frame) return h('li', { class: fixed ? 'dm-chip dm-fixed' : 'dm-chip', title }, d.name, h('b'));
      return h('li', { class: 'dm-debuff', title, 'aria-label': title }, icons[d.id] ? iconImg(d.id, 'dm-icon') : h('span', { class: 'dm-icon dm-noicon' }, d.name.split(' ').map((w) => w[0]).join('')),
        iconImg('frame', 'dm-frame'), h('b', { class: fixed ? '' : 'dm-timer', style: !fixed && icons.timer ? `background-image:url("${new URL(`art/${icons.timer}`, HERE).href}")` : '' }));
    }));
  }
  list.forEach((d, i) => { el.states.children[i].querySelector('b').textContent = d.text || (d.left === undefined ? '' : d.left < 9.95 ? d.left.toFixed(1) : `${Math.ceil(d.left)}`); });
}

function openEditor(i) {
  run(false);
  const slot = { ...ui.slots[i], effects: ui.slots[i].effects && ui.slots[i].effects.map((e) => ({ ...e })) };
  const names = [...new Set(base.skills.filter((s) => s.enabled !== false).map((s) => mainGem(s)?.n).filter(Boolean))];
  const list = h('div', { class: 'dm-effects' });
  const own = () => { const g = groupOfGem(slot.gem); return g >= 0 ? effectsOf(base.skills[g]) : []; };
  const draw = () => {
    const now = slot.effects || own();
    fill(list, Object.entries(STATES).map(([id, [name]]) => {
      const e = now.find((x) => x.state === id);
      const edit = (f) => { slot.effects = now.map((x) => ({ ...x })); f(slot.effects); draw(); };
      return h('div', {}, h('label', {}, h('input', { type: 'checkbox', checked: Boolean(e), onchange: (ev) => edit((l) => { if (ev.target.checked) l.push({ state: id, seconds: DURATION[id] || 4, full: true }); else l.splice(l.findIndex((x) => x.state === id), 1); }) }), mini(id), ' ', name),
        e ? h('label', { class: 'dm-secs' }, h('input', { type: 'number', min: 0.1, step: 0.5, value: e.seconds, onchange: (ev) => edit((l) => { l.find((x) => x.state === id).seconds = Math.max(0.1, Number(ev.target.value) || 4); }) }), ' s') : null);
    }));
    reset.hidden = !slot.effects;
  };
  const reset = h('button', { type: 'button', onclick: () => { slot.effects = null; draw(); } }, t('Voltar ao que a gem faz'));
  const key = h('button', { type: 'button', class: 'dm-key', onkeydown: (e) => { if (e.key.length !== 1 || e.key === ' ') return; e.preventDefault(); e.stopPropagation(); slot.key = e.key.toLowerCase(); key.textContent = slot.key.toUpperCase(); } }, slot.key.toUpperCase());
  const close = () => { el.dialog.close(); };
  fill(el.dialog,
    h('h2', {}, t('Slot da barra')),
    h('div', { class: 'dm-form' },
      h('label', { for: 'dmGem' }, t('Skill')), h('select', { id: 'dmGem', onchange: (e) => { slot.gem = e.target.value; slot.effects = null; draw(); } },
        h('option', { value: '' }, t('Vazio')), [...new Set([...names, slot.gem].filter(Boolean))].map((n) => h('option', { value: n, selected: n === slot.gem }, n))),
      h('span', {}, t('Tecla')), h('span', {}, key, h('small', {}, t('clique no botão e aperte a tecla nova'))),
      h('span', {}), h('label', {}, h('input', { type: 'checkbox', checked: slot.auto, onchange: (e) => { slot.auto = e.target.checked; } }), ' ', t('Usar sozinha, sempre que estiver pronta'))),
    h('h2', {}, t('O que ela faz no alvo')), list, reset,
    h('p', { class: 'hint' }, t('O que vem marcado saiu dos stats da gem e dos supports dela. Marque outro estado se um item, nó ou combo da sua build o aplica.')),
    h('div', { class: 'dm-row' }, h('button', { type: 'button', onclick: close }, t('Cancelar')), h('button', { type: 'button', class: 'primary', onclick: () => {
      // Uma tecla, um slot: quem tinha a tecla fica com a antiga deste.
      const other = ui.slots.find((s, k) => k !== i && s.key === slot.key);
      if (other) other.key = ui.slots[i].key;
      ui.slots[i] = slot; save(); close(); measure();
    } }, t('Salvar'))));
  draw();
  el.dialog.showModal();
}

const slotOfKey = (e) => {
  if (!root || root.hidden || taking() || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return -1;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return -1;
  return ui.slots ? ui.slots.findIndex((s) => s.key === e.key.toLowerCase()) : -1;
};
document.addEventListener('keydown', (e) => {
  const i = slotOfKey(e);
  if (i < 0) return;
  e.preventDefault();
  if (!e.repeat && ui.slots[i].gem) press(i, true);
});
document.addEventListener('keyup', (e) => {
  if (!root || !fight || !ui.slots) return;
  const i = ui.slots.findIndex((s) => s.key === e.key.toLowerCase());
  const u = fight.actions.find((x) => x.slot === i);
  if (u) u.held = false;
});
addEventListener('blur', () => { if (fight) for (const u of fight.actions) u.held = false; });

// ---------- controles e leituras ----------

function art(a) {
  const found = a.id === 'player' ? null : minionArt(a.name, '');
  return h('span', { class: 'dm-face', 'aria-hidden': 'true' }, found ? h('img', { src: found.file, alt: '', loading: 'lazy' }) : a.name[0]);
}

/** Companions e minions da build sem dano calculado: aparecem com o motivo, em vez de sumir da lista. */
function silent() {
  const on = new Set(attackers.map((a) => a.id));
  return (state.result?.minions || []).map((m, i) => ({ id: `minion:${i}`, name: m.name || `Minion ${i + 1}` })).filter((m) => !on.has(m.id)).map((m) => {
    const own = /squire/i.test(m.name) && (state.build.companions || []).find((c) => /squire/i.test(c.skill || ''));
    const bare = own && !(own.items || []).some((i) => /weapon/i.test(i.slot));
    return h('div', { class: 'dm-who dm-silent' }, h('span'), art(m), h('span', {}, h('b', {}, m.name),
      h('small', {}, bare ? t('Sem arma: o código do PoB não traz o equipamento dele.') : t('O motor ainda não calcula o dano dele.')),
      bare ? h('button', { type: 'button', onclick: () => showView('gear') }, t('Equipar o Squire')) : null));
  });
}

/** O alvo escolhido, nos dois modos. */
function drawTarget(tg = target()) {
  el.place.value = ui.place;
  for (const b of el.ranks.children) { b.setAttribute('aria-checked', String(b.dataset.rank === (ui.place === 'config' ? tg.rank : rankOf()))); b.disabled = ui.place === 'config' || pinnacle(); }
  const list = ui.place !== 'config' && rankOf() === 'boss' ? bossesOf(ui.place) : [];
  el.boss.hidden = !list.length;
  fill(el.boss, ui.place.startsWith('map:') ? h('option', { value: '' }, t('Boss de mapa típico')) : null, list.map((b) => h('option', { value: b.name, selected: b.name === tg.name }, `${b.name} · ${b.area}`)));
  el.level.textContent = `${t('Nível')} ${tg.level}${tg.life ? ` · Life ${num(tg.life)}` : ''}`;
  el.uber.hidden = !pinnacle();
}

function drawControls() {
  if (!root) return;
  const quiet = silent();
  fill(el.who, attackers.length || quiet.length
    ? [...attackers.map((a) => h('label', { class: 'dm-who' },
      h('input', { type: 'checkbox', checked: !ui.off.has(a.id), onchange: (e) => { if (e.target.checked) ui.off.delete(a.id); else ui.off.add(a.id); const go = ui.running; restart(); run(go); } }),
      art(a),
      h('span', {}, h('b', {}, a.count > 1 ? `${a.name} ×${a.count}` : a.name), h('small', {}, `${short(a.combined * a.count)} DPS · ${num(a.speed)}/s`)))), ...quiet]
    : h('p', { class: 'hint' }, problem || t('O motor não calculou dano para esta build. Escolha uma skill de ataque ou um companion na Calculadora.')));
  const tg = target();
  const life = lifeNow(tg);
  drawTarget(tg);
  for (const b of el.lives.children) if (b.dataset.life) { b.setAttribute('aria-checked', String(b.dataset.life === ui.lifeMode || (b.dataset.life === 'infinite' && !life))); b.disabled = b.dataset.life === 'game' && !tg.life; }
  el.lifeInput.value = ui.lifeMode === 'custom' && ui.life ? ui.life : '';
  for (const b of el.speeds.children) b.setAttribute('aria-checked', String(Number(b.dataset.speed) === ui.speed));
  for (const b of [el.play, el.one]) b.disabled = !attackers.length && !actions.length;
  el.name.textContent = tg.name;
  el.stage.dataset.rank = tg.rank;
}

const typeName = (x) => h('span', { class: `dm-type dm-${x.toLowerCase()}` }, x);

function bars(entries, total, name) {
  return entries.sort((a, b) => b[1] - a[1]).map(([k, v]) => h('div', { class: 'dm-bar' },
    h('span', {}, name(k)), h('span', { class: 'dm-track' }, h('i', { class: TYPES.includes(k) ? `dm-${k.toLowerCase()}` : '', style: `width:${(v / total) * 100}%` })), h('b', {}, `${num(Math.round((v / total) * 1000) / 10)}%`)));
}

function drawReadings() {
  if (!root) return;
  const f = fight;
  const expected = f.units.length ? [...new Set(f.units.filter((u) => !u.id).map((u) => u.a))].reduce((s, a) => s + a.combined * a.count, 0) : 0;
  const kills = f.killTimes;
  const mean = kills.length ? kills.reduce((a, b) => a + b, 0) / kills.length : 0;
  // Antes da primeira morte, a previsão: o que já passou mais a Life que falta no DPS de agora. Vida infinita usa a Life do jogo.
  const finite = Number.isFinite(f.life);
  const rate = f.damage ? f.dps : expected;
  const wait = !rate ? 0 : finite ? f.time - f.born + f.left / rate : (target().life || 0) / rate;
  const secs = (v) => `${num(Math.round(v * 10) / 10)} s`;
  el.dps.textContent = f.time ? short(f.dps) : '—';
  el.expected.textContent = expected ? `${t('Motor')}: ${short(expected)}${f.time > 3 && !f.uptime.size && !f.actions.some((u) => u.uses) ? ` (${pct(f.dps, expected)})` : ''}` : '';
  const row = (k, v) => [h('dt', {}, k), h('dd', {}, v)];
  fill(el.facts,
    row(t('Tempo'), `${num(Math.round(f.time * 10) / 10)} s`), row(t('Dano total'), short(f.damage)), row(t('Golpes'), num(f.hits)),
    row(t('Críticos'), f.hits ? `${num(f.crits)} (${num(Math.round((f.crits / f.hits) * 1000) / 10)}%)` : '—'),
    f.misses ? row(t('Erros'), num(f.misses)) : null,
    finite ? row(t('Mortes'), num(f.deaths)) : null,
    row(t('Tempo para matar'), kills.length ? secs(mean) : wait ? `≈ ${secs(wait)}` : '—'));
  fill(el.best, f.best ? [h('b', {}, short(f.best.total)), h('span', {}, `${f.best.name}${f.best.crit ? ` · ${t('crítico')}` : ''}`),
    h('ul', {}, f.best.parts.map((p) => h('li', {}, typeName(p.type), ' ', short(p.amount))))] : h('p', { class: 'hint' }, t('Nenhum golpe ainda.')));
  fill(el.types, f.damage ? bars([...f.byType], f.damage, typeName) : null);
  fill(el.sources, f.damage ? bars([...f.bySource], f.damage, (k) => k.replace('|', ' · ')) : null);
  el.life.style.width = `${finite ? Math.max(0, f.left / f.life) * 100 : 100}%`;
  el.lifeText.textContent = finite ? `${num(Math.max(0, Math.round(f.left)))} / ${num(f.life)}` : t('Vida infinita');
  drawHistory();
  const shown = points.slice(-120);
  const top = Math.max(expected * 1.2, ...shown, 1);
  const y = (v) => (58 - (v / top) * 54).toFixed(1);
  el.line.setAttribute('points', shown.map((v, i) => `${(i * (300 / 119)).toFixed(1)},${y(v)}`).join(' '));
  el.mean.setAttribute('d', expected ? `M0 ${y(expected)}H300` : '');
}

const mini = (id) => (icons[id] ? iconImg(id, 'dm-mini') : null);

/** Quanto um estado sozinho sobe quem bate sozinho; Sundered conta sobre a armadura já quebrada, como no jogo. */
function worth(s) {
  const sum = (on) => [...restate(on).values()].filter((a) => !a.id.startsWith('slot:') && !ui.off.has(a.id)).reduce((x, a) => x + a.combined * a.count, 0);
  const before = sum(s === 'sundered' ? ['armour'] : []);
  return before ? sum(s === 'sundered' ? ['armour', 'sundered'] : [s]) / before - 1 : 0;
}

// ---------- o histórico ----------

const LOG = 150;
const nameOf = (id) => STATES[id]?.[0] || DOTS[id]?.[1] || id;
const ailOf = (dot) => Object.keys(DOTS).find((id) => DOTS[id][0] === dot);
const sign = (v) => `${v >= 0 ? '+' : '−'}${short(Math.abs(v))}`;
const share = (v) => `${v >= 0 ? '+' : ''}${num(Math.round(v * 1000) / 10)}%`;

/** Guarda cada golpe com o que estava no alvo na hora dele: os estados da luta, os ailments e o que vale o tempo todo. */
function record(events) {
  const fixed = debuffs().filter((d) => d.left === undefined && !d.text).map((d) => d.id);
  for (const e of events) {
    if (e.death) { log.unshift(e); continue; }
    if (!e.parts) continue;
    e.debuffs = [...new Set([...e.on, ...e.ails.map(ailOf), ...fixed])];
    for (const id of e.debuffs) counts.set(id, (counts.get(id) || 0) + 1);
    log.unshift(e);
  }
  log.length = Math.min(log.length, LOG);
}

/** A conta "sem este debuff" custa alguns ms: uma por vez, para a luta não engasgar. */
function later(map, id) {
  if (!queue.some((q) => q[0] === map && q[1] === id)) queue.push([map, id]);
  if (waiting) return;
  waiting = true;
  setTimeout(() => {
    waiting = false;
    const next = queue.shift();
    if (!next) return;
    try { without(...next); } catch (e) { problem = String(e?.message || e); return; }
    if (queue.length) later(...queue[0]); else drawn = 0;
    if (!ui.running) drawImpact();
  }, 25);
}

/** Dano que só existiu por causa do debuff: o que saiu, menos o mesmo golpe (mesma rolagem) sem ele. null = ainda contando. */
function added(id) {
  if (DOTS[id]) return [...fight.tally.values()].flatMap((m) => [...m.values()]).reduce((s, x) => s + (x.dots.get(DOTS[id][0]) || 0), 0);
  let sum = 0;
  let missing = false;
  for (const [key, units] of fight.tally) {
    const map = cache.get(key);
    if (!map || (STATES[id] && !map.on.includes(id) && !always(id))) continue;
    if (!map.less.has(id)) { later(map, id); missing = true; continue; }
    const less = map.less.get(id);
    for (const [who, { hits, dots }] of units) {
      const a = map.get(who); const b = less.get(who);
      if (!a) continue;
      for (const [type, both] of hits) both.forEach((v, crit) => { if (v) sum += v * (1 - kept(a, b, { type, crit: Boolean(crit) })); });
      for (const [dot, v] of dots) sum += v * (1 - kept(a, b, { dot }));
    }
  }
  return missing ? null : sum;
}

/** Quanto um debuff sozinho sobe o DPS de quem bate sozinho. */
function alone(id) {
  if (DOTS[id]) return null;
  if (STATES[id] && !always(id)) return worth(id);
  const map = restate([]);
  if (!map.less.has(id)) { later(map, id); return null; }
  const sum = (m) => [...m.values()].filter((a) => !a.id.startsWith('slot:') && !ui.off.has(a.id)).reduce((x, a) => x + a.combined * a.count, 0);
  const less = sum(map.less.get(id));
  return less ? sum(map) / less - 1 : null;
}

function drawImpact() {
  if (!root) return;
  const known = [...actions.flatMap((x) => x.effects), ...Object.values(minionEffects()).flat()].map((e) => e.state);
  const ids = [...new Set([...counts.keys(), ...debuffs().filter((d) => d.id !== 'breaking').map((d) => d.id), ...known])];
  let rows = [];
  try { rows = ids.map((id) => ({ id, hits: counts.get(id) || 0, more: added(id), solo: alone(id) })).sort((a, b) => (b.more || 0) - (a.more || 0) || (b.solo || 0) - (a.solo || 0)); } catch (e) { problem = String(e?.message || e); }
  const top = Math.max(1, ...rows.map((r) => r.more || 0));
  fill(el.impact, rows.length ? h('table', {},
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Debuff'), h('th', { scope: 'col' }, t('Sozinho vale')), h('th', { scope: 'col' }, t('Ativo nos golpes')), h('th', { scope: 'col', colspan: 2 }, t('Dano que acrescentou')))),
    h('tbody', {}, rows.map((r) => h('tr', { class: r.hits ? '' : 'dm-idle' },
      h('th', { scope: 'row' }, mini(r.id), nameOf(r.id)),
      h('td', {}, r.solo === null ? '—' : share(r.solo)),
      h('td', {}, fight.hits ? `${Math.round((r.hits / fight.hits) * 100)}%` : '—', h('small', {}, fight.hits ? ` ${num(r.hits)}/${num(fight.hits)}` : '')),
      h('td', { class: 'dm-track-cell' }, h('span', { class: 'dm-track' }, h('i', { style: `width:${Math.max(0, r.more || 0) / top * 100}%` }))),
      h('td', { class: r.more > 0 ? 'dm-gain' : '' }, r.more === null ? '…' : fight.damage ? [sign(r.more), h('small', {}, ` ${num(Math.round((r.more / fight.damage) * 1000) / 10)}%`)] : '—')))))
    : h('p', { class: 'hint' }, t('Nenhum debuff nesta build nem na barra.')));
}

/** O detalhe de um golpe: os tipos e quanto ele teria dado sem cada debuff, com a mesma rolagem. */
function detail(e) {
  const map = cache.get(e.mark);
  const a = map?.get(e.id);
  const lines = !a ? [] : e.debuffs.filter((id) => !DOTS[id]).map((id) => {
    const b = without(map, id).get(e.id);
    return [id, e.parts.reduce((s, p) => s + p.amount * kept(a, b, { type: p.type, crit: e.crit }), 0)];
  });
  return h('div', { class: 'dm-detail' },
    h('p', {}, e.parts.map((p) => h('span', {}, typeName(p.type), ' ', short(p.amount)))),
    lines.length ? h('ul', {}, lines.map(([id, v]) => h('li', {}, mini(id), `${t('Sem')} ${nameOf(id)}: `, h('b', {}, short(v)), h('small', {}, ` (${sign(v - e.total)})`)))) : h('p', { class: 'hint' }, t('Nenhum debuff no alvo neste golpe.')));
}

function hitRow(e) {
  if (e.death) return h('li', { class: 'dm-fell' }, `${t('Morto')} · ${num(Math.round(e.took * 10) / 10)} s`);
  const source = attackers.find((a) => a.id === e.id);
  const slot = actions.find((x) => x.id === e.id);
  const main = e.parts.reduce((a, b) => (b.amount > a.amount ? b : a));
  const li = h('li', {});
  const button = h('button', { type: 'button', class: `dm-hit${e.crit ? ' dm-crit' : ''}`, 'aria-expanded': 'false', onclick: () => {
    const open = li.querySelector('.dm-detail');
    button.setAttribute('aria-expanded', String(!open));
    if (open) open.remove(); else { run(false); li.append(detail(e)); }
  } },
  h('time', {}, `${e.time.toFixed(1)} s`),
  h('span', { class: 'dm-by' }, slot ? gemIcon(gemOf(slot.name)) : source ? art(source) : null, h('span', {}, e.name)),
  h('span', { class: 'dm-had' }, e.debuffs.map((id) => (icons[id] ? h('img', { src: new URL(`art/${icons[id]}`, HERE).href, alt: nameOf(id), title: nameOf(id), class: 'dm-mini' }) : h('span', { class: 'dm-chip' }, nameOf(id))))),
  h('span', { class: 'dm-mix', 'aria-hidden': 'true' }, e.parts.map((p) => h('i', { class: `dm-${p.type.toLowerCase()}`, style: `flex:${p.amount}` }))),
  h('b', { class: `dm-type dm-${main.type.toLowerCase()}` }, short(e.total)));
  li.append(button);
  return li;
}

let newest = null;
function drawHistory() {
  const now = performance.now();
  if (ui.running && drawn && now - drawn < 300) return;
  drawn = now;
  if (!log.length) fill(el.log, h('li', { class: 'hint' }, t('Nenhum golpe ainda.')));
  else {
    const at = newest ? log.indexOf(newest) : -1;
    const fresh = (at < 0 ? log : log.slice(0, at)).map(hitRow);
    if (at < 0) fill(el.log, fresh); else el.log.prepend(...fresh);
    while (el.log.children.length > LOG) el.log.lastChild.remove();
  }
  newest = log[0] || null;
  drawImpact();
}

// ---------- os dois modos ----------

const taking = () => ui.mode === 'endure';
const guard = endure({ t, short, typeName, art, target, sheet, MOVE, calm, HERE,
  preview: (change) => preview(change), ready: () => Boolean(hooks.engine()), visible: () => Boolean(root) && !root.hidden && taking(),
  key: () => JSON.stringify(base), fit: (stage, body) => fit(stage, body) });
const go = (on) => (taking() ? guard.run(on) : run(on));
const moving = () => (taking() ? guard.running : ui.running);

function setMode(mode) {
  if (fight) run(false);
  guard.run(false);
  silenced.clear();
  ui.mode = mode;
  for (const b of el.modes.children) b.setAttribute('aria-checked', String(b.dataset.mode === mode));
  for (const s of el.attack) s.hidden = taking();
  for (const s of el.endure) s.hidden = !taking();
  // O alvo é o mesmo nos dois: os controles mudam de coluna.
  (taking() ? guard.slot() : el.targetHome).append(el.target);
}

function build(host) {
  root = host;
  const again = (f) => () => { const on = moving(); f(); save(); measure(); go(on); };
  const radio = (label, items, data, click) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, items.map(([id, name]) => h('button', { type: 'button', role: 'radio', dataset: { [data]: id }, onclick: () => click(id) }, name)));
  el = {
    who: h('div', { class: 'dm-list' }), level: h('p', { class: 'hint' }), impact: h('div', { class: 'dm-impact' }), log: h('ol', { class: 'dm-log' }),
    place: h('select', { 'aria-label': t('Onde'), onchange: (e) => again(() => { ui.place = e.target.value; ui.boss = ''; })() },
      h('option', { value: 'config' }, t('Como na Config')),
      h('optgroup', { label: t('Campanha') }, enemies.acts.map((a) => h('option', { value: `act:${a.act}` }, `${t('Ato')} ${a.act} (${a.min}–${a.max})`))),
      h('optgroup', { label: t('Mapas') }, Array.from({ length: 16 }, (_, i) => h('option', { value: `map:${i + 1}` }, `Tier ${i + 1} (${t('nível')} ${65 + i})`))),
      h('optgroup', { label: 'Endgame' }, h('option', { value: 'pinnacle' }, 'Pinnacle Boss'), h('option', { value: 'uber' }, 'Uber Pinnacle Boss'))),
    ranks: radio(t('Raridade'), RANKS, 'rank', (id) => again(() => { ui.rank = id; ui.boss = ''; })()),
    boss: h('select', { 'aria-label': 'Boss', onchange: (e) => again(() => { ui.boss = e.target.value; })() }),
    uber: h('p', { class: 'hint' }, t('Life da versão comum do boss: a da versão Pinnacle ou Uber não está nos dados.')),
    lives: radio(t('Life do alvo'), [['game', t('Do jogo')], ['infinite', t('Infinita')]], 'life', (id) => again(() => { ui.lifeMode = id; })()),
    lifeInput: h('input', { type: 'number', min: 0, step: 1000, placeholder: t('outra'), 'aria-label': t('Life do alvo'), onchange: (e) => again(() => { ui.life = Math.max(0, Number(e.target.value) || 0); ui.lifeMode = ui.life ? 'custom' : 'infinite'; })() }),
    speeds: radio(t('Velocidade do tempo'), SPEEDS.map((v) => [v, `${v}×`]), 'speed', (v) => { ui.speed = v; drawControls(); }),
    play: h('button', { type: 'button', class: 'primary', onclick: () => run(!ui.running) }, t('Atacar')),
    one: h('button', { type: 'button', onclick: oneHit }, t('Um golpe')),
    edit: h('button', { type: 'button', class: 'dm-edit', onclick: () => { ui.edit = !ui.edit; drawBar(); } }, t('Editar barra')),
    canvas: h('canvas', { 'aria-hidden': 'true', class: 'dm-air' }), moves: h('canvas', { 'aria-hidden': 'true', class: 'dm-moves' }), life: h('i'), armour: h('i'), lifeText: h('span'), name: h('strong'), states: h('ul', { class: 'dm-states' }),
    bar: h('div', { class: 'dm-bar10', role: 'toolbar', 'aria-label': t('Barra de ações') }), dialog: h('dialog', { class: 'dm-dialog' }),
    dps: h('strong'), expected: h('small'), facts: h('dl', { class: 'dm-facts' }), best: h('div', { class: 'dm-best' }), types: h('div'), sources: h('div'),
  };
  const picture = (name) => h('img', { src: new URL(`img/${name}.webp`, HERE).href, alt: '', class: `dm-${name}`, draggable: false });
  el.body = h('div', { class: 'dm-body' }, picture('whole'), picture('broken'), el.moves);
  el.scene = h('div', { class: 'dm-scene', 'aria-hidden': 'true' }, picture('stage'), h('i', { class: 'dm-torch' }), h('i', { class: 'dm-torch dm-right' }), el.body);
  for (const s of ['left', 'right']) sheet(`whole-${s}`);
  el.stage = h('div', { class: 'dm-stage' }, el.scene,
    h('div', { class: 'dm-plate' }, el.name, h('div', { class: 'dm-life' }, el.life, el.lifeText), h('div', { class: 'dm-armour' }, el.armour), el.states), el.canvas);
  const chart = document.createElement('div');
  chart.innerHTML = '<svg class="dm-chart" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path/><polyline/></svg>';
  el.line = chart.querySelector('polyline'); el.mean = chart.querySelector('path');
  el.target = h('div', {}, h('h2', {}, t('Alvo')), h('div', { class: 'dm-list' }, el.place, el.ranks, el.boss), el.level, el.uber);
  el.targetHome = h('div', {}, el.target);
  el.modes = radio(t('Modo'), [['attack', t('Atacar')], ['endure', t('Aguentar')]], 'mode', (mode) => { if (mode !== ui.mode) { setMode(mode); save(); measure(); } });
  el.attack = [
    h('section', { class: 'pane dm-controls' },
      el.targetHome,
      h('h2', {}, t('Life do alvo')), h('div', { class: 'dm-life-row' }, el.lives, el.lifeInput),
      h('p', { class: 'hint' }, t('Nível, Life e raridade vêm dos dados do jogo 1.0. Resistências e Armour são as que o PoB usa para cada tipo de alvo. Modificadores de mapa e de monstro raro não entram.')),
      h('h2', {}, t('Quem ataca sozinho')), el.who),
    h('section', { class: 'pane dm-middle' }, el.stage,
      h('div', { class: 'dm-hud' }, el.bar, el.edit),
      h('div', { class: 'dm-actions' }, el.play, el.one, h('button', { type: 'button', onclick: () => { run(false); silenced.clear(); restart(); } }, t('Zerar')), el.speeds),
      h('p', { class: 'hint dm-note' }, t('Aperte a tecla ou clique no slot; segure a tecla para repetir. Slot aceso é banner, aura ou curse: aperte para ver a build sem ele. Os golpes são sorteados com os números do motor; não é uma medição do jogo.')),
      h('div', { class: 'dm-past' },
        h('section', {}, h('h2', {}, t('Impacto de cada debuff')), el.impact, h('p', { class: 'hint' }, t('Dano que acrescentou = o que saiu menos os mesmos golpes sem o debuff. Um debuff aumenta o outro, então as linhas não se somam. A do Ignite é o dano dele.'))),
        h('section', {}, h('h2', {}, t('Histórico de golpes')), el.log, h('p', { class: 'hint' }, t('Clique num golpe para pausar e ver quanto ele daria sem cada debuff.'))))),
    h('section', { class: 'pane dm-readings', 'aria-label': t('Leituras') },
      h('h2', {}, 'DPS'), h('div', { class: 'dm-dps' }, el.dps, el.expected), chart, el.facts,
      h('h2', {}, t('Maior golpe')), el.best, h('h2', {}, t('Dano por tipo')), el.types, h('h2', {}, t('De onde vem')), el.sources)];
  el.endure = guard.build();
  fill(host, h('div', { class: 'dm-modes' }, el.modes), el.attack, el.endure, el.dialog);
  setMode(ui.mode === 'endure' ? 'endure' : 'attack');
  document.fonts?.load('40px dm-figures').catch(() => {});
  new ResizeObserver(() => { fit(); if (fight) paint(); }).observe(el.stage);
  fetch(`data/${state.result?.data_version || '1.0'}/monster.json`).then((r) => r.json()).then((d) => { lifeTable = d.tables.life; guard.table(d.tables.damage); if (!moving()) measure(); }).catch(() => {});
}

export default {
  id: 'dummy', label: 'Dummy', before: 'gabarito',
  // Sem o índice de gems a barra não sabe o nome nem o ícone das skills.
  async show(host) { await loadIndex(); if (!root) build(host); measure(); },
  refresh() { if (!root) return; const on = moving(); silenced.clear(); measure(); go(on); },
};
