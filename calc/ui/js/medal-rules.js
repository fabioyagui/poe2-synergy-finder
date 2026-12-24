// As medalhas: para que conteúdo a build serve. Aqui ficam as REGRAS (sem tela); quem desenha é medals.js.
//
// Como se mede: a build é recalculada pelo motor no nível de monstro, na penalidade de resistência e no tipo de inimigo
// de cada conteúdo (não na Config da página), e o resultado passa pelas provas abaixo.
// O que é dado: vida e dano do monstro por nível (gamedata/monster.json, do PoB) e o golpe do inimigo como o PoB conta
//   (dano da tabela × 1,5 × 1/4,4 no monstro comum, 4/4,4 no Boss, 8/4,4 no Pinnacle, 10/4,25 no Uber).
// O que é MÉTODO, não regra do jogo: todos os limites de "serve" e "quase" (`ok` e `near`). Mude-os aqui.
// O que ninguém mede: tamanho da área limpa, mobilidade real, Honour, vida dos chefes. Aparece como "falta medir".
import { t } from './i18n.js';
import { num } from './dom.js';

const MULT = { None: 1 / 4.4, Boss: 4 / 4.4, Pinnacle: 8 / 4.4, Uber: 10 / 4.25 };
const TYPES = [['Physical', 'Physical'], ['Fire', 'Fire'], ['Cold', 'Cold'], ['Lightning', 'Lightning']];

export const FIELDS = [
  'Life', 'EnergyShield', 'Ward', 'CombinedDPS', 'TotalDPS', 'PackTotalDPS', 'AverageDamage', 'TotalNumberOfHits',
  'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist', 'EvadeChance', 'EffectiveBlockChance', 'BlockChance',
  'PhysicalMaximumHitTaken', 'FireMaximumHitTaken', 'ColdMaximumHitTaken', 'LightningMaximumHitTaken',
  'LifeRegenRecovery', 'LifeLeechGainRate', 'EnergyShieldRecharge', 'EnergyShieldRegenRecovery', 'EffectiveMovementSpeedMod',
].join(',');

const grade = (v, ok, near) => (v >= ok ? 'ok' : v >= near ? 'near' : 'bad');
const gradeLow = (v, ok, near) => (v <= ok ? 'ok' : v <= near ? 'near' : 'bad');
const pct = (v) => `${num(Math.round(v))}%`;
const whole = (v) => num(Math.round(v));

// ---------- provas ----------
// Cada uma devolve { state: 'ok' | 'near' | 'bad' | 'unknown', name, text, fix }.

