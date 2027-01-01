from __future__ import annotations
import argparse
import html as html_lib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import traceback
import urllib.request
import urllib.error
from urllib.parse import urlparse,parse_qs
import webbrowser
from src import VERSION,storage
from src.catalog import Catalog,compatibility as catalog_compatibility
from src.updater import Jobs
from src.discovery import candidates
from src.interactions import build as build_interactions
from src import pob_bridge,ggg_api,tree_simulator,workbench,trade,assets,economy,build_library

class Application:
    def __init__(self):
        storage.init();self.catalog=Catalog();self.lock=threading.Lock()
        from src.lab import brainstorm as _bs
        _bs.set_catalog_provider(lambda:self.catalog)  # o explorador do brainstorm usa o mesmo catálogo da busca
        self.jobs=Jobs(self.refresh)
    def refresh(self):
        new=Catalog()
        with self.lock:self.catalog=new

WEB=Path(__file__).resolve().parent/'web'

def _support_semantics(cat,names,skill_name=""):
    skills=cat.exact_name(skill_name,{"SKILL","META"}) if skill_name else []
    skill=skills[0] if skills else None
    out=[]
    semantic={"PRODUCES","ENABLES","AMPLIFIES","REDUCES","MODIFIES","REQUIRES",
              "PREVENTS","CONSUMES","GENERATES","CREATES","PREVENTS_CONSUMPTION"}
    for name in names:
        rows=cat.exact_name(name,{"SUPPORT"})
        if not rows:
            out.append({"name":name,"found":False})
            continue
        e=rows[0]
        comp=catalog_compatibility(skill,e) if skill else {
            "status":"unknown","label":"Não cruzado","reason":"Skill não localizada pelo mesmo nome na base RePoE."
        }
        out.append({
            "name":name,"found":True,"attribute":e.get("attribute"),"color":e.get("color"),
            "tags":e.get("tags",[]),"summary":e.get("summary",""),"compatibility":comp,
            "links":[{"relation":l.get("relation"),"label":l.get("label"),"concept":l.get("concept"),
                      "component":l.get("component"),"path":l.get("path"),"evidence":l.get("evidence")}
                     for l in e.get("links",[]) if l.get("relation") in semantic]
        })
    return out


