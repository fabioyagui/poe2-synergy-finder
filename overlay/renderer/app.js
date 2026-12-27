/* PoE2 Rush Overlay — renderer */
(() => {
  'use strict';
  const R = window.ROUTE;
  const $ = (id) => document.getElementById(id);

  const ascOn = () => state.cfg.asc !== false;   // trials de ascendência da campanha (Sekhemas, Chaos)
  const MODE_FILTER = {
    rush: (s) => s.req === 'req' || s.req === 'cheap' || (s.req === 'asc' && ascOn()),
    pontos: (s) => s.req === 'req' || s.req === 'cheap' || s.sp === true || (s.req === 'asc' && ascOn()),
    completo: () => true
  };
  // Tempo de referência ao chegar em cada ato (segundos), quando a rota traz uma run de referência (route.js: refSplits)
  const REF_SPLITS = R.refSplits || {};
  const START_AREA = R.startArea;   // onde todo personagem nasce (The Riverbank): reinicia rota e timer
  const END_ACT = R.endAct;         // "ato" marcado ao entrar na cidade do fim de jogo = campanha terminada
  const areaName = (id) => ((window.AREAS || {})[id] || {}).n || id || '';
  const KIND_ICON = { zone: '➜', boss: '☠', town: '⌂', quest: '★', tip: '💡', trial: '◈' };
  const DIR_ARROW = { 0: '↑', 45: '↗', 90: '→', 135: '↘', 180: '↓', 225: '↙', 270: '←', 315: '↖' };
  const DIR_WORD = { 0: 'CIMA', 45: 'CIMA-DIR', 90: 'DIREITA', 135: 'BAIXO-DIR', 180: 'BAIXO', 225: 'BAIXO-ESQ', 270: 'ESQUERDA', 315: 'CIMA-ESQ' };
  const TOWNS = new Set(R.towns);

  const state = {
    cfg: null,
    all: [],          // every step, flattened, with act info
    steps: [],        // visible steps for the current mode
    idx: 0,
    playerLevel: null,
    playerName: null,     // nome do personagem (levelup do Client.txt): escolhe o personagem certo ao importar
    lastZone: null,
    clickThrough: false,
    guideOpen: false,   // janela do guia (📐) aberta; guideArea = zona que ela mostra
    guideArea: null,
    timerHandle: null,
    points: 0,            // pontos de passiva recebidos nesta run (Client.txt): progresso dos bônus permanentes
    visited: new Set()   // area ids entered in this run (replay + live)
  };

  // ---------- data ----------
  function flatten() {
    state.all = [];
    R.acts.forEach((a, ai) => a.steps.forEach((s) => state.all.push({ ...s, act: a.act, actName: a.name, actIdx: ai })));
  }
  function rebuildVisible() {
    const mode = MODE_FILTER[state.cfg.mode] ? state.cfg.mode : 'rush';
    const f = MODE_FILTER[mode];
    state.steps = state.all.filter((s) => (!s.modes || s.modes.includes(mode)) && f(s));
    const saved = state.cfg.progress && state.cfg.progress.stepId;
    // Os antigos passos i-XX não têm equivalente direto em Oriath.
    let i = /^i-\d+$/.test(saved) ? state.steps.findIndex((s) => s.act === 5)
      : state.steps.findIndex((s) => s.id === saved);
    if (i < 0 && saved) {
      // saved step hidden in this mode: go to the nearest following visible step
      const allIdx = state.all.findIndex((s) => s.id === saved);
      i = state.steps.findIndex((s) => state.all.indexOf(s) >= allIdx);
    }
    state.idx = Math.max(0, i);
  }
  function cur() { return state.steps[state.idx]; }

  // ---------- Textos de skip conforme o modo ----------
  // Notas, dicas e marcadores foram escritos para o Rush ("SKIP: High Gardens", "Quay (NÃO)"). Nos modos Pontos e
  // Completo a rota inclui alguns desses passos opcionais; aí o texto que cita um deles passa a dizer "faça neste modo".
  const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function optKeys(act) {
    if ((state.cfg.mode || 'rush') === 'rush') return [];
    const rushAreas = new Set(state.all.filter(MODE_FILTER.rush).map((x) => x.area));
    return state.steps.filter((x) => x.act === act && !MODE_FILTER.rush(x)).map((x) => {
      const t = x.title.replace(/^SKIP( no rush)?:\s*/i, '').replace(/\([^)]*\)/g, '');
      const keys = t.split(/[/,—:+]| e /).map((k) => k.trim()).filter((k) => k.length >= 4);
      if (!rushAreas.has(x.area)) keys.push(String(x.zone).replace(/^The /, ''));   // a zona só conta se é só do opcional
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
  // Título de passo opcional que o modo atual mostra: é para fazer, não "SKIP no rush".
  const stepTitle = (x) => (state.cfg.mode || 'rush') !== 'rush' ? x.title.replace(/^SKIP( no rush)?:\s*/i, 'FAÇA: ') : x.title;

  function setIdx(i, { persist = true, toast } = {}) {
    state.idx = Math.max(0, Math.min(state.steps.length - 1, i));
    if (persist) {
      state.cfg.progress = { stepId: cur().id };
      window.overlay.setConfig({ progress: state.cfg.progress });
    }
    render();
    if (toast) showToast(toast);
  }

  function stepMatches(s, ev) {
    if (ev.areaId && s.area === ev.areaId && !s.names) return true;
    if (s.names && ev.name && s.names.includes(ev.name)) return true;
    if (!ev.areaId && ev.name && s.zone === ev.name) return true;
    return false;
  }

  // Decide which visible step a zone event should jump to.
  function findTarget(ev) {
    // Os sonhos podem ser visitados fora de ordem, sempre voltando à mesma zona.
    if (ev.areaId === 'G6_1' || /^G6_[234]$/.test(ev.areaId)) {
      return state.steps.findIndex((s) => s.area === ev.areaId);
    }
    const isTown = TOWNS.has(ev.areaId);
    // A chegada ao Ato 6 ou ao refúgio identifica a etapa mesmo com progresso antigo.
    if (isTown && R.actStart[ev.areaId] >= 6 && state.steps[state.idx].act < R.actStart[ev.areaId]) {
      const arrival = state.steps.findIndex((s) => s.area === ev.areaId);
      if (arrival >= 0) return arrival;
    }
    const n = state.steps.length;
    // forward search
    const forwardLimit = isTown ? Math.min(n, state.idx + 8) : n;
    for (let i = state.idx; i < forwardLimit; i++) {
      const s = state.steps[i];
      if (stepMatches(s, ev)) return i;
      // Ida à cidade no meio do caminho (vender, portal): não pula uma zona obrigatória ainda não visitada.
      // Caso de origem: Ato 4, de Shrike Island a Kingsmarch pulava Abandoned Prison e Solitary Confinement (a4-09).
      if (isTown && !TOWNS.has(s.area) && s.req === 'req' && !state.visited.has(s.area)) return -1;
    }
    if (isTown) return -1;
    // backward: only the immediately previous step (re-entering a zone you just left).
    // Zones crossed in transit (e.g. WP -> Riverways -> Wetlands) must not drag the route back.
    if (state.idx > 0 && stepMatches(state.steps[state.idx - 1], ev)) return state.idx - 1;
    // Far backward jump across acts (stale saved progress, another character, replaying an act),
    // or within the act when this zone was never visited in this run (playing out of route order,
    // as opposed to crossing an already-visited zone in transit, e.g. WP -> Riverways -> Wetlands).
    const curAct = state.steps[state.idx].act;
    const firstTime = ev.areaId && !state.visited.has(ev.areaId);
    for (let i = state.idx - 1; i >= 0; i--) {
      if ((state.steps[i].act !== curAct || firstTime) && stepMatches(state.steps[i], ev)) return i;
    }
    return -1;
  }

  // ---------- log events ----------
  // A mesma recompensa emite duas linhas, uma de passiva e outra de conjunto de arma.
  function passivePoints(ev) {
    return ev.type === 'points' && !ev.weaponSet ? ev.n || 0 : 0;
  }
  function onLog(ev) {
    if (ev.type === 'replay') { replay(ev.events || []); return; }
    if (ev.type === 'status') {
      $('statusDot').className = 'dot ' + (ev.ok ? 'on' : 'off');
      $('statusText').textContent = ev.ok ? 'Client.txt OK' : ev.msg;
      $('statusText').title = ev.msg || '';
      return;
    }
    if (ev.type === 'points') {
      if (!ev.replay) showToast(ev.weaponSet ? `+${ev.n} ponto(s) de passiva de conjunto de arma` : `+${ev.n} ponto(s) de passiva`);
      state.points += passivePoints(ev);
      syncPanel();
      return;
    }
    if (ev.type === 'levelup') {
      state.playerLevel = ev.level;
      const outro = ev.character && state.playerName && lower(ev.character) !== lower(state.playerName);   // trocou de personagem
      if (ev.character) state.playerName = ev.character;
      if (ev.cls && noteClass(ev.cls)) render();
      loadFicha(true, outro ? 'troca' : 'levelup');
      renderFooter();
      renderGuide(cur());
      renderBuild(cur());
      renderRegex(cur());
      const s = cur();
      // rush: 2 a 5 níveis abaixo da zona (a faixa sem penalidade de XP é de 3 níveis, +1 a cada 16)
      if (s && s.lvl && ev.level >= s.lvl) showToast(`Nível ${ev.level} numa zona ${s.lvl}: o rush fica 2 a 5 abaixo — mate só mágico e raro!`);
      return;
    }
    if (ev.type === 'zone') {
      if (!ev.name) ev.name = areaName(ev.areaId);
      state.lastZone = ev.name;
      if (ev.areaId) state.lastArea = ev.areaId;
      if (ev.areaId === START_AREA && isNewRun()) {
        state.points = 0;
        state.visited.clear();
        state.cfg.timer = { startedAt: null, splits: {} };
        showToast('Nova run detectada: rota e timer reiniciados');
        setIdx(0);
      }
      handleActSplit(ev);
      if (TOWNS.has(ev.areaId)) loadFicha(true, 'cidade');
      const t = findTarget(ev);
      if (ev.areaId) state.visited.add(ev.areaId);
      if (t >= 0) {
        if (t !== state.idx) setIdx(t);
        else render();
      } else {
        // zone belongs to a step hidden by the mode (optional content)?
        const hidden = state.all.find((s) => !state.steps.includes(s) && (s.area === ev.areaId || (s.names && s.names.includes(ev.name))));
        if (hidden) showToast(`Zona opcional: ${ev.name} — ${hidden.skipWhy || 'não está na rota de rush'}`);
        renderFooter();
      }
    }
  }

  // Replay of the log tail at startup: position the route on the current zone without toasts/timer changes.
  function replay(events) {
    if (!events.length) return;
    const beforeIdx = state.idx;
    const zones = events.filter((e) => e.type === 'zone' && e.areaId);
    for (const ev of events) if (ev.type === 'levelup') { state.playerLevel = ev.level; if (ev.character) state.playerName = ev.character; if (ev.cls) noteClass(ev.cls); }
    zones.forEach((z) => state.visited.add(z.areaId));
    state.points = events.reduce((a, e) => a + passivePoints(e), 0);   // a run começa no último The Riverbank do log
    if (zones.length) { state.lastZone = areaName(zones[zones.length - 1].areaId); state.lastArea = zones[zones.length - 1].areaId; }

    // Timer: if this run's start area (The Riverbank) is in the history, rebuild start + act splits from log timestamps.
    const startK = zones.map((z) => z.areaId).lastIndexOf(START_AREA);
    if (startK >= 0) {
      const T = { routeVersion: 1, startedAt: zones[startK].at, splits: {}, pausedMs: 0, lastAt: zones[startK].at };
      for (let k = startK + 1; k < zones.length; k++) {
        const z = zones[k];
        if (z.at - T.lastAt > PAUSE_GAP) T.pausedMs += z.at - T.lastAt;
        T.lastAt = z.at;
        const act = R.actStart[z.areaId];
        if (act && act > 1 && T.splits[act] === undefined) T.splits[act] = elapsedAt(T, z.at);
      }
      state.cfg.timer = T;
      window.overlay.setConfig({ timer: T });
    }

    const best = locateFromHistory(zones);
    if (best >= 0) state.idx = best;
    if (state.idx !== beforeIdx) {
      state.cfg.progress = { stepId: cur().id };
      window.overlay.setConfig({ progress: state.cfg.progress });
      showToast(`Posição recuperada do Client.txt: ${cur().zone}`);
    }
    render();
  }

  // Pick the step that best explains the history: the last zone that is on the route, choosing among
  // repeated visits of that zone the one whose preceding route zones were mostly visited already.
  function locateFromHistory(zones) {
    const hist = new Set(zones.map((z) => z.areaId));
    const onRoute = (id) => state.steps.some((s) => s.area === id && !s.names);
    let k = zones.length - 1;
    while (k >= 0 && (TOWNS.has(zones[k].areaId) || !onRoute(zones[k].areaId))) k--;
    if (k < 0) {
      const last = zones[zones.length - 1];
      return last && R.actStart[last.areaId] >= 5 ? state.steps.findIndex((s) => s.area === last.areaId) : -1;
    }
    const target = zones[k].areaId;
    let best = -1, bestScore = -1;
    state.steps.forEach((s, i) => {
      if (s.area !== target || s.names) return;
      let tot = 0, vis = 0;
      for (let j = 0; j < i; j++) {
        const p = state.steps[j];
        if (p.names || TOWNS.has(p.area)) continue;
        tot++; if (hist.has(p.area)) vis++;
      }
      const score = tot ? vis / tot : 1;
      if (score > bestScore + 1e-9) { best = i; bestScore = score; }
    });
    if (best < 0) return -1;
    // Player currently in town (logged out after that zone): move on to the matching town step, if it is next.
    const last = zones[zones.length - 1];
    if (TOWNS.has(last.areaId)) {
      for (let i = best + 1; i < Math.min(state.steps.length, best + 4); i++) {
        const s = state.steps[i];
        if (s.area === last.areaId) { best = i; break; }
        if (!TOWNS.has(s.area) && s.area !== state.steps[best].area) break;
      }
    }
    return best;
  }

  // A new character entering the start area while the route is past act 1 (or a run already finished).
  function isNewRun() {
    const T = state.cfg.timer || {};
    const finished = T.splits && T.splits[END_ACT] !== undefined;
    const c = cur();
    return finished || (c && c.act > 1);
  }

  // ---------- timer / splits ----------
  const PAUSE_GAP = 10 * 60 * 1000;   // a gap this long between zone changes counts as a pause
  function elapsedAt(T, t) { return t - T.startedAt - (T.pausedMs || 0); }
  function handleActSplit(ev) {
    const act = R.actStart[ev.areaId];
    const T = state.cfg.timer || { startedAt: null, splits: {}, pausedMs: 0, lastAt: null };
    const now = ev.at || Date.now();
    if (act === 1 && !T.startedAt) { T.startedAt = now; T.splits = {}; T.pausedMs = 0; T.lastAt = now; }
    if (T.startedAt) {
      if (T.lastAt && now - T.lastAt > PAUSE_GAP) T.pausedMs = (T.pausedMs || 0) + (now - T.lastAt);
      T.lastAt = now;
      if (act && act > 1 && T.splits[act] === undefined) {
        T.splits[act] = elapsedAt(T, now);   // time when act N was reached (= end of act N-1)
        if (act === END_ACT) showToast('CAMPANHA FINALIZADA! ' + fmt(T.splits[act]));
      }
    }
    T.routeVersion = 1;
    state.cfg.timer = T;
    window.overlay.setConfig({ timer: T });
    renderSplits();
  }
  function fmt(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return [h, m, x].map((v) => String(v).padStart(2, '0')).join(':');
  }
  function tick() {
    const T = state.cfg.timer;
    const el = $('timer');
    if (T && T.startedAt) {
      if (T.splits && T.splits[END_ACT] !== undefined) { el.textContent = fmt(T.splits[END_ACT]); el.classList.remove('paused'); return; }
      const now = Date.now();
      const idle = T.lastAt ? now - T.lastAt : 0;
      // while idle beyond the pause gap, freeze the display (that time will be discounted on the next zone change)
      const shown = idle > PAUSE_GAP ? elapsedAt(T, T.lastAt + PAUSE_GAP) : elapsedAt(T, now);
      el.textContent = fmt(shown);
      el.classList.toggle('paused', idle > PAUSE_GAP);
    } else { el.textContent = '00:00:00'; el.classList.remove('paused'); }
  }
  function resetTimer(startNow) {
    const now = Date.now();
    state.cfg.timer = { startedAt: startNow ? now : null, splits: {}, pausedMs: 0, lastAt: startNow ? now : null };
    window.overlay.setConfig({ timer: state.cfg.timer });
    tick(); renderSplits();
    showToast(startNow ? 'Timer iniciado' : 'Timer zerado (inicia ao entrar em ' + areaName(START_AREA) + ')');
  }


  // ================= mapa esquemático (tabuleiro 3x3) =================
  const MAPS = window.MAPS || {};
  const LAYOUTS = window.LAYOUTS || {};   // leitura de layout por área (data/layouts.js)
  const ATOS = window.ATOS || {};
  const GUIDE_URL = 'https://www.definitivguide.com/docs/PoE2/';
  // Dados para a janela do guia: URL da pagina da zona e o texto da barra.
  function guideInfoFor(step) {
    const L = step && LAYOUTS[step.area];
    if (!L || !L.guia) return null;
    const n = L.variantes || 0;
    const tipo = L.tipo === 'variantes' ? (n ? n + ' layouts' : 'layouts variam') : (L.tipo === 'semi' ? 'semi-fixo' : 'fixo');
    // guia: caminho dentro do Definitiv Guide PoE2 ou URL completa (ex.: Mobalytics campaign layout do ato)
    const url = /^https?:\/\//.test(L.guia) ? L.guia : GUIDE_URL + encodeURI(L.guia);
    const site = /mobalytics/.test(url) ? 'Mobalytics' : 'Definitiv Guide (Cyclon)';
    return { url, title: step.zone, sub: tipo + ' · ' + site, area: step.area };
  }
  // A janela do guia acompanha a zona atual (opcao em ⚙); zona sem pagina no guia deixa a janela como esta.
  function followGuide(step) {
    if (!state.guideOpen || state.cfg.guideFollow === false) return;
    const info = guideInfoFor(step);
    if (!info || info.area === state.guideArea) return;
    state.guideArea = info.area;
    window.overlay.guideOpen(info);
  }
  const TIPO_LABEL = { estatico: ['fixo', 'fixo'], semi: ['semi-fixo', 'semi'], variantes: ['layouts', 'var'] };
  const DIR_CELL = { 0: 1, 45: 2, 90: 5, 135: 8, 180: 7, 225: 6, 270: 3, 315: 0 };
  const CELL_XY = (c) => ({ x: (c % 3) * 100 + 50, y: Math.floor(c / 3) * 100 + 50 });
  const SPECIAL_MARKS = [
    { key: 'you', i: 'you', l: 'Você / entrada', n: 1, special: true },
    { key: 'x', i: 'x', l: 'Vazio / beco (eliminar)', n: 9, special: true }
  ];
  state.boards = {};   // stepId -> { placed: [{c, i, key, l}], found: {key: n}, sel: key|null }

  function mapFor(step) {
    const m = MAPS[step.id];
    if (m) return m;
    if (step.kind === 'zone' || step.kind === 'boss') return { rule: step.dir !== undefined ? 'dir' : 'none', generic: true };
    return null;
  }
  function boardState(step) {
    if (!state.boards[step.id]) state.boards[step.id] = { placed: [], found: {}, sel: null };
    return state.boards[step.id];
  }
  function allMarks(m) {
    const own = (m.marks || []).map((k, idx) => ({ ...k, key: 'm' + idx }));
    return own.concat(SPECIAL_MARKS);
  }
  function placedYou(bs, m) {
    const p = bs.placed.find((x) => x.key === 'you');
    if (p) return p.c;
    const f = (m.fixed || []).find((x) => x.i === 'you');
    return f ? f.c : null;
  }
  function targets(step, m, bs) {
    const xs = new Set(bs.placed.filter((p) => p.key === 'x').map((p) => p.c));
    const you = placedYou(bs, m);
    // a placed exit/stairs/door marker is the answer
    const found = bs.placed.find((p) => ['stairs', 'exit', 'door', 'whale', 'cave'].includes(p.i) && p.key !== 'x');
    if (found) return [found.c];
    let t = [];
    if (m.rule === 'diagonal' && you !== null) t = [8 - you];
    else if (m.candidates) t = m.candidates.slice();
    else if ((m.rule === 'dir' || m.generic) && step.dir !== undefined) t = [DIR_CELL[step.dir]];
    return t.filter((c) => !xs.has(c) && c !== you);
  }

  function renderBoard(step) {
    const box = $('mapBox');
    const m = step ? mapFor(step) : null;
    if (!m) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    $('mapBody').classList.toggle('hidden', state.cfg.showMap === false);
    $('mapToggle').textContent = `🗺 Mapa ${state.cfg.showMap === false ? '▸' : '▾'}`;
    $('mapWiki').classList.toggle('hidden', !m.wiki);
    $('mapTip').textContent = modeText(m.tip, step.act) || (step.dir !== undefined ? `Siga para ${DIR_WORD[step.dir]}. Marque onde achou WP/saída para traçar o caminho.` : 'Marque as referências que achar.');
    if (state.cfg.showMap === false) return;

    const bs = boardState(step);
    const tg = targets(step, m, bs);
    const svg = $('board');
    let h = '';
    // zone info: level, waypoint, exits (next route zone highlighted), bench
    const ai = AREAS[step.area];
    if (ai) {
      // as saídas (qual pegar, quais ignorar) ficam só no topo do painel, nos blocos Próxima saída / Ignore
      const L0 = LAYOUTS[step.area];
      let tipo = '';
      if (L0 && TIPO_LABEL[L0.tipo]) {
        const [lbl, cls] = TIPO_LABEL[L0.tipo];
        const txt = L0.tipo === 'variantes' ? (L0.variantes ? `${L0.variantes} ${lbl}` : 'layouts variam') : lbl;
        tipo = `<span class="it-tag ${cls}" title="O quanto o layout muda entre instâncias (Definitiv Guide)">${txt}</span>`;
      }
      $('mapInfo').innerHTML = `<span class="it-tag">Lv ${ai.lv}</span><span class="it-tag">${ai.wp ? 'WP ✓' : 'sem WP'}</span>${tipo}${ai.bench ? `<span class="it-tag">🔨 ${esc(ai.bench)}</span>` : ''}`;
    } else $('mapInfo').innerHTML = '';
    renderRead(step, m);
    if (m.shape) h += shapeSvg(m.shape);
    // cells
    for (let c = 0; c < 9; c++) {
      const x = (c % 3) * 100, y = Math.floor(c / 3) * 100;
      h += `<rect class="cell ${tg.includes(c) ? 'target' : ''} ${bs.sel ? 'clickable' : ''}" data-c="${c}" x="${x + 2}" y="${y + 2}" width="96" height="96" rx="8"/>`;
    }
    // edge words
    h += `<text class="edge" x="150" y="14" text-anchor="middle">CIMA</text><text class="edge" x="150" y="296" text-anchor="middle">BAIXO</text>`;
    h += `<text class="edge" x="6" y="153" transform="rotate(-90 6 153)" text-anchor="middle">ESQ</text><text class="edge" x="294" y="153" transform="rotate(90 294 153)" text-anchor="middle">DIR</text>`;
    // fixed route path
    if (m.rule === 'path' && m.path && m.path.length > 1) {
      const pts = m.path.map((c) => { const p = CELL_XY(c); return `${p.x},${p.y}`; }).join(' ');
      h += `<polyline class="path" points="${pts}"/>`;
      m.path.forEach((c, k) => { const p = CELL_XY(c); h += `<g class="pathnum"><circle cx="${p.x - 30}" cy="${p.y - 30}" r="10"/><text x="${p.x - 30}" y="${p.y - 26}" text-anchor="middle">${k + 1}</text></g>`; });
    } else if (tg.length) {
      const from = placedYou(bs, m);
      const a = CELL_XY(from !== null ? from : 7);
      tg.forEach((c) => { const b = CELL_XY(c); if (c !== (from !== null ? from : -1)) h += `<line class="path dashed" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`; });
      if (from === null) h += `<text class="edge" x="${a.x}" y="${a.y + 36}" text-anchor="middle" style="font-size:9px">você?</text>`;
    }
    // fixed markers
    const occupancy = {};
    const place = (c, icon, label, cls, extra) => {
      const n = (occupancy[c] = (occupancy[c] || 0) + 1);
      const p = CELL_XY(c);
      const dx = ((n - 1) % 2) * 34 - 17, dy = Math.floor((n - 1) / 2) * 30 - 18;
      const x = p.x + dx, y = p.y + dy;
      h += `<g class="mark ${cls}" ${extra || ''} transform="translate(${x - 13},${y - 13})"><use href="#i-${icon}" width="26" height="26"/>` +
           (label ? `<text x="13" y="36" text-anchor="middle">${markLines(label).map((t, k) => `<tspan x="13" dy="${k ? 10 : 0}">${esc(t)}</tspan>`).join('')}</text>` : '') + `</g>`;
    };
    (m.fixed || []).forEach((f) => { const l = modeText(f.l, step.act); place(f.c, f.i === 'x' && l !== f.l ? 'exit' : f.i, l, 'fixed'); });
    bs.placed.forEach((p, k) => place(p.c, p.i, '', 'placed', `data-p="${k}"`));
    svg.innerHTML = h;

    // marks list
    const list = $('marksList');
    list.innerHTML = '';
    allMarks(m).forEach((k) => {
      const n = bs.found[k.key] || 0;
      const done = k.n ? n >= k.n : false;
      const d = document.createElement('div');
      d.className = `chip ${bs.sel === k.key ? 'selected' : ''} ${done && !k.special ? 'done' : ''} ${k.special ? 'special' : ''}`;
      d.innerHTML = `<svg><use href="#i-${k.i}"/></svg><span class="cl">${esc(k.l)}${k.h ? `<span class="hint">${esc(k.h)}</span>` : ''}</span>` +
        (k.special ? '' : (k.n > 1 ? `<span class="cn">${n}/${k.n}</span>` : `<input type="checkbox" class="ck" ${done ? 'checked' : ''} title="Achei">`));
      d.title = k.special ? 'Selecione e clique na célula' : 'Clique para selecionar e marcar no tabuleiro onde achou';
      d.addEventListener('click', (e) => {
        if (e.target.classList.contains('ck')) { bs.found[k.key] = e.target.checked ? (k.n || 1) : 0; renderBoard(step); return; }
        bs.sel = bs.sel === k.key ? null : k.key;
        renderBoard(step);
      });
      list.appendChild(d);
    });
    $('mapHelp').textContent = bs.sel ? 'Agora clique na célula do tabuleiro onde está isso.' : 'Clique numa referência e depois na célula onde a achou. Clique num marcador para remover.';
  }

  // Leitura da zona (data/layouts.js): regra rápida, nota/skip, "como ler" recolhível, pontos de interesse e links.
  function renderRead(step, m) {
    const L = LAYOUTS[step.area];
    const read = $('mapRead'), subs = $('mapSubs'), how = $('mapHow'), poi = $('mapPoi'), tip = $('mapTip');
    $('mapGuide').classList.toggle('hidden', !(L && L.guia));
    const ai = AREAS[step.area];
    $('mapDb').classList.toggle('hidden', !ai);
    if (!L) {
      read.classList.add('hidden'); subs.innerHTML = ''; how.classList.add('hidden'); poi.innerHTML = '';
      tip.classList.remove('hidden');
      return;
    }
    read.classList.remove('hidden');
    read.innerHTML = `<span class="lbl">Leitura rápida</span>${esc(L.regra)}`;
    let h = '';
    if (L.skip) h += `<div class="map-sub skip">⚡ ${esc(modeText(L.skip, step.act))}</div>`;
    if (L.nota) h += `<div class="map-sub">💡 ${esc(L.nota)}</div>`;
    subs.innerHTML = h;
    const list = L.como || [];
    how.classList.toggle('hidden', !list.length);
    const open = !!state.cfg.mapHow;
    $('mapHowToggle').textContent = `Como ler a zona (${list.length}) ${open ? '▾' : '▸'}`;
    const ul = $('mapHowList');
    ul.innerHTML = open ? list.map((x) => `<li>${esc(x)}</li>`).join('') : '';
    poi.innerHTML = (L.poi || []).map((x) => `<span>${esc(x)}</span>`).join('');
    // a dica do tabuleiro (maps.js) vira complemento; se repete a regra, some
    const sameTip = !m.tip || m.tip === L.regra;
    tip.classList.toggle('hidden', sameTip || m.generic);
  }

  // Trilha de zonas do ato sob a barra de progresso: uma ficha por zona da rota visível, na ordem.
  function renderActStrip(s) {
    const strip = $('actStrip'), info = $('actInfo');
    const on = state.cfg.actStrip !== false;
    strip.classList.toggle('hidden', !on);
    if (!on) { info.classList.add('hidden'); return; }
    const chain = [];
    state.steps.forEach((x, i) => {
      if (x.act !== s.act) return;
      const last = chain[chain.length - 1];
      if (!last || last.area !== x.area) chain.push({ area: x.area, zone: x.zone, idx: i, kinds: new Set([x.kind]) });
      else last.kinds.add(x.kind);
    });
    let curEntry = -1;
    chain.forEach((c, k) => { if (c.idx <= state.idx) curEntry = k; });
    let h = '';
    chain.forEach((c, k) => {
      const ai = AREAS[c.area] || {};
      const cls = ['zn', k < curEntry ? 'done' : '', k === curEntry ? 'cur' : '', TOWNS.has(c.area) ? 'town' : ''].filter(Boolean).join(' ');
      const mk = (ai.wp ? '<span class="mk" title="Waypoint">◆</span>' : '') + (c.kinds.has('boss') ? '<span class="mk" title="Boss">☠</span>' : '') + (c.kinds.has('trial') ? '<span class="mk" title="Trial">◈</span>' : '');
      const name = TOWNS.has(c.area) ? '⌂' : esc(c.zone.replace(/^The /, ''));
      h += `<span class="${cls}" data-idx="${c.idx}" title="${esc(c.zone)}${ai.lv ? ' · Lv ' + ai.lv : ''}">${name}${mk}</span>`;
    });
    // resumo do ato: layouts.js (ATOS) ou, sem ele, o que a rota traz (aprenda + resumo dos skips)
    const RA = R.acts[s.actIdx] || {};
    const A = ATOS[s.act] || ((RA.aprenda && RA.aprenda.length) || RA.skipsResumo ? { aprenda: RA.aprenda || [], nota: RA.skipsResumo || '' } : null);
    if (A) h += `<span class="zn info ${state.actInfoOpen ? 'on' : ''}" data-info="1" title="Resumo do ato: zonas para aprender, NPCs, nota">ⓘ</span>`;
    strip.innerHTML = h;
    strip.querySelectorAll('[data-idx]').forEach((el) => el.addEventListener('click', () => setIdx(parseInt(el.dataset.idx, 10))));
    const ib = strip.querySelector('[data-info]');
    if (ib) ib.addEventListener('click', () => { state.actInfoOpen = !state.actInfoOpen; renderActStrip(cur()); });
    if (A && state.actInfoOpen) {
      const learn = (A.aprenda || []).map((id) => { const n = AREAS[id] ? AREAS[id].n.replace(/^The /, '') : id; const L = LAYOUTS[id]; return `<span data-area="${id}" title="${L ? esc(L.regra) : ''}">${esc(n)}${L && L.variantes ? ` <small>${L.variantes}</small>` : ''}</span>`; }).join('');
      info.innerHTML = `<div class="learn"><b>Aprenda primeiro:</b> ${learn}</div>${A.npcs ? `<div><b>Town:</b> ${esc(A.npcs)}</div>` : ''}${A.nota ? `<div>💡 ${esc(A.nota)}</div>` : ''}`;
      info.classList.remove('hidden');
      info.querySelectorAll('[data-area]').forEach((el) => el.addEventListener('click', () => {
        const i = state.steps.findIndex((x) => x.act === s.act && x.area === el.dataset.area);
        if (i >= 0) setIdx(i);
      }));
    } else info.classList.add('hidden');
  }

  function shapeSvg(shape) {
    const st = 'class="shape"';
    switch (shape) {
      case 'diamond': return `<polygon ${st} points="150,12 288,150 150,288 12,150"/>`;
      case 'ring': return `<circle ${st} cx="150" cy="150" r="110" style="fill:none;stroke-width:46"/>`;
      case 'lanes': return `<rect ${st} x="40" y="12" width="60" height="276" rx="10"/><rect ${st} x="200" y="12" width="60" height="276" rx="10"/><rect ${st} x="100" y="135" width="100" height="30"/>`;
      case 'u': return `<path ${st} d="M30 20 h60 v190 h120 v-190 h60 v250 h-240 z"/>`;
      case 'l': return `<path ${st} d="M20 280 v-80 h180 v-180 h80 v260 z"/>`;
      case 'cross': return `<path ${st} d="M120 12 h60 v108 h108 v60 h-108 v108 h-60 v-108 h-108 v-60 h108 z"/>`;
      case 'line': return `<rect ${st} x="12" y="120" width="276" height="60" rx="14"/>`;
      case 'square': return `<rect ${st} x="40" y="40" width="220" height="220" rx="6" style="fill:none;stroke-width:14"/>`;
      case 'islands': return `<circle ${st} cx="60" cy="240" r="46"/><circle ${st} cx="230" cy="220" r="52"/><circle ${st} cx="90" cy="70" r="50"/><path ${st} d="M100 220 L185 205 M100 110 L190 190" style="fill:none;stroke-width:10"/>`;
      default: return '';
    }
  }

  function onBoardClick(e) {
    const step = cur(); if (!step) return;
    const m = mapFor(step); if (!m) return;
    const bs = boardState(step);
    const mk = e.target.closest('[data-p]');
    if (mk) { bs.placed.splice(parseInt(mk.dataset.p, 10), 1); recount(bs, m); renderBoard(step); return; }
    const cell = e.target.closest('[data-c]');
    if (!cell || !bs.sel) return;
    const c = parseInt(cell.dataset.c, 10);
    const k = allMarks(m).find((x) => x.key === bs.sel);
    if (!k) return;
    if (k.key === 'you') bs.placed = bs.placed.filter((p) => p.key !== 'you');
    bs.placed.push({ c, i: k.i, key: k.key, l: k.special ? '' : k.l });
    recount(bs, m);
    if (!k.special && (bs.found[k.key] || 0) >= (k.n || 1)) bs.sel = null;
    if (k.key === 'you') bs.sel = null;
    renderBoard(step);
  }
  function recount(bs, m) {
    allMarks(m).forEach((k) => { if (!k.special) bs.found[k.key] = Math.max(bs.placed.filter((p) => p.key === k.key).length, Math.min(bs.found[k.key] || 0, k.n || 1)); });
  }


  // ================= itens / recompensas por zona =================
  const AREAS = window.AREAS || {};
  const REWARDS = window.REWARDS || {};
  const ITEMS = window.ITEMS || { thresholds: [], summary: [], zoneNotes: {}, rules: [] };
  const CLASSES = (window.CLASSES && window.CLASSES.classes) || [];          // data/classes.js (RePoE)
  const ASC_OF = (window.CLASSES && window.CLASSES.ascendancyOf) || {};     // ascendência -> classe
  const classOf = (c) => (CLASSES.includes(c) ? c : (ASC_OF[c] || null));
  // o log diz "(Deadeye)" depois de ascender: guarda a classe e a ascendência
  function noteClass(c) {
    const kc = classOf(c); if (!kc) return false;
    const asc = CLASSES.includes(c) ? null : c;
    if (state.detectedCls === kc && state.detectedAsc === asc) return false;
    state.detectedCls = kc; state.detectedAsc = asc; return true;
  }
  function playerClass() { return (state.cfg.cls && state.cfg.cls !== 'auto') ? state.cfg.cls : (state.detectedCls || null); }
  function areaLevel(id) { const a = AREAS[id]; return a ? a.lv : null; }
  // first visible step (route order) where each threshold becomes reachable
  function firstReachIndex(lv) {
    for (let i = 0; i < state.steps.length; i++) {
      const a = AREAS[state.steps[i].area];
      if (a && !a.town && a.lv >= lv) return i;
    }
    return -1;
  }
  // ---------- gear da build (gear-lib.js): kit lido do gear do guia, da etapa do Finder ou da classe ----------
  const GL = window.GearLib || null;
  function gearKit(step) {
    if (!GL || !step) return null;
    const g = guideCur();
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, step.act)) || g.variants[0]);
    const { here, now } = stagesForStep(step);
    const stg = here || now;
    return GL.kit({ guideGear: v && v.gear, stageGear: stg && stg.gear, cls: playerClass() });
  }
  function flaskKit(step, k) {
    if (!window.FlaskLib || !step) return null;
    const g = guideCur();
    const v = g && (g.variants.find((x) => x.act === window.ROUTE.guideAct(g, step.act)) || g.variants[0]);
    const { here, now } = stagesForStep(step);
    const stg = here || now;
    return window.FlaskLib.kit({ guideFlasks: v && v.flasks, stageGear: stg && stg.gear, kind: k && k.kind });
  }
  const gearTag = (x) => { const k = gearKit(cur()); return k && GL.stepHasGear(k, state.steps, state.steps.indexOf(x)) ? ' <span class="sp gear" title="Troca de gear ou drop garantido para esta build nesta zona">⚔ GEAR</span>' : ''; };
  function renderItems(step) {
    const box = $('itemsBox');
    const a = AREAS[step.area];
    const quests = step.quests || [];
    if (!a && !quests.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const open = state.cfg.showItems !== false;
    $('itemsBody').classList.toggle('hidden', !open);
    $('itemsToggle').textContent = `📦 Itens e recompensas ${open ? '▾' : '▸'}`;
    if (!open) return;
    const body = $('itemsBody');
    let h = '';
    if (a && !a.town) {
      const lv = a.lv;
      h += `<div class="it-line"><b>Zone level ${lv}</b> · drops ilvl ${lv}</div>`;
      // best possible per summary category
      const best = ITEMS.summary.map((cat) => {
        const cands = ITEMS.thresholds.filter((t) => t.cat === cat && t.lv <= lv + 2);
        return cands.length ? `<span class="it-tag"><b>${esc(cat)}</b> ${esc(cands[cands.length - 1].t)}</span>` : '';
      }).join('');
      if (best) h += `<div class="it-tags">${best}</div>`;
      if (ITEMS.craft) h += `<div class="it-line muted small">🔨 ${esc(ITEMS.craft)}</div>`;
      // new unlocks at this step (first zone on the route reaching the tier)
      const idx = state.steps.indexOf(step);
      const news = ITEMS.thresholds.filter((t) => firstReachIndex(t.lv) === idx);
      if (news.length) h += `<div class="it-line"><span class="it-new">NEW from here</span> ${news.map((t) => esc(t.cat + ': ' + t.t)).join(' · ')}</div>`;
      if (a.bench) h += `<div class="it-line">🔨 Crafting bench: <b>${esc(a.bench)}</b></div>`;
      const k = gearKit(step);
      if (k) h += GL.sectionHtml(k, state.steps, idx, lv, { equip: ((ficha.data || {}).equipamento) || null, physOnly: /bleed|blood/i.test((guideCur() || {}).name || '') });
      const fk = flaskKit(step, k);
      if (fk) h += `<div class="it-line gear-sub">FLASKS & CHARMS</div>` + window.FlaskLib.sectionHtml(fk, state.steps, idx, lv, { equip: ((ficha.data || {}).equipamento) || null, act: step.act });
      const notes = GL ? GL.notesFor(step.area, k) : (ITEMS.zoneNotes[step.area] || []).map((n) => ({ t: n.t || n }));
      notes.forEach((n) => { h += `<div class="it-line${n.hit ? ' gear-hit' : ''}">${n.hit ? '⚔' : '💡'} ${esc(n.t)}</div>`; });
    }
    // atalhos de NPC nas cidades (data/tips.js): quem é o gambler, o marcial e a caster deste ato, e os cliques
    const T = window.TIPS || {};
    // vale a cidade onde o jogador está (Client.txt), mesmo quando o passo é de outra zona
    const town = [AREAS[state.lastArea], a].find((x) => x && x.town);
    if (town && T.keys) {
      const n = (T.npcs || {})[town.act] || {};
      const who = [n.gamble && `gamble: ${n.gamble}`, n.martial && `marcial: ${n.martial}`, n.caster && `caster: ${n.caster}`, n.extra].filter(Boolean).join(' · ');
      h += `<div class="it-keys"><b>⌨ Atalhos nos NPCs</b> <span class="muted">${esc(town.n)}</span>${who ? `<div class="it-line muted">${esc(who)}</div>` : ''}` +
        T.keys.map((x) => `<div class="it-line"><span class="k">${esc(x.k)}</span>${esc(x.t)}</div>`).join('') + '</div>';
    }
    if (state.steps.indexOf(step) === 0 && T.setup) {
      const done = state.cfg.setupDone || {};
      const left = T.setup.filter((_, i) => !done[i]);
      if (left.length) h += `<div class="it-keys"><b>⚙ Antes de começar</b> <span class="muted">${left.length} de ${T.setup.length} por fazer; marque em ⚙</span>` + left.slice(0, 4).map((x) => `<div class="it-line">${esc(x.t)}</div>`).join('') + (left.length > 4 ? '<div class="it-line muted">…</div>' : '') + '</div>';
    }
    // recompensas permanentes das quests entregues neste passo (data/rewards.js): iguais para todas as classes
    quests.forEach((qid) => {
      const q = REWARDS[qid]; if (!q) return;
      h += `<div class="it-quest"><b>${esc(q.n)}</b>${q.npc ? ` <span class="muted">· ${esc(q.npc)}</span>` : ''}`;
      (q.r || []).forEach((r) => { h += `<div class="it-line">★ ${esc(r)}</div>`; });
      if (q.nota) h += `<div class="it-line muted">${esc(q.nota)}</div>`;
      h += `</div>`;
    });
    body.innerHTML = h || '<div class="it-line muted">Nada de especial aqui.</div>';
  }

  // ---------- Build do Finder (PoE2 Synergy Finder: uma etapa por loadout do PoB) ----------
  // O Finder le o <build>.loadouts.xml e devolve, por etapa, as gemas (com onde pegar), o que pegar naquela
  // entrega (`pegar`), a regex da loja, o gear com degrau e o proximo marco. O overlay so escolhe a etapa:
  // num passo de town, a etapa cujo marco e a quest entregue ali; nos outros, a etapa do nivel atual e a seguinte.
  const build = { list: [], stages: null, info: null, error: null, loading: false };
  function finderCfg() { return state.cfg.finder || {}; }
  async function loadBuildList() {
    const r = await window.overlay.finderGet('/api/pob/stages/builds');
    build.list = (r && r.ok !== false && r.builds) || [];
    if (r && r.ok === false) build.error = r.erro;
    fillBuildSelect();
  }
  // Escolher a build a seguir (⚙ ou o seletor do painel): salva, recarrega as etapas e mede de novo contra a etapa.
  async function applyBuild(path) {
    state.cfg = await window.overlay.setConfig({ finder: { build: path || null } });
    fillBuildSelect();
    loadStages();
    renderRegex(cur());
    loadFix();
  }
  // Gerar a build por etapas da build atual do Finder (a última carregada na página dele) ou de um Snapshot/XML
  // conhecido, e passar a segui-la: o Finder roda lab open + stages + close (uns 30 s; cada etapa é uma medida no PoB).
  let generating = false;
  async function generateStages(path) {
    if (generating) return;
    generating = true;
    showToast(path ? 'Gerando as etapas a partir do XML… (uns 30 s)' : 'Gerando as etapas da build atual do Finder… (uns 30 s)');
    const r = await window.overlay.finderGet('/api/pob/stages/generate?source=' + (path ? 'xml&path=' + encodeURIComponent(path) : 'current'));
    generating = false;
    if (!r || r.ok === false) { showToast('Gerar etapas: ' + ((r && (r.erro || r.error)) || 'o Finder não respondeu')); syncPanel(); return; }
    await loadBuildList();
    showToast(`Etapas de ${r.nome}: ${(r.etapas || []).length} etapas, nota ${r.nota == null ? '?' : r.nota}, ${r.aprovada ? 'aprovada' : 'reprovada'} pelo juiz. Seguindo agora.`);
    applyBuild(r.loadouts);
  }
  async function loadStages() {
    const f = finderCfg();
    if (!f.build) { build.stages = null; build.info = null; build.error = null; renderBuild(cur()); return; }
    build.loading = true; renderBuild(cur());
    const r = await window.overlay.finderGet('/api/pob/stages?path=' + encodeURIComponent(f.build));
    if (!r || r.ok === false) { build.stages = null; build.error = (r && r.erro) || 'resposta vazia'; }
    else { build.stages = r.etapas || []; build.info = r.build || null; build.rewards = r.recompensas || null; build.error = null; }
    build.loading = false;
    renderBuild(cur());
    renderReward(cur());
    if (!$('settings').classList.contains('hidden')) fillBuildSelect();
  }
  function fillBuildSelect() {
    const sel = $('buildSelect'); if (!sel) return;
    const f = finderCfg();
    sel.innerHTML = '<option value="">— nenhuma —</option>';
    build.list.forEach((b) => {
      const o = document.createElement('option'); o.value = b.path; o.textContent = b.nome; o.title = b.path; sel.appendChild(o);
    });
    if (f.build && !build.list.find((b) => b.path === f.build)) {
      const o = document.createElement('option'); o.value = f.build; o.textContent = f.build.split(/[\\/]/).pop().replace(/\.loadouts\.xml$/, '') + ' (não achei o arquivo)'; sel.appendChild(o);
    }
    sel.value = f.build || '';
    $('finderUrl').value = f.url || 'http://127.0.0.1:8777';
    const st = $('buildStatus');
    if (build.error) st.textContent = build.error;
    else if (build.stages) st.textContent = `${build.stages.length} etapas carregadas` + (build.info ? ` · ${build.info.classe || ''} ${build.info.ascendencia || ''}` : '');
    else st.textContent = build.list.length ? `${build.list.length} builds por etapas encontradas. Escolha uma.` : 'Nenhuma build por etapas encontrada (gere com lab stages no Finder).';
  }
  function questName(qid) { const q = REWARDS[qid]; return q ? q.n : null; }
  function stageMarco(st) { return (st.marco || '').replace(/^A\d+\s+/, ''); }
  function stagesForStep(step) {
    const st = build.stages || [];
    const quests = (step.quests || []).map(questName).filter(Boolean).map((q) => q.toLowerCase());
    const here = st.find((x) => quests.includes(stageMarco(x).toLowerCase())) || null;
    const ref = state.playerLevel || areaLevel(step.area) || step.lvl || 1;
    let now = null, next = null;
    for (const x of st) { if (x.level <= ref) now = x; else if (!next) next = x; }
    return { here, now: now || st[0] || null, next };
  }
  function mainGroup(stage) {
    if (stage.grupo_principal && stage.gems && stage.gems[stage.grupo_principal - 1]) return stage.gems[stage.grupo_principal - 1];
    let best = null, n = -1;
    (stage.gems || []).forEach((g) => { if (g.source) return; const c = (g.gems || []).filter((x) => x.liberada).length; if (c > n) { n = c; best = g; } });
    return best;
  }
  function gemChip(g) {
    const cls = 'gem' + (g.nova ? ' new' : '') + (g.liberada === false ? ' locked' : '');
    const where = g.onde ? `${g.onde}${g.marco ? ' (' + g.marco + ')' : ''}` : '';
    return `<span class="${cls}" title="${esc(where)}">${esc(g.name)}${g.liberada === false ? ' (L' + (g.libera || '?') + ')' : ''}</span>`;
  }
  function pickupLine(pk) {
    const icon = pk.tipo === 'missao' ? '★' : pk.tipo === 'compra' ? '🛒' : '🎲';
    const where = pk.tipo === 'missao' ? `recompensa de ${pk.npc}` : pk.tipo === 'compra' ? `compra de ${pk.npc}` : 'só drop (sem quest nem loja para a classe)';
    const since = pk.marco && !pk.aqui ? ` <span class="muted">(desde ${esc(pk.marco)})</span>` : '';
    return `<div class="it-line">${icon} <span class="gem${pk.aqui ? ' new' : ''}">${esc(pk.name)}</span> ${esc(where)}${since}</div>`;
  }
  function stageBlock(stage, label, extra) {
    let h = `<div class="bd-sec${extra ? ' here' : ''}"><b>${esc(label)}: ${esc(stage.titulo)}</b>`;
    const pk = stage.pegar || [];
    h += pk.length ? pk.map(pickupLine).join('') : '<div class="it-line muted">nada novo da build para pegar nesta etapa</div>';
    const g = mainGroup(stage);
    if (g) h += `<div class="it-line muted">Links:</div><div class="bd-chips">${g.gems.map(gemChip).join('')}</div>`;
    // a regex da cidade em que você está: só as gems que o vendedor daquele ato vende
    const here = cur();
    const rx = (stage.regex_por_ato && here && stage.regex_por_ato[String(here.act)]) || stage.regex_vendedor;
    if (rx) {
      h += `<div class="it-line"><button class="copy" data-copy="${esc(rx)}">📋 Copiar regex da loja${stage.regex_por_ato && here ? ' (ato ' + here.act + ')' : ''}</button><span class="regex">${esc(rx)}</span></div>`;
      h += '<div class="it-line muted small">Destaca na loja: ligações desta etapa e da próxima, botas com movimento, arma, escudo e joalheria do plano, e as gems a comprar neste ato.</div>';
    }
    if (stage.regex_afixos) {
      h += `<div class="it-line"><button class="copy" data-copy="${esc(stage.regex_afixos)}">📋 Copiar regex de afixos</button><span class="regex">${esc(stage.regex_afixos)}</span></div>`;
      h += '<div class="it-line muted small">Mais larga: acha qualquer item com os afixos que o plano quer (vida, resistência, atributo). Para caçar upgrade.</div>';
    }
    const gear = (stage.gear || []).filter((x) => x.nome);
    if (gear.length) h += `<div class="it-line muted">Gear: ${gear.map((x) => esc(`${x.slot}: ${x.nome}${x.degrau ? ' (degrau ' + x.degrau + ')' : ''}`)).join(' · ')}</div>`;
    (stage.avisos || []).slice(0, 3).forEach((a) => { h += `<div class="it-line">⚠ ${esc(a)}</div>`; });
    return h + '</div>';
  }
  function renderBuild(step) {
    const box = $('buildBox'); if (!box || !step) return;
    const open = state.cfg.showBuild !== false;
    $('buildBody').classList.toggle('hidden', !open);
    $('buildToggle').textContent = `🧪 Build (Finder) ${open ? '▾' : '▸'}`;
    if (!open) return;
    const body = $('buildBody');
    if (!finderCfg().build) { body.innerHTML = '<div class="it-line muted">Escolha a build por etapas em ⚙ (precisa do PoE2 Synergy Finder aberto).</div>'; return; }
    if (build.loading && !build.stages) { body.innerHTML = '<div class="it-line muted">Perguntando ao Finder…</div>'; return; }
    if (build.error && !build.stages) { body.innerHTML = `<div class="it-line">⚠ ${esc(build.error)}</div>`; return; }
    if (!build.stages || !build.stages.length) { body.innerHTML = '<div class="it-line muted">Essa build não tem etapas (loadouts).</div>'; return; }
    const { here, now, next } = stagesForStep(step);
    let h = `<div class="bd-head">${esc(build.info ? (build.info.nome || '') : '')} <span class="muted">${esc(build.info ? [build.info.classe, build.info.ascendencia].filter(Boolean).join(' ') : '')}${build.error ? ' · ' + esc(build.error) : ''}</span></div>`;
    if (here) h += stageBlock(here, 'Nesta entrega', true);
    else if (now) h += stageBlock(now, state.playerLevel ? `Sua etapa (Lv ${state.playerLevel})` : 'Etapa desta zona', false);
    if (next && next !== here) {
      const pk = (next.pegar || []);
      h += `<div class="bd-sec"><b>Próximo marco: ${esc(next.titulo)}</b>` +
        (pk.length ? pk.map(pickupLine).join('') : '<div class="it-line muted">só subir de nível</div>') +
        (next.proximo === undefined ? '' : '') + '</div>';
    }
    body.innerHTML = h;
    body.querySelectorAll('button[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      await window.overlay.copyText(b.dataset.copy);
      showToast('Regex copiada: cole na busca da loja (Ctrl+F no vendor)');
    }));
    syncPanel();
  }

  // ---------- rendering ----------
  // ---------- Mapa do ato: zonas na posição do mapa-múndi do jogo (renderer/actmap.js + data/mappins.js) ----------
  const actMapCache = {};
  // Imagem de fundo do ato (screenshot do mapa-múndi calibrado em tools/mappins: renderer/worldmap/act<N>.jpg, fora do git).
  // undefined = ainda não testei; false = não existe; {w,h} = tamanho natural. Sem imagem, o painel desenha só pinos e linhas.
  const actMapImg = {};
  // Os pinos de data/mappins.js estão no espaço da imagem; tudo (pinos, rótulos, traços) cresce com K = largura / 340,
  // para o mapa ficar legível no tamanho em que o cartão é exibido.
  const ACT_IMG_REF_W = 340;
  function actMapImage(act) {
    if (actMapImg[act] !== undefined) return actMapImg[act];
    actMapImg[act] = false;
    const probe = new Image();
    probe.onload = () => { actMapImg[act] = { w: probe.naturalWidth, h: probe.naturalHeight }; const c = cur(); if (c && c.act === act) renderActMap(c); };
    probe.src = `worldmap/act${act}.jpg`;
    return false;
  }
  function actMapLabel(name) {
    // até 3 linhas de ~11 letras: o rótulo fica sob o pino sem invadir o vizinho
    const words = name.replace(/^The /, '').split(' ');
    const lines = [];
    words.forEach((w) => {
      const last = lines[lines.length - 1];
      if (last !== undefined && (last + ' ' + w).length <= 11) lines[lines.length - 1] = last + ' ' + w;
      else lines.push(w);
    });
    if (lines.length > 3) { lines[2] = lines.slice(2).join(' '); lines.length = 3; }
    return lines;
  }
  function renderActMap(s) {
    const svg = $('actMap'); if (!svg || !window.ACTMAP) return;
    const open = state.cfg.showActMap !== false;
    $('actMapBody').classList.toggle('hidden', !open);
    $('actMapToggle').textContent = `🧭 Mapa do ato ${open ? '▾' : '▸'}`;
    if (!open) return;
    const m = actMapCache[s.act] || (actMapCache[s.act] = window.ACTMAP.layout(s.act, window.MAPPINS || {}, AREAS, state.all.filter((x) => x.act === s.act).map((x) => x.area)));
    if (!m.nodes.length) { svg.innerHTML = ''; return; }
    const here = m.pinOf[s.area] || null;
    let next = null;   // o próximo pino diferente do atual, na rota visível
    for (let i = state.idx + 1; i < state.steps.length; i++) {
      const p = m.pinOf[state.steps[i].area];
      if (p && p !== here) { next = p; break; }
    }
    const onRoute = new Set(state.steps.filter((x) => x.act === s.act).map((x) => m.pinOf[x.area]));
    const img = actMapImage(s.act);   // com a imagem do jogo o quadro é a imagem inteira e tudo cresce junto
    const K = img ? img.w / ACT_IMG_REF_W : 1;
    const LH = 11 * K, CW = 5.6 * K, PAD = 46;
    const xs = m.nodes.map((n) => n.x), ys = m.nodes.map((n) => n.y);
    const x0 = img ? 0 : Math.min(...xs) - PAD, y0 = img ? 0 : Math.min(...ys) - 26;
    const X = (n) => n.x - x0, Y = (n) => n.y - y0;
    const by = {}; m.nodes.forEach((n) => { by[n.id] = n; });
    // rótulo embaixo do pino; se bater em outro pino ou rótulo, em cima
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
    // sem ligação direta (vai de waypoint ou pela cidade): linha tracejada só para mostrar o destino
    if (here && next && !adjacent) h += `<line class="am-edge jump" stroke-dasharray="${3 * K} ${5 * K}" x1="${X(by[here])}" y1="${Y(by[here])}" x2="${X(by[next])}" y2="${Y(by[next])}"/>`;
    m.nodes.forEach((n) => {
      const cls = ['am-node', n.town ? 'town' : '', n.id === here ? 'cur' : '', n.id === next ? 'nxt' : '',
        n.areas.some((id) => state.visited.has(id)) ? 'seen' : '', onRoute.has(n.id) ? '' : 'off'].filter(Boolean).join(' ');
      const x = X(n), y = Y(n), L = labels[n.id];
      const d = 8 * K;
      const mark = n.town ? `<rect class="am-pin" x="${x - 7 * K}" y="${y - 7 * K}" width="${14 * K}" height="${14 * K}" rx="3"/>`
        : n.wp ? `<path class="am-pin wp" d="M${x} ${y - d}l${d} ${d}-${d} ${d}-${d}-${d}z"/>` : `<circle class="am-pin" cx="${x}" cy="${y}" r="${6 * K}"/>`;
      h += `<g class="${cls}"><title>${esc(n.n)}${n.wp ? ' (waypoint)' : ''}</title>` +
        (n.id === here || n.id === next ? `<circle class="am-ring" cx="${x}" cy="${y}" r="${13 * K}"/>` : '') + mark +
        L.lines.map((t, i) => `<text x="${x}" y="${L.top + 9 * K + i * LH}">${esc(t)}</text>`).join('') + '</g>';
    });
    const bottom = Math.max(...boxes.map((b) => b.y2));
    svg.classList.toggle('with-img', !!img);
    svg.style.setProperty('--k', K);
    svg.setAttribute('viewBox', img ? `0 0 ${img.w} ${img.h}` : `0 0 ${Math.max(...xs) - x0 + PAD} ${bottom + 6}`);
    svg.innerHTML = h;
  }

  // ---------- Recompensa da quest: importa ou não para a build do plano ----------
  const gemKey = (n) => String(n || '').toLowerCase().replace(/ support$/, '').replace(/['’]/g, '').trim();
  function planGems() {
    // gem do plano -> nível da primeira etapa em que ela aparece (quanto menor, mais cedo você precisa dela)
    const out = {};
    (build.stages || []).forEach((st) => (st.gems || []).forEach((grp) => (grp.gems || []).forEach((g) => {
      const k = gemKey(g.name);
      if (out[k] === undefined || st.level < out[k]) out[k] = st.level;
    })));
    return out;
  }
  function renderReward(s) {
    const box = $('curReward'); if (!box) return;
    box.innerHTML = '';
    const ids = (s.quests || []).filter((q) => REWARDS[q]);
    if (!ids.length) return;
    // No PoE 2 a recompensa de quest é permanente e igual para todas as classes (+res, +spirit, +vida, charm, pontos):
    // não depende da build. A gema vem de Uncut Skill Gem, não da quest.
    box.innerHTML = ids.map((qid) => {
      const q = REWARDS[qid];
      const r = s.reward ? [s.reward] : (q.r || []);   // a entrega deste passo; sem ela, tudo o que a quest dá
      return `<div class="reward yes"><span class="rw-tag">Recompensa</span> ${esc(q.n)}: <b>${r.map(esc).join('</b> · <b>')}</b>${q.npc ? ` <span class="muted">(${esc(q.npc)})</span>` : ''}</div>`;
    }).join('');
  }

  // ---------- Regex da loja por ato: builds por etapas lidas da pasta do Finder (builds-teste/<nome>/etapas.md) ----------
  // Cada etapa do `lab stages` traz a regex de vendedor (bases e afixos do gear daquela etapa). Para cada ato da rota o
  // overlay escolhe a etapa de maior nível que ainda cabe no ato (nível <= último nível de área do ato): é o gear que
  // dá para comprar e usar ali. Não precisa do Finder aberto: lê os arquivos.
  const rx = { list: [], error: null, root: '' };
  async function loadRegexBuilds() {
    const r = await window.overlay.stagesList();
    rx.list = (r && r.builds) || []; rx.error = (r && r.erro) || null; rx.root = (r && r.root) || '';
    fillRegexSelect();
    renderRegex(cur());
  }
  function fillRegexSelect() {
    const sel = $('regexBuild'); if (!sel) return;
    const want = state.cfg.regexBuild || '';
    sel.innerHTML = '<option value="">— build —</option>';
    rx.list.forEach((b) => { const o = document.createElement('option'); o.value = b.path; o.textContent = `${b.nome}${b.classe ? ' · ' + b.classe : ''}`; o.title = b.path; sel.appendChild(o); });
    sel.value = rx.list.some((b) => b.path === want) ? want : '';
    const fr = $('finderRoot'); if (fr && !fr.matches(':focus')) fr.value = (state.cfg.finder && state.cfg.finder.root) || rx.root || '';
  }
  // faixa de níveis de cada ato da rota: do menor ao maior nível das áreas que a rota visita no ato (cidade incluída)
  function actLevelRange(act) {
    const lv = state.all.filter((x) => x.act === act).map((x) => (AREAS[x.area] || {}).lv).filter((v) => v);
    return lv.length ? { start: Math.min(...lv), end: Math.max(...lv) } : null;
  }
  function stageForAct(build, act) {
    const r = actLevelRange(act); if (!r || !build.etapas.length) return null;
    const fit = build.etapas.filter((e) => e.level <= r.end);
    return fit.length ? fit[fit.length - 1] : build.etapas[0];
  }
  function regexBuild() { return rx.list.find((b) => b.path === state.cfg.regexBuild) || null; }
  function rxBlock(e, label, sub, isCur) {
    const gems = (e.gems || []).map((g) => esc(g.replace(/~~/g, ''))).join(' · ');
    return `<div class="rx-act${isCur ? ' cur' : ''}"><div class="rx-head"><b>${esc(label)}</b><span class="rx-lv">${esc(sub)}</span><span class="spacer"></span>` +
      (e.regex ? `<button class="copy" data-copy="${esc(e.regex)}">📋 Copiar</button>` : '<span class="rx-lv">sem gear planejada</span>') + `</div>` +
      (e.regex ? `<span class="regex">${esc(e.regex)}</span>` : '') + (gems ? `<div class="rx-gems">${gems}</div>` : '') + `</div>`;
  }
  function renderRegex(step) {
    const body = $('regexBody'); if (!body || !step) return;
    const b = regexBuild();
    if (rx.error && !rx.list.length) { body.innerHTML = `<div class="it-line">⚠ ${esc(rx.error)}</div><div class="it-line muted small">Aponte a pasta do Finder em ⚙ (campo abaixo da build) ou gere uma build com <b>lab stages</b>.</div>`; return; }
    if (!b) { body.innerHTML = `<div class="it-line muted">Escolha a build acima (${rx.list.length} com etapas em builds-teste). A regex vem do gear planejado em cada etapa; cole na busca da loja.</div>`; return; }
    let h = '';
    R.acts.forEach((a) => {
      const e = stageForAct(b, a.act); if (!e) return;
      const r = actLevelRange(a.act);
      h += rxBlock(e, a.name, `etapa L${e.level}${e.respec ? ' respec' : ''} · zonas ${r.start}-${r.end}`, a.act === step.act);
    });
    const lvl = state.playerLevel;
    if (lvl) {
      const mine = b.etapas.filter((e) => e.level <= lvl).pop() || b.etapas[0];
      h += `<div class="it-line muted small">Sua etapa pelo nível do log (Lv ${lvl}): <b>L${mine.level}</b>. A regex do ato vale para o que a loja daquele ato vende; a da sua etapa, para o gear que você já pode usar.</div>`;
    }
    h += `<details class="rx-all"><summary>Todas as etapas (${b.etapas.length})</summary>` + b.etapas.map((e) => rxBlock(e, `L${e.level}${e.respec ? ' respec - ' + e.respec : ''}`, (e.gear || []).map((g) => g.nome).join(', '), false)).join('') + `</details>`;
    body.innerHTML = h;
    body.querySelectorAll('button[data-copy]').forEach((btn) => btn.addEventListener('click', async () => {
      await window.overlay.copyText(btn.dataset.copy);
      showToast('Regex copiada: cole na busca da loja do vendedor');
    }));
    syncPanel();
  }

  // ---------- Consertar: personagem real (snapshot do PoB) contra a etapa do plano, o mais distante primeiro ----------
  // Sem build escolhida em ⚙, o Finder compara com os alvos por faixa do juiz (vida+ES, resistência a partir dos mapas,
  // atributos, pontos, supports, mana, slots): serve à campanha antes de haver plano. `noPlan` marca esse modo.
  const fix = { data: null, error: null, loading: false, importing: false, noPlan: false };
  async function loadFix() {
    const f = finderCfg();
    fix.noPlan = !f.build;
    fix.loading = true; renderFix();
    const r = await window.overlay.finderGet('/api/pob/diagnose' + (f.build ? '?plan=' + encodeURIComponent(f.build) : ''));
    fix.loading = false;
    if (!r || r.ok === false) { fix.data = null; fix.error = (r && r.erro) || 'o Finder não respondeu'; }
    else {
      fix.data = r; fix.error = null;
      // a ficha do painel mostra o Urgente desta medida (a etapa do plano, ou os alvos do juiz), não a de quando foi baixada
      if (ficha.data) {
        const urg = (r.consertar || []).filter((x) => x.estado === 'longe' || x.estado === 'médio').sort((a, b) => b.distancia - a.distancia).slice(0, 2);
        ficha.data = { ...ficha.data, consertar: r.consertar, em_dia: r.em_dia, etapa: r.etapa, urgente: urg };
      }
    }
    renderFix();
  }
  // Importar o personagem: o Finder baixa o JSON da conta GGG com a sessão OAuth do PoB 2 instalado (`name=`: o
  // personagem do Client.txt; sem nome, o personagem marcado como atual na conta) e o motor PoB headless o transforma
  // em `Snapshot <nome>.xml` na pasta Builds do PoB 2. Se a conta não estiver autorizada no PoB, cai para os JSON
  // guardados na biblioteca do Finder (colados na interface dele) e mostra os dois erros se nada servir.
  const lower = (x) => String(x || '').toLowerCase();
  const enc = encodeURIComponent;
  // Personagens da conta GGG (sessão do PoB 2) para o seletor da ficha; `fichaChar` na config é a escolha do autor
  // (2026-12-05: um personagem novo não tem levelup no Client.txt ainda, e a ficha ficava no anterior).
  // A lista da conta tem limite apertado na API da GGG (2 por 10 s e 5 por 5 min, penalidade de 5 min; lido nos cabeçalhos em
  // 2026-12-05): pede uma vez por abertura e guarda por 30 min; um 429 marca a espera e a lista não é pedida de novo antes.
  const chars = { list: [], error: null, at: 0, waitUntil: 0 };
  async function loadCharList(force) {
    if (!force && Date.now() - chars.at < 1800000 && chars.list.length) return chars.list;
    if (Date.now() < chars.waitUntil) throw new Error(`API da GGG: lista de personagens bloqueada por mais ${Math.ceil((chars.waitUntil - Date.now()) / 1000)} s`);
    const list = await window.overlay.finderGet('/api/pob/characters?source=ggg');
    if (!list || list.ok === false) {
      chars.error = (list && list.erro) || 'o Finder não respondeu';
      const m = /espere (\d+) s/.exec(chars.error);
      if (m) chars.waitUntil = Date.now() + (Number(m[1]) + 5) * 1000;
      syncPanel(); throw new Error(chars.error);
    }
    chars.list = list.personagens || []; chars.error = null; chars.at = Date.now(); syncPanel();
    return chars.list;
  }
  // o personagem da ficha: o escolhido no painel, senão o do levelup do Client.txt
  function fichaName() { return state.cfg.fichaChar || state.playerName || null; }
  async function setGuide(key) {   // guia de build escolhido no painel (o seletor do overlay fica escondido)
    state.cfg = await window.overlay.setConfig({ buildGuide: key || null });
    fillGuideSelect(); renderGuide(cur()); renderRegex(cur()); syncPanel();
  }
  async function setFichaChar(name) {
    state.cfg.fichaChar = name || null;
    await window.overlay.setConfig({ fichaChar: state.cfg.fichaChar });
    ficha.at = 0; ficha.data = null; ficha.error = null;
    loadFicha(true, 'manual');
  }
  // O personagem da conta GGG quando nem o painel nem o Client.txt disseram o nome: o marcado como atual, senão o de maior nível.
  async function gggCurrentName() {
    if (state.cfg.fichaChar) return state.cfg.fichaChar;
    let chars;
    try { chars = await loadCharList(false); }
    catch (e) { if (state.playerName) return state.playerName; throw e; }   // lista bloqueada: o personagem do Client.txt serve (o endpoint do personagem é outro limite)
    // o nome do Client.txt só vale se o personagem ainda existe na conta (um apagado ficava preso na ficha); a lista
    // guardada pode ser de antes de um personagem novo (2026-12-06: o levelup do Warrior novo caía no Druid, o de maior
    // nível): sem o nome nela, pede a lista de novo uma vez; se a API bloquear, o nome do Client.txt vale
    const temNome = (lista) => state.playerName && lista.some((c) => lower(c.nome) === lower(state.playerName));
    if (temNome(chars)) return state.playerName;
    if (state.playerName && Date.now() - chars.at > 10000) {
      try { chars = await loadCharList(true); } catch (e) { return state.playerName; }
      if (temNome(chars)) return state.playerName;
    }
    const pick = chars.find((c) => c.atual) || chars.slice().sort((a, b) => (b.nivel || 0) - (a.nivel || 0))[0];
    if (!pick) throw new Error('a conta GGG não tem personagem');
    return pick.nome;
  }
  // Sem sessão GGG: o JSON guardado na biblioteca do Finder (o do personagem do log, senão o mais recente).
  async function libraryPick() {
    const list = await window.overlay.finderGet('/api/pob/characters');
    if (!list || list.ok === false) throw new Error((list && list.erro) || 'o Finder não respondeu');
    const chars = list.personagens || [];
    if (!chars.length) throw new Error('nenhum JSON de personagem guardado no Finder (Minha conta GGG → Snapshot JSON oficial)');
    const mine = fichaName() && chars.find((c) => lower(c.nome) === lower(fichaName()));
    return (mine || chars.slice().sort((a, b) => String(b.importado_em).localeCompare(String(a.importado_em)))[0]).id;
  }
  // Ficha do personagem (painel): itens e gems como o jogo mostra (JSON da GGG), medidas e alvos do PoB (Consertar).
  // `refresh` baixa de novo (grava o Snapshot e mede); sem `refresh`, a última ficha gravada no Finder. A API da GGG
  // tem limite de pedidos: fora do botão, no máximo um pedido a cada FICHA_FLOOR, só em levelup e ao entrar na cidade
  // (onde o gear muda); um 429 devolve "espere N s" e a ficha espera.
  const ficha = { data: null, error: null, loading: false, at: 0, waitUntil: 0, why: null };
  // Preview de item (2026-12-05): o texto copiado no jogo (Ctrl+C) vai ao Finder, que equipa o item no Snapshot dentro do PoB 2
  // e devolve o que sobe e o que desce (/api/pob/item-preview). Sem nota: o painel mostra as medidas.
  const itemPreview = { data: null, error: null, loading: false, text: null };
  // Guia do Mobalytics por link (2026-12-05): o main lê a página numa janela escondida, o Finder grava o guia (guides.js) e
  // gera a build por etapas; depois o painel segue a build nova e as janelas recarregam para ver o guia.
  let importingGuide = false;
  async function removeGuide(slug) {
    if (importingGuide || !slug) return;
    importingGuide = true;
    try {
      const r = await window.overlay.finderPost('/api/guide/remove', { slug });
      if (!r || r.ok === false || r.error) { showToast('Remover guia: ' + ((r && (r.erro || r.error)) || 'o Finder não respondeu (ele precisa estar aberto)')); return; }
      if (state.cfg.buildGuide === slug) await window.overlay.setConfig({ buildGuide: null });
      showToast('Guia removido. Recarregando…');
      setTimeout(() => window.overlay.reloadAll(), 800);
    } finally { importingGuide = false; syncPanel(); }
  }
  // atualizar = ler de novo no site e regenerar só o guia do overlay (sem refazer a build por etapas no PoB)
  async function updateGuide(url) {
    if (importingGuide || !url) return;
    importingGuide = true;
    showToast('Lendo o guia no Mobalytics…');
    try {
      const f = await window.overlay.guideFetch(url);
      if (!f || f.ok === false) { showToast('Guia: ' + ((f && f.erro) || 'não li a página')); return; }
      const r = await window.overlay.finderPost('/api/guide/import', { url: f.url, doc: f.doc, stages: false });
      if (!r || r.ok === false || r.error) { showToast('Guia: ' + ((r && (r.erro || r.error)) || 'o Finder não respondeu (ele precisa estar aberto)')); return; }
      showToast(`Guia ${r.nome} atualizado: ${(r.variantes || []).length} variantes. Recarregando…`);
      setTimeout(() => window.overlay.reloadAll(), 800);
    } finally { importingGuide = false; syncPanel(); }
  }
  async function importGuide(url) {
    if (importingGuide) return;
    importingGuide = true;
    showToast('Lendo o guia no Mobalytics…');
    syncPanel();
    try {
      const f = await window.overlay.guideFetch(url);
      if (!f || f.ok === false) { showToast('Guia: ' + ((f && f.erro) || 'não li a página')); return; }
      showToast('Guia lido. Gerando o guia do overlay e a build por etapas no PoB… (1 a 3 min)');
      const r = await window.overlay.finderPost('/api/guide/import', { url: f.url, doc: f.doc });
      if (!r || r.ok === false || r.error) { showToast('Guia: ' + ((r && (r.erro || r.error)) || 'o Finder não respondeu')); return; }
      const st = r.etapas || {};
      showToast(`Guia ${r.nome}: ${(r.variantes || []).length} variantes; etapas ${st.aprovada ? 'aprovadas' : 'reprovadas'} (nota ${st.nota == null ? '?' : st.nota})${(r.avisos || []).length ? ' · ' + r.avisos.length + ' aviso(s) em etapas.md' : ''}. Recarregando…`);
      await window.overlay.setConfig({ buildGuide: r.slug, finder: { build: st.loadouts || null } });
      setTimeout(() => window.overlay.reloadAll(), 1500);
    } finally { importingGuide = false; syncPanel(); }
  }
  async function previewItem(text) {
    if (itemPreview.loading) return;
    text = String(text || '').trim();
    if (!text) { try { text = String(await window.overlay.readClipboard() || '').trim(); } catch (e) { text = ''; } }
    if (!/^(Item Class|Rarity):/im.test(text)) { itemPreview.error = 'a área de transferência não tem um item: Ctrl+C sobre o item no jogo e clique de novo'; itemPreview.data = null; syncPanel(); return; }
    itemPreview.loading = true; itemPreview.error = null; itemPreview.text = text; syncPanel();
    const f = finderCfg();
    const name = ficha.data && ficha.data.personagem ? ficha.data.personagem.nome : null;
    const r = await window.overlay.finderPost('/api/pob/item-preview', { text, name: name || undefined, plan: f.build || undefined });
    itemPreview.loading = false;
    if (!r || r.ok === false || r.error) { itemPreview.error = (r && (r.erro || r.error)) || 'o Finder não respondeu'; itemPreview.data = null; }
    else { itemPreview.data = r; itemPreview.error = null; }
    syncPanel();
  }
  const FICHA_FLOOR = 120000;
  async function loadFicha(refresh, why) {
    if (ficha.loading) return;
    const now = Date.now();
    // o piso entre pedidos não segura a troca de personagem (a ficha na tela é de outro nome)
    const fichaDeOutro = ficha.data && ficha.data.personagem && fichaName() && lower(ficha.data.personagem.nome) !== lower(fichaName());
    if (refresh && why !== 'manual' && !fichaDeOutro && now - ficha.at < FICHA_FLOOR) return;
    if (refresh && now < ficha.waitUntil) { showToast(`API da GGG: espere ${Math.ceil((ficha.waitUntil - now) / 1000)} s antes de atualizar a ficha`); return; }
    ficha.loading = true; ficha.why = why || null; syncPanel();
    const f = finderCfg();
    const plan = f.build ? '&plan=' + enc(f.build) : '';
    let r = null;
    const errors = [];
    if (!refresh) r = await window.overlay.finderGet('/api/pob/ficha?cache=1' + (fichaName() ? '&name=' + enc(fichaName()) : '') + plan);
    if (!refresh && r && r.ok !== false && r.personagem && fichaName() && lower(r.personagem.nome) !== lower(fichaName())) {
      // a ficha gravada é de outro personagem (o Finder devolve a mais recente quando a do nome ainda não existe):
      // mostra essa enquanto baixa a certa (era o que prendia a ficha no personagem anterior, 2026-12-05)
      ficha.data = r; ficha.error = null; ficha.loading = false; syncPanel();
      return loadFicha(true, why || 'troca');
    }
    else {
      try {
        r = await window.overlay.finderGet('/api/pob/ficha?refresh=1&name=' + enc(await gggCurrentName()) + plan);
        if (!r || r.ok === false) throw new Error((r && r.erro) || 'o Finder não respondeu');
      } catch (e) {
        errors.push(e && e.message ? e.message : String(e));
        try {
          r = await window.overlay.finderGet('/api/pob/ficha?refresh=1&build=' + enc(await libraryPick()) + plan);
          if (!r || r.ok === false) throw new Error((r && r.erro) || 'o Finder não respondeu');
        } catch (e2) { errors.push(e2 && e2.message ? e2.message : String(e2)); r = null; }
      }
    }
    ficha.loading = false;
    if (!r || r.ok === false) {
      ficha.error = errors.length ? errors.join(' · ') : ((r && r.erro) || 'o Finder não respondeu');
      const m = /espere (\d+) s/.exec(ficha.error);
      if (m) ficha.waitUntil = Date.now() + (Number(m[1]) + 5) * 1000;
    } else {
      ficha.data = r; ficha.error = null;
      if (!r.cache) {
        ficha.at = Date.now();
        // a ficha traz as mesmas linhas do diagnóstico: a aba Consertar fica em dia sem medir de novo
        fix.data = r; fix.error = null; fix.noPlan = !f.build; renderFix();
        if (why === 'manual') showToast(`Ficha atualizada: ${r.personagem.nome} Lv ${r.personagem.nivel} (${(r.equipamento || []).length} itens, ${(r.gems || []).length} skills)`);
      }
    }
    syncPanel();
  }
  async function importCharacter() {
    if (fix.importing || ficha.loading) return;
    fix.importing = true; renderFix();
    await loadFicha(true, 'manual');
    fix.importing = false;
    if (ficha.error && !ficha.data) { fix.data = null; fix.error = 'Importar: ' + ficha.error; }
    renderFix();
  }
  function fixRow(r) {
    const pct = Math.round((1 - r.distancia) * 100);
    return `<div class="fx-row fx-${r.estado === 'médio' ? 'medio' : r.estado}">` +
      `<div class="fx-top"><span class="fx-chip">${esc(r.estado)}</span><b>${esc(r.nome)}</b><span class="spacer"></span><span class="fx-val">${esc(r.atual)} <span class="muted">de</span> ${esc(r.alvo)}</span></div>` +
      `<div class="fx-bar"><i style="width:${pct}%"></i></div>` +
      (r.detalhe || []).map((d) => `<div class="fx-det">${esc(d)}</div>`).join('') +
      `<div class="fx-how">${esc(r.como)}</div></div>`;
  }
  function renderFix() {
    const body = $('fixBody'); if (!body) return;
    syncPanel();
    if (fix.importing) { body.innerHTML = '<div class="it-line muted">Importando o personagem no PoB headless e gravando o Snapshot… (alguns segundos)</div>'; return; }
    if (fix.loading) { body.innerHTML = `<div class="it-line muted">Medindo o personagem ${fix.noPlan ? 'contra os alvos do juiz' : 'e a etapa'} no PoB… (alguns segundos)</div>`; return; }
    if (fix.error) {
      body.innerHTML = `<div class="it-line">⚠ ${esc(fix.error)}</div>` + '<div class="it-line muted">Caminhos para o snapshot: <b>⤓ importar</b> com o Finder aberto (ele baixa o personagem da conta GGG com a sessão do PoB 2; a conta precisa estar autorizada no PoB: Import from website → Authorize; sem sessão, usa o JSON colado em Minha conta GGG → Snapshot JSON oficial do Finder), ou no PoB: build nova → Import/Export Build → Import from website → seu personagem → árvore e itens → salvar com "Snapshot" no nome. A medida refaz sozinha quando o Snapshot muda.</div>';
      return;
    }
    const d = fix.data;
    if (!d) { body.innerHTML = '<div class="it-line muted">↻ compara o seu personagem (Snapshot do PoB) com o plano escolhido em ⚙, ou, sem plano, com os alvos do juiz por faixa de nível. ⤓ importar grava o Snapshot pelo Finder.</div>'; return; }
    const age = d.snapshot ? (d.snapshot.minutos < 60 ? `há ${d.snapshot.minutos} min` : `há ${Math.round(d.snapshot.minutos / 60)} h`) : '';
    let h = `<div class="bd-head">${esc(d.snapshot ? d.snapshot.nome : 'snapshot')} <span class="muted">Lv ${d.nivel} · tirado ${age} · comparado com ${esc(d.etapa)}</span></div>`;
    if (d.snapshot && d.snapshot.minutos > 45) h += '<div class="it-line">⚠ Snapshot antigo: importe o personagem de novo no PoB e salve para atualizar.</div>';
    h += d.consertar.length ? d.consertar.map(fixRow).join('') : '<div class="it-line">Tudo no alvo.</div>';
    if (d.em_dia.length) h += `<div class="fx-ok"><b>Em dia:</b> ${d.em_dia.map((r) => esc(r.nome)).join(' · ')}</div>`;
    h += fix.noPlan
      ? '<div class="it-line muted small">Sem plano em ⚙: alvo = metas por faixa de nível do juiz do Finder (escolha de método, não regra do jogo). Escolha uma build por etapas para comparar com a etapa.</div>'
      : '<div class="it-line muted small">Alvo = a etapa do plano, medida no PoB nas mesmas condições. O mercenário não entra.</div>';
    body.innerHTML = h;
    syncPanel();
  }

  // ---------- Topo da zona: VOCÊ ESTÁ AQUI, PRÓXIMA SAÍDA, IGNORE ----------
  // A próxima saída vem só da rota visível no modo atual (o passo seguinte fora desta zona). Dica de skip que a
  // rota do modo não segue fica escondida pelo campo `modes` do passo, então as duas nunca se contradizem.
  const shortName = (n) => String(n || '').replace(/^The /, '');
  // Código do passo (o id da rota, ex.: a8-11): aparece em cada card para o jogador apontar onde viu algo estranho.
  const idTag = (x) => x && x.id ? ` <span class="step-id" title="Código deste passo na rota">${esc(x.id)}</span>` : '';
  // Onde o jogador está de fato (última zona do Client.txt), quando difere da zona do passo: está a caminho dela.
  function transitArea(s) {
    const a = state.lastArea;
    return a && a !== s.area && AREAS[a] ? a : null;
  }
  // Como ir de uma zona a outra: a pé se são vizinhas; cidade; WP do destino; ou WP de uma vizinha do destino
  // (preferindo a que o texto do passo cita, ex.: "WP Lunaris Concourse") e depois a pé.
  function travel(from, to, hint) {
    const A = AREAS[to] || {}, conns = ((AREAS[from] || {}).c || []);
    if (conns.includes(to)) return { how: 'a pé, saída desta zona', near: true };
    if (TOWNS.has(to)) return { how: 'volte para a cidade (portal ou logout)' };
    if (A.wp) return { how: 'pelo waypoint (logout ou portal para a cidade, depois WP)' };
    const hops = (A.c || []).filter((id) => AREAS[id] && AREAS[id].wp && !TOWNS.has(id));
    const text = String(hint || '').toLowerCase();
    const hop = hops.find((id) => text.includes(shortName(AREAS[id].n).toLowerCase())) || hops.find((id) => state.visited.has(id)) || hops[0];
    if (hop) return { how: `WP <b>${esc(AREAS[hop].n)}</b> (logout ou portal, depois WP) → a pé até ${esc(A.n || to)}`, html: true };
    return { how: 'por waypoint, logout ou cidade' };
  }
  // Rótulo de marcador no mapa: nome inteiro (sem "The "), quebrado em linhas de até 14 letras, nunca cortado com "…".
  function markLines(label) {
    const out = [];
    shortName(label).split(/\s+/).forEach((w) => {
      const last = out.length - 1;
      if (last >= 0 && (out[last] + ' ' + w).length <= 14) out[last] += ' ' + w; else out.push(w);
    });
    return out;
  }
  function zoneRun(s) {
    const now = [];
    let i = state.idx;
    while (i < state.steps.length && state.steps[i].area === s.area && state.steps[i].act === s.act) { now.push(state.steps[i]); i++; }
    return { now, i, exit: state.steps[i] || null };
  }
  function renderTodo(s) {
    const run = zoneRun(s);
    const { now, i } = run;
    const away = transitArea(s);
    // A caminho: a próxima saída é a zona deste passo, vista de onde o jogador está.
    const exit = away ? s : run.exit;
    const from = away || s.area;
    const area = AREAS[s.area] || {};
    const conns = (area.c || []).filter((id) => AREAS[id]);
    const later = [];   // a rota volta a esta zona mais tarde no ato
    for (let j = i; j < state.steps.length && state.steps[j].act === s.act; j++) if (state.steps[j].area === s.area) later.push(state.steps[j]);

    // 1. Você está aqui
    const meta = [esc(s.actName)];
    if (s.lvl) meta.push(`nível alvo ${s.lvl}`);
    if (area.n && !TOWNS.has(s.area)) meta.push(area.wp ? 'tem WP' : 'sem WP');
    meta.push(later.length ? '<span class="back">tem tarefa aqui depois</span>' : 'sem tarefa aqui depois');
    $('hereMeta').innerHTML = away ? `<span class="back">a caminho do passo ${esc(s.id)}</span>` : meta.join(' · ');
    $('todoLabel').textContent = away ? `O que fazer ao chegar em ${(AREAS[s.area] || {}).n || s.zone}` : 'O que fazer aqui';

    // 2. Próxima saída: uma só
    const nx = $('nextExit');
    if (!exit) { nx.innerHTML = '<span class="blk-label">Próxima saída</span><div class="nx-name">Fim da rota</div>'; }
    else {
      const exitName = (AREAS[exit.area] || {}).n || exit.zone;
      const prev = state.steps[state.idx - 1];
      const hint = (away ? (prev ? [prev] : []) : now).map((x) => x.title + ' ' + (x.notes || []).join(' ')).join(' ');
      const tr = travel(from, exit.area, hint);
      const near = !!tr.near;
      const how = tr.html ? tr.how : esc(tr.how);
      // como achar: direção do último passo daqui e os pontos marcados com → nos títulos (sem repetir o destino)
      const dest = shortName(exitName).toLowerCase();
      const via = [];
      // título que leva a OUTRA zona vizinha (ex.: Bath House no Completo: o título fala da Lunaris, a rota vai à
      // High Gardens antes) não serve de caminho para esta saída
      const otherZones = conns.filter((id) => id !== exit.area).map((id) => shortName(AREAS[id].n).toLowerCase());
      (away ? [] : now).forEach((x) => {
        const segs = x.title.split('→').slice(1).map((seg) => seg.trim().replace(/[.:;]+$/, ''));
        if (segs.some((seg) => otherZones.some((z) => seg.toLowerCase().includes(z)))) return;
        segs.forEach((seg) => {
          const low = shortName(seg).toLowerCase();
          if (seg && seg.length <= 32 && !low.includes(dest) && !dest.includes(low) && !via.includes(seg)) via.push(seg);
        });
      });
      const withDir = now.filter((x) => x.dir !== undefined).pop();
      const find = [];
      if (near && withDir) find.push(`<b>${DIR_ARROW[withDir.dir] || ''} ${DIR_WORD[withDir.dir] || ''}</b>`);
      if (via.length) find.push('pelo caminho: ' + via.map(esc).join(' → '));
      nx.innerHTML = '<span class="blk-label">Próxima saída</span>' +
        `<div class="nx-name">➜ ${esc(exitName)}${exit.act !== s.act ? ` <span class="nx-act">${esc(exit.actName)}</span>` : ''}${exit.sp ? ' <span class="sp">+PONTO</span>' : ''}</div>` +
        `<div class="nx-how">${how}${find.length ? ' · ' + find.join(' · ') : ''}</div>`;
    }

    // 3. Ignore: saídas desta zona que não são a próxima (puladas pela rota ou já visitadas); as que a rota usa
    // mais tarde ficam numa linha à parte, para não serem confundidas com "ignorar".
    const before = new Set(state.steps.slice(0, state.idx).filter((x) => x.act === s.act).map((x) => x.area));
    const laterExits = new Set();
    for (let j = i; j < state.steps.length - 1 && state.steps[j].act === s.act; j++) {
      if (state.steps[j].area === s.area && state.steps[j + 1].area !== s.area) laterExits.add(state.steps[j + 1].area);
    }
    const ahead = new Set(state.steps.slice(i).filter((x) => x.act === s.act).map((x) => x.area));
    const skip = [], passed = [], afterwards = [];
    conns.forEach((id) => {
      if (exit && id === exit.area) return;
      if (laterExits.has(id) || ahead.has(id)) afterwards.push(id);
      else if (before.has(id)) passed.push(id);
      else {
        const hid = state.all.find((x) => x.act === s.act && x.area === id && !x.modes && !state.steps.includes(x));
        skip.push({ id, why: hid ? (hid.sp ? '+1 ponto, mas ' : '') + (hid.skipWhy || 'fora do modo atual').replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase()) : 'fora da rota' });
      }
    });
    const ig = $('ignoreBox');
    if (away) { skip.length = 0; passed.length = 0; afterwards.length = 0; }
    const items = skip.map((x) => `<span class="ig skip"><s>${esc(AREAS[x.id].n)}</s> <i>${esc(x.why)}</i></span>`)
      .concat(passed.map((id) => `<span class="ig from"><s>${esc(AREAS[id].n)}</s> <i>já passou</i></span>`));
    let ih = items.length ? `<span class="blk-label">Ignore</span><div class="ig-list">${items.join('')}</div>` : '';
    if (afterwards.length) ih += `<div class="ig-later">Agora não: <span>↩ ${afterwards.map((id) => esc(AREAS[id].n)).join(', ')}</span> <i>a rota vai lá depois</i></div>`;
    ig.innerHTML = ih;
    ig.classList.toggle('hidden', !ih);

    // Tarefas que ficam para a próxima passada por esta zona (as de agora já estão no título e logo abaixo)
    const line = (x) => `<li><span class="badge k-${x.kind}">${KIND_ICON[x.kind] || '➜'}</span> ${esc(stepTitle(x))}${x.sp ? ' <span class="sp">+PONTO</span>' : ''}${gearTag(x)}${idTag(x)}</li>`;
    $('zoneTodo').innerHTML = later.length ? `<div class="todo-later"><b>Quando voltar aqui</b> (não agora):<ul>${later.map(line).join('')}</ul></div>` : '';
  }

  // ---------- Guia de build (data/guides.js, gerado por tools/guia.py de um guia do Mobalytics) ----------
  // Cada guia tem uma variante por ato (gemas, árvore, gear, regex) e passos em português presos à zona da rota.
  // O passo aparece em três lugares: sob o passo da rota (quando é desta zona), na aba Guia e no trilho da bússola.
  const GUIDES = window.GUIDES || {};
  function guideCur() { return GUIDES[state.cfg.buildGuide] || null; }
  function guideWhen(x) {
    const p = [];
    if (x.area) p.push(areaName(x.area).replace(/^The /, ''));
    if (x.lvl) p.push('nível ' + x.lvl);
    if (x.se) p.push(x.se);
    return p.join(' · ');
  }
  function guideStepHtml(x, on) { const w = guideWhen(x); return `<div class="gd-step${on ? ' on' : ''}">${w ? `<span class="gd-when">${esc(w)}</span>` : ''}${esc(x.t)}</div>`; }
  function renderGuide(step) {
    const here = $('guideHere'), body = $('guideBody'); if (!here || !body || !step) return;
    const g = guideCur();
    if (!g) { here.innerHTML = ''; body.innerHTML = `<div class="it-line muted">Escolha o guia de build em ⚙ (${Object.keys(GUIDES).length} disponível(is)).</div>`; return; }
    const act = window.ROUTE.guideAct(g, step.act);
    const steps = (g.steps && g.steps[act]) || [];
    const lv = state.playerLevel || 0;
    const isHere = (x) => x.area === step.area;
    const isNow = (x) => isHere(x) || (!x.area && x.lvl && lv >= x.lvl && lv < x.lvl + 3);
    const mine = steps.filter(isHere);
    here.innerHTML = mine.length ? `<div class="bd-sec here"><b>Build aqui</b>${mine.map((x) => `<div class="gd-step on">${esc(x.t)}</div>`).join('')}</div>` : '';

    const v = g.variants.find((x) => x.act === act) || g.variants[0];
    let h = `<div class="bd-head">${esc(g.name)} <span class="muted">${esc([g.cls, g.asc].filter(Boolean).join(' '))} · ${esc(g.author)} · ${esc(g.updated)}</span> <button class="link small" id="guideOpen">abrir o guia</button></div>`;
    if (g.warn) h += `<div class="it-line muted small">${esc(g.warn)}</div>`;
    h += `<div class="bd-sec"><b>O que fazer no Ato ${act}</b>`;
    h += steps.length ? steps.map((x) => guideStepHtml(x, isNow(x))).join('') : '<div class="it-line muted">Este guia não tem passos presos à rota neste ato.</div>';
    h += '</div>';
    if (g.play && g.play[act]) h += `<div class="bd-sec"><b>Como jogar</b><div class="it-line">${esc(g.play[act])}</div></div>`;
    if (v) {
      h += `<div class="bd-sec"><b>Gemas no fim do ato</b>`;
      v.gems.forEach((s) => { h += `<div class="gd-skill"><b>${esc(s.n)}${s.lv ? ' ' + s.lv : ''}</b>${s.set ? `<span class="gd-when">conjunto ${s.set}</span>` : ''}${s.sup.map((n) => `<span class="gem">${esc(n)}</span>`).join(' ')}</div>`; });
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
    const open = $('guideOpen'); if (open) open.addEventListener('click', () => window.overlay.openExternal(g.url));
    body.querySelectorAll('button[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      await window.overlay.copyText(b.dataset.copy);
      showToast('Regex copiada: cole na busca da loja (Ctrl+F no vendor)');
    }));
  }
  function fillSetup() {
    const box = $('setupList'); if (!box || !window.TIPS) return;
    const done = state.cfg.setupDone || {};
    box.innerHTML = window.TIPS.setup.map((x, i) => `<label class="${done[i] ? 'done' : ''}"><input type="checkbox" data-i="${i}"${done[i] ? ' checked' : ''}><span>${esc(x.t)}${x.why ? `<small>${esc(x.why)}</small>` : ''}</span></label>`).join('');
    box.querySelectorAll('input').forEach((cb) => cb.addEventListener('change', async () => {
      const d = { ...(state.cfg.setupDone || {}) }; if (cb.checked) d[cb.dataset.i] = true; else delete d[cb.dataset.i];
      state.cfg = await window.overlay.setConfig({ setupDone: d }); fillSetup(); renderItems(cur());
    }));
  }
  function fillGuideSelect() {
    const sel = $('guideSelect'); if (!sel) return;
    sel.innerHTML = '<option value="">— nenhum —</option>' + Object.keys(GUIDES).map((k) => `<option value="${esc(k)}">${esc(GUIDES[k].name)}</option>`).join('');
    sel.value = state.cfg.buildGuide || '';
  }

  // ---------- Abas: um painel por vez (itens, build, mapa do ato, leitura da zona); nenhuma aberta = tela limpa ----------
  const TABS = [['guide', 'Guia'], ['items', 'Itens'], ['regex', 'Regex'], ['build', 'Build'], ['fix', 'Consertar'], ['actmap', 'Mapa do ato'], ['layout', 'Zona']];
  function renderTabs() {
    const bar = $('tabs'); if (!bar) return;
    const tab = state.cfg.tab || '';
    $('app').dataset.tab = tab;
    bar.innerHTML = TABS.map(([id, label]) => `<button class="tab${id === tab ? ' on' : ''}" data-tab="${id}">${label}</button>`).join('');
    bar.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      state.cfg.tab = state.cfg.tab === b.dataset.tab ? '' : b.dataset.tab;
      window.overlay.setConfig({ tab: state.cfg.tab });
      renderTabs();
      if (state.cfg.tab === 'fix' && !fix.data && !fix.loading) loadFix();
    }));
  }

  function render() {
    const s = cur();
    if (!s) return;
    const actSteps = state.steps.filter((x) => x.act === s.act);
    const pos = actSteps.indexOf(s) + 1;
    $('actLabel').textContent = s.actName;
    $('progressLabel').textContent = `${pos}/${actSteps.length}`;
    $('progressBar').style.width = `${Math.round((pos / actSteps.length) * 100)}%`;

    const areaName = (AREAS[s.area] || {}).n || s.zone;
    const away = transitArea(s);
    $('curZone').textContent = away ? AREAS[away].n : areaName;
    $('curSub').textContent = away ? '' : s.zone !== areaName ? '· ' + s.zone : '';
    const dirEl = $('curDir');
    if (s.dir !== undefined) {
      // Seta grande: a direcao e a informacao mais importante do passo, por isso ganha uma faixa propria.
      dirEl.innerHTML = `<svg viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="18.5" fill="rgba(215,182,92,0.10)" stroke="rgba(215,182,92,0.55)" stroke-width="1.2"/>
          <g transform="rotate(${s.dir} 20 20)"><path d="M20 6.5 L30 19.5 L23.6 19.5 L23.6 33 L16.4 33 L16.4 19.5 L10 19.5 Z" fill="#f1d58a"/></g>
        </svg><span class="dirword">${DIR_WORD[s.dir] || ''}</span>`;
      dirEl.title = 'Direção no mapa (Tab): ' + (DIR_WORD[s.dir] || '');
    } else { dirEl.innerHTML = ''; dirEl.title = ''; }
    // Fora do modo Rush, passo opcional que o modo mostra é para fazer: o título de corrida dizia "SKIP no rush".
    const title = stepTitle(s);
    $('curTitle').innerHTML = `<span class="badge k-${s.kind}">${KIND_ICON[s.kind] || '➜'}</span> ` + esc(title) + (s.sp ? ' <span class="sp">+PONTO</span>' : '') + gearTag(s) + idTag(s);
    const ul = $('curNotes');
    ul.innerHTML = '';
    (s.notes || []).forEach((n) => { const li = document.createElement('li'); li.textContent = modeText(n, s.act); ul.appendChild(li); });

    // Follow-up steps in the SAME zone (boss arena, quest item): the log never announces them,
    // so show them inline right away.
    const inline = $('curInline');
    inline.innerHTML = '';
    for (let i = state.idx + 1; i < Math.min(state.steps.length, state.idx + 3); i++) {
      const n = state.steps[i];
      if (n.area !== s.area || n.kind === 'town') break;
      const d = document.createElement('div');
      d.className = 'inline-step';
      d.innerHTML = `<div class="row"><span class="badge k-${n.kind}">${KIND_ICON[n.kind] || '➜'}</span><span class="t">${esc(stepTitle(n))}${n.sp ? ' <span class="sp">+PONTO</span>' : ''}${gearTag(n)}${idTag(n)}</span></div>` +
        (n.notes && n.notes.length ? `<ul class="notes">${n.notes.map((x) => `<li>${esc(modeText(x, n.act))}</li>`).join('')}</ul>` : '');
      inline.appendChild(d);
    }

    renderReward(s);
    renderTodo(s);
    renderTabs();
    renderActStrip(s);
    renderBoard(s);
    followGuide(s);
    renderItems(s);
    renderGuide(s);
    renderBuild(s);
    renderRegex(s);
    renderActMap(s);
    renderNext(s);
    renderSkips(s);
    renderFooter();
  }

  function renderNext(s) {
    const box = $('nextList');
    box.innerHTML = '';
    let lastAct = s.act;
    let start = state.idx + 1;
    while (start < state.steps.length && start < state.idx + 3 && state.steps[start].area === s.area && state.steps[start].kind !== 'town') start++;
    for (let i = start; i < Math.min(state.steps.length, start + 3); i++) {
      const n = state.steps[i];
      if (n.act !== lastAct) {
        const sep = document.createElement('div'); sep.className = 'item actsep'; sep.textContent = `— ${n.actName} —`; box.appendChild(sep); lastAct = n.act;
      }
      const d = document.createElement('div');
      d.className = 'item';
      d.innerHTML = `<span class="badge k-${n.kind}">${KIND_ICON[n.kind] || '➜'}</span><span class="t">${esc(stepTitle(n))}</span><span class="z">${esc(n.zone)}</span>`;
      d.title = (n.notes || []).join('\n');
      d.addEventListener('click', () => setIdx(i));
      box.appendChild(d);
    }
  }

  function renderSkips(s) {
    const act = R.acts[s.actIdx];
    const skipped = act.steps.filter((x) => !x.modes && !state.steps.find((v) => v.id === x.id));
    $('skipsToggle').textContent = `Skips neste ato (${skipped.length}) ${$('skipsList').classList.contains('hidden') ? '▸' : '▾'}`;
    const ul = $('skipsList');
    ul.innerHTML = '';
    skipped.forEach((x) => {
      const li = document.createElement('li');
      li.innerHTML = `${esc(x.zone)}: ${esc(x.title.replace(/^SKIP( no rush)?:\s*/i, ''))}${x.sp ? ' <span class="sp">+1</span>' : ''}${x.skipWhy ? ` <span class="why">— ${esc(x.skipWhy)}</span>` : ''}`;
      li.title = (x.notes || []).join('\n');
      ul.appendChild(li);
    });
  }

  function renderFooter() {
    $('playerLvl').textContent = state.playerLevel ? `Lv ${state.playerLevel}` : '';
    $('lastZone').textContent = state.lastZone ? `· ${state.lastZone}` : '';
    syncPanel();
  }

  // ---------- Painel do 2º monitor (renderer/panel.js): recebe um retrato do estado desta janela a cada render ----------
  // Esta janela continua dona do estado; o painel só desenha e devolve comandos (onPanelCmd).
  let syncTimer = null;
  function syncPanel() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      const s = cur();
      window.overlay.panelSync({
        idx: state.idx, stepId: s ? s.id : null, lastArea: state.lastArea || null, lastZone: state.lastZone || null,
        playerLevel: state.playerLevel, visited: [...state.visited], cls: playerClass(), asc: state.detectedAsc || null, points: state.points,
        cfg: state.cfg, guideOpen: state.guideOpen,
        build: { stages: build.stages, info: build.info, error: build.error, loading: build.loading },
        rx: { list: rx.list, error: rx.error }, fix: { data: fix.data, error: fix.error, loading: fix.loading, importing: fix.importing, noPlan: fix.noPlan },
        builds: build.list,
        chars: chars.list, charsError: chars.error, fichaChar: state.cfg.fichaChar || null, playerName: state.playerName,
        ficha: { data: ficha.data, error: ficha.error, loading: ficha.loading, at: ficha.at, why: ficha.why },
        itemPreview: { data: itemPreview.data, error: itemPreview.error, loading: itemPreview.loading }
      });
    }, 30);
  }

  function renderSplits() {
    const box = $('splits');
    const T = state.cfg.timer || {};
    box.innerHTML = '';
    // uma coluna por chegada: ato 2 .. último ato, e o fim da campanha (END_ACT)
    const seq = R.acts.map((a) => a.act).concat([END_ACT]);
    for (let k = 1; k < seq.length; k++) {
      const a = seq[k], prev = R.acts[k - 1];
      const d = document.createElement('div');
      const v = T.splits && T.splits[a];
      const ref = REF_SPLITS[a];
      const diff = v !== undefined && ref ? Math.round(v / 1000 - ref) : null;
      const refTxt = ref ? (diff === null ? 'ref ' + fmt(ref * 1000) : (diff > 0 ? '+' : '-') + fmt(Math.abs(diff) * 1000)) : '';
      d.innerHTML = `<b>${esc(prev.short || 'A' + prev.act)}</b><br>${v !== undefined ? fmt(v) : '--:--'}<br><span class="ref ${diff === null ? '' : diff <= 0 ? 'good' : 'bad'}">${refTxt}</span>`;
      d.title = (a === END_ACT ? 'Fim da campanha' : `Chegada: ${R.acts[k].name}`) + (ref ? ` · referência ${fmt(ref * 1000)}` : '');
      box.appendChild(d);
    }
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('toast');
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 4500);
  }

  // ---------- settings ----------
  function applyVisuals() {
    document.documentElement.style.fontSize = `${Math.round(14 * (state.cfg.fontScale || 1))}px`;
    $('app').style.background = `rgba(14, 16, 20, ${state.cfg.opacity})`;
    $('app').classList.toggle('compact', !!state.cfg.compact);
    $('app').classList.toggle('locked', !!state.clickThrough);
    $('btnLock').textContent = state.clickThrough ? '🔒' : '🔓';
  }
  function fillSettings() {
    $('modeSelect').value = state.cfg.mode;
    $('ascCheck').checked = ascOn();
    $('stripCheck').checked = state.cfg.actStrip !== false;
    $('guideCheck').checked = state.cfg.guideFollow !== false;
    const cs = $('clsSelect');
    if (cs.options.length <= 1) CLASSES.forEach((c) => { const o = document.createElement('option'); o.value = c; o.textContent = c; cs.appendChild(o); });
    cs.value = state.cfg.cls || 'auto';
    $('clsDetected').textContent = state.detectedCls ? `detectada pelo log: ${state.detectedCls}${state.detectedAsc ? ' (' + state.detectedAsc + ')' : ''}` : 'nenhuma detectada ainda (sobe de nível com o overlay aberto)';
    $('clientPath').value = state.cfg.clientTxt || '';
    $('opacity').value = state.cfg.opacity; $('opacityVal').textContent = Math.round(state.cfg.opacity * 100) + '%';
    $('fontScale').value = state.cfg.fontScale; $('fontVal').textContent = Math.round(state.cfg.fontScale * 100) + '%';
    fillBuildSelect();
    fillGuideSelect();
    fillSetup();
    if (!build.list.length) loadBuildList();
    { const c = state.cfg.compass || {}; $('compassOn').checked = c.on !== false; $('compassSide').value = c.side || 'left'; }
    { const h = state.cfg.hud || {}; $('hudOn').checked = h.on !== false; $('hudPos').value = h.pos || 'bottom'; $('hudSize').value = h.size || 1; $('hudOpacity').value = h.opacity == null ? 0.85 : h.opacity; $('hudRegex').checked = h.regex !== false; }
    $('panelOn').checked = !state.cfg.panel || state.cfg.panel.on !== false;
    const hk = $('hotkeys'); hk.innerHTML = '';
    const labels = { next: 'Próximo passo', prev: 'Passo anterior', toggleVisible: 'Mostrar/ocultar', toggleAll: 'Esconder/mostrar tudo sobre o jogo', toggleRot: 'Cartão da rotação sobre o jogo', toggleFiltro: 'Faixa das cores do filtro sobre o jogo: ligar/desligar', toggleFiltroDetalhe: 'Faixa do filtro: fixar/soltar a tabela de cores', toggleFiltroHover: 'Faixa do filtro: ativo (o mouse abre a tabela) / bloqueado', toggleClickThrough: 'Travar (clique atravessa)', toggleCompact: 'Compacto', resetTimer: 'Zerar/iniciar timer', settings: 'Configurações', compassNext: 'Bússola: achei o marco', compassPrev: 'Bússola: voltar um marco', toggleCompass: 'Bússola: ligar/desligar', togglePanel: 'Painel no 2º monitor: abrir/fechar', toggleHud: 'HUD mínimo (linha na borda da tela): ligar/desligar', toggleGear: 'Módulo de gear sobre o jogo (tabela trocar/procurar): ligar/desligar', copyRegex: 'Copiar a regex da loja (a do HUD e da barra do painel)' };
    Object.entries(state.cfg.hotkeys).forEach(([k, v]) => {
      const l = document.createElement('label');
      l.innerHTML = `${labels[k] || k}<input type="text" data-hk="${k}" value="${esc(v)}">`;
      l.querySelector('input').addEventListener('change', (e) => {
        const patch = { hotkeys: { [k]: e.target.value.trim() } };
        window.overlay.setConfig(patch).then((c) => { state.cfg = c; });
      });
      hk.appendChild(l);
    });
    const tips = $('tipsList'); tips.innerHTML = '';
    R.tips.forEach((t) => { const li = document.createElement('li'); li.textContent = t; tips.appendChild(li); });
    const src = $('sourcesList'); if (src) { src.innerHTML = ''; (R.sources || []).forEach((f) => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = '#'; a.textContent = f.t; a.addEventListener('click', (e) => { e.preventDefault(); window.overlay.openExternal(f.url); }); li.appendChild(a); if (f.d) li.appendChild(document.createTextNode(' (' + f.d + ')')); src.appendChild(li); }); }
    const aj = $('actJump'); aj.innerHTML = '';
    R.acts.forEach((a) => { const o = document.createElement('option'); o.value = a.act; o.textContent = a.name; aj.appendChild(o); });
    $('versionLabel').textContent = `Rota v${R.version} · ${state.steps.length} passos visíveis neste modo`;
    renderSplits();
  }
  function toggleSettings(force) {
    const el = $('settings');
    const show = force !== undefined ? force : el.classList.contains('hidden');
    if (show) fillSettings();
    el.classList.toggle('hidden', !show);
  }

  // ---------- wiring ----------
  function wire() {
    $('btnNext').addEventListener('click', () => setIdx(state.idx + 1));
    $('btnPrev').addEventListener('click', () => setIdx(state.idx - 1));
    $('btnCompact').addEventListener('click', () => { state.cfg.compact = !state.cfg.compact; window.overlay.setConfig({ compact: state.cfg.compact }); applyVisuals(); });
    $('btnLock').addEventListener('click', () => window.overlay.setClickThrough(!state.clickThrough));
    // travado: o cadeado continua clicável (a janela encaminha o movimento do mouse mesmo com o clique atravessando)
    $('btnLock').addEventListener('mouseenter', () => { if (state.clickThrough) window.overlay.lockHover(true); });
    $('btnLock').addEventListener('mouseleave', () => { if (state.clickThrough) window.overlay.lockHover(false); });
    $('btnSettings').addEventListener('click', () => toggleSettings());
    $('settingsClose').addEventListener('click', () => toggleSettings(false));
    $('btnClose').addEventListener('click', () => window.overlay.quit());
    $('btnMin').addEventListener('click', () => window.overlay.minimize());
    $('skipsToggle').addEventListener('click', () => { $('skipsList').classList.toggle('hidden'); renderSkips(cur()); });
    $('board').addEventListener('click', onBoardClick);
    $('mapToggle').addEventListener('click', () => { state.cfg.showMap = state.cfg.showMap === false; window.overlay.setConfig({ showMap: state.cfg.showMap }); renderBoard(cur()); });
    $('mapClear').addEventListener('click', () => { const s = cur(); if (s) { delete state.boards[s.id]; renderBoard(s); } });
    $('mapWiki').addEventListener('click', () => { const s = cur(); const m = s && mapFor(s); if (m && m.wiki) window.overlay.openExternal('https://www.poe2wiki.net/wiki/' + m.wiki); });
    $('mapGuide').addEventListener('click', () => { const info = guideInfoFor(cur()); if (!info) return; state.guideArea = info.area; window.overlay.guideToggle(info); });
    $('guideCheck').addEventListener('change', (e) => { state.cfg.guideFollow = e.target.checked; window.overlay.setConfig({ guideFollow: state.cfg.guideFollow }); followGuide(cur()); });
    $('mapDb').addEventListener('click', () => { const s = cur(); const ai = s && AREAS[s.area]; if (ai) window.overlay.openExternal('https://poe2db.tw/us/' + encodeURIComponent(ai.n.replace(/ /g, '_'))); });
    $('mapHowToggle').addEventListener('click', () => { state.cfg.mapHow = !state.cfg.mapHow; window.overlay.setConfig({ mapHow: state.cfg.mapHow }); renderBoard(cur()); });
    $('stripCheck').addEventListener('change', (e) => { state.cfg.actStrip = e.target.checked; window.overlay.setConfig({ actStrip: state.cfg.actStrip }); renderActStrip(cur()); });

    $('clsSelect').addEventListener('change', (e) => { state.cfg.cls = e.target.value; window.overlay.setConfig({ cls: state.cfg.cls }); render(); });
    $('itemsToggle').addEventListener('click', () => { state.cfg.showItems = state.cfg.showItems === false; window.overlay.setConfig({ showItems: state.cfg.showItems }); renderItems(cur()); });
    $('buildToggle').addEventListener('click', () => { state.cfg.showBuild = state.cfg.showBuild === false; window.overlay.setConfig({ showBuild: state.cfg.showBuild }); renderBuild(cur()); });
    $('actMapToggle').addEventListener('click', () => { state.cfg.showActMap = state.cfg.showActMap === false; window.overlay.setConfig({ showActMap: state.cfg.showActMap }); renderActMap(cur()); });
    $('fixRefresh').addEventListener('click', () => loadFix());
    $('fixImport').addEventListener('click', () => importCharacter());
    // Snapshot novo na pasta Builds do PoB 2 (salvo no PoB ou gravado pelo Finder): mede de novo sem pedir
    window.overlay.onSnapshotChanged((info) => { showToast(`Snapshot atualizado (${info && info.file ? info.file : 'PoB'}): medindo de novo…`); if (!fix.importing) loadFix(); });
    $('buildRefresh').addEventListener('click', () => { loadStages(); showToast('Recarregando as etapas do Finder…'); });
    $('buildListRefresh').addEventListener('click', () => loadBuildList());
    $('compassOn').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ compass: { on: e.target.checked } }); });
    $('compassSide').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ compass: { side: e.target.value } }); });
    $('hudOn').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ hud: { on: e.target.checked } }); });
    $('hudPos').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ hud: { pos: e.target.value } }); });
    $('hudSize').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ hud: { size: parseFloat(e.target.value) || 1 } }); });
    $('hudOpacity').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ hud: { opacity: parseFloat(e.target.value) } }); });
    $('hudRegex').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ hud: { regex: e.target.checked } }); });
    $('regexRefresh').addEventListener('click', () => { loadRegexBuilds(); showToast('Procurando builds por etapas…'); });
    $('regexBuild').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ regexBuild: e.target.value || null }); renderRegex(cur()); });
    $('finderRoot').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ finder: { root: e.target.value.trim() || 'C:\\PoE2\\poe2-synergy-finder' } }); loadRegexBuilds(); });
    $('guideSelect').addEventListener('change', async (e) => { state.cfg = await window.overlay.setConfig({ buildGuide: e.target.value || null }); renderGuide(cur()); });
    $('buildSelect').addEventListener('change', (e) => applyBuild(e.target.value));
    $('finderUrl').addEventListener('change', async (e) => {
      state.cfg = await window.overlay.setConfig({ finder: { url: e.target.value.trim() || 'http://127.0.0.1:8777' } });
      await loadBuildList(); loadStages();
    });
    $('ascCheck').addEventListener('change', (e) => {
      state.cfg.asc = e.target.checked;
      window.overlay.setConfig({ asc: state.cfg.asc });
      rebuildVisible(); render(); fillSettings();
    });
    $('modeSelect').addEventListener('change', (e) => {
      state.cfg.mode = e.target.value;
      window.overlay.setConfig({ mode: state.cfg.mode });
      rebuildVisible(); render(); fillSettings();
    });
    $('btnDetect').addEventListener('click', async () => {
      const p = await window.overlay.detectClientTxt();
      if (p) { state.cfg = await window.overlay.setConfig({ clientTxt: p }); $('clientPath').value = p; showToast('Client.txt encontrado'); }
      else showToast('Não achei o Client.txt automaticamente. Use "…" para escolher.');
    });
    $('btnPick').addEventListener('click', async () => {
      const p = await window.overlay.pickClientTxt();
      if (p) { state.cfg.clientTxt = p; $('clientPath').value = p; }
    });
    $('opacity').addEventListener('input', (e) => { state.cfg.opacity = parseFloat(e.target.value); $('opacityVal').textContent = Math.round(state.cfg.opacity * 100) + '%'; applyVisuals(); });
    $('opacity').addEventListener('change', () => window.overlay.setConfig({ opacity: state.cfg.opacity }));
    $('fontScale').addEventListener('input', (e) => { state.cfg.fontScale = parseFloat(e.target.value); $('fontVal').textContent = Math.round(state.cfg.fontScale * 100) + '%'; applyVisuals(); });
    $('fontScale').addEventListener('change', () => window.overlay.setConfig({ fontScale: state.cfg.fontScale }));
    $('btnResetTimer').addEventListener('click', () => resetTimer(false));
    $('btnResetProgress').addEventListener('click', () => { setIdx(0); toggleSettings(false); });
    $('btnGoAct').addEventListener('click', () => $('actJump').classList.toggle('hidden'));
    $('actJump').addEventListener('change', (e) => {
      const act = parseInt(e.target.value, 10);
      const i = state.steps.findIndex((s) => s.act === act);
      if (i >= 0) { setIdx(i); toggleSettings(false); }
    });
    document.querySelectorAll('a[data-url]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); window.overlay.openExternal(a.dataset.url); }));

    window.overlay.onLog(onLog);
    window.overlay.onGuideState((open) => { state.guideOpen = open; if (!open) state.guideArea = null; $('mapGuide').classList.toggle('on', open); });
    window.overlay.onClickThrough((on) => { state.clickThrough = on; applyVisuals(); showToast(on ? 'Overlay travado: cliques atravessam. Clique no cadeado (ou Ctrl+Alt+L) para destravar' : 'Overlay destravado'); });
    window.overlay.onHotkey((action) => {
      if (action === 'next') setIdx(state.idx + 1);
      else if (action === 'prev') setIdx(state.idx - 1);
      else if (action === 'toggleCompact') $('btnCompact').click();
      else if (action === 'resetTimer') resetTimer(true);
      else if (action === 'settings') toggleSettings();
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggleSettings(false); });
    // painel do 2º monitor: comandos e config alterada lá (checklist, aba, fonte)
    window.overlay.onPanelCmd((c) => {
      if (!c) return;
      if (c.a === 'setIdx') setIdx(c.i);
      else if (c.a === 'next') setIdx(state.idx + 1);
      else if (c.a === 'prev') setIdx(state.idx - 1);
      else if (c.a === 'fix') loadFix();
      else if (c.a === 'import') importCharacter();
      else if (c.a === 'ficha') loadFicha(true, 'manual');
      else if (c.a === 'setChar') setFichaChar(c.name || null);
      else if (c.a === 'setGuide') setGuide(c.key || null);
      else if (c.a === 'chars') loadCharList(false).catch(() => {});   // clique no seletor: a lista guardada; só pede de novo depois de 30 min
      else if (c.a === 'setBuild') applyBuild(c.path);
      else if (c.a === 'genStages') generateStages(c.path || null);
      else if (c.a === 'itemPreview') previewItem(c.text || null);
      else if (c.a === 'guideImport') importGuide(c.url);
      else if (c.a === 'guideRemove') removeGuide(c.slug);
      else if (c.a === 'guideUpdate') updateGuide(c.url);
      else if (c.a === 'itemPreviewClear') { itemPreview.data = null; itemPreview.error = null; itemPreview.text = null; syncPanel(); }
      else if (c.a === 'stages') loadStages();
      else if (c.a === 'regex') loadRegexBuilds();
      else if (c.a === 'builds') loadBuildList();
      else if (c.a === 'guide') { const info = guideInfoFor(cur()); if (info) { state.guideArea = info.area; window.overlay.guideToggle(info); } }
    });
    window.overlay.onConfigChanged((c) => {
      state.cfg = c;
      rebuildVisible(); render();
      if (!$('settings').classList.contains('hidden')) fillSettings();
    });
    $('panelOn').addEventListener('change', async (e) => { await window.overlay.panelToggle(e.target.checked); });
  }

  async function init() {
    state.cfg = await window.overlay.getConfig();
    // Antes da 1.0 a chave 6 marcava o fim da campanha, hoje marca o início do Ato 6.
    const timer = state.cfg.timer;
    if (timer && !timer.routeVersion && timer.splits && timer.splits[6] !== undefined && timer.splits[END_ACT] === undefined) {
      timer.splits[END_ACT] = timer.splits[6];
      delete timer.splits[6];
      timer.routeVersion = 1;
      await window.overlay.setConfig({ timer });
    }
    flatten();
    rebuildVisible();
    wire();
    applyVisuals();
    render();
    tick();
    state.timerHandle = setInterval(tick, 1000);
    loadBuildList();
    loadCharList(false).catch(() => {});
    loadStages();
    loadRegexBuilds();
    loadFicha(false);
    if (!state.cfg.clientTxt) $('statusText').textContent = 'Client.txt não encontrado — abra ⚙';
  }
  init();
})();