const PROOFS = {
  /** Nível do personagem perto do nível da área. */
  level(c) {
    const gap = c.area - c.build.level;
    return {
      state: gradeLow(gap, 3, 7), name: t('Nível'),
      text: t`Personagem ${c.build.level}, monstros ${c.area}.`,
      fix: t`Suba até perto do nível ${c.area - 3}.`,
    };
  },
  /** Vida somada ao Energy Shield (alvos do juiz do Finder por faixa de nível). */
  pool(c, { ok }) {
    const v = (c.out.Life || 0) + (c.out.EnergyShield || 0) + (c.out.Ward || 0);
    return {
      state: grade(v, ok, ok * 0.75), name: t('Vida + Energy Shield'),
      text: t`${whole(v)}; alvo ${whole(ok)}.`, fix: t`Faltam ${whole(ok - v)}.`,
    };
  },
  resist(c, { ok = 75, near = 60 } = {}) {
    const list = [['FireResist', 'Fire'], ['ColdResist', 'Cold'], ['LightningResist', 'Lightning']].map(([f, n]) => [n, c.out[f] ?? 0]);
    const low = list.filter(([, v]) => v < ok);
    const min = Math.min(...list.map(([, v]) => v));
    return {
      state: grade(min, ok, near), name: t('Resistências'),
      text: list.map(([n, v]) => `${n} ${pct(v)}`).join(' · '),
      fix: t`Para ${pct(ok)}: ${low.map(([n, v]) => t`${n} +${pct(ok - v)}`).join(', ')}.`,
    };
  },
  /** Quantos golpes comuns do inimigo cabem no maior hit que a build aguenta, no tipo mais fraco. */
  hits(c, { ok, near }) {
    const [type, max] = TYPES.map(([f, n]) => [n, c.out[`${f}MaximumHitTaken`]]).filter(([, v]) => v > 0).sort((a, b) => a[1] - b[1])[0] || [];
    if (!max) return { state: 'unknown', name: t('Golpe'), text: t('O motor não calculou o maior hit.') };
    const n = max / c.hit;
    return {
      state: grade(n, ok, near), name: t('Golpe'),
      text: t`Aguenta ${num(Math.round(n * 10) / 10)} golpes de ${whole(c.hit)} no tipo mais fraco (${type}, máximo ${whole(max)}); alvo ${num(ok)}.`,
      fix: type === 'Physical' ? t`Physical é o ponto fraco: mais vida, Armour ou redução. Precisa aguentar ${whole(ok * c.hit)}.`
        : t`${type} é o ponto fraco: resistência ou mais vida. Precisa aguentar ${whole(ok * c.hit)}.`,
    };
  },
  /** Tempo para matar um monstro comum. O chefe não entra: a vida dele não está nos dados. */
  kill(c, opts) {
    const p = PROOFS.killNow(c, opts);
    // O dano principal pode ser o do Squire, que sem arma não ataca: o que se mede sem ele só serve para aprovar.
    return !c.bare || p.state === 'ok' ? p : { state: 'unknown', name: p.name, text: t('O Squire está sem arma: o dano dele não entrou na conta.') };
  },
  killNow(c, { ok, near }) {
    const parts = c.damage;
    const life = c.life;
    if (parts.dps > 0) {
      const s = life / parts.dps;
      return {
        state: gradeLow(s, ok, near), name: t('Dano'),
        text: t`${whole(parts.dps)} de DPS${parts.minions ? t` (${whole(parts.minions)} dos minions)` : ''}: ${num(Math.round(s * 10) / 10)} s por monstro comum (${whole(life)} de vida); alvo ${num(ok)} s.`,
        fix: t`tem ${whole(parts.dps)} de DPS, precisa de cerca de ${whole(life / ok)}.`,
      };
    }
    if (parts.hit > 0) {
      const uses = Math.ceil(life / parts.hit);
      return {
        state: gradeLow(uses, 3, 6), name: t('Dano'),
        text: t`${whole(parts.hit)} por uso: ${uses} usos por monstro comum (${whole(life)} de vida). Sem DPS, porque a skill não tem uso contínuo.`,
        fix: t`tem ${whole(parts.hit)} por uso, precisa de cerca de ${whole(life / 3)}.`,
      };
    }
    return { state: 'unknown', name: t('Dano'), text: t('O motor não calculou o dano da skill principal. Isso não quer dizer que ele seja zero.') };
  },
  /** O que volta por segundo sem flask. */
  recovery(c, { ok = 4, near = 1.5 } = {}) {
    const pool = (c.out.Life || 0) + (c.out.EnergyShield || 0);
    const back = Math.max(0, c.out.LifeRegenRecovery || 0) + (c.out.LifeLeechGainRate || 0) + (c.out.EnergyShieldRecharge || 0) + (c.out.EnergyShieldRegenRecovery || 0);
    const v = pool ? (back / pool) * 100 : 0;
    return {
      // sem recuperação medida ainda há flasks: nunca reprova sozinha
      state: v >= ok ? 'ok' : 'near', name: t('Recuperação'),
      text: t`${whole(back)} por segundo sem flask (${num(Math.round(v * 10) / 10)}% da vida + ES); alvo ${num(ok)}%.`,
      fix: v < near ? t('Depende só dos flasks: leech, regeneração ou recharge ajudam.') : t('Mais leech, regeneração ou recharge.'),
    };
  },
  speed(c, { ok, near }) {
    const v = ((c.out.EffectiveMovementSpeedMod ?? 1) - 1) * 100;
    return {
      state: v >= ok ? 'ok' : v >= near ? 'near' : 'bad', name: t('Movimento'),
      text: t`${v >= 0 ? '+' : '−'}${pct(Math.abs(v))} de Movement Speed; alvo +${pct(ok)}.`, fix: t`Boots com +${pct(ok)} ou mais.`,
    };
  },
  /** Hits que não chegam a tirar vida: Evasion e Block. */
  avoid(c, { ok, near }) {
    const e = (c.out.EvadeChance || 0) / 100;
    const b = (c.out.EffectiveBlockChance ?? c.out.BlockChance ?? 0) / 100;
    const v = (1 - (1 - e) * (1 - b)) * 100;
    return {
      state: grade(v, ok, near), name: t('Evitar hits'),
      text: t`Evita ${pct(v)} dos hits (evade ${pct(e * 100)}, block ${pct(b * 100)}); alvo ${pct(ok)}.`,
      fix: t('Mais Evasion ou Block: aqui dano tomado custa a run.'),
    };
  },
};

