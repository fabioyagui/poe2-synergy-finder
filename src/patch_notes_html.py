"""Resumo de buffs e nerfs das patch notes em HTML colorido (arquivo único, abre no navegador).

Entrada: o markdown do resumo (uma linha por mudança no formato
`- **Nome** — ETIQUETA [marcadores]: texto`, etiquetas BUFF | NERF | MUDANÇA | NOVO | REMOVIDO). Saída: HTML com a
paleta do Finder (`web/style.css`): etiqueta e números coloridos pelo sinal da linha (verde = buff, vermelho = nerf,
âmbar = mudança, azul = novo, cinza = removido), marcadores do método em destaque (`[tira restrição]`, `[núcleo saiu]`,
`[cadeia]`, `[campanha]`, `[tier]`, `[só número]`, `[SSF]`), filtros por etiqueta e por marcador, busca e índice.

Uso: `python -m src.patch_notes_html <resumo.md> [saida.html]` (padrão: mesmo nome com `.html`).
O conteúdo das notas é da GGG; o resumo e o HTML ficam onde o markdown está (em `private/` não vão para o git).
"""
from __future__ import annotations

import html
import re
import sys
from pathlib import Path

ETIQUETAS = {
    "BUFF": ("buff", "#74cba1"),
    "NERF": ("nerf", "#f08085"),
    "MUDANÇA": ("mud", "#e1b867"),
    "NOVO": ("novo", "#79b7fb"),
    "REMOVIDO": ("rem", "#9aaac0"),
}
MARCADORES = ["tira restrição", "núcleo saiu", "cadeia", "campanha", "tier", "só número", "SSF"]
RE_LINHA = re.compile(r"^(\s*)- (.*?) — (BUFF|NERF|MUDANÇA|NOVO|REMOVIDO)\b(.*)$")
RE_NUM = re.compile(r"(?<![\w#])([+\-−]?\d[\d.,]*(?:\s?[–-]\s?\d[\d.,]*)?\s?(?:%|s\b|x\b|/s)?)")
RE_SETA = re.compile(r"(→|->|&gt;)")


def _inline(s: str) -> str:
    """Markdown mínimo: **negrito**, _itálico_, `código`, [link](url), marcadores e `?` final."""
    s = html.escape(s, quote=False)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"`(.+?)`", r"<code>\1</code>", s)
    s = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r'<a href="\2">\1</a>', s)
    for m in MARCADORES:
        s = s.replace(f"[{m}]", f'<i class="mk mk-{_slug(m)}">{m}</i>')
    s = re.sub(r"\s\?\s*$", ' <span class="dub" title="ambíguo no texto das notas">?</span>', s)
    return s


