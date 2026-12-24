// Editor de skills: grupos de gems do jogador (e de cada companion), com busca num índice enxuto
// (ui/data/index/skills.json, gerado no build; o skills.json do motor não é baixado para listar nomes).
// Quem diz se um support serve é o motor (Engine.skills_info, depois de cada cálculo); aqui só se mostra.
import { GAME_ART } from './site.js';
import { t } from './i18n.js';
import { tell } from './engine-text.js';
import { h } from './dom.js';
import { state, hooks, suggestedPart } from './state.js';
import * as engineHost from './engine.js';

let index = null;
let byName = new Map();
let byEffect = new Map();
let indexError = null;

export async function loadIndex() {
  if (index || indexError) return index;
  try {
    const [list] = await Promise.all([engineHost.fetchIndex('skills'), loadSheet()]);
    index = list.gems;
    byName = new Map(index.map((g) => [g.n, g]));
    byEffect = new Map(index.map((g) => [g.e, g]));
  } catch (e) {
    indexError = e.message || String(e);
  }
  return index;
}

/** Folha com a imagem de cada gem (tools/build_gem_art.py, fora do git). Sem ela fica a bolinha da cor do atributo. */
let sheet = null;
async function loadSheet() {
  if (!GAME_ART) return;
  try {
    const r = await fetch('art/gems.json');
    if (r.ok) sheet = await r.json();
  } catch { /* sem a arte: vale a cor */ }
}
export function gemIcon(g) {
  const at = g && sheet ? sheet.gems[g.n] : undefined;
  if (at === undefined) return h('span', { class: `gem-dot a-${colourOf(g)}`, 'aria-hidden': 'true' });
  const x = (at % sheet.columns) / (sheet.columns - 1) * 100;
  const y = Math.floor(at / sheet.columns) / Math.max(1, sheet.rows - 1) * 100;
  return h('span', { class: 'gem-art', 'aria-hidden': 'true', style: `background-size:${sheet.columns * 100}% ${sheet.rows * 100}%;background-position:${x}% ${y}%` });
}

/**
 * Imagem de um minion: { file, portrait }. Pela lista de minions da skill; monstro sem lista (Spectre, Companion) fica
 * com a ilustração da gem principal, se ela invoca. null quando não dá para saber.
 */
export function minionArt(name, mainGem) {
  if (!sheet || !sheet.summons) return null;
  const squire = /squire/i.test(name);
  const file = squire ? sheet.summons['Summon Squire'] : sheet.minions[name] || sheet.summons[gemOf(mainGem)?.n];
  return file ? { file: `art/minions/${file}.webp`, portrait: squire } : null;
}

/** A gem do índice pelo nome ou pelo id do efeito (uma build importada pode trazer o id). */
export function gemOf(name) {
  return byName.get(name) || byEffect.get(name) || null;
}

const colourOf = (g) => {
  if (!g) return '';
  const [s, d, i] = g.a;
  const top = Math.max(s, d, i);
  if (!top) return '';
  return s === top ? 'str' : d === top ? 'dex' : 'int';
};

function defaultLevel(g) {
  // Nível que o personagem costuma ter: o máximo natural da gem (supports da 1.0 têm um nível só).
  return Math.min(g.m || 1, 20);
}

// ---------- busca ----------

function search(query, wantSupport) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const scored = [];
  for (const g of index) {
    const name = g.n.toLowerCase();
    const hay = `${name} ${g.g.toLowerCase()} ${g.t.toLowerCase()} ${(g.w || '').toLowerCase()}`;
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    if (words.length && name.startsWith(words[0])) score -= 4;
    if (words.length && name.includes(words.join(' '))) score -= 2;
    if (Boolean(g.s) !== wantSupport) score += 10; // o outro tipo aparece, mas depois
    scored.push([score, g]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].n.localeCompare(b[1].n));
  return scored.slice(0, 40).map((x) => x[1]);
}

