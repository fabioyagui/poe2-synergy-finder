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

## Ordem sugerida (pela ordem em que os Uncut Support Gems aparecem no Ato 1 Normal)

Fontes dos gems: guia "Campaign Permanent Buffs and Secrets" do Lolcohol (Mobalytics, atualizado 2026-10-29, patch 0.5)
[VERIFY na 1.0]: Mud Burrow (missão do Devourer), cabana da Areagne (Grelwood), Rotten Druid (Grim Tangle), baú da Tomb of
the Consort, Dryadic Ritual (Hunting Grounds), Executioner (Ogham Village), forca da Manor Ramparts. Sete gems, sete
supports no plano. Support troca de skill sem custo, então a ordem de corte importa mais que o lugar.

1. Fire Attunement → Boneshatter (+27% em tudo que bate; a onda inclusa).
2. Concentrated Area → Rolling Slam (+32%). Alternativa: na onda do Boneshatter (+31%), mas com metade do raio.
3. Impact Shockwave → Boneshatter (segunda área no Heavy Stun; limpeza, não medido).
4. Rapid Attacks I → Rolling Slam (+5%).
5. Magnified Area I → Boneshatter (raio +15%).
6. Window of Opportunity I → Perfect Strike (libera no L14; ×1,35 só no tempo certo).
7. Tireless → Infernal Cry.

## Achado no plano

O L15 põe Concentrated Area e Fire Attunement no Mace Strike. Mace Strike não é de área (Concentrated não faz nada) e o
XML da etapa usa a variante de duas mãos da gem (`Melee2HMacePlayer`) com uma maça de uma mão: o PoB não calcula o grupo
e o juiz não viu. Os dois supports rendem +27% e +32% em Boneshatter e Rolling Slam. Refeito no mesmo dia (autor: "Sim, refazer L15"): bloco L1 de
`montar.py` com Boneshatter + Fire Attunement + Impact Shockwave + Magnified Area I e Rolling Slam + Concentrated Area +
Rapid Attacks I, Mace Strike fora; etapas regeradas (L15 TotalDPS 80,2 → 101,7 no Boneshatter, juiz aprovado nas 8 etapas),
guia do painel e `.build` do jogo regerados.
