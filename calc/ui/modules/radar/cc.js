// Uma live por painel, manual ou automática sem som. O SDK do player fica em outra origem local.
import { h, fill } from '../../js/dom.js';

export function captionPanel(root, t) {
  const choose = h('select', { 'aria-label': t('Canal com CC') });
  const start = h('button', { type: 'button', onclick: () => open(false) }, t('Abrir player'));
  const close = h('button', { type: 'button', hidden: true, onclick: () => { setAuto(false); stop(); } }, t('Fechar player'));
  const pref = 'hideout:radar:auto';
  const auto = h('input', { type: 'checkbox', onchange: () => setAuto(auto.checked) });
  try { auto.checked = localStorage.getItem(pref) === '1'; } catch { /* só nesta página */ }
  const status = h('p', { role: 'status', class: 'hint' });
  const host = h('div', { class: 'rd-video' });
  const el = h('section', { class: 'rd-panel' },
    h('div', { class: 'rd-row' }, h('h2', {}, t('Legendas ao vivo')), choose, start, close),
    h('label', { class: 'rd-option' }, auto, t('Reproduzir uma live automaticamente, sem som')),
    h('p', { class: 'hint' }, t('Prioridade pela ordem dos canais. O vídeo usa internet e só há legendas se a live enviar CC.')),
    status, host);
  let frame, origin, channel, generation = 0, timer, flush, batch = [], choices, current;
  let automatic = false, visible = false, hold = false;
  function setAuto(enabled) {
    auto.checked = enabled;
    try { localStorage.setItem(pref, enabled ? '1' : '0'); } catch { /* só nesta página */ }
    if (!enabled && automatic) stop();
    hold = false;
    sync();
  }
  function sync() {
    if (root.hidden || document.hidden || !current || current.status !== 'live' || !auto.checked) {
      if (automatic) stop();
      return;
    }
    if (automatic && !canAnalyze()) { hold = false; stop(); }
    if (frame || start.hidden || !visible || hold) return;
    const name = current.config.channels.find(n => current.online?.[n] === 'poe');
    if (!name) { status.textContent = t('Aguardando uma live de PoE 2.'); return; }
    choose.value = name;
    open(true);
  }
  new IntersectionObserver(entries => {
    visible = entries.at(-1).intersectionRatio >= 0.65;
    sync();
  }, { threshold: [0, .65] }).observe(el);
  document.addEventListener('visibilitychange', sync);
  const states = {
    blocked: 'O navegador ou a Twitch pediu Play manual.',
    ready: 'Dê play para acompanhar a live.', playing: 'Aguardando legendas do canal…',
    paused: 'Vídeo pausado.', offline: 'O canal está offline.', unavailable: 'O player da Twitch não carregou.',
    absent: 'Ainda sem CC. Algumas lives não enviam legendas.', cc: 'Recebendo legendas.',
  };
  function tell(key) { status.textContent = t(states[key]); }
  async function local(data) {
    const res = await fetch('/local/radar', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hideout': 'radar' },
      body: JSON.stringify(data), signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error();
    return res.json();
  }
  function stop() {
    generation++;
    automatic = false;
    clearTimeout(timer);
    clearTimeout(flush);
    batch = [];
    frame = flush = null;
    host.replaceChildren();
    close.hidden = true;
    choose.disabled = false;
    start.hidden = false;
    status.textContent = '';
  }
  async function open(isAuto) {
    if (frame || !choose.value) return;
    const id = ++generation;
    automatic = isAuto;
    channel = choose.value;
    start.hidden = true;
    close.hidden = false;
    choose.disabled = true;
    status.textContent = t('Carregando o player…');
    try {
      const { port } = await local({ op: 'player' });
      if (generation !== id) return;
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error();
      origin = 'http://' + location.hostname + ':' + port;
      if (isAuto && (root.hidden || document.hidden || !visible || !canAnalyze())) { stop(); return; }
      frame = h('iframe', { title: 'Twitch · ' + channel, src: origin + (isAuto ? '/?auto#' : '/#') + channel,
        allow: 'autoplay; fullscreen', allowFullscreen: true });
      fill(host, frame);
      timer = setTimeout(() => tell('unavailable'), 20000);
    } catch {
      if (generation === id) { stop(); hold = true; tell('unavailable'); }
    }
  }
  function canAnalyze() {
    return current?.status === 'live' && current.online?.[channel] === 'poe';
  }
  window.addEventListener('message', e => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== origin) return;
    const { state, text } = e.data || {};
    if (!Object.hasOwn(states, state)) return;
    clearTimeout(timer);
    tell(state);
    if (automatic && state === 'paused') hold = true;
    if (state === 'playing' || state === 'offline') hold = false;
    if (state !== 'cc') {
      clearTimeout(flush);
      flush = null;
      batch = [];
      if (state === 'playing') timer = setTimeout(() => tell('absent'), 30000);
      return;
    }
    timer = setTimeout(() => tell('absent'), 30000);
    if (!canAnalyze()) {
      status.textContent = t('CC disponível. A triagem requer o radar ligado e a categoria PoE 2.');
      return;
    }
    if (typeof text !== 'string' || !text.trim()) return;
    const now = Date.now();
    batch = batch.filter(b => now - b.at < 10000).slice(-5);
    batch.push({ at: now, text: text.slice(0, 350) });
    if (!flush) {
      const id = generation;
      flush = setTimeout(async () => {
        flush = null;
        if (!canAnalyze() || id !== generation) return;
        try {
          const response = await local({ op: 'cc', channel, text: batch.map(b => b.text).join(' ').slice(-500) });
          if (!response.ok) throw new Error();
        } catch {
          if (generation === id) status.textContent = t('CC disponível. A triagem local não respondeu.');
        }
      }, 1200);
    }
  });
  new MutationObserver(() => { if (root.hidden) stop(); }).observe(root, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('pagehide', stop);
  function update(s) {
    current = s;
    const names = s.config.channels;
    if (frame && !names.includes(channel)) stop();
    const key = JSON.stringify([names, s.online]);
    if (key !== choices) {
      const before = choose.value;
      fill(choose, names.map(name => h('option', { value: name }, name + (s.online?.[name] === 'poe' ? ' · PoE 2' : ''))));
      choose.value = names.includes(before) ? before : names.find(n => s.online?.[n] === 'poe') || names[0];
      choices = key;
    }
    sync();
  }
  return { el, update };
}
