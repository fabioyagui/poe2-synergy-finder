// Uma live por painel, manual ou automática sem som. O SDK do player fica em outra origem local.
import { h, fill } from '../../js/dom.js';

import { voicePanel } from './voice.js';

export function captionPanel(root, t, fixed = '') {
  const choose = h('select', { 'aria-label': t('Canal com CC') });
  const start = h('button', { type: 'button', onclick: () => open(false) }, t('Abrir player'));
  const close = h('button', { type: 'button', hidden: true, onclick: () => { if (!fixed) setAuto(false); stop(); } }, t('Fechar player'));
  const pref = 'hideout:radar:auto';
  const auto = h('input', { type: 'checkbox', onchange: () => setAuto(auto.checked) });
  try { auto.checked = localStorage.getItem(pref) === '1'; } catch { /* só nesta página */ }
  const status = h('p', { role: 'status', class: 'hint' });
  const host = h('div', { class: 'rd-video' });
  const voice = voicePanel(t, active => {
    const owner = frame;
    owner?.contentWindow.postMessage({ voice: active }, origin);
    // Se a permissão terminar em segundo plano, não deixe o vídeo rodando sozinho.
    if (!active && owner && document.hidden) queueMicrotask(() => {
      if (frame === owner && !voice.active && document.hidden) stop();
    });
  }, canAnalyze);
  const voices = h('p', { class: 'hint' });
  const more = h('div', { class: 'rd-row' });
  const el = h('section', { class: 'rd-panel' },
    h('div', { class: 'rd-row' }, h('h2', {}, t('Legendas ao vivo')), choose, start, close),
    !fixed && h('label', { class: 'rd-option' }, auto, t('Reproduzir uma live automaticamente, sem som')),
    !fixed && h('p', { class: 'hint' }, t('A prioridade segue a lista. O vídeo usa internet. Sem CC, use as legendas com IA.')),
    status, host, voice.el, voices, !fixed && more);
  let frame, origin, channel, generation = 0, timer, flush, batch = [], choices, current;
  let automatic = false, visible = false, hold = false, playing = false, paused = false, launched = false;
  function setAuto(enabled) {
    auto.checked = enabled;
    try { localStorage.setItem(pref, enabled ? '1' : '0'); } catch { /* só nesta página */ }
    if (!enabled && automatic) stop();
    hold = false;
    sync();
  }
  function sync() {
    if (fixed) {
      if (frame && !canAnalyze()) stop();
      if (!launched && visible && !document.hidden && current?.status === 'live' && current.online?.[fixed] === 'poe') {
        launched = true;
        open(true);
      }
      return;
    }
    if (root.hidden || !current || current.status !== 'live' || !auto.checked) {
      if (automatic) stop();
      return;
    }
    if (automatic && !canAnalyze()) { hold = false; stop(); }
    // Minimizar não encerra a captura autorizada. Nunca inicie outra live com a aba oculta.
    if (document.hidden) {
      if (automatic && !voice.active) stop();
      return;
    }
    if (frame || start.hidden || !visible || hold) return;
    const name = current.config.channels.find(n => current.online?.[n] === 'poe' && !current.voices?.includes(n));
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
    voice.stop();
    voice.update('', false);
    playing = paused = false;
    generation++;
    automatic = false;
    clearTimeout(timer);
    clearTimeout(flush);
    batch = [];
    frame = flush = null;
    host.replaceChildren();
    close.hidden = true;
    choose.disabled = !!fixed;
    start.hidden = false;
    status.textContent = '';
  }
  async function open(isAuto) {
    if (frame || !choose.value) return;
    const id = ++generation;
    automatic = isAuto;
    channel = choose.value;
    if (fixed && channel !== fixed) return;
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
    if (state === 'playing' || state === 'cc') playing = true;
    paused = state === 'paused';
    if (['offline', 'blocked', 'paused', 'unavailable'].includes(state)) playing = false;
    updateVoice();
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
  function updateVoice() {
    const valid = !!frame && canAnalyze();
    voice.update(channel, valid && playing, valid && paused);
  }
  function update(s) {
    current = s;
    const names = fixed ? [fixed] : s.config.channels;
    const active = s.voices || [];
    voices.textContent = t('Voz com IA') + ' · ' + active.length + ' / ' + (s.voiceLimit || 3)
      + (active.length ? ' · ' + active.join(', ') : '');
    updateVoice();
    if (frame && !names.includes(channel)) stop();
    const key = JSON.stringify([names, s.online, channel, active]);
    if (key !== choices) {
      const before = choose.value;
      fill(choose, names.map(name => h('option', { value: name }, name + (s.online?.[name] === 'poe' ? ' · PoE 2' : ''))));
      choose.value = names.includes(before) ? before : names.find(n => s.online?.[n] === 'poe') || names[0];
      if (!fixed) {
        const other = names.filter(n => n !== channel && s.online?.[n] === 'poe' && !active.includes(n));
        fill(more, other.length ? t('Outra live em janela separada') : '',
          other.map(n => h('button', { type: 'button', disabled: active.length >= s.voiceLimit, onclick: () => {
            const url = new URL('./watch.html', import.meta.url);
            url.searchParams.set('channel', n);
            window.open(url.href, 'radar_' + n, 'popup,noopener,width=800,height=840');
          } }, n)));
      }
      if (fixed) choose.disabled = true;
      choices = key;
    }
    sync();
  }
  return { el, update, get listening() { return voice.active; } };
}
