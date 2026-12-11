// Página Mecânicas (PoE 2): fichas das mecânicas de liga, uma por arquivo em conhecimento/mecanicas/<slug>.md
// (src/conhecimento.py, POST /api/conhecimento/<ação>). Painel da liga atual em cima (mecânica da liga + histórico por
// liga), lista à esquerda, ficha à direita com as seções fixas, editáveis uma a uma. Cada ficha pode apontar para o
// registro da aba Mecânicas da Farm (entrada, saídas, alavancas, Atlas Masters), que não é repetido aqui.
// Observações do autor: private/mecanicas/<slug>.md, fora do git.
(() => {
  const el = id => document.getElementById(id);
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const toast = (text, error) => typeof window.notify === 'function' ? window.notify(text, !!error) : (error ? console.error : console.log)(text);

  let data = null;          // resposta de `lista`
  let sheet = null;         // ficha aberta
  let editing = new Set();  // chaves das seções em edição
  let editMeta = false, editNote = false, query = '', leagueForm = false;

  async function api(action, params = {}) {
    const r = await fetch('/api/conhecimento/' + action, {method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Local-App': 'poe2-explorer'}, body: JSON.stringify(params)});
    const j = await r.json().catch(() => ({error: `HTTP ${r.status}`}));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  // ---------- Markdown mínimo: parágrafos, listas, **b**, *i*, `code`, links, URLs e [VERIFY] ----------
  function inline(s) {
    let t = h(s);
    t = t.replace(/\[VERIFY[^\]]*\]/g, m => `<mark class="kb-verify">${m}</mark>`);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    t = t.replace(/(^|[^"'>])(https?:\/\/[^\s<]+[^\s<.,;)])/g, '$1<a href="$2" target="_blank" rel="noreferrer">$2</a>');
    return t;
  }

  function md(text) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let list = null, para = [];
    const closePara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
    const closeList = () => { if (list) { out.push(`<ul>${list.join('')}</ul>`); list = null; } };
    for (const raw of lines) {
      const line = raw.trimEnd();
      const li = line.match(/^\s*[-*]\s+(.*)$/);
      const h3 = line.match(/^###\s+(.*)$/);
      if (li) { closePara(); (list = list || []).push(`<li>${inline(li[1])}</li>`); }
      else if (h3) { closePara(); closeList(); out.push(`<h5>${inline(h3[1])}</h5>`); }
      else if (!line.trim()) { closePara(); closeList(); }
      else { closeList(); para.push(line.trim()); }
    }
    closePara(); closeList();
    return out.join('');
  }

  const verifyCount = text => (String(text || '').match(/\[VERIFY[^\]]*\]/g) || []).length;

  // ---------- painel da liga ----------
  function leaguePanel() {
    const L = data.ligas || {};
    const cur = L.atual;
    const f = cur?.ficha;
    const hist = [...(L.historico || [])].reverse();
    const stateText = s => data.estados[s] || s;
    return `<div class="kb-hero">
      <div class="kb-hero-main">
        <span class="eyebrow">MECÂNICA DA LIGA</span>
        ${cur ? `<h2>${h(cur.nome)} <small>${cur.versao ? h(cur.versao) + ' · ' : ''}desde ${h(cur.inicio)}</small></h2>` : '<h2>Nenhuma liga registrada</h2>'}
        ${f ? `<p class="kb-hero-mech"><button class="kb-link" data-open="${h(f.slug)}">${h(f.nome)}</button>
            <span class="kb-fill ${f.preenchidas ? '' : 'empty'}">${f.preenchidas}/${f.total_secoes} seções</span>
            ${f.verify ? `<span class="kb-vcount" title="marcas [VERIFY] na ficha">${f.verify} [VERIFY]</span>` : ''}
            ${f.fontes ? `<span class="muted">${f.fontes} fonte${f.fontes > 1 ? 's' : ''}</span>` : '<span class="kb-vcount">sem fonte</span>'}</p>
          <p class="muted kb-hero-note">${f.preenchidas ? 'Preenchida com as notas do patch e as fontes dos primeiros dias; tudo é hipótese até ser visto no jogo.' : 'A seção começa vazia a cada liga: preencher com as notas do patch e as fontes dos primeiros dias.'}</p>`
          : cur ? '<p class="muted">A ficha da mecânica desta liga ainda não existe.</p>' : '<p class="muted">Registre a liga em "Nova liga" quando as notas saírem.</p>'}
        <div class="kb-hero-actions"><button class="secondary" id="kbNewLeague">${leagueForm ? 'Fechar' : 'Nova liga…'}</button></div>
        ${leagueForm ? leagueFormHtml(cur) : ''}
      </div>
      <div class="kb-hero-hist">
        <h4>Histórico por liga</h4>
        ${hist.length ? `<table class="kb-hist"><thead><tr><th>Liga</th><th>Versão</th><th>Período</th><th>Mecânica</th><th>Destino</th></tr></thead><tbody>
          ${hist.map(x => `<tr><td>${h(x.nome)}</td><td>${h(x.versao || '—')}</td><td>${h(x.inicio)} → ${h(x.fim || '…')}</td>
            <td>${x.mecanica ? `<button class="kb-link" data-open="${h(x.mecanica)}">${h(mechName(x.mecanica))}</button>` : '—'}</td>
            <td><span class="kb-state ${h(x.destino || 'pendente')}">${h(stateText(x.destino || 'pendente'))}</span></td></tr>`).join('')}
        </tbody></table>` : '<p class="muted">Nenhuma liga encerrada ainda.</p>'}
        <p class="muted kb-hist-note">Ao mudar de liga, a mecânica anterior fica aqui e a ficha dela continua: a maioria vira conteúdo permanente.</p>
      </div></div>`;
  }

  function leagueFormHtml(cur) {
    return `<form id="kbLeagueForm" class="kb-league-form">
      <label>Liga nova<input name="nome" required placeholder="nome da liga"></label>
      <label>Versão<input name="versao" placeholder="1.1.0"></label>
      <label>Início<input name="inicio" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
      <label>Mecânica (nome da ficha)<input name="mecanica_nome" placeholder="nome da mecânica nova"></label>
      <label>Id das notas<input name="notas" placeholder="c683"></label>
      ${cur ? `<label>Destino de "${h(mechName(cur.mecanica))}"<select name="destino_anterior"><option value="pendente">pendente: a confirmar [VERIFY]</option><option value="permanente">virou conteúdo permanente</option><option value="removida">saiu do jogo</option></select></label>` : ''}
      <div class="kb-form-actions"><button class="primary" type="submit">Abrir a liga</button><span class="muted">Fecha a liga atual no histórico e cria a ficha vazia da mecânica nova.</span></div>
    </form>`;
  }

  const mechName = slug => data.mecanicas.find(m => m.slug === slug)?.nome || slug;

  // ---------- lista ----------
  function matches(m) {
    if (!query) return true;
    return [m.nome, m.resumo, m.farm_nome, m.liga_origem, m.grupo].join(' ').toLowerCase().includes(query);
  }

  function listHtml() {
    const groups = Object.entries(data.grupos);
    const rows = data.mecanicas.filter(matches);
    const cur = data.ligas?.atual?.mecanica;
    const item = m => `<button class="kb-item${sheet?.slug === m.slug ? ' active' : ''}${m.slug === cur ? ' league' : ''}" data-open="${h(m.slug)}">
      <span class="kb-item-name">${h(m.nome)}${m.slug === cur ? ' <i class="kb-tag">liga</i>' : ''}${m.estado === 'removida' ? ' <i class="kb-tag off">saiu</i>' : ''}</span>
      <span class="kb-item-meta"><span class="kb-fill ${m.preenchidas ? '' : 'empty'}">${m.preenchidas}/${m.total_secoes}</span>${m.verify ? `<span class="kb-vcount">${m.verify}</span>` : ''}${m.tem_nota ? '<span class="kb-note-dot" title="tem observações suas">●</span>' : ''}</span></button>`;
    const sections = groups.map(([g, title]) => {
      const ms = rows.filter(m => m.grupo === g);
      return ms.length ? `<h4 class="kb-group">${h(title)}</h4>${ms.map(item).join('')}` : '';
    }).join('');
    const missing = (data.farm_sem_ficha || []).filter(m => !query || m.nome.toLowerCase().includes(query));
    const missingHtml = missing.length ? `<h4 class="kb-group">Na Farm, sem ficha</h4>${missing.map(m =>
      `<button class="kb-item ghost" data-create="${h(m.id)}" title="${h(m.resumo)}"><span class="kb-item-name">${h(m.nome)}</span><span class="kb-item-meta">+ criar ficha</span></button>`).join('')}` : '';
    return (sections || missingHtml) ? sections + missingHtml + `<button class="kb-item ghost" data-create-free="1"><span class="kb-item-name">Nova ficha sem registro na Farm…</span></button>`
      : '<div class="empty-results">Nenhuma mecânica com esse filtro.</div>';
  }

  // ---------- ficha ----------
  function farmBlock(f) {
    if (!f) return '';
    const masters = (f.mestres || []).map(p => `<li><b>${h(p.nome)}</b> <small class="muted">${h(p.mestre)} · fileira ${h(p.fileira)}</small></li>`).join('');
    return `<section class="kb-farm">
      <div class="kb-farm-head"><span class="eyebrow">REGISTRO DA FARM</span><b>${h(f.nome)}</b><button class="text-button" data-farm="${h(f.id)}">Abrir na Farm →</button></div>
      <div class="kb-farm-grid">
        <div><h5>Entrada</h5><p>${h(f.entrada)}</p><h5>Saídas</h5><p>${h(f.saidas)}</p>${f.exchange?.length ? `<p class="muted">Exchange do poe.ninja: ${f.exchange.map(h).join(', ')}</p>` : ''}</div>
        <div><h5>Alavancas</h5><ul>${(f.alavancas || []).map(a => `<li>${h(a)}</li>`).join('')}</ul><h5>O que contar na sessão</h5><ul>${(f.contar || []).map(a => `<li>${h(a)}</li>`).join('')}</ul></div>
        <div><h5>Passivas de Atlas Master que citam a mecânica</h5>${masters ? `<ul>${masters}</ul>` : '<p class="muted">nenhuma (vínculo por palavra do stat: pista, não prova)</p>'}</div>
      </div>
      ${f.verificar ? `<p class="kb-farm-verify">${inline(f.verificar)}</p>` : ''}</section>`;
  }

  function sectionHtml(def) {
    const text = sheet.secoes[def.chave] || '';
    const isEdit = editing.has(def.chave);
    const n = verifyCount(text);
    const body = isEdit
      ? `<textarea class="kb-ta" data-sec="${h(def.chave)}" rows="${Math.max(6, text.split('\n').length + 2)}" placeholder="${h(def.dica)}">${h(text)}</textarea>
         <div class="kb-sec-actions"><button class="primary" data-save-sec="${h(def.chave)}">Salvar seção</button><button class="secondary" data-cancel-sec="${h(def.chave)}">Cancelar</button><span class="muted">Markdown simples: listas com "- ", **negrito**, links; marque [VERIFY] o que não foi confirmado no jogo.</span></div>`
      : (text.trim() ? (def.chave === 'fontes' ? fontesHtml() : `<div class="kb-md">${md(text)}</div>`)
        : `<p class="kb-empty">${h(def.dica)}</p>`);
    return `<section class="kb-sec${isEdit ? ' editing' : ''}${text.trim() ? '' : ' blank'}" data-sec-block="${h(def.chave)}">
      <div class="kb-sec-head"><h4>${h(def.titulo)}</h4>${n ? `<span class="kb-vcount" title="marcas [VERIFY]">${n} [VERIFY]</span>` : ''}${isEdit ? '' : `<button class="text-button" data-edit-sec="${h(def.chave)}">${text.trim() ? 'Editar' : 'Escrever'}</button>`}</div>
      ${body}</section>`;
  }

  function fontesHtml() {
    const rows = sheet.fontes || [];
    if (!rows.length) return `<div class="kb-md">${md(sheet.secoes.fontes)}</div>`;
    return `<ul class="kb-fontes">${rows.map(f => `<li class="${f.confirmado ? 'ok' : f.hipotese ? 'hyp' : ''}">
      <span class="kb-fonte-date">${h(f.data || '—')}</span><span class="kb-fonte-text">${inline(f.texto.replace(f.data || '§§', '').replace(/^\s*·\s*/, ''))}</span>
      <span class="kb-fonte-state">${f.confirmado ? 'confirmado' : f.hipotese ? 'hipótese' : ''}</span></li>`).join('')}</ul>`;
  }

  function metaHtml() {
    const m = sheet.meta;
    const stateText = data.estados[m.estado] || m.estado || 'permanente';
    if (!editMeta) {
      return `<div class="kb-meta">
        <span class="kb-state ${h(m.estado || 'permanente')}">${h(stateText)}</span>
        <span class="kb-chip">${h(data.grupos[m.grupo] || m.grupo || '')}</span>
        ${m.liga_origem ? `<span class="kb-chip">nasceu em ${h(m.liga_origem)}</span>` : ''}
        ${m.farm ? `<span class="kb-chip">Farm: ${h(sheet.farm?.nome || m.farm)}</span>` : '<span class="kb-chip off">sem registro na Farm</span>'}
        ${m.atualizado ? `<span class="muted">atualizada em ${h(m.atualizado)}</span>` : ''}
        <button class="text-button" data-edit-meta="1">Editar cabeçalho</button></div>`;
    }
    const farmOpts = ['<option value="">— nenhuma —</option>', ...(data.farm_opcoes || []).map(o => `<option value="${h(o.id)}" ${o.id === m.farm ? 'selected' : ''}>${h(o.nome)}</option>`)].join('');
    return `<form id="kbMetaForm" class="kb-meta-form">
      <label>Nome<input name="nome" value="${h(m.nome || '')}" required></label>
      <label>Grupo<select name="grupo">${Object.entries(data.grupos).map(([k, v]) => `<option value="${k}" ${k === m.grupo ? 'selected' : ''}>${h(v)}</option>`).join('')}</select></label>
      <label>Estado<select name="estado">${Object.entries(data.estados).map(([k, v]) => `<option value="${k}" ${k === (m.estado || 'permanente') ? 'selected' : ''}>${h(v)}</option>`).join('')}</select></label>
      <label>Liga de origem<input name="liga_origem" value="${h(m.liga_origem || '')}" placeholder="opcional"></label>
      <label>Registro da Farm<select name="farm">${farmOpts}</select></label>
      <label class="kb-wide">Resumo (uma linha)<input name="resumo" value="${h(m.resumo || '')}" placeholder="opcional"></label>
      <div class="kb-form-actions kb-wide"><button class="primary" type="submit">Salvar cabeçalho</button><button class="secondary" type="button" data-cancel-meta="1">Cancelar</button></div>
    </form>`;
  }

  function noteHtml() {
    const t = sheet.nota || '';
    if (editNote) {
      return `<textarea class="kb-ta" id="kbNoteTa" rows="${Math.max(5, t.split('\n').length + 2)}" placeholder="Suas observações, estratégias e números: ficam em private/mecanicas/${h(sheet.slug)}.md, fora do git.">${h(t)}</textarea>
        <div class="kb-sec-actions"><button class="primary" id="kbNoteSave">Salvar observações</button><button class="secondary" id="kbNoteCancel">Cancelar</button></div>`;
    }
    return t.trim() ? `<div class="kb-md">${md(t)}</div>` : '<p class="kb-empty">Nada escrito ainda. O que você observou no jogo, a sua estratégia, os seus números.</p>';
  }

  function sheetHtml() {
    const s = sheet;
    const league = s.liga_atual ? `<span class="kb-tag big">mecânica da liga ${h(s.liga_atual.nome)}</span>` : '';
    const past = (s.ligas || []).map(l => `<span class="kb-chip">liga ${h(l.nome)} (${h(l.versao || '?')}): ${h(data.estados[l.destino] || l.destino || '')}</span>`).join('');
    return `<div class="kb-sheet-head"><div><h2>${h(s.meta.nome)} ${league}</h2>${s.meta.resumo ? `<p class="kb-resumo">${inline(s.meta.resumo)}</p>` : ''}${past ? `<div class="kb-past">${past}</div>` : ''}</div>
        <div class="kb-sheet-side"><span class="kb-vcount big" title="marcas [VERIFY] em toda a ficha">${s.verify} [VERIFY]</span><small class="muted">${h(s.arquivo)}</small></div></div>
      ${metaHtml()}
      ${farmBlock(s.farm)}
      <div class="kb-secs">${s.secoes_def.map(sectionHtml).join('')}</div>
      ${(s.extras || []).map(x => `<section class="kb-sec"><div class="kb-sec-head"><h4>${h(x.titulo)}</h4><span class="muted">seção extra do arquivo</span></div><div class="kb-md">${md(x.texto)}</div></section>`).join('')}
      <section class="kb-sec kb-private"><div class="kb-sec-head"><h4>Observações suas</h4><span class="kb-chip off">privado · private/mecanicas/</span>${editNote ? '' : '<button class="text-button" id="kbNoteEdit">Editar</button>'}</div>${noteHtml()}</section>`;
  }

  function render() {
    el('kbLeague').innerHTML = leaguePanel();
    el('kbList').innerHTML = listHtml();
    el('kbSheet').innerHTML = sheet ? sheetHtml() : '<div class="empty-results">Escolha uma mecânica na lista.</div>';
  }

  // ---------- ações ----------
  async function load(force) {
    if (data && !force) return data;
    data = await api('lista');
    data.farm_opcoes = [...new Set([...data.mecanicas.filter(m => m.farm).map(m => ({id: m.farm, nome: m.farm_nome})),
      ...data.farm_sem_ficha.map(m => ({id: m.id, nome: m.nome}))].map(o => JSON.stringify(o)))].map(s => JSON.parse(s)).sort((a, b) => a.nome.localeCompare(b.nome));
    return data;
  }

  async function open(slug) {
    try {
      sheet = await api('ficha', {slug});
      editing = new Set(); editMeta = false; editNote = false;
      try { localStorage.setItem('kbSlug', slug); } catch (e) { /* sem storage */ }
      render();
      el('kbSheet').scrollIntoView({block: 'start', behavior: 'smooth'});
    } catch (e) { toast(e.message, true); }
  }

  async function saveSection(key) {
    const ta = el('kbSheet').querySelector(`textarea[data-sec="${key}"]`);
    try {
      sheet = await api('salvar', {slug: sheet.slug, secoes: {[key]: ta.value}});
      editing.delete(key);
      await load(true); render();
      toast(`Seção "${sheet.secoes_def.find(d => d.chave === key)?.titulo}" salva em ${sheet.arquivo}.`);
    } catch (e) { toast(e.message, true); }
  }

  async function saveMeta(form) {
    const f = new FormData(form);
    const meta = {};
    ['nome', 'grupo', 'estado', 'liga_origem', 'farm', 'resumo'].forEach(k => { meta[k] = String(f.get(k) || '').trim(); });
    try {
      sheet = await api('salvar', {slug: sheet.slug, meta});
      editMeta = false;
      await load(true); render(); toast('Cabeçalho salvo.');
    } catch (e) { toast(e.message, true); }
  }

  async function saveNote() {
    try {
      const r = await api('nota_salvar', {slug: sheet.slug, texto: el('kbNoteTa').value});
      sheet.nota = r.nota; editNote = false;
      await load(true); render(); toast(r.nota ? `Observações salvas em ${r.arquivo} (fora do git).` : 'Observações apagadas.');
    } catch (e) { toast(e.message, true); }
  }

  async function create(params) {
    try {
      const f = await api('criar', params);
      await load(true);
      await open(f.slug);
      toast(`Ficha criada: ${f.arquivo}. Preencha as seções e marque [VERIFY] o que falta confirmar.`);
    } catch (e) { toast(e.message, true); }
  }

  async function newLeague(form) {
    const f = new FormData(form);
    const p = {};
    ['nome', 'versao', 'inicio', 'mecanica_nome', 'notas', 'destino_anterior'].forEach(k => { const v = String(f.get(k) || '').trim(); if (v) p[k] = v; });
    if (!confirm(`Abrir a liga "${p.nome}"? A liga atual vai para o histórico e a ficha da mecânica nova começa vazia.`)) return;
    try {
      data = await api('nova_liga', p);
      await load(true); leagueForm = false; render();
      toast(`Liga ${p.nome} aberta. Preencha a ficha da mecânica com as notas do patch.`);
      if (data.ligas?.atual?.mecanica) open(data.ligas.atual.mecanica);
    } catch (e) { toast(e.message, true); }
  }

  function openFarm(id) {
    if (typeof window.setAppMode !== 'function' || typeof window.farmSetTab !== 'function') return;
    window.setAppMode('farm'); window.farmSetTab('mecanicas');
    document.dispatchEvent(new CustomEvent('farm:mech', {detail: id}));
  }

  async function show() {
    if (typeof window.setAppMode === 'function') window.setAppMode('conhecimento');
    try { await load(true); } catch (e) { el('kbList').innerHTML = `<p class="data-error">${h(e.message)}</p>`; return; }
    render();
    let slug = null;
    try { slug = localStorage.getItem('kbSlug'); } catch (e) { /* padrão */ }
    if (!sheet) open(slug && data.mecanicas.some(m => m.slug === slug) ? slug : (data.ligas?.atual?.mecanica || data.mecanicas[0]?.slug));
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!el('conhecimentoWorkspace')) return;
    el('openConhecimento')?.addEventListener('click', show);
    el('kbBack').addEventListener('click', () => window.setAppMode('finder'));
    el('kbSearch').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); el('kbList').innerHTML = listHtml(); });
    const ws = el('conhecimentoWorkspace');
    ws.addEventListener('click', e => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.open) return open(t.dataset.open);
      if (t.dataset.create) return create({farm: t.dataset.create});
      if (t.dataset.createFree) { const nome = prompt('Nome da mecânica nova:'); if (nome) create({nome}); return; }
      if (t.dataset.farm) return openFarm(t.dataset.farm);
      if (t.dataset.editSec) { editing.add(t.dataset.editSec); render(); el('kbSheet').querySelector(`textarea[data-sec="${t.dataset.editSec}"]`)?.focus(); return; }
      if (t.dataset.cancelSec) { editing.delete(t.dataset.cancelSec); render(); return; }
      if (t.dataset.saveSec) return saveSection(t.dataset.saveSec);
      if (t.dataset.editMeta) { editMeta = true; render(); return; }
      if (t.dataset.cancelMeta) { editMeta = false; render(); return; }
      if (t.id === 'kbNoteEdit') { editNote = true; render(); el('kbNoteTa')?.focus(); return; }
      if (t.id === 'kbNoteCancel') { editNote = false; render(); return; }
      if (t.id === 'kbNoteSave') return saveNote();
      if (t.id === 'kbNewLeague') { leagueForm = !leagueForm; el('kbLeague').innerHTML = leaguePanel(); }
    });
    ws.addEventListener('submit', e => {
      if (e.target.id === 'kbMetaForm') { e.preventDefault(); saveMeta(e.target); }
      if (e.target.id === 'kbLeagueForm') { e.preventDefault(); newLeague(e.target); }
    });
    ws.addEventListener('keydown', e => {
      // Ctrl+Enter salva a seção em edição.
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('textarea[data-sec]')) { e.preventDefault(); saveSection(e.target.dataset.sec); }
    });
  });
})();
