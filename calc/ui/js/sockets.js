// Edita sockets e rolls no TEXTO do item: é ele que a build guarda e que o motor lê (formato do jogo ou do PoB).

const isRuneLine = (l) => /\{rune\}/.test(l) || /\(rune\)\s*$/.test(l);

/** Troca os sockets do item. `runes`: um nome por socket, ou null para vazio. As linhas das runas saem dos dados do
 *  motor pelos nomes (`Rune:`), então as que estavam escritas no texto são retiradas. */
export function withSockets(text, runes) {
  const lines = String(text).replace(/\r\n/g, '\n').trimEnd().split('\n');
  // `Implicits: N` conta as N linhas seguintes, e as de runa entram nessa conta.
  const head = lines.findIndex((l) => /^Implicits:\s*\d+/.test(l.trim()));
  if (head >= 0) {
    const n = Number(/\d+/.exec(lines[head])[0]);
    const gone = lines.slice(head + 1, head + 1 + n).filter(isRuneLine).length;
    lines[head] = `Implicits: ${n - gone}`;
  }
  const block = runes.length ? [`Sockets: ${runes.map(() => 'S').join(' ')}`, ...runes.map((r) => `Rune: ${r || 'None'}`)] : [];
  const out = [];
  let placed = false;
  for (const l of lines) {
    if (isRuneLine(l) || /^Rune:/.test(l.trim())) continue;
    if (/^Sockets:/.test(l.trim())) {
      if (!placed) out.push(...block);
      placed = true;
      continue;
    }
    out.push(l);
  }
  if (!placed && block.length) {
    // Sem linha de sockets: entra antes do primeiro campo ou separador depois do nome e da base; senão, no fim.
    let at = out.findIndex((l, i) => i > 1 && (/^-{4,}$/.test(l.trim()) || /^(Implicits|Item Level|Quality|LevelReq|Requires|Variant|Selected Variant)\b/.test(l.trim())));
    if (at < 0) at = out.length;
    out.splice(at, 0, ...block);
  }
  return `${out.join('\n')}\n`;
}

/** Sobe a qualidade escrita no texto para pelo menos `quality`. */
export function withQuality(text, quality) {
  const now = /^Quality: \+?(\d+)/m.exec(text);
  if (now) return Number(now[1]) >= quality ? text : text.replace(/^Quality: .*$/m, `Quality: ${quality}`);
  const lines = text.trimEnd().split('\n');
  let at = lines.findIndex((l, i) => i > 1 && (/^-{4,}$/.test(l.trim()) || /^(Implicits|Item Level|Sockets|LevelReq|Requires|Variant|Selected Variant)\b/.test(l.trim())));
  if (at < 0) at = lines.length;
  lines.splice(at, 0, `Quality: ${quality}`);
  return `${lines.join('\n')}\n`;
}

const RANGE = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;

/** As linhas com faixa ainda no texto: [{ index, text, roll }], com `roll` de 0 a 1 (0,5 quando não escrito). */
export function rolls(text) {
  return String(text).split('\n').map((line, index) => {
    if (!new RegExp(RANGE.source).test(line) || /^(Prefix|Suffix):/.test(line.trim())) return null;
    const m = /\{range:([\d.]+)/.exec(line);
    return { index, line, roll: m ? Number(m[1]) : 0.5 };
  }).filter(Boolean);
}

export function rollText(line, roll) {
  const decimals = (s) => (s.split('.')[1] || '').length;
  return line.replace(/\{[^}]*\}/g, '').replace(RANGE, (_, a, b) => {
    const v = Number(a) + (Number(b) - Number(a)) * roll;
    return String(Number(v.toFixed(Math.max(decimals(a), decimals(b)))));
  }).replace(/\+-/g, '-');
}

export function withRoll(text, index, roll) {
  const lines = text.split('\n');
  const clean = lines[index].replace(/\{range:[^}]*\}/, '');
  lines[index] = `{range:${roll}}${clean}`;
  return lines.join('\n');
}

/** Escolhas do item (`Variant:`): { names, selected } ou null. */
export function variants(text) {
  const names = [...String(text).matchAll(/^Variant: (.+)$/gm)].map((m) => m[1].trim());
  if (names.length < 2) return null;
  const m = /^Selected Variant: (\d+)$/m.exec(text);
  return { names, selected: m ? Number(m[1]) : names.length };
}

export function withVariant(text, n) {
  if (/^Selected Variant: \d+$/m.test(text)) return text.replace(/^Selected Variant: \d+$/m, `Selected Variant: ${n}`);
  const lines = text.split('\n');
  lines.splice(lines.findIndex((l) => l.startsWith('Variant: ')), 0, `Selected Variant: ${n}`);
  return lines.join('\n');
}
