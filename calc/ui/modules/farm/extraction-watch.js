// The Trade Companion already saves observed listings. Only read its local history.
import { h, fill } from '../../js/dom.js';
import { locale } from '../../js/i18n.js';
import { load, store } from './common.js';
import { activity, resaleTarget } from './extraction-activity.js';
import { estimate, listingDiv, recipes } from './extraction-combos.js';

const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
const stamp = new Intl.DateTimeFormat(locale, { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
const when = at => stamp.format(at * 1000);
const watchKey = 'resale-augment';
const purchases = new Map();
const limit = 250;
let cancel, cached;

async function observed(name, signal) {
  const r = await fetch('/local/farm/buys', {
    method:'POST', signal, headers:{ 'Content-Type':'application/json', 'X-Hideout':'farm' },
    body:JSON.stringify({ op:'offers', q:name, state:'all', order:'new', limit }),
  });
  const data = r.ok ? await r.json() : null;
  if (!data?.ok || !Array.isArray(data.rows)) throw Error('offers');
  return { rows:data.rows, truncated:data.found > data.rows.length };
}

export function resaleWatch({ market, list, config, editing, picture, t }) {
  cancel?.();
  const names = list.filter(a => !a.bound).map(a => a.name).sort();
  if (!names.length) return null;
  const { rate, chaosDiv, cost, tool, margin } = config;
  const { league } = market;
  const saved = load(watchKey, 'Idol of Ralakesh');
  let name = names.includes(saved) ? saved : names[0];
  const price = h('input', { type:'text', inputMode:'decimal', autocomplete:'off', placeholder:t('Valor'),
    'aria-label':t('Preço pago pela peça'), oninput:reprice });
  const unit = h('select', { 'aria-label':t('Moeda da compra'), onchange:reprice },
    ['chaos','div','ex'].map((u,i) => h('option', { value:u }, ['Chaos','Divine','Exalt'][i])));
  const picker = h('select', { 'aria-label':t('Augment para revenda'), onchange:() => {
    name = picker.value; store(watchKey,name); start();
  } }, names.map(n => h('option', { value:n, selected:n === name }, n)));
  const quantity = h('select', { class:'ax-quantity', 'aria-label':t('Quantidade na peça'),
    onchange:() => { store(watchKey + '-count',Number(quantity.value)); selectPurchase(); calculate(); } });
  const key = () => JSON.stringify([league, name, quantity.value]);
  const icon = h('span', {}), goal = h('div', {}), intact = h('div', {}), extracted = h('div', {});
  const summary = h('div', { class:'ax-observed', role:'status' });
  const field = (title, node) => h('div', {}, h('span', { class:'au-name' }, title), node);
  const panel = h('section', { class:'ax-watch' },
    field(t('Revenda da peça inteira'), h('div', { class:'ax-picker' }, icon, picker, quantity)),
    field(t('Preço pago pela peça'), h('div', { class:'ax-offer' }, price, unit)),
    field(t('Alvo na Ange'), goal), field(t('Lucro sem extrair'), intact), field(t('Lucro extraindo'), extracted),
    summary,
    h('small', { class:'ax-caveat' }, t('Estimativa sem ouro. O preço da Ange não garante a revenda da peça. O Companion vê só as abas acompanhadas.')));
  let timer, controller, snapshot, failed;
  cancel = () => { clearTimeout(timer); controller?.abort(); };

  function reprice() {
    editing?.();
    purchases.set(key(), { amount:price.value, unit:unit.value });
    calculate();
  }
  function calculate() {
    // Never synthesize one Ange quote from the other. Prefer the direct Chaos sale.
    const count = Number(quantity.value);
    const { point, chaos, div:target, total, stock } = resaleTarget(market,name,count,chaosDiv) ?? {};
    const amount = listingDiv({ amount:price.value, unit:unit.value }, rate, chaosDiv);
    const validCost = tool === 'room' || cost > 0;
    const ceiling = !target || !validCost ? null : count === 1 ? market.cap(target,margin,cost) :
      estimate(Array(count).fill(name), () => target / count, config)?.cap;
    const now = Date.now() / 1000;
    const text = div => fmt.format(div) + ' div';
    const label = point ? (chaos ? fmt.format(total) + ' chaos' : text(total)) : '—';
    const old = point && now - point.at >= 3600;
    const thin = stock != null && stock < count;
    fill(goal, h('strong', {}, label), h('small', { class:old || point?.far || thin ? 'ax-warning' : '' },
      point ? (old || point.far ? t('Rever') + ' · ' : '') + when(point.at) : t('Leia a venda na Ange')),
      stock != null ? h('small', { class:thin ? 'ax-warning' : '' },t('Demanda a esse preço · {0}',stock)) : null);
    function profit(node, fee) {
      if (!(target > 0) || !Number.isFinite(amount) || !Number.isFinite(fee)) {
        fill(node, h('strong', {}, '—'), h('small', {}, amount === null ? t('Confira valor e câmbio') :
          !Number.isFinite(fee) ? t('Confira o extrator') : !point ? t('Sem leitura') : t('Informe a compra')));
        return;
      }
      const value = Math.round((target - amount - fee) * 1e8) / 1e8;
      const sign = value > 0 ? '+' : '';
      const tone = value < 0 ? 'is-down' : node === intact || old || point.far ? '' : value > 0 ? 'is-up' : '';
      fill(node, h('strong', { class:tone },
        sign + (chaos ? fmt.format(value / chaosDiv) + ' chaos' : text(value))),
        h('small', {}, '≈' + sign + (chaos ? text(value) : fmt.format(value / chaosDiv) + ' chaos')));
    }
    profit(intact,0);
    if (thin) fill(extracted,h('strong', {}, '—'),h('small',{class:'ax-warning'},t('Demanda insuficiente')));
    else profit(extracted,validCost ? cost : null);
    if (!snapshot) {
      fill(summary, failed ? t('Histórico local indisponível') : t('Lendo anúncios salvos…'));
      return;
    }
    const a = activity(snapshot.rows, { name, league, rate, chaosDiv, now, ceiling:thin ? null : ceiling, quantity:count });
    if (a.low != null && a.low < target && Number.isFinite(amount))
      intact.append(h('small', { class:'ax-warning' },t('Vi ofertas mais baratas')));
    const b = a.burst;
    const history = a.last ? t('Último registro · {0}',when(a.last)) : t('Sem registros da peça');
    const status = !a.recent ? t('Sem anúncios recentes') : a.affordable == null ?
      t('{0} vistos em 15 min',a.recent) : t('{0} de {1} no teto em 15 min',a.affordable,a.recent);
    const range = b?.low != null ? ' · ' + (b.high === b.low ? '' : fmt.format(b.low) + '–') + text(b.high) : '';
    const flag = b && b.count - b.already >= 3 && now - b.at <= 900;
    fill(summary, h('strong', { class:flag ? 'ax-warning' : '' },flag ? t('Saídas rápidas') : status),
      flag ? h('small', {},status) : null,
      h('small', {}, a.low != null ? t('Menor preço visto · {0}',chaosDiv > 0 ? fmt.format(a.low/chaosDiv)+' chaos' : text(a.low)) : history,
        snapshot.truncated ? ' · ' + t('Amostra limitada') : ''),
      b ? h('small', { class:'ax-warning' },t('{0} indisponíveis em 5 min · {1}',b.count,when(b.at)),range) : null,
      b ? h('small', {}, b.already ? t('{0} já na primeira leitura. ',b.already) : '', t('Venda não confirmada.')) : null);
  }
  async function refresh() {
    if (!panel.isConnected) return;
    if (!document.hidden && panel.offsetParent) {
      const request = controller;
      try {
        const data = await observed(name,request.signal);
        if (request.signal.aborted) return;
        snapshot = data; cached = { key:key(), data, at:Date.now() }; failed = false;
      } catch {
        if (request.signal.aborted) return;
        snapshot = null; cached = null; failed = true;
      }
      calculate();
    }
    timer = setTimeout(refresh,30000);
  }
  function selectPurchase() {
    const last = purchases.get(key());
    price.value = last?.amount ?? ''; unit.value = last?.unit ?? 'chaos';
  }
  function start() {
    cancel(); controller = new AbortController(); failed = false;
    const counts = [1,...recipes.filter(r => r.every(n => n === name)).map(r => r.length)];
    const savedCount = load(watchKey + '-count',1);
    fill(quantity, counts.map(n => h('option', {value:n, selected:n === savedCount}, n + '×')));
    quantity.hidden = counts.length === 1;
    selectPurchase();
    fill(icon,picture(name,28));
    const delay = cached?.key === key() ? Math.max(0,30000 - (Date.now() - cached.at)) : 0;
    snapshot = delay ? cached.data : null;
    calculate();
    timer = setTimeout(refresh,delay);
  }
  start();
  return panel;
}
