# Guia: do "tive uma ideia" ao fluxo medido, começando pela skill ou pela tag (2026-12-08)

Para quem tem uma ideia de build e quer testá-la no Finder sem passar pela aba de ascendências. Os nomes entre aspas
são os botões e campos da página **Brainstorm** (`http://127.0.0.1:8777`, botão "Brainstorm" no alto). Nada aqui é nota
de poder: tags, recursos e relações são pistas lidas do texto do jogo; só o número do PoB confirma.

## Antes de começar: de que tipo é a ideia?

| A ideia começa por... | Caminho | Exemplo |
|---|---|---|
| uma skill ("quero jogar de Arc por totem") | A. pela skill | Arc, Spell Totem |
| uma mecânica ou recurso ("quero abusar de necrotic poison", "power charge") | B. pela tag | necrotic poison, detonator |
| uma peça (unique, support, nó) que achei forte | C. pela peça | Lethal Venom, Alpha's Howl |

Os três caminhos acabam no mesmo lugar: um brainstorm com **uma skill no núcleo** e vetores (supports, nós, uniques) com
estado. A ascendência entra como vetor, não como ponto de partida.

## A. Pela skill

1. "Novo brainstorm" → "Escolher a skill" abre a galeria: todas as skills com ícone, tier (T5 = gema de tier 5), cor e
   tags. Filtre por tag ou cor clicando nos chips. Clique na skill: a ficha mostra os efeitos, as linhas no nível 1 e
   20, custo, reserva, cooldown, os supports que o jogo recomenda e as **keywords que o núcleo vai receber**.
2. "Usar no núcleo". Preencha:
   - **Interação**: uma frase com a cadeia (quem produz, quem lê, quem gasta). Ex.: "Spell Totem consome 3 Power
     Charges e dá 20% more por carga ao Arc".
   - **Peças**: as outras gems da cadeia que não são a skill (Spell Totem, um support que liga o motor).
   - **Por que**: a razão da ideia (nota de patch, nicho da liga anterior, número do PoB).
   - Deixe "sugerir" desligado: o explorador mostra as opções, você escolhe uma a uma. Ligado, o mapa pré-enche vetores
     em `ideia`.
3. **Keywords**: o quadro nasce com as tags da skill (menos as genéricas) e os recursos que o texto dela toca. Tire o
   que não interessa e some as suas (campo "+ keyword"): o "Montar sozinho" e o explorador só olham para elas.
4. **Explorar** (painel "Explorar · próximo passo"): clique numa keyword. As opções vêm agrupadas (Supports, Skills,
   Árvore, Ascendência, Itens e joias, Regras das notas) com a origem de cada uma (`catálogo RePoE`, `dados do PoB`,
   `notas 1.0.0 (hipótese)`). Cada chip é clicável e vira o próximo passo da cadeia; o rastro em cima mostra o caminho.
   - "Adicionar" põe a peça no quadro como vetor em `ideia`, ligada à keyword de onde veio.
   - A compatibilidade (type_match / incompatible / unknown) é a regra de tipos do support contra a skill: incompatível
     não entra na gem, mesmo que a tag combine.
5. **Testar**: num vetor support, "testar" mede no PoB a melhor parte da skill com e sem o support (arma branca da
   família, sem árvore). O estado vira `funciona` / `não funciona` com o número. Nó, unique e mecânica você testa à
   mão (PoB ou jogo) e marca o estado com o motivo.
6. **Medir** (painel "Medidor"): a skill sozinha, o fluxo inteiro e o fluxo sem cada vetor. Métrica por modo de uso
   (dano por uso para hazard/trigger, DPS para uso contínuo). O histórico fica no `brainstorm.json`.
7. **Montar sozinho** quando quiser que o PoB escolha: foco `recursos` (só peças que produzem, leem, gastam ou escalam
   um recurso da skill; supports e até 4 nós de uma ascendência), trilha `starter` (sem uniques) ou `desbalanceada`.
   O relatório `recursos` diz quem produz e quem usa cada recurso ("fecha", "falta produtor") e `nao_medidos` lista o
   que o PoB não lê e você testa à mão.
8. **Defesa e árvore por último**: campo "Estrutura" e "Porque" (onde ficam os nós ofensivos na árvore decide a
   defesa). "Promover" escreve `Vetores testados` e `Defesa` na `ancora.md` da pasta, que o juiz cobra.

## B. Pela tag (mecânica ou recurso)

1. Abra qualquer brainstorm (ou crie um provisório) e clique em **"Todas as tags"**: 900+ conceitos com a contagem de
   peças, filtro por origem (tags do jogo, recursos do mapa de economia, condições, relações do texto, tipos de gem,
   mencionados) e busca. Ex.: `necrotic` → `necrotic poison (5)`.
2. Clique no conceito: as opções mostram **tudo** que mexe com ele, por grupo. Leia os verbos dos chips do mapa:
   `produz`, `lê`, `gasta`, `amplia`, `limita`, `destrava`. Uma cadeia precisa de produtor + consumidor; um
   consumidor forte sem produtor é a pista mais valiosa (procure o produtor em outro slot: skill, support, nó,
   ascendência, item).
3. Escolha a skill que **produz** o recurso (ou que o lê com "more"): "usar no núcleo" na galeria. Daí segue o caminho A
   a partir do passo 2, com a tag já nas keywords.
4. Se o recurso é de ascendência (valour, squire, darkness): o nó entra como vetor de ascendência; a ascendência não
   precisa ser escolhida antes.

## C. Pela peça (unique, support, nó)

1. "Todas as tags" → busque o nome da peça, ou use a busca por palavra do explorador ("Buscar por palavra em toda a
   base"). Abra a entidade: textos, tags, tipos aceitos/excluídos (support), relações e o que o mapa lê nela.
2. Os chips da entidade dizem com que recursos ela mexe. Clique no recurso que ela **lê ou amplia** e procure, nas
   opções, a skill que o **produz**: é o núcleo candidato.
3. "Usar no núcleo" com a skill; adicione a peça como vetor; caminho A do passo 3 em diante.

## Começar por atributo (quando serve)

A aba "Começar por atributo" é para a pergunta "o que STR+DEX me dá" (ascendências, armas, uniques, skills e supports
daquela cor). Desde 2026-12-08 cada card de ascendência mostra **com o que ela mexe** (recursos somados dos notáveis, com
quantos nós tocam cada um) e um clique no chip filtra todas as abas por esse recurso. Ascendências que só existem nas
notas de patch (Knight, Assassin, Infiltrator) aparecem com o selo "notas · hipótese".

## Checklist antes de dar a ideia por testada

- [ ] Núcleo com uma skill e a interação escrita (produtor → consumidor).
- [ ] Cada keyword tem pelo menos um vetor com estado e motivo (`funciona` com número, `não funciona` com o que o teste
      mostrou, `caro demais` com o degrau).
- [ ] Medição do fluxo feita com config honesta (carga ou condição ligada só se alguém no fluxo produz).
- [ ] O que o PoB não modela está escrito como pendente de teste no jogo (não como zero).
- [ ] Defesa escolhida por último e justificada pela posição dos nós ofensivos.
- [ ] Se a ideia veio das notas de patch: as peças com `(hipótese)` na origem precisam ser reconferidas quando o RePoE
      e o PoB novos chegarem.
