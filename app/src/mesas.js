/* ---------- todas las mesas se ven entre sí ---------- */
// El dueño, 17/12/2026: "Buscar la forma de que todas las mesas nos podamos ver nuestros datos entre sí (busca no volver a hacer vitalis
// un laberinto de información), que sea casi una red social colectiva." Eligió entre capturas (18/12/2026): un interruptor
// "mi mesa · todas las mesas" adentro de equipo → la mesa, y un chat de todo el piso (chat.js, kind 'floor'). Se ven las mesas y sus agentes;
// lo ven todos. Nunca: sueldo, agenda, turnos, descuentos ni leads. El detalle, en docs/claude/mesas.md.
let lmTodas=false,pisoSel='',pisoC={},pisoAsk=0,pisoHoy=null,pisoHoyAsk=0,pisoVer=0;
const pisoBusy={};
const pisoChat=()=>chats.find(c=>c.kind==='floor'&&!c._old);
const pisoOk=()=>!!pisoChat()&&!isDirector(); // la base ya tiene todo el piso (piso_20261218.sql): si no, no se ofrece nada de esto
const mesaCorta=n=>String(n||'').replace(/^team\s+/i,'').trim()||'mesa';
const pisoMesa=uid=>{const p=pisoPpl&&pisoPpl.p[uid];return p?p.team_id:isMember(uid)||(botU&&uid===botU.id)?profile.team_id:''};
const pisoMesaNom=tid=>{const t=pisoPpl&&pisoPpl.t[tid];return t?mesaCorta(t.name):tid===profile.team_id&&teamInfo&&teamInfo.name?mesaCorta(teamInfo.name):''};
const pisoGente=()=>pisoPpl?Object.keys(pisoPpl.p).filter(u=>!pisoPpl.p[u].bot):members.filter(m=>m.active).map(m=>m.id);
const pisoSub=n=>{const k=pisoPpl?Object.keys(pisoPpl.t).length:0;return (k?plural(k,'mesa')+' · ':'')+plural(n,'persona')};
const mesaChip=tid=>{const n=pisoMesaNom(tid);return n?`<span class="ch-mesa keep${tid===profile.team_id?' mia':''}">${esc(n)}</span>`:''};
const pisoChip=uid=>mesaChip(pisoMesa(uid));
// quién es quién: una vez cada 6 horas (queda guardado en la compu); si aparece alguien que no conozco, de nuevo (una vez por minuto como mucho)
async function pisoPplLoad(force){
  if(!pisoOk())return;
  if(!pisoPpl){const c=local.get('piso',null);if(c&&c.at&&c.p&&c.t){pisoPpl=c;chatSig=''}} // lo guardado, al toque
  if(!ready)return;
  if(pisoPpl&&!force&&Date.now()-pisoPpl.at<6*36e5)return;
  if(Date.now()-pisoAsk<6e4)return;pisoAsk=Date.now();
  try{
    const r=await Q(sb.rpc('piso_people'));if(!r||!r.people)return;
    const p={},t={};for(const x of r.people)p[x.id]={name:x.name,team_id:x.team_id,role:x.role,bot:!!x.bot};for(const x of r.teams||[])t[x.id]={name:x.name,slug:x.slug};
    pisoPpl={at:Date.now(),p,t};local.set('piso',pisoPpl);chatSig='';pisoVer++;refresh();
  }catch(e){}
}
// la franja de "hoy" del chat: los FTDs de hoy por mesa (la versión corta de piso_mesas), cada 5 min como mucho
async function pisoHoyLoad(force){
  if(!ready||!pisoOk()||quieto())return;
  const te=todayS();if(pisoHoy&&pisoHoy.d!==te)pisoHoy=null;
  if(Date.now()-pisoHoyAsk<(force?20e3:LM_TTL))return;pisoHoyAsk=Date.now();
  try{const r=await Q(sb.rpc('piso_mesas',{d1:te,d2:te,solo_ftd:true}));if(r&&r.teams){pisoHoy={d:te,teams:r.teams};pisoVer++;if(cur==='chat')V.chat.render({})}}catch(e){}
}
function pisoHoyHTML(){
  if(!pisoHoy||pisoHoy.d!==todayS())return '';
  const L=pisoHoy.teams.filter(t=>t.ftd>0),n=L.reduce((a,t)=>a+t.ftd,0);
  return `<button type="button" class="ch-piso" data-piso="hoy" title="Ver todas las mesas"><b>hoy</b>${L.length?L.map(t=>`<span><span class="keep">${esc(mesaCorta(t.name))}</span> <b>${t.ftd}</b></span>`).join('<i>·</i>'):'<span>todavía sin FTDs en el piso</span>'}<span class="grow"></span><span class="d">${n?`el piso lleva ${plural(n,'FTD','FTDs')} · `:''}ver las mesas ›</span></button>`;
}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-piso]');if(!b||!pisoOk())return;e.preventDefault();lmTodas=true;pisoSel='';lmP={k:b.dataset.piso==='hoy'?'dia':'mes',d:''};go('lamesa')});

