// Painel local. A autorização e a conexão com a Twitch ficam no processo do Hideout.
import { h, fill } from '../../js/dom.js';
import { captionPanel } from './cc.js';
import { searchPanel } from './search.js';
import { phonePanel } from './mobile.js';
import { lang, locale } from '../../js/i18n.js';

document.head.append(h('link', { rel: 'stylesheet', href: new URL('./radar.css', import.meta.url).href }));
const dict = lang === 'pt' ? {} : await fetch(new URL('./en.json', import.meta.url)).then(r => r.json()).catch(() => ({}));
const t = s => dict[s] || s;
const messages = {
  idle: 'Desligado', code: 'Aguardando sua aprovação', starting: 'Conectando…', live: 'Monitorando',
  retry: 'Reconectando', expired: 'Código expirado. Gere outro.', authorize: 'Autorize novamente na Twitch.',
  client: 'Confira o Client ID do aplicativo Public.', channels: 'Informe de 1 a 18 canais diferentes, sem espaços no nome.',
  missing: 'Nenhum canal encontrado. Confira os nomes.', failure: 'Falha local. Tente iniciar novamente.',
  search: 'Use de 1 a 8 alternativas e até 160 caracteres. Evite links e dados pessoais.',
  'watch-limit': 'Limite de 24 buscas. Remova uma para criar outra.',
  storage: 'Falha ao salvar neste perfil do Windows.', wait: 'Espere 10 segundos entre testes.',
  network: 'Sem conexão com a Twitch.', api: 'A Twitch recusou o pedido.', limit: 'Aguardando o limite da Twitch.',
  denied: 'Um ou mais chats recusaram o acesso.', socket: 'Reconectando o chat.',
  dependency: 'Chat indisponível. Instale websockets conforme o guia do radar.',
  invalid: 'Pedido inválido.', server: 'Reabra o servidor do Hideout atualizado e recarregue a página.',
  voice: 'Voz · IA', tip: 'Pista de uma pessoa no chat', cc: 'Legenda da live', team: 'Streamer ou moderação', chat: 'Duas pessoas no chat', title: 'Título da live', clip: 'Título do clipe',
  other: 'Outro jogo', offline: 'Offline', poe: 'PoE 2', unknown: 'Sem consulta', absent: 'Não encontrado',
};
const msg = key => t(messages[key] || messages.invalid);
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', referrerPolicy: 'no-referrer' }, text);
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: cls, onclick }, t(label));
const hint = (...parts) => h('p', { class: 'hint' }, ...parts);
const time = seconds => new Date(seconds * 1000).toLocaleTimeString(locale);
const live = name => 'https://www.twitch.tv/' + name;

function startWindow(data) {
  if (!data) return '';
  if (data.count < 5) return t('Poucos dados') + ' · ' + data.count;
  if (!data.hits) return t('Variável') + ' · ' + data.count;
  const clock = n => {
    const date = new Date();
    date.setUTCHours(0, n, 0, 0);
    return date.toTimeString().slice(0, 5);
  };
  const range = clock(data.start) + (data.end !== data.start ? '–' + clock(data.end) : '');
  return range + ' · ' + data.hits + '/' + data.count;
}

function card(a) {
  const market = a.kind === 'market';
  const action = a.intent === 'bought' ? t('Compra relatada') : t('Procura');
  const heading = market ? action : a.kind === 'search' ? t('Busca ativa')
    : a.kind === 'strategy' ? t('Possível estratégia') : t('Possível build');
  return h('article', { class: 'rd-alert' + (market ? ' rd-market' : '') },
    h('div', { class: 'rd-row' }, h('time', {}, time(a.at)), link(live(a.channel), a.channel), hint(msg(a.source))),
    h('h3', {}, heading, ' · ', market ? a.item || t('Mods') : a.topic,
      a.price && ' · ' + a.price),
    market && h('div', { class: 'rd-row rd-mods' }, a.mods.map(mod => h('span', {}, mod)),
      a.context && h('strong', {}, a.context)),
    a.detail && h('p', {}, a.detail),
    h('div', { class: 'rd-row' }, link(live(a.channel), t('Abrir live')),
      a.clip && link(a.clip, t('Ver clipe')), a.vod && link(a.vod, t('Rever o minuto anterior')), a.url && link(a.url, t('Abrir build'))));
}

