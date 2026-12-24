// O equipamento do Squire não vem no código do PoB. Aqui a página lembra o último que ele usou (neste navegador) e leva
// todas as peças de uma vez, em texto, para outro navegador ou endereço. Também lê o arquivo que o PoB grava ao importar o
// personagem da conta: é a resposta da API da GGG (campo `squire`, desde 2026-12-18), que o código do PoB não leva.
import { t } from './i18n.js';
import { h } from './dom.js';
import { hooks } from './state.js';
import { OWN_SQUIRE } from './site.js';
import { COMPANION_SLOTS } from './items.js';

const KEY = 'calc-ui:squire';
const CLASS_SLOT = { Helmets: 'Helmet', 'Body Armours': 'Body Armour', Gloves: 'Gloves', Boots: 'Boots' };
const copy = (items) => items.map(({ slot, text }) => ({ slot, text }));
const isSquire = (c) => /squire/i.test(c.skill);

/** O último equipamento guardado, ou null. */
export function recall() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || 'null');
    return Array.isArray(list) && list.length ? copy(list.filter((i) => COMPANION_SLOTS.includes(i.slot) && typeof i.text === 'string')) : null;
  } catch { return null; }
}

/** Guarda o equipamento da build. Vazio não apaga o que já estava guardado: é o caso de uma importação nova. */
export function remember(build) {
  const items = (build.companions || []).find(isSquire)?.items || [];
  if (items.length) try { localStorage.setItem(KEY, JSON.stringify(copy(items))); } catch { /* sem armazenamento */ }
}

export const toText = (items) => items.map((i) => `[${i.slot}]\n${i.text.trim()}`).join('\n\n');

/** Lê o texto de `toText`, ou vários Ctrl+C do jogo um embaixo do outro (o slot sai de "Item Class"). */
export function parse(text) {
  const out = new Map();
  const marked = COMPANION_SLOTS.some((s) => text.includes(`[${s}]`));
  const parts = marked ? text.split(new RegExp(`^\\[(${COMPANION_SLOTS.join('|')})\\][ \\t]*\\r?$`, 'm')).slice(1) : text.split(/^(?=Item Class:)/m);
  if (marked) for (let i = 0; i < parts.length; i += 2) { if (parts[i + 1]?.trim()) out.set(parts[i], parts[i + 1].trim()); }
  else for (const p of parts) {
    const name = /^Item Class:\s*(.+?)\s*$/m.exec(p)?.[1];
    if (!name) continue;
    const slot = CLASS_SLOT[name] || (/Mace|Sword|Axe|Shield|Buckler|Spear|Flail|Dagger|Claw|Sceptre|Wand|Stave|Staff|Bow|Quiver|Foci|Focus/.test(name) ? (out.has('Weapon 1') ? 'Weapon 2' : 'Weapon 1') : null);
    if (slot) out.set(slot, p.trim());
  }
  return [...out].map(([slot, txt]) => ({ slot, text: txt }));
}

/** Onde o PoB grava a resposta da conta. Dá para colar na janela de abrir arquivo do Windows. */
export const POB_FILE = '%APPDATA%\\Path of Building Community (PoE2)\\poe_api_response.json';

const API_SLOT = { Weapon: 'Weapon 1', Offhand: 'Weapon 2', Helm: 'Helmet', BodyArmour: 'Body Armour', Gloves: 'Gloves', Boots: 'Boots' };
/** "[EnergyShield|Energy Shield]" -> "Energy Shield"; "[Fire]" -> "Fire". */
const plain = (s) => String(s).replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, '$1');

/** Um item da API no formato do Ctrl+C do jogo, que é o que o motor lê. */
function itemText(i) {
  const lines = (list, tag) => (list || []).flatMap((m) => {
    const flags = [...(tag ? [tag] : []), ...Object.keys(m.flags || {}).filter((f) => m.flags[f])];
    return plain(m.description ?? m).split('\n').map((l) => l + flags.map((f) => ` (${f})`).join(''));
  });
  const value = (v) => `${plain(v[0])}${v[1] === 1 ? ' (augmented)' : ''}`;
  const props = (i.properties || []).filter((p) => p.values?.length).map((p) => `${plain(p.name)}: ${p.values.map(value).join(', ')}`);
  const reqs = (i.requirements || []).filter((r) => r.values?.length).map((r) => (r.name === 'Level' ? `Level ${r.values[0][0]}` : `${r.values[0][0]} ${plain(r.name)}`));
  return [
    [`Rarity: ${i.rarity}`, i.name && plain(i.name), plain(i.typeLine)],
    props,
    reqs.length ? [`Requires: ${reqs.join(', ')}`] : [],
    i.sockets?.length ? [`Sockets: ${i.sockets.map(() => 'S').join(' ')}`] : [],
    i.ilvl > 0 ? [`Item Level: ${i.ilvl}`] : [],
    lines(i.enchantMods, 'enchant'),
    lines(i.runeMods, 'rune'),
    lines(i.implicitMods, 'implicit'),
    (i.grantedSkills || []).map((g) => `${plain(g.name)}: ${plain(g.values?.[0]?.[0] ?? '')}`),
    lines(i.explicitMods),
    i.corrupted ? ['Corrupted'] : [],
    i.mirrored || i.duplicated ? ['Mirrored'] : [],
  ].map((b) => b.filter(Boolean)).filter((b) => b.length).map((b) => b.join('\n')).join('\n--------\n');
}

