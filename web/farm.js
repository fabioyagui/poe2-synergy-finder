// Página Farm (PoE 2): preços do exchange do poe.ninja (histórico por liga e retratos ao vivo), sessões medidas e
// rankings. Tudo passa por POST /api/farm/<ação> (src/farm/service.py), a mesma rota da tool farm do MCP.
// Porte do PoE 1 (2026-12-06) sem a aba Atlas: o PoE 2 não tem export da árvore do atlas.
(() => {
  const el = id => document.getElementById(id);
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const num = (v, d = 2) => v === null || v === undefined || v === '' ? '—'
    : typeof v === 'number' ? v.toLocaleString('pt-BR', {maximumFractionDigits: d}) : String(v);
  const PAST = ['Runes of Aldur', 'Forbidden Rites'];

  async function farm(action, params = {}) {
    // Sem cache, o histórico de uma liga pede um detalhe por item ao poe.ninja: alguns minutos.
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 600000);
    try {
      const r = await fetch('/api/farm/' + action, {method: 'POST', signal: ctrl.signal,
        headers: {'Content-Type': 'application/json', 'X-Local-App': 'poe2-explorer'}, body: JSON.stringify(params)});
      const j = await r.json().catch(() => ({error: `HTTP ${r.status}`}));
      if (r.status === 401 && remote()) { location.reload(); }
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      return j;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('O Finder não respondeu em 10 minutos.');
      throw e;
    } finally { clearTimeout(timer); }
  }

  async function run(button, target, fn) {
    const label = button?.textContent;
    if (button) { button.disabled = true; button.textContent = 'Lendo…'; }
    el(target).innerHTML = '<p class="muted farm-wait">Consultando… (a primeira leitura de uma liga baixa o histórico: alguns minutos)</p>';
    try { el(target).innerHTML = await fn(); }
    catch (e) { el(target).innerHTML = `<p class="data-error">${h(e.message)}</p>`; }
    finally { if (button) { button.disabled = false; button.textContent = label; } }
  }

  function table(rows, cols) {
    if (!rows?.length) return '<div class="empty-results">Nada encontrado.</div>';
    return `<div class="farm-table-wrap"><table class="farm-table"><thead><tr>${cols.map(c => `<th>${h(c[1])}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${c[2] ? c[2](r[c[0]], r) : h(num(r[c[0]], 3))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Preços ----------
  const leagues = () => el('farmPastLeagues').value.split(',').map(s => s.trim()).filter(Boolean);
  const HIST = {
    janelas: {liga: true, cols: [['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)], ['pico_div', 'Pico (div)'], ['dia_pico', 'Dia do pico'],
      ['patamar_div', 'Patamar (div)'], ['razao', 'Pico/patamar'], ['dia_metade', 'Caiu à metade'], ['volume_inicio', 'Volume no início']]},
    recorrentes: {cols: [['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)], ['ligas', 'Ligas', v => h((v || []).join(', '))],
      ['pico_div_mediana', 'Pico (div)'], ['patamar_div_mediana', 'Patamar (div)'], ['dia_metade_mediana', 'Caiu à metade']]},
    valorizacao: {liga: true, cols: [['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)], ['compra_div', 'Compra (div)'], ['volume_compra', 'Volume'],
      ['x_div_d7', '×div d7'], ['x_div_d14', '×div d14'], ['x_div_d30', '×div d30'], ['x_div_max', '×div máx'], ['dia_max', 'Dia máx']]},
    compras: {cols: [['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)], ['ligas_ok', 'Valorizou em', v => h((v || []).join(', '))],
      ['compra_div_mediana', 'Compra (div)'], ['x_div_d14_mediana', '×div d14'], ['x_div_max_mediana', '×div máx'], ['dia_max_mediana', 'Dia máx']]},
    altas: {liga: true, cols: [['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)], ['data', 'Primeira alta'], ['alta', 'Alta'],
      ['data_maior', 'Maior alta'], ['maior_de_div', 'De (div)'], ['maior_para_div', 'Para (div)'], ['maior_alta', 'Maior alta (×)']]},
  };

  async function history() {
    const action = el('farmHistAction').value, spec = HIST[action];
    const ls = leagues();
    if (!ls.length) throw new Error('Informe pelo menos uma liga passada.');
    const params = spec.liga ? {liga: ls[0], limite: 40} : {ligas: ls, limite: 40};
    const o = await farm(action, params);
    return `<div class="farm-summary"><strong>${num(o.total, 0)} itens</strong><span class="muted">${h(spec.liga ? ls[0] : ls.join(', '))} · mostrando ${o.itens.length}</span></div>
      <p class="explanation">${h(o.nota || '')}</p>${table(o.itens, spec.cols)}`;
  }

  async function snapshot() {
    const params = el('farmLiveLeague').value.trim() ? {liga: el('farmLiveLeague').value.trim()} : {};
    const o = await farm('retrato', params);
    if (!el('farmLiveLeague').value.trim()) el('farmLiveLeague').value = o.liga;
    return `<p class="farm-ok">Retrato guardado: ${h(o.liga)} · ${o.retratos} retrato(s) até agora. Os sinais precisam de pelo menos 2.</p>`;
  }

  async function signals() {
    if (!el('farmLiveStart').value) throw new Error('Informe a data de início da liga.');
    const params = {inicio: el('farmLiveStart').value, base: leagues(), limite: 40};
    if (el('farmLiveLeague').value.trim()) params.liga = el('farmLiveLeague').value.trim();
    const o = await farm('sinais', params);
    if (o.erro) throw new Error(o.erro);
    return `<div class="farm-summary"><strong>Dia ${o.dia_de_liga} de ${h(o.liga)}</strong><span class="muted">${o.retratos} retratos · ${h(o.de)} → ${h(o.ate)}</span></div>
      ${o.dia_de_liga < 0 ? `<p class="inspector-notice">O início informado é depois do último retrato: confira a liga e a data de início.</p>` : ''}
      ${o.aviso ? `<p class="inspector-notice">${h(o.aviso)}</p>` : ''}` +
      table(o.itens, [['sinal', 'Sinal', v => v ? '<b class="farm-signal">●</b>' : ''], ['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)],
        ['div', 'Preço (div)'], ['var_preco', 'Δ preço'], ['volume', 'Volume'], ['var_volume', 'Δ volume'], ['x_historico', '× histórico']]);
  }

  // ---------- Sessões ----------
  async function sessions() {
    const o = await farm('sessoes', {limite: 30});
    const summary = Object.entries(o.por_estrategia || {}).map(([k, v]) =>
      `<div class="pob-metric"><strong>${num(v.lucro_h_mediana)}</strong><span>${h(k)} · ${v.sessoes} sessão(ões) · mediana/h</span></div>`).join('');
    return `${summary ? `<div class="farm-metrics">${summary}</div>` : ''}<div class="farm-summary"><strong>${o.total} sessões</strong><span class="muted">private/farm/sessoes.md</span></div>` +
      table([...(o.sessoes || [])].reverse(), ['Data', 'Liga', 'Estratégia', 'Build', 'Duração', 'Rodadas', 'Custo', 'Receita', 'Lucro/h', 'Preços (fonte, data)', 'Notas']
        .map(k => [k, k, v => h(v)]));
  }

  async function saveSession(ev) {
    ev.preventDefault();
    const f = new FormData(el('farmSessionForm'));
    const params = Object.fromEntries([...f.entries()].filter(([, v]) => String(v).trim() !== ''));
    const btn = el('farmSessionSave'); btn.disabled = true;
    try {
      const o = await farm('sessao', params);
      el('farmSessionResult').innerHTML = `<p class="farm-ok">Sessão registrada: lucro ${num(o.lucro)} ${h(o.moeda)}, ${num(o.lucro_h)} ${h(o.moeda)}/h. ${h(o.nota)}</p>`;
      el('farmSessionForm').querySelectorAll('[data-clear]').forEach(i => { i.value = ''; });
      run(null, 'farmSessionsResult', sessions);
      el('farmRankSess').innerHTML = '';
    } catch (e) { el('farmSessionResult').innerHTML = `<p class="data-error">${h(e.message)}</p>`; }
    finally { btn.disabled = false; }
  }

  // ---------- Ranking ----------
  const rankCell = v => `<b class="farm-rank">${h(v)}</b>`;
  const withRank = rows => (rows || []).map((r, i) => ({pos: i + 1, ...r}));

  async function rankOutputs() {
    const ls = leagues();
    if (!ls.length) throw new Error('Informe as ligas passadas na aba Preços.');
    const o = await farm('ranking_saidas', {ligas: ls, limite: 40});
    return `<div class="farm-summary"><strong>${num(o.total, 0)} itens com algum sinal</strong><span class="muted">${h(ls.join(', '))} · ordem: ${h(o.ordem)}</span></div>
      <p class="explanation">${h(o.nota)}</p>` +
      table(withRank(o.itens), [['pos', '#', rankCell], ['item', 'Item', v => h(v)], ['tipo', 'Tipo', v => h(v)],
        ['ligas_com_sinal', 'Ligas', v => h(`${v}/${ls.length}`)], ['janela', 'Janela'], ['valorizou', 'Valorizou'], ['alta', 'Alta'],
        ['pico_div_mediana', 'Pico (div)'], ['dia_metade_mediana', 'Caiu à metade'], ['x_div_d14_mediana', '×div d14']]);
  }

  async function rankSessions() {
    const o = await farm('sessoes', {limite: 1});
    if (!o.ranking?.length) return '<div class="empty-results">Nenhuma sessão registrada ainda. Registre na aba Sessões.</div>';
    return table(withRank(o.ranking), [['pos', '#', rankCell], ['estrategia', 'Estratégia', v => h(v)], ['moeda', 'Moeda', v => h(v)],
      ['lucro_h_mediana', 'Mediana/h'], ['min', 'Mín/h'], ['max', 'Máx/h'], ['sessoes', 'Sessões', v => h(num(v, 0))], ['amostra', 'Aviso', v => h(v)]]);
  }

  // ---------- navegação ----------
  function setTab(tab) {
    if (!document.querySelector(`[data-farm-tab="${tab}"]`)) tab = 'mecanicas';
    document.querySelectorAll('[data-farm-tab]').forEach(b => b.classList.toggle('active', b.dataset.farmTab === tab));
    document.querySelectorAll('[data-farm-panel]').forEach(p => { p.hidden = p.dataset.farmPanel !== tab; });
    try { localStorage.setItem('farmTab', tab); } catch (e) { /* sem storage: só não lembra a aba */ }
    if (tab === 'sessoes' && !el('farmSessionsResult').innerHTML) run(null, 'farmSessionsResult', sessions);
    if (tab === 'ranking' && !el('farmRankSess').innerHTML) run(null, 'farmRankSess', rankSessions);
    document.dispatchEvent(new CustomEvent('farm:tab', {detail: tab}));
  }
  window.farmSetTab = setTab;

  // No Finder a página abre pelo botão Farm; no modo celular (src/farm/remote.py) ela já vem sozinha na tela.
  const remote = () => typeof window.setAppMode !== 'function';

  function open() {
    if (!remote()) window.setAppMode('farm');
    let tab = 'mecanicas';
    try { tab = localStorage.getItem('farmTab') || tab; } catch (e) { /* padrão */ }
    setTab(tab);
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!el('farmWorkspace')) return;
    el('farmPastLeagues').value = PAST.join(', ');
    el('farmSessionForm').elements.data.value = new Date().toISOString().slice(0, 10);
    if (remote()) {
      el('farmBack').hidden = true;
      open();
    } else {
      el('openFarm').addEventListener('click', open);
      el('farmBack').addEventListener('click', () => window.setAppMode('finder'));
    }
    document.querySelectorAll('[data-farm-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.farmTab)));
    el('farmHistRun').addEventListener('click', e => run(e.currentTarget, 'farmHistResult', history));
    el('farmSnapBtn').addEventListener('click', e => run(e.currentTarget, 'farmLiveResult', snapshot));
    el('farmSignalsBtn').addEventListener('click', e => run(e.currentTarget, 'farmLiveResult', signals));
    el('farmSessionForm').addEventListener('submit', saveSession);
    el('farmRankOutBtn').addEventListener('click', e => run(e.currentTarget, 'farmRankOut', rankOutputs));
    el('farmRankSessBtn').addEventListener('click', e => run(e.currentTarget, 'farmRankSess', rankSessions));
  });
})();
