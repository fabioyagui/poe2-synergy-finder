# Supports lineage (2026-12-06)

Fonte: guia "PoE 2: Lineage Support Gems" do Mobalytics (Dreamcore, 3 dez. 2026), cruzado com o `Gems.lua` do PoB 0.5.5
instalado.

## Regras do jogo
1. **Origem:** caem de monstros no fim de jogo. Não saem de Uncut Support Gem. Na trilha desbalanceada valem como
   degrau 4 (específico), igual a um unique.
2. **Família:** a maioria divide a família com um support comum e faz a mesma coisa, mais forte ou com uma variação.
   Dois supports da mesma família não ficam na mesma skill. Exemplos: Zarokh's Refrain, Trickster's Shard e Tul's
   Avalanche são da família Spell Echo; Vorana's Siege é das famílias Increased Area of Effect e Concentrated Area.
   Família = `gemFamily` do PoB, que pode listar mais de uma.
3. **Um por personagem:** cada lineage só pode estar uma vez entre todas as skills do personagem.

## No Finder
- `data._gems_by_name()` agora traz `families` de cada gema.
- O juiz (`judge_stage`) aplica as três regras:
  - lineage fora da trilha desbalanceada reprova (degrau 4);
  - o mesmo lineage em dois grupos reprova;
  - **novo:** dois supports da mesma família no mesmo grupo reprovam, seja um lineage com o support comum da família
    dele, seja Rapid Attacks I com Rapid Attacks II. [VERIFY in game] para pares de supports comuns.
- Nenhuma das 60 builds salvas em `builds-teste/` tem conflito de família.

## Cobertura do PoB 0.5.5
- O PoB tem 75 lineage e o guia lista 76.
- Estão no guia mas não no PoB: **Zarokh's Revolt** e **Bhatair's Vengeance** (provavelmente da 1.0; medir quando sair
  o PoB novo).
- Está no PoB mas não no guia: **Cirel's Cultivation** (família Totemic Control).

## Onde caem (resumo do guia)
| Fonte | Lineage |
|---|---|
| Drop global aleatório | Ahn's Citadel, Arjun's Medal, Arakaali's Lust, Brutus' Brain, Dialla's Desire, Daresso's Passion, Doedre's Undoing, Kalisa's Crescendo, Romira's Requital, Ratha's Assault, Sione's Temper, Uruk's Smelting, Vilenta's Propulsion, Morgana's Tempest, Oisín's Oath, Dominus' Grasp, Eonyr's Thunder, Helbrym's Hide, Bhatair's Vengeance |
| Abyssal Depths (Large Abyssal Trove) | Amanamu's Tithe, Kurgal's Leash, Kulemak's Dominion, Tecrod's Revenge |
| Breach (Xesht) | Esh's Radiance, Tul's Stillness, Uul-Netol's Embrace, Xoph's Pyre |
| It That Was Tul / It That Was Esh | Breachlord's Amalgam, Breachlord's Rift, Esh's Prowess, Tul's Avalanche |
| Sealed Vault (Ytzara e Maztli) | Atziri's Allure, Atalui's Bloodletting, Paquate's Pact, Tacati's Ire, Xibaqua's Rending |
| Derelict Mansion (Varloch e Avelyne) | Ailith's Chimes, Einhar's Beastrite, Rigwald's Ferocity |
| The Jade Isles (Manoki) | Kaom's Madness, Rakiata's Flow, Tawhoa's Tending, Tasalio's Rhythm |
| Sacred Reservoir (Zahmir) | Garukhan's Resolve, Varashta's Blessing, Khatal's Rejuvenation |
| Atziri's Temple | Atziri (Atziri's Communion, Atziri's Impatience, Zerphi's Infamy); cofre do Hall of Reverence (Guatelitzi's Ablation, Hayoxi's Fulmination) |
| Trials of the Sekhemas (Zarokh) | Zarokh's Refrain, Zarokh's Revolt |
| Trials of Chaos (Trialmaster) | Ixchel's Torment |
| Ritual (The Bodach) | Catha's Brilliance, Mórrigan's Insight |
| Delirium (The Raven Trickster) | Trickster's Shard, Tangmazu's Thurible |
| Expedition (The Aberration) | Olroth's Conviction, Olroth's Hubris |
| Arbiter of Ash / Arbiter of Divinity | Arbiter's Ignition; Seraph's Heart, Her Declaration, Arbiter's Reach, Prototype Seventeen |
| Chefes únicos | Medved (Vorana's Siege), Vorana (Medved's Felling), Olroth (Uhtred's Augury, Omen, Exodus), Uhtred (Uhtred's Constellation, Rite), Styrn (Styrn's Mountain, Ferocity), Vruun (Vruun's Inevitability, Aftermath) |

Para a desbalanceada: um lineage que liga a cadeia define qual conteúdo farmar (tabela acima). Os de drop global não
têm onde farmar e dependem de sorte ou de trade.
