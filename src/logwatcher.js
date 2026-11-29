'use strict';
const fs = require('fs');

// Tails PoE's Client.txt and emits zone / level events.
// Lines of interest:
//   ... [DEBUG Client 1234] Generating level 17 area "1_2_5_1" with seed 1076405261
//   ... [INFO Client 1234] : You have entered The Crypt Level 1.
//   ... [INFO Client 1234] : Name (Witch) is now level 23
const RE_GEN = /Generating level (\d+) area "([^"]+)"/;
const RE_ENTER = /\] : You have entered (.+?)\.?\s*$/;
const RE_LEVEL = /\] : (.+?) \((\w+)\) is now level (\d+)/;

// "2026/11/07 14:26:49 626900203 ..." -> epoch ms (local time)
function parseLogTime(line) {
  const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(line);
  if (!m) return Date.now();
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
}

class LogWatcher {
  constructor(onEvent) {
    this.onEvent = onEvent;
    this.filePath = null;
    this.offset = 0;
    this.partial = '';
    this.timer = null;
    this.pendingArea = null;   // from "Generating level" waiting for "You have entered"
    this.pollMs = 400;
  }

  start(filePath) {
    this.stop();
    this.filePath = filePath;
    if (!filePath) { this.onEvent({ type: 'status', ok: false, msg: 'Client.txt não configurado' }); return; }
    try {
      const st = fs.statSync(filePath);
      this.offset = st.size;            // only react to NEW lines from here on
      this.partial = '';
      this.onEvent({ type: 'status', ok: true, msg: 'Lendo ' + filePath });
      // Replay the recent history (last few MB) so the route positions itself on the current zone.
      this.onEvent({ type: 'replay', events: this.readRecent(filePath, st.size) });
    } catch (e) {
      this.onEvent({ type: 'status', ok: false, msg: 'Não achei: ' + filePath });
      return;
    }
    this.timer = setInterval(() => this.poll(), this.pollMs);
  }

  // Parse the tail of the file and return the last zone/level events in order.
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
    if (len === maxBytes) lines.shift();          // first line is probably cut in half
    const out = [];
    let pend = null;
    for (const line of lines) {
      let m;
      if ((m = RE_GEN.exec(line))) { pend = { level: parseInt(m[1], 10), areaId: m[2] }; continue; }
      if ((m = RE_ENTER.exec(line))) {
        out.push({ type: 'zone', name: m[1].trim(), areaId: pend ? pend.areaId : null, areaLevel: pend ? pend.level : null, at: parseLogTime(line), replay: true });
        pend = null;
      } else if ((m = RE_LEVEL.exec(line))) {
        out.push({ type: 'levelup', character: m[1], cls: m[2], level: parseInt(m[3], 10), at: parseLogTime(line), replay: true });
      }
    }
    // Start at the last new-character start (Twilight Strand, act 1) so older characters do not pollute the history.
    let start = -1;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].type === 'zone' && out[i].areaId === '1_1_1') { start = i; break; }
    return start >= 0 ? out.slice(start) : out.slice(-maxEvents);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  poll() {
    let st;
    try { st = fs.statSync(this.filePath); } catch (e) { return; }
    if (st.size < this.offset) { this.offset = 0; this.partial = ''; } // truncated / rotated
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
    for (const line of lines) this.handleLine(line);
  }

  handleLine(line) {
    let m;
    if ((m = RE_GEN.exec(line))) {
      this.pendingArea = { level: parseInt(m[1], 10), areaId: m[2] };
      return;
    }
    if ((m = RE_ENTER.exec(line))) {
      const name = m[1].trim();
      const ev = { type: 'zone', name, areaId: this.pendingArea ? this.pendingArea.areaId : null,
                   areaLevel: this.pendingArea ? this.pendingArea.level : null, at: parseLogTime(line) };
      this.pendingArea = null;
      this.onEvent(ev);
      return;
    }
    if ((m = RE_LEVEL.exec(line))) {
      this.onEvent({ type: 'levelup', character: m[1], cls: m[2], level: parseInt(m[3], 10), at: parseLogTime(line) });
    }
  }
}

module.exports = LogWatcher;
