'use strict';
// Faixa das cores do filtro sobre o jogo (2026-12-20, pedido do autor: acesso rápido ao que cada cor quer dizer).
// O conteúdo é fixo (filtro.html): a escala do filtro Fubearly-escala, de azul (vale pouco) a vermelho (vale mais), e a
// tabela família x cor que abre em cima. Estado do main (`filtro:state`): ligado, posição (bottom, center, width em px
// de 1080), tamanho, opacidade, `detalhe` (tabela fixa, Ctrl+Alt+D), `hover` (modo ativo: passar o mouse abre a tabela;
// desligado = bloqueado) e `ajuste` (janela de ajuste do painel aberta). A janela nunca recebe clique nem foco: o main
// manda a posição do cursor (`filtro:cursor`) e aqui se confere se ele está em cima da faixa ou da tabela aberta.
(function () {
  let size = 1;
  let hover = true;
  function fit() { document.body.style.zoom = '1'; document.body.style.zoom = String(Math.max(0.5, window.innerHeight / 1080) * size); }
  window.addEventListener('resize', fit);
  fit();
  function render(st) {
    const f = st.filtro || {};
    size = f.size || 1;
    hover = f.hover !== false;
    fit();
    document.body.classList.toggle('off', !f.on);
    document.body.classList.toggle('det', !!f.detalhe);
    document.body.classList.toggle('aj', !!f.ajuste);
    if (!hover) document.body.classList.remove('hov');
    document.getElementById('mode').textContent = f.detalhe ? '' : (hover ? '▴' : '🔒');
    document.getElementById('hint').textContent = `X ${Math.round((f.center == null ? 0.5172 : f.center) * 1920)} · Y ${f.bottom == null ? 21 : f.bottom} · largura ${Number(f.width) || 820} · ${Math.round((f.size || 1) * 100)}%`;
    const wrap = document.getElementById('wrap');
    wrap.style.opacity = String(f.opacity == null ? 0.92 : f.opacity);
    wrap.style.setProperty('--bottom', (f.bottom == null ? 21 : Number(f.bottom)) + 'px');
    wrap.style.setProperty('--center', ((f.center == null ? 0.5172 : Number(f.center)) * 100) + '%');
    wrap.style.setProperty('--width', (Number(f.width) || 820) + 'px');
  }
  // cursor em px da janela: em cima da faixa abre a tabela; com ela aberta, vale também o cursor em cima da tabela
  function cursor(p) {
    if (!hover || document.body.classList.contains('off')) { document.body.classList.remove('hov'); return; }
    const el = document.elementFromPoint(p.x, p.y);
    const open = document.body.classList.contains('hov');
    const on = !!el && (open ? !!el.closest('#wrap') : !!el.closest('#bar'));
    // a caixa debaixo do cursor escolhe a família; em cima do painel aberto, fica a família que já estava
    const chip = el && el.closest('.c');
    if (on && chip) document.querySelectorAll('#det section').forEach((s) => s.classList.toggle('show', s.dataset.f === chip.dataset.f));
    document.body.classList.toggle('hov', on && !!document.querySelector('#det section.show'));
  }
  window.overlay.onFiltro(render);
  window.overlay.onFiltroCursor(cursor);
  window.overlay.filtroReady();
})();
