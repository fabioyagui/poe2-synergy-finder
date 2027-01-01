// Greatsword (Two Hand Sword), dados de craft/data/craft.json 1.0.
// Os intervalos de LocalAddedPhysicalDamageTwoHand1..9 se sobrepõem.
const flatRolls = [
  [2, 3, 5, 7], [5, 8, 9, 14], [7, 11, 14, 21], [10, 16, 18, 28],
  [13, 20, 23, 34], [17, 27, 30, 45], [21, 32, 36, 54], [27, 41, 46, 69], [34, 51, 58, 86],
];
const top = {
  flat: ['Flaring', 75], pct: ['Merciless', 82], hybrid: ["Dictator's", 81],
  rage: ['of Berserking', 75], speed: ['of Celebration', 77],
};
const magicPrefixes = new Set((
  'Frosted Crystalising Chilled Icy Frigid Freezing Frozen Glaciated Polar Entombing ' +
  'Heated Carbonising Smouldering Smoking Burning Flaming Scorching Incinerating Blasting Cremating ' +
  'Vapourising Humming Buzzing Snapping Crackling Sparking Arcing Shocking Discharging Electrocuting ' +
  'Glinting Burnished Polished Honed Gleaming Annealed Razor-sharp Tempered Flaring ' +
  "Precise Reliable Focused Deliberate Consistent Steady Hunter's Ranger's Amazon's " +
  'Heavy Serrated Wicked Vicious Bloodthirsty Cruel Tyrannical Merciless ' +
  "Squire's Journeyman's Reaver's Mercenary's Champion's Conqueror's Emperor's Dictator's " +
  'Catalysing Infusing Empowering Unleashed Overpowering Devastating'
).toLowerCase().split(' '));
const inRange = (n, a, b) => n >= a && n <= b;
function flatTier(a, b) {
  const match = ([lo, hi, low, high]) => inRange(a, lo, hi) && inRange(b, low, high);
  const first = match(flatRolls.at(-1)), lower = flatRolls.slice(0, -1).some(match);
  if (!first && !lower) return undefined;
  return first && lower ? null : first;
}

const flat = /^Adds (\d+) to (\d+) Physical Damage$/i;
const pct = /^(\d+)% increased Physical Damage$/i;
const accuracy = /^\+(\d+) to Accuracy Rating$/i;
const rage = /^\+(\d+) to Maximum Rage$/i;
const speed = /^(\d+)% increased Attack Speed$/i;
const melee = /^\+(\d+) to Level of all Melee Skills$/i;
const magnitude = /^\d+% increased (?:Explicit Physical Modifier magnitudes?|Magnitude of Explicit Physical Modifiers)$/i;
const separator = /^-{3,}$/;
const knownLines = [flat, pct, accuracy, rage, speed, melee, magnitude];

// Cada cabeçalho inicia um grupo. Não atribuir o tier ou a fratura do
// grupo anterior a uma linha de outra seção, implícito, runa ou encantamento.
function groups(lines) {
  const mods = [];
  let current, incomplete = false;
  for (const line of lines) {
    if (separator.test(line)) { current = null; continue; }
    if (line.startsWith('{')) {
      const side = /^\{\s*(?:\w+ )*(Prefix|Suffix) Modifier\b.*\}$/i.exec(line)?.[1];
      if (!side) {
        if (/\b(?:Prefix|Suffix)\b/i.test(line)) incomplete = true;
        current = false;
        continue;
      }
      const tier = /\(Tier: (\d+)\)/i.exec(line);
      const name = /Modifier ["“]([^"”]+)["”]/i.exec(line)?.[1].replaceAll('’', "'");
      current = { side: side.toLowerCase(), tier: tier ? Number(tier[1]) : null, name,
        fractured: /\bFractured Prefix Modifier\b/i.test(line), rows: [] };
      mods.push(current);
      continue;
    }
    if (/^Desecrated (?:Prefix|Suffix)$/i.test(line)) { incomplete = true; current = null; continue; }
    if (current === false || / \((?:implicit|enchant|rune)\)$/i.test(line)) continue;
    const clean = line.replace(/(\d)\(\d+-\d+\)/g, '$1').replace(/ — Unscalable Value$/i, '')
      .replace(/ \((?:fractured|desecrated|crafted)\)$/i, '');
    const row = { text: clean, fractured: / \(fractured\)$/i.test(line) };
    if (current) current.rows.push(row);
    else mods.push({ rows: [row] });
  }
  const named = mods.filter(m => m.side);
  if (!named.length || named.some(m => !m.rows.length)) incomplete = true;
  if (mods.some(m => !m.side && knownLines.some(re => re.test(m.rows[0].text)))) incomplete = true;
  if (named.some(m => m.rows.length > 1 && m.rows.some(r => flat.test(r.text)))) incomplete = true;
  return { mods, named, incomplete };
}

function numberOn(lines, regex) {
  const matches = lines.map(s => regex.exec(s)).filter(Boolean);
  return matches.length === 1 ? Number(matches[0][1]) : null;
}

/** Texto inglês, Ctrl+C ou Ctrl+Alt+C. null significa que não há prova
 * suficiente. Só o tier inferior confirmado recebe false nas metas de T1. */
