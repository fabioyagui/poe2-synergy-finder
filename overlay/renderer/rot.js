'use strict';
// Cartão da rotação sobre o jogo (2026-12-12, pedido do autor: "eu sempre fico confundindo"): a ordem dos botões do
// guia de build escolhido (`GUIDES[slug].rot`, de `rotacao` no passos.json). Estado do main (`rot:state`): a config do
// cartão e o slug do guia. A janela nunca recebe clique nem foco; Ctrl+Alt+Y liga e desliga.
(function () {
  const GUIDES = window.GUIDES || {};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let size = 1;
  function fitReal() { document.body.style.zoom = '1'; document.body.style.zoom = String(Math.max(0.5, window.innerHeight / 1080) * size); }
  window.addEventListener('resize', fitReal);
  fitReal();
  function render(st) {
    const r = st.rot || {};
    size = r.size || 1;
    fitReal();
    const rot = (GUIDES[st.guide] || {}).rot;
    if (!r.on || !rot || !(rot.passos || []).length) { document.body.classList.add('off'); return; }
    document.body.classList.remove('off');
    let h = `<div class="hd"><b>Rotação</b><span>${esc(rot.titulo || '')}</span></div>`;
    rot.passos.forEach((p, i) => {
      if (p.aviso) h += `<div class="gap">${esc(p.aviso)}</div>`;
      h += `<div class="st${i === rot.passos.length - 1 ? ' fim' : ''}"><span class="i">${i + 1}</span><span><span class="s">${esc(p.s)}</span>${p.n ? `<span class="n">${esc(p.n)}</span>` : ''}</span></div>`;
    });
    (rot.alternativas || []).forEach((a) => { h += `<div class="alt"><b>${esc(a.quando)}</b>${esc(a.t)}</div>`; });
    const hk = (r.hotkeys || {}).toggleRot || 'Ctrl+Alt+Y';
    h += `<div class="ft">${rot.nota ? esc(rot.nota) + ' · ' : ''}<kbd>${esc(hk)}</kbd> esconde</div>`;
    const card = document.getElementById('card');
    card.className = r.pos === 'right' ? 'right' : '';
    card.style.opacity = String(r.opacity == null ? 0.88 : r.opacity);
    card.style.setProperty('--top', (r.top == null ? 300 : Number(r.top)) + 'px');
    card.innerHTML = h;
  }
  window.overlay.onRot(render);
  window.overlay.rotReady();
})();
