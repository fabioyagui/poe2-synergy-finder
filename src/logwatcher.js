'use strict';
const fs = require('fs');

// Acompanha o Client.txt do Path of Exile 2 e emite eventos de zona, nível e pontos.
// O log do PoE 2 NÃO tem a linha "You have entered <zona>" do PoE 1: a zona vem só de
//   ... [DEBUG Client 1234] Generating level 17 area "G2_10_1" with seed 4023881581
// (o nome é resolvido no renderer pela tabela data/areas.js, gerada do RePoE). Outras linhas lidas:
//   ... [INFO Client 1234] : Nome (Ranger) is now level 23          (a classe vira a ascendência depois de ascender)
//   ... [INFO Client 1234] : You have received 2 Passive Skill Points.
//   ... [INFO Client 1234] : You have received 1 Weapon Set Passive Skill Points.
const RE_GEN = /Generating level (\d+) area "([^"]+)"/;
const RE_LEVEL = /\] : (.+?) \(([^)]+)\) is now level (\d+)/;   // a classe pode ter espaco: 'Acolyte of Chayula'
const RE_POINTS = /\] : You have received (\d+) (Weapon Set )?Passive Skill Points?/;

// Área em que todo personagem novo nasce (The Riverbank, Ato 1): corta o histórico de personagens anteriores.
const START_AREA = 'G1_1';

// "2026/11/07 14:26:49 626900203 ..." -> epoch ms (hora local)
function parseLogTime(line) {
  const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(line);
  if (!m) return Date.now();
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
}

function parseLine(line, replay) {
  let m;
  if ((m = RE_GEN.exec(line))) {
    return { type: 'zone', areaId: m[2], areaLevel: parseInt(m[1], 10), name: null, at: parseLogTime(line), replay };
  }
  if ((m = RE_LEVEL.exec(line))) {
    return { type: 'levelup', character: m[1], cls: m[2], level: parseInt(m[3], 10), at: parseLogTime(line), replay };
  }
  if ((m = RE_POINTS.exec(line))) {
    return { type: 'points', n: parseInt(m[1], 10), weaponSet: !!m[2], at: parseLogTime(line), replay };
  }
  return null;
}

class LogWatcher {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.filePath = null;
    this.offset = 0;
    this.partial = '';
    this.timer = null;
    this.pollMs = 400;
  }

  start(filePath) {
    this.stop();
    this.filePath = filePath;
    if (!filePath) { this.onEvent({ type: 'status', ok: false, msg: 'Client.txt não configurado' }); return; }
    try {
      const st = fs.statSync(filePath);
      this.offset = st.size;            // só reage a linhas NOVAS a partir daqui
      this.partial = '';
      this.onEvent({ type: 'status', ok: true, msg: 'Lendo ' + filePath });
      // Reproduz o fim do arquivo (últimos MB) para a rota se posicionar na zona atual.
      this.onEvent({ type: 'replay', events: this.readRecent(filePath, st.size) });
    } catch (e) {
      this.onEvent({ type: 'status', ok: false, msg: 'Não achei: ' + filePath });
      return;
    }
    this.timer = setInterval(() => this.poll(), this.pollMs);
  }

  // Lê o fim do arquivo e devolve os últimos eventos de zona/nível/pontos em ordem.
  readRecent(filePath, size, maxBytes = 3 * 1024 * 1024, maxEvents = 400) {
    const len = Math.min(size, maxBytes);
    if (len <= 0) return [];
    const buf = Buffer.alloc(len);
    let fd;
    try {
      fd = fs.openSync(filePath, 'r');
      fs.readSync(fd, buf, 0, len, size - len);
    } catch (e) { return []; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (e) { /* */ } }
    const lines = buf.toString('utf8').split(/\r?\n/);
    if (len === maxBytes) lines.shift();          // a primeira linha provavelmente veio cortada
    const out = [];
    for (const line of lines) { const ev = parseLine(line, true); if (ev) out.push(ev); }
    // Começa no último nascimento de personagem (The Riverbank) para personagens antigos não poluírem o histórico.
    let start = -1;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].type === 'zone' && out[i].areaId === START_AREA) { start = i; break; }
    return start >= 0 ? out.slice(start) : out.slice(-maxEvents);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  poll() {
    let st;
    try { st = fs.statSync(this.filePath); } catch (e) { return; }
    if (st.size < this.offset) { this.offset = 0; this.partial = ''; } // truncado / rotacionado
    if (st.size === this.offset) return;
    const len = Math.min(st.size - this.offset, 4 * 1024 * 1024);
    const buf = Buffer.alloc(len);
    let fd;
    try {
      fd = fs.openSync(this.filePath, 'r');
      fs.readSync(fd, buf, 0, len, this.offset);
    } catch (e) { return; }
    finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (e) { /* */ } }
    this.offset += len;
    const text = this.partial + buf.toString('utf8');
    const lines = text.split(/\r?\n/);
    this.partial = lines.pop() || '';
    for (const line of lines) { const ev = parseLine(line, false); if (ev) this.onEvent(ev); }
  }
}

LogWatcher.START_AREA = START_AREA;
LogWatcher.parseLine = parseLine;
module.exports = LogWatcher;
