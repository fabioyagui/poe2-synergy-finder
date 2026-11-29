/* Posição de cada zona no mapa-múndi do jogo, por ato.
 * PoE 1 extraía isto da tabela MapPins do jogo (tools/mappins). Para o PoE 2 ainda não há extração: a tabela fica
 * vazia e o painel "Mapa do ato" desenha as zonas da rota num layout automático pelas ligações (renderer/actmap.js).
 * Formato quando houver dados: { 1: [{ id, n, x, y, a: [ids de área] }, ...], ... } */
window.MAPPINS = {};