// ---------- conteúdos ----------

const CAMPAIGN = [['level'], ['pool']];
const AREA = () => t('Tamanho da área limpa e pulos entre grupos não são medidos.');
const BOSS = () => t('A vida do chefe não está nos dados: o dano aqui é só um piso, medido num monstro comum.');

/** `area` = nível dos monstros; `foe` = tipo de inimigo do PoB; `penalty` = resistência que a etapa do jogo tira. */
export const CONTENT = [
  { id: 'act1', art: 'act1', group: 'campaign', area: 15, penalty: 0, foe: 'Boss', name: () => t('Ato 1'), asks: () => t('Matar rápido com pouco gear e aguentar o chefe do ato.'), proofs: [...CAMPAIGN.slice(0, 1), ['pool', { ok: 300 }], ['hits', { ok: 4, near: 2.5 }], ['kill', { ok: 2, near: 4 }]] },
  { id: 'act2', art: 'act2', group: 'campaign', area: 32, penalty: -10, foe: 'Boss', name: () => t('Ato 2'), asks: () => t('Matar rápido com pouco gear e aguentar o chefe do ato.'), proofs: [['level'], ['pool', { ok: 650 }], ['hits', { ok: 4, near: 2.5 }], ['kill', { ok: 2.5, near: 5 }]] },
  { id: 'act3', art: 'act3', group: 'campaign', area: 45, penalty: -20, foe: 'Boss', name: () => t('Ato 3'), asks: () => t('Matar rápido com pouco gear e aguentar o chefe do ato.'), proofs: [['level'], ['pool', { ok: 1200 }], ['hits', { ok: 4, near: 2.5 }], ['kill', { ok: 2.5, near: 5 }]] },
  { id: 'act4', art: 'act4', group: 'campaign', area: 53, penalty: -30, foe: 'Boss', name: () => t('Ato 4'), asks: () => t('Matar rápido com pouco gear e aguentar o chefe do ato.'), proofs: [['level'], ['pool', { ok: 1600 }], ['hits', { ok: 4, near: 2.5 }], ['kill', { ok: 2.5, near: 5 }]] },
  { id: 'act5', art: 'act5', group: 'campaign', area: 60, penalty: -40, foe: 'Boss', name: () => t('Ato 5'), asks: () => t('A resistência já pesa e os chefes batem mais forte.'), proofs: [['level'], ['pool', { ok: 1900 }], ['hits', { ok: 4, near: 2.5 }], ['kill', { ok: 3, near: 6 }]] },
  { id: 'act6', art: 'act6', group: 'campaign', area: 64, penalty: -50, foe: 'Boss', name: () => t('Ato 6'), asks: () => t('O fim da campanha, já perto do nível dos primeiros mapas.'), proofs: [['level'], ['pool', { ok: 2000 }], ['hits', { ok: 4, near: 2.5 }], ['kill', { ok: 3, near: 6 }]] },

  { id: 't5', art: 'map5', group: 'maps', area: 69, foe: 'Boss', name: () => t('Waystones T1 a T5'), asks: () => t('Resistências perto do teto e dano para limpar sem parar.'), missing: AREA, proofs: [['level'], ['resist', { ok: 75, near: 50 }], ['hits', { ok: 4.5, near: 3 }], ['kill', { ok: 3, near: 6 }]] },
  { id: 't10', art: 'map10', group: 'maps', area: 74, foe: 'Boss', name: () => t('Waystones T6 a T10'), asks: () => t('Resistências no teto; os raros começam a matar em poucos golpes.'), missing: AREA, proofs: [['level'], ['resist'], ['hits', { ok: 5, near: 3.5 }], ['kill', { ok: 3, near: 6 }]] },
  { id: 't15', art: 'map15', group: 'maps', area: 79, foe: 'Boss', name: () => t('Waystones T11 a T15'), asks: () => t('Resistências no teto, sobra de defesa para os modificadores do mapa e dano alto.'), missing: AREA, proofs: [['level'], ['resist'], ['hits', { ok: 6, near: 4 }], ['kill', { ok: 3.2, near: 6 }]] },
  { id: 't16', art: 'map16', group: 'maps', area: 80, foe: 'Boss', name: () => t('Waystones T16'), asks: () => t('O topo dos mapas: tudo o que o T15 pede, com mais folga.'), missing: AREA, proofs: [['level'], ['resist'], ['hits', { ok: 8, near: 5.5 }], ['kill', { ok: 2, near: 4 }]] },

  { id: 'breach', art: 'atlas-breach', group: 'mechanics', area: 79, foe: 'Boss', name: () => 'Breach', asks: () => t('A fenda fecha sozinha: a recompensa depende de matar rápido em área e aguentar os raros.'), missing: AREA, proofs: [['level'], ['resist'], ['hits', { ok: 6, near: 4 }], ['kill', { ok: 2, near: 4 }]] },
  { id: 'delirium', art: 'atlas-delirium', group: 'mechanics', area: 79, foe: 'Boss', name: () => 'Delirium', asks: () => t('A névoa recua quando você para: clear contínuo e movimento.'), missing: AREA, proofs: [['level'], ['resist'], ['hits', { ok: 6, near: 4 }], ['kill', { ok: 2, near: 4 }], ['speed', { ok: 25, near: 10 }]] },
  { id: 'ritual', art: 'atlas-ritual', group: 'mechanics', area: 79, foe: 'Boss', name: () => 'Ritual', asks: () => t('Um círculo fechado com todos os monstros de volta ao mesmo tempo: defesa antes de dano.'), proofs: [['level'], ['resist'], ['hits', { ok: 8, near: 5.5 }], ['recovery'], ['kill', { ok: 4, near: 8 }]] },
  { id: 'expedition', art: 'atlas-expedition', group: 'mechanics', area: 79, foe: 'Boss', name: () => 'Expedition', asks: () => t('Runic Monsters fortes, com as penalidades dos Remnants que você escolheu.'), missing: () => t('Remnants com imunidade ao seu tipo de dano anulam a build: leia antes de explodir.'), proofs: [['level'], ['resist'], ['hits', { ok: 7, near: 4.5 }], ['kill', { ok: 3, near: 6 }]] },
  { id: 'abyss', art: 'atlas-abyss', group: 'mechanics', area: 79, foe: 'Boss', name: () => 'Abyss', asks: () => t('Acompanhar a fenda matando tudo no caminho.'), missing: AREA, proofs: [['level'], ['resist'], ['hits', { ok: 6, near: 4 }], ['kill', { ok: 2.5, near: 5 }], ['speed', { ok: 20, near: 5 }]] },

  { id: 'chaos', art: 'trial-chaos', group: 'trials', area: 75, foe: 'Boss', name: () => 'Trial of Chaos', asks: () => t('Rodadas com modificadores que acumulam, e falhar perde tudo: resistências em 75%, recuperação alta e defesa.'), missing: () => t('Os modificadores escolhidos em cada rodada não entram na conta. "Damaged Defences" é ruim para Energy Shield.'), proofs: [['level'], ['resist'], ['hits', { ok: 7, near: 5 }], ['recovery'], ['kill', { ok: 3.5, near: 7 }]] },
  { id: 'sekhemas', art: 'trial-sekhemas', group: 'trials', area: 75, foe: 'Boss', name: () => 'Trial of the Sekhemas', asks: () => t('Honour cai com o dano tomado (inclusive no Ward): a build precisa evitar hits e se mexer.'), missing: () => t('Honour e as Relics não são calculados.'), proofs: [['level'], ['resist'], ['avoid', { ok: 50, near: 30 }], ['speed', { ok: 20, near: 5 }], ['kill', { ok: 3.5, near: 7 }]] },

  { id: 'mapboss', art: 'atlas-mapboss', group: 'bosses', area: 79, foe: 'Boss', name: () => t('Chefes de mapa T15'), asks: () => t('Aguentar vários golpes do chefe e ter dano num alvo só.'), missing: BOSS, proofs: [['level'], ['resist'], ['hits', { ok: 7, near: 4.5 }], ['kill', { ok: 2.5, near: 5 }]] },
  { id: 'citadel', art: 'atlas-mapbossspecial', group: 'bosses', area: 80, foe: 'Pinnacle', name: () => 'Citadels', asks: () => t('Chefes que soltam os Fragments; alguns mapas não se repetem se você morrer.'), missing: BOSS, proofs: [['level'], ['resist'], ['hits', { ok: 4, near: 2.8 }], ['kill', { ok: 2, near: 4 }]] },
  { id: 'pinnacle', art: 'pinnacle', group: 'bosses', area: 82, foe: 'Pinnacle', name: () => 'Pinnacle Bosses', asks: () => t('Luta longa num alvo só, com golpes que matam quem está sem defesa.'), missing: BOSS, proofs: [['level'], ['resist'], ['hits', { ok: 4.5, near: 3 }], ['kill', { ok: 1.5, near: 3.5 }]] },
  { id: 'uber', art: 'uber', group: 'bosses', area: 84, foe: 'Uber', name: () => t('Pinnacle Bosses (Uber)'), asks: () => t('A versão mais difícil: dano e defesa de build terminada.'), missing: BOSS, proofs: [['level'], ['resist'], ['hits', { ok: 5, near: 3.5 }], ['kill', { ok: 0.9, near: 2 }]] },
];

