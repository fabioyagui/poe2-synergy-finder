import { $, h, fill } from '../../js/dom.js';
import { buildIndex } from '../../js/trade.js';
import { tradeUrl } from './breach-trade.js';
import { marketIndex } from './stash-catalog-value.js';
import { record, attachSlots, groupLooseReads, describeItem, tradeQuery } from './stash-catalog.js';
import { searches } from './stash-catalog-regex.js';
import { painter } from './stash-catalog-marks.js';

const overlay = location.hash === '#overlay';
const paint = overlay && painter($('markers'), $('mark-summary'));
const store = 'hideout:stash-catalog:v1';
const endpoint = '/local/farm/stash-catalog';
const labels = {high:'Destaque', check:'Conferir', low:'Sem sinal'};
const rank = { high:3, check:2, low:1 };
const list = [], selected = new Set(), excluded = new Set(), manual = new Set(), analyzed = new WeakMap();
const slots = new Map();
let located = 0, waitingForSlot = 0;
let index, market, league, session = '', after = 0, focus, view = '', pages = [], page = 0;
let state = {}, running = false, pending = false, timer, connected = false, single = 0;
const el = (tag, cls, ...children) => h(tag, { class:cls }, children);
const text = (id, str) => { if ($(id).textContent !== str) $(id).textContent = str; };
const pill = (level, label) => el('span','pill ' + level, label || labels[level]);
const price = n => Number(n.toFixed(2)).toLocaleString('pt-BR') + ' div';
const summary = item => [item.name !== item.base && item.base, item.ilvl && 'iLvl ' + item.ilvl,
  item.area && 'Área ' + item.area, item.trials && item.trials + ' provas'].filter(Boolean).join(' · ');
const count = entry => entry.known + '/' + entry.rows.length;
const readLabel = entry => entry.rows.length ? count(entry) + ' mods' :
  entry.item.area ? 'Área ' + entry.item.area : 'Sem mods';
const place = e => e.slot ? 'L' + (e.slot[3]+1) + ' · C' + (e.slot[2]+1) :
  e.readings ? e.readings + ' leituras' : '';
function icon(base) {
  const slug = base.toLowerCase().replace(/^time-lost /,'').replaceAll(' ','-');
  const art = /^(?:ruby|emerald|sapphire|diamond|(?:amphora|coffer|incense|seal|tapestry|urn|vase)-relic)$/.test(slug)
    ? 'modules/farm/art/sekhemas/' + slug + '.webp' : 'art/ui/trial-sekhemas.webp';
  return h('img', { alt:'', class:'icon', src:art, onerror:e => { e.target.hidden = true; } });
}
function details(entry) {
  const hit = analyzed.get(entry);
  if (hit && hit.index === index && hit.market === market) return hit.result;
  const result = describeItem(entry, index, market);
  analyzed.set(entry, {index, market, result});
  return result;
}
function reason(e) {
  const {item, value} = e;
  if (!item.identified) return 'Item não identificado';
  if (value.reasons.length) return value.reasons.join(' · ');
  if (item.kind === 'barya') return summary(item) || 'Confira a área';
  if (item.rarity === 'Unique') return 'Único · compare os valores dos mods';
  if (/^Time-Lost/i.test(item.base)) return 'Time-Lost · confira o raio e as passivas';
  if (e.review) return 'Descrição incompleta · use Ctrl+C';
  if (e.similar) return e.similar.best + ' mods em comum com anúncios desta base';
  if (value.count) return value.count + ' anúncios semelhantes';
  return item.kind === 'other' ? 'Fora da triagem de Sekhemas' : 'Nenhuma combinação destacada';
}

