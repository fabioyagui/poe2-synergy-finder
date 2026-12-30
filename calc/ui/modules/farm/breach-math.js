// Farm · Breach: a conta das levas anotadas, sem tela (prova: breach.check.mjs). Uma leva é um lote de Wombgifts nascidos com a mesma árvore:
// { id, at, farm, w, level, points, gifts, gift: {price, coin}, blood, minutes, gold, loot: [{name, qty, price, coin}], rates }.
// `rates` (chaos e ex por divine) é o câmbio do dia em que foi anotada: a conta velha não muda quando a moeda muda.
import { convert } from './session-math.js';

/** Uma leva em Divine. `missing`: o que ficou sem preço ou sem câmbio e por isso está fora da conta. */
export function sums(b) {
  let loot = 0, missing = 0;
  for (const x of b.loot) { const v = x.price == null ? null : convert(x.price * x.qty, x.coin, 'div', b.rates); if (v == null) missing += 1; else loot += v; }
  const cost = b.gift.price == null ? null : convert(b.gift.price * b.gifts, b.gift.coin, 'div', b.rates);
  return { loot, cost, missing: missing + (cost == null ? 1 : 0), profit: loot - (cost ?? 0) };
}
const per = (value, amount, unit = 1) => (amount > 0 ? (value / amount) * unit : null);
/** Lucro e Gold por Wombgift, por 1.000 Hiveblood e por hora. A hora só conta as levas que têm tempo. */
export function rate(rows) {
  const add = (f, list = rows) => list.reduce((a, b) => a + f(b), 0), timed = rows.filter((b) => b.minutes > 0), hours = add((b) => b.minutes, timed) / 60;
  const gifts = add((b) => b.gifts), blood = add((b) => b.blood), profit = (b) => sums(b).profit;
  return { batches: rows.length, gifts, blood, missing: add((b) => sums(b).missing), profit: add(profit), gold: add((b) => b.gold),
    profitGift: per(add(profit), gifts), profitBlood: per(add(profit), blood, 1000), profitHour: per(add(profit, timed), hours),
    goldGift: per(add((b) => b.gold), gifts), goldBlood: per(add((b) => b.gold), blood, 1000), goldHour: per(add((b) => b.gold, timed), hours) };
}
/** Uma linha por farm e nível: nível diferente gasta Hiveblood diferente, e misturar esconde qual rende mais. */
export function compare(rows) {
  const groups = new Map();
  for (const b of rows) { const key = `${b.farm}|${b.level}`; groups.set(key, [...(groups.get(key) || []), b]); }
  return [...groups.values()].map((list) => ({ farm: list[0].farm, w: list[0].w, level: list[0].level, ...rate(list) }));
}
export const good = (b) => Boolean(b) && typeof b.id === 'string' && Number.isFinite(b.at) && b.gifts > 0 && b.blood >= 0 && Array.isArray(b.loot) && Boolean(b.gift) && Boolean(b.rates) && b.gold >= 0;

/** Chances que o texto do jogo diz por inteiro: stat -> [item, por quanto dividir o número para virar fração]. */
const STATED = { 'brequel_reward_desecration_chance_%': ['Altered Collarbone', 100], 'brequel_reward_essence_chance_%': ['Essence of the Breach', 100], 'brequel_reward_breachlord_sac_chance_%': ['Breachlord Sac', 10000] };
/** Quanto valem por Wombgift só essas chances, com o preço de hoje, em Divine. Ignora todo o resto que nasce, e a cópia do mesmo tipo
 * (Wild Growth). null sem nenhuma dessas passivas, sem preço, ou quando tudo vira Gold ou Catalyst. */
export function stated(rows, priceOf) {
  const of = (stat) => rows.find((r) => r.stat === stat)?.value ?? 0;
  if (of('brequel_reward_convert_items_to_gold') || of('brequel_reward_only_catalysts')) return null;
  const items = 1 + of('brequel_reward_additional_item_chance_%') / 100;
  const parts = Object.entries(STATED).filter(([stat]) => of(stat)).map(([stat, [name, by]]) => ({ name, chance: of(stat) / by, price: priceOf(name) }));
  if (!parts.length || parts.some((p) => p.price == null)) return null;
  return { items, parts, value: items * parts.reduce((a, p) => a + p.chance * p.price, 0) };
}
