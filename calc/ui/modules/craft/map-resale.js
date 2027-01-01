import { h, fill } from '../../js/dom.js';
import { lang, locale } from '../../js/i18n.js';
import { tradeUrl } from '../farm/breach-trade.js';
import { lot, recipe, number, orbs, quotes, products } from './map-lot.js';
import { mapTradeQuery } from './map-trade.js';
import { inspectMap } from './map-inspect.js';

const t = (pt, en) => lang === 'pt' ? pt : en;
const box = (cls, ...children) => h('div', { class: 'mr-' + cls }, children);
const link = (label, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
const c = v => v == null ? '—' : nf.format(v) + ' chaos';
const targets = {
  t15: [t('Pelo menos 20% de Pack Size e 20% de Monster Effectiveness', 'At least 20% Pack Size and 20% Monster Effectiveness'), 'bYEZC6p2qaE', 574],
  breach: [t('+2 raros ao estabilizar e pelo menos 50% de Hiveblood ou Wombgifts', '+2 rares when stabilised and at least 50% Hiveblood or Wombgifts'), 'HcOwiGXjjNs', 294],
  ritual: [t('Pelo menos 2 rerrolagens extras de Favours', 'At least 2 additional Favour rerolls'), 'tclJRwqDLHM', 256],
  delirium: [t('Aumento de pelo menos 25% na pilha de Simulacrum Splinters', 'At least 25% increased Simulacrum Splinter stack size'), 'tclJRwqDLHM', 101],
  abyss: [t('+3 monstros raros dos Abysses', '+3 rare monsters from Abysses'), 'tclJRwqDLHM', 337],
};
const tips = {
  t15: t('Compare os mods perigosos. Vaal pode mudar o tier e os mods. Esta rota termina antes da corrupção.', 'Check dangerous mods. Vaal can change the tier and rolls. This route stops before corruption.'),
  breach: t('Os três mods são sufixos. Só cabem dois. Nos prefixos, compare eficácia e quantidade de raros.', 'All three are suffixes. Only two fit. Compare effectiveness and rare monster count on prefixes.'),
  ritual: t('Compare também o desconto de tributo. Três rerrolagens merecem uma cotação separada.', 'Check Tribute discounts too. Price three rerolls separately.'),
  delirium: t('Separe as peças com bônus de chefes únicos antes de comparar os preços.', 'Price rolls with extra unique bosses separately.'),
  abyss: t('Verifique também a chance de quatro Abysses adicionais ou Abyssal Depths.', 'Also check the chance of four extra Abysses or Abyssal Depths.'),
};
const errors = {
  count: t('Informe um lote inteiro positivo.', 'Enter a positive whole batch size.'),
  base: t('Informe o custo de uma base. Use 0 se já descontou esse custo.', 'Enter one base price. Use 0 if already accounted for.'),
  hits: t('Informe quantas peças espera vender, de zero até o total do lote.', 'Enter expected sales from zero to the batch size.'),
  quote: t('Confira as cotações de insumos e câmbio abaixo.', 'Check material and currency prices below.'),
  quantity: t('Use quantidades inteiras de moedas.', 'Enter whole orb counts.'),
  extra: t('Confira o gasto extra.', 'Check extra costs.'),
  price: t('Informe a venda por peça e confira a meta e o câmbio.', 'Enter a unit sale price and check the goal and currency rates.'),
};

function inspect(id, text, magic) {
  if (!text.trim()) return '';
  const a = inspectMap(id, text);
  if (a.corrupted) return t('Corrompido. Pare aqui e avalie a peça separadamente.', 'Corrupted. Stop and price separately.');
  if (!a.matches || !a.rarity || a.corrupted == null || a.rarity === 'unique' || /^Unidentified\s*$/im.test(text))
    return t('Confira o tipo selecionado, o tier e o texto completo em inglês.', 'Check the selected type, tier and full English item text.');
  if (id !== 't15' && !(a.uses >= 10)) return t('Confirme os 10 usos. Menos usos mudam a comparação.', 'Verify 10 uses. Fewer uses change the comparison.');
  if (a.rarity === 'normal') return magic ? t('Esta base é normal. Troque de rota.', 'Normal base. Switch routes.') :
    t('Base normal. Verifique o teto de compra e os requisitos antes de Alchemy.', 'Normal base. Check the cap and requirements before Alchemy.');
  if (a.rarity === 'magic') return a.usefulSuffix && a.affixes === 2
    ? t('Dois mods e um sufixo útil. Use a rota mágica para preservar os dois com Regal.', 'Two mods and a useful suffix. Use the magic route to retain both with Regal.')
    : t('Revise os dois mods e o sufixo no texto avançado. Alchemy troca os mods atuais.', 'Check both affixes and the suffix in advanced text. Alchemy replaces the current rolls.');
  const max = id === 't15' ? 6 : 4;
  if (a.target && (id !== 't15' || a.affixes === max)) return t('Alvo encontrado. Compare os anúncios antes de gastar mais.', 'Target found. Compare listings before spending more.');
  if (a.affixes == null) return t('Contagem incerta. Cole com Ctrl+Alt+C e confira as vagas antes de gastar.', 'Unclear affix count. Use Ctrl+Alt+C and verify open slots before spending.');
  if (a.affixes >= max) return t('Sem vaga. O alvo não foi confirmado. Separe para avaliar sem gastar Chaos automaticamente.', 'No open slots. Target unconfirmed. Set aside and price before spending Chaos.');
  return t(`${a.affixes}/${max} mods. Confira se o mod que falta ainda cabe antes de usar Exalted.`, `${a.affixes}/${max} mods. Verify the missing mod still fits before using Exalted.`);
}

export async function open(host) {
  document.head.append(h('link', { rel: 'stylesheet', href: new URL('map-resale.css', import.meta.url).href }));
  const data = await fetch(new URL('../farm/data/prices.json', import.meta.url), { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  const defaults = quotes(data), league = data?.league;
  const key = 'calc-ui:craft:map-lots:1:' + (league || 'offline');
  let state = {};
  try { state = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* local only */ }
  let id = Object.hasOwn(products, state.id) ? state.id : 'breach', magic = state.magic === true;
  const panel = box('panel'), storage = h('small', {});
  fill(host, panel);
  function save() {
    state.id = id; state.magic = magic;
    try { localStorage.setItem(key, JSON.stringify(state)); }
    catch { storage.textContent = t('Sem armazenamento local.', 'Local storage unavailable.'); }
  }

  function draw() {
    const stone = id === 't15', route = magic ? 'magic' : 'normal';
    const p = state[id + route] ??= { count: '10' };
    const ratesOfLot = p.snapshot ?? defaults;
    const [target, video, time] = targets[id], use = recipe(id, magic);
    const input = (field, name, placeholder = '', count = false) => h('input', {
      type: 'text', inputMode: count ? 'numeric' : 'decimal', autocomplete: 'off', dataset: { field },
      value: p[field] ?? '', placeholder, 'aria-label': name, oninput(e) { p[field] = e.target.value; update(); save(); },
    });
    const field = (name, k, coin = false, hint = '') => {
      const unit = k + 'Unit';
      return box('field', h('label', { htmlFor: 'mr-' + k }, name),
        box('pair', Object.assign(input(k, name, hint, !coin), { id: 'mr-' + k }),
          coin && h('select', { 'aria-label': name + ' · ' + t('moeda', 'unit'), dataset: { field: unit },
            onchange(e) { p[unit] = e.target.value; update(); save(); } },
          ['chaos','div','ex'].map(v => h('option', { value: v, selected: (p[unit] ?? 'chaos') === v }, v)))));
    };
    const trade = box('trade');
    if (league) {
      Promise.all([false, true].map(done => tradeUrl(league, mapTradeQuery(id, done, { magic }))))
        .then(([a,b]) => fill(trade, link(t('Ver bases', 'Find bases'), a), link(t('Comparar prontas', 'Compare finished'), b)))
        .catch(() => fill(trade, t('Links indisponíveis.', 'Links unavailable.')));
    } else fill(trade, t('Liga indisponível. Confira os preços manualmente.', 'League unavailable. Check prices manually.'));
    const stage = (name, caption) => h('li', {}, h('strong', {}, name), h('p', {}, caption));
    const advice = box('reading');
    const guide = box('card',
      h('h2', {}, products[id]), h('strong', { class: 'mr-target' }, target),
      h('small', {}, stone ? t('Rara · 6 mods · sem corrupção', 'Rare · 6 mods · uncorrupted') : t('Raro · 10 usos · sem corrupção', 'Rare · 10 uses · uncorrupted')),
      trade,
      h('ol', {},
        stage(magic ? t('Base mágica com dois mods', 'Two-mod magic base') : t('Base normal', 'Normal base'),
          magic ? t('Confira o sufixo útil e o preço da peça como está. Alchemy apagaria os dois mods.', 'Check the useful suffix and the as-is price. Alchemy would replace both rolls.')
            : t('Confira o preço das prontas e o teto por base antes de comprar o lote.', 'Check finished listings and the base cap before buying the batch.')),
        stage(magic ? 'Regal Orb' : 'Orb of Alchemy', magic ? t('Preserve os dois mods e adicione o terceiro. Confira as vagas.', 'Keep both rolls and add a third. Check remaining slots.')
          : t('Sorteie quatro mods. Separe os resultados com valor próprio.', 'Roll four mods. Set valuable outcomes aside.')),
        use.ex && stage(use.ex + ' × Exalted Orb', t('Aplique uma por vez se o alvo ainda couber. Corrija o consumo do lote se parar antes.', 'Apply one at a time if the target still fits. Adjust the batch count if you stop early.')),
        stage(t('Pare e compare', 'Stop and compare'), tips[id])),
      !stone && box('atlas', link('Atlas', 'https://poe2db.tw/us/Atlas_passive_skill'), ' · ',
        t('Para esta rota de quatro mods, confirme as duas passivas antes de gastar.', 'Check both passives before using this four-mod route.'),
        h('strong', {}, 'Environment of the Exceptional + Divine Power')),
      h('label', { htmlFor: 'mr-paste' }, t('Conferir a peça atual', 'Check current item')),
      h('textarea', { id: 'mr-paste', rows: 2, placeholder: t('Cole o Ctrl+Alt+C do jogo em inglês', 'Paste English Ctrl+Alt+C item text'), spellcheck: false,
        oninput(e) { advice.textContent = inspect(id, e.target.value, magic); } }), advice,
      link(t('Ver o exemplo no vídeo ↗', 'Watch the example ↗'), `https://www.youtube.com/watch?v=${video}&t=${time}s`));
    const result = box('results'), message = box('note'), paid = box('paid');
    const materials = box('materials', h('strong', {}, t('Moeda', 'Currency')), h('strong', {}, t('Uso no lote', 'Batch use')), h('strong', {}, t('Chaos / un.', 'Chaos / unit')));
    const qty = {};
    for (const [k, each] of Object.entries(use)) {
      const name = orbs[k];
      qty[k] = input('qty_' + k, name + ' · ' + t('quantidade', 'count'), String(each), true);
      materials.append(h('span', {}, name), qty[k], k === 'chaos' ? h('span', {}, '1') : input(k, name + ' · chaos', String(ratesOfLot[k] ?? '—')));
    }
    const rates = box('rates', ['div','ex'].filter(k => !use[k]).map(k =>
      h('label', {}, '1 ' + k + ' / chaos', input(k, k + ' · chaos', String(ratesOfLot[k] ?? '—')))));
    const adjustments = h('details', {}, h('summary', {}, t('Consumo e cotações', 'Materials and rates')), materials, rates,
      field(t('Outros custos do lote', 'Extra batch costs'), 'extra', true, '0'),
      h('small', {}, t('Apague um ajuste para voltar à receita. Quantidades digitadas ficam fixas ao mudar o lote.', 'Clear an override to restore the recipe. Typed counts stay fixed when resizing the batch.')));
    const stat = (key, label, value, tone = '') => box('stat', h('small', {}, label), h('b', { class: tone, dataset: { result: key } }, value));
    const color = v => v > 0 ? 'mr-up' : v < 0 ? 'mr-down' : '';
    function update() {
      for (const [k, each] of Object.entries(use)) qty[k].placeholder = String(each * (number(p.count) ?? 0));
      const r = lot(id, magic, p, ratesOfLot);
      if (r.error === 'quote') adjustments.open = true;
      const cap = r.cap < 0 ? t('Inviável', 'Infeasible') : c(r.cap == null ? null : Math.floor(r.cap * 1e4 + 1e-8) / 1e4);
      const needed = r.needed == null ? '—' : r.needed + ' / ' + p.count;
      fill(result, stat('cost', t('Custo do lote', 'Batch cost'), c(r.cost)),
        stat('needed', t('Vendas para a meta', 'Sales for goal'), needed, r.needed > Number(p.count) ? 'mr-down' : ''),
        stat('profit', t('Lucro projetado', 'Projected profit'), c(r.profit), color(r.profit)),
        stat('craft', t('Insumos e extras', 'Materials & extras'), c(r.craft)),
        stat('floor', t('Venda mínima por peça', 'Min. unit sale'), c(r.floor == null ? null : Math.ceil(r.floor * 1e4 - 1e-8) / 1e4)),
        stat('cap', t('Teto por base', 'Max per base'), cap, r.targetMet == null ? '' : r.targetMet ? 'mr-up' : 'mr-down'));
      if (r.div && r.profit != null) result.querySelector('[data-result="profit"]').after(h('small', {}, nf.format(r.profit / r.div) + ' div'));
      message.textContent = errors[r.error] || (r.targetMet ? t('O cenário cobre a meta. Confirme a liquidez antes de ampliar o lote.', 'This scenario meets your goal. Verify demand before scaling.')
        : t('Abaixo da meta. Reduza o custo ou teste outro lote.', 'Below goal. Lower costs or try a different batch.'));
      fill(paid, r.realError ? t('Revise a quantidade vendida e o total recebido.', 'Check units sold and total revenue.')
        : stat('balance', t('Saldo após custos', 'Net balance'), c(r.balance), color(r.balance)),
        r.left != null && h('small', {}, r.div ? nf.format(r.balance / r.div) + ' div · ' : '', r.left + t(' em estoque a zero.', ' unsold at zero.')));
    }
    const calculator = box('card',
      h('h2', {}, t('Revenda por lote', 'Batch resale')),
      box('fields', field(t('Bases no lote', 'Batch size'), 'count'), field(t('Preço por base', 'Price per base'), 'base', true),
        field(t('Venda por peça', 'Unit sale price'), 'price', true), field(t('Vendas previstas', 'Expected sales'), 'hits'),
        field(t('Lucro desejado no lote', 'Batch profit goal'), 'goal', true, '0')),
      result, message, adjustments,
      h('h3', {}, t('Vendas realizadas', 'Completed sales')),
      box('fields', field(t('Peças vendidas', 'Units sold'), 'sold', false, '0'), field(t('Total recebido', 'Total received'), 'received', true, '0'), paid),
      h('small', {}, t('O saldo desconta o lote inteiro, inclusive falhas. Ouro à parte. Anúncios não confirmam vendas.', 'Balance deducts the entire batch, including misses. Gold excluded. Listings do not confirm sales.')),
      h('small', {}, league && data.snapshots?.last ? `${league} · ${data.source} · ${new Date(p.stamp || data.snapshots.last).toLocaleString(locale)}` : t('Sem retrato local. Informe os preços.', 'No local snapshot. Enter rates manually.')),
      league && h('label', { class:'mr-lock' }, h('input', { type:'checkbox', checked:!!p.snapshot, onchange(e) {
        p.snapshot = e.target.checked ? defaults : null;
        p.stamp = p.snapshot ? data.snapshots?.last : null;
        save(); draw();
      } }), t('Fixar as cotações deste lote', 'Freeze this batch’s rates')), storage);
    const button = (name, active, dataset, fn) => h('button', { type: 'button', dataset, 'aria-pressed': String(active),
      onclick() { if (!active) { fn(); save(); draw(); } } }, name);
    fill(panel, box('bar', box('choices', Object.entries(products).map(([k,name]) =>
      button(name, id === k, { product: k }, () => { id = k; }))),
      box('choices', button(t('Normal', 'Normal'), !magic, { route: 'normal' }, () => { magic = false; }),
        button(t('Mágica · 2 mods', 'Magic · 2 mods'), magic, { route: 'magic' }, () => { magic = true; }))),
    box('columns', guide, calculator));
    update();
  }
  draw();
}
