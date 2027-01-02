import { h, fill } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { style } from './common.js';
import { dashboard } from './sekhemas-run.js';
import { market, openRelic } from './sekhemas-market.js';
import { chestJewels } from './jewel-panel.js';

style('sekhemas.css');
style('sekhemas-market.css');
const t = (pt, en) => lang === 'pt' ? pt : en;
const base = '/local/farm/sekhemas';
const button = (text, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, text);
const label = (name, control) => h('label', {}, h('span', {}, name), control);
const pick = (options, value = '') => h('select', {}, options.map(opt => {
  const [key, name] = Array.isArray(opt) ? opt : [opt, opt];
  return h('option', { value: key, selected: String(key) === String(value) }, name);
}));
const number = (max, value) => h('input', { type: 'number', min: 0, max, step: 1, placeholder: '—', value: value ?? '' });
const val = input => input.value === '' ? null : input.valueAsNumber;
const status = {
  off: t('Overlay desligado', 'Overlay off'), waiting: t('Aguardando a prova ou o altar', 'Waiting for trial or altar'),
  focus: t('Volte ao PoE 2', 'Focus PoE 2'), reading: t('Lendo o jogo', 'Reading game'),
  capture: t('Falha na leitura. Confira o OCR do Windows e use o jogo em janela.', 'Read failed. Check Windows OCR and use windowed mode.'),
  invalid: t('Confira a imagem e os valores digitados.', 'Check the image and the values entered.'),
  unknown: t('Envie a janela inteira em inglês com o altar, a prova, o mapa, a loja ou o pacto.', 'Use the full English altar, trial, map, merchant or pledge screen.'),
  overlay: t('Overlay indisponível. Verifique o Electron do Hideout.', 'Overlay unavailable. Check Hideout’s Electron installation.'),
  server: t('Inicie o servidor local atualizado do Hideout.', 'Start the updated local Hideout server.'),
  active: t('Desligue o overlay antes de usar uma imagem.', 'Turn off the overlay before using an image.'),
  changed: t('A leitura foi alterada. Tente novamente.', 'The reading changed. Try again.'),
};

async function api(path = '', body) {
  const file = body instanceof Blob;
  const response = await fetch(base + path, body ? {
    method: 'POST', headers: { 'X-Hideout': 'farm', 'Content-Type': file ? body.type : 'application/json' },
    body: file ? body : JSON.stringify(body),
  } : { cache: 'no-store' });
  if (!response.ok) throw new Error(response.status === 413 ? 'invalid' : 'server');
  const data = await response.json();
  if (!data.ok) throw new Error(data.error || 'server');
  return data;
}

const locale = lang === 'pt' ? 'pt-BR' : 'en-US';
const timeOf = (seconds, date = false) => Number.isFinite(seconds)
  ? new Date(seconds * 1000).toLocaleString(locale, { dateStyle: date ? 'short' : undefined, timeStyle: date ? 'short' : 'medium' }) : '—';
const roomText = r => [r.room, r.reward, r.affliction === '?' ? t('Aflição incerta', 'Unclear affliction') : r.affliction]
  .filter(Boolean).join(' · ') || t('Sala desconhecida', 'Unknown room');

function futureRoute(route) {
  if (!route?.length) return null;
  return h('div', { class: 'sk-future' }, h('strong', {}, t('Depois desta escolha', 'After this choice')),
    h('ol', {}, route.map(r => h('li', {}, roomText(r)))));
}

const metals = { bronze: 'Bronze', silver: t('Prata', 'Silver'), gold: t('Ouro', 'Gold') };
const chestWhere = r => {
  if (r.used) return t('Aberto', 'Opened');
  if (r.visible === false || !r.pos) return t('Fora de vista', 'Out of view');
  const [x, y] = r.pos;
  return [y < .33 ? t('Acima', 'Top') : y > .67 ? t('Abaixo', 'Bottom') : t('Meio', 'Middle'),
    x < .33 ? t('esquerda', 'left') : x > .67 ? t('direita', 'right') : t('centro', 'center')].join(' · ');
};
const chestName = r => (r.id > 0 ? '#' + r.id + ' · ' : '') + r.name;
const chestState = r => r.used ? t('Aberto', 'Opened') : r.pending ? t('A confirmar', 'Unconfirmed') : '';
const chestAdvice = r => r.open && !r.used && !r.pending;
const chestNotice = uncertain => uncertain.map(key => metals[key]).join(' / ') +
  t(' · A contagem de chaves caiu. Marque o baú que você abriu.', ' · Key count dropped. Mark the cache you opened.');

