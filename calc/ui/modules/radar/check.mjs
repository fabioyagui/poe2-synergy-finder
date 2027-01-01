// Player simulado. Sem Twitch, rede ou navegador.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('player.html', import.meta.url), 'utf8');
const source = html.split('<script>')[1].split('</script>')[0];
const handlers = {}, sent = [];
let listen, muted = true;
const window = { addEventListener(event, callback) { if (event === 'message') listen = callback; } };
class Player {
  static CAPTIONS = 'captions';
  static READY = 'ready';
  static PLAYING = 'playing';
  static PLAYBACK_BLOCKED = 'blocked';
  static PAUSE = 'pause';
  static ENDED = 'ended';
  static OFFLINE = 'offline';
  constructor(_, opts) {
    assert.equal(opts.channel, 'ds_lily');
    assert.equal(opts.autoplay, expectedAuto);
    assert.equal(opts.muted, expectedAuto);
    assert.equal(opts.parent[0], 'localhost');
  }
  setMuted(value) { muted = value; }
  getMuted() { return muted; }
  setVolume() {}
  getVolume() { return 0.5; }
  enableCaptions() { this.captions = true; }
  addEventListener(key, callback) { handlers[key] = callback; }
}
let expectedAuto = false;
const Twitch = { Player };
window.Twitch = Twitch;
const parent = { postMessage(data, origin) { sent.push({ data, origin }); } };
vm.runInNewContext(source, { Twitch, window, parent, location: { hostname: 'localhost', hash: '#ds_lily' } });
handlers.ready();
handlers.playing();
handlers.captions('new Spark build');
handlers.captions(' ');
handlers.pause();
assert.deepEqual(sent.map(x => x.data.state), ['ready', 'playing', 'cc', 'paused']);
assert.equal(sent[2].data.text, 'new Spark build');
assert.ok(sent.every(x => x.origin === 'http://localhost:8790'));
expectedAuto = true;
vm.runInNewContext(source, { Twitch, window, parent, location: { hostname: 'localhost', hash: '#ds_lily', search: '?auto' } });
const voice = { source: parent, origin: 'http://localhost:8790', data: { voice: true } };
listen({ ...voice, origin: 'https://unrelated.invalid' });
assert.equal(muted, true);
listen(voice);
assert.equal(muted, false);
listen({ ...voice, data: { voice: false } });
assert.equal(muted, true);
handlers.blocked();
assert.equal(sent.at(-1).data.state, 'blocked');
console.log('Player manual, automático sem som, bloqueio, CC e destino local OK');

const pcm = readFileSync(new URL('pcm.js', import.meta.url), 'utf8');
let Processor;
const chunks = [];
vm.runInNewContext(pcm, {
  AudioWorkletProcessor: class { port = { postMessage: data => chunks.push(new Int16Array(data)) }; },
  registerProcessor: (_, C) => { Processor = C; },
});
const counter = new Processor();
counter.process([[new Float32Array(96000).fill(0.25)]]);
counter.process([[new Float32Array(88000).fill(-0.5)]]);
assert.equal(chunks.length, 2);
assert.equal(chunks[1][7999], 8192);
assert.equal(chunks[1][8000], -16384);
console.log('PCM a 16 kHz e sobreposição de meio segundo OK');
counter.port.onmessage({ data: 'pause' });
counter.process([[new Float32Array(96000).fill(-0.8)]]);
assert.equal(chunks.length, 2);
counter.port.onmessage({ data: 'resume' });
counter.process([[new Float32Array(96000).fill(0.125)]]);
assert.equal(chunks[2][0], 4096);
assert.equal(chunks[2][95999], 4096);

// Simula a autorização, a interrupção do player e o isolamento por aba.
const voiceSource = readFileSync(new URL('voice.js', import.meta.url), 'utf8')
  .replace(/^import .*$/m, '').replace('export function', 'function')
  .replace('import.meta.url', JSON.stringify(import.meta.url));