function save() {
  if (overlay) return;
  try {
    localStorage.setItem(store,JSON.stringify({ list, session, after, selected:[...selected], excluded:[...excluded], manual:[...manual] }));
  } catch {
    text('error','Sem espaço no navegador. O catálogo ficará disponível apenas nesta janela.');
  }
}
function restore() {
  try {
    const data = JSON.parse(localStorage.getItem(store));
    if (!data || !Array.isArray(data.list)) return;
    list.push(...data.list);
    data.selected.forEach(k => selected.add(k));
    data.excluded.forEach(k => excluded.add(k));
    data.manual?.forEach(k => manual.add(k));
    session = data.session;
    after = data.after;
  } catch { text('error','Não foi possível restaurar a última aba.'); }
}
function suggest(e) {
  if (details(e).value.priority === 'high' && !excluded.has(e.key)) selected.add(e.key);
  else if (!manual.has(e.key)) selected.delete(e.key);
}
function merged(e, replaced) {
  if (focus === replaced) focus = e.key;
  if (manual.has(replaced) || excluded.has(replaced)) mark(e,manual.has(replaced));
  selected.delete(replaced); excluded.delete(replaced); manual.delete(replaced);
  suggest(e);
}
function ingest(event, id) {
  const e = record(list, event, id, merged);
  if (!e) return false;
  suggest(e);
  if (list.length > 576) {
    const first = list.shift();
    selected.delete(first.key); excluded.delete(first.key); manual.delete(first.key);
  }
  focus = e.key;
  return true;
}
function mark(e, enabled) {
  if (enabled) { selected.add(e.key); excluded.delete(e.key); manual.add(e.key); }
  else { selected.delete(e.key); excluded.add(e.key); manual.delete(e.key); }
}
function showOverlay() {
  const entry = list.at(-1), e = entry && details(entry);
  const highs = list.filter(d => details(d).value.priority === 'high').length;
  const info = state.ocrError ? 'OCR indisponível · use Ctrl+C' : state.hover ? 'Pare o mouse sobre cada item' : 'Use Ctrl+C sobre cada item';
  fill($('overlay'),
    el('div','line top', el('h2','', e ? 'Última leitura' : 'Catálogo'),
      el('span','', list.length + (list.length === 1 ? ' item' : ' itens') + ' · ' + highs + (highs === 1 ? ' destaque' : ' destaques'))),
    e ? [
      el('div','identity', icon(e.item.base), el('div','', el('strong','',e.item.name), el('p','',summary(e.item))),pill(e.value.priority)),
      el('div','signals', e.value.reasons.length ? e.value.reasons.slice(0,3).map(s => {
        const mod = e.rows.find(r => r.line === s)?.mod;
        return el('p','',mod && mod.label !== mod.template ? mod.label + (mod.value == null ? '' : ' · ' + mod.value) : s);
      }) : el('p','',reason(e))),
      el('div','line',el('span',e.visual ? 'amber':'green',(e.visual ? 'Visual · ' : 'Ctrl+C · ') + readLabel(e)),
        e.value.median ? price(e.value.median) + ' anunciado' : e.review ? 'Confira com Ctrl+C' : 'Último registro'),
    ] : [el('div','identity',icon('Ruby'),el('strong','',info)),el('p','','Joias, relíquias e Baryas · jogo em inglês')],
    el('p','hint',state.ocrError ? info : e?.visual ? 'Ctrl+C no mesmo lugar confirma o texto.' : 'Encerre a leitura no Hideout.'));
}
function renderRegex(reset = true) {
  if (reset) { pages = searches(list, selected); page = 0; }
  const p = pages[page];
  text('picked', selected.size + (selected.size === 1 ? ' marcado' : ' marcados'));
  $('regex').value = p?.query || '';
  $('prev').disabled = !page;
  $('next').disabled = page >= pages.length - 1;
  $('pages').hidden = pages.length < 2;
  text('page',(page+1) + ' / ' + pages.length);
  text('copy','Copiar regex');
  $('copy').disabled = !p;
  text('coverage', p ? p.keys.length + ' marcados nesta busca · ' + p.query.length + '/250 caracteres. ' +
    (p.extras ? 'Também encontra ' + p.extras + ' não marcados.' : 'Cole na busca do baú.') :
    'Os destaques novos entram automaticamente. Você escolhe os demais.');
}
function detail(e) {
  const root = $('detail');
  if (!e) {
    fill(root,el('h2','','Como funciona a triagem'), el('p','','O leitor liga cada linha ao mod do jogo e preserva o valor lido.'),
      el('div','guide',pill('high'), 'Dois ou mais sinais de interesse ou uma mediana local a partir de 10 div.',
        pill('check'),'Um sinal, base especial ou item que merece avaliação manual.',
        pill('low'),'Nenhum critério encontrado. O item ainda pode ter valor.'),
      el('p','hint','O preço só aparece para texto confirmado com pelo menos três anúncios recentes comparáveis.'));
    return;
  }
  const { item, rows, value } = e;
  const trade = el('div','comparison'), unique = item.rarity === 'Unique';
  const subset = new Set(rows.filter(r=>r.mod));
  let revision = 0;
  async function updateTrade() {
    const seq = ++revision;
    fill(trade);
    if (!league || !['relic','jewel','barya'].includes(item.kind)) return;
    try {
      const query = tradeQuery(e, index, [...subset]);
      if (!query) return;
      const href = await tradeUrl(league, query);
      if (seq === revision) fill(trade,h('a',{class:'button',href,target:'_blank',rel:'noopener'},
        unique ? 'Comparar pelo nome no Trade' : 'Comparar no Trade · ' + (subset.size || 'base')),
        e.visual && el('small','amber','Confira os valores antes de buscar.'));
    } catch { if (seq === revision) fill(trade,'Revise os mods selecionados.'); }
  }
  fill(root,
    el('div','identity',icon(item.base),el('div','',el('h2','',item.name),el('p','',summary(item))),pill(value.priority)),
    el('div','line modtitle',el('strong','','Mods reconhecidos · ' + count(e)), el('span',e.visual?'amber':'green',e.visual?'Visual':'Texto do jogo')),
    e.visual && el('p','hint','Confira com Ctrl+C no mesmo item. A leitura visual pode omitir linhas ou errar valores.'),
    rows.map(r => {
      const checkbox = r.mod && !unique && item.kind !== 'other' && h('input',{type:'checkbox', checked:true,
        onchange:ev => { if (ev.target.checked) subset.add(r); else subset.delete(r); updateTrade(); }});
      return el('label','mod ' + (value.reasons.includes(r.line) ? 'hit':''),
        checkbox || el('span','',r.mod ? '✓':'?'),
        el('span','',r.line, r.corrected && el('small','amber','Lido como “' + r.raw + '”'),
          el('small','',r.mod ? r.mod.label + (r.mod.value == null ? '' : ' · ' + r.mod.value) : 'Sem correspondência no índice')));
    }),
    (!rows.length || !value.reasons.length) && el('p','hint',reason(e)),
    el('div','quote', value.median ? [
      el('strong','green',price(value.median) + ' · mediana anunciada'),
      el('p','',price(value.min) + ' a ' + price(value.max) + ' · ' + value.count + ' anúncios · até ' + value.ageDays + ' dias'),
    ] : e.visual ? 'Valor pendente de confirmação pelo texto.' : !market ? 'Preços locais indisponíveis.' :
      value.count >= 3 ? 'Anúncios antigos demais para estimar.' : 'Sem estimativa · ' + value.count + ' de 3 anúncios comparáveis.'),
    e.similar && el('p','hint',e.similar.count + ' anúncio(s) locais com ' + e.similar.best +
      ' mods em comum nesta base, sem comparar os valores. Exemplo · ' + e.similar.sample.join(' · ')),
    trade,
    h('button',{class:'remove',onclick:()=>{
      list.splice(list.findIndex(r => r.key === e.key),1); selected.delete(e.key); excluded.delete(e.key); manual.delete(e.key);
      focus = null; save(); render();
    }},'Remover do catálogo'));
  updateTrade();
}
function render() {
  if (overlay) return showOverlay();
  const all = list.map(details).reverse();
  const stats = [['','Lidos'],['high','Destaques'],['check','Conferir'],['visual','Visuais']];
  const accept = (e,v) => !v || (v === 'visual' ? e.visual : e.value.priority === v);
  fill($('metrics'), stats.map(([v,label]) => h('button',{class:v,'aria-pressed':String(view === v),
    onclick:()=>{view = v; render();}},el('b','',all.filter(e=>accept(e,v)).length), label)));
  const term = $('search').value.toLowerCase().trim();
  const shown = all.filter(e => accept(e,view) && (!$('kind').value || e.item.kind === $('kind').value) &&
    (!term || [e.item.name,e.item.base,...e.rows.flatMap(r=>[r.line,r.raw,r.mod?.label])].join(' ').toLowerCase().includes(term)));
  if ($('order').value === 'priority') shown.sort((a,b) => rank[b.value.priority] - rank[a.value.priority] ||
    (b.value.median || 0) - (a.value.median || 0) || b.value.reasons.length - a.value.reasons.length);
  const active = shown.find(e=>e.key === focus) || shown[0];
  $('all').checked = !!shown.length && shown.every(e=>selected.has(e.key));
  $('all').indeterminate = !$('all').checked && shown.some(e=>selected.has(e.key));
  $('all').disabled = !shown.length;
  $('all').onchange = ev => { shown.forEach(e=>mark(e,ev.target.checked)); save(); render(); };
  $('clear').disabled = !list.length || running;
  $('deselect').disabled = !selected.size;
  $('suggest').disabled = !shown.some(e=>e.value.priority === 'high');
  $('suggest').onclick = () => { shown.filter(e=>e.value.priority === 'high').forEach(e=>mark(e,true)); save(); render(); };
  fill($('list'), shown.length ? shown.map(e =>
    el('div','record' + (active === e ? ' active' : ''),
      h('input',{type:'checkbox',checked:selected.has(e.key),'aria-label':'Localizar ' + e.item.name,
        onchange:ev=>{mark(e,ev.target.checked);save();render();}}),
      h('button',{class:'open',onclick:()=>{focus=e.key;render();}},
        el('span','identity',icon(e.item.base),el('span','',el('strong','',e.item.name),el('small','',reason(e)))),
        el('span','reading',e.visual?'Visual':'Texto',el('small',e.review?'amber':'', readLabel(e)),
          place(e) && el('small','',place(e))),
        el('span','priority',pill(e.value.priority),e.value.median && el('small','green',price(e.value.median)))))) :
    el('div','empty',el('div','trio',icon('Ruby'),icon('Seal Relic'),icon('Djinn Barya')),
      el('h2','',list.length ? 'Nenhum item neste filtro' : 'Sua aba começa aqui'),
      el('p','',list.length ? 'Tente outro nome ou tipo de item.' : 'Ative o overlay e percorra as joias, relíquias e Baryas no jogo. A lista se preenche a cada leitura.')));
  text('shown',shown.length + ' de ' + list.length + ' itens');
  detail(active); renderRegex();
}

