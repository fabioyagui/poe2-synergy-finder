// A arte do jogo para a árvore: folhas de ui/art (ui/tools/build_tree_art.py, a partir das texturas do PoB instalado).
// Cada folha tem versões reduzidas, para o desenho afastado não cintilar. Sem ui/art, a árvore usa as formas simples.
import { GAME_ART } from './site.js';

const BASE = 'art/';
let index = null;
let started = false;
const sheets = new Map(); // nome -> [imagem inteira, 1/2, 1/4]
const asked = new Set();
let notify = () => {};

const shrink = (image, k) => createImageBitmap(image, { resizeWidth: Math.round(image.width / k), resizeHeight: Math.round(image.height / k), resizeQuality: 'high' });

/** O ícone de um nó não alocado: o mesmo desenho, escuro e quase sem cor. */
function dimmed(image) {
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const g = c.getContext('2d');
  g.filter = 'grayscale(0.45) brightness(0.7)';
  g.drawImage(image, 0, 0);
  return c;
}

async function load(name) {
  if (asked.has(name)) return;
  asked.add(name);
  try {
    const r = await fetch(`${BASE}${name}.webp`);
    if (!r.ok) return;
    const full = await createImageBitmap(await r.blob());
    const levels = [full, await shrink(full, 2), await shrink(full, 4)];
    sheets.set(name, levels);
    if (name === 'icons-on') sheets.set('icons-off', levels.map(dimmed));
    notify();
  } catch { /* fica a forma simples */ }
}

/** Começa a baixar a arte; `redraw` é chamado a cada folha pronta. */
export async function start(redraw) {
  notify = redraw;
  if (started || !GAME_ART) return;
  started = true;
  try {
    const r = await fetch(`${BASE}art.json`);
    if (!r.ok) return;
    index = await r.json();
    for (const name of ['frames', 'icons-on', 'patterns', 'ring', 'ring-active']) load(name);
    notify();
  } catch { index = null; }
}

export const ready = () => Boolean(index && sheets.has('frames') && sheets.has('icons-off'));

const level = (levels, ratio) => (ratio <= 0.25 ? levels[2] : ratio <= 0.5 ? levels[1] : levels[0]);

function piece(ctx, sheet, rect, x, y, w, dpr) {
  const levels = sheets.get(sheet);
  if (!levels || !rect) return false;
  const image = level(levels, (w * dpr) / rect[2]);
  const k = image.width / levels[0].width;
  const hgt = (w * rect[3]) / rect[2];
  ctx.drawImage(image, rect[0] * k, rect[1] * k, rect[2] * k, rect[3] * k, x - w / 2, y - hgt / 2, w, hgt);
  return true;
}

export const icon = (ctx, path, lit, x, y, w, dpr) => piece(ctx, lit ? 'icons-on' : 'icons-off', index.icons[path], x, y, w, dpr);
export const frame = (ctx, name, x, y, w, dpr) => piece(ctx, 'frames', index.frames[name], x, y, w, dpr);
export const hasFrame = (name) => Boolean(index.frames[name]);
export const pattern = (ctx, path, x, y, w, dpr) => piece(ctx, 'patterns', index.patterns[path], x, y, w, dpr);

/** Folha inteira centrada em (x, y), girada em `angle`. */
function whole(ctx, name, x, y, w, dpr, angle = 0) {
  const levels = sheets.get(name);
  if (!levels) return;
  const image = level(levels, (w * dpr) / levels[0].width);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.drawImage(image, -w / 2, -w / 2, w, w);
  ctx.restore();
}

/** O centro da árvore: a ilustração da ascendência (ou da classe) dentro do anel, com o início da classe aceso. */
export function center(ctx, names, angle, x, y, s, dpr) {
  const key = index && names.map((n) => index.centers[n]).find(Boolean);
  if (key) {
    load(key);
    whole(ctx, key, x, y, 3000 * s, dpr);
  }
  if (angle !== null) whole(ctx, 'ring-active', x, y, 4000 * s, dpr, angle);
  whole(ctx, 'ring', x, y, 4000 * s, dpr);
}
