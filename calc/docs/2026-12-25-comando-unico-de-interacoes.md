# Comando único de busca de interações (2026-12-25)

Um comando mede, corta, confere no PoB e entrega as finalistas:

```
python calc/tools/caca/caca.py --build contexto.json --nome minha-busca
python calc/tools/caca/caca.py --xml "minha build.xml"
```

Precisa de `cargo build --release` em `calc/` antes. A saída fica em `private/busca/cacas/<nome>/` (fora do git):
`relatorio.md` para ler, `resultado.json` com tudo e `varredura.json` com as medidas brutas.

| Opção | Padrão | O que faz |
|---|---|---|
| `--campo` | `TotalDPS` | campo que ordena; `AverageDamage` para skill usada poucas vezes |
| `--segundos` | 300 | teto da varredura de pares; o relatório diz quantos pares couberam |
| `--threads` | 6 | processos do motor |
| `--pob` | 8 | quantas finalistas conferir no PoB (0 = nenhuma) |
| `--outras` | 99 | em quantas outras builds repetir |
| `--sem-ajuste` | | não troca os supports fracos da base |
| `--reusar` | | usa a varredura já gravada |

## Passos

1. Troca os supports fracos da base por supports comuns que rendem mais, para a finalista não ganhar só da build ruim.
2. Mede cada peça sozinha e os pares na build montada (`calc-search`), sem as gems removidas do jogo (`removidos-1.0.json`).
3. Liga estados (Low Life, Frozen, Shocked...) para achar peças que leem uma condição sem produtor na build.
4. Compara o todo com o melhor subconjunto e tenta trios.
5. Troca cada support pelo melhor substituto comum da mesma vaga. Substituto com linha que o motor não lê não conta.
6. Guardas (`guardas.py`): limite de unique, texto de versão antiga, custo impossível, mod acima do teto.
7. Repete em outras builds e confere no PoB.

## Vereditos

- **fica de pé**: passou em tudo, com o PoB concordando.
- **só nesta build**: não se repetiu nas outras em que coube.
- **sem PoB**: não foi conferida; é candidata, não resultado.
- **ler o texto antes**: uma peça tem uma proibição escrita que o motor não aplica.
- **cai**: o motivo vem junto.

Atributo ou Spirit que falta aparece como "A pagar", com a quantidade: gear ou árvore podem cobrir, mas a medida supõe
que foi coberto.

## Limites

- Nada aqui testa o jogo, e o comando não conta quantos jogam a combinação.
- Peça que o motor não lê rende zero e não forma par. Duas exceções vão direto ao PoB: a ponte
  "count as ... Low Life / Full Life" e até 5 nós de ascendência não lidos, em par com as 8 peças mais frequentes entre
  as candidatas. Nas demais, a peça aparece na lista "não lidas" do relatório, e a interação dela **não é encontrada**. Um par em que o motor não lê nenhuma das duas
  peças nunca é testado.
- Os dados são da 1.0.0. O patch 1.0.1 mudou números (ex.: Firestarter de −5% para −15%) que ainda não estão aqui.
- Os cortes (sinergia 1,05; 1,03 sobre o melhor subconjunto) são escolhas do método, não dados do jogo.

## Testes

Em `calc/tools/caca`: `python -m unittest test_caca test_guardas`.
