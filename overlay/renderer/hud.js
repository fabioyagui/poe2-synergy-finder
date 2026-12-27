'use strict';
// HUD mínimo (2026-12-07, ideia tirada do Guia do Exilado): uma linha na borda da tela do jogo com ato · área ·
// próximo passo · bônus permanente da área · regex da loja (só na cidade) · totais dos bônus. O estado vem do main
// (`hud:state`: o retrato que a janela principal manda ao painel, enxuto, mais a bússola e a config do HUD). A janela
// nunca recebe clique nem foco; Ctrl+Alt+U (⚙) liga e desliga.
(function () {
  const R = window.ROUTE;
  const AREAS = window.AREAS || {};
  const GUIDES = window.GUIDES || {};
  const B = window.BonusLib;
  const all = [];
  R.acts.forEach((a) => a.steps.forEach((s) => all.push({ ...s, act: a.act })));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shortName = (n) => String(n || '').replace(/^The /, '');
  let size = 1;
  // linha de baixo: skips do ato e dicas de rush, uma de cada vez, trocando a cada hud.rotate segundos (2026-12-07)
  const MODE_FILTER = {
    rush: (s, asc) => s.req === 'req' || s.req === 'cheap' || (s.req === 'asc' && asc),
    pontos: (s, asc) => s.req === 'req' || s.req === 'cheap' || s.sp === true || (s.req === 'asc' && asc),
    completo: () => true
  };
  const noDot = (t) => String(t || '').replace(/\.\s*$/, '');
  function rotation(snap, step) {
    const cfg = snap.cfg || {};
    const mode = MODE_FILTER[cfg.mode] ? cfg.mode : 'rush';
    const asc = cfg.asc !== false;
    const skips = all.filter((x) => x.act === step.act && !x.modes && !MODE_FILTER[mode](x, asc)).map((x) => ({
      k: x.sp ? 'skip +1 ponto' : 'skip', t: `${shortName(x.zone)}: ${noDot(String(x.title || '').replace(/^SKIP( no rush)?:\s*/i, ''))}${x.skipWhy ? ' — ' + noDot(x.skipWhy) : ''}`
    }));
    const tips = (R.tips || []).map((t) => ({ k: 'dica', t }));
    const out = [];   // intercala: skip, dica, skip, dica… (os skips do ato primeiro quando acabam as dicas e vice-versa)
    for (let i = 0; i < Math.max(skips.length, tips.length); i++) { if (skips[i]) out.push(skips[i]); if (tips[i]) out.push(tips[i]); }
    return out;
  }
  let lastSt = null, lastTick = -1;
  setInterval(() => {
    const per = lastSt && lastSt.hud ? Number(lastSt.hud.rotate == null ? 15 : lastSt.hud.rotate) : 0;
    if (!per) return;
    const t = Math.floor(Date.now() / (per * 1000));
    if (t !== lastTick) { lastTick = t; render(lastSt); }
  }, 1000);
  // innerHeight já vem dividido pelo zoom atual: recalcula a partir da altura real da janela
  function fitReal() { document.body.style.zoom = '1'; document.body.style.zoom = String(Math.max(0.5, window.innerHeight / 1080) * size); }
  window.addEventListener('resize', fitReal);
  fitReal();

  function actLevelRange(act) {
    const lv = all.filter((x) => x.act === act).map((x) => (AREAS[x.area] || {}).lv).filter(Boolean);
    return lv.length ? { start: Math.min(...lv), end: Math.max(...lv) } : null;
  }
  // A regex da loja: a etapa da build do Finder no nível do personagem (regex do ato, senão a geral), depois a build por
  // etapas da aba Regex, depois o guia: a mesma ordem do modo Build da barra do painel, sem a etapa por quest entregue.
  function regexFor(snap, step) {
    const stages = (snap.build && snap.build.stages) || [];
    if (stages.length) {
      const ref = snap.playerLevel || (AREAS[step.area] || {}).lv || step.lvl || 1;
      let now = null;
      for (const x of stages) if (x.level <= ref) now = x;
      now = now || stages[0];
      const rx = (now.regex_por_ato && now.regex_por_ato[String(step.act)]) || now.regex_vendedor;
      if (rx) return rx;
    }
    const cfg = snap.cfg || {};
    const rxb = ((snap.rx || {}).list || []).find((x) => x.path === cfg.regexBuild);
    if (rxb && rxb.etapas && rxb.etapas.length) {
      const r = actLevelRange(step.act);
      const fit = r ? rxb.etapas.filter((e) => e.level <= r.end) : [];
      const e = fit.length ? fit[fit.length - 1] : rxb.etapas[0];
      if (e && e.regex) return e.regex;
    }
    const g = GUIDES[cfg.buildGuide];
    const v = g && g.variants && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, step.act)) || g.variants[0]);
    return (v && v.regex) || '';
  }

  function render(st) {
    lastSt = st;
    const hud = st.hud || {}, snap = st.snap;
    size = hud.size || 1;
    fitReal();
    const step = snap && all.find((s) => s.id === snap.stepId);
    if (!hud.on || !snap || !step) { document.body.classList.add('off'); return; }
    document.body.classList.remove('off');
    // a zona real (Client.txt) quando a tabela a conhece; senão a do passo
    const area = snap.lastArea && AREAS[snap.lastArea] ? snap.lastArea : step.area;
    const a = AREAS[area] || {};
    const away = area !== step.area;
    const actTxt = a.act === 10 ? 'Fim de jogo' : 'Ato ' + (a.act || step.act);
    let h = `<div class="row"><span class="act">${esc(actTxt)}<b>${esc(a.n || snap.lastZone || step.zone)}</b></span>`;
    h += `<span class="step" title="${esc(step.title)}"><span class="k">▸</span>${away ? `<span class="z">${esc(shortName(step.zone))}:</span>` : ''}${esc(step.title)}</span></div>`;
    let h2 = '';
    const p = B ? B.progress(all, step.id, snap.cfg, snap.points || 0) : null;
    if (p) {
      const here = B.inArea(p, area);
      const b = here[0];
      if (b) h2 += `<span class="bonus${b.ok ? ' done' : ''}">${b.ok ? '✓' : '★'} ${esc(b.short)}<i>${esc(b.quest)}${here.length > 1 ? ` +${here.length - 1}` : ''}</i></span>`;
    }
    if (hud.regex !== false && a.town) {
      // a mesma regex da barra do painel (o modo escolhido lá); sem painel aberto, a da build como antes
      const R = st.rx && st.rx.rx ? st.rx : null;
      const rx = R ? R.rx : regexFor(snap, step);
      if (rx) h2 += `<span class="rx"><span class="k">${st.copiada ? '<b class="ok">✓ copiada</b>' : `loja${R && R.modo ? ' · ' + esc(R.modo) : ''} <kbd>${esc(((hud.hotkeys || {}).copyRegex) || 'Ctrl+Alt+R')}</kbd>`}</span>${esc(rx)}</span>`;
    }
    if (p) h2 += `<span class="tot">bônus <b>${p.done}/${p.total}</b> · pontos <b>${p.points}/${p.pointsTotal}</b> · Spirit <b>${p.spirit}/${p.spiritTotal}</b></span>`;
    const bar = document.getElementById('bar');
    bar.className = hud.pos === 'top' ? 'top' : '';
    bar.style.opacity = String(hud.opacity == null ? 0.85 : hud.opacity);
    bar.style.setProperty('--lift', (hud.lift == null ? 15 : Number(hud.lift)) + 'px');
    bar.style.setProperty('--shift', (hud.shift == null ? 25 : Number(hud.shift)) + 'px');
    let h3 = '';
    const per = Number(hud.rotate == null ? 15 : hud.rotate);
    if (hud.tips !== false && per > 0) {
      const list = rotation(snap, step);
      if (list.length) {
        const i = Math.floor(Date.now() / (per * 1000)) % list.length;
        const it = list[i];
        h3 = `<div class="row tipr"><span class="tip"><b class="${it.k === 'dica' ? 'kd' : 'ks'}">${esc(it.k)}</b>${esc(it.t)}</span><span class="n">${i + 1}/${list.length}</span></div>`;
      }
    }
    bar.innerHTML = h + (h2 ? `<div class="row">${h2}</div>` : '') + h3;
  }
  window.overlay.onHud(render);
  window.overlay.hudReady();
})();
