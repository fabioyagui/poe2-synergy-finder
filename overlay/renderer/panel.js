/* PoE2 Rush Overlay: painel do 2º monitor (v3, 2026-12-05).
 *
 * Uma janela de tela cheia, três colunas e a regex da loja embaixo (perto da tela do jogo):
 *   esquerda  ZONA (dourado) onde estou e a saída; AGORA (claro) a fila da zona, um item grande de cada vez (F8 marca
 *             feito); BÚSSOLA (azul) a regra do layout; depois/skips dobrados
 *   centro    PERSONAGEM (marfim): a ficha do personagem como o jogo mostra: nome, classe, nível, liga; vida, escudo,
 *             mana, spirit, armadura, evasão, bloqueio, atributos contra o exigido, resistências; o inventário no layout
 *             do jogo com o ícone oficial de cada item (slot vazio em vermelho); as gems com os supports encaixados.
 *             Itens e gems vêm do JSON da GGG; os números, do PoB 2 headless (Finder: /api/pob/ficha, src/lab/ficha.py).
 *   direita   URGENTE (vermelho) as duas linhas do Consertar mais longe do alvo; GEARING (verde) o que procurar e a
 *             próxima recompensa; REFERÊNCIA (cinza, dobrada) mapa do ato, zona, guia, Build, Consertar completo, NPCs
 *   embaixo   REGEX da loja em quatro modos: genérico, cidade (ilvl da zona), nível (do personagem), build (Finder)
 * Não lê o Client.txt nem guarda progresso: a janela principal (app.js) manda um retrato do estado a cada render
 * (`panel:state`: passo atual, zona real, nível, visitadas, config, builds do Finder, ficha, bússola) e este arquivo só
 * desenha. Cliques que mudam o estado voltam como `panel:cmd` (passo, ficha: app.js; marco da bússola: main.js).
 * A lógica de rota (passos visíveis, saída, itens) é copiada de app.js de propósito: as duas janelas têm layouts
 * diferentes e a principal continua funcionando sem esta. */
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
  const WORD = { N: 'fica ao norte (cima)', NE: 'nordeste (cima-direita)', E: 'leste (direita)', SE: 'sudeste (baixo-direita)', S: 'sul (baixo)', SW: 'sudoeste (baixo-esquerda)', W: 'oeste (esquerda)', NW: 'noroeste (cima-esquerda)', OPP: 'lado oposto à entrada', FWD: 'siga em frente', WALL: 'cole na parede', LR: 'esquerda ou direita', LOOP: 'pela borda', FIND: 'procure', HERE: 'interaja aqui', WP: 'waypoint', BOSS: 'chefe' };
  const CARDINAL = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  const TABS = [['zona', 'Zona'], ['guia', 'Guia de build'], ['build', 'Build (Finder)'], ['fix', 'Consertar']];
  const shortName = (n) => String(n || '').replace(/^The /, '');
  const areaName = (id) => (AREAS[id] || {}).n || id || '';
  const clamp = (v, n) => Math.max(0, Math.min(v || 0, n));

  const st = { snap: null, all: [], steps: [], idx: 0, visited: new Set(), tab: 'zona', skipsOpen: false, tipsOpen: false, nextOpen: false, mapOpen: false, selItem: null, weaponSet: 1 };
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
  const noDot = (t) => String(t || '').replace(/\.$/, '');
  const spTag = (x) => x.sp ? ' <span class="sp">+PONTO</span>' : '';
  const badge = (x) => `<span class="badge k-${x.kind}">${KIND_ICON[x.kind] || '➜'}</span>`;
  // ---------- gear da build (gear-lib.js): kit lido do gear do guia, da etapa do Finder ou da classe ----------
  const GL = window.GearLib || null;
  function gearKit(s) {
    if (!GL || !s) return null;
    const g = GUIDES[cfg().buildGuide];
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, s.act)) || g.variants[0]);
    const { here, now } = stagesForStep(s);
    const stg = here || now;
    return GL.kit({ guideGear: v && v.gear, stageGear: stg && stg.gear, cls: st.snap.cls });
  }
  // frascos e charms que a build pede (guia da variante, etapa do Finder) e o tipo da build (flask-lib.js)
  function flaskKit(s, k) {
    if (!window.FlaskLib || !s) return null;
    const g = GUIDES[cfg().buildGuide];
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, s.act)) || g.variants[0]);
    const { here, now } = stagesForStep(s);
    const stg = here || now;
    return window.FlaskLib.kit({ guideFlasks: v && v.flasks, stageGear: stg && stg.gear, kind: k && k.kind });
  }
  // selo ⚔ GEAR no passo: troca de base com salto para a build, ou drop garantido do tipo dela (items-notes.js)
  const gearTag = (x) => { const k = gearKit(cur()); return k && GL.stepHasGear(k, st.steps, st.steps.indexOf(x)) ? ' <span class="sp gear" title="Troca de gear ou drop garantido para esta build nesta zona">⚔ GEAR</span>' : ''; };
  // a zona inteira (lista de marcos do nav.js): algum passo da rota nesta zona tem gear para a build
  const zoneGearTag = (area) => { const k = gearKit(cur()); return k && st.steps.some((x, i) => x.area === area && GL.stepHasGear(k, st.steps, i)) ? ' <span class="sp gear" title="Troca de gear ou drop garantido para esta build nesta zona: veja Preparar → Gearing">⚔ GEAR</span>' : ''; };
  function transitArea(s) { const a = st.snap.lastArea; return a && a !== s.area && AREAS[a] ? a : null; }
  function travel(from, to, hint) {
    const A = AREAS[to] || {}, conns = ((AREAS[from] || {}).c || []);
    if (conns.includes(to)) return { how: 'a pé', near: true };
    if (TOWNS.has(to)) return { how: 'portal ou logout para a cidade' };
    if (A.wp) return { how: 'waypoint (logout ou portal, depois WP)' };
    const hops = (A.c || []).filter((id) => AREAS[id] && AREAS[id].wp && !TOWNS.has(id));
    const text = String(hint || '').toLowerCase();
    const hop = hops.find((id) => text.includes(shortName(AREAS[id].n).toLowerCase())) || hops.find((id) => st.visited.has(id)) || hops[0];
    if (hop) return { how: `WP <b>${esc(shortName(AREAS[hop].n))}</b>, depois a pé`, html: true };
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

  // ---------- ZONA: onde estou, próxima saída, outras saídas ----------
  // A direção da saída: o passo da rota com `dir`, senão o último marco da bússola com ponto cardeal.
  function exitDir(area, run) {
    const withDir = run.now.filter((x) => x.dir !== undefined).pop();
    if (withDir) return withDir.dir;
    const marks = NAV[area] || [];
    for (let i = marks.length - 1; i >= 0; i--) if (CARDINAL[marks[i].d] !== undefined && /sa[ií]/i.test(marks[i].t)) return CARDINAL[marks[i].d];
    return undefined;
  }
  function renderHere(s) {
    const run = zoneRun(s);
    const away = transitArea(s);
    const exit = away ? s : run.exit;
    const from = away || s.area;
    const area = AREAS[s.area] || {};
    const here = AREAS[from] || {};
    $('hereZone').textContent = here.n || s.zone;
    const meta = [];
    if (here.act) meta.push(here.act === 10 ? 'Fim de jogo' : 'Ato ' + here.act);
    if (here.lv) meta.push(`nível ${here.lv}`);
    if (s.lvl && !away) meta.push(`alvo do rush: nível ${s.lvl}`);
    if (here.n && !TOWNS.has(from)) meta.push(here.wp ? 'tem waypoint' : 'sem waypoint');
    if (away) meta.push(`<span class="back">a caminho de ${esc(area.n || s.zone)} (passo ${esc(s.id)})</span>`);
    $('hereMeta').innerHTML = meta.join(' · ');

    const nx = $('nextExit');
    if (!exit) nx.innerHTML = '<div class="kicker sub-k">Próxima saída</div><div class="exit">Fim da rota</div>';
    else {
      const exitName = areaName(exit.area) || exit.zone;
      const prev = st.steps[st.idx - 1];
      const hint = (away ? (prev ? [prev] : []) : run.now).map((x) => x.title + ' ' + (x.notes || []).join(' ')).join(' ');
      const tr = travel(from, exit.area, hint);
      const how = tr.html ? tr.how : esc(tr.how);
      const d = tr.near && !away ? exitDir(from, run) : undefined;
      nx.innerHTML = '<div class="kicker sub-k">Próxima saída</div>' +
        `<div class="exit">➜ ${esc(shortName(exitName))}${exit.act !== s.act ? ` <span class="nx-act">${esc(exit.actName)}</span>` : ''}${spTag(exit)}` +
        `<small>${how}${d !== undefined ? ` · <b>${DIR_ARROW[d]} ${DIR_WORD[d]}</b>` : ''}</small></div>`;
    }

    // outras saídas da zona em que o jogador está, numa linha: cidade, as que a rota usa depois, já passadas, skips
    const conns = (here.c || []).filter((id) => AREAS[id] && !(exit && id === exit.area));
    const before = new Set(st.steps.slice(0, st.idx).filter((x) => x.act === s.act).map((x) => x.area));
    const ahead = new Set(st.steps.slice(run.i).filter((x) => x.act === s.act).map((x) => x.area));
    const rows = conns.map((id) => {
      const A = AREAS[id];
      if (TOWNS.has(id)) return `⌂ ${esc(shortName(A.n))} (cidade)`;
      if (ahead.has(id)) return `↩ ${esc(shortName(A.n))} (a rota vai lá depois)`;
      if (before.has(id) || st.visited.has(id) || (A.act && A.act < s.act)) return `<s>${esc(shortName(A.n))}</s> (${A.act && A.act < s.act ? 'ato anterior' : 'já passou'})`;
      const hid = st.all.find((x) => x.act === s.act && x.area === id && !x.modes && !st.steps.includes(x));
      return `<s>${esc(shortName(A.n))}</s> (${hid && hid.sp ? '+1 ponto, ' : ''}skip)`;
    });
    const exOpen = !!($('exits').querySelector('details') || {}).open;
    $('exits').innerHTML = rows.length ? `<details${exOpen ? ' open' : ''}><summary>Outras saídas da zona (${rows.length})</summary><span>${rows.join(' · ')}</span></details>` : '';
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

  // ---------- REFERÊNCIA: depois (3 passos) e skips do ato ----------
  function renderNext(s) {
    const box = $('nextList');
    const actSteps = st.steps.filter((x) => x.act === s.act);
    const left = actSteps.length - actSteps.indexOf(s) - 1;
    $('nextTag').textContent = `depois · ${Math.max(0, left)} de ${actSteps.length} no ato`;
    let start = st.idx + 1, h = '';
    while (start < st.steps.length && start < st.idx + 3 && st.steps[start].area === s.area && st.steps[start].kind !== 'town') start++;
    for (let i = start; i < Math.min(st.steps.length, start + 3); i++) {
      const n = st.steps[i];
      h += `<div class="ref-row click" data-i="${i}" title="${esc((n.notes || []).join('\n'))}"><span>${badge(n)}${esc(shortName(n.zone))}: ${esc(noDot(stepTitle(n)))}${spTag(n)}${gearTag(n)}</span>${n.act !== s.act ? `<span class="z">${esc(n.actName)}</span>` : ''}</div>`;
    }
    box.innerHTML = h || '<div class="line muted">Fim da rota.</div>';
    box.querySelectorAll('[data-i]').forEach((el) => el.addEventListener('click', () => cmd({ a: 'setIdx', i: parseInt(el.dataset.i, 10) })));
  }
  function renderSkips(s) {
    const act = R.acts[s.actIdx];
    const skipped = act.steps.filter((x) => !x.modes && !st.steps.find((v) => v.id === x.id));
    $('skipsFold').classList.toggle('hidden', !skipped.length);
    $('skipsTitle').textContent = `Skips neste ato: ${skipped.length}`;
    $('skipsToggle').textContent = st.skipsOpen ? 'esconder ▾' : 'mostrar ▸';
    $('skipsList').classList.toggle('hidden', !st.skipsOpen || !skipped.length);
    $('skipsList').innerHTML = skipped.map((x) => `<li title="${esc((x.notes || []).join('\n'))}">${esc(shortName(x.zone))}: ${esc(noDot(x.title.replace(/^SKIP( no rush)?:\s*/i, '')))}${x.sp ? ' <span class="sp">+1</span>' : ''}${x.skipWhy ? ` <span class="why">— ${esc(x.skipWhy)}</span>` : ''}</li>`).join('');
  }

  // ---------- AGORA: a fila da zona ----------
  // Fila = marcos da bússola da zona em que o jogador está (data/nav.js), com o marco atual vindo da bússola
  // (main.js: F8 avança, F7 volta, a zona do Client.txt troca a fila). Zona sem marcos (cidades, zonas sem nav):
  // os passos da rota nesta zona, com o passo atual em grande. A última linha é sempre o passo seguinte da rota.
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const STOP = new Set(['para', 'pegue', 'mate', 'fica', 'lado', 'zona', 'entre', 'abra', 'pelo', 'pela', 'como', 'onde', 'mapa', 'alto', 'vida', 'cheia', 'antes', 'depois', 'nada', 'caminho', 'mais', 'longe', 'possivel', 'perto', 'junto', 'volte', 'siga', 'fazer', 'esta', 'isso', 'aqui', 'direito', 'esquerda', 'direita', 'norte', 'oeste', 'leste', 'centro', 'entrada', 'saida', 'saia', 'checkpoint', 'quando', 'nivel', 'depois', 'portal', 'oposto', 'fundo', 'ate', 'tudo', 'toda', 'todo']);
  const tokens = (t) => new Set(norm(t).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w)));
  // Que passo da rota fala do mesmo marco: nome do chefe no texto do marco, ou duas palavras em comum com o título.
  function matchStep(mark, area) {
    const mt = norm(mark.t), mtok = tokens(mark.t);
    let best = null, score = 0;
    st.all.filter((x) => x.area === area).forEach((x) => {
      let sc = 0;
      if (x.boss) { const b = norm(x.boss).split(/[,:]/)[0].split(' ').filter((w) => w.length >= 4 && w !== 'the'); if (b.some((w) => mt.includes(w))) sc += 3; }
      tokens(x.title).forEach((w) => { if (mtok.has(w)) sc++; });
      if (sc > score) { score = sc; best = x; }
    });
    return score >= 2 ? best : null;
  }
  function splitMark(t) {
    const i = t.indexOf(':');
    return i > 0 ? [t.slice(0, i).trim(), t.slice(i + 1).trim()] : [t, ''];
  }
  function queueFor(s) {
    const away = transitArea(s);
    const real = away || s.area;
    const run = zoneRun(s);
    const marks = NAV[real] || [];
    const c = st.snap.compass || {};
    if (marks.length) return { kind: 'marks', area: real, marks, idx: c.area === real ? clamp(c.idx, marks.length) : 0, after: away ? s : run.exit, away };
    return { kind: 'steps', area: real, steps: away ? [s] : run.now, after: away ? null : run.exit, away };
  }
  const keyOf = (k, fb) => esc(((st.snap.compass || {}).hotkeys || {})[k] || fb);
  function renderNow(s) {
    const q = queueFor(s);
    const zone = shortName(areaName(q.area) || s.zone);
    const rows = [];
    let big = '', sub = [], tag = '', keys = '';
    if (q.kind === 'marks') {
      const n = q.marks.length, i = q.idx;
      q.marks.forEach((m, k) => {
        const cls = k < i ? 'done' : k === i ? 'cur' : '';
        rows.push(`<div class="q ${cls}" data-mark="${k}"><span class="n">${k < i ? '✓' : k + 1}</span><span class="d" title="${esc(WORD[m.d] || '')}">${GLYPH[m.d] || '•'}</span><span>${esc(noDot(m.t))}${m.o === 1 ? '<span class="tag">opcional</span>' : m.o === 2 ? '<span class="tag bonus">bônus rápido</span>' : ''}</span></div>`);
      });
      if (i < n) {
        const m = q.marks[i], [head, rest] = splitMark(m.t);
        const step = matchStep(m, q.area);
        tag = `${i + 1} de ${n} em ${zone}`;
        big = `${esc(head)}${step ? ` <span class="id">${esc(step.id)}</span>` : ''}`;
        const dw = m.d && WORD[m.d] ? WORD[m.d] : '';
        if (dw) sub.push(`<b>${GLYPH[m.d] || ''} ${esc(dw)}</b>`);
        if (rest && !(dw && (norm(dw).includes(norm(rest)) || norm(rest).includes(norm(dw).replace(/\s*\(.*\)$/, ''))))) sub.push(esc(rest));
        if (step) (step.notes || []).slice(0, 2).forEach((x) => sub.push(esc(noDot(modeText(x, step.act)))));
        if (m.o === 1) sub.push('<span class="tag">opcional: pule se estiver atrasado</span>');
        if (m.o === 2) sub.push('<span class="tag">bônus rápido</span>');
      } else {
        tag = `${zone} concluída`;
        big = q.after ? `✓ ${esc(zone)} feita · ${esc(shortName(q.after.zone))}` : `✓ ${esc(zone)} feita`;
        if (q.after) sub.push(`${badge(q.after)}${esc(noDot(stepTitle(q.after)))}`);
        else sub.push('Fim da rota.');
      }
      keys = `<kbd>${keyOf('compassNext', 'F8')}</kbd> feito, próximo &nbsp; <kbd>${keyOf('compassPrev', 'F7')}</kbd> voltar &nbsp; <kbd>${esc(((cfg().hotkeys || {}).next || 'Ctrl+Alt+Right').replace('Right', '→'))}</kbd> pular o passo da rota &nbsp;·&nbsp; a fila vira sozinha quando você muda de zona`;
    } else {
      const list = q.steps.length ? q.steps : [s];
      const curStep = list.includes(s) ? s : list[0];
      list.forEach((x, k) => {
        const i = st.steps.indexOf(x);
        rows.push(`<div class="q ${x === curStep ? 'cur' : (i >= 0 && i < st.idx ? 'done' : '')}" data-i="${i}"><span class="n">${k + 1}</span>${badge(x)}<span>${esc(noDot(stepTitle(x)))}${spTag(x)}${gearTag(x)}</span></div>`);
      });
      tag = q.away ? `ao chegar em ${esc(shortName(curStep.zone))} · passo ${esc(curStep.id)}` : (list.length > 1 ? `${list.indexOf(curStep) + 1} de ${list.length} em ${zone}` : `passo ${esc(curStep.id)} · ${zone}`);
      big = `${badge(curStep)}${esc(noDot(stepTitle(curStep)))}${spTag(curStep)}${gearTag(curStep)} <span class="id">${esc(curStep.id)}</span>`;
      if (curStep.dir !== undefined) sub.push(`<b>${DIR_ARROW[curStep.dir]} ${DIR_WORD[curStep.dir]}</b>`);
      (curStep.notes || []).slice(0, 3).forEach((x) => sub.push(esc(noDot(modeText(x, curStep.act)))));
      keys = `<kbd>${esc(((cfg().hotkeys || {}).next || 'Ctrl+Alt+Right').replace('Right', '→'))}</kbd> próximo passo &nbsp; <kbd>${esc(((cfg().hotkeys || {}).prev || 'Ctrl+Alt+Left').replace('Left', '←'))}</kbd> voltar`;
    }
    if (q.after && !(q.kind === 'marks' && q.idx >= q.marks.length)) {
      const i = st.steps.indexOf(q.after);
      rows.push(`<div class="q after" data-i="${i}"><span class="n">➜</span><span>depois, ${esc(shortName(q.after.zone))}: ${esc(noDot(stepTitle(q.after)))}</span></div>`);
    }
    $('nowTag').innerHTML = esc(tag) + (q.kind === 'marks' ? zoneGearTag(q.area) : '');
    $('nowBig').innerHTML = big;
    $('nowSub').innerHTML = sub.join(' · ');
    const box = $('queue');
    box.innerHTML = rows.join('');
    box.querySelectorAll('[data-mark]').forEach((el) => el.addEventListener('click', () => cmd({ a: 'compassSet', i: parseInt(el.dataset.mark, 10) })));
    box.querySelectorAll('[data-i]').forEach((el) => el.addEventListener('click', () => { const i = parseInt(el.dataset.i, 10); if (i >= 0) cmd({ a: 'setIdx', i }); }));
    $('nowKeys').innerHTML = keys;
    const g = GUIDES[cfg().buildGuide];
    const mine = g && g.steps ? [].concat(...Object.values(g.steps)).filter((x) => x.area === s.area) : [];
    $('guideHere').innerHTML = mine.length ? `<div class="bd-sec here"><b>Build aqui</b>${mine.map((x) => `<div class="gd-step on">${esc(x.t)}</div>`).join('')}</div>` : '';
  }

  // ---------- BÚSSOLA: a regra do layout ----------
  function zoneOf(s) {
    let away = transitArea(s);
    // a caminho: se a zona em que está não tem marcos nem leitura (cidade), mostra já o destino
    if (away && !(NAV[away] || []).length && !LAYOUTS[away] && !NOTE[away]) away = null;
    return away || s.area;
  }
  function layoutNote(area) {
    for (const x of st.all) if (x.area === area) for (const n of (x.notes || [])) if (/layout/i.test(n)) return noDot(n);
    return '';
  }
  function renderBuss(s) {
    const area = zoneOf(s);
    const ai = AREAS[area] || {};
    const L = LAYOUTS[area];
    let h = '';
    if (NOTE[area]) h += `<div class="rule">${esc(NOTE[area])}</div>`;
    if (L && L.regra) h += `<div class="rule">${esc(L.regra)}</div>`;
    if (!h) {
      const d = (zoneRun(s).now.filter((x) => x.dir !== undefined).pop() || {}).dir;
      h += d !== undefined ? `<div class="rule">Siga para <b>${DIR_ARROW[d]} ${DIR_WORD[d]}</b> no mapa (Tab).</div>` : `<div class="rule muted">Sem regra de layout anotada para ${esc(shortName(ai.n || s.zone))}${TOWNS.has(area) ? ': cidade' : ''}.</div>`;
    }
    if (L && L.skip) h += `<div class="line">⚡ ${esc(modeText(L.skip, s.act))}</div>`;
    const left = (L && L.nota) || layoutNote(area);
    h += `<div class="fold"><span>${esc(left)}</span>${ai.n ? `<span class="links">${L && L.guia ? `<button class="lnk${st.snap.guideOpen ? ' on' : ''}" data-link="guide">📐 guia</button>` : ''}<button class="lnk" data-link="wiki">poe2wiki</button><button class="lnk" data-link="db">poe2db</button></span>` : ''}</div>`;
    const body = $('bussBody');
    body.innerHTML = h;
    $('bussCard').classList.toggle('quiet', !body.querySelector('.rule:not(.muted), .line'));
    body.querySelectorAll('[data-link]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.link === 'guide') cmd({ a: 'guide' });
      else if (b.dataset.link === 'wiki') window.overlay.openExternal('https://www.poe2wiki.net/wiki/' + encodeURIComponent(ai.n.replace(/ /g, '_')));
      else window.overlay.openExternal('https://poe2db.tw/us/' + encodeURIComponent(ai.n.replace(/ /g, '_')));
    }));
  }

  // ---------- detalhes (fechados por padrão): abas Zona, Guia de build, Build (Finder), Consertar ----------
  const detailsOpen = () => !!(cfg().panel || {}).details;
  function renderDetails(s) {
    const open = detailsOpen();
    $('detailsToggle').textContent = open ? 'fechar ▾' : 'abrir ▸';
    $('details').classList.toggle('hidden', !open);
    if (!open) return;
    renderTabs(); renderZona(s); renderGuia(s); renderBuild(s); renderFix();
  }
  const TIPO_LABEL = { estatico: 'layout fixo', semi: 'layout semi-fixo', variantes: 'layouts variam' };
  function renderZona(s) {
    const area = zoneOf(s);
    const ai = AREAS[area] || {};
    const L = LAYOUTS[area];
    let h = `<div class="map-info"><b style="color:var(--gold2)">${esc(ai.n || s.zone)}</b>${area === s.area && transitArea(s) ? '<span class="it-tag">ao chegar</span>' : ''}${ai.lv ? `<span class="it-tag">Lv ${ai.lv}</span>` : ''}${ai.n ? `<span class="it-tag">${ai.wp ? 'WP ✓' : 'sem WP'}</span>` : ''}` +
      (L && TIPO_LABEL[L.tipo] ? `<span class="it-tag">${esc(L.tipo === 'variantes' && L.variantes ? L.variantes + ' layouts' : TIPO_LABEL[L.tipo])}</span>` : '') + (ai.bench ? `<span class="it-tag">🔨 ${esc(ai.bench)}</span>` : '') + '</div>';
    const steps = st.all.filter((x) => x.area === area && x.act === s.act);
    if (steps.length) h += `<div class="bd-sec"><b>Passos da rota nesta zona</b>${steps.map((x) => `<div class="it-line${st.steps.includes(x) ? '' : ' muted'}">${badge(x)}${esc(stepTitle(x))}${spTag(x)}${st.steps.includes(x) ? '' : ' <span class="small">(fora do modo)</span>'}${(x.notes || []).length ? `<div class="it-line small muted">${x.notes.map((n) => esc(modeText(n, x.act))).join(' · ')}</div>` : ''}</div>`).join('')}</div>`;
    if (L && (L.como || []).length) h += `<div class="bd-sec"><b>Como ler a zona</b><ol class="how">${L.como.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>`;
    if (L && (L.poi || []).length) h += `<div class="bd-sec"><b>Pontos de interesse</b><div class="poi">${L.poi.map((x) => `<span>${esc(x)}</span>`).join('')}</div></div>`;
    if (L && L.nota) h += `<div class="it-line">💡 ${esc(L.nota)}</div>`;
    (ITEMS.zoneNotes[area] || []).forEach((n) => { h += `<div class="it-line">💡 ${esc(n)}</div>`; });
    $('zonaBody').innerHTML = h;
  }

  // aba Guia de build (data/guides.js)
  function guideWhen(x) {
    const p = [];
    if (x.area) p.push(shortName(areaName(x.area)));
    if (x.lvl) p.push('nível ' + x.lvl);
    if (x.se) p.push(x.se);
    return p.join(' · ');
  }
  // ---------- árvore do guia: posições e textos do tree.json do PoB, pelo Finder (/api/pob/tree/view) ----------
  const treeCache = {};   // chave -> resposta | 'loading' | {erro}
  function treeView(g) {
    const last = g.variants[g.variants.length - 1]; const t = (last && last.tree) || {};
    const ids = (t.ids || []).concat(t.ascIds || []);
    if (!ids.length) return null;
    const key = `${cfg().buildGuide}|${g.cls}|${g.asc}|${ids.length}`;
    const cur = treeCache[key];
    if (cur === undefined || (cur && cur.erro && Date.now() - cur.at > 8000)) {   // erro (Finder ocupado ou fechado): tenta de novo a cada 8 s
      treeCache[key] = 'loading';
      const again = () => { if (st.lastS) renderGuia(st.lastS); };
      window.overlay.finderGet(`/api/pob/tree/view?ids=${ids.join(',')}&classe=${encodeURIComponent(g.cls || '')}&ascendencia=${encodeURIComponent(g.asc || '')}`)
        .then((r) => { treeCache[key] = r && r.ok ? r : { erro: (r && r.erro) || 'sem resposta do Finder', at: Date.now() }; again(); })
        .catch((e) => { treeCache[key] = { erro: String((e && e.message) || e), at: Date.now() }; again(); });
    }
    return treeCache[key];
  }
  // tags da skill (Spell, AoE, Duration...) do catálogo do Finder, uma vez por gem
  const gemTags = {};
  const GEM_TAG_SKIP = new Set(['strength', 'dexterity', 'intelligence', 'grants_active_skill', 'repeatable']);   // atributo e marcas internas do catálogo: não dizem como a skill joga
  function tagsOf(name) {
    if (gemTags[name] === undefined) {
      gemTags[name] = 'loading';
      window.overlay.finderGet('/api/skills?q=' + encodeURIComponent(name))
        .then((r) => { const hit = ((r && r.results) || []).find((x) => String(x.name).toLowerCase() === String(name).toLowerCase()); gemTags[name] = hit ? (hit.tags || []).filter((t) => !GEM_TAG_SKIP.has(t)).map((t) => t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ')) : null; if (st.lastS) renderGuia(st.lastS); })
        .catch(() => { gemTags[name] = null; });
    }
    return Array.isArray(gemTags[name]) ? gemTags[name] : null;
  }
  // Desenho da árvore: nós nas posições do jogo (unidades do tree.json / k por pixel), ligações, cor por estado.
  // opts: ids (nós deste ato), have (alocados no personagem), asc (só a ascendência ou só a árvore), k (unidades por pixel;
  // sem k, cabe em width x height), labels (nome dos notáveis), icons (ícone dentro do círculo), scale (tamanho dos nós)
  const NODE_R = { start: 11, asc_start: 11, keystone: 12, notable: 9, socket: 7, attribute: 5, small: 5 };
  function treeSvg(tv, opts) {
    const nodes = (tv.nos || []).filter((n) => (opts.asc ? !!n.asc : !n.asc));
    if (!nodes.length) return '';
    const pad = 22 * (opts.scale || 1);
    const xs = nodes.map((n) => n.x), ys = nodes.map((n) => n.y);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const k = opts.k || Math.max((maxx - minx) / Math.max(1, opts.width - 2 * pad), (maxy - miny) / Math.max(1, (opts.height || opts.width) - 2 * pad), 1);
    const W = Math.round((maxx - minx) / k + 2 * pad), H = Math.round((maxy - miny) / k + 2 * pad);
    const px = (n) => [pad + (n.x - minx) / k, pad + (n.y - miny) / k];
    const by = {}; nodes.forEach((n) => { by[n.id] = n; });
    const state = (id) => (opts.have.has(id) ? 'have' : opts.ids.has(id) ? 'now' : 'later');
    let h = `<svg class="gd-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    (tv.ligacoes || []).forEach(([a, b]) => {
      if (!by[a] || !by[b]) return;
      const [x1, y1] = px(by[a]), [x2, y2] = px(by[b]);
      const c = opts.have.has(a) && opts.have.has(b) ? 'have' : (opts.have.has(a) || opts.ids.has(a)) && (opts.have.has(b) || opts.ids.has(b)) ? 'now' : 'later';
      h += `<line class="e ${c}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
    });
    nodes.forEach((n) => {
      const [x, y] = px(n); const r = (NODE_R[n.tipo] || 5) * (opts.scale || 1);
      const big = n.tipo === 'notable' || n.tipo === 'keystone' || n.tipo === 'asc_start' || n.tipo === 'start';
      h += `<g class="n ${n.tipo} ${state(n.id)}"><title>${esc(n.nome)}${n.stats.length ? '\n' + esc(n.stats.join('\n')) : ''}</title><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
      if (opts.icons && n.icone && r >= 8) h += `<clipPath id="cp${n.id}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r - 1.5}"/></clipPath><image href="${esc(iconUrl(n.icone))}" x="${(x - r).toFixed(1)}" y="${(y - r).toFixed(1)}" width="${2 * r}" height="${2 * r}" clip-path="url(#cp${n.id})" preserveAspectRatio="xMidYMid slice"/>`;
      if (opts.labels && big) h += `<text x="${x.toFixed(1)}" y="${(y + r + 12).toFixed(1)}">${esc(n.nome)}</text>`;
      h += '</g>';
    });
    return h + '</svg>';
  }
  // O que a árvore deste ato dá, na ordem do caminho a partir do início: notáveis, keystones e encaixes com o texto; nós
  // pequenos agrupados por nome com a contagem (e quantos já estão no personagem)
  function treeList(tv, nowIds, haveIds, F) {
    const by = {}; (tv.nos || []).forEach((n) => { by[n.id] = n; });
    const adj = {}; (tv.ligacoes || []).forEach(([a, b]) => { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); });
    const order = [], seen = new Set();
    const q = [tv.inicio, tv.inicio_asc].filter((x) => x && by[x]); q.forEach((x) => seen.add(x));
    while (q.length) { const x = q.shift(); order.push(x); (adj[x] || []).forEach((y) => { if (!seen.has(y) && nowIds.has(y)) { seen.add(y); q.push(y); } }); }
    nowIds.forEach((id) => { if (!seen.has(id) && by[id]) order.push(id); });
    const mk = (ok) => (F ? (ok ? '<span class="gd-have" title="já alocado">✓</span>' : '<span class="gd-miss" title="falta alocar">✗</span>') : '');
    let big = ''; const small = {}, smallOrder = [];
    order.forEach((id) => {
      const n = by[id]; if (!n || n.tipo === 'start' || n.tipo === 'asc_start') return;
      if (n.tipo === 'notable' || n.tipo === 'keystone' || n.tipo === 'socket') {
        big += `<div class="gd-nodeline${haveIds.has(id) ? ' ok' : ''}">${mk(haveIds.has(id))}${n.icone ? `<img src="${esc(iconUrl(n.icone))}" alt="">` : ''}<div><b>${esc(n.nome)}</b>${n.tipo === 'keystone' ? ' <span class="gd-when">keystone</span>' : ''}${n.asc ? ` <span class="gd-when">${esc(n.asc)}</span>` : ''}${n.stats.length ? `<div class="muted small">${n.stats.map(esc).join('<br>')}</div>` : ''}</div></div>`;
      } else {
        if (!small[n.nome]) { small[n.nome] = { n: 0, have: 0, stats: n.stats }; smallOrder.push(n.nome); }
        small[n.nome].n++; if (haveIds.has(id)) small[n.nome].have++;
      }
    });
    let h = big ? `<div class="gd-nodes">${big}</div>` : '';
    if (smallOrder.length) h += `<div class="it-line small gd-smalls"><span class="muted">Nós pequenos: </span>${smallOrder.map((nm) => { const x = small[nm]; const c = F ? (x.have >= x.n ? ' ok' : x.have ? ' part' : ' miss') : ''; return `<span class="gd-tile sm${c}" title="${esc(x.stats.join('\n'))}">${esc(nm)}${x.n > 1 ? ` ×${x.n}` : ''}${F && x.n > 1 ? ` <span class="muted">(${x.have} de ${x.n})</span>` : ''}</span>`; }).join(' ')}</div>`;
    return h;
  }
  // ---------- árvore inteira em canvas: o fundo por onde o plano passa (Finder /api/pob/tree/full, uma vez) ----------
  const fullTree = { data: null, byId: null, state: 'idle', at: 0 };
  function loadFullTree() {
    if (fullTree.data) return fullTree.data;
    if (fullTree.state === 'loading' || (fullTree.state === 'erro' && Date.now() - fullTree.at < 8000)) return null;
    fullTree.state = 'loading';
    window.overlay.finderGet('/api/pob/tree/full').then((r) => {
      if (r && r.ok && r.nos) { r.byId = {}; r.nos.forEach((n) => { r.byId[n.id] = n; }); fullTree.data = r; fullTree.byId = r.byId; fullTree.state = 'ok'; }
      else { fullTree.state = 'erro'; fullTree.at = Date.now(); }
      if (st.lastS) renderGuia(st.lastS);
    }).catch(() => { fullTree.state = 'erro'; fullTree.at = Date.now(); });
    return null;
  }
  const iconImgs = {};
  function iconImg(url, onload) {
    let im = iconImgs[url];
    if (!im) { im = new Image(); im.onload = onload; im.src = iconUrl(url); iconImgs[url] = im; }
    return im.complete && im.naturalWidth ? im : null;
  }
  const TREE_COLORS = { have: '#7fd18a', now: '#d7b65c', later: 'rgba(205,190,255,0.75)', edge: 'rgba(255,255,255,0.08)', node: 'rgba(255,255,255,0.15)', fill: 'rgba(255,255,255,0.04)', start: '#ffffff', text: '#e8e4d8' };
  // plan: { info (nós do /tree/view por id: nome, stats e ícone da classe), all (ids do plano inteiro), now (ids deste ato), have (alocados) }
  // opts: { height, view (cx, cy, k guardados), onView, tip (div do tooltip) }
  function TreeViewer(canvas, full, plan, opts) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.full = full; this.plan = plan; this.opts = opts || {};
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(200, Math.round(rect.width || canvas.width)); canvas.height = this.opts.height || canvas.height;
    this.view = this.opts.view ? Object.assign({}, this.opts.view) : null;
    if (!this.view) this.fitPlan();
    this.bind(); this.draw();
  }
  TreeViewer.prototype.fitBox = function (x0, y0, x1, y1, margin) {
    const W = this.c.width, H = this.c.height; const m = margin || 1.15;
    const k = Math.max((x1 - x0) * m / W, (y1 - y0) * m / H, 2);
    this.view = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
    if (this.opts.onView) this.opts.onView(this.view);
  };
  TreeViewer.prototype.fitPlan = function () {
    const pts = []; this.plan.all.forEach((id) => { const n = this.full.byId[id]; if (n) pts.push(n); });
    if (!pts.length) return this.fitAll();
    const xs = pts.map((n) => n.x), ys = pts.map((n) => n.y);
    this.fitBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 1.35);
  };
  TreeViewer.prototype.fitAll = function () { const L = this.full.limites; this.fitBox(L[0], L[1], L[2], L[3], 1.05); };
  TreeViewer.prototype.px = function (n) { return [(n.x - this.view.cx) / this.view.k + this.c.width / 2, (n.y - this.view.cy) / this.view.k + this.c.height / 2]; };
  TreeViewer.prototype.state = function (id) { return this.plan.have.has(id) ? 'have' : this.plan.now.has(id) ? 'now' : this.plan.all.has(id) ? 'later' : ''; };
  TreeViewer.prototype.draw = function () {
    const ctx = this.ctx, W = this.c.width, H = this.c.height, k = this.view.k, by = this.full.byId;
    const zoom = Math.min(2.6, Math.max(0.55, Math.sqrt(22 / k)));   // tamanho dos nós: cresce com o zoom, sem explodir
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(0, 0, W, H);
    const px = (n) => this.px(n);
    const vis = (p) => p[0] > -30 && p[0] < W + 30 && p[1] > -30 && p[1] < H + 30;
    // ligações: primeiro as apagadas, depois as do plano (por cima)
    const later = [];
    ctx.lineWidth = 1; ctx.strokeStyle = TREE_COLORS.edge; ctx.beginPath();
    this.full.ligacoes.forEach(([a, b]) => {
      const na = by[a], nb = by[b]; if (!na || !nb) return;
      const pa = px(na), pb = px(nb); if (!vis(pa) && !vis(pb)) return;
      const sa = this.state(a), sb = this.state(b);
      if (sa && sb) { later.push([pa, pb, sa === 'have' && sb === 'have' ? 'have' : (sa !== 'later' && sb !== 'later') ? 'now' : 'later']); return; }
      ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]);
    });
    ctx.stroke();
    ['later', 'now', 'have'].forEach((cls) => {
      ctx.strokeStyle = TREE_COLORS[cls]; ctx.lineWidth = cls === 'later' ? 2 * zoom : 3 * zoom; ctx.beginPath();
      later.forEach(([pa, pb, c]) => { if (c === cls) { ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); } });
      ctx.stroke();
    });
    // nós
    const R = { c: 9, k: 7, n: 5.5, j: 5, a: 3, s: 3 };
    const labels = [];
    this.full.nos.forEach((n) => {
      const p = px(n); if (!vis(p)) return;
      const stt = this.state(n.id); const r = (R[n.t] || 3) * zoom * (stt ? 1.35 : 0.8);
      if (!stt && r < 1.2) return;
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
      ctx.fillStyle = stt === 'have' ? 'rgba(127,209,138,0.45)' : stt === 'now' ? 'rgba(215,182,92,0.5)' : stt === 'later' ? 'rgba(205,190,255,0.3)' : TREE_COLORS.fill;
      ctx.fill();
      ctx.lineWidth = n.t === 'k' ? 2.2 : 1.2; ctx.strokeStyle = stt ? TREE_COLORS[stt] : n.t === 'c' ? TREE_COLORS.start : TREE_COLORS.node;
      if (n.t === 'j') ctx.setLineDash([3, 2]);
      ctx.stroke(); ctx.setLineDash([]);
      const info = this.plan.info[n.id];
      if (stt && info && info.icone && r >= 8) {
        const im = iconImg(info.icone, () => this.draw());
        if (im) { ctx.save(); ctx.beginPath(); ctx.arc(p[0], p[1], r - 1, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(im, p[0] - r, p[1] - r, 2 * r, 2 * r); ctx.restore(); }
      }
      if ((n.t === 'n' || n.t === 'k' || n.t === 'c') && ((stt && k <= 14) || k <= 5)) labels.push([p, r, (info && info.nome) || n.n, stt]);
    });
    ctx.font = `${Math.round(11 * Math.min(1.4, zoom))}px Segoe UI, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    labels.forEach(([p, r, name, stt]) => { ctx.fillStyle = stt ? TREE_COLORS[stt] : TREE_COLORS.text; ctx.strokeText(name, p[0], p[1] + r + 11); ctx.fillText(name, p[0], p[1] + r + 11); });
  };
  TreeViewer.prototype.nodeAt = function (x, y) {
    let best = null, bd = 14 * 14;
    this.full.nos.forEach((n) => { const p = this.px(n); const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = n; } });
    return best;
  };
  TreeViewer.prototype.bind = function () {
    const c = this.c; let drag = null;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    c.addEventListener('wheel', (e) => {
      e.preventDefault(); const [x, y] = pos(e); const f = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      const k2 = Math.min(400, Math.max(1.5, this.view.k * f));
      // o ponto sob o cursor fica parado
      this.view.cx += (x - c.width / 2) * (this.view.k - k2); this.view.cy += (y - c.height / 2) * (this.view.k - k2); this.view.k = k2;
      if (this.opts.onView) this.opts.onView(this.view); this.draw();
    }, { passive: false });
    c.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: this.view.cx, cy: this.view.cy, moved: false }; });
    window.addEventListener('mouseup', () => { drag = null; });
    c.addEventListener('mousemove', (e) => {
      if (drag) {
        const r = c.getBoundingClientRect(); const sx = c.width / r.width;
        this.view.cx = drag.cx - (e.clientX - drag.x) * sx * this.view.k; this.view.cy = drag.cy - (e.clientY - drag.y) * sx * this.view.k; drag.moved = true;
        if (this.opts.onView) this.opts.onView(this.view); this.draw(); return;
      }
      const tip = this.opts.tip; if (!tip) return;
      const [x, y] = pos(e); const n = this.nodeAt(x, y);
      if (!n) { tip.classList.add('hidden'); return; }
      const info = this.plan.info[n.id]; const stt = this.state(n.id);
      tip.innerHTML = `<b>${esc((info && info.nome) || n.n)}</b>${stt ? ` <span class="gd-when">${stt === 'have' ? 'já alocado' : stt === 'now' ? 'falta neste ato' : 'ato seguinte'}</span>` : ''}${((info && info.stats) || n.s || []).map((t) => `<div>${esc(t)}</div>`).join('')}`;
      const r = c.getBoundingClientRect(); const px = x * r.width / c.width, py = y * r.height / c.height;
      tip.style.left = `${Math.min(px + 12, r.width - 230)}px`; tip.style.top = `${py + 12}px`; tip.classList.remove('hidden');
    });
    c.addEventListener('mouseleave', () => { if (this.opts.tip) this.opts.tip.classList.add('hidden'); });
    c.addEventListener('dblclick', () => { this.fitPlan(); this.draw(); });
  };
  function mountTreeCanvases(root) {
    const d = st.treeBig; if (!d || !fullTree.data) return;
    root.querySelectorAll('canvas.gd-canvas').forEach((cv) => {
      const key = cv.getAttribute('data-view') || 'foot';
      st.treeViews = st.treeViews || {};
      const wrap = cv.parentElement; const tip = wrap && wrap.querySelector('.gd-tip');
      const viewer = new TreeViewer(cv, fullTree.data, d.plan, { height: parseInt(cv.getAttribute('data-h') || '400', 10), view: st.treeViews[key], onView: (v) => { st.treeViews[key] = Object.assign({}, v); }, tip });
      if (wrap) wrap.querySelectorAll('[data-fit]').forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('data-fit') === 'all') viewer.fitAll(); else viewer.fitPlan(); viewer.draw(); }));
    });
  }
  function openTreeBig() {
    const d = st.treeBig; if (!d) return;
    let m = document.getElementById('treeModal');
    if (!m) {
      m = document.createElement('div'); m.id = 'treeModal'; m.className = 'gd-modal hidden'; document.body.appendChild(m);
      m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.classList.add('hidden'); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') m.classList.add('hidden'); });
    }
    const legend = '<span class="gd-legend"><i class="have"></i> já alocado · <i class="now"></i> falta neste ato · <i class="later"></i> atos seguintes · roda = zoom · arrastar = mover · duplo clique = voltar ao plano</span>';
    const H = Math.max(400, window.innerHeight - 120);
    m.innerHTML = `<div class="gd-modal-box"><div class="kicker">Árvore do plano <span class="tag">${esc(d.g.name)}</span>${legend}<span class="spacer"></span><button class="lnk small" data-fit="plan">ajustar ao plano</button><button class="lnk small" data-fit="all">árvore inteira</button><button class="lnk" data-close="1">fechar ✕</button></div>` +
      `<div class="gd-canvas-wrap big"><canvas class="gd-canvas" data-view="big" data-h="${H}" width="800" height="${H}"></canvas><div class="gd-tip hidden"></div></div>` +
      `${d.tv.nos.some((n) => n.asc) ? `<div class="it-line"><b>Ascendência</b> <span class="muted small">(fora da árvore principal)</span></div>${treeSvg(d.tv, { ids: d.nowIds, have: d.haveIds, k: 5, labels: true, icons: true, scale: 2, asc: true })}` : ''}</div>`;
    const box = m.querySelector('.gd-modal-box'); const wrap = m.querySelector('.gd-canvas-wrap');
    box.querySelectorAll('[data-fit]').forEach((b) => wrap.appendChild(b));   // os botões de ajuste ficam no wrap, onde mountTreeCanvases os liga
    m.classList.remove('hidden');
    if (fullTree.data) mountTreeCanvases(m); else { wrap.insertAdjacentHTML('beforeend', '<div class="it-line muted">lendo a árvore inteira do PoB… reabra em instantes</div>'); loadFullTree(); }
    m.classList.remove('hidden');
  }
  // Lista de guias na aba Build: qual está em uso, atualizar pelo site (só os do Mobalytics) e remover (dois cliques).
  function renderGuidesList() {
    document.querySelectorAll('[data-win]').forEach((b) => { const c = cfg()[b.dataset.win]; b.classList.toggle('on', !(c && c.on === false)); });
    document.querySelectorAll('[data-filtro-detalhe]').forEach((b) => { const c = cfg().filtro || {}; b.classList.toggle('on', c.on !== false && !!c.detalhe); });
    document.querySelectorAll('[data-filtro-hover]').forEach((b) => { const c = cfg().filtro || {}; b.classList.toggle('on', c.hover !== false); b.textContent = c.hover !== false ? 'ativo' : 'bloqueado'; });
    const box = $('guidesList'); if (!box) return;
    const curKey = cfg().buildGuide, keys = Object.keys(GUIDES);
    $('guidesTag').textContent = keys.length + ' guia(s)';
    box.innerHTML = keys.map((k) => { const g = GUIDES[k], site = /^https:\/\/mobalytics\.gg\//.test(g.url || '');
      return `<div class="gl-row${k === curKey ? ' on' : ''}"><span class="gl-name" title="${esc(g.name)}">${esc(g.name)} <span class="muted">${esc([g.asc || g.cls, g.author, g.updated].filter(Boolean).join(' · '))}</span></span>`
        + (k === curKey ? '<span class="tag">em uso</span>' : `<button class="lnk" data-gl="use" data-k="${esc(k)}">seguir</button>`)
        + (site ? `<button class="lnk" data-gl="upd" data-k="${esc(k)}" title="Lê o guia de novo no Mobalytics e regenera o guia do overlay (uns 20 s; não refaz a build por etapas)">atualizar</button>` : '')
        + `<button class="lnk danger" data-gl="del" data-k="${esc(k)}" title="Tira o guia do overlay. As fontes vão para tools/cache/guias/_removidos">${st.glDel === k ? 'confirmar?' : 'remover'}</button></div>`; }).join('') || '<div class="it-line muted">Nenhum guia. Cole um link do Mobalytics acima.</div>';
    box.querySelectorAll('button[data-gl]').forEach((el) => el.addEventListener('click', () => {
      const k = el.dataset.k, g = GUIDES[k] || {};
      if (el.dataset.gl === 'use') { cmd({ a: 'setGuide', key: k }); showToast('Guia: ' + g.name); }
      else if (el.dataset.gl === 'upd') { cmd({ a: 'guideUpdate', url: g.url }); showToast('Atualizando o guia… (o painel recarrega no fim)'); }
      else if (st.glDel !== k) { st.glDel = k; renderGuidesList(); }
      else { st.glDel = null; cmd({ a: 'guideRemove', slug: k }); showToast('Removendo o guia…'); }
    }));
  }
  function renderGuia(s) {
    st.lastS = s;
    renderGuidesList();
    const bodies = [$('guiaBody'), $('guideBody')];
    const g = GUIDES[cfg().buildGuide];
    $('guideFold').textContent = st.guideOpen === false ? 'mostrar ▸' : 'esconder ▾';
    $('guideBody').classList.toggle('hidden', st.guideOpen === false);
    if (!g) { bodies.forEach((b) => { b.innerHTML = `<div class="it-line muted">Escolha o guia no seletor <b>guia</b> da ficha (${Object.keys(GUIDES).length} disponível(is)), ou cole um link do Mobalytics na aba Build (Finder).</div>`; }); $('guideTag').textContent = 'nenhum'; return; }
    // o que o personagem já tem (ficha): a gem e cada support do guia ganham ✓ ou ✗
    const F = (st.snap.ficha || {}).data;
    const mine = {};
    ((F && F.gems) || []).forEach((x) => { mine[String(x.nome).toLowerCase()] = new Set((x.supports || []).map((y) => String(y.nome).toLowerCase())); });
    const has = (n) => Object.prototype.hasOwnProperty.call(mine, String(n).toLowerCase());
    const hasSup = (n, sname) => has(n) && mine[String(n).toLowerCase()].has(String(sname).toLowerCase());
    const act = window.ROUTE.guideAct(g, s.act);
    const steps = (g.steps && g.steps[act]) || [];
    const lv = st.snap.playerLevel || 0;
    const isNow = (x) => x.area === s.area || (!x.area && x.lvl && lv >= x.lvl && lv < x.lvl + 3);
    const v = g.variants.find((x) => x.act === act) || g.variants[0];
    $('guideTag').textContent = v ? `${v.title || 'ato ' + act}` + (F ? ' · ✓ = já no personagem' : '') : 'por ato';
    // imagens do guia (guides.js `icons`: nome -> URL do CDN do site, servidas pelo Finder com cache em /api/pob/icon)
    const ic = g.icons || {};
    const im = (name, cls) => (ic[name] ? `<img class="${cls}" src="${esc(iconUrl(ic[name]))}" alt="" loading="lazy">` : '');
    const port = g.img && (g.img.asc || g.img.cls);
    let h = `<div class="bd-head gd-head">${port ? `<img class="gd-port" src="${esc(iconUrl(port))}" alt="">` : ''}<div>${esc(g.name)} <span class="muted">${esc([g.cls, g.asc].filter(Boolean).join(' '))} · ${esc(g.author)} · ${esc(g.updated)}</span>${g.url ? ' <button class="link small" data-open="1">abrir o guia</button>' : ''}</div></div>`;
    if (g.warn) h += `<div class="it-line muted small">${esc(g.warn)}</div>`;
    if (steps.length) {
      h += `<div class="bd-sec"><b>O que fazer no Ato ${act}</b>`;
      h += steps.length ? steps.map((x) => { const w = guideWhen(x); return `<div class="gd-step${isNow(x) ? ' on' : ''}">${w ? `<span class="gd-when">${esc(w)}</span>` : ''}${esc(x.t)}</div>`; }).join('') : '<div class="it-line muted">Este guia não tem passos presos à rota neste ato.</div>';
      h += '</div>';
    }
    if (v) {
      const M = (F && F.medidas) || {};
      const lvlOf = (n) => { const x = ((F && F.gems) || []).find((y) => String(y.nome).toLowerCase() === String(n).toLowerCase()); return x ? Number(x.nivel) || null : null; };
      // nós do plano que faltam: a linha "Nós do plano alocados" do Consertar (PoB) lista os notáveis que faltam
      const rowsAll = F ? (F.consertar || []).concat(F.em_dia || []) : [];
      const treeRow = rowsAll.find((r) => /Nós do plano/.test(r.nome));
      const missNodes = new Set();
      ((treeRow && treeRow.detalhe) || []).forEach((d) => { const m = /^faltam \d+: (.+)$/.exec(d); if (m) m[1].split(', ').forEach((n) => missNodes.add(n.toLowerCase())); });
      const bases = new Set(((F && F.equipamento) || []).map((x) => String(x.base || '').toLowerCase()));
      const mark = (ok) => ok ? '<span class="gd-have" title="já no personagem">✓</span>' : '<span class="gd-miss" title="ainda não está no personagem">✗</span>';
      const cls = (ok) => (ok === null ? '' : ok ? ' ok' : ' miss');
      // gemas: ícone da skill, nível do guia x o seu, suportes com ícone (vermelho = falta no personagem)
      let c1 = `<div class="bd-sec"><b>Gemas no fim do ato</b>`;
      // ordem de corte dos Uncut Support Gems deste ato (passos.json): número no chip e lista embaixo
      const supOrd = ((g.supOrd || {})[String(act)] || []);
      const ordOf = (skill, n) => { const i = supOrd.findIndex((o) => o.n.toLowerCase() === n.toLowerCase() && (!o.skill || o.skill.toLowerCase() === skill.toLowerCase())); return i < 0 ? supOrd.findIndex((o) => o.n.toLowerCase() === n.toLowerCase()) : i; };
      v.gems.forEach((x) => {
        const have = F ? has(x.n) : null; const lv = have ? lvlOf(x.n) : null;
        const sups = x.sup.map((n) => { const miss = have && !hasSup(x.n, n); const oi = ordOf(x.n, n); return `<span class="gd-sup${miss ? ' miss' : ''}" title="${have ? (miss ? 'support que falta' : 'support já encaixado') : ''}${oi >= 0 ? ` (${oi + 1}º a cortar${supOrd[oi].onde ? ': ' + esc(supOrd[oi].onde) : ''})` : ''}">${oi >= 0 ? `<span class="ord">${oi + 1}</span>` : ''}${im(n, 'si')}${esc(n)}</span>`; }).join('');
        const tags = tagsOf(x.n);
        c1 += `<div class="gd-gem${cls(have)}">${im(x.n, 'gi') || `<span class="gi txt">${esc(x.n.slice(0, 2))}</span>`}<div class="gd-gt"><div class="gd-gn">${F ? mark(!!have) : ''}${esc(x.n)}${x.lv ? ` <span class="muted">nível ${x.lv}</span>` : ''}${lv && x.lv ? `<span class="gd-when${lv < x.lv ? ' low' : ''}" title="nível da sua gem contra o do guia no fim do ato">você L${lv}</span>` : ''}${x.set ? `<span class="gd-when">conjunto ${x.set}</span>` : ''}</div>${tags && tags.length ? `<div class="gd-tags">${tags.map(esc).join(' · ')}</div>` : ''}${sups ? `<div class="gd-sups">${sups}</div>` : ''}</div></div>`;
      });
      const rq = v.req || {};
      if (rq.str || rq.dex || rq.int) {
        const att = [['str', 'Str'], ['dex', 'Dex'], ['int', 'Int']].filter(([k]) => rq[k]).map(([k, K]) => { const mine = Math.round(Number(M[K]) || 0); const ok = !F || mine >= rq[k]; return `<span class="${ok ? 'gd-ok' : 'gd-bad'}">${K} ${rq[k]}${F ? ` (você ${mine})` : ''}</span>`; });
        c1 += `<div class="it-line muted small">Atributos para os suportes: ${att.join(' · ')}</div>`;
      }
      if (supOrd.length) {
        c1 += `<div class="gd-ord"><div class="it-line muted small">Ordem para cortar os Uncut Support Gems${act === 1 ? ' (a gem tem 2 encaixes até o Ato 3)' : ''}:</div>${supOrd.map((o, i) => { const okS = F ? hasSup(o.skill || '', o.n) : null; return `<div class="gd-ord-row${cls(okS)}"><span class="ord">${i + 1}</span>${im(o.n, 'si')}<b>${esc(o.n)}</b>${o.skill ? ` <span class="muted">→ ${esc(o.skill)}</span>` : ''}${o.onde ? ` <span class="muted small">· ${esc(o.onde)}</span>` : ''}</div>`; }).join('')}</div>`;
      }
      // próximos atos (autor, 2026-12-09): as gems e supports que vêm depois, para escolher hoje o que cortar dos Uncut
      // Support Gems; "novo" = support ou skill que ainda não está no ato atual
      const later = g.variants.filter((x) => x.act > v.act);
      if (later.length) {
        const nowSet = new Set(v.gems.flatMap((x) => [x.n].concat(x.sup)).map((n) => n.toLowerCase()));
        c1 += `<div class="gd-next"><div class="it-line muted small">Próximos atos (o que cortar depois; <span class="gd-new-tag">novo</span> = ainda não está neste ato):</div>`;
        later.forEach((w) => {
          const when = w.etapa ? `L${w.etapa}` : '';
          c1 += `<div class="gd-next-act"><b>${esc(w.title || 'Ato ' + w.act)}</b>${when && !(w.title || '').includes(when) ? ` <span class="muted small">${when}</span>` : ''}</div>`;
          w.gems.forEach((x) => {
            const nw = (n) => !nowSet.has(n.toLowerCase());
            const sups = x.sup.map((n) => `<span class="gd-sup sm${nw(n) ? ' new' : ''}">${im(n, 'si')}${esc(n)}</span>`).join('');
            c1 += `<div class="gd-next-gem${nw(x.n) ? ' new' : ''}">${im(x.n, 'si')}<span class="gd-gn">${esc(x.n)}${x.lv ? ` <span class="muted">nível ${x.lv}</span>` : ''}</span>${sups ? `<span class="gd-sups">${sups}</span>` : ''}</div>`;
          });
        });
        c1 += '</div>';
      }
      c1 += '</div>';
      // árvore: o desenho do plano inteiro (posições do tree.json do PoB, pelo Finder) com o ato atual em dourado e o que o
      // personagem já alocou em verde; embaixo, o que cada nó deste ato dá (notáveis com o texto; pequenos agrupados)
      let c2 = '';
      const t = v.tree || {};
      const tile = (n, i, ok) => `<span class="gd-tile${cls(ok)}" title="${esc(n)}: ${i + 1}º na ordem do guia"><span class="ord">${i + 1}</span>${im(n, 'ni')}${esc(n)}</span>`;
      const tv = treeView(g);
      const nowIds = new Set((t.ids || []).concat(t.ascIds || []));
      const haveIds = new Set(((F && F.arvore) || {}).alocados || []);
      const allIds = new Set((((g.variants[g.variants.length - 1] || {}).tree || {}).ids || []).concat((((g.variants[g.variants.length - 1] || {}).tree || {}).ascIds || [])));
      const info = {}; if (tv && tv.nos) tv.nos.forEach((n) => { info[n.id] = n; });
      st.treeBig = tv && tv.nos ? { g, tv, nowIds, haveIds, plan: { info, all: allIds, now: nowIds, have: haveIds } } : null;
      const full = tv && tv.nos ? loadFullTree() : null;
      if ((t.ord || []).length || nowIds.size) {
        c2 += `<div class="bd-sec gd-treebox"><b>Árvore: ${t.pts} pontos no fim do ato${st.treeBig ? ' <button class="lnk small" data-tree-big="1">ampliar ▸</button>' : ''}</b>`;
        if (!tv) c2 += `<div class="it-line muted small">O guia não traz os ids da árvore (escrito à mão): só os notáveis, na ordem do guia.</div><div class="gd-tiles">${(t.ord || []).map((n, i) => tile(n, i, treeRow ? !missNodes.has(n.toLowerCase()) : null)).join('')}</div>`;
        else if (tv === 'loading') c2 += '<div class="it-line muted small">lendo a árvore do PoB…</div>';
        else if (tv.erro) c2 += `<div class="it-line muted small">árvore indisponível: ${esc(tv.erro)}</div>`;
        else {
          c2 += full ? '<div class="gd-canvas-wrap"><canvas class="gd-canvas" data-view="foot" data-h="400" width="440" height="400"></canvas><div class="gd-tip hidden"></div></div>' : `<div class="it-line muted small">${fullTree.state === 'erro' ? 'árvore inteira indisponível (Finder); tentando de novo…' : 'lendo a árvore inteira do PoB…'}</div>`;
          c2 += `<div class="it-line muted small gd-legend"><i class="have"></i> já alocado${F ? '' : ' (sem ficha)'} · <i class="now"></i> falta neste ato · <i class="later"></i> atos seguintes${tv.faltam && tv.faltam.length ? ` · ${tv.faltam.length} nó(s) do guia não existem na árvore instalada` : ''} · roda = zoom · arrastar = mover · duplo clique = voltar ao plano · mouse no nó = o que ele dá</div>`;
          c2 += treeList(tv, nowIds, haveIds, F);
        }
        if (treeRow) c2 += `<div class="it-line muted small">Nós do plano no personagem: ${esc(treeRow.atual)} de ${esc(treeRow.alvo)} (PoB)</div>`;
        c2 += '</div>';
      }
      const pk = (g.picks || []).filter((p) => p.act === act);
      if (pk.length) c2 += `<div class="bd-sec"><b>Recompensas de escolha</b>${pk.map((p) => `<div class="it-line">★ ${esc(p.zone)}, ${esc(p.q)}: ${esc(p.pick)}</div>`).join('')}</div>`;
      if (g.play && g.play[act]) c2 += `<div class="bd-sec"><b>Como jogar</b><div class="it-line">${esc(g.play[act])}</div></div>`;
      // gear: a base de cada peça com a imagem do item (verde = uma peça equipada é dessa base)
      let c3 = '';
      if ((v.gear || []).length || v.regex) {
        c3 += `<div class="bd-sec"><b>Gear, por prioridade</b><div class="gd-gear">${(v.gear || []).map((n, i) => `<span class="gd-item${cls(F ? bases.has(n.toLowerCase()) : null)}" title="${esc(n)}: ${i + 1}º na prioridade do guia">${im(n, 'ii') || '<span class="ii"></span>'}<span>${esc(n)}</span></span>`).join('')}</div>`;
        if (F) c3 += `<div class="it-line muted small">verde = uma peça equipada é dessa base (só a base; afixos não contam)</div>`;
        if (v.regex) c3 += `<div class="it-line"><button class="copy" data-copy="${esc(v.regex)}">📋 Copiar regex da loja</button><span class="regex">${esc(v.regex)}</span></div>` +
          `<div class="it-line muted small">escrita pelo autor do guia (${esc(g.author || 'guia')}) para o ${esc(v.title || 'ato')}; é a mesma do modo <b>Guia</b> da barra de baixo</div>`;
        c3 += '</div>';
      }
      h += `<div class="gd-grid"><div>${c1}</div><div>${c2}</div><div>${c3}</div></div>`;
    }
    bodies.forEach((body) => {
      body.innerHTML = h;
      const open = body.querySelector('[data-open]'); if (open) open.addEventListener('click', () => window.overlay.openExternal(g.url));
      body.querySelectorAll('[data-tree-big]').forEach((x) => x.addEventListener('click', openTreeBig));
      mountTreeCanvases(body);
      wireCopy(body);
    });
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
    if (f.importing) { body.innerHTML = '<div class="it-line muted">Importando o personagem no PoB headless e gravando o Snapshot… (alguns segundos)</div>'; return; }
    if (f.loading) { body.innerHTML = `<div class="it-line muted">Medindo o personagem ${f.noPlan ? 'contra os alvos do juiz' : 'e a etapa'} no PoB… (alguns segundos)</div>`; return; }
    if (f.error) { body.innerHTML = `<div class="it-line">⚠ ${esc(f.error)}</div>` + '<div class="it-line muted">Caminhos para o snapshot: <b>⤓ importar</b> com o Finder aberto (ele baixa o personagem da conta GGG com a sessão do PoB 2; a conta precisa estar autorizada no PoB: Import from website → Authorize; sem sessão, usa o JSON colado em Minha conta GGG → Snapshot JSON oficial do Finder), ou no PoB: build nova → Import/Export Build → Import from website → seu personagem → árvore e itens → salvar com "Snapshot" no nome. A medida refaz sozinha quando o Snapshot muda.</div>'; return; }
    const d = f.data;
    if (!d) { body.innerHTML = '<div class="it-line muted">↻ compara o seu personagem (Snapshot do PoB) com o plano escolhido em ⚙ no overlay, ou, sem plano, com os alvos do juiz por faixa de nível. ⤓ importar grava o Snapshot pelo Finder.</div>'; return; }
    const age = d.snapshot ? (d.snapshot.minutos < 60 ? `há ${d.snapshot.minutos} min` : `há ${Math.round(d.snapshot.minutos / 60)} h`) : '';
    let h = `<div class="bd-head">${esc(d.snapshot ? d.snapshot.nome : 'snapshot')} <span class="muted">Lv ${d.nivel} · tirado ${age} · comparado com ${esc(d.etapa)}</span></div>`;
    if (d.snapshot && d.snapshot.minutos > 45) h += '<div class="it-line">⚠ Snapshot antigo: importe o personagem de novo no PoB e salve para atualizar.</div>';
    h += d.consertar.length ? d.consertar.map(fixRow).join('') : '<div class="it-line">Tudo no alvo.</div>';
    if (d.em_dia.length) h += `<div class="fx-ok"><b>Em dia:</b> ${d.em_dia.map((r) => esc(r.nome)).join(' · ')}</div>`;
    h += f.noPlan
      ? '<div class="it-line muted small">Sem plano em ⚙: alvo = metas por faixa de nível do juiz do Finder (escolha de método, não regra do jogo).</div>'
      : '<div class="it-line muted small">Alvo = a etapa do plano, medida no PoB nas mesmas condições. O mercenário não entra.</div>';
    body.innerHTML = h;
  }

  function renderTabs() {
    const tab = TABS.some(([id]) => id === st.tab) ? st.tab : 'zona';
    $('details').dataset.tab = tab;
    $('tabs').innerHTML = TABS.map(([id, label]) => `<button class="${id === tab ? 'on' : ''}" data-tab="${id}">${label}</button>`).join('');
    $('tabs').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      st.tab = b.dataset.tab;
      window.overlay.setConfig({ panel: { tab: st.tab } });
      renderTabs();
      if (st.tab === 'fix' && st.snap.fix && !st.snap.fix.data && !st.snap.fix.loading) cmd({ a: 'fix' });
    }));
  }

  // ---------- GEARING: o que procurar agora ----------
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
      $('itemsTag').textContent = `what to look for now · ilvl ${lv}`;
      const chips = ITEMS.summary.map((cat) => {
        const cands = ITEMS.thresholds.filter((t) => t.cat === cat && t.lv <= lv + 2);
        return cands.length ? `<span class="chip"><b>${esc(cat)}</b>${esc(cands[cands.length - 1].t)}</span>` : '';
      }).join('');
      if (chips) h += `<div class="chips">${chips}</div>`;
      const news = away ? [] : ITEMS.thresholds.filter((t) => firstReachIndex(t.lv) === st.steps.indexOf(s));
      if (news.length) h += `<div class="line"><span class="it-new">NEW from here</span> ${news.map((t) => esc(t.cat + ': ' + t.t)).join(' · ')}</div>`;
      if (a.bench) h += `<div class="line">🔨 Crafting bench: <b>${esc(a.bench)}</b></div>`;
      // gear da build: o que passa a cair aqui, a melhor base por slot e a próxima troca (gear-lib.js); notas da zona
      // filtradas pelo tipo da build (⚔ = vale para esta build)
      const k = gearKit(s);
      const equip = (((st.snap.ficha || {}).data || {}).equipamento) || null;
      if (k && !away) h += GL.sectionHtml(k, st.steps, st.steps.indexOf(s), lv, { lineClass: 'line', equip, physOnly: /bleed|blood/i.test((GUIDES[cfg().buildGuide] || {}).name || '') });
      const fk = flaskKit(s, k);
      if (fk && !away) h += `<div class="line gear-sub">FLASKS & CHARMS</div>` + window.FlaskLib.sectionHtml(fk, st.steps, st.steps.indexOf(s), lv, { lineClass: 'line', equip, act: s.act });
      const notes = GL ? GL.notesFor(away || s.area, k) : (ITEMS.zoneNotes[away || s.area] || []).map((n) => ({ t: n.t || n }));
      notes.forEach((n) => { h += `<div class="line${n.hit ? ' gear-hit' : ''}">${n.hit ? '⚔' : '💡'} ${esc(n.t)}</div>`; });
      if (ITEMS.craft) h += `<div class="fold"><span>${esc(ITEMS.craft)}</span></div>`;
    } else if (a) {
      $('itemsTag').textContent = 'town';
      h += '<div class="line muted">Nothing drops here: sell the rares, do not identify the magics. See the next reward and the shop regex; the NPC click shortcuts are under Referência.</div>';
    }
    $('itemsBody').innerHTML = h || '<div class="line muted">Nothing special here.</div>';
  }
  // A próxima recompensa: as entregas deste passo em destaque (o item do passo em negrito), as seguintes do ato em cinza.
  function renderQuests(s) {
    const quests = (s.quests || []).filter((q) => REWARDS[q]);
    const soon = [];
    for (let i = st.idx + 1; i < st.steps.length && soon.length < 3; i++) { const x = st.steps[i]; if (x.act !== s.act) break; (x.quests || []).forEach((q) => { if (REWARDS[q] && !quests.includes(q) && !soon.some((y) => y.q === q)) soon.push({ q, step: x }); }); }
    const items = (q, key) => (q.r || []).map((r) => key && r === key ? `<b>${esc(r)}</b>` : esc(r)).join(' · ');
    let h = quests.map((qid) => { const q = REWARDS[qid]; return `<div class="reward"><b>${esc(q.n)}</b> <span class="z">(${esc(shortName(s.zone))}${q.npc ? ', ' + esc(q.npc) : ''})</span>: ${s.reward ? `<b>${esc(s.reward)}</b>` : items(q)}${q.nota ? `<div class="line muted small">${esc(q.nota)}</div>` : ''}</div>`; }).join('');
    h += soon.map(({ q, step }, k) => { const x = REWARDS[q]; return `<div class="reward${k === 0 && !quests.length ? '' : ' later'}"><b>${esc(x.n)}</b> <span class="z">(${esc(shortName(step.zone))})</span>: ${items(x, step.reward)}</div>`; }).join('');
    $('questBody').innerHTML = h || '<div class="line muted">Nenhuma entrega de quest no resto deste ato.</div>';
  }
  // ---------- BÔNUS PERMANENTES do ato (data/bonus.js + bonus-lib.js): ganhos e por ganhar; o clique marca à mão ----------
  // Ganho = marcado, passo da rota já passado ou pontos contados no Client.txt (bonus-lib.js). Dourado = a zona em que você está.
  function renderBonus(s) {
    const B = window.BonusLib; if (!B) return;
    const p = B.progress(st.all, s.id, cfg(), st.snap.points || 0);
    $('bonusTag').textContent = `${p.done}/${p.total} · pontos ${p.points}/${p.pointsTotal} · Spirit ${p.spirit}/${p.spiritTotal}`;
    const here = st.snap.lastArea || s.area;
    const act = p.list.filter((b) => b.act === s.act);
    const chip = (b) => `<span class="bchip${b.ok ? ' ok' : ''}${b.area === here ? ' here' : ''}" data-bonus="${esc(b.id)}" title="${esc(b.quest)} · ${esc(b.areaName)} · ${esc(b.text)}${b.ok ? ' · ganho' : ' · por ganhar'}">${b.ok ? '✓' : '○'} ${esc(b.short)} <i>${esc(shortName(b.areaName))}</i></span>`;
    $('bonusBody').innerHTML = act.length ? `<div class="chips">${act.map(chip).join('')}</div>` : '<div class="line muted">Nenhum bônus permanente neste ato.</div>';
    $('bonusBody').querySelectorAll('[data-bonus]').forEach((el) => el.addEventListener('click', () => {
      const b = p.list.find((x) => x.id === el.dataset.bonus); if (!b) return;
      if (st.snap && st.snap.cfg) st.snap.cfg.bonusDone = { ...(cfg().bonusDone || {}), [b.id]: !b.ok };
      window.overlay.setConfig({ bonusDone: { [b.id]: !b.ok } });
      renderBonus(s);
    }));
  }
  function actLevelRange(act) {
    const lv = st.all.filter((x) => x.act === act).map((x) => (AREAS[x.area] || {}).lv).filter((v) => v);
    return lv.length ? { start: Math.min(...lv), end: Math.max(...lv) } : null;
  }
  // Build e regex da loja, condensadas: gems da etapa numa linha, a regex numa caixa, copiar no rodapé.
  function rxBlock(title, gems, rx, foot) {
    return `<div class="rx-block"><div class="line"><b>${esc(title)}</b>${gems ? ` ${gems}` : ''}</div>${rx ? `<div class="rx">${esc(rx)}</div>` : ''}<div class="fold"><span>${foot}</span>${rx ? `<button class="lnk" data-copy="${esc(rx)}">📋 copiar</button>` : ''}</div></div>`;
  }
  function renderRegex(s) {
    const body = $('regexBody');
    let h = '', tag = 'build';
    const b = st.snap.build || {};
    if (b.stages && b.stages.length) {
      const { here, now } = stagesForStep(s);
      const stg = here || now;
      if (stg) {
        tag = `build · ${esc(stg.titulo)}`;
        const g = mainGroup(stg);
        const gems = g ? g.gems.filter((x) => x.liberada !== false).map((x) => esc(x.name)).join(' + ') : '';
        const pk = (stg.pegar || []).filter((x) => x.aqui).map((x) => `${esc(x.name)} (${x.tipo === 'missao' ? 'recompensa de ' + esc(x.npc) : x.tipo === 'compra' ? 'compra de ' + esc(x.npc) : 'drop'})`);
        h += rxBlock('Gems', gems || '—', stageRegex(stg, s), `Regex da loja · Ato ${s.act}${pk.length ? ' · pegar: ' + pk.join(', ') : ''}`);
        if (stg.regex_afixos) h += rxBlock('Afixos do plano', '', stg.regex_afixos, 'caçar upgrade na loja');
      }
    }
    const rxb = ((st.snap.rx || {}).list || []).find((x) => x.path === cfg().regexBuild);
    if (rxb) {
      const r = actLevelRange(s.act);
      const fit = r ? rxb.etapas.filter((e) => e.level <= r.end) : [];
      const e = fit.length ? fit[fit.length - 1] : rxb.etapas[0];
      if (e) {
        if (tag === 'build') tag = `build · etapa L${e.level}`;
        const gems = (e.gems || []).map((g) => esc(g.replace(/~~/g, ''))).join(' · ');
        h += rxBlock(rxb.nome, gems, e.regex || '', `etapa L${e.level}${e.respec ? ' respec' : ''}${r ? ` · zonas ${r.start}-${r.end}` : ''}${e.regex ? '' : ' · sem gear planejada'}`);
      }
    }
    const g = GUIDES[cfg().buildGuide];
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, s.act)) || g.variants[0]);
    if (v && v.regex) h += rxBlock(g.name, '', v.regex, `guia, ${esc(v.title || 'variante')}`);
    $('regexTag').innerHTML = tag;
    body.innerHTML = h || '<div class="line muted">Nenhuma build escolhida. Em ⚙ no overlay: build do Finder, build por etapas (Regex) ou guia de build.</div>';
    wireCopy(body);
  }

  // ---------- REFERÊNCIA: NPCs, checklist, dicas ----------
  function renderNpc(s) {
    const away = transitArea(s);
    const town = [AREAS[away || s.area], AREAS[s.area]].find((x) => x && x.town);
    const act = town ? town.act : s.act;
    const n = (TIPS.npcs || {})[act] || {};
    const who = [n.gamble && `gamble <b>${esc(n.gamble)}</b>`, n.martial && `marcial <b>${esc(n.martial)}</b>`, n.caster && `caster <b>${esc(n.caster)}</b>`, n.extra && esc(n.extra)].filter(Boolean).join(' · ');
    let h = who ? `<div class="ref-row"><span>NPCs do ${'Ato ' + act}: ${who}</span></div>` : '';
    if (town && TIPS.keys) h += `<div class="it-keys">${TIPS.keys.map((x) => `<div class="line small"><span class="k">${esc(x.k)}</span>${esc(x.t)}</div>`).join('')}</div>`;
    $('npcBody').innerHTML = h;
  }
  let setupOpen = false;
  function renderSetup(s) {
    const list = TIPS.setup || [];
    const done = cfg().setupDone || {};
    const left = list.filter((_, i) => !done[i]).length;
    $('setupTitle').textContent = 'Antes de começar';
    $('setupToggle').textContent = setupOpen ? 'esconder ▾' : (left ? `${left} de ${list.length} por fazer ▸` : 'tudo feito ▸');
    $('setupBody').classList.toggle('hidden', !setupOpen || !list.length);
    $('setupBody').innerHTML = list.map((x, i) => `<label class="${done[i] ? 'done' : ''}"><input type="checkbox" data-i="${i}"${done[i] ? ' checked' : ''}><span>${esc(x.t)}${x.why ? `<small>${esc(x.why)}</small>` : ''}</span></label>`).join('');
    $('setupBody').querySelectorAll('input').forEach((cb) => cb.addEventListener('change', () => {
      const d = { ...(cfg().setupDone || {}) }; if (cb.checked) d[cb.dataset.i] = true; else delete d[cb.dataset.i];
      if (st.snap && st.snap.cfg) st.snap.cfg.setupDone = d;
      window.overlay.setConfig({ setupDone: d });
      renderSetup(s);
    }));
  }

  // ---------- PERSONAGEM: a ficha (src/lab/ficha.py via app.js: st.snap.ficha) ----------
  const finderUrl = () => String((cfg().finder || {}).url || 'http://127.0.0.1:8777').replace(/\/+$/, '');
  const iconUrl = (u) => (u ? `${finderUrl()}/api/pob/icon?u=${encodeURIComponent(u)}` : '');
  // O inventário do jogo em células (coluna, linha, largura, altura numa grade de 10 colunas): arma e mão 2 nas pontas,
  // elmo em cima, peitoral no meio com os anéis ao lado, luvas e botas embaixo, cinto sob o peitoral, frascos e charms.
  // Conferido com a tela de inventário do jogo (screenshot do autor, 2026-12-05): frascos nos cantos de baixo (vida sob as
  // luvas, mana sob as botas) e a barra de três charms no centro, sob o cinto; o amuleto à direita do elmo, na metade de baixo.
  // Caixas dos slots medidas na tela de inventário do jogo (captura do autor, 2026-12-05, 829x733; img/inventario.webp é o
  // recorte x 28-800, y 118-725): [x, y, largura, altura] em px da captura original; viram % para escalar com a coluna.
  const ART_CROP = [28, 118, 772, 607];
  const DOLL = { Weapon: [96, 153, 130, 262], Offhand: [614, 153, 130, 262], Helm: [355, 134, 130, 137], Amulet: [517, 259, 68, 72], BodyArmour: [355, 283, 130, 199],
    Ring: [257, 345, 68, 70], Ring2: [517, 345, 68, 70], Ring3: [257, 259, 68, 70], Gloves: [192, 425, 134, 137], Boots: [517, 425, 134, 137], Belt: [355, 494, 130, 68],
    Flask0: [225, 579, 68, 134], Flask1: [548, 579, 68, 134], Charm0: [318, 611, 67, 69], Charm1: [385, 611, 67, 69], Charm2: [452, 611, 67, 69] };
  const SLOT_PT = { Weapon: 'arma', Offhand: 'mão 2', Helm: 'elmo', Amulet: 'amul.', BodyArmour: 'peitoral', Ring: 'anel 1', Ring2: 'anel 2', Ring3: 'anel 3', Gloves: 'luvas', Boots: 'botas', Belt: 'cinto', Flask0: 'frasco', Flask1: 'frasco', Charm0: 'charm', Charm1: 'charm', Charm2: 'charm' };
  const TWO_HANDED = /Quarterstaff|Crossbow|Two Hand|Staff|Spear/i;
  const rar = (it) => 'r-' + String(it.raridade || 'normal').toLowerCase();
  function dollKey(it) { if (it.tipo === 'flask') return 'Flask' + it.x; if (it.tipo === 'charm') return 'Charm' + (it.x - 2); return it.slot; }
  function itemTitle(it) {
    const L = [it.nome || it.base, it.nome ? it.base : null, `${it.raridade}${it.ilvl ? ' · ilvl ' + it.ilvl : ''}${it.corrompido ? ' · corrompido' : ''}`];
    if ((it.requisitos || []).length) L.push('Requer ' + it.requisitos.join(', '));
    (it.implicitos || []).forEach((m) => L.push(m));
    if ((it.explicitos || []).length) L.push('—');
    (it.explicitos || []).forEach((m) => L.push(m));
    (it.encantos || []).forEach((m) => L.push('✦ ' + m));
    if ((it.runas || []).length) L.push('Runas: ' + it.runas.map((r) => r.nome + (r.efeito && r.efeito.length ? ' (' + r.efeito.join('; ') + ')' : '')).join(', '));
    if ((it.concede || []).length) L.push('Concede: ' + it.concede.map((g) => g.nome).join(', '));
    return L.filter(Boolean).join('\n');
  }
  // IDs da árvore 1.0. Uma ficha com itens equipados também funciona sem árvore.
  const UNFURLED_FINGER = 34785, MANIFOLD_MASTER = 50042;
  const WEAPON_SLOT = /^(Weapon|Offhand)([23])?$/;
  const RN = ['', 'I', 'II', 'III'];
  function renderDoll(f) {
    const items = f.equipamento || [];
    const allocated = new Set((f.arvore?.alocados || []).map(Number));
    const byKey = {};
    const filledSets = new Set();
    const ws = st.weaponSet;
    for (const it of items) {
      let k = dollKey(it);
      const m = WEAPON_SLOT.exec(k);
      if (m) {
        const n = Number(m[2] || 1);
        filledSets.add(n);
        if (n !== ws) continue;
        k = m[1];
      }
      if (DOLL[k]) byKey[k] = it;
    }
    const thirdLocked = !filledSets.has(3) && !allocated.has(MANIFOLD_MASTER);
    const weapon = byKey.Weapon;
    const twoHanded = weapon && TWO_HANDED.test(weapon.base || '');
    const charms = items.filter((it) => it.tipo === 'charm').length;
    let h = '';
    const pct = (v, i) => (100 * (v - (i % 2 ? ART_CROP[1] : ART_CROP[0])) / ART_CROP[2 + (i % 2)]).toFixed(2) + '%';
    for (const [k, [x, y, w, hh]] of Object.entries(DOLL)) {
      const it = byKey[k];
      if (k === 'Ring3' && !it && !allocated.has(UNFURLED_FINGER)) continue;
      const style = `left:${pct(x, 0)};top:${pct(y, 1)};width:${(100 * w / ART_CROP[2]).toFixed(2)}%;height:${(100 * hh / ART_CROP[3]).toFixed(2)}%`;
      if (it) {
        // encaixes de runa como no jogo: um círculo por encaixe embaixo do item, com a runa dentro ou vazio (vermelho)
        const bySock = {}; (it.runas || []).forEach((r) => { bySock[r.encaixe] = r; });
        const socks = it.encaixes ? `<span class="socks">${Array.from({ length: it.encaixes }, (_, i) => { const r = bySock[i]; return r ? `<i class="sk" title="${esc(r.nome)}${r.efeito && r.efeito.length ? ': ' + esc(r.efeito.join('; ')) : ''}">${r.icon ? `<img src="${esc(iconUrl(r.icon))}" alt="">` : ''}</i>` : '<i class="sk open" title="Encaixe de runa vazio: qualquer runa ajuda (vida, resistência, atributo)"></i>'; }).join('')}</span>` : '';
        h += `<div class="slot ${rar(it)}${st.selItem === dollKey(it) ? ' sel' : ''}" style="${style}" data-k="${dollKey(it)}" title="${esc(itemTitle(it))}">` +
          (it.icon ? `<img src="${esc(iconUrl(it.icon))}" alt="">` : `<span>${esc(it.base || '')}</span>`) +
          socks + (it.corrompido ? '<i class="corr">✗</i>' : '') + '</div>';
      } else if (ws === 3 && thirdLocked && (k === 'Weapon' || k === 'Offhand')) {
        h += `<div class="slot off" style="${style}" title="Conjunto III indisponível nesta ficha. Requer Manifold Master."><span>${k === 'Weapon' ? 'III · bloqueado' : 'Manifold Master'}</span></div>`;
      } else if ((k === 'Offhand' && twoHanded) || (k.startsWith('Charm') && Number(k.slice(5)) >= Math.max(1, charms))) {   // o jogo desenha três charms; os que o cinto não libera ficam apagados
        h += `<div class="slot off" style="${style}" title="${k === 'Offhand' ? 'arma de duas mãos: não há mão 2' : 'slots de charm dependem do cinto'}"><span>${k === 'Offhand' ? '2 mãos' : ''}</span></div>`;
      } else {
        const lbl = ws > 1 && (k === 'Weapon' || k === 'Offhand') ? SLOT_PT[k] + ' ' + RN[ws] : SLOT_PT[k];
        h += `<div class="slot empty${w < 100 && hh < 100 ? ' one' : ''}" style="${style}" title="Slot vazio (${lbl}): qualquer item já ajuda (vida e resistência)"><span>${lbl}</span></div>`;
      }
    }
    const jewels = items.filter((it) => it.tipo === 'jewel');
    const mini = (it) => `<span class="mini ${rar(it)}" title="${esc(itemTitle(it))}">${it.icon ? `<img src="${esc(iconUrl(it.icon))}" alt="">` : ''}${esc(it.nome || it.base)}</span>`;
    let extra = '';
    $('wset').innerHTML = [1, 2, 3].map((n) => {
      const empty = !filledSets.has(n);
      const title = n === 3 && thirdLocked ? 'Prévia do conjunto III · requer Manifold Master'
        : 'Ver conjunto ' + RN[n] + (empty ? ' · vazio' : '');
      return `<button data-ws="${n}" aria-pressed="${ws === n}" class="${ws === n ? 'on' : ''}${empty ? ' none' : ''}" title="${title}">${RN[n]}</button>`;
    }).join('');
    if (jewels.length) extra += `<span>joias na árvore (${jewels.length}):</span>${jewels.map(mini).join('')}`;
    return `<div class="doll"><img class="bg" src="img/inventario.webp" alt="" draggable="false">${h}</div>${extra ? `<div class="doll-extra">${extra}</div>` : ''}`;
  }
  function renderItemDetail(f) {
    const box = $('itemDetail');
    const it = (f.equipamento || []).find((x) => dollKey(x) === st.selItem);
    box.classList.toggle('hidden', !it);
    if (!it) return;
    const li = (arr, cls) => (arr || []).map((m) => `<div class="${cls}">${esc(m)}</div>`).join('');
    box.innerHTML = `<div class="nm ${rar(it)}">${esc(it.nome || it.base)}</div><div class="bs">${esc(it.nome ? it.base + ' · ' : '')}${esc(it.raridade)}${it.ilvl ? ' · ilvl ' + it.ilvl : ''}${(it.requisitos || []).length ? ' · requer ' + esc(it.requisitos.join(', ')) : ''}${it.corrompido ? ' · <span style="color:#d20000">corrompido</span>' : ''}</div>` +
      li(it.implicitos, 'imp') + ((it.implicitos || []).length && (it.explicitos || []).length ? '<hr>' : '') + li(it.explicitos, 'exp') + li(it.encantos, 'ench') +
      (it.runas || []).map((r) => `<div class="rune">${r.icon ? `<img src="${esc(iconUrl(r.icon))}" alt="">` : ''}${esc(r.nome)}${r.efeito && r.efeito.length ? ': ' + esc(r.efeito.join('; ')) : ''}</div>`).join('') +
      (it.encaixes && (it.runas || []).length < it.encaixes ? `<div style="color:var(--red)">${it.encaixes - it.runas.length} encaixe(s) de runa vazio(s)</div>` : '') +
      (it.concede || []).map((g) => `<div class="grant">${g.icon ? `<img src="${esc(iconUrl(g.icon))}" alt="">` : ''}concede ${esc(g.nome)}</div>`).join('');
  }
  function renderStats(f) {
    const m = f.medidas || {};
    const num = (k) => Number(m[k]) || 0;
    const r0 = (k) => Math.round(num(k));
    const tile = (k, v, cls, extra) => `<div class="tile ${cls || ''}"><div class="k">${k}</div><div class="v">${v}</div>${extra || ''}</div>`;
    let h = tile('Vida', r0('Life'), 't-life') + tile('Escudo', r0('EnergyShield'), 't-es') + tile('Mana', r0('Mana') || r0('ManaUnreserved'), 't-mana') +
      tile('Spirit', `${r0('SpiritUnreserved')}<small>de ${r0('Spirit')}</small>`, 't-spirit');
    const move = m.EffectiveMovementSpeedMod ? Math.round((Number(m.EffectiveMovementSpeedMod) - 1) * 100) : 0;
    h += `<div class="row2">${tile('Armadura', r0('Armour'), 'sm')}${tile('Evasão', r0('Evasion'), 'sm')}${tile('Bloqueio', r0('BlockChance') + '%', 'sm')}${tile('Movimento', (move >= 0 ? '+' : '') + move + '%', 'sm' + (move <= 0 ? ' warn' : ''))}</div>`;
    h += '<div class="attrs">' + [['Força', 'Str'], ['Destreza', 'Dex'], ['Inteligência', 'Int']].map(([k, a]) => {
      const got = r0(a), need = r0('Req' + a);
      return tile(k, got, 'sm' + (got < need ? ' low' : ''), `<div class="req">${got < need ? 'faltam ' + (need - got) + ' para ' : 'exige '}${need}</div>`);
    }).join('') + '</div>';
    h += '<div class="res">' + [['Fogo', 'FireResist', 't-fire'], ['Gelo', 'ColdResist', 't-cold'], ['Raio', 'LightningResist', 't-light'], ['Caos', 'ChaosResist', 't-chaos']].map(([k, a, c]) => {
      const v = r0(a);
      return tile(k, v + '%', c + (v < 0 ? ' low' : v < 40 ? ' warn' : ''));
    }).join('') + '</div>';
    $('charStats').innerHTML = h;
  }
  // gems abertas (extras à vista); a lista é reconstruída a cada ficha
  st.gemOpen = st.gemOpen || new Set();
  function renderGems(f) {
    st.lastF = f;
    const all = f.gems || [];
    const main = f.skill_principal;
    // 4 gems por página, na altura do inventário (pedido do autor, 2026-12-07: não deixar o espaço sob o inventário vazio)
    const pages = Math.max(1, Math.ceil(all.length / GEMS_PER_PAGE));
    st.gemPage = Math.min(Math.max(0, st.gemPage || 0), pages - 1);
    const gems = all.slice(st.gemPage * GEMS_PER_PAGE, (st.gemPage + 1) * GEMS_PER_PAGE);
    $('gemPager').innerHTML = pages > 1 ? `<span class="muted">${all.length} gems</span><button class="icon small" data-pg="-1"${st.gemPage ? '' : ' disabled'} title="Página anterior">‹</button><b>${st.gemPage + 1}/${pages}</b><button class="icon small" data-pg="1"${st.gemPage < pages - 1 ? '' : ' disabled'} title="Próxima página">›</button>` : '';
    $('gemPager').querySelectorAll('[data-pg]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); st.gemPage += Number(b.dataset.pg); renderGems(st.lastF); }));
    $('charGems').innerHTML = gems.length ? gems.map((g) => {
      const sups = (g.supports || []).map((x) => `<img src="${esc(iconUrl(x.icon))}" alt="" title="${esc(x.nome)}${x.nivel ? ' (nível ' + esc(x.nivel) + ')' : ''}">`).join('') +
        Array.from({ length: g.vazios || 0 }, () => '<span class="hole" title="Encaixe de support vazio: um Jeweller\'s Orb ou uma gema bruta de suporte">○</span>').join('');
      const p = g.pob;
      const ws = p && p.set === 2 ? ' · <i class="ws" title="Medido com o segundo conjunto de armas (set II): é o que dá mais a esta skill; no jogo cada skill usa o conjunto a que está presa">set II</i>' : '';
      const j = p && p.jogo;
      // com hit: os números como a tela de Skills do jogo (sem inimigo, sem selos/repetições) e, embaixo, o PoB contra o inimigo da faixa
      const dps = j ? `<div class="gd" title="Como a tela de Skills do jogo: dano sem inimigo, hit médio com crítico, DPS = hit × lances por segundo. Embaixo, o PoB contra o inimigo da faixa (armadura, resistência, exposure) com selos e repetições. Clique para os extras."><b>${fmtN(j.dps)}</b> dps<small title="hit ${j.min}–${j.max}">${fmtN(j.hit)}/hit · ${p.por_segundo}/s${ws}</small><small class="pb">PoB vs inimigo: ${fmtN(p.dps)}</small></div>`
        : p ? `<div class="gd" title="PoB 2 headless: config da faixa, inimigo padrão, sem cargas. 0 pode ser skill que o PoB não modela.${p.dot ? ' Inclui ' + fmtN(p.dot) + ' de dano contínuo.' : ''} Clique para os extras."><b>${fmtN(p.dps)}</b> dps<small>${fmtN(p.hit)}/hit · ${p.por_segundo}/s${ws}</small></div>`
        : '<div class="gd muted" title="Sem medida do PoB para esta gem">—</div>';
      const open = p && (p.extras || []).length && st.gemOpen.has(g.nome);
      const extras = open ? `<div class="gem-x">${p.extras.map((e) => `<span class="k">${esc(e[0])}</span><span class="v">${esc(e[1])}</span>`).join('')}</div>` : '';
      return `<div class="gem-row${p && (p.extras || []).length ? ' has-x' : ''}${open ? ' open' : ''}" data-gem="${esc(g.nome)}"><img class="g" src="${esc(iconUrl(g.skill_icon || g.icon))}" alt="" title="${esc(g.tags || '')}"><div class="gi"><div class="gn">${esc(g.nome)}${g.nome === main ? '<span class="main">principal</span>' : ''}</div>` +
        `<div class="gm" title="${(g.supports || []).length} de ${g.encaixes} supports${g.vazios ? ', ' + g.vazios + ' encaixe(s) vazio(s)' : ''}">nível ${esc(g.nivel || '?')}${g.custo ? ' · ' + esc(g.custo) : ''}</div><div class="sups">${sups}</div></div>${dps}</div>${extras}`;
    }).join('') : '<div class="line muted">Sem gems no JSON do personagem.</div>';
    $('charGems').querySelectorAll('.gem-row.has-x').forEach((row) => row.addEventListener('click', () => {
      const name = row.getAttribute('data-gem');
      if (st.gemOpen.has(name)) st.gemOpen.delete(name); else st.gemOpen.add(name);
      if (st.lastF) renderGems(st.lastF);
    }));
    syncGemHeight();
  }
  const GEMS_PER_PAGE = 4;
  // a lista de gems tem a altura do inventário quando as duas estão lado a lado (empilhadas: altura livre)
  function syncGemHeight() {
    const d = $('charDoll'), g = $('charGems');
    const side = d.offsetHeight && g.getBoundingClientRect().left >= d.getBoundingClientRect().right;
    g.style.height = side ? d.offsetHeight + 'px' : '';
    g.classList.toggle('fit', !!side);
  }
  if (window.ResizeObserver) new ResizeObserver(() => syncGemHeight()).observe($('charDoll'));
  // seletor da build a seguir (a mesma lista do ⚙: /api/pob/stages/builds); só reconstrói quando a lista ou a escolha mudam
  let buildSig = '';
  function renderBuildSelect() {
    const sel = $('panelBuild');
    const all = st.snap.builds || [];
    const list = all.filter((b) => !/^Snapshot /.test(b.nome || ''));   // os Snapshot*.xml são o personagem, não um plano
    const snaps = all.filter((b) => /^Snapshot /.test(b.nome || ''));
    const want = (cfg().finder || {}).build || '';
    const sig = list.map((b) => b.path).join('|') + '#' + want;
    if (sig === buildSig) return;
    buildSig = sig;
    sel.innerHTML = '<option value="">— só os alvos do juiz —</option>' + list.map((b) => `<option value="${esc(b.path)}" title="${esc(b.path)}">${esc(b.nome)}${b.classe ? ' · ' + esc(b.classe) : ''}</option>`).join('') +
      '<optgroup label="gerar etapas (lab stages, uns 30 s)"><option value="__gen__">⚙ da build atual do Finder (a última carregada na página dele)</option>' +
      snaps.map((b) => `<option value="__gen__:${esc(b.path)}">⚙ de ${esc(b.nome)}</option>`).join('') + '</optgroup>';
    if (want && !list.some((b) => b.path === want)) sel.innerHTML += `<option value="${esc(want)}">${esc(want.split(/[\\/]/).pop().replace(/\.loadouts\.xml$/, ''))} (não achei o arquivo)</option>`;
    sel.value = want;
  }
  // seletor do personagem da ficha (conta GGG pela sessão do PoB 2); vazio = o do levelup do Client.txt
  let charSig = '';
  function renderCharSelect() {
    const sel = $('panelChar');
    // o marcado como atual na conta primeiro, depois por liga e nível; a classe vem com o índice da ascendência (Witch3)
    const list = (st.snap.chars || []).slice().sort((a, b) => (b.atual ? 1 : 0) - (a.atual ? 1 : 0) || String(a.liga || '').localeCompare(String(b.liga || '')) || (b.nivel || 0) - (a.nivel || 0));
    const want = st.snap.fichaChar || '';
    const auto = st.snap.playerName ? `auto (Client.txt: ${st.snap.playerName})` : 'auto (Client.txt)';
    const sig = list.map((c) => c.nome + c.nivel).join('|') + '#' + want + '#' + auto + '#' + (st.snap.charsError || '');
    if (sig === charSig) return;
    charSig = sig;
    sel.innerHTML = `<option value="">${esc(auto)}</option>` + list.map((c) => `<option value="${esc(c.nome)}" title="${esc(c.liga || '')}">${c.atual ? '● ' : ''}${esc(c.nome)} · ${esc(String(c.classe || '').replace(/\d+$/, ''))} L${esc(c.nivel || '?')} · ${esc(String(c.liga || '').replace(/ \(PL\d+\)$/, ''))}</option>`).join('');
    if (want && !list.some((c) => c.nome === want)) sel.innerHTML += `<option value="${esc(want)}">${esc(want)}</option>`;
    if (!list.length && st.snap.charsError) sel.innerHTML += `<option value="" disabled>(conta GGG: ${esc(st.snap.charsError)})</option>`;
    sel.value = want;
  }
  // seletor do guia de build (guides.js: importados do Mobalytics e escritos à mão)
  let guideSig = '';
  function renderGuideSelect() {
    const sel = $('panelGuide');
    const want = cfg().buildGuide || '';
    const sig = Object.keys(GUIDES).join('|') + '#' + want;
    if (sig === guideSig) return;
    guideSig = sig;
    sel.innerHTML = '<option value="">— nenhum —</option>' + Object.keys(GUIDES).map((k) => `<option value="${esc(k)}" title="${esc(GUIDES[k].url || '')}">${esc(GUIDES[k].name)}${GUIDES[k].cls ? ' · ' + esc([GUIDES[k].cls, GUIDES[k].asc].filter(Boolean).join(' ')) : ''}</option>`).join('');
    if (want && !GUIDES[want]) sel.innerHTML += `<option value="${esc(want)}">${esc(want)} (não achei no guides.js)</option>`;
    sel.value = want;
  }
  const fmtN = (n) => Number(n || 0).toLocaleString('pt-BR');
  function renderChar() {
    renderBuildSelect();
    renderCharSelect();
    renderGuideSelect();
    const F = st.snap.ficha || {};
    const f = F.data;
    const when = $('charWhen');
    if (!f) {
      $('charTag').textContent = F.loading ? 'baixando…' : 'sem ficha';
      when.textContent = '';
      $('charHead').innerHTML = F.loading ? '<div class="line">Baixando o personagem da conta GGG e medindo no PoB… (até 20 s na primeira vez: o motor do Finder sobe)</div>'
        : `<div class="line">${F.error ? '⚠ ' + esc(F.error) : 'Nenhuma ficha ainda.'}</div><div class="line muted small">⤓ atualizar baixa o personagem da conta GGG com a sessão do PoB 2 (conta autorizada no PoB: Import from website → Authorize) pelo Finder aberto, grava o Snapshot e mede. Depois a ficha atualiza sozinha ao subir de nível e ao entrar na cidade.</div>`;
      $('charStats').innerHTML = ''; $('charDoll').innerHTML = ''; $('wset').innerHTML = ''; $('charGems').innerHTML = ''; $('itemDetail').classList.add('hidden');
      return;
    }
    const P = { ...(f.personagem || {}) };
    if (st.dollOwner !== P.nome) {
      st.dollOwner = P.nome;
      st.weaponSet = 1;
      st.selItem = null;
    }
    if (P.ascendencia === 'None') P.ascendencia = null;   // sem ascensão ainda: o PoB manda o texto "None"
    $('charTag').textContent = F.loading ? 'atualizando…' : (f.cache ? 'última ficha gravada' : 'ficha de agora');
    const mins = f.cache ? f.minutos : Math.max(0, Math.round((Date.now() - (F.at || Date.now())) / 60000));
    when.textContent = `${f.quando ? 'baixada ' + String(f.quando).replace('T', ' ').slice(0, 16) : ''}${mins > 0 ? ' · há ' + mins + ' min' : ''}${F.error ? ' · ⚠ ' + F.error : ''}`;
    when.title = F.error || '';
    const live = st.snap.playerLevel && P.nivel && st.snap.playerLevel > P.nivel ? ` <span class="lg">(no jogo já é <b>L${st.snap.playerLevel}</b>)</span>` : '';
    $('charHead').innerHTML = `<span class="nm">${esc(P.nome || '?')}</span><span class="cl">${esc(P.ascendencia || P.classe || '')}${P.ascendencia && P.classe ? ' <span class="lg">(' + esc(P.classe) + ')</span>' : ''}</span><span class="lv">L${esc(P.nivel || '?')}</span>${live}` +
      `<span class="lg">${esc(P.liga || '')}${f.etapa ? ' · ' + esc(f.etapa) : ''}</span>`;
    renderStats(f);
    $('charDoll').innerHTML = renderDoll(f); fitDoll(); wireSlots(f);
    renderItemDetail(f);
    renderGems(f);
  }
  // A célula do inventário cresce com a largura da coluna (10 colunas + 9 vãos), até 100 px: o pedido do autor
  // (2026-12-05) foi aproveitar o espaço da coluna em vez de ficar com os itens em 42 px.
  function fitDoll() {
    const box = $('charDoll'); if (!box) return;
    const w = box.clientWidth; if (!w) return;
    const cell = Math.max(30, Math.min(80, Math.floor(Math.min(w, 640) * 65 / 772)));   // uma célula do jogo = 65 px numa imagem de 772
    box.style.setProperty('--cell', cell + 'px');
  }
  if (window.ResizeObserver) new ResizeObserver(fitDoll).observe(document.body);
  window.addEventListener('resize', fitDoll);
  function wireSlots(f) {
    $('charDoll').querySelectorAll('.slot[data-k]').forEach((el) => el.addEventListener('click', () => { st.selItem = st.selItem === el.dataset.k ? null : el.dataset.k; $('charDoll').innerHTML = renderDoll(f); renderItemDetail(f); wireSlots(f); }));
    $('wset').querySelectorAll('button').forEach((el) => el.addEventListener('click', () => {
      const next = Number(el.dataset.ws);
      if (next === st.weaponSet) return;
      if (WEAPON_SLOT.test(st.selItem)) st.selItem = null;
      st.weaponSet = next;
      $('charDoll').innerHTML = renderDoll(f);
      fitDoll();
      renderItemDetail(f);
      wireSlots(f);
    }));
  }

  // ---------- PREVIEW DE ITEM: o item copiado do jogo contra o equipado, medido no PoB (app.js previewItem -> snap.itemPreview) ----------
  function renderItemPreview() {
    const box = $('itemPreview'); const P = st.snap.itemPreview || {};
    const btn = $('itemPaste'); btn.disabled = !!P.loading; btn.textContent = P.loading ? '⏳ medindo no PoB…' : '📋 comparar item copiado';
    if (!P.data && !P.error && !P.loading) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    if (P.loading) { box.innerHTML = '<div class="muted">Equipando o item no Snapshot e medindo no PoB 2 (antes e depois)…</div>'; return; }
    if (P.error) { box.innerHTML = `<div class="warn">${esc(P.error)}</div><div class="ip-src"><button class="lnk" id="ipClose">fechar</button></div>`; $('ipClose').addEventListener('click', () => cmd({ a: 'itemPreviewClear' })); return; }
    const d = P.data; const it = d.item || {}; const eq = ((st.snap.ficha || {}).data || {}).equipamento || [];
    const fmt = (v) => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('pt-BR') : String(Math.round(v * 10) / 10);
    const slots = (d.slots || []).map((s) => {
      const cur = eq.find((x) => x.slot === s.slot_ggg);
      const changed = (s.medidas || []).filter((m) => m.delta), same = (s.medidas || []).filter((m) => !m.delta);
      const rows = changed.map((m) => `<tr><td class="n">${esc(m.nome)}</td><td class="v">${fmt(m.antes)} → ${fmt(m.depois)}</td><td class="d ${m.delta > 0 ? 'up' : 'down'}">${m.delta > 0 ? '▲ +' : '▼ '}${fmt(m.delta)}</td></tr>`).join('') +
        (same.length ? `<tr><td class="n same" colspan="3">igual: ${esc(same.map((m) => m.nome).join(', '))}</td></tr>` : '');
      const ju = (s.juiz || []).filter((j) => j.estado_antes !== j.estado_depois).map((j) => `<div class="ju">juiz · ${esc(j.nome)}: ${esc(j.estado_antes)} → <b>${esc(j.estado_depois)}</b> (alvo ${esc(j.alvo)})</div>`).join('');
      return `<div class="ip-slot"><div class="ip-k">${cur ? `no lugar de <b>${esc(cur.nome || cur.base)}</b>` : 'num slot <b>vazio</b>'} (${esc(SLOT_PT[s.slot_ggg] || s.slot)})</div>` +
        `<div class="ip-sum"><span class="up">${s.melhora} sobe${s.melhora === 1 ? '' : 'm'}</span> · <span class="down">${s.piora} desce${s.piora === 1 ? '' : 'm'}</span>${!s.melhora && !s.piora ? ' · <span class="same">nada muda no PoB</span>' : ''}</div>` +
        `<table>${rows}</table>${(s.avisos || []).map((a) => `<div class="warn">⚠ ${esc(a)}</div>`).join('')}${ju}</div>`;
    }).join('');
    box.innerHTML = `<div class="ip-head"><span class="nm r-${esc(String(it.raridade || 'normal').toLowerCase())}">${esc(it.nome || it.base || 'item')}</span><span class="bs">${esc(it.nome ? it.base + ' · ' : '')}${esc(it.raridade || '')}${it.ilvl ? ' · ilvl ' + it.ilvl : ''}</span><span class="spacer"></span><button class="lnk" id="ipClose">fechar</button></div>` +
      slots + `<div class="ip-src">${esc(d.fonte || '')}${d.etapa ? ' · ' + esc(d.etapa) : ''}</div>`;
    $('ipClose').addEventListener('click', () => cmd({ a: 'itemPreviewClear' }));
  }

  // ---------- URGENTE: as duas linhas do Consertar mais longe do alvo ----------
  // detalhes: as 2 primeiras linhas à vista, o resto dobrado (aberto continua aberto na próxima pintura)
  const urOpen = new Set();
  // classe de cada build por etapas (linha "Classe:" do etapas.md, pela pasta): a build seguida de outra classe não vira alerta
  let stageClasses = null, stageAt = 0;
  function stageClassOf(p) {
    if (window.overlay.stagesList && Date.now() - stageAt > 300000) {
      stageAt = Date.now();
      window.overlay.stagesList().then((r) => {
        stageClasses = {};
        (r.builds || []).forEach((b) => { if (b.classe) stageClasses[b.pasta] = b.classe; });
        renderUrgent();
      }).catch(() => {});
    }
    const m = /[\\/]([^\\/]+)[\\/][^\\/]+$/.exec(p || '');
    return (m && stageClasses && stageClasses[m[1]]) || '';
  }
  function urDetails(r) {
    const d = (r.detalhe || []).map((x) => `<div class="ur-det">${esc(x)}</div>`);
    if (d.length <= 3) return d.join('');
    return d.slice(0, 2).join('') + `<details class="ur-more" data-k="${esc(r.nome)}"${urOpen.has(r.nome) ? ' open' : ''}><summary>mais ${d.length - 2}</summary>${d.slice(2).join('')}</details>`;
  }
  document.addEventListener('toggle', (e) => {
    const k = e.target && e.target.dataset && e.target.dataset.k;
    if (k !== undefined && e.target.classList.contains('ur-more')) { if (e.target.open) urOpen.add(k); else urOpen.delete(k); }
  }, true);
  function renderUrgent() {
    const F = st.snap.ficha || {}, X = st.snap.fix || {};
    const f = F.data;
    const rows = f ? (f.urgente || []) : ((X.data && X.data.consertar) || []).filter((r) => r.estado === 'longe' || r.estado === 'médio').slice(0, 2);
    const src = f || X.data;
    $('urgentTag').textContent = src ? (src.etapa ? `contra ${src.etapa}` : 'o que está mais longe do alvo') : 'sem medida';
    if (!src) { $('urgentBody').innerHTML = `<div class="line muted">${F.loading || X.loading ? 'Medindo…' : 'Sem ficha: ⤓ atualizar no Personagem.'}</div>`; return; }
    const P = (f && f.personagem) || {};
    const want = (cfg().finder || {}).build || '';
    const bcls = stageClassOf(want).split(/[ (]/)[0];
    const pcls = String(P.classe || '').replace(/\d+$/, '');
    $('urgentCard').classList.toggle('calm', false);
    if (bcls && pcls && bcls.toLowerCase() !== pcls.toLowerCase()) {
      const same = Object.entries(stageClasses || {}).filter(([, c]) => c.split(/[ (]/)[0].toLowerCase() === pcls.toLowerCase()).map(([n]) => ({ nome: n }));
      $('urgentBody').innerHTML = `<div class="ur-row fx-medio"><div class="ur-top"><span class="ur-nm">A build seguida é de ${esc(bcls)}; o personagem é ${esc(pcls)}</span></div>` +
        `<div class="ur-how">Os alvos dela (nós, gems) não valem para este personagem. Troque em <b>seguir</b>, no cartão Personagem${same.length ? `: ${same.map((b) => esc(b.nome)).join(', ')}` : ' (nenhuma build de ' + esc(pcls) + ' na pasta builds-teste)'}.</div></div>`;
      return;
    }
    if (!rows.length) $('urgentCard').classList.add('calm');
    if (!rows.length) { $('urgentBody').innerHTML = `<div class="ur-ok">✓ Nada longe do alvo<small>${(src.em_dia || []).length} linha(s) em dia · ${(src.consertar || []).length} perto do alvo (Consertar completo em Referência)</small></div>`; return; }
    $('urgentBody').innerHTML = rows.map((r) => {
      const pct = Math.round((1 - r.distancia) * 100);
      return `<div class="ur-row fx-${r.estado === 'médio' ? 'medio' : 'longe'}"><div class="ur-top"><span class="ur-nm">${esc(r.nome)}</span><span class="ur-val">${esc(r.atual)} <small>de ${esc(r.alvo)}</small></span></div>` +
        `<div class="fx-bar"><i style="width:${pct}%"></i></div>${urDetails(r)}<div class="ur-how">${esc(r.como)}</div></div>`;
    }).join('') + `<div class="fold"><span>${(src.consertar || []).length - rows.length} outra(s) linha(s) e ${(src.em_dia || []).length} em dia</span><span class="muted small">alvos: ${src.etapa && src.etapa.includes('juiz') ? 'metas por faixa do juiz (método, não regra do jogo)' : 'a etapa do plano'}</span></div>`;
  }

  // ---------- REGEX da loja (barra de baixo): genérico, cidade, nível, build ----------
  // Tokens no estilo do poe2.re e do `stages.VENDOR_TOKENS` do Finder, presos ao texto do afixo ("life" acendia todo
  // frasco, "phys" toda arma pela linha base "Physical Damage"), escolhidos pelas categorias de gearing (data/items.js)
  // que já rolam no nível: a busca da loja aceita regex entre aspas; `|` separa alternativas, `\d` é um dígito.
  const CAT_TOKEN = { Life: '\\d.+m life', Res: 're res|ld res|ng res', 'All res': 'l ele', Boots: 'ent sp', Chaos: 'os res', Spirit: 'spirit', Weapon: 'to \\d+ ph', '+Skills': 'vel of all', 'Weapon +skills': 'vel of all', Gloves: 'ck spe' };
  const quoteRx = (toks) => (toks.length ? `"${toks.join('|')}"` : '');
  const GENERIC_RX = quoteRx(['\\d.+m life', 'ent sp', 'l ele', 're res', 'ld res', 'ng res']);
  function levelRegex(lv) {
    const toks = [];
    (ITEMS.summary || []).forEach((cat) => {
      const tk = CAT_TOKEN[cat];
      if (tk && ITEMS.thresholds.some((t) => t.cat === cat && t.lv <= lv + 2)) tk.split('|').forEach((x) => { if (!toks.includes(x)) toks.push(x); });
    });
    return quoteRx(toks);
  }
  function buildRegexOf(s) {
    const b = st.snap.build || {};
    if (b.stages && b.stages.length) {
      const { here, now } = stagesForStep(s);
      const stg = here || now;
      if (stg && stageRegex(stg, s)) return { rx: stageRegex(stg, s), foot: `gerada pelo Finder: ${stg.titulo} da build seguida · ato ${s.act}` };
    }
    const rxb = ((st.snap.rx || {}).list || []).find((x) => x.path === cfg().regexBuild);
    if (rxb) {
      const r = actLevelRange(s.act);
      const fit = r ? rxb.etapas.filter((e) => e.level <= r.end) : [];
      const e = fit.length ? fit[fit.length - 1] : rxb.etapas[0];
      if (e && e.regex) return { rx: e.regex, foot: `gerada pelo Finder: ${rxb.nome} · etapa L${e.level}` };
    }
    const g = GUIDES[cfg().buildGuide];
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, s.act)) || g.variants[0]);
    if (v && v.regex) return { rx: v.regex, foot: `escrita por ${g.author || 'o autor'} no guia (sem build seguida)` };
    return { rx: '', foot: 'sem build escolhida (seguir, no cartão Personagem)' };
  }
  // cada modo diz de onde vem a regex: o overlay gera Genérico, Cidade e Nível; o Finder gera a da build seguida; o autor
  // do guia escreve a do modo Guia (a mesma do cartão Guia de build). O HUD do jogo mostra a do modo escolhido aqui.
  const RX_MODES = [['generico', 'Genérico'], ['cidade', 'Cidade'], ['nivel', 'Nível'], ['build', 'Build'], ['guia', 'Guia']];
  function guideRegexOf(s) {
    const g = GUIDES[cfg().buildGuide];
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, s.act)) || g.variants[0]);
    return v && v.regex ? { rx: v.regex, foot: `escrita por ${g.author || 'o autor'} no guia · ${v.title || 'ato ' + s.act}` } : null;
  }
  function renderRegexBar(s) {
    const away = transitArea(s);
    const a = AREAS[away || s.area] || {};
    const zoneLv = a.lv || (actLevelRange(s.act) || {}).start || 1;
    const lvl = st.snap.playerLevel || zoneLv;
    const guia = guideRegexOf(s);
    const modes = RX_MODES.filter(([m]) => m !== 'guia' || guia);
    const mode = modes.some(([m]) => m === (cfg().panel || {}).regexMode) ? cfg().panel.regexMode : 'cidade';
    const opts = {
      generico: { rx: GENERIC_RX, foot: 'gerada pelo overlay: vida, velocidade e resistências, em qualquer loja' },
      cidade: { rx: levelRegex(zoneLv), foot: `gerada pelo overlay: afixos que rolam no ilvl ${zoneLv} (ato ${s.act}${a.town ? ', cidade' : ''})` },
      nivel: { rx: levelRegex(lvl), foot: `gerada pelo overlay: o que você já pode usar no L${lvl}` },
      build: buildRegexOf(s),
      guia: guia || { rx: '', foot: '' }
    };
    $('rxModes').innerHTML = modes.map(([m, l]) => `<button class="${m === mode ? 'on' : ''}" data-m="${m}">${l}${m === 'cidade' ? ' · Ato ' + s.act : m === 'nivel' ? ' · L' + lvl : ''}</button>`).join('');
    $('rxModes').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const p = cfg().panel || {};
      if (st.snap && st.snap.cfg) st.snap.cfg.panel = { ...p, regexMode: b.dataset.m };
      window.overlay.setConfig({ panel: { regexMode: b.dataset.m } });
      renderRegexBar(cur());
    }));
    const o = opts[mode];
    const t = $('rxText');
    t.textContent = o.rx || o.foot;
    t.classList.toggle('none', !o.rx);
    $('rxFoot').textContent = o.rx ? `${o.foot} · ${o.rx.length} caracteres` : '';
    $('rxFoot').title = $('rxFoot').textContent;
    $('rxCopy').dataset.copy = o.rx || '';
    $('rxCopy').disabled = !o.rx;
    // a mesma regex vai para o HUD do jogo, que a mostra e copia com Ctrl+Alt+R
    if (window.overlay.regexCurrent) window.overlay.regexCurrent({ rx: o.rx || '', modo: (RX_MODES.find(([m]) => m === mode) || [])[1] || '' });
  }

  // ---------- comuns ----------
  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 4000);
  }
  function wireCopy(root) {
    root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      await window.overlay.copyText(b.dataset.copy);
      showToast('Regex copiada: cole na busca da loja (Ctrl+F no vendor)');
    }));
  }
  function applyVisuals() {
    const p = cfg().panel || {};
    document.documentElement.style.fontSize = `${Math.round(15 * (p.fontScale || 1))}px`;
  }

  // ---------- FAIXAS POR ATO: "Dinheiro agora" (data/trade.js) e "Liga" (data/league.js) ----------
  // Faixa larga entre a trilha do ato e as colunas: aparece a partir do ato de cada item e fica até ser marcada feita.
  // Clique num item abre o passo a passo (`como`) e o porquê; ✓ marca feito (localStorage); ↺ mostra de novo.
  const BANDS = [
    { box: 'tradeBanner', data: window.TRADE || [], key: 'poe2rush.tradeDone', title: 'Dinheiro agora', open: 'tradeOpen',
      icons: { guardar: '🔒', vender: '💰', virar: '⇄' } },
    { box: 'leagueBanner', data: window.LEAGUE || [], key: 'poe2rush.leagueDone', title: 'Liga', open: 'leagueOpen',
      icons: { liga: '⚑', reforja: '⚒', batalha: '⚔' } },
  ];
  const bandDone = (b) => { try { return new Set(JSON.parse(localStorage.getItem(b.key) || '[]')); } catch (_) { return new Set(); } };
  function renderBand(b, s) {
    const box = $(b.box);
    if (!box) return;
    const done = bandDone(b);
    const act = s.act || 1;
    const open = b.data.filter((x) => x.desde <= act && (x.ate == null || act <= x.ate) && !done.has(x.id));
    box.classList.toggle('hidden', !open.length);
    if (!open.length) { box.innerHTML = ''; return; }
    // o item do ato atual primeiro: é o que acabou de abrir
    open.sort((x, y) => y.desde - x.desde);
    box.innerHTML = `<span class="tb-k">${esc(b.title)}</span>` + open.map((x) =>
      `<span class="tb-it${x.desde === act ? ' novo' : ''}${st[b.open] === x.id ? ' open' : ''}" data-tb="${esc(x.id)}" title="Clique: como fazer"><i>${b.icons[x.tipo] || '•'}</i>${esc(x.t)}` +
      `<button class="tb-ok" data-done="${esc(x.id)}" title="Feito: some da faixa (volta com ↺ no fim)">✓</button></span>`).join('') +
      (done.size ? `<button class="tb-reset lnk" title="Mostrar de novo os itens marcados feitos">↺ ${done.size}</button>` : '') +
      `<span class="tb-hint muted">clique num item = como fazer · ✓ = feito</span>`;
    const sel = open.find((x) => x.id === st[b.open]);
    if (sel) box.innerHTML += `<div class="tb-how"><b>${esc(sel.t)}</b>${(sel.como || []).length ? `<ol>${sel.como.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>` : ''}<div class="muted">Por quê: ${esc(sel.why)}</div></div>`;
    box.querySelectorAll('[data-tb]').forEach((el) => el.addEventListener('click', (e) => {
      if (e.target.closest('.tb-ok')) return;
      st[b.open] = st[b.open] === el.dataset.tb ? null : el.dataset.tb; renderBand(b, s);
    }));
    box.querySelectorAll('[data-done]').forEach((el) => el.addEventListener('click', () => {
      const d = bandDone(b); d.add(el.dataset.done); localStorage.setItem(b.key, JSON.stringify([...d])); renderBand(b, s);
    }));
    const r = box.querySelector('.tb-reset');
    if (r) r.addEventListener('click', () => { localStorage.removeItem(b.key); renderBand(b, s); });
  }
  function renderTrade(s) { BANDS.forEach((b) => renderBand(b, s)); }

  function render() {
    if (!st.snap) return;
    rebuild();
    const s = cur();
    if (!s) return;
    st.tab = (cfg().panel || {}).tab || st.tab;
    applyVisuals();
    renderTop(s); renderStrip(s); renderTrade(s);
    renderHere(s); renderNow(s); renderBuss(s);
    $('nextToggle').textContent = st.nextOpen ? 'esconder ▾' : 'mostrar ▸'; $('nextWrap').classList.toggle('hidden', !st.nextOpen);
    if (st.nextOpen) { renderNext(s); renderSkips(s); }
    renderChar(); renderItemPreview(); renderUrgent(); renderGuia(s);
    renderItems(s); renderQuests(s); renderBonus(s);
    $('mapToggle').textContent = st.mapOpen ? 'esconder ▾' : 'mostrar ▸'; $('mapWrap').classList.toggle('hidden', !st.mapOpen);
    if (st.mapOpen) renderActMap(s);
    renderDetails(s); renderRegex(s); renderNpc(s); renderSetup(s);
    renderRegexBar(s);
  }

  function wire() {
    $('btnPrev').addEventListener('click', () => cmd({ a: 'prev' }));
    $('btnNext').addEventListener('click', () => cmd({ a: 'next' }));
    $('btnClose').addEventListener('click', () => window.overlay.appQuit());
    $('btnMax').addEventListener('click', () => window.overlay.panelMaximize());
    $('btnMin').addEventListener('click', () => window.overlay.panelMinimize());
    const font = (d) => { const p = cfg().panel || {}; const v = Math.max(0.7, Math.min(1.6, Math.round(((p.fontScale || 1) + d) * 20) / 20)); if (st.snap) st.snap.cfg.panel = { ...p, fontScale: v }; applyVisuals(); window.overlay.setConfig({ panel: { fontScale: v } }); };
    $('btnFontDown').addEventListener('click', () => font(-0.05));
    $('btnFontUp').addEventListener('click', () => font(0.05));
    // posição do HUD do jogo (px de 1080; padrão ao lado do relógio: shift 25, lift 15 = hud.html): muda na hora, fica salva
    const HUD_PAD = { shift: 25, lift: 15 };
    let hudCfg = null;   // a config devolvida pela principal: o retrato do painel pode chegar com a config de antes do clique
    window.overlay.getConfig().then((c) => { hudCfg = (c && c.hud) || {}; showHudPos(); }).catch(() => {});
    const hudPos = () => { const h = hudCfg || cfg().hud || {}; return { shift: h.shift == null ? HUD_PAD.shift : h.shift, lift: h.lift == null ? HUD_PAD.lift : h.lift }; };
    const showHudPos = () => { const p = hudPos(); $('hudPosVal').textContent = `${p.shift >= 0 ? '+' : ''}${p.shift},${p.lift}`; };
    document.querySelectorAll('[data-win]').forEach((b) => b.addEventListener('click', () => { cmd({ a: 'toggleWin', w: b.dataset.win }); }));
    document.querySelectorAll('[data-filtro-detalhe]').forEach((b) => b.addEventListener('click', () => { cmd({ a: 'filtroDetalhe' }); }));
    document.querySelectorAll('[data-filtro-hover]').forEach((b) => b.addEventListener('click', () => { cmd({ a: 'filtroHover' }); }));
    // ---- ajuste da faixa do filtro (botão "ajustar"): números, − e + (segurar repete: 1, depois 5, depois 20) e setas
    {
      const box = $('filtroAj');
      const DEF = { x: 993, y: 21, w: 820, s: 100, o: 92 };
      const LIM = { x: [0, 1920], y: [0, 1000], w: [300, 1900], s: [50, 200], o: [20, 100] };
      const read = () => { const f = cfg().filtro || {}; return { x: f.center == null ? DEF.x : Math.round(f.center * 1920), y: f.bottom == null ? DEF.y : f.bottom, w: f.width || DEF.w, s: Math.round((f.size || 1) * 100), o: Math.round((f.opacity == null ? 0.92 : f.opacity) * 100) }; };
      let cur = read();
      const fill = () => box.querySelectorAll('[data-faj]').forEach((i) => { if (document.activeElement !== i) i.value = cur[i.dataset.faj]; });
      const push = (save) => cmd({ a: 'filtroSet', save, v: { center: cur.x / 1920, bottom: cur.y, width: cur.w, size: cur.s / 100, opacity: cur.o / 100 } });
      const set = (k, v, save) => { cur[k] = Math.max(LIM[k][0], Math.min(LIM[k][1], Math.round(v))); fill(); push(save); };
      const open = (on) => { box.hidden = !on; cmd({ a: 'filtroAjuste', on }); if (on) { cur = read(); fill(); box.focus(); } };
      $('btnFiltroAj').addEventListener('click', () => open(box.hidden));
      $('fajClose').addEventListener('click', () => open(false));
      $('fajReset').addEventListener('click', () => { cur = { ...DEF }; fill(); cmd({ a: 'filtroReset' }); });
      box.querySelectorAll('[data-faj]').forEach((i) => i.addEventListener('change', () => { const n = Number(i.value); if (Number.isFinite(n)) set(i.dataset.faj, n, true); }));
      const hold = { job: null, n: 0 };
      const release = () => { if (hold.job != null) { clearTimeout(hold.job); hold.job = null; push(true); } };
      box.querySelectorAll('[data-fajb]').forEach((b) => {
        const [k, d] = b.dataset.fajb.split(':');
        b.addEventListener('mousedown', () => { hold.n = 0; const tick = () => { const n = hold.n++; set(k, cur[k] + Number(d) * (n < 15 ? 1 : n < 40 ? 5 : 20), false); hold.job = setTimeout(tick, n === 0 ? 400 : 50); }; tick(); });
        b.addEventListener('mouseup', release); b.addEventListener('mouseleave', release);
      });
      box.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;   // no campo, ↑↓ mudam o número
        const mv = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', 1], ArrowDown: ['y', -1] }[e.key];
        if (e.key === 'Escape') { open(false); return; }
        if (!mv || e.target.tagName === 'INPUT') return;
        e.preventDefault(); set(mv[0], cur[mv[0]] + mv[1] * (e.shiftKey ? 10 : 1), true);
      });
    }
    document.querySelectorAll('[data-hud]').forEach((b) => b.addEventListener('click', () => {
      const [k, d] = b.dataset.hud.split(':');
      const p = hudPos();
      const next = k === 'reset' ? { shift: null, lift: null }
        : k === 'shift' ? { shift: Math.max(-600, Math.min(600, p.shift + Number(d))) } : { lift: Math.max(0, Math.min(900, p.lift + Number(d))) };
      hudCfg = { ...(hudCfg || cfg().hud || {}), ...next };
      showHudPos();
      window.overlay.setConfig({ hud: next }).then((c) => { hudCfg = (c && c.hud) || hudCfg; showHudPos(); });
    }));
    setInterval(showHudPos, 2000);
    $('buildRefresh').addEventListener('click', () => { cmd({ a: 'stages' }); showToast('Recarregando as etapas do Finder…'); });
    $('fixRefresh').addEventListener('click', () => cmd({ a: 'fix' }));
    $('fixImport').addEventListener('click', () => { cmd({ a: 'import' }); showToast('Importando o personagem pelo Finder…'); });
    $('regexRefresh').addEventListener('click', () => { cmd({ a: 'regex' }); cmd({ a: 'stages' }); showToast('Procurando builds…'); });
    $('detailsToggle').addEventListener('click', () => {
      const p = cfg().panel || {}, v = !p.details;
      if (st.snap && st.snap.cfg) st.snap.cfg.panel = { ...p, details: v };
      window.overlay.setConfig({ panel: { details: v } });
      const s = cur(); if (s) renderDetails(s);
      if (v && st.tab === 'fix' && st.snap.fix && !st.snap.fix.data && !st.snap.fix.loading) cmd({ a: 'fix' });
    });
    $('skipsToggle').addEventListener('click', () => { st.skipsOpen = !st.skipsOpen; const s = cur(); if (s) renderSkips(s); });
    $('nextToggle').addEventListener('click', () => { st.nextOpen = !st.nextOpen; render(); });
    $('mapToggle').addEventListener('click', () => { st.mapOpen = !st.mapOpen; render(); });
    $('fichaRefresh').addEventListener('click', () => { cmd({ a: 'ficha' }); showToast('Baixando o personagem da conta GGG e medindo no PoB…'); });
    $('guideFold').addEventListener('click', () => { st.guideOpen = st.guideOpen === false; render(); });
    $('panelGuide').addEventListener('change', (e) => { cmd({ a: 'setGuide', key: e.target.value || null }); showToast(e.target.value ? 'Guia: ' + (GUIDES[e.target.value] || {}).name : 'Sem guia'); });
    $('panelChar').addEventListener('click', () => cmd({ a: 'chars' }));   // a lista de personagens pode ter mudado (personagem novo)
    $('panelChar').addEventListener('change', (e) => { cmd({ a: 'setChar', name: e.target.value || null }); showToast(e.target.value ? `Ficha: baixando ${e.target.value}…` : 'Ficha: o personagem do Client.txt'); });
    $('guideImport').addEventListener('click', () => { const u = $('guideUrl').value.trim(); if (!u) { showToast('Cole o link do guia primeiro'); return; } cmd({ a: 'guideImport', url: u }); showToast('Importando o guia… (1 a 3 min; o painel recarrega no fim)'); });
    $('guideUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('guideImport').click(); });
    $('itemPaste').addEventListener('click', () => { const t = $('itemPasteText').value.trim(); cmd({ a: 'itemPreview', text: t || null }); $('itemPasteText').value = ''; });
    $('itemPasteText').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('itemPaste').click(); } });
    $('panelBuild').addEventListener('click', () => { buildSig = ''; renderBuildSelect(); });   // a lista pode ter mudado desde o último retrato
    $('panelBuild').addEventListener('change', (e) => {
      const v = e.target.value || '';
      if (v.startsWith('__gen__')) {   // gerar etapas: o Finder abre a build no lab, roda stages e fecha; depois a build nova fica escolhida
        cmd({ a: 'genStages', path: v.slice(8) || null });
        e.target.value = (cfg().finder || {}).build || '';
        return;
      }
      const path = v || null;
      if (st.snap && st.snap.cfg) st.snap.cfg.finder = { ...(cfg().finder || {}), build: path };
      cmd({ a: 'setBuild', path }); showToast(path ? 'Seguindo a build: medindo contra a etapa do seu nível…' : 'Sem build: alvos do juiz');
    });
    $('rxCopy').addEventListener('click', async () => { const v = $('rxCopy').dataset.copy; if (!v) return; await window.overlay.copyText(v); showToast('Regex copiada: cole na busca da loja (Ctrl+F no vendedor)'); });
    $('setupToggle').addEventListener('click', () => { setupOpen = !setupOpen; renderSetup(cur()); });
    $('tipsToggle').addEventListener('click', () => { st.tipsOpen = !st.tipsOpen; $('tipsList').classList.toggle('hidden', !st.tipsOpen); $('tipsToggle').textContent = st.tipsOpen ? 'esconder ▾' : 'mostrar ▸'; });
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
      window.__snap = snap;   // dev: --panelexec pode ler o último retrato
      st.visited = new Set(snap.visited || []);
      try { render(); } catch (e) { console.error(e); $('nowBig').textContent = `Erro no painel: ${e.message} (${String(e.stack || '').split(/\n/)[1] || ''})`; }
      tick();
    });
    setInterval(tick, 1000);
    window.overlay.panelReady();
  }
  wire();
})();
