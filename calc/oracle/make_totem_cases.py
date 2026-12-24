import sys,os,re,json
from pathlib import Path
R=Path('C:/PoE2/poe2-synergy-finder');C=R/'calc'
sys.path.insert(0,str(C/'oracle'));import parity
os.chdir(R);sys.path.insert(0,str(R))
from src.lab import Lab
d=json.load(open(C/'gamedata/1.0/skills.json',encoding='utf8'));SK=d['skills'];SK=SK if isinstance(SK,dict) else {s['id']:s for s in SK}
G=d['gems'];G=list(G.values()) if isinstance(G,dict) else G
def gem(n): return [g for g in G if g['name']==n and not SK[g['granted_effect_id']].get('support')][0]
def effects(n):
  g=gem(n);l=[g['granted_effect_id']]+(g.get('additional_granted_effect_ids') or [])
  o=[int(x) for x in g.get('granted_effect_display_order') or [] if x<len(l)]
  l=[l[x] for x in o]+[x for i,x in enumerate(l) if i not in o]
  return [i for i in l if not SK[i].get('support') and SK[i]['stat_sets']]
W={'besta':'Rarity: NORMAL\nTense Crossbow\nTense Crossbow','maca':'Rarity: NORMAL\nWooden Club\nWooden Club','espada':'Rarity: NORMAL\nShortsword\nShortsword','espada2':'Rarity: NORMAL\nCorroded Longsword\nCorroded Longsword',None:None}
F='Speed HitChance CritChance CritMultiplier AverageDamage AverageHit TotalDPS CombinedDPS TotalDotDPS ManaCost ManaPerSecondCost Cooldown Duration HitSpeed ChannelTime FiringRate BoltCount EffectiveBoltCount ChanceToReloadInstantly ChanceToNotConsumeAmmo TotalFiringTime ReloadRate ReloadTime EffectiveReloadTime TotemLife TotemLifeMod TotemEnergyShield TotemBlockChance TotemArmour TotemDurationMod TotemDuration ProjectileCount AreaOfEffectRadius PhysicalHitAverage FireHitAverage ColdHitAverage LightningHitAverage ChaosHitAverage'.split()
T=[]
def c(name,gemname,part=1,w=None,cl='Warrior',lv=60,gl=14,sup=(),mods=None,nota='',q=0,first=None,full=False):
  T.append(dict(name='totem-'+name,gem=gemname,part=part,w=w,cl=cl,lv=lv,gl=gl,sup=sup,mods=mods,nota=nota,q=q,first=first,full=full))
M='Mercenary'
for n,s in(('Explosive Shot','explosive-shot'),):
  for p in(1,2,3): c(f'{s}-p{p}',n,p,'besta',M)
c('explosive-shot-fresh-clip','Explosive Shot',2,'besta',M,sup=['Fresh Clip'],nota='o "more" por virote recarregado nos ultimos 8 s le a propria recarga')
c('explosive-shot-recarga','Explosive Shot',1,'besta',M,q=20,mods='30% increased Crossbow Reload Speed\n15% increased Attack Speed\n+2 to maximum number of loaded Bolts\n20% chance when you Reload a Crossbow to be immediate',nota='velocidade de recarga, virotes a mais e recarga instantanea')
c('rapid-shot','Rapid Shot',1,'besta',M);c('rapid-shot-rapid-clip','Rapid Shot',1,'besta',M,sup=['Rapid Clip'],nota='contador de 4 s')
c('rapid-shot-ammo-conservation','Rapid Shot',1,'besta',M,sup=['Ammo Conservation I'],nota='chance de nao gastar virote')
for n in('Armour Piercing Rounds','Galvanic Rounds','High Velocity Rounds','Fragmentation Rounds','Permafrost Bolts','Incendiary Shot','Ice Shards','Glacial Bolt','Hailstorm Rounds','Shockburst Shards','Stormblast Bolts','Siege Cascade','Plasma Blast'):
  c(n.lower().replace(' ','-'),n,1,'besta',M)
