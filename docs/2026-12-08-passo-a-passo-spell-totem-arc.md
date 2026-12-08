# Passo a passo: reproduzir o brainstorm "Spell Totem + Arc com as notas 1.0" na página Brainstorm (2026-12-08)

Resultado a alcançar (o mesmo do `quadros/gemling-totem-arc.html`): Arc sozinho 220 → fluxo 595,8 de CombinedDPS
em 5 rodadas, com Lightning Exposure, I am the Thunder, I am the Blizzard, Chance to Freeze + Biting Frost I, Potent
Exposure. Tudo com a hipótese das notas 1.0 ligada. No PoB instalado (0.5.5, sem hipótese) este mesmo quadro mede
90,7 sozinho e 245,2 no fluxo (medido 2026-12-08, L60, Sorceress, arma branca): a hipótese multiplica os dois por
~2,4 (x1,52 do dano base do Arc vezes x1,6 do totem). O 142,8 da sua tela era outro quadro ("arc", com sugestões), não
é comparável.

Cada passo tem um comentário "**para outra build:**" dizendo o que muda quando a ideia é outra.

## 0. Antes de começar

- Finder aberto no PC (`http://127.0.0.1:8777`), motor PoB configurado (Build atual → Motor PoB → Detectar).
- Se já existe um brainstorm "arc" com 63 vetores (criado com "sugerir" ligado), deixe-o de lado: o montar mede por cima
  do fluxo atual, e um quadro limpo reproduz o número. Crie outro com nome novo.

**Para outra build:** o único pré-requisito é saber a skill do núcleo. Se a ideia começa por uma tag ou por uma peça, use
o caminho B ou C do guia `docs/2026-12-08-guia-brainstorm-por-skill-ou-tag.md` até chegar à skill.

## 1. Criar o brainstorm (Novo brainstorm → Galeria de skills)

1. "Novo brainstorm" → aba "Galeria de skills" → filtre por `lightning` ou digite `Arc` → clique em **Arc** →
   "usar no núcleo".
2. Preencha o formulário:
   - **nome**: `gemling-totem-arc` (o nome da pasta em `builds-teste/` e do arquivo em `quadros/`).
   - **Interação**: `Arc lançado por Spell Totem no Gemling Legionnaire: o totem consome 3 Power Charges e dá 20% more
     por carga (notas 1.0); Arc base x1,5 nas notas; infusão caiu de 200% para 100% more. Totem paga o custo do Arc com
     a mana do jogador (1.0).`
   - **Peças**: `Spell Totem`. É aqui que se diz "Arc é para usar com Spell Totem". É texto do núcleo: o PoB 0.5.5
     não lança o Arc pelo totem no montar, e o bônus do totem entra pela hipótese do passo 2.
   - **Por que**: `Hipótese das notas 1.0 medida no PoB 0.5.5: x1,87 sem infusão, x1,25 com infusão. Falta: produtor
     de Power Charge e a conta da mana.`
   - **sugerir**: desligado (0 vetores no começo).
3. Criar. O quadro nasce com as keywords do Arc: spell, projectile, lightning, chaining, repeatable, chain, infusion,
   shock, damage as extra, freeze, exposure. Não mexa nelas para reproduzir o resultado.

**Para outra build:** a interação é a cadeia (quem produz → quem lê → quem gasta); as peças são as gems que fazem parte
da cadeia e não são a skill (um meta gem, o support que liga o motor); o por que é a origem da ideia (nota de patch,
nicho da liga anterior, número do PoB). Keywords: tire as que não interessam e some as suas antes de montar, porque o
montar só olha para elas.

## 2. Ligar a hipótese das notas 1.0 (painel Montar sozinho → "Hipótese de patch")

Sem JSON: o formulário lê os números da gem no PoB e você digita só o que muda.

1. No painel **Montar sozinho**, abra "Hipótese de patch: nenhuma".
2. Para reproduzir este caso, clique em **exemplo (Spell Totem + Arc)**: ele preenche nome, fonte, lê o Arc no PoB e
   põe os novos valores. Para conferir o que ele fez (ou fazer à mão):
   - **gem**: digite `Arc` → "ver números no PoB". Aparece a tabela do Arc no nível 20: tempo de uso 1,1 s, custo 81,
     crit 9%, dano base por nível mínimo 20 e máximo 386, e os fixos (infusão 200, chains por infusão 6, shock effect 50…).
   - Coluna **novo**: mínimo `31`, máximo `585` (nota, linha 970: "31-585 at Gem level 20"); fixo "arc damage +% final
     from infusion consumption" `100` (nota: "100% more Damage when Lightning Infused (previously 200%)").
   - **mods, uma linha por linha**: `60% more Damage`. É o Spell Totem 1.0 (20% more por Power Charge consumida, nota
     linha 1042) vezes 3 cargas. Entra como mod porque o PoB 0.5.5 não lê o stat do totem (nem o 10% antigo). É uma
     suposição: sem produtor de Power Charge no fluxo, o totem nem sobe.