export function readSword(text) {
  const out = { sword: false, sealed: false, quality: null, sockets: null, level: null,
    affixes: null, flat: null, fractured: null, pct: null, hybrid: null, rage: null,
    speed: null, melee: null, magnitude: null, desecrated: null };
  if (typeof text !== 'string') return out;
  const lines = text.split(/\r\n?|\n/).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const cut = lines.findIndex(s => separator.test(s));
  if (cut < 1 || lines.filter(s => /^Rarity:/i.test(s)).length !== 1 ||
      lines.filter(s => /^Item Class:/i.test(s)).length > 1) return out;
  const head = lines.slice(0, cut);
  const cls = lines.find(s => /^Item Class:/i.test(s));
  if (cls && !/^Item Class: Two[ -]Hand(?:ed)? Swords?$/i.test(cls)) return out;
  const rarity = head.find(s => /^Rarity: (Normal|Magic|Rare)$/i.test(s))?.slice(8).toLowerCase();
  const base = head.at(-1);
  const magic = rarity === 'magic';
  if (!rarity) return out;
  if (magic) {
    const match = /^(?:([\w'’-]+) )?Greatsword(?: of .+)?$/i.exec(base);
    if (!match || (match[1] && !magicPrefixes.has(match[1].toLowerCase().replaceAll('’', "'")))) return out;
  } else if (!/^(?:Superior )?Greatsword$/i.test(base)) return out;
  if (lines.some(s => /^(?:One|Two)[ -]Hand(?:ed)? (?:Mace|Axe)$|^One[ -]Hand(?:ed)? Sword$/i.test(s))) return out;
  out.sword = true;
  out.sealed = lines.some(s => /^(?:Twice )?(?:Corrupted|Mirrored|Sanctified)$/i.test(s));
  out.quality = numberOn(lines, /^Quality: \+?(\d{1,3})%(?: \(augmented\))?$/i);
  out.level = numberOn(lines, /^Item Level: (\d{1,3})$/i);
  const sockets = lines.filter(s => /^Sockets:/i.test(s));
  if (sockets.length === 1 && /^Sockets: S(?:[ -]S)*$/i.test(sockets[0])) {
    out.sockets = sockets[0].slice(9).split(/[ -]/).length;
  }
  if (rarity === 'normal' || lines.some(s => /^Unidentified$/i.test(s))) return out;
  if (lines.some(s => /^(?:\{\s*)?Desecrated (?:Prefix|Suffix)\b| \(desecrated\)$/i.test(s))) out.desecrated = true;
  const { mods, named, incomplete } = groups(lines.slice(cut + 1));
  const room = { prefix: magic ? 1 : 3, suffix: magic ? 1 : 3 };
  for (const s of lines) {
    const extra = /^([+-]\d+) (Prefix|Suffix) Modifiers? allowed\b/i.exec(s);
    if (extra) room[extra[2].toLowerCase()] += Number(extra[1]);
  }
  if (!incomplete && Object.keys(room).every(side => named.filter(m => m.side === side).length <= room[side])) {
    out.affixes = named.length;
  }
  if (mods.some(m => m.rows.some(r => magnitude.test(r.text)))) out.magnitude = true;
  const altered = out.sealed || lines.some(s => !/Explicit Physical Modifier/i.test(s) &&
    /(?:Modifier magnitudes?|Magnitude of Explicit|Effect of (?:Prefixes|Suffixes))/i.test(s));
  const seen = new Set();
  function tier(key, m, roll) {
    const [name, level] = top[key];
    const boosted = altered || (out.magnitude && key !== 'speed' && key !== 'rage');
    let value = null;
    if (m.tier > 0) {
      const declared = m.tier === 1;
      const conflict = (m.name === name && !declared) || (m.name === 'Tempered' && declared);
      const consistent = boosted ? !declared || m.name === name : roll === null || roll === declared;
      if (!conflict && consistent) value = declared;
    } else if (!boosted && key !== 'pct' && key !== 'hybrid') value = roll ?? null;
    if (value && out.level !== null && out.level < level) value = null;
    out[key] = seen.has(key) ? null : value;
    seen.add(key);
  }
  for (const m of mods) {
    const texts = m.rows.map(r => r.text);
    if (m.side !== 'suffix') {
      for (const row of m.rows) {
        const f = flat.exec(row.text);
        if (!f || texts.length !== 1) continue;
        out.fractured = !seen.has('flat') && (row.fractured || m.fractured) ? true : null;
        tier('flat', m, flatTier(+f[1], +f[2]));
      }
      // Leitura simples pode somar o prefixo puro e o híbrido. Nem mesmo
      // uma linha de Accuracy separada comprova qual prefixo deu o bônus.
      const p = numberOn(texts, pct), a = numberOn(texts, accuracy);
      if (m.side === 'prefix' && m.tier && p !== null) {
        if (a !== null && texts.length === 2 && m.name !== top.pct[0]) {
          tier('hybrid', m, inRange(p, 75, 79) && inRange(a, 175, 200));
        } else if (texts.length === 1 && !m.name?.endsWith("'s") &&
            (p > 79 || magicPrefixes.has(m.name?.toLowerCase())) && p <= (out.magnitude ? 206 : 179)) {
          tier('pct', m, inRange(p, 170, 179));
        }
      }
    }
    if (m.side !== 'prefix') {
      const r = numberOn(texts, rage), s = numberOn(texts, speed), n = numberOn(texts, melee);
      if (r !== null && inRange(r, 8, 18)) {
        // +8 a +12 também aparece em um prefixo de Berserking.
        if (r >= 13 || m.side === 'suffix') tier('rage', m, r >= 13);
      }
      if (s !== null && inRange(s, 5, 28)) tier('speed', m, s >= 26);
      if (n !== null) {
        out.melee = !seen.has('melee') && inRange(n, 2, 5) ? n : null;
        seen.add('melee');
      }
    }
  }
  return out;
}
