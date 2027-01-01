// Texto colado pelo jogador. Um valor ausente ou ambíguo fica nulo, nunca zero.
function read(lines, pattern) {
  const values = new Set();
  for (const line of lines) {
    const match = pattern.exec(line);
    if (match) values.add(/^an$/i.test(match[1]) ? 1 : Number(match[1]));
  }
  const [value] = values;
  return values.size === 1 && Number.isSafeInteger(value) ? value : null;
}
const atLeast = (value, min) => value === null ? null : value >= min;
const all = (...checks) => checks.includes(false) ? false : checks.includes(null) ? null : true;
const any = (...checks) => checks.includes(true) ? true : checks.includes(null) ? null : false;

const usefulStone = [
  /^Monsters are Evasive$/i,
  /^Players are periodically Cursed with (?:Temporal Chains|Enfeeble)$/i,
  /^Players gain \d+% reduced Flask Charges$/i,
  /^-\d+% maximum Player Resistances$/i,
  /^Area has patches of (?:Ignited|Shocked) Ground$/i,
  /^Monsters have \d+% increased Stun Threshold$/i,
];

// No Ctrl+C simples, uma linha não equivale a um afixo. Só contar os
// cabeçalhos do texto avançado, descartando linhas de propriedades e implícitos.
function countAffixes(lines, perSide) {
  const heading = /^\{\s*(?:\w+ )*(Prefix|Suffix) Modifier\b.*\}$/i;
  const counts = { prefix: 0, suffix: 0 };
  for (const [i, line] of lines.entries()) {
    if (!/^\{.*\b(?:Prefix|Suffix)\b/i.test(line)) continue;
    const key = heading.exec(line)?.[1].toLowerCase();
    if (!key || !lines[i + 1] || /^(?:\{|---)/.test(lines[i + 1])) return null;
    if (++counts[key] > perSide) return null;
  }
  return counts.prefix + counts.suffix || null;
}

/**
 * id identifica a base lida, matches compara com a selecionada. target é
 * só a meta dos mods, independente de raridade, usos, corrupção e afixos.
 * null em target/usefulSuffix significa que o texto não permite concluir.
 */
export function inspectMap(id, text) {
  const result = {
    id: null, matches: false, rarity: null, corrupted: null, tier: null, uses: null,
    affixes: null, packSize: null, effectiveness: null, rares: null, hiveblood: null,
    wombgifts: null, rerolls: null, splinters: null, target: null, usefulSuffix: null,
  };
  if (typeof text !== 'string') return result;
  const lines = text.split(/\r\n?|\n/).map(line => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (lines.filter(s => /^Item Class:/i.test(s)).length > 1 ||
      lines.filter(s => /^Rarity:/i.test(s)).length > 1) return result;
  const divider = lines.findIndex(s => /^-{3,}$/.test(s));
  const header = lines.slice(0, divider === -1 ? 4 : divider);
  const cls = header.find(s => /^Item Class:/i.test(s));
  const rarity = header.find(s => /^Rarity: (Normal|Magic|Rare|Unique)$/i.test(s));
  result.rarity = rarity?.slice(8).toLowerCase() ?? null;
  const names = header.filter(s => !/^(?:Item Class|Rarity):/i.test(s));
  const base = divider === -1 ? names.slice(0, 2).join(' ') : names.at(-1) || '';
  const tablet = /\b(Breach|Abyss|Delirium|Ritual) Tablet\b/i.exec(base);
  if (tablet && (!cls || /^Item Class: (?:Precursor )?Tablets?$/i.test(cls))) {
    result.id = tablet[1].toLowerCase();
  } else if (/\bWaystone\b/i.test(base) && (!cls || /^Item Class: (?:Waystones?|Maps?)$/i.test(cls))) {
    const tiers = lines.map(s => s.replace(/^.*?\bWaystone \(Tier (\d+)\).*$/i, 'Waystone Tier: $1'));
    result.tier = read(tiers, /^(?:Waystone|Map) Tier: (\d+)$/i);
    if (result.tier === 15) result.id = 't15';
  }
  if (lines.some(s => /^Corrupted$/i.test(s))) result.corrupted = true;
  else if (cls && rarity && divider >= 0 && lines.length > divider + 1) result.corrupted = false;
  if (!result.id) return result;
  const stone = result.id === 't15';
  if (result.rarity === 'rare' || result.rarity === 'magic') {
    result.affixes = countAffixes(lines, result.rarity === 'magic' ? 1 : stone ? 3 : 2);
  }
  // Retira somente intervalos de valores avançados, preservando o roll observado.
  const rows = lines.map(s => s.replace(/(\d)\(-?\d+--?\d+\)/g, '$1').replace(/ \(augmented\)$/i, ''));
  if (!stone) {
    const uses = rows.map(s => s.replace(/^(\d+) uses? remaining$/i, 'Uses Remaining: $1'));
    result.uses = read(uses, /^Uses Remaining: (\d+)(?:\/\d+)?$/i);
  }
  result.matches = result.id === id;
  if (!result.matches || rows.some(s => /^Unidentified$/i.test(s))) return result;
  if (stone) {
    result.packSize = read(rows, /^(?:Monster )?Pack Size: \+?(\d+)%$/i);
    result.effectiveness = read(rows, /^Monster Effectiveness: \+?(\d+)%$/i);
    result.target = all(atLeast(result.packSize, 20), atLeast(result.effectiveness, 20));
    if (rows.some(s => usefulStone.some(re => re.test(s)))) result.usefulSuffix = true;
  } else if (id === 'breach') {
    result.rares = read(rows, /^Unstable Breaches in Map spawn (an|\d+) additional Rare Monsters? when Stabili[sz]ed$/i);
    result.hiveblood = read(rows, /^(\d+)% increased Quantity of Hiveblood found in Map$/i);
    result.wombgifts = read(rows, /^(\d+)% increased Quantity of Wombgifts found in Map$/i);
    const quantity = any(atLeast(result.hiveblood, 50), atLeast(result.wombgifts, 50));
    result.target = all(atLeast(result.rares, 2), quantity);
    result.usefulSuffix = any(atLeast(result.rares, 2), quantity);
  } else {
    if (id === 'abyss') {
      result.rares = read(rows, /^(an|\d+) additional Rare Monsters? (?:are|is) spawned from Abysses in Map$/i);
      result.target = atLeast(result.rares, 3);
    } else if (id === 'ritual') {
      result.rerolls = read(rows, /^Ritual Altars in Map allow rerolling Favours (an|\d+) additional times?$/i);
      result.target = atLeast(result.rerolls, 2);
    } else if (id === 'delirium') {
      result.splinters = read(rows, /^(\d+)% increased Stack size of Simulacrum Splinters found in Map$/i);
      result.target = atLeast(result.splinters, 25);
    }
    result.usefulSuffix = result.target;
  }
  return result;
}
