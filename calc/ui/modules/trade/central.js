// A Central só é importada pela oficina local. A versão publicada não contém este diretório.
import { h, fill } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';
import { addView, openFromAddress } from '../../js/views.js';

const words = (pt, en) => lang === 'en' ? en : pt;
const home = 'http://127.0.0.1:8790';
const farm = await import('../farm/index.js').catch(() => null);
const messages = {
  upgrade: words('Instale a versão do Trade Companion com suporte à Oficina em segundo plano.', 'Install Trade Companion with background workshop support.'),
  legacy: words('A Oficina já estava aberta. Feche a janela antiga e inicie pela Central para ter todos os controles.', 'Close the old Workshop window and start it from here to enable all controls.'),
  launch: words('Não foi possível iniciar. Confira a pasta do Trade Companion e o Python.', 'Unable to launch. Check the Trade Companion folder and Python.'),
  pending: words('Já há uma ação em andamento. Aguarde e atualize o estado.', 'An action is in progress. Wait and refresh the status.'),
  update: words('Reinicie o servidor do Hideout pelo atalho PoE 2 - Hideout e atualize esta página.', 'Restart the local server with PoE 2 - Hideout and refresh this page.'),
  unavailable: words('O programa não respondeu. Confira o estado antes de repetir.', 'No response. Check the status before trying again.'),
};
export async function control(action) {
  const res = await fetch('/local/central/' + action, {
    method: 'POST', headers: { 'X-Hideout': 'central' }, signal: AbortSignal.timeout(18000),
  }).catch(() => null);
  if (!res?.ok) throw new Error([404, 501].includes(res?.status) ? messages.update : messages.unavailable);
  const state = await res.json();
  if (!state.ok) throw new Error(messages[state.error] || messages.unavailable);
  return state;
}

const button = (label, fn, className = '') => h('button', { type: 'button', class: className, onclick: fn }, label);
const line = (...nodes) => h('div', { class: 'hc-actions' }, ...nodes);
const title = (name, active, on = words('Ativo', 'On'), off = words('Desligado', 'Off')) =>
  h('div', { class: 'hc-head' }, h('h3', {}, name), h('span', { class: active ? 'hc-on' : 'hc-off' }, active ? on : off));
const go = (id) => document.querySelector('.views [data-view="' + id + '"]')?.click();
const browse = (part) => {
  go('farm');
  window.dispatchEvent(new CustomEvent('farm:open', { detail: { part } }));
};
const block = (...nodes) => h('section', { class: 'hc-box' }, ...nodes);
const desc = (text) => h('p', {}, text);

