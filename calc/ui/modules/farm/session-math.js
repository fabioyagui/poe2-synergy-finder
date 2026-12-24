// A conta da sessão, sem página: tempo, conversão de moeda e lucro por hora. Prova: check.mjs.

/** "1,5", "1.5", " 12 " -> número; vazio ou texto -> null. Uma vírgula ou um ponto é sempre a casa decimal. */
export function number(text) {
  const s = String(text ?? '').trim().replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : null;
}

/** Quanto tempo a sessão correu, em ms: o que já somou mais o trecho aberto. */
export const elapsed = (s, now = Date.now()) => s.ran + (s.since == null ? 0 : Math.max(0, now - s.since));

/** Valor em outra moeda. `rates`: quantos chaos e quantos exalted valem 1 divine. Sem a cotação, null: não se adivinha. */
export function convert(value, from, to, rates = {}) {
  if (value == null) return null;
  if (from === to) return value;
  const per = (coin) => (coin === 'div' ? 1 : rates[coin] > 0 ? rates[coin] : null);
  const a = per(from), b = per(to);
  return a && b ? (value / a) * b : null;
}

/** Valor de uma linha na moeda da sessão, ou null quando falta preço ou cotação. Custo "por mapa" vezes os mapas. */
export function lineValue(e, s) {
  if (e.price == null || e.qty == null) return null;
  return convert(e.price * e.qty * (e.each ? s.marks.length : 1), e.coin, s.coin, s.rates);
}

/** Custo, receita, o que está parado e o que ficou sem valor. Item parado não entra na receita. */
export function totals(s) {
  const out = { cost: 0, revenue: 0, stuck: 0, unpriced: [] };
  for (const e of s.entries) {
    const v = lineValue(e, s);
    if (v == null) out.unpriced.push(e);
    else out[e.kind === 'cost' ? 'cost' : e.stuck ? 'stuck' : 'revenue'] += v;
  }
  out.profit = out.revenue - out.cost;
  return out;
}

/** Lucro por hora; null com menos de um segundo. */
export const perHour = (profit, ms) => (ms >= 1000 ? (profit * 3600000) / ms : null);

/** Tempo de cada mapa, em ms: a diferença entre as marcas (tempo corrido, sem as pausas). */
export const rounds = (s) => s.marks.map((m, i) => m - (i ? s.marks[i - 1] : 0));

export function median(list) {
  if (!list.length) return null;
  const v = [...list].sort((a, b) => a - b), m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** A sessão que vai para o histórico. `minutes` é o tempo conferido por quem jogou. */
export function finish(s, { minutes, source, notes, date }) {
  const sum = totals(s);
  return {
    id: s.id, date, strategy: s.strategy.trim(), league: s.league.trim(), build: s.build.trim(), coin: s.coin, rates: { ...s.rates },
    minutes, rounds: s.marks.length, cost: sum.cost, revenue: sum.revenue, stuck: sum.stuck, unpriced: sum.unpriced.length,
    perHour: perHour(sum.profit, minutes * 60000), source, notes, entries: s.entries,
  };
}

/** Junta duas listas pelo id, a mais nova primeiro. */
export function merge(a, b) {
  const all = new Map([...a, ...b].map((x) => [x.id, x]));
  return [...all.values()].sort((x, y) => (y.date + y.id).localeCompare(x.date + x.id));
}

/** Só o que tem a forma de uma sessão entra de um arquivo. */
export const valid = (x) => Boolean(x) && typeof x.id === 'string' && typeof x.strategy === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.date)
  && ['div', 'chaos', 'ex'].includes(x.coin) && typeof x.league === 'string' && Array.isArray(x.entries)
  && ['minutes', 'cost', 'revenue'].every((k) => Number.isFinite(x[k])) && (x.perHour === null || Number.isFinite(x.perHour));

/** Linhas da tabela do Finder (private/farm/sessoes.md), com as mesmas colunas de src/farm/service.py. */
export function toFinder(list) {
  const n = (v) => String(Math.round(v * 1000) / 1000);
  const cell = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
  return list.map((s) => `| ${[s.date, s.league, s.strategy, s.build, `${n(s.minutes)} min`, s.rounds || '', `${n(s.cost)} ${s.coin}`, `${n(s.revenue)} ${s.coin}`,
    `${(s.perHour ?? 0).toFixed(2)} ${s.coin}/h`, s.source, s.notes].map(cell).join(' | ')} |`).join('\n');
}
