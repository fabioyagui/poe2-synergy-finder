# Ordem dos supports do Ato 1 (Smith of Kitava Shield Wall, etapa L15) — 2026-12-06

Pergunta do autor: qual suporte fazer primeiro com os Uncut Support Gems do Ato 1. Medido no lab (PoB 0.5.5) sobre
`builds-teste/starter-warrior-shieldwall-smith/L15.xml`: gear da etapa, inimigo nível 15, sem condições. Cada linha tira
ou põe um suporte de cada vez; "0 no PoB" quer dizer não modelado, não sem efeito.

| Suporte | Skill | Ganho no PoB | Fonte do número |
|---|---|---|---|
| Fire Attunement | Boneshatter / Rolling Slam / Perfect Strike | +27% dano (86 → 109; 59,6 → 75,9; 95,9 → 121) | PoB |
| Concentrated Area | Rolling Slam (+32%: 38,2 → 50,6 DPS) ou onda do Boneshatter (+31%: 166 → 218, raio 2,0 → 1,4 m) | +30% more de área, −50% área | PoB |
| Rapid Attacks I | Rolling Slam | +5% (0,61 → 0,64 ataques/s) | PoB |
| Magnified Area I | onda do Boneshatter | raio 2,0 → 2,3 m, dano igual; +30% de custo de mana | PoB |
| Impact Shockwave | Boneshatter | 0 no PoB: aftershock de 1,5 m ao causar Heavy Stun (limpeza) | texto RePoE |
| Window of Opportunity I | Perfect Strike | 0 no PoB (a condição Perfect Timing não foi encontrada neste PoB): 35% more ao soltar no tempo certo, janela 35% menor | texto RePoE |
| Tireless | Infernal Cry | 0 no PoB: 25% de chance de não gastar a carga de Empower; custo ×1,2 | texto RePoE |

Onda do Boneshatter = parte 2 da skill no PoB (179 de dano médio contra 86 do golpe; 215 com o inimigo em Heavy Stun).

## Encaixes e gemas brutas (correção do autor, 2026-12-06)

O autor apontou que mais de 2 supports numa skill no Ato 1 é improvável: no PoE 2 a gem nasce com 2 encaixes e o 3º
pede Lesser Jeweller's Orb, garantido só no Ato 3 (Azak Campfire, Sandswept Marsh). Além disso, na 0.5 cada support tem
um nível de corte (`crafting_level` do RePoE, 1 a 5) e a gema bruta de nível N só corta supports até N [VERIFY no jogo]:
Heavy Swing, Rapid Attacks II, Efficiency II e Impale são nível 4; Close Combat I e Magnified Area II nível 3; Raging Cry,
Urgent Totems I e Brutality II nível 2; Heft nível 5. Gemas brutas garantidas (guia do Lolcohol): Ato 1 sete de nível 1,
Ato 2 cinco de nível 1, Ato 3 uma de nível 2 (Utzaal), Ato 4 duas de nível 4 (Isle of Kin, Crab Cave). O plano antigo
tinha Heavy Swing no L22 e Close Combat I no L31: nada disso sai das gemas garantidas. O juiz passou a cobrar os dois
(`judge.JEWELLERS`, `judge.SUPPORT_GEMS`, `support_gems_missing`): 3º encaixe só com Lesser Jeweller's garantido (acima
disso, aviso) e cada support distinto casado com uma gema bruta de nível suficiente (sem gema, reprova).

Medido no PoB (etapas L31 e L60) para escolher os supports do Ato 2 ao 4, um grupo novo por combinação:

| Etapa | Skill | Supports | DPS |
|---|---|---|---|
| L31 | Shield Wall | Fire Attunement + Concentrated Area | 591 (o plano antigo com 3: 505) |
| L31 | Shield Wall | + Efficiency I / Rage I / Execute I / Precision I / Life Leech I (3º) | 591 (Efficiency: mana 32 → 23) |
| L31 | Shield Wall | Concentrated Area + Brutality II + Efficiency I | 560 (Brutality anula o fogo) |
| L31 | Sunder | Fist of War I + Brutality I | 208 (sem nada 162; Rage I 0 no PoB) |
| L60 | Shield Wall | Fire Attunement + Concentrated Area + Heavy Swing | 1716 (Efficiency I no lugar: 1496; Impale 0 no PoB) |
| L60 | Sunder | Fist of War I + Rapid Attacks II | 938 (Rage I + Fist of War I: 793) |

