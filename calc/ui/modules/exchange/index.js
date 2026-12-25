// Faixa de câmbio, fixa no topo de todas as abas: quanto vale 1 Divine, as 10 moedas mais negociadas com a variação de 1, 3
// e 7 dias, e um conversor. Usa os preços da aba Farm. Só na página local, que consegue atualizar os preços. Para tirar,
// apague esta pasta e a linha dela em js/main.js.
import { h, fill } from '../../js/dom.js';
import { lang, locale } from '../../js/i18n.js';
import { moved, inUnit } from '../farm/coins.js';

const HERE = new URL('.', import.meta.url);
const read = (url, spare) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : spare)).catch(() => spare);
document.head.append(h('link', { rel: 'stylesheet', href: new URL('exchange.css', HERE).href }));
const dict = lang === 'pt' ? {} : await read(new URL(`${lang}.json`, HERE), {});
const t = (s, ...v) => (dict[s] ?? s).replace(/\{(\d)\}/g, (_, i) => v[i]);
const icons = await read(new URL('art/index.json', HERE), {});

const DAYS = [1, 3, 7], TOP = 10, HOUR = 3600000;
const UNITS = [['chaos', 'Chaos Orb', 'chaos'], ['div', 'Divine Orb', 'div'], ['ex', 'Exalted Orb', 'ex']];
const small = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3 });
const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const amount = (v) => (v >= 100 ? whole : small).format(v);
const last = (line) => line.findLast((v) => v != null);
const KEY = 'calc-ui:exchange:';
const load = (k, spare) => { try { return localStorage.getItem(KEY + k) ?? spare; } catch { return spare; } };
const store = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch { /* sem armazenamento: vale só agora */ } };

