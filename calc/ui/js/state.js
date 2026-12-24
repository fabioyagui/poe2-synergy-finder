import { t } from './i18n.js';
// O estado da página, num lugar só. Os editores (skills, itens, árvore, config) mudam `state.build` e chamam
// `hooks.changed()`; quem desenha lê daqui. `main.js` preenche os ganchos.

export const state = {
  /** A build como vai para o motor, mais rascunhos de modificador ainda incompletos. */
  build: blankBuild(),
  /** O "antes" fixado: { build, result, label } ou null. */
  baseline: null,
  result: null,
  previous: null,
  /** Como o motor montou cada grupo de gems no último cálculo (Engine.skills_info). */
  skillsInfo: null,
  /** Leveling ligado: Map nó -> nível da etapa em que ele entra (a árvore escreve ao lado). */
  nodeLevels: null,
  /** { actor: 'player' | 'enemy' | 'minion:N', stat } */
  selected: null,
  filter: '',
  /** 'main' = vista Principais; 'all' = todos os campos. */
  resultView: 'main',
  hideZeros: true,
  repeat: 20,
};

export const hooks = {
  /** A build mudou: guarda e recalcula. */
  changed: () => {},
  /** A build foi trocada inteira (importar, abrir): redesenha os editores. */
  redrawEditors: () => {},
  /** O motor da build atual (ou null antes do primeiro cálculo). */
  engine: () => null,
  /** Abre o detalhamento de um campo. */
  select: () => {},
  /** Abre a árvore num nó. */
  goNode: () => {},
  /** Redesenha a lista de itens do jogador. */
  redrawItems: () => {},
};

export function blankBuild() {
  return {
    class: 'Monk', ascendancy: null, level: 14,
    passives: [], attribute_choices: {}, items: [], skills: [], companions: [],
    main: { group: 1, part: 1 }, mods: [], config: {},
  };
}

/** Aceita uma build vinda de fora e garante os campos que os editores mexem. */
export function normalise(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(t('Esperava um objeto de build (não uma lista).'));
  if (typeof raw.class !== 'string') throw new Error(t('Falta "class" (nome da classe).'));
  const level = Number(raw.level);
  if (!Number.isFinite(level)) throw new Error(t('Falta "level" (número).'));
  const list = (v) => (Array.isArray(v) ? v : []);
  const groups = (v) => list(v).map((g) => ({
    ...g,
    enabled: g.enabled !== false,
    gems: list(g.gems).map((x) => ({ name: String(x.name || ''), level: Number(x.level) || 1, quality: Number(x.quality) || 0, enabled: x.enabled !== false })),
  }));
  return {
    ...raw,
    level: Math.max(1, Math.min(100, Math.round(level))),
    ascendancy: raw.ascendancy || null,
    passives: list(raw.passives).map(Number).filter(Number.isFinite),
    attribute_choices: raw.attribute_choices && typeof raw.attribute_choices === 'object' ? { ...raw.attribute_choices } : {},
    items: list(raw.items).map((i) => ({ ...i })),
    skills: groups(raw.skills),
    companions: list(raw.companions).map((c) => ({
      ...c, level: Number(c.level) || 1, quality: Number(c.quality) || 0,
      items: list(c.items).map((i) => ({ ...i })), skills: groups(c.skills),
    })),
    main: { group: Math.max(1, Number(raw.main && raw.main.group) || 1), part: Math.max(1, Number(raw.main && raw.main.part) || 1) },
    mods: list(raw.mods).map((m) => ({ ...m })),
    config: raw.config && typeof raw.config === 'object' ? { ...raw.config } : {},
  };
}

const validMod = (m) => m && typeof m.stat === 'string' && m.stat.trim() !== '' && Number.isFinite(m.value);

/** A build limpa, como o motor lê e como é baixada: sem rascunhos incompletos nem gems sem nome. */
export function engineBuild(build = state.build) {
  const out = { ...build };
  delete out.leveling;
  out.mods = (build.mods || []).filter(validMod).map((m) => ({ ...m, stat: m.stat.trim() }));
  const clean = (groups) => (groups || []).map((g) => ({ ...g, gems: g.gems.filter((x) => x.name) }));
  out.skills = clean(build.skills);
  out.companions = (build.companions || []).map((c) => ({ ...c, skills: clean(c.skills) }));
  if (!out.ascendancy) delete out.ascendancy;
  return out;
}

export function describe(build) {
  const parts = [`${build.ascendancy || build.class} ${build.level}`];
  const n = (build.passives || []).length;
  if (n) parts.push(t`${n} nós`);
  const mods = (build.mods || []).filter(validMod).length;
  if (mods) parts.push(`${mods} mod${mods > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

/** A parte que dá dano no grupo `gi` do jogador, segundo o último cálculo. */
export const suggestedPart = (gi) => state.skillsInfo?.player?.[gi]?.suggested_part || 1;
