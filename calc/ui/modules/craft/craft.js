// Regras do craft, sem DOM: o que ainda pode entrar num item, o que já está nele e como fica o texto com cada mudança.
// Os dados (data/craft.json) dizem só SE um mod pode cair numa base (peso 0 ou 1), nunca com que frequência.
import { rollText, rolls } from '../../js/sockets.js';

export const KINDS = ['Prefix', 'Suffix'];
/** Fontes de mod. `common` é o craft normal; as outras aparecem à parte, com o nome delas. */
export const SOURCES = ['common', 'desecrated', 'genesis', 'bloodmarked'];
/** Tags que a base carrega para outra fonte de item: com elas, mods que o craft comum não dá pareceriam disponíveis. */
const GENESIS = /^genesis_tree_/;

const DOMAIN = { Jewel: 'Jewel', Flask: 'Flask', Charm: 'Charm' };
export const domainOf = (type) => DOMAIN[type] || 'Item';

/** Vagas por raridade: Magic 1/1, Rare 3/3 (Jewel 2/2); Normal e Unique, nenhuma. "+1 Prefix Modifier allowed" muda a conta. */
export function limits(rarity, type, lines = []) {
  const r = String(rarity).toLowerCase();
  const small = type === 'Flask' || type === 'Charm';
  const each = r === 'magic' ? 1 : r === 'rare' ? (small ? 0 : type === 'Jewel' ? 2 : 3) : 0;
  const out = { Prefix: each, Suffix: each };
  if (each) {
    for (const l of lines) {
      const m = /([+-]\d+) (Prefix|Suffix) Modifiers? allowed/i.exec(l);
      if (m) out[m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()] += Number(m[1]);
    }
  }
  for (const k of KINDS) out[k] = Math.max(0, out[k]);
  return out;
}

/** O primeiro par (tag, peso) que a base tem decide; os seguintes não contam. */
export function weight(mod, tags) {
  for (const [tag, w] of mod.w) if (tags.has(tag)) return w;
  return 0;
}

/** Os mods de uma fonte que podem rolar numa base com estas tags. */
export function pool(data, tags, type, source = 'common') {
  const plain = new Set([...tags].filter((x) => !GENESIS.test(x)));
  const domain = domainOf(type);
  if (source === 'desecrated') return data.mods.filter((m) => m.d === 'Desecrated' && weight(m, plain));
  if (source === 'bloodmarked') return data.mods.filter((m) => m.d === 'Bloodmarked' && weight(m, plain));
  const own = data.mods.filter((m) => m.d === domain);
  if (source === 'common') return own.filter((m) => weight(m, plain));
  const all = new Set(tags);
  return own.filter((m) => !weight(m, plain) && weight(m, all));
}

// ---------- números de uma linha ----------

const ROLL = String.raw`-?\d+(?:\.\d+)?`;
const NUMBER = new RegExp(String.raw`[+-]?\((${ROLL})-(${ROLL})\)|[+-]?\d+(?:\.\d+)?`, 'g');
/** A cópia avançada escreve a faixa depois do valor: "+136(120-139)". */
const plainValue = (line) => line.replace(new RegExp(String.raw`(\d)\(${ROLL}-${ROLL}\)`, 'g'), '$1');
export const template = (line) => plainValue(line).replace(NUMBER, '#');

/** Faixa de cada número da linha: [[menor, maior]]. */
export function ranges(line) {
  return [...plainValue(line).matchAll(NUMBER)].map((m) => {
    if (m[1] === undefined) return [Number(m[0]), Number(m[0])];
    const sign = m[0][0] === '-' ? -1 : 1;
    const pair = [Number(m[1]) * sign, Number(m[2]) * sign];
    return [Math.min(...pair), Math.max(...pair)];
  });
}
const valuesOf = (line) => ranges(line).map(([a]) => a);
const write = (line, values) => { let i = 0; return plainValue(line).replace(NUMBER, (was) => { const v = Number(values[i++].toFixed(2)); return was[0] === '+' && v >= 0 ? `+${v}` : String(v); }); };

