"""Busca local de curta duração. Somente as regras ficam salvas no perfil do Windows."""
import json
import re
import secrets
import time
from collections import deque
from datetime import datetime

from . import desktop
from .signals import DAY, norm

CAPACITY = 50000
COOLDOWN = 600
LIMIT = 24
GROUPS = {
    "all": {"chat", "tip", "team", "voice", "cc", "title", "clip"},
    "speech": {"voice", "cc"}, "chat": {"chat", "tip", "team"},
    "team": {"team"}, "titles": {"title", "clip"},
}
LINK = re.compile(r"https://(?:www\.twitch\.tv/videos/\d+\?t=\d+h\d+m\d+s|clips\.twitch\.tv/[\w-]{1,150})")
PRIVATE = re.compile(r"(?i)(?:https?://|www\.|@)\S+|\S+@\S+|\b[\w-]{28,}\b|\b\d{8,}\b")
# Termos equivalentes comuns. Cada alternativa da busca admite palavras em qualquer ordem.
ALIASES = [
    (r"(?:templo d[eo]|temple of|trials? of) (?:chaos|caos)|chaos trials?", "trial of chaos"),
    (r"soul cores?|nucleos? de alma", "soul core"),
    (r"cast speed|velocidade de conjuracao", "cast speed"),
    (r"attack speed|velocidade de ataque", "attack speed"),
    (r"critical (?:hit )?damage|dano critico", "crit damage"),
    (r"critical (?:hit )?chance|chance de critico", "crit chance"),
    (r"jewels?|joias?", "jewel"), (r"safiras?|sapphires?", "sapphire"),
    (r"esmeraldas?|emeralds?", "emerald"), (r"rubis?|rubies", "ruby"),
    (r"trial ?master", "trialmaster"), (r"ultimatums?", "ultimatum"),
    (r"divines?|divs?", "div"), (r"raridade", "rarity"), (r"chaos|caos", "chaos"),
]
PATTERNS = [(re.compile(r"\b(?:" + expr + r")\b"), word) for expr, word in ALIASES]


def tokens(text):
    line = " ".join(re.findall(r"[a-z0-9]+", norm(text)))
    for expr, word in PATTERNS:
        line = expr.sub(word, line)
    return frozenset(line.split())


def options(data, channels):
    query, channel, group = (data.get("query", ""), data.get("channel", ""), data.get("group", "all"))
    if (not all(isinstance(s, str) for s in (query, channel, group)) or group not in GROUPS
            or (channel and channel not in channels) or len(query) > 160 or PRIVATE.search(query)):
        raise ValueError("search")
    parts = [" ".join(s.split()) for s in query.split(",")]
    if len(parts) > 8 or any(not tokens(s) for s in parts):
        raise ValueError("search")
    return dict(query=", ".join(parts), channel=channel, group=group)


def terms(rule):
    return [(s, tokens(s)) for s in rule["query"].split(", ")]


def matches(rule, parts, row):
    if ((rule["channel"] and row["channel"] != rule["channel"])
            or row["source"] not in GROUPS[rule["group"]]):
        return ""
    return next((label for label, required in parts if required <= row["words"]), "")


def instant(value):
    try:
        return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())
    except (AttributeError, ValueError, OSError, OverflowError):
        return 0


