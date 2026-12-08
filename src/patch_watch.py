"""Vigia das patch notes do PoE 2: detecta o tópico novo no fórum oficial, baixa o texto e dispara a análise.

Fontes: o site novo https://pathofexile2.com/community (JSON em `internal-api/community/posts`; desde a 1.0 as notas
saem lá: post 683 = "Content Update 1.0.0", 2026-12-08), o fórum "Early Access Patch Notes"
(https://www.pathofexile.com/forum/view-forum/2212) e, só para avisar, "Early Access Announcements" (view-forum/2211).
Não há RSS; uma requisição por fonte a cada verificação. Ids do site levam o prefixo `c` (c683).

O que acontece a cada `verificar`:
1. Lê os dois fóruns e compara com os tópicos já vistos em `data/patch/vigia.json`. Na primeira execução só
   registra o que já existe (nada dispara).
2. Tópico novo: aviso no Windows (toast) e linha em `data/patch/vigia.log`.
3. Tópico novo do fórum de patch notes cujo título bate com o alvo (`alvo` em vigia.json; padrão: qualquer "Patch
   Notes" que não seja hotfix nem versão 0.x), ou post da equipe no site com `type` patch_notes que não seja hotfix
   nem 0.x (`ALVO_SITE`): baixa (posts da GGG, páginas 1–3, só `tr.staff`/`tr.newsPost`; ou o JSON do site), grava
   `data/patch/notas/<id>-<slug>.html|.json` e `.md`, avisa e roda a análise.
4. Análise = `claude -p` nesta pasta com o prompt de `private/prompts/analise-patch-notes.md` mais o caminho das
   notas; a saída vai para `data/patch/analise/<id>-<hora>.log` e os documentos que a análise escreve ficam em
   `private/docs/` (o prompt diz quais). Uma só análise por tópico (`analises` em vigia.json).

Comandos (`python -m src.patch_watch ...`, ou `VIGIA_PATCH_NOTES.bat ...`):
  verificar [--sem-analise] [--simular ID]   uma verificação (o que a tarefa agendada roda)
  vigiar [--minutos 15]                      laço na janela aberta (alternativa ao agendamento)
  agendar [--minutos 15] / desagendar        tarefa do Agendador do Windows (pythonw, sem janela)
  status                                     estado do vigia e da tarefa agendada
  baixar ID                                  só baixa um tópico (para ler notas antigas; c683 = post do site)
  analisar ID                                roda ou repete a análise de um tópico baixado

Se o `claude -p` falhar por login expirado, o vigia avisa e repete a análise na verificação seguinte; basta abrir o
Claude Code uma vez (OPEN_CLAUDE_HERE.bat, `/login`).

`--simular ID` trata um tópico existente (ex.: 4016665, 0.5.5h) como se fosse o alvo recém-publicado: baixa e
roda a análise de verdade (com `--sem-analise`, só baixa). Serve para testar a cadeia antes de as notas saírem.
"""
from __future__ import annotations

import html as _html
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "patch"
STATE = DATA / "vigia.json"
LOG = DATA / "vigia.log"
NOTAS = DATA / "notas"
ANALISES = DATA / "analise"
PROMPT = ROOT / "private" / "prompts" / "analise-patch-notes.md"

FORUM_NOTAS = 2212
FORUM_AVISOS = 2211
FORUM_COMUNIDADE = "comunidade"  # site novo pathofexile2.com; desde a 1.0 as notas saem lá
FORUNS = {FORUM_COMUNIDADE: "pathofexile2.com (comunidade)", FORUM_NOTAS: "Early Access Patch Notes",
          FORUM_AVISOS: "Early Access Announcements"}
