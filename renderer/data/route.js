/* Rota de rush da campanha do PoE 2. ESBOÇO DE TESTE: substituído pela rota real (Atos 1-4 + Interlúdios).
 * Campos novos em relação ao PoE 1: startArea (nascimento), endAct (marcador do fim), short (rótulo dos splits),
 * refSplits (opcional), sources (fontes mostradas em ⚙). req: req | cheap | opt | asc (trial de ascendência). */
window.ROUTE = {
  version: "esboço 2026-11-29 (0.5)",
  startArea: "G1_1",
  endAct: 6,
  actStart: { "G1_1": 1, "G2_1": 2, "G3_1": 3, "G4_1_1": 4, "P1_1": 5, "P2_1": 5, "P3_1": 5, "G_Endgame_Town": 6 },
  towns: ["G1_town", "G2_town", "G3_town", "G4_town", "P1_Town", "P2_Town", "P3_Town", "G_Endgame_Town"],
  tips: ["Esboço: rota em construção."],
  sources: [{ t: "RePoE PoE 2 (world_areas)", url: "https://repoe-fork.github.io/poe2/", d: "2026-11-29" }],
  acts: [
    { act: 1, name: "Ato 1", short: "A1", town: "G1_town", townName: "Clearfell Encampment", steps: [
      { id: "a1-01", area: "G1_1", zone: "The Riverbank", lvl: 1, kind: "zone", req: "req", title: "Mate o Miller e entre em Clearfell Encampment", notes: [], dir: 90 },
      { id: "a1-02", area: "G1_town", zone: "Clearfell Encampment", kind: "town", req: "req", title: "Town: fale com Renly e saia para Clearfell", notes: [] },
      { id: "a1-03", area: "G1_2", zone: "Clearfell", lvl: 2, kind: "zone", req: "req", title: "Pegue o WP e siga para Grelwood", notes: [], dir: 0 },
      { id: "a1-04", area: "G1_3", zone: "Mud Burrow", lvl: 3, kind: "boss", req: "opt", skipWhy: "fora do caminho", title: "SKIP no rush: Mud Burrow", notes: [] },
      { id: "a1-05", area: "G1_4", zone: "The Grelwood", lvl: 4, kind: "zone", req: "req", title: "Grelwood", notes: [], dir: 45 }
    ]},
    { act: 2, name: "Ato 2", short: "A2", town: "G2_town", townName: "The Ardura Caravan", steps: [
      { id: "a2-01", area: "G2_1", zone: "Vastiri Outskirts", lvl: 16, kind: "zone", req: "req", title: "Vastiri Outskirts", notes: [] }
    ]},
    { act: 3, name: "Ato 3", short: "A3", town: "G3_town", townName: "Ziggurat Encampment", steps: [
      { id: "a3-01", area: "G3_1", zone: "Sandswept Marsh", lvl: 33, kind: "zone", req: "req", title: "Sandswept Marsh", notes: [] }
    ]},
    { act: 4, name: "Ato 4", short: "A4", town: "G4_town", townName: "Kingsmarch", steps: [
      { id: "a4-01", area: "G4_1_1", zone: "Isle of Kin", lvl: 46, kind: "zone", req: "req", title: "Isle of Kin", notes: [] }
    ]},
    { act: 5, name: "Interlúdios", short: "Int", town: "P1_Town", townName: "The Refuge", steps: [
      { id: "i1-01", area: "P1_1", zone: "Scorched Farmlands", lvl: 54, kind: "zone", req: "req", title: "Scorched Farmlands", notes: [] },
      { id: "i9-99", area: "G_Endgame_Town", zone: "The Ziggurat Refuge", kind: "town", req: "req", title: "FIM DA CAMPANHA", notes: [] }
    ]}
  ]
};
