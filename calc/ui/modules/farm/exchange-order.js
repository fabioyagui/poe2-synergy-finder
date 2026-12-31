// Favoritos da Currency Exchange em inglês. A lista pede Chaos como moeda de referência.
const byName = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });
const extractionLast = row => Number(row.name === 'Orb of Extraction');

// The acquisition cost needs the ask. Augment revenue needs the bid.
// A missing side must not turn a seller's asking price into projected income.
export function exchangeQuote(name, sides, legacy, fallback) {
  const buying = name === 'Orb of Extraction';
  const desired = buying ? sides?.buy : sides?.sell;
  if (desired?.none) return { value: null, source: buying ? 'unavailable' : 'noBuyer' };
  if (desired?.unit === 'chaos') return { value: desired.div, source: buying ? 'buy' : 'sell' };
  if (sides?.sell?.unit === 'chaos' || sides?.buy?.unit === 'chaos')
    return { value: null, source: buying ? 'needBuy' : 'needSell' };
  if (legacy?.div > 0) return { value: legacy.div, source: 'divine' };
  return { value: fallback, source: 'reference' };
}

export function exchangeChecklist(rows) {
  const ordered = [...rows].sort((a, b) => extractionLast(a) - extractionLast(b) || byName.compare(a.name, b.name));
  const pending = ordered.filter(row => !row.done);
  return { ordered, next: pending[0], remaining: pending.length };
}

// The overlay has space for 24 rows. Always keep the selected recipe and the preset runes.
export function exchangeNames(extras, ranked, withOrb = true) {
  return [...new Set([...(withOrb ? ['Orb of Extraction'] : []), ...extras, ...ranked])]
    .filter(n => n && !['Chaos Orb', 'Divine Orb', 'Exalted Orb'].includes(n)).slice(0, 24);
}

// listAt and the overlay work in units of the displayed currency, including order book prices.
export function chaosSides(sides, rate) {
  if (!(rate > 0)) return {};
  return Object.fromEntries(Object.entries(sides ?? {}).map(([k, x]) => [k, {
    ...x, div: x.chaos ?? (x.div > 0 ? x.div / rate : null),
    book: x.book?.map(([v, stock]) => [v / rate, stock]),
  }]));
}

export function chaosRow(row, rate) {
  if (!row) return row;
  const convert = v => v > 0 && rate > 0 ? v / rate : null;
  return { ...row, div: convert(row.div), ref: convert(row.ref), sides: chaosSides(row.sides, rate) };
}