let refresh;
function mount(el) {
  let current, inFlight = false, timer, lastAlerts;
  const cc = captionPanel(el, t);
  const phone = phonePanel(t, msg, request);
  const search = searchPanel(t, msg, locale);
  const title = h('strong', { role: 'status', class: 'rd-state' }, '…');
  const problems = h('div', { class: 'rd-warn', role: 'alert' });
  const info = h('div', { class: 'rd-metrics' });
  const result = h('p', { class: 'rd-note', role: 'status' });
  const code = h('div', { class: 'rd-code', hidden: true });
  const client = h('input', { placeholder: 'Client ID', autocomplete: 'off', spellcheck: false, maxLength: 64 });
  const chat = h('input', { type: 'checkbox', checked: true });
  const notify = h('input', { type: 'checkbox', checked: true });
  const rows = Array.from({ length: 18 }, (_, i) => ({
    login: h('input', { 'aria-label': t('Canal') + ' ' + (i + 1), spellcheck: false, maxLength: 90 }),
    state: h('span', { class: 'hint' }), hours: h('small', { class: 'rd-hours' }),
  }));
  const setNames = names => rows.forEach(({ login }, i) => { login.value = names[i] || ''; });
  const connect = btn('Gerar código', () => request('connect'), 'primary');
  const apply = btn('Salvar e ligar', () => request('start'), 'primary');
  const pause = btn('Pausar', () => request('pause'));
  const forget = btn('Esquecer conta', () => {
    if (confirm(t('Apagar autorização local, canais e alertas deste PC?'))) request('forget');
  }, 'ghost');
  const test = btn('Testar aviso', () => request('test'));
  const clear = btn('Limpar', () => request('clear'), 'ghost');
  const alerts = h('div', { class: 'rd-feed', 'aria-live': 'polite' });
  const setup = h('details', { class: 'rd-setup', open: true },
    h('summary', {}, t('Conectar sua conta da Twitch')),
    h('ol', {},
      h('li', {}, t('No PC ou celular, ative a '), link('https://www.twitch.tv/settings/security', t('autenticação em duas etapas')), '.'),
      h('li', {}, link('https://dev.twitch.tv/console/apps/create', t('Cadastre um aplicativo')), t(' com nome único. Escolha Public. Se pedir um redirecionamento, adicione '), h('code', {}, 'http://localhost'), '.'),
      h('li', {}, t('Em Manage, copie o Client ID público. Cole abaixo e gere o código.')),
      h('li', {}, t('Aprove a leitura do chat na Twitch. O radar começa automaticamente.'))),
    h('div', { class: 'rd-row' }, h('label', {}, 'Client ID ', client), connect),
    hint(t('Nunca cole senha, token ou Client Secret. A autorização fica protegida pelo Windows neste PC.')));
  const settings = h('section', { class: 'rd-panel' },
    h('div', { class: 'rd-row' }, h('h2', {}, t('Canais')), btn('Restaurar sugestões', () => setNames(current?.defaults || []), 'ghost')),
    hint(t('Use o nome ou o link do canal. Deixe em branco para remover.')),
    hint(t('Início na hora local · lives na faixa / últimas sessões. Todos os jogos, até 30 dias.')),
    h('div', { class: 'rd-channels' }, rows.map(({ login, state, hours }, i) =>
      h('div', {}, h('span', {}, String(i + 1).padStart(2, '0')), login, h('div', {}, state, hours)))),
    h('label', { class: 'rd-option' }, chat, t('Ler chat em tempo real')),
    hint(t('Desmarque para acompanhar só títulos de lives e clipes.')),
    h('label', { class: 'rd-option' }, notify, t('Mostrar avisos do Windows')), h('div', { class: 'rd-row rd-buttons' }, apply, pause, test),
    result, forget);
  const onlyMarket = h('input', { type: 'checkbox', onchange: () => { if (current) showAlerts(current); } });
  function showAlerts(s) {
    const items = onlyMarket.checked ? s.alerts.filter(a => a.kind === 'market') : s.alerts;
    fill(alerts, items.length ? items.map(card) : h('div', { class: 'rd-empty' },
      h('strong', {}, t('Nenhum indício ainda')),
      hint(t('Procura de joias com mods, compras para farm ou uma nova combinação de habilidades podem gerar avisos.'))));
  }
  const feed = h('section', { class: 'rd-panel' },
    h('div', { class: 'rd-row' }, h('h2', {}, t('Indícios recentes')), clear),
    h('label', { class: 'rd-option' }, onlyMarket, t('Mostrar só procura de itens, mods e compras')),
    hint(t('Triagem local em português e inglês. Confira na fonte se a ideia funciona e se é inédita.')), alerts);
  fill(el,
    h('header', { class: 'rd-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Twitch · Path of Exile 2'),
      h('h1', {}, t('Radar de builds e estratégias'))), title),
    problems, info, search.el, h('div', { class: 'rd-grid' }, h('div', { class: 'rd-stack' }, code, setup, cc.el, feed),
      h('div', { class: 'rd-stack' }, phone.el, settings)),
    hint(t('O PC precisa estar acordado e o servidor local aberto. A IA de voz é opcional e roda neste PC.')));

  function render(s, op) {
    const cfg = s.config;
    if (!current || op === 'forget' || op === 'start' || op === 'connect' ||
        (current.config.channels.join() !== cfg.channels.join() && rows.every(({ login }, i) => login.value === (current.config.channels[i] || '')))) {
      client.value = cfg.client;
      setNames(cfg.channels);
      chat.checked = cfg.chat;
      notify.checked = cfg.notify;
    }
    if (!current || s.connected !== current.connected || op === 'forget' || s.status === 'authorize') {
      setup.open = !s.connected || s.status === 'authorize';
    }
    current = s;
    cc.update(s);
    phone.update(s, op);
    search.update(s);
    setup.querySelector('summary').textContent = s.connected ? t('Conta da Twitch conectada') : t('Conectar sua conta da Twitch');
    title.textContent = msg(s.status);
    title.dataset.on = s.status === 'live';
    const notes = [s.status === 'retry' && msg(s.error) + ' ' + time(s.retry),
      s.chat_error && msg(s.chat_error), s.clip_error && msg(s.clip_error),
      !s.websocket && !s.chat_error && msg('dependency'), s.notice === 'failed' && t('Aviso bloqueado. Confira as notificações do Windows.')];
    fill(problems, notes.filter(Boolean).map(n => h('p', {}, n)));
    if (s.code) {
      fill(code, h('strong', {}, s.code), link('https://www.twitch.tv/activate', t('Aprovar na Twitch')),
        hint(t('Digite o código no PC ou celular até ') + time(s.expires)));
    }
    code.hidden = !s.code;
    connect.disabled = !!s.running;
    pause.hidden = !s.running;
    pause.textContent = s.code ? t('Cancelar') : t('Pausar');
    apply.hidden = !s.connected;
    apply.textContent = s.running ? t('Aplicar mudanças') : t('Salvar e ligar');
    forget.hidden = !s.connected && !cfg.client;
    clear.hidden = !s.alerts.length;
    const metric = (label, value) => h('div', {}, h('span', {}, t(label)), h('strong', {}, value));
    fill(info, metric('Ao vivo em PoE 2', Object.values(s.online || {}).filter(v => v === 'poe').length + ' / ' + cfg.channels.length),
      metric('Chats ativos', s.chats?.length || 0), metric('Mensagens', (s.messages || 0).toLocaleString(locale)),
      metric('Texto recebido', (s.bytes || 0) < 1e6 ? ((s.bytes || 0) / 1e3).toLocaleString(locale, { maximumFractionDigits: 1 }) + ' KB'
        : (s.bytes / 1e6).toLocaleString(locale, { maximumFractionDigits: 2 }) + ' MB'),
      metric('Última consulta', s.checked ? time(s.checked) : '—'));
    rows.forEach(({ login, state, hours }, i) => {
      const name = cfg.channels[i];
      const key = s.missing?.includes(name) ? 'absent' : s.online?.[name] || (s.status === 'live' ? 'offline' : 'unknown');
      state.textContent = name && login.value === name ? msg(key) + (s.chats?.includes(name) ? ' + chat' : '') : '';
      state.dataset.mode = key;
      hours.textContent = name && login.value === name ? startWindow(s.hours?.[name]) : '';
    });
    if (op === 'test') result.textContent = s.test ? t('Teste enviado ao Windows.') : t('Confira as notificações do Windows.');
    const stamp = JSON.stringify(s.alerts);
    if (stamp !== lastAlerts) {
      showAlerts(s);
      lastAlerts = stamp;
    }
  }

  const monitor = () => !el.hidden && (!document.hidden || cc.listening);
  async function request(op, extra = {}) {
    if (inFlight) {
      if (op.startsWith('phone-')) phone.error(t('Consulta em andamento. Tente novamente em instantes.'));
      return;
    }
    clearTimeout(timer);
    inFlight = true;
    if (op !== 'status') result.textContent = '';
    try {
      const body = { op, ...extra };
      if (op === 'connect' || op === 'start') Object.assign(body, {
        channels: rows.map(r => r.login.value.trim()).filter(Boolean),
        client: client.value.trim(), chat: chat.checked, notify: notify.checked,
      });
      const res = await fetch('/local/radar', { method: 'POST', headers: { 'X-Hideout': 'radar', 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error();
      const s = await res.json();
      if (s.problem) {
        if (op.startsWith('phone-')) phone.error(msg(s.problem));
        else result.textContent = msg(s.problem);
        if (s.problem === 'client') client.focus();
      } else if (op === 'status' && document.hidden) cc.update(s);
      else render(s, op);
    } catch {
      title.textContent = t('Sem conexão');
      title.dataset.on = false;
      fill(problems, msg('server'));
    } finally {
      inFlight = false;
      if (monitor()) timer = setTimeout(refresh, !document.hidden && current?.running ? 2500 : 10000);
    }
  }
  refresh = () => { if (monitor()) request('status'); };
  document.addEventListener('visibilitychange', refresh);
}

export default {
  id: 'radar', label: 'Radar', before: 'gabarito',
  show(el) { if (!refresh) mount(el); refresh(); },
};
