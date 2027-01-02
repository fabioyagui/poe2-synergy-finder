import { h, fill, num } from '../../js/dom.js';
import { fromAltar } from './sekhemas-trade.js';

const sizes = { Seal: [2,1], Urn: [1,2], Tapestry: [3,1], Coffer: [2,2], Vase: [1,4], Amphora: [1,3], Incense: [4,1] };
const outside = (x, y) => x === 4 && y === 0 || x === 0 && y === 3;
const pos = (x,y) => 'ABCDE'[x] + (y+1);
const slot = (x,y,w=1,h=1) => 'grid-column:'+(x+1)+' / span '+w+';grid-row:'+(y+1)+' / span '+h;
const btn = (text, onclick) => h('button', {type:'button', onclick}, text);
const timestamp = ts => ts ? new Date(ts * 1000).toLocaleTimeString() : '—';

function example(key) {
  const middle = {
    234: [0,1,2,3,4].map(x=>['Urn',x,1]),
    4: [['Urn',0,1],['Urn',1,1],['Tapestry',2,1],['Tapestry',2,2]],
    6: [['Tapestry',0,1],['Seal',3,1],['Seal',0,2],['Tapestry',2,2]],
    8: [['Seal',0,1],['Urn',2,1],['Seal',3,1],['Seal',0,2],['Seal',3,2]],
  };
  return [['Seal',0,0],['Seal',2,0],...middle[key],['Seal',1,3],['Seal',3,3]]
    .map(([base,x,y])=>({base:base+' Relic',x,y}));
}

function grid({relics=[],cells=[],goal}, t, choose) {
  const grid = h('div',{class:'sk-grid'});
  const taken = new Set();
  for (const r of relics) {
    const base = r.base.split(' ')[0];
    const [w,height] = sizes[base];
    for (let i=0;i<w;i++) for (let j=0;j<height;j++) taken.add(pos(r.x+i,r.y+j));
    const part=goal?.parts.find(p=>p.x===r.x && p.y===r.y);
    const text = h('span',{},part ? pos(r.x,r.y) : height>1 ? base.slice(0,3) : base);
    const roll=part && h('span',{},part.value==null?'?':part.value+'%');
    const art=!choose && ['Seal','Urn'].includes(base) && h('img',{alt:'',
      src:new URL('./art/sekhemas/'+base.toLowerCase()+'-relic.webp',import.meta.url).href,
      onerror:e=>e.target.remove()});
    grid.append(h(choose?'button':'div',{class:'sk-tile sk-'+base+(part?' sk-roll '+part.action:''), style:slot(r.x,r.y,w,height),
      title:[pos(r.x,r.y),r.base,...r.mods||[]].join(' · '), onclick: choose && (()=>choose(r))},art,text,roll));
  }
  for(let y=0;y<4;y++) for(let x=0;x<5;x++) {
    if(taken.has(pos(x,y))) continue;
    const blocked = outside(x,y);
    const occupied = cells.some(([a,b])=>a===x && b===y);
    grid.append(h(choose && !blocked?'button':'div', {class:'sk-tile'+(blocked?' locked':occupied?' occupied':''),
      style:slot(x,y), title:occupied?t('Passe o mouse no jogo','Hover in game'):pos(x,y),
      onclick:choose && !blocked?()=>choose({x,y}):undefined}, blocked?'◆':occupied?'?':pos(x,y)));
  }
  return grid;
}