function chestGuide(send) {
  const list = h('section', {class:'sk-caches', hidden:true});
  const counts = h('span', { class: 'sk-counts' });
  const source = (name, href) => h('a', { href, target: '_blank', rel: 'noreferrer' }, name + ' ↗');
  const node = h('details', { class: 'sk-chests' },
    h('summary', {}, t('Prioridade dos baús', 'Cache priority'), counts),
    h('small', {}, t('Compare baús da mesma chave por potencial de revenda. Sem cotação ao vivo ou retorno garantido.',
      'Compare caches that use the same key by resale potential. No live prices or guaranteed returns.')),
    h('strong', {}, 'Gold Spectrum → Time-Lost → Royal → Arcanist’s → Relic → Mysterious → Cartographer’s → ',
      t('Equipamento → Hoarder’s (moedas)', 'Equipment → Hoarder’s (coins)')),
    h('p', {}, t('Para a mesma recompensa, prefira Prime, depois Superior e por último o comum. Relic ajuda a melhorar o altar. Para The Last Flame, foque em Zarokh.',
      'For the same reward, prefer Prime, then Superior, then regular. Relic caches help upgrade your altar. For The Last Flame, focus on Zarokh.')),
    h('p', {}, t('Em provas de quatro andares, guarde ao menos uma chave de ouro para depois de Zarokh. Após a última compra no 4º andar, troque a água restante por chaves na Keth Forge antes de abrir os baús.',
      'On a four-floor trial, keep at least one Gold Key for after Zarokh. After your last purchase on floor 4, trade leftover water for keys at the Keth Forge before opening caches.')),
    h('small', {}, source('PoE Vault', 'https://www.poe-vault.com/poe2/guides/trial-of-the-sekhemas-guide/'), ' · ',
      source('MaxLVL', 'https://maxlvl.gg/guides/poe2/trial-of-the-sekhemas')));
  let previous, showing = false, listSig;
  function update(data) {
    if (data.kind === 'chests' && !showing) node.open = true;
    showing = data.kind === 'chests';
    const {chests = [], chestUncertain = []} = showing ? data : (data.chestList || {});
    const trialId = data.run?.id;
    // Avoid rebuilding a long list (and losing its scroll position) on
    // every camera movement. Only show coordinates for the last chest view.
    const rows = showing ? chests : chests.map(r => ({...r, visible:false}));
    const signature = JSON.stringify([trialId, chestUncertain, rows.map(r =>
      [r.id, r.rank, r.name, r.key, r.used, r.pending, r.open, r.reason, chestWhere(r)])]);
    if (listSig !== signature) {
      listSig = signature;
      list.hidden = !rows.length;
      const scroll = list.querySelector('.sk-cache-list')?.scrollTop || 0;
      fill(list, rows.length ? chestRows(rows, chestUncertain, trialId, send) : []);
      if (scroll && rows.length) list.querySelector('.sk-cache-list').scrollTop = scroll;
    }
    const { hud = {}, times = {} } = data.run || {};
    const keys = Object.keys(metals);
    const next = JSON.stringify(keys.map(k => [hud[k], times[k]]));
    if (previous === next) return;
    previous = next;
    const stamps = new Set(keys.map(k => times[k]).filter(Number.isFinite));
    fill(counts, keys.map(k => h('span', { class: 'sk-key ' + k, title: timeOf(times[k]) }, metals[k], ' ', hud[k] ?? '—')),
      stamps.size === 1 && h('time', {}, timeOf([...stamps][0])));
  }
  return { node, update, list };
}

function chestRows(rows, uncertain, trialId, send) {
  const first = rows.find(chestAdvice);
  const count = rows.filter(r => r.used).length;
  const tracked = r => trialId && Number.isInteger(r.id) && r.id > 0;
  const title = first ? (first.visible === false ? t('Procure primeiro', 'Find first') : t('Abra primeiro', 'Open first')) +
    ' · ' + chestName(first) : count === rows.length ? t('Todos abertos', 'All opened') :
      t('Confira os baús e as chaves disponíveis', 'Check caches and available keys');
  function mark(r) {
    const label = r.used ? t('Desfazer', 'Undo') : t('Marcar aberto', 'Mark opened');
    const control = button(label, () => send({op:'chest', trialId, id:r.id, used:!r.used}));
    control.setAttribute('aria-label', label + ' · ' + chestName(r));
    return control;
  }
  return [h('div', {class:'sk-top'}, h('div', {},
    h('small', {}, t('Baús da sala', 'Room caches'), ' · ', count + '/' + rows.length, t(' abertos', ' opened')),
    h('h3', {}, title)), rows.some(tracked) &&
      button(t('Zerar lista de baús', 'Clear cache list'), () => send({op:'clearChests', trialId}))),
    rows.some(tracked) && h('p', {class:'sk-foot'}, t(
      'O círculo mostra a prioridade. O número com # identifica o baú na lista. Marque somente os que já abriu no jogo.',
      'The circle shows priority. The # number identifies the cache in the list. Mark only caches you already opened in game.')),
    uncertain.length > 0 && h('p', {class:'sk-warning'}, chestNotice(uncertain)),
    h('div', {class:'sk-cache-list'}, rows.map(r =>
      h('div', {class:'sk-row sk-cache' + (r.used ? ' used' : chestAdvice(r) ? ' good' : '')},
        h('b', {class:'sk-index'}, r.used ? '✓' : r.rank ?? '–'),
        h('div', {}, h('strong', {}, chestName(r)),
          h('small', {}, h('span', {class:'sk-key ' + r.key}, metals[r.key]), chestWhere(r),
            !r.used && r.pending && h('b', {}, ' · ', chestState(r))),
          !r.used && r.reason && h('p', {}, r.reason)), tracked(r) && mark(r))))];
}

