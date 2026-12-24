// Emblemas das medalhas quando a página não leva a arte do jogo: números para atos e mapas, desenhos nossos para o resto.
const TEXT = { act1: 'I', act2: 'II', act3: 'III', act4: 'IV', act5: 'V', act6: 'VI', t5: '5', t10: '10', t15: '15', t16: '16' };
const DRAWN = {
  breach: 'M4 20c3-9 6-13 16-16M4 20c7-1 13-4 16-16M9 15l-4-3M15 9l3 4',
  delirium: 'M12 4c5 0 7 3 7 7 0 5-4 9-7 9s-7-4-7-9c0-4 2-7 7-7zM8 11l3 1M16 11l-3 1M9 16c2-1 4-1 6 0',
  ritual: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 3l5.3 16.3L3.4 9.2h17.2L6.7 19.3z',
  expedition: 'M7 21l10-10M13 5l6 6M12 4c4-1 7 2 8 6M4 14l4 4',
  abyss: 'M3 6l5 4-2 4 6 2-1 5M21 5l-6 4 1 4-4 3M8 10l7-1',
  chaos: 'M12 2v20M2 12h20M5 5l14 14M19 5L5 19M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  sekhemas: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9M10 18h4',
  mapboss: 'M12 3c5 0 8 3 8 7 0 3-1 4-3 5v4H7v-4c-2-1-3-2-3-5 0-4 3-7 8-7zM9 10v1M15 10v1M10 19v-2M14 19v-2',
  citadel: 'M4 21V8h3v3h3V8h4v3h3V8h3v13zM10 21v-4a2 2 0 0 1 4 0v4M12 8V3l4 1.5-4 1.5',
  pinnacle: 'M3 18L5 7l5 5 2-8 2 8 5-5 2 11zM3 21h18',
  uber: 'M3 15L5 6l5 4 2-7 2 7 5-4 2 9zM5 18h14M8 21h8M12 12v.1',
};

/** Devolve o emblema da medalha `id`: texto curto ou um <svg>. */
export function glyph(id, name) {
  if (!DRAWN[id]) return TEXT[id] || name.slice(0, 2);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', DRAWN[id]);
  svg.append(path);
  return svg;
}