async function simulate(name, wrongTab = false, silent = true, background = '') {
  let node, handle, timeout, onEnd, ended = 0;
  const audio = { readyState: 'live', getSettings: () => ({ suppressLocalAudioPlayback: silent }),
    addEventListener(key, f) { if (key === 'ended') onEnd = f; }, stop() { ended++; } };
  const video = { ...audio, getSettings: () => ({ displaySurface: 'browser' }),
    getCaptureHandle: () => ({ handle: wrongTab ? 'elsewhere' : handle }) };
  const devices = {
    setCaptureHandleConfig(options) { handle = options.handle; },
    async getDisplayMedia(options) {
      assert.equal(options.systemAudio, 'exclude');
      assert.equal(options.audio.suppressLocalAudioPlayback, true);
      return { getAudioTracks: () => [audio], getVideoTracks: () => [video], getTracks: () => [video, audio] };
    },
  };
  const playing = [], requests = [], controls = [];
  const ctx = {
    revoke() { audio.readyState = 'ended'; onEnd(); },
    URL, AbortController, AbortSignal, location: { origin: 'http://localhost:8790' },
    crypto: { randomUUID: () => name }, navigator: { mediaDevices: devices }, window: { AudioWorkletNode: true },
    AudioWorkletNode: class {
      constructor() { node = this; this.port = { postMessage: x => controls.push(x) }; }
      connect() {}
      disconnect() {}
    },
    MediaStream: class {},
    AudioContext: class {
      audioWorklet = { async addModule() {} };
      async resume() {}
      async close() {}
      createMediaStreamSource() { return { connect: x => x }; }
    },
    h(tag, props, ...children) { return { tag, ...props, children, replaceChildren() {} }; },
    setTimeout(cb) { timeout = cb; return 1; }, clearTimeout() { timeout = null; },
    async fetch(url, params) {
      assert.equal(url, '/local/radar');
      if (params.headers['X-Radar-Channel']) requests.push(params.headers['X-Radar-Channel']);
      return { ok: true, json: async () => ({ state: 'quiet', port: 1234 }) };
    },
  };
  const send = () => node.port.onmessage({ data: chunks[0].buffer });
  if (background) return checkVisibility(ctx, name, background, send, requests);
  const panelFactory = vm.runInNewContext(voiceSource + '\nvoicePanel', ctx);
  const panel = panelFactory(x => x, value => playing.push(value), () => true);
  panel.update(name, true);
  await panel.el.children[0].children[0].onclick();
  if (wrongTab || !silent) {
    assert.equal(ended, 2);
    assert.deepEqual(playing, []);
    return;
  }
  assert.equal(video.enabled, false);
  await send();
  panel.update(name, false, true);
  await send();
  panel.update(name, true);
  assert.equal(timeout, null);
  await send();
  assert.deepEqual(controls, ['pause', 'resume']);
  assert.deepEqual(requests, [name, name]);
  panel.update(name, false, true);
  timeout();
  assert.deepEqual(playing, [true, false]);
  assert.equal(ended, 2);
}
await Promise.all(['empyriangaming', 'xthefarmerx', 'ds_lily'].map(n => simulate(n)));
await simulate('wrong', true);
await simulate('audible', false, false);
console.log('Três abas, pausa curta, encerramento, aba incorreta e saída silenciosa OK');

// Usa o painel verdadeiro com um DOM mínimo. A janela minimizada continua mandando PCM.
const captionSource = readFileSync(new URL('cc.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace('export function', 'function')
  .replace('import.meta.url', JSON.stringify(import.meta.url));
async function checkVisibility(ctx, name, test, send, requests) {
  let observe, frame, start, builds = 0;
  const events = {};
  const listen = (k, f) => { events[k] = f; };
  const root = { hidden: false };
  const fill = (el, ...items) => el.replaceChildren(...items);
  const page = { hidden: true, addEventListener: listen };
  const cc = vm.runInNewContext(voiceSource + '\n' + captionSource + '\ncaptionPanel', {
    ...ctx, document: page, location: { origin: 'http://localhost:8790', hostname: 'localhost' },
    window: { ...ctx.window, addEventListener: listen }, localStorage: { getItem: () => '1' },
    IntersectionObserver: class { constructor(f) { observe = f; } observe() {} },
    MutationObserver: class { constructor(f) { events.hide = f; } observe() {} },
    queueMicrotask, fill,
    h(tag, props, ...items) {
      const el = { tag, ...props, replaceChildren(...all) { this.items = all; } };
      fill(el, ...items);
      if (props.class === 'rd-video') events.video = el;
      if (tag === 'button' && items[0] === 'Legendas com IA') start = el;
      if (tag === 'iframe') { builds++; frame = el; frame.contentWindow = { postMessage() {} }; }
      return el;
    },
  })(root, x => x, test === 'popup' ? name : '');
  const state = { config: { channels: [name, 'other'] }, status: 'live', online: { [name]: 'poe', other: 'poe' } };
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const visible = show => { page.hidden = !show; events.visibilitychange(); };
  const playing = () => events.message({ source: frame.contentWindow, origin: 'http://localhost:1234',
    data: { state: 'playing' } });
  cc.update(state);
  observe([{ intersectionRatio: 1 }]);
  await tick();
  assert.equal(builds, 0, 'não abrir a primeira live com a janela minimizada');
  visible(true);
  await tick();
  assert.equal(builds, 1);
  playing();
  if (test === 'without') {
    visible(false);
    assert.equal(events.video.items.length, 0);
    return;
  }
  await start.onclick();
  assert.equal(cc.listening, true);
  visible(false);
  observe([{ intersectionRatio: 0 }]);
  cc.update(state);
  await send();
  assert.equal(events.video.items[0], frame);
  assert.deepEqual(requests, [name]);
  if (test === 'revoked') {
    ctx.revoke();
  } else if (test === 'offline') {
    cc.update({ ...state, online: { other: 'poe' } });
  } else if (test === 'route') {
    root.hidden = true;
    events.hide();
  } else {
    visible(true);
    observe([{ intersectionRatio: 1 }]);
    await send();
    assert.deepEqual(requests, [name, name]);
    events.pagehide();
  }
  await tick();
  assert.equal(cc.listening, false);
  assert.equal(builds, 1);
  assert.equal(events.video.items.length, 0);
  await send();
  assert.equal(requests.length, test === 'popup' || test === 'main' ? 2 : 1);
}
for (const test of ['main', 'popup', 'without', 'offline', 'revoked', 'route']) {
  await simulate('carn_', false, true, test);
}
console.log('Minimizar, restaurar, sair do Radar, fim da live e revogação do áudio OK');