/** Caixa de busca de gems. `onPick(gem)` recebe a linha do índice. */
function picker(wantSupport, onPick, onCancel) {
  let results = [];
  let active = 0;
  const list = h('ul', { class: 'pick-list', role: 'listbox', id: `pick-${Math.random().toString(36).slice(2)}` });
  const input = h('input', {
    type: 'search', class: 'pick-input', autocomplete: 'off', spellcheck: false, role: 'combobox',
    'aria-expanded': 'true', 'aria-controls': list.id, 'aria-autocomplete': 'list',
    placeholder: wantSupport ? t('Support: nome ou tag (ex.: fire, attack)') : t('Skill: nome ou tag (ex.: slam, mace)'),
    'aria-label': wantSupport ? t('Buscar support') : t('Buscar skill'),
  });
  const status = h('p', { class: 'hint', role: 'status' });

  const draw = () => {
    list.replaceChildren(...results.map((g, i) => h('li', {
      role: 'option', id: `${list.id}-${i}`, 'aria-selected': String(i === active), class: `pick ${g.s ? 'is-support' : ''}`,
      onmousedown: (e) => { e.preventDefault(); onPick(g); },
      onmousemove: () => { if (active !== i) { active = i; draw(); } },
    },
      gemIcon(g),
      h('span', { class: 'pick-name' }, g.n),
      h('span', { class: 'pick-kind' }, g.s ? (g.l ? 'Lineage support' : 'Support') : g.t),
      h('small', { class: 'pick-tags' }, [g.g, g.w].filter(Boolean).join(' · ')))));
    input.setAttribute('aria-activedescendant', results.length ? `${list.id}-${active}` : '');
    status.textContent = results.length ? '' : t('Nenhuma gem com esse texto.');
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  const run = () => { results = search(input.value, wantSupport); active = 0; draw(); };
  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); draw(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (results[active]) onPick(results[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel(); }
  });
  input.addEventListener('blur', () => setTimeout(() => { if (box.isConnected && !box.contains(document.activeElement)) onCancel(); }, 120));
  const box = h('div', { class: 'picker' }, input, list, status);
  run();
  queueMicrotask(() => input.focus());
  return box;
}

// ---------- editor ----------

/** Onde está aberta a busca: `${scope}:${grupo}` ou null. */
let pickingAt = null;
/** A skill medida acabou de mudar: o próximo cálculo diz por qual parte começar (ballista: a 1 é só a colocação, sem dano). */
let newSkill = false;
const roots = new Map();

function gemRow(scope, groups, gi, xi, redraw) {
  const group = groups[gi];
  const gem = group.gems[xi];
  const g = gemOf(gem.name);
  const max = g ? Math.max(g.m || 1, 1) : 40;
  const oneLevel = g && g.s && max === 1;
  return h('div', { class: `gem ${gem.enabled ? '' : 'is-off'}`, dataset: { gem: `${scope}:${gi}:${xi}` } },
    gemIcon(g),
    h('span', { class: 'gem-name', title: g ? [g.t, g.g, g.w].filter(Boolean).join(' · ') : gem.name }, g ? g.n : gem.name),
    oneLevel
      ? h('span', { class: 'gem-fixed', title: t('Este support tem um nível só') }, '—')
      : h('input', {
        type: 'number', class: 'gem-num', min: 1, max: 40, step: 1, value: gem.level, 'aria-label': t`Nível de ${gem.name}`, title: t('Nível da gem'),
        oninput: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 1 && v <= 40) { gem.level = v; hooks.changed(); } },
      }),
    h('input', {
      type: 'number', class: 'gem-num', min: 0, max: 40, step: 1, value: gem.quality, 'aria-label': t`Qualidade de ${gem.name}`, title: t('Qualidade (%)'),
      oninput: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 0 && v <= 40) { gem.quality = v; hooks.changed(); } },
    }),
    h('input', {
      type: 'checkbox', checked: gem.enabled, 'aria-label': t`${gem.name} ligada`, title: t('Ligar ou desligar a gem'),
      onchange: (e) => { gem.enabled = e.target.checked; e.target.closest('.gem').classList.toggle('is-off', !gem.enabled); hooks.changed(); },
    }),
    h('button', {
      type: 'button', class: 'ghost icon', title: t('Remover a gem'), 'aria-label': t`Remover ${gem.name}`,
      onclick: () => { group.gems.splice(xi, 1); redraw(); hooks.changed(); },
    }, '×'),
    h('small', { class: 'gem-mark', dataset: { mark: `${scope}:${gi}:${xi}` } }),
  );
}

