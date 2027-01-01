"""Envio opcional ao ntfy.sh. O tópico fica no perfil do Windows, fora dos dados da Twitch."""
import http.client
import json
import os
import re
import secrets
import threading
import time

from . import desktop
from .signals import MAX_CHANNELS

TYPES = {"jewel", "seeking", "bought", "build", "strategy", "search"}
SOURCES = {"tip": "Pista do chat", "chat": "Duas pessoas no chat", "team": "Canal ou moderação",
           "title": "Título da live", "clip": "Título do clipe", "cc": "Legenda", "voice": "Voz · IA"}
LABELS = {"seeking": "Procura", "bought": "Compra relatada", "build": "Possível build",
          "strategy": "Possível estratégia", "search": "Busca ativa"}
TOPIC = re.compile(r"poe2-[a-f0-9]{32}")
CHANNEL = re.compile(r"[a-z0-9_]{1,25}")
REPLAY = re.compile(r"https://(?:www\.twitch\.tv/videos/\d+\?t=\d+h\d+m\d+s|clips\.twitch\.tv/[\w-]{1,150})")


def checked(exclude):
    if (not isinstance(exclude, list) or len(exclude) > len(TYPES) + len(SOURCES) + MAX_CHANNELS or
            not all(isinstance(x, str) and (x in TYPES or x in SOURCES or
                    (x.startswith("@") and CHANNEL.fullmatch(x[1:]))) for x in exclude)):
        raise ValueError("filters")
    return sorted(set(exclude))


def notification(alert):
    if alert is None:
        return {"title": "Hideout · Teste", "message": "Seu iPhone está conectado ao Radar de PoE 2. Este é um teste."}
    # Projeção explícita. Não enviar a fala, o título bruto, o autor, o PoB ou os dados da conta.
    name = alert["channel"]
    kind = alert.get("intent", alert["kind"])
    label = LABELS[kind] + (" · Joia" if alert.get("jewel") else "")
    target = alert.get("vod") or alert.get("clip") or ""
    if not REPLAY.fullmatch(target):
        target = "https://www.twitch.tv/" + name
    return {"title": f"Hideout · {name} · {label}",
            "message": SOURCES[alert["source"]] + " · " + alert["topic"][:450], "click": target}


def publish(topic, payload):
    # O tópico é enviado no corpo, nunca na URL. Não seguir redirecionamentos.
    conn = http.client.HTTPSConnection("ntfy.sh", timeout=7)
    try:
        data = json.dumps(dict(payload, topic=topic), ensure_ascii=False).encode()
        conn.request("POST", "/", body=data, headers={"Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status == 429:
            wait = response.getheader("Retry-After", "")
            return "limit", max(60, int(wait) if wait.isdigit() else 900)
        if response.status != 200:
            return ("network", 0) if response.status >= 500 else ("failed", 0)
        answer = json.loads(response.read(16384))
        if (isinstance(answer, dict) and answer.get("event") == "message" and
                answer.get("topic") == topic and answer.get("id")):
            return "sent", 0
        return "failed", 0
    except (OSError, ValueError, http.client.HTTPException):
        return "network", 0
    finally:
        conn.close()


class Phone:
    def __init__(self, directory):
        self.path = directory / "radar-phone.dpapi"
        self.topic = ""
        self.enabled = False
        self.exclude = []
        self.result = ""
        self.at = self.retry = 0
        self.sending = threading.Lock()
        try:
            if os.name == "nt" and self.path.is_file():
                data = json.loads(desktop.protect(self.path.read_bytes(), decrypt=True))
                if not TOPIC.fullmatch(data["topic"]):
                    raise ValueError("topic")
                self.exclude = checked(data["exclude"])
                self.topic = data["topic"]
                self.enabled = data["enabled"] is True
        except (OSError, TypeError, KeyError, ValueError):
            self.result = "storage"

    def view(self):
        return dict(configured=bool(self.topic), enabled=self.enabled, exclude=self.exclude.copy(),
                    result=self.result, at=self.at, retry=self.retry, available=os.name == "nt")

    def save(self, enable, exclude, write, *, create=False):
        if not isinstance(enable, bool) or (not self.topic and not create):
            raise ValueError("phone")
        filters = checked(exclude)
        topic = "poe2-" + secrets.token_hex(16) if create else self.topic
        raw = json.dumps(dict(topic=topic, enabled=enable, exclude=filters)).encode()
        if os.name != "nt":
            raise OSError("Windows")
        write(self.path, desktop.protect(raw))
        self.topic, self.enabled, self.exclude = topic, enable, filters
        if create:
            self.result, self.at = "", 0

    def accepts(self, alert):
        kind = "jewel" if alert.get("jewel") else alert.get("intent", alert["kind"])
        return bool(self.topic and self.enabled and CHANNEL.fullmatch(alert["channel"]) and
                    kind in TYPES and alert["source"] in SOURCES and
                    not {kind, alert["source"], "@" + alert["channel"]}.intersection(self.exclude))

    def send(self, owner, topic, run=None, alert=None):
        # Chamado numa thread, sem prender a fila de chat nem a trava do Radar durante a rede.
        with self.sending:
            with owner.lock:
                if owner.phone is not self or not topic or topic != self.topic:
                    return "skip"
                if alert is not None and (owner.active is not run or not self.accepts(alert)):
                    return "skip"
                if alert and alert["kind"] == "search" and not any(
                        owner.search.rules.get(key, {}).get("enabled") for key in alert["watches"]):
                    return "skip"
                if time.time() < self.retry:
                    return "limit"
                payload = notification(alert)
            result, wait = publish(topic, payload)
            with owner.lock:
                if self.topic == topic:
                    self.result, self.at = result, int(time.time())
                    self.retry = self.at + wait if wait else 0
            return result