/** Número digitado: aceita vírgula ou ponto decimal ("1,5", "1.5") e milhar com os dois ("1.250,5"). */
export function parse(text) {
  let s = text.replace(/\s/g, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replaceAll('.', '').replace(',', '.') : s.replaceAll(',', '');
  s = s.replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(s) ? Number(s) : null;
}

const icon = (name) => (icons[name] ? h('img', { src: new URL(`art/${icons[name]}`, HERE).href, alt: '', width: 32, height: 32 }) : null);

function change(line, times) {
  return h('span', { class: 'fx-moves' }, DAYS.map((n) => {
    const v = moved(line, times, n), flat = v == null || Math.abs(v) < 0.005;
    return h('span', { class: flat ? '' : v > 0 ? 'fx-up' : 'fx-down', title: t('{0} d', n) }, v == null ? '—' : `${flat ? '' : v > 0 ? '+' : '−'}${whole.format(Math.abs(v) * 100)}%`);
  }));
}

let d = null, rate = null, unit = load('unit', 'div'), typed = load('amount', '1'), folded = load('folded', innerWidth < 760 ? '1' : '') === '1', busy = false, failed = 0;
const bar = h('section', { class: 'fx', 'aria-label': t('Câmbio') });
const rates = h('div', { class: 'fx-rates' }), coins = h('ul', { class: 'fx-coins' }), out = h('output', { class: 'fx-out' }), when = h('span', { class: 'fx-when' });
const input = h('input', { type: 'text', inputmode: 'decimal', value: typed, 'aria-label': t('Valor para converter'), oninput: () => { typed = input.value; store('amount', typed); convert(); } });
const picks = UNITS.map(([id, name, text]) => h('button', { type: 'button', title: name, onclick: () => { unit = id; store('unit', id); convert(); } }, icon(name), text));
const fold = h('button', { type: 'button', class: 'fx-fold', onclick: () => { folded = !folded; store('folded', folded ? '1' : ''); drawFold(); } });

function drawFold() { coins.hidden = folded; fold.textContent = folded ? t('Mostrar moedas') : t('Esconder moedas'); fold.setAttribute('aria-expanded', String(!folded)); }

function convert() {
  picks.forEach((b, i) => b.setAttribute('aria-pressed', String(UNITS[i][0] === unit)));
  const v = parse(typed);
  input.setAttribute('aria-invalid', String(Boolean(typed.trim()) && v == null));
  if (v == null || !rate) { fill(out, typed.trim() && v == null ? t('Digite só o número') : ''); return; }
  const div = v / rate[unit];
  fill(out, '= ', UNITS.filter(([id]) => id !== unit).map(([id, name, text], i) => [i ? h('i', {}, '·') : null, h('b', {}, amount(div * rate[id])), icon(name), h('span', {}, text)]));
}

/** "Perfect Orb of Augmentation" -> "Perfect Augmentation": cabe no cartão; o nome inteiro fica na dica. */
const short = (name) => name.replace(/ ?\bOrb\b( of)?/, '').trim();

/** O preço na maior moeda em que ele passa de 1. */
function price(div) {
  const [id, , text] = div >= 1 ? UNITS[1] : div * rate.chaos >= 1 ? UNITS[0] : UNITS[2];
  return `${amount(div * rate[id])} ${text}`;
}

function drawAge() {
  if (!d) return;
  const min = Math.max(0, Math.round((Date.now() - Date.parse(d.snapshots.last)) / 60000));
  when.className = `fx-when${min > 360 ? ' fx-old' : ''}`;
  when.textContent = busy ? t('atualizando…') : min < 60 ? t('há {0} min', min) : t('há {0} h', Math.round(min / 60));
  when.title = `poe.ninja · ${d.league}`;
}

function draw() {
  const c = d.coins, times = c.times.map(Date.parse), of = (name) => c.items.find((x) => x.name === name);
  const chaos = of('Chaos Orb'), ex = of('Exalted Orb');
  rate = { div: 1, chaos: 1 / last(chaos.line), ex: 1 / last(ex.line) };
  const one = c.times.map(() => 1);
  fill(rates, icon('Divine Orb'), h('strong', {}, '1 Divine ='), [[ex, 'ex'], [chaos, 'chaos']].map(([x, id]) => h('span', { class: 'fx-rate' },
    h('span', { class: 'fx-price' }, h('b', {}, amount(rate[id])), icon(x.name), id), change(inUnit(one, x.line), times))));
  const volume = new Map(d.items.map((i) => [i.name, i.vol.at(-1) ?? 0])), basic = UNITS.map((u) => u[1]);
  const top = c.items.filter((x) => !basic.includes(x.name) && last(x.line)).sort((a, b) => (volume.get(b.name) || 0) - (volume.get(a.name) || 0)).slice(0, TOP);
  fill(coins, top.map((x) => {
    const v = last(x.line);
    return h('li', { title: `${x.name}: ${UNITS.map(([id, , text]) => `${amount(v * rate[id])} ${text}`).join(' · ')}\n${t('Variação medida em Divine')}` },
      h('span', { class: 'fx-head' }, icon(x.name), h('span', {}, h('span', { class: 'fx-name' }, short(x.name)), h('b', {}, price(v)))), change(x.line, times));
  }));
  drawAge(); convert();
}

async function refresh() {
  const got = await read(new URL('../farm/data/prices.json', HERE), null);
  if (got?.coins?.items?.length && got.snapshots.last !== d?.snapshots.last) { d = got; draw(); }
}

/** Com a página à vista, preços novos a cada hora; depois de uma falha, espera meia hora. */
async function keepFresh() {
  if (document.hidden || busy) return;
  await refresh();
  if (d && Date.now() - Date.parse(d.snapshots.last) > HOUR && Date.now() - failed > HOUR / 2) {
    busy = true; drawAge();
    try {
      const r = await fetch('/local/farm/update', { method: 'POST', headers: { 'X-Hideout': 'farm' } });
      if (!r.ok || !(await r.json()).ok) throw new Error(`HTTP ${r.status}`);
      await refresh();
    } catch (e) { console.warn('câmbio: atualização:', e); failed = Date.now(); }
    busy = false;
  }
  drawAge();
}

await refresh();
if (d) {
  bar.append(h('div', { class: 'fx-top' }, rates, h('div', { class: 'fx-convert' }, input, h('div', { class: 'fx-units', role: 'group', 'aria-label': t('Moeda do valor digitado') }, picks), out), h('div', { class: 'fx-end' }, h('span', { class: 'fx-key' }, t('Variação:'), h('span', { class: 'fx-moves' }, DAYS.map((n) => h('span', {}, t('{0} d', n))))), when, fold)), coins);
  drawFold();
  const top = document.querySelector('.topbar');
  top.after(bar);
  // As colunas e a árvore medem a altura livre por --bar: a faixa entra nessa conta.
  const root = document.documentElement.style;
  const fit = () => {
    const fixed = getComputedStyle(top).position === 'sticky' ? top.offsetHeight : 0;
    root.setProperty('--fx-top', `${fixed}px`);
    root.setProperty('--bar', `${top.offsetHeight + bar.offsetHeight}px`);
  };
  const watch = new ResizeObserver(fit);
  watch.observe(top); watch.observe(bar); fit();
  keepFresh();
  setInterval(keepFresh, 60000);
  document.addEventListener('visibilitychange', keepFresh);
}