function farmGoal(t, goal, openRelic, active) {
  const target=goal?.target || example(234);
  const seals=target.filter(r=>r.base==='Seal Relic').length;
  const full=goal?.full, read=goal?.covered>0;
  const items=goal?.parts || [];
  const group=action=>items.filter(p=>p.action===action).map(p=>p.pos).join(' · ');
  const metric=(label,value,sub)=>h('div',{},h('small',{},label),h('strong',{},value),h('small',{},sub));
  const swaps=group('swap'), moves=group('move'), retry=group('read');
  const shop=base=>btn('Trade · '+base+' 20%',()=>openRelic(base+' Relic',{relics:20}));
  const need=goal?.need && Object.entries(goal.need).map(([base,n])=>n+' × '+base.split(' ')[0]).join(' + ');
  return h('div',{class:'sk-fit sk-goal'},
    h('div',{},h('h3',{},t('Meta de 234%','234% target')),
      h('small',{},seals+' Seal · '+(9-seals)+' Urn · 20% '+t('cada','each')),grid({relics:target},t)),
    h('div',{},h('div',{class:'sk-goal-stats'},
      metric(t('Quantidade base','Base quantity'),read?num(goal.total)+'%':'—',
        full?(goal.total===180?t('Meta atingida','Target reached'):t('Faltam ','Missing ')+(180-goal.total)+t(' de 180',' of 180')):t('Parcial','Partial')),
      metric(t('Com Enchanted Urn','With Enchanted Urn'),read?num(goal.projected)+'%':'—',
        t('Projeção × 1,30','Projected × 1.30')),
      metric(t('Peças com 20%','Relics at 20%'),(goal?.perfect||0)+' / 9',
        (goal?.covered||0)+'/18 '+t('casas lidas','slots read'))),
      h('div',{class:'sk-meter'},h('i',{style:'width:'+((goal?.total||0)/1.8)+'%'})),
      goal?.observed!=null && h('p',{class:'sk-good'},t('Total lido no mapa','Total read on the map')+' · '+goal.observed+'%'),
      !full && goal?.observed==null && h('p',{},!active?t('Ligue o overlay e abra o Altar de Relíquias.','Start the overlay and open the Relic Altar.'):
        t('Passe o mouse em cada relíquia. Preencha os espaços livres ou corrija a grade abaixo.','Hover over each relic. Fill empty slots or correct the grid below.')),
      retry && h('p',{class:'sk-warning'},t('Releia ','Read again ')+retry),
      swaps && h('p',{class:'sk-bad'},t('Ordem de troca · ','Replacement order · ')+swaps),
      moves && h('p',{class:'sk-good'},t('Reaproveite em outra posição ','Move and reuse ')+moves),
      need && h('p',{},t('Para completar, faltam ','Still needed ')+need),
      full && goal.total===180 && goal.observed!==234 && h('p',{class:'sk-good'},t('Altar completo. Procure Enchanted Urn na prova.','Altar complete. Look for Enchanted Urn during the trial.')),
      h('small',{},t('Somente quantidade de relíquias deixadas por monstros conta. A bênção aumenta esse efeito em 30%.',
        'Only quantity of relics dropped by monsters counts. The boon increases the effect by 30%.')),
      h('div',{class:'sk-actions'},shop('Seal'),shop('Urn'))));
}