/** A gem Summon Squire da resposta da conta, com as encaixadas: { level, quality, gems }. null se não veio. */
function summonOf(c) {
  const number = (g, name) => Number(String((g.properties || []).find((p) => plain(p.name) === name)?.values?.[0]?.[0] ?? '').match(/\d+/)?.[0]) || 0;
  const gem = (g) => ({ name: g.typeLine, level: number(g, 'Level') || 1, quality: number(g, 'Quality'), enabled: true });
  const own = (c.skills || []).find((g) => g.typeLine === 'Summon Squire');
  return own ? { ...gem(own), gems: [...(own.socketedItems || [])].sort((a, b) => a.socket - b.socket).map(gem) } : null;
}

/** O equipamento do Squire no arquivo do PoB: { items, level }. Lança o motivo quando não dá. */
export function fromPobFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(t('Este não é o arquivo poe_api_response.json do PoB.')); }
  const c = data?.character;
  if (Array.isArray(data?.characters)) throw new Error(t('O arquivo só tem a lista de personagens. No PoB, importe o personagem e escolha o arquivo de novo.'));
  if (!c) throw new Error(t('Este não é o arquivo poe_api_response.json do PoB.'));
  const items = (c.squire || []).map((i) => ({ slot: API_SLOT[String(i.inventoryId).replace('MercenaryCompanion', '')], text: itemText(i) })).filter((i) => i.slot);
  if (!items.length) throw new Error(t('O personagem deste arquivo não tem equipamento de Squire.'));
  return { items, level: c.level, summon: summonOf(c), cls: String(c.class || '').replace(/\d+$/, ''), saved: data.saved };
}

/** Na versão local, o serve.py lê o arquivo do PoB sozinho; uma cópia privada pode trazer as peças. No site público, null. */
export async function fromLocal() {
  const url = OWN_SQUIRE || (['localhost', '127.0.0.1'].includes(location.hostname) ? '/local/squire' : null);
  if (!url) return null;
  try {
    const r = await fetch(url);
    const data = r.ok ? await r.json() : null;
    return data && fromPobFile(JSON.stringify(data));
  } catch { return null; }
}

/** Quando o PoB gravou o arquivo, no formato da pessoa. */
export const savedAt = (kit) => new Date(kit.saved).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

/** Campo de arquivo (escolher ou arrastar). `onKit({ items, level })` recebe as peças; o arquivo não sai do navegador. */
export function filePicker(onKit) {
  const note = h('p', { class: 'hint', role: 'status' });
  const read = async (file) => {
    if (!file) return;
    try {
      const kit = fromPobFile(await file.text());
      note.textContent = t`${kit.items.length} peças do Squire lidas (personagem nível ${kit.level}).`;
      note.classList.remove('error-text');
      onKit(kit);
    } catch (e) { note.textContent = e.message; note.classList.add('error-text'); onKit(null); }
  };
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => { read(e.target.files[0]); e.target.value = ''; } });
  const el = h('div', { class: 'kit-file', ondragover: (e) => e.preventDefault(), ondrop: (e) => { e.preventDefault(); read(e.dataTransfer.files[0]); } },
    h('p', { class: 'hint' }, t('No PoB, importe o personagem da sua conta: ele grava as peças do Squire num arquivo. Escolha ou arraste esse arquivo aqui. Na janela de abrir, cole este caminho:')),
    h('code', {}, POB_FILE),
    h('button', { type: 'button', onclick: () => input.click() }, t('Escolher o arquivo do PoB')), input, note);
  return { el, reset: () => { note.textContent = ''; note.classList.remove('error-text'); } };
}

/** Botões de levar e trazer todas as peças do Squire `c`; `done()` redesenha quem mostra as peças. */
export function kitBar(c, done) {
  const last = c.items.length ? null : recall();
  const note = h('p', { class: 'hint', role: 'status' });
  const area = h('textarea', { rows: 6, spellcheck: false, 'aria-label': t('Peças do Squire'), placeholder: '[Weapon 1]\n…' });
  const box = h('div', { class: 'kit-paste', hidden: true },
    h('p', { class: 'hint' }, t('Cole aqui o texto de "Copiar todas as peças", ou várias peças copiadas do jogo (Ctrl+C), uma embaixo da outra.')), area,
    h('button', { type: 'button', class: 'primary', onclick: () => {
      const got = parse(area.value);
      if (!got.length) { note.textContent = t('Não achei nenhuma peça neste texto.'); return; }
      put(got);
    } }, t('Equipar')));
  const put = (got) => wear([...c.items.filter((i) => !got.some((g) => g.slot === i.slot)), ...got]);
  const file = filePicker((kit) => { if (kit) put(kit.items); });
  file.el.hidden = true;
  const wear = (items) => { c.items = items; hooks.changed(); done(); };
  return h('div', { class: 'kit' },
    h('div', { class: 'actions' },
      last ? h('button', { type: 'button', class: 'primary', onclick: () => wear(last) }, t`Usar o último equipamento (${last.length} peças)`) : null,
      h('button', { type: 'button', class: c.items.length || last ? '' : 'primary', onclick: async () => {
        const local = await fromLocal();
        if (local) put(local.items); else file.el.hidden = !file.el.hidden;
      } }, t('Ler do arquivo do PoB')),
      h('button', { type: 'button', onclick: () => { box.hidden = !box.hidden; if (!box.hidden) area.focus(); } }, t('Colar várias peças')),
      c.items.length ? h('button', { type: 'button', onclick: async () => {
        const text = toText(c.items);
        try { await navigator.clipboard.writeText(text); note.textContent = t('Copiado. Na outra página, use "Colar várias peças".'); } catch {
          box.hidden = false; area.value = text; area.select(); note.textContent = t('Copie o texto abaixo.');
        }
      } }, t('Copiar todas as peças')) : null),
    note, file.el, box);
}
