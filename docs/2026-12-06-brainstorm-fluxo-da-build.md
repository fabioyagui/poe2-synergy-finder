# Brainstorm: o fluxo da build antes do lab e do juiz (2026-12-06)

O juiz (`src/lab/judge.py`) só sabe reprovar. Faltava uma etapa anterior, sem reprovação, para montar o fluxo de uma
build: a interação do núcleo, as keywords da skill, os vetores de escala de cada keyword, o que foi validado e, por
último, a árvore e a defesa. O módulo `src/lab/brainstorm.py` é essa etapa.

## O quadro

```
Núcleo ──┬─► keyword ─► vetores de escala ──► Validadas ──► Árvore · Defesa · Outros
         ├─► keyword ─► vetores de escala
         └─► keyword ─► vetores de escala
```

- **Núcleo:** uma interação (no máximo duas), a skill e as peças que a ligam.
- **Keywords:** as tags da skill (menos as genéricas: duration, hit, kill, passive), os recursos do léxico que o texto
  dela toca (`economy`, sem AMBIGUOUS) e as keywords do autor. Keyword nova criada no explorador fica em minúsculas
  e guarda a origem na cadeia (`via Multishot II`).
- **Vetores:** cada um nasce `ideia`. O estado (`pendente`, `funciona`, `não funciona`, `caro demais`) vem de um
  teste, e o motivo fica escrito, inclusive o do que não serviu.
- **Validadas:** keyword com ao menos um vetor que funciona.
- **Árvore, defesa, outros:** a árvore depois das keywords validadas; a defesa por último, justificada pela região
  dos nós ofensivos.

## Escolher o núcleo: galeria de gems

"Novo brainstorm" abre uma galeria com todas as gems de skill e de Spirit lançadas (sem digitar):

- **Ícone:** `icon_dds_file` do `skill_gems` do RePoE, servido pelo image.ggpk.exposed (o mesmo resolvedor de
  `src/assets.py`).
- **Tier:** `crafting_level`, o nível da gema bruta. Sem tier, a gema é concedida por item, nó, ascendência ou arma.
- **Categoria:** `crafting_types` (Bow, Spear, Elemental, Occult…).
- Atributo e tags.
- **Filtros por clique:** atributo, categoria e tags (várias tags somam). A palavra é opcional.
- **Ficha da gema:** clicar numa gema abre a ficha, com:
  - cada efeito com a descrição;
  - as linhas no nível 1 e no 20 da gema (o `per_level` do RePoE vai até o 40);
  - custo, reserva, recarga, tempo de uso e armas exigidas (`skills.min.json` do snapshot);
  - os tipos de cada efeito;
  - os supports que o jogo recomenda (`recommended_supports`);
  - as keywords que o núcleo vai ter.
- "Usar no núcleo" passa a gema para o formulário.
- Os cartões do explorador também mostram o ícone das gems.

## O explorador

Cada escolha abre a próxima. Clicar numa keyword, numa tag, num tipo, numa relação ou numa menção abre esse conceito
como um passo novo da cadeia (as migalhas no topo voltam a qualquer passo). A busca filtra dentro do conceito ou na
base inteira.

O índice (`Index`) junta duas fontes, a mesma estrutura semântica do catálogo:

| Fonte | O que entra | O que cada opção mostra |
|---|---|---|
| Catálogo RePoE (`src/catalog.py`) | skills, supports, passivas, notáveis, keystones, nós de ascendência | tags, tipos dos efeitos da gem, regra de tipos do support (`aceita`/`exclui`), relações semânticas (`PRODUCES`, `ENABLES`, `GENERATES`, `CREATES`, `CONSUMES`, `REQUIRES`, `AMPLIFIES`, `REDUCES`, `MODIFIES`, `PREVENTS`), menções, arestas do mapa |
| Dados do PoB (mapa de economia) | uniques, joias (raras, Time-Lost, Timeless, uniques), runas, soul cores, ídolos, mods | tags, arestas do mapa, degrau estimado, raio e nota do socket |

- Um conceito junta tag, tipo, relação, menção e recurso pelo mesmo `importer.concept()`. Texto que cita o conceito
  sem ligação declarada também entra, porque a semântica não pega tudo.