Blocos novos de `montar.py` (gem com 2 encaixes; 3º só no Shield Wall do L33): L1 como abaixo; L22 Shield Wall com
Fire Attunement + Concentrated Area (os dois vêm do Ato 1); L31 Sunder com Fist of War I + Brutality I e Fortifying Cry com
Prolonged Duration I; L33 Efficiency I no 3º encaixe e Brutality II (gema nível 2) no Sunder; L46 Heavy Swing no Shield
Wall e Rapid Attacks II no Sunder (as duas gemas nível 4). Juiz aprovou as 10 etapas; DPS por etapa subiu em todas
(L22 297 → 341, L31 505 → 572, L45 771 → 828, L60 1329 → 1676). Mapas (L65+) seguem a regra antiga (4 por skill).

## Ordem sugerida (pela ordem em que os Uncut Support Gems aparecem no Ato 1 Normal)

Fontes dos gems: guia "Campaign Permanent Buffs and Secrets" do Lolcohol (Mobalytics, atualizado 2026-10-29, patch 0.5)
[VERIFY na 1.0]: Mud Burrow (missão do Devourer), cabana da Areagne (Grelwood), Rotten Druid (Grim Tangle), baú da Tomb of
the Consort, Dryadic Ritual (Hunting Grounds), Executioner (Ogham Village), forca da Manor Ramparts. Sete gems, sete
supports no plano. Support troca de skill sem custo, então a ordem de corte importa mais que o lugar.

1. Fire Attunement → Boneshatter (+27% em tudo que bate; a onda inclusa).
   (A gem tem 2 encaixes: Boneshatter fica com Fire Attunement + Impact Shockwave; Rolling Slam com Concentrated Area +
   Rapid Attacks I.)
2. Concentrated Area → Rolling Slam (+32%). Alternativa: na onda do Boneshatter (+31%), mas com metade do raio.
3. Impact Shockwave → Boneshatter (segunda área no Heavy Stun; limpeza, não medido).
4. Rapid Attacks I → Rolling Slam (+5%).
5. Magnified Area I → Herald of Ash (o Boneshatter já tem os 2 encaixes; raio +15%).
6. Window of Opportunity I → Perfect Strike (libera no L14; ×1,35 só no tempo certo).
7. Tireless → Infernal Cry.

## Achado no plano

O L15 põe Concentrated Area e Fire Attunement no Mace Strike. Mace Strike não é de área (Concentrated não faz nada) e o
XML da etapa usa a variante de duas mãos da gem (`Melee2HMacePlayer`) com uma maça de uma mão: o PoB não calcula o grupo
e o juiz não viu. Os dois supports rendem +27% e +32% em Boneshatter e Rolling Slam. Refeito no mesmo dia (autor: "Sim, refazer L15"): bloco L1 de
`montar.py` com Boneshatter + Fire Attunement + Impact Shockwave + Magnified Area I e Rolling Slam + Concentrated Area +
Rapid Attacks I, Mace Strike fora; etapas regeradas (L15 TotalDPS 80,2 → 101,7 no Boneshatter, juiz aprovado nas 8 etapas),
guia do painel e `.build` do jogo regerados.

## Refeito de novo: Mace Strike em dupla empunhadura no Ato 1 (2026-12-06, à noite)

O autor pediu para olhar o guia "Shield Wall + Avatar of Fire Smith of Kitava" do LexD (Mobalytics, versão 208). A ideia
dele para o Ato 1: duas maças de uma mão no 2º conjunto de armas para o Mace Strike (e o Boneshatter), o escudo travado
nos dois conjuntos, Raise Shield (Brink I + Steadfast I) e Resonating Shield (Rage I + Rapid Attacks I) como primers de
stun. Medido na etapa L15 do Finder (mesma árvore e gear, duas Slim Mace mágicas 6–11 phys no set 2, gems nível 5,
rage desligada): Mace Strike + Fire Attunement + Rapid Attacks I 195 DPS (109 por hit, 1,8 APS, 0 de mana) contra 102 do
Boneshatter + FA + Impact Shockwave com escudo; Rage I não mede nada no PoB sem rage ligada (FA ou Brutality I rendem o
mesmo, 195). Boneshatter no set 2 bate mais DPS (140) mas menos por hit (75 x 109): o set 2 serve ao Mace Strike, não ao
Boneshatter. O bash do Raise Shield mede 276 DPS com escudo branco, mas é canal e primer; o PoB não modela stun [VERIFY].
Autor: "Sim, refazer Ato 1".

