// A vista "Principais": o resumo em blocos (como a barra lateral do PoB) e os cartões de minions e companions.
// Quais campos aparecem está em main-fields.js; aqui só se desenha.
import { t } from './i18n.js';
import { tell } from './engine-text.js';
import { h, fill, num, signed } from './dom.js';
import { label as words } from './groups.js';
import { MAIN_BLOCKS, MINION_ROWS, SQUIRE_ROWS } from './main-fields.js';
import { state, hooks, engineBuild } from './state.js';
import { minionArt } from './skills.js';

/** Valor de um campo no formato pedido em main-fields.js. */
export function fmt(value, format) {
  if (value == null || Number.isNaN(value)) return '—';
  switch (format) {
    case 'dec': return num(value);
    case 'pct': return `${num(value)}%`;
    case 'mult': return `${num(value * 100)}%`;
    case 'sec': return `${num(value)} s`;
    default: return num(Math.round(value));
  }
}

export function deltaText(now, before, format) {
  const d = now - before;
  if (!d) return null;
  const scale = format === 'mult' ? 100 : 1;
  const unit = format === 'pct' || format === 'mult' ? ' p.p.' : format === 'sec' ? ' s' : '';
  const rel = before && format !== 'pct' && format !== 'mult' ? ` (${signed((d / Math.abs(before)) * 100)}%)` : '';
  const shown = format ? d * scale : Math.abs(d) >= 10 ? Math.round(d) : d;
  return `${signed(shown)}${unit}${rel}`;
}

function row(actorKey, r, output, before, was) {
  const now = output[r.field];
  if (now === undefined && r.optional) return null;
  if (now === 0 && r.hideZero) return null;
  const selected = state.selected && state.selected.actor === actorKey && state.selected.stat === r.field;
  const prev = before ? before[r.field] : undefined;
  const flash = was && was[r.field] !== undefined && now !== undefined && was[r.field] !== now;
  let extra = null;
  if (r.extra && output[r.extra.field] !== undefined) {
    const e = r.extra;
    const v = output[e.field];
    const same = e.hideSame && v === output[e.hideSame];
    if (!(e.hideZero && v === 0) && !same && !(e.field.endsWith('Unreserved') && v === now)) {
      extra = h('span', { class: 'm-extra', title: e.field }, `${e.label} ${e.sign && v > 0 ? '+' : ''}${fmt(v, e.format)}`);
    }
  }
  const delta = now !== undefined && prev !== undefined ? deltaText(now, prev, r.format) : null;
  return h('button', {
    type: 'button', class: `m-row ${r.accent ? `a-${r.accent}` : ''} ${r.big ? 'm-big' : ''}`, title: t`${r.field}: abrir o detalhamento`,
    'aria-pressed': String(Boolean(selected)), dataset: { actor: actorKey, stat: r.field },
    onclick: () => hooks.select(actorKey, r.field),
  },
    h('span', { class: 'm-name' }, r.label || words(r.field)),
    h('span', { class: 'm-val' },
      now === undefined
        ? h('span', { class: 'm-none' }, t('não calculado'))
        : h('span', { class: `m-num ${flash ? 'flash' : ''}` }, fmt(now, r.format)),
      extra),
    delta ? h('span', { class: `m-delta ${now > prev ? 'up' : 'down'}` }, delta, h('span', { class: 'was' }, t` antes ${fmt(prev, r.format)}`)) : null,
    now === undefined && prev !== undefined ? h('span', { class: 'm-delta' }, t`antes ${fmt(prev, r.format)}`) : null,
  );
}

function block(actorKey, b, output, before, was, hint) {
  const rows = b.rows.map((r) => row(actorKey, r, output, before, was)).filter(Boolean);
  if (!rows.length) return null;
  return h('section', { class: `m-block m-${b.id}`, 'aria-label': b.title },
    h('h4', { class: 'eyebrow' }, b.title),
    hint ? h('p', { class: 'hint' }, hint) : null,
    h('div', { class: 'm-rows' }, rows));
}

function offenceHint(result, build) {
  if (result.player.output.TotalDPS !== undefined) {
    const info = state.skillsInfo && state.skillsInfo.player[(build.main.group || 1) - 1];
    if (!info || !info.name) return null;
    const part = info.parts && info.parts.length > 1 ? ` · ${info.parts[info.part - 1] || t`parte ${info.part}`}` : '';
    return `${info.name} ${info.level}${part}`;
  }
  const groups = (build.skills || []).filter((g) => g.gems.length);
  if (!groups.length) return t('A build não tem skills: escolha a skill principal em Skills para o motor calcular o ataque.');
  const info = state.skillsInfo && state.skillsInfo.player[(build.main.group || 1) - 1];
  if (info && info.disabled) return t`O motor não calculou a skill principal: ${tell(info.disabled)}.`;
  if (info && info.custom_logic && info.custom_logic.length) return t`${info.name}: o dano desta skill usa uma regra que o motor ainda não tem (só o custo sai).`;
  return t('O motor não escreveu o dano da skill principal (veja "Não modelado" abaixo).');
}

function minionCard(m, i, before, was) {
  const key = `minion:${i}`;
  const out = m.output || {};
  const isSquire = /squire/i.test(m.name);
  const unknown = [];
  if (isSquire && out.Life === undefined) unknown.push('Life');
  const build = engineBuild();
  const main = (build.skills || [])[(build.main?.group || 1) - 1];
  const art = minionArt(m.name, main?.gems?.[0]?.name);
  return h('section', { class: 'cp', 'aria-label': m.name },
    h('header', { class: `cp-head ${art ? (art.portrait ? 'is-portrait' : 'is-skill') : ''}`, style: art ? `--art:url(../${art.file})` : null },
      art && !art.portrait ? h('img', { src: art.file, alt: '', width: 88, height: 88 }) : null,
      h('div', {},
        h('h3', {}, m.name),
        h('span', { class: 'chip' }, t`nível ${m.level}`),
        m.count > 1 ? h('span', { class: 'chip' }, t`×${m.count} no bando`) : null)),
    h('div', { class: 'm-grid' },
      block(key, { id: 'minion', title: t('Dano e defesa'), rows: MINION_ROWS }, out, before, was),
      isSquire ? block(key, { id: 'squire', title: t('De onde vêm os atributos'), rows: SQUIRE_ROWS }, out, before, was,
        unknown.length ? t('A base do Squire (Life, Mana, defesas e atributos do monstro) não está nos dados do PoB: informe em Config → Squire.') : null) : null),
  );
}

/** Desenha a vista Principais em `root`. */
export function drawSummary(root, result, base, was) {
  const build = engineBuild();
  const out = result.player.output || {};
  const before = base && base.player ? base.player.output : null;
  const prev = was && was.player ? was.player.output : null;
  fill(root,
    h('div', { class: 'm-grid' }, MAIN_BLOCKS.map((b) => block('player', b, out, before, prev, b.id === 'offence' ? offenceHint(result, build) : b.note))),
  );
}

/** Desenha a vista Companions em `root`: um cartão por minion ou companion. */
export function drawMinions(root, result, base, was) {
  fill(root,
    h('p', { class: 'hint' }, t('Cada um é um ator completo, com modificadores, equipamento e skills próprios. O total do bando é campo separado.')),
    (result.minions || []).map((m, i) => minionCard(m, i,
      base && base.minions && base.minions[i] && base.minions[i].name === m.name ? base.minions[i].output : null,
      was && was.minions && was.minions[i] ? was.minions[i].output : null)),
  );
}
