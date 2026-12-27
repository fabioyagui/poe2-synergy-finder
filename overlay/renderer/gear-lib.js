/* Trocas de gear na campanha, por build (2026-12-10). Compartilhado por app.js (overlay) e panel.js (painel).
 * Entrada: ITEMS.bases (bases lançadas por classe de item, com nível de drop e números; tools/items.py), AREAS (nível
 * de cada zona), a rota visível e o "kit" da build: as classes de item que ela usa, lidas do gear do guia
 * (GUIDES[...].variants[].gear), do gear da etapa do Finder (stage.gear[].nome) ou, sem nada disso, da classe do
 * personagem. Saída: para cada passo da rota, as bases da build que passam a cair ali (a 1ª zona da rota com nível >=
 * nível de drop) e se a troca compensa (salto de dano médio x ataques/s na arma, ou de armadura/evasão/ES na peça)
 * sobre a melhor base que já caía; a melhor base de cada slot no ilvl atual; e as notas de zona filtradas pelo tipo
 * da build (items-notes.js: `for` martial | caster | any | classe de item). Regra do jogo: ilvl do drop = nível da
 * área; base só cai em área de nível >= drop level (RePoE base_items). Nada aqui mede a build: é "o que pode cair". */
(function () {
  const JUMP = 1.12;      // arma: troca marcada quando a base nova rende >= 12% a mais que a melhor anterior
  const JUMP_ARMOUR = 1.5; // peça: só a cada ~10 níveis; na campanha a peça troca pelo afixo (vida, res), a base pesa menos
  const CAMPAIGN = 65;    // última faixa da campanha (Finder stages.MAPS_LEVEL)
  const MARTIAL = new Set(['One Hand Mace', 'Two Hand Mace', 'One Hand Sword', 'Two Hand Sword', 'One Hand Axe', 'Two Hand Axe', 'Spear', 'Flail', 'Dagger', 'Claw', 'Warstaff', 'Bow', 'Crossbow', 'Quiver']);
  const CASTER = new Set(['Wand', 'Sceptre', 'Staff', 'Focus']);
  const ARMOUR = new Set(['Body Armour', 'Helmet', 'Gloves', 'Boots', 'Shield', 'Buckler']);
  // sem gear nenhum da build: a arma mais comum da classe (RePoE: gems iniciais por classe) só para o kit não ficar vazio
  const CLASS_DEFAULT = { Warrior: ['Two Hand Mace', 'One Hand Mace', 'Shield'], Marauder: ['Two Hand Mace', 'One Hand Mace'], Ranger: ['Bow', 'Quiver'], Huntress: ['Spear', 'Buckler'], Monk: ['Warstaff'],
    Mercenary: ['Crossbow'], Witch: ['Wand', 'Sceptre', 'Focus'], Sorceress: ['Staff', 'Wand', 'Focus'], Druid: ['Wand', 'Sceptre', 'Focus'], Duelist: ['One Hand Sword', 'Two Hand Sword'], Shadow: ['Dagger', 'Claw'], Templar: ['Sceptre', 'Flail', 'Focus'] };
  // defesa padrão por classe (atributo principal), quando o kit não tem peça de armadura
  const CLASS_DEF = { Warrior: 'str', Marauder: 'str', Ranger: 'dex', Huntress: 'dex', Monk: 'dex_int', Mercenary: 'str_dex', Witch: 'int', Sorceress: 'int', Druid: 'str_int', Duelist: 'str_dex', Shadow: 'dex_int', Templar: 'str_int' };
  const DEF_LABEL = { str: 'Armour', dex: 'Evasion', int: 'ES', str_dex: 'Armour/Evasion', str_int: 'Armour/ES', dex_int: 'Evasion/ES', str_dex_int: 'all' };

  const items = () => window.ITEMS || { bases: {}, baseClasses: {}, zoneNotes: {} };
  const bases = (cls) => (items().bases || {})[cls] || [];
  const label = (cls) => ((items().baseClasses || {})[cls] || {}).label || cls;
  let byName = null;
  function classOfBase(name) {
    if (!byName) { byName = {}; Object.entries(items().bases || {}).forEach(([cls, rows]) => rows.forEach((r) => { byName[r.n.toLowerCase()] = cls; })); }
    const n = String(name || '').toLowerCase().trim();
    if (byName[n]) return byName[n];
    // "Woven Focus (degrau 1)", "Rare Bone Wand": a base aparece dentro do texto
    for (const k of Object.keys(byName)) if (n.includes(k)) return byName[k];
    return null;
  }
  // métrica de troca: arma = dano médio x APS; peça = armadura + evasão + ES; cetro/varinha/cajado sem número (a troca
  // vem dos afixos: +nível de gems, dano de spell; ITEMS.thresholds 'Arma +skills')
  function score(r) {
    if (r.dmg) return r.dmg * (r.aps || 1);
    const d = (r.ar || 0) + (r.ev || 0) + (r.es || 0);
    return d || 0;
  }
  const fmt = (r) => r.dmg ? `${r.dmg} dmg · ${r.aps} APS` : [r.ar && `${r.ar} Armour`, r.ev && `${r.ev} Evasion`, r.es && `${r.es} ES`].filter(Boolean).join(' · ') || (r.grant ? `grants ${r.grant}` : '');

  /* Kit da build: {classes: [item_class], def: [str|dex|int|...], kind: 'martial'|'caster'|'misto'|null, source}. */
  function kit({ guideGear, stageGear, cls, def }) {
    const classes = [], defs = new Set(def || []), seen = {};
    const add = (name) => { const c = classOfBase(name); if (c && !classes.includes(c)) classes.push(c); const r = c && bases(c).find((x) => x.n.toLowerCase() === String(name).toLowerCase()); if (r && r.def) seen[r.def] = (seen[r.def] || 0) + 1; };
    let source = null;
    if (guideGear && guideGear.length) { guideGear.forEach(add); source = 'guia'; }
    if (!classes.length && stageGear && stageGear.length) { stageGear.forEach((g) => add(g.nome || g.text || g)); source = 'etapa'; }
    if (!classes.length && cls && CLASS_DEFAULT[cls]) { CLASS_DEFAULT[cls].forEach((c) => classes.push(c)); source = 'classe'; }
    // sem peça de armadura no kit, a defesa segue a arma: marcial = str (armadura), caster = int (ES)
    const weapons = classes.filter((c) => MARTIAL.has(c) || CASTER.has(c));
    const m = weapons.some((c) => MARTIAL.has(c)), k = weapons.some((c) => CASTER.has(c));
    const kind = m && k ? 'misto' : m ? 'martial' : k ? 'caster' : null;
    // uma defesa só: a mais frequente nas peças do guia/etapa (empate: a da arma), senão a da arma
    const top = Object.keys(seen).sort((a, b) => seen[b] - seen[a] || (a === (kind === 'caster' ? 'int' : 'str') ? -1 : 1))[0];
    if (!defs.size && top) defs.add(top);
    if (!defs.size && cls && CLASS_DEF[cls]) defs.add(CLASS_DEF[cls]);
    if (!defs.size && kind === 'martial') defs.add('str');
    if (!defs.size && kind === 'caster') defs.add('int');
    // as peças de armadura entram sempre (toda build troca peitoral, elmo, luva, bota); a defesa filtra as bases
    ['Body Armour', 'Helmet', 'Gloves', 'Boots'].forEach((c) => { if (!classes.includes(c) && defs.size) classes.push(c); });
    return { classes, def: [...defs], kind, source };
  }
  // bases de uma classe que servem ao kit (peça de armadura só da defesa da build) e cabem na campanha
  function fit(k, cls) {
    return bases(cls).filter((r) => r.lv <= CAMPAIGN && (!ARMOUR.has(cls) || !k.def.length || (r.def && k.def.includes(r.def))));
  }
  /* Linha do tempo de uma classe: cada base com `best` (a maior até ali: "passa a cair") e `rec` (entra na cadeia de
     trocas: a 1ª base, e depois cada uma que rende >= JUMP sobre a última recomendada; `jump` = rec que não é a 1ª,
     `prev` = a recomendada anterior). A cadeia compara com a última troca, não com o máximo: Raider Plate (150) não
     vale a troca sobre Iron Cuirass (115), mas Maraketh Cuirass (178) vale. */
  function timeline(k, cls) {
    let best = null, rec = null; const out = [];
    const factor = ARMOUR.has(cls) ? JUMP_ARMOUR : JUMP;
    for (const r of fit(k, cls)) {
      const s = score(r);
      const row = Object.assign({ cls, s, best: false, rec: false, jump: false, prev: rec ? rec.n : null }, r);
      if (!best || s > best.s) { row.best = true; best = row; }
      if (!rec || (s > 0 && s >= rec.s * factor)) { row.rec = true; row.jump = !!rec && rec.s > 0; rec = row; }
      out.push(row);
    }
    return out;
  }
  // 1º passo da rota (fora de cidade) cujo nível de área alcança lv
  function firstReach(steps, lv) {
    const A = window.AREAS || {};
    for (let i = 0; i < steps.length; i++) { const a = A[steps[i].area]; if (a && !a.town && a.lv >= lv) return i; }
    return -1;
  }
  /* O que passa a cair neste passo para a build: [{cls, n, lv, jump, prev, txt}], bases com salto primeiro. */
  function newsAt(k, steps, idx) {
    const out = [];
    k.classes.forEach((cls) => timeline(k, cls).forEach((r) => { if (r.best && firstReach(steps, r.lv) === idx) out.push(r); }));
    out.sort((a, b) => (b.jump - a.jump) || (b.dmg ? 1 : 0) - (a.dmg ? 1 : 0));
    return out;
  }
  const swapsAt = (k, steps, idx) => newsAt(k, steps, idx).filter((r) => r.jump);
  /* Melhor base de cada classe do kit que já cai no nível lv, e a próxima troca (base, nível, zona da rota). */
  function bestNow(k, steps, lv) {
    return k.classes.map((cls) => {
      const tl = timeline(k, cls);
      const have = tl.filter((r) => r.rec && r.lv <= lv); const cur = have[have.length - 1] || null;
      const next = tl.find((r) => r.rec && r.lv > lv) || null;
      const at = next ? firstReach(steps, next.lv) : -1;
      return { cls, label: label(cls), cur, next, nextStep: at >= 0 ? steps[at] : null };
    }).filter((x) => x.cur || x.next);
  }
  /* Notas da zona para a build: {t, hit} (hit = a nota é do tipo desta build: destaque). Nota sem `for` vale sempre;
     nota de outro tipo fica fora. */
  function notesFor(area, k) {
    const out = [];
    ((items().zoneNotes || {})[area] || []).forEach((n) => {
      if (typeof n === 'string') { out.push({ t: n, hit: false }); return; }
      const f = n.for || 'any';
      if (f === 'any') { out.push({ t: n.t, hit: false }); return; }
      if (!k || !k.kind) { out.push({ t: n.t, hit: false }); return; }   // sem build: mostra tudo, sem destaque
      const hit = f === k.kind || (k.kind === 'misto' && (f === 'martial' || f === 'caster')) || k.classes.includes(f);
      if (hit) out.push({ t: n.t, hit: true });
    });
    return out;
  }
  // o passo tem algo de gear para esta build: troca de base com salto ou nota de zona do tipo da build
  function stepHasGear(k, steps, idx) {
    if (!k || !k.classes.length) return false;
    const s = steps[idx]; if (!s) return false;
    return swapsAt(k, steps, idx).length > 0 || notesFor(s.area, k).some((n) => n.hit);
  }
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // afixo que vale procurar em cada slot (categorias de ITEMS.thresholds, tools/items.py)
  const SLOT_AFFIX = { Boots: ['Boots'], 'Body Armour': ['Life'], Helmet: ['Life'], Gloves: ['Gloves', 'Life'], Shield: ['Life'], Buckler: ['Life'], Focus: ['+Skills'], Quiver: ['+Skills'] };
  function affixFor(k, cls, lv) {
    const th = items().thresholds || [];
    let cats = SLOT_AFFIX[cls] || [];
    if (MARTIAL.has(cls) && cls !== 'Quiver') cats = ['Weapon'];
    if (CASTER.has(cls) && cls !== 'Focus') {
      const lab = label(cls).toLowerCase();
      const rows = th.filter((t) => t.cat === 'Weapon +skills' && t.lv <= lv + 2 && t.t.toLowerCase().includes(lab));
      return rows.length ? rows[rows.length - 1].t.split(', ').filter((x) => x.includes(lab)).join(', ') : '';
    }
    if (k.kind === 'caster' && cls === 'Gloves') cats = ['Vida'];
    for (const cat of cats) {
      const rows = th.filter((t) => t.cat === cat && t.lv <= lv + 2);
      if (rows.length) return rows[rows.length - 1].t;
    }
    return '';
  }
  // ficha do personagem (JSON da GGG pelo Finder): item equipado por classe de item do kit
  const FICHA_SLOT = { Helmet: ['Helm'], 'Body Armour': ['BodyArmour'], Gloves: ['Gloves'], Boots: ['Boots'] };
  function equippedFor(equip, cls, k) {
    const list = equip || [];
    const slots = FICHA_SLOT[cls];
    if (slots) return list.find((it) => slots.includes(it.slot)) || null;
    // arma e mão secundária: o item cujo tipo de base é esta classe; senão, para a 1ª classe de arma do kit, o que
    // está na mão (classe diferente da build: aparece para o jogador ver)
    const hand = list.filter((it) => it.slot === 'Weapon' || it.slot === 'Offhand');
    const same = hand.find((it) => classOfBase(it.base) === cls);
    if (same) return same;
    const weapons = k.classes.filter((c) => MARTIAL.has(c) || CASTER.has(c) || c === 'Shield' || c === 'Buckler');
    if (weapons[0] === cls) { const w = hand.find((it) => it.slot === 'Weapon'); if (w && !k.classes.includes(classOfBase(w.base))) return w; }
    return null;
  }
  /* Tabela da build neste passo: uma linha por classe do kit.
     estado: troca (vermelho: a peça equipada está atrás da base recomendada que já cai, ou, sem ficha, a troca
     chega nesta zona), procurar (verde: nada equipado que se compare; procure a base), ok (cinza: a peça equipada já é a
     recomendada ou melhor). `tem` = item da ficha, `quer` = base recomendada agora + afixo, `prox` = próxima troca. */
  function table(k, steps, idx, lv, equip) {
    if (!k || !k.classes.length) return [];
    const here = new Set(swapsAt(k, steps, idx).map((r) => r.cls));
    return k.classes.map((cls) => {
      const tl = timeline(k, cls);
      const recs = tl.filter((r) => r.rec && r.lv <= lv); const rec = recs[recs.length - 1] || null;
      const next = tl.find((r) => r.rec && r.lv > lv) || null;
      const at = next ? firstReach(steps, next.lv) : -1;
      const it = equippedFor(equip, cls, k);
      const have = it ? (baseRow(it.base) || {}).row || null : null;   // item mágico traz prefixo e sufixo no nome: a base é a mais longa contida
      const factor = ARMOUR.has(cls) ? JUMP_ARMOUR : JUMP;
      let state = 'procurar', why = '';
      if (it && have && rec) {
        const other = classOfBase(it.base) !== cls;
        if (other) { state = 'troca'; why = `${label(classOfBase(it.base))} in hand, the build uses ${label(cls)}`; }
        else if (score(have) > 0 && score(rec) >= score(have) * factor) { state = 'troca'; why = `${have.n} (${fmt(have)}) is behind ${rec.n}`; }
        else if (have.lv >= rec.lv || score(have) >= score(rec)) { state = 'ok'; why = `${have.n} already is the recommended base or better`; }
        else { state = 'ok'; why = `${have.n} still holds: ${rec.n} gives less than ${Math.round((factor - 1) * 100)}% more`; }
      } else if (it && !have) { state = 'ok'; why = `${it.base}: base not in the list (unique or league); compare by hand`; }
      else if (!equip || !equip.length) { state = here.has(cls) ? 'troca' : 'procurar'; why = here.has(cls) ? `the swap lands in ${zoneOf(steps[idx])}` : 'no character sheet: unknown what you have'; }
      const from = rec ? firstReach(steps, rec.lv) : -1;
      return { cls, label: label(cls), state, why, tem: it ? { base: it.base, nome: it.nome, raridade: it.raridade, ilvl: it.ilvl, row: have } : null,
               quer: rec, querStep: from >= 0 ? steps[from] : null, afixo: affixFor(k, cls, lv), prox: next, proxStep: at >= 0 ? steps[at] : null,
               aqui: here.has(cls), zona: zoneOf(steps[idx]) };
    });
  }
  const zoneOf = (s) => String((s && s.zone) || '').replace(/^The /, '');
  const zoneLv = (s) => { const a = (window.AREAS || {})[s && s.area]; return a && a.lv ? `L${a.lv}` : ''; };
  /* HTML da tabela (painel: aba Zona → Gearing; overlay: Itens). */
  function tableHtml(k, steps, idx, lv, equip, opts) {
    const o = opts || {}; const cl = o.lineClass || 'it-line';
    if (!k || !k.classes.length) return '';
    const rows = table(k, steps, idx, lv, equip);
    const sem = !equip || !equip.length;
    let h = `<table class="gear-tb"><colgroup><col style="width:17%"><col style="width:26%"><col style="width:33%"><col style="width:24%"></colgroup><thead><tr><th>Slot</th><th>${sem ? 'Have' : 'Equipped'}</th><th>Look for now</th><th>Next swap</th></tr></thead><tbody>`;
    rows.forEach((r) => {
      const tem = r.tem ? `${esc(r.tem.base)}${r.tem.row ? ` <span class="muted">(${esc(fmt(r.tem.row))})</span>` : ''}${r.state === 'troca' ? ' <b class="tag-troca">SWAP</b>' : r.state === 'ok' ? ' <span class="tag-ok">ok</span>' : ''}`
        : r.state === 'troca' ? `<b class="tag-troca">SWAP</b><div class="era zona" title="${esc(r.zona)}">in <b>${esc(r.zona)}</b></div>${r.quer && r.quer.prev ? `<div class="era" title="was ${esc(r.quer.prev)}">was ${esc(r.quer.prev)}</div>` : ''}` : '<span class="muted">—</span>';
      const desde = r.quer && r.querStep ? `<div class="gear-desde">${r.aqui ? 'drops from here' : `drops since ${esc(zoneOf(r.querStep))} ${zoneLv(r.querStep)}`}</div>` : '';
      const quer = r.quer ? `<b>${esc(r.quer.n)}</b>${fmt(r.quer) ? ` <span class="muted">${esc(fmt(r.quer))}</span>` : ''}${r.afixo ? `<div class="gear-afixo">${esc(r.afixo)}</div>` : ''}${desde}` : '<span class="muted">nothing yet</span>';
      const prox = r.prox ? `${esc(r.prox.n)} <span class="muted">L${r.prox.lv}${r.proxStep ? ' · ' + esc(zoneOf(r.proxStep)) : ''}</span>` : '<span class="muted">—</span>';
      h += `<tr class="st-${r.state}" title="${esc(r.why)}"><td class="slot">${esc(r.label)}</td><td class="tem">${tem}</td><td class="quer">${quer}</td><td class="prox">${prox}</td></tr>`;
    });
    h += '</tbody></table>';
    const src = k.source === 'guia' ? 'gear from the guide' : k.source === 'etapa' ? 'gear from the Finder stage' : 'default weapon of the class (no guide or stage)';
    h += `<div class="${cl} muted small">kit: ${k.classes.map(label).join(', ')}${k.def.length ? ' · defence ' + k.def.map((d) => DEF_LABEL[d] || d).join('/') : ''} · ${esc(src)}${sem ? ' · no character sheet: red = the swap lands in ' + esc(zoneOf(steps[idx])) : ' · red = the equipped piece is behind a base that already drops'}. A base drops in areas of level >= its drop level (RePoE); the affix is a separate roll.</div>`;
    return h;
  }
  /* ---------- De onde vem o próximo ganho de dano (2026-12-12) ----------
     Conta só o lado da arma, com o que a ficha traz: base (ITEMS.bases) + afixos locais da arma + "Adds # to # ... Damage to
     Attacks" das outras peças. Não é o PoB: sem skill, árvore nem supports. Serve para ordenar "o que trocar primeiro".
     opts.physOnly: a build só lê o hit físico (bleed): dano elemental fica fora da conta e vira aviso. */
  function baseRow(name) {
    const n = String(name || '').toLowerCase(); let hit = null;
    Object.entries(items().bases || {}).forEach(([cls, rows]) => rows.forEach((r) => { const b = r.n.toLowerCase(); if ((n === b || n.includes(b)) && (!hit || b.length > hit.row.n.length)) hit = { cls, row: r }; }));
    return hit;
  }
  const modsOf = (it) => [].concat(it.implicitos || [], it.explicitos || [], it.mods_runa || [], it.encantos || []);
  function weaponEst(row, it, physOnly) {
    let flat = 0, inc = 0, ele = 0, as = 0;
    modsOf(it || {}).forEach((m) => {
      let x;
      if ((x = /^Adds (\d+) to (\d+) Physical Damage$/i.exec(m))) flat += (+x[1] + +x[2]) / 2;
      else if ((x = /^Adds (\d+) to (\d+) (Fire|Cold|Lightning|Chaos) Damage$/i.exec(m))) ele += (+x[1] + +x[2]) / 2;
      else if ((x = /^(\d+)% increased Physical Damage/i.exec(m))) inc += +x[1];
      else if ((x = /^(\d+)% increased Attack Speed/i.exec(m))) as += +x[1];
    });
    const phys = (row.dmg + flat) * (1 + inc / 100);
    return { phys, ele, flat, inc, hit: phys + (physOnly ? 0 : ele), aps: row.aps * (1 + as / 100) };
  }
  function damageTips(k, steps, idx, lv, equip, opts) {
    const o = opts || {}; const eq = (equip || []).filter((it) => it.tipo === 'gear');
    const wc = k && k.classes.find((c) => MARTIAL.has(c) && c !== 'Quiver');
    if (!wc || !eq.length) return [];
    const tips = []; const pct = (g) => `+${Math.round(g * 100)}%`;
    const w = eq.find((it) => it.slot === 'Weapon');
    const off = eq.find((it) => it.slot === 'Offhand' && (baseRow(it.base) || {}).cls && MARTIAL.has(baseRow(it.base).cls));
    const tl = timeline(k, wc); const recs = tl.filter((r) => r.rec && r.lv <= lv); const rec = recs[recs.length - 1] || null;
    const next = tl.find((r) => r.rec && r.lv > lv) || null;
    const affRow = (items().thresholds || []).filter((t) => t.cat === 'Weapon' && t.lv <= lv + 2).pop();
    const affLow = affRow ? +((/(\d+)-\d+% increased Physical/.exec(affRow.t) || [])[1] || 0) : 0;
    // "Adds # to # X Damage to Attacks" fora da arma: soma no hit de todo ataque
    const FLAT_SLOTS = { Gloves: 'Gloves', Ring: 'Ring 1', Ring2: 'Ring 2' };
    if (eq.some((it) => it.slot === 'Ring3')) FLAT_SLOTS.Ring3 = 'Ring 3';
    let gflat = 0, gele = 0; const withFlat = [], perSlot = [];
    eq.forEach((it) => { if (/^(Weapon|Offhand)[23]?$/.test(it.slot || '')) return; let s = 0;
      modsOf(it).forEach((m) => { const x = /^Adds (\d+) to (\d+) (Physical|Fire|Cold|Lightning|Chaos) Damage to Attacks$/i.exec(m); if (!x) return; const v = (+x[1] + +x[2]) / 2; if (/physical/i.test(x[3])) { gflat += v; s += v; } else gele += v; });
      if (s && FLAT_SLOTS[it.slot]) { withFlat.push(it.slot); perSlot.push(s); } });
    const extra = gflat + (o.physOnly ? 0 : gele);
    const hw = w ? baseRow(w.base) : null;
    if (!w) tips.push({ gain: 9, t: `No weapon in the main hand on the character sheet${rec ? `: look for <b>${esc(rec.n)}</b> (${esc(fmt(rec))})` : ''}.` });
    else if (!hw || !hw.row.dmg) tips.push({ gain: 0, t: `<b>${esc(w.base)}</b>: base not in the data, no estimate. Compare its tooltip with ${rec ? `<b>${esc(rec.n)}</b> (${esc(fmt(rec))})` : 'the bases in the table'}.` });
    else {
      const cur = weaponEst(hw.row, w, o.physOnly); const curDps = (cur.hit + extra) * cur.aps;
      const other = hw.cls !== wc ? ` The guide uses <b>${esc(label(wc))}</b>; you hold a ${esc(label(hw.cls))}${off ? ' (main hand only, off hand not counted)' : ''}.` : '';
      if (rec && rec.n !== hw.row.n) {
        const white = (rec.dmg + extra) * rec.aps / curDps - 1;
        const magic = affLow ? (rec.dmg * (1 + affLow / 100) + extra) * rec.aps / curDps - 1 : white;
        const at = firstReach(steps, rec.lv); const where = at >= 0 ? ` Drops since ${esc(zoneOf(steps[at]))} ${zoneLv(steps[at])}.` : '';
        if (white >= 0.08) tips.push({ gain: white, t: `Weapon: a <b>white ${esc(rec.n)}</b> (${esc(fmt(rec))}) already beats your ${esc(hw.row.n)}${magic > white ? `; with ${affLow}%+ Physical Damage on it, ${pct(magic)}` : ''}.${where}${other}` });
        else if (magic >= 0.08) tips.push({ gain: magic, t: `Weapon: <b>${esc(rec.n)}</b> only wins with an affix: ${affLow}%+ increased Physical Damage on it (a white one is ${white >= 0 ? 'about equal' : Math.round(-white * 100) + '% behind'} your ${esc(hw.row.n)}).${where}${other}` });
        else tips.push({ gain: 0, t: `Weapon holds: your ${esc(hw.row.n)} with its affixes is ahead of ${esc(rec.n)}${next ? `. Next base worth it: ${esc(next.n)} (L${next.lv})` : ''}.${other}` });
      } else if (next) tips.push({ gain: 0, t: `Weapon base is the recommended one. Next: ${esc(next.n)} at L${next.lv}.` });
      if (!cur.inc && affLow) { const g = ((hw.row.dmg + cur.flat) * (1 + affLow / 100) + (o.physOnly ? 0 : cur.ele) + extra) / (cur.hit + extra) - 1;
        tips.push({ gain: g, t: `Your weapon has no <b>% increased Physical Damage</b>: ${esc(affRow.t)} on this same base.${w.raridade === 'Normal' ? ' It is white: Orb of Transmutation + Augmentation.' : ''}` }); }
      if ((w.encaixes || 0) > (w.runas || []).length) tips.push({ gain: 0.01, t: `Empty rune socket on the weapon: a rune with increased Physical Damage (Iron Rune in 0.5; check the 1.0 name).` });
      if (o.physOnly && cur.ele) tips.push({ gain: 0, t: `The elemental damage added on your weapon (${cur.ele.toFixed(1)} avg) does not feed Bleeding: bleed reads the physical hit. Do not pay for it.` });
      // flat físico em luva e anéis: quanto do hit ele é hoje e quanto rende mais uma peça
      const missing = Object.keys(FLAT_SLOTS).filter((s) => !withFlat.includes(s));
      const one = perSlot.length ? perSlot.reduce((a, b) => a + b, 0) / perSlot.length : 0;
      if (missing.length && one) { const g = one / (cur.hit + extra);
        if (g >= 0.04) tips.push({ gain: g, t: `<b>Adds Physical Damage to Attacks</b> is ${Math.round(gflat / (cur.hit + extra) * 100)}% of your hit now (${withFlat.length} of ${Object.keys(FLAT_SLOTS).length} slots). Missing on: <b>${missing.map((s) => FLAT_SLOTS[s]).join(', ')}</b>; each piece like yours (~${one.toFixed(1)} avg) adds about this much. It fades as the weapon grows.` }); }
      else if (!perSlot.length && lv <= 33) tips.push({ gain: 2.5 / (cur.hit + extra), t: `No <b>Adds Physical Damage to Attacks</b> on gloves or rings: early on each one is a visible part of the hit (Iron Ring has it as implicit).` });
    }
    return tips.sort((a, b) => b.gain - a.gain).slice(0, 4);
  }
  function damageHtml(k, steps, idx, lv, equip, opts) {
    const o = opts || {}; const cl = o.lineClass || 'it-line';
    const tips = damageTips(k, steps, idx, lv, equip, o);
    if (!tips.length) return '';
    return `<div class="${cl} gear-sub">DAMAGE: WHERE THE NEXT GAIN IS</div>` +
      tips.map((t) => `<div class="${cl}">${t.gain >= 0.04 && t.gain < 9 ? `<span class="it-new gear">~+${Math.round(t.gain * 100)}%</span> ` : '· '}${t.t}</div>`).join('') +
      `<div class="${cl} muted small">Weapon-side estimate from the character sheet (base + weapon affixes + flat damage on other pieces${o.physOnly ? '; physical only, the build is bleed' : ''}). Not PoB: no skill, tree or supports.</div>`;
  }
  /* Seção inteira: o que passa a cair aqui (troca com salto em destaque) e a tabela. */
  function sectionHtml(k, steps, idx, lv, opts) {
    const o = opts || {}; const cl = o.lineClass || 'it-line';
    if (!k || !k.classes.length) return '';
    let h = '';
    const news = newsAt(k, steps, idx);
    const swaps = news.filter((r) => r.jump), rest = news.filter((r) => !r.jump);
    if (swaps.length) h += `<div class="${cl} gear-swap"><span class="it-new gear">GEAR SWAP</span> ${swaps.length} ${swaps.length === 1 ? 'slot swaps' : 'slots swap'} in <b>${esc(zoneOf(steps[idx]))}</b> (ilvl ${lv}; red in the table)</div>`;
    if (rest.length) h += `<div class="${cl} muted small">drops from here: ${rest.map((r) => `${esc(r.n)} (${esc(label(r.cls))}${fmt(r) ? ', ' + esc(fmt(r)) : ''})`).join(' · ')}</div>`;
    h += damageHtml(k, steps, idx, lv, o.equip, o);
    h += tableHtml(k, steps, idx, lv, o.equip, o);
    return h;
  }
  window.GearLib = { kit, timeline, newsAt, swapsAt, bestNow, notesFor, stepHasGear, sectionHtml, damageTips, damageHtml, baseRow, table, tableHtml, affixFor, equippedFor, classOfBase, firstReach, score, fmt, label, MARTIAL, CASTER, ARMOUR, JUMP, JUMP_ARMOUR };
})();