function groupBox(el, scope, groups, gi, redraw, isPlayer) {
  const group = groups[gi];
  const main = state.build.main;
  const isMain = isPlayer && main.group === gi + 1;
  const hasActive = group.gems.some((x) => { const g = gemOf(x.name); return g && !g.s; });
  const key = `${scope}:${gi}`;
  const head = h('div', { class: 'group-head' },
    isPlayer
      ? h('label', { class: 'group-main', title: t('A skill deste grupo é a medida em Ataque') },
        h('input', {
          type: 'radio', name: 'mainGroup', checked: isMain,
          onchange: () => { main.group = gi + 1; main.part = suggestedPart(gi); newSkill = true; redraw(); hooks.changed(); },
        }), h('span', {}, isMain ? t('Principal') : t`Grupo ${gi + 1}`))
      : h('span', { class: 'group-main' }, t`Grupo ${gi + 1}`),
    h('span', { class: 'group-part', dataset: { part: key } }),
    h('label', { class: 'group-on', title: t('Ligar ou desligar o grupo inteiro') },
      h('input', { type: 'checkbox', checked: group.enabled !== false, onchange: (e) => { group.enabled = e.target.checked; hooks.changed(); } }),
      h('span', { class: 'sr-only' }, t`Grupo ${gi + 1} ligado`)),
    h('button', {
      type: 'button', class: 'ghost icon', title: t('Remover o grupo'), 'aria-label': t`Remover o grupo ${gi + 1}`,
      onclick: () => {
        groups.splice(gi, 1);
        if (isPlayer) {
          if (main.group === gi + 1) { main.group = 1; main.part = 1; } else if (main.group > gi + 1) main.group -= 1;
        }
        redraw(); hooks.changed();
      },
    }, '×'));
  const body = h('div', { class: 'gems' },
    group.gems.length ? h('div', { class: 'gem-cols', 'aria-hidden': 'true' }, h('span'), h('span'), h('span', {}, t('nível')), h('span', {}, 'qual.'), h('span'), h('span')) : null,
    group.gems.map((_, xi) => gemRow(scope, groups, gi, xi, redraw)));
  const note = h('p', { class: 'hint group-note', dataset: { note: key } });
  let foot;
  if (pickingAt === key) {
    foot = picker(hasActive, (g) => {
      group.gems.push({ name: g.n, level: g.s ? 1 : defaultLevel(g), quality: 0, enabled: true });
      // A skill ativa vai na frente: é a primeira gem ativa que o motor mede.
      if (!g.s && !hasActive) { group.gems.unshift(group.gems.pop()); if (isMain) { main.part = 1; newSkill = true; } }
      // A busca continua aberta para os supports; Esc (ou sair dela) fecha.
      engineHost.need('skills');
      redraw(); hooks.changed();
    }, () => {
      const hadFocus = el.contains(document.activeElement);
      pickingAt = null;
      redraw();
      if (hadFocus) el.querySelector(`[data-add="${key}"]`)?.focus();
    });
  } else {
    foot = h('button', {
      type: 'button', class: 'ghost add', dataset: { add: key },
      onclick: () => { pickingAt = key; redraw(); },
    }, hasActive ? '+ Support' : '+ Skill');
  }
  return h('div', { class: `group ${isMain ? 'is-main' : ''}`, role: 'group', 'aria-label': t`Grupo de gems ${gi + 1}` }, head, body, note, foot);
}