/** As linhas do mod com um valor escolhido: 'mid' = meio da faixa, 'max' = o maior número da faixa. */
export function roll(mod, how) {
  return mod.t.map((l) => {
    if (how !== 'max') return rollText(l, 0.5);
    const top = ranges(l).map(([, b]) => b);
    // Faixa escrita ao contrário ou negativa: o roll máximo é a ponta de baixo da lista, a segunda.
    return /-\(|\(-/.test(l) ? rollText(l, 1) : write(l, top);
  });
}

// ---------- famílias e tiers ----------

/** Junta os tiers de um mod: um item só aceita um mod por grupo. Tier 1 é o de maior nível. */
export function families(mods) {
  const byGroup = new Map();
  for (const m of mods) {
    const key = `${m.k}|${m.g}`;
    if (!byGroup.has(key)) byGroup.set(key, []);
    byGroup.get(key).push(m);
  }
  const out = [];
  for (const [key, list] of byGroup) {
    // Mods diferentes no mesmo grupo (mesmo nível, textos diferentes) são opções, não tiers um do outro.
    const levels = new Set(list.map((m) => m.l));
    const sets = levels.size === list.length ? [list] : [...Map.groupBy(list, (m) => m.t.map(template).join('\n')).values()];
    sets.forEach((s, i) => {
      const tiers = [...s].sort((a, b) => b.l - a.l).map((mod, n) => ({ tier: n + 1, mod }));
      out.push({ key: sets.length > 1 ? `${key}|${i}` : key, kind: s[0].k, group: s[0].g, tiers });
    });
  }
  return out;
}

export const bestTier = (family, itemLevel) => family.tiers.find((x) => x.mod.l <= itemLevel) || null;

/** Por que um mod não entra agora: 'group', 'full', 'level' ou null (entra). `used`: { Prefix, Suffix }. */
export function blocked(family, { itemLevel, limit, used, groups }) {
  if (groups.has(family.group)) return 'group';
  const free = (k) => limit[k] - used[k] > 0;
  if (family.kind ? !free(family.kind) : !KINDS.some(free)) return 'full';
  return bestTier(family, itemLevel) ? null : 'level';
}

// ---------- o que já está no item ----------

/** Linhas de mod explícito no texto, na ordem do motor (`lines` de Engine.inspect_item). */
export function explicitLines(text, engineLines) {
  const raw = String(text).replace(/\r\n/g, '\n').split('\n');
  const rolled = new Map(rolls(raw.join('\n')).map((r) => [r.index, r.roll]));
  const out = [];
  let at = 0;
  let header = null;
  const want = engineLines.filter((l) => l.kind === 'Explicit' && !l.bonded);
  for (const l of want) {
    const shape = template(l.text);
    for (let i = at; i < raw.length; i++) {
      const line = raw[i].trim();
      if (line.startsWith('{ ')) { header = { index: i, text: line }; continue; }
      if (/^-{4,}$/.test(line)) header = null;
      const flags = [...line.matchAll(/\{(\w+)[^}]*\}/g)].map((m) => m[1]).concat([...line.matchAll(/ \((fractured|desecrated|crafted|implicit|enchant|rune)\)/g)].map((m) => m[1]));
      if (flags.some((f) => /^(implicit|enchant|rune)$/.test(f))) continue;
      let clean = line.replace(/\{[^}]*\}/g, '').replace(/( \((fractured|desecrated|crafted)\))+$/, '').replace(/ [-—] Unscalable Value$/, '');
      if (template(clean) !== shape) continue;
      if (/\(/.test(clean) && !header) clean = rollText(clean, rolled.get(i) ?? 0.5);
      out.push({ index: i, text: plainValue(clean), flags, header });
      at = i + 1;
      break;
    }
  }
  // "Grants Skill" sem marca vem da base, não de um afixo.
  return out.filter((l) => !/^Grants Skill:/.test(l.text) || l.flags.length || l.header);
}

const within = (v, a, b) => v >= a - 1e-6 && v <= b + 1e-6;

/** O mod mais próximo dos valores, para linha que não bate com nenhuma faixa (ex.: valor alterado no jogo). */
function nearest(lines, candidates) {
  let best = null;
  for (const m of candidates) {
    if (m.t.length !== lines.length || m.t.some((l, i) => template(l) !== template(lines[i].text))) continue;
    let off = 0;
    m.t.forEach((l, i) => ranges(l).forEach(([a, b], n) => { const v = valuesOf(lines[i].text)[n]; off += v < a ? a - v : v > b ? v - b : 0; }));
    if (!best || off < best.off) best = { mod: m, off };
  }
  return best;
}

/**
 * Descobre os afixos do item: [{ mod, kind, lines, exact, fractured, desecrated }]. A cópia avançada do jogo diz prefixo e
 * sufixo; sem ela é dedução: o menor conjunto de mods que explica as linhas dentro das vagas, um por grupo (o jogo soma
 * numa linha só dois mods com o mesmo texto). `candidates`: todos os mods que podem estar nesta base.
 */
export function identify(lines, candidates, limit) {
  const flagged = (f) => (x) => x.flags.includes(f) || new RegExp(f, 'i').test(x.header?.text || '');
  const finish = (mod, kind, own, exact) => ({ mod, kind, lines: own, exact, fractured: own.some(flagged('fractured')), desecrated: own.some(flagged('desecrated')) });
  if (lines.some((l) => l.header)) {
    const byHeader = Map.groupBy(lines, (l) => l.header?.index ?? -1 - l.index);
    return [...byHeader.values()].map((own) => {
      const text = own[0].header?.text || '';
      const kind = /(Prefix|Suffix) Modifier/.exec(text)?.[1] || null;
      const name = /"([^"]*)"/.exec(text)?.[1];
      const same = candidates.filter((m) => !kind || m.k === kind || !m.k);
      const hit = nearest(own, same.filter((m) => m.a === name)) || nearest(own, same);
      return finish(hit?.mod || null, kind || hit?.mod.k || null, own, Boolean(kind));
    });
  }

  const at = new Map();
  lines.forEach((l, i) => { const k = template(l.text); if (!at.has(k)) at.set(k, i); });
  const values = lines.map((l) => valuesOf(l.text));
  const options = candidates.filter((m) => m.t.every((l) => at.has(template(l)))).map((m) => {
    const parts = m.t.map((l) => ({ line: at.get(template(l)), range: ranges(l) }));
    return { mod: m, parts, rare: m.d === 'Desecrated' || m.d === 'Bloodmarked' || !m.k ? 0.4 : 0 };
  }).filter((o) => o.parts.every((p) => p.range.every(([a, b], n) => (values[p.line][n] < 0 ? b >= values[p.line][n] : a <= values[p.line][n] + 1e-6))));
  const known = lines.map((_, i) => options.some((o) => o.parts.some((p) => p.line === i)));
  const sum = lines.map((_, i) => values[i].map(() => [0, 0]));
  let best = null;
  let steps = 0;
  const picked = [];
  const settled = (i) => picked.some((o) => o.parts.some((p) => p.line === i)) && values[i].every((v, n) => within(v, ...sum[i][n]));
  const search = (cost) => {
    if (++steps > 30000 || (best && cost >= best.cost)) return;
    const next = lines.findIndex((_, i) => known[i] && !settled(i));
    if (next < 0) { best = { cost, picked: [...picked] }; return; }
    const here = options.filter((o) => o.parts.some((p) => p.line === next) && !picked.some((x) => x.mod.g === o.mod.g)
      && (!o.mod.k || picked.filter((x) => x.mod.k === o.mod.k).length < limit[o.mod.k])
      && !(o.mod.d === 'Desecrated' && !o.parts.some((p) => lines[p.line].flags.includes('desecrated'))));
    const fits = (o) => (o.parts.every((p) => p.range.every(([a, b], n) => within(values[p.line][n], sum[p.line][n][0] + a, sum[p.line][n][1] + b))) ? 1 : 0);
    here.sort((a, b) => fits(b) - fits(a) || a.rare - b.rare || b.mod.l - a.mod.l);
    for (const o of here) {
      const add = (s) => o.parts.forEach((p) => p.range.forEach(([a, b], n) => { sum[p.line][n][0] += a * s; sum[p.line][n][1] += b * s; }));
      add(1);
      picked.push(o);
      // Passou do valor escrito: outro mod somado só pioraria.
      if (!o.parts.some((p) => p.range.some((_, n) => values[p.line][n] >= 0 && sum[p.line][n][0] > values[p.line][n] + 1e-6))) search(cost + 1 + o.rare);
      picked.pop();
      add(-1);
    }
  };
  search(0);

  const out = [];
  if (best) {
    for (const o of best.picked) out.push({ ...finish(o.mod, o.mod.k, o.parts.map((p) => lines[p.line]), true) });
    lines.forEach((l, i) => { if (!known[i]) out.push(finish(null, null, [l], false)); });
  } else {
    for (const l of lines) { const hit = nearest([l], candidates); out.push(finish(hit?.mod || null, hit?.mod.k || null, [l], false)); }
  }
  return out;
}

