// O motor escreve os avisos em português (crates/). Aqui viram inglês por padrão de frase; o que não casa sai como veio.
import { lang } from './i18n.js';

const EN = [
  [/^lido e não usado( \[.*?\])?: (.*) \((\d+) mod\., de (.*)\)$/s, (_, who, stat, n, from) => `read and not used${(who || '').replace('inimigo', 'enemy')}: ${stat} (${n} mod${n > 1 ? 's' : ''}${from ? ` from ${from.replace(/ e mais (\d+)$/, ' and $1 more')}` : ''})`],
  [/^(.*) sem escolha em attribute_choices$/, '$1: no attribute chosen'],
  [/^(.*): nó de escolha sem opção em attribute_choices, não dá nada$/, '$1: choice node without an option, grants nothing'],
  [/^padrões do PoB não aplicados \(opções que a build não mexeu\): (.*)$/s, 'PoB defaults not applied (options the build did not touch): $1'],
  [/^(\d+) grupos de skill concedidos .*$/s, '$1 granted skill groups (from an item, node or basic attack) imported as the XML stores them; PoB rebuilds them from their source when it calculates (level capped by character level) and, in an XML saved by an older version, creates the missing ones'],
  [/^(\d+) grupos de skill ligados só a outro conjunto de armas que não o ativo \((\d)\): (.*?) \(.*$/s, '$1 skill groups tied only to a weapon set other than the active one ($2): $3 (PoB calculates them with their own set; imported as ordinary groups)'],
  [/^(\d+) grupos de skill marcados como removidos.*$/s, '$1 skill groups marked as removed (item skills deleted by the author) not imported'],
  [/^notas da build \((.*) caracteres\) não importadas$/, 'build notes ($1 characters) not imported'],
  [/^(\d+) itens do XML fora do conjunto ativo.*$/s, '$1 items in the XML outside the active set (not equipped) not imported'],
  [/^(\d+) nós ligados a um conjunto de armas: mantidos os (\d+) do conjunto ativo \((\d)\), retirados (\d+)$/, '$1 nodes tied to a weapon set: kept the $2 of the active set ($3), removed $4'],
  [/^joia \(item (\d+)\) num socket não alocado \((\d+)\).*$/s, 'jewel (item $1) in a socket that is not allocated ($2): not imported, PoB does not count it either'],
  [/^conjunto de armas (\d) ativo no ItemSet, mas .* usa o conjunto (\d)$/s, 'weapon set $1 is active in the ItemSet, but the main group is off for it: like PoB, the build uses set $2'],
  [/^conjunto de armas (\d) ativo: .*$/s, 'weapon set $1 active: its weapons were imported as Weapon 1 / Weapon 2 and those of the other set as Weapon N Swap'],
  [/^o dano medido é o da primeira gem do grupo; buffs e curses desta também contam$/, "damage is measured on the group's first gem; this one's buffs and curses also count"],
  [/^pede uma skill do tipo (.*)$/, 'needs a skill of type $1'],
  [/^não suporta skills do tipo (.*)$/, 'does not support skills of type $1'],
  [/^o motor não aceitou este support nesta skill$/, 'the engine did not accept this support on this skill'],
  [/^(skill não calculada: )?ator sem arma na mão principal$/, (_, a) => `${a ? 'skill not calculated: ' : ''}no weapon in the main hand`],
  [/^skill não calculada: (.*)$/s, 'skill not calculated: $1'],
  [/^buff do (.*) desligado na Config: daria (.*) de (Armour|Evasion)$/, '$1 buff is off in Config: it would give $2 $3'],
  [/^(Str|Dex|Int) de base do Squire desconhecid[oa] .*: contado 0; config (\w+)$/, 'Squire base $1 unknown [to be tested in game]: counted as 0; config $2'],
  [/^(Life|Mana) de base do Squire desconhecida .*; config (\w+)$/, 'Squire base $1 unknown [to be tested in game]: $1 not written; config $2'],
  [/^Armour e Evasion de base do Squire desconhecidas.*$/s, 'Squire base Armour and Evasion unknown [to be tested in game]: Armour, Evasion and Energy Shield count only what the gear gives'],
  [/^Holyflame Link desligada na Config.*$/s, 'Holyflame Link is off in Config (linkedToMinion): the Fire Damage it gives the minion is not counted'],
  [/^Intimidate do Warcry desligado na Config.*$/s, 'The Warcry Intimidate is off in Config (conditionEnemyIntimidated): the 10% increased Damage taken of the enemy is not counted'],
  [/^Rage do Squire.*$/s, 'Squire Rage (Rage support): how much Rage it keeps is not in the data [to be tested in game]'],
  [/^Infernal Cry do Squire.*$/s, 'Squire Infernal Cry: how many of its hits are empowered is not in the data [to be tested in game]: not applied; config squireInfernalCryUptime (0 to 100)'],
  [/^skill dada pelo item: o Squire não usa.*$/s, 'skill granted by the item: the Squire does not use equipment skills (a rule of the skill)'],
  [/^gem no nível (\d+): lido como total.*$/s, 'gem at level $1: read as the total, equipment bonuses included'],
  [/^atributos por gem encaixada: supports contados.*$/s, 'attributes per socketed gem: supports are counted (matches the in-game panel measured on 2026-12-23)'],
  [/^vida e defesas do totem.*$/s, 'totem life and defences (TotemLife, TotemArmour...) not written'],
  [/^leech não escrito:.*$/s, 'leech not written: leech conversion between damage types (LeechBasedOn...) is not modelled'],
  [/^(.*): efeito global \(buff\/debuff\) não aplicado$/s, '$1: global effect (buff/debuff) not applied'],
  [/^quantidade de (.*): nenhum stat lido dá (\w+); contado 1$/, 'number of $1: no stat gives $2; counted as 1'],
  [/^estágios de (.*): (\d+) de (\d+) .*$/s, '$1 stages: $2 of $3 (PoB default); the count chosen on the gem is not read'],
  [/^lógica própria da skill no PoB.*$/s, "the skill's own logic in PoB (preDamageFunc and the like) is not modelled: damage not written"],
  [/^conversão de\/para Life (.*)$/s, 'conversion from/to Life $1'],
  [/^(.*): efeito aumentado dos bônus do item não é aplicado$/s, '$1: increased effect of item bonuses is not applied'],
  [/^(.*) não calculado$/s, '$1 not calculated'],
  [/^(.*) com a tag (.*)$/s, (_, a, b) => `${a} with tag ${b.replace('outro ator ou limite variável', 'another actor or a variable limit').replace('lista de variáveis', 'list of variables').replace('base, limitTotal ou dois multiplicadores', 'base, limitTotal or two multipliers')}`],
  [/^(.*) com condição$/s, '$1 with a condition'],
];

export function tell(text) {
  if (lang !== 'en' || typeof text !== 'string') return text;
  for (const [re, to] of EN) if (re.test(text)) return text.replace(re, to);
  return text;
}