export const GROUP_NAMES = {
  campaign: () => t('Campanha'), maps: () => t('Mapas'), mechanics: () => t('Mecânicas'), trials: () => t('Trials'), bosses: () => t('Chefes'),
};

/** Há um Squire na build e ele está sem arma? Aí ele não ataca, e o dano da build está incompleto. */
export const bareSquire = (build) => (build.companions || []).some((c) => /squire/i.test(c.skill) && c.enabled !== false && !(c.items || []).some((i) => i.slot === 'Weapon 1' && i.text));

const packDps = (r) => r.minions.reduce((sum, m) => sum + (m.output.PackTotalDPS ?? m.output.TotalDPS ?? 0), 0);

/** O dano de cada grupo de skills contra um monstro comum de T15, para avisar quando a skill marcada não é a que mais bate. */
export function bestGroup(build, runBuild, partOf = () => 1) {
  const config = { ...build.config, enemyLevel: 79, enemyIsBoss: 'Boss', resistancePenalty: -60 };
  let minions = 0; // com o grupo principal de agora
  const dps = (group, part) => {
    try { const r = runBuild({ ...build, config, main: { group, part } }); const o = r.player; if (group === build.main.group) minions = packDps(r); return o.CombinedDPS || o.TotalDPS || 0; } catch { return 0; }
  };
  const list = build.skills.map((g, i) => ({ group: i + 1, dps: g.enabled !== false && g.gems.length ? dps(i + 1, i + 1 === build.main.group ? build.main.part : partOf(i)) : 0 }));
  const current = list[build.main.group - 1]?.dps || 0;
  const best = list.reduce((a, b) => (b.dps > a.dps ? b : a), { group: 0, dps: 0 });
  return best.group && best.group !== build.main.group && best.dps - current > (current + minions) * 0.1 ? { ...best, current } : null;
}

/** `run(config)` recalcula a build com aquela config e devolve { player, minions }; `tables` = monster.json. */
export function judge(build, run, tables) {
  const cache = new Map();
  return CONTENT.map((content) => {
    const config = { enemyLevel: content.area, enemyIsBoss: content.foe, resistancePenalty: content.penalty ?? -60 };
    const key = JSON.stringify(config);
    if (!cache.has(key)) cache.set(key, run(config));
    const r = cache.get(key);
    const minions = packDps(r);
    const own = r.player.CombinedDPS || r.player.TotalDPS || 0;
    const context = {
      build, bare: bareSquire(build), out: r.player, area: content.area,
      hit: tables.damage[content.area - 1] * 1.5 * MULT[content.foe],
      life: tables.life[content.area - 1],
      damage: { dps: own + minions, minions, hit: r.player.AverageDamage || 0 },
    };
    const proofs = content.proofs.map(([id, opts]) => ({ id, ...PROOFS[id](context, opts) }));
    const has = (s) => proofs.some((p) => p.state === s);
    const state = has('bad') ? 'no' : has('unknown') ? 'unknown' : has('near') ? 'near' : 'yes';
    return { content, proofs, state };
  });
}
