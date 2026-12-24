// Farm · Minha build, sem página: que provas das medalhas cada mecânica pede, o veredito e o lucro medido. Prova: fits.check.mjs.
// Os limites NÃO ficam aqui: são os de js/medal-rules.js. O que é nosso (leitura, não dado do jogo) é só o mapa MEDALS.
import { CONTENT, judge } from '../../js/medal-rules.js';
import { convert, median } from './session-math.js';

/** Mecânica -> medalhas que ela precisa passar. Lista vazia = mecânica ainda sem levantamento. */
export const MEDALS = {
  breach: ['breach'], expedition: ['expedition'], delirium: ['delirium'], ritual: ['ritual'], abyss: ['abyss'],
  trial_chaos: ['chaos'], sekhemas: ['sekhemas'],
  chefe_mapa: ['mapboss'], pinaculo: ['citadel', 'pinnacle'],
  essence: ['t15', 'mapboss'], rogue_exile: ['t15', 'mapboss'], azmeri: ['t15', 'mapboss'], // um inimigo forte por vez, no meio do mapa
  strongbox: ['t15'], shrine: ['t15'], monstros: ['t15'], atlas: ['t15'], tabuas: ['t15'], itens: ['t15'],
  corrupcao: ['t16'], // o mapa Corrupted soma modificadores: pede a folga do T16
  incursion: [],
};
export const TIERS = ['t5', 't10', 't15', 't16'];
export const ORDER = ['yes', 'near', 'no', 'unknown'];

const RANK = { bad: 0, unknown: 1, near: 2, ok: 3 };
const known = (o, ...names) => names.some((n) => Number.isFinite(o?.[n]));
/** O que cada prova lê. A medalha conta campo ausente como zero; aqui ele vira "não dá para dizer". */
const READS = {
  pool: [['Life']], resist: [['FireResist'], ['ColdResist'], ['LightningResist']],
  hits: ['Physical', 'Fire', 'Cold', 'Lightning'].map((x) => [`${x}MaximumHitTaken`]),
  recovery: [['LifeRegenRecovery']], speed: [['EffectiveMovementSpeedMod']],
  avoid: [['EvadeChance'], ['EffectiveBlockChance', 'BlockChance']],
};

/** Os números que faltam para esta prova, pelo nome do motor. */
function absent(proof, r, build) {
  if (proof.id === 'level') return Number.isFinite(build.level) ? [] : ['level'];
  if (proof.id === 'kill') {
    if (proof.state === 'ok' || proof.state === 'unknown') return [];
    const lost = r.minions.filter((m) => !known(m.output, 'PackTotalDPS', 'TotalDPS')).map((m) => `${m.name || 'Minion'}: TotalDPS`);
    return known(r.player, 'CombinedDPS', 'TotalDPS', 'AverageDamage') ? lost : ['CombinedDPS', ...lost];
  }
  return (READS[proof.id] || []).filter((names) => !known(r.player, ...names)).map((names) => names[0]);
}

const verdict = (proofs) => {
  const has = (s) => proofs.some((p) => p.state === s);
  return has('bad') ? 'no' : has('unknown') || !proofs.length ? 'unknown' : has('near') ? 'near' : 'yes';
};

/** Mede as medalhas que a aba usa: id -> { content, proofs, state }. `run` e `tables` como em medal-rules.js. */
export function measure(build, run, tables) {
  const used = new Set([...TIERS, ...Object.values(MEDALS).flat()]);
  const key = (area, foe, penalty = -60) => `${area}|${foe}|${penalty}`;
  const wanted = new Set(CONTENT.filter((c) => used.has(c.id)).map((c) => key(c.area, c.foe, c.penalty)));
  const results = new Map();
  const spy = (config) => {
    const k = key(config.enemyLevel, config.enemyIsBoss, config.resistancePenalty);
    if (!wanted.has(k)) return { player: {}, minions: [] }; // campanha e Uber: a aba não mostra, não gasta cálculo
    if (!results.has(k)) results.set(k, run(config));
    return results.get(k);
  };
  return new Map(judge(build, spy, tables).filter((m) => used.has(m.content.id)).map(({ content, proofs }) => {
    const r = results.get(key(content.area, content.foe, content.penalty));
    const list = proofs.map((p) => {
      const missing = absent(p, r, build);
      return { ...p, content, missing, state: missing.length ? 'unknown' : p.state };
    });
    return [content.id, { content, proofs: list, state: verdict(list) }];
  }));
}

/** O veredito de uma mecânica: de cada prova vale a pior entre as medalhas dela. null = não depende da build. */
export function fit(mechanic, medals) {
  if (mechanic.group === 'mercado') return null;
  const ids = MEDALS[mechanic.id] || [];
  const worst = new Map();
  for (const id of ids) for (const p of medals.get(id)?.proofs || []) {
    if (!worst.has(p.id) || RANK[p.state] <= RANK[worst.get(p.id).state]) worst.set(p.id, p);
  }
  const proofs = [...worst.values()];
  const state = verdict(proofs);
  const decides = { no: 'bad', near: 'near', unknown: 'unknown' }[state];
  // `first`: a primeira que decide, na ordem da medalha. `why`: os números da linha.
  const first = proofs.find((p) => p.state === decides) || null;
  const why = first ? [first] : ['hits', 'avoid', 'kill'].map((id) => worst.get(id)).filter(Boolean);
  return { state, medals: ids, proofs, first, why, others: first ? proofs.filter((p) => p !== first && p.state === decides) : [] };
}