/* ----- equipo → la mesa → todas las mesas ----- */
function pisoLoad(R){
  const k=R.from+'|'+R.to;if(pisoBusy[k])return pisoBusy[k];
  return pisoBusy[k]=(async()=>{
    try{const d=await Q(sb.rpc('piso_mesas',{d1:R.from,d2:R.to}));pisoC[k]={at:Date.now(),d}}
    catch(e){pisoC[k]={at:Date.now(),d:(pisoC[k]||{}).d||null,err:true}} // un pedido que falla no se repite hasta que venza
    finally{delete pisoBusy[k]}
    return pisoC[k];
  })();
}
// el interruptor de arriba de la mesa (solo si la base ya lo tiene)
const pisoSw=()=>pisoOk()?`<div class="seg lm-sw" role="group" aria-label="Qué mesas"><button type="button" data-lmm="0"${lmTodas?'':' class="on"'}>mi mesa</button><button type="button" data-lmm="1"${lmTodas?' class="on"':''}>todas las mesas</button></div>`:'';
function pisoRender(R,b,again){
  const k=R.from+'|'+R.to,c=pisoC[k],viejo=!c||Date.now()-c.at>LM_TTL;
  pisoPplLoad();
  if(!c||(!c.d&&viejo)){b.innerHTML='<section class="card"><div class="p-empty">Trayendo las mesas…</div></section>';pisoLoad(R).then(again);return}
  if(!c.d){b.innerHTML='<section class="card"><div class="p-empty">No pude traer las mesas. Probá de nuevo en un rato.</div></section>';return}
  const op=openKeys(b);b.innerHTML=pisoHTML(c.d,R);reopen(b,op);pisoChart(c.d,R);
  if(viejo&&!quieto())pisoLoad(R).then(again); // lo guardado al toque; lo nuevo, después
}
function pisoHTML(d,R){
  const mia=profile.team_id,no='<span class="d">—</span>',mes=R.k==='mes';
  const T=d.teams.map(t=>({...t,con:!!(t.ftd||t.reg||t.calls)})).sort((a,b)=>(b.con?1:0)-(a.con?1:0)||b.ftd-a.ftd||String(a.name).localeCompare(String(b.name)));
  const con=T.filter(t=>t.con),sum=k=>con.reduce((a,t)=>a+(+t[k]||0),0);
  const F=sum('ftd'),L=sum('late'),reg=sum('reg'),dep=sum('dep'),calls=sum('calls'),cd=sum('call_days'),hayTg=mes&&T.some(t=>+t.target>0),tg=hayTg&&con.length&&con.every(t=>+t.target>0)?sum('target'):0; // el target del piso solo si todas las mesas con datos tienen el suyo
  const yo=T.find(t=>t.id===mia),pos=yo&&yo.con?con.filter(t=>t.ftd>yo.ftd).length:-1; // el puesto: cuántas mesas tienen más FTDs (las empatadas comparten puesto)
  const cr=(a,b)=>b?`<b>${pct(a/b)}</b> <span class="d">${a} de ${b}</span>`:no,ll=(a,b)=>b?String(Math.round(a/b)):no;
  const K=kpi('FTDs del piso',String(F),`${tg?`de ${tg} · `:''}${F-L} new · ${L} late${d.resto?` · y ${d.resto} más que no ${d.resto===1?'es':'son'} de estas mesas`:''}`,'hero')+
    kpi('tu mesa',pos>=0&&con.length>1?`${pos+1}ª`:yo?String(yo.ftd):'—',pos>=0&&con.length>1?`de ${con.length} mesas · ${plural(yo.ftd,'FTD','FTDs')}`:pos>=0?'la única con datos por ahora':'todavía sin números en vitalis')+
    kpi('depositaron',reg?pct(dep/reg):'—',reg?`${dep} de ${reg} news del piso`:'sin news')+
    kpi('llamadas por agente',cd?String(Math.round(calls/cd)):'—',cd?'por día, en promedio':'sin llamadas contadas');
  const bar=t=>{const p=+t.target>0?t.ftd/t.target:null;return p==null?no:`<span class="pm-tg"><span class="bar"><i style="width:${Math.min(100,Math.round(p*100))}%"></i></span><b>${Math.round(p*100)}%</b></span>`};
  const row=t=>`<tr data-pm="${esc(t.id)}" tabindex="0" class="${t.id===mia?'lm-me':''}${pisoSel===t.id?' on':''}${t.con?'':' pm-off'}"><td><span class="eq-who">${avatar(mesaCorta(t.name))}<b class="keep">${esc(t.name)}</b>${t.id===mia?' <span class="d pm-yo">tu mesa</span>':''}</span></td><td class="keep">${t.leader?esc(t.leader):no}</td>
    ${t.con?`<td class="r"><b>${t.ftd}</b>${t.late?` <span class="d">${t.late} late</span>`:''}</td>${hayTg?`<td class="r">${bar(t)}</td>`:''}<td class="r">${cr(t.dep,t.reg)}</td><td class="r">${ll(t.calls,t.call_days)}</td>`:`<td class="d" colspan="${hayTg?4:3}">todavía no carga sus números en vitalis</td>`}</tr>`;
  const tabla=`<section class="card tr-c lm-t pm-t" id="pmMesas"><div class="card-h"><h3>mesa contra mesa</h3><span class="p-sub">${esc(R.lab)} · tocá una mesa para ver quién vende ahí</span></div>
    <div class="p-tablewrap"><table class="pt tr-t"><thead><tr><th>mesa</th><th>team leader</th><th class="r" title="FTDs en el período (también los late)">FTDs</th>${hayTg?'<th class="r" title="cuánto lleva de su target del mes">de su target</th>':''}<th class="r" title="de los news del período, cuántos depositaron">depositaron</th><th class="r" title="llamadas por agente y por día, en promedio">llamadas por agente</th></tr></thead>
    <tbody>${T.map(row).join('')}</tbody>${con.length>1?`<tfoot><tr><td><b>todo el piso</b></td><td></td><td class="r"><b>${F}</b>${L?` <span class="d">${L} late</span>`:''}</td>${hayTg?`<td class="r">${tg?bar({ftd:F,target:tg}):no}</td>`:''}<td class="r">${cr(dep,reg)}</td><td class="r">${ll(calls,cd)}</td></tr></tfoot>`:''}</table></div></section>`;
  const sel=pisoSel&&T.find(t=>t.id===pisoSel),P=d.people.filter(p=>!sel||p.team_id===sel.id),top=P.slice(0,10),mas=P.slice(10);
  const pr=(p,i)=>`<tr${p.id===me?' class="lm-me"':''}><td>${i+1}</td><td><span class="eq-who">${avatar(p.name)}<span class="keep">${esc(p.name)}</span></span></td><td>${mesaChip(p.team_id)||`<span class="ch-mesa keep">${esc(mesaCorta((T.find(t=>t.id===p.team_id)||{}).name))}</span>`}</td><td class="r"><b>${p.ftd}</b></td><td class="r">${p.ftd-p.late}</td><td class="r">${p.late}</td></tr>`;
  const ph='<thead><tr><th>#</th><th>agente</th><th>mesa</th><th class="r">FTDs</th><th class="r">new</th><th class="r">late</th></tr></thead>';
  const quien=`<section class="card lm-q" id="pmQuien"><div class="card-h"><h3>quién vende en el piso</h3><span class="p-sub">${sel?`solo <span class="keep">${esc(sel.name)}</span>`:`los primeros de ${plural(con.length,'mesa')}`}</span>${sel?'<span class="grow"></span><button type="button" class="btn sm" data-pm="">ver todas</button>':''}</div>
    ${top.length?`<div class="p-tablewrap"><table class="pt">${ph}<tbody>${top.map(pr).join('')}</tbody></table></div>${mas.length?`<details class="ger-d" data-k="pm-mas"><summary>${plural(mas.length,'más','más')}</summary><div class="p-tablewrap"><table class="pt">${ph}<tbody>${mas.map((p,i)=>pr(p,i+10)).join('')}</tbody></table></div></details>`:''}`:'<div class="p-empty">Sin FTDs en este período.</div>'}</section>`;
  const dias=R.k==='dia'?'':`<section class="card" id="pmDias"><div class="card-h"><h3>FTDs por día</h3><div class="legend"><span><i class="sw s1"></i>tu mesa</span><span><i class="sw s2"></i>las otras mesas</span></div></div><div class="chart" id="pmChart"></div></section>`;
  return `<div class="kpis">${K}</div>${tabla}<div class="${dias?'an-grid':''}">${quien}${dias}</div>`;
}
function pisoChart(d,R){
  const el=$('#pmChart');if(!el)return;
  const bd={};for(const x of d.days){const o=bd[x.d]||(bd[x.d]={a:0,b:0});if(x.t===profile.team_id)o.a+=x.n;else o.b+=x.n}
  const end=R.k==='mes'?monthEnd(R.from.slice(0,7)):addDays(R.from,6),data=[];
  for(let x=R.from;x<=end;x=addDays(x,1)){const o=bd[x]||{a:0,b:0},dw=parseYMD(x).getDay();data.push({lab:R.k==='mes'?String(+x.slice(8,10)):DIAL[dw].slice(0,3),a:o.a,b:o.b,d:x,dw,labC:dw===0||dw===6?'color-mix(in srgb,var(--dim) 55%,transparent)':''})}
  colChart(el,data,{h:210,capMin:18,int:true,label:'FTDs por día: tu mesa y las otras',empty:'Sin FTDs en este período.',
    tip:x=>({title:`${DIAL[x.dw]} ${dm(x.d)}`,rows:[{v:String(x.a+x.b),l:'FTDs del piso'},{key:'var(--s1)',v:String(x.a),l:'tu mesa'},{key:'var(--s2)',v:String(x.b),l:'las otras mesas'}]})});
}