3. **Ligar hipótese**. A resposta diz as gems trocadas no PoB (ArcPlayer) e os mods aceitos. Fica ligada para Montar
   sozinho, Medir e testar até "Desligar"; toda medição sai marcada "hipótese". "ver o JSON" mostra o que foi mandado,
   só para conferir.
4. Com a hipótese ligada, **Medir agora** (e a medição final do Montar sozinho) mede duas vezes no mesmo motor: com a
   hipótese e no PoB instalado (hipótese desligada). Os tiles "Skill sozinha" e "Fluxo inteiro" mostram os dois números
   e quanto a hipótese muda cada um; a tabela do histórico tem a coluna "PoB instalado (sozinha · fluxo)". É o número
   antigo e o novo lado a lado, não só a diferença.

## 2b. Camada de notas (botão "Notas de patch" no explorador)

Coisa diferente da hipótese: a camada é o **texto** das notas lido por regra (peças alteradas, novas, removidas e
regras), que entra no explorador (origem "notas · hipótese") e no mapa de economia. O botão "Notas de patch" no
cabeçalho do explorador lista as camadas em `data/patch/camada/` (versão, fonte, quantas peças por tipo, recursos
novos) com **Ligar/Desligar** por camada. Ligar não muda nenhum número do PoB; para número, é a hipótese do passo 2.
Uma camada nova nasce de `python -m src.patch_layer build <id das notas> --versao <versão>` depois que o vigia baixou
as notas (`docs/2026-12-08-camada-notas-patch.md`).

**Para outra build:** só precisa de hipótese quando a ideia depende de uma mudança das notas que o PoB instalado ainda
não tem. Procure a gem pelo nome, leia a linha da nota e ache na tabela o número correspondente: dano base por nível
(mínimo e máximo), tempo de uso, custo, cooldown, multiplicadores, ou um fixo da gem. O que não está na tabela nem
vira mod (totem pagando mana, custo em cargas, mecânica nova) fica fora do número e vai para o "pendente de teste no
jogo". Peça nova (skill, support, keystone que não existe no PoB) não é simulável assim.

## 3. Montar sozinho

1. foco **recursos e sinergia**, trilha **starter**, tempo **10 min** (o meu rodou com 8 min de orçamento e parou em
   49 s: o tempo só limita).
2. **Montar sozinho**. O progresso mostra rodada, peça testada e o fluxo. Resultado esperado (L60, arma branca da
   família Elemental, sem árvore, sem gear):

| Rodada | Entrou | Fluxo |
|---|---|---|
| início | Arc sozinho | 220,0 |
| 1 | Lightning Exposure (support) | 343,2 |
| 2 | I am the Thunder... (ascendência) | 378,0 |
| 3 | I am the Blizzard... (ascendência) | 412,0 |
| 4 | Chance to Freeze + Biting Frost I (par: gera e lê freeze) | 576,6 |
| 5 | Potent Exposure (support) | 595,8 |

3. Leia o **livro de recursos**: `freeze` e `shock` fecham (alguém gera, alguém usa); `infusion`, `chain`, `shocked
   ground` ficam "usado sem gerador no fluxo" com os conectores para testar à mão (Frost Bomb, Lightning Warp, Living
   Bomb para infusion). `nao_medidos`: Refracted Infusion (o PoB não lê o texto).

Diferenças aceitáveis em relação ao meu número: a classe base (o meu rodou como Mercenary; a página usa a classe da
família da skill, Sorceress) muda atributos e vida, não o DPS do Arc; o tempo só corta a busca se ela demorar mais.

**Para outra build:** foco `recursos` responde "o que fecha a cadeia"; foco `completo` acrescenta dano genérico e nós
da árvore (inclusive os de ascendência que são amplificador universal, como os do Gemling) e serve para comparar
depois. Trilha `desbalanceada` deixa entrar uniques e supports de linhagem. Condições declaradas verdadeiras (botão na
tabela de condições) ligam no PoB o que você garante por fora (uma carga, um estado do inimigo).

## 4. Guardar e levar para o Deck

- Cada save já grava `builds-teste/gemling-totem-arc/brainstorm.json|html` e espelha em `quadros/`.
- Para ver no Deck: commit e push de `quadros/` no PC; no Deck, atualizar o clone; o Finder de lá lista o quadro como
  "do git" e importa ao abrir.
- "Levar para a ancora.md" só quando os vetores tiverem estado e a defesa estiver escrita (o juiz cobra as seções).

## 5. O que ainda falta para esta ideia virar build

- Produtor de Power Charge em outro slot (skill, support, nó): sem ele o totem não sobe. Testar à mão.
- A conta da mana: Arc L20 custa 81 por lançamento do totem (~0,68/s medido). Fora do PoB; teste no jogo.
- Lightning Infusion: a coluna "com infusão" só vale se o totem consome a infusão do jogador [VERIFY].
- Gemling: níveis e qualidade de gem não entram no foco recursos; rodar o foco `completo` para ver o peso deles.