let refresh;
function mount(el) {
  const notice = h('p', { role: 'status', class: 'hc-message', 'aria-live': 'polite' });
  const body = h('div', { class: 'hc-grid' });
  const command = h('div', { class: 'hc-actions' });
  const panel = h('div', { class: 'hc-panel' });
  // O Finder bloqueia incorporação pelo CSP. Reutilizar a aba sem recarregar uma build em edição.
  let finderTab, finderPort;
  function openFinder(port) {
    if (!Number.isInteger(port) || port < 8777 || port > 8786) return;
    if (finderTab && !finderTab.closed && finderPort === port) return finderTab.focus();
    finderTab = window.open('http://127.0.0.1:' + port + '/', 'hideout-poe2-finder');
    if (finderTab) { finderTab.opener = null; finderPort = port; }
  }
  let busy = false;
  const act = (action, label, primary = false) => button(label, () => run(action), primary ? 'hc-main' : '');
  async function run(action = 'state') {
    if (busy) return;
    if (action === 'shutdown' && !window.confirm(words(
      'Encerrar o servidor do Hideout e seus guias? As abas ficam abertas. Oficina e marcador continuam independentes.',
      'Stop the Hideout server and its guides? Tabs stay open. Workshop and marker are independent.'))) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    notice.classList.remove('hc-error');
    notice.textContent = action === 'state' ? words('Verificando serviços…', 'Checking services…') : words('Aguarde…', 'Working…');
    try {
      const updated = action !== 'state' && await control(action);
      if (action === 'shutdown') {
        fill(body); fill(command);
        notice.textContent = words('Servidor encerrado. Reabra pelo atalho PoE 2 - Hideout.', 'Server stopped. Reopen with PoE 2 - Hideout.');
        return;
      }
      const state = await control('state');
      if (updated?.openedOffice) window.dispatchEvent(new Event('hideout:office-started'));
      paint(state);
      notice.textContent = action === 'state' ? '' : words('Estado atualizado.', 'Status updated.');
    } catch (err) {
      notice.textContent = err.message;
      notice.classList.add('hc-error');
      if (action !== 'state') await control('state').then(paint).catch(() => {});
    } finally {
      busy = false;
      panel.removeAttribute('aria-busy');
    }
  }

  function paint({ office: o, marker: m, campaign, campaignAvailable, finder: port, silent }) {
    const start = words('Iniciar', 'Start');
    const open = words('Abrir', 'Open');
    const p = m.phone;
    const stopped = !o.online || !m.ready;
    fill(command, stopped && act('start', words('Iniciar sessão', 'Start session'), true),
      act('state', words('Atualizar', 'Refresh')));
    const office = block(
      title(words('Oficina de mapas', 'Map workshop'), o.online, words('Online', 'Online')),
      desc(words('Waystones e Tablets dentro do Hideout.', 'Waystones and Tablets inside Hideout.')),
      line(o.online ? button(words('Abrir Oficina', 'Open workshop'), () => go('trade'), 'hc-main') : act('office-start', start, true),
        o.ready && act(o.visible ? 'office-hide' : 'office-show', o.visible ? words('Ocultar janela', 'Hide window') : words('Mostrar janela', 'Show window'))),
      o.ready && [
        h('div', { class: 'hc-switch' }, words('Leitura de Ctrl+C', 'Read Ctrl+C'),
          act(o.listening ? 'office-listen-off' : 'office-listen-on', o.listening ? words('Pausar', 'Pause') : words('Ativar', 'Enable'))),
        desc(words('Ativar a leitura pode consultar preços ao copiar itens do jogo.', 'Reading items copied from the game can trigger price checks.')),
        h('div', { class: 'hc-switch' }, words('Guia de craft', 'Craft guide'),
          act(o.craft ? 'office-craft-off' : 'office-craft-on', o.craft ? words('Desativar', 'Disable') : words('Ativar', 'Enable'))),
        !o.listening && desc(words('Leitura pausada. O guia não recebe novas cópias.', 'Reading paused. No new copies reach the guide.')),
      ],
      o.online && !o.ready && desc(messages.legacy),
      !o.online && !o.installed && desc(messages.launch));
    const marker = block(
      title(words('Marcador de compra', 'Purchase marker'), m.ready),
      desc(words('Posição do item no baú do mercador.', 'Item position in the merchant stash.')),
      !m.ready ? line(act('marker-start', start)) : m.protected ?
        desc(words('Modo LAN. Use a extensão configurada com sua chave.', 'LAN mode. Use the extension with your key.')) : [
        line(act('marker-show-now', words('Mostrar', 'Show')), act('marker-hide', words('Ocultar', 'Hide')),
          act('marker-test-marker', words('Testar', 'Test'))),
        h('div', { class: 'hc-switch' }, m.locked ? words('Grade travada', 'Grid locked') : words('Grade livre', 'Grid unlocked'),
          act('marker-toggle-lock', m.locked ? words('Destravar', 'Unlock') : words('Travar', 'Lock'))),
        line(act('marker-calibrate', words('Ajustar posição', 'Calibrate')),
          typeof m.follow === 'boolean' && act(m.follow ? 'marker-fixed' : 'marker-follow',
            m.follow ? words('Fixar posição', 'Fix position') : words('Seguir o jogo', 'Follow game'))),
        p?.configurado && [
          title(words('Avisos no celular', 'Phone alerts'), p.ligado && !p.pausa,
            words('Ligados', 'On'), p.pausa ? words('Pausados', 'Paused') : words('Desligados', 'Off')),
          line(p.ligado && !p.pausa ? (typeof p.pausa === 'number' && act('marker-phone-pause', words('Pausar 30 min', 'Pause 30 min'))) :
            act('marker-phone-on', p.pausa ? words('Retomar', 'Resume') : words('Ligar', 'Enable')),
          p.ligado && act('marker-phone-off', words('Desligar', 'Disable'))),
        ],
      ]);
    const shortcuts = block(h('h3', {}, words('Acesso rápido', 'Quick access')),
      h('div', { class: 'hc-list' }, [
        ['augments', words('Extração', 'Extraction')], ['buys', words('Compras', 'Purchases')],
        ['temple', words('Templo', 'Temple')], ['breach', 'Breach'], ['session', words('Sessão de farm', 'Farm session')],
      ].filter(([part]) => farm?.hasPart?.(part))
        .map(([part, name]) => button(name, () => browse(part)))),
      desc(words('Escolha a conta A ou B na extensão do Chrome. As buscas ficam no perfil A.',
        'Choose the buyer in Chrome. Searches stay in profile A.')));
    const tools = block(
      title('PoE 2 Finder', port, words('Online', 'Online'), words('Sob demanda', 'On demand')),
      desc(words('Análise avançada em uma aba separada.', 'Advanced build analysis in a separate tab.')),
      line(port ? button(open, () => openFinder(port)) : act('finder-start', start)),
      campaignAvailable && document.querySelector('.views [data-view="campaign"]') && [
        title(words('Campanha', 'Campaign'), campaign, words('Online', 'Online'), words('Sob demanda', 'On demand')),
        desc(words('Controle a rota e o guia sobre o jogo.', 'Manage your route and in-game guide.')),
        line(button(open, () => go('campaign'))),
      ]);
    fill(body, office, marker, shortcuts, tools,
      (o.owned || silent) && h('details', { class: 'hc-tools' }, h('summary', {}, words('Encerrar programas', 'Stop services')),
        line(o.ready && o.owned && act('office-stop', words('Encerrar Oficina', 'Stop workshop')),
          silent && act('shutdown', words('Encerrar Hideout', 'Stop Hideout'))),
        desc(words('Programas que você abriu por outros atalhos continuam rodando.', 'Programs opened from other shortcuts keep running.'))));
  }
  panel.append(h('div', { class: 'hc-head' },
    h('div', {}, h('h2', {}, words('Minha sessão', 'My session')),
      desc(words('Inicie a Oficina e o marcador juntos. Campanha e Finder só abrem quando você pedir.',
        'Start the workshop and marker together. Campaign and Finder open on demand.'))),
    command), notice, body);
  command.append(act('state', words('Atualizar', 'Refresh')));
  el.append(panel);
  refresh = () => run();
}

export function register() {
  document.head.append(h('link', { rel: 'stylesheet', href: new URL('./central.css', import.meta.url).href }));
  addView({
    id: 'central', label: words('Central', 'Hub'), before: 'calc',
    show(el) {
      if (location.origin !== home) {
        fill(el, h('a', { href: home + '/#central' }, words('Abrir no endereço da Oficina', 'Open at the workshop address')));
        return;
      }
      if (!el.firstChild) mount(el);
      refresh();
    },
  });
  // A extensão só troca o fragmento da aba existente, para manter a build e os painéis.
  window.addEventListener('hashchange', () => {
    if (['#central', '#trade', '#farm', '#campaign'].includes(location.hash)) openFromAddress();
  });
}
