// Texto copiado e leituras visuais compartilham a mesma identificação de mods.
// A linha original fica disponível mesmo quando não há um filtro equivalente.
import { buildQuery, matchLine, bounds } from '../../js/trade.js';
import { RELIC_BASES, BARYA_BASES, BARYA_MODS, RELIC_MODS, relicPatterns, fromAltar, sekhemasQuery } from './sekhemas-trade.js';
import { evaluate, related } from './stash-catalog-value.js';

const jewel = /^(?:time-lost )?(?:ruby|emerald|sapphire|diamond)$/i;
const bases = [...RELIC_BASES, ...BARYA_BASES, ...['Ruby','Emerald','Sapphire','Diamond'].flatMap(b => ['Time-Lost ' + b, b])];
const norm = text => text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
const nums = /[+-]?\d+(?:\.\d+)?/g;
const pattern = s => norm(s).replace(nums, '#').replace(/[\s+,]/g, '');

// Short explanations for the jewel signals. Always keep the original English
// line and the dictionary ID for selecting a Trade filter.
const pt = {
  '# to maximum rage':'Fúria máxima',
  'gain # rage on melee hit':'Fúria por acerto corpo a corpo',
  'critical damage bonus':'Bônus de dano crítico',
  'effect of prefixes':'Efeito dos prefixos', 'effect of suffixes':'Efeito dos sufixos',
  'melee damage':'Dano corpo a corpo', 'attack damage':'Dano de ataque',
  'damage with hits against rare and unique enemies':'Dano de acertos contra raros e únicos',
  'attack speed':'Velocidade de ataque', 'cast speed':'Velocidade de conjuração',
  'movement speed':'Velocidade de movimento', 'projectile damage':'Dano de projéteis',
  'elemental damage':'Dano elemental', 'maximum energy shield':'Escudo de energia máximo',
  'spell damage':'Dano de magia', 'strength':'Força', 'presence area of effect':'Área de presença',
  'damage with quarterstaves':'Dano com bastões', 'damage with bows':'Dano com arcos',
  'damage with swords':'Dano com espadas', 'totem damage':'Dano de totens',
  'totem placement speed':'Velocidade de colocação de totens', 'totem life':'Vida de totens',
  'minions deal #% increased damage':'Dano dos lacaios',
  'minions have #% increased attack and cast speed':'Velocidade de ataque e conjuração dos lacaios',
  'minions have #% increased critical damage bonus':'Bônus de dano crítico dos lacaios',
  '#% of damage is taken from mana before life':'Dano retirado da mana antes da vida',
  'effect of small passive skills in radius':'Efeito das passivas pequenas no raio',
  'effect of notable passive skills in radius':'Efeito das passivas notáveis no raio',
  'upgrades radius to medium':'Raio aumentado para médio',
  'upgrades radius to large':'Raio aumentado para grande',
};
function labelOf(hit) {
  const key = norm(hit.text).replace(/^\+#/, '#').replace(/^#% increased /, '');
  return Object.hasOwn(pt, key) ? pt[key] + (hit.text.includes('%') ? ' (%)' : '') : hit.text;
}

export function parseItem(text) {
  if (typeof text !== 'string' || text.length > 16384) return null;
  const parts = text.trim().replace(/\r/g, '').split(/^[-]{6,}\s*$/m).map(block =>
    block.split('\n').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean));
  const header = parts.shift();
  const category = header[0]?.match(/^Item Class: (.+)$/i)?.[1];
  if (category) header.shift();
  const rarity = header.shift()?.match(/^Rarity: (Magic|Normal|Rare|Unique|Currency)$/i)?.[1];
  if (!rarity || !parts.length || !header.length || header.length > 2 || header.some(s => s.length > 200) ||
      parts.flat().some(s => /^Rarity:/i.test(s))) return null;
  const name = header[0], type = header.at(-1);
  const actual = bases.find(b => norm(type) === norm(b)) ||
    (rarity === 'Magic' && bases.find(b => new RegExp('\\b' + b + '(?: of |$)', 'i').test(type)));
  const base = actual || type;
  const kind = jewel.test(base) ? 'jewel' : RELIC_BASES.includes(base) ? 'relic' : BARYA_BASES.includes(base) ? 'barya' : 'other';
  if (kind === 'other' && rarity === 'Currency') return null;
  const lines = parts.flat();
  const level = label => Number(lines.find(s => s.startsWith(label + ':'))?.split(':')[1]?.trim()) || null;
  const identified = !lines.some(s => /^Unidentified$/i.test(s));
  const ilvl = level('Item Level'), area = level('Area Level');
  const start = lines.findIndex(s => /^Item Level:/i.test(s));
  const mods = [], kinds = [];
  for (const s of lines.slice(start + 1)) {
    if (/^(?:Place into |Place this |Right click|Take me to |Can be placed|Insert into |Relics can |Shift click|Note:|~)/i.test(s)) break;
    if (/^(\{.*\}|Corrupted|Mirrored|Unidentified|Sanctified|Split|Desecrated|Fractured Item|(?:Item Level|Area Level|Number of Trials|Quality|Sockets|Requirements|Level|Radius|Limited to|Armour|Energy Shield|Evasion Rating|Requires|Stack Size):.*)$/i.test(s)) continue;
    if (!/[a-z]/i.test(s) || s.length > 300) continue;
    const tag = s.match(/\s+\((implicit|explicit|enchant|rune|fractured|desecrated|crafted|augmented)\)$/i);
    const mod = s.slice(0, tag ? -tag[0].length : undefined).replace(/(\d)\([\d.]+[-–][\d.]+\)/g, '$1');
    mods.push(mod);
    kinds.push(({ implicit:'Implicit', enchant:'Enchant', rune:'Rune' })[tag?.[1].toLowerCase()] || 'Explicit');
  }
  return { name, base, kind, rarity, identified, ilvl, area, mods, kinds, category, trials: level('Number of Trials') };
}

