"""Triagem local PT/EN. Nenhum histórico de chat, perfil de espectador ou acesso a links."""
import json
import re
import time
import unicodedata
from collections import OrderedDict
from pathlib import Path

from .market import catalog, purchase

DEFAULTS = ["empyriangaming", "xthefarmerx", "guythatdies", "ds_lily", "josiahyeeet",
            "beltonpoe", "fubgun", "spicysushi_poe", "captainlance9", "jungroan",
            "goratha", "palsteron", "ghazzytv", "zizaran", "crouching_tuna",
            "carn_", "malakatv", "deadrabb1t"]
MAX_CHANNELS = len(DEFAULTS)
GAME = "1702520304"  # Path of Exile 2
DAY = 86400
LINK = re.compile(r"(?<![\w./@-])(?:https?://)?(?:www\.)?"
                  r"(pobb\.in/[A-Za-z0-9_-]{4,80}|maxroll\.gg/poe2/(?:planner|build-guides)/[\w-]{3,120}"
                  r"|mobalytics\.gg/poe-2/(?:profile/[\w-]+/)?builds/[\w-]{3,120}"
                  r"|poe\.ninja/poe2/pob/[\w-]{3,80})(?:[?#][^\s]*)?(?=$|[\s)\],!])", re.I)
NEW = re.compile(r"\b(new|fresh|secret|discovered|discovery|just found|breakthrough|testing|tech|breaks?|"
                 r"broken|busted|interaction|combo|synergy|unlimited|infinite|updated?|swapped|reroll|"
                 r"nov[ao]s?|inedit[oa]|testando|descobri\w*|quebrad[oa]|interacao|sinergia|infinito|atualizad[oa])\b")
BUILD = re.compile(r"\b(builds?|pob|gemas?|gems?|setup|skills?|supports?|suportes?|keystone|ascendancy|"
                   r"lich|titan|deadeye|invoker|infernalist|blood mage|ritualist|gemling|oracle|shaman|"
                   r"wolfpack|werewolf|totems?|minions?|stacker|autobomber|cast on \w+)\b")
RATE = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:d|div|divines?)\s*(?:/|per |por )\s*h(?:our|ora)?s?\b")
STRAT = re.compile(r"\b(strat(?:egy|egies|s)?|estrategia|metodo|farm\w*|rotas?|routes?|craft\w*|juic\w*|"
                   r"leveling|speedrun|boss rush|atlas|flip\w*|div(?:ines?)?\s*(?:/|per |por )\s*h(?:our|ora)?s?)\b")
MECH = re.compile(r"\b(breach|ritual|delirium|expedition|expedicao|abyss|abismo|temple|templo|"
                  r"simulacrum|sanctum|sekhemas|chaos trial|logbooks?|tablets?|waystones?|essences?|"
                  r"omens?|currency exchange|boss rush|atlas|recombination|fractur\w*|corrupt\w*)\b")
IGNORE = re.compile(r"\b(not (?:a )?new|isn.t new|old build|nao e nov[oa]|new player|giveaway|drops enabled only)\b")
WORDS = re.compile(r"[a-z0-9]+")
SKILLS = Path(__file__).resolve().parents[2] / "data/index/skills.json"


def channels(raw):
    if not isinstance(raw, list) or not 1 <= len(raw) <= MAX_CHANNELS:
        raise ValueError("channels")
    result = []
    for item in raw:
        if not isinstance(item, str):
            raise ValueError("channels")
        login = re.sub(r"^(?:https?://)?(?:www\.)?twitch\.tv/|^@", "", item.strip().lower()).rstrip("/")
        if not re.fullmatch(r"[a-z0-9_]{1,25}", login) or login in result:
            raise ValueError("channels")
        result.append(login)
    return result


def norm(text):
    return unicodedata.normalize("NFKD", text.casefold()).encode("ascii", "ignore").decode()


def gem_index():
    try:
        gems = json.loads(SKILLS.read_text(encoding="utf-8"))["gems"]
    except (OSError, ValueError, KeyError):
        gems = []
    names = [g["n"] for g in gems if g.get("n") and not g.get("s")]
    names.extend(["Spark", "Contagion", "Essence Drain", "Falling Thunder", "Lightning Arrow", "Arc"])
    return {" ".join(WORDS.findall(norm(n))): n for n in names if len(n) >= 3}


def matches(text, gems):
    words = WORDS.findall(text)
    found = []
    i = 0
    while i < len(words) and len(found) < 3:
        for n in range(min(5, len(words) - i), 0, -1):
            name = gems.get(" ".join(words[i:i+n]))
            if name:
                if name not in found:
                    found.append(name)
                i += n
                break
        else:
            i += 1
    return found


