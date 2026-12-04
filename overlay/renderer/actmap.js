/* Mapa do ato: as zonas e as ligações entre elas.
 *
 * Com pinos do jogo (data/mappins.js, tabela MapPins): as zonas ficam na MESMA posição do mapa-múndi (tecla U).
 * Sem pinos (PoE 2 hoje): layout automático das zonas da rota do ato, pelas ligações `c` de data/areas.js.
 *   - um pino por zona; variantes com o mesmo nome (G2_3/G2_3a Halani Gates, G4_8a/G4_8b Arastas) viram um pino;
 *   - camadas por distância (BFS) a partir da cidade, da esquerda para a direita; dentro da camada, ordem da rota;
 *   - algumas iterações de relaxamento para aproximar vizinhos e afastar pinos da mesma camada.
 *   Determinístico: a mesma rota dá sempre o mesmo desenho.
 *
 * layout(act, PINS, AREAS, routeAreas) -> { nodes: [{id, n, x, y, areas, wp, town}], edges: [[idA, idB]], pinOf: {areaId: pinId} }
 * Sem DOM: `node renderer/actmap.js 2` imprime os pinos e as ligações do ato (com os pinos do jogo, se houver).
 */
(function (root) {
  'use strict';
  function fromPins(pins, AREAS) {
    const pinOf = {};
    pins.forEach((p) => p.a.forEach((id) => { pinOf[id] = p.id; }));
    const nodes = pins.map((p) => ({
      id: p.id, n: p.n, x: p.x, y: p.y, areas: p.a.slice(),
      wp: p.a.some((id) => AREAS[id] && AREAS[id].wp), town: p.a.some((id) => AREAS[id] && AREAS[id].town)
    }));
    return { nodes, pinOf };
  }

  // Pinos automáticos: zonas da rota (na ordem) + vizinhas delas que estão no mesmo ato dos dados, agrupadas por nome.
  function autoPins(routeAreas, AREAS) {
    const ids = [];
    const add = (id) => { if (AREAS[id] && !ids.includes(id)) ids.push(id); };
    (routeAreas || []).forEach(add);
    const acts = new Set(ids.map((id) => AREAS[id].act));
    ids.slice().forEach((id) => (AREAS[id].c || []).forEach((c) => { if (AREAS[c] && acts.has(AREAS[c].act) && !AREAS[c].town) add(c); }));
    const byName = {};
    const pins = [];
    ids.forEach((id) => {
      const n = AREAS[id].n;
      if (byName[n]) { byName[n].a.push(id); return; }
      const p = { id: 'auto:' + id, n, a: [id], x: 0, y: 0 };
      byName[n] = p; pins.push(p);
    });
    return pins;
  }

  function autoLayout(pins, AREAS) {
    const pinOf = {};
    pins.forEach((p) => p.a.forEach((id) => { pinOf[id] = p.id; }));
    const by = {}; pins.forEach((p) => { by[p.id] = p; });
    const nb = {};
    pins.forEach((p) => { nb[p.id] = new Set(); p.a.forEach((id) => ((AREAS[id] || {}).c || []).forEach((c) => { const q = pinOf[c]; if (q && q !== p.id) nb[p.id].add(q); })); });
    pins.forEach((p) => nb[p.id].forEach((q) => nb[q].add(p.id)));
    // camadas: BFS a partir da cidade (ou do primeiro pino); pinos soltos vão para a última camada
    const start = pins.find((p) => p.a.some((id) => AREAS[id] && AREAS[id].town)) || pins[0];
    const layer = {}; layer[start.id] = 0;
    const queue = [start.id];
    while (queue.length) { const u = queue.shift(); nb[u].forEach((v) => { if (layer[v] === undefined) { layer[v] = layer[u] + 1; queue.push(v); } }); }
    let maxL = Math.max(0, ...Object.values(layer));
    pins.forEach((p) => { if (layer[p.id] === undefined) layer[p.id] = ++maxL; });
    const cols = {};
    pins.forEach((p) => { (cols[layer[p.id]] = cols[layer[p.id]] || []).push(p); });
    const DX = 120, DY = 58;
    const rows = Math.max(...Object.values(cols).map((c) => c.length));
    Object.entries(cols).forEach(([l, list]) => {
      list.forEach((p, i) => { p.x = 60 + l * DX; p.y = 40 + (i - (list.length - 1) / 2) * DY + ((rows - 1) * DY) / 2; });
    });
    // relaxamento: cada pino tende à média vertical dos vizinhos; depois afasta os da mesma camada
    const separate = () => Object.values(cols).forEach((list) => {
      list.sort((a, b) => a.y - b.y);
      for (let i = 1; i < list.length; i++) if (list[i].y - list[i - 1].y < DY) { const d = (DY - (list[i].y - list[i - 1].y)) / 2; list[i].y += d; list[i - 1].y -= d; }
    });
    for (let it = 0; it < 40; it++) {
      pins.forEach((p) => {
        const vs = [...nb[p.id]].map((q) => by[q].y);
        if (vs.length) p.y += (vs.reduce((a, b) => a + b, 0) / vs.length - p.y) * 0.3;
      });
      separate();
    }
    // a atração de um hub (a cidade) deixa a camada amontoada: só afastar até sobrar DY entre vizinhos de camada
    for (let it = 0; it < 30; it++) separate();
    const minY = Math.min(...pins.map((p) => p.y));
    pins.forEach((p) => { p.x = Math.round(p.x); p.y = Math.round(p.y - minY + 40); });
    return pins;
  }

  function layout(act, PINS, AREAS, routeAreas) {
    let pins = (PINS && PINS[act]) || [];
    if (!pins.length && routeAreas && routeAreas.length) pins = autoLayout(autoPins(routeAreas, AREAS), AREAS);
    const { nodes, pinOf } = fromPins(pins, AREAS);
    const seen = new Set(), edges = [];
    pins.forEach((p) => p.a.forEach((id) => ((AREAS[id] && AREAS[id].c) || []).forEach((other) => {
      const q = pinOf[other];
      if (!q || q === p.id) return;
      const key = p.id < q ? p.id + '|' + q : q + '|' + p.id;
      if (!seen.has(key)) { seen.add(key); edges.push(p.id < q ? [p.id, q] : [q, p.id]); }
    })));
    return { nodes, edges, pinOf };
  }

  root.ACTMAP = { layout, autoPins, autoLayout };
  if (typeof module !== 'undefined' && require.main === module) {
    global.window = {};
    require('./data/areas.js'); require('./data/mappins.js'); require('./data/classes.js'); require('./data/route.js');
    const act = Number(process.argv[2] || 1);
    const A = (window.ROUTE.acts.find((a) => a.act === act) || { steps: [] });
    const m = layout(act, window.MAPPINS, window.AREAS, A.steps.map((s) => s.area));
    m.nodes.forEach((n) => console.log(String(n.x).padStart(4), String(n.y).padStart(4), n.n, n.wp ? '(WP)' : '', n.town ? '(cidade)' : ''));
    console.log(m.nodes.length + ' pinos, ' + m.edges.length + ' ligações');
  }
})(typeof window !== 'undefined' ? window : globalThis);