def _slug(t: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", t.lower().replace("ç", "c").replace("ã", "a").replace("ú", "u").replace("ó", "o")).strip("-")


def _colorir_numeros(s: str, classe: str) -> str:
    """Números fora de tags HTML ganham a cor da etiqueta; o que vem antes de uma seta ou entre parênteses é o valor
    antigo (cinza)."""
    s = "".join(p if p.startswith("<") else RE_NUM.sub(rf'<span class="n {classe}">\1</span>', p)
                for p in re.split(r"(<[^>]+>)", s))
    # valor antigo: "80–232% → 65–171%" (antes da seta) ou "65-171% (80-232%)" (entre parênteses)
    s = re.sub(r'(<span class="n )\w+(">[^<]*</span>\s*(?:→|-&gt;|->))', r"\1old\2", s)
    s = re.sub(r"\([^()]*\)", lambda m: re.sub(r'class="n \w+"', 'class="n old"', m.group(0)) if "<span" in m.group(0) else m.group(0), s)
    return s


def converter(md: str, titulo: str | None = None) -> str:
    linhas = md.splitlines()
    corpo, indice, cont = [], [], {k: 0 for k in ETIQUETAS}
    lista_aberta = False
    secao_id = 0

    def fechar():
        nonlocal lista_aberta
        if lista_aberta:
            corpo.append("</ul>")
            lista_aberta = False

    for raw in linhas:
        if not raw.strip():
            fechar()
            continue
        h = re.match(r"^(#{1,4}) (.*)$", raw)
        if h:
            fechar()
            nivel = len(h.group(1))
            texto = h.group(2).strip()
            if nivel == 1 and titulo is None:
                titulo = texto
            secao_id += 1
            sid = f"s{secao_id}"
            if nivel <= 3:
                indice.append((nivel, sid, texto))
            corpo.append(f'<h{nivel} id="{sid}">{_inline(texto)}</h{nivel}>')
            continue
        if raw.strip() == "---":
            fechar()
            corpo.append("<hr>")
            continue
        m = RE_LINHA.match(raw)
        if m:
            if not lista_aberta:
                corpo.append("<ul>")
                lista_aberta = True
            nome, et, resto = m.group(2), m.group(3), m.group(4)
            classe, _ = ETIQUETAS[et]
            cont[et] += 1
            marcas = [mk for mk in MARCADORES if f"[{mk}]" in resto]
            data_mk = " ".join(_slug(mk) for mk in marcas)
            resto_html = _colorir_numeros(_inline(resto), classe)
            corpo.append(f'<li class="item {classe}" data-mk="{data_mk}"><span class="who">{_inline(nome)}</span> '
                         f'<span class="tag {classe}">{et}</span>{resto_html}</li>')
            continue
        if raw.lstrip().startswith(("- ", "* ")) or re.match(r"^\s*\d+\. ", raw):
            if not lista_aberta:
                corpo.append("<ul>")
                lista_aberta = True
            texto = re.sub(r"^\s*(?:[-*]|\d+\.) ", "", raw)
            corpo.append(f'<li class="plain">{_colorir_numeros(_inline(texto), "neutro")}</li>')
            continue
        if raw.startswith("|"):
            # tabela markdown simples
            cels = [c.strip() for c in raw.strip().strip("|").split("|")]
            if all(re.fullmatch(r":?-+:?", c) for c in cels):
                continue
            fechar()
            if not corpo or not corpo[-1].endswith("</tr>"):
                corpo.append("<table>")
            corpo.append("<tr>" + "".join(f"<td>{_inline(c)}</td>" for c in cels) + "</tr>")
            continue
        if corpo and corpo[-1].endswith("</tr>"):
            corpo.append("</table>")
        fechar()
        if corpo and corpo[-1].startswith("<p>") and not raw[0].isspace():
            corpo[-1] = corpo[-1][:-4] + " " + _inline(raw.strip()) + "</p>"  # parágrafo quebrado em várias linhas
        else:
            corpo.append(f"<p>{_inline(raw.strip())}</p>")
    fechar()
    if corpo and corpo[-1].endswith("</tr>"):
        corpo.append("</table>")

    toc = "".join(f'<a class="l{n}" href="#{sid}">{html.escape(t)}</a>' for n, sid, t in indice)
    filtros = "".join(
        f'<label class="f {c}"><input type="checkbox" checked data-et="{c}"> {html.escape(et)} <b>{cont[et]}</b></label>'
        for et, (c, _) in ETIQUETAS.items())
    marcadores = "".join(
        f'<button class="mkf mk-{_slug(m)}" data-mk="{_slug(m)}" title="só linhas com [{html.escape(m)}]">{html.escape(m)}</button>'
        for m in MARCADORES)
    return TEMPLATE.replace("{{TITULO}}", html.escape(titulo or "Patch notes")).replace("{{TOC}}", toc) \
        .replace("{{FILTROS}}", filtros).replace("{{MARCADORES}}", marcadores).replace("{{CORPO}}", "\n".join(corpo))


TEMPLATE = """<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{TITULO}}</title>
<style>
:root{--bg:#0c1016;--panel:#121923;--raised:#17212d;--line:#293647;--text:#e8edf4;--muted:#9aaac0;--gold:#e1b867;
--buff:#74cba1;--nerf:#f08085;--mud:#e1b867;--novo:#79b7fb;--rem:#9aaac0;--neutro:#c9d6e8;color-scheme:dark}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.55 'Segoe UI',system-ui,sans-serif}
a{color:#9fc9ff}code{font-size:12px;background:#0a111c;border:1px solid var(--line);border-radius:5px;padding:0 4px}
.wrap{display:grid;grid-template-columns:290px minmax(0,1fr);max-width:1600px;margin:0 auto}
nav{position:sticky;top:0;height:100vh;overflow:auto;padding:18px 14px;border-right:1px solid var(--line);background:#10161f;font-size:12px}
nav .eyebrow{color:var(--gold);font-size:10px;font-weight:700;letter-spacing:1.5px;margin:0 0 8px}
nav a{display:block;color:var(--muted);text-decoration:none;padding:3px 6px;border-radius:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
nav a:hover{background:#1b2634;color:var(--text)}nav a.l1{color:var(--text);font-weight:700;margin-top:6px}nav a.l2{margin-top:6px;color:#c8d3e4}nav a.l3{padding-left:16px;font-size:11px}
main{padding:0 30px 60px}
.bar{position:sticky;top:0;z-index:3;background:#0c1016e6;backdrop-filter:blur(6px);border-bottom:1px solid var(--line);padding:12px 0;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
.bar input[type=search]{font:inherit;background:#0c131c;color:var(--text);border:1px solid var(--line);border-radius:9px;padding:7px 11px;min-width:240px}
.f{display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:5px 10px;border:1px solid var(--line);border-radius:18px;cursor:pointer;user-select:none;background:var(--raised)}
.f b{font-weight:700}.f.buff{color:var(--buff)}.f.nerf{color:var(--nerf)}.f.mud{color:var(--mud)}.f.novo{color:var(--novo)}.f.rem{color:var(--rem)}
.f input{accent-color:currentColor;margin:0}
.mkf{font:inherit;font-size:11px;background:none;border:1px dashed var(--line);border-radius:6px;color:var(--muted);padding:3px 8px;cursor:pointer}
.mkf.on{border-style:solid;color:var(--text);background:#1b2634}.mkf.mk-tira-restricao.on{border-color:var(--gold);color:var(--gold)}.mkf.mk-nucleo-saiu.on{border-color:var(--nerf);color:var(--nerf)}.mkf.mk-cadeia.on{border-color:#d39af0;color:#d39af0}
h1{font-size:28px;letter-spacing:-.5px;margin:22px 0 10px}h2{font-size:21px;margin:34px 0 10px;padding-top:14px;border-top:1px solid var(--line)}h3{font-size:16px;margin:24px 0 8px;color:#c8d3e4}h4{font-size:13px;margin:16px 0 6px;color:var(--muted)}
p{line-height:1.7;max-width:980px;color:#c5d0df}hr{border:0;border-top:1px solid var(--line);margin:30px 0}
ul{list-style:none;padding:0;margin:0 0 10px}li{padding:6px 10px 6px 12px;border-left:3px solid transparent;margin:2px 0;border-radius:0 7px 7px 0;overflow-wrap:anywhere}
li.plain{color:#c5d0df;border-left-color:#2a3647}li.plain:before{content:'·';color:var(--muted);margin-right:8px}
li.item.buff{border-left-color:var(--buff);background:#74cba10d}li.item.nerf{border-left-color:var(--nerf);background:#f080850f}li.item.mud{border-left-color:var(--mud);background:#e1b8670a}li.item.novo{border-left-color:var(--novo);background:#79b7fb0d}li.item.rem{border-left-color:var(--rem);opacity:.85}
li.item .who{font-weight:700;color:var(--text)}li.item .who b{font-weight:700}
.tag{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.8px;border-radius:4px;padding:1px 6px;margin:0 6px 0 4px;vertical-align:1px;border:1px solid}
.tag.buff{color:var(--buff);border-color:#355c4c;background:#14271f}.tag.nerf{color:var(--nerf);border-color:#633e44;background:#2a171b}.tag.mud{color:var(--mud);border-color:#645234;background:#282316}.tag.novo{color:var(--novo);border-color:#32475f;background:#142131}.tag.rem{color:var(--rem);border-color:#3b4c60;background:#1a2634}
.n{font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.n.buff{color:var(--buff)}.n.nerf{color:var(--nerf)}.n.mud{color:var(--mud)}.n.novo{color:var(--novo)}.n.rem{color:var(--rem)}.n.neutro{color:#e7effa}.n.old{color:var(--muted);font-weight:400;text-decoration:line-through;text-decoration-color:#56657a}
i.mk{font-style:normal;font-size:10px;border-radius:4px;padding:1px 6px;margin:0 2px;border:1px solid var(--line);color:var(--muted);background:#141c27;white-space:nowrap}
i.mk-tira-restricao{color:var(--gold);border-color:#6b5735;background:#282316}i.mk-nucleo-saiu{color:var(--nerf);border-color:#633e44;background:#2a171b}i.mk-cadeia{color:#d39af0;border-color:#5a3f6e;background:#231a2c}i.mk-campanha,i.mk-tier,i.mk-ssf{color:#9ac7f7;border-color:#32475f}
.dub{color:var(--gold);font-weight:700;border:1px solid #6b5735;border-radius:50%;padding:0 6px;font-size:11px}
table{border-collapse:collapse;font-size:12px;margin:10px 0}td{padding:6px 9px;border-bottom:1px solid var(--line);vertical-align:top}
li.hide{display:none}.count{color:var(--muted);font-size:11px;margin-left:auto}
@media(max-width:900px){.wrap{grid-template-columns:1fr}nav{position:static;height:auto;max-height:40vh}main{padding:0 14px 40px}}
</style></head><body><div class="wrap">
<nav><p class="eyebrow">ÍNDICE</p>{{TOC}}</nav>
<main>
<div class="bar"><input type="search" id="q" placeholder="buscar skill, nó, item..." autofocus>{{FILTROS}}{{MARCADORES}}<span class="count" id="count"></span></div>
{{CORPO}}
</main></div>
<script>
const q=document.getElementById('q'),itens=[...document.querySelectorAll('li.item')],ets=[...document.querySelectorAll('input[data-et]')],mks=[...document.querySelectorAll('.mkf')];let mkOn=null;
function aplicar(){const t=q.value.trim().toLowerCase(),on=new Set(ets.filter(e=>e.checked).map(e=>e.dataset.et));let vis=0;
for(const li of itens){const ok=[...li.classList].some(c=>on.has(c))&&(!t||li.textContent.toLowerCase().includes(t))&&(!mkOn||(li.dataset.mk||'').split(' ').includes(mkOn));li.classList.toggle('hide',!ok);if(ok)vis++;}
for(const h of document.querySelectorAll('h2,h3,h4')){let n=h.nextElementSibling,tem=false;while(n&&!/^H[1-4]$/.test(n.tagName)){if(n.tagName==='UL'&&[...n.children].some(c=>!c.classList.contains('hide')))tem=true;if(n.tagName!=='UL')tem=true;n=n.nextElementSibling;}h.style.display=(tem||!(t||mkOn))?'':'none';}
document.getElementById('count').textContent=vis+' / '+itens.length+' linhas';}
q.addEventListener('input',aplicar);ets.forEach(e=>e.addEventListener('change',aplicar));
mks.forEach(b=>b.addEventListener('click',()=>{mkOn=mkOn===b.dataset.mk?null:b.dataset.mk;mks.forEach(x=>x.classList.toggle('on',x.dataset.mk===mkOn));aplicar();}));
aplicar();
</script></body></html>
"""


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if not args:
        print(__doc__)
        return 1
    entrada = Path(args[0])
    saida = Path(args[1]) if len(args) > 1 else entrada.with_suffix(".html")
    saida.write_text(converter(entrada.read_text(encoding="utf-8")), encoding="utf-8")
    print(saida)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