Mudanças:

- `lab stages` ganhou `conjunto2: [níveis]`: a etapa é medida com o 2º conjunto empunhado (`useSecondWeaponSet`; gear em
  `Weapon 1 Swap` / `Weapon 2 Swap`). O PoB 2 calcula um conjunto por vez, então nessas etapas as skills do escudo (Shield
  Wall, Raise Shield) não calculam; o `etapas.md` marca "Conjunto de armas: 2º".
- `montar.py`: bloco L1 = Mace Strike [FA, Rapid Attacks I] (principal), Boneshatter [Impact Shockwave], Raise Shield
  [Brink I, Steadfast I], Resonating Shield [Rage I, Rapid Attacks I] (libera no L14), Infernal Cry, Herald of Ash: sete
  cortes, as sete gemas do Ato 1. L22: entra Shield Wall [FA, Concentrated Area] e Infernal Cry [Tireless], Leap Slam; o
  Mace Strike segue principal (346 x 341 do Shield Wall). L30: Shield Wall vira a principal (534 contra 452 do Mace Strike
  com Plated Mace); FA do Mace Strike vai para o Boneshatter (+27%) e Rapid Attacks I para o Shield Charge; as duas
  Warpick ficam no set 2 sem uso (o lab não tira item de slot). L31: Fortifying Cry [Prolonged Duration I], Sunder [Fist
  of War I] (as duas últimas gemas do Ato 2). L33: 3º encaixe do Shield Wall recebe a Rapid Attacks I já cortada;
  Brutality II no Sunder (gema nível 2). L46: Heavy Swing e Rapid Attacks II (gemas nível 4) como antes; Infernal Cry fica
  só com Tireless (não há gema para Efficiency I).
- `gear_plan.py`: L15 maça A mágica (físico plano) travada nos dois conjuntos + maça B mágica no set 2 + amuleto de vida =
  as 3 peças com afixo do Ato 1; escudo branco. L22 idem com Warpick; anel Lazuli volta a branco (Mace Strike custa 0).
  L30 volta à maça com leech de mana e anel com regeneração (o Shield Wall custa mana por muro).

Juiz aprovou as 10 etapas. DPS da skill principal por etapa, antes → depois: L15 102 → 195, L22 341 → 346, L30 517 →
534, L31 572 → 591, L33 563 → 660, L45 828 → 961, L46 1114 → 1139, L60 1676 → 1716, L65/L75 iguais. Custo fora do PoB:
EHP das etapas L15 e L22 cai (667 → 544 e 2329 → 1619) porque o personagem está sem escudo no set 2; duas maças para
manter em vez de uma; troca de conjunto a cada chefe. Pendente de teste no jogo: a troca automática de conjunto ao usar
cada skill, o Shield Bash como primer de stun, e se a maça travada nos dois conjuntos conta como peça única.

Orçamento do guia do LexD pelo juiz (`support_gems_missing`): no Ato 1 ele usa 10 supports para 7 gemas garantidas, no
Ato 2 pede Stun I e Raging Cry (tier 2) antes da gema nível 2 do Ato 3, no Ato 3 Rapid Attacks II e Close Combat I (tiers
4 e 3), no Ato 4 27 supports com 12 sem gema garantida. O guia é um teto com drops; o plano do Finder é o piso garantido.
Mesma support em várias skills: permitido desde a 0.3.0, cada cópia gasta uma gema (aviso do juiz ajustado).

Guia do painel (`guides.js`), `passos.json` (ordem de corte dos Atos 1–4) e os `.build` do Build Planner regerados.
