/* PoE2 Rush Overlay: painel do 2º monitor.
 *
 * Uma janela de tela cheia com tudo o que o overlay sabe, em três colunas: onde estou · o que fazer · o que preciso.
 * Não lê o Client.txt nem guarda progresso: a janela principal (app.js) manda um retrato do estado a cada render
 * (`panel:state`: passo atual, zona real, nível, visitadas, config, builds do Finder, bússola) e este arquivo só
 * desenha. Cliques que mudam o estado (próximo passo, pular para uma zona, recarregar) voltam como `panel:cmd`.
 * Os dados são os mesmos arquivos de renderer/data. A lógica de rota (passos visíveis, saída, itens) é copiada de
 * app.js de propósito: as duas janelas têm layouts diferentes e a principal continua funcionando sem esta. */
(() => {
  'use strict';
  const R = window.ROUTE;
  const AREAS = window.AREAS || {};
  const REWARDS = window.REWARDS || {};
  const ITEMS = window.ITEMS || { thresholds: [], summary: [], zoneNotes: {} };
  const GUIDES = window.GUIDES || {};
  const TIPS = window.TIPS || {};
  const NAV = window.NAV || {};
  const NOTE = window.NAV_NOTE || {};
  const LAYOUTS = window.LAYOUTS || {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TOWNS = new Set(R.towns);
  const END_ACT = R.endAct;
  const REF_SPLITS = R.refSplits || {};
  const KIND_ICON = { zone: '➜', boss: '☠', town: '⌂', quest: '★', tip: '💡', trial: '◈' };
  const DIR_WORD = { 0: 'CIMA', 45: 'CIMA-DIR', 90: 'DIREITA', 135: 'BAIXO-DIR', 180: 'BAIXO', 225: 'BAIXO-ESQ', 270: 'ESQUERDA', 315: 'CIMA-ESQ' };
  const DIR_ARROW = { 0: '↑', 45: '↗', 90: '→', 135: '↘', 180: '↓', 225: '↙', 270: '←', 315: '↖' };
  const GLYPH = { N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖', OPP: '⤒', FWD: '⇡', WALL: '⇥', LR: '↔', LOOP: '⟲', FIND: '⌕', HERE: '◎', WP: '⌖', BOSS: '☠' };
  const WORD = { N: 'norte', NE: 'nordeste', E: 'leste', SE: 'sudeste', S: 'sul', SW: 'sudoeste', W: 'oeste', NW: 'noroeste', OPP: 'oposto à entrada', FWD: 'em frente', WALL: 'pela parede', LR: 'esq. ou dir.', LOOP: 'pela borda', FIND: 'procure', HERE: 'interaja', WP: 'waypoint', BOSS: 'chefe' };
  const TABS = [['zona', 'Zona'], ['guia', 'Guia de build'], ['build', 'Build (Finder)'], ['fix', 'Consertar']];
  const shortName = (n) => String(n || '').replace(/^The /, '');
  const areaName = (id) => (AREAS[id] || {}).n || id || '';

  const st = { snap: null, all: [], steps: [], idx: 0, visited: new Set(), tab: 'zona' };
  const cfg = () => (st.snap && st.snap.cfg) || {};
  const cur = () => st.steps[st.idx];
  const cmd = (c) => window.overlay.panelCmd(c);

  // ---------- passos visíveis: o mesmo filtro da janela principal ----------
  const ascOn = () => cfg().asc !== false;
  const MODE_FILTER = {
    rush: (s) => s.req === 'req' || s.req === 'cheap' || (s.req === 'asc' && ascOn()),
    pontos: (s) => s.req === 'req' || s.req === 'cheap' || s.sp === true || (s.req === 'asc' && ascOn()),
    completo: () => true
  };
  R.acts.forEach((a, ai) => a.steps.forEach((s) => st.all.push({ ...s, act: a.act, actName: a.name, actIdx: ai })));
  function rebuild() {
    const mode = MODE_FILTER[cfg().mode] ? cfg().mode : 'rush';
    st.steps = st.all.filter((s) => (!s.modes || s.modes.includes(mode)) && MODE_FILTER[mode](s));
    let i = st.steps.findIndex((s) => s.id === st.snap.stepId);
    if (i < 0) i = Math.max(0, Math.min(st.steps.length - 1, st.snap.idx || 0));
    st.idx = i;
  }
  const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function optKeys(act) {
    if ((cfg().mode || 'rush') === 'rush') return [];
    const rushAreas = new Set(st.all.filter(MODE_FILTER.rush).map((x) => x.area));
    return st.steps.filter((x) => x.act === act && !MODE_FILTER.rush(x)).map((x) => {
      const t = x.title.replace(/^SKIP( no rush)?:\s*/i, '').replace(/\([^)]*\)/g, '');
      const keys = t.split(/[/,—:+]| e /).map((k) => k.trim()).filter((k) => k.length >= 4);
      if (!rushAreas.has(x.area)) keys.push(String(x.zone).replace(/^The /, ''));
      if (x.kind === 'trial') keys.push('trial');
      return keys.map((k) => new RegExp('\\b' + reEsc(k) + '\\b', 'i'));
    });
  }
  function modeText(text, act) {
    if (!text || !/skip|NÃO/i.test(text)) return text;
    const opt = optKeys(act);
    if (!opt.length) return text;
    return text.split(/(?<=[.!?])\s+/).map((sen) => {
      if (!/skip|NÃO/i.test(sen) || !opt.some((keys) => keys.some((re) => re.test(sen)))) return sen;
      return sen.replace(/^SKIP( DE CORRIDA)?:\s*/i, 'Neste modo, FAÇA: ').replace(/\(skip\)/gi, '(faça neste modo)')
        .replace(/:\s*SKIP\b/gi, ': faça neste modo').replace(/\bskip\b/gi, 'faça neste modo')
        .replace(/NÃO vá/g, 'vá neste modo').replace(/\(NÃO\)/g, '(SIM neste modo)');
    }).join(' ');
  }
  const stepTitle = (x) => (cfg().mode || 'rush') !== 'rush' ? x.title.replace(/^SKIP( no rush)?:\s*/i, 'FAÇA: ') : x.title;
  const idTag = (x) => x && x.id ? ` <span class="step-id" title="Código deste passo na rota">${esc(x.id)}</span>` : '';
  const spTag = (x) => x.sp ? ' <span class="sp">+PONTO</span>' : '';
  function transitArea(s) { const a = st.snap.lastArea; return a && a !== s.area && AREAS[a] ? a : null; }
  function travel(from, to, hint) {
    const A = AREAS[to] || {}, conns = ((AREAS[from] || {}).c || []);
    if (conns.includes(to)) return { how: 'a pé, saída desta zona', near: true };
    if (TOWNS.has(to)) return { how: 'volte para a cidade (portal ou logout)' };
    if (A.wp) return { how: 'pelo waypoint (logout ou portal para a cidade, depois WP)' };
    const hops = (A.c || []).filter((id) => AREAS[id] && AREAS[id].wp && !TOWNS.has(id));
    const text = String(hint || '').toLowerCase();
    const hop = hops.find((id) => text.includes(shortName(AREAS[id].n).toLowerCase())) || hops.find((id) => st.visited.has(id)) || hops[0];
    if (hop) return { how: `WP <b>${esc(AREAS[hop].n)}</b> (logout ou portal, depois WP) → a pé até ${esc(A.n || to)}`, html: true };
    return { how: 'por waypoint, logout ou cidade' };
  }
  function zoneRun(s) {
    const now = [];
    let i = st.idx;
    while (i < st.steps.length && st.steps[i].area === s.area && st.steps[i].act === s.act) { now.push(st.steps[i]); i++; }
    return { now, i, exit: st.steps[i] || null };
  }

  // ---------- timer (igual ao da principal, lido da config) ----------
  const PAUSE_GAP = 10 * 60 * 1000;
  const elapsedAt = (T, t) => t - T.startedAt - (T.pausedMs || 0);
  function fmt(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return [h, m, x].map((v) => String(v).padStart(2, '0')).join(':');
  }
  function tick() {
    const T = cfg().timer, el = $('timer');
    if (T && T.startedAt) {
      if (T.splits && T.splits[END_ACT] !== undefined) { el.textContent = fmt(T.splits[END_ACT]); el.classList.remove('paused'); return; }
      const now = Date.now(), idle = T.lastAt ? now - T.lastAt : 0;
      el.textContent = fmt(idle > PAUSE_GAP ? elapsedAt(T, T.lastAt + PAUSE_GAP) : elapsedAt(T, now));
      el.classList.toggle('paused', idle > PAUSE_GAP);
    } else { el.textContent = '00:00:00'; el.classList.remove('paused'); }
  }
  function renderSplits() {
    const T = cfg().timer || {};
    const seq = R.acts.map((a) => a.act).concat([END_ACT]);
    let h = '';
    for (let k = 1; k < seq.length; k++) {
      const a = seq[k], prev = R.acts[k - 1];
      const v = T.splits && T.splits[a], ref = REF_SPLITS[a];
      const diff = v !== undefined && ref ? Math.round(v / 1000 - ref) : null;
      h += `<span title="${a === END_ACT ? 'Fim da campanha' : 'Chegada: ' + esc(R.acts[k].name)}"><b>${esc(prev.short || 'A' + prev.act)}</b>${v !== undefined ? fmt(v) : '--:--'}${diff !== null ? ` <i class="${diff <= 0 ? 'good' : 'bad'}">${diff > 0 ? '+' : '-'}${fmt(Math.abs(diff) * 1000)}</i>` : ''}</span>`;
    }
    $('splits').innerHTML = h;
  }

  // ---------- barra de cima e trilha do ato ----------
  function renderTop(s) {
    const actSteps = st.steps.filter((x) => x.act === s.act);
    const pos = actSteps.indexOf(s) + 1;
    $('actLabel').textContent = s.actName;
    $('progressLabel').textContent = `${pos}/${actSteps.length}`;
    $('progressBar').style.width = `${Math.round((pos / actSteps.length) * 100)}%`;
    const lv = st.snap.playerLevel;
    $('player').innerHTML = (lv ? `Lv ${lv}` : '') + (st.snap.cls ? `<small>${esc(st.snap.cls)}${st.snap.asc ? ' · ' + esc(st.snap.asc) : ''}</small>` : '');
    renderSplits();
  }
  function renderStrip(s) {
    const chain = [];
    st.steps.forEach((x, i) => {
      if (x.act !== s.act) return;
      const last = chain[chain.length - 1];
      if (!last || last.area !== x.area) chain.push({ area: x.area, zone: x.zone, idx: i, kinds: new Set([x.kind]) });
      else last.kinds.add(x.kind);
    });
    let curEntry = -1;
    chain.forEach((c, k) => { if (c.idx <= st.idx) curEntry = k; });
    $('actStrip').innerHTML = chain.map((c, k) => {
      const ai = AREAS[c.area] || {};
      const cls = ['zn', k < curEntry ? 'done' : '', k === curEntry ? 'cur' : '', TOWNS.has(c.area) ? 'town' : ''].filter(Boolean).join(' ');
      const mk = (ai.wp ? '<span class="mk" title="Waypoint">◆</span>' : '') + (c.kinds.has('boss') ? '<span class="mk" title="Boss">☠</span>' : '') + (c.kinds.has('trial') ? '<span class="mk" title="Trial">◈</span>' : '');
      return `<span class="${cls}" data-idx="${c.idx}" title="${esc(c.zone)}${ai.lv ? ' · Lv ' + ai.lv : ''}">${TOWNS.has(c.area) ? '⌂ ' : ''}${esc(shortName(c.zone))}${mk}</span>`;
    }).join('');
    $('actStrip').querySelectorAll('[data-idx]').forEach((el) => el.addEventListener('click', () => cmd({ a: 'setIdx', i: parseInt(el.dataset.idx, 10) })));
  }

  // ---------- coluna da esquerda: onde estou ----------
  function renderHere(s) {
    const run = zoneRun(s);
    const away = transitArea(s);
    const exit = away ? s : run.exit;
    const from = away || s.area;
    const area = AREAS[s.area] || {};
    const here = AREAS[from] || {};
    $('hereZone').textContent = here.n || s.zone;
    const meta = [];
    if (here.act) meta.push(here.act === 6 ? 'Interlúdio' : here.act === 10 ? 'Fim de jogo' : 'Ato ' + here.act);
    if (here.lv) meta.push(`zona nível ${here.lv}`);
    if (s.lvl && !away) meta.push(`alvo do rush: nível ${s.lvl}`);
    if (st.snap.playerLevel) meta.push(`você: Lv ${st.snap.playerLevel}`);
    if (here.n && !TOWNS.has(from)) meta.push(here.wp ? 'tem waypoint' : 'sem waypoint');
    if (away) meta.push(`<span class="back">a caminho de ${esc(area.n || s.zone)} (passo ${esc(s.id)})</span>`);
    $('hereMeta').innerHTML = meta.join(' · ');

    const nx = $('nextExit');
    if (!exit) nx.innerHTML = '<span class="blk-label">Próxima saída</span><div class="nx-name">Fim da rota</div>';
    else {
      const exitName = areaName(exit.area) || exit.zone;
      const prev = st.steps[st.idx - 1];
      const hint = (away ? (prev ? [prev] : []) : run.now).map((x) => x.title + ' ' + (x.notes || []).join(' ')).join(' ');
      const tr = travel(from, exit.area, hint);
      const how = tr.html ? tr.how : esc(tr.how);
      const withDir = run.now.filter((x) => x.dir !== undefined).pop();
      const find = [];
      if (tr.near && withDir) find.push(`<b>${DIR_ARROW[withDir.dir] || ''} ${DIR_WORD[withDir.dir] || ''}</b>`);
      nx.innerHTML = '<span class="blk-label">Próxima saída</span>' +
        `<div class="nx-name">➜ ${esc(exitName)}${exit.act !== s.act ? ` <span class="nx-act">${esc(exit.actName)}</span>` : ''}${spTag(exit)}</div>` +
        `<div class="nx-how">${how}${find.length ? ' · ' + find.join(' · ') : ''}</div>`;
    }

    // saídas da zona em que o jogador está: a próxima, as que a rota usa depois, as já passadas e as que o modo pula
    const conns = (here.c || []).filter((id) => AREAS[id]);
    const before = new Set(st.steps.slice(0, st.idx).filter((x) => x.act === s.act).map((x) => x.area));
    const ahead = new Set(st.steps.slice(run.i).filter((x) => x.act === s.act).map((x) => x.area));
    const rows = conns.map((id) => {
      const A = AREAS[id];
      const lv = A.lv ? ` <i>Lv ${A.lv}${A.wp ? ' · WP' : ''}</i>` : '';
      if (exit && id === exit.area) return `<div class="ex go">➜ ${esc(A.n)}${lv} <i>próxima</i></div>`;
      if (TOWNS.has(id)) return `<div class="ex later">⌂ ${esc(A.n)} <i>cidade</i></div>`;
      if (ahead.has(id)) return `<div class="ex later">↩ ${esc(A.n)}${lv} <i>a rota vai lá depois</i></div>`;
      if (before.has(id) || st.visited.has(id) || (A.act && A.act < s.act)) return `<div class="ex passed"><s>${esc(A.n)}</s> <i>${A.act && A.act < s.act ? 'ato anterior' : 'já passou'}</i></div>`;
      const hid = st.all.find((x) => x.act === s.act && x.area === id && !x.modes && !st.steps.includes(x));
      const why = hid ? (hid.sp ? '+1 ponto, mas ' : '') + (hid.skipWhy || 'fora do modo atual').replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase()) : 'fora da rota';
      return `<div class="ex skip"><s>${esc(A.n)}</s>${lv} <i>${esc(why)}</i></div>`;
    });
    $('exits').innerHTML = rows.length ? `<span class="blk-label">Saídas de ${esc(shortName(here.n || ''))}</span>${rows.join('')}` : '';
  }

  // ---------- mapa do ato (renderer/actmap.js) ----------
  const actMapCache = {};
  const actMapImg = {};
  // Os pinos de data/mappins.js estão no espaço da imagem; tudo (pinos, rótulos, traços) cresce com K = largura / 450,
  // para o mapa ficar legível no tamanho em que o cartão é exibido.
  const ACT_IMG_REF_W = 450;
  function actMapImage(act) {
    if (actMapImg[act] !== undefined) return actMapImg[act];
    actMapImg[act] = false;
    const probe = new Image();
    probe.onload = () => { actMapImg[act] = { w: probe.naturalWidth, h: probe.naturalHeight }; const c = cur(); if (c && c.act === act) renderActMap(c); };
    probe.src = `worldmap/act${act}.jpg`;
    return false;
  }
  function actMapLabel(name) {
    const words = shortName(name).split(' '), lines = [];
    words.forEach((w) => { const last = lines[lines.length - 1]; if (last !== undefined && (last + ' ' + w).length <= 11) lines[lines.length - 1] = last + ' ' + w; else lines.push(w); });
    if (lines.length > 3) { lines[2] = lines.slice(2).join(' '); lines.length = 3; }
    return lines;
  }
  function renderActMap(s) {
    const svg = $('actMap'); if (!svg || !window.ACTMAP) return;
    const m = actMapCache[s.act] || (actMapCache[s.act] = window.ACTMAP.layout(s.act, window.MAPPINS || {}, AREAS, st.all.filter((x) => x.act === s.act).map((x) => x.area)));
    if (!m.nodes.length) { svg.innerHTML = ''; $('mapCard').classList.add('hidden'); return; }
    $('mapCard').classList.remove('hidden');
    const away = transitArea(s);
    const here = m.pinOf[away || s.area] || null;
    let next = null;
    if (away) next = m.pinOf[s.area] || null;
    else for (let i = st.idx + 1; i < st.steps.length; i++) { const p = m.pinOf[st.steps[i].area]; if (p && p !== here) { next = p; break; } }
    const onRoute = new Set(st.steps.filter((x) => x.act === s.act).map((x) => m.pinOf[x.area]));
    const img = actMapImage(s.act);
    const K = img ? img.w / ACT_IMG_REF_W : 1;
    const LH = 11 * K, CW = 5.6 * K, PAD = 46;
    const xs = m.nodes.map((n) => n.x), ys = m.nodes.map((n) => n.y);
    const x0 = img ? 0 : Math.min(...xs) - PAD, y0 = img ? 0 : Math.min(...ys) - 26;
    const X = (n) => n.x - x0, Y = (n) => n.y - y0;
    const by = {}; m.nodes.forEach((n) => { by[n.id] = n; });
    const boxes = m.nodes.map((n) => ({ x1: X(n) - 9 * K, x2: X(n) + 9 * K, y1: Y(n) - 9 * K, y2: Y(n) + 9 * K }));
    const hit = (b) => boxes.some((o) => b.x1 < o.x2 && b.x2 > o.x1 && b.y1 < o.y2 && b.y2 > o.y1);
    const labels = {};
    m.nodes.forEach((n) => {
      const lines = actMapLabel(n.n);
      const w = Math.max(...lines.map((l) => l.length)) * CW, hgt = lines.length * LH;
      const below = { x1: X(n) - w / 2, x2: X(n) + w / 2, y1: Y(n) + 10 * K, y2: Y(n) + 10 * K + hgt };
      const above = { x1: X(n) - w / 2, x2: X(n) + w / 2, y1: Y(n) - 10 * K - hgt, y2: Y(n) - 10 * K };
      const use = hit(below) && !hit(above) ? above : below;
      boxes.push(use);
      labels[n.id] = { lines, top: use.y1 };
    });
    let h = img ? `<image class="am-bg" href="worldmap/act${s.act}.jpg" x="0" y="0" width="${img.w}" height="${img.h}"/>` : '';
    const adjacent = m.edges.some(([a, b]) => (a === here && b === next) || (b === here && a === next));
    m.edges.forEach(([a, b]) => {
      const go = (a === here && b === next) || (b === here && a === next);
      h += `<line class="am-edge${go ? ' go' : ''}" x1="${X(by[a])}" y1="${Y(by[a])}" x2="${X(by[b])}" y2="${Y(by[b])}"/>`;
    });
    if (here && next && !adjacent) h += `<line class="am-edge jump" stroke-dasharray="${3 * K} ${5 * K}" x1="${X(by[here])}" y1="${Y(by[here])}" x2="${X(by[next])}" y2="${Y(by[next])}"/>`;
    m.nodes.forEach((n) => {
      const cls = ['am-node', n.town ? 'town' : '', n.id === here ? 'cur' : '', n.id === next ? 'nxt' : '',
        n.areas.some((id) => st.visited.has(id)) ? 'seen' : '', onRoute.has(n.id) ? '' : 'off'].filter(Boolean).join(' ');
      const x = X(n), y = Y(n), L = labels[n.id], d = 8 * K;
      const mark = n.town ? `<rect class="am-pin" x="${x - 7 * K}" y="${y - 7 * K}" width="${14 * K}" height="${14 * K}" rx="3"/>`
        : n.wp ? `<path class="am-pin wp" d="M${x} ${y - d}l${d} ${d}-${d} ${d}-${d}-${d}z"/>` : `<circle class="am-pin" cx="${x}" cy="${y}" r="${6 * K}"/>`;
      h += `<g class="${cls}" data-area="${esc(n.areas[0])}"><title>${esc(n.n)}${n.wp ? ' (waypoint)' : ''}</title>` +
        (n.id === here || n.id === next ? `<circle class="am-ring" cx="${x}" cy="${y}" r="${13 * K}"/>` : '') + mark +
        L.lines.map((t, i) => `<text x="${x}" y="${L.top + 9 * K + i * LH}">${esc(t)}</text>`).join('') + '</g>';
    });
    const bottom = Math.max(...boxes.map((b) => b.y2));
    svg.classList.toggle('with-img', !!img);
    svg.style.setProperty('--k', K);
    svg.setAttribute('viewBox', img ? `0 0 ${img.w} ${img.h}` : `0 0 ${Math.max(...xs) - x0 + PAD} ${bottom + 6}`);
    svg.innerHTML = h;
    svg.querySelectorAll('[data-area]').forEach((g) => g.addEventListener('click', () => {
      const node = m.nodes.find((n) => n.areas[0] === g.dataset.area);
      const i = st.steps.findIndex((x) => x.act === s.act && node && node.areas.includes(x.area));
      if (i >= 0) cmd({ a: 'setIdx', i });
    }));
  }

  function renderNext(s) {
    const box = $('nextList');
    let lastAct = s.act, start = st.idx + 1, h = '';
    while (start < st.steps.length && start < st.idx + 3 && st.steps[start].area === s.area && st.steps[start].kind !== 'town') start++;
    for (let i = start; i < Math.min(st.steps.length, start + 7); i++) {
      const n = st.steps[i];
      if (n.act !== lastAct) { h += `<div class="actsep">— ${esc(n.actName)} —</div>`; lastAct = n.act; }
      h += `<div class="item" data-i="${i}" title="${esc((n.notes || []).join('\n'))}"><span class="badge k-${n.kind}">${KIND_ICON[n.kind] || '➜'}</span><span class="t">${esc(stepTitle(n))}${spTag(n)}</span><span class="z">${esc(n.zone)}</span></div>`;
    }
    box.innerHTML = h || '<div class="it-line muted">Fim da rota.</div>';
    box.querySelectorAll('[data-i]').forEach((el) => el.addEventListener('click', () => cmd({ a: 'setIdx', i: parseInt(el.dataset.i, 10) })));
  }
  function renderSkips(s) {
    const act = R.acts[s.actIdx];
    const skipped = act.steps.filter((x) => !x.modes && !st.steps.find((v) => v.id === x.id));
    $('skipsTitle').textContent = `Skips neste ato (${skipped.length})`;
    $('skipsCard').classList.toggle('hidden', !skipped.length);
    $('skipsList').innerHTML = skipped.map((x) => `<li title="${esc((x.notes || []).join('\n'))}">${esc(x.zone)}: ${esc(x.title.replace(/^SKIP( no rush)?:\s*/i, ''))}${x.sp ? ' <span class="sp">+1</span>' : ''}${x.skipWhy ? ` <span class="why">— ${esc(x.skipWhy)}</span>` : ''}</li>`).join('');
  }

  // ---------- coluna do meio: o passo ----------
  function renderStep(s) {
    const away = transitArea(s);
    $('todoLabel').textContent = away ? `O que fazer ao chegar em ${areaName(s.area) || s.zone}` : 'O que fazer aqui';
    const dirEl = $('curDir');
    if (s.dir !== undefined) {
      dirEl.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5" fill="rgba(215,182,92,0.10)" stroke="rgba(215,182,92,0.55)" stroke-width="1.2"/><g transform="rotate(${s.dir} 20 20)"><path d="M20 6.5 L30 19.5 L23.6 19.5 L23.6 33 L16.4 33 L16.4 19.5 L10 19.5 Z" fill="#f1d58a"/></g></svg><span class="dirword">${DIR_WORD[s.dir] || ''}</span>`;
    } else dirEl.innerHTML = '';
    $('curTitle').innerHTML = `<span class="badge k-${s.kind}">${KIND_ICON[s.kind] || '➜'}</span> ${esc(stepTitle(s))}${spTag(s)}${idTag(s)}`;
    const ids = (s.quests || []).filter((q) => REWARDS[q]);
    $('curReward').innerHTML = ids.map((qid) => {
      const q = REWARDS[qid];
      const r = s.reward ? [s.reward] : (q.r || []);
      return `<div class="reward"><span class="rw-tag">Recompensa</span> ${esc(q.n)}: <b>${r.map(esc).join('</b> · <b>')}</b>${q.npc ? ` <span class="muted">(${esc(q.npc)})</span>` : ''}</div>`;
    }).join('');
    $('curNotes').innerHTML = (s.notes || []).map((n) => `<li>${esc(modeText(n, s.act))}</li>`).join('');
    let inline = '';
    for (let i = st.idx + 1; i < Math.min(st.steps.length, st.idx + 3); i++) {
      const n = st.steps[i];
      if (n.area !== s.area || n.kind === 'town') break;
      inline += `<div class="inline-step"><div><span class="badge k-${n.kind}">${KIND_ICON[n.kind] || '➜'}</span><span class="t">${esc(stepTitle(n))}${spTag(n)}${idTag(n)}</span></div>` +
        (n.notes && n.notes.length ? `<ul class="notes">${n.notes.map((x) => `<li>${esc(modeText(x, n.act))}</li>`).join('')}</ul>` : '') + '</div>';
    }
    $('curInline').innerHTML = inline;
    const run = zoneRun(s);
    const later = [];
    for (let j = run.i; j < st.steps.length && st.steps[j].act === s.act; j++) if (st.steps[j].area === s.area) later.push(st.steps[j]);
    $('zoneTodo').innerHTML = later.length ? `<b>Quando voltar aqui</b> (não agora):<ul>${later.map((x) => `<li><span class="badge k-${x.kind}">${KIND_ICON[x.kind] || '➜'}</span> ${esc(stepTitle(x))}${spTag(x)}${idTag(x)}</li>`).join('')}</ul>` : '';
    const g = GUIDES[cfg().buildGuide];
    const mine = g && g.steps ? [].concat(...Object.values(g.steps)).filter((x) => x.area === s.area) : [];
    $('guideHere').innerHTML = mine.length ? `<div class="bd-sec here"><b>Build aqui</b>${mine.map((x) => `<div class="gd-step on">${esc(x.t)}</div>`).join('')}</div>` : '';
  }

  // aba Zona: marcos da bússola, nota da zona, leitura de layout e links
  const TIPO_LABEL = { estatico: 'layout fixo', semi: 'layout semi-fixo', variantes: 'layouts variam' };
  function renderZona(s) {
    let away = transitArea(s);
    // a caminho: se a zona em que está não tem marcos nem leitura (cidade), mostra já o destino
    if (away && !(NAV[away] || []).length && !LAYOUTS[away]) away = null;
    const area = away || s.area;
    const ai = AREAS[area] || {};
    const marks = NAV[area] || [];
    const c = st.snap.compass || {};
    const idx = c.area === area ? Math.max(0, Math.min(c.idx || 0, marks.length)) : 0;
    const L = LAYOUTS[area];
    let h = `<div class="map-info"><b style="color:var(--gold2)">${esc(ai.n || s.zone)}</b>${!away && transitArea(s) ? '<span class="it-tag">ao chegar</span>' : ''}${ai.lv ? `<span class="it-tag">Lv ${ai.lv}</span>` : ''}${ai.n ? `<span class="it-tag">${ai.wp ? 'WP ✓' : 'sem WP'}</span>` : ''}` +
      (L && TIPO_LABEL[L.tipo] ? `<span class="it-tag">${esc(L.tipo === 'variantes' && L.variantes ? L.variantes + ' layouts' : TIPO_LABEL[L.tipo])}</span>` : '') + (ai.bench ? `<span class="it-tag">🔨 ${esc(ai.bench)}</span>` : '') + '</div>';
    if (NOTE[area]) h += `<div class="note">${esc(NOTE[area])}</div>`;
    if (L && L.regra) h += `<div class="note"><b>Leitura rápida:</b> ${esc(L.regra)}</div>`;
    if (L && L.skip) h += `<div class="it-line">⚡ ${esc(modeText(L.skip, s.act))}</div>`;
    if (L && L.nota) h += `<div class="it-line">💡 ${esc(L.nota)}</div>`;
    if (marks.length) {
      h += `<div class="bd-sec"><b>Marcos da bússola${idx >= marks.length ? ' · ✓ concluídos' : ''}</b><ol class="marks">` +
        marks.map((m, i) => `<li class="${i < idx ? 'done' : i === idx ? 'cur' : ''}"><span class="d" title="${esc(WORD[m.d] || '')}">${GLYPH[m.d] || '•'}</span><span>${esc(m.t)}<span class="w">${esc(WORD[m.d] || '')}</span>${m.o === 1 ? '<span class="tag">opcional</span>' : m.o === 2 ? '<span class="tag bonus">bônus rápido</span>' : ''}</span></li>`).join('') +
        `</ol><div class="it-line small muted">${esc(((c.hotkeys || {}).compassNext || 'F8'))} achei o marco · ${esc(((c.hotkeys || {}).compassPrev || 'F7'))} voltar</div></div>`;
    } else if (s.dir !== undefined) h += `<div class="it-line">Siga para <b>${DIR_ARROW[s.dir]} ${DIR_WORD[s.dir]}</b> no mapa (Tab).</div>`;
    if (L && (L.como || []).length) h += `<div class="bd-sec"><b>Como ler a zona</b><ol class="how">${L.como.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>`;
    if (L && (L.poi || []).length) h += `<div class="bd-sec"><b>Pontos de interesse</b><div class="poi">${L.poi.map((x) => `<span>${esc(x)}</span>`).join('')}</div></div>`;
    if (ai.n) {
      h += `<div class="links">${L && L.guia ? `<button class="small${st.snap.guideOpen ? ' on' : ''}" data-link="guide">📐 Layouts no overlay</button>` : ''}` +
        `<button class="small" data-link="wiki">📷 poe2wiki</button><button class="small" data-link="db">🗃 poe2db</button></div>`;
    }
    const body = $('zonaBody');
    body.innerHTML = h;
    body.querySelectorAll('[data-link]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.link === 'guide') cmd({ a: 'guide' });
      else if (b.dataset.link === 'wiki') window.overlay.openExternal('https://www.poe2wiki.net/wiki/' + encodeURIComponent(ai.n.replace(/ /g, '_')));
      else window.overlay.openExternal('https://poe2db.tw/us/' + encodeURIComponent(ai.n.replace(/ /g, '_')));
    }));
  }

  // aba Guia de build (data/guides.js)
  function guideWhen(x) {
    const p = [];
    if (x.area) p.push(shortName(areaName(x.area)));
    if (x.lvl) p.push('nível ' + x.lvl);
    if (x.se) p.push(x.se);
    return p.join(' · ');
  }
  function renderGuia(s) {
    const body = $('guiaBody');
    const g = GUIDES[cfg().buildGuide];
    if (!g) { body.innerHTML = `<div class="it-line muted">Escolha o guia de build em ⚙ no overlay (${Object.keys(GUIDES).length} disponível(is)).</div>`; return; }
    const act = Math.min(s.act, 5);
    const steps = (g.steps && g.steps[act]) || [];
    const lv = st.snap.playerLevel || 0;
    const isNow = (x) => x.area === s.area || (!x.area && x.lvl && lv >= x.lvl && lv < x.lvl + 3);
    const v = g.variants.find((x) => x.act === act) || g.variants[0];
    let h = `<div class="bd-head">${esc(g.name)} <span class="muted">${esc([g.cls, g.asc].filter(Boolean).join(' '))} · ${esc(g.author)} · ${esc(g.updated)}</span> <button class="link small" data-open="1">abrir o guia</button></div>`;
    if (g.warn) h += `<div class="it-line muted small">${esc(g.warn)}</div>`;
    h += `<div class="bd-sec"><b>O que fazer ${act === 5 ? 'nos Interlúdios' : 'no Ato ' + act}</b>`;
    h += steps.length ? steps.map((x) => { const w = guideWhen(x); return `<div class="gd-step${isNow(x) ? ' on' : ''}">${w ? `<span class="gd-when">${esc(w)}</span>` : ''}${esc(x.t)}</div>`; }).join('') : '<div class="it-line muted">Este guia não tem passos presos à rota neste ato.</div>';
    h += '</div>';
    if (g.play && g.play[act]) h += `<div class="bd-sec"><b>Como jogar</b><div class="it-line">${esc(g.play[act])}</div></div>`;
    if (v) {
      h += `<div class="bd-sec"><b>Gemas no fim ${act === 5 ? 'dos Interlúdios' : 'do ato'}</b>`;
      v.gems.forEach((x) => { h += `<div class="gd-skill"><b>${esc(x.n)}${x.lv ? ' ' + x.lv : ''}</b>${x.set ? `<span class="gd-when">conjunto ${x.set}</span>` : ''}${x.sup.map((n) => `<span class="gem">${esc(n)}</span>`).join(' ')}</div>`; });
      const rq = v.req || {};
      if (rq.str || rq.dex || rq.int) h += `<div class="it-line muted small">Atributos para os suportes: Str ${rq.str || 0} · Dex ${rq.dex || 0} · Int ${rq.int || 0}</div>`;
      h += '</div>';
      const t = v.tree || {};
      if ((t.ord || []).length) {
        h += `<div class="bd-sec"><b>Árvore: ${t.pts} pontos no fim</b><div class="it-line">${t.ord.map(esc).join(' → ')}</div>`;
        if ((t.asc || []).length) h += `<div class="it-line">Ascendência: ${t.asc.map(esc).join(' → ')}</div>`;
        h += '</div>';
      }
      if ((v.gear || []).length || v.regex) {
        h += `<div class="bd-sec"><b>Gear, por prioridade</b><div class="it-line">${(v.gear || []).map(esc).join(' › ')}</div>`;
        if (v.regex) h += `<div class="it-line"><button class="copy" data-copy="${esc(v.regex)}">📋 Copiar regex da loja</button><span class="regex">${esc(v.regex)}</span></div>`;
        h += '</div>';
      }
    }
    const pk = (g.picks || []).filter((p) => p.act === act);
    if (pk.length) h += `<div class="bd-sec"><b>Recompensas de escolha</b>${pk.map((p) => `<div class="it-line">★ ${esc(p.zone)}, ${esc(p.q)}: ${esc(p.pick)}</div>`).join('')}</div>`;
    body.innerHTML = h;
    const open = body.querySelector('[data-open]'); if (open) open.addEventListener('click', () => window.overlay.openExternal(g.url));
    wireCopy(body);
  }

  // aba Build (Finder): etapas da build por loadout, como na principal
  const questName = (qid) => (REWARDS[qid] || {}).n || null;
  const stageMarco = (x) => (x.marco || '').replace(/^A\d+\s+/, '');
  function stagesForStep(s) {
    const list = (st.snap.build && st.snap.build.stages) || [];
    const quests = (s.quests || []).map(questName).filter(Boolean).map((q) => q.toLowerCase());
    const here = list.find((x) => quests.includes(stageMarco(x).toLowerCase())) || null;
    const ref = st.snap.playerLevel || (AREAS[s.area] || {}).lv || s.lvl || 1;
    let now = null, next = null;
    for (const x of list) { if (x.level <= ref) now = x; else if (!next) next = x; }
    return { here, now: now || list[0] || null, next };
  }
  function mainGroup(stage) {
    if (stage.grupo_principal && stage.gems && stage.gems[stage.grupo_principal - 1]) return stage.gems[stage.grupo_principal - 1];
    let best = null, n = -1;
    (stage.gems || []).forEach((g) => { if (g.source) return; const c = (g.gems || []).filter((x) => x.liberada).length; if (c > n) { n = c; best = g; } });
    return best;
  }
  const gemChip = (g) => `<span class="gem${g.nova ? ' new' : ''}${g.liberada === false ? ' locked' : ''}" title="${esc(g.onde ? `${g.onde}${g.marco ? ' (' + g.marco + ')' : ''}` : '')}">${esc(g.name)}${g.liberada === false ? ' (L' + (g.libera || '?') + ')' : ''}</span>`;
  function pickupLine(pk) {
    const icon = pk.tipo === 'missao' ? '★' : pk.tipo === 'compra' ? '🛒' : '🎲';
    const where = pk.tipo === 'missao' ? `recompensa de ${pk.npc}` : pk.tipo === 'compra' ? `compra de ${pk.npc}` : 'só drop (sem quest nem loja para a classe)';
    return `<div class="it-line">${icon} <span class="gem${pk.aqui ? ' new' : ''}">${esc(pk.name)}</span> ${esc(where)}${pk.marco && !pk.aqui ? ` <span class="muted">(desde ${esc(pk.marco)})</span>` : ''}</div>`;
  }
  function stageRegex(stage, s) { return (stage.regex_por_ato && stage.regex_por_ato[String(s.act)]) || stage.regex_vendedor || ''; }
  function stageBlock(stage, label, here, s) {
    let h = `<div class="bd-sec${here ? ' here' : ''}"><b>${esc(label)}: ${esc(stage.titulo)}</b>`;
    const pk = stage.pegar || [];
    h += pk.length ? pk.map(pickupLine).join('') : '<div class="it-line muted">nada novo da build para pegar nesta etapa</div>';
    const g = mainGroup(stage);
    if (g) h += `<div class="it-line muted">Links:</div><div class="bd-chips">${g.gems.map(gemChip).join('')}</div>`;
    const gear = (stage.gear || []).filter((x) => x.nome);
    if (gear.length) h += `<div class="it-line muted">Gear: ${gear.map((x) => esc(`${x.slot}: ${x.nome}${x.degrau ? ' (degrau ' + x.degrau + ')' : ''}`)).join(' · ')}</div>`;
    (stage.avisos || []).slice(0, 3).forEach((a) => { h += `<div class="it-line">⚠ ${esc(a)}</div>`; });
    return h + '</div>';
  }
  function renderBuild(s) {
    const body = $('buildBody');
    const b = st.snap.build || {};
    const f = cfg().finder || {};
    if (!f.build) { body.innerHTML = '<div class="it-line muted">Escolha a build por etapas em ⚙ no overlay (precisa do PoE2 Synergy Finder aberto).</div>'; return; }
    if (b.loading && !b.stages) { body.innerHTML = '<div class="it-line muted">Perguntando ao Finder…</div>'; return; }
    if (b.error && !b.stages) { body.innerHTML = `<div class="it-line">⚠ ${esc(b.error)}</div>`; return; }
    if (!b.stages || !b.stages.length) { body.innerHTML = '<div class="it-line muted">Essa build não tem etapas (loadouts).</div>'; return; }
    const { here, now, next } = stagesForStep(s);
    let h = `<div class="bd-head">${esc(b.info ? (b.info.nome || '') : '')} <span class="muted">${esc(b.info ? [b.info.classe, b.info.ascendencia].filter(Boolean).join(' ') : '')}${b.error ? ' · ' + esc(b.error) : ''}</span></div>`;
    if (here) h += stageBlock(here, 'Nesta entrega', true, s);
    else if (now) h += stageBlock(now, st.snap.playerLevel ? `Sua etapa (Lv ${st.snap.playerLevel})` : 'Etapa desta zona', false, s);
    if (next && next !== here) {
      const pk = next.pegar || [];
      h += `<div class="bd-sec"><b>Próximo marco: ${esc(next.titulo)}</b>${pk.length ? pk.map(pickupLine).join('') : '<div class="it-line muted">só subir de nível</div>'}</div>`;
    }
    h += `<div class="bd-sec"><b>Todas as etapas (${b.stages.length})</b>${b.stages.map((x) => `<div class="it-line${x === (here || now) ? '' : ' muted'}">${x === (here || now) ? '▶ ' : ''}${esc(x.titulo)}${x.marco ? ` <span class="muted small">· ${esc(x.marco)}</span>` : ''}</div>`).join('')}</div>`;
    body.innerHTML = h;
  }

  // aba Consertar
  function fixRow(r) {
    const pct = Math.round((1 - r.distancia) * 100);
    return `<div class="fx-row fx-${r.estado === 'médio' ? 'medio' : r.estado}"><div class="fx-top"><span class="fx-chip">${esc(r.estado)}</span><b>${esc(r.nome)}</b><span class="spacer"></span><span class="fx-val">${esc(r.atual)} <span class="muted">de</span> ${esc(r.alvo)}</span></div>` +
      `<div class="fx-bar"><i style="width:${pct}%"></i></div>${(r.detalhe || []).map((d) => `<div class="fx-det">${esc(d)}</div>`).join('')}<div class="fx-how">${esc(r.como)}</div></div>`;
  }
  function renderFix() {
    const body = $('fixBody');
    const f = st.snap.fix || {};
    if (f.loading) { body.innerHTML = '<div class="it-line muted">Medindo o personagem e a etapa no PoB… (alguns segundos)</div>'; return; }
    if (f.error) { body.innerHTML = `<div class="it-line">⚠ ${esc(f.error)}</div><div class="it-line muted">Como tirar o snapshot: no PoB, build nova → Import/Export Build → Import from website → seu personagem → importe árvore e itens → salve com "Snapshot" no nome. Depois clique em ↻ aqui.</div>`; return; }
    const d = f.data;
    if (!d) { body.innerHTML = '<div class="it-line muted">Clique em ↻ para comparar o seu personagem com o plano.</div>'; return; }
    const age = d.snapshot ? (d.snapshot.minutos < 60 ? `há ${d.snapshot.minutos} min` : `há ${Math.round(d.snapshot.minutos / 60)} h`) : '';
    let h = `<div class="bd-head">${esc(d.snapshot ? d.snapshot.nome : 'snapshot')} <span class="muted">Lv ${d.nivel} · tirado ${age} · comparado com ${esc(d.etapa)}</span></div>`;
    if (d.snapshot && d.snapshot.minutos > 45) h += '<div class="it-line">⚠ Snapshot antigo: importe o personagem de novo no PoB e salve para atualizar.</div>';
    h += d.consertar.length ? d.consertar.map(fixRow).join('') : '<div class="it-line">Tudo no alvo da etapa.</div>';
    if (d.em_dia.length) h += `<div class="fx-ok"><b>Em dia:</b> ${d.em_dia.map((r) => esc(r.nome)).join(' · ')}</div>`;
    h += '<div class="it-line muted small">Alvo = a etapa do plano, medida no PoB nas mesmas condições. O mercenário não entra.</div>';
    body.innerHTML = h;
  }

  function renderTabs() {
    const tab = TABS.some(([id]) => id === st.tab) ? st.tab : 'zona';
    $('colC').dataset.tab = tab;
    $('tabs').innerHTML = TABS.map(([id, label]) => `<button class="${id === tab ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('');
    $('tabs').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      st.tab = b.dataset.tab;
      window.overlay.setConfig({ panel: { tab: st.tab } });
      renderTabs();
      if (st.tab === 'fix' && st.snap.fix && !st.snap.fix.data && !st.snap.fix.loading) cmd({ a: 'fix' });
    }));
  }

  // ---------- coluna da direita: o que preciso ----------
  function firstReachIndex(lv) {
    for (let i = 0; i < st.steps.length; i++) { const a = AREAS[st.steps[i].area]; if (a && !a.town && a.lv >= lv) return i; }
    return -1;
  }
  function renderItems(s) {
    const away = transitArea(s);
    const a = AREAS[away || s.area];
    let h = '';
    if (a && !a.town) {
      const lv = a.lv;
      h += `<div class="it-line"><b>${esc(a.n)}</b> · zona nível ${lv} · drops ilvl ${lv}</div>`;
      const best = ITEMS.summary.map((cat) => {
        const cands = ITEMS.thresholds.filter((t) => t.cat === cat && t.lv <= lv + 2);
        return cands.length ? `<span class="it-tag"><b>${esc(cat)}</b> ${esc(cands[cands.length - 1].t)}</span>` : '';
      }).join('');
      if (best) h += `<div class="it-tags">${best}</div>`;
      if (ITEMS.craft) h += `<div class="it-line muted small">🔨 ${esc(ITEMS.craft)}</div>`;
      const news = away ? [] : ITEMS.thresholds.filter((t) => firstReachIndex(t.lv) === st.steps.indexOf(s));
      if (news.length) h += `<div class="it-line"><span class="it-new">NOVO a partir daqui</span> ${news.map((t) => esc(t.cat + ': ' + t.t)).join(' · ')}</div>`;
      if (a.bench) h += `<div class="it-line">🔨 Banco de craft: <b>${esc(a.bench)}</b></div>`;
      (ITEMS.zoneNotes[away || s.area] || []).forEach((n) => { h += `<div class="it-line">💡 ${esc(n)}</div>`; });
    } else if (a) h += `<div class="it-line muted">Cidade: nada cai aqui. Veja as recompensas das quests e a regex da loja.</div>`;
    $('itemsBody').innerHTML = h || '<div class="it-line muted">Nada de especial aqui.</div>';
  }
  function renderQuests(s) {
    const quests = (s.quests || []).filter((q) => REWARDS[q]);
    // também as próximas entregas do ato, para saber o que vem
    const soon = [];
    for (let i = st.idx + 1; i < st.steps.length && soon.length < 3; i++) { const x = st.steps[i]; if (x.act !== s.act) break; (x.quests || []).forEach((q) => { if (REWARDS[q] && !quests.includes(q) && !soon.some((y) => y.q === q)) soon.push({ q, step: x }); }); }
    let h = quests.map((qid) => { const q = REWARDS[qid]; return `<div class="it-quest"><b>${esc(q.n)}</b>${q.npc ? ` <span class="muted">· ${esc(q.npc)}</span>` : ''}${(q.r || []).map((r) => `<div class="it-line">★ ${esc(r)}</div>`).join('')}${q.nota ? `<div class="it-line muted">${esc(q.nota)}</div>` : ''}</div>`; }).join('');
    if (soon.length) h += `<div class="it-line muted small" style="margin-top:8px">A seguir neste ato:</div>` + soon.map(({ q, step }) => { const x = REWARDS[q]; return `<div class="it-line">★ <b>${esc(x.n)}</b> <span class="muted">(${esc(step.zone)})</span>: ${(x.r || []).map(esc).join(' · ')}</div>`; }).join('');
    $('questCard').classList.toggle('hidden', !h);
    $('questBody').innerHTML = h;
  }
  function actLevelRange(act) {
    const lv = st.all.filter((x) => x.act === act).map((x) => (AREAS[x.area] || {}).lv).filter((v) => v);
    return lv.length ? { start: Math.min(...lv), end: Math.max(...lv) } : null;
  }
  function renderRegex(s) {
    const body = $('regexBody');
    let h = '';
    // 1) a etapa da build do Finder (loadouts): regex da loja deste ato e de afixos
    const b = st.snap.build || {};
    if (b.stages && b.stages.length) {
      const { here, now } = stagesForStep(s);
      const stg = here || now;
      if (stg) {
        const rx = stageRegex(stg, s);
        if (rx) h += `<div class="rx-act cur"><div class="rx-head"><b>${esc(stg.titulo)}</b><span class="rx-lv">loja do ato ${s.act}</span><span class="spacer"></span><button class="copy" data-copy="${esc(rx)}">📋 Copiar</button></div><span class="regex">${esc(rx)}</span><div class="rx-gems">ligações desta etapa e da próxima, botas com movimento, arma, escudo, joalheria e as gems a comprar</div></div>`;
        if (stg.regex_afixos) h += `<div class="rx-act"><div class="rx-head"><b>Afixos do plano</b><span class="rx-lv">caçar upgrade</span><span class="spacer"></span><button class="copy" data-copy="${esc(stg.regex_afixos)}">📋 Copiar</button></div><span class="regex">${esc(stg.regex_afixos)}</span></div>`;
      }
    }
    // 2) build por etapas lida da pasta (etapas.md): a etapa que cabe no ato
    const rxb = ((st.snap.rx || {}).list || []).find((x) => x.path === cfg().regexBuild);
    if (rxb) {
      const r = actLevelRange(s.act);
      const fit = r ? rxb.etapas.filter((e) => e.level <= r.end) : [];
      const e = fit.length ? fit[fit.length - 1] : rxb.etapas[0];
      if (e) {
        const gems = (e.gems || []).map((g) => esc(g.replace(/~~/g, ''))).join(' · ');
        h += `<div class="rx-act"><div class="rx-head"><b>${esc(rxb.nome)}</b><span class="rx-lv">etapa L${e.level}${e.respec ? ' respec' : ''}${r ? ` · zonas ${r.start}-${r.end}` : ''}</span><span class="spacer"></span>${e.regex ? `<button class="copy" data-copy="${esc(e.regex)}">📋 Copiar</button>` : '<span class="rx-lv">sem gear planejada</span>'}</div>${e.regex ? `<span class="regex">${esc(e.regex)}</span>` : ''}${gems ? `<div class="rx-gems">${gems}</div>` : ''}</div>`;
      }
    }
    // 3) o guia de build (Mobalytics) desta variante
    const g = GUIDES[cfg().buildGuide];
    const v = g && (g.variants.find((x) => x.act === Math.min(s.act, 5)) || g.variants[0]);
    if (v && v.regex) h += `<div class="rx-act"><div class="rx-head"><b>${esc(g.name)}</b><span class="rx-lv">guia, ${esc(v.title || 'variante')}</span><span class="spacer"></span><button class="copy" data-copy="${esc(v.regex)}">📋 Copiar</button></div><span class="regex">${esc(v.regex)}</span></div>`;
    if (!h) h = '<div class="it-line muted">Nenhuma build escolhida. Em ⚙ no overlay: build do Finder, build por etapas (Regex) ou guia de build.</div>';
    body.innerHTML = h;
    wireCopy(body);
  }
  function renderNpc(s) {
    const away = transitArea(s);
    const town = [AREAS[away || s.area], AREAS[s.area]].find((x) => x && x.town);
    const act = town ? town.act : s.act;
    const n = (TIPS.npcs || {})[act] || {};
    const who = [n.gamble && `gamble: <b>${esc(n.gamble)}</b>`, n.martial && `marcial: <b>${esc(n.martial)}</b>`, n.caster && `caster: <b>${esc(n.caster)}</b>`, n.extra && esc(n.extra)].filter(Boolean).join(' · ');
    $('npcTitle').textContent = town ? `Atalhos nos NPCs · ${town.n}` : `NPCs do ${act === 6 ? 'Interlúdio' : 'Ato ' + act}`;
    let h = who ? `<div class="it-line">${who}</div>` : '';
    if (town && TIPS.keys) h += `<div class="it-keys">${TIPS.keys.map((x) => `<div class="it-line"><span class="k">${esc(x.k)}</span>${esc(x.t)}</div>`).join('')}</div>`;
    else if (TIPS.keys) h += '<div class="it-line muted small">Os atalhos de clique aparecem quando você estiver na cidade.</div>';
    $('npcCard').classList.toggle('hidden', !h);
    $('npcBody').innerHTML = h;
  }
  let setupOpen = null;   // null = automático (aberto enquanto falta algo e a rota está no começo)
  function renderSetup(s) {
    const list = TIPS.setup || [];
    if (!list.length) { $('setupCard').classList.add('hidden'); return; }
    const done = cfg().setupDone || {};
    const left = list.filter((_, i) => !done[i]).length;
    $('setupTitle').textContent = left ? `Antes de começar · ${left} de ${list.length} por fazer` : 'Antes de começar · tudo feito';
    const open = setupOpen !== null ? setupOpen : (left > 0 && st.idx < 3);
    $('setupToggle').textContent = open ? 'esconder' : 'mostrar';
    $('setupBody').classList.toggle('hidden', !open);
    $('setupBody').innerHTML = list.map((x, i) => `<label class="${done[i] ? 'done' : ''}"><input type="checkbox" data-i="${i}"${done[i] ? ' checked' : ''}><span>${esc(x.t)}${x.why ? `<small>${esc(x.why)}</small>` : ''}</span></label>`).join('');
    $('setupBody').querySelectorAll('input').forEach((cb) => cb.addEventListener('change', () => {
      const d = { ...(cfg().setupDone || {}) }; if (cb.checked) d[cb.dataset.i] = true; else delete d[cb.dataset.i];
      if (st.snap && st.snap.cfg) st.snap.cfg.setupDone = d;
      window.overlay.setConfig({ setupDone: d });
      renderSetup(s);
    }));
  }

  // ---------- comuns ----------
  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4000);
  }
  function wireCopy(root) {
    root.querySelectorAll('button[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      await window.overlay.copyText(b.dataset.copy);
      showToast('Regex copiada: cole na busca da loja (Ctrl+F no vendor)');
    }));
  }
  function applyVisuals() {
    const p = cfg().panel || {};
    document.documentElement.style.fontSize = `${Math.round(15 * (p.fontScale || 1))}px`;
  }

  function render() {
    if (!st.snap) return;
    rebuild();
    const s = cur();
    if (!s) return;
    st.tab = (cfg().panel || {}).tab || st.tab;
    applyVisuals();
    renderTop(s); renderStrip(s);
    renderHere(s); renderActMap(s); renderNext(s); renderSkips(s);
    renderStep(s); renderTabs(); renderZona(s); renderGuia(s); renderBuild(s); renderFix();
    renderItems(s); renderQuests(s); renderRegex(s); renderNpc(s); renderSetup(s);
  }

  function wire() {
    $('btnPrev').addEventListener('click', () => cmd({ a: 'prev' }));
    $('btnNext').addEventListener('click', () => cmd({ a: 'next' }));
    $('btnClose').addEventListener('click', () => window.overlay.panelToggle(false));
    $('btnMax').addEventListener('click', () => window.overlay.panelMaximize());
    $('btnMin').addEventListener('click', () => window.overlay.panelMinimize());
    const font = (d) => { const p = cfg().panel || {}; const v = Math.max(0.7, Math.min(1.6, Math.round(((p.fontScale || 1) + d) * 20) / 20)); if (st.snap) st.snap.cfg.panel = { ...p, fontScale: v }; applyVisuals(); window.overlay.setConfig({ panel: { fontScale: v } }); };
    $('btnFontDown').addEventListener('click', () => font(-0.05));
    $('btnFontUp').addEventListener('click', () => font(0.05));
    $('buildRefresh').addEventListener('click', () => { cmd({ a: 'stages' }); showToast('Recarregando as etapas do Finder…'); });
    $('fixRefresh').addEventListener('click', () => cmd({ a: 'fix' }));
    $('regexRefresh').addEventListener('click', () => { cmd({ a: 'regex' }); cmd({ a: 'stages' }); showToast('Procurando builds…'); });
    $('setupToggle').addEventListener('click', () => { setupOpen = $('setupBody').classList.contains('hidden'); renderSetup(cur()); });
    $('tipsToggle').addEventListener('click', () => { const ul = $('tipsList'); ul.classList.toggle('hidden'); $('tipsToggle').textContent = ul.classList.contains('hidden') ? 'mostrar' : 'esconder'; });
    $('tipsList').innerHTML = (R.tips || []).map((t) => `<li>${esc(t)}</li>`).join('');
    document.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' && e.altKey) cmd({ a: 'next' });
      else if (e.key === 'ArrowLeft' && e.altKey) cmd({ a: 'prev' });
    });
    window.overlay.onLog((ev) => {
      if (ev.type !== 'status') return;
      $('statusDot').className = 'dot ' + (ev.ok ? 'on' : 'off');
      $('statusText').textContent = ev.ok ? 'Client.txt OK' : ev.msg;
    });
    window.overlay.onPanelState((snap) => {
      st.snap = snap;
      st.visited = new Set(snap.visited || []);
      render();
      tick();
    });
    setInterval(tick, 1000);
    window.overlay.panelReady();
  }
  wire();
})();
