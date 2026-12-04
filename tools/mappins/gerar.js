/* Junta os pinos calibrados (tools/mappins/pins/act<N>.json, de calibrar.html) em renderer/data/mappins.js e copia
 * as imagens (tools/mappins/pins/act<N>.jpg) para renderer/worldmap/ (fora do git: são screenshots do jogo).
 * Uso: node tools/mappins/gerar.js   (na raiz do overlay) */
'use strict';
const fs = require('fs'), path = require('path');
const HERE = __dirname, ROOT = path.join(HERE, '..', '..');
const PINS = path.join(HERE, 'pins'), OUT_JS = path.join(ROOT, 'renderer', 'data', 'mappins.js'), OUT_IMG = path.join(ROOT, 'renderer', 'worldmap');
const map = {}, meta = {};
for (const f of fs.readdirSync(PINS).sort()) {
  const m = /^act(\d+)\.json$/.exec(f); if (!m) continue;
  const j = JSON.parse(fs.readFileSync(path.join(PINS, f), 'utf8'));
  const act = Number(m[1]);
  map[act] = j.pins.map((p) => ({ id: p.id, n: p.n, x: p.x, y: p.y, a: p.a }));
  meta[act] = { w: j.w, h: j.h, src: j.src || null, pins: j.pins.length };
  const jpg = path.join(PINS, `act${act}.jpg`);
  if (fs.existsSync(jpg)) { fs.mkdirSync(OUT_IMG, { recursive: true }); fs.copyFileSync(jpg, path.join(OUT_IMG, `act${act}.jpg`)); }
  console.log(`ato ${act}: ${j.pins.length} pinos` + (fs.existsSync(jpg) ? ` + act${act}.jpg (${j.w}x${j.h})` : ' (sem imagem)'));
}
const body = Object.keys(map).map((a) => `  ${a}: [\n${map[a].map((p) => '    ' + JSON.stringify(p)).join(',\n')}\n  ]`).join(',\n');
fs.writeFileSync(OUT_JS, `/* Posição de cada zona no mapa-múndi do jogo, por ato da rota (tecla U no jogo).
 * O mapa do PoE 2 é um cenário gerado por tiles (metadata/terrain/worldmaps): o cliente não tem a imagem nem as
 * posições dos pinos como dado. Os pinos vêm de screenshots calibrados à mão em tools/mappins/calibrar.html e este
 * arquivo é escrito por tools/mappins/gerar.js. x, y estão no espaço da imagem renderer/worldmap/act<N>.jpg
 * (largura em meta); sem imagem o painel "Mapa do ato" usa o layout automático (renderer/actmap.js).
 * Formato: { ato: [{ id, n, x, y, a: [ids de área] }, ...] } */
window.MAPPINS = {
${body}
};
window.MAPPINS.meta = ${JSON.stringify(meta)};
`);
console.log('escrito', path.relative(ROOT, OUT_JS));