c('plasma-blast-explosao','Plasma Blast',2,'besta',M);c('gas-grenade','Gas Grenade',1,'besta',M,nota='ataque com recarga nao mostra a media')
for n in('Fire Trap','Cluster Trap','Freezing Trap','Null Trap','Concussive Trap','Electrocution Trap','Shrapnel Trap'): c(n.lower().replace(' ','-'),n)
c('fire-trap-arremesso','Fire Trap',2);c('fire-trap-suportes','Fire Trap',1,sup=['Calculated Traps','Fire Mastery'],mods='40% increased Trap Damage\n20% increased Trap Throwing Speed\n30% increased Cooldown Recovery Rate')
c('freezing-trap-fragmentos','Freezing Trap',3)
for p in(1,2,3): c(f'siege-ballista-p{p}','Siege Ballista',p,'besta',M)
c('artillery-ballista','Artillery Ballista',2,'besta',M)
c('siege-ballista-suportes','Siege Ballista',2,'besta',M,sup=['Hardy Totems I','Urgent Totems II'],mods='50% increased Totem Life\n30% increased Totem Duration\n40% increased Totem Damage\n+20% to Totem Block Chance',nota='vida, duracao e velocidade de totem')
for p in(2,3): c(f'shockwave-totem-p{p}','Shockwave Totem',p,'maca')
c('burning-effigy','Burning Effigy',2);c('burning-effigy-totem','Burning Effigy',1);c('dark-effigy','Dark Effigy',2)
c('spell-totem-arc','Arc',1,sup=['Spell Totem']);c('spell-totem-fireball','Fireball',1,sup=['Spell Totem'],mods='25% increased Totem Life')
c('ancestral-earthquake','Earthquake',1,'maca',sup=['Ancestral Warrior Totem']);c('mortar-explosive-grenade','Explosive Grenade',1,'besta',M,sup=['Mortar Cannon'])
for p in(1,2,3): c(f'cyclone-p{p}','Cyclone',p,'espada2',nota='golpe, discos de areia e ondas de sangue')
c('cyclone-discos-duracao','Cyclone',2,'espada',mods='50% increased Skill Effect Duration\n20% increased Attack Speed')
c('archmage-arc','Arc',1,first=('Archmage',14),cl='Sorceress',lv=80,mods='+800 to maximum Mana',nota='o custo a mais do Archmage: 1% do Mana maximo por ponto, arredondado para cima')
c('ignora-resistencia-fogo','Fireball',1,sup=['Fire Penetration II'],nota='support que faz ignorar a resistencia a fogo')
c('sorte-fisica','Boneshatter',1,'maca',mods='30% chance for Physical Damage with Hits to be Lucky\n30% chance for Damage with Hits to be Lucky')
c('full-dps-siege-ballista','Siege Ballista',2,'besta',M,full=True,nota='Full DPS soma a colocacao (0) e o tiro')
c('full-dps-fire-trap','Freezing Trap',1,full=True,nota='Full DPS soma a trap, os fragmentos e o arremesso')
out=[];bad=[]
only=sys.argv[1:]
with Lab() as lab:
  for t in T:
    if only and not any(o in t['name'] for o in only): continue
    skills=[{'gems':[{'name':t['gem'],'level':t['gl'],'quality':t['q']}]+[{'name':s,'level':1,'quality':0} for s in t['sup']]}]
    if t['first']: skills.append({'gems':[{'name':t['first'][0],'level':t['first'][1],'quality':0}]})
    cfg={'enemyLevel':t['lv'],'enemyIsBoss':'None'}
    b={'class':t['cl'],'level':t['lv'],'skills':skills,'main':{'group':1,'part':t['part']},'config':cfg}
    b['items']=([{'slot':'Weapon 1','text':W[t['w']]}] if t['w'] else [])
    if t['mods']: b['items'].append({'slot':'Ring 1','text':'Rarity: RARE\nTest Loop\nSapphire Ring\nItem Level: 80\nImplicits: 0\n'+t['mods']})
    if not b['items']: del b['items']
    if t['full']: b['full_dps']=[{'group':1}]
    lab.new_build(b['class'],b['level'],None,nodes=[])
    for i in b.get('items',[]): lab.equip(i['slot'],i['text'])
    gs=[lab.group([(g['name'],g['level'],g['quality']) for g in s['gems']]) for s in skills]
    lab.config(cfg)
    p=t['part'];ai=1
    for e in effects(t['gem']):
      n=len(SK[e]['stat_sets'])
      if p<=n: break
      p-=n;ai+=1
    lab.select(gs[0],ai)
    x=lab.export_xml().replace('enableGlobal2="false"','enableGlobal2="true"')
    gid=gem(t['gem'])['granted_effect_id']
    m=re.search(r'<Skill [^>]*>(?=\s*<Gem [^>]*skillId="'+gid+')',x);x=x.replace(m[0],re.sub(r'mainActiveSkill="[^"]*"',f'mainActiveSkill="{ai}"',m[0]),1);assert f'mainActiveSkill="{ai}"' in x
    if p>1:
      m=re.search(r'(<Gem [^>]*skillId="'+gid+r'"[^>]*?)/>',x)
      x=x.replace(m[0],m[1]+f'><StatSetIndex grantedEffect="{e}" index="{p}"/><StatSetCalcsIndex grantedEffect="{e}" index="{p}"/></Gem>',1)
    if t['full']:
      m=re.search(r'<Skill [^>]*>(?=\s*<Gem [^>]*skillId="'+gid+')',x);n=re.sub(r' includeInFullDPS="[^"]*"','',m[0]).replace('<Skill ','<Skill includeInFullDPS="true" ')
      x=x.replace(m[0],n,1)
    lab.load_xml(x,t['name'])
    f=F+(['FullDPS','FullDotDPS'] if t['full'] else [])
    st=lab.stats(f)
    st={k:v for k,v in st.items() if k in f and isinstance(v,(int,float)) and not isinstance(v,bool)}
    fields=[k for k in f if k in st]
    if not st.get('TotemLife'): 
      for k in('TotemDuration',):
        if k in fields and st[k]==0: fields.remove(k)
    nota=f"{t['gem']} parte {t['part']} ({e}, statSet {p})"+(': '+t['nota'] if t['nota'] else '')+'; medido no PoB 0.27.0 com a skill ativa e o statSet daquele efeito'
    case={'name':t['name'],'nota':nota,'build':b,'fields':fields}
    out.append(case)
    gold={'pob':parity.pob_version(),'fields':{k:st[k] for k in fields},'minion':{},'build':b}
    path=C/'oracle/golden'/(t['name']+'.json')
    tracked=False
    path.write_text(json.dumps(gold,ensure_ascii=False,indent=1,sort_keys=True)+'\n',encoding='utf-8')
    print(t['name'],len(fields),st.get('AverageDamage'),st.get('TotemLife'),st.get('FullDPS'))
if not only: (C/'oracle/cases/56-totem-trap-besta.json').write_text(json.dumps(out,ensure_ascii=False,indent=1)+'\n',encoding='utf-8')