const stat = (text, amount) => h('span', {}, text, ' ', h('b', {}, amount ?? '—'));
const offerText = r => [r.name, r.amount, (r.price ?? '—') + t(' de água', ' water')]
  .filter(v => v != null).join(' · ');
const purchaseOrder = (stock, indices) => (indices || []).map(index => stock.find((r, i) => (r.index ?? i) === index));

function merchant(data, source) {
  const { stock = [], water, cost, remaining, waterNote } = data;
  const order = purchaseOrder(stock, data.buy);
  const amount = n => Number.isInteger(n) && n >= 0;
  const safe = !data.partial && stock.length > 0 && amount(water) && stock.every(r => amount(r.price)) &&
    Array.isArray(data.buy) && order.every(r => r?.name && r.buy !== false) && new Set(order).size === order.length &&
    amount(cost) && amount(remaining) && water - cost === remaining && order.reduce((sum, r) => sum + r.price, 0) === cost;
  const buys = safe ? order : [], others = stock.filter(r => !buys.includes(r));
  const title = !safe ? t('Confira os preços e o saldo', 'Check prices and balance')
    : buys.length ? t('Compre primeiro · ', 'Buy first · ') + buys[0].name : t('Guarde a água', 'Save your water');
  const row = (r, i) => h('div', { class: 'sk-row sk-offer' + (i == null ? '' : ' good') }, h('div', {},
    h('strong', {}, i == null ? '' : (i + 1) + '. ', offerText(r)), r.reason && h('p', {}, r.reason)));
  return [h('div', { class: 'sk-top' }, h('div', {}, h('small', {}, source && source + ' · ', 'Balbala'), h('h3', {}, title)),
    h('div', { class: 'sk-stats' }, stat(t('Água disponível', 'Available water'), water),
      stat(t('Gasto total', 'Total cost'), safe ? cost : null), stat(t('Saldo previsto', 'Projected balance'), safe ? remaining : null))),
    safe && waterNote && h('p', { class: 'sk-water' }, waterNote),
    !safe && h('p', { class: 'sk-warning' }, t('Deixe a água e todos os preços visíveis para calcular as compras.',
      'Keep your water and all prices visible to calculate purchases.')),
    buys.map(row),
    buys.length > 0 && h('p', { class: 'sk-foot' }, t('Aguarde uma nova leitura após cada compra. Descontos e novas ofertas podem mudar a ordem.',
      'Wait for a fresh reading after each purchase. Discounts and new offers can change the order.')),
    others.length > 0 && h('details', { class: 'sk-others', open: !buys.length },
      h('summary', {}, buys.length ? t('Outras ofertas', 'Other offers') : t('Ofertas lidas', 'Scanned offers'), ' · ', others.length),
      others.map(r => row(r)))];
}

const pledgeTitle = t('Pacto de Kochai', 'Pledge to Kochai');
const unread = t('Sem leitura', 'Unread');
function pledge(data, source, history = false) {
  const rows = [...(data.offers || [])].sort((a, b) => a.index - b.index);
  const count = rows.filter(r => r.gain && r.cost).length;
  const ready = data.complete === true && !data.partial && count > 0 &&
    count === rows.length && rows.every((r, i) => r.index === i);
  const best = ready && rows.find(r => r.index === data.pick && r.action === 'take');
  const title = !ready ? t('Leitura incompleta', 'Incomplete reading') : data.hint ||
    (best ? t('Opção sugerida · ', 'Suggested option · ') + (best.index + 1) :
      t('Confira os custos antes de decidir', 'Check the costs before deciding'));
  const actions = { skip: t('Evite', 'Skip'), consider: t('Avalie', 'Consider'), check: t('Confira', 'Check') };
  const options = rows.map(r => h('div', {class: 'sk-row sk-pledge' + (r === best ? ' good' : '')},
    h('b', {class:'sk-index'}, r.index + 1),
    h('div', {}, h('small', {}, t('Benefício', 'Benefit')), h('strong', {}, r.gain || unread)),
    h('div', {}, h('small', {}, t('Custo', 'Cost')), h('span', {}, r.cost || unread)),
    h('p', {}, h('b', {}, r === best ? t('Sugerida', 'Suggested') :
      !r.gain || !r.cost ? unread : actions[r.action] || actions.check), r.reason && ' · ', r.reason)));
  if (history) return [
    h('div', {}, t('Recomendação', 'Recommendation'), ' · ', title),
    h('details', {}, h('summary', {}, t('Propostas vistas', 'Viewed offers'), ' · ', rows.length), options)];
  return [h('div', {class:'sk-top'}, h('div', {}, h('small', {}, source && source + ' · ', pledgeTitle),
    h('h3', {}, title)), h('div', {class:'sk-stats'}, stat(t('Pactos lidos', 'Pledges read'), count + ' / ' + rows.length))),
    !ready && h('p', {class:'sk-warning'}, t('Deixe os dois lados de cada pacto visíveis. Aguarde a leitura antes de aceitar.',
      'Keep both sides of each pledge visible. Wait for a full reading before accepting.')),
    options];
}

