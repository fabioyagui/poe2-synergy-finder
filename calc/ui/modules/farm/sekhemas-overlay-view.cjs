// Preload isolado. O desenho só recebe dados, sem expor IPC à página.
const { ipcRenderer } = require('electron');
const $ = selector => document.querySelector(selector);
const amount = n => Number.isSafeInteger(n) && n >= 0;
const coords = p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(n) && n >= 0 && n <= 1);
const numbered = row => row && amount(row.index);

function pin(row, tone, room) {
  if (!coords(row.pos)) return;
  const el = document.createElement('span');
  el.className = 'pin ' + tone;
  el.textContent = row.index == null ? '?' : row.index + 1;
  const [x, y] = row.pos;
  const clamp = (v, delta) => 'clamp(1em, ' + (100 * v) + '% ' +
    (delta < 0 ? '- ' : '+ ') + Math.abs(delta) + 'vh, 100% - 1em)';
  el.style.left = clamp(x, room ? 2.6 : 0);
  el.style.top = clamp(y, room ? -2.6 : 0);
  $('#marks').append(el);
}

function route(data, t) {
  const rooms = (data.rooms || []).filter(numbered);
  const visible = rooms.filter(r => r.visible !== false && r.affliction !== '?' && (r.room || r.reward));
  const best = new Set(visible.map(r => r.index)).size > 1 ? visible[0] : null;
  const inspected = visible[0];
  const points = rooms.map(r => r.pos).filter(coords);
  const right = points.length && points.reduce((sum, p) => sum + p[0], 0) < points.length / 2;
  if (!rooms.length || points.some(p => p[1] > .23)) {
    for (const pos of (data.nodes || []).filter(coords)) {
      if (!points.some(p => Math.abs(p[0]-pos[0]) < .02 && Math.abs(p[1]-pos[1]) < .039))
        pin({ pos }, 'uncertain', true);
    }
  }
  for (const r of rooms) pin(r, r === best ? 'best' : visible.includes(r) ? '' : 'uncertain', true);
  const hover = t('Passe o mouse em cada sala ligada por caminho dourado.', 'Hover over each room connected by a golden path.');
  const count = rooms.length + t(rooms.length === 1 ? ' sala' : ' salas', rooms.length === 1 ? ' room' : ' rooms');
  if (!rooms.length) return { mode: 'Sekhemas', title: t('Compare as salas', 'Compare rooms'),
    detail: data.preview?.length ? t('Fora das opções detectadas', 'Outside detected choices') : '', reason: hover };
  if (!inspected) return { right, count, mode: 'Sekhemas', title: t('Leitura incerta', 'Unclear reading'),
    reason: t('Confirme as aflições antes de escolher.', 'Check afflictions before choosing.') };
  const n = String(inspected.index + 1);
  const title = inspected.room || inspected.reward;
  const detail = [inspected.room && inspected.reward, inspected.affliction].filter(Boolean).join(' · ');
  const boss = ['Collapsing Cavern', 'Ceremonial Chamber', 'Sand Pit', 'Outside of Time'].includes(inspected.room);
  return {
    right, tone: best ? 'best' : '', count, title: n + ' · ' + title, detail,
    mode: best ? t('Melhor até agora', 'Best so far') : boss ? t('Chefe', 'Boss') : t('Sala lida', 'Inspected room'),
    reason: best || boss ? inspected.reason : hover,
  };
}

function merchant(data, t) {
  const { water, cost, remaining, partial } = data;
  const stock = (data.stock || []).filter(numbered);
  const order = (data.buy || []).map(i => stock.find(r => r.index === i));
  const safe = !partial && stock.length && amount(water) && stock.every(r => amount(r.price))
    && order.every(r => r?.buy && r.name) && new Set(order).size === order.length
    && amount(cost) && amount(remaining) && water - cost === remaining
    && order.reduce((sum, r) => sum + r.price, 0) === cost;
  const head = { right: true, mode: 'Balbala', count: amount(water) ? water + t(' de água', ' water') : '' };
  if (!safe) return {
    ...head, title: t('Leitura incompleta', 'Incomplete reading'),
    reason: t('Confira o saldo e os preços na loja.', 'Check your water and prices in the shop.'),
  };
  const first = order[0];
  if (!first) return { ...head, title: t('Guarde a água', 'Save your water'),
    reason: t('Nenhuma oferta indicada agora.', 'No suggested purchases right now.') };
  pin(first, 'offer', false);
  return {
    ...head, tone: 'offer', mode: t('Primeira escolha', 'First choice'),
    title: first.index + 1 + ' · ' + first.name,
    detail: first.price + t(' de água · Sobram ', ' water · ') + (water - first.price) + t('', ' left'),
    reason: first.reason,
  };
}

ipcRenderer.on('sekhemas', (_, data) => {
  const panel = $('aside');
  panel.hidden = true;
  $('#marks').replaceChildren();
  document.documentElement.lang = data.lang === 'en' ? 'en' : 'pt-BR';
  const t = (pt, en) => data.lang === 'en' ? en : pt;
  const info = data.kind === 'shop' ? merchant(data, t) : route(data, t);
  panel.className = (info.right ? 'right ' : '') + (info.tone || '');
  $('#mode').textContent = info.mode;
  $('#count').textContent = info.count || '';
  $('h1').textContent = info.title;
  $('#detail').textContent = info.detail || '';
  $('p').textContent = info.reason || '';
  panel.hidden = false;
});