// ---------- texto do item com a mudança ----------

/** Tira afixos do texto. Linha dividida com um mod que fica guarda a parte dele (estimada pelo meio da faixa). */
export function without(text, affixes, removed) {
  const lines = String(text).replace(/\r\n/g, '\n').trimEnd().split('\n');
  const gone = affixes.filter((a) => removed.has(a));
  const drop = new Set();
  for (const a of gone) {
    if (a.lines[0].header) drop.add(a.lines[0].header.index);
    for (const l of a.lines) {
      const stay = affixes.filter((x) => !removed.has(x) && x.lines.some((y) => y.index === l.index));
      if (!stay.length) { drop.add(l.index); continue; }
      const part = (x) => ranges(x.mod.t.find((y) => template(y) === template(l.text)));
      const mine = affixes.filter((x) => x.lines.some((y) => y.index === l.index)).map(part);
      const kept = stay.map(part);
      const total = valuesOf(l.text);
      const mid = (list, n) => list.reduce((s, r) => s + (r[n][0] + r[n][1]) / 2, 0);
      const left = total.map((v, n) => {
        const guess = (v * mid(kept, n)) / (mid(mine, n) || 1);
        return Math.round(Math.min(kept.reduce((s, r) => s + r[n][1], 0), Math.max(kept.reduce((s, r) => s + r[n][0], 0), guess)));
      });
      const flags = /^(\{[^}]*\})*/.exec(lines[l.index].trim())[0].replace(/\{range:[^}]*\}/g, '');
      lines[l.index] = flags + write(l.text, left);
    }
  }
  return `${lines.filter((_, i) => !drop.has(i)).join('\n')}\n`;
}

