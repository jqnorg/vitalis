/* ---------- todas las mesas se ven entre sí ---------- */
// El dueño, 17/12/2026: "Buscar la forma de que todas las mesas nos podamos ver nuestros datos entre sí (busca no volver a hacer vitalis
// un laberinto de información), que sea casi una red social colectiva." Eligió entre capturas (18/12/2026): un interruptor
// "mi mesa · todas las mesas" adentro de equipo → la mesa, y un chat de todo el piso (chat.js, kind 'floor'). Se ven las mesas y sus agentes;
// lo ven todos. Nunca: sueldo, agenda, turnos, descuentos ni leads. El detalle, en docs/claude/mesas.md.
let lmTodas=false,pisoSel='',pisoC={},pisoAsk=0,pisoHoy=null,pisoHoyAsk=0,pisoVer=0;
const pisoBusy={},pisoNoSe=new Set(),pisoNoEsta=new Set(); // pisoNoEsta: pregunté por esa persona y la base no la trae (la dieron de baja, o a su mesa)
const pisoChat=()=>chats.find(c=>c.kind==='floor'&&!c._old);
const pisoOk=()=>!!pisoChat()&&!isDirector(); // la base ya tiene todo el piso (piso_20261218.sql): si no, no se ofrece nada de esto
const mesaCorta=n=>String(n||'').replace(/^team\s+/i,'').trim()||'mesa';
const pisoMesa=uid=>{const p=pisoPpl&&pisoPpl.p[uid];return p?p.team_id:isMember(uid)||(botU&&uid===botU.id)?profile.team_id:''};
const pisoMesaNom=tid=>{const t=pisoPpl&&pisoPpl.t[tid];return t?mesaCorta(t.name):tid===profile.team_id&&teamInfo&&teamInfo.name?mesaCorta(teamInfo.name):''};
const pisoMesaNm=uid=>{const p=pisoPpl&&pisoPpl.p[uid],t=p&&pisoPpl.t[p.team_id];return t?t.name:''}; // el nombre entero de la mesa de alguien ("Team Toty")
const pisoOtras=()=>!pisoPpl?[]:Object.keys(pisoPpl.p).map(id=>({id,...pisoPpl.p[id]})).filter(p=>!p.bot&&p.team_id!==profile.team_id&&p.id!==me&&p.role!=='director').map(p=>({...p,mesa:pisoMesaNm(p.id)})).sort((a,b)=>a.mesa.localeCompare(b.mesa)||a.name.localeCompare(b.name)); // la gente de las otras mesas, por mesa (para escribirle en privado)
const pisoGente=()=>pisoPpl?Object.keys(pisoPpl.p).filter(u=>!pisoPpl.p[u].bot):members.filter(m=>m.active).map(m=>m.id);
const pisoSub=n=>{const k=pisoPpl?Object.keys(pisoPpl.t).length:0;return (k?plural(k,'mesa')+' · ':'')+plural(n,'persona')};
const mesaChip=tid=>{const n=pisoMesaNom(tid);return n?`<span class="ch-mesa keep${tid===profile.team_id?' mia':''}">${esc(n)}</span>`:''};
const pisoChip=uid=>mesaChip(pisoMesa(uid));
const pisoLider=t=>(pisoPpl&&Object.keys(pisoPpl.p).find(u=>pisoPpl.p[u].team_id===t.id&&pisoPpl.p[u].role==='leader'&&pisoPpl.p[u].name===t.leader))||''; // el team leader de una mesa (piso_mesas trae solo su nombre)
// quién es quién: una vez cada 6 horas (queda guardado en la compu). Si aparece alguien que no conozco (uid), se pide ya, una vez por
// persona (pisoNoSe); sin eso, un pedido forzado por minuto como mucho.
let pisoPplBusy=false,pisoOtra=false;
async function pisoPplLoad(force,uid){
  if(!pisoOk())return;
  if(!pisoPpl){const c=local.get('piso',null);if(c&&c.at&&c.p&&c.t){pisoPpl=c;chatSig=''}} // lo guardado, al toque
  if(!ready)return;
  pisoPfProbe();
  const nuevo=!!uid&&!pisoNoSe.has(uid);if(uid)pisoNoSe.add(uid);
  if(pisoPpl&&!force&&Date.now()-pisoPpl.at<6*36e5)return;
  if(pisoPplBusy){if(nuevo)pisoOtra=true;return} // hay un pedido en curso que puede ser de antes de que existiera: otro al terminar
  if(!nuevo&&Date.now()-pisoAsk<6e4)return;
  pisoAsk=Date.now();pisoPplBusy=true;
  try{
    const r=await Q(sb.rpc('piso_people'));if(!r||!r.people)return;
    const p={},t={};for(const x of r.people)p[x.id]={name:x.name,team_id:x.team_id,role:x.role,bot:!!x.bot};for(const x of r.teams||[])t[x.id]={name:x.name,slug:x.slug};
    for(const u of pisoNoSe)if(p[u])pisoNoEsta.delete(u);else pisoNoEsta.add(u);
    pisoPpl={at:Date.now(),p,t};local.set('piso',pisoPpl);chatSig='';pisoVer++;refresh();
  }catch(e){}
  finally{pisoPplBusy=false;if(pisoOtra){pisoOtra=false;pisoAsk=0;pisoPplLoad(true)}}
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

/* ----- el perfil de alguien de otra mesa (18/12/2026: "tiene que ser como una red social. cada mención a un nombre es un perfil") -----
   Lo mismo que ya se ve entre mesas: nombre, mesa, rol y sus FTDs (piso_perfil, perfil_piso_20261218.sql). Nunca montos, leads, sueldo, turnos ni agenda. */
// La app se fija si la base ya lo tiene (como dedOk o foldOk): mientras no, los nombres de otra mesa quedan como texto. Una vez que está,
// queda anotado en la compu y no pregunta más; mientras no esté, pregunta cada media hora como mucho (un pedido liviano, con mi propio perfil).
let pisoPfOk=false,pisoPfTry=0;
const pisoPfHay=()=>pisoPfOk||(pisoPfOk=!!local.get('pisoPf1',false));
async function pisoPfProbe(){
  if(pisoPfHay()||quieto()||Date.now()-pisoPfTry<30*6e4)return;pisoPfTry=Date.now();
  const te=todayS();
  try{const r=await Q(sb.rpc('piso_perfil',{uid:me,d1:te,d2:te}));if(r&&r.id){pisoPfOk=true;local.set('pisoPf1',true);chatSig='';pisoVer++;refresh()}}catch(e){}
}
const pisoPf={},pisoPfBusy={}; // por persona: {at,d}; se vacía cuando Vitalis anota un FTD en el piso (chat.js)
function pisoPfLoad(uid){
  const c=pisoPf[uid];if(c&&Date.now()-c.at<LM_TTL)return Promise.resolve(c.d);
  if(pisoPfBusy[uid])return pisoPfBusy[uid]; // dos toques seguidos: un solo pedido
  const te=todayS(),m1=te.slice(0,8)+'01',d14=addDays(te,-13);
  return pisoPfBusy[uid]=(async()=>{
    let d=null;
    try{const r=await Q(sb.rpc('piso_perfil',{uid,d1:d14<m1?d14:m1,d2:te}));d=r&&r.id?r:null}catch(e){} // la base todavía no lo tiene, o no pudo: quedan el nombre y la mesa
    pisoPf[uid]={at:Date.now(),d};delete pisoPfBusy[uid];return d;
  })();
}
function pisoPfNums(d){
  const te=todayS(),ws=weekStart(te),ym=te.slice(0,7),D=d.days||[],sum=f=>D.filter(f).reduce((a,x)=>a+x.n,0);
  const k=(lb,v,s2)=>`<div class="kpi"><div class="lb">${esc(lb)}</div><div class="v">${v}</div><div class="s">${s2}</div></div>`;
  const mes=MES[new Date().getMonth()],Mes=mes[0].toUpperCase()+mes.slice(1);
  if(d.role==='leader'&&!d.total)return {k:k('Su mesa en '+mes,d.mesa_mes,'FTDs')+k('Puesto de su mesa',d.mesa_mes?`${d.mesa_pos}º`:'—',d.mesa_mes?`de ${plural(d.mesas,'mesa')}`:'sin FTDs todavía'),days:null};
  const lt=D.filter(x=>x.d.slice(0,7)===ym).reduce((a,x)=>a+x.late,0);
  const n=d.last?Math.round((parseYMD(te)-parseYMD(d.last))/864e5):null,lastTxt=n==null?'—':n<=0?'hoy':n===1?'ayer':`hace ${n} días`;
  const days=[];for(let i=13;i>=0;i--){const x=addDays(te,-i),o=D.find(y=>y.d===x)||{n:0,late:0},dt=parseYMD(x);days.push({lab:String(dt.getDate()),d:dt.getDate(),m0:dt.getMonth()+1,dw:dt.getDay(),a:o.n-o.late,b:o.late,labC:dt.getDay()===0||dt.getDay()===6?'color-mix(in srgb,var(--dim) 55%,transparent)':''})}
  return {days,k:k('Hoy',sum(x=>x.d===te),'FTDs')+k('Esta semana',sum(x=>x.d>=ws&&x.d<=te),'FTDs')+k(Mes,d.mes,'FTDs'+(lt?` · ${lt} late`:''))
    +k('Puesto en su mesa',d.pos_mesa?`${d.pos_mesa}º`:'—',d.pos_mesa?`de ${d.de_mesa}`:'sin FTDs todavía')+k('Puesto en el piso',d.pos_piso?`${d.pos_piso}º`:'—',d.pos_piso?`de ${d.de_piso}`:'sin FTDs todavía')+k('Último FTD',lastTxt,`${plural(d.total,'FTD')} en total`)};
}
function pisoPerfil(uid){
  const open=d0=>{
    const p=(pisoPpl&&pisoPpl.p[uid])||d0||{},name=p.name||'—',tid=p.team_id,f=name.split(/\s+/)[0];
    const body=`<div class="pf pf-piso">
      <div class="pf-h"><span class="av xl" style="--h:${avHue(name)}" aria-hidden="true">${esc(initials(name))}</span><div><h2 class="keep">${esc(name)}</h2><p>${esc(roleTxt(p.role))} ${mesaChip(tid)}</p></div></div>
      <div id="ppNums"><div class="p-empty">Trayendo sus números…</div></div>
      <div class="pf-acts">${dmPisoOk()&&uid!==me?`<button type="button" class="btn pri" data-ppa="dm">Mensaje</button>`:`<button type="button" class="btn pri" data-ppa="piso">Escribirle en todo el piso</button>`}<button type="button" class="btn" data-ppa="mesa">Ver su mesa</button></div>
      <p class="note">De otra mesa se ven los FTDs. Lo demás es de cada mesa.</p>
    </div>`;
    modal({ruta:{perfil:uid},title:'Perfil',wide:true,body,onOpen:api=>{
      const fill=d=>{const el=api.q('#ppNums');if(!el||!el.isConnected)return;
        if(!d){el.innerHTML='<div class="p-empty">Ahora no puedo traer sus números.</div>';return}
        const N=pisoPfNums(d);
        el.innerHTML=`<div class="pf-k">${N.k}</div>${N.days?'<div class="pf-ch"><div class="lb">FTDs de los últimos 14 días <span class="pf-lg"><span class="sw"></span>new <span class="sw s2"></span>late</span></div><div id="ppChart"></div></div>':''}`;
        if(N.days)colChart(api.q('#ppChart'),N.days,{h:150,capMin:14,int:true,minTop:3,label:'FTDs por día, últimos 14 días',empty:'Sin FTDs en estos 14 días.',
          tip:x=>({title:`${DIAL[x.dw]} ${z(x.d)}/${z(x.m0)}`,rows:[{v:String(x.a+x.b),l:'FTDs'},{key:'var(--s1)',v:String(x.a),l:'new'},{key:'var(--s2)',v:String(x.b),l:'late'}]})});
      };
      if(d0)fill(d0);else pisoPfLoad(uid).then(fill);
      api.box.addEventListener('click',e=>{const b=e.target.closest('[data-ppa]');if(!b)return;
        if(b.dataset.ppa==='mesa'){api.close();lmTodas=true;pisoSel=tid||'';go('lamesa');return}
        if(b.dataset.ppa==='dm'){if(b.disabled)return;b.disabled=true;B.chatDm(uid).then(id=>{b.disabled=false;if(id){api.close();go('chat',{chat:id})}});return} // el privado entre mesas (dm_piso_20261218.sql)
        const c=pisoChat();if(!c)return;const t=chatDrafts[c.id]||'';
        if(!(' '+t+' ').includes(' @'+f+' '))chatDrafts[c.id]=(t?t.replace(/\s*$/,' '):'')+'@'+f+' ';
        api.close();go('chat',{chat:c.id});
        setTimeout(()=>{const i=$('#chIn');if(i&&chatCur===c.id){i.value=chatDrafts[c.id]||'';growIn(i);i.focus()}},60);
      });
    }});
  };
  if(pisoPpl&&pisoPpl.p[uid]){if(!pisoPpl.p[uid].bot)open(null);return}
  pisoPfLoad(uid).then(d=>{if(d)open(d)}); // todavía no sé quién es (una dirección pegada): abre solo si la base lo conoce
}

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
  // alguien que vende y todavía no sé quién es (entró hoy a otra mesa): pido de nuevo quién es quién, una vez por persona, así su nombre se puede tocar
  const nuevos=pisoPpl&&c&&c.d?(c.d.people||[]).filter(p=>!pisoPpl.p[p.id]&&p.team_id!==profile.team_id&&!pisoNoSe.has(p.id)):[]; // los de mi mesa que ya no están no cuentan
  for(const p of nuevos.slice(1))pisoNoSe.add(p.id);
  pisoPplLoad(nuevos.length>0,nuevos.length?nuevos[0].id:'');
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
  const row=t=>`<tr data-pm="${esc(t.id)}" tabindex="0" class="${t.id===mia?'lm-me':''}${pisoSel===t.id?' on':''}${t.con?'':' pm-off'}"><td><span class="eq-who">${avatar(mesaCorta(t.name))}<b class="keep">${esc(t.name)}</b>${t.id===mia?' <span class="d pm-yo">tu mesa</span>':''}</span></td><td class="keep">${t.leader?nmB(pisoLider(t),esc(t.leader)):no}</td>
    ${t.con?`<td class="r"><b>${t.ftd}</b>${t.late?` <span class="d">${t.late} late</span>`:''}</td>${hayTg?`<td class="r">${bar(t)}</td>`:''}<td class="r">${cr(t.dep,t.reg)}</td><td class="r">${ll(t.calls,t.call_days)}</td>`:`<td class="d" colspan="${hayTg?4:3}">todavía no carga sus números en vitalis</td>`}</tr>`;
  const tabla=`<section class="card tr-c lm-t pm-t" id="pmMesas"><div class="card-h"><h3>mesa contra mesa</h3><span class="p-sub">${esc(R.lab)} · tocá una mesa para ver quién vende ahí</span></div>
    <div class="p-tablewrap"><table class="pt tr-t"><thead><tr><th>mesa</th><th>team leader</th><th class="r" title="FTDs en el período (también los late)">FTDs</th>${hayTg?'<th class="r" title="cuánto lleva de su target del mes">de su target</th>':''}<th class="r" title="de los news del período, cuántos depositaron">depositaron</th><th class="r" title="llamadas por agente y por día, en promedio">llamadas por agente</th></tr></thead>
    <tbody>${T.map(row).join('')}</tbody>${con.length>1?`<tfoot><tr><td><b>todo el piso</b></td><td></td><td class="r"><b>${F}</b>${L?` <span class="d">${L} late</span>`:''}</td>${hayTg?`<td class="r">${tg?bar({ftd:F,target:tg}):no}</td>`:''}<td class="r">${cr(dep,reg)}</td><td class="r">${ll(calls,cd)}</td></tr></tfoot>`:''}</table></div></section>`;
  const sel=pisoSel&&T.find(t=>t.id===pisoSel),P=d.people.filter(p=>!sel||p.team_id===sel.id),top=P.slice(0,10),mas=P.slice(10);
  const pr=(p,i)=>`<tr${p.id===me?' class="lm-me"':''}><td>${i+1}</td><td><span class="eq-who"${pfA(p.id)}>${avatar(p.name)}<span class="keep">${esc(p.name)}</span></span></td><td>${mesaChip(p.team_id)||`<span class="ch-mesa keep">${esc(mesaCorta((T.find(t=>t.id===p.team_id)||{}).name))}</span>`}</td><td class="r"><b>${p.ftd}</b></td><td class="r">${p.ftd-p.late}</td><td class="r">${p.late}</td></tr>`;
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
