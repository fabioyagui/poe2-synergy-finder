// Favoritos da Currency Exchange em inglês. A lista pede Chaos como moeda de referência.
const byName = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });
const extractionLast = row => Number(row.name === 'Orb of Extraction');

// The acquisition cost needs the ask. Augment revenue needs the bid.
// A missing side must not turn a seller's asking price into projected income.
export function exchangeQuote(name, sides, divine, fallback) {
  const buying = name === 'Orb of Extraction';
  const desired = buying ? sides?.buy : sides?.sell;
  if (desired?.none) return { value: null, source: buying ? 'unavailable' : 'noBuyer' };
  if (desired?.unit === 'chaos') return { value: desired.div, source: buying ? 'buy' : 'sell' };
  if (sides?.sell || sides?.buy || divine?.sell || divine?.buy || divine?.div > 0)
    return { value: null, source: buying ? 'needBuy' : 'needSell' };
  return { value: fallback, source: 'reference' };
}

// As taxas não tomam o lugar de nenhum dos 32 favoritos. O leitor guarda cada
// par na moeda de maior valor. Ao comprar 1 Divine, por exemplo, vendemos Chaos
// e pagamos 1 / sell em Chaos. O preço de revenda depende do outro lado.
const DIV = 'Divine Orb', CHAOS = 'Chaos Orb', EX = 'Exalted Orb';
const ratePairs = [
  { name: 'Divine / Chaos', larger: DIV, smaller: CHAOS, base: 'div', unit: 'chaos', want: DIV, have: CHAOS },
  { name: 'Chaos / Exalted', larger: CHAOS, smaller: EX, base: 'chaos', unit: 'ex', want: EX, have: CHAOS },
  { name: 'Divine / Exalted', larger: DIV, smaller: EX, base: 'div', unit: 'ex', want: DIV, have: EX },
];

/** Cotações diretas da sessão atual. A lista de Extração expira em uma hora, como as demais leituras dela. */
export function exchangeRates(game, now = Date.now() / 1000) {
  if (!game?.flip) return [];
  const cutoff = Math.max(game.since || 0, now - 3600);
  const fresh = p => p?.at >= cutoff && p.at <= now + 5 &&
    (p.none || (Number.isFinite(p.price) && p.price > 0)) ? p : null;
  const inverse = p => !p || p.none || p.far ? null : 1 / p.price;
  return ratePairs.map(pair => {
    const raw = game.flip[pair.smaller]?.[pair.base];
    const bid = fresh(raw?.sell), ask = fresh(raw?.buy);
    const crossed = bid && ask && !bid.none && !ask.none && bid.price > ask.price;
    const far = !!(bid?.far || ask?.far || crossed);
    return { ...pair, buy: crossed ? null : inverse(bid), sell: crossed ? null : inverse(ask),
      done: !!(bid && ask && !far), none: !!(bid?.none || ask?.none), far };
  });
}

export function exchangeChecklist(rows, rates = []) {
  const ordered = [...rates, ...[...rows].sort((a, b) => extractionLast(a) - extractionLast(b) || byName.compare(a.name, b.name))];
  const pending = ordered.filter(row => !row.done);
  return { ordered, next: pending[0], remaining: pending.length };
}

export const CHECKLIST_LIMIT = 32;
export const ASSAULT = "Opiloti's Soul Core of Assault";

// Conversions are estimates. Never change the actual Chaos quote or the cap used by trade.
export function divineEquivalent(chaos, rate) {
  if (!Number.isFinite(chaos) || Math.abs(chaos) <= 500 + 1e-8 || !Number.isFinite(rate) || rate <= 0) return null;
  return Math.round(chaos * rate * 100) / 100;
}

// Keep the recipe runes and the requested core before filling the remaining places by price.
export function exchangeNames(extras, ranked, withOrb = true) {
  return [...new Set([...(withOrb ? ['Orb of Extraction'] : []), ...extras,
    ...(ranked.includes(ASSAULT) ? [ASSAULT] : []), ...ranked])]
    .filter(n => n && !['Chaos Orb', 'Divine Orb', 'Exalted Orb'].includes(n)).slice(0, CHECKLIST_LIMIT);
}

// listAt and the overlay work in units of the displayed currency, including order book prices.
export function chaosSides(sides, rate) {
  if (!(rate > 0)) return {};
  return Object.fromEntries(Object.entries(sides ?? {}).filter(([, x]) => x.unit === 'chaos' || x.chaos != null).map(([k, x]) => [k, {
    ...x, div: x.chaos ?? null,
    book: x.book?.map(([v, stock]) => [v / rate, stock]),
  }]));
}

export function chaosRow(row, rate) {
  if (!row) return row;
  const convert = v => v > 0 && rate > 0 ? v / rate : null;
  const sides = chaosSides(row.sides, rate);
  const side = row.name === 'Orb of Extraction' ? 'buy' : 'sell';
  const direct = rate > 0 ? row.chaos ?? sides[side]?.div ?? null : null;
  return { ...row, div: direct, done: row.done && (direct != null || !!sides[side]?.none), ref: convert(row.ref), sides };
}