- **Ordem das opções:** incompatível por tipos vai para o fim. Depois vem a força da ligação: relação semântica ou
  aresta do mapa, depois tag, tipo, menção e, por fim, só texto. Na linha mostrada, `more`/`additional` vêm antes de
  `increased`, e penalidade (`less`, `reduced`) vem por último.
- **Compatibilidade de support:** `catalog.compatibility` é avaliado em cada efeito da skill. O resultado é
  `type_match` se algum efeito passa, `incompatible` se nenhum passa e `unknown` quando a regra do RePoE está
  incompleta (ex.: sem lista de exclusão). Nunca é presumido.
  - Exemplo: Trail of Caltrops tem o tipo `CannotChain`, e o Ricochet sai incompatível.
- **Gems com texto por nível:** fica a última versão de cada frase. Nós de passiva iguais viram um item com a
  contagem.
- Gems e nós marcados como DNT, não selecionáveis ou não lançados ficam fora.

## Medidor: o resultado final sem saber o DPS-alvo

Sem um número final, não dá para saber se o fluxo melhora ou piora. O medidor (`medir`, painel no topo do quadro) mede
no PoB:

1. **A skill sozinha** (base).
2. **O fluxo inteiro:** todos os vetores que não estão em `não funciona` nem `caro demais`.
   - supports entram no grupo da skill;
   - uniques são equipados no slot da base, para os mods locais de arma valerem (ex.: o "Always Poison on Hit with this
     weapon" da Splinter of Lorrata não vale como linha solta);
   - nós, joias e augments entram como linhas de mod (Custom Modifiers), sem caminho na árvore. Linha que o PoB não lê
     fica fora e aparece no vetor.
3. **O fluxo sem cada vetor** (deixa um de fora por vez). A diferença é o que o vetor soma no conjunto, com as
   interações entre os vetores, o que o teste de um support sozinho não mostra.

Métrica pelo modo de uso:

- **Skill sem velocidade de uso** (hazard, gatilho): `CombinedAvg`, a média por uso do PoB (um hit mais o dano inteiro
  dos ailments que ele aplica). O `CombinedDPS` dessas skills é só o hit.
- **Skill com velocidade de uso:** `CombinedDPS` (hit mais ailments por segundo).

Cada vetor mostra também os números que a métrica não conta (projéteis, chance de poison, duração, EHP): Multishot
tira 29% do hit e dá 3 projéteis, e quantos acertam o mesmo alvo o PoB não conta.

Outros comportamentos:

- Todas as skills ativas da gema são testadas (o hit de Trail of Caltrops está na skill 2). A primeira medição
  escolhe a skill e a parte, e as outras repetem a escolha.
- O histórico fica em `medicoes`: o que mudou e a variação desde a anterior, só entre medições com a mesma métrica.
  Cada vetor guarda o seu `soma`, que aparece no cartão.
- Quando o conjunto medido muda, o quadro marca "desatualizado".

Exemplo de 2026-12-06 (`caltrops-poison-gemling`, Huntress L60, arma branca, gem L14, supports L1, sem árvore nem gear):

| Medida | Valor |
|---|---|
| Skill sozinha | 81,8 por uso |
| Fluxo inteiro | 107,1 por uso (+31%) |
| Splinter | +257% (sem ela não há poison) |
| Lasting Toxins | +31% |
| Rearm II | +23% |
| Deadly Poison II | +9% |
| Arakaali's Lust | 0 (conferir o texto antes de concluir) |
| Multishot II | −29% por hit, com 3 projéteis |

Uma medição leva cerca de 10 s.

## Montar sozinho: o brainstorm feito pelo PoB

O autor escolhe só a skill. `montar` (botão "Montar sozinho", `src/lab/brainstorm_auto.py`) faz o resto num job em
segundo plano. `montagem` devolve o progresso e, no fim, o resultado. O job abre o seu próprio processo do PoB e não
trava o Finder.

1. **Candidatos.** Vêm de três fontes:
   - as opções do explorador para cada keyword do fluxo: até 8 supports, 5 itens e 5 notáveis/keystones por keyword
     (keyword com mais de 20 opções num grupo é genérica nele e só dá ligações fortes);
   - os supports que o jogo recomenda para a skill;
   - na trilha `desbalanceada`, também os uniques da arma da skill e os supports lineage.

   A trilha `starter` (padrão) usa só supports e nós: degraus 1 e 2, sem unique.
2. **Rodada.** Cada candidato é medido no PoB por cima do fluxo atual, e o que mais soma entra no fluxo. A rodada
   seguinte mede de novo, porque uma peça muda o valor das outras.
3. **Cadeia.** Peça que produz um recurso novo abre esse recurso como keyword, e as opções dele entram na busca. O
   recurso vem do mapa ou da semântica (no máximo 3 pelo texto) ou do que o PoB passou a calcular: chance de poison ou
   de bleed, ou ignite.
4. **Sem efeito.** Candidato sem nenhum efeito sai das próximas rodadas e volta se uma keyword nova ligar nele.
5. **Encaixes.** Até 5 supports, um por família de gem; um item por slot; `nos` notáveis como linhas de mod, sem
   caminho na árvore.
6. **Parada.** Quando nada soma `min_ganho` (3%), quando os encaixes enchem ou quando acaba o tempo.

No fim, os escolhidos viram vetores `funciona`, com a explicação no motivo. A montagem guarda o relatório em
`montagem`: a história em português, as rodadas com as 5 melhores e as opções sem efeito. Depois o medidor mede o fluxo.

Caltrops do zero em 2026-12-06 (L60, arma branca, supports L1):

- **Starter, 72 s, 138 medições:** 81,8 → 660,5 por uso.
  - Thornskin II +110%: a gema tem a tag thorns.
  - Brutality II +41%.
  - Delayed Danger +30%.
  - Physical Mastery +19%.
  - Delayed Reaction +18%.
  - Impair +14%: o ganho vem do "25% increased Damage with One Handed Weapons", não do maim.
  - Maiming Strike, Precision I e Ricochet completam.
- **Desbalanceada, 208 s:** 81,8 → 5.320 por uso. Os uniques ganham por stat bruto (The Ordained, Beetlebite,
  Loreweave, Grip of Kulemak).
  - A Splinter of Lorrata não ganha: o número por uso conta um veneno por hit, e a força dela é acumular venenos de
    muitos hits ao longo do tempo. Isso fica pendente de teste no jogo ou de uma métrica por tempo.

É uma busca gulosa sobre o que o PoB modela, não um otimizador global. Mecânica que o PoB não modela, como as duas
auras de Caltrops do vídeo, não aparece.

## Arquivos e operações

- Em `builds-teste/<nome>/`:
  - `brainstorm.json` guarda o estado.
  - `brainstorm.html` é o quadro só de leitura, com CSS e JS embutidos; abre fora do Finder.
- Rota `POST /api/lab/brainstorm` e ação `brainstorm` da tool MCP `lab`. Operações:
  - `listar`
  - `criar`
  - `ver`
  - `opcoes`
  - `entidade`
  - `editar`, com estas sub-operações: `vetor`, `estado`, `remover`, `keyword`, `remover_keyword`, `nucleo`,
    `arvore`, `defesa`, `outros`, `nota`
  - `testar`
  - `medir`
  - `montar` e `montagem`
  - `promover`
- `testar` mede um vetor de support no PoB:
  - mede a melhor parte da skill sem e com o support;
  - usa arma branca da família da skill, sem árvore e sem gear;
  - o resultado fica gravado no vetor.

  Os outros vetores, o autor testa (no PoB à mão ou no jogo).
- `promover` escreve `## Vetores testados` e `## Defesa` na `ancora.md`. Vetores em `ideia` ficam fora; sem
  `ancora.md`, cria um esqueleto com Skill, Por que, Alternativas e Evidência. Quando essas seções reprovam numa pasta
  com `brainstorm.json`, o juiz aponta o `promover`.
- Página Brainstorm do Finder: botão no topo.
  - O Finder manda CSP sem `unsafe-inline`, então o atributo `style` das peças do quadro é aplicado pelo CSSOM depois
    de cada renderização.

## Limites

- Tags, tipos e relações são pistas do texto do jogo, não prova de sinergia nem nota de poder.
- A compatibilidade por tipos não substitui o PoB: `unknown` quer dizer que falta regra nos dados.
- O exemplo de teste (`builds-teste/caltrops-poison-gemling/`) tem estados vindos da afirmação de um criador de
  conteúdo, marcados `[VERIFY]` no motivo. Não são medições nossas.
