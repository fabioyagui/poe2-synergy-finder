/* Mapas esquemáticos por passo (tabuleiro 3x3). Mesmo formato do overlay do PoE 1:
 * Células: 0 cima-esq, 1 cima, 2 cima-dir, 3 esq, 4 centro, 5 dir, 6 baixo-esq, 7 baixo, 8 baixo-dir.
 * rule: "dir" (alvo = célula na direção do passo) | "diagonal" (oposta à entrada marcada) | "candidates" (lista; ✗ elimina)
 *       | "path" (rota fixa numerada) | "none" (só referências). fixed: elementos com posição conhecida. marks: referências
 * que você procura (n = quantas). wiki: página da poe2wiki (fotos da zona).
 * Chave: id do passo da rota (route.js). Sem entrada, o passo com `dir` ganha um tabuleiro genérico.
 * PoE 2: ainda sem tabuleiros específicos; preencher zona a zona conforme as regras de leitura forem confirmadas. */
window.MAPS = {};
