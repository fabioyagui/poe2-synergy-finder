// Captura exclusivamente o áudio desta aba após a escolha no Chrome. Nunca solicita microfone.
import { h, fill } from '../../js/dom.js';

export function voicePanel(t, player, valid) {
  const tag = crypto.randomUUID?.().replaceAll('-', '');
  const devices = navigator.mediaDevices;
  const supported = !!(tag && devices?.setCaptureHandleConfig && devices?.getDisplayMedia && window.AudioWorkletNode);
  if (supported) devices.setCaptureHandleConfig({ handle: tag, exposeOrigin: true, permittedOrigins: [location.origin] });
  let current, channel, waiting = false, available = false;
  const start = h('button', { type: 'button', onclick: begin }, t('Legendas com IA'));
  const end = h('button', { type: 'button', hidden: true, onclick: () => stop() }, t('Parar IA'));
  const status = h('span', { class: 'hint', role: 'status' });
  const view = h('div', { class: 'rd-transcript', 'aria-live': 'polite' });
  const help = h('p', { class: 'hint' }, t('No Chrome, compartilhe esta aba com áudio. A IA local reconhece inglês e português. Sem microfone ou gravação.'));
  const background = h('p', { class: 'hint', hidden: true }, t('Com a IA ativa, você pode minimizar ou trocar de aba no Chrome. Mantenha esta página aberta. O vídeo continua usando internet.'));
  const el = h('div', { class: 'rd-voice', hidden: true },
    h('div', { class: 'rd-row' }, start, end, status), help, view, background);
  const messages = {
    denied: 'Compartilhamento cancelado ou sem permissão.',
    wrong: 'Escolha somente esta aba com áudio no Chrome.',
    unsupported: 'O navegador não confirmou a saída silenciosa. A captura não foi iniciada.',
    loading: 'Aguardando o primeiro trecho…',
    offline: 'A live saiu do Radar.',
    busy: 'Processando o trecho anterior…',
    full: 'Três canais em uso. Pare um para trocar.',
    taken: 'Este canal já está sendo transcrito em outra janela.',
    silent: 'Sem sinal de áudio. Confira o Play no player.',
    quiet: 'Ouvindo · nenhuma fala reconhecida agora.',
    install: 'Confira a instalação local do Whisper.',
    error: 'Falha na transcrição local. Tente novamente.',
    english: 'IA local · inglês',
    portuguese: 'IA local · português',
  };
  function tell(key) { status.textContent = key ? t(messages[key] || messages.error) : ''; }
  function changed() {
    start.hidden = !!current;
    start.disabled = waiting || !available || !supported;
    end.hidden = !current;
    help.hidden = !!current;
    background.hidden = !current;
    el.hidden = !available && !current;
    if (!supported) tell('unsupported');
  }
  function release(stream) { stream?.getTracks().forEach(track => track.stop()); }
  function stop(reason) {
    const active = current;
    current = null;
    if (active) {
      clearTimeout(active.pause);
      player(false);
      active.abort.abort();
      active.node?.disconnect();
      active.ctx.close().catch(() => {});
      release(active.stream);
      fetch('/local/radar', { method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-Hideout': 'radar' },
        body: JSON.stringify({ op: 'voice-stop', session: active.id, channel: active.name }) }).catch(() => {});
    }
    view.replaceChildren();
    tell(reason);
    changed();
  }
  async function process(active, pcm) {
    if (active !== current || active.pause) return;
    if (!valid()) { stop('offline'); return; }
    if (!active.matches()) { stop('wrong'); return; }
    if (active.busy) { active.next = pcm; tell('busy'); return; }
    active.busy = true;
    try {
      const res = await fetch('/local/radar', { method: 'POST', headers: {
        'X-Hideout': 'radar', 'X-Radar-Channel': active.name, 'X-Radar-Session': active.id,
        'Content-Type': 'application/octet-stream',
      }, body: pcm, signal: AbortSignal.any([active.abort.signal, AbortSignal.timeout(20000)]) });
      const r = await res.json();
      if (current !== active || active.pause) return;
      if (!['speech', 'quiet', 'silent', 'busy'].includes(r.state)) { stop(r.state || 'error'); return; }
      if (r.state === 'speech') {
        tell(r.en ? 'english' : 'portuguese');
        status.textContent += ' · ' + active.name;
        fill(view, h('strong', {}, r.en || r.pt));
      } else {
        tell(r.state);
        if (r.state !== 'busy') view.replaceChildren();
      }
    } catch {
      if (current === active) stop('error');
    } finally {
      active.busy = false;
      if (active.next && current === active) {
        const next = active.next;
        active.next = null;
        process(active, next);
      }
    }
  }
  async function begin() {
    if (waiting || current || !available || !supported) return;
    const name = channel;
    waiting = true;
    changed();
    let stream, ctx;
    try {
      stream = await devices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: 1 }, audio: { suppressLocalAudioPlayback: true },
        preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude',
        systemAudio: 'exclude', monitorTypeSurfaces: 'exclude',
      });
      const [video] = stream.getVideoTracks(), [audio] = stream.getAudioTracks();
      const matches = () => video?.readyState === 'live' && video.getSettings().displaySurface === 'browser'
        && video.getCaptureHandle?.()?.handle === tag && audio?.readyState === 'live';
      if (!matches()) { tell('wrong'); return; }
      if (audio.getSettings().suppressLocalAudioPlayback !== true) { tell('unsupported'); return; }
      video.enabled = false;
      ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.audioWorklet.addModule(new URL('./pcm.js', import.meta.url));
      await ctx.resume();
      if (!available || channel !== name || !matches()) { tell('offline'); return; }
      const active = { stream, ctx, name, matches, id: crypto.randomUUID().replaceAll('-', ''), abort: new AbortController() };
      const node = new AudioWorkletNode(ctx, 'radar-voice', { channelCount: 1, channelCountMode: 'explicit' });
      active.node = node;
      node.port.onmessage = e => process(active, e.data);
      node.onprocessorerror = () => { if (current === active) stop('error'); };
      ctx.createMediaStreamSource(new MediaStream([audio])).connect(node).connect(ctx.destination);
      current = active;
      const check = () => { if (current === active && !matches()) stop('wrong'); };
      video.addEventListener('capturehandlechange', check);
      for (const track of stream.getTracks()) track.addEventListener('ended', check);
      player(true);
      tell('loading');
    } catch (e) {
      if (current) stop('error');
      else tell(e.name === 'NotAllowedError' ? 'denied' : 'error');
    } finally {
      if (!current) { release(stream); if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {}); }
      waiting = false;
      changed();
    }
  }
  function update(name, ready, paused = false) {
    // Uma transição do player pode emitir PAUSE e PLAYING em sequência.
    // Durante a pausa, descarte o áudio e mantenha a permissão por até 12 s.
    const active = current;
    if (active && (name !== active.name || (!ready && !paused))) stop('offline');
    else if (active && paused && !active.pause) {
      active.next = null;
      active.node.port.postMessage('pause');
      active.pause = setTimeout(() => { if (current === active) stop(); }, 12000);
      view.replaceChildren();
      status.textContent = t('Vídeo pausado.');
    } else if (active?.pause && ready) {
      clearTimeout(active.pause);
      active.pause = null;
      active.node.port.postMessage('resume');
      tell('loading');
    }
    channel = name;
    available = ready;
    changed();
  }
  return { el, stop, update, get active() { return !!current; } };
}
