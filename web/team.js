// Painel local. O XML fica na memória do navegador e só vai ao Finder local.
(() => {
  const launch = document.createElement('button');
  launch.className = 'secondary';
  launch.textContent = 'Equipe';
  document.querySelector('#openBrainstorm').after(launch);
  const panel = document.createElement('dialog');
  panel.id = 'team-panel';
  panel.setAttribute('aria-labelledby', 'team-title');
  panel.innerHTML = `
    <form method="dialog"><button class="secondary">Fechar</button>
    <span class="eyebrow">SYNERGY FINDER</span><h2 id="team-title">Equipe de análise</h2></form>
    <p class="muted">30 especialistas e 5 coordenadores. A análise local usa o catálogo e mede uma cópia do XML no PoB. Nenhuma chamada de IA.</p>
    <label>O que investigar?<input id="team-q" maxlength="500" placeholder="Veja o que dá pra melhorar na minha build atual"></label>
    <p class="muted">“Minha build” usa o XML selecionado ou, sem arquivo, a build ativa do Finder. No Hideout, use Calculator → Export → Download XML.</p>
    <div class="team-fields"><label>XML do Hideout ou PoB 2 (opcional)<input type="file" id="team-xml" accept=".xml"></label>
    <label>Comparar sem um suporte<select id="team-remove" disabled><option value="">Somente a build original</option></select></label></div>
    <details><summary>Escolher especialistas · automático por padrão</summary><div id="team-roster"></div></details>
    <div class="team-actions"><button data-op="analisar">Analisar</button><button data-op="planejar" class="secondary">Ver plano</button>
    <button data-op="memoria" class="secondary">Consultar memória</button></div>
    <p id="team-status" role="status"></p><div id="team-out"></div>`;
  document.body.append(panel);
  const get = s => panel.querySelector(s);
  const out = get('#team-out');
  const status = get('#team-status');
  const input = get('#team-q');
  const file = get('#team-xml');
  const remove = get('#team-remove');
  const roles = new Map();
  let xml = '';
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  function detail(title, parent = out) {
    const box = add(parent, 'details', '');
    add(box, 'summary', title);
    return box;
  }
  function display(r) {
    out.replaceChildren();
    if (r.agentes) {
      for (const a of r.agentes) {
        roles.set(a.id, a.nome);
        if (!a.especialista) continue;
        const label = add(get('#team-roster'), 'label', a.nome);
        label.title = a.tarefa;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = a.id;
        label.prepend(cb);
      }
      status.textContent = 'Pronto. O plano não grava descobertas.';
      return;
    }
    const b = r.build;
    if (b?.id) add(out, 'h3', [b.ascendencia || b.classe, 'nível ' + b.nivel, b.skill, b.nos + ' nós', r.fonte].join(' · '));
    if (r.melhorias?.length) add(out, 'h3', 'O que revisar');
    for (const tip of r.melhorias || []) add(out, 'p', tip);
    if (r.plano) {
      add(out, 'p', (r.especialistas ? r.ativados : Object.keys(r.plano)).map(id => roles.get(id)).join('  →  '));
      if (!r.especialistas) for (const [id, why] of Object.entries(r.plano)) add(out, 'p', roles.get(id) + ' · ' + why);
    }
    if (r.pob?.original) {
      add(out, 'h3', r.pob.retirado ? 'PoB · teste sem ' + r.pob.retirado : 'Medições do PoB');
      const table = add(out, 'table', '');
      const head = add(table, 'tr', '');
      const compare = Boolean(r.pob.retirado);
      for (const h of compare ? ['Métrica', 'Original', 'Sem suporte', 'Variação'] : ['Métrica', 'Original']) add(head, 'th', h);
      const fmt = n => n == null ? '—' : n.toLocaleString('pt-BR', {maximumFractionDigits: 2});
      for (const [k, val] of Object.entries(r.pob.original)) {
        const tr = add(table, 'tr', '');
        add(tr, 'td', k);
        add(tr, 'td', fmt(val));
        if (!compare) continue;
        const next = r.pob.sem_suporte[k];
        add(tr, 'td', fmt(next));
        add(tr, 'td', next == null || !val ? '—' : fmt(100 * (next / val - 1)) + '%');
      }
    }
    for (const msg of r.avisos || []) add(out, 'p', msg);
    if (r.cadeias?.length) add(out, 'h3', 'Ligações para verificar');
    for (const c of r.cadeias || []) {
      const d = detail(c.de + ' → ' + c.para + ' · ' + c.recurso);
      for (const line of c.linhas) add(d, 'p', line);
    }
    if (r.ressalvas?.length) add(out, 'h3', 'Ressalvas');
    for (const msg of r.ressalvas || []) add(out, 'p', msg);
    if (r.especialistas) add(out, 'h3', 'Evidências dos especialistas');
    for (const [id, report] of Object.entries(r.especialistas || {})) {
      const d = detail(roles.get(id) + ' · ' + r.plano[id]);
      add(d, 'p', report.tarefa);
      if (Object.keys(report.contexto).length) add(d, 'pre', JSON.stringify(report.contexto, null, 2));
      for (const ev of report.evidencias) {
        add(d, 'strong', ev.nome + ' · ' + ev.origem);
        add(d, 'p', ev.linha);
      }
    }
    if (r.memoria) {
      add(out, 'h3', 'Memória compartilhada · ' + r.memoria.length);
      for (const row of r.memoria) {
        const d = detail([roles.get(row.agente), row.estado, row.objetivo,
          row.revalidar ? 'revalidar' : '', row.outra_build ? 'outra build' : ''].filter(Boolean).join(' · '));
        add(d, 'p', row.versao + ' · ' + row.data);
        add(d, 'pre', JSON.stringify(row.dados, null, 2));
      }
    }
    status.textContent = r.versao + (r.gravados == null ? '' : ' · ' + r.gravados + ' novos registros');
  }
  async function run(op) {
    const check = [...panel.querySelectorAll('input:checked')].map(e => e.value);
    const params = {op, objetivo: input.value, xml, sem_suporte: remove.value, agentes: check, limite: Math.max(6, check.length)};
    if (op === 'listar') get('#team-roster').replaceChildren();
    const controls = panel.querySelectorAll('[data-op],input,select');
    controls.forEach(el => { el.disabled = true; });
    status.textContent = 'Consultando a equipe local…';
    out.replaceChildren();
    try {
      const res = await fetch('/api/lab/equipe', {method: 'POST', headers: {'Content-Type':'application/json','X-Local-App':'poe2-explorer'},
        body: JSON.stringify(params)});
      const answer = await res.json();
      if (!res.ok || answer.error) throw new Error(answer.error || 'Erro no Finder local.');
      display(answer);
    } catch (e) { status.textContent = e.message; }
    finally {
      controls.forEach(el => { el.disabled = false; });
      remove.disabled = remove.options.length <= 1;
    }
  }
  file.onchange = async () => {
    xml = '';
    remove.options.length = 1;
    remove.disabled = true;
    out.replaceChildren();
    const f = file.files[0];
    if (!f) return;
    if (f.size > 1800000) { status.textContent = 'XML grande demais.'; return; }
    const raw = await f.text();
    if (f !== file.files[0]) return;
    const doc = new DOMParser().parseFromString(raw, 'application/xml');
    const char = doc.querySelector('PathOfBuilding2 > Build');
    if (!char) { status.textContent = 'Escolha um XML exportado pelo Hideout ou PoB 2.'; return; }
    xml = raw;
    const sets = doc.querySelector('Skills');
    const set = [...doc.querySelectorAll('Skills > SkillSet')].find(s => s.getAttribute('id') === (sets.getAttribute('activeSkillSet') || '1')) || sets;
    const group = set?.querySelectorAll('Skill')[Number(char.getAttribute('mainSocketGroup') || 1) - 1];
    const gems = [...(group?.querySelectorAll('Gem') || [])].filter(g => g.getAttribute('enabled') !== 'false');
    for (const g of gems.slice(1)) remove.add(new Option(g.getAttribute('nameSpec')));
    remove.disabled = !remove.options[1];
    const skill = gems[0]?.getAttribute('nameSpec') || '';
    if (!input.value) input.value = 'Veja o que dá pra melhorar na minha build atual';
    status.textContent = 'Cópia pronta · ' + skill;
  };
  panel.querySelectorAll('[data-op]').forEach(el => { el.onclick = () => run(el.dataset.op); });
  launch.onclick = () => { panel.showModal(); if (!roles.size) run('listar'); input.focus(); };
})();
