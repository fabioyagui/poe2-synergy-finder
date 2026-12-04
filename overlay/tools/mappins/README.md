# Mapa do ato com a arte do jogo

O mapa-múndi do PoE 2 (tecla U) é um cenário 3D gerado por tiles e salas (`metadata/terrain/worldmaps/act<N>/`,
`master.tsi` + `generate.rs`): o cliente não guarda uma imagem 2D nem a posição dos pinos (a tabela `MapPins` do
PoE 2 não tem `PositionX/Y`; os `worldpanelmapact*.dds` são sobras do PoE 1). Por isso o fundo vem de screenshots e
os pinos são calibrados à mão, uma vez por ato:

1. No jogo, abra o mapa do ato (U) e tire um screenshot da tela inteira (Acts 1–4 e o Interlúdio = ato 5 da rota).
2. Abra `tools/mappins/calibrar.html` no navegador, escolha o ato e a imagem, ajuste o recorte (tira o HUD),
   clique na posição de cada zona da lista (zona subterrânea: onde fica a entrada). Arraste para corrigir; Delete apaga.
   O estado fica no localStorage do navegador.
3. "Salvar act<N>.json" e "Salvar act<N>.jpg" (imagem recortada, 1200 px de largura por padrão) → `tools/mappins/pins/`.
4. `node tools/mappins/gerar.js` escreve `renderer/data/mappins.js` (vai para o git) e copia as imagens para
   `renderer/worldmap/` (fora do git: cada máquina usa os seus screenshots).

O overlay e o painel leem o tamanho natural da imagem; pinos e rótulos crescem junto. Sem imagem ou sem pinos de um
ato, o mapa volta ao layout automático pelas ligações das zonas (`renderer/actmap.js`).

## Imagens que já estão nesta máquina (2026-12-04)

`pins/wiki-act1.jpg`, `pins/wiki-act2.jpg`, `pins/wiki-act3.jpg`: screenshots do mapa dos atos 1–3 da poe2wiki
(`File:Waypoint_map_act_<N>.jpg`; arte da GGG, fora do git). Atos 2 e 3 em 2560x1440; o ato 1 só existe lá em
800x450 (troque por um screenshot seu quando puder). A wiki não tem o ato 4 nem os Interlúdios: screenshot no jogo.
Recorte sugerido para 2560x1440: topo 110, fundo 0 (os pinos de baixo ficam acima dos orbes; o HUD só cobre os cantos).
