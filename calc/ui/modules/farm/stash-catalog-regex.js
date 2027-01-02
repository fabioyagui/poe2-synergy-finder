// Find these particular items, not just anything sharing one desirable affix.
// The stash tests quoted groups on separate lines. OR stays inside one group.
export const LIMIT = 250;
const clean = s => s.toLowerCase().replace(/[^\p{L}\p{N}%: ,.'-]+/gu, ' ').replace(/\s+/g,' ').trim();
const escape = s => s.replace(/\./g, '\\.');
function contents({item}) {
  return [item.name, item.base, ...item.mods, item.area && 'Area Level: ' + item.area,
    item.ilvl && 'Item Level: ' + item.ilvl].filter(Boolean).map(clean);
}
const includes = (lines, term) => lines.some(s => s.includes(term));
function fragments(s) {
  // Rare names have two words. Retain both, never a generic base like “relic”.
  const pair = /^([a-z]+) ([a-z]+)$/.exec(s);
  if (!pair || / (?:relic|barya)$/.test(s)) return [];
  return [4,5,6].map(n => pair[1].slice(-n) + ' ' + pair[2].slice(0,n));
}
function format(parts) {
  return parts.map(alternatives => '"' + alternatives.map(escape).join('|') + '"').join(' ');
}
export function searches(list, selected) {
  const all = list.map(e => ({ key:e.key, lines:contents(e), item:e.item }));
  const rest = all.filter(e => !selected.has(e.key));
  const groups = new Map(), pages = [];
  // A shared second criterion (e.g. Item Level for Baryas) must never be
  // applied to other items in the OR group.
  for (const {item, lines} of all.filter(e => selected.has(e.key))) {
    const title = lines[0] || clean(item.base);
    if (!title) continue;
    let disambiguate = rest.filter(e => includes(e.lines,title));
    const extra = [];
    if (item.kind === 'barya' && item.ilvl) extra.push('item level: ' + item.ilvl);
    if (item.kind === 'barya' && item.area) extra.push('area level: ' + item.area);
    for (const term of extra) disambiguate = disambiguate.filter(e => includes(e.lines,term));
    while (disambiguate.length) {
      let best = null;
      for (const s of lines.slice(1)) {
        if (!s || !s.match(/[a-z]/) || format([[title], ...extra.map(v=>[v]),[s]]).length > LIMIT) continue;
        const matches = disambiguate.filter(e => includes(e.lines,s));
        if (matches.length < disambiguate.length && (!best || matches.length < best.matches.length ||
          (matches.length === best.matches.length && s.length < best.s.length))) best = {s,matches};
      }
      if (!best) break;
      extra.push(best.s);
      disambiguate = best.matches;
    }
    const key = JSON.stringify(extra);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(title);
  }
  for (const [key,titles] of groups) {
    const extra = JSON.parse(key).map(t=>[t]);
    function push(terms) {
      const parts = [terms, ...extra];
      const matches = all.filter(e => parts.every(group => group.some(t => includes(e.lines,t))));
      const keys = matches.filter(e => selected.has(e.key)).map(e => e.key);
      pages.push({ query:format(parts), keys, extras:matches.length - keys.length });
    }
    const shorter = new Set();
    const shorten = !extra.length && format([[...titles]]).length > LIMIT;
    for (const title of titles) {
      const term = shorten ? fragments(title).find(s =>
        !rest.some(e => includes(e.lines,s))) : null;
      shorter.add(term || title);
    }
    let terms = [];
    for (const term of shorter) {
      if (terms.length && format([[...terms,term], ...extra]).length > LIMIT) {
        push(terms); terms = [];
      }
      terms.push(term);
    }
    if (terms.length) push(terms);
  }
  return pages;
}