def make_handler(application):
    class Handler(BaseHTTPRequestHandler):
        server_version='PoE2Synergy/'+VERSION
        def log_message(self,fmt,*args):
            if '/api/progress' not in str(args):print('[web] '+fmt%args,flush=True)
        def valid_host(self):
            host=self.headers.get('Host','')
            return host in {f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'}
        LOCAL_APPS={'poe2-overlay','poe2-explorer'}
        LOCAL_POST={'/api/pob/item-preview','/api/guide/import'}
        def local_app(self):
            # Cliente local identificado (overlay do jogo, interface do Finder), conectado desta maquina.
            return self.client_address[0] in ('127.0.0.1','::1') and self.headers.get('X-Local-App') in self.LOCAL_APPS
        def json(self,data,status=200):
            raw=json.dumps(data,ensure_ascii=False).encode()
            self.send_response(status);self.send_header('Content-Type','application/json; charset=utf-8')
            self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(raw)
        def html(self,text,status=200):
            raw=text.encode('utf-8')
            self.send_response(status);self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Length',str(len(raw)));self.send_header('Cache-Control','no-store')
            self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(raw)
        def do_GET(self):
            if not self.valid_host():return self.json({'error':'Host local inválido.'},403)
            p=urlparse(self.path);q=parse_qs(p.query)
            get=lambda k,d='':q.get(k,[d])[0]
            cat=application.catalog
            try:
                if p.path=='/api/status':return self.json(cat.status())
                if p.path=='/api/pob/current':return self.json(pob_bridge.load_current() or {'imported':False})
                if p.path=='/api/pob/icon':
                    # Ícone de item ou gem da CDN da GGG para o painel do overlay (tag <img>, que não manda cabeçalho): só
                    # web.poecdn.com e só PNG, guardado em data/cache/icons (src/lab/ficha.py: icon_bytes).
                    from src.lab import ficha
                    try:data,ctype=ficha.icon_bytes(get('u'))
                    except ValueError as e:return self.json({'ok':False,'erro':str(e)},400)
                    self.send_response(200);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(data)))
                    self.send_header('Cache-Control','public, max-age=604800');self.send_header('X-Content-Type-Options','nosniff')
                    self.end_headers();self.wfile.write(data);return
                if p.path in ('/api/pob/stages/builds','/api/pob/stages','/api/pob/stages/generate','/api/pob/diagnose','/api/pob/characters','/api/pob/import-character','/api/pob/ficha','/api/pob/tree/view','/api/pob/tree/full'):
                    # Overlay de campanha (PoE2 Rush Overlay) e outros clientes locais: só com o cabecalho da app local,
                    # vindo desta maquina (o navegador nao consegue mandar o cabecalho de outra origem).
                    if not self.local_app():return self.json({'ok':False,'erro':'Operação permitida apenas para apps locais (X-Local-App).'},403)
                    from src.lab import pob_api
                    if p.path=='/api/pob/stages/builds':return self.json({'ok':True,'builds':pob_api.list_loadout_builds()})
                    if p.path=='/api/pob/tree/full':
                        # A árvore inteira (sem ascendência), compacta, para o painel desenhar o fundo do plano (zoom e arrasto).
                        from src.lab import tree_view
                        return self.json(tree_view.full())
                    if p.path=='/api/pob/tree/view':
                        # Árvore de um plano para o painel (guia de build): posição, tipo, texto e ícone de cada nó do tree.json do
                        # PoB instalado (src/lab/tree_view.py), sem o motor. ids=<csv>&classe=<Classe>&ascendencia=<Nome>.
                        from src.lab import tree_view
                        ids=[x for x in get('ids').split(',') if x.strip()]
                        if len(ids)>400:return self.json({'ok':False,'erro':'no máximo 400 nós por pedido'},400)
                        try:return self.json(tree_view.view(ids,get('classe'),get('ascendencia')))
                        except (ValueError,KeyError,IndexError) as e:return self.json({'ok':False,'erro':f'id de nó inválido: {e}'},400)
                    # Personagens: da conta GGG pela sessão do PoB 2 (`source=ggg`, src/lab/ggg_pob.py) ou os JSON guardados na biblioteca.
                    if p.path=='/api/pob/characters':
                        if get('source')=='ggg':
                            from src.lab import ggg_pob
                            try:return self.json({'ok':True,'fonte':'conta GGG (sessão do PoB 2)','personagens':ggg_pob.list_characters()})
                            except ValueError as e:return self.json({'ok':False,'erro':str(e)},502)
                        return self.json({'ok':True,'fonte':'biblioteca do Finder','personagens':pob_bridge.library_characters()})
                    try:
                        if p.path=='/api/pob/stages':return self.json(pob_api.stages_for_file(get('path')))
                        # Gerar a build por etapas da build atual do Finder (ou de um XML conhecido) com um clique: lab open + stages + close.
                        if p.path=='/api/pob/stages/generate':return self.json(pob_api.generate_stages(get('source') or 'current',get('path') or None,get('name') or None))
                        from src.lab import diagnose,service as lab_service
                        # Ficha do personagem para o painel (src/lab/ficha.py): sem `refresh`, a última gravada em
                        # data/cache/ficha (não pede à GGG); com `refresh=1`, `name=` (conta GGG pela sessão do PoB 2) ou
                        # `build=` (biblioteca) baixa, grava o Snapshot, mede no PoB (juiz, ou o plano em `plan=`) e grava a ficha.
                        if p.path=='/api/pob/ficha':
                            from src.lab import ficha
                            if get('refresh')!='1':
                                cached=ficha.load_cached(get('name') or None) or (ficha.load_cached() if get('name') else None)
                                if cached:return self.json(cached)
                                return self.json({'ok':False,'erro':'nenhuma ficha gravada ainda: importe o personagem (⤓)'},404)
                            if get('name'):
                                from src.lab import ggg_pob
                                try:payload=ggg_pob.fetch_character(get('name'))
                                except ValueError as e:return self.json({'ok':False,'erro':str(e)},502)
                            else:payload=build_library.get_native_payload(get('build'))
                            lab_service._require_engine()
                            with lab_service._lock:return self.json(ficha.build(payload,plan_path=get('plan') or None))
                        lab_service._require_engine()
                        # JSON do personagem (conta GGG por `name=<nome>` com a sessão do PoB 2, ou biblioteca por `build=<id>`)
                        # -> `Snapshot <nome>.xml` na pasta Builds do PoB 2, pelo ImportTab do PoB.
                        if p.path=='/api/pob/import-character':
                            from src.lab import snapshot_import
                            if get('name'):
                                from src.lab import ggg_pob
                                try:payload=ggg_pob.fetch_character(get('name'))
                                except ValueError as e:return self.json({'ok':False,'erro':str(e)},502)
                            else:payload=build_library.get_native_payload(get('build'))
                            with lab_service._lock:return self.json(snapshot_import.save_snapshot(payload))
                        # Personagem real (snapshot importado no PoB 2) contra a etapa do plano, ou, sem plano, contra os alvos do juiz.
                        with lab_service._lock:return self.json(diagnose.diagnose_files(get('plan') or None,get('snapshot') or None))
                    except (FileNotFoundError,ValueError) as e:return self.json({'ok':False,'erro':str(e)},404)
                    except RuntimeError as e:return self.json({'ok':False,'erro':str(e)},503)
                if p.path=='/api/build/tree-analysis':return self.json(pob_bridge.current_tree_analysis(cat))
                if p.path=='/api/ggg/status':
                    st=ggg_api.status()
                    st['redirect_uri']=f'http://127.0.0.1:{self.server.server_port}/oauth/callback'
                    return self.json(st)
                if p.path=='/api/ggg/characters':return self.json(ggg_api.list_characters())
                if p.path=='/oauth/callback':
                    error=get('error')
                    if error:
                        msg="OAuth GGG cancelado/recusado: "+html_lib.escape(str(error))
                        return self.html(f"<!doctype html><meta charset='utf-8'><title>GGG OAuth</title><body style='font-family:system-ui;background:#111;color:#eee;padding:32px'><h2>{msg}</h2><p>Você pode fechar esta janela.</p></body>",400)
                    try:
                        ggg_api.finish_oauth(get('code'),get('state'))
                        return self.html("<!doctype html><meta charset='utf-8'><title>GGG OAuth</title><body style='font-family:system-ui;background:#111;color:#eee;padding:32px'><h2>Conta GGG autorizada ✓</h2><p>Volte ao Synergy Finder. Esta janela pode ser fechada.</p><script>setTimeout(()=>window.close(),1800)</script></body>")
                    except Exception as e:
                        return self.html(f"<!doctype html><meta charset='utf-8'><title>GGG OAuth</title><body style='font-family:system-ui;background:#111;color:#eee;padding:32px'><h2>Falha na autorização</h2><pre>{html_lib.escape(str(e))}</pre><p>Volte ao Synergy Finder.</p></body>",400)
                if p.path=='/api/builds':return self.json(pob_bridge.library_list(get('q'),get('class_name'),get('ascendancy'),get('main_skill'),int(get('min_level','0') or 0),get('sync','1')!='0'))
                if p.path=='/api/pob/engine/status':return self.json(pob_bridge.stdio_engine_status())
                if p.path=='/api/pob/engine/setup':return self.json(pob_bridge.stdio_setup_status())
                if p.path=='/api/pob/engine/virtual':return self.json(pob_bridge.stdio_virtual_context())
                if p.path=='/api/progress':return self.json(application.jobs.snapshot())
                if p.path=='/api/candidates':return self.json({'results':candidates()})
                if p.path=='/api/skills':return self.json(cat.skills(get('q'),100))
                if p.path=='/api/topics':return self.json({'results':cat.topics()})
                if p.path=='/api/entity':
                    value=cat.get(get('id'),with_raw=get('raw')=='1')
                    return self.json(value if value else {'error':'Registro não encontrado. Recarregue a lista.'},200 if value else 404)
                if p.path=='/api/interactions':
                    return self.json(build_interactions(cat,q=get('q'),skill_id=get('skill_id'),component=get('component'),
                        include_incompatible=get('include_incompatible')=='1',ascendancy=get('ascendancy'),limit=int(get('limit','12'))))
                if p.path.startswith('/api/economy/'):
                    eco=economy.current_map();many=lambda k:[x.strip() for x in get(k).split(',') if x.strip()]
                    if p.path=='/api/economy/status':return self.json(eco.status())
                    if p.path=='/api/economy/anchors':
                        return self.json(eco.anchors(resource=get('resource'),kinds=many('kinds'),ascendancy=get('ascendancy'),
                            include_plain_reads=get('include_plain_reads')=='1',include_universal=get('include_universal')=='1',limit=int(get('limit','40'))))
                    if p.path=='/api/economy/resource':
                        return self.json(eco.resource(get('resource'),verbs=many('verbs'),kinds=many('kinds'),ascendancy=get('ascendancy'),limit_per_verb=int(get('limit_per_verb','25'))))
                    if p.path=='/api/economy/lookup':return self.json(eco.lookup(get('query'),kinds=many('kinds'),limit=int(get('limit','30'))))
                    if p.path=='/api/economy/pairs':
                        return self.json(eco.pairs(resource=get('resource'),kinds=many('kinds'),ascendancy=get('ascendancy'),limit=int(get('limit','30'))))
                if p.path=='/api/lab/verify-anchor':
                    from src.lab import service as lab_service
                    return self.json(lab_service.verify_anchor({'skill':get('skill'),'family':get('family'),'level':get('level','14')}))
                if p.path=='/api/explore':
                    kw={k:get(k) for k in ('q','skill_id','component','color','tag','relation','ascendancy','kind')}
                    for key,choices,default in [('scope',{'supports','all','passives','ascendancies'},'supports'),('mode',{'match','all','unknown','incompatible'},'match')]:
                        value=get(key,default)
                        if value not in choices:raise ValueError('Filtro inválido.')
                        kw[key]=value
                    kw['include_decorative']=get('include_decorative')=='1'
                    kw['offset']=max(0,int(get('offset','0')));kw['limit']=max(1,min(100,int(get('limit','36'))))
                    return self.json(cat.explore(**kw))
                if p.path=='/api/terminal/status':
                    from src import terminal
                    ok,why=terminal.pty_available()
                    return self.json({'clis':terminal.available_clis(),'token':terminal.TOKEN,'cwd':str(terminal.PROJECT),'pty_ok':ok,'pty_error':why})
                if p.path=='/ws/terminal':
                    from src import terminal
                    cli=get('cli')
                    if cli not in terminal.CLIS:raise ValueError('CLI desconhecido.')
                    allowed={f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}'}
                    why=terminal.handshake(self,allowed,get('token'))
                    if why:return self.json({'error':'Terminal recusado: '+why},403)
                    self.close_connection=True
                    terminal.serve(self,cli,int(get('rows','30') or 30),int(get('cols','120') or 120))
                    return
                routes={'/':('index.html','text/html; charset=utf-8'),'/app.js':('app.js','application/javascript; charset=utf-8'),
                        '/terminal.js':('terminal.js','application/javascript; charset=utf-8'),'/terminal.css':('terminal.css','text/css; charset=utf-8'),
                        '/vendor/xterm.js':('vendor/xterm.js','application/javascript; charset=utf-8'),'/vendor/xterm.css':('vendor/xterm.css','text/css; charset=utf-8'),
                        '/vendor/addon-fit.js':('vendor/addon-fit.js','application/javascript; charset=utf-8'),
                        '/style.css':('style.css','text/css; charset=utf-8'),
                        '/tree-sim.js':('tree-sim.js','application/javascript; charset=utf-8'),
                        '/tree-sim.css':('tree-sim.css','text/css; charset=utf-8'),
                        '/workbench.js':('workbench.js','application/javascript; charset=utf-8'),
                        '/workbench.css':('workbench.css','text/css; charset=utf-8'),
                        '/farm.js':('farm.js','application/javascript; charset=utf-8'),'/farm.css':('farm.css','text/css; charset=utf-8'),
                        '/farm-atlas.js':('farm-atlas.js','application/javascript; charset=utf-8'),'/farm-atlas.css':('farm-atlas.css','text/css; charset=utf-8'),
                        '/team.js':('team.js','application/javascript; charset=utf-8'),'/team.css':('team.css','text/css; charset=utf-8'),
                        '/brainstorm.js':('brainstorm.js','application/javascript; charset=utf-8'),'/brainstorm.css':('brainstorm.css','text/css; charset=utf-8'),
                        '/conhecimento.js':('conhecimento.js','application/javascript; charset=utf-8'),'/conhecimento.css':('conhecimento.css','text/css; charset=utf-8')}
                if p.path.startswith('/game-art/') and p.path.endswith('.png'):
                    from src.farm import gamedata as farm_gamedata
                    f=farm_gamedata.art_file(p.path[len('/game-art/'):-4])
                    if not f:return self.json({'error':'Imagem não encontrada.'},404)
                    b=f.read_bytes();self.send_response(200);self.send_header('Content-Type','image/png')
                    self.send_header('Content-Length',str(len(b)));self.send_header('Cache-Control','max-age=86400')
                    self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(b);return
                if p.path in routes:
                    name,ctype=routes[p.path];b=(WEB/name).read_bytes()
                    self.send_response(200);self.send_header('Content-Type',ctype);self.send_header('Content-Length',str(len(b)))
                    self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
                    self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self' ws://127.0.0.1:%d ws://localhost:%d; img-src 'self' data: https://image.ggpk.exposed https://web.poecdn.com https://*.poecdn.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"%(self.server.server_port,self.server.server_port))
                    self.end_headers();self.wfile.write(b);return
                return self.json({'error':'Não encontrado.'},404)
            except ValueError as e:return self.json({'error':str(e)},400)
            except (BrokenPipeError,ConnectionResetError):pass
            except Exception:
                traceback.print_exc();return self.json({'error':'Falha no servidor. Veja a janela do programa para os detalhes.'},500)
        def do_POST(self):
            if not self.valid_host():return self.json({'error':'Host inválido.'},403)
            origin=self.headers.get('Origin')
            allowed={f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}'}
            # Apps locais (overlay) só nas rotas POST da lista: sem Origin (nao e um navegador), com o cabecalho X-Local-App.
            if urlparse(self.path).path in self.LOCAL_POST and self.local_app():pass
            elif origin not in allowed or self.headers.get('X-Local-App')!='poe2-explorer':
                return self.json({'error':'Operação permitida apenas pela interface local.'},403)
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<=size<=2_000_000:raise ValueError('Pedido grande demais.')
                body=json.loads(self.rfile.read(size) or b'{}')
                if not isinstance(body,dict):raise ValueError('Pedido inválido.')
                path=urlparse(self.path).path
                if path.startswith('/api/lab/'):
                    from src.lab import service as lab_service
                    return self.json(lab_service.handle(path[len('/api/lab/'):],body))
                if path.startswith('/api/farm/'):
                    from src.farm import service as farm_service
                    return self.json(farm_service.handle(path[len('/api/farm/'):],body))
                if path.startswith('/api/conhecimento/'):
                    # Fichas das mecânicas de liga (conhecimento/mecanicas/*.md, src/conhecimento.py); notas do autor em private/.
                    from src import conhecimento
                    return self.json(conhecimento.handle(path[len('/api/conhecimento/'):],body))
                if path=='/api/import':return self.json(application.jobs.start(body.get('kind'),body.get('folder','')),202)
                if path=='/api/workbench/visual':return self.json(workbench.visual_context())
                if path=='/api/workbench/calcs':return self.json(workbench.calcs(body))
                if path=='/api/workbench/suggestions':return self.json(workbench.suggestions(body))
                if path=='/api/tree-sim/context':return self.json(tree_simulator.context())
                if path=='/api/tree-sim/preview':return self.json(tree_simulator.preview(body))
                if path=='/api/tree-sim/compare':return self.json(tree_simulator.compare(body))
                if path=='/api/pob/import':
                    return self.json(pob_bridge.import_build(str(body.get('source',''))))
                if path=='/api/guide/import':
                    # Guia do Mobalytics (documento bruto lido pelo overlay numa janela escondida; o site da 403 a clientes sem navegador)
                    # -> cache do overlay + guides.js + build por etapas (src/lab/guide_import.py). So apps locais.
                    if not self.local_app():return self.json({'ok':False,'erro':'Operação permitida apenas para apps locais (X-Local-App).'},403)
                    from src.lab import guide_import
                    try:return self.json(guide_import.import_doc(body.get('doc'),str(body.get('url') or ''),str(body.get('name') or '') or None,body.get('stages',True) not in (False,0,'0','false')))
                    except ValueError as e:return self.json({'ok':False,'erro':str(e)},400)
                    except RuntimeError as e:return self.json({'ok':False,'erro':str(e)},503)
                if path=='/api/pob/item-preview':
                    # Item copiado do jogo (Ctrl+C) contra o equipado, no PoB 2 (src/lab/item_preview.py): só apps locais.
                    if not self.local_app():return self.json({'ok':False,'erro':'Operação permitida apenas para apps locais (X-Local-App).'},403)
                    from src.lab import ficha,item_preview,service as lab_service
                    cached=ficha.load_cached(str(body.get('name') or '') or None) or (ficha.load_cached() if not body.get('name') else None)
                    snap=(cached or {}).get('snapshot') or {}
                    if not snap.get('path'):return self.json({'ok':False,'erro':'nenhum personagem importado ainda: atualize a ficha (⤓) antes de comparar um item'},404)
                    try:
                        xml=Path(snap['path']).read_text(encoding='utf-8')
                        lab_service._require_engine()
                        with lab_service._lock:out=item_preview.preview(str(body.get('text') or ''),xml,slot=str(body.get('slot') or '') or None,plan_path=str(body.get('plan') or '') or None)
                        out['personagem']=(cached.get('personagem') or {}).get('nome');return self.json(out)
                    except FileNotFoundError as e:return self.json({'ok':False,'erro':str(e)},404)
                    except ValueError as e:return self.json({'ok':False,'erro':str(e)},400)
                    except RuntimeError as e:return self.json({'ok':False,'erro':str(e)},503)
                if path=='/api/pob/stages/generate':
                    # Botão "Gerar etapas desta build" da página: a build atual vira builds-teste/<nome>/ (seletor "seguir" do painel).
                    from src.lab import pob_api
                    try:return self.json(pob_api.generate_stages(str(body.get('source') or 'current'),body.get('path') or None,str(body.get('name') or '') or None))
                    except RuntimeError as e:return self.json({'ok':False,'erro':str(e)},503)
                if path=='/api/ggg/config':return self.json(ggg_api.save_config(body))
                if path=='/api/ggg/oauth/start':return self.json(ggg_api.start_oauth(self.server.server_port))
                if path=='/api/ggg/logout':return self.json(ggg_api.logout())
                if path=='/api/ggg/import-character':return self.json(pob_bridge.ggg_import_character(str(body.get('name',''))))
                if path=='/api/ggg/import-snapshot':return self.json(pob_bridge.ggg_import_snapshot(body.get('snapshot')))
                if path=='/api/pob/import-character':
                    # JSON do personagem colado na interface -> snapshot XML na pasta Builds do PoB 2 (a aba Consertar do overlay o lê).
                    from src.lab import snapshot_import,service as lab_service
                    lab_service._require_engine()
                    with lab_service._lock:return self.json(snapshot_import.save_snapshot(body.get('snapshot')))
                if path=='/api/builds/use':return self.json(pob_bridge.library_use(str(body.get('id',''))))
                if path=='/api/builds/delete':return self.json(pob_bridge.library_delete(str(body.get('id',''))))
                if path=='/api/assets/resolve':
                    names=body.get('names') or []
                    if not isinstance(names,list):raise ValueError('Lista de assets inválida.')
                    return self.json(assets.resolve_names(names))
                if path=='/api/trade/prepare':
                    current=pob_bridge.load_current()
                    if not current:raise ValueError('Nenhuma build ativa.')
                    return self.json(trade.prepare_item(current,str(body.get('slot',''))))
                if path=='/api/trade/search':
                    current=pob_bridge.load_current()
                    if not current:raise ValueError('Nenhuma build ativa.')
                    filters=body.get('filters') or []
                    if not isinstance(filters,list):raise ValueError('Filtros de trade inválidos.')
                    return self.json(trade.search_item(current,str(body.get('slot','')),league=str(body.get('league','')),filters=filters,base_only=bool(body.get('base_only')),online=body.get('online',True) is not False))
                if path=='/api/pob/engine/detect':
                    return self.json(pob_bridge.stdio_auto_detect())
                if path=='/api/pob/engine/config':
                    return self.json(pob_bridge.stdio_save_config(body))
                if path=='/api/pob/engine/install-pob':
                    return self.json(pob_bridge.stdio_install_pob_checkout())
                if path=='/api/pob/engine/install-bridge':
                    return self.json(pob_bridge.stdio_install_bridge())
                if path=='/api/pob/engine/start':
                    return self.json(pob_bridge.stdio_start())
                if path=='/api/pob/engine/stop':
                    return self.json(pob_bridge.stdio_stop())
                if path=='/api/pob/engine/load':
                    return self.json(pob_bridge.stdio_load_current())
                if path=='/api/pob/engine/snapshot':
                    return self.json(pob_bridge.stdio_snapshot())
                if path=='/api/pob/engine/compatible-supports':
                    return self.json(pob_bridge.stdio_compatible_supports(body))
                if path=='/api/pob/engine/compare-supports':
                    result=pob_bridge.stdio_compare_supports(body)
                    result['semantics']=_support_semantics(application.catalog,result.get('selected_supports',[]),result.get('main_skill',''))
                    return self.json(result)
                if path=='/api/cancel':return self.json(application.jobs.cancel())
                return self.json({'error':'Não encontrado.'},404)
            except RuntimeError as e:return self.json({'error':str(e)},409)
            except ValueError as e:return self.json({'error':str(e)},400)
            except Exception:
                traceback.print_exc();return self.json({'error':'Falha ao iniciar a operação.'},500)
    return Handler


