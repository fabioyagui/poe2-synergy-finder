// Só os anúncios que o Companion observou. "gone" não distingue venda de retirada.
const positive = n => Number.isFinite(n) && n > 0;

function currentDiv({ amount, unit }, rate, chaosDiv) {
  if (!positive(amount)) return null;
  // O campo div da oferta usa o câmbio da primeira observação desse preço.
  const value = unit === 'div' ? amount :
    unit === 'ex' && positive(rate) ? amount / rate :
    unit === 'chaos' && positive(chaosDiv) ? amount * chaosDiv : null;
  return positive(value) ? value : null;
}

/** Tempos em segundos. count/last abrangem o recorte inteiro, mesmo sem preço.
 * O estoque atual é desconhecido. recent conta anúncios vistos nos últimos 15 min
 * sem indicação explícita de indisponibilidade e affordable aplica o teto atual. */
export function activity(rows, { name, league, now, ceiling, rate, chaosDiv, quantity }) {
  const ids = new Map();
  for (const row of rows) {
    if (!league || !name || row?.league !== league || !Array.isArray(row.augments) || !row.augments.includes(name)) continue;
    if (quantity && row.augments.filter(n => n === name).length !== quantity) continue;
    if (typeof row.id !== 'string' || !row.id.trim() || !positive(row.last_seen) || row.last_seen > now) continue;
    if (row.gone != null && (!positive(row.gone) || row.gone < row.last_seen || row.gone > now)) continue;
    // Uma observação posterior pode ter reaberto o mesmo anúncio.
    const old = ids.get(row.id);
    const stamp = row.gone ?? row.last_seen;
    if (old && (old.stamp > stamp || (old.stamp === stamp && old.gone != null))) continue;
    ids.set(row.id, { ...row, stamp, price: currentDiv(row, rate, chaosDiv) });
  }

  const priced = Number.isFinite(ceiling) && ceiling >= 0;
  const within = p => p != null && p <= ceiling * (1 + Number.EPSILON);
  const result = { count: ids.size, last: null, recent: 0, low: null, affordable: priced ? 0 : null, burst: null };
  const gone = [];
  for (const row of ids.values()) {
    result.last = Math.max(result.last ?? 0, row.last_seen);
    if (row.gone != null) {
      if (row.gone >= now - 86400) gone.push(row);
    } else if (row.last_seen >= now - 900) {
      result.recent++;
      if (row.price != null) result.low = Math.min(result.low ?? Infinity, row.price);
      if (priced && within(row.price)) result.affordable++;
    }
  }

  // Última janela móvel de cinco minutos com ao menos três IDs distintos.
  gone.sort((a, b) => b.gone - a.gone);
  const i = gone.findIndex((row, n) => n + 2 < gone.length && row.gone - gone[n + 2].gone <= 300);
  if (i < 0) return result;
  const at = gone[i].gone;
  const group = gone.slice(i).filter(row => row.gone >= at - 300);
  const values = group.map(row => row.price).filter(positive);
  result.burst = {
    count: group.length, at,
    already: group.filter(row => positive(row.first_seen) && row.first_seen <= row.last_seen &&
      row.gone - row.first_seen <= 1).length,
    low: values.length ? Math.min(...values) : null,
    high: values.length ? Math.max(...values) : null,
    affordable: priced ? values.filter(within).length : null,
  };
  return result;
}

// Target for an intact piece, conditional on finding a buyer. Do not mix the two books.
export function resaleTarget(market, name, quantity, chaosDiv) {
  const c = market.seen?.[name]?.sell, d = market.divine?.[name]?.sell;
  const chaos = c?.unit === 'chaos' && !c.none && positive(c.chaos) && positive(chaosDiv);
  const point = chaos ? c : positive(d?.div) && !d.none ? d : null;
  if (!point) return null;
  const unitPrice = chaos ? point.chaos : point.div;
  const total = unitPrice * quantity;
  const stock = point.book?.[0]?.[0] === unitPrice ? point.book[0][1] : null;
  return { chaos, point, total, div:chaos ? total * chaosDiv : total, stock };
}
