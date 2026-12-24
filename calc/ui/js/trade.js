// Monta a busca do mercado (trade2) a partir de um item: linha do item -> filtro do site, e a busca -> link.
// Só monta o link: quem busca é o site, no navegador. O formato do link é o do Path of Building
// (Classes/CompareBuySimilar.lua): /trade2/search/poe2/<league>/<JSON em gzip e base64url>.

/** Tipo de venda, com os ids do site. O primeiro é o padrão: compra imediata. */
export const LISTED = [
  ['securable', 'Instant Buyout'], ['available', 'Instant Buyout and In Person'], ['onlineleague', 'In Person (Online in League)'],
  ['online', 'In Person (Online)'], ['any', 'Any'],
];
/** Moedas do filtro de preço; '' = o site converte tudo para Exalted. */
export const CURRENCIES = [['', 'Exalted Orb Equivalent'], ['divine', 'Divine Orb'], ['chaos', 'Chaos Orb'], ['exalted', 'Exalted Orb']];

const NUMBER = /[+-]?\d+(?:\.\d+)?/g;
const LETTER = { Explicit: 'e', Implicit: 'i', Enchant: 'n', Rune: 'r' };
const FAMILY = 'efdc'; // explicit, fractured, desecrated, crafted: o mesmo mod, guardado em grupos diferentes

