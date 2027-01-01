import { h, fill } from '../../js/dom.js';
import { lang, locale } from '../../js/i18n.js';
import { number } from './map-lot.js';
import { readSword } from './sword-read.js';
import { phases, checkSword, expense } from './sword-plan.js';

const t = (pt, en) => lang === 'pt' ? pt : en;
const page = 'https://www.youtube.com/watch?v=RWtQvhr0n24&t=';
const stamp = secs => Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2,'0');
const anchor = (label, href) => h('a', { href, target:'_blank', rel:'noopener noreferrer' }, label);
const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 5 });
const div = n => n == null ? '—' : nf.format(n) + ' div';
const scripts = {
  base: [
    t('Preparar a base', 'Prepare the base'),
    'Greatsword · ilvl 82+ · 30% · 3 sockets',
    t('O nível 82 libera Merciless. Para copiar o exemplo, procure uma base sem corrupção com o terceiro encaixe. Confira a qualidade antes de investir.', 'Item level 82 unlocks Merciless. To match the example, look for an uncorrupted three-socket base. Check quality before investing.'),
    t('20% e dois encaixes são os limites comuns. Passar de 20% com Vaal Blacksmith’s Infuser pode corromper a peça. Faça isso só se puder perder a base. Para revenda, cote também a base sem alterações.', '20% and two sockets are the usual limits. Vaal Blacksmith’s Infuser above 20% can corrupt it. Only risk expendable bases. For resale, also price the untouched base.'),
  ],
  flat: [
    t('Físico adicionado', 'Flat physical'),
    'Flaring · T1 · 34–51 to 58–86',
    t('Na base normal, o autor começa com Perfect Orb of Transmutation. Confira o tier antes de aperfeiçoar os dois valores de dano com Divine.', 'On a normal base the author starts with Perfect Orb of Transmutation. Verify the tier before perfecting both damage rolls with Divines.'),
    t('Se falhar, separe a base e recalcule o custo. Divine muda valores dentro do tier. A fratura vai fixar esses valores.', 'On a miss, set the base aside and recalculate. Divine rerolls within the tier. Fracturing will lock those values.'),
  ],
  fracture: [
    t('Fraturar o físico adicionado', 'Fracture flat physical'),
    t('Rara · 4 afixos fraturáveis · Flaring T1', 'Rare · 4 fracturable affixes · Flaring T1'),
    t('Com o Flaring pronto, complete a peça mágica e use Regal. Preencha vagas com Exalted até ter quatro afixos elegíveis. Em uma peça cara, confira a prévia de Fracturing Orb com Hinekora’s Lock.', 'With Flaring secured, complete the magic item and use Regal. Fill open slots with Exalted to reach four eligible mods. For expensive items, preview Fracturing Orb with Hinekora’s Lock.'),
    t('Conte só os fraturáveis. Desecrated fica fora. A escolha é aleatória. Se a prévia errar, pare. Qualquer alteração invalida a prévia. Com outra fratura, reavalie a peça.', 'Count only fracturable affixes. Exclude Desecrated. The choice is random. Stop on a bad preview. Any modification invalidates it. Reassess if a different mod is fractured.'),
  ],
  pct: [
    t('Físico percentual', 'Increased physical'),
    'Merciless · T1 · 170–179%',
    t('Com Flaring T1 fraturado e os outros mods descartáveis, tente Greater Chaos Orb. Confira o resultado de cada tentativa. Ao atingir Merciless, preserve-o.', 'With fractured T1 Flaring and disposable remaining mods, try Greater Chaos Orb. Check each result. Protect Merciless once rolled.'),
    t('Chaos pode remover outro mod valioso. Se vier primeiro o híbrido ou um sufixo útil, pare e reavalie. O autor relata 2.800 tentativas nesta etapa.', 'Chaos can remove a valuable mod. If you hit hybrid or a useful suffix first, stop and reassess. The author reports 2,800 attempts on this step.'),
  ],
  hybrid: [
    t('Físico híbrido', 'Hybrid physical'),
    'Dictator’s · T1 · 75–79% + 175–200 Accuracy',
    t('O híbrido ocupa um prefixo. Confira o nível exigido de cada afixo removível. O autor combina Omen of Whittling com Chaos para remover o de nível mais baixo.', 'Hybrid takes one prefix. Check the required level of every removable mod. The author pairs Omen of Whittling with Chaos to remove the lowest-level one.'),
    t('Avance só se o menor nível for único, descartável e houver como entrar o prefixo. Empate ou nível desconhecido exige revisão. O total físico pode somar dois prefixos.', 'Proceed only with a unique, disposable lowest-level mod and room for a prefix. Review ties and unknown levels. Total physical may combine two prefixes.'),
  ],
  suffix: [
    t('Rage e velocidade', 'Rage and speed'),
    'T1 · +13–18 Maximum Rage · 26–28% Attack Speed',
    t('Confirme os três prefixos. O sexto mod veio como Rage por sorte ao usar Exalted. O autor buscou velocidade com Whittling e Perfect Chaos.', 'Verify all three prefixes. The sixth mod rolled Rage by luck on an Exalted. The author pursued speed with Whittling and Perfect Chaos.'),
    t('Exalted requer vaga. Rage T1 tem nível 75 e pode ser removido. Revise o menor nível a cada tentativa e pare se um alvo ficar exposto.', 'Exalted needs room. T1 Rage is level 75 and can be removed. Recheck the lowest level each time and stop if a target is exposed.'),
  ],
  magnitude: [
    t('Quarto sufixo', 'Fourth suffix'),
    'of Destruction · 10–15% · Physical',
    t('Confirme Serle’s Triumph para a vaga de sufixo e Thrud’s Might para habilitar o mod. Confira as runas instaladas e os encaixes livres antes de usar. Procure a magnitude dos modificadores físicos explícitos.', 'Check Serle’s Triumph for the suffix slot and Thrud’s Might to unlock the mod. Check installed runes and available sockets before use. Look for explicit physical modifier magnitude.'),
    t('Ambas ficam presas. O mod continua aleatório. Se vier +5 Melee primeiro, preserve-o. Destruction tem nível 65 e pode ser o próximo alvo do Whittling.', 'Both are socket-bound. The mod is still random. Keep +5 Melee if it comes first. Destruction is level 65 and may be removed next by Whittling.'),
  ],
  melee: [
    t('Revelar +5 Melee', 'Reveal +5 Melee'),
    '+5 to Level of all Melee Skills',
    t('Com sufixo livre, prefixos completos e sem Desecrated, confira Jawbone e revele no Well of Souls. Se já há um Desecrated pendente, revele primeiro.', 'With one open suffix, full prefixes and no Desecrated mod, check Jawbone and reveal at the Well of Souls. Reveal a pending Desecrated mod first.'),
    t('Peça cheia pode perder um mod. Só remova um Desecrated indesejado já identificado, com Omen of Light ativo e Orb of Annulment. Confira antes de repetir.', 'A full item risks losing a mod. Only remove a confirmed unwanted Desecrated mod with Omen of Light active and Orb of Annulment. Verify before retrying.'),
  ],
  finish: [
    t('Avaliar e parar', 'Review and stop'),
    t('Confira os sete mods e o preço da peça atual', 'Verify all seven mods and the current item price'),
    t('Compare quanto a peça vale agora com o custo de aperfeiçoar os rolls. Divine pode piorar os valores variáveis. Para revenda, pare se o ganho provável não pagar o risco.', 'Compare the as-is value to the cost of perfecting the rolls. Divine may lower unlocked values. For resale, stop if the likely gain does not cover the risk.'),
    t('No resumo aos 47:10, o autor descreve um projeto da comunidade com muita sorte. Os custos e as tentativas daquele vídeo não estimam o seu retorno.', 'In the 47:10 recap, the author describes a lucky community project. The costs and attempts in this video do not predict your return.'),
  ],
};
const stops = {
  type: t('Cole uma Greatsword identificada e não única em inglês.', 'Paste an identified non-unique Greatsword in English.'),
  sealed: t('Peça selada. Pare este roteiro.', 'Sealed item. Stop this route.'),
  level: t('Confirme ilvl 82 ou mais para todos os alvos.', 'Verify item level 82 or higher for all targets.'),
  wrongFracture: t('Há marca de fratura sem confirmação de Flaring T1 fraturado. Confira manualmente.', 'Fracture detected without confirmed fractured T1 Flaring. Verify manually.'),
  unknown: t('Confira os prefixos no texto avançado e os mods que podem sair. Evite Chaos enquanto houver dúvida.', 'Check advanced prefixes and removable mods. Avoid Chaos while uncertain.'),
  slot: t('Confirme uma vaga de sufixo e a situação do Desecrated antes de usar outro osso.', 'Verify an open suffix and the Desecrated status before using another bone.'),
  four: t('Antes de fraturar, confirme quatro afixos fraturáveis na peça rara.', 'Verify four eligible modifiers on a rare before fracturing.'),
  protect: t('Há mods valiosos a proteger. Não repita Chaos antes de reavaliar os afixos removíveis.', 'Valuable rolls at risk. Reassess removable mods before using Chaos again.'),
};

