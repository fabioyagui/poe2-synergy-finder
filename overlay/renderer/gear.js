'use strict';
// Módulo de gear sobre o jogo (2026-12-10): a tabela de gear da build (gear-lib.js) num cartão na borda da tela.
// Estado do main (`gear:state`): o retrato do painel, os itens equipados da ficha e a classe. A janela nunca recebe
// clique nem foco; Ctrl+Alt+G (⚙) liga e desliga. Mesmo kit do painel: gear do guia, da etapa do Finder ou da classe.
(function () {
  const R = window.ROUTE;
  const AREAS = window.AREAS || {};
  const GUIDES = window.GUIDES || {};
  const GL = window.GearLib;
  const all = [];
  R.acts.forEach((a) => a.steps.forEach((s) => all.push({ ...s, act: a.act })));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const shortName = (n) => String(n || '').replace(/^The /, '');
  const MODE_FILTER = {
    rush: (s, asc) => s.req === 'req' || s.req === 'cheap' || (s.req === 'asc' && asc),
    pontos: (s, asc) => s.req === 'req' || s.req === 'cheap' || s.sp === true || (s.req === 'asc' && asc),
    completo: () => true
  };
  let size = 1;
  function fitReal() { document.body.style.zoom = '1'; document.body.style.zoom = String(Math.max(0.5, window.innerHeight / 1080) * size); }
  window.addEventListener('resize', fitReal);
  fitReal();
  function visibleSteps(cfg) {
    const mode = MODE_FILTER[cfg.mode] ? cfg.mode : 'rush';
    const asc = cfg.asc !== false;
    return all.filter((s) => (!s.modes || s.modes.includes(mode)) && MODE_FILTER[mode](s, asc));
  }
  function stageFor(snap, step) {
    const stages = (snap.build && snap.build.stages) || [];
    if (!stages.length) return null;
    const ref = snap.playerLevel || (AREAS[step.area] || {}).lv || step.lvl || 1;
    let now = null;
    for (const x of stages) if (x.level <= ref) now = x;
    return now || stages[0];
  }
  function render(st) {
    const g = st.gear || {}, snap = st.snap;
    size = g.size || 1;
    fitReal();
    const card = document.getElementById('card');
    const step = snap && all.find((s) => s.id === snap.stepId);
    if (!g.on || !snap || !step || !GL) { document.body.classList.add('off'); return; }
    const cfg = snap.cfg || {};
    const steps = visibleSteps(cfg);
    const idx = steps.findIndex((s) => s.id === step.id);
    const area = snap.lastArea && AREAS[snap.lastArea] ? snap.lastArea : step.area;
    const a = AREAS[area] || {};
    const guide = GUIDES[cfg.buildGuide];
    const v = guide && guide.variants && (guide.variants.find((x) => x.act === window.ROUTE.guideAct(guide, step.act)) || guide.variants[0]);
    const stg = stageFor(snap, step);
    const k = GL.kit({ guideGear: v && v.gear, stageGear: stg && stg.gear, cls: snap.cls });
    const equip = snap.ficha ? snap.ficha.equipamento : null;
    if (!k.classes.length || a.town) { document.body.classList.add('off'); return; }
    document.body.classList.remove('off');
    const lv = a.lv || step.lvl || 1;
    const rows = GL.table(k, steps, idx, lv, equip);
    let h = `<div class="hd"><b>Gear</b><span class="z">${esc(a.n || step.zone)}</span><span class="lv">ilvl ${lv}</span></div>`;
    rows.forEach((r) => {
      let tx = '';
      if (r.state === 'troca') tx = `<span class="k">swap</span>${r.tem ? `<span class="tem">${esc(r.tem.base)}</span> → ` : ''}<span class="quer">${esc(r.quer ? r.quer.n : '')}</span>${r.quer && GL.fmt(r.quer) ? ` <span class="n">${esc(GL.fmt(r.quer))}</span>` : ''}`;
      else if (r.state === 'procurar') tx = `<span class="k">look for</span><span class="quer">${esc(r.quer ? r.quer.n : '—')}</span>${r.quer && GL.fmt(r.quer) ? ` <span class="n">${esc(GL.fmt(r.quer))}</span>` : ''}`;
      else tx = `<span class="k">ok</span>${esc(r.tem ? r.tem.base : '')}${r.prox ? ` <span class="n">· next ${esc(r.prox.n)} L${r.prox.lv}${r.proxStep ? ' ' + esc(shortName(r.proxStep.zone)) : ''}</span>` : ''}`;
      if (r.state !== 'ok' && r.afixo) tx += `<span class="af">affix: ${esc(r.afixo)}</span>`;
      h += `<div class="rw ${r.state}"><span class="dot"></span><span class="sl">${esc(r.label)}</span><span class="tx">${tx}</span></div>`;
    });
    // frascos e charms (flask-lib.js): vida, mana e um charm por slot, logo abaixo do gear
    const FL = window.FlaskLib;
    if (FL) {
      const fk = FL.kit({ guideFlasks: v && v.flasks, stageGear: stg && stg.gear, kind: k.kind });
      const fr = FL.table(fk, steps, idx, lv, equip, step.act);
      h += '<div class="sub">Flasks & charms</div>';
      fr.forEach((r) => {
        let tx = '';
        const mods = (r.quer && r.quer.mods || []).slice(0, 2).map((m) => esc(m.t)).join(' · ');
        if (r.state === 'troca') tx = `<span class="k">swap</span>${r.tem ? `<span class="tem">${esc(r.tem.base)}</span> → ` : ''}<span class="quer">${esc(r.quer ? r.quer.n : '')}</span>`;
        else if (r.state === 'procurar') tx = `<span class="k">look for</span><span class="quer">${esc(r.quer ? r.quer.n : '—')}</span>${r.kind === 'charm' && r.quer && r.quer.why ? ` <span class="n">· ${esc(r.quer.src === 'guia' ? 'the guide asks for it' : r.quer.why)}</span>` : ''}`;
        else tx = `<span class="k">ok</span>${esc(r.tem ? r.tem.base : (r.quer ? r.quer.n : ''))}${r.prox ? ` <span class="n">· next ${esc(r.prox.n)} L${r.prox.lv}${r.prox.step ? ' ' + esc(shortName(r.prox.step.zone)) : ''}</span>` : ''}`;
        if (r.state !== 'ok' && mods) tx += `<span class="af">affix: ${mods}</span>`;
        h += `<div class="rw ${r.state}"><span class="dot"></span><span class="sl">${esc(r.label)}</span><span class="tx">${tx}</span></div>`;
      });
    }
    const notes = GL.notesFor(area, k).filter((n) => n.hit);
    notes.forEach((n) => { h += `<div class="ft hit">⚔ ${esc(n.t)}</div>`; });
    const hk = (g.hotkeys || {}).toggleGear || 'Ctrl+Alt+G';
    h += `<div class="ft"><i>${equip && equip.length ? 'red = your piece is behind a base that already drops here' : `no character sheet: red = the swap lands in ${esc(shortName(a.n || step.zone))}`} · green = look for · <kbd>${esc(hk)}</kbd> hides</i></div>`;
    card.className = g.pos === 'left' ? 'left' : '';
    card.style.opacity = String(g.opacity == null ? 0.88 : g.opacity);
    card.style.setProperty('--top', (g.top == null ? 260 : Number(g.top)) + 'px');
    card.innerHTML = h;
  }
  window.overlay.onGear(render);
  window.overlay.gearReady();
})();
