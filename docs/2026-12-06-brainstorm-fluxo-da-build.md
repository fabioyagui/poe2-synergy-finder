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