const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const OUT = ['descartada', 'invalidada'];

/** Estratégias da mecânica e a melhor mediana medida: { strategies, best: { strategy, league, coin, median, n, div } | null }. */
export function mine(mechanic, strategies, sessions, name = mechanic.name) {
  const all = strategies.filter((s) => s?.name);
  const own = all.filter((s) => (s.mechanics || []).includes(mechanic.id));
  const taken = new Set(all.map((s) => plain(s.name)));
  const names = new Set(own.map((s) => plain(s.name)));
  const starts = [mechanic.name, name].map(plain);
  const belongs = (s) => { // sem estratégia com esse nome, vale a sessão que começa pelo nome da mecânica
    const x = plain(s.strategy);
    return names.has(x) || (!taken.has(x) && starts.some((m) => x === m || x.startsWith(`${m} `)));
  };
  const boards = new Map();
  for (const s of sessions) {
    if (!Number.isFinite(s?.perHour) || !belongs(s)) continue;
    const key = JSON.stringify([plain(s.strategy), s.league || '', s.coin]);
    const b = boards.get(key) || { strategy: s.strategy.trim(), league: s.league || '', coin: s.coin, list: [], last: '', rates: {} };
    b.list.push(s.perHour);
    if (String(s.date || '') >= b.last) { b.last = String(s.date || ''); b.rates = s.rates || {}; }
    boards.set(key, b);
  }
  const measured = [...boards.values()].map(({ list, rates, ...b }) => ({ ...b, n: list.length, median: median(list), div: convert(median(list), b.coin, 'div', rates) }));
  // Só a liga jogada por último: preço de liga velha não ordena a de agora.
  const league = measured.reduce((a, b) => (b.last > a.last ? b : a), { last: '' }).league;
  const best = measured.filter((b) => b.league === league).sort(byProfit)[0] || null;
  return { strategies: own.filter((s) => !OUT.includes(s.state)), best };
}

/** Maior lucro primeiro, em div; o que não dá para converter vem depois, depois o não medido, e prejuízo medido por último. */
export function byProfit(a, b) {
  const level = (x) => (!x ? 2 : x.median < 0 ? 3 : x.div == null ? 1 : 0);
  return level(a) - level(b) || (a?.div != null && b.div != null ? b.div - a.div : 0);
}

const place = (row) => (row.result ? ORDER.indexOf(row.result.state) : ORDER.length); // o que não depende da build fica no fim

/** As linhas da tela. Mecânicas com as mesmas medalhas e sem nada seu ficam numa linha só, em vez de repetir o motivo. */
export function lines(mechanics, medals, strategies, sessions, nameOf = (m) => m.name) {
  const rows = [], shared = new Map();
  for (const m of mechanics) {
    const own = mine(m, strategies, sessions, nameOf(m)), result = fit(m, medals);
    const key = result?.medals.join('+');
    if (key && !own.best && !own.strategies.length) {
      const same = shared.get(key);
      if (same) { same.items.push({ mechanic: m, ...own }); continue; }
      shared.set(key, { id: m.id, result, items: [] });
      rows.push(shared.get(key));
      shared.get(key).items.push({ mechanic: m, ...own });
    } else rows.push({ id: m.id, result, items: [{ mechanic: m, ...own }] });
  }
  return rows.sort((a, b) => place(a) - place(b) || byProfit(a.items[0].best, b.items[0].best));
}

/** A mesma prova, com os mesmos números, segurando a maior parte do grupo: a tela diz uma vez só. { proof, n } ou null. */
export function blocker(rows) {
  const count = new Map();
  for (const { result } of rows) {
    const p = result?.first;
    if (!p) continue;
    const key = `${p.id}|${p.text}|${p.fix}`, c = count.get(key) || { proof: p, key, n: 0 };
    c.n++;
    count.set(key, c);
  }
  const top = [...count.values()].sort((a, b) => b.n - a.n)[0];
  return top && top.n >= 3 && top.n * 2 > rows.length ? top : null;
}
/** O que a linha mostra: { why, rest, shared, next }. Com o motivo comum já dito em cima, o próximo que não passa. */
export function told(result, common) {
  const p = result.first;
  if (!common || !p || `${p.id}|${p.text}|${p.fix}` !== common.key) return { why: result.why, next: p, rest: result.others, shared: false };
  const left = result.proofs.filter((x) => x !== p && x.state !== 'ok').sort((a, b) => RANK[a.state] - RANK[b.state]);
  const why = left.length ? [left[0]] : ['hits', 'avoid', 'kill'].map((id) => result.proofs.find((x) => x.id === id && x !== p)).filter(Boolean);
  return { why, next: left[0] || null, rest: left.slice(1), shared: true };
}

/** Há dano principal para medir? Grupo principal com gem, ou um minion próprio (Squire). */
export const hasMain = (build) => {
  const g = build.skills?.[(build.main?.group || 1) - 1];
  return Boolean(g && g.enabled !== false && g.gems?.some((x) => x.name && x.enabled !== false)) || (build.companions || []).some((c) => c.enabled !== false);
};
