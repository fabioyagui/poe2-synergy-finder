'use strict';
// Bússola: seta grande no centro + trilho de marcos da zona atual. O estado vem do main (zona pelo Client.txt,
// marco atual pelos atalhos "achei"/"voltar"). A janela nunca recebe clique. Os marcos ficam em data/nav.js:
// são dicas de guia, não a posição real: o jogo não expõe onde você está nem o layout sorteado.
(function () {
  const NAV = window.NAV || {};
  const NOTE = window.NAV_NOTE || {};
  const GUIDES = window.GUIDES || {};
  // passos do guia de build escolhido que são desta zona
  function buildHere(st) {
    const g = GUIDES[st.guide]; if (!g || !g.steps) return [];
    return [].concat(...Object.keys(g.steps).map((a) => g.steps[a])).filter((x) => x.area === st.area);
  }
  let lastArea = null;      // a seta só atrasa quando a zona muda (espera o letreiro do jogo)
  let learned = false;      // os atalhos somem do trilho depois do primeiro "achei" da sessão
  const AREAS = window.AREAS || {};
  const GLYPH = { N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖', OPP: '⤒', FWD: '⇡', WALL: '⇥', LR: '↔', LOOP: '⟲', FIND: '⌕', HERE: '◎', WP: '⌖', BOSS: '☠' };
  const WORD = { N: 'norte', NE: 'nordeste', E: 'leste', SE: 'sudeste', S: 'sul', SW: 'sudoeste', W: 'esquerda / oeste', NW: 'noroeste', OPP: 'lado oposto à entrada', FWD: 'em frente', WALL: 'seguindo a parede', LR: 'esquerda ou direita', LOOP: 'pela borda', FIND: 'procure', HERE: 'interaja', WP: 'waypoint', BOSS: 'chefe' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // o: 1 = opcional (o Rush pula), 2 = bônus rápido (opcional barato, o Rush faz); sem o = obrigatório
  const tag = (m) => m.o === 1 ? '<span class="tag opt">opcional</span>' : m.o === 2 ? '<span class="tag bonus">bônus rápido</span>' : '';
  const key = (accel) => accel ? `<span class="key">${esc(accel)}</span>` : '';

  // innerHeight já vem dividido pelo zoom atual: recalcula a partir da altura real da janela
  function fitReal() { document.body.style.zoom = '1'; document.body.style.zoom = String(Math.max(0.5, window.innerHeight / 1080)); }
  window.addEventListener('resize', fitReal);
  fitReal();

  function render(st) {
    const marks = st && st.on && st.area ? (NAV[st.area] || []) : null;
    const bh = marks ? buildHere(st) : [];
    if (!marks || (!marks.length && !bh.length)) { document.body.classList.add('off'); return; }
    document.body.classList.remove('off');
    const idx = Math.max(0, Math.min(st.idx || 0, marks.length));
    const cur = marks[idx];
    const hk = st.hotkeys || {};
    const a = AREAS[st.area] || {};

    // seta: recriada a cada mudança para reiniciar a animação que a deixa discreta depois de alguns segundos
    const old = document.getElementById('arrow');
    const arrow = old.cloneNode(false);
    arrow.className = (st.area !== lastArea ? 'late' : '') + (old.classList.contains('ghost') ? ' ghost' : '');
    lastArea = st.area;
    if (idx > 0) learned = true;
    arrow.innerHTML = cur ? `<span class="g">${GLYPH[cur.d] || '•'}</span><span class="w">${esc(WORD[cur.d] || '')}</span><span class="t">${esc(cur.t)}</span>${tag(cur)}` : '';
    old.replaceWith(arrow);

    const rail = document.getElementById('rail');
    rail.className = (st.side === 'right' ? 'right' : '') + (rail.classList.contains('ghost') ? ' ghost' : '');
    rail.innerHTML = `<div class="kicker">bússola${a.act ? ' · ' + (a.act === 10 ? 'fim de jogo' : 'ato ' + a.act) : ''}${a.lv ? ' · nível ' + a.lv : ''}</div>` +
      `<div class="zone">${esc(a.n || st.area)}</div>` + (NOTE[st.area] ? `<div class="note">${esc(NOTE[st.area])}</div>` : '') + `<ol>` +
      marks.map((m, i) => `<li class="${i < idx ? 'done' : i === idx ? 'cur' : ''}"><span class="d">${GLYPH[m.d] || '•'}</span>${esc(m.t)}${tag(m)}</li>`).join('') + `</ol>` +
      (bh.length ? `<div class="build"><b>build aqui</b>${bh.map((x) => `<div>${esc(x.t)}</div>`).join('')}</div>` : '') +
      (!marks.length ? '' : cur ? (learned ? '' : `<div class="foot">${key(hk.compassNext)}achei o marco &nbsp; ${key(hk.compassPrev)}voltar &nbsp; ${key(hk.toggleCompass)}liga/desliga</div>`)
           : `<div class="foot fim">✓ marcos da zona concluídos &nbsp; <span style="color:var(--muted)">${key(hk.compassPrev)}voltar</span></div>`);
  }

  // cursor em cima do trilho ou da seta (com folga): quase some, para deixar ver e usar o que está por baixo
  const PAD = 28;
  function over(el, p) {
    if (!el || !el.firstChild) return false;
    const z = parseFloat(document.body.style.zoom) || 1;
    const r = el.getBoundingClientRect();
    // getBoundingClientRect muda com a versão do Chromium quando há zoom: aceita as duas leituras
    return [1, z].some((k) => p.x >= r.left * k - PAD && p.x <= r.right * k + PAD && p.y >= r.top * k - PAD && p.y <= r.bottom * k + PAD);
  }
  window.overlay.onCompassCursor((p) => {
    for (const id of ['rail', 'arrow']) { const el = document.getElementById(id); el.classList.toggle('ghost', over(el, p)); }
  });

  window.overlay.onCompass(render);
  window.overlay.compassReady();
})();