class Mentions:
    """Acesso sob a trava do Radar. A pesquisa não faz chamadas à Twitch."""
    def __init__(self, directory):
        self.path = directory / "radar-search.dpapi"
        self.rules, self.compiled, self.cooldown = {}, {}, {}
        self.blocked = set()
        self.clear()
        self.error = False
        if self.path.is_file():
            try:
                data = json.loads(desktop.protect(self.path.read_bytes(), decrypt=True))
                if not isinstance(data, list) or len(data) > LIMIT:
                    raise ValueError()
                for item in data:
                    if (not re.fullmatch("[a-f0-9]{16}", item["id"]) or
                            not re.fullmatch("[a-z0-9_]{0,25}", item["channel"])):
                        raise ValueError()
                    opt = options(item, [item["channel"]])
                    self.rules[item["id"]] = dict(opt, id=item["id"], enabled=item["enabled"] is True)
                self.compiled = {k: terms(v) for k, v in self.rules.items()}
            except (KeyError, TypeError, ValueError, OSError):
                self.rules.clear()
                self.error = True

    def clear(self):
        self.rows = deque(maxlen=CAPACITY)
        self.clips, self.vods, self.context = {}, {}, {}
        self.since = int(time.time())
        self.sweep = 0

    def prune(self, now):
        while self.rows and self.rows[0]["at"] <= now - DAY:
            self.rows.popleft()
        if now - self.sweep >= 60:
            self.sweep = now
            self.clips = {k: v for k, v in self.clips.items() if v > now - DAY}
            self.vods = {k: v for k, v in self.vods.items() if v[2] > now - DAY}
            self.cooldown = {k: v for k, v in self.cooldown.items() if v > now - COOLDOWN}
            self.context = {k: v for k, v in self.context.items() if v["at"] > now - 20}

    def resume(self, channels):
        # Importação única de resumos durante a atualização do servidor local.
        path = self.path.with_name("radar-recent.dpapi")
        if not path.is_file():
            return
        try:
            alerts = json.loads(desktop.protect(path.read_bytes(), decrypt=True))
            path.unlink(missing_ok=True)
            self.backfill(dict(channel=a["channel"], source=a["source"], text=a["topic"],
                               at=int(a["at"]), replay=a.get("vod", ""), clip=a.get("clip", ""), summary=True)
                          for a in alerts[:80] if a["channel"] in channels)
        except (KeyError, TypeError, ValueError, OSError):
            self.error = True

    def update(self, action, data, channels, write):
        rules = self.rules.copy()
        if action == "watch":
            item = options(data, channels)
            key = next((k for k, r in rules.items() if r["channel"] == item["channel"]
                        and r["group"] == item["group"] and r["query"].casefold() == item["query"].casefold()), None)
            if key is None and len(rules) >= LIMIT:
                raise ValueError("watch-limit")
            key = key or secrets.token_hex(8)
            rules[key] = dict(item, id=key, enabled=True)
        else:
            key = data.get("id")
            if not isinstance(key, str) or key not in rules:
                raise ValueError("search")
            if action == "unwatch":
                del rules[key]
            elif action == "watch-toggle" and isinstance(data.get("enabled"), bool):
                rules[key] = dict(rules[key], enabled=data["enabled"])
            else:
                raise ValueError("search")
        encoded = desktop.protect(json.dumps(list(rules.values())).encode())
        write(self.path, encoded)
        self.rules, self.error = rules, False
        self.compiled = {k: terms(v) for k, v in rules.items()}

    def remove_chat(self, channel, user="", message=""):
        def keep(item):
            if item["channel"] != channel or item["source"] not in GROUPS["chat"]:
                return True
            if message:
                return item["message"] != hash(message)
            return bool(user) and item["actor"] != hash(user)
        self.rows = deque(filter(keep, self.rows), maxlen=CAPACITY)

    def remember(self, channel, source, text, stream="", *, author="", message="", clip="", at=None,
                 replay="", historical=False, summary=False):
        now = int(time.time())
        self.prune(now)
        at = now if at is None else at
        if not now - DAY < at <= now or source not in GROUPS["all"]:
            return
        # O hash do participante só existe neste processo e nunca é entregue à interface.
        actor = hash(author) if author else None
        if actor is not None:
            cmd = text.strip().lower()
            if cmd == "!radar off":
                self.blocked.add(actor)
                self.rows = deque((x for x in self.rows if x["actor"] != actor), maxlen=CAPACITY)
                return
            if cmd == "!radar on":
                self.blocked.discard(actor)
                return
            if actor in self.blocked:
                return
        if clip:
            if not LINK.fullmatch(clip) or clip in self.clips:
                return
            self.clips[clip] = at
        line = " ".join(PRIVATE.sub("…", text).split())[:540]
        words = tokens(line)
        if not words:
            return
        row = dict(channel=channel, source=source, text=line, at=at, words=words, actor=actor,
                   stream=stream, link=clip or (replay if LINK.fullmatch(replay) else ""), summary=summary,
                   message=hash(message) if message else None)
        if source in GROUPS["speech"] and not historical:
            key = (channel, stream, source)
            prev = self.context.get(key)
            if prev and 0 <= at - prev["at"] <= 16 and prev["text"] != line:
                row["before"], row["before_at"] = prev["text"], prev["at"]
                prev["after"] = line
            self.context[key] = row
        self.rows.append(row)
        if historical:
            return
        hits = []
        for key, rule in self.rules.items():
            if not rule["enabled"]:
                continue
            part = matches(rule, self.compiled[key], row)
            # Uma mensagem no chat não deve silenciar uma confirmação posterior pela voz.
            bucket = (key, channel, "speech" if source in GROUPS["speech"] else source)
            if part and now - self.cooldown.get(bucket, -COOLDOWN) >= COOLDOWN:
                self.cooldown[bucket] = now
                hits.append((key, part))
        if hits:
            return dict(at=now, channel=channel, source="tip" if source == "chat" else source,
                        kind="search", detail="", url="", clip=clip, watches=[k for k, _ in hits],
                        topic=" · ".join(dict.fromkeys(p for _, p in hits))[:160])

    def backfill(self, items):
        # O lote só contém resumos locais e/ou títulos de clipes, sem disparar regras.
        for item in items:
            self.remember(**item, historical=True)
        self.rows = deque(sorted(self.rows, key=lambda x: x["at"]), maxlen=CAPACITY)

    def archive(self, channel, stream, video, started):
        if started and stream and video.isdigit():
            self.vods[(channel, stream)] = (video, started, int(time.time()))

    def result(self, row, floor):
        out = {k: row[k] for k in ("channel", "source", "text", "at", "link", "summary")}
        if "before_at" in row and row["before_at"] >= floor:
            out["before"] = row["before"]
        if "after" in row:
            out["after"] = row["after"]
        vod = self.vods.get((row["channel"], row["stream"]))
        if not out["link"] and vod and row["at"] >= vod[1]:
            h, rem = divmod(max(0, row["at"] - vod[1] - 60), 3600)
            m, s = divmod(rem, 60)
            out["link"] = f"https://www.twitch.tv/videos/{vod[0]}?t={h}h{m}m{s}s"
        return out

    def find(self, data, channels):
        rule = options(data, channels)
        parts = terms(rule)
        hours = data.get("hours", 24)
        if hours not in (1, 6, 24):
            raise ValueError("search")
        now = int(time.time())
        self.prune(now)
        rows, count = [], 0
        for row in reversed(self.rows):
            if row["at"] < now - hours * 3600:
                break
            if row["channel"] in channels and matches(rule, parts, row):
                count += 1
                if len(rows) < 50:
                    rows.append(self.result(row, now - hours * 3600))
        return dict(results=rows, total=count, since=self.since, indexed=len(self.rows))
