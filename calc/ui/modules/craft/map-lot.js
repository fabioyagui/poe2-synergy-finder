// Um lote por produto e rota. Só a receita efetivamente recebida entra no saldo.
export const products = {
  breach: 'Breach Tablet', t15: 'Waystone T15', ritual: 'Ritual Tablet',
  delirium: 'Delirium Tablet', abyss: 'Abyss Tablet',
};
export const orbs = { alch: 'Orb of Alchemy', regal: 'Regal Orb', ex: 'Exalted Orb', chaos: 'Chaos Orb' };

export function number(raw) {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const s = String(raw).trim().replace(',', '.');
  return /^(?:\d+\.?\d*|\.\d+)$/.test(s) && Number(s) <= 1e9 ? Number(s) : null;
}

// Custos de insumos no retrato local. As cotações de venda de mapas e tablets são sempre do jogador.
export function quotes(data) {
  const c = number(data?.rates?.chaos?.at(-1)), e = number(data?.rates?.ex?.at(-1));
  const per = (key) => number(data?.items?.find(row => row.name === orbs[key])?.line?.at(-1));
  const round = v => v > 0 ? Number(v.toFixed(6)) || null : null;
  return { div: c || null, ex: c && e ? round(c / e) : null, alch: round(per('alch') * c), regal: round(per('regal') * c) };
}

export function recipe(id, magic) {
  if (!Object.hasOwn(products, id)) throw new RangeError(id);
  // Magic com dois afixos. Os Tablets de quatro mods exigem ambas as passivas.
  const ex = (id === 't15' ? 2 : 0) + (magic ? 1 : 0);
  return { [magic ? 'regal' : 'alch']: 1, ...(ex ? { ex } : {}), chaos: 0 };
}

export function lot(id, magic, p, defaults = {}) {
  const blank = x => x == null || x === '';
  const opt = (x, d) => blank(x) ? d : number(x);
  const n = number(p.count), rate = key => key === 'chaos' ? 1 : opt(p[key], defaults[key]);
  if (!Number.isInteger(n) || n < 1) return { error: 'count' };
  const money = (key, optional = false) => {
    if (optional && blank(p[key])) return 0;
    const amount = number(p[key]), unit = p[key + 'Unit'] || 'chaos';
    if (amount === null || !['chaos', 'ex', 'div'].includes(unit)) return null;
    if (!amount) return 0;
    return rate(unit) > 0 ? amount * rate(unit) : null;
  };
  const quantities = {}, costs = {};
  for (const [key, each] of Object.entries(recipe(id, magic))) {
    const q = opt(p['qty_' + key], n * each);
    const price = rate(key);
    if (!Number.isInteger(q)) return { error: 'quantity' };
    if (q && !(price > 0)) return { error: 'quote' };
    quantities[key] = q;
    costs[key] = q ? q * price : 0;
  }
  const extra = money('extra', true);
  if (extra == null) return { error: 'extra' };
  const craft = Object.values(costs).reduce((a, b) => a + b, extra);
  const common = { quantities, costs, craft, div: rate('div') || null };
  const base = money('base');
  if (base == null) return { ...common, error: 'base' };
  const cost = craft + n * base;
  const out = { ...common, cost, unit: cost / n };
  const sold = opt(p.sold, 0), received = money('received', true);
  if (!Number.isInteger(sold) || sold > n || received == null || (!sold && received > 0) || (sold > 0 && blank(p.received))) {
    out.realError = true;
  } else {
    out.balance = received - cost;
    out.left = n - sold;
  }
  // O cenário vale para o lote todo. Não somar vendas realizadas outra vez.
  const price = money('price'), goal = money('goal', true);
  if (!(price > 0) || goal == null) return { ...out, error: 'price' };
  out.needed = Math.ceil((cost + goal) / price - 1e-10);
  const hits = number(p.hits);
  if (!Number.isInteger(hits) || hits > n) return { ...out, error: 'hits' };
  out.profit = price * hits - cost;
  out.targetMet = out.profit >= goal - 1e-9;
  out.cap = (price * hits - craft - goal) / n;
  out.floor = hits ? (cost + goal) / hits : null;
  return out;
}
