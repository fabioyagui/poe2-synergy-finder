// Farm (PoE 2): abas Mecânicas e Estratégias. Mecânicas de farm com ícones e textos do próprio cliente do jogo
// (mestres do atlas Doryani, Hilda e Jado, subárvores por mecânica), preços de saída das ligas no cache e o que contar
// numa sessão. Estratégia = mecânicas + mestre e passivas (uma por fileira) + subárvores + tábuas + build, salva em
// private/farm/estrategias.json. Dados por POST /api/farm/<ação> (src/farm/service.py, src/farm/mecanicas.py).
(() => {
  const el = id => document.getElementById(id);
  const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const num = (v, d = 2) => v === null || v === undefined || v === '' ? '—'
    : typeof v === 'number' ? v.toLocaleString('pt-BR', {maximumFractionDigits: d}) : String(v);
  const art = key => key ? `/game-art/${encodeURIComponent(key)}.png` : '';
  const img = (key, cls, alt = '') => key ? `<img class="${cls}" src="${art(key)}" alt="${h(alt)}" loading="lazy">` : `<span class="${cls} fm-noart" aria-hidden="true"></span>`;

  let data = null;                  // catálogo (mecanicas)
  let group = 'todas', query = '', openMech = null, viewMaster = null;
  const pick = {mecanicas: new Set(), mestre: null, passivas: {}, subarvores: {}};  // passivas: {fileira: id}

  async function farm(action, params = {}) {
    const r = await fetch('/api/farm/' + action, {method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Local-App': 'poe2-explorer'}, body: JSON.stringify(params)});
    const j = await r.json().catch(() => ({error: `HTTP ${r.status}`}));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    return j;
  }

  const mech = id => data.mecanicas.find(m => m.id === id);
  const master = id => data.mestres.find(m => m.id === id);
  const passive = id => data.mestres.flatMap(m => m.passivas).find(p => p.id === id);

  // ---------- mestres (destaque da página) ----------
  function mastersHero() {
    if (!data.mestres.length) return '<p class="data-error">Os Atlas Masters não vieram do cliente do jogo.</p>';
    viewMaster = viewMaster || data.mestres[0].id;
    const m = master(viewMaster);
    const rule = data.regra_mestres || {};
    return `<div class="fm-hero">
      <div class="fm-hero-head"><span class="eyebrow">ATLAS MASTERS</span>
        <h2>${h(m.titulo)}</h2>
        <p class="muted">${h(m.libera || '')}</p>
        <p class="fm-rule">${num(rule.pontos, 0)} passivas ativas por Atlas Master, ${rule.uma_por_fileira ? 'uma por fileira' : 'em qualquer fileira'} · <span class="fm-verify">${h(rule.verificar || '')}</span></p></div>
      <div class="fm-portraits" role="tablist">${data.mestres.map(x => `<button role="tab" aria-selected="${x.id === viewMaster}" class="fm-portrait${x.id === viewMaster ? ' active' : ''}" data-master="${h(x.id)}">
        ${img(x.retrato_arte, 'fm-portrait-img', x.id)}<span>${h(x.id)}</span></button>`).join('')}</div>
      <div class="fm-rows fm-rows-view">${rows(m, false)}</div></div>`;
  }

  function rows(m, selectable) {
    const byRow = {};
    m.passivas.forEach(p => (byRow[p.fileira] = byRow[p.fileira] || []).push(p));
    const hot = new Set([...pick.mecanicas]);
    return Object.keys(byRow).sort().map(r => `<div class="fm-row"><span class="fm-row-label">Fileira ${h(r)}</span>
      <div class="fm-row-cells">${byRow[r].map(p => {
        const chosen = selectable && pick.passivas[r] === p.id;
        const related = selectable && p.mecanicas.some(x => hot.has(x));
        const tag = selectable ? 'button type="button"' : 'div';
        return `<${tag} class="fm-passive${chosen ? ' chosen' : ''}${related ? ' related' : ''}" ${selectable ? `data-pick="${h(p.id)}" data-row="${h(r)}" aria-pressed="${chosen}"` : ''}>
          ${img(chosen ? p.icone_ativo_arte : p.icone_arte, 'fm-passive-img', p.nome)}
          <span class="fm-passive-body"><b>${h(p.nome)}</b>
          ${p.texto.map(t => `<span class="fm-passive-line">${h(t)}</span>`).join('')}
          ${p.mecanicas.length ? `<span class="fm-mini-chips">${p.mecanicas.map(x => `<i>${h(mech(x)?.nome || x)}</i>`).join('')}</span>` : ''}</span>
        </${selectable ? 'button' : 'div'}>`;
      }).join('')}</div></div>`).join('');
  }

  // ---------- mecânicas ----------
  function groupsBar() {
    const groups = [['todas', 'Todas'], ...Object.entries(data.grupos)];
    return groups.map(([k, v]) => `<button class="${k === group ? 'active' : ''}" data-group="${h(k)}">${h(v)}</button>`).join('');
  }

  function matches(m) {
    if (group !== 'todas' && m.grupo !== group) return false;
    if (!query) return true;
    const hay = [m.nome, m.resumo, m.saidas, m.entrada, ...(m.alavancas || []), ...(m.exchange || []),
      ...m.mestres.map(p => p.nome)].join(' ').toLowerCase();
    return hay.includes(query);
  }

  function mechCard(m) {
    const open = openMech === m.id;
    const masters = [...new Set(m.mestres.map(p => p.mestre))];
    return `<article class="fm-mech${open ? ' open' : ''}" data-mech-card="${h(m.id)}">
      <button class="fm-mech-head" data-mech="${h(m.id)}" aria-expanded="${open}">
        ${img(m.icone_arte, 'fm-mech-icon', m.nome)}
        <span class="fm-mech-title"><b>${h(m.nome)}</b><small>${h(data.grupos[m.grupo] || '')}</small></span>
        <span class="fm-mech-badges">${m.subarvore ? '<i class="fm-badge tree">subtree</i>' : ''}${masters.map(x => `<i class="fm-badge">${h(x)}</i>`).join('')}${m.exchange.length ? '<i class="fm-badge price">preço</i>' : ''}</span>
      </button>
      <p class="fm-mech-summary">${h(m.resumo)}</p>
      ${open ? mechDetail(m) : ''}
    </article>`;
  }

  function mechDetail(m) {
    const prices = (m.precos || []).map(p => `<div class="fm-price"><div class="fm-price-head"><b>${h(p.liga)}</b><span class="muted">${num(p.itens, 0)} saídas · metade no dia ${num(p.dia_metade_mediana, 1)} (mediana)</span></div>
      ${p.top.length ? `<table class="farm-table"><thead><tr><th>Saída</th><th>Pico (div)</th><th>Dia</th><th>Caiu à metade</th><th>Patamar</th></tr></thead><tbody>
      ${p.top.map(r => `<tr><td>${h(r.item)}</td><td>${num(r.pico_div, 3)}</td><td>${num(r.dia_pico, 0)}</td><td>${r.dia_metade === null ? 'não caiu' : 'dia ' + num(r.dia_metade, 0)}</td><td>${num(r.patamar_div, 3)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">Sem saída com preço.</p>'}</div>`).join('');
    const masters = m.mestres.length ? m.mestres.map(p => {
      const pp = passive(p.id);
      return `<div class="fm-link">${img(pp?.icone_arte, 'fm-link-img', p.nome)}<span><b>${h(p.nome)}</b> <small class="muted">${h(p.mestre)} · fileira ${h(p.fileira)}</small><br><small>${h((pp?.texto || []).join(' · '))}</small></span></div>`;
    }).join('') : '<p class="muted">Nenhuma passiva de Atlas Master cita esta mecânica.</p>';
    return `<div class="fm-detail">
      <div class="fm-detail-grid">
        <section><h4>Entrada</h4><p>${h(m.entrada)}</p><h4>Saídas</h4><p>${h(m.saidas)}</p>
          ${m.exchange.length ? `<p class="muted">Exchange do poe.ninja: ${m.exchange.map(h).join(', ')}</p>` : '<p class="muted">Sem tipo próprio no exchange: preço à mão.</p>'}
          <h4>Alavancas</h4><ul>${m.alavancas.map(a => `<li>${h(a)}</li>`).join('')}</ul></section>
        <section><h4>O que contar na sessão</h4><ul class="fm-measure">${m.medir.map(a => `<li>${h(a)}</li>`).join('')}</ul>
          <h4>Passivas dos Atlas Masters que citam a mecânica</h4>${masters}</section>
      </div>
      ${m.verificar ? `<p class="inspector-notice">${h(m.verificar)}</p>` : ''}
      ${prices ? `<h4>Saídas mais caras no começo das ligas passadas</h4><p class="explanation">Preço de saída no exchange, não lucro por hora. Pico dos dias 0–6 e o dia em que caiu à metade.</p><div class="fm-prices">${prices}</div>` : ''}
      <div class="fm-actions"><button class="primary" data-start="${h(m.id)}">Montar estratégia com ${h(m.nome)}</button></div>
    </div>`;
  }

  function renderMechs() {
    el('fmMasters').innerHTML = mastersHero();
    el('fmGroups').innerHTML = groupsBar();
    const list = data.mecanicas.filter(matches);
    el('fmMechs').innerHTML = list.length ? Object.keys(data.grupos).map(g => {
      const ms = list.filter(m => m.grupo === g);
      return ms.length ? `<h3 class="fm-group-title">${h(data.grupos[g])}</h3><div class="fm-mech-grid">${ms.map(mechCard).join('')}</div>` : '';
    }).join('') : '<div class="empty-results">Nenhuma mecânica com esse filtro.</div>';
    el('fmSource').textContent = `Ícones, mestres, passivas e textos: cliente do PoE 2 instalado (versão ${data.versao_jogo}). Arte © Grinding Gear Games, guardada só no cache local. Vínculo passiva → mecânica por palavra do stat: pista, não prova.`;
  }

  // ---------- montar estratégia ----------
  function renderBuilder() {
    el('fmState').innerHTML = data.estados.map(s => `<option value="${h(s)}">${h(s)}</option>`).join('');
    renderPicks();
  }

  function renderPicks() {
    el('fmPickMechs').innerHTML = data.mecanicas.map(m => `<button type="button" class="fm-chip${pick.mecanicas.has(m.id) ? ' on' : ''}" data-chip="${h(m.id)}" aria-pressed="${pick.mecanicas.has(m.id)}">
      ${img(m.icone_arte, 'fm-chip-img')}${h(m.nome)}</button>`).join('');
    const rule = data.regra_mestres || {};
    el('fmRule').textContent = `${rule.pontos} passivas, ${rule.uma_por_fileira ? 'uma por fileira' : 'quaisquer'}; dourado = cita uma mecânica escolhida`;
    el('fmPickMaster').innerHTML = [['', 'Nenhum'], ...data.mestres.map(m => [m.id, m.titulo])].map(([id, t]) => {
      const m = id && master(id);
      return `<button type="button" role="tab" aria-selected="${(pick.mestre || '') === id}" class="${(pick.mestre || '') === id ? 'active' : ''}" data-pick-master="${h(id)}">${m ? img(m.retrato_arte, 'fm-tab-img') : ''}${h(t)}</button>`;
    }).join('');
    el('fmPickPassives').innerHTML = pick.mestre ? rows(master(pick.mestre), true) : '<p class="muted">Sem Atlas Master: a estratégia não depende dessas passivas.</p>';
    const subs = [...pick.mecanicas].map(mech).filter(m => m?.subarvore);
    el('fmSubtreesWrap').hidden = !subs.length;
    // Sem style inline (a CSP do Finder só aceita folha de estilo): o fundo da subárvore é uma <img>.
    el('fmSubtrees').innerHTML = subs.map(m => `<label class="fm-subtree">${img(m.fundo_arte, 'fm-subtree-bg')}
      <span>${img(m.icone_arte, 'fm-chip-img')}${h(m.subarvore)}</span>
      <input data-sub="${h(m.subarvore)}" value="${h(pick.subarvores[m.subarvore] || '')}" placeholder="nós escolhidos e pontos"></label>`).join('');
    const measure = [...new Set([...(data.medir_base || []), ...[...pick.mecanicas].flatMap(id => mech(id)?.medir || [])])];
    el('fmMeasure').innerHTML = measure.map(x => `<li>${h(x)}</li>`).join('');
  }

  function collect() {
    const f = new FormData(el('fmForm'));
    const st = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v));
    st.mecanicas = [...pick.mecanicas];
    if (pick.mestre) { st.mestre = pick.mestre; st.passivas = Object.values(pick.passivas); }
    const subs = Object.fromEntries(Object.entries(pick.subarvores).filter(([, v]) => v));
    if (Object.keys(subs).length) st.subarvores = subs;
    return st;
  }

  function resetForm() {
    el('fmForm').reset();
    el('fmForm').elements.id.value = '';
    pick.mecanicas.clear(); pick.mestre = null; pick.passivas = {}; pick.subarvores = {};
    el('fmFormTitle').textContent = 'Nova estratégia';
    el('fmFormResult').innerHTML = '';
    renderPicks();
  }

  function edit(st) {
    resetForm();
    const f = el('fmForm').elements;
    ['id', 'nome', 'estado', 'tabuas', 'waystone', 'build', 'entrada', 'notas'].forEach(k => { if (f[k] && st[k]) f[k].value = st[k]; });
    (st.mecanicas || []).forEach(m => pick.mecanicas.add(m));
    pick.mestre = st.mestre || null;
    (st.passivas || []).forEach(id => { const p = passive(id); if (p) pick.passivas[p.fileira] = id; });
    pick.subarvores = {...(st.subarvores || {})};
    el('fmFormTitle').textContent = `Editando: ${st.nome}`;
    renderPicks();
    el('fmForm').scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  let strategies = [];
  async function renderList() {
    el('fmList').innerHTML = '<p class="muted farm-wait">Lendo…</p>';
    try {
      strategies = (await farm('estrategias')).estrategias || [];
    } catch (e) { el('fmList').innerHTML = `<p class="data-error">${h(e.message)}</p>`; return; }
    if (!strategies.length) { el('fmList').innerHTML = '<div class="empty-results">Nenhuma estratégia ainda.</div>'; return; }
    el('fmList').innerHTML = `<div class="fm-strats">${strategies.map((s, i) => {
      const ms = (s.mecanicas || []).map(mech).filter(Boolean);
      const ps = (s.passivas || []).map(passive).filter(Boolean);
      const profit = Object.entries(s.lucro_h || {}).map(([u, v]) => `${num(v)} ${h(u)}/h`).join(' · ');
      return `<article class="fm-strat ${s.origem}">
        <div class="fm-strat-head"><div class="fm-strat-icons">${ms.map(m => img(m.icone_arte, 'fm-chip-img', m.nome)).join('')}</div>
          <div><b>${h(s.nome)}</b><small class="muted">${s.origem === 'levantamento' ? 'levantamento (estrategias.md)' : 'montada · ' + h(s.atualizada || '')}</small></div>
          <span class="fm-state" data-state="${h(String(s.estado || '').split(/[ ,]/)[0])}">${h(s.estado || 'ideia')}</span></div>
        <p class="fm-strat-line">${ms.map(m => h(m.nome)).join(' + ') || '<span class="muted">sem mecânica ligada</span>'}${s.build ? ` · build: ${h(s.build)}` : ''}</p>
        ${s.mestre ? `<div class="fm-strat-passives"><small class="muted">${h(master(s.mestre)?.titulo || s.mestre)}</small>${ps.map(p => `<span title="${h(p.texto.join(' · '))}">${img(p.icone_ativo_arte, 'fm-link-img', p.nome)}${h(p.nome)}</span>`).join('')}</div>` : ''}
        ${s.subarvores ? `<p class="fm-strat-line muted">${Object.entries(s.subarvores).map(([k, v]) => `${h(k)}: ${h(v)}`).join(' · ')}</p>` : ''}
        <div class="fm-strat-foot"><span>${num(s.sessoes, 0)} sessão(ões)${profit ? ' · mediana ' + profit : ' · sem lucro medido'}</span>
          <span class="fm-strat-btns"><button class="text-button" data-session="${i}">Registrar sessão</button>
          ${s.origem === 'montada' ? `<button class="text-button" data-edit="${i}">Editar</button><button class="text-button" data-del="${i}">Apagar</button>` : `<button class="text-button" data-copy="${i}">Montar a partir desta</button>`}</span></div>
      </article>`;
    }).join('')}</div>`;
  }

  async function save(ev) {
    ev.preventDefault();
    const btn = el('fmSave'); btn.disabled = true;
    try {
      const o = await farm('estrategia_salvar', {estrategia: collect()});
      el('fmFormResult').innerHTML = `<p class="farm-ok">Salva: ${h(o.salva.nome)} (${h(o.salva.estado)}). Registre sessões com esse nome para medir o lucro/h.</p>`;
      el('fmForm').elements.id.value = o.salva.id;
      el('fmFormTitle').textContent = `Editando: ${o.salva.nome}`;
      renderList();
    } catch (e) { el('fmFormResult').innerHTML = `<p class="data-error">${h(e.message)}</p>`; }
    finally { btn.disabled = false; }
  }

  function startSession(st) {
    const f = el('farmSessionForm');
    if (!f || !window.farmSetTab) return;
    f.elements.estrategia.value = st.nome;
    if (st.build && !f.elements.build.value) f.elements.build.value = st.build;
    const ms = (st.mecanicas || []).map(mech).filter(Boolean).map(m => m.nome).join(' + ');
    if (ms && !f.elements.notas.value) f.elements.notas.value = ms;
    window.farmSetTab('sessoes');
    f.scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  // ---------- carga e eventos ----------
  let loading = null;
  async function load() {
    if (data) return data;
    loading = loading || farm('mecanicas').then(d => { data = d; return d; });
    try { return await loading; } catch (e) { loading = null; throw e; }
  }

  async function show(tab) {
    if (tab !== 'mecanicas' && tab !== 'estrategias') return;
    try { await load(); } catch (e) {
      el('fmMechs').innerHTML = `<p class="data-error">${h(e.message)}</p>`;
      el('fmList').innerHTML = `<p class="data-error">${h(e.message)}</p>`;
      return;
    }
    if (tab === 'mecanicas') renderMechs();
    else { if (!el('fmState').options.length) renderBuilder(); renderList(); }
  }

  document.addEventListener('farm:tab', e => show(e.detail));
  // A página Mecânicas (conhecimento.js) abre o registro de uma mecânica aqui: `farm:mech` com o id do catálogo.
  document.addEventListener('farm:mech', async e => {
    openMech = e.detail || null;
    try { await load(); renderMechs(); } catch (err) { el('fmMechs').innerHTML = `<p class="data-error">${h(err.message)}</p>`; }
    document.querySelector(`[data-mech-card="${openMech}"]`)?.scrollIntoView({block: 'start', behavior: 'smooth'});
  });
  document.addEventListener('DOMContentLoaded', () => {
    if (!el('fmMechs')) return;
    el('fmMasters').addEventListener('click', e => {
      const b = e.target.closest('[data-master]');
      if (b) { viewMaster = b.dataset.master; el('fmMasters').innerHTML = mastersHero(); }
    });
    el('fmGroups').addEventListener('click', e => {
      const b = e.target.closest('[data-group]');
      if (b) { group = b.dataset.group; renderMechs(); }
    });
    el('fmSearch').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); if (data) renderMechs(); });
    el('fmMechs').addEventListener('click', e => {
      const start = e.target.closest('[data-start]');
      if (start) {
        resetForm(); pick.mecanicas.add(start.dataset.start);
        window.farmSetTab?.('estrategias'); renderPicks(); return;
      }
      const b = e.target.closest('[data-mech]');
      if (b) {
        openMech = openMech === b.dataset.mech ? null : b.dataset.mech;
        renderMechs();
        document.querySelector(`[data-mech-card="${CSS.escape(b.dataset.mech)}"]`)?.scrollIntoView({block: 'nearest'});
      }
    });
    el('fmPickMechs').addEventListener('click', e => {
      const b = e.target.closest('[data-chip]'); if (!b) return;
      const id = b.dataset.chip;
      pick.mecanicas.has(id) ? pick.mecanicas.delete(id) : pick.mecanicas.add(id);
      renderPicks();
    });
    el('fmPickMaster').addEventListener('click', e => {
      const b = e.target.closest('[data-pick-master]'); if (!b) return;
      const id = b.dataset.pickMaster || null;
      if (id !== pick.mestre) pick.passivas = {};
      pick.mestre = id; renderPicks();
    });
    el('fmPickPassives').addEventListener('click', e => {
      const b = e.target.closest('[data-pick]'); if (!b) return;
      const r = b.dataset.row;
      pick.passivas[r] === b.dataset.pick ? delete pick.passivas[r] : (pick.passivas[r] = b.dataset.pick);
      renderPicks();
    });
    el('fmSubtrees').addEventListener('input', e => {
      const i = e.target.closest('[data-sub]'); if (i) pick.subarvores[i.dataset.sub] = i.value;
    });
    el('fmForm').addEventListener('submit', save);
    el('fmReset').addEventListener('click', resetForm);
    el('fmList').addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return;
      const i = Number(b.dataset.edit ?? b.dataset.del ?? b.dataset.copy ?? b.dataset.session);
      const st = strategies[i]; if (!st) return;
      if (b.dataset.edit !== undefined) edit(st);
      else if (b.dataset.copy !== undefined) { edit({...st, id: '', estado: 'ideia'}); el('fmFormTitle').textContent = 'Nova estratégia'; }
      else if (b.dataset.session !== undefined) startSession(st);
      else if (b.dataset.del !== undefined && confirm(`Apagar a estratégia "${st.nome}"? As sessões registradas ficam no sessoes.md.`)) {
        try { await farm('estrategia_apagar', {id: st.id}); renderList(); }
        catch (err) { el('fmFormResult').innerHTML = `<p class="data-error">${h(err.message)}</p>`; }
      }
    });
  });
})();