function diaryEvent(event) {
  const { at, floor, honour, maximum, water, kind, chosen, confirmed, purchase } = event;
  const rooms = event.rooms || [], stock = event.stock || [], caches = event.chests || [];
  const uncertain = event.chestUncertain || [];
  const chest = caches.find(chestAdvice);
  const best = Number.isInteger(confirmed) && rooms.find((r, i) => (r.index ?? i) === confirmed);
  const basket = purchaseOrder(stock, event.buy).filter(Boolean);
  const details = [floor != null && t('Andar ', 'Floor ') + floor,
    honour != null && t('Honra ', 'Honour ') + honour + (maximum != null ? ' / ' + maximum : ''),
    water != null && t('Água ', 'Water ') + water].filter(Boolean).join(' · ');
  const title = kind === 'pledge' ? pledgeTitle : kind === 'shop' ? 'Balbala' : kind === 'chests' ? t('Baús', 'Caches') : kind === 'altar' ? t('Altar de relíquias', 'Relic Altar')
    : kind === 'rooms' || rooms.length ? t('Mapa', 'Map') : t('Prova', 'Trial');
  const list = kind === 'shop' ? stock.map(offerText) : kind === 'chests' ? caches.map(r => [chestName(r), chestState(r), !r.used && r.reason].filter(Boolean).join(' · '))
    : [...rooms].sort((a, b) => a.index - b.index).map(roomText);
  return h('li', { class: 'sk-event' },
    h('div', {}, h('time', {}, timeOf(at)), h('strong', {}, title)),
    h('div', {}, details && h('small', {}, details),
      kind === 'pledge' && pledge(event, null, true),
      chosen && h('div', { class: 'sk-good' }, t('Escolha detectada', 'Detected choice'), ' · ', roomText(chosen)),
      best && h('div', {}, t('Recomendação', 'Recommendation'), ' · ', roomText(best)),
      best && best.reason && h('small', {}, best.reason),
      best && futureRoute(event.route),
      event.previousRoutes?.length > 0 && h('details', {},
        h('summary', {}, t('Rotas anteriores', 'Previous routes'), ' · ', event.previousRoutes.length),
        event.previousRoutes.map(path => h('p', {}, path.map(roomText).join(' → ')))),
      event.preview?.length > 0 && h('details', {},
        h('summary', {}, t('Salas lidas adiante', 'Rooms read ahead'), ' · ', event.preview.length),
        h('ul', {}, event.preview.map(r => h('li', {}, roomText(r))))),
      chest && h('div', {}, t('Baú sugerido', 'Suggested cache'), ' · ', chestName(chest)),
      uncertain.length > 0 && h('small', {}, chestNotice(uncertain)),
      purchase && h('div', { class: 'sk-good' }, t('Compra provável', 'Likely purchase'), ' · ', offerText(purchase),
        h('small', {}, t('Estimativa pela variação de água e pela oferta que sumiu.', 'Inferred from the water change and the offer that disappeared.'))),
      basket.length > 0 && h('div', {}, t('Compra sugerida', 'Suggested purchase'), ' · ', basket.map(offerText).join(' → ')),
      list.length > 0 && h('details', {}, h('summary', {}, kind === 'shop' ? t('Ofertas', 'Offers') : t('Opções lidas', 'Inspected options'),
        ' · ', list.length), h('ul', {}, list.map(text => h('li', {}, text))))));
}

function diary() {
  let runs = [], loading = false, pending = false, unavailable = false, shown;
  const list = h('ol', { class: 'sk-history' });
  const note = h('small', { role: 'status' });
  const select = h('select', { onchange: show, 'aria-label': t('Prova registrada', 'Recorded trial'), hidden: true });
  const refresh = button(t('Atualizar', 'Refresh'), () => load());
  const start = button(t('Novo registro', 'New record'), () => load(true));
  start.disabled = true;
  const node = h('details', { class: 'sk-diary' }, h('summary', {}, t('Diário de provas', 'Trial history')),
    h('div', { class: 'sk-actions' }, select, refresh, start), note, list);
  function show() {
    const run = runs.find(r => String(r.id) === select.value);
    const events = run?.events || [];
    note.textContent = events.length ? t('Eventos mais recentes primeiro.', 'Newest events first.')
      : t('Aguardando uma leitura da prova.', 'Waiting for a trial reading.');
    const key = JSON.stringify([run?.id, events]);
    if (key === shown) return;
    shown = key;
    fill(list, [...events].reverse().map(diaryEvent));
  }
  async function load(create = false) {
    if (loading) { pending = true; return; }
    loading = refresh.disabled = start.disabled = true;
    if (!runs.length) note.textContent = t('Lendo diário…', 'Loading trial history…');
    try {
      const { runs: next } = await api('', { op: 'diary', action: create ? 'new' : undefined });
      if (!Array.isArray(next)) throw new Error('server');
      const selected = create || select.value === String(runs[0]?.id) ? null : select.value;
      const changed = runs.length !== next.length || next.some((r, i) => r.id !== runs[i].id || r.started !== runs[i].started);
      runs = next;
      if (changed) fill(select, runs.map((r, i) => h('option', { value: String(r.id) },
        t('Prova ', 'Trial ') + (runs.length - i) + ' · ' + timeOf(r.started, true))));
      select.hidden = !runs.length;
      select.value = runs.some(r => String(r.id) === selected) ? selected : String(runs[0]?.id ?? '');
      unavailable = false;
      show();
    } catch {
      unavailable = true;
      note.textContent = t('Diário indisponível. Confira a versão do servidor local e tente atualizar.',
        'Trial history unavailable. Check the local server version and refresh.');
    } finally {
      loading = refresh.disabled = false;
      start.disabled = unavailable;
      if (pending && node.open && !unavailable) load();
      pending = false;
    }
  }
  node.addEventListener('toggle', () => { if (node.open) load(); });
  return { node, update: () => { if (node.open && !unavailable) load(); } };
}