COMUNIDADE = "https://pathofexile2.com/internal-api/community/posts"
COMUNIDADE_TAGS = ("patch-notes", "announcement")  # `?tags[]=<tag>&sort=new` (lista geral vem da mais antiga)
COMUNIDADE_URL = "https://pathofexile2.com/community/post/{id}"
BASE = "https://www.pathofexile.com"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
# Qualquer tópico "Patch Notes" que não seja hotfix nem da versão 0.x: cobre "1.0.0 Patch Notes", "Path of Exile 2:
# 1.0 Patch Notes" e as notas de balanceamento seguintes (1.0.1 ...); cada tópico é analisado uma vez só.
ALVO_PADRAO = r"(?i)^(?!.*hotfix)(?!.*(?<![\d.])0\.\d)(?=.*(patch notes|content update))"  # 1.0.0 saiu como "Content Update 1.0.0"
ALVO_SITE = r"(?i)^(?!.*hotfix)(?!.*(?<![\d.])0\.\d)"  # no site o tipo do post já diz que é patch notes
TAREFA = "PoE2 Vigia Patch Notes"
TIMEOUT_ANALISE = 3 * 3600
REPETIR = {"sem_login", "sem_claude", "sem_prompt"}  # análises que a próxima verificação tenta de novo


# ----------------------------------------------------------------------------------------------------------- estado

def _agora() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _rel(p: Path) -> str:
    """Caminho relativo à pasta do projeto quando está dentro dela (nos testes, não está)."""
    try:
        return p.resolve().relative_to(ROOT).as_posix()
    except ValueError:
        return str(p)


def carregar_estado() -> dict:
    if STATE.exists():
        try:
            return json.loads(STATE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            pass
    return {"alvo": ALVO_PADRAO, "vistos": {}, "notas": {}, "analises": {}, "ultima_verificacao": None}


def salvar_estado(estado: dict) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    STATE.write_text(json.dumps(estado, ensure_ascii=False, indent=2), encoding="utf-8")


def registrar(msg: str) -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    linha = f"{_agora()}  {msg}"
    with LOG.open("a", encoding="utf-8") as f:
        f.write(linha + "\n")
    try:
        print(linha)
    except (OSError, ValueError):  # pythonw sem console
        pass


# ------------------------------------------------------------------------------------------------------------- rede

def baixar(url: str, tentativas: int = 3) -> str:
    erro: Exception | None = None
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "en"})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read().decode("utf-8", errors="replace")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            erro = e
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"não consegui ler {url}: {erro}")


def listar_forum(forum: int, pagina: str | None = None) -> list[dict]:
    """Tópicos da primeira página do fórum: [{id, titulo, url, data}]. `pagina` serve aos testes."""
    s = pagina if pagina is not None else baixar(f"{BASE}/forum/view-forum/{forum}")
    topicos = []
    for m in re.finditer(r'class="title">\s*<a href="/forum/view-thread/(\d+)">([^<]*)</a>(.*?)</tr>', s, re.S):
        tid, titulo, resto = m.group(1), _html.unescape(m.group(2)).strip(), m.group(3)
        data = re.search(r'class="post_date">([^<]*)<', resto)
        topicos.append({"id": tid, "titulo": titulo, "url": f"{BASE}/forum/view-thread/{tid}",
                        "data": data.group(1).strip(" ,\n") if data else None, "forum": forum})
    return topicos


def _div_balanceado(s: str, inicio: int) -> str:
    """Conteúdo do <div> que começa em `inicio`, contando os divs aninhados (spoilers, tabelas das notas)."""
    nivel = 0
    for m in re.finditer(r"<div\b[^>]*>|</div>", s[inicio:]):
        nivel += 1 if m.group(0).startswith("<div") else -1
        if nivel == 0:
            return s[s.index(">", inicio) + 1 : inicio + m.start()]
    return s[s.index(">", inicio) + 1 :]


def posts_da_ggg(thread_html: str) -> list[str]:
    """HTML dos posts da GGG (`tr.staff` ou `tr.newsPost`) de uma página do tópico."""
    posts = []
    # Posts curtos da GGG vêm como `tr.staff`; as notas grandes (0.5.5, 0.5.0) como `tr.newsPost` (formato de notícia).
    for m in re.finditer(r'<tr class="(?:staff|newsPost)">', thread_html):
        i = thread_html.find('<div class="content">', m.end())
        if i < 0:
            continue
        posts.append(_div_balanceado(thread_html, i))
    return posts