class ExclusiveHTTPServer(ThreadingHTTPServer):
    """Porta só deste processo. O padrão liga SO_REUSEADDR, e no Windows isso deixa abrir uma porta já em uso
    (o Finder do PoE 1 na 8777): os dois servidores dividiam a porta e o MCP falava com o errado."""
    allow_reuse_address = False
    # Fila de conexões pendentes: o padrão (5) estoura quando o painel do overlay abre mais de 15 pedidos de uma vez na largada
    # (ficha, etapas, tags das gems, árvore...) e o Windows recusa o excedente (ECONNREFUSED; medido em 2026-12-05 com 16 pedidos).
    request_queue_size = 128

    def server_bind(self):
        import socket
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def _running_finders(start_port: int, count: int=10) -> list[dict]:
    found=[]
    for port in range(start_port,start_port+count):
        try:
            req=urllib.request.Request(f"http://127.0.0.1:{port}/api/status",headers={"Accept":"application/json"})
            with urllib.request.urlopen(req,timeout=0.25) as response:
                payload=json.loads(response.read().decode("utf-8"))
            # Só conta Finder do PoE 2: o do PoE 1 usa as mesmas portas.
            if isinstance(payload,dict) and payload.get("app_version") and payload.get("game")=="poe2":
                found.append({"port":port,"version":str(payload.get("app_version"))})
        except Exception:
            pass
    return found


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=None)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    first=args.port or 8777
    running=_running_finders(first,10)
    if running:
        detail=", ".join(f"v{x['version']} em http://127.0.0.1:{x['port']}" for x in running)
        raise SystemExit("Já existe outra instância do PoE2 Synergy Finder aberta: "+detail+". Feche a janela/terminal antigo antes de iniciar esta versão. Isso evita carregar ou analisar uma build antiga.")
    app=Application()
    # Sem --port, a primeira porta livre de 8777 a 8786 (a faixa que o MCP procura): o Finder do PoE 1 pode estar na 8777.
    ports=[args.port] if args.port else list(range(8777,8787))
    server=None
    for port in ports:
        try:
            server=ExclusiveHTTPServer(('127.0.0.1',port),make_handler(app));break
        except OSError:
            continue
    if server is None:
        raise SystemExit(f"Nenhuma porta livre em {ports[0]}–{ports[-1]}. Feche o programa que está usando essas portas e tente novamente.")
    server.daemon_threads=True
    url=f'http://127.0.0.1:{server.server_port}'
    print(f'\nPoE2 Synergy Finder {VERSION} | Dados + árvore + interações\n{url}\nBase: {storage.DB}\nMantenha esta janela aberta. Ctrl+C encerra.\n',flush=True)
    if not args.no_browser:threading.Timer(.5,lambda:webbrowser.open(url)).start()
    try:server.serve_forever()
    except KeyboardInterrupt:print('\nEncerrando...')
    finally:
        from src.pob_engine import ENGINE
        ENGINE.stop(force=True)
        server.server_close()

if __name__=='__main__':main()