function status() {
  if (overlay) return;
  const errors = { capture:'Leitor indisponível. Use Colar itens.', overlay:'Não foi possível iniciar a janela do overlay.',
    idle:'Leitura encerrada após 15 minutos sem itens.' };
  text('state', !connected ? 'Servidor sem leitor · use Colar itens' : errors[state.error] ||
    (!running ? 'Leitura desligada' : (state.ocrError ? 'OCR indisponível · use Ctrl+C' :
      (state.hover ? 'Leitura visual + Ctrl+C' : 'Apenas Ctrl+C')) + (state.open ? ' · no jogo' : ' · aguardando o PoE 2')));
  $('state').className = running ? 'green' : '';
  $('start').disabled = pending || !connected;
  $('hover').disabled = pending || running;
  $('mark-toggle').disabled = pending || !connected;
  $('mark-toggle').checked = state.markers !== false;
  $('clear-marks').disabled = pending || !running || !(state.seq > state.markAfter);
  $('clear').disabled = pending || running || !list.length;
  text('start',running ? 'Parar leitura' : 'Ativar overlay');
}
async function sync(op) {
  if (pending) return;
  clearTimeout(timer);
  pending = !!op;
  if (op) status();
  const ticket = ++single;
  let more = false;
  try {
    const response = await fetch(endpoint + (op ? '' : '?' + new URLSearchParams({ session, after, located })),{
      cache:'no-store', signal:AbortSignal.timeout(op ? 8000 : 3600),
      ...(op ? {method:'POST',headers:{'Content-Type':'application/json','X-Hideout':'farm'},
        body:JSON.stringify(op === 'start' ? {op,hover:$('hover').checked} : {op})} : {}),
    });
    if (!response.ok) throw new Error('catalog');
    const data = await response.json();
    if (ticket !== single || !Array.isArray(data.items)) return;
    let changed = running !== data.active || state.ocrError !== data.ocrError;
    connected = true; running = data.active; state = data;
    if (overlay) window.stashOverlay?.position(!running ? 'stopped' : data.open ? data.rect : null);
    if (data.session !== session) {
      session = data.session; after = 0; changed = true;
      slots.clear(); located = waitingForSlot = 0;
    }
    // The server can locate a read after delivering its text. Retain positions
    // for later pages and reconcile previously saved rows on the first poll.
    const positions = data.slots ?? data.board?.marks.map(([id,...box]) =>
      [id,data.board.floor,data.board.grid[4],...box]) ?? [];
    for (const [id,...slot] of positions) {
      slots.set(id,slot);
      if (data.slots) located = Math.max(located,id);
    }
    while (slots.size > 576) slots.delete(slots.keys().next().value);
    if (positions.length && attachSlots(list,session,slots,merged)) changed = true;
    for (const event of data.items) {
      if (event.id <= after) continue;
      const slot = slots.get(event.id);
      // Give the grid worker one poll to catch up before showing a provisional
      // duplicate. Do not hold up older pages or Ctrl+C with OCR disabled.
      const pendingSlot = !slot && data.hover && !!data.board;
      if (pendingSlot && running && event.id === data.seq && event.id !== waitingForSlot) {
        waitingForSlot = event.id;
        break;
      }
      ingest({...event,slot,pendingSlot},session);
      after = event.id; changed = true;
    }
    if ((positions.length || changed) && groupLooseReads(list,session,located,merged)) changed = true;
    more = data.more;
    if (changed) { save(); render(); }
    if (overlay) paint(state,list,details);
  } catch {
    if (ticket !== single) return;
    connected = false;
    if (overlay) window.stashOverlay?.position(null);
  } finally {
    if (ticket === single) {
      pending = false; status();
      if (overlay || running || more) timer = setTimeout(()=>sync(), more ? 10 : overlay ? 180 : 620);
    }
  }
}
async function load() {
  try {
    const data = await fetch('data/index/trade.json').then(r=>r.json());
    index = buildIndex(data);
    let saved;
    try { saved = localStorage.getItem('calc-ui:league'); } catch {}
    league = index.leagues.includes(saved) ? saved : index.leagues[0];
    text('league',league);
    if (!overlay) {
      const response = await fetch('/local/farm/shops?league=' + encodeURIComponent(league),{cache:'no-store'});
      if (response.ok) market = marketIndex(await response.json());
    }
  } catch { /* The local collection and regex still work without a shop cache. */ }
  text('market',market ? 'Referência de preço por anúncios locais em Divine. Não são vendas confirmadas.' : 'Sem anúncios locais para comparar.');
  for (const e of list) if (!excluded.has(e.key) && details(e).value.priority === 'high') selected.add(e.key);
  render(); save();
}
if (overlay) {
  document.documentElement.classList.add('hud');
  $('overlay').hidden = false;
} else {
  restore();
  $('catalog').hidden = false;
  $('start').onclick = ()=>sync(running ? 'stop' : 'start');
  $('mark-toggle').onchange = e=>sync(e.target.checked ? 'showMarks' : 'hideMarks');
  $('clear-marks').onclick = ()=>sync('clearMarks');
  $('manual').onclick = ()=>{ $('paste').showModal(); $('input').focus(); };
  $('cancel').onclick = ()=>$('paste').close();
  $('add').onclick = ()=>{
    const chunks = $('input').value.trim().replace(/\r/g,'').split(/\n(?=Item Class: )/i);
    let n = 0;
    const id = crypto.randomUUID();
    const invalid = chunks.filter(chunk => !ingest({id:++n,text:chunk},id));
    $('input').value = invalid.join('\n');
    text('invalid',invalid.length ? 'Confira o cabeçalho em inglês dos itens que sobraram.' : '');
    if (!invalid.length) $('paste').close();
    view = ''; $('kind').value = $('search').value = '';
    save();render();
  };
  $('clear').onclick = ()=>{
    if (!running && confirm('Limpar os itens e a seleção desta aba?')) {
      list.length = 0; selected.clear(); excluded.clear(); manual.clear(); focus = null; view = '';
      $('kind').value = $('search').value = '';
      save(); render();
    }
  };
  $('deselect').onclick = ()=>{ list.forEach(e=>mark(e,false)); save();render(); };
  $('search').oninput = $('kind').onchange = $('order').onchange = ()=>render();
  $('prev').onclick = ()=>{page--;renderRegex(false);};
  $('next').onclick = ()=>{page++;renderRegex(false);};
  $('copy').onclick = async ()=>{
    try { await navigator.clipboard.writeText($('regex').value);text('copy','Copiado ✓'); }
    catch { $('regex').select();text('copy','Use Ctrl+C'); }
  };
  window.addEventListener('focus',()=>{ if (!running) sync(); });
}
render();
load();
sync();
