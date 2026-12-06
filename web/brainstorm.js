// Brainstorm de build: o fluxo antes do laboratório e do juiz (src/lab/brainstorm.py). Nunca reprova.
// Quadro como o do vídeo "A Complete & Methodical Process to Build Making in PoE 2" (josiahyeet, 2026-12-06):
// núcleo -> keywords -> vetores de escala -> validadas -> árvore, defesa e outros. Embaixo, o explorador em cadeia:
// cada escolha abre todas as opções da base do Finder (catálogo RePoE + dados do PoB), com todas as tags, os tipos de gem
// e as relações semânticas; qualquer uma delas é um clique para o próximo passo, sem sair para o poe2db.
// Brainstorm.render(root, estado, {editable, onOp, onTest, onMeasure, onAuto, onAutoStatus, onPromote, onReload, onOptions, onEntity}); sem editable é o
// que vai no brainstorm.html de cada pasta (só o quadro). A página do Finder (#brainstormWorkspace) usa POST /api/lab/brainstorm.
(() => {
  const STATES = ['ideia', 'pendente', 'funciona', 'não funciona', 'caro demais'];
  const ORDER = {'funciona': 0, 'pendente': 1, 'caro demais': 2, 'não funciona': 3, 'ideia': 4};
  const ST_VAR = {'ideia': '#55667d', 'pendente': 'var(--int)', 'funciona': 'var(--dex)', 'não funciona': 'var(--str)', 'caro demais': 'var(--gold)'};
  const TIPO = {SUPPORT: 'support', NOTABLE: 'notável', KEYSTONE: 'keystone', ASCENDANCY_NODE: 'ascendência', SKILL: 'skill', META: 'skill',
    UNIQUE: 'unique', JEWEL_UNIQUE: 'joia unique', TIME_LOST: 'time-lost', TIMELESS: 'timeless', RUNE: 'runa', SOUL_CORE: 'soul core',
    IDOL: 'ídolo', AUGMENT: 'augment', MOD: 'afixo', JEWEL_MOD: 'afixo de joia', PASSIVE: 'passiva', AUTOR: 'do autor'};
  const REL = {PRODUCES: 'produz', ENABLES: 'habilita', GENERATES: 'gera', CREATES: 'cria', CONSUMES: 'consome', REQUIRES: 'exige',
    AMPLIFIES: 'amplifica', REDUCES: 'reduz', MODIFIES: 'modifica', PREVENTS: 'impede', PREVENTS_CONSUMPTION: 'impede consumo',
    REPLICATES: 'replica', UNLOCKS: 'destrava', READS: 'lê', CONVERTS: 'converte', LIMITS: 'limita'};
  const REL_CLASS = {AMPLIFIES: 'up', PRODUCES: 'up', GENERATES: 'up', CREATES: 'up', ENABLES: 'up', REPLICATES: 'up', UNLOCKS: 'up',
    REDUCES: 'down', PREVENTS: 'down', PREVENTS_CONSUMPTION: 'down', LIMITS: 'down', REQUIRES: 'need', CONSUMES: 'need'};
  const COMPAT = {type_match: ['ok', 'compatível'], incompatible: ['no', 'incompatível'], unknown: ['unk', 'tipos não verificados']};
  const COMPAT_TIP = {type_match: 'Algum efeito da skill passa na regra de tipos do support (aceita e não exclui).',
    incompatible: 'Nenhum efeito da skill passa na regra de tipos do support (veja a linha REGRA e os tipos da skill).',
    unknown: 'A regra de tipos do support está incompleta nos dados (ex.: sem lista de exclusão no RePoE); o catálogo não presume compatibilidade. Confira a linha REGRA.'};
  const NEG_TYPE = /^(cannot|no[A-Z]|not)/i;
  const TIPOS_IN_CARD = 6;
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const list = v => String(v || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean);
  const lines = v => String(v || '').split('\n').map(s => s.trim()).filter(Boolean);
  const plain = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function validated(s) {
    return (s.keywords || []).map(k => ({keyword: k.nome, ok: (s.vetores || []).filter(v => v.keyword === k.nome && v.estado === 'funciona').map(v => v.nome)}))
      .filter(x => x.ok.length);
  }

  function render(root, state, opts = {}) {
    const ui = root._bs || (root._bs = {sel: null, form: null, kw: null, chain: [], q: '', grupo: '', limit: 40, global: false,
      target: '', res: null, ent: null, loading: false, msg: '', err: false, busy: false});
    Object.assign(ui, {root, state, opts});
    if (ui.sel && !(state.vetores || []).some(v => v.id === ui.sel)) ui.sel = null;
    if (opts.editable && opts.onOptions && !ui.chain.length) {
      const skill = (state.nucleo?.skills || [])[0];
      if (skill) { ui.chain = [{t: 'entity', label: skill, nome: skill}]; load(ui); }
    }
    draw(ui);
    if (opts.editable && opts.onAutoStatus && !ui.autoChecked) {  // job que ficou rodando (página recarregada)
      ui.autoChecked = true;
      opts.onAutoStatus().then(out => {
        if (out?.montagem_job?.estado === 'rodando') { ui.auto = out.montagem_job; draw(ui); pollAuto(ui); }
      }).catch(() => {});
    }
  }

  function draw(ui) {
    ui.root.innerHTML = `<div class="bs">${page(ui)}</div>`;
    // o Finder manda CSP sem 'unsafe-inline': atributo style é ignorado; pelo CSSOM vale
    ui.root.querySelectorAll('[style]').forEach(el => { const css = el.getAttribute('style'); el.removeAttribute('style'); el.style.cssText = css; });
    if (!ui.bound) { bind(ui); ui.bound = true; }
  }

  // ---------- quadro ----------
  function page(ui) {
    const s = ui.state, ed = !!ui.opts.editable, vs = s.vetores || [];
    const counts = Object.fromEntries(STATES.map(st => [st, vs.filter(v => v.estado === st).length]));
    return `
      <div class="bs-head">
        <div><span class="bs-eyebrow">BRAINSTORM · ${h(s.nome)}</span>
          <h1>${h((s.nucleo?.skills || []).join(' + ') || s.nome)}</h1>
          <p class="bs-muted">Atualizado em ${h(s.atualizado || '—')} · ${vs.length} vetores · ${validated(s).length} keyword(s) validada(s)</p></div>
        ${ed ? `<div class="bs-actions">
          <button data-act="reload" ${ui.busy ? 'disabled' : ''}>Recarregar</button>
          <button class="bs-primary" data-act="promote" ${ui.busy ? 'disabled' : ''} title="Escreve Vetores testados e Defesa na ancora.md da pasta (o que o juiz cobra); os vetores em ideia ficam fora">Levar para a ancora.md</button>
        </div>` : ''}
      </div>
      ${ui.msg ? `<p class="bs-status ${ui.err ? 'err' : ''}" role="status">${h(ui.msg)}</p>` : ''}
      ${autoBox(ui)}
      ${meter(ui)}
      <div class="bs-legend">${STATES.map(st => `<span class="bs-chip" data-st="${st}" style="--st:${ST_VAR[st]}"><span>estado</span>${h(st)} · ${counts[st]}</span>`).join('')}</div>
      ${board(ui)}
      ${panel(ui)}
      ${ed && ui.opts.onOptions ? explorer(ui) : ''}
      <div class="bs-warn">Tags, tipos e relações vêm do texto do jogo e são pistas, não prova de sinergia nem nota de poder. Todo vetor nasce
        <b>ideia</b>; o estado vem de um teste (PoB ou jogo), e o motivo fica escrito, inclusive do que não serviu.</div>`;
  }

  // ---------- medidor: o resultado final do fluxo no PoB ----------
  // Par divergente validado com o validate_palette.js da skill dataviz (modo escuro, superfície #121821, CVD ok):
  // azul = o vetor soma, âmbar = o vetor tira. O número com sinal fica sempre ao lado (a cor nunca vai sozinha).
  const LEVELS = [14, 30, 45, 60, 75, 90];
  const num = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', {maximumFractionDigits: 1});
  const sgn = v => v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${num(Math.abs(v))}%`;
  const fx = e => Object.entries(e || {}).map(([k, [a, b]]) => `${k} ${num(a)} → ${num(b)}`).join(' · ');
  const MEASURE_TIP = 'Mede no PoB a skill sozinha, o fluxo inteiro (supports no grupo, uniques equipados, nós e joias como linhas de mod) e o fluxo sem cada vetor, um de cada vez. Vetores em "não funciona" e "caro demais" ficam fora.';

  // ---------- montar sozinho: o PoB testa as opções e explica cada escolha (src/lab/brainstorm_auto.py) ----------
  const AUTO_TRILHAS = [['starter', 'starter: supports e nós da árvore'], ['desbalanceada', 'desbalanceada: + uniques e lineage']];
  const AUTO_TEMPOS = [[120, '2 min'], [300, '5 min'], [600, '10 min']];
  const AUTO_TIP = 'Junta as opções das keywords do fluxo (e, na desbalanceada, os uniques da arma), mede cada uma no PoB por cima do fluxo atual, põe a que mais soma e repete com o fluxo novo. Quando uma peça produz algo novo (ex.: poison), isso vira keyword e as opções dele entram na busca.';

  function autoProgress(job) {
    if (!job) return '';
    if (job.estado === 'erro') return `<p class="bs-status err">${h(job.erro)}</p>`;
    if (job.estado !== 'rodando') return '';
    const p = job.progresso || {}, frac = p.de ? Math.min(1, p.testando / p.de) : 0;
    return `<div class="bs-autoprog" role="status">
      <div>${p.rodada ? `Rodada ${p.rodada} · testando ${p.testando} de ${p.de}: <b>${h(p.peca)}</b> · fluxo agora ${num(p.fluxo)}` : h(p.fase || 'começando')} · ${h(job.segundos)} s de no máximo ${h(job.tempo)} s</div>
      <progress max="1" value="${frac.toFixed(3)}"></progress>
      ${(p.escolhidas || []).length ? `<small>no fluxo até aqui: ${p.escolhidas.map(h).join(' → ')}</small>` : ''}</div>`;
  }

  function autoBox(ui) {
    const s = ui.state, ed = !!ui.opts.editable && !!ui.opts.onAuto, m = s.montagem;
    if (!ed && !m) return '';
    const running = ui.auto?.estado === 'rodando';
    const sel = (act, rows, cur) => `<select data-act="${act}" ${running ? 'disabled' : ''}>${rows.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const ctl = ed ? `<div class="bs-mctl"><label>trilha ${sel('atrilha', AUTO_TRILHAS, ui.atrilha || 'starter')}</label>
        <label>tempo ${sel('atempo', AUTO_TEMPOS, ui.atempo || 300)}</label>
        <button class="bs-primary" data-act="auto" ${running || ui.busy ? 'disabled' : ''} title="${h(AUTO_TIP)}">${running ? 'Montando…' : 'Montar sozinho'}</button></div>` : '';
    const story = m ? `<h4 class="bs-mh4">Como o fluxo foi montado · ${h(m.data)} · trilha ${h(m.trilha || 'starter')} · L${h(m.nivel)}</h4>
      <ol class="bs-story">${(m.historia || []).map(x => `<li>${h(x)}</li>`).join('')}</ol>
      <details class="bs-mtable"><summary>Ver as rodadas: as 5 melhores de cada uma</summary><table>
        <thead><tr><th>rodada</th><th>entrou</th><th>as 5 melhores (quanto somavam ao fluxo da rodada)</th><th>testadas</th></tr></thead>
        <tbody>${(m.rodadas || []).map(r => `<tr><td>${h(r.rodada)}</td><td>${h(r.escolhido || '— parou')}</td>
          <td>${(r.top || []).map(t => `${h(t.nome)} ${sgn(t.ganho)}`).join(' · ')}</td><td>${h(r.testados)}</td></tr>`).join('')}</tbody></table></details>
      ${(m.sem_efeito || []).length ? `<details class="bs-mtable"><summary>Sem nenhum efeito no PoB (${m.sem_efeito.length}): pode ser mecânica que ele não modela</summary>
        <p class="bs-mnote">${m.sem_efeito.map(h).join(' · ')}</p></details>` : ''}
      <p class="bs-mnote">${h(m.condicoes)}. Busca gulosa sobre o que o PoB modela: um bom ponto de partida, não a melhor build possível.</p>` : '';
    return `<section class="bs-auto"><div class="bs-mhead"><div><span class="bs-eyebrow">MONTAR SOZINHO</span>
        <p class="bs-muted">Você só escolhe a skill. O PoB testa as opções uma a uma, põe no fluxo a que mais soma e repete com o fluxo novo. Cada escolha vira um vetor com a explicação.</p></div>${ctl}</div>
      <div data-slot="autoprog">${autoProgress(ui.auto)}</div>${story}</section>`;
  }

  async function startAuto(ui) {
    try {
      const out = await ui.opts.onAuto({trilha: ui.atrilha || 'starter', tempo: Number(ui.atempo || 300), nivel: ui.mlevel || ui.state.medidor?.nivel || 60});
      if (out.estado) ui.state = out.estado;
      ui.auto = out.montagem_job; ui.msg = ''; ui.err = false;
      draw(ui); pollAuto(ui);
    } catch (e) { ui.msg = e.message; ui.err = true; draw(ui); }
  }

  function pollAuto(ui) {
    clearTimeout(ui.autoTimer);
    if (ui.auto?.estado !== 'rodando') return;
    ui.autoTimer = setTimeout(async () => {
      if (ui.root._bs !== ui) return;  // outro brainstorm foi aberto
      try {
        const out = await ui.opts.onAutoStatus();
        ui.auto = out.montagem_job;
        if (ui.auto?.estado === 'rodando') {  // só o progresso: redesenhar tudo apagaria o que está sendo digitado
          const slot = ui.root.querySelector('[data-slot="autoprog"]');
          if (slot) slot.innerHTML = autoProgress(ui.auto);
          pollAuto(ui); return;
        }
        if (out.estado) ui.state = out.estado;
        const r = ui.auto?.resultado;
        ui.err = ui.auto?.estado === 'erro';
        ui.msg = r ? `Montado: ${r.vetores_novos} vetor(es) novo(s) no quadro; o fluxo foi de ${num(r.inicio)} para ${num(r.fim)}. A história está logo abaixo.` : (ui.auto?.erro || '');
        draw(ui);
      } catch (e) { ui.msg = e.message; ui.err = true; draw(ui); }
    }, 1500);
  }

  function meter(ui) {
    const s = ui.state, hist = s.medicoes || [], m = hist[hist.length - 1], st = s._medidor || {};
    const ed = !!ui.opts.editable && !!ui.opts.onMeasure;
    if (!m && !ed) return '';
    const lvl = ui.mlevel || s.medidor?.nivel || m?.nivel || 60;
    const badge = !m ? '<span class="bs-mbadge">ainda não medido</span>'
      : st.medido && !st.atualizado ? '<span class="bs-mbadge warn" title="Algum vetor entrou, saiu ou mudou de estado desde a última medição">desatualizado: o fluxo mudou</span>' : '';
    const controls = ed ? `<div class="bs-mctl"><label>nível <select data-act="mlevel" ${ui.busy ? 'disabled' : ''}>${[...new Set([...LEVELS, lvl])].sort((a, b) => a - b)
        .map(l => `<option value="${l}" ${l === lvl ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <button class="bs-primary" data-act="measure" ${ui.busy ? 'disabled' : ''} title="${h(MEASURE_TIP)}">Medir agora</button></div>` : '';
    const head = `<div class="bs-mhead"><div><span class="bs-eyebrow">MEDIDOR · RESULTADO FINAL NO POB</span>
        <p class="bs-muted">${m ? `${h(m.metrica_nome)} · medido em ${h(m.medido_em)} · L${h(m.nivel)} · ${h(m.data)}${m.hipotese ? ` · hipótese: ${h(m.hipotese)}` : ''}`
          : 'Um número para saber se o fluxo melhora ou piora: a skill sozinha, o fluxo inteiro e quanto cada vetor soma no conjunto.'}</p></div>
        <div class="bs-mside">${badge}${controls}</div></div>`;
    if (!m) return `<section class="bs-meter">${head}</section>`;
    const prevN = hist.length > 1;
    const tile = (label, value, sub) => `<div class="bs-tile"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`;
    const ehp = m.ehp || [0, 0];
    const tiles = `<div class="bs-tiles">
      ${tile('Skill sozinha', num(m.base), 'sem nenhum vetor')}
      ${tile('Fluxo inteiro', num(m.fluxo), `${sgn(m.ganho_pct)} sobre a skill sozinha`)}
      ${tile('Desde a anterior', prevN ? sgn(m.desde_anterior_pct) : '—', prevN ? (h((m.mudou || []).join(', ')) || 'o fluxo não mudou') : 'primeira medição')}
      ${tile('EHP', num(ehp[1]), ehp[0] !== ehp[1] ? `${num(ehp[0])} sem os vetores` : 'os vetores não mexem na defesa')}</div>`;
    const all = fx(m.efeitos);
    const rows = m.por_vetor || [];
    const vals = rows.map(r => r.soma_pct || 0), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = (hi - lo) || 1;
    const zero = -lo / span * 100;
    const bars = rows.map(r => {
      const p = r.soma_pct || 0, w = Math.abs(p) / span * 100, left = p >= 0 ? zero : zero - w;
      const extra = fx(r.efeitos);
      return `<div class="bs-mrow" title="${h(`${r.nome}: o fluxo sem ele dá ${num(r.sem_ele)}; com ele, ${num(m.fluxo)}`)}">
        <div class="bs-mname"><strong>${h(r.nome)}</strong><small>${h(r.como)}</small></div>
        <div class="bs-mtrack"><i class="bs-mzero" style="left:${zero.toFixed(2)}%"></i>${p ? `<b class="${p > 0 ? 'pos' : 'neg'}" style="left:${left.toFixed(2)}%;width:${Math.max(w, 0.8).toFixed(2)}%"></b>` : ''}</div>
        <div class="bs-mval">${r.soma_pct == null ? '—' : sgn(p)}</div>
        ${extra || r.nao_lidas ? `<div class="bs-mfx">${extra ? 'além do número: ' + h(extra) : ''}${r.nao_lidas ? `<span class="warn">${extra ? ' · ' : ''}${r.nao_lidas.length} linha(s) que o PoB não lê: ${h(r.nao_lidas.join(' | '))}</span>` : ''}</div>` : ''}</div>`;
    }).join('');
    const outs = [...(m.fora || []).map(f => `<li><b>${h(f.nome)}</b>: ${h(f.motivo)}</li>`),
      ...(m.descartados || []).map(f => `<li><b>${h(f.nome)}</b>: descartado (${h(f.estado)}), não entra no fluxo</li>`)];
    const out = outs.length ? `<h4 class="bs-mh4">Fora do medidor</h4><ul class="bs-mout">${outs.join('')}</ul>` : '';
    const table = `<details class="bs-mtable"><summary>Ver em tabela (${hist.length} medição${hist.length > 1 ? 'ões' : ''})</summary><table>
      <thead><tr><th>data</th><th>nível</th><th>métrica</th><th>skill sozinha</th><th>fluxo</th><th>desde a anterior</th><th>mudou</th></tr></thead>
      <tbody>${hist.slice().reverse().map(x => `<tr><td>${h(x.data)}</td><td>${h(x.nivel)}</td><td>${h(x.metrica)}</td><td>${num(x.base)}</td><td>${num(x.fluxo)}</td>
        <td>${x.desde_anterior_pct == null ? '—' : sgn(x.desde_anterior_pct)}</td><td>${h((x.mudou || []).join(', '))}</td></tr>`).join('')}</tbody></table></details>`;
    return `<section class="bs-meter">${head}${tiles}
      ${all ? `<p class="bs-mfxall">Além do número, o fluxo muda: ${h(all)}</p>` : ''}
      <h4 class="bs-mh4">Quanto cada vetor soma (o fluxo inteiro contra o fluxo sem ele)</h4>
      <div class="bs-mbars">${bars || '<p class="bs-empty">Nenhum vetor medível no fluxo.</p>'}</div>${out}
      <h4 class="bs-mh4">Histórico do fluxo</h4>${history(m, hist)}${table}
      ${(m.avisos || []).length ? `<ul class="bs-mwarn">${m.avisos.map(a => `<li>${h(a)}</li>`).join('')}</ul>` : ''}
      <p class="bs-mnote">${h(m.condicoes)}. Número do PoB, não do jogo: o que ele não modela fica fora, e 0 pode ser mecânica não modelada.</p></section>`;
  }

  function history(m, hist) {
    const pts = hist.filter(x => x.metrica === m.metrica);
    const skipped = hist.length - pts.length;
    if (pts.length < 2) return `<p class="bs-mnote">A linha aparece a partir da 2ª medição com a mesma métrica.${skipped ? ` ${skipped} medição(ões) com outra métrica ficam só na tabela.` : ''}</p>`;
    const W = 640, H = 130, L = 48, R = 56, T = 12, B = 22;
    const ys = pts.map(p => p.fluxo || 0), y0 = Math.min(0, ...ys), y1 = Math.max(...ys) || 1;
    const x = i => L + i * (W - L - R) / (pts.length - 1);
    const y = v => T + (1 - (v - y0) / ((y1 - y0) || 1)) * (H - T - B);
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.fluxo || 0).toFixed(1)}`).join('');
    const last = pts[pts.length - 1];
    const tip = p => `${p.data} · L${p.nivel} · fluxo ${num(p.fluxo)}${p.desde_anterior_pct != null ? ` (${sgn(p.desde_anterior_pct)})` : ''}${(p.mudou || []).length ? ' · ' + p.mudou.join(', ') : ''}`;
    return `<svg class="bs-mhist" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fluxo em cada medição; a tabela abaixo tem os mesmos números">
      ${[y0, (y0 + y1) / 2, y1].map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"></line><text x="${L - 6}" y="${(y(t) + 3).toFixed(1)}" text-anchor="end">${num(t)}</text>`).join('')}
      <path class="line" d="${path}"></path>
      ${pts.map((p, i) => `<g class="pt"><circle class="hit" cx="${x(i).toFixed(1)}" cy="${y(p.fluxo || 0).toFixed(1)}" r="12"></circle><circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(p.fluxo || 0).toFixed(1)}" r="4"></circle><title>${h(tip(p))}</title></g>`).join('')}
      <text class="last" x="${(x(pts.length - 1) + 8).toFixed(1)}" y="${(y(last.fluxo || 0) + 4).toFixed(1)}">${num(last.fluxo)}</text>
      <text x="${L}" y="${H - 6}">1ª</text><text x="${(W - R).toFixed(1)}" y="${H - 6}" text-anchor="end">${pts.length}ª medição</text>
    </svg>`;
  }

  function vchip(ui, v) {
    const soma = v.soma && v.soma.pct != null ? v.soma : null;
    const title = h([v.texto, v.motivo && `Motivo: ${v.motivo}`, v.medida, soma && `No fluxo medido (L${soma.nivel}, ${soma.data}): ${sgn(soma.pct)}`].filter(Boolean).join('\n'));
    return `<button class="bs-chip${ui.sel === v.id ? ' sel' : ''}" data-act="sel" data-id="${h(v.id)}" data-st="${h(v.estado)}" title="${title}"><span>${h(TIPO[v.tipo] || v.tipo || '')}</span>${h(v.nome)}${soma ? `<em>${sgn(soma.pct)}</em>` : ''}</button>`;
  }

  function board(ui) {
    const s = ui.state, ed = !!ui.opts.editable, n = s.nucleo || {}, kws = s.keywords || [], rows = Math.max(1, kws.length);
    const head = `<div class="bs-colhead" style="grid-column:1">Núcleo</div><div class="bs-colhead" style="grid-column:3">Keywords</div>
      <div class="bs-colhead" style="grid-column:5">Vetores de escala</div><div class="bs-colhead" style="grid-column:7">Validadas</div>
      <div class="bs-colhead" style="grid-column:9">Árvore · Defesa · Outros</div>`;
    const span = `grid-row:2 / span ${rows}`;
    const core = `<div class="bs-box bs-core-box" style="${span}">
      ${n.interacao ? `<p>${h(n.interacao)}</p>` : '<p class="bs-empty">Qual interação você quer explorar? Uma, no máximo duas.</p>'}
      <div>${(n.skills || []).map(x => ed ? `<button class="bs-link" data-act="skill" data-name="${h(x)}" title="Abrir a skill no explorador: todas as tags">${h(x)}</button>` : `<b>${h(x)}</b>`).join(' + ')}</div>
      ${(n.pecas || []).length ? `<p class="bs-muted" style="font-size:11px;margin-top:6px">${(n.pecas || []).map(h).join(' · ')}</p>` : ''}
      ${ed ? '<button class="bs-link" data-act="form" data-form="nucleo">editar núcleo</button>' : ''}</div>`;
    const lanes = kws.map((k, i) => {
      const row = `grid-row:${i + 2}`;
      const pos = kws.length === 1 ? 'only' : i === 0 ? 'first' : i === kws.length - 1 ? 'last' : '';
      const vs = (s.vetores || []).filter(v => v.keyword === k.nome).sort((a, b) => ORDER[a.estado] - ORDER[b.estado]);
      return `<div class="bs-branch ${pos}" style="grid-column:2;${row}"><i></i></div>
        <div class="bs-box bs-kw-box ${ui.kw === k.nome ? 'on' : ''}" style="${row}" data-act="kw" data-kw="${h(k.nome)}" role="button" tabindex="0" title="Abrir todas as opções de ${h(k.nome)}">
          <strong>${h(k.nome)}</strong><small>${h(k.origem || '')}</small></div>
        <div class="bs-link-arrow" style="grid-column:4;${row}"></div>
        <div class="bs-box bs-vec-box" style="${row}">${vs.map(v => vchip(ui, v)).join('') || '<span class="bs-empty">Nada escolhido.</span>'}
          ${ed ? `<button class="bs-add" data-act="kw" data-kw="${h(k.nome)}">+ escolher</button>` : ''}</div>`;
    }).join('') || `<div class="bs-box bs-kw-box" style="grid-row:2"><small>Sem keywords: clique numa tag da skill no explorador.</small></div>`;
    const val = validated(s);
    const pend = (s.vetores || []).filter(v => v.estado === 'pendente');
    const valBox = `<div class="bs-join" style="grid-column:6;${span}">→</div><div class="bs-box bs-val-box" style="${span}">
      ${val.length ? val.map(x => `<h4>${h(x.keyword)}</h4><ul>${x.ok.map(o => `<li>${h(o)}</li>`).join('')}</ul>`).join('')
        : '<p class="bs-empty">Keyword validada = ao menos um vetor que funciona no teste.</p>'}
      ${pend.length ? `<h4>pendentes</h4><ul>${pend.map(v => `<li>${h(v.nome)}</li>`).join('')}</ul>` : ''}</div>`;
    const a = s.arvore || {}, d = s.defesa || {}, o = s.outros || [];
    const edit = key => ed ? `<button class="bs-link" data-act="form" data-form="${key}">editar</button>` : '';
    const defBox = `<div class="bs-join" style="grid-column:8;${span}">→</div><div class="bs-box bs-def-box" style="${span}">
      <h4>Árvore ${edit('arvore')}</h4>${(a.regioes || []).length ? `<ul>${a.regioes.map(r => `<li>${h(r)}</li>`).join('')}</ul>` : '<p class="bs-empty">Onde os nós validados se agrupam.</p>'}${a.notas ? `<p>${h(a.notas)}</p>` : ''}
      <h4>Defesa ${edit('defesa')}</h4>${d.estrutura ? `<p><b>${h(d.estrutura)}</b></p>${d.porque ? `<p class="bs-muted">porque ${h(d.porque.replace(/^porque\s+/i, ''))}</p>` : '<p class="bs-empty">Falta o porquê (o juiz cobra).</p>'}`
        : '<p class="bs-empty">Por último, pela região dos nós ofensivos.</p>'}
      <h4>Outros ${edit('outros')}</h4>${o.length ? `<ul>${o.map(x => `<li>${h(x)}</li>`).join('')}</ul>` : '<p class="bs-empty">Auras, mobilidade, qualidade de vida.</p>'}
      ${(s.notas || []).length ? `<h4>Notas</h4><ul>${s.notas.map(x => `<li>${h(x.texto)}</li>`).join('')}</ul>` : ''}</div>`;
    return `<div class="bs-board-wrap"><div class="bs-board">${head}${core}${lanes}${valBox}${defBox}</div></div>`;
  }

  // ---------- painel: vetor selecionado ou formulário ----------
  function panel(ui) {
    const s = ui.state, ed = !!ui.opts.editable;
    const actions = `<div class="bs-row"><button class="bs-add" type="submit">Salvar</button><button type="button" data-act="cancel">Cancelar</button></div>`;
    if (ui.form === 'nucleo') {
      const n = s.nucleo || {};
      return `<form class="bs-panel" data-submit="nucleo"><span class="bs-eyebrow">NÚCLEO</span><div class="bs-form">
        <label class="wide">A interação (uma só, a que você quer explorar)<textarea name="interacao">${h(n.interacao)}</textarea></label>
        <label class="wide">Por que ela é forte<textarea name="por_que">${h(n.por_que)}</textarea></label>
        <label>Skills (vírgula)<input name="skills" value="${h((n.skills || []).join(', '))}"></label>
        <label>Peças: unique, nó, mecânica (vírgula)<input name="pecas" value="${h((n.pecas || []).join(', '))}"></label></div>${actions}</form>`;
    }
    if (ui.form === 'arvore') {
      const a = s.arvore || {};
      return `<form class="bs-panel" data-submit="arvore"><span class="bs-eyebrow">ÁRVORE</span><div class="bs-form">
        <label class="wide">Regiões (uma por linha)<textarea name="regioes">${h((a.regioes || []).join('\n'))}</textarea></label>
        <label class="wide">Notas<textarea name="notas">${h(a.notas)}</textarea></label></div>${actions}</form>`;
    }
    if (ui.form === 'defesa') {
      const d = s.defesa || {};
      return `<form class="bs-panel" data-submit="defesa"><span class="bs-eyebrow">DEFESA POR ÚLTIMO</span><div class="bs-form">
        <label class="wide">Estrutura<input name="estrutura" value="${h(d.estrutura)}" placeholder="ES e evasão, Ghost Dance"></label>
        <label class="wide">Porque<textarea name="porque" placeholder="os nós de poison e hazard ficam no lado Shadow/Ranger">${h(d.porque)}</textarea></label></div>${actions}</form>`;
    }
    if (ui.form === 'outros') {
      return `<form class="bs-panel" data-submit="outros"><span class="bs-eyebrow">OUTROS</span><div class="bs-form">
        <label class="wide">Um por linha (auras, mobilidade, QoL)<textarea name="itens">${h((s.outros || []).join('\n'))}</textarea></label>
        <label class="wide">Nota solta (opcional)<input name="nota"></label></div>${actions}</form>`;
    }
    const v = (s.vetores || []).find(x => x.id === ui.sel);
    if (!v) return '';
    return `<div class="bs-panel"><span class="bs-eyebrow">VETOR ${h(v.id)} · ${h(v.keyword).toUpperCase()}</span>
      <h3>${h(v.nome)} <span class="bs-muted" style="font-size:12px;font-weight:400">${h(TIPO[v.tipo] || v.tipo)}${v.ascendencia ? ' · ' + h(v.ascendencia) : ''}${v.degrau ? ' · degrau ' + h(v.degrau) : ''}${v.compat ? ' · ' + h((COMPAT[v.compat] || [, v.compat])[1]) : ''}</span></h3>
      ${v.texto ? `<div class="bs-text">${h(v.texto)}</div>` : ''}
      ${v.medida ? `<div class="bs-measure">${h(v.medida)}</div>` : ''}
      ${v.soma && v.soma.pct != null ? `<div class="bs-measure">No fluxo medido (L${h(v.soma.nivel)}, ${h(v.soma.data)}): ${sgn(v.soma.pct)} no resultado final, contra o fluxo sem ele.</div>` : ''}
      ${ed ? `<div class="bs-states" role="group" aria-label="Estado">${STATES.map(st =>
        `<button data-act="state" data-st="${st}" class="${v.estado === st ? 'on' : ''}" style="--st:${ST_VAR[st]}">${h(st)}</button>`).join('')}</div>
        <label class="bs-muted" style="font-size:11px;display:block">Motivo (o que o teste mostrou, ou por que saiu)<textarea id="bsMotivo">${h(v.motivo)}</textarea></label>
        <div class="bs-row"><button class="bs-add" data-act="save-motivo">Salvar motivo</button>
          ${v.registro && ui.opts.onEntity ? `<button data-act="open-vec">Abrir no explorador</button>` : ''}
          ${v.tipo === 'SUPPORT' ? `<button data-act="test" ${ui.busy ? 'disabled' : ''} title="Build mínima da família da skill, arma branca, sem árvore nem gear, inimigo normal do nível; mede sem e com o support">Medir no PoB</button>` : ''}
          <button data-act="remove">Remover</button><button data-act="close">Fechar</button></div>`
        : `<p class="bs-muted" style="font-size:12px;margin:6px 0 0">Estado: <b>${h(v.estado)}</b>${v.motivo ? ` · ${h(v.motivo)}` : ''}</p>`}</div>`;
  }

  // ---------- explorador em cadeia ----------
  function current(ui) { return ui.chain[ui.chain.length - 1]; }
  function conceptStep(ui) { for (let i = ui.chain.length - 1; i >= 0; i--) if (ui.chain[i].t === 'concept') return ui.chain[i]; return null; }
  function parentEntity(ui) {
    const c = ui.chain.findLastIndex ? ui.chain.findLastIndex(x => x.t === 'concept') : -1;
    for (let i = c - 1; i >= 0; i--) if (ui.chain[i].t === 'entity' && i > 0) return ui.chain[i];
    return null;
  }
  function targetKw(ui) { return ui.target || conceptStep(ui)?.label || ui.kw || ''; }
  const inFlow = ui => new Set((ui.state.vetores || []).map(v => v.registro).filter(Boolean));

  function chips(item, full) {
    const rel = (item.relacoes || []).map(r => `<button class="bs-t rel ${REL_CLASS[r.rel] || ''}" data-act="go" data-kw="${h(r.label)}" title="${h(r.rel + (r.condicao ? ' · condição: ' + r.condicao : ''))}"><b>${h(REL[r.rel] || r.rel)}</b>${h(r.label)}</button>`);
    const map = (item.mapa || []).map(m => `<button class="bs-t map" data-act="go" data-kw="${h(m.recurso)}" title="${h(m.texto || '')}"><b>${h(REL[m.verbo] || m.verbo)}</b>${h(m.recurso)}</button>`);
    const men = (item.mencoes || []).map(m => `<button class="bs-t men" data-act="go" data-kw="${h(m.label)}">${h(m.label)}</button>`);
    const tags = (item.tags || []).map(t => `<button class="bs-t tag" data-act="go" data-kw="${h(t)}">${h(t)}</button>`);
    let tipos = (item.tipos || []);
    let extra = '';
    if (!full && tipos.length > TIPOS_IN_CARD) {
      const neg = tipos.filter(t => NEG_TYPE.test(t)), rest = tipos.filter(t => !NEG_TYPE.test(t));
      const keep = [...neg, ...rest.slice(0, Math.max(0, TIPOS_IN_CARD - neg.length))];
      extra = `<button class="bs-t men" data-act="ent" data-id="${h(item.id)}" title="Ver todos os tipos">+${tipos.length - keep.length} tipos</button>`;
      tipos = keep;
    }
    const tip = tipos.map(t => `<button class="bs-t tipo ${NEG_TYPE.test(t) ? 'neg' : ''}" data-act="go" data-kw="${h(t)}" title="Tipo da gem (regra de compatibilidade de supports)">${h(t)}</button>`);
    const rules = (item.regras || []).map(r => `<button class="bs-t tipo ${r.rel === 'EXCLUI' ? 'neg' : ''}" data-act="go" data-kw="${h(r.label)}" title="Regra de tipos do support: ${r.rel === 'EXCLUI' ? 'não entra em skills com este tipo' : 'entra em skills com este tipo'}"><b>${r.rel === 'EXCLUI' ? 'exclui' : 'aceita'}</b> ${h(r.label)}</button>`);
    const row = (label, arr) => arr.length ? `<div class="bs-chipset"><em>${label}</em>${arr.join('')}</div>` : '';
    return row('relações', rel) + row('mapa', map) + row('tags', tags) + row('tipos', tip.concat(extra ? [extra] : [])) + row('regra', rules) + row('cita', men);
  }

  function mark(text, words) {
    let out = h(text);
    for (const w of words.filter(x => x && x.length >= 3)) {
      const rx = new RegExp(h(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      out = out.replace(rx, m => `<mark>${m}</mark>`);
    }
    return out;
  }

  function badges(item) {
    const b = [`<span class="bs-badge">${h(TIPO[item.tipo] || item.tipo)}</span>`];
    if (item.ascendencia) b.push(`<span class="bs-badge">${h(item.ascendencia)}</span>`);
    if (item.compat && COMPAT[item.compat]) b.push(`<span class="bs-badge ${COMPAT[item.compat][0]}" title="${COMPAT_TIP[item.compat]}">${COMPAT[item.compat][1]}</span>`);
    if (item.degrau) b.push(`<span class="bs-badge" title="Degrau de obtenção estimado pelo tipo">degrau ${h(item.degrau)}</span>`);
    if (item.copias > 1) b.push(`<span class="bs-badge" title="Nós iguais na árvore">×${h(item.copias)} nós</span>`);
    if (item.raio) b.push(`<span class="bs-badge" title="${h(item.nota || '')}">raio ${h(item.raio)}</span>`);
    return b.join('');
  }

  const ico = (o, cls = 'bs-ico') => o.icone ? `<img class="${cls}" src="${h(o.icone)}" alt="" loading="lazy">` : '';

  function option(ui, o, words, flow) {
    const isIn = flow.has(o.id);
    return `<div class="bs-opt ${isIn ? 'in' : ''}" data-k="${h(o.tipo)}">
      <div class="bs-opt-top">${ico(o)}<button class="bs-opt-name" data-act="ent" data-id="${h(o.id)}" title="Abrir: todas as tags e textos, e seguir a cadeia">${h(o.nome)}</button>
        <div class="bs-badges">${badges(o)}</div></div>
      ${o.texto ? `<div class="bs-opt-text">${mark(o.texto, words)}${o.n_textos > 1 ? ` <span class="bs-muted" style="font-size:10px">(+${o.n_textos - 1} linhas)</span>` : ''}</div>` : ''}
      ${chips(o, false)}
      <div class="bs-opt-actions">${isIn ? '<button disabled>no fluxo ✓</button>' : `<button class="bs-add" data-act="add" data-id="${h(o.id)}" data-compat="${h(o.compat || '')}">+ no fluxo${targetKw(ui) ? ` em ${h(targetKw(ui))}` : ''}</button>`}</div></div>`;
  }

  function explorer(ui) {
    const step = current(ui), kws = ui.state.keywords || [], flow = inFlow(ui);
    const crumbs = ui.chain.map((c, i) => `${i ? '<span class="bs-crumb-sep">›</span>' : ''}<button class="bs-crumb ${i === ui.chain.length - 1 ? 'cur' : ''}" data-act="crumb" data-i="${i}" title="${c.t === 'concept' ? 'conceito' : c.t === 'search' ? 'busca' : 'opção'}">${c.t === 'search' ? '🔍 ' : ''}${h(c.label)}</button>`).join('');
    const tk = targetKw(ui), known = kws.some(k => plain(k.nome) === plain(tk));
    const target = `<label>Adicionar em <select data-act="target"><option value="">${tk ? h(tk) + (known ? '' : ' (keyword nova)') : 'escolha a keyword'}</option>
      ${kws.filter(k => plain(k.nome) !== plain(tk)).map(k => `<option value="${h(k.nome)}" ${ui.target === k.nome ? 'selected' : ''}>${h(k.nome)}</option>`).join('')}</select></label>`;
    const search = `<form class="bs-searchrow" data-submit="search">
      <input type="search" name="q" value="${h(ui.q)}" placeholder="${step?.t === 'concept' ? `Filtrar ${h(step.label)} por palavra (ex.: more, duration, chain)…` : 'Buscar por palavra em toda a base (ex.: splinter, poison duration)…'}">
      ${step?.t === 'concept' ? `<label><input type="checkbox" name="global" ${ui.global ? 'checked' : ''}> buscar em toda a base</label>` : ''}
      <button type="submit">Buscar</button>${target}</form>`;
    let body = '';
    if (ui.loading) body = '<p class="bs-muted">Abrindo…</p>';
    else if (step?.t === 'entity' && ui.ent) {
      const e = ui.ent, words = [conceptStep(ui)?.label || ''];
      const isSkillRoot = ui.chain.length === 1;
      body = `<div class="bs-entity" data-k="${h(e.tipo)}"><div class="bs-opt-top">${ico(e, 'bs-ico big')}<h3 style="color:var(--k,#dbe5f2)">${h(e.nome)}</h3><div class="bs-badges">${badges(e)}</div></div>
        ${isSkillRoot ? '<p class="bs-hint">Ponto de partida: todas as tags, tipos e relações da skill. Clique em qualquer uma para abrir as opções; a escolha vira um vetor e as tags dela seguem a cadeia.</p>' : ''}
        <div class="bs-text">${(e.textos || []).map(t => mark(t, words)).join('\n') || '<span class="bs-empty">Sem texto.</span>'}</div>
        ${chips(e, true)}
        ${!isSkillRoot ? `<div class="bs-opt-actions">${flow.has(e.id) ? '<button disabled>no fluxo ✓</button>' : `<button class="bs-add" data-act="add" data-id="${h(e.id)}" data-compat="${h(e.compat || '')}">+ no fluxo${tk ? ` em ${h(tk)}` : ''}</button>`}</div>` : ''}
        <p class="bs-muted" style="font-size:10px;margin:8px 0 0">Fonte: ${h(e.fonte || '')}${e.base ? ' · ' + h(e.base) : ''}</p></div>`;
    } else if (ui.res) {
      const r = ui.res, words = [r.label || '', ...(ui.q || '').split(/\s+/)];
      const tabs = `<div class="bs-tabs" role="tablist"><button class="${!ui.grupo ? 'on' : ''}" data-act="tab" data-g="">Tudo<b>${Object.values(r.por_grupo || {}).reduce((a, b) => a + b, 0)}</b></button>
        ${Object.entries(r.grupos || {}).map(([g, label]) => `<button class="${ui.grupo === g ? 'on' : ''}" data-act="tab" data-g="${g}">${h(label)}<b>${r.por_grupo?.[g] || 0}</b></button>`).join('')}</div>`;
      body = `${tabs}${(r.opcoes || []).length ? `<div class="bs-opts">${r.opcoes.map(o => option(ui, o, words, flow)).join('')}</div>`
        : '<p class="bs-empty">Nada com esse filtro.</p>'}
        ${r.total > r.opcoes.length ? `<div class="bs-more-row"><button data-act="more">Mostrar mais (${r.opcoes.length} de ${r.total})</button></div>` : ''}`;
    }
    return `<section class="bs-explore"><div class="bs-explore-head"><div><span class="bs-eyebrow">EXPLORAR · PRÓXIMO PASSO</span>
        <div class="bs-crumbs" style="margin-top:6px">${crumbs || '<span class="bs-empty">Abra a skill do núcleo.</span>'}</div></div></div>
      ${search}${body}</section>`;
  }

  async function load(ui) {
    const step = current(ui);
    if (!step) return;
    ui.loading = true; ui.res = null; ui.ent = null; draw(ui);
    const skill = (ui.state.nucleo?.skills || [])[0] || '';
    try {
      if (step.t === 'entity') ui.ent = await ui.opts.onEntity(step.id ? {id: step.id, skill} : {nome: step.nome});
      else if (step.t === 'concept') ui.res = await ui.opts.onOptions(ui.global && ui.q ? {q: ui.q, grupo: ui.grupo, skill, limite: ui.limit}
        : {keyword: step.label, q: ui.q, grupo: ui.grupo, skill, limite: ui.limit});
      else if (step.t === 'search') ui.res = await ui.opts.onOptions({q: step.label, grupo: ui.grupo, skill, limite: ui.limit});
    } catch (e) { ui.msg = e.message; ui.err = true; }
    finally { ui.loading = false; draw(ui); }
  }

  function push(ui, step) {
    const top = current(ui);
    if (top && top.t === step.t && plain(top.label) === plain(step.label) && top.id === step.id) return;
    ui.chain.push(step); ui.q = ''; ui.grupo = ''; ui.limit = 40; ui.global = false; ui.target = '';
    load(ui);
    ui.root.querySelector('.bs-explore')?.scrollIntoView({block: 'start', behavior: 'smooth'});
  }

  // ---------- ações ----------
  async function run(ui, fn, okMsg, wait = 'Salvando…') {
    if (!fn) return;
    ui.busy = true; ui.msg = wait; ui.err = false; draw(ui);
    try {
      const out = await fn();
      if (out?.estado) ui.state = out.estado;
      ui.msg = okMsg ? okMsg(out) : ''; ui.form = null;
    } catch (e) { ui.msg = e.message; ui.err = true; }
    finally { ui.busy = false; draw(ui); }
  }
  const op = (ui, ops, msg) => run(ui, ui.opts.onOp && (() => ui.opts.onOp(ops)), msg);

  function addFromExplorer(ui, id, compat) {
    const kw = targetKw(ui);
    if (!kw) { ui.msg = 'Escolha em qual keyword adicionar (campo "Adicionar em").'; ui.err = true; draw(ui); return; }
    const parent = parentEntity(ui);
    const item = ui.ent?.id === id ? ui.ent : (ui.res?.opcoes || []).find(o => o.id === id);
    op(ui, [{op: 'vetor', keyword: kw, registro: id, criar_keyword: true, origem: parent ? `via ${parent.label}` : 'explorador', compat: compat || null}],
      () => `${item?.nome || 'Opção'} entrou em ${kw} como ideia.`);
  }

  function bind(ui) {
    ui.root.addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]');
      if (!b || !ui.root.contains(b) || b.tagName === 'SELECT') return;
      const act = b.dataset.act;
      if (act === 'sel') { ui.sel = ui.sel === b.dataset.id ? null : b.dataset.id; ui.form = null; draw(ui); return; }
      if (act === 'close') { ui.sel = null; draw(ui); return; }
      if (!ui.opts.editable) return;
      if (act === 'kw') { ui.kw = b.dataset.kw; ui.chain = ui.chain.slice(0, 1); push(ui, {t: 'concept', label: b.dataset.kw}); return; }
      if (act === 'skill') { ui.chain = []; push(ui, {t: 'entity', label: b.dataset.name, nome: b.dataset.name}); return; }
      if (act === 'go') { push(ui, {t: 'concept', label: b.dataset.kw}); return; }
      if (act === 'ent') {
        const o = (ui.res?.opcoes || []).find(x => x.id === b.dataset.id);
        push(ui, {t: 'entity', label: o?.nome || ui.ent?.nome || 'opção', id: b.dataset.id}); return;
      }
      if (act === 'crumb') { ui.chain = ui.chain.slice(0, Number(b.dataset.i) + 1); ui.q = ''; ui.grupo = ''; ui.limit = 40; load(ui); return; }
      if (act === 'tab') { ui.grupo = b.dataset.g; ui.limit = 40; load(ui); return; }
      if (act === 'more') { ui.limit += 40; load(ui); return; }
      if (act === 'add') { addFromExplorer(ui, b.dataset.id, b.dataset.compat); return; }
      if (act === 'form') { ui.form = b.dataset.form; ui.sel = null; draw(ui); return; }
      if (act === 'cancel') { ev.preventDefault(); ui.form = null; draw(ui); return; }
      const motivo = () => ui.root.querySelector('#bsMotivo')?.value ?? '';
      const v = (ui.state.vetores || []).find(x => x.id === ui.sel);
      if (act === 'open-vec' && v) { ui.kw = v.keyword; ui.chain = ui.chain.slice(0, 1).concat([{t: 'concept', label: v.keyword}]); push(ui, {t: 'entity', label: v.nome, id: v.registro}); return; }
      if (act === 'state' && v) op(ui, [{op: 'estado', id: v.id, estado: b.dataset.st, motivo: motivo()}], () => `${v.nome}: ${b.dataset.st}`);
      if (act === 'save-motivo' && v) op(ui, [{op: 'estado', id: v.id, estado: v.estado, motivo: motivo()}], () => 'Motivo salvo.');
      if (act === 'remove' && v && confirm(`Remover ${v.nome} do brainstorm?`)) op(ui, [{op: 'remover', id: v.id}], () => `${v.nome} removido.`);
      if (act === 'test' && v) run(ui, ui.opts.onTest && (() => ui.opts.onTest(v.id)), out => {
        const r = out?.resultado || {};
        return `${v.nome}: ${r.metrica} ${r.sem} → ${r.com}${r.ganho_pct != null ? ` (${r.ganho_pct > 0 ? '+' : ''}${r.ganho_pct}%)` : ''}. ${r.condicoes || ''} O estado continua com você.`;
      });
      if (act === 'auto') { startAuto(ui); return; }
      if (act === 'measure') run(ui, ui.opts.onMeasure && (() => ui.opts.onMeasure(ui.mlevel || ui.state.medidor?.nivel || 60)), out => {
        const m = out?.medicao || {};
        return `Medido: fluxo ${num(m.fluxo)} (${sgn(m.ganho_pct)} sobre a skill sozinha)${m.desde_anterior_pct != null ? `, ${sgn(m.desde_anterior_pct)} desde a anterior` : ''}.`;
      }, 'Medindo no PoB: o fluxo inteiro e o fluxo sem cada vetor (cerca de 10 s)…');
      if (act === 'promote') run(ui, ui.opts.onPromote, out => `ancora.md: ${out.vetores} vetores (${(out.arquivos || []).join(', ')})` + (out.avisos?.length ? '. ' + out.avisos.join('; ') : ''));
      if (act === 'reload') run(ui, ui.opts.onReload, () => '');
    });
    ui.root.addEventListener('keydown', ev => {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches?.('.bs-kw-box')) { ev.preventDefault(); ev.target.click(); }
    });
    ui.root.addEventListener('change', ev => {
      if (ev.target.matches('select[data-act="target"]')) { ui.target = ev.target.value; draw(ui); }
      if (ev.target.matches('select[data-act="mlevel"]')) ui.mlevel = Number(ev.target.value) || 60;
      if (ev.target.matches('select[data-act="atrilha"]')) ui.atrilha = ev.target.value;
      if (ev.target.matches('select[data-act="atempo"]')) ui.atempo = Number(ev.target.value) || 300;
    });
    ui.root.addEventListener('submit', ev => {
      const f = ev.target.closest('form[data-submit]');
      if (!f) return;
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(f).entries()), kind = f.dataset.submit;
      if (kind === 'search') {
        const q = (d.q || '').trim(), step = current(ui);
        if (step?.t === 'concept' && !d.global) { ui.q = q; ui.limit = 40; load(ui); return; }
        if (!q) return;
        if (step?.t === 'concept') { ui.global = true; ui.q = q; ui.limit = 40; load(ui); return; }
        push(ui, {t: 'search', label: q}); return;
      }
      if (kind === 'nucleo') op(ui, [{op: 'nucleo', interacao: d.interacao, por_que: d.por_que, skills: list(d.skills), pecas: list(d.pecas)}], () => 'Núcleo salvo.');
      if (kind === 'arvore') op(ui, [{op: 'arvore', regioes: lines(d.regioes), notas: d.notas}], () => 'Árvore salva.');
      if (kind === 'defesa') op(ui, [{op: 'defesa', estrutura: d.estrutura, porque: d.porque}], () => 'Defesa salva.');
      if (kind === 'outros') op(ui, [{op: 'outros', itens: lines(d.itens)}, ...(d.nota?.trim() ? [{op: 'nota', texto: d.nota}] : [])], () => 'Salvo.');
    });
  }

  // ---------- página do Finder ----------
  /* ---------- galeria de skills: escolher o núcleo vendo os dados, sem digitar ---------- */
  const ATTR = [['', 'Todos'], ['r', 'STR'], ['g', 'DEX'], ['b', 'INT'], ['w', 'Sem atributo']];
  const TAGS_SHOWN = 28;

  function gallery(host, api, onPick) {
    const g = {data: null, attr: '', cat: '', tags: new Set(), q: '', allTags: false, sel: '', sheet: null, sheetErr: '', busy: false};
    const sheets = {};

    function visible() {
      const q = plain(g.q).trim();
      return g.data.skills.filter(s => (!g.attr || s.cor === g.attr)
        && (!g.cat || (g.cat === '__granted' ? s.concedida : s.categorias.includes(g.cat)))
        && [...g.tags].every(t => s.tags.includes(t))
        && (!q || plain(s.nome + ' ' + s.descricao + ' ' + s.tags.join(' ')).includes(q)));
    }
    const card = s => `<button type="button" class="bs-gcard ${g.sel === s.nome ? 'on' : ''}" data-g="pick" data-name="${h(s.nome)}" data-c="${h(s.cor)}" title="${h(s.descricao)}">
        ${s.icone ? `<img src="${h(s.icone)}" alt="" loading="lazy">` : '<span class="bs-gnoimg">?</span>'}
        <span class="bs-gname">${h(s.nome)}</span>
        <span class="bs-gmeta">${s.tier ? `T${s.tier}` : (s.tipo === 'META' ? 'Spirit' : 'concedida')}${s.categorias.length ? ' · ' + h(s.categorias.join(', ')) : ''}</span>
        <span class="bs-gtags">${s.tags.slice(0, 4).map(h).join(' · ')}</span></button>`;

    function grid(rows) {
      if (!rows.length) return '<p class="bs-empty">Nenhuma gema com esses filtros.</p>';
      const groups = new Map();
      for (const s of rows) {
        const k = s.concedida ? 'Concedidas (item, nó, ascendência, arma)' : s.tipo === 'META' && !s.tier ? 'Spirit e meta' : `Tier ${s.tier}`;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(s);
      }
      return [...groups].map(([k, arr]) => `<h4 class="bs-gsec">${h(k)} <span>${arr.length}</span></h4><div class="bs-ggrid">${arr.map(card).join('')}</div>`).join('');
    }

    function sheetHtml() {
      if (!g.sel) return '<div class="bs-sheet empty"><p class="bs-muted">Clique numa gema para ver a ficha inteira: todos os efeitos, as linhas no nível 1 e 20, custo, tipos e os supports que o jogo recomenda.</p></div>';
      if (g.sheetErr) return `<div class="bs-sheet"><p class="bs-status err">${h(g.sheetErr)}</p></div>`;
      const s = g.sheet;
      if (!s) return '<div class="bs-sheet"><p class="bs-muted">Abrindo a ficha…</p></div>';
      const dados = d => Object.entries(d || {}).map(([k, v]) => `<span class="bs-kv"><em>${h(k.replace(/_/g, ' '))}</em>${h(v)}</span>`).join('');
      const efeitos = s.efeitos.map(e => `<div class="bs-sh-eff">
          <h5>${h(e.nome)}</h5>
          ${e.descricao && e.descricao !== s.descricao ? `<p>${h(e.descricao)}</p>` : ''}
          ${Object.keys(e.dados || {}).length ? `<div class="bs-kvs">${dados(e.dados)}</div>` : ''}
          ${e.linhas.length ? `<ul class="bs-sh-lines">${e.linhas.map(l => `<li>${h(l.texto)}${l.nivel ? ` <small title="linha da gema no nível ${l.nivel}">nv ${l.nivel}</small>` : ''}${l.nivel1 ? `<div class="bs-sh-lv1">nível 1: ${h(l.nivel1)}</div>` : ''}</li>`).join('')}</ul>` : ''}
          ${e.armas.length ? `<p class="bs-muted">Armas: ${h(e.armas.join(', '))}</p>` : ''}
          ${e.tipos.length ? `<div class="bs-chipset"><em>tipos</em>${e.tipos.map(t => `<span class="bs-t tipo ${/^Cannot|NotApplied|^No[A-Z]/.test(t.replace(/ /g, '')) ? 'neg' : ''}">${h(t)}</span>`).join('')}</div>` : ''}
        </div>`).join('');
      return `<div class="bs-sheet" data-c="${h(s.cor)}">
        <div class="bs-sh-head">${s.icone ? `<img src="${h(s.icone)}" alt="">` : ''}<div><h3>${h(s.nome)}</h3>
          <div class="bs-badges"><span class="bs-badge">${s.tier ? 'Tier ' + s.tier : s.tipo === 'META' ? 'Spirit' : 'concedida'}</span>
          ${s.categorias.map(c => `<span class="bs-badge">${h(c)}</span>`).join('')}<span class="bs-badge attr" data-c="${h(s.cor)}">${h(s.atributo)}</span></div></div></div>
        ${s.descricao ? `<p class="bs-sh-desc">${h(s.descricao)}</p>` : ''}
        <div class="bs-chipset"><em>tags</em>${s.tags.map(t => `<button type="button" class="bs-t tag ${g.tags.has(t) ? 'on' : ''}" data-g="tag" data-tag="${h(t)}" title="Filtrar a galeria por esta tag">${h(t)}</button>`).join('')}</div>
        ${efeitos}
        ${s.supports_recomendados.length ? `<h5 class="bs-sh-h">Supports recomendados pelo jogo</h5><div class="bs-recs">${s.supports_recomendados.map(r => `<span class="bs-rec">${r.icone ? `<img src="${h(r.icone)}" alt="" loading="lazy">` : ''}${h(r.nome)}</span>`).join('')}</div>` : ''}
        ${s.keywords.length ? `<h5 class="bs-sh-h">Keywords que o núcleo vai ter</h5><div class="bs-chipset">${s.keywords.map(k => `<span class="bs-t rel" title="origem: ${h(k.origem)}">${h(k.nome)}</span>`).join('')}</div>` : ''}
        <div class="bs-row"><button type="button" class="bs-primary" data-g="use">Usar ${h(s.nome)} no núcleo</button></div>
        <p class="bs-muted" style="font-size:10px">Fonte: RePoE (skill_gems, skills); arte do image.ggpk.exposed. Linhas por nível da gema, não do personagem.</p></div>`;
    }

    function draw() {
      if (!g.data) { host.innerHTML = `<p class="bs-muted">${g.busy ? 'Abrindo a galeria de gems…' : ''}</p>`; return; }
      const rows = visible(), d = g.data;
      const chip = (act, val, label, on, extra = '') => `<button type="button" class="bs-gf ${on ? 'on' : ''}" data-g="${act}" data-v="${h(val)}" ${extra}>${label}</button>`;
      const tags = g.allTags ? d.tags : d.tags.slice(0, TAGS_SHOWN);
      host.innerHTML = `<div class="bs-gfilters">
          <div class="bs-gfrow"><em>Atributo</em>${ATTR.map(([v, l]) => chip('attr', v, l, g.attr === v, v ? `data-c="${v}"` : '')).join('')}
            <input type="search" class="bs-gq" value="${h(g.q)}" placeholder="filtrar (opcional)" aria-label="Filtrar gems por palavra"></div>
          <div class="bs-gfrow"><em>Categoria</em>${chip('cat', '', 'Todas', !g.cat)}${d.categorias.map(c => chip('cat', c, h(c), g.cat === c)).join('')}${chip('cat', '__granted', 'Concedidas', g.cat === '__granted')}</div>
          <div class="bs-gfrow"><em>Tags</em>${tags.map(([t, n]) => chip('tagf', t, `${h(t)} <b>${n}</b>`, g.tags.has(t))).join('')}
            <button type="button" class="bs-link" data-g="moretags">${g.allTags ? 'menos tags' : `+${d.tags.length - TAGS_SHOWN} tags`}</button>
            ${g.tags.size || g.attr || g.cat || g.q ? '<button type="button" class="bs-link" data-g="clear">limpar filtros</button>' : ''}</div>
        </div>
        <div class="bs-gcount">${rows.length} de ${d.skills.length} gems${g.tags.size ? ' com ' + [...g.tags].map(h).join(' + ') : ''}</div>
        <div class="bs-gbody"><div class="bs-glist">${grid(rows)}</div>${sheetHtml()}</div>`;
    }

    async function openSheet(name) {
      g.sel = name; g.sheetErr = '';
      g.sheet = sheets[name] || null;
      draw();
      if (g.sheet) return;
      try { g.sheet = sheets[name] = await api('ficha', {nome: name}); }
      catch (e) { g.sheetErr = e.message; }
      if (g.sel === name) draw();
    }

    host.addEventListener('click', ev => {
      const b = ev.target.closest('[data-g]');
      if (!b || !host.contains(b)) return;
      const act = b.dataset.g, v = b.dataset.v;
      if (act === 'pick') { openSheet(b.dataset.name); return; }
      if (act === 'use') { onPick(g.sheet); return; }
      if (act === 'attr') g.attr = v;
      else if (act === 'cat') g.cat = v;
      else if (act === 'tagf' || act === 'tag') { const t = v || b.dataset.tag; g.tags.has(t) ? g.tags.delete(t) : g.tags.add(t); }
      else if (act === 'moretags') g.allTags = !g.allTags;
      else if (act === 'clear') { g.attr = ''; g.cat = ''; g.q = ''; g.tags.clear(); }
      draw();
    });
    host.addEventListener('input', ev => {
      if (!ev.target.classList.contains('bs-gq')) return;
      g.q = ev.target.value;
      const pos = ev.target.selectionStart;
      draw();
      const inp = host.querySelector('.bs-gq'); inp.focus(); inp.setSelectionRange(pos, pos);
    });
    // ícone que não carrega (sem rede) some em vez de quebrar o cartão; CSP não deixa onerror inline
    host.addEventListener('error', ev => { if (ev.target.tagName === 'IMG') ev.target.style.visibility = 'hidden'; }, true);

    return {
      async load() {
        if (g.data || g.busy) return;
        g.busy = true; draw();
        try { g.data = await api('galeria'); } catch (e) { host.innerHTML = `<p class="bs-status err">${h(e.message)}</p>`; return; }
        finally { g.busy = false; }
        draw();
      },
      reset() { g.sel = ''; g.sheet = null; if (g.data) draw(); }
    };
  }

  function initPage() {
    const el = id => document.getElementById(id);
    if (!el('brainstormWorkspace')) return;
    const root = el('bsRoot');
    let current = null;

    async function api(op, params = {}) {
      const r = await fetch('/api/lab/brainstorm', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Local-App': 'poe2-explorer'},
        body: JSON.stringify({op, ...params})});
      const j = await r.json().catch(() => ({error: `HTTP ${r.status}`}));
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      return j;
    }
    const status = (text, err = false) => { el('bsStatus').textContent = text; el('bsStatus').classList.toggle('err', err); };
    const opts = () => { const nome = current; return {editable: true,
      onAuto: p => api('montar', {nome, ...p, completo: true}),
      onAutoStatus: () => api('montagem', {nome, completo: true}),
      onOp: ops => api('editar', {nome: current, ops, completo: true}),
      onTest: id => api('testar', {nome: current, id, completo: true}),
      onMeasure: nivel => api('medir', {nome: current, nivel, completo: true}),
      onPromote: () => api('promover', {nome: current}),
      onReload: () => api('ver', {nome: current, completo: true}),
      onOptions: p => api('opcoes', p),
      onEntity: p => api('entidade', p)}; };

    async function refreshList(select) {
      const d = await api('listar');
      const pick = el('bsPick');
      pick.innerHTML = '<option value="">Escolha um brainstorm…</option>' + d.builds.map(b =>
        `<option value="${h(b.nome)}">${h(b.nome)} · ${h((b.skills || []).join(' + '))} · ${b.vetores} vetores${b.tem_etapas ? ' · tem etapas' : ''}</option>`).join('');
      if (select) pick.value = select;
      if (!d.builds.length) openNew(true);
      return d.builds;
    }
    function show(state) { root._bs = null; root.innerHTML = ''; render(root, state, opts()); }
    async function openOne(nome) {
      if (!nome) { root.innerHTML = ''; current = null; return; }
      status('Abrindo…');
      try {
        const d = await api('ver', {nome, completo: true});
        current = nome; show(d.estado);
        status(`Quadro salvo também em ${d.html} (abre fora do Finder).`);
      } catch (e) { status(e.message, true); }
    }

    el('openBrainstorm').addEventListener('click', async () => {
      window.setAppMode('brainstorm');
      try { await refreshList(current); } catch (e) { status(e.message, true); }
    });
    el('bsBack').addEventListener('click', () => window.setAppMode('finder'));
    el('bsPick').addEventListener('change', e => openOne(e.target.value));
    const form = el('bsNew');
    const gal = gallery(el('bsGallery'), api, sheet => {
      form.elements.skill.value = sheet.nome;
      if (!form.elements.nome.value) form.elements.nome.placeholder = sheet.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      el('bsPicked').innerHTML = `${sheet.icone ? `<img src="${h(sheet.icone)}" alt="">` : ''}<div><span class="eyebrow">NÚCLEO</span><strong>${h(sheet.nome)}</strong>
        <small>${sheet.keywords.length} keywords: ${sheet.keywords.map(k => h(k.nome)).join(', ')}</small></div>
        <button type="button" class="secondary" id="bsRepick">Trocar skill</button>`;
      el('bsGallery').hidden = true; el('bsNewFields').hidden = false;
      form.elements.interacao.focus();
    });
    el('bsPicked').addEventListener('click', ev => {
      if (ev.target.id !== 'bsRepick') return;
      el('bsGallery').hidden = false; el('bsNewFields').hidden = true; form.elements.skill.value = '';
    });
    function openNew(show) {
      form.hidden = !show;
      if (show) { const has = !!form.elements.skill.value; el('bsGallery').hidden = has; el('bsNewFields').hidden = !has; gal.load(); }
    }
    el('bsShowNew').addEventListener('click', () => openNew(form.hidden));
    el('bsNew').addEventListener('submit', async ev => {
      ev.preventDefault();
      const d = Object.fromEntries(new FormData(ev.target).entries());
      if (!d.skill) { status('Escolha a skill do núcleo na galeria.', true); return; }
      const btn = ev.target.querySelector('button[type=submit]');
      btn.disabled = true; status('Lendo a skill no catálogo…');
      try {
        const out = await api('criar', {nome: d.nome || d.skill, skill: d.skill, interacao: d.interacao, por_que: d.por_que,
          keywords: list(d.keywords), pecas: list(d.pecas), sugerir: !!d.sugerir, completo: true});
        ev.target.reset(); form.elements.skill.value = ''; form.hidden = true; el('bsGallery').hidden = false; el('bsNewFields').hidden = true; gal.reset();
        await refreshList(out.estado.nome);
        current = out.estado.nome; show(out.estado);
        status(`Criado com ${out.estado.keywords.length} keywords da skill. Clique numa keyword ou numa tag para abrir as opções.`);
      } catch (e) { status(e.message, true); }
      finally { btn.disabled = false; }
    });
  }

  window.Brainstorm = {render, validated};
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPage); else initPage();
  }
})();
