// Player simulado. Sem Twitch, rede ou navegador.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('player.html', import.meta.url), 'utf8');
const source = html.split('<script>')[1].split('</script>')[0];
const handlers = {}, sent = [];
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
  enableCaptions() { this.captions = true; }
  addEventListener(key, callback) { handlers[key] = callback; }
}
let expectedAuto = false;
const Twitch = { Player };
const parent = { postMessage(data, origin) { sent.push({ data, origin }); } };
vm.runInNewContext(source, { Twitch, window: { Twitch }, parent, location: { hostname: 'localhost', hash: '#ds_lily' } });
handlers.ready();
handlers.playing();
handlers.captions('new Spark build');
handlers.captions(' ');
handlers.pause();
assert.deepEqual(sent.map(x => x.data.state), ['ready', 'playing', 'cc', 'paused']);
assert.equal(sent[2].data.text, 'new Spark build');
assert.ok(sent.every(x => x.origin === 'http://localhost:8790'));
expectedAuto = true;
vm.runInNewContext(source, { Twitch, window: { Twitch }, parent, location: { hostname: 'localhost', hash: '#ds_lily', search: '?auto' } });
handlers.blocked();
assert.equal(sent.at(-1).data.state, 'blocked');
console.log('Player manual, automático sem som, bloqueio, CC e destino local OK');
