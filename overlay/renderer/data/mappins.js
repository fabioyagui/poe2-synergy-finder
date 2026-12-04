/* Posição de cada zona no mapa-múndi do jogo, por ato da rota (tecla U no jogo).
 * O mapa do PoE 2 é um cenário gerado por tiles (metadata/terrain/worldmaps): o cliente não tem a imagem nem as
 * posições dos pinos como dado. Os pinos vêm de screenshots calibrados à mão em tools/mappins/calibrar.html e este
 * arquivo é escrito por tools/mappins/gerar.js. x, y estão no espaço da imagem renderer/worldmap/act<N>.jpg
 * (largura em meta); sem imagem o painel "Mapa do ato" usa o layout automático (renderer/actmap.js).
 * Formato: { ato: [{ id, n, x, y, a: [ids de área] }, ...] } */
window.MAPPINS = {

};
window.MAPPINS.meta = {};
