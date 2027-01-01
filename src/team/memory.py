"""Memória local. Uma transação por rodada, escopo por versão e por build."""
from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from contextlib import closing

from src import storage
from .roles import norm


def digest(value):
    text = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def version(catalog):
    from src.lab.data import pob_data_dir
    from src import pob_layer
    try:
        manifest = pob_data_dir().parent.parent / "manifest.xml"
        match = re.search(r'<Version number="([^"]+)"', manifest.read_text(encoding="utf-8"))
        pob = match[1] if match else "?"
    except OSError:
        pob = "?"
    notes = storage.DATA / "patch" / "notas"
    files = [p for p in sorted(notes.glob("*.md")) if ".anterior-" not in p.name]
    files.append(pob_layer.LAYER_DIR / "manifest.json")
    stamp = [(p.name, p.stat().st_mtime_ns) for p in files if p.is_file()]
    repoe = catalog.meta.get("import", {}).get("repoe_version") or "?"
    return f"RePoE {repoe} · PoB {pob} · {digest([catalog.meta, stamp, 'team-v1'])}"


class Memory:
    def __init__(self, path=None):
        self.path = path or storage.DATA / "team" / "memory.sqlite3"

    def connect(self):
        self.path.parent.mkdir(exist_ok=True, parents=True)
        db = sqlite3.connect(self.path, timeout=15)
        db.execute("""CREATE TABLE IF NOT EXISTS findings(
            id INTEGER PRIMARY KEY, fingerprint TEXT UNIQUE, version TEXT, scope TEXT,
            topic TEXT, agent TEXT, status TEXT, payload TEXT, created TEXT)""")
        db.execute("CREATE INDEX IF NOT EXISTS by_scope ON findings(version,scope,id)")
        return db

    def save(self, version, scope, topic, rows):
        with closing(self.connect()) as db, db:
            for agent, status, payload in rows:
                key = digest([version, scope, norm(topic), agent, status, payload])
                db.execute("""INSERT OR IGNORE INTO findings
                    (fingerprint,version,scope,topic,agent,status,payload,created)
                    VALUES (?,?,?,?,?,?,?,?)""",
                           (key, version, scope, topic, agent, status,
                            json.dumps(payload, ensure_ascii=False, allow_nan=False), storage.now()))
            return db.total_changes

    def recall(self, version, scope, terms, history=False, limit=10):
        if not self.path.exists():
            return []
        sql = "SELECT version,scope,topic,agent,status,payload,created FROM findings"
        args = []
        if not history:
            sql += " WHERE version=? AND scope IN ('',?)"
            args = [version, scope]
        out = []
        with closing(self.connect()) as db:
            order = "id DESC" if history else "(status='medido no PoB') DESC, id DESC"
            for ver, key, topic, agent, status, raw, created in db.execute(sql + " ORDER BY " + order, args):
                if terms and terms.isdisjoint(norm(topic + " " + raw).split()):
                    continue
                out.append(dict(versao=ver, build=key, objetivo=topic, agente=agent, estado=status,
                                dados=json.loads(raw), data=created, revalidar=ver != version,
                                outra_build=bool(key and key != scope)))
                if len(out) >= limit:
                    break
        return out
