// Ange: uma compra, uma venda e a troca direta de volta à moeda inicial.
// Cada mercado tem dois lados próprios. Nunca estimamos um lado a partir do outro.
const currency = { div: 'Divine Orb', chaos: 'Chaos Orb', ex: 'Exalted Orb' };
const units = Object.keys(currency), bases = new Set(Object.values(currency));
const positive = n => Number.isFinite(n) && n > 0;
const fresh = (at, now, ttl) => positive(at) && at <= now + 5 && now - at <= ttl;
// Corrige apenas ruído de ponto flutuante (p.ex. 0,14 × 100). Não arredondar a cotação.
function snap(n) {
  const near = Math.round(n);
  return Math.abs(n - near) <= Math.min(1e-8, Math.abs(n) * Number.EPSILON * 4) ? near : n;
}

/** Preço por item e estoque desse lado no melhor preço, em itens. Sem livro válido, estoque desconhecido. */
export function quote(flip, name, unit, side, { now = Date.now() / 1000, ttl = 300 } = {}) {
  if (!units.includes(unit) || !['buy', 'sell'].includes(side) || !positive(now) || !positive(ttl)) return null;
  const pair = flip?.[name]?.[unit], point = pair?.[side];
  const valid = p => p && !p.none && !p.far && positive(p.price) && fresh(p.at, now, ttl);
  if (!valid(point)) return null;
  if (valid(pair.buy) && valid(pair.sell) && pair.sell.price > pair.buy.price) return null;
  const { price, at, book, bookAt } = point;
  const top = Array.isArray(book) && Array.isArray(book[0]) ? book[0] : null;
  // Os preços de livros antigos foram gravados com 5 algarismos significativos.
  const current = top && fresh(bookAt ?? at, now, ttl) && positive(top[0]) &&
    (top[0] === price || top[0] === Number(price.toPrecision(5)));
  const stock = current && Number.isSafeInteger(top[1]) && top[1] >= 0 ? top[1] : null;
  return { price, at: stock == null ? at : Math.min(at, bookAt ?? at), stock };
}

/** Depois de vender por "to", quantas unidades de "from" se obtêm por cada "to"? */
export function fxQuote(flip, from, to, options) {
  if (from === to || !units.includes(from) || !units.includes(to)) return null;
  // A moeda de cotação é a primeira da ordem div > chaos > ex.
  if (units.indexOf(from) < units.indexOf(to)) return quote(flip, currency[to], from, 'sell', options);
  const q = quote(flip, currency[from], to, 'buy', options);
  if (!q || !positive(1 / q.price)) return null;
  return { at: q.at, price: 1 / q.price, outputStock: q.stock,
    stock: q.stock == null ? null : Math.floor(snap(q.stock * q.price)) };
}

const checkStock = (stock, needed) => stock == null ? 'unknown' : stock < needed ? 'short' : 'ok';
/** Simulação isolada. A taxa é o que a Ange paga na moeda inicial por 1 da moeda de saída. */
export function simulate(buy, sell, fx, quantity) {
  if (![buy, sell, fx].every(positive) || !Number.isSafeInteger(quantity) || quantity < 1) return null;
  return settle({ price: buy }, { price: sell }, { price: fx }, quantity);
}

/** Campos literais da Ange, na ordem da operação. O terceiro par serve também para medir o retorno. */
export function steps(flip, { name, from, to }, options) {
  return [
    { want: name, have: currency[from], q: quote(flip, name, from, 'buy', options) },
    { want: currency[to], have: name, q: quote(flip, name, to, 'sell', options) },
    { want: currency[from], have: currency[to], q: fxQuote(flip, from, to, options) },
  ];
}

/** Equivalent for comparison only. To cover a loss we must buy back the missing currency. */
export function equivalent(flip, amount, unit, target, options) {
  if (!Number.isFinite(amount) || !units.includes(unit) || !units.includes(target)) return null;
  if (unit === target || !amount) return amount;
  const rate = amount > 0 ? fxQuote(flip, target, unit, options) : fxQuote(flip, unit, target, options);
  return rate ? snap(amount > 0 ? amount * rate.price : amount / rate.price) : null;
}

/** First the selected route. Then fill in other direct markets, so all six directions can be compared. */
export function guide(flip, target, options) {
  const { name, from, to } = target;
  const plan = steps(flip, target, options);
  const third = units.find(u => u !== from && u !== to);
  const all = [...plan, steps(flip, { name, from: third, to }, options)[0],
    ...[from, to].map(unit => steps(flip, { name, from: unit, to: third }, options)[2])];
  return all.map(step => {
    const reverse = Object.values(currency).includes(step.want) && Object.values(currency).includes(step.have)
      ? fxQuote(flip, fromCode(step.have), fromCode(step.want), options)
      : step.want === name ? quote(flip, name, fromCode(step.have), 'sell', options)
        : quote(flip, name, fromCode(step.want), 'buy', options);
    return { ...step, reverse };
  });
}
const fromCode = name => units.find(u => currency[u] === name);

function settle(buy, sell, exchange, quantity) {
  const cost = Math.ceil(snap(buy.price * quantity));
  const sale = Math.floor(snap(sell.price * quantity));
  const returned = Math.floor(snap(sale * exchange.price));
  if (cost <= 0 || ![cost, sale, returned].every(Number.isSafeInteger)) return null;
  const stockLegs = [checkStock(buy.stock, quantity), checkStock(sell.stock, quantity),
    exchange.outputStock != null ? checkStock(exchange.outputStock, returned) : checkStock(exchange.stock, sale)];
  const stock = stockLegs.includes('short') ? 'short' : stockLegs.includes('unknown') ? 'unknown' : 'ok';
  return { quantity, cost, sale, returned, profit: returned - cost, roi: 100 * (returned - cost) / cost, stock, stockLegs };
}

// O primeiro lote positivo não é necessariamente múltiplo do preço unitário.
function minimum(buy, sell, exchange) {
  for (let q = 1; q <= 1000; q++) {
    const lot = settle(buy, sell, exchange, q);
    if (!lot || lot.stock === 'short') break;
    if (lot.profit > 0) return q;
  }
  return null;
}

/** As seis direções possíveis, inclusive as que dão prejuízo. Custo e lucro na moeda inicial, venda na outra. */
export function routes(flip, { now = Date.now() / 1000, ttl = 300, quantity = 1 } = {}) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) return [];
  const result = [], options = { now, ttl };
  for (const from of units) for (const to of units) {
    const exchange = fxQuote(flip, from, to, options);
    if (!exchange) continue;
    for (const name of Object.keys(flip ?? {})) {
      if (!name.trim() || bases.has(name)) continue;
      const buy = quote(flip, name, from, 'buy', options);
      const sell = quote(flip, name, to, 'sell', options);
      if (!buy || !sell) continue;
      const lot = settle(buy, sell, exchange, quantity);
      const theoreticalRoi = 100 * (snap(sell.price * exchange.price / buy.price) - 1);
      if (!lot || !Number.isFinite(theoreticalRoi)) continue;
      result.push({ name, from, to, buy: buy.price, sell: sell.price, fx: exchange.price,
        age: Math.max(0, Math.ceil(now - Math.min(buy.at, sell.at, exchange.at))),
        theoreticalRoi, minQuantity: theoreticalRoi > 0 ? minimum(buy, sell, exchange) : null, ...lot });
    }
  }
  return result.sort((a, b) => b.roi - a.roi || a.age - b.age || a.name.localeCompare(b.name));
}
