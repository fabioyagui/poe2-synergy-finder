// Uma instância da oficina por aba do Hideout. A troca de vista preserva a build e as simulações.
import { h } from '../../js/dom.js';
import { lang } from '../../js/i18n.js';

const origin = 'http://127.0.0.1:8799';
const style = h('link', { rel: 'stylesheet', href: new URL('./trade.css', import.meta.url).href });
document.head.append(style);
let dict = {};
if (lang !== 'pt') dict = await fetch(new URL(`${lang}.json`, import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const t = (s) => dict[s] || s;

// O navegador separa os dados de uma página embutida pelo endereço de fora: em localhost, o histórico de preços e os
// filtros guardados em 127.0.0.1 apareceriam vazios. Por isso, ali, a oficina abre em outra aba, no endereço dela.
const HOME = 'http://127.0.0.1:8790';
const hub = await import('./central.js').catch((err) => console.warn('Central indisponível', err));
hub?.register();

function elsewhere(el) {
  el.append(h('div', { class: 'trade-notice' },
    h('span', {}, t('O Trade abre em outra aba, no endereço que guarda o seu histórico de preços. A build desta aba continua aqui.')),
    h('a', { href: `${HOME}/#trade`, target: '_blank', rel: 'noopener' }, t('Abrir o Trade'))));
}

function mount(el) {
  const frame = h('iframe', {
    title: t('Waystones e Tablets'), allow: 'clipboard-write ' + origin, hidden: true,
  });
  const status = h('span', { role: 'status' });
  const retry = h('button', { type: 'button', onclick: connect }, t('Conectar novamente'));
  const start = h('button', { type: 'button', hidden: !hub, onclick: async () => {
    start.disabled = retry.disabled = true;
    clearTimeout(timer);
    status.textContent = t('Iniciando a Oficina…');
    try {
      await hub.control('office-start');
      connect();
    } catch (err) {
      retry.hidden = false;
      status.textContent = err.message;
    } finally { start.disabled = retry.disabled = false; }
  } }, t('Iniciar Oficina em segundo plano'));
  const notice = h('div', { class: 'trade-notice' }, status, start, retry);
  let timer;
  function connect() {
    clearTimeout(timer);
    notice.hidden = false;
    retry.hidden = true;
    status.textContent = t('Conectando ao POE Trade…');
    frame.src = origin + '/analise.html#teto';
    timer = setTimeout(() => {
      retry.hidden = false;
      status.textContent = hub ? t('Inicie a Oficina aqui ou reconecte se ela já estiver aberta.') : t('Abra Waystones e Tablets no POE Trade deste PC e reconecte.');
    }, 8000);
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== origin || event.source !== frame.contentWindow || event.data?.type !== 'hideout:trade-ready') return;
    clearTimeout(timer);
    notice.hidden = true;
    frame.hidden = false;
  });
  window.addEventListener('hideout:office-started', () => { frame.hidden = true; connect(); });
  el.append(notice, frame);
  connect();
}

export default {
  id: 'trade', label: 'Trade', before: 'farm',
  show(el) { if (!el.firstChild) (location.origin === HOME ? mount : elsewhere)(el); },
};
