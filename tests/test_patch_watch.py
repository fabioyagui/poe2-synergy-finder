"""Vigia das patch notes: leitura do fórum, posts da GGG, texto e regra do alvo (sem rede)."""
import json
import re

from src import patch_watch as pw

FORUM = """
<tr><td class="thread"><div class="thread_title"><div class="title">
<a href="/forum/view-thread/4016665">0.5.5h Patch Notes</a></div></div></td>
<td class="last_post">on <span class="post_date">Nov 18, 2026, 8:23:33 AM</span></td></tr>
<tr><td class="thread"><div class="thread_title"><div class="title">
<a href="/forum/view-thread/4020000">1.0.0 Patch Notes</a></div></div></td>
<td class="last_post">on <span class="post_date">Dec 9, 2026, 9:00:00 AM</span></td></tr>
"""

THREAD = """
<table class="forumTable forumPostListTable">
<tr class="staff"><td class="content-container"><div class="contentStart"></div>
<div class="content"><h3>1.0.0 Patch Notes</h3><br><ul><li>Fixed Cinder Spider&#039;s leap</li><li><strong>Knight</strong> added</li></ul></div>
<div class="signature"></div></td></tr>
<tr><td class="content-container"><div class="contentStart"></div><div class="content">ok</div><div class="signature"></div></td></tr>
</table>
"""


def test_listar_forum_le_titulo_id_e_data():
    t = pw.listar_forum(pw.FORUM_NOTAS, pagina=FORUM)
    assert [x["id"] for x in t] == ["4016665", "4020000"]
    assert t[1]["titulo"] == "1.0.0 Patch Notes"
    assert t[0]["data"].startswith("Nov 18, 2026")
    assert t[1]["url"].endswith("/view-thread/4020000")


def test_posts_da_ggg_ignora_respostas():
    posts = pw.posts_da_ggg(THREAD)
    assert len(posts) == 1 and "Knight" in posts[0]
    texto = pw.html_para_texto(posts[0])
    assert "### 1.0.0 Patch Notes" in texto
    assert "- Fixed Cinder Spider's leap" in texto
    assert "- **Knight** added" in texto


NEWS = """
<table><tr class="newsPost"><td colspan="2"><div class="content"><div id="top" class="lbox-container"><div class="lbox">
<div class="box-content"><h2>Content Update 1.0.0</h2><style type="text/css">.x{}</style><ul><li>A</li></ul></div></div></div>
<div id="s" class="lbox-container"><div class="lbox"><div class="box-content"><h3>Skills</h3><ul><li>B <strong>more</strong></li></ul></div></div></div></div></td></tr>
<tr class="newsPost newsPostInfo"><td><div class="posted-by">Stacey_GGG</div></td></tr>
<tr><td class="content-container"><div class="content">nice!</div><div class="signature"></div></td></tr></table>
"""


def test_posts_da_ggg_formato_noticia_com_divs_aninhados():
    posts = pw.posts_da_ggg(NEWS)
    assert len(posts) == 1
    texto = pw.html_para_texto(posts[0])
    assert "## Content Update 1.0.0" in texto and "### Skills" in texto
    assert "- A" in texto and "- B **more**" in texto
    assert ".x{}" not in texto and "nice!" not in texto


SITE = json.dumps({"data": [
    {"id": 683, "type": "patch_notes", "title": "Content Update 1.0.0 — Path of Exile 2: Full Release",
     "createTime": "2026-12-08T01:14:23+00:00", "author": {"name": "Stacey_GGG#0000", "staff": True},
     "tags": [{"id": "patch-notes", "title": "Patch Notes"}]},
    {"id": 9, "type": "text", "title": "V1.0 Patch Notes", "createTime": "2026-12-06T23:08:46+00:00",
     "author": {"name": "HeXeeeRaven#5201", "staff": False}, "tags": []},
]})
SITE_VAZIO = json.dumps({"data": [
    {"id": 93, "type": "announcement", "title": "Path of Exile 2: 1.0 Full Release FAQ", "createTime": "2026-12-06T20:00:00+00:00",
     "author": {"name": "Stacey_GGG#0000", "staff": True}, "tags": [{"id": "announcement"}]}]})
