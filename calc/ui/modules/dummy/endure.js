// O modo "Aguentar" da aba Dummy: o alvo bate e o personagem (ou um minion) apanha. As contas ficam em guard.js; daqui sai
// só a tela. `ctx` traz de index.js o que os dois modos usam: alvo, motor, textos e desenho.
import { h, fill, num } from '../../js/dom.js';
import { state } from '../../js/state.js';
import { TYPES } from './sim.js';
import { KINDS, defences, engineHit, largest, shifts, Siege, survive, taken } from './guard.js';

const STORE = 'calc-ui:dummy:endure';
const LOG = 120;
const SPREAD = 0.2; // damageSpread de 581 dos 611 monstros de Data/Spectres.lua do PoB
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const only = (type, v) => Object.fromEntries(TYPES.map((x) => [x, x === type ? v : 0]));

export function endure(ctx) {
  const { t, short, typeName, art, target, preview, sheet, MOVE, calm, HERE } = ctx;
  const ui = { hit: 'pob', own: null, type: 'Physical', kind: '', every: 0, who: 'player', leech: false, speed: 1, running: false };
  try { const saved = JSON.parse(localStorage.getItem(STORE) || '{}'); for (const k of ['hit', 'own', 'type', 'kind', 'every', 'leech']) if (saved[k] !== undefined) ui[k] = saved[k]; } catch { /* padrão */ }
  const save = () => { try { const { hit, own, type, kind, every, leech } = ui; localStorage.setItem(STORE, JSON.stringify({ hit, own, type, kind, every, leech })); } catch { /* sem armazenamento */ } };
  const secs = (v) => `${num(Math.round(v * 10) / 10)} s`;

  let el = {}; let damageTable = null;
  let bodies = []; let turns = []; let turnsKey = '';
  let siege = null; let body = null; let raw = null; let spread = 0; let every = 0.7;
  let log = []; let newest = null; let drawn = 0; let odds = null; let oddsKey = 0; let problem = '';
  let last = 0; let frame = 0; let rest = 0; let blow = null; let side = 0;

  // ---------- o golpe ----------

  /** O ataque básico pelos dados do jogo: tabela de dano do nível × variedade × raridade. */
  const basic = (tg) => (damageTable ? damageTable[tg.level - 1] * tg.damage : 0);

  function hitConfig(tg) {
    const kind = ui.kind || tg.config.enemyDamageType || state.build.config?.enemyDamageType || '';
    const fixed = ui.hit === 'basic' ? only(ui.type, basic(tg)) : ui.hit === 'own' ? ui.own : null;
    return { ...(kind && kind !== 'DamageOverTime' ? { enemyDamageType: kind } : { enemyDamageType: 'Average' }),
      ...(fixed ? Object.fromEntries(TYPES.map((x) => [`enemy${x}Damage`, fixed[x] || 0])) : {}), ...(ui.every > 0 ? { enemySpeed: ui.every * 1000 } : {}) };
  }

  const run1 = (config) => {
    const r = preview((b) => { b.config = { ...b.config, ...config }; });
    return [r.player, ...(r.minions || [])].map((x) => x?.output || x || {});
  };

  function measure() {
    problem = ''; siege = null; body = null; bodies = [];
    const tg = target();
    try {
      if (state.result && ctx.ready()) {
        const config = hitConfig(tg);
        const outs = run1(config);
        // "Taken as" depende da build e do alvo, não do golpe: as seis contas só se repetem quando um dos dois muda.
        const key = ctx.key();
        if (key !== turnsKey) { turns = shifts((c) => run1({ ...config, ...c })); turnsKey = key; }
        const names = state.result.minions || [];
        bodies = outs.map((out, i) => ({ id: i ? `minion:${i - 1}` : 'player', name: i ? names[i - 1]?.name || `Minion ${i}` : t('Você'), out, d: defences(out, { kind: config.enemyDamageType, shift: turns[i] }) }));
        if (!bodies.find((b) => b.id === ui.who)?.d) ui.who = 'player';
        body = bodies.find((b) => b.id === ui.who && b.d) || null;
      }
    } catch (e) { problem = String(e?.message || e); }
    if (body) {
      // O golpe do motor traz a média do crítico; a luta sorteia o crítico, então parte do golpe sem ele.
      const { out } = body;
      const mean = out.EnemyCritEffect || 1;
      raw = Object.fromEntries(Object.entries(engineHit(out)).map(([k, v]) => [k, v / mean]));
      every = out.enemySkillTime || ui.every || 0.7;
      spread = ui.hit === 'basic' ? SPREAD : 0;
    }
    restart();
    drawControls(tg);
  }

  function restart() {
    run(false);
    siege = body ? new Siege(body.d, raw, { every, spread, leech: ui.leech }) : null;
    log = []; newest = null; drawn = 0; rest = 0; blow = null; odds = null;
    fill(el.floats); el.stage.classList.remove('dm-dead');
    for (const b of [el.play, el.one]) b.disabled = !siege || !(sum(raw) > 0);
    draw(); drawDummy();
    // A previsão são centenas de vidas simuladas: depois de a tela aparecer.
    const mine = ++oddsKey;
    if (siege && sum(raw) > 0) setTimeout(() => {
      if (mine !== oddsKey) return;
      const opts = { every, spread, leech: ui.leech };
      odds = { with: survive(body.d, raw, opts, { lives: 150, most: 300 }), without: survive(body.d, raw, { ...opts, recover: false }, { lives: 150, most: 300 }) };
      drawReadings();
    }, 30);
  }

  // ---------- o tempo ----------

  function run(on) {
    ui.running = Boolean(on && siege && sum(raw) > 0);
    if (el.play) el.play.textContent = ui.running ? t('Pausar') : t('Aguentar');
    cancelAnimationFrame(frame);
    last = performance.now();
    if (ui.running || blow) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    if (!ctx.visible()) { run(false); return; }
    const real = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (ui.running) {
      if (siege.dead) { rest -= real; if (rest <= 0) { siege.revive(); el.stage.classList.remove('dm-dead'); } } else show(siege.step(real * ui.speed));
      draw();
    }
    drawDummy();
    if (ui.running || blow) frame = requestAnimationFrame(tick);
  }

  function oneHit() {
    run(false);
    if (siege.dead) { siege.revive(); el.stage.classList.remove('dm-dead'); }
    show(siege.step(siege.next - siege.time + 1e-9));
    drawn = 0; draw(); run(false);
  }

  function show(events) {
    for (const e of events) {
      log.unshift(e);
      if (e.death) { float(t('Morto'), 'dm-f-death'); el.stage.classList.add('dm-dead'); rest = 1.4; continue; }
      strikeAt(e);
      if (e.missed) float('Evade', 'dm-f-word');
      else {
        if (e.blocked) float('Block', 'dm-f-word');
        if (e.deflected) float('Deflect', 'dm-f-word');
        if (e.total > 0) float(`−${short(e.total)}`, `dm-type dm-${top(e.amount).toLowerCase()}${e.crit ? ' dm-f-crit' : ''}`);
        if (!calm.matches && e.total > 0) el.hurt.animate([{ opacity: Math.min(1, 0.25 + e.total / body.d.life) }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
      }
    }
    log.length = Math.min(log.length, LOG);
  }

  const top = (o) => TYPES.reduce((a, b) => ((o[b] || 0) > (o[a] || 0) ? b : a));
  let lane = 0;
  function float(text, cls) {
    while (el.floats.children.length > 9) el.floats.firstChild.remove();
    lane = (lane + 1) % 5;
    const node = h('span', { class: cls, style: `left:${[50, 24, 76, 37, 63][lane]}%;margin-bottom:${[0, 34, 34, 68, 68][lane]}px` }, text);
    el.floats.append(node);
    setTimeout(() => node.remove(), 1300);
  }

  // ---------- o boneco batendo ----------

  function strikeAt() {
    side = 1 - side;
    blow = { side: side ? 'left' : 'right', at: performance.now() };
    if (!calm.matches) el.lunge.animate([{ transform: 'none' }, { transform: 'translateY(2.5%) scale(1.13)', offset: 0.3 }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }

  function drawDummy() {
    const image = blow && !calm.matches && sheet(`whole-${blow.side}`);
    const n = blow ? Math.floor((performance.now() - blow.at) / 1000 * MOVE.fps) : 0;
    if (blow && n >= MOVE.frames) blow = null;
    const on = Boolean(blow && image);
    el.body.classList.toggle('dm-moving', on);
    if (!on) return;
    const w = image.width / MOVE.columns; const hh = image.height / Math.ceil(MOVE.frames / MOVE.columns);
    if (el.moves.width !== w) { el.moves.width = w; el.moves.height = hh; }
    const c = el.moves.getContext('2d');
    c.clearRect(0, 0, w, hh);
    c.drawImage(image, (n % MOVE.columns) * w, Math.floor(n / MOVE.columns) * hh, w, hh, 0, 0, w, hh);
  }

  // ---------- controles ----------

  const from = (tg) => {
    if (ui.hit === 'pob') return t('O golpe padrão do PoB para este tipo de alvo: os cinco tipos de uma vez, feito para comparar builds. Não é o golpe de um monstro. Se você escreveu o dano na Config, vale o seu.');
    if (ui.hit === 'own') return t('O golpe que você escreveu. Serve para um golpe que você mediu no jogo.');
    return `${tg.name}: ${num(damageTable?.[tg.level - 1])} (${t('tabela do nível')} ${tg.level}) × ${num(tg.damage)} (${t('variedade e raridade')}) = ${num(Math.round(basic(tg)))}, ${t('20% para mais ou para menos.')} ${t('É o ataque básico. As skills dos bosses batem mais, e o dano delas não está nos nossos dados.')}`;
  };

  function drawControls(tg = target()) {
    const pressed = (box, key, value) => { for (const b of box.children) b.setAttribute('aria-checked', String(b.dataset[key] === String(value))); };
    pressed(el.hits, 'hit', ui.hit); pressed(el.speeds, 'speed', ui.speed);
    el.source.textContent = from(tg);
    el.own.hidden = ui.hit !== 'own'; el.typeRow.hidden = ui.hit !== 'basic'; el.type.value = ui.type;
    if (ui.hit === 'own') for (const x of TYPES) el.inputs[x].value = Math.round(ui.own?.[x] || 0);
    el.kind.value = ui.kind;
    el.every.value = ui.every || ''; el.every.placeholder = num(every);
    el.name.textContent = tg.name; el.stage.dataset.rank = tg.rank;
    fill(el.who, bodies.length ? bodies.map((b) => h('label', { class: `dm-who${b.d ? '' : ' dm-silent'}` },
      b.d ? h('input', { type: 'radio', name: 'dmWho', checked: b.id === ui.who, onchange: () => { ui.who = b.id; measure(); } }) : h('span'), art(b),
      h('span', {}, h('b', {}, b.name), h('small', {}, b.d ? [`Life ${num(Math.round(b.d.life))}`, b.d.es > 0 ? ` · ES ${num(Math.round(b.d.es))}` : ''] : /squire/i.test(b.name) ? t('Não calculado: a Life base do Squire não é conhecida.') : t('Não calculado: o motor não dá a defesa dele.')))))
      : h('p', { class: 'hint' }, problem || t('Carregue uma build na Calculadora.')));
    const leech = body && Object.values(body.d.leech).some((v) => v > 0);
    el.leech.checked = ui.leech && leech; el.leech.disabled = !leech;
    el.leechNote.textContent = leech ? t('Só conta enquanto você acerta golpes: marque se está batendo ao mesmo tempo.') : t('Leech não calculado nesta build: o motor não deu a taxa.');
  }

  // ---------- leituras ----------

  const res = [['life', 'Life'], ['es', 'Energy Shield'], ['mana', 'Mana']];

  function draw() {
    const p = siege?.pools; const d = body?.d;
    // No motor todo minion tem 1 de Mana: não é reserva, o globo some.
    for (const [k, name] of res) {
      const max = d?.[k] > 1 || k === 'life' ? d?.[k] || 0 : 0; const now = p ? Math.max(0, p[k]) : 0;
      el[`${k}Fill`].style.height = `${max ? Math.min(100, now / max * 100) : 0}%`;
      const text = max ? `${num(k === 'life' && now > 0 ? Math.max(1, Math.round(now)) : Math.round(now))} / ${num(Math.round(max))}` : '';
      el[`${k}Text`].textContent = text; el[`${k}Text`].parentNode.hidden = !max;
      el[`${k}Text`].parentNode.title = text ? `${name}: ${text}` : '';
    }
    drawReadings();
    drawLog();
  }

  const row = (k, v) => [h('dt', {}, k), h('dd', {}, v)];
  const bar = (label, value, of, cls = '', text = '') => h('div', { class: 'dm-bar' }, h('span', {}, label),
    h('span', { class: 'dm-track' }, h('i', { class: cls, style: `width:${of > 0 ? Math.max(0, Math.min(100, value / of * 100)) : 0}%` })), h('b', {}, text));

  let readAt = 0;
  function drawReadings() {
    const now = performance.now();
    if (ui.running && now - readAt < 120) return;
    readAt = now;
    if (!siege) { el.big.textContent = '—'; el.bigNote.textContent = ''; for (const k of ['facts', 'max', 'weak', 'stops', 'heals', 'sinks']) fill(el[k]); return; }
    const s = siege; const { d, out } = body;
    const never = odds?.with.safe === 1;
    el.big.textContent = !odds ? '…' : never ? '∞' : num(Math.round(odds.with.blows * 10) / 10);
    el.bigNote.textContent = !odds ? '' : never ? t('não morre em 300 golpes') : `${t('em média')}, ${secs(odds.with.seconds)}`;
    const mean = taken(d, raw).amount; const size = sum(raw);
    const mix = largest(d, raw) || 0;
    // `largest` fala do dano antes do multiplicador do inimigo (Enfeeble...), como o motor; aqui se compara com o golpe já com ele.
    const now1 = TYPES.reduce((x, y) => x + raw[y] / (d.enemy[y] || 1), 0);
    fill(el.facts,
      row(t('Golpe'), `${short(size)} → ${short(sum(mean))}`),
      row(t('Um a cada'), secs(every)),
      row(t('Sem recuperação'), !odds ? '…' : odds.without.safe === 1 ? '∞' : `${num(Math.round(odds.without.blows * 10) / 10)} ${t('golpes')}`),
      odds && odds.with.safe > 0 && !never ? row(t('Vidas que passam de 300 golpes'), `${Math.round(odds.with.safe * 100)}%`) : null,
      row(t('Motor, com a fração do último golpe'), out.TotalNumberOfHits === undefined ? t('não calculado') : `${num(Math.round(out.TotalNumberOfHits * 10) / 10)} ${t('golpes')}`),
      out.TotalEHP === undefined ? null : row('Total EHP', short(out.TotalEHP)),
      s.lives.length ? row(t('Mortes'), `${num(s.lives.length)} (${num(Math.round(s.lives.reduce((a, b) => a + b.blows, 0) / s.lives.length * 10) / 10)} ${t('golpes')})`) : null,
      row(t('Tempo'), secs(s.time)), row(t('Dano que chegou'), short(s.incoming)), row(t('Dano que passou'), short(s.damage)));

    const max = TYPES.map((x) => [x, out[`${x}MaximumHitTaken`]]);
    const known = max.filter(([, v]) => v > 0);
    const most = Math.max(...known.map(([, v]) => v), 1);
    const weak = known.length ? known.reduce((a, b) => (b[1] < a[1] ? b : a)) : null;
    fill(el.max, max.map(([x, v]) => bar(typeName(x), v || 0, most, `dm-${x.toLowerCase()}`, v === undefined ? t('não calculado') : num(v))));
    const kills = now1 >= mix;
    fill(el.weak, weak ? h('p', { class: 'dm-verdict' }, t('Ponto mais fraco'), ': ', typeName(weak[0]), ` (${num(weak[1])})`) : null,
      size > 0 && Number.isFinite(mix) ? h('p', { class: kills ? 'dm-verdict dm-kills' : 'dm-verdict' }, kills ? t('Este golpe mata de uma vez, se acertar.') : `${t('Este golpe é')} ${Math.round(now1 / mix * 100)}% ${t('do maior que você aguenta com esta mistura de tipos')} (${short(mix)}).`,
        d.crit > 0 && !kills && now1 * d.critMore >= mix ? ` ${t('O crítico dele mata.')}` : '') : null);

    const stops = [['Evade', s.tally.evade, s.counts.evade], ['Block', s.tally.block, s.counts.block], ['Deflect', s.tally.deflect, s.counts.deflect], ['Armour', s.tally.armour], ['Resistance', s.tally.resist], [t('Outros modificadores'), s.tally.other], ['Avoid', s.tally.avoid],
      [t('Passou'), s.damage]].filter(([n, v]) => Math.abs(v) > 0.5 || n === t('Passou'));
    fill(el.stops, s.incoming ? stops.map(([n, v, times]) => bar(n, v, s.incoming, n === t('Passou') ? 'dm-through' : '', h('span', { title: times ? `${num(times)}/${num(s.blows)} ${t('golpes')}` : null }, `${num(Math.round(v / s.incoming * 1000) / 10)}%`))) : h('p', { class: 'hint' }, t('Nenhum golpe ainda.')));
    const sinks = [['Life', 'life'], ['Energy Shield', 'es'], ['Mana', 'mana'], ['Runic Ward', 'ward'], ['Guard', 'guard'], [t('Aliado'), 'ally'], [t('Life adiada'), 'later']].filter(([, k]) => s.used[k] > 0.5);
    fill(el.sinks, sinks.length ? sinks.map(([n, k]) => bar(n, s.used[k], s.damage, `dm-sink-${k}`, `${num(Math.round(s.used[k] / s.damage * 1000) / 10)}%`)) : h('p', { class: 'hint' }, t('Nenhum golpe ainda.')));

    const rate = (v) => `${num(Math.round(v * 10) / 10)}/s`;
    const recoups = [['Life', d.recoup.life], ['Mana', d.recoup.mana], ['Energy Shield', d.recoup.es]].flatMap(([n, r]) => [r.all > 0 ? row(`${n} Recoup`, `${num(r.all * 100)}% / ${num(r.seconds)} s`) : null, ...TYPES.filter((x) => r.typed[x] > 0).map((x) => row(`${n} Recoup (${x})`, `${num(r.typed[x] * 100)}% / ${num(r.seconds)} s`))]);
    fill(el.heals, h('dl', { class: 'dm-facts' },
      row('Life Regen', out.LifeRegenRecovery === undefined ? t('não calculado') : rate(d.regen.life)),
      d.mana && Math.max(...Object.values(d.mom)) > 0 ? row('Mana Regen', rate(d.regen.mana)) : null,
      d.es > 0 ? [row('ES Recharge', d.recharge ? `${rate(d.recharge)}, ${t('após')} ${secs(d.delay)}` : '0'), d.regen.es ? row('ES Regen', rate(d.regen.es)) : null] : null,
      recoups, ui.leech ? res.map(([k, n]) => (d.leech[k] > 0 ? row(`${n} Leech`, rate(d.leech[k])) : null)) : null,
      s.time > 0 ? row(t('Recuperou na luta'), res.filter(([k]) => s.healed[k] > 0.5).map(([k, n]) => `${n} ${short(s.healed[k])}`).join(' · ') || '0') : null));
    // A reserva que o motor soma e a que a luta sabe gastar têm de ser a mesma; se não forem, dizer.
    const off = TYPES.filter((x) => out[`${x}MaximumHitTaken`] > 0 && Math.abs(largest(d, { [x]: 1 }) / out[`${x}MaximumHitTaken`] - 1) > 0.02 && Math.abs(largest(d, { [x]: 1 }) - out[`${x}MaximumHitTaken`]) > 2);
    el.differs.hidden = !off.length;
    el.differs.textContent = off.length ? `${t('Atenção: nesta build a luta e o motor divergem no maior golpe de')} ${off.join(', ')}. ${t('Vale o número do motor, na lista acima.')}` : '';
  }

  // ---------- histórico ----------

  const outcome = (e) => (e.missed ? 'Evade' : [e.blocked && 'Block', e.deflected && 'Deflect', e.crit && t('crítico')].filter(Boolean).join(' · ') || t('Acertou'));

  function detail(e) {
    const line = (k, v) => (Math.abs(v) >= 0.5 ? h('li', {}, k, ' ', h('b', {}, short(v))) : null);
    const parts = (o) => TYPES.filter((x) => o[x] >= 0.5).map((x) => h('span', {}, typeName(x), ' ', short(o[x])));
    return h('div', { class: 'dm-detail' }, h('p', {}, h('span', {}, t('Chegou')), parts(e.raw)),
      e.missed ? h('p', {}, t('Não acertou.')) : [
        h('p', {}, h('span', {}, t('Passou')), e.total >= 0.5 ? parts(e.amount) : '0'),
        h('ul', {}, line(t('Armour parou'), e.stopped.armour), line(t('Resistance parou'), e.stopped.resist), line(t('Outros modificadores'), e.stopped.other), line(t('Block parou'), e.stopped.block || 0), line(t('Deflect parou'), e.stopped.deflect || 0), line(t('Avoid parou'), e.stopped.avoid || 0),
          line(t('Saiu do Energy Shield'), e.used.es), line(t('Saiu da Mana'), e.used.mana), line(t('Saiu do Runic Ward'), e.used.ward), line(t('Saiu do Guard'), e.used.guard), line(t('Saiu do aliado'), e.used.ally), line(t('Saiu da Life'), e.used.life), line(t('Life adiada'), e.used.later), line(t('Sobrou depois da morte'), e.overkill))]);
  }

  function hitRow(e) {
    if (e.death) return h('li', { class: 'dm-fell' }, `${t('Morto')} · ${num(e.blows)} ${t('golpes')}, ${secs(e.seconds)}`);
    const li = h('li', {});
    const button = h('button', { type: 'button', class: `dm-hit dm-took${e.crit ? ' dm-crit' : ''}`, 'aria-expanded': 'false', onclick: () => {
      const open = li.querySelector('.dm-detail');
      button.setAttribute('aria-expanded', String(!open));
      if (open) open.remove(); else { run(false); li.append(detail(e)); }
    } },
    h('time', {}, `${e.time.toFixed(1)} s`), h('span', { class: 'dm-by' }, h('span', {}, outcome(e))),
    h('span', { class: 'dm-left' }, e.missed ? '' : `Life ${short(Math.max(0, e.after.life))}${body?.d.es > 0 ? ` · ES ${short(e.after.es)}` : ''}`),
    e.missed || e.total < 0.5 ? h('b', { class: 'dm-none' }, '0') : h('b', { class: `dm-type dm-${top(e.amount).toLowerCase()}` }, `−${short(e.total)}`));
    li.append(button);
    return li;
  }

  function drawLog() {
    const now = performance.now();
    if (ui.running && drawn && now - drawn < 300) return;
    drawn = now;
    if (!log.length) fill(el.log, h('li', { class: 'hint' }, t('Nenhum golpe ainda.')));
    else {
      const at = newest ? log.indexOf(newest) : -1;
      const fresh = (at < 0 ? log : log.slice(0, at)).map(hitRow);
      if (at < 0) fill(el.log, fresh); else el.log.prepend(...fresh);
      while (el.log.children.length > LOG) el.log.lastChild.remove();
    }
    newest = log[0] || null;
  }

  // ---------- montar ----------

  function fit() { ctx.fit(el.stage, el.body); }

  /** Devolve as três colunas; `slot` recebe os controles do alvo, que os dois modos dividem. */
  function build() {
    const radio = (label, items, data, click) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, items.map(([id, name]) => h('button', { type: 'button', role: 'radio', dataset: { [data]: id }, onclick: () => click(id) }, name)));
    const change = (f) => { const go = ui.running; f(); save(); measure(); run(go); };
    const picture = (name) => h('img', { src: new URL(`img/${name}.webp`, HERE).href, alt: '', class: `dm-${name}`, draggable: false });
    const inputs = Object.fromEntries(TYPES.map((x) => [x, h('input', { type: 'number', min: 0, step: 100, id: `dmOwn${x}`, onchange: (e) => change(() => { ui.own = { ...ui.own, [x]: Math.max(0, Number(e.target.value) || 0) }; }) })]));
    const globe = (k, label) => { el[`${k}Fill`] = h('i'); el[`${k}Text`] = h('span'); return h('div', { class: `dm-globe dm-globe-${k}` }, h('div', { class: 'dm-glass', 'aria-hidden': 'true' }, el[`${k}Fill`]), h('b', {}, label), el[`${k}Text`]); };
    Object.assign(el, {
      slot: h('div'), inputs, source: h('p', { class: 'hint' }), who: h('div', { class: 'dm-list' }),
      hits: radio(t('O golpe'), [['pob', 'PoB'], ['basic', t('Básico')], ['own', t('Meu')]], 'hit', (id) => change(() => {
        if (id === 'own' && !ui.own) ui.own = Object.fromEntries(TYPES.map((x) => [x, Math.round(raw?.[x] || 0)]));
        ui.hit = id;
      })),
      own: h('div', { class: 'dm-form dm-own' }, TYPES.map((x) => [h('label', { for: `dmOwn${x}` }, typeName(x)), inputs[x]])),
      type: h('select', { id: 'dmHitType', onchange: (e) => change(() => { ui.type = e.target.value; }) }, TYPES.map((x) => h('option', { value: x }, x))),
      kind: h('select', { id: 'dmKind', onchange: (e) => change(() => { ui.kind = e.target.value; }) }, h('option', { value: '' }, t('Como na Config')), KINDS.map((k) => h('option', { value: k }, k === 'Average' ? t('Média dos quatro') : k === 'SpellProjectile' ? 'Spell Projectile' : k))),
      every: h('input', { id: 'dmEvery', type: 'number', min: 0.05, step: 0.1, onchange: (e) => change(() => { const v = Number(e.target.value); ui.every = v > 0 ? Math.max(0.05, v) : 0; }) }),
      leech: h('input', { type: 'checkbox', onchange: (e) => change(() => { ui.leech = e.target.checked; }) }), leechNote: h('p', { class: 'hint' }),
      speeds: radio(t('Velocidade do tempo'), [1, 2, 5, 10].map((v) => [v, `${v}×`]), 'speed', (v) => { ui.speed = v; drawControls(); }),
      play: h('button', { type: 'button', class: 'primary', onclick: () => run(!ui.running) }, t('Aguentar')), one: h('button', { type: 'button', onclick: oneHit }, t('Um golpe')),
      moves: h('canvas', { 'aria-hidden': 'true', class: 'dm-moves' }), name: h('strong'), floats: h('div', { class: 'dm-floats', 'aria-hidden': 'true' }), hurt: h('i', { class: 'dm-hurt', 'aria-hidden': 'true' }),
      log: h('ol', { class: 'dm-log dm-endure' }), stops: h('div'), sinks: h('div'), big: h('strong'), bigNote: h('small'), facts: h('dl', { class: 'dm-facts' }), max: h('div', { class: 'dm-maxes' }), weak: h('div'), heals: h('div'), differs: h('p', { class: 'hint dm-kills', hidden: true }),
    });
    el.typeRow = h('div', { class: 'dm-form' }, h('label', { for: 'dmHitType' }, t('Tipo')), el.type);
    el.body = h('div', { class: 'dm-body' }, picture('whole'), el.moves);
    el.lunge = h('div', { class: 'dm-lunge' }, el.body);
    const scene = h('div', { class: 'dm-scene', 'aria-hidden': 'true' }, picture('stage'), h('i', { class: 'dm-torch' }), h('i', { class: 'dm-torch dm-right' }), el.lunge);
    el.stage = h('div', { class: 'dm-stage dm-taking' }, scene, h('div', { class: 'dm-plate' }, el.name), el.hurt, el.floats,
      h('div', { class: 'dm-globes' }, h('div', {}, globe('life', 'Life'), globe('es', 'Energy Shield')), globe('mana', 'Mana')));
    new ResizeObserver(fit).observe(el.stage);
    return [
      h('section', { class: 'pane dm-controls' }, el.slot,
        h('h2', {}, t('O golpe')), h('div', { class: 'dm-list' }, el.hits, el.typeRow, el.own), el.source,
        h('div', { class: 'dm-form dm-wide' }, h('label', { for: 'dmKind' }, t('Chega como')), el.kind, h('label', { for: 'dmEvery' }, t('Um a cada (s)')), el.every),
        h('h2', {}, t('Quem apanha')), el.who,
        h('h2', {}, t('Leech')), h('label', {}, el.leech, ' ', t('Contar leech')), el.leechNote),
      h('section', { class: 'pane dm-middle' }, el.stage,
        h('div', { class: 'dm-actions' }, el.play, el.one, h('button', { type: 'button', onclick: restart }, t('Zerar')), el.speeds),
        h('p', { class: 'hint dm-note' }, t('Cada golpe sorteia evade, block, deflect e crítico com as chances do motor, e passa pelas mesmas fórmulas dele. Não é uma medição do jogo.')),
        h('div', { class: 'dm-past' },
          h('section', {}, h('h2', {}, t('O que parou o dano')), el.stops, h('h2', {}, t('De onde saiu o que passou')), el.sinks),
          h('section', {}, h('h2', {}, t('Histórico de golpes')), el.log, h('p', { class: 'hint' }, t('Clique num golpe para pausar e ver o que parou cada parte dele.'))))),
      h('section', { class: 'pane dm-readings', 'aria-label': t('Leituras') },
        h('h2', {}, t('Golpes até morrer')), h('div', { class: 'dm-dps' }, el.big, el.bigNote), el.facts,
        h('h2', {}, t('Maior golpe que aguenta, por tipo')), el.max, el.weak, el.differs,
        h('p', { class: 'hint' }, t('Com tudo cheio e sem evadir nem bloquear: é o Maximum Hit Taken do motor. A Armour vale menos quanto maior o golpe, e a conta já inclui isso.')),
        h('h2', {}, t('Recuperação')), el.heals,
        h('h2', {}, t('Fora da conta')), h('ul', { class: 'dm-outside' }, [t('Dodge roll, posição e movimento'), t('Flasks e charms usados na luta'), t('Modificadores de mapa e de monstro raro'), t('Skills próprias de cada boss: sem dano nos dados'), t('Ailments, stun e dano contínuo que o golpe causa'), t('Vida ganha ao bloquear')].map((x) => h('li', {}, x)))),
    ];
  }

  return {
    build, measure, run, slot: () => el.slot, get running() { return ui.running; },
    table(list) { damageTable = list; },
    forget() { turnsKey = ''; },
  };
}
