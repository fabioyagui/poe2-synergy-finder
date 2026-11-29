/* Mapa do ato: as zonas na MESMA posição do mapa-múndi do jogo (tecla U), com as ligações entre elas.
 *
 * Posições: data/mappins.js (tabela MapPins do jogo). Ligações: `c` de data/areas.js, entre pinos diferentes.
 * Um pino pode cobrir mais de uma área (The Crypt = níveis 1 e 2), como no jogo.
 * Só posições, nomes e linhas: a arte de fundo do mapa do jogo não entra.
 *
 * layout(act, PINS, AREAS) -> { nodes: [{id, n, x, y, areas, wp, town}], edges: [[idA, idB]], pinOf: {areaId: pinId} }
 * Sem DOM: `node renderer/actmap.js 2` imprime os pinos e as ligações do ato.
 */
(function (root) {
  'use strict';
  function layout(act, PINS, AREAS) {
    const pins = (PINS && PINS[act]) || [];
    const pinOf = {};
    pins.forEach((p) => p.a.forEach((id) => { pinOf[id] = p.id; }));
    const nodes = pins.map((p) => ({
      id: p.id, n: p.n, x: p.x, y: p.y, areas: p.a.slice(),
      wp: p.a.some((id) => AREAS[id] && AREAS[id].wp), town: p.a.some((id) => AREAS[id] && AREAS[id].town)
    }));
    const seen = new Set(), edges = [];
    pins.forEach((p) => p.a.forEach((id) => ((AREAS[id] && AREAS[id].c) || []).forEach((other) => {
      const q = pinOf[other];
      if (!q || q === p.id) return;
      const key = p.id < q ? p.id + '|' + q : q + '|' + p.id;
      if (!seen.has(key)) { seen.add(key); edges.push(p.id < q ? [p.id, q] : [q, p.id]); }
    })));
    return { nodes, edges, pinOf };
  }

  root.ACTMAP = { layout };
  if (typeof module !== 'undefined' && require.main === module) {
    global.window = {};
    require('./data/areas.js'); require('./data/mappins.js');
    const m = layout(Number(process.argv[2] || 2), window.MAPPINS, window.AREAS);
    m.nodes.forEach((n) => console.log(String(n.x).padStart(4), String(n.y).padStart(4), n.n, n.wp ? '(WP)' : '', n.town ? '(cidade)' : ''));
    console.log(m.nodes.length + ' pinos, ' + m.edges.length + ' ligações');
  }
})(typeof window !== 'undefined' ? window : globalThis);