function setup(el, catalog, first) {
  const start = first.state;
  const goal = pick([['farm', t('Farm de chaves', 'Key farming')], ['relics', t('Farm de relíquias', 'Relic farming')], ['safe', t('Concluir em segurança', 'Safe completion')],
    ['speed', t('Velocidade', 'Speed')], ['nohit', t('Sem tomar hit', 'No hit')]], start.goal);
  const floor = pick([['auto', 'Auto'], 1, 2, 3, 4], start.autoFloor ? 'auto' : start.floor);
  const honour = number(100, start.honour);
  const water = number(99999, start.water);
  const overlayLang = pick([['', t('Automático', 'Auto')], ['pt','Português'], ['en','English']], start.overlayLang || '');
  const avoidGauntlet = h('input', { type: 'checkbox', checked: start.avoidGauntlet !== false, onchange: update });
  const controls = h('div', { class: 'sk-fields' }, label(t('Objetivo', 'Goal'), goal), label(t('Andar', 'Floor'), floor),
    label(t('Honra (%)', 'Honour (%)'), honour), label(t('Água no mapa', 'Map water'), water),
    label(t('Idioma do overlay', 'Overlay language'), overlayLang));
  const note = h('p', { class: 'sk-error', role: 'alert', hidden: true });
  const lamp = h('span', { class: 'sk-lamp', role: 'status' });
  const guide = h('div', { class: 'sk-result' });
  const toggle = button('', () => run('', { op: last.active ? 'stop' : 'start', state: config() }), 'sk-main');
  const service = button(t('Vender service', 'Sell a carry'), () => run('', {op:'service', action:'start'}));
  service.title = t('Com o overlay ligado, abra o painel de clientes dentro do jogo. Confirme cada recebimento manualmente.',
    'With the overlay running, open the in-game client panel. Confirm each payment manually.');
  const receipts = h('small', {class:'sk-water'});
  const edit = h('details', { class: 'sk-editor' });
  const selected = { boons: new Set(start.boons), afflictions: new Set(start.afflictions) };
  let last, signature, pendingChest, busy = false, dirty = false;
  function config() {
    return { goal: goal.value, floor: Number(floor.value) || 1, autoFloor: floor.value === 'auto', honour: val(honour), water: val(water),
      avoidGauntlet: avoidGauntlet.checked, overlayLang: overlayLang.value || null,
      boons: [...selected.boons], afflictions: [...selected.afflictions], lang };
  }
  function update() {
    if (!honour.reportValidity() || !water.reportValidity()) return;
    if (busy) dirty = true;
    else run('', { op: 'config', state: config() });
  }
  controls.addEventListener('change', update);
  function effects(key, caption) {
    const entries = selected[key];
    const add = pick([['', caption], ...catalog[key].filter(n => n !== 'Restore Honour')]);
    add.setAttribute('aria-label', caption);
    const tags = h('div', { class: 'sk-tags' });
    function refresh() {
      fill(tags, [...entries].map(s => button(s + ' ×', () => { entries.delete(s); refresh(); update(); })));
      for (const opt of add.options) opt.disabled = entries.has(opt.value);
      add.value = '';
    }
    add.onchange = () => { if (add.value) { entries.add(add.value); refresh(); update(); } };
    refresh();
    return h('div', {}, add, tags);
  }
  const badges = () => h('div', { class: 'sk-effects' }, effects('boons', t('+ Bênção ativa', '+ Active boon')),
    effects('afflictions', t('+ Aflição ativa', '+ Active affliction')));
  const preference = h('label', { class: 'sk-preference' }, avoidGauntlet,
    h('span', {}, t('Evitar Gauntlet Trial', 'Avoid Gauntlet Trial'),
      h('small', {}, t('Com detalhes ocultos, priorize um tipo conhecido sem Gauntlet. Com visão normal, considere também a cura e as aflições.',
        'With hidden details, prefer a known type other than Gauntlet. With full vision, also weigh healing and penalties.'))));
  const side = h('aside', { class: 'sk-side' }, h('h3', {}, t('Minha prova', 'My trial')), controls, preference, badges(),
    h('p', {}, t('Deixe Honra e água em branco para usar a leitura. Balbala usa o saldo visível. Inicie uma nova prova ao mudar de personagem.', 'Leave Honour and water blank for detection. Balbala uses the visible balance. Start a new trial when switching characters.')),
    button(t('Nova prova', 'New trial'), () => {
      floor.value = 'auto'; honour.value = ''; water.value = '';
      Object.values(selected).forEach(set => set.clear());
      side.querySelector('.sk-effects').replaceWith(badges());
      run('', { op: 'reset', state: config() });
    }));
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
  const upload = button(t('Ler imagem', 'Read image'), () => file.click());
  const clear = button(t('Limpar leitura', 'Clear reading'), () => run('', { op: 'clear' }));
  function image(blob) {
    if (!blob || last.active || busy) return;
    if (blob.size > 12 * 1024 ** 2) return error('invalid');
    run('/read', blob);
  }
  file.onchange = () => { image(file.files[0]); file.value = ''; };
  document.addEventListener('paste', e => {
    const f = e.clipboardData?.files?.[0];
    if (f?.type.startsWith('image/') && el.getClientRects().length && !last.active) {
      e.preventDefault(); image(f);
    }
  });
  function error(key) {
    note.hidden = false;
    note.textContent = status[key] || status.server;
  }
  async function run(path, body) {
    if (busy) return;
    busy = true;
    if (body) {
      note.hidden = true;
      toggle.disabled = upload.disabled = clear.disabled = true;
      if (path === '/read') lamp.textContent = t('Lendo imagem…', 'Reading image…');
    }
    try {
      const data = await api(path, body);
      if (body) edit.open = false;
      draw(data);
    } catch (e) { error(e.message); draw(last); }
    finally {
      busy = toggle.disabled = clear.disabled = false;
      upload.disabled = last.active;
      if (pendingChest) {
        const next = pendingChest;
        pendingChest = null;
        run('', next);
      } else {
        chests.list.inert = false;
        if (dirty) { dirty = false; update(); }
      }
    }
  }
  function draw(data) {
    last = data;
    trial.update(data);
    chests.update(data);
    lamp.textContent = status[data.status] || status.off;
    lamp.classList.toggle('on', data.active);
    toggle.textContent = data.active ? t('Desligar overlay', 'Stop overlay') : t('Ativar overlay', 'Start overlay');
    const sale = data.service;
    service.hidden = !sale;
    service.disabled = !data.active || !!sale?.active;
    service.textContent = sale?.active ? t('Service ativo', 'Carry active') : t('Vender service', 'Sell a carry');
    receipts.textContent = sale?.active ? t('Abra o painel no jogo · ', 'Open the in-game panel · ') +
      sale.players.filter(p => p.paid).length + '/' + sale.players.length + t(' pagos', ' paid') : '';
    if (data.diaryError) {
      note.hidden = false;
      note.textContent = t('Falha ao gravar o diário. O guia continua ativo.', 'Trial history could not be saved. The guide is still active.');
    }
    upload.disabled = edit.hidden = data.active;
    const caches = data.kind === 'chests' ? data : data.chestList;
    const sig = JSON.stringify([data.rooms, data.stock, data.partial, data.water, data.preview, data.source, data.nodes,
      data.active, data.kind, data.complete, data.confirmed, data.expected, data.route,
      caches?.chestUncertain, caches?.chests?.map(r => [r.id,r.name,r.used,r.pending,r.open]),
      data.offers, data.pick, data.action, data.target,
      data.buy, data.cost, data.remaining, data.waterNote, data.warning, data.hint, data.previousPlan, data.history]);
    if (sig === signature) return;
    signature = sig;
    history.update();
    render(guide, data);
    if (!data.active) editor(edit, catalog, data, rows => run('', {op:'manual', ...rows}));
  }
  const lesson = (id, seconds, title) => h('a', { href: `https://www.youtube.com/watch?v=${id}&t=${seconds}s`, target: '_blank', rel: 'noreferrer' }, title + ' ↗');
  const trial = dashboard(t, body => run('', body), openRelic);
  const history = diary();
  const chests = chestGuide(body => {
    chests.list.inert = true;
    if (busy) pendingChest = body;
    else run('', body);
  });
  const searches = market(t);
  // Load only on demand. Keep the catalog mounted so closing the panel
  // doesn't interrupt a scan or the current Trial.
  const stashFrame = h('iframe', { title: 'Stash Filter' });
  const stashDialog = h('dialog', { class:'sk-stash', 'aria-label':'Stash Filter' },
    h('div', { class:'sk-actions' }, h('strong', {}, 'Stash Filter'),
      h('small', {}, t('Fechar o painel mantém o leitor ativo.', 'Closing this panel keeps the reader running.')),
      button(t('Fechar ×', 'Close ×'), () => stashDialog.close())),
    stashFrame);
  const stashFilter = button('Stash Filter', () => {
    if (!stashFrame.hasAttribute('src')) stashFrame.src = new URL('./stash-catalog.html', import.meta.url).href;
    stashDialog.showModal();
  });
  const stash = button(t('Regex do baú ↗', 'Stash regex ↗'), () =>
    window.open(new URL('./sekhemas-stash.html', import.meta.url), '_blank', 'noopener'));
  const trade = button(t('Relíquias e Baryas ↓', 'Relics & Baryas ↓'), () => searches.scrollIntoView({ block: 'start' }));
  fill(el, h('div', { class: 'sk-frame' }, h('header', {}, h('h2', {}, 'Trial of the Sekhemas'), lamp,
    h('div', { class: 'sk-actions' }, file, clear, upload, stashFilter, stash, trade, service, toggle)), stashDialog, note, receipts,
    trial.strip, h('div', { class: 'sk-layout' }, side, h('div', { class: 'sk-board' }, guide, chests.list, chests.node, chestJewels(), trial.panel, edit)),
    history.node, searches,
    h('footer', {}, h('strong', {}, t('Guias em vídeo', 'Video guides')),
      lesson('JuePPxTSKIc', 220, t('Mapa e recompensas', 'Map and rewards')),
      lesson('8qtBmBkPoFY', 205, t('Aflições', 'Afflictions')),
      lesson('8wdTvnfcaB8', 594, t('Mercador', 'Merchant')))));
  draw(first);
  if (!first.active && first.lang !== lang) update();
  setInterval(() => { if (el.getClientRects().length && !document.hidden && !busy && !edit.open) run(''); }, 1200);
}