export const withLines = (text, added) => `${String(text).trimEnd()}\n${added.join('\n')}\n`;

/** O item não aceita mais mudança: 'Corrupted', 'Mirrored', 'Sanctified' ou null. */
export function sealed(text) {
  return /^(?:Twice )?(Corrupted|Mirrored|Sanctified)\s*$/m.exec(String(text).replace(/\r/g, ''))?.[1] || null;
}

// ---------- essences ----------

/** Nome do tipo de item como os dados das essences escrevem. */
export function essenceType(type, tags) {
  if (type === 'Trap') return 'TrapTool';
  if (type === 'Staff') return tags.has('warstaff') ? 'Warstaff' : 'Staff';
  if (type === 'Shield') return tags.has('buckler') ? 'Buckler' : tags.has('targe') ? 'Targe' : tags.has('crest') ? 'CrestShield' : 'TowerShield';
  return type;
}

/** Raridade que a essence pede: até Greater, item Magic (que vira Rare); Perfect e as especiais, item Rare. */
export const essenceNeeds = (name) => (/^(Lesser |Greater )?Essence of /.test(name) && !/of (Hysteria|Delirium|Horror|Insanity)$/.test(name) ? 'magic' : 'rare');

const EITHER = 'Strength, Dexterity or Intelligence';
/** As essences que servem neste item, uma linha por escolha: [{ name, needs, family }]. */
export function essences(data, type, tags) {
  const key = essenceType(type, tags);
  const out = [];
  for (const e of data.essences) {
    const mod = data.essenceMods[e.m[key]];
    if (!mod) continue;
    const choices = mod.t.some((l) => l.includes(EITHER)) ? ['Strength', 'Dexterity', 'Intelligence'] : [null];
    for (const c of choices) {
      const own = c ? { ...mod, t: mod.t.map((l) => l.replace(EITHER, c)) } : mod;
      // Nível 0: a essence dá o mod sem olhar o item level (não confirmado no jogo).
      out.push({ name: e.n, needs: essenceNeeds(e.n), family: { key: `essence|${e.n}|${c || ''}`, kind: mod.k || null, group: mod.g, tiers: [{ tier: null, mod: { ...own, l: 0 } }] } });
    }
  }
  return out;
}

// ---------- medida (o motor entra por parâmetro; a build nunca é mudada) ----------

const TWO_HANDED = ['Two Hand Mace', 'Two Hand Sword', 'Two Hand Axe', 'Staff', 'Talisman', 'Crossbow', 'Bow'];
const isSquire = (c) => /squire/i.test(c.skill);
export const squireOf = (build) => (build.companions || []).find(isSquire);