DOC = {"type": "doc", "content": [
    {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Ascendancy Changes", "marks": [{"type": "bold"}]}]},
    {"type": "paragraph", "content": [{"type": "text", "text": "Intro "}, {"type": "text", "text": "forte", "marks": [{"type": "bold"}]}]},
    {"type": "bulletList", "content": [
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Spirit Walker"}]},
                                         {"type": "bulletList", "content": [{"type": "listItem", "content": [
                                             {"type": "paragraph", "content": [{"type": "text", "text": "Twister now deals 20% more"}]}]}]}]},
        {"type": "listItem", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Knight"}]}]}]},
    {"type": "image", "attrs": {"src": "https://x/y.png"}},
]}


def test_listar_comunidade_so_posts_da_equipe():
    t = pw.listar_comunidade(pagina=SITE)
    assert [x["id"] for x in t] == ["c683"]
    assert t[0]["tipo"] == "patch_notes" and t[0]["url"].endswith("/community/post/683")
    assert re.compile(pw.ALVO_SITE).search(t[0]["titulo"])
    assert not re.compile(pw.ALVO_SITE).search("1.0.0 Hotfix 1") and not re.compile(pw.ALVO_SITE).search("0.5.5h Patch Notes")


def test_doc_para_texto():
    texto = pw.doc_para_texto(DOC)
    assert "## Ascendancy Changes" in texto
    assert "Intro **forte**" in texto
    assert "- Spirit Walker\n  - Twister now deals 20% more\n- Knight" in texto
    assert "![imagem](https://x/y.png)" in texto


def test_post_do_site_dispara_e_forum_novo_so_registra(tmp_path, monkeypatch):
    monkeypatch.setattr(pw, "DATA", tmp_path)
    monkeypatch.setattr(pw, "STATE", tmp_path / "vigia.json")
    monkeypatch.setattr(pw, "LOG", tmp_path / "vigia.log")
    monkeypatch.setattr(pw, "NOTAS", tmp_path / "notas")
    avisos = []
    monkeypatch.setattr(pw, "avisar", lambda t, b: avisos.append(t))
    monkeypatch.setattr(pw, "baixar_post_comunidade", lambda pid: ("{}", "## x\n", "Content Update 1.0.0"))
    # base só com o fórum (site fora do ar nessa passada): a fonte nova entra depois registrando, sem disparar
    pw.verificar(paginas={pw.FORUM_NOTAS: FORUM, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: ""})
    r = pw.verificar(sem_analise=True, paginas={pw.FORUM_NOTAS: FORUM, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: SITE_VAZIO})
    assert r["novos"] == [] and r["disparos"] == []
    # post de patch notes da equipe no site: dispara
    r = pw.verificar(sem_analise=True, paginas={pw.FORUM_NOTAS: FORUM, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: SITE})
    assert r["disparos"] == ["Content Update 1.0.0 — Path of Exile 2: Full Release"]
    assert any("PATCH NOTES" in a for a in avisos)
    estado = json.loads((tmp_path / "vigia.json").read_text(encoding="utf-8"))
    assert estado["notas"]["c683"]["url"] == "https://pathofexile2.com/community/post/683"
    assert (tmp_path / "notas" / "c683-content-update-1-0-0-path-of-exile-2-full-release.json").exists()


def test_alvo_padrao():
    alvo = re.compile(pw.ALVO_PADRAO)
    sim = ["1.0.0 Patch Notes", "Path of Exile 2: 1.0 Patch Notes", "1.0.1 Patch Notes", "Patch Notes - 1.0.0",
           "Content Update 1.0.0 — Path of Exile 2: Full Release"]
    nao = ["0.5.5h Patch Notes", "1.0.0 Hotfix 2", "Server Maintenance", "0.5.5f Restart", "1.0.0 Hotfix"]
    assert all(alvo.search(t) for t in sim), [t for t in sim if not alvo.search(t)]
    assert not any(alvo.search(t) for t in nao), [t for t in nao if alvo.search(t)]


def test_primeira_verificacao_so_registra(tmp_path, monkeypatch):
    monkeypatch.setattr(pw, "DATA", tmp_path)
    monkeypatch.setattr(pw, "STATE", tmp_path / "vigia.json")
    monkeypatch.setattr(pw, "LOG", tmp_path / "vigia.log")
    monkeypatch.setattr(pw, "avisar", lambda *a, **k: None)
    paginas = {pw.FORUM_NOTAS: FORUM, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: SITE}
    r = pw.verificar(paginas=paginas)
    assert r["novos"] == [] and r["disparos"] == [] and r["vistos"] == 3
    estado = json.loads((tmp_path / "vigia.json").read_text(encoding="utf-8"))
    assert set(estado["vistos"]) == {"4016665", "4020000", "c683"}


def test_topico_novo_alvo_baixa_e_registra(tmp_path, monkeypatch):
    monkeypatch.setattr(pw, "DATA", tmp_path)
    monkeypatch.setattr(pw, "STATE", tmp_path / "vigia.json")
    monkeypatch.setattr(pw, "LOG", tmp_path / "vigia.log")
    monkeypatch.setattr(pw, "NOTAS", tmp_path / "notas")
    avisos = []
    monkeypatch.setattr(pw, "avisar", lambda t, b: avisos.append(t))
    monkeypatch.setattr(pw, "baixar_topico", lambda tid, max_paginas=3: ("<h3>x</h3>", "### x\n", "1.0.0 Patch Notes"))
    so_velho = FORUM.split('<tr><td class="thread"><div class="thread_title"><div class="title">\n<a href="/forum/view-thread/4020000"')[0]
    pw.verificar(paginas={pw.FORUM_NOTAS: so_velho, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: SITE_VAZIO})
    r = pw.verificar(sem_analise=True, paginas={pw.FORUM_NOTAS: FORUM, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: SITE_VAZIO})
    assert r["novos"] == ["1.0.0 Patch Notes"] and r["disparos"] == ["1.0.0 Patch Notes"]
    assert any("PATCH NOTES" in a for a in avisos)
    estado = json.loads((tmp_path / "vigia.json").read_text(encoding="utf-8"))
    assert estado["notas"]["4020000"]["titulo"] == "1.0.0 Patch Notes"
    assert "pulada" in estado["analises"]["4020000"]["status"]
    assert (tmp_path / "notas" / "4020000-1-0-0-patch-notes.md").exists()
    # segunda passada: nada novo, nada disparado de novo
    r2 = pw.verificar(sem_analise=True, paginas={pw.FORUM_NOTAS: FORUM, pw.FORUM_AVISOS: "", pw.FORUM_COMUNIDADE: SITE_VAZIO})
    assert r2["novos"] == [] and r2["disparos"] == []