function render(box, data) {
  if (data.kind === 'chests') {
    fill(box); // The persistent list beside the key guide also handles this view.
    return;
  }
  const viewed = { image: t('Imagem', 'Image'), manual: t('Manual', 'Manual'), game: t('Última tela do jogo', 'Last game view') }[data.source];
  if (data.kind === 'pledge') {
    fill(box, pledge(data, viewed));
    return;
  }
  if (data.kind === 'shop') {
    fill(box, merchant(data, viewed));
    return;
  }
  const rows = data.rooms || [];
  const expected = Number.isInteger(data.expected) && data.expected > 0 ? data.expected : null;
  const read = new Set(rows.filter(r => Number.isInteger(r.index) && r.index >= 0 &&
    r.visible !== false && !r.typeOnly && !r.hiddenRoom && r.room &&
    (r.affliction !== '?' || data.vision?.hiddenAffliction)).map(r => r.index)).size;
  const ready = data.complete === true && !data.partial && expected === rows.length &&
    read === expected && Number.isInteger(data.confirmed);
  const best = ready ? rows.find(r => r.index === data.confirmed) : null;
  const exitIndex = pos => !data.pinned && pos ? (data.nodes || []).findIndex(p => p[0] === pos[0] && p[1] === pos[1]) : -1;
  const exit = exitIndex(data.target);
  const hint = (exit >= 0 && expected > 1 ? t('Saída ', 'Exit ') + (exit + 1) + ' · ' : '') + (data.hint || '');
  // Enquanto faltam salas, mantenha a ordem original para não sugerir uma rota por engano.
  const display = best ? rows : [...rows].sort((a, b) => a.index - b.index);
  const boss = rows.length === 1 && rows[0].room && !rows[0].room.endsWith(' Trial');
  const extra = data.preview?.length > 0 && h('details', {},
    h('summary', {}, t('Adiante', 'Ahead'), ' · ', data.preview.length),
    data.preview.map(r => h('p', {}, roomText(r))));
  const previous = data.previousPlan?.length > 0 && !['avoid', 'any', 'hidden'].includes(data.action) && h('div', {class:'sk-future'},
    h('strong', {}, t('Plano salvo', 'Saved plan')), h('p', {}, data.previousPlan.map(roomText).join(' → ')));
  const completed = data.history?.length > 0 && h('small', {}, t('Concluídas', 'Completed'), ' · ', data.history.map(roomText).join(' → '));
  const notice = data.warning && h('p', {class:'sk-warning'}, data.warning);
  if (!rows.length) {
    if (hint || previous) {
      fill(box, h('div', {class:'sk-help'}, notice, hint && h('h3', {}, hint), completed, previous, extra));
      return;
    }
    if (data.kind === 'altar' || data.kind === 'hud') {
      fill(box);
      return;
    }
    fill(box, h('div', { class: 'sk-help' },
      h('h3', {}, t('Compare as próximas salas', 'Compare the next rooms')),
      h('ol', {}, [
        t('Com o jogo em inglês e em janela, ligue o overlay. Passe o mouse em cada relíquia no altar.', 'Start the overlay with the game windowed in English. Hover over each relic in the altar.'),
        t('No mapa, pare o mouse sobre cada sala ligada pelo caminho dourado. Aguarde o número antes de passar à próxima.', 'Hover over each room connected by a gold path. Wait for its number before moving on.'),
        t('Em Balbala, deixe nomes e preços visíveis. Confira a primeira compra e aguarde a releitura.', 'At Balbala, keep names and prices visible. Check the first purchase and wait for a new reading.'),
        t('Em Pledge, deixe os benefícios e custos visíveis para comparar os pactos de Kochai.', 'On the Pledge screen, keep benefits and costs visible to compare Kochai’s offers.'),
      ].map(s => h('li', {}, s))), extra,
      h('p', {}, data.active ? t('O guia só lê o PoE 2 em primeiro plano. As escolhas são suas.', 'Only the focused PoE 2 window is read. You make every choice.')
        : t('Sem overlay, cole uma captura com Ctrl+V ou compare manualmente.', 'With the overlay off, paste a screenshot with Ctrl+V or compare manually.'))));
    return;
  }
  const summary = !best && hint ? hint : boss ? t('Chefe', 'Boss') + ' · ' + rows[0].room
    : best ? (expected === 1 ? t('Única opção', 'Only option') : t('Melhor rota', 'Best route')) + ' · ' + (best.index + 1) + ' · ' + (best.room || best.reward)
    : data.partial || read < rows.length ? t('Confira as salas com leitura incerta', 'Recheck unclear rooms')
    : read === expected ? t('Aguardando confirmação da rota', 'Waiting for route confirmation')
    : t('Confira as outras opções', 'Inspect the other choices');
  const types = rows.filter(r => r.room && !r.hiddenRoom && r.visible !== false).length;
  const typeOnly = rows.some(r => r.typeOnly || r.hiddenReward || r.hiddenAffliction || r.hiddenRoom) || data.action === 'avoid';
  const count = typeOnly ? types : read;
  const balance = h('div', { class: 'sk-stats' }, data.water != null && stat(t('Água', 'Water'), data.water),
      stat(typeOnly ? t('Tipos lidos', 'Types read') : t('Salas lidas', 'Rooms read'), expected ? count + ' / ' + expected : count));
  fill(box, h('div', { class: 'sk-top' }, h('div', {}, h('small', {}, viewed, ' · ', t('Mapa', 'Map')), h('h3', {}, summary)), balance),
    notice, completed, !best && previous,
    data.partial && !data.hint && h('p', { class: 'sk-warning' }, t('Leitura incompleta. Confirme os dados antes de decidir.', 'Incomplete reading. Confirm the details before choosing.')),
    display.map(r => h('div', { class: 'sk-row' + (best === r ? ' good' : '') }, h('b', { class: 'sk-index' }, exitIndex(r.pos) + 1 || r.index + 1),
      h('div', {}, h('strong', {}, r.room || t('Tipo oculto', 'Hidden type')), r.reward && h('span', { class: 'sk-reward' }, r.reward),
        r.affliction && !(r.typeOnly && r.affliction === '?' && !r.hiddenAffliction) &&
          h('span', { class: 'sk-bad' }, r.affliction === '?' ? t('Aflição incerta', 'Unclear affliction') : r.affliction),
        h('p', {}, r.reason)))),
    best && futureRoute(data.route), extra,
    (best || !hint) && h('p', {class:'sk-foot'}, data.hint || (best || boss ? t('A rota é atualizada ao ler novas salas.', 'Reading new rooms updates the route.')
      : t('Passe o mouse sobre cada opção ligada pelo caminho dourado. A recomendação aparece após a leitura de todas.',
        'Hover over each choice connected by a gold path. The recommendation appears once all choices are read.'))));
}