/** Slots onde um tipo de item cabe, para quem cola um item que não está na build. */
export function slotsFor(type, build) {
  const weapon = !['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring', 'Belt', 'Flask', 'Charm', 'Jewel', 'Shield', 'Focus', 'Quiver'].includes(type);
  const hands = ['Shield', 'Focus', 'Quiver'].includes(type) ? ['Weapon 2'] : TWO_HANDED.includes(type) || !weapon ? ['Weapon 1'] : ['Weapon 1', 'Weapon 2'];
  const swap = build.config?.useSecondWeaponSet ? ' Swap' : '';
  if (weapon || hands[0] === 'Weapon 2') {
    const out = hands.map((slot) => ({ actor: 'player', slot: slot + swap }));
    if (squireOf(build) && !['Sceptre', 'Wand', 'Focus', 'Quiver'].includes(type)) out.push(...hands.map((slot) => ({ actor: 'squire', slot })));
    return out;
  }
  if (type === 'Ring') return ['Ring 1', 'Ring 2'].map((slot) => ({ actor: 'player', slot }));
  if (type === 'Flask') return ['Flask 1', 'Flask 2'].map((slot) => ({ actor: 'player', slot }));
  if (type === 'Charm') return ['Charm 1', 'Charm 2', 'Charm 3'].map((slot) => ({ actor: 'player', slot }));
  if (type === 'Jewel') return build.items.filter((i) => /^Jewel \d+$/.test(i.slot)).map((i) => ({ actor: 'player', slot: i.slot }));
  const out = [{ actor: 'player', slot: type }];
  if (squireOf(build) && ['Helmet', 'Body Armour', 'Gloves', 'Boots'].includes(type)) out.push({ actor: 'squire', slot: type });
  return out;
}

/** Uma cópia da build com o item no lugar. Item colado de duas mãos esvazia a outra mão, se não era assim que a build jogava. */
export function dressed(build, place, text, type) {
  const copy = structuredClone(build);
  const owner = place.actor === 'squire' ? squireOf(copy) : copy;
  const at = owner.items.findIndex((i) => i.slot === place.slot);
  if (at >= 0) owner.items[at] = { ...owner.items[at], text };
  else owner.items.push({ slot: place.slot, text });
  if (place.pasted && TWO_HANDED.includes(type) && /^Weapon 1/.test(place.slot)) owner.items = owner.items.filter((i) => i.slot !== place.slot.replace('1', '2'));
  return copy;
}

const FIELDS = 'TotalDPS,CombinedDPS,TotalEHP';
/** Dano, dano do Squire e EHP de uma build. Campo que o motor não escreve fica null, nunca zero. */
export function numbers(engine, build, how = 'preview') {
  const r = JSON.parse(engine[how](JSON.stringify(build), FIELDS));
  const squire = (r.minions || []).find((m) => /squire/i.test(m.name))?.output;
  // CombinedDPS soma o dano ao longo do tempo; sem ele, vale o TotalDPS.
  const dps = (o) => (o ? Math.max(o.TotalDPS ?? 0, o.CombinedDPS ?? 0) || null : null);
  return { dps: dps(r.player), squire: dps(squire), ehp: r.player.TotalEHP ?? null, unread: (r.unmodelled || []).map((u) => `${u.source}|${u.what}`) };
}

/** Estado de leitura das `count` últimas linhas do item: quantas o motor não lê. */
export function unreadLines(engine, slot, text, count, level) {
  const lines = JSON.parse(engine.inspect_item(slot, text, level)).lines.filter((l) => l.kind === 'Explicit').slice(-count);
  return lines.filter((l) => l.state === 'unmodelled').length + Math.max(0, count - lines.length);
}

/**
 * Quanto um mod muda. `base`: os números de hoje; `text`: o item já sem o que sai; `start`: as linhas que o motor já não
 * usava. Devolve { state, dps, squire, ehp }, cada um a diferença. `state`: 'ok', 'partial' (parte das linhas não é lida),
 * 'unread' (nenhuma é: não calculado) ou 'unused' (o motor lê a linha, mas nenhuma conta desta build a usa).
 */
export function gain(engine, { build, place, type, text, base, bare, start }, lines) {
  const next = withLines(text, lines);
  const missing = unreadLines(engine, place.slot, next, lines.length, build.level);
  if (missing >= lines.length) return { state: 'unread' };
  const worn = dressed(build, place, next, type);
  const now = numbers(engine, worn);
  const diff = (k, from) => (now[k] == null && from[k] == null ? null : (now[k] ?? 0) - (from[k] ?? 0));
  const out = { state: missing ? 'partial' : 'ok', dps: diff('dps', base), squire: diff('squire', base), ehp: diff('ehp', base) };
  if (['dps', 'squire', 'ehp'].every((k) => !diff(k, bare))) {
    const seen = new Set(start);
    if (numbers(engine, worn, 'trial').unread.some((u) => !seen.has(u))) out.state = 'unused';
  }
  return out;
}