class Detector:
    def __init__(self):
        self.gems = gem_index()
        self.gear = catalog(lambda n: ' '.join(WORDS.findall(norm(n))))
        self.pending = OrderedDict()
        self.seen = OrderedDict()
        self.previous_link = {}

    def feed(self, channel, source, text, *, author="", trusted=False, clip="", now=None):
        now = time.time() if now is None else now
        chat = source == "chat"
        raw = text[:550].strip()
        line = norm(raw)
        if not raw or (chat and raw.startswith("!")):
            return
        trade = purchase(line, self.gear, matches, self.gems, MECH, STRAT, BUILD)
        if trade:
            topic = " · ".join(filter(None, [trade["item"], ", ".join(trade["mods"]),
                                             trade["price"], trade["context"]]))
            key = ("market", channel, trade["intent"], trade["item"], tuple(sorted(trade["mods"])), trade["context"])
            if chat and not trusted and trade["mods"]:
                source = "tip"
            elif chat and not trusted and not self.confirmed(channel, key, author, now):
                return
            # Uma pista isolada não suprime uma confirmação posterior da equipe ou das legendas.
            if chat and not trusted:
                key += ("audience",)
            if not self.fresh(key, now):
                return
            return dict(at=int(now), channel=channel, kind="market", source="team" if chat and trusted else source,
                        topic=topic, detail="" if chat or source in ("cc", "voice") else raw[:180], url="", clip=clip, **trade)
        if IGNORE.search(line) or (chat and "?" in LINK.sub("", raw)):
            return
        link = LINK.search(raw)
        new = NEW.search(line) or RATE.search(line)
        if not new and not link:
            return
        url = "https://" + link[1] if link else ""
        if chat and not trusted and not new:
            return
        previous = self.previous_link.get(channel)
        if url and (not chat or trusted):
            self.previous_link[channel] = (url, now)
            # A resposta habitual a !pob estabelece a referência. Só a troca é sinal.
            if not new and (not previous or previous[0] == url or now - previous[1] >= DAY):
                return
        clean = norm(LINK.sub("", raw))
        strat = STRAT.search(clean)
        mechanics = list(dict.fromkeys(MECH.findall(clean)))[:3]
        gems = matches(clean, self.gems)
        build = BUILD.search(clean)
        if not (strat or build or gems or url or mechanics or RATE.search(clean)):
            return
        kind = "strategy" if (strat or mechanics or RATE.search(clean)) and not url else "build"
        subjects = (mechanics + ([strat[0]] if strat and strat[0] not in mechanics and not RATE.search(clean) else [])
                    if kind == "strategy" else gems or ([build[0]] if build else []))
        # Só termos reconhecidos entram no resumo do chat. Nomes e falas são descartados.
        topic = " + ".join(subjects) or ("Farm" if kind == "strategy" else "PoB")
        # "nova estratégia de Breach" e "new Breach farm" tratam da mesma mecânica.
        core = " + ".join(sorted(mechanics)) if kind == "strategy" and mechanics else topic.lower()
        key = (kind, url or core)
        rate = RATE.search(clean)
        if rate and kind == "strategy" and rate[0] not in topic:
            topic += " · " + rate[0]
        if not url and not gems and not mechanics:
            # Mesma palavra genérica pode indicar builds diferentes.
            key += (hash(" ".join(WORDS.findall(NEW.sub("", clean)))[:90]),)
        if chat and not trusted:
            # Dois espectadores distintos no mesmo canal, em até dois minutos.
            if not author or not (gems or mechanics or url):
                return
            if not self.confirmed(channel, key, author, now):
                return
        if not self.fresh(key, now):
            return
        return dict(at=int(now), channel=channel, kind=kind, source="team" if chat and trusted else source,
                    topic=topic[:100], detail="" if chat or source in ("cc", "voice") else raw[:180], url=url, clip=clip)

    def confirmed(self, channel, key, author, now):
        if not author:
            return False
        vote = (channel, key)
        while self.pending and (now - next(iter(self.pending.values()))[0] > 120 or len(self.pending) >= 512):
            self.pending.popitem(last=False)
        first = self.pending.setdefault(vote, (now, hash(author)))
        if first[1] == hash(author):
            return False
        del self.pending[vote]
        return True

    def fresh(self, key, now):
        while self.seen and (now - next(iter(self.seen.values())) >= DAY or len(self.seen) >= 1024):
            self.seen.popitem(last=False)
        if key in self.seen:
            return False
        self.seen[key] = now
        return True