function editor(el, catalog, data, apply) {
  const shop = data.kind === 'shop';
  const select = pick([['rooms',t('Salas','Rooms')],['shop',t('Mercador','Merchant')]], shop ? 'shop' : 'rooms');
  const fields = h('div', {class:'sk-lines'});
  const cash = number(99999, data.water);
  const balance = label(t('Água disponível','Available water'), cash);
  const add = (r = {}) => {
    if (fields.childElementCount >= 10) return;
    const row = h('div', {class:'sk-line'});
    const item = r.name && !catalog.boons.includes(r.name) ? [r.name, ...catalog.boons] : catalog.boons;
    const inputs = select.value === 'shop'
      ? [['name', t('Oferta','Offer'), pick(item, r.name)], ['price',t('Preço','Price'),number(99999, r.price)], ['amount',t('Cura','Heal'),number(99999,r.amount)]]
      : [['room',t('Sala','Room'),pick(catalog.rooms, r.room || 'Ritual Trial')],
        ['reward',t('Recompensa','Reward'),pick([['','—'],...catalog.rewards],r.reward)],
        ['affliction',t('Aflição','Affliction'),pick([['',t('Nenhuma','None')],['?','?'],...catalog.afflictions],r.affliction)],
        ['exits',t('Saídas','Exits'),number(5,r.exits)]];
    for (const [key,name,input] of inputs) { input.name = key; row.append(label(name,input)); }
    const remove = button('×', () => row.remove());
    remove.setAttribute('aria-label', t('Remover','Remove'));
    row.append(remove);
    fields.append(row);
  };
  const reset = () => {
    balance.hidden = select.value !== 'shop';
    fill(fields);
    const rows = select.value === 'shop' ? data.stock : [...(data.rooms || [])].sort((a,b) => a.index-b.index);
    if (rows.length) rows.forEach(add); else { add(); add(); }
  };
  select.onchange = reset;
  reset();
  fill(el,h('summary',{},t('Corrigir ou comparar manualmente','Correct or compare manually')),
    h('div',{class:'sk-actions'},label(t('Comparar','Compare'),select),balance),fields,
    h('div',{class:'sk-actions'},button(t('+ Opção','+ Option'),()=>add()),button(t('Comparar','Compare'),()=>{
      if (![...el.querySelectorAll('input')].every(input => input.reportValidity())) return;
      const rows = [...fields.children].map(row => Object.fromEntries([...row.querySelectorAll('[name]')].map(input =>
        [input.name, input.type === 'number' ? val(input) : input.value])));
      apply({ kind:select.value, rows, water:val(cash) });
    })));
}

export default {
  id: 'sekhemas', label: 'Sekhemas',
  async show(el) {
    if (el.dataset.ready) return;
    el.dataset.ready = '1';
    try {
      const [catalog, first] = await Promise.all([api('/catalog'), api()]);
      setup(el, catalog, first);
    } catch {
      delete el.dataset.ready;
      fill(el, h('p', {class:'sk-error'}, status.server), button(t('Tentar novamente','Retry'), () => this.show(el)));
    }
  },
};
