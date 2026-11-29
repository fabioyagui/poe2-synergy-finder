/* Leitura de layout por zona (PoE 2), em português e nas direções do overlay
 * (cima/baixo/esquerda/direita = o mapa do jogo como você o vê na tela, Tab).
 *
 * Chave: id da área do Client.txt (igual a areas.js). Campos:
 *   tipo       "estatico" | "semi" | "variantes"  (o quanto o layout muda entre instâncias)
 *   variantes  quantos layouts distintos a fonte catalogou (0 = sem imagens ainda)
 *   regra      leitura rápida: o que fazer ao entrar, em 1-2 frases
 *   como       como ler a zona, passo a passo (lista curta)
 *   poi        pontos de interesse (WP, trial, baú, boss, entradas)
 *   nota       observação (XP, portal, prática) — opcional
 *   skip       pulo com skill de movimento — opcional
 *   guia       página do Definitiv Guide (Cyclon): https://www.definitivguide.com/docs/PoE2/<guia> (hoje só "layout")
 *
 * ATOS: resumo por ato { aprenda: [ids], npcs: "...", nota: "..." }.
 * PoE 2: preencher a partir dos guias de layout (Mobalytics "campaign layout act N", Definitiv Guide PoE2) conforme
 * as regras forem confirmadas em jogo. São regras observadas, não garantias do jogo.
 */
window.LAYOUTS = {};
window.ATOS = {};