const plain = (text) => text.replace(/\s*\(Local\)/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const keyOf = (text) => plain(text).replace(NUMBER, '#').replace(/\+#/g, '#');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function buildIndex(data) {
  const byKey = new Map();
  for (const [text, id, groups] of data.stats) {
    const key = keyOf(text);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push({ text: text.replace(/\n/g, ' '), id, groups });
  }
  return { byKey, names: data.groups, leagues: data.leagues, fetched: data.fetched, all: data.stats };
}

/** O valor que o filtro compara: "Adds 10 to 20" vale a média; sem número, null. false = o texto não é este stat. */
function valueIn(line, entry) {
  const pattern = `^${escape(plain(entry.text)).replace(/\\\+#|#/g, '\\+?(-?\\d+(?:\\.\\d+)?)')}$`;
  const m = new RegExp(pattern).exec(plain(line));
  if (!m) return false;
  const n = m.slice(1).map(Number);
  if (!n.length) return null;
  return /# to #/.test(entry.text) && n.length > 1 ? (n[0] + n[1]) / 2 : n[0];
}

const FLIP = [['reduced', 'increased'], ['less', 'more'], ['increased', 'reduced'], ['more', 'less'], ['slower', 'faster'], ['faster', 'slower']];

/** Acha o filtro de uma linha: { text, ids, groups, value, invert } ou null. `ids` com mais de um = Local e global. */
export function matchLine(index, line, kind = 'Explicit') {
  const letter = LETTER[kind] || 'e';
  const tries = [[line, false], ...FLIP.filter(([a]) => new RegExp(`\\b${a}\\b`, 'i').test(line)).map(([a, b]) => [line.replace(new RegExp(`\\b${a}\\b`, 'i'), b), true])];
  if (/^Grants Skill: (?!Level)/i.test(line)) tries.push([line.replace(/: /, ': Level 1 '), 'bare']);
  for (const [text, invert] of tries) {
    const found = [];
    for (const entry of index.byKey.get(keyOf(text)) || []) {
      const has = letter === 'e' ? [...entry.groups].some((g) => FAMILY.includes(g)) : entry.groups.includes(letter);
      if (!has && !entry.groups.includes('s')) continue;
      const value = valueIn(text, entry);
      if (value !== false) found.push({ entry, value });
    }
    if (!found.length) continue;
    const { entry, value } = found[0];
    return {
      text: entry.text.replace(/\s*\(Local\)/, ''), letter, entries: found.map((f) => f.entry),
      value: value == null || invert === 'bare' ? null : invert ? -value : value, invert: invert === true,
    };
  }
  return null;
}

/** Todas as linhas do item; o site junta alguns mods de várias linhas num filtro só. */
export function matchItem(index, lines) {
  const rows = [];
  for (let i = 0; i < lines.length; i += 1) {
    let hit = null;
    let size = 1;
    for (let n = Math.min(4, lines.length - i); n >= 1 && !hit; n -= 1) {
      const part = lines.slice(i, i + n);
      if (part.some((l) => l.kind !== lines[i].kind)) continue;
      hit = matchLine(index, part.map((l) => l.text).join(' '), lines[i].kind);
      size = n;
    }
    rows.push({ line: lines.slice(i, i + size).map((l) => l.text).join(' / '), kind: lines[i].kind, match: hit });
    if (hit) i += size - 1;
  }
  // Dois mods iguais (ou um mod dividido) somam no filtro do site.
  const out = [];
  for (const r of rows) {
    const same = r.match && r.match.value != null && out.find((x) => x.match && x.kind === r.kind && x.match.entries[0].id === r.match.entries[0].id && !x.match.entries[0].id.includes('|'));
    if (same) { same.match.value += r.match.value; same.line += ` / ${r.line}`; } else out.push(r);
  }
  return out;
}

const CATEGORY = {
  'One Hand Mace': 'weapon.onemace', 'One Hand Sword': 'weapon.onesword', 'One Hand Axe': 'weapon.oneaxe', 'Two Hand Mace': 'weapon.twomace',
  'Two Hand Sword': 'weapon.twosword', 'Two Hand Axe': 'weapon.twoaxe', Spear: 'weapon.spear', Flail: 'weapon.flail', Dagger: 'weapon.dagger',
  Claw: 'weapon.claw', Bow: 'weapon.bow', Crossbow: 'weapon.crossbow', Staff: 'weapon.staff', Talisman: 'weapon.talisman', Sceptre: 'weapon.sceptre',
  Wand: 'weapon.wand', Trap: 'weapon.trap', Helmet: 'armour.helmet', 'Body Armour': 'armour.chest', Gloves: 'armour.gloves', Boots: 'armour.boots',
  Quiver: 'armour.quiver', Shield: 'armour.shield', Focus: 'armour.focus', Amulet: 'accessory.amulet', Ring: 'accessory.ring', Belt: 'accessory.belt',
  Jewel: 'jewel', Charm: 'flask.charm',
};
export function categoryOf(base) {
  if (base.type === 'Staff' && base.sub_type === 'Warstaff') return 'weapon.warstaff';
  if (base.type === 'Flask') return base.sub_type === 'Mana' ? 'flask.mana' : 'flask.life';
  return CATEGORY[base.type] || null;
}

const round = (v, d = 1) => Number(v.toFixed(d));

/** Propriedades do item que o site filtra (já com quality e mods locais): [{ id, label, value }]. */
export function propsOf(r) {
  const out = [];
  if (r.weapon) {
    const avg = (types) => types.reduce((s, x) => s + (r.weapon.damage[x] ? (r.weapon.damage[x][0] + r.weapon.damage[x][1]) / 2 : 0), 0) * r.weapon.attack_rate;
    out.push({ id: 'pdps', label: 'Physical DPS', value: round(avg(['Physical'])) }, { id: 'edps', label: 'Elemental DPS', value: round(avg(['Fire', 'Cold', 'Lightning'])) },
      { id: 'aps', label: 'Attacks per Second', value: round(r.weapon.attack_rate, 2) }, { id: 'crit', label: 'Critical Hit Chance', value: round(r.weapon.crit_chance, 2) });
  }
  if (r.armour) {
    out.push({ id: 'ar', label: 'Armour', value: Math.round(r.armour.armour || 0) }, { id: 'ev', label: 'Evasion Rating', value: Math.round(r.armour.evasion || 0) },
      { id: 'es', label: 'Energy Shield', value: Math.round(r.armour.energy_shield || 0) }, { id: 'ward', label: 'Runic Ward', value: Math.round(r.armour.ward || 0) },
      { id: 'block', label: 'Block Chance', value: Math.round(r.armour.block_chance || 0) });
  }
  if (r.spirit) out.push({ id: 'spirit', label: 'Spirit', value: Math.round(r.spirit) });
  if (r.sockets) out.push({ id: 'rune_sockets', label: 'Augmentable Sockets', value: r.sockets });
  return out.filter((p) => p.value > 0);
}

/** Linhas cujo efeito já está nas propriedades (dano e defesa locais): contar nas duas restringiria à toa. */
export function isLocal(r, line) {
  if (r.weapon) return /^Adds [\d.]+ to [\d.]+ (Physical|Fire|Cold|Lightning|Chaos) Damage$|increased Physical Damage$|^[\d.]+% increased Attack Speed$|to Critical Hit Chance$|increased (Physical|Critical Hit Chance)$/i.test(line);
  if (r.armour) return /increased (Armour|Evasion Rating|Evasion|Energy Shield|Runic Ward|Armour and Evasion|Armour and Energy Shield|Evasion and Energy Shield|Armour, Evasion and Energy Shield|Block chance)$|to (maximum )?(Armour|Evasion Rating|Energy Shield|Runic Ward)$/i.test(line);
  return false;
}

/** Mínimo sugerido: `pct`% do valor do item. Filtro invertido (reduced) vira máximo. */
export function bounds(match, pct) {
  if (match.value == null) return {};
  if (match.entries[0].id.includes('|')) return { min: match.value, max: match.value };
  const whole = Number.isInteger(match.value);
  const v = match.value * (match.value >= 0 ? pct / 100 : 2 - pct / 100);
  const n = whole ? Math.floor(v) : round(v, 2);
  if (match.invert) return { max: whole ? Math.ceil(match.value * pct / 100) : round(match.value * pct / 100, 2) };
  return { min: n };
}

const range = ({ min, max }) => {
  const v = {};
  if (Number.isFinite(min)) v.min = min;
  if (Number.isFinite(max)) v.max = max;
  return Object.keys(v).length ? v : null;
};

/**
 * A busca no formato do site. `s`: { status, name, type, category, props: [{ id, min, max }], lines: [{ match, min, max }],
 * need (quantas linhas bastam; 0 = todas), wide (aceita fractured, desecrated e crafted), level, price: { max, currency }, corrupted }.
 */
export function buildQuery(index, s) {
  const q = { status: { option: s.status || LISTED[0][0] }, stats: [{ type: 'and', filters: [] }] };
  if (s.name) q.name = s.name;
  if (s.type) q.type = s.type;
  const filtersOf = (l) => {
    const value = range(l);
    const letters = l.match.letter === 'e' ? (s.wide ? [...FAMILY] : ['e']) : [l.match.letter];
    const ids = [];
    for (const entry of l.match.entries) {
      let use = letters.filter((g) => entry.groups.includes(g));
      if (!use.length) use = [entry.groups.includes('s') ? 's' : [...entry.groups][0]];
      for (const g of use) ids.push(`${index.names[g]}.${entry.id}`);
    }
    return ids.map((id) => (value ? { id, value } : { id }));
  };
  const groups = s.lines.map(filtersOf);
  if (s.need > 0 && s.need < groups.length) q.stats.push({ type: 'count', value: { min: s.need }, filters: groups.flat() });
  else {
    for (const g of groups) {
      if (g.length === 1) q.stats[0].filters.push(g[0]);
      else q.stats.push({ type: 'count', value: { min: 1 }, filters: g });
    }
  }
  const filters = {};
  if (s.category) filters.type_filters = { filters: { category: { option: s.category } } };
  const props = {};
  for (const p of s.props) { const v = range(p); if (v) props[p.id] = v; }
  if (Object.keys(props).length) filters.equipment_filters = { filters: props };
  if (s.level) filters.req_filters = { filters: { lvl: { max: s.level } } };
  if (s.corrupted) filters.misc_filters = { filters: { corrupted: { option: s.corrupted } } };
  if (s.price && s.price.max > 0) filters.trade_filters = { filters: { price: { max: s.price.max, ...(s.price.currency ? { option: s.price.currency } : {}) } } };
  if (Object.keys(filters).length) q.filters = filters;
  return q;
}

export async function linkOf(league, query) {
  const stream = new Blob([JSON.stringify(query)]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(league)}/${btoa(text).replace(/\+/g, '-').replace(/\//g, '_')}`;
}
