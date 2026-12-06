# Arquivos do Build Planner do jogo a partir de uma build por etapas (2026-12-06)

Pedido do autor: "você consegue gerar os arquivos que o jogo lê na árvore?". O Passive Skills do PoE 2 tem um Build
Planner (menu "None" no canto) que lista arquivos `.build` de `Documents/My Games/Path of Exile 2/BuildPlanner/`
(o do autor está no OneDrive). O Mobalytics exporta um por ato; o formato foi lido dos arquivos do Raxx (Plant Oracle)
e do Scorps que já estavam na pasta. A GGG não documenta o formato: o que vai abaixo é o que os arquivos mostram.

## Formato (JSON, um arquivo por ato)

| Campo | O que é | De onde o Finder tira |
|---|---|---|
| `name`, `author`, `link` | título no menu do jogo, autor, link do guia | `--name`, `--author`, `--link` |
| `ascendancy` | chave do jogo: `Warrior3` = Smith of Kitava, `Druid1` = Oracle | `ascendancies.min.json` do RePoE pelo nome do XML |
| `passives` | `[{"id": "melee2"}, ...]`: id de texto de cada nó, na ordem do caminho; a raiz da classe não entra; a ascendência entra com o seu nó inicial (`AscendancyWarrior3Start`) e os notáveis | `passive_skill_trees/Default.min.json` do RePoE (chave = id numérico do PoB); ordem em largura a partir da raiz da classe pelas `connections` do `tree.json` |
| `skills` | `[{"id": "Metadata/Items/Gem/SkillGemShieldWall", "level_interval": [22, 100], "support_skills": [{"id": ...}]}]` | gems dos grupos da etapa (concedidas por item ficam de fora), ids do `skill_gems` do RePoE; `level_interval` = nível em que a gem libera (`stages.unlock_level`), só quando > 1 |
| `inventory_slots` | `[{"inventory_id": "Weapon1", "additional_text": "Slim Mace\n1. Adds 6 to 11 Physical Damage", "level_interval": [10, 100], "slot_x": 0, "slot_y": 0}]` | itens equipados do XML: base, mods (implícitos e explícitos numerados), `LevelReq`; slots do PoB → do jogo: Weapon 1 → `Weapon1`, Weapon 2 → `Offhand1`, swap → `Weapon2`/`Offhand2`, Helmet → `Helm1`, Body Armour → `BodyArmour1`, Flask 1/2 → `Flask1` com `slot_x` 0/1, Charm 1–3 → `Charm1` com `slot_x` |

Os arquivos do Mobalytics repetem ids de nó (ex.: `intelligence34` duas vezes no Act 1 do Raxx) e no RePoE cada id é
único: o jogo tolera repetição. O Act 1 do Raxx não traz o nó inicial da ascendência; o PoB o aloca sempre que a
ascendência está escolhida, então o Finder só o escreve quando há outro nó de ascendência na etapa.

## Uso

```powershell
python -m src.lab.game_build builds-teste/starter-warrior-shieldwall-smith --name "Smith Shield Wall (Finder)"
```

`src/lab/game_build.py` escreve `Act 1..4 - <name>.build` e `Interlude - <name>.build` na pasta do jogo (`--dest` para
outra), com a etapa mais próxima do fim de cada ato (a mesma regra de `guide_export`: A1 L15, A2 L32, A3 L45, A4 L53,
interlúdio L64; na build do Smith: L15, L31, L45, L60, L65). O jogo lê a pasta ao abrir o menu, sem reiniciar
(conferido pelo autor em 2026-12-06: os cinco arquivos apareceram no Build Planner). Testes em
`tests/test_game_build.py` (árvore, RePoE e gems de mentira).

## Gerado hoje

`Smith Shield Wall (Finder)`, 5 arquivos, na pasta BuildPlanner do autor: Act 1 com 18 nós, Act 2 com 41 (Smith's
Masterwork e Flowing Metal), Act 3 com 61, Act 4 com 82 (Coal Stoker), Interlude com 95; gems e gear de cada etapa.
Regerados no mesmo dia depois da revisão dos supports (2 encaixes por gem na campanha, gemas brutas garantidas por
ato; `docs/2026-12-06-ordem-supports-ato1-smith-shield-wall.md`): o Act 2 agora é a etapa L31 e o Act 3 a L45.
Apareceram no menu do jogo (autor, 2026-12-06). Regerados de novo à noite com o Ato 1 em dupla empunhadura (Mace Strike no 2º conjunto: os `.build` do Act 1 e do Act 2 levam as duas maças em `Weapon2`/`Offhand2`; ver `docs/2026-12-06-ordem-supports-ato1-smith-shield-wall.md`). Pendente de conferir no jogo: se os nós, as gems e o gear de cada
arquivo batem com a etapa, e o que o jogo faz com `level_interval` e `slot_x` (seguem o padrão dos arquivos do
Mobalytics) [VERIFY no jogo].