// Correct a small OCR spelling error only if a single template fits. Never
// guess a digit, change a sign/percent, or turn an unknown roll into a price.
const vocab = new WeakMap();
function dictionary(index) {
  if (!vocab.has(index)) {
    const list = new Map();
    for (const [text, , groups] of index.all) {
      if (!/[efdc]/.test(groups) || /[\n(]/.test(text)) continue;
      list.set(pattern(text), text);
    }
    vocab.set(index, [...list]);
  }
  return vocab.get(index);
}
function close(a, b) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) ++i;
  return a === b || (a.length === b.length ? a.slice(i+1) === b.slice(i+1) :
    a.length > b.length ? a.slice(i+1) === b.slice(i) : a.slice(i) === b.slice(i+1));
}
function repair(item, raw, index) {
  const key = pattern(raw), values = raw.match(nums) || [];
  if (key.length < 10 || key.includes('"') || /[<>]/.test(key)) return null;
  const options = item.kind === 'relic' ? RELIC_MODS.filter(m => m.bases.includes(item.base))
    .map(m => [pattern(relicPatterns[m.id]), relicPatterns[m.id]]) : index ? dictionary(index) : [];
  const matches = options.filter(([k]) => Math.abs(k.length - key.length) <= 1 && close(key, k) &&
    k.replace(/[a-z]/g, '') === key.replace(/[a-z]/g, ''));
  if (matches.length !== 1) return null;
  return matches[0][1].replace(/\+?#/g, () => values.shift());
}

export function translate(item, index, visual = false) {
  function find(line, kind) {
    if (item.kind === 'relic') {
      const [[id, value] = []] = Object.entries(fromAltar(item.base, [line]));
      const def = RELIC_MODS.find(m => m.id === id && m.bases.includes(item.base));
      if (def) return { id, value, label: def.pt, template: relicPatterns[id], stat: def.stat };
    } else if (item.kind === 'barya') {
      const def = BARYA_MODS.find(m => m.bases.includes(item.base) && norm(line).replace(/^.*?: /, '') === norm(m.id));
      if (def) return { id: def.id, value: 1, label: def.group, template: def.id, stat: def.stat };
    } else if (index) {
      const hit = matchLine(index, line, kind);
      if (!hit) return null;
      const entries = hit.entries.filter(e => item.kind !== 'jewel' || !/\(Local\)/i.test(e.text));
      if (entries.length !== 1) return null;
      return { label: labelOf(hit), template: hit.text, stat: entries[0].id, value: hit.value, match: { ...hit, entries } };
    }
    return null;
  }
  const rows = [];
  for (let i = 0; i < item.mods.length; i++) {
    const kind = item.kinds[i];
    let raw = item.mods[i], line = raw, mod = find(raw, kind);
    if (!mod && visual && item.mods[i+1] && item.kinds[i+1] === kind) {
      const joined = raw + ' ' + item.mods[i+1];
      mod = find(joined, kind);
      if (mod) { raw = line = joined; ++i; }
    }
    if (!mod && visual && kind === 'Explicit' && ['relic','jewel'].includes(item.kind)) {
      const fixed = repair(item, raw, index);
      if (fixed && (mod = find(fixed, kind))) line = fixed;
    }
    rows.push({ raw, line, mod, corrected: raw !== line });
  }
  return rows;
}

export function describeItem(entry, index, market) {
  const visual = entry.source === 'ocr', item = entry.item;
  const rows = translate(item, index, visual);
  const mods = rows.map(r => r.line);
  const value = evaluate({ ...item, mods }, visual ? null : market);
  const similar = !value.median && related({ ...item, mods },market);
  if (similar && value.priority === 'low') value.priority = 'check';
  const known = rows.filter(r => r.mod).length;
  const review = visual && (known < rows.length || rows.some(r => r.corrected) || (!known && item.kind !== 'barya'));
  return { ...entry, rows, known, value, visual, review, similar };
}

// A click opens a local, pre-built link only. Do not silently drop selected mods.
export function tradeQuery(entry, index, selected) {
  const { item } = entry;
  const mods = selected.map(r => r.mod);
  if (mods.some(m => !m)) throw new RangeError('mod');
  if (item.rarity === 'Unique') return { status:{option:'securable'}, name:item.name, type:item.base, stats:[{type:'and', filters:[]}] };
  if (item.kind === 'relic' || item.kind === 'barya') {
    const byId = Object.fromEntries(mods.map(m => [m.id, m.value]));
    if (Object.keys(byId).length !== mods.length) throw new RangeError('duplicated');
    return sekhemasQuery({ base:item.base, mods:byId, level:item.area });
  }
  if (item.kind !== 'jewel' || !mods.length || !index) return null;
  const lines = mods.map(({match}) => ({match, ...bounds(match, 100)}));
  return buildQuery(index, { type:item.base, category:'jewel', props:[], lines, wide:true });
}

export function record(list, event, session) {
  const item = parseItem(event.text);
  if (!item) return null;
  const pos = Number.isFinite(event.x) && Number.isFinite(event.y) ? [event.x,event.y] : null;
  const source = event.source === 'ocr' ? 'ocr' : 'copy';
  const sameSpot = e => pos && e.pos && e.session === session && Math.hypot(e.pos[0]-pos[0], e.pos[1]-pos[1]) < 14;
  // Two equal physical items can exist. Only merge re-reads at the same
  // cursor location, or exact repeated manual pastes lacking coordinates.
  const signature = JSON.stringify(item);
  const old = list.findLast(e => (sameSpot(e) && (e.item.base === item.base ||
    (source === 'copy' && e.source === 'ocr' && e.item.kind === item.kind))) ||
    (!pos && !e.pos && JSON.stringify(e.item) === signature));
  if (old && old.source === 'copy' && source === 'ocr') {
    old.seq = event.id;
    return old;
  }
  if (old) list.splice(list.indexOf(old), 1);
  const entry = { session, seq:event.id, pos, source, item, key: old?.key ?? session + '/' + event.id };
  list.push(entry);
  return entry;
}
