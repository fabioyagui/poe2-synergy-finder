/* flask-lib.js: frascos e charms por zona, para o painel (aba Zona → Gearing), o overlay (Itens) e o cartão de gear
 * sobre o jogo. Compartilhado: carregar depois de data/items.js, data/areas.js, data/tips.js e gear-lib.js.
 *
 * Dados (data/items.js, gerado por tools/items.py do RePoE): ITEMS.flasks = { life, mana, charm, mods }: frascos por
 * tier (nível de drop, recuperação por uso, duração, cargas), charms (nível de drop) e as famílias de afixo de frasco e
 * charm com os tiers (nível, nome, min, max) e em que tipo nascem.
 * Regra do jogo: ilvl do drop = nível da área; um tier de frasco só cai em área de nível >= o nível de drop dele, e o
 * vendedor caster da cidade (Una, Zarka, ...) vende os tiers conforme a loja sobe [VERIFY].
 *
 * O que a build pede: o guia Mobalytics da variante (`variant.flasks`: base e, quando o guia escreve, os afixos) ou o
 * gear da etapa do Finder (bases "... Life Flask", "... Charm"). Sem pedido, vale o guia genérico abaixo (método do
 * autor, não dado do jogo, [VERIFY]): vida com quantidade ou parte na hora + carga ao matar; mana por tipo de build;
 * charms pelo chefe do ato e pelos ailments na ordem em que chegam (Thawing no 12, Staunching no 18, ...).
 * Estados como na tabela de gear: troca (vermelho) = o frasco equipado está num tier abaixo do que já cai aqui, ou
 * um charm que o guia pede falta e já cai; sem ficha, = um tier novo chega nesta zona. procurar (verde) = tier certo
 * sem afixo bom, ou sugestão. ok (cinza) = tier e afixo em dia. */
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = () => ((window.ITEMS || {}).flasks) || { life: [], mana: [], charm: [], mods: {} };
  const A = () => window.AREAS || {};
  const firstReach = (steps, lv) => (window.GearLib && window.GearLib.firstReach) ? window.GearLib.firstReach(steps, lv)
    : (() => { for (let i = 0; i < steps.length; i++) { const a = A()[steps[i].area]; if (a && !a.town && a.lv >= lv) return i; } return -1; })();
  const zoneOf = (s) => String((s && s.zone) || '').replace(/^The /, '');

  // famílias de afixo (tipo do RePoE) -> rótulo e o texto que as reconhece no item (ficha da GGG, guia Mobalytics)
  const LABEL = {
    FlaskIncreasedRecoveryAmount: 'Amount Recovered', FlaskIncreasedRecoverySpeed: 'Recovery rate',
    FlaskPartialInstantRecovery: 'recovered instantly', FlaskFullInstantRecovery: 'instant recovery (−50% amount)',
    FlaskIncreasedRecoveryOnLowLife: 'Amount Recovered on Low Life', FlaskIncreasedRecoveryOnLowMana: 'Amount Recovered on Low Mana',
    FlaskExtraLifeCostsMana: 'more Life, costs Mana', FlaskExtraManaCostsLife: 'more Mana, costs Life', FlaskHealsMinions: 'heals Minions',
    FlaskChanceRechargeOnKill: 'chance to gain a Charge on kill', FlaskIncreasedChargesAdded: 'Charges gained', FlaskIncreasedMaxCharges: 'maximum Charges',
    FlaskChargesUsed: 'fewer Charges used', FlaskGainChargePerMinute: 'Charges per minute',
    CharmIncreasedDuration: 'Duration', CharmGainLifeOnUse: 'Life on use', CharmGainManaOnUse: 'Mana on use', CharmGuardWhileActive: 'Guard while active',
  };
  const TEXT = {
    FlaskFullInstantRecovery: /^instant recovery/i, FlaskPartialInstantRecovery: /instantly/i,
    FlaskIncreasedRecoveryAmount: /amount recovered/i, FlaskIncreasedRecoverySpeed: /recovery rate/i,
    FlaskIncreasedRecoveryOnLowLife: /low life/i, FlaskIncreasedRecoveryOnLowMana: /low mana/i,
    FlaskExtraLifeCostsMana: /life recover.*mana/i, FlaskExtraManaCostsLife: /mana recover.*life/i, FlaskHealsMinions: /minion/i,
    FlaskChanceRechargeOnKill: /kill/i, FlaskGainChargePerMinute: /every (\d+ )?(second|minute)/i, FlaskChargesUsed: /charges? (used|per use)|fewer charges/i,
    FlaskIncreasedChargesAdded: /charges gained|charge recovery/i, FlaskIncreasedMaxCharges: /increased charges$|maximum charges/i,
    CharmIncreasedDuration: /duration/i, CharmGainLifeOnUse: /recover \d+ life/i, CharmGainManaOnUse: /recover \d+ mana/i, CharmGuardWhileActive: /guard/i,
  };
  const famOf = (text) => Object.keys(TEXT).find((f) => TEXT[f].test(String(text || ''))) || null;

  // guia genérico (método do autor, [VERIFY]): o que procurar quando a build não pede nada
  const GENERIC = {
    life: { prefix: ['FlaskIncreasedRecoveryAmount', 'FlaskPartialInstantRecovery', 'FlaskIncreasedRecoveryOnLowLife'],
            suffix: ['FlaskChanceRechargeOnKill', 'FlaskIncreasedChargesAdded', 'FlaskGainChargePerMinute'] },
    mana: { caster: { prefix: ['FlaskIncreasedRecoveryAmount', 'FlaskIncreasedRecoveryOnLowMana'], suffix: ['FlaskChanceRechargeOnKill', 'FlaskChargesUsed'] },
            martial: { prefix: ['FlaskIncreasedRecoveryAmount'], suffix: ['FlaskIncreasedChargesAdded', 'FlaskChanceRechargeOnKill'] } },
    charm: { prefix: ['CharmIncreasedDuration'], suffix: ['FlaskChanceRechargeOnKill', 'FlaskIncreasedChargesAdded'] },
  };
  const GENERIC_WHY = {
    life: 'the life flask is your healing in the campaign: 1 amount prefix (or part instantly) plus charge on kill so it never runs dry',
    mana: { caster: 'a caster lives off the mana flask: amount (or on low mana) plus charge on kill or fewer charges used',
            martial: 'attacks spend little mana: amount and charges gained are enough; spend no currency on it' },
    charm: 'charm: duration and charge on kill; the right charm matters more than the affix',
  };
  // charms da campanha: o chefe do ato manda no 1º slot até o charm de ailment chegar (route.js "Charms por boss")
  const BOSS_CHARM = { 1: { n: 'Sapphire Charm', boss: 'Count Geonor', why: 'cold beams' }, 2: { n: 'Topaz Charm', boss: 'Jamanra', why: 'lightning' }, 3: { n: 'Ruby Charm', boss: 'Rudja', why: 'fire' } };
  const CHARM_PLAN = [
    { n: 'Thawing Charm', why: 'breaks Freeze: the most common campaign death' },
    { n: 'Staunching Charm', why: 'Bleeding' },
    { n: 'Antidote Charm', why: 'Poison' },
    { n: 'Grounding Charm', why: 'Shock' },
    { n: 'Dousing Charm', why: 'Ignite' },
    { n: 'Amethyst Charm', why: 'Chaos Resistance when hit' },
    { n: 'Golden Charm', why: 'Item Rarity [VERIFY]' },
  ];

  const tiers = (kind) => D()[kind] || [];
  const tierAt = (kind, lv) => { const t = tiers(kind).filter((r) => r.lv <= lv); return t[t.length - 1] || null; };
  const nextTier = (kind, lv) => tiers(kind).find((r) => r.lv > lv) || null;
  const tierOf = (kind, base) => tiers(kind).find((r) => r.n.toLowerCase() === String(base || '').toLowerCase()) || null;
  const charmBase = (n) => tiers('charm').find((r) => r.n.toLowerCase() === String(n || '').toLowerCase()) || null;
  const pct = (f) => /%/.test(f.stat || '');
  /* Tier do afixo que rola no ilvl: nome e faixa; sem tier ainda, o primeiro com o nível em que chega. */
  function modAt(fam, lv) {
    const f = D().mods[fam]; if (!f) return null;
    const ok = f.tiers.filter((t) => t.lv <= lv); const t = ok[ok.length - 1] || null;
    const first = f.tiers[0];
    // "menos cargas por uso" vem negativo no RePoE (-20 a -18): mostrar 18-20%
    const val = (x) => { const a = Math.abs(x.lo), b = Math.abs(x.hi), lo = Math.min(a, b), hi = Math.max(a, b); return `${lo}${lo !== hi ? '-' + hi : ''}${pct(f) ? '%' : ''}`; };
    return { fam, label: LABEL[fam] || fam, gen: f.gen, t: t ? `${t.n} ${val(t)} ${LABEL[fam] || fam}` : `${LABEL[fam] || fam} (from L${first ? first.lv : '?'})`, lv: t ? t.lv : (first ? first.lv : 0), rola: !!t };
  }
  const genericFams = (kind, buildKind) => {
    const g = kind === 'mana' ? GENERIC.mana[buildKind === 'caster' || buildKind === 'misto' ? 'caster' : 'martial'] : GENERIC[kind];
    return g.prefix.concat(g.suffix);
  };
  const genericWhy = (kind, buildKind) => kind === 'mana' ? GENERIC_WHY.mana[buildKind === 'caster' || buildKind === 'misto' ? 'caster' : 'martial'] : GENERIC_WHY[kind];

  /* O que a build pede: guia (variant.flasks), etapa do Finder (gear com Flask/Charm) ou nada (genérico). */
  function kit(opts) {
    const o = opts || {};
    const k = { life: null, mana: null, charms: [], src: 'generico', kind: o.kind || null };
    (o.guideFlasks || []).forEach((f) => {
      const row = { n: f.n, mods: f.mods || [], unique: !!f.unique };
      if (/^flask/.test(f.slot)) { if (/Mana Flask/i.test(f.n)) k.mana = k.mana || row; else k.life = k.life || row; }
      else k.charms.push(row);
    });
    if (k.life || k.mana || k.charms.length) k.src = 'guia';
    else {
      (o.stageGear || []).forEach((g) => {
        const n = typeof g === 'string' ? g : (g && g.nome) || '';
        if (/Life Flask/i.test(n)) k.life = k.life || { n, mods: [] };
        else if (/Mana Flask/i.test(n)) k.mana = k.mana || { n, mods: [] };
        else if (/Charm$/i.test(n)) k.charms.push({ n, mods: [] });
      });
      if (k.life || k.mana || k.charms.length) k.src = 'etapa';
    }
    return k;
  }
  /* Slots de charm: o cinto da ficha ("Has N Charm Slot"); sem ficha, 1 (e 2 depois de Ancient Vows, Ato 2) [VERIFY]. */
  function charmSlots(equip, steps, idx) {
    const belt = (equip || []).find((it) => it.slot === 'Belt');
    if (belt) {
      const txt = [].concat(belt.implicitos || [], belt.explicitos || []).map((m) => (typeof m === 'string' ? m : (m && m.t) || '')).join(' ');
      const m = /(\d)\s*Charm Slot/i.exec(txt);
      if (m) return Math.max(1, Math.min(3, Number(m[1])));
    }
    const vows = (steps || []).findIndex((s) => (s.quests || []).includes('a2q-ancient-vows'));
    return vows >= 0 && idx > vows ? 2 : 1;
  }
  const modText = (m) => (typeof m === 'string' ? m : (m && (m.t || m.text || m.description)) || '');
  /* Afixos pedidos: do guia (texto do guia, família reconhecida) ou genéricos (tier que rola no ilvl). */
  function wantedMods(req, kind, buildKind, lv) {
    if (req && req.mods && req.mods.length) return req.mods.map((t) => { const fam = famOf(t); return { fam, label: fam ? LABEL[fam] : null, t, src: 'guia' }; });
    return genericFams(kind, buildKind).map((f) => modAt(f, lv)).filter(Boolean).map((m) => ({ ...m, src: 'generico' }));
  }
  const hitsOf = (it) => (it ? (it.explicitos || []).map((m) => ({ t: modText(m), fam: famOf(modText(m)) })) : []);

  /* Linhas da tabela: vida, mana e um charm por slot. `act` = ato do passo (charm do chefe). */
  function table(k, steps, idx, lv, equip, act) {
    const rows = []; const sem = !equip || !equip.length;
    const flasks = (equip || []).filter((it) => it.tipo === 'flask');
    const charms = (equip || []).filter((it) => it.tipo === 'charm').sort((a, b) => a.x - b.x);
    ['life', 'mana'].forEach((kind) => {
      const req = k[kind]; const rec = tierAt(kind, lv); const next = nextTier(kind, lv);
      const at = next ? firstReach(steps, next.lv) : -1;
      const it = flasks.find((x) => (kind === 'life' ? /Life Flask/i : /Mana Flask/i).test(x.base || '')) || null;
      const have = it ? tierOf(kind, it.base) : null;
      const want = wantedMods(req, kind, k.kind, lv);
      const hits = hitsOf(it); const good = hits.filter((h) => h.fam && want.some((w) => w.fam === h.fam));
      let state = 'procurar', why = '';
      if (!rec) { state = 'ok'; why = 'no tier for this level'; }
      else if (it && have) {
        if (have.lv < rec.lv) { state = 'troca'; why = `${have.n} (${have.rec} ${kind === 'life' ? 'Life' : 'Mana'}) is behind ${rec.n} (${rec.rec}), which already drops here`; }
        else if (good.length) { state = 'ok'; why = `${have.n} with ${good.map((g) => g.t).join(', ')}`; }
        else { state = 'procurar'; why = `${have.n} is the right tier but has no good affix: look for ${want.map((w) => w.label || w.t).filter(Boolean).slice(0, 2).join(' or ')}`; }
      } else if (it && !have) { state = 'ok'; why = `${it.base}: not in the list (unique); compare by hand`; }
      else if (it === null && !sem) { state = 'procurar'; why = `no ${kind === 'life' ? 'Life' : 'Mana'} Flask equipped`; }
      else { const here = firstReach(steps, rec.lv) === idx; state = here ? 'troca' : 'procurar'; why = here ? `${rec.n} starts dropping in ${zoneOf(steps[idx])}` : 'no character sheet: unknown what you have'; }
      rows.push({ kind, label: kind === 'life' ? 'Life Flask' : 'Mana Flask', state, why, sem,
                  tem: it ? { base: it.base, nome: it.nome, raridade: it.raridade, row: have, mods: hits, good: good.map((g) => g.t) } : null,
                  quer: rec ? { n: rec.n, info: `${rec.rec} ${kind === 'life' ? 'Life' : 'Mana'} · ${rec.dur}s · ${rec.ch} charges`, lv: rec.lv, mods: want, src: req && req.mods && req.mods.length ? 'guia' : 'generico', why: genericWhy(kind, k.kind) } : null,
                  prox: next ? { n: next.n, lv: next.lv, info: `${next.rec} ${kind === 'life' ? 'Life' : 'Mana'}`, step: at >= 0 ? steps[at] : null } : null,
                  aqui: rec ? firstReach(steps, rec.lv) === idx : false });
    });
    const slots = charmSlots(equip, steps, idx);
    const guide = k.charms.length ? k.charms : null;
    const boss = BOSS_CHARM[act]; const bossRow = boss && charmBase(boss.n);
    const plan = [];
    if (bossRow && bossRow.lv <= lv) plan.push({ n: boss.n, why: `${boss.boss} (${boss.why})`, src: 'chefe' });
    CHARM_PLAN.forEach((c) => { const b = charmBase(c.n); if (b && b.lv <= lv && !plan.some((p) => p.n === c.n)) plan.push({ n: c.n, why: c.why, src: 'generico' }); });
    const wantList = guide ? guide.map((g) => ({ n: g.n, why: 'the guide asks for it', src: 'guia', mods: g.mods, unique: g.unique })) : plan;
    const equippedNames = charms.map((c) => String(c.base || '').toLowerCase());
    for (let i = 0; i < slots; i++) {
      const it = charms[i] || null;
      const w = wantList[i] || null; const wb = w && charmBase(w.n);
      const want = w && w.mods && w.mods.length ? wantedMods({ mods: w.mods }, 'charm', k.kind, lv) : genericFams('charm', k.kind).map((f) => modAt(f, lv)).filter(Boolean).map((m) => ({ ...m, src: 'generico' }));
      const hits = hitsOf(it); const good = hits.filter((h) => h.fam && want.some((x) => x.fam === h.fam));
      const missing = guide ? guide.filter((g) => !equippedNames.includes(g.n.toLowerCase()) && (!charmBase(g.n) || charmBase(g.n).lv <= lv)) : [];
      let state = 'procurar', why = '';
      if (sem) { state = 'procurar'; why = w ? `${w.n}: ${w.why}` : 'no character sheet: unknown what you have'; }
      else if (!it) { state = w ? (guide ? 'troca' : 'procurar') : 'procurar'; why = w ? `empty slot: ${w.n} (${w.why})` : 'empty slot'; }
      else if (guide && missing.length && !guide.some((g) => g.n.toLowerCase() === String(it.base).toLowerCase())) { state = 'troca'; why = `${it.base} is not in the guide; missing ${missing.map((m) => m.n).join(', ')}, which already drops`; }
      else if (w && w.n.toLowerCase() === String(it.base).toLowerCase()) { state = 'ok'; why = `${it.base} in place${good.length ? ' with ' + good.map((g) => g.t).join(', ') : ''}`; }
      else if (wantList.some((x) => x.n.toLowerCase() === String(it.base).toLowerCase())) { state = 'ok'; why = `${it.base} is in the plan`; }
      else { state = 'procurar'; why = `${it.base} equipped; suggestion ${w ? w.n + ' (' + w.why + ')' : 'none'}`; }
      const wantRow = w ? { n: w.n, lv: wb ? wb.lv : null, info: wb ? `drops from L${wb.lv} · ${wb.dur}s` : '', why: w.why, src: w.src, mods: want, unique: !!w.unique } : null;
      rows.push({ kind: 'charm', label: `Charm ${i + 1}`, state, why, sem,
                  tem: it ? { base: it.base, nome: it.nome, raridade: it.raridade, mods: hits, good: good.map((g) => g.t) } : null,
                  quer: wantRow, prox: null, aqui: !!(wb && firstReach(steps, wb.lv) === idx) });
    }
    return rows;
  }
  /* Tiers novos que passam a cair neste passo (vida e mana). */
  function newsAt(steps, idx) {
    const out = [];
    ['life', 'mana'].forEach((kind) => tiers(kind).forEach((r) => { if (firstReach(steps, r.lv) === idx) out.push({ kind, ...r }); }));
    tiers('charm').forEach((r) => { if (firstReach(steps, r.lv) === idx) out.push({ kind: 'charm', ...r }); });
    return out;
  }
  const casterOf = (act) => (((window.TIPS || {}).npcs || {})[act] || {}).caster || null;

  function tableHtml(k, steps, idx, lv, equip, act) {
    const rows = table(k, steps, idx, lv, equip, act); const sem = !equip || !equip.length;
    let h = `<table class="gear-tb flask-tb"><colgroup><col style="width:17%"><col style="width:26%"><col style="width:33%"><col style="width:24%"></colgroup><thead><tr><th>Slot</th><th>${sem ? 'Have' : 'Equipped'}</th><th>Look for now</th><th>Next swap</th></tr></thead><tbody>`;
    rows.forEach((r) => {
      let tem;
      if (r.tem) {
        tem = `${esc(r.tem.base)}${r.tem.row && r.tem.row.rec ? ` <span class="muted">(${r.tem.row.rec})</span>` : ''}${r.state === 'troca' ? ' <b class="tag-troca">SWAP</b>' : r.state === 'ok' ? ' <span class="tag-ok">ok</span>' : ''}`;
        const good = new Set(r.tem.good || []);
        (r.tem.mods || []).forEach((m) => { tem += `<div class="era${good.has(m.t) ? ' bom' : ''}" title="${esc(m.t)}">${good.has(m.t) ? '✓ ' : ''}${esc(m.t)}</div>`; });
      } else if (r.state === 'troca') tem = `<b class="tag-troca">SWAP</b><div class="era zona" title="${esc(zoneOf(steps[idx]))}">in <b>${esc(zoneOf(steps[idx]))}</b></div>`;
      else tem = '<span class="muted">—</span>';
      let quer = '<span class="muted">nothing yet</span>';
      if (r.quer) {
        quer = `<b>${esc(r.quer.n)}</b>${r.quer.info ? ` <span class="muted">${esc(r.quer.info)}</span>` : ''}`;
        if (r.kind === 'charm' && r.quer.why) quer += `<div class="gear-desde">${esc(r.quer.src === 'guia' ? 'the guide asks for it' : r.quer.why)}</div>`;
        (r.quer.mods || []).slice(0, 3).forEach((m) => { quer += `<div class="gear-afixo" title="${esc(m.src === 'guia' ? 'the guide asks for this affix' : 'generic guide: tier that rolls at this ilvl')}">${esc(m.t)}</div>`; });
        if (r.aqui && r.kind !== 'charm') quer += '<div class="gear-desde">drops from here</div>';
      }
      const prox = r.prox ? `${esc(r.prox.n)} <span class="muted">L${r.prox.lv}${r.prox.step ? ' · ' + esc(zoneOf(r.prox.step)) : ''}${r.prox.info ? ' · ' + esc(r.prox.info) : ''}</span>` : '<span class="muted">—</span>';
      h += `<tr class="st-${r.state}" title="${esc(r.why)}"><td class="slot">${esc(r.label)}</td><td class="tem">${tem}</td><td class="quer">${quer}</td><td class="prox">${prox}</td></tr>`;
    });
    h += '</tbody></table>';
    return h;
  }
  /* Seção inteira: tiers que chegam nesta zona, a tabela e a fonte dos afixos (guia da build ou genérico). */
  function sectionHtml(k, steps, idx, lv, opts) {
    const o = opts || {}; const cl = o.lineClass || 'it-line'; const act = o.act || (steps[idx] && steps[idx].act) || 1;
    let h = '';
    const news = newsAt(steps, idx);
    if (news.length) {
      const vend = casterOf(act);
      h += `<div class="${cl} gear-swap"><span class="it-new gear">FLASK SWAP</span> ${news.map((n) => `<b>${esc(n.n)}</b>${n.rec ? ` (${n.rec})` : ''}`).join(', ')} ${news.length === 1 ? 'starts' : 'start'} dropping in <b>${esc(zoneOf(steps[idx]))}</b> (ilvl ${lv})${vend ? `; ${esc(vend)} in town also sells it once the shop levels up [VERIFY]` : ''}</div>`;
    }
    h += tableHtml(k, steps, idx, lv, o.equip, act);
    const src = k.src === 'guia' ? 'flasks and charms from the build guide; affixes written in the guide count as its request, the rest is the generic guide' : k.src === 'etapa' ? 'flasks from the Finder stage; affixes from the generic guide' : 'no request from the build: generic guide (method, [VERIFY])';
    const why = ['life', 'mana', 'charm'].map((kd) => genericWhy(kd, k.kind)).join(' · ');
    h += `<div class="${cl} muted small">${esc(src)}. ${esc(why)}. A flask tier drops in areas of level >= its level; the affix is a separate roll.</div>`;
    return h;
  }
  window.FlaskLib = { kit, table, tableHtml, sectionHtml, newsAt, tierAt, nextTier, tierOf, modAt, famOf, charmSlots, wantedMods, LABEL, GENERIC, CHARM_PLAN, BOSS_CHARM };
})();
