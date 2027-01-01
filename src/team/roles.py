"""Contratos de trabalho. A ordem é também a numeração pública dos 35 papéis."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass


def norm(text):
    text = unicodedata.normalize("NFKD", str(text).casefold()).encode("ascii", "ignore").decode()
    return " ".join(re.findall(r"[a-z0-9]+", text))


def contains(text, term):
    return f" {term} " in f" {text} "


@dataclass(frozen=True)
class Role:
    id: str
    name: str
    aliases: str
    task: str
    kinds: str = ""
    slots: str = ""
    focus: str = ""
    legacy: str = ""

    def matches(self, query):
        return any(contains(query, norm(a)) for a in (self.id, self.name, *self.aliases.split("|")) if a)

    def accepts(self, kind, owner, line):
        if self.kinds and kind not in self.kinds.split():
            return False
        if self.slots and not any(contains(owner, s) for s in self.slots.split("|")):
            return False
        return not self.focus or any(contains(line, s) for s in self.focus.split("|"))


ITEM = "MOD UNIQUE"
ROLES = (
    Role("attributes", "Attributes", "atributos|atributo|str|dex|int|strength|dexterity|intelligence|forca|destreza|inteligencia",
         "Separe requisitos de bônus por atributo. Identifique o incremento e o próximo limiar.",
         focus="attributes|attribute|intelligence|strength|dexterity"),
    Role("tree", "Passive Tree", "arvore|passivas|passiva|passives|notable",
         "Compare a rota e o custo em pontos, incluindo nós de passagem. Indique o que falta verificar na árvore.", "PASSIVE NOTABLE"),
    Role("ascendancy", "Ascendancy", "ascendencia|ascendencias|classe|classes",
         "Verifique classe, exclusões entre escolhas e custo de ascendência.", "ASCENDANCY_NODE ASCENDANCY"),
    Role("keystones", "Keystones", "keystone|pedra angular",
         "Explicite qual regra muda, a penalidade e o efeito que deixa de funcionar.", "KEYSTONE"),
    Role("weapon_set", "Weapon Set", "weapon sets|swap|troca de arma|troca de armas|conjunto de armas",
         "Separe passivas comuns e de cada conjunto. Confira requisitos e buffs antes e depois da troca.",
         focus="weapon set|weapon sets|weapon swap|swapping|switching|second weapon"),
    Role("weapon", "Weapon", "weapons|arma|armas|bow|crossbow|staff|wand|spear|mace|sword|quarterstaff|arco|cajado|besta|varinha",
         "Compare base, velocidade, crítico e dano local com os requisitos da skill.", ITEM,
         "weapon|bow|bows|crossbow|staff|staves|quarterstaff|wand|sceptre|spear|mace|sword|axe|dagger|claw|flail|warstaff|martial weapon|talisman"),
    Role("offhand", "Off-hand", "off hand|escudo|shield|focus|quiver|aljava|segunda mao|buckler",
         "Verifique compatibilidade com a arma principal, bloqueio e custo de ocupar a segunda mão.", ITEM,
         "shield|shields|quiver|focus|foci|buckler|offhand"),
    Role("helmet", "Helmet", "capacete|elmo|helm",
         "Compare afixos de defesa e níveis de gem com o custo de um capacete único.", ITEM, "helmet|helm|hood|crown|mask|cap|greathelm|tiara|circlet"),
    Role("body", "Body Armour", "body armor|peitoral|armadura de corpo|chest",
         "Separe defesa local, Spirit e custo de perder afixos do peitoral.", ITEM, "body armour|body armor|armour|vest|robe|mail|garb|cuirass|plate|mantle|raiment|coat"),
    Role("gloves", "Gloves", "glove|luvas|luva",
         "Compare dano adicionado, velocidade e mecânicas de golpes ou ataques desarmados.", ITEM, "gloves|gauntlets|mitts|wraps|bracers"),
    Role("boots", "Boots", "boot|botas|bota",
         "Compare movimento, resistências e defesa. Destaque condições que exigem ficar parado.", ITEM, "boots|greaves|shoes|slippers|sandals|sabatons"),
    Role("belt", "Belt", "cinto|cintos",
         "Verifique bônus de frascos, vagas de charms e atributos que precisam ser repostos.", ITEM, "belt|sash"),
    Role("ring", "Ring", "rings|anel|aneis",
         "Distribua os afixos entre os anéis. Confira cópias, restrições e custo de cada vaga.", ITEM, "ring|rings"),
    Role("amulet", "Amulet", "amuletos|amuleto|anoint|anointment|instill",
         "Compare níveis, atributos e alocação adicional sem contar a mesma passiva duas vezes.", ITEM, "amulet|amulets"),
    Role("uniques", "Uniques", "unique|unico|unicos|lendario",
         "Ache a regra exclusiva de cada peça, variantes incompatíveis e um substituto raro para controle.", "UNIQUE JEWEL_UNIQUE"),
    Role("skills", "Skills", "skill|habilidade|habilidades|gema ativa|active skill",
         "Identifique parte da skill, tipo de dano, arma exigida e o que ela gera ou consome.", "SKILL META"),
    Role("supports", "Supports", "support|suporte|suportes|gemas de suporte",
         "Confira restrições do suporte, custo e grupo da skill. Compare com um encaixe alternativo.", "SUPPORT"),
    Role("spirit", "Spirit", "espirito|reservas|reserva|aura|auras",
         "Some reservas simultâneas e confira Spirit livre em cada conjunto de armas.", focus="spirit|reservation|reserve|reserves"),
    Role("triggers", "Triggers", "trigger|gatilho|gatilhos|automacao|cast on",
         "Relacione evento, energia, custo e recarga para estimar a frequência sustentável.", focus="trigger|triggered|triggering|triggers|cast on|invocation"),
    Role("minions", "Minions", "minion|lacaio|lacaios|companion|companheiro",
         "Separe os modificadores do jogador e dos lacaios, quantidade ativa e custo de reposição.", focus="minion|minions|companion|companions"),
    Role("jewels", "Jewels", "jewel|joia|joias|timeless",
         "Verifique socket, raio, seed e passivas atingidas antes de estimar o efeito.", "JEWEL_MOD TIME_LOST TIMELESS JEWEL_UNIQUE"),
    Role("augments", "Augments", "runa|runas|rune|runes|soul core|soul cores|idol|idols",
         "Confira tipo do equipamento e disputa de runa, núcleo e ídolo pelo mesmo encaixe.", "RUNE SOUL_CORE IDOL AUGMENT"),
    Role("flasks", "Flasks", "flask|frasco|frascos",
         "Compare recuperação por uso, cargas gastas e reposição sem abates.", focus="flask|flasks"),
    Role("charms", "Charms", "charm|berloque|berloques",
         "Cheque gatilho, duração, consumo de cargas e vagas disponíveis no cinto.", focus="charm|charms"),
    Role("damage", "Damage", "dano|dps|conversao|critico|crit|hit|dot",
         "Separe dano base, conversão, increased e more. Distinga hit, DoT e frequência.", focus="damage|critical|crit|converted|hits"),
    Role("defence", "Defence", "defense|defesa|es|energy shield|evasion|evasao|armour|armadura|block|bloqueio|resistencias|ehp",
         "Compare sobrevivência por tipo de dano, mitigação, bloqueio e recuperação.", focus="life|energy shield|evasion|armour|block|resistance|resistances|damage taken"),
    Role("ailments", "Ailments", "ailment|ignite|shock|freeze|chill|poison|bleed|bleeding|veneno|sangramento|congelar",
         "Verifique chance, magnitude, duração, limite de acúmulo e base de cálculo do ailment.",
         focus="ailment|ailments|ignite|ignited|shock|shocked|freeze|frozen|chill|poison|poisoned|bleed|bleeding|electrocute"),
    Role("resources", "Resources", "recursos|recurso|mana|vida|life|custo|sustain|leech|regeneracao",
         "Calcule custo por segundo frente à recuperação e ao recurso disponível. Verifique se o uso inicial cabe.",
         focus="mana|life|energy shield|leech|cost|costs|regeneration|recovery"),
    Role("charges", "Charges", "charge|carga|cargas|frenzy|endurance|combo|rage",
         "Compare carga gerada e gasta por ciclo, teto e manutenção contra alvo único.", focus="charge|charges|combo|rage"),
    Role("enemy", "Enemy", "enemies|inimigo|chefe|boss|debuff|curse|maldicao|exposure|exposicao",
         "Separe mapa e chefe. Confira alcance, resistência, maldições e efeitos dependentes de abate.",
         focus="enemy|enemies|boss|curse|cursed|exposure|mark|kill"),
    Role("orchestrator", "Orquestrador", "", "Escolha o menor time útil e indique o motivo de cada ativação."),
    Role("connector", "Conector", "", "Ligue produtor e consumidor por recurso, citando as duas linhas. Procure o elo ausente.", legacy="conector"),
    Role("engineer", "Engenheiro", "", "Monte uma combinação e um controle. Liste as premissas e o que falta para medir.", legacy="engenheiro"),
    Role("skeptic", "Cético", "", "Tente derrubar a proposta por incompatibilidade, limite, custo, alvo ou falta de prova.", legacy="cetico"),
    Role("pob", "Validador PoB", "", "Compare controle e variante em motor isolado. Preserve métricas ausentes como pendências."),
)
SPECIALISTS = {r.id: r for r in ROLES[:30]}
TEAM = {r.id: r for r in ROLES}