export function dashboard(t, send, openRelic) {
  const strip = h('div',{class:'sk-strip'});
  const actual = h('div',{class:'sk-actual'});
  const goalPanel = h('div',{});
  const list = h('div',{class:'sk-relic-list'});
  const effects = h('div',{class:'sk-buffs'});
  const editor = h('div',{class:'sk-adjust',hidden:true});
  let last = '', lastBuffs = '', lastStrip = '', client;
  function correct(r) {
    const point = pos(r.x,r.y);
    const type = h('select',{'aria-label':t('Base da relíquia','Relic base')},Object.keys(sizes)
      .filter(k=>r.x+sizes[k][0]<=5 && r.y+sizes[k][1]<=4 &&
        !(r.y===0 && r.x+sizes[k][0]===5) && !(r.x===0 && r.y+sizes[k][1]===4))
      .map(k=>h('option',{value:k+' Relic',selected:r.base===k+' Relic'},k+' Relic')));
    const mods = h('textarea',{rows:3, maxLength:960, value:(r.mods||[]).join('\n'),
      placeholder:t('Um modificador por linha','One modifier per line')});
    editor.hidden=false;
    fill(editor,h('b',{},t('Corrigir no Hideout','Edit in Hideout')+' · '+point), type, mods,
      h('div',{class:'sk-actions'},btn(t('Salvar','Save'),()=>{
        send({op:'relic',trialId:client,x:r.x,y:r.y,base:type.value,mods:mods.value.split('\n')});
        editor.hidden=true;
      }),r.base && btn(t('Esquecer','Forget'),()=>{
        send({op:'forget',trialId:client,x:r.x,y:r.y}); editor.hidden=true;
      }),btn(t('Cancelar','Cancel'),()=>{editor.hidden=true;})));
    type.focus();
  }
  const pick = h('select',{'aria-label':t('Montagem sugerida','Suggested setup')},
    h('option',{value:234},'4 Seal · 5 Urn · 234%'),
    ['4 Seal · 2 Urn · 2 Tapestry','6 Seal · 2 Tapestry','8 Seal · 1 Urn'].map((name,i)=>h('option',{value:4+i*2},name)));
  const target = h('div',{});
  pick.onchange=()=>fill(target,grid({relics:example(pick.value)},t));
  pick.onchange();
  const layout = h('div',{class:'sk-fit'},h('div',{},h('h3',{},t('Exemplo de encaixe','Layout example')),pick,target),
    h('div',{},h('h3',{},t('Farm de relíquias','Relic farming')),
      h('p',{},t('Priorize quantidade de relíquias e velocidade. Se estiver perdendo muita Honra, reforce a resistência primeiro.',
        'Prioritise relic quantity and speed. If you lose too much Honour, improve Honour resistance first.')),
      h('p',{},t('Na loja, procure Enchanted Urn e Hare Foot. Evite Orb of Negation e Forgotten Traditions.',
        'Look for Enchanted Urn and Hare Foot at the merchant. Avoid Orb of Negation and Forgotten Traditions.')),
      h('small',{},t('Filtro para o baú em inglês','English stash filter')),
      h('code',{},'"of relics|honour res|movement speed|additional choice"'),
      h('p',{},t('Uma relíquia mágica aceita até dois mods. Com um só, use Augmentation. Annulment remove um ao acaso. Chaos exige um item raro.',
        'Magic relics take two mods. Use Augmentation for the second. Annulment removes a random mod. Chaos requires a rare item.'))));
  const panel = h('section',{class:'sk-trial'},goalPanel,h('div',{class:'sk-fit'},h('div',{},actual,editor),list),effects,
    h('details',{class:'sk-sample'},h('summary',{},t('Encaixes para 4, 6 ou 8 Seal e dicas de craft','4, 6 or 8 Seal layouts and crafting tips')),layout));
  function update(data) {
    const run = data.run;
    if(!run) return;
    const {hud:a,altar:b,honourPct:pct,stale,times,boons,afflictions,relicEffects} = run;
    if(client!==run.id) { editor.hidden=true; client=run.id; }
    const signature=JSON.stringify([a,pct,stale,times.current,times.water,times.floor,times.gold,data.state,data.kind]);
    const n=v=>v==null?'—':num(v);
    if(lastStrip!==signature){
      lastStrip=signature;
      const stat=(label,value,detail,extra)=>h('div',{},h('small',{},label),h('strong',{},value),extra,h('small',{},detail));
      const hint=data.state.honour!=null ? t('Manual','Manual')+' '+data.state.honour+'%' :
        pct==null?t('Leia a barra em combate','Read the bar in combat'): (stale?t('Antiga · ','Old · '):'')+timestamp(times.current);
      const water = data.kind === 'shop' ? null : data.state.water;
      fill(strip,stat(t('Honra','Honour'),pct==null && data.state.honour!=null ? data.state.honour+'%' : n(a.current)+' / '+n(a.maximum)+(pct!=null?' · '+pct+'%':''),
        hint+(a.resistance!=null?' · Res '+a.resistance+'%':''),h('div',{class:'sk-meter'},h('i',{style:'width:'+(pct??data.state.honour??0)+'%'}))),
        stat(t('Água sagrada','Sacred Water'),n(water??(data.kind==='shop'?data.water:a.water)),water!=null||data.source==='manual'?'Manual':timestamp(times.water)),
        stat(t('Chaves','Keys'),['bronze','silver','gold'].map(key=>h('b',{class:'sk-key '+key},n(a[key]))),
          t('Bronze · Prata · Ouro','Bronze · Silver · Gold')),
        stat(t('Andar','Floor'),n(data.state.autoFloor?a.floor:data.state.floor)+' / 4',data.state.autoFloor?timestamp(times.floor):'Manual'));
    }
    const key=JSON.stringify([b,data.kind,data.active]);
    if(key!==last) {
      last=key;
      fill(goalPanel,farmGoal(t,b.goal,openRelic,data.active));
      const missing = !b.seen && !b.cells.length;
      const unknown=b.cells.length - b.relics.reduce((n,r)=>{const [w,height]=sizes[r.base.split(' ')[0]];return n+w*height;},0);
      fill(actual,h('h3',{},t('Altar observado','Observed altar')),
        h('small',{},missing?t('Aguardando leitura','Awaiting scan'):n(b.cells.length)+t(' / 18 casas · ',' / 18 slots · ')+n(b.relics.length)+t(' identificadas',' identified')),
        grid(b,t,correct),h('small',{},t('Clique na origem da peça para corrigir.','Click the starting cell to edit.')),
        b.previous && h('details',{},h('summary',{},t('Montagem anterior','Previous setup')),grid(b.previous,t)));
      const rows=b.relics.map(r=>({...r,filters:fromAltar(r.base,r.mods),
        part:b.goal?.parts.find(p=>p.x===r.x && p.y===r.y)}));
      const action={keep:t('Manter','Keep'),swap:t('Trocar','Replace'),move:t('Mover','Move'),read:t('Reler','Read again')};
      const totals=rows.reduce((bag,r)=>{
        for(const [key,n] of Object.entries(r.filters)) bag[key]=(bag[key]||0)+n;
        return bag;
      },{});
      const labels={relics:t('Relíquias','Relics'),speed:t('Velocidade','Speed'),resistance:t('Res. Honra','Honour res.'),honour:t('Honra máx.','Max Honour')};
      const bonuses=Object.keys(labels).filter(k=>totals[k]).map(k=>labels[k]+' +'+totals[k]+'%');
      fill(list,h('h3',{},t('Relíquias no altar','Slotted relics')),
        bonuses.length>0 && h('small',{},t('Soma dos mods reconhecidos','Sum of recognised mods')+' · '+bonuses.join(' · ')),
        b.empty && h('p',{class:'sk-warning'},t('O altar aparece vazio. Se as peças sumiram após um portal, volte à seleção e entre no mesmo personagem antes de confirmar.',
          'The altar looks empty. If relics disappeared after a portal, return to character selection and log back in before confirming.')),
        !b.empty && (missing || unknown>0) && h('p',{},t('Deixe a grade visível e passe o mouse sobre cada peça no jogo. “?” indica uma casa ocupada ainda sem identificação.',
          'Show the grid and hover over each item in game. “?” marks an occupied slot with no identified relic.')),
        rows.map(r=>h('div',{class:'sk-piece'},h('div',{},h('b',{},pos(r.x,r.y)+' · '+(r.name||r.base)),
          r.part && h('strong',{class:'sk-tag '+r.part.action},action[r.part.action]+
            (r.part.value==null?'':' · '+r.part.value+'%')),
          r.manual && h('small',{},'Manual'),r.mods.length?r.mods.map(s=>h('small',{},s)):h('small',{},t('Mods pendentes','Mods unread'))),
          btn('Trade · '+(Object.keys(r.filters).length===1?'1 mod':Object.keys(r.filters).length+' mods'),()=>openRelic(r.base,r.filters)))),
        !b.relics.length && h('p',{},t('Durante a prova, abra o mapa e passe o mouse no ícone de relíquias no canto inferior esquerdo para ler os bônus.',
          'During a trial, open the map and hover over the relic icon at the bottom left to read the bonuses.')));
    }
    const buffKey=JSON.stringify([boons,afflictions,relicEffects]);
    if(lastBuffs!==buffKey){
      lastBuffs=buffKey;
      const group=(name,rows,cls)=>h('div',{},h('small',{},name),rows.length?rows.map(s=>h('div',{class:cls},s)):'—');
      fill(effects,group(t('Efeitos lidos no mapa','Map relic effects'),relicEffects,'sk-reward'),
        group(t('Bênçãos lidas','Scanned boons'),boons,'sk-good'),group(t('Aflições lidas','Scanned afflictions'),afflictions,'sk-bad'),
        (boons.length+afflictions.length+relicEffects.length>0) && btn(t('Limpar efeitos lidos','Clear scanned effects'),()=>send({op:'clearEffects'})));
    }
  }
  return {strip,panel,update};
}