def baixar_topico(tid: str, max_paginas: int = 3) -> tuple[str, str, str]:
    """(html dos posts da GGG, texto em markdown simples, título). Páginas seguintes só enquanto houver post da GGG."""
    partes, titulo = [], ""
    for p in range(1, max_paginas + 1):
        s = baixar(f"{BASE}/forum/view-thread/{tid}/page/{p}")
        if p == 1:
            t = re.search(r"<title>([^<]*)</title>", s)
            titulo = _html.unescape(t.group(1)).replace(" - Forum - Path of Exile", "").strip() if t else tid
            titulo = re.sub(r"^Early Access (Patch Notes|Announcements) - ", "", titulo)
        posts = posts_da_ggg(s)
        if not posts:
            break
        partes.extend(posts)
    html_posts = "\n<hr>\n".join(partes)
    return html_posts, html_para_texto(html_posts), titulo


def html_para_texto(s: str) -> str:
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = re.sub(r"</(p|div|ul|ol|h\d|tr)>", "\n", s)
    s = re.sub(r"<h(\d)[^>]*>", lambda m: "\n" + "#" * int(m.group(1)) + " ", s)
    s = re.sub(r"<li[^>]*>", "- ", s)
    s = re.sub(r'<img[^>]*src="([^"]+)"[^>]*>', r"![imagem]()", s)
    s = re.sub(r"<style[^>]*>.*?</style>", "", s, flags=re.S)
    s = re.sub(r"</?(strong|b)>", "**", s)
    s = re.sub(r"</?(em|i)>", "_", s)
    s = re.sub(r"<hr\s*/?>", "\n---\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = _html.unescape(s)
    s = re.sub(r"[ \t]+\n", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip() + "\n"


def slug(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:60] or "topico"


# ------------------------------------------------------------------------------------------ site pathofexile2.com

def listar_comunidade(pagina: str | None = None) -> list[dict]:
    """Posts da equipe (`author.staff`) com as tags patch-notes e announcement, mais novos primeiro.
    `id` com prefixo c para não colidir com os ids do fórum."""
    paginas = [pagina] if pagina is not None else [baixar(f"{COMUNIDADE}?tags[]={t}&sort=new&limit=50") for t in COMUNIDADE_TAGS]
    dados = []
    for s in paginas:
        try:
            dados.extend(json.loads(s)["data"])
        except (ValueError, KeyError, TypeError) as e:
            raise RuntimeError(f"comunidade: JSON inesperado ({e})")
    out, ids = [], set()
    for p in dados:
        if not (p.get("author") or {}).get("staff") or p["id"] in ids:
            continue
        ids.add(p["id"])
        out.append({"id": f"c{p['id']}", "titulo": p.get("title") or str(p["id"]), "data": p.get("createTime"),
                    "url": COMUNIDADE_URL.format(id=p["id"]), "forum": FORUM_COMUNIDADE, "tipo": p.get("type"),
                    "tags": [t.get("id") for t in p.get("tags") or []]})
    return out


def doc_para_texto(no: dict) -> str:
    """Documento ProseMirror (o `content` do JSON do site) -> markdown simples."""
    t = no.get("type")
    filhos = no.get("content") or []
    if t == "text":
        s = no.get("text", "")
        marcas = [m.get("type") for m in no.get("marks") or []]
        if "bold" in marcas and s.strip():
            s = f"**{s}**"
        if "italic" in marcas and s.strip():
            s = f"_{s}_"
        for m in no.get("marks") or []:
            if m.get("type") == "link" and (m.get("attrs") or {}).get("href"):
                s = f"[{s}]({m['attrs']['href']})"
        return s
    if t == "hardBreak":
        return "\n"
    if t == "image":
        return f"![imagem]({(no.get('attrs') or {}).get('src', '')})\n\n"
    if t in ("bulletList", "orderedList"):
        itens = []
        for i, f in enumerate(filhos, 1):
            linhas = doc_para_texto(f).strip("\n").split("\n")
            marcador = f"{i}. " if t == "orderedList" else "- "
            itens.append(marcador + linhas[0] + "".join("\n  " + l for l in linhas[1:] if l.strip()))
        return "\n".join(itens) + "\n\n"
    dentro = "".join(doc_para_texto(f) for f in filhos)
    if t == "heading":
        return "\n" + "#" * int((no.get("attrs") or {}).get("level") or 2) + " " + dentro.strip().strip("*") + "\n\n"
    if t == "paragraph":
        return dentro + "\n\n"
    if t == "horizontalRule":
        return "\n---\n\n"
    return dentro


def baixar_post_comunidade(pid: str) -> tuple[str, str, str]:
    """(JSON bruto, markdown, título) de um post do site novo; `pid` com ou sem o prefixo c."""
    bruto = baixar(f"{COMUNIDADE}/{pid.lstrip('c')}")
    d = json.loads(bruto)["data"]
    c = d.get("content")
    texto = doc_para_texto(c) if isinstance(c, dict) else html_para_texto(str(c or ""))
    texto = re.sub(r"\n{3,}", "\n\n", texto).strip() + "\n"
    return bruto, texto, d.get("title") or pid


# ------------------------------------------------------------------------------------------------------------ aviso

def avisar(titulo: str, texto: str) -> None:
    """Toast do Windows via WinRT (PowerShell 5.1); se falhar, `msg`. Nunca derruba o vigia."""
    if os.name != "nt":
        return
    ps = r"""
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe'
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml(@"
<toast duration="long"><visual><binding template="ToastGeneric"><text>__T__</text><text>__B__</text></binding></visual><audio src="ms-winsoundevent:Notification.Looping.Alarm2"/></toast>
"@)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
"""
    esc = lambda x: _html.escape(x, quote=True).replace("$", "`$")  # noqa: E731
    ps = ps.replace("__T__", esc(titulo)).replace("__B__", esc(texto[:200]))
    try:
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps], timeout=30,
                       capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except (OSError, subprocess.SubprocessError):
        try:
            subprocess.run(["msg", "*", f"{titulo}: {texto[:150]}"], timeout=15, capture_output=True,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except (OSError, subprocess.SubprocessError):
            pass


# ---------------------------------------------------------------------------------------------------------- análise

def claude_exe() -> str | None:
    c = shutil.which("claude")
    if c:
        return c
    for p in (Path.home() / ".local" / "bin" / "claude.exe",
              Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / "claude.exe"):
        if p.exists():
            return str(p)
    return None


def rodar_analise(tid: str, titulo: str, caminho_md: Path, url: str) -> dict:
    """`claude -p` nesta pasta, com o prompt privado e o caminho das notas. Bloqueia até terminar."""
    ANALISES.mkdir(parents=True, exist_ok=True)
    log = ANALISES / f"{tid}-{datetime.now():%Y%m%d-%H%M}.log"
    exe = claude_exe()
    if not exe:
        registrar("análise não rodou: claude.exe não encontrado (winget install Anthropic.ClaudeCode)")
        return {"status": "sem_claude", "log": str(log)}
    if not PROMPT.exists():
        registrar(f"análise não rodou: falta o prompt {PROMPT}")
        return {"status": "sem_prompt", "log": str(log)}
    prompt = PROMPT.read_text(encoding="utf-8")
    prompt += (f"\n\n## Entrada desta rodada\n- Tópico: {titulo}\n- URL: {url}\n"
               f"- Notas baixadas em {_agora()}: `{_rel(caminho_md)}` (texto) e o original (`.html` ou `.json`) ao lado.\n"
               f"- Data de hoje: {datetime.now():%Y-%m-%d}\n")
    cmd = [exe, "-p", prompt, "--dangerously-skip-permissions", "--output-format", "text",
           "--add-dir", "C:/GameBrain"]
    registrar(f"análise iniciada: {titulo} -> {log.name}")
    # Rodando de dentro de uma sessão do Claude Code (app), as variáveis dela quebram o login da CLI filha.
    env = {k: v for k, v in os.environ.items() if not (k.startswith("CLAUDE") or k.startswith("ANTHROPIC") or k == "AI_AGENT")}
    inicio = time.time()
    with log.open("w", encoding="utf-8") as f:
        f.write(f"# análise de {titulo} ({url}) iniciada em {_agora()}\n\n")
        f.flush()
        try:
            r = subprocess.run(cmd, cwd=str(ROOT), stdout=f, stderr=subprocess.STDOUT, timeout=TIMEOUT_ANALISE, env=env,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            status = "ok" if r.returncode == 0 else f"erro {r.returncode}"
            if r.returncode != 0 and "authenticate" in log.read_text(encoding="utf-8", errors="replace").lower():
                status = "sem_login"
        except subprocess.TimeoutExpired:
            status = "timeout"
        except OSError as e:
            status = f"falha: {e}"
    dur = int(time.time() - inicio)
    registrar(f"análise terminou ({status}, {dur // 60} min): {log.name}")
    if status == "sem_login":
        avisar("PoE2: análise NÃO rodou (login do Claude Code expirado)",
               "Abra OPEN_CLAUDE_HERE.bat, faça /login e a próxima verificação repete a análise.")
    else:
        avisar("PoE2: análise das notas terminou", f"{titulo}: {status}. Veja private/docs/ e {log.name}")
    return {"status": status, "log": _rel(log), "minutos": dur // 60}


# -------------------------------------------------------------------------------------------------------- verificar

def guardar_notas(tid: str, titulo: str, url: str, estado: dict) -> Path:
    NOTAS.mkdir(parents=True, exist_ok=True)
    if tid.startswith("c"):
        bruto, texto, titulo_pagina = baixar_post_comunidade(tid)
        ext = ".json"
    else:
        bruto, texto, titulo_pagina = baixar_topico(tid)
        ext = ".html"
    titulo = titulo or titulo_pagina
    base = NOTAS / f"{tid}-{slug(titulo)}"
    base.with_suffix(ext).write_text(bruto, encoding="utf-8")
    cab = f"# {titulo}\n\nFonte: {url}\nBaixado em: {_agora()}\n\n"
    base.with_suffix(".md").write_text(cab + texto, encoding="utf-8")
    estado["notas"][tid] = {"titulo": titulo, "url": url, "arquivo": _rel(base.with_suffix(".md")),
                            "baixado_em": _agora(), "caracteres": len(texto)}
    registrar(f"notas gravadas: {base.with_suffix('.md').name} ({len(texto)} caracteres)")
    return base.with_suffix(".md")


def verificar(sem_analise: bool = False, simular: str | None = None, paginas: dict[int, str] | None = None) -> dict:
    estado = carregar_estado()
    alvo = re.compile(estado.get("alvo") or ALVO_PADRAO)
    alvo_site = re.compile(estado.get("alvo_site") or ALVO_SITE)
    primeira = not estado["vistos"]
    novos, disparos = [], []
    for forum in FORUNS:
        # fonte nova numa base já existente: só registra o que há (nada dispara), como na primeira verificação
        primeira_da_fonte = primeira or not any(v.get("forum") == forum for v in estado["vistos"].values())
        try:
            pagina = (paginas or {}).get(forum)
            topicos = listar_comunidade(pagina) if forum == FORUM_COMUNIDADE else listar_forum(forum, pagina)
        except RuntimeError as e:
            registrar(str(e))
            continue
        if not topicos:
            registrar(f"fórum {forum}: nenhum tópico lido (mudou o HTML?)")
            ultimo = estado.get("aviso_html")
            if not ultimo or (datetime.now() - datetime.strptime(ultimo, "%Y-%m-%d %H:%M:%S")).total_seconds() > 6 * 3600:
                avisar("PoE2 vigia: não consegui ler o fórum", f"{FORUNS[forum]}: 0 tópicos. O HTML mudou? Veja data/patch/vigia.log")
                estado["aviso_html"] = _agora()
            continue
        for t in topicos:
            if t["id"] in estado["vistos"]:
                continue
            estado["vistos"][t["id"]] = {"titulo": t["titulo"], "forum": forum, "data": t["data"], "visto_em": _agora(),
                                         **({"tipo": t["tipo"]} if t.get("tipo") else {})}
            if primeira_da_fonte:
                continue
            novos.append(t)
            registrar(f"tópico novo em {FORUNS[forum]}: {t['titulo']} ({t['url']})")
        if primeira_da_fonte and not primeira:
            registrar(f"fonte nova {FORUNS[forum]}: {sum(1 for v in estado['vistos'].values() if v.get('forum') == forum)} tópicos registrados")
    if simular:
        novos = [t for t in novos if t["id"] != simular]
        visto = estado["vistos"].get(simular, {})
        site = simular.startswith("c")
        novos.append({"id": simular, "titulo": visto.get("titulo") or f"simulação {simular}",
                      "url": COMUNIDADE_URL.format(id=simular[1:]) if site else f"{BASE}/forum/view-thread/{simular}",
                      "forum": FORUM_COMUNIDADE if site else FORUM_NOTAS, "data": None, "simulado": True})
    for t in novos:
        if t["forum"] == FORUM_COMUNIDADE:
            e_alvo = t.get("tipo") == "patch_notes" and bool(alvo_site.search(t["titulo"]))
        else:
            e_alvo = t["forum"] == FORUM_NOTAS and bool(alvo.search(t["titulo"]))
        e_alvo = e_alvo or t.get("simulado", False)
        if not e_alvo:
            avisar(f"PoE2: novo em {FORUNS[t['forum']]}", t["titulo"])
            continue
        if t["id"] in estado["analises"] and not t.get("simulado"):
            continue
        avisar("PoE2: PATCH NOTES publicadas", f"{t['titulo']}. Baixando e analisando...")
        try:
            md = guardar_notas(t["id"], t["titulo"], t["url"], estado)
        except RuntimeError as e:
            registrar(f"falha ao baixar {t['url']}: {e}")
            continue
        salvar_estado(estado)
        if sem_analise:
            estado["analises"][t["id"]] = {"status": "pulada (--sem-analise)", "em": _agora()}
        else:
            estado["analises"][t["id"]] = {"status": "rodando", "em": _agora()}
            salvar_estado(estado)
            res = rodar_analise(t["id"], t["titulo"], md, t["url"])
            estado["analises"][t["id"]] = {**res, "em": _agora()}
        disparos.append(t["titulo"])
    if not sem_analise:
        for tid, a in list(estado["analises"].items()):
            if a.get("status") in REPETIR and tid in estado["notas"]:
                n = estado["notas"][tid]
                registrar(f"repetindo a análise de {n['titulo']} (antes: {a['status']})")
                estado["analises"][tid] = {"status": "rodando", "em": _agora()}
                salvar_estado(estado)
                estado["analises"][tid] = {**rodar_analise(tid, n["titulo"], ROOT / n["arquivo"], n["url"]), "em": _agora()}
                disparos.append(n["titulo"])
    estado["ultima_verificacao"] = _agora()
    salvar_estado(estado)
    if primeira:
        registrar(f"primeira verificação: {len(estado['vistos'])} tópicos registrados, nada disparado")
    return {"novos": [t["titulo"] for t in novos], "disparos": disparos, "vistos": len(estado["vistos"])}


def vigiar(minutos: int = 15, sem_analise: bool = False) -> None:
    registrar(f"vigia em laço a cada {minutos} min (Ctrl+C para parar)")
    while True:
        try:
            verificar(sem_analise=sem_analise)
        except Exception as e:  # noqa: BLE001 - o laço não pode morrer por um erro de rede
            registrar(f"erro na verificação: {e!r}")
        time.sleep(minutos * 60)


# ---------------------------------------------------------------------------------------------------- agendamento

def _pythonw() -> str:
    exe = Path(sys.executable)
    cand = exe.with_name("pythonw.exe")
    return str(cand if cand.exists() else exe)


def agendar(minutos: int = 15) -> int:
    py = _pythonw()
    if "WindowsApps" in py:
        print("aviso: este python é o da Microsoft Store; prefira o python.org (py -3) para a tarefa agendada.")
    tr = f'"{py}" "{Path(__file__).resolve()}" verificar'
    cmd = ["schtasks", "/Create", "/F", "/SC", "MINUTE", "/MO", str(minutos), "/TN", TAREFA, "/TR", tr, "/RL", "LIMITED"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    print((r.stdout or r.stderr).strip())
    if r.returncode == 0:
        registrar(f"tarefa agendada: '{TAREFA}' a cada {minutos} min -> {tr}")
        print(f"Tarefa '{TAREFA}' criada: roda a cada {minutos} min enquanto o Windows estiver ligado e você logado.")
        print(f"Estado em {STATE.relative_to(ROOT)}; log em {LOG.relative_to(ROOT)}.")
    return r.returncode


def desagendar() -> int:
    r = subprocess.run(["schtasks", "/Delete", "/F", "/TN", TAREFA], capture_output=True, text=True)
    print((r.stdout or r.stderr).strip())
    if r.returncode == 0:
        registrar(f"tarefa removida: '{TAREFA}'")
    return r.returncode


def status() -> None:
    estado = carregar_estado()
    print(f"última verificação: {estado.get('ultima_verificacao')}")
    print(f"alvo (fórum): {estado.get('alvo') or ALVO_PADRAO}")
    print(f"alvo (site, posts patch_notes): {estado.get('alvo_site') or ALVO_SITE}")
    print(f"tópicos vistos: {len(estado['vistos'])}")
    for tid, n in estado["notas"].items():
        print(f"notas baixadas: {tid} {n['titulo']} -> {n['arquivo']} ({n['baixado_em']})")
    for tid, a in estado["analises"].items():
        print(f"análise {tid}: {a}")
    print(f"prompt da análise: {PROMPT} ({'ok' if PROMPT.exists() else 'FALTA'})")
    print(f"claude: {claude_exe() or 'não encontrado'}")
    if os.name == "nt":
        r = subprocess.run(["schtasks", "/Query", "/TN", TAREFA, "/FO", "LIST", "/V"], capture_output=True, text=True)
        if r.returncode == 0:
            campos = {k.strip(): v.strip() for k, _, v in (l.partition(":") for l in r.stdout.splitlines()) if _}
            print("tarefa agendada: " + ", ".join(f"{k}={campos[k]}" for k in
                  ("Status", "Next Run Time", "Last Run Time", "Last Result", "Schedule Type", "Repeat: Every") if k in campos))
        else:
            print("tarefa agendada: não existe (python -m src.patch_watch agendar)")


def main(argv: list[str] | None = None) -> int:
    import argparse
    ap = argparse.ArgumentParser(prog="python -m src.patch_watch", description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    v = sub.add_parser("verificar", help="uma verificação (o que a tarefa agendada roda)")
    v.add_argument("--sem-analise", action="store_true", help="baixa as notas mas não chama o claude")
    v.add_argument("--simular", metavar="ID", help="trata este tópico como se fosse o alvo recém-publicado")
    w = sub.add_parser("vigiar", help="laço na janela aberta")
    w.add_argument("--minutos", type=int, default=15)
    w.add_argument("--sem-analise", action="store_true")
    a = sub.add_parser("agendar", help="cria a tarefa do Agendador do Windows")
    a.add_argument("--minutos", type=int, default=15)
    sub.add_parser("desagendar", help="remove a tarefa agendada")
    sub.add_parser("status", help="estado do vigia e da tarefa")
    b = sub.add_parser("baixar", help="só baixa um tópico")
    b.add_argument("id")
    an = sub.add_parser("analisar", help="roda (ou repete) a análise de um tópico já baixado")
    an.add_argument("id")
    args = ap.parse_args(argv)
    os.chdir(ROOT)
    if args.cmd == "verificar":
        r = verificar(sem_analise=args.sem_analise, simular=args.simular)
        print(json.dumps(r, ensure_ascii=False))
        return 0
    if args.cmd == "vigiar":
        vigiar(args.minutos, args.sem_analise)
        return 0
    if args.cmd == "agendar":
        return agendar(args.minutos)
    if args.cmd == "desagendar":
        return desagendar()
    if args.cmd == "status":
        status()
        return 0
    if args.cmd == "analisar":
        estado = carregar_estado()
        n = estado["notas"].get(args.id)
        if not n:
            print(f"tópico {args.id} não baixado; use: baixar {args.id}")
            return 1
        estado["analises"][args.id] = {"status": "rodando", "em": _agora()}
        salvar_estado(estado)
        res = rodar_analise(args.id, n["titulo"], ROOT / n["arquivo"], n["url"])
        estado["analises"][args.id] = {**res, "em": _agora()}
        salvar_estado(estado)
        print(json.dumps(res, ensure_ascii=False))
        return 0
    if args.cmd == "baixar":
        estado = carregar_estado()
        url = COMUNIDADE_URL.format(id=args.id[1:]) if args.id.startswith("c") else f"{BASE}/forum/view-thread/{args.id}"
        md = guardar_notas(args.id, "", url, estado)
        salvar_estado(estado)
        print(md)
        return 0
    return 1


if __name__ == "__main__":
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    raise SystemExit(main())