export async function open(host) {
  document.head.append(h('link', { rel:'stylesheet', href:new URL('sword-guide.css', import.meta.url).href }));
  const data = await fetch(new URL('../farm/data/prices.json', import.meta.url), { cache:'no-cache' })
    .then(r => r.ok ? r.json() : null).catch(() => null);
  const storage = 'calc-ui:craft:greatsword:1:' + (data?.league || 'offline');
  let log = { rows: [], budget: '' }, stage = 0, result = null;
  try {
    const old = JSON.parse(localStorage.getItem(storage));
    if (Array.isArray(old?.rows) && old.rows.every(r => phases[r?.step] && number(r.qty) > 0 && number(r.unit) > 0)) log = old;
  } catch { /* sem histórico */ }
  const status = h('p', { class:'sw-status', role:'status' }), path = h('nav', { class:'sw-stages', 'aria-label':t('Etapas', 'Steps') });
  const detail = h('section', { class:'sw-detail' }), ledger = h('section', { class:'sw-ledger' });
  const problem = h('small', {}), summary = h('div', { class:'sw-summary' });
  function save() {
    try { localStorage.setItem(storage, JSON.stringify(log)); } catch { problem.textContent = t('Dados só nesta aba.', 'Data saved for this tab only.'); }
  }
  const budget = h('input', { type:'text', inputMode:'decimal', value:log.budget, placeholder:'—' });
  const facts = h('small', { class:'sw-facts' });
  const button = (name, onclick, opts = {}) => h('button', { type:'button', onclick, ...opts }, name);
  function total() {
    const { spent, left } = expense(log.rows, number(log.budget));
    const reached = left != null && left <= 0;
    fill(summary, h('strong', {}, t('Gasto registrado', 'Logged spend'), ' · ', div(spent)),
      h('span', { class:reached ? 'sw-alert' : '' }, log.budget && !(number(log.budget)>0) ? t('Revise o orçamento.', 'Check budget.')
        : reached ? t('Pare. Limite atingido.', 'Stop. Limit reached.') : t('Disponível', 'Remaining'), left == null ? '' : ' · ' + div(left)));
  }
  function render() {
    const { key, at, coins } = phases[stage], [title, goal, action, risk] = scripts[key];
    fill(path, phases.map((p,i) => button([h('span', {}, result?.done[p.key] ? '✓' : String(i+1)), scripts[p.key][0], h('small', {}, stamp(p.at))],
      () => { stage = i; render(); }, { 'aria-current': i === stage ? 'step' : null, dataset:{ step:p.key } })));
    const reviewing = result && (result.stop || stage !== result.next);
    fill(detail, h('div', { class:'sw-top' }, h('h2', {}, title), anchor('▶ ' + stamp(at), page + at + 's')),
      h('strong', { class:'sw-goal' }, goal),
      h('h3', {}, reviewing ? t('Referência do vídeo', 'Video reference') : t('O que conferir', 'What to check')), h('p', {}, action),
      h('div', { class:'sw-risk' }, risk),
      h('div', { class:'sw-top' }, button(t('Anterior', 'Previous'), () => { stage--; render(); }, { disabled:stage===0 }),
        result && stage !== result.next && button(t('Voltar à leitura', 'Back to reading'), () => { stage=result.next; render(); }),
        button(t('Ver próxima', 'Preview next'), () => { stage++; render(); }, { disabled:stage===phases.length-1 })));
    const label = (name, el) => h('label', {}, name, el);
    const input = (value, inputMode) => h('input', { value, inputMode, type:'text' });
    const unit = input('', 'decimal'), qty = input('1', 'numeric'), preview = h('small', {});
    const coin = h('select', {}, [...coins, t('Base / outros', 'Base / other')].map(n => h('option', {}, n)));
    function estimate() {
      const q = number(qty.value), u = number(unit.value), { left } = expense(log.rows, number(log.budget));
      const valid = Number.isInteger(q) && q > 0 && u > 0;
      add.disabled = !valid;
      preview.textContent = valid ? div(q*u) + (left != null && left < q*u ? t(' · Excede o saldo. Pare antes de gastar.', ' · Over budget. Stop before spending.') : '')
        : t('Informe o custo unitário em div.', 'Enter unit cost in div.');
    }
    const add = button(t('Registrar gasto', 'Log cost'), () => {
      log.rows.push({ step:stage, name:coin.value, qty:number(qty.value), unit:number(unit.value) });
      save(); render();
    });
    function cost() {
      const v = data?.items?.find(i => i.name === coin.value)?.line?.at(-1);
      unit.value = v > 0 ? String(v) : ''; estimate();
    }
    coin.onchange = cost;
    unit.oninput = qty.oninput = estimate;
    budget.oninput = () => { log.budget = budget.value; save(); total(); estimate(); };
    const rows = log.rows.map(r => h('li', {}, scripts[phases[r.step].key][0], ' · ', r.qty + ' × ' + r.name, ' · ', div(r.unit*r.qty))).reverse();
    fill(ledger, h('h2', {}, t('Orçamento da espada', 'Sword budget')),
      label(t('Limite total em Divine', 'Total Divine cap'), budget), summary,
      label(t('Custo nesta etapa', 'Cost at this step'), coin),
      h('div', { class:'sw-fields' }, label(t('Quantidade', 'Count'),qty), label(t('Div por unidade', 'Div per unit'), unit)),
      preview, add, h('small', {}, data?.snapshots?.last ? data.source + ' · ' + new Date(data.snapshots.last).toLocaleString(locale) : t('Cotação manual', 'Manual quote')),
      problem, log.rows.length > 0 && h('details', {}, h('summary', {}, t('Histórico', 'History'), ' · ' + rows.length),
        h('ol', {}, rows), button(t('Desfazer último gasto', 'Undo last cost'), () => { log.rows.pop(); save(); render(); })));
    total(); cost();
  }
  const paste = h('textarea', { rows:2, spellcheck:false, placeholder:t('Cole o texto avançado em inglês (Ctrl+Alt+C)', 'Paste advanced English item text (Ctrl+Alt+C)'),
    'aria-label':t('Conferir Greatsword', 'Check Greatsword'), oninput() {
      const text = paste.value.trim();
      const s = readSword(text);
      result = text ? checkSword(s, text) : null;
      facts.textContent = s.sword ? [
        'ilvl ' + (s.level ?? '?'), t('Qualidade ', 'Quality ') + (s.quality ?? '?') + '%',
        (s.sockets ?? '?') + ' sockets', (s.affixes ?? '?') + t(' afixos', ' affixes'),
        s.rage ? 'Rage T1' : '', s.speed ? 'Attack Speed T1' : '', s.melee ? '+' + s.melee + ' Melee' : '',
      ].filter(Boolean).join(' · ') : '';
      stage = result?.next ?? 0;
      status.textContent = !result ? '' : stops[result.stop] || t('Primeiro ponto a conferir', 'First checkpoint to verify') + ' · ' + scripts[phases[stage].key][0];
      status.classList.toggle('sw-alert', !!result?.stop);
      render();
    } });
  fill(host, h('div', { class:'sw-panel' },
    h('div', { class:'sw-top' }, h('h2', {}, 'Greatsword · XTheFarmerX'), anchor(t('Resumo de custos · 47:10 ↗', 'Cost recap · 47:10 ↗'), page + '2830s')),
    h('p', {}, t('Cole a peça após cada mudança. ✓ indica o que o texto confirma. Confira as outras etapas no jogo antes de gastar.', 'Paste after each change. ✓ means confirmed by the text. Verify other steps in game before spending.')),
    paste, facts, status, h('div', { class:'sw-columns' }, path, detail, ledger),
    h('small', {}, t('Guia manual da versão 1.0. O exemplo é de alto custo e não estima chance de lucro.', 'Manual 1.0 guide. This high-cost example does not estimate profitability.'), ' · ',
      anchor('Whittling / Light', 'https://poe2db.tw/us/Crafting'), ' · ', anchor('Thrud’s Might', 'https://poe2db.tw/us/Thruds_Might'))));
  render();
}
