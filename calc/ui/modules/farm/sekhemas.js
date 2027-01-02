import { h, fill } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { style } from './common.js';
import { dashboard } from './sekhemas-run.js';
import { market, openRelic } from './sekhemas-market.js';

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
  unknown: t('Envie a janela inteira em inglês com o altar, a prova, o mapa ou a loja.', 'Use the full English altar, trial, map or merchant screen.'),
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

function setup(el, catalog, first) {
  const start = first.state;
  const goal = pick([['farm', t('Farm de chaves', 'Key farming')], ['relics', t('Farm de relíquias', 'Relic farming')], ['safe', t('Concluir em segurança', 'Safe completion')],
    ['speed', t('Velocidade', 'Speed')], ['nohit', t('Sem tomar hit', 'No hit')]], start.goal);
  const floor = pick([['auto', 'Auto'], 1, 2, 3, 4], start.autoFloor ? 'auto' : start.floor);
  const honour = number(100, start.honour);
  const water = number(99999, start.water);
  const controls = h('div', { class: 'sk-fields' }, label(t('Objetivo', 'Goal'), goal), label(t('Andar', 'Floor'), floor),
    label(t('Honra (%)', 'Honour (%)'), honour), label(t('Água no mapa', 'Map water'), water));
  const note = h('p', { class: 'sk-error', role: 'alert', hidden: true });
  const lamp = h('span', { class: 'sk-lamp', role: 'status' });
  const guide = h('div', { class: 'sk-result' });
  const toggle = button('', () => run('', { op: last.active ? 'stop' : 'start', state: config() }), 'sk-main');
  const edit = h('details', { class: 'sk-editor' });
  const selected = { boons: new Set(start.boons), afflictions: new Set(start.afflictions) };
  let last, signature, busy = false, dirty = false;
  function config() {
    return { goal: goal.value, floor: Number(floor.value) || 1, autoFloor: floor.value === 'auto', honour: val(honour), water: val(water),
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
  const side = h('aside', { class: 'sk-side' }, h('h3', {}, t('Minha prova', 'My trial')), controls, badges(),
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
      if (dirty) { dirty = false; update(); }
    }
  }
  function draw(data) {
    last = data;
    trial.update(data);
    lamp.textContent = status[data.status] || status.off;
    lamp.classList.toggle('on', data.active);
    toggle.textContent = data.active ? t('Desligar overlay', 'Stop overlay') : t('Ativar overlay', 'Start overlay');
    upload.disabled = edit.hidden = data.active;
    const sig = JSON.stringify([data.rooms, data.stock, data.partial, data.water, data.preview, data.source, data.nodes, data.active, data.kind]);
    if (sig === signature) return;
    signature = sig;
    render(guide, data);
    if (!data.active) editor(edit, catalog, data, rows => run('', {op:'manual', ...rows}));
  }
  const lesson = (id, seconds, title) => h('a', { href: `https://www.youtube.com/watch?v=${id}&t=${seconds}s`, target: '_blank', rel: 'noreferrer' }, title + ' ↗');
  const trial = dashboard(t, body => run('', body), openRelic);
  const searches = market(t);
  const trade = button(t('Relíquias e Baryas ↓', 'Relics & Baryas ↓'), () => searches.scrollIntoView({ block: 'start' }));
  fill(el, h('div', { class: 'sk-frame' }, h('header', {}, h('h2', {}, 'Trial of the Sekhemas'), lamp,
    h('div', { class: 'sk-actions' }, file, clear, upload, trade, toggle)), note,
    trial.strip, h('div', { class: 'sk-layout' }, side, h('div', { class: 'sk-board' }, guide, trial.panel, edit)),
    searches,
    h('footer', {}, h('strong', {}, t('Guias em vídeo', 'Video guides')),
      lesson('JuePPxTSKIc', 220, t('Mapa e recompensas', 'Map and rewards')),
      lesson('8qtBmBkPoFY', 205, t('Aflições', 'Afflictions')),
      lesson('8wdTvnfcaB8', 594, t('Mercador', 'Merchant')))));
  draw(first);
  if (!first.active && first.lang !== lang) update();
  setInterval(() => { if (el.getClientRects().length && !document.hidden && !busy && !edit.open) run(''); }, 1200);
}

function render(box, data) {
  const shop = data.kind === 'shop';
  const rows = shop ? data.stock : data.rooms;
  const visible = rows.filter(r => r.visible !== false && r.affliction !== '?');
  const best = shop ? rows[data.buy[0]] : visible.length > 1 ? visible[0] : null;
  const boss = !shop && rows.length === 1 && !rows[0].room.endsWith(' Trial');
  const viewed = { image: t('Imagem', 'Image'), manual: t('Manual', 'Manual'), game: t('Última tela do jogo', 'Last game view') }[data.source];
  const extra = (data.preview || []).map(r => h('p', { class: 'sk-warning' },
    t('Fora das opções detectadas', 'Outside detected choices'), ' · ', [r.room, r.reward, r.affliction].filter(Boolean).join(' · ')));
  if (!rows.length && !shop) {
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
      ].map(s => h('li', {}, s))), extra,
      h('p', {}, data.active ? t('O guia só lê o PoE 2 em primeiro plano. As escolhas são suas.', 'Only the focused PoE 2 window is read. You make every choice.')
        : t('Sem overlay, cole uma captura com Ctrl+V ou compare manualmente.', 'With the overlay off, paste a screenshot with Ctrl+V or compare manually.'))));
    return;
  }
  const summary = shop ? data.partial ? t('Confira os preços e o saldo', 'Check prices and balance')
    : best ? t('Primeira compra', 'Buy first') + ' · ' + best.name : t('Guarde a água', 'Save your water')
    : best ? t('Melhor das lidas', 'Best inspected') + ' · ' + (best.index + 1) + ' · ' + best.room
    : boss ? t('Chefe', 'Boss') + ' · ' + rows[0].room : t('Confira outra opção', 'Inspect another option');
  const stat = (text, amount) => h('span', {}, text, ' ', h('b', {}, amount ?? '—'));
  const balance = shop ? h('div', { class: 'sk-stats' }, stat(t('Água', 'Water'), data.water),
    stat(t('Cesta', 'Basket'), data.partial ? null : data.cost), stat(t('Resta', 'Left'), data.remaining))
    : h('div', { class: 'sk-stats' }, data.water != null && stat(t('Água', 'Water'), data.water), stat(t('Salas lidas', 'Rooms read'), rows.length));
  fill(box, h('div', { class: 'sk-top' }, h('div', {}, h('small', {}, viewed, ' · ', shop ? 'Balbala' : t('Mapa', 'Map')), h('h3', {}, summary)), balance),
    extra, data.partial && h('p', { class: 'sk-warning' }, t('Leitura incompleta. Confirme os dados antes de decidir.', 'Incomplete reading. Confirm the details before choosing.')),
    rows.map(r => {
      const n = data.buy.indexOf(r.index);
      const mark = shop ? (n < 0 ? '' : String(n + 1)) : String(r.index + 1);
      const tone = (shop ? r.buy : best === r) ? ' good' : '';
      return h('div', { class: 'sk-row' + tone }, h('b', { class: 'sk-index' }, mark || '–'),
        h('div', {}, h('strong', {}, shop ? r.name : r.room),
          shop && r.amount ? ' · ' + r.amount : null, !shop && r.reward && h('span', {class:'sk-reward'}, r.reward),
          !shop && r.affliction && h('span', { class: 'sk-bad' }, r.affliction === '?' ? t('Aflição incerta', 'Unclear affliction') : r.affliction),
          h('p', {}, r.reason)), shop && h('strong', {class:'sk-cost'}, r.price ?? '—', h('small', {}, t('Água', 'Water'))));
    }),
    h('p', {class:'sk-foot'}, shop ? t('Números indicam a ordem sugerida. Reconfira a cada compra, desconto ou troca de ofertas.', 'Numbers show purchase order. Recheck after every purchase, discount or reroll.')
      : t('A comparação considera as salas lidas. Limpe a leitura se a rota mudar.', 'Only inspected rooms are compared. Clear the reading if your route changes.')));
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
    const rows = select.value === 'shop' ? data.stock : [...data.rooms].sort((a,b) => a.index-b.index);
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
