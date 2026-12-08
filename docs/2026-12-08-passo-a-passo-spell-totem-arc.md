# Passo a passo: reproduzir o brainstorm "Spell Totem + Arc com as notas 1.0" na página Brainstorm (2026-12-08)

Resultado a alcançar (o mesmo do `quadros/gemling-totem-arc.html`): Arc sozinho 220 → fluxo 595,8 de CombinedDPS
em 5 rodadas, com Lightning Exposure, I am the Thunder, I am the Blizzard, Chance to Freeze + Biting Frost I, Potent
Exposure. Tudo com a hipótese das notas 1.0 ligada; sem ela o Arc sozinho dá 142,8 e o montar para na rodada 1 (+4,9%),
como na sua tela.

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

1. No painel **Montar sozinho**, abra "Hipótese de patch: nenhuma". Clique em **exemplo** (preenche o JSON abaixo) ou
   cole:

```json
{"nome": "notas 1.0 totem arc", "fonte": "c683 linhas 970 e 1042",
 "gems": [{"skill": "Arc",
           "scale": {"spell_minimum_base_lightning_damage": 1.55, "spell_maximum_base_lightning_damage": 1.516},
           "constant": {"arc_damage_+%_final_from_infusion_consumption": 100}}],
 "mods": ["60% more Damage"]}
```

2. **Ligar hipótese**. A resposta diz as gems trocadas no PoB (ArcPlayer) e os mods aceitos. Fica ligada para Montar
   sozinho, Medir e testar até "Desligar"; toda medição sai marcada "hipótese".

O que cada linha significa:
- `scale`: o Arc L20 passa de 20–386 para 31–585 (nota, linha 970): 31/20 = 1,55 e 585/386 = 1,516 sobre os stats por
  nível de dano base.
- `constant`: "100% more Damage when Lightning Infused (previously 200%)": o stat fixo da gem no PoB.
- `mods`: o Spell Totem 1.0 dá 20% more por Power Charge consumida (nota, linha 1042) e consome 3: 60% more. Entra como
  mod custom porque o PoB 0.5.5 não lê o stat do totem (nem o 10% antigo). É uma suposição: sem produtor de Power
  Charge no fluxo, o totem nem sobe.

**Para outra build:** só precisa de hipótese quando a ideia depende de uma mudança das notas que o PoB instalado ainda
não tem. Os nomes dos stats vêm do PoB (`Data/Skills/*.lua` da gem; o explorador mostra a ficha da skill com as linhas
por nível). O que o PoB não lê (totem pagando mana, custo em cargas) fica fora do número e vai para o "pendente de
teste no jogo". Peça nova (skill, support, keystone que não existe no PoB) não é simulável assim.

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