/** Desenha o editor de um conjunto de grupos em `el`. `scope`: 'p' (jogador) ou 'c<N>' (companion N). */
export function drawGroups(el, scope, groups, isPlayer) {
  const redraw = () => drawGroups(el, scope, groups, isPlayer);
  const root = { el, groups, isPlayer };
  roots.set(scope, root);
  if (indexError) {
    el.replaceChildren(h('p', { class: 'error-text' }, indexError));
    return;
  }
  if (!index) {
    el.replaceChildren(h('p', { class: 'hint' }, t('Carregando a lista de gems…')));
    // Ao reabrir o leveling, a etapa pode substituir a final antes de o
    // índice ficar pronto. Só o editor mais recente de cada ator pode voltar.
    loadIndex().then(() => {
      if (roots.get(scope) === root) redraw();
    });
    return;
  }
  el.replaceChildren(
    ...groups.map((_, gi) => groupBox(el, scope, groups, gi, redraw, isPlayer)),
    h('button', {
      type: 'button', class: 'add-group',
      onclick: () => {
        groups.push({ gems: [], enabled: true });
        pickingAt = `${scope}:${groups.length - 1}`;
        if (isPlayer && groups.length === 1) state.build.main = { group: 1, part: 1 };
        redraw();
      },
    }, groups.length ? t('Novo grupo') : isPlayer ? t('Adicionar a primeira skill') : t('Adicionar uma skill')),
  );
  mark();
}

/** Depois de cada cálculo: marca os supports que o motor recusou e mostra as partes da skill. */
export function mark() {
  const info = state.skillsInfo;
  if (newSkill && info?.player?.[state.build.main.group - 1]?.gems.length) {
    newSkill = false;
    const part = suggestedPart(state.build.main.group - 1);
    if (part !== state.build.main.part) { state.build.main.part = part; hooks.changed(); }
  }
  for (const [scope, root] of roots) {
    if (!root.el.isConnected) { roots.delete(scope); continue; }
    const list = !info ? null : scope === 'p' ? info.player : (info.companions[Number(scope.slice(1))] || {}).groups;
    root.groups.forEach((group, gi) => {
      const gi_info = list && list[gi];
      const key = `${scope}:${gi}`;
      // gems sem nome não vão para o motor; a ordem das outras é a mesma
      let k = 0;
      group.gems.forEach((gem, xi) => {
        const el = root.el.querySelector(`[data-mark="${scope}:${gi}:${xi}"]`);
        const row = el && el.closest('.gem');
        const gi_gem = gem.name && gi_info ? gi_info.gems[k++] : null;
        if (!el) return;
        let text = '';
        let bad = false;
        if (gi_gem) {
          if (gi_gem.role === 'unknown') { text = tell(gi_gem.reason); bad = true; }
          else if (gi_gem.role === 'extra' && gi_gem.reason) text = tell(gi_gem.reason);
          else if (gi_gem.role === 'support' && gi_gem.accepted === false) { text = t`Incompatível: ${tell(gi_gem.reason)}`; bad = true; }
          else if (gi_gem.applies_to) text = t`Vale para ${gi_gem.applies_to}`;
        }
        el.textContent = text;
        row.classList.toggle('is-bad', bad);
      });
      const note = root.el.querySelector(`[data-note="${key}"]`);
      if (note) {
        const lines = [];
        if (gi_info && gi_info.disabled && group.gems.length && group.enabled !== false) lines.push(t`O motor não usa este grupo: ${tell(gi_info.disabled)}.`);
        if (gi_info && gi_info.custom_logic && gi_info.custom_logic.length) lines.push(t('Esta skill tem uma regra de dano que o motor ainda não calcula.'));
        note.textContent = lines.join(' ');
        note.hidden = !lines.length;
      }
      const part = root.el.querySelector(`[data-part="${key}"]`);
      if (part) {
        const parts = gi_info ? gi_info.parts || [] : [];
        const isMain = root.isPlayer && state.build.main.group === gi + 1;
        if (isMain && parts.length > 1) {
          const current = Math.min(state.build.main.part, parts.length);
          if (part.dataset.sig !== parts.join('|') + current) {
            part.dataset.sig = parts.join('|') + current;
            part.replaceChildren(h('select', {
              'aria-label': t('Parte da skill'), title: t('Parte da skill medida'),
              onchange: (e) => { state.build.main.part = Number(e.target.value); hooks.changed(); },
            }, parts.map((p, i) => h('option', { value: i + 1, selected: i + 1 === current }, p || t`Parte ${i + 1}`))));
          }
        } else if (part.firstChild) {
          part.dataset.sig = '';
          part.replaceChildren();
        }
      }
    });
  }
}
