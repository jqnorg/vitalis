/* ============================================================
   Equipo (trafico.js): la mesa y qué filtrar. Nació como la solapa Tráfico ("necesito un análisis del tráfico (news) de ayer
   para el teamleader…") y el 2/12/2026 se juntó con la sección Campañas en "la mesa". Desde el 17/12/2026 son dos páginas con
   el mismo período (día · semana · mes): la mesa, de la gente, y qué filtrar, de las campañas (más abajo, y en docs/claude/equipo.md).
   Sale de lo que ya hay: crm_clients (los registrados en el período con un agente de la mesa), las ventas (`team`) y el piso
   (`floor`). Lo que tardaron en gestionarse (newSpeed), en qué quedaron y, en palabras, lo que hay que mirar (trWords).
   ============================================================ */
let trDay='',trC={}; // día → {rows, at, busy, ok}; 'b:'+día → los 10 días de trabajo anteriores
let trInfo={at:0,list:[]};
const TR_BASE=10;  // días de trabajo antes, para comparar
const TR_MIN=8;    // con menos news de una campaña, un país o un afiliador, no se saca nada
const trPc=v=>v==null?'—':nf(v*100,v>0&&v<0.1?1:0)+'%';
const trBaseDays=d=>{const o=[];let x=d;for(let k=0;k<40&&o.length<TR_BASE;k++){x=addDays(x,-1);if(habil(x))o.push(x)}return o};
const trMine=r=>!isArch(r.brand)&&!!convOwner(r); // news de la mesa: con un agente de la mesa
const trHour=r=>{const h=parseInt(String(r.reg||'').slice(11,13),10);return h>=0&&h<24?h:null};
const trInHours=r=>{const h=trHour(r);return h!=null&&h>=9&&h<18}; // en horario: lo que entra de noche espera a la mañana
async function trFetch(key,from,to,force,ttl){
  if(!sb)return;
  const c=trC[key]||(trC[key]={rows:[],at:0,busy:null,ok:false});if(c.busy)return c.busy;
  if(!force&&c.ok&&(Date.now()-c.at<ttl||quieto()))return; // quieta: con lo que ya tiene
  c.busy=(async()=>{try{
    const base=()=>sb.from('crm_clients').select(CRM_COLS).neq('brand',ARCH).gte('reg',from).lte('reg',to+' 23:59').order('client_id');
    const rows=await crmPage(base,30000);Object.assign(c,{rows:rows.map(C2X),at:Date.now(),ok:true});
  }catch(e){c.at=Date.now()}finally{c.busy=null}})(); // si falla (base caída, sin red) queda lo que había y no se vuelve a pedir hasta que venza: sin esto, la mesa abierta reintentaba sin parar
  return c.busy;
}
const trLoad=(d,force)=>trFetch(d,d,d,force,5*6e4); // hoy también cada 5 min (12/12/2026, cuota de salida: era cada minuto)
const trBaseLoad=(d,force)=>{const B=trBaseDays(d);return B.length?trFetch('b:'+d,B[B.length-1],B[0],force,30*6e4):Promise.resolve()};
const trOk=d=>!!(trC[d]&&trC[d].ok)&&(!trBaseDays(d).length||!!(trC['b:'+d]&&trC['b:'+d].ok));
let trInfoP=null;
function trInfoLoad(){ // el mínimo y qué ve de cada campaña (campaign_info): uno a la vez, y si falla queda lo que había
  if(Date.now()-trInfo.at<10*6e4||typeof ficOk!=='undefined'&&ficOk===false)return Promise.resolve();
  if(trInfoP)return trInfoP;
  return trInfoP=(async()=>{try{const l=await crmPage(()=>sb.from('campaign_info').select('*').order('aff').order('camp').order('country'),5000).catch(()=>null);trInfo={at:Date.now(),list:Array.isArray(l)?l:trInfo.list}}catch(e){trInfo.at=Date.now()}finally{trInfoP=null}})();
}
function trInfoBump(){trInfo.at=0;try{const p=$('#hotPop');if(p&&!p.hidden)hotPopDraw()}catch(e){}} // alguien cargó o cambió un anuncio: se vuelve a pedir
const trInfoStale=()=>Date.now()-trInfo.at>10*6e4&&(typeof ficOk==='undefined'||ficOk!==false); // (sin la tabla no se vuelve a pedir: si no, se redibuja sin parar)
const trInfoOf=(aff,cp,pais)=>{const k=comboKey(aff,cp,pais),L=trInfo.list.filter(i=>comboKey(i.aff,i.camp,i.country)===k),t=profile&&profile.team_id,mine=L.filter(i=>!t||i.team_id===t); // primero el de mi mesa y el que tiene mínimo
  return mine.find(i=>i.min_amount)||mine[0]||L.find(i=>i.min_amount)||L[0]||null};

// los números de un grupo de news: cuántos, cuántos depositaron (el mismo día o después), en qué quedaron y cuánto tardaron en gestionarse
const TR0=()=>({n:0,reg:0,at:0,dep:0,nw:0,lt:0,grp:{},sp:[],spIn:[],slow:0,rate:0,med:null});
function trGroup(rows,keyOf,labelOf){
  const S=soldIdx(),m=new Map();
  for(const r of rows){
    const k=keyOf(r);if(k==null)continue;
    let g=m.get(k);if(!g)m.set(k,g=Object.assign(TR0(),{k,l:labelOf(r),r0:r}));
    const f=S.get(ckey(r.brand,r.id)),paid=!!f||paidCrm(r),grp=cgOf(r,paid);
    g.n++;g.reg++;g.grp[grp]=(g.grp[grp]||0)+1;if(paid||llamado(r))g.at++;
    if(paid){g.dep++;const same=f?!isLate(f):!!(r.ftd&&r.ftd.slice(0,10)===regDay(r));if(same)g.nw++;else g.lt++}
    const s=newSpeed(r);if(s!=null){g.sp.push(s);if(trInHours(r)){g.spIn.push(s);if(s>5)g.slow++}}
  }
  for(const g of m.values()){g.rate=g.n?g.dep/g.n:0;g.med=g.sp.length?quant(g.sp,.5):null}
  return m;
}
const TR_K={
  camp:[r=>comboKey(r.aff,r.camp,r.country),r=>campTxt(r.aff,r.camp,r.country)],
  pais:[r=>norm(paisOf(r.country)),r=>paisOf(r.country)||'sin país'],
  aff:[r=>norm(String(r.aff||'').trim()),r=>String(r.aff||'').trim()||'sin afiliador'],
  ag:[r=>convOwner(r),r=>memberName(convOwner(r))],
  hora:[r=>trHour(r),r=>z(trHour(r))+' h'],
};
function trCalc(d){
  const R=((trC[d]||{}).rows||[]).filter(r=>regDay(r)===d&&trMine(r));
  const BD=new Set(trBaseDays(d)),BR=((trC['b:'+d]||{}).rows||[]).filter(r=>BD.has(regDay(r))&&trMine(r));
  const T={d,R,BR,bdays:new Set(BR.map(regDay)).size};
  T.tot=trGroup(R,()=>'t',()=>'').get('t')||TR0();T.btot=trGroup(BR,()=>'t',()=>'').get('t')||TR0();
  for(const [k,[kf,lf]] of Object.entries(TR_K)){T[k]=[...trGroup(R,kf,lf).values()].sort((a,b)=>b.n-a.n||b.dep-a.dep);T['b'+k]=trGroup(BR,kf,lf)}
  T.avg=T.bdays?BR.length/T.bdays:null;T.days=1;
  T.F=team.filter(f=>f.date===d&&!isArch(f.brand)); // los FTDs de la mesa ese día (también los late de días anteriores)
  return T;
}
const trB=(T,k,g)=>(T['b'+k]&&T['b'+k].get(g.k))||null;
const trCmp=b=>b&&b.n>=20&&b.dep>0; // con qué comparar: 20 news o más en los 10 días y algún depósito

// lo que hay que mirar, en palabras (al team leader: "que lo llamen", no "llamalo")
function trWords(T,tl=true){
  const L=[],t=T.tot,b=T.btot,hoy=T.d===todayS(),bt_=T.btxt||`en los ${TR_BASE} días de trabajo antes`,days=T.days||1;
  const add=(w,c,ic,txt)=>L.push({w,c,ic,t:txt});
  if(!t.n)return L;
  // la conversión del día, contra los 10 días anteriores
  {const bt=b.n?b.rate:null,lo=bt!=null&&t.rate<bt*.7,hi=bt!=null&&t.rate>=bt*1.3&&t.dep>=2;
    add(10,lo?'urg':hi?'an-ok':'inf',lo?'alerta':hi?'check':'diana',`depositaron ${t.dep} de ${t.n} news (${trPc(t.rate)})${t.dep?`: ${t.nw} el mismo día${t.lt?` y ${t.lt} después`:''}`:''}${bt!=null?`. ${bt_}, ${trPc(bt)}`:''}.`)}
  // el volumen
  if(T.avg){const per=t.n/days,dv=(per-T.avg)/T.avg;if(Math.abs(dv)>=.15)add(8,'inf','cliente',`entraron ${t.n} news${days>1?` (${Math.round(per)} por día)`:''}, ${pct(Math.abs(dv))} ${dv>0?'más':'menos'} que ${bt_.replace(/^en /,'')} (${Math.round(T.avg)} por día).`)}
  // las campañas que anduvieron y las que no
  for(const g of T.camp.filter(g=>g.dep>=2).sort((a,b)=>b.dep-a.dep||b.rate-a.rate).slice(0,2))
    add(9+g.dep,'an-ok','check',`${g.l}: ${g.dep} de ${g.n} depositaron (${trPc(g.rate)}). es la que mejor anduvo: que llamen primero los news de ahí.`);
  for(const g of T.camp.filter(g=>g.n>=TR_MIN&&!g.dep).slice(0,2)){const bb=trB(T,'camp',g);
    add(6+g.n/10,'urg','alerta',`${g.l}: ${g.n} news y ningún depósito${bb&&bb.n>=TR_MIN?`; ${bt_}, ${bb.dep} de ${bb.n} (${trPc(bb.rate)})`:''}.`)}
  // países y afiliadores contra lo que suelen dar
  for(const [k,nm] of [['pais','país'],['aff','afiliador']])for(const g of T[k].filter(g=>g.n>=TR_MIN)){const bb=trB(T,k,g);if(!trCmp(bb))continue;
    const who=k==='pais'?g.l:`el afiliador ${g.l}`;
    if(g.rate<bb.rate*.5)add(5+g.n/20,'urg','alerta',`${who} convirtió ${trPc(g.rate)} (${g.dep} de ${g.n}); suele convertir ${trPc(bb.rate)}.`);
    else if(g.dep>=2&&g.rate>=bb.rate*1.5)add(5+g.dep,'an-ok','check',`${who} convirtió ${trPc(g.rate)} (${g.dep} de ${g.n}); suele convertir ${trPc(bb.rate)}.`)}
  // lo que tardaron en gestionarse (en horario: lo que entra de noche espera a la mañana)
  {const sl=T.ag.filter(g=>g.slow).sort((a,b)=>b.slow-a.slow),ns=sl.reduce((a,g)=>a+g.slow,0),nin=T.ag.reduce((a,g)=>a+g.spIn.length,0);
    if(ns>=3)add(7,'urg','turnos',`${ns} news tardaron más de 5 min en gestionarse${tl?`: ${sl.slice(0,5).map(g=>`${first(g.k)} ${g.slow}`).join(', ')}${sl.length>5?'…':''}`:''}.`);
    else if(nin>=10&&!ns)add(4,'an-ok','check',`todos los news en horario se gestionaron antes de los 5 min${t.med!=null?` (mediana ${minTxt2(t.med)})`:''}.`)}
  for(const g of T.aff.filter(g=>g.spIn.length>=3)){const md=quant(g.spIn,.5);if(md>5)add(6,'urg','turnos',`los news de ${g.l} tardaron ${minTxt2(md)} en gestionarse (mediana, en horario).`)}
  {const late=T.R.filter(r=>{const h=trHour(r);return h!=null&&h>=18}),sp=late.map(newSpeed).filter(x=>x!=null);
    if(late.length>=3)add(3,'inf','turnos',`${late.length} news entraron después de las 18${sp.length?`: tardaron ${minTxt2(quant(sp,.5))} en gestionarse`:''}.`)}
  // la hora con más tráfico
  {const H=[...T.hora].sort((a,b)=>b.n-a.n)[0];if(H&&H.n>=10)add(3,'inf','turnos',`la hora con más tráfico fue a las ${H.k} (${H.n} news${H.dep?`, ${H.dep} depositaron`:', ninguno depositó'}).`)}
  // todavía en New (hoy)
  if(hoy&&t.grp.new)add(11,'urg','cliente',`${plural(t.grp.new,'news sigue','news siguen')} en New sin gestionar.`);
  // campañas con tráfico y sin el anuncio cargado
  {const sin=T.camp.filter(g=>g.n>=TR_MIN&&!trInfoOf(g.r0.aff,g.r0.camp,g.r0.country));
    if(sin.length&&trInfo.at&&trInfo.list.length)add(2,'inf','info',`sin el mínimo ni el anuncio cargados: ${sin.slice(0,3).map(g=>g.l).join('; ')}${sin.length>3?'…':''}. se cargan en qué filtrar, tocando la campaña.`)}
  return L.sort((a,b)=>b.w-a.w).slice(0,9);
}

/* ---------- lo que comparten las tablas ---------- */
const trDayTxt=d=>`${d===todayS()?'hoy · ':d===ayerDate()?'ayer · ':''}${DIAL[parseYMD(d).getDay()]} ${dm(d)}`;
function trStep(d,dir){let x=d;for(let k=0;k<20;k++){x=addDays(x,dir);if(x>todayS())return d;if(habil(x)||x===todayS()||extraDays.has(x))return x}return d} // para en los días de trabajo y en el sábado, domingo o feriado que se trabajó (extraDays, home.js): sin el botón "ayer", es la forma de llegar a ese día
function trList(items){
  return `<div class="mv">${items.map(x=>`<div class="mv-i ${x.c}"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-${x.ic}"/></svg></div><div><div class="tt">${esc(x.t)}</div></div><div class="ac"></div></div>`).join('')}</div>`;
}
function trLeg(g){return `<div class="lq-leg">${CG.filter(([k])=>g.grp[k]).map(([k,l])=>`<span><i class="cg-${k}"></i>${esc(l)} <b>${g.grp[k]}</b></span>`).join('')}</div>`}
function trHours(T){
  if(!T.hora.length)return '';
  const hs=T.hora.map(g=>g.k),h0=Math.min(...hs),h1=Math.max(...hs),mx=Math.max(...T.hora.map(g=>g.n)),by=new Map(T.hora.map(g=>[g.k,g]));
  const cols=[];for(let h=h0;h<=h1;h++){const g=by.get(h)||TR0();
    cols.push(`<div class="hi-h" title="${h}:00 · ${plural(g.n,'news','news')}${g.dep?` · ${g.dep} depositaron`:''}"><b class="tr-n">${g.n||''}</b><i style="height:${Math.round(g.n/mx*76)}%">${g.dep?`<u style="height:${Math.round(g.dep/g.n*100)}%"></u>`:''}</i><span>${h}</span></div>`)}
  return `<h4 class="tr-h4">a qué hora entraron <span class="d">(la hora del registro · en verde, los que depositaron)</span></h4>
    <div class="hi-hours tr-hours" style="grid-template-columns:repeat(${h1-h0+1},1fr)">${cols.join('')}</div>`;
}

/* ---------- equipo: la mesa y qué filtrar (17/12/2026) ----------
   El dueño: "Busquemos ahora la forma de compactar y optimizar toda la otra información. Por ejemplo la de equipo". Entre tres capturas
   eligió "A · tres solapas": la mesa · qué filtrar · gestión, con el piso como bloque de qué filtrar y gerencia repartida (docs/claude/equipo.md).
   Antes eran ocho solapas (la mesa, el piso, gestión, gerencia, ventas, leads, filtros, radar) con cuatro selectores de período distintos.
   Un solo período para las dos páginas: día · semana · mes con ‹ › (lmP). Los países (lmPais) y "ver por" (lmVer) son de qué filtrar.
   - la mesa (V.lamesa): la gente. FTDs contra el target, lo que hay que mirar, FTDs por día y "quién vende" (lmQuien: lo que eran la tabla por
     agente de la mesa, la de gerencia y el ranking de gestión). Abajo, filas que se abren: venta por venta, leads new por día, el embudo,
     el pronóstico del mes y la curva del agente nuevo.
   - qué filtrar (V.filtrar): las campañas. Ahora (el 🔥) y a qué hora, todas las campañas (lmTable: campaña · afiliador · país, con copiar),
     el piso (piso.js), nacen y se apagan, y filas: lo más vendido para copiar (filtros.js), días de cobro, afiliadores que maduran tarde, lead quality.
   Cada grupo contra su "antes" (el día: los 10 días de trabajo anteriores; la semana: la anterior; el mes: el anterior). Nada nuevo en la base:
   el embudo y lead quality salen de los news que la página ya trajo (T.R), sin otra consulta. */
let lmP={k:'mes',d:''},lmVer='camp',lmPais='';
const LM_VER=[['camp','campaña'],['aff','afiliador'],['pais','país']];
function lmRange(){
  const te=todayS();
  if(lmP.k==='dia'){const d=lmP.d||te;return {k:'dia',d,from:d,to:d,key:d,lab:trDayTxt(d),btxt:`en los ${TR_BASE} días de trabajo antes`}}
  if(lmP.k==='semana'){const ws=weekStart(lmP.d||te),we=minDate(addDays(ws,6),te);return {k:'semana',from:ws,to:we,key:ws+'|'+we,lab:`semana del ${dm(ws)}${we>ws?` al ${dm(we)}`:''}`,bfrom:addDays(ws,-7),bto:addDays(ws,-1),btxt:'la semana anterior'}}
  const ym=(lmP.d||te).slice(0,7),pm=ymStep(ym,-1),to=minDate(monthEnd(ym),te);
  return {k:'mes',from:ym+'-01',to,key:ym+'-01|'+to,lab:mLong(ym),bfrom:pm+'-01',bto:monthEnd(pm),btxt:`en ${mLong(pm)}`};
}
const LM_TTL=5*6e4; // los news del período se vuelven a pedir cada 5 min como mucho (también con hoy adentro: antes era cada minuto y bajaba el mes entero; la base está al límite)
function lmLoad(R,force){
  const ttl=LM_TTL,base=R.k==='dia'?trBaseLoad(R.d,force):trFetch('b:'+R.key,R.bfrom,R.bto,force,30*6e4);
  return Promise.all([trFetch(R.key,R.from,R.to,force,ttl),base,trInfoLoad()]);
}
const lmOk=R=>!!(trC[R.key]&&trC[R.key].ok)&&((R.k==='dia'&&!trBaseDays(R.d).length)||!!(trC['b:'+R.key]&&trC['b:'+R.key].ok));
function lmCalc(R,pa=''){ // pa: el país elegido (solo en qué filtrar)
  const inP=c=>!pa||paisOf(c)===pa,inR=d=>d>=R.from&&d<=R.to,BD=R.k==='dia'?new Set(trBaseDays(R.d)):null;
  const rows=((trC[R.key]||{}).rows||[]).filter(r=>inR(regDay(r))&&trMine(r)&&inP(r.country));
  const BR=((trC['b:'+R.key]||{}).rows||[]).filter(r=>{const d=regDay(r);return (BD?BD.has(d):d>=R.bfrom&&d<=R.bto)&&trMine(r)&&inP(r.country)});
  const T={d:R.k==='dia'?R.d:'',R:rows,BR,bdays:new Set(BR.map(regDay)).size,days:R.k==='dia'?1:Math.max(1,new Set(rows.map(regDay)).size),btxt:R.btxt,pa};
  T.tot=trGroup(rows,()=>'t',()=>'').get('t')||TR0();T.btot=trGroup(BR,()=>'t',()=>'').get('t')||TR0();
  for(const [k,[kf,lf]] of Object.entries(TR_K)){T[k]=[...trGroup(rows,kf,lf).values()].sort((a,b)=>b.n-a.n||b.dep-a.dep);T['b'+k]=trGroup(BR,kf,lf)}
  T.avg=T.bdays?BR.length/T.bdays:null;
  T.F=team.filter(f=>inR(f.date)&&!isArch(f.brand)&&inP(f.country)); // los FTDs de la mesa (también los late de registros anteriores)
  T.P=floor.filter(f=>inR(f.date)&&!isArch(f.brand)&&inP(f.country)); // los de las otras mesas (el piso)
  T.FA=team.filter(f=>inR(f.date)&&inP(f.country)); // todas las ventas de la mesa, también las de Trade24Seven (archivo): "la mesa cuenta todo", igual que el target y el sueldo. Es lo que usa la página la mesa
  T.hoy=R.to>=todayS();
  return T;
}
// el período, igual en las dos páginas: día · semana · mes y ‹ › (para ver ayer: día y ‹)
function lmPer(R){
  const te=todayS(),nextOk=R.k==='dia'?R.d<te:R.to<te;
  return `<div class="seg" role="group" aria-label="Período">${[['dia','día'],['semana','semana'],['mes','mes']].map(([k,l])=>`<button type="button" data-lmp="${k}"${R.k===k?' class="on"':''}>${l}</button>`).join('')}</div>
    <span class="ger-m"><button type="button" class="ib" data-lmd="-1" aria-label="Anterior">‹</button><b>${esc(R.lab)}</b><button type="button" class="ib" data-lmd="1" aria-label="Siguiente"${nextOk?'':' disabled'}>›</button></span>`;
}
function lmStep(dir){
  const te=todayS(),R=lmRange();
  if(R.k==='dia'){const nd=trStep(R.d,dir);if(nd>=addDays(te,-90))lmP={k:'dia',d:nd};return}
  if(R.k==='semana'){const nd=addDays(R.from,7*dir);if(nd<=te&&nd>=addDays(te,-120))lmP={k:'semana',d:nd};return}
  const ym=ymStep(R.from.slice(0,7),dir);if(ym<=te.slice(0,7)&&ym>=ymStep(te.slice(0,7),-12))lmP={k:'mes',d:ym+'-01'};
}
function lmBarClick(e){ // los botones del período, los países y "ver por": devuelve si tocó alguno
  const t=e.target;
  const p=t.closest('[data-lmp]');if(p){lmP={k:p.dataset.lmp,d:''};return true}
  const st=t.closest('[data-lmd]');if(st){lmStep(+st.dataset.lmd);return true}
  const vb=t.closest('[data-lmv]');if(vb){lmVer=vb.dataset.lmv;return true}
  const pa=t.closest('[data-lmpa]');if(pa){lmPais=pa.dataset.lmpa;return true}
  return false;
}
// los FTDs por grupo: la misma clave que los news (campaña, país, afiliador, agente)
const LM_FK={camp:f=>comboKey(f.aff,f.camp,f.country),pais:f=>norm(paisOf(f.country)),aff:f=>norm(String(f.aff||'').trim()),ag:f=>f.uid};
const LM_FL={camp:f=>campTxt(f.aff,f.camp,f.country),pais:f=>paisOf(f.country)||'sin país',aff:f=>String(f.aff||'').trim()||'sin afiliador',ag:f=>memberName(f.uid)};
function lmCount(L,key){const o=new Map();for(const f of L){const x=key(f);if(x==null||x==='')continue;const c=o.get(x)||{n:0,nw:0,lt:0,f};c.n++;if(isLate(f))c.lt++;else c.nw++;o.set(x,c)}return o}

/* ---------- la mesa: quién vende ---------- */
function lmQuien(T,R){
  const FM=lmCount(T.FA,LM_FK.ag),no='<span class="d">—</span>';
  if(!isLeader()){ // el agente: quién vende (sin la conversión ni la velocidad de los demás)
    const L=[...FM].map(([uid,c])=>({uid,...c})).sort((a,b)=>b.n-a.n||b.nw-a.nw);
    return `<section class="card lm-q"><div class="card-h"><h3>quién vende</h3><span class="p-sub">FTDs de la mesa en el período</span></div>${L.length?`<div class="p-tablewrap"><table class="pt"><thead><tr><th>#</th><th>agente</th><th class="r">FTDs</th><th class="r">new</th><th class="r">late</th></tr></thead><tbody>${L.map((x,i)=>`<tr${x.uid===me?' class="lm-me"':''}><td>${i+1}</td><td><span class="eq-who"${pfA(x.uid)}>${avatar(memberName(x.uid))}${esc(memberName(x.uid))}</span></td><td class="r"><b>${x.n}</b></td><td class="r">${x.nw}</td><td class="r">${x.lt}</td></tr>`).join('')}</tbody></table></div>`:'<div class="p-empty">Todavía nadie vendió en este período.</div>'}</section>`;
  }
  // team leader y admin: cada agente con sus FTDs, su conversión, lo que tarda en llegar al new, su ritmo y (en el mes que corre) dónde cierra
  const te=todayS(),mesNow=R.k==='mes'&&R.from.slice(0,7)===te.slice(0,7),day=+te.slice(8,10),pOk=mesNow&&isMgmt()&&!!proj(0,day);
  const NG=new Map(T.ag.map(g=>[g.k,g])),A=gerAgents(),ids=new Set([...A.map(m=>m.id),...FM.keys(),...NG.keys()]);
  const RR={k:R.k==='dia'&&R.from===te?'hoy':R.k},rm=rmoRows[R.from+'|'+R.to]||[];
  const L=[...ids].filter(Boolean).map(uid=>{const f=FM.get(uid)||{n:0,nw:0,lt:0};return {uid,name:memberName(uid),f,g:NG.get(uid),c:convPeriod(R.from,R.to,uid),rmo:rmoOf(uid,RR,rm)}})
    .sort((a,b)=>b.f.n-a.f.n||(b.c.rate||0)-(a.c.rate||0)||a.name.localeCompare(b.name));
  if(!L.length)return `<section class="card lm-q"><div class="card-h"><h3>quién vende</h3></div><div class="p-empty">Sin agentes en la mesa.</div></section>`;
  const cr=c=>c.rate==null?no:`<b>${pct(c.rate)}</b> <span class="d">${c.ftd} de ${c.leads}</span>`;
  const spd=g=>g&&g.spIn.length?`${minTxt2(quant(g.spIn,.5))}${g.slow?` <span class="d hot" title="más de 5 min">${g.slow}</span>`:''}`:no;
  const cie=n=>{const p=n?proj(n,day):null;return p?`<b>${p.mid}</b>${p.hi>p.lo?` <span class="d">${p.lo}–${p.hi}</span>`:''}`:no}; // sin ventas no hay qué proyectar
  const deadAll=L.filter(x=>x.rmo).map(x=>x.rmo.dead),dAvg=deadAll.length?deadAll.reduce((a,b)=>a+b,0)/deadAll.length:null,ln=T.FA.filter(isLate).length;
  const row=x=>`<tr data-lmk="${esc(String(x.uid))}" data-lml="${esc(x.name)}" tabindex="0"${x.uid===me?' class="lm-me"':''}><td><span class="eq-who">${avatar(x.name)}${esc(x.name)}</span></td>
    <td class="r"><b>${x.f.n}</b>${x.f.lt?` <span class="d">${x.f.lt} late</span>`:''}</td><td class="r">${cr(x.c)}</td><td class="r">${spd(x.g)}</td><td>${rmoTxt(x.rmo)}</td>${pOk?`<td class="r">${cie(x.f.n)}</td>`:''}<td>${x.g&&x.g.n?stBar(x.g):''}</td></tr>`;
  return `<section class="card tr-c lm-t lm-q"><div class="card-h"><h3>quién vende</h3><span class="p-sub">${esc(R.lab)} · tocá a uno para ver su ficha</span></div>
    <div class="p-tablewrap"><table class="pt tr-t"><thead><tr><th>agente</th><th class="r" title="FTDs en el período (también los late de registros anteriores)">FTDs</th><th class="r" title="CR (%): de los leads registrados en el período, cuántos depositaron el mismo día">CR (%)</th><th class="r" title="mediana del registro a la gestión, en horario; en rojo, cuántos pasaron de 5 min">al new en</th><th title="RMO: el ritmo (t1 el tercio de la mesa con menos tiempo muerto, t3 el de más) y el tiempo muerto">RMO</th>${pOk?'<th class="r" title="dónde cierra el mes si sigue así, según cómo cerraron los meses anteriores">cierre probable</th>':''}<th title="en qué quedaron sus news del período">en qué quedaron</th></tr></thead>
    <tbody>${L.map(row).join('')}</tbody><tfoot><tr><td><b>la mesa</b></td><td class="r"><b>${T.FA.length}</b>${ln?` <span class="d">${ln} late</span>`:''}</td><td class="r">${cr(convPeriod(R.from,R.to,null))}</td><td class="r">${spd(T.tot)}</td><td>${dAvg==null?no:`<span class="qb q${qOf(dAvg)}">t${qOf(dAvg)}</span> <span class="d">${esc(minsTxt(dAvg))}${RR.k==='hoy'?'':'/día'} muertos en promedio</span>`}</td>${pOk?`<td class="r">${cie(T.FA.length)}</td>`:''}<td>${T.tot.n?stBar(T.tot):''}</td></tr></tfoot></table></div></section>`;
}
// las filas de abajo: lo que antes era otra solapa. Las que llevan a otra página (data-go) y las que se abren acá (details)
const eqRow=(ic,t,s,attr)=>`<button type="button" class="eq-r" ${attr}><svg class="ic" aria-hidden="true"><use href="#i-${ic}"/></svg><b>${t}</b><span>${s}</span></button>`;
const eqDet=(k,ic,t,s,body,nh)=>`<details class="yo-d" data-k="${k}"><summary><svg class="ic" aria-hidden="true"><use href="#i-${ic}"/></svg><b>${t}</b><span>${s}</span></summary><div class="yo-dl eq-in${nh?' nh':''}">${body}</div></details>`; // nh: sin el encabezado de la tarjeta de adentro (diría lo mismo que la fila)
function lmRows(T,R){
  const tl=isLeader(),mesNow=R.k==='mes'&&R.from.slice(0,7)===todayS().slice(0,7),L=[];
  L.push(eqRow('ventas','venta por venta','todas las ventas de la mesa, con buscador y las preguntas a Almendra','data-lmgo="ventas"'));
  if(tl)L.push(eqRow('clientes','leads new por día','los leads del CRM: cuántos entraron y de quién son','data-go="clientes"'));
  if(tl)L.push(eqDet('lm-emb','funnel','el embudo','de los news del período: cuántos se llamaron y cuántos depositaron',gerEmbudo({l:R.lab},T.R,R.k==='dia'?null:T.BR),1));
  if(isMgmt()&&mesNow)L.push(eqDet('lm-pron','trend','pronóstico del mes','dónde cierra la mesa y cada agente si siguen así',`<section class="card">${pronCard()}</section>`));
  if(tl){const c=curvaCard();if(c)L.push(eqDet('lm-curva','user','curva del agente nuevo','cuánto vende un agente en sus primeros meses',`<section class="card">${c}</section>`))}
  return `<div class="yo-ex eq-x lm-rows">${L.join('')}</div>`;
}
function lmHTML(T,R){
  const t=T.tot,b=T.btot,F=T.FA,fn=F.filter(f=>!isLate(f)).length,day=R.k==='dia',per=t.n/T.days;
  const tg=R.k==='mes'?+targets[R.from.slice(0,7)]||0:0;
  const K=kpi('FTDs de la mesa',String(F.length),`${tg?`de ${tg} · ${F.length>=tg?'target cumplido':`faltan ${tg-F.length}`} · `:''}${fn} new · ${F.length-fn} late`,'hero')+
    kpi('news',`${t.n} ${T.avg?arrow(Math.round(per),Math.round(T.avg)):''}`,T.avg?`${day?'':`${Math.round(per)} por día · `}antes ${Math.round(T.avg)} por día`:'sin datos para comparar')+
    kpi('depositaron',String(t.dep),`${trPc(t.rate)} de los news · ${t.nw} el mismo día${t.lt?` · ${t.lt} después`:''}${b.n?` · antes ${trPc(b.rate)}`:''}`)+
    kpi('al new en',minTxt2(t.spIn.length?quant(t.spIn,.5):t.med),t.sp.length?`mediana en horario · ${plural(t.slow,'de más de 5 min','de más de 5 min')}`:'sin datos');
  const W=trWords(T,isLeader());
  const der=day?`<section class="card"><div class="card-h"><h3>en qué quedaron</h3><span class="p-sub">${t.n?`los ${plural(t.n,'news','news')} del día`:'sin news'}</span></div>${t.n?`<div class="tr-st">${stBar(t)}${trLeg(t)}</div>
        <p class="p-sub" style="margin:10px 2px 0">llamados: ${t.at} de ${t.n} · gestionados: ${t.sp.length}${t.med!=null?` · al new en ${minTxt2(t.med)} de mediana`:''}</p>`:''}${trHours(T)}</section>`
    :`<section class="card"><div class="card-h"><h3>FTDs por día</h3><div class="legend"><span><i class="sw s1"></i>new</span><span><i class="sw s2"></i>late</span></div></div><div class="chart" id="lmChart"></div>${t.n?`<h4 class="tr-h4">en qué quedaron <span class="d">(los ${plural(t.n,'news','news')} del período · llamados ${t.at})</span></h4><div class="tr-st">${stBar(t)}${trLeg(t)}</div>`:''}</section>`;
  return `<div class="kpis">${K}</div>
    <div class="an-grid">
      <section class="card"><div class="card-h"><h3>lo que hay que mirar</h3></div>${W.length?trList(W):'<div class="mv"><div class="mv-empty">Nada que se destaque.</div></div>'}</section>
      ${der}
    </div>
    ${lmQuien(T,R)}
    ${lmRows(T,R)}`;
}
function lmChart(T,R){ // FTDs por día del período (semana o mes), new y late
  const el=$('#lmChart');if(!el)return;
  const bd={};for(const f of T.FA){const o=bd[f.date]||(bd[f.date]={a:0,b:0,m:0});if(isLate(f))o.b++;else o.a++;o.m+=+f.amount||0}
  const end=R.k==='mes'?monthEnd(R.from.slice(0,7)):addDays(R.from,6),data=[];
  for(let d=R.from;d<=end;d=addDays(d,1)){const o=bd[d]||{a:0,b:0,m:0},dw=parseYMD(d).getDay();data.push({lab:R.k==='mes'?String(+d.slice(8,10)):DIAL[dw].slice(0,3),a:o.a,b:o.b,m:o.m,d,dw,labC:dw===0||dw===6?'color-mix(in srgb,var(--dim) 55%,transparent)':''})}
  colChart(el,data,{h:210,capMin:18,int:true,label:'FTDs por día de la mesa',empty:'Sin FTDs en este período.',
    tip:x=>({title:`${DIAL[x.dw]} ${dm(x.d)}`,rows:[{v:String(x.a+x.b),l:'FTDs'},{key:'var(--s1)',v:String(x.a),l:'new'},{key:'var(--s2)',v:String(x.b),l:'late'},{v:money(x.m),l:'USD depositados'}]})});
}
const lmRmoAt={};
let fqSec='',lmOp=new Set(),fqOp=new Set(); // las filas abiertas de cada página: siguen abiertas al cambiar el período (aunque en el medio diga "trayendo los news…")
const eqKeep=(old,...els)=>els.some(el=>el.querySelector('details[data-k]'))?new Set(els.flatMap(el=>[...openKeys(el)])):old;
V.lamesa={
  build(){
    const v=$('#v-lamesa');
    v.addEventListener('click',e=>{
      const sw=e.target.closest('[data-lmm]');if(sw){lmTodas=sw.dataset.lmm==='1';pisoSel='';this.render();return} // mi mesa · todas las mesas (mesas.js)
      const pm=!e.target.closest('[data-prof]')&&e.target.closest('[data-pm]');if(pm&&lmTodas){pisoSel=pm.dataset.pm===pisoSel?'':pm.dataset.pm;this.render();const q=$('#pmQuien');if(q&&pisoSel)q.scrollIntoView({block:'nearest'});return}
      if(lmBarClick(e)){this.render();return}
      if(e.target.closest('[data-lmgo]')){const R=lmRange(),m=R.k==='mes';go('ventas',{who:'all',f:{desde:m?R.from.slice(0,7):R.from,hasta:m?R.from.slice(0,7):R.to}});return} // el mes entero, o los días del día o la semana elegidos
      const tr=e.target.closest('tr[data-lmk]');if(tr&&isLeader())fichaModal(tr.dataset.lmk);
    });
    v.addEventListener('keydown',e=>{const pm=e.target.closest&&!e.target.closest('[data-prof]')&&e.target.closest('tr[data-pm]');if(pm&&lmTodas&&(e.key==='Enter'||e.key===' ')){e.preventDefault();pm.click();return}
      const tr=e.target.closest&&e.target.closest('tr[data-lmk]');if(tr&&isLeader()&&(e.key==='Enter'||e.key===' ')){e.preventDefault();fichaModal(tr.dataset.lmk)}});
  },
  render(){
    const R=lmRange(),te=todayS(),b=$('#lmBody');
    const todas=lmTodas&&pisoOk();
    $('#lmSub').textContent=todas?'todas las mesas · cómo va el piso, mesa contra mesa, y quién vende':`${teamInfo&&teamInfo.name?teamInfo.name+' · ':''}quién vende y cómo viene la mesa`;
    $('#lmBar').innerHTML=`<div class="lm-bar">${pisoSw()}${lmPer(R)}</div>`;
    const again=()=>{if(cur==='lamesa'&&lmRange().key===R.key)this.render()};
    if(todas){pisoRender(R,b,again);return} // todas las mesas: otra cosa, con su pedido (una vez cada 5 min por período)
    lmOp=eqKeep(lmOp,b);
    if(!lmOk(R)){b.innerHTML='<section class="card"><div class="p-empty">Trayendo los news…</div></section>';lmLoad(R).then(()=>{if(lmOk(R))again();else if(cur==='lamesa'&&lmRange().key===R.key)b.innerHTML='<section class="card"><div class="p-empty">No pude traer los news del CRM. Probá de nuevo en un rato.</div></section>'});return}
    const T=lmCalc(R);
    b.innerHTML=lmHTML(T,R);reopen(b,lmOp);lmChart(T,R);
    {const k=R.from+'|'+R.to;if(isLeader()&&!(R.k==='dia'&&R.from===te)&&Date.now()-(lmRmoAt[k]||0)>3*6e4){lmRmoAt[k]=Date.now();rmoLoad(R.from,R.to).then(again)}} // el RMO guardado del período (el de hoy es en vivo); se pide una vez cada 3 min por período
    const c=trC[R.key];if(!quieto()&&c&&Date.now()-c.at>LM_TTL)lmLoad(R).then(again); // lo guardado al toque; lo nuevo, después
  }
};
// desde home ("¿qué pasó ayer?"): abre la mesa en ese día
document.addEventListener('click',e=>{const b=e.target.closest('[data-trgo]');if(b){e.preventDefault();lmP={k:'dia',d:b.dataset.trgo};if(b.dataset.ver&&b.dataset.ver!=='ag'){lmVer=b.dataset.ver;go('filtrar')}else go('lamesa')}});

/* ---------- qué filtrar: las campañas ---------- */
function lmTable(T,k){ // todas las campañas (o por afiliador, o por país): copiar (al lado del nombre, para que se vea también en angosto) · news · depositaron · antes · al new en · FTDs · el piso · mín. · en qué quedaron
  const FM=lmCount(T.F,LM_FK[k]),FP=lmCount(T.P,LM_FK[k]),m=new Map(T[k].map(g=>[g.k,g])),nm=LM_VER.find(x=>x[0]===k)[1];
  for(const [x,c] of [...FM,...FP])if(!m.has(x))m.set(x,Object.assign(TR0(),{k:x,l:LM_FL[k](c.f),r0:{aff:c.f.aff,camp:c.f.camp,country:c.f.country}})); // vendieron sin news en el período: lates de antes o solo el piso
  const L=[...m.values()].sort((a,b)=>b.n-a.n||((FM.get(b.k)||{}).n||0)+((FP.get(b.k)||{}).n||0)-((FM.get(a.k)||{}).n||0)-((FP.get(a.k)||{}).n||0)||String(a.l).localeCompare(String(b.l)));
  const ver=`<div class="seg" role="group" aria-label="Ver por">${LM_VER.map(([x,l])=>`<button type="button" data-lmv="${x}"${k===x?' class="on"':''}>${l}</button>`).join('')}</div>`;
  const sub={camp:'afiliador · campaña · país · tocá una para ver el anuncio y sus news',aff:`cada afiliador contra ${T.btxt.replace(/^en /,'')}`,pais:'tocá un país para ver sus campañas'}[k];
  const tit=`<div class="card-h"><h3>${k==='camp'?'todas las campañas':'por '+nm}</h3><span class="p-sub">${sub}</span><span class="grow"></span>${ver}</div>`;
  if(!L.length)return `<section class="card tr-c lm-t">${tit}<div class="p-empty">${T.pa?`Sin news ni FTDs de ${esc(T.pa)} en este período.`:'Sin news ni FTDs en este período (o la estación no los vio).'}</div></section>`;
  const hot=k==='camp'&&T.hoy?new Map(hotCamps().map(h=>[h.k,h])):new Map();
  const lab=g=>k==='pais'?`${bandera(g.l)} ${esc(g.l)}`:k==='camp'?`${g.r0&&g.r0.country?bandera(paisOf(g.r0.country))+' ':''}<span class="keep">${esc(g.l)}</span>${hot.has(g.k)?` <span class="chip hot">🔥 ${hot.get(g.k).n} hoy</span>`:''}`:`<span class="keep">${esc(g.l)}</span>`;
  const cpv=g=>{const v=k==='camp'?String(g.r0&&g.r0.camp||'').trim():/^sin /.test(g.l)?'':String(g.l);return v?`<button type="button" class="ib" data-copy="${esc(v)}" title="Copiar ${esc(v)} para el filtro del CRM">copiar</button>`:''};
  const row=g=>{const bb=trB(T,k,g),cmp=trCmp(bb),bad=g.n>=TR_MIN&&cmp&&g.rate<bb.rate*.5,ok=g.dep>=2&&(!cmp||g.rate>=bb.rate*1.3),fm=FM.get(g.k),fp=FP.get(g.k),i=k==='camp'&&g.r0?(trInfoOf(g.r0.aff,g.r0.camp,g.r0.country)||infoOf(g.r0.aff,g.r0.camp,g.r0.country)):null;
    return `<tr data-lmk="${esc(String(g.k))}" data-lml="${esc(g.l)}" tabindex="0"><td>${lab(g)}</td><td class="lm-cp">${cpv(g)}</td>
      <td class="r">${g.n||'<span class="d">—</span>'}${g.n&&g.n<TR_MIN?' <span class="d" title="pocos news: los porcentajes dicen poco">*</span>':''}</td>
      <td class="r">${g.n?`<b class="${bad?'hot':ok?'ok':''}">${g.dep}</b> <span class="d">${g.dep?trPc(g.rate):''}${g.lt?` · ${g.lt} late`:''}</span>`:'<span class="d">—</span>'}</td>
      <td class="r">${bb&&bb.n?`${trPc(bb.rate)} <span class="d">${bb.dep}/${bb.n}</span>`:'<span class="d">—</span>'}</td>
      <td class="r">${g.spIn.length?`${minTxt2(quant(g.spIn,.5))}${g.slow?` <span class="d hot" title="más de 5 min">${g.slow}</span>`:''}`:'<span class="d">—</span>'}</td>
      <td class="r">${fm?`<b>${fm.n}</b>${fm.lt?` <span class="d">${fm.lt} late</span>`:''}`:'<span class="d">—</span>'}</td>
      <td class="r">${fp?fp.n:'<span class="d">—</span>'}</td>${k==='camp'?`<td class="r">${i&&i.min_amount?esc(i.min_amount):'<span class="d">—</span>'}</td>`:''}
      <td>${g.n?stBar(g):''}</td></tr>`};
  const head=`<thead><tr><th>${nm}</th><th></th><th class="r">news</th><th class="r" title="de esos news, cuántos depositaron (el mismo día o después)">depositaron</th><th class="r" title="lo que depositaron los news ${esc(T.btxt.replace(/^en /,''))}">antes</th><th class="r" title="mediana del registro a la gestión, en horario; en rojo, cuántos pasaron de 5 min">al new en</th><th class="r" title="FTDs de la mesa en el período (también los late de registros anteriores)">FTDs</th><th class="r" title="FTDs de las otras mesas que ve la estación">el piso</th>${k==='camp'?'<th class="r" title="el mínimo del anuncio">mín.</th>':''}<th>en qué quedaron</th></tr></thead>`;
  const rows=L.map(row),MAX=k==='camp'?12:30; // las primeras a la vista; el resto, al abrir
  return `<section class="card tr-c lm-t">${tit}
    <div class="p-tablewrap"><table class="pt tr-t">${head}<tbody>${rows.slice(0,MAX).join('')}</tbody></table></div>
    ${rows.length>MAX?`<details class="ger-d" data-k="lm-${k}"><summary>${plural(rows.length-MAX,'más','más')}</summary><div class="p-tablewrap"><table class="pt tr-t">${head}<tbody>${rows.slice(MAX).join('')}</tbody></table></div></details>`:''}
    <p class="p-sub" style="margin:12px 2px 0">* pocos news. "antes" es ${esc(T.btxt.replace(/^en /,''))}. Solo news de la mesa (con un agente de la mesa); "el piso" son los FTDs de las otras mesas que ve la estación.</p></section>`;
}
async function lmOpen(tr){ // una campaña: su anuncio y sus news; un país: sus campañas
  const k=tr.dataset.lmk,R=lmRange();
  if(lmVer==='camp'){await campLoad(R.from,R.to);if(!cmp.rows.some(r=>regIn(r,R.from,R.to)&&comboKey(r.aff,r.camp,r.country)===k)){toast('Sin news de esa campaña en este período.','info');return}campDetail(k,R.from,R.to,R.lab);return}
  if(lmVer==='pais'&&PAISES.includes(tr.dataset.lml)){lmPais=tr.dataset.lml;lmVer='camp';V.filtrar.render()}
}
function fqAhora(){ // lo del 🔥, a la vista: qué campaña conviene filtrar ahora y por qué (sin leads ni cuántos: el dueño, 7/12/2026)
  const H=hotCamps();
  return `<section class="card fq-now"><div class="card-h"><h3>ahora</h3><span class="p-sub">campañas que conviene filtrar en el CRM ahora, y por qué</span></div>
    ${H.length?H.slice(0,4).map(hotItem).join('')+(H.length>4?`<p class="p-sub fq-none">y ${plural(H.length-4,'más','más')}: están en el 🔥 de arriba.</p>`:''):'<p class="p-sub fq-none">Ahora no hay campañas calientes (con 2 FTDs o más hoy). Abajo están todas, con lo que depositan.</p>'}</section>`;
}
function fqMore(T,R){ // lo que no hace falta todos los días, en filas que se abren
  const L=[eqDet('fq-cobro','cash','días de cobro','en qué días del mes deposita cada país',cobroCardRd(),1),
    eqDet('fq-late','clock','afiliadores que maduran tarde','cuánto de lo que venden llega otro día (late)',lateCard())];
  if(isLeader())L.push(eqDet('fq-lq','star','lead quality','por afiliador y campaña: qué leads mandan y dónde terminan',gerLQ({l:R.lab+(T.pa?' · '+T.pa:'')},T.R)));
  L.push(`<p class="p-sub fq-foot">${esc(rdNote())} Los news son los de la mesa (con un agente de la mesa).</p>`); // con qué historia se arma el mapa del día, días de cobro y los que maduran tarde
  return L.join('');
}
V.filtrar={
  build(){
    V.filtros.build();V.piso.build();
    const v=$('#v-filtrar');
    v.addEventListener('click',async e=>{
      if(e.target.closest('#fqCopy'))return; // lo más vendido tiene sus botones (filtros.js)
      const c=e.target.closest('[data-copy]');if(c){try{await navigator.clipboard.writeText(c.dataset.copy);toast(`<b>${esc(clip(c.dataset.copy,80))}</b> copiado.`)}catch(x){toast('No pude copiar.','err')}return}
      if(lmBarClick(e)){this.render();return}
      const tr=e.target.closest('tr[data-lmk]');if(tr)lmOpen(tr);
    });
    v.addEventListener('keydown',e=>{const tr=e.target.closest&&e.target.closest('tr[data-lmk]');if(tr&&e.target===tr&&(e.key==='Enter'||e.key===' ')){e.preventDefault();lmOpen(tr)}});
    $('#fqCopy').addEventListener('toggle',()=>{if($('#fqCopy').open)V.filtros.render({})});
  },
  render(o){
    o=o||{};
    if(!LM_VER.some(x=>x[0]===lmVer))lmVer='camp';
    const R=lmRange(),te=todayS(),b=$('#fqBody'),mo=$('#fqMore');
    $('#fqSub').textContent='qué campaña conviene filtrar en el CRM, a qué hora, y qué vende el resto del piso';
    $('#fqBar').innerHTML=`<div class="lm-bar">${lmPer(R)}<div class="seg wrap lm-pa" role="group" aria-label="País"><button type="button" data-lmpa=""${lmPais?'':' class="on"'}>todos</button>${PAISES.map(p=>`<button type="button" data-lmpa="${esc(p)}"${lmPais===p?' class="on"':''}>${bandera(p)}${esc(p)}</button>`).join('')}</div></div>`;
    $('#fqNow').innerHTML=`<div class="an-grid">${fqAhora()}${mapCard()}</div>`;
    V.piso.render();
    $('#rdBody').innerHTML=radarCard();
    if(o.sec)fqSec=o.sec;
    if(fqSec==='copiar')$('#fqCopy').open=true;
    if($('#fqCopy').open)V.filtros.render({});
    const again=()=>{if(cur==='filtrar'&&lmRange().key===R.key)this.render()};
    fqOp=eqKeep(fqOp,b,mo);
    if(!lmOk(R)){
      b.innerHTML='<section class="card"><div class="p-empty">Trayendo los news…</div></section>';
      if(!mo.firstChild)mo.innerHTML=fqMore(lmCalc(R,lmPais),R);
      lmLoad(R).then(()=>{if(lmOk(R))again();else if(cur==='filtrar'&&lmRange().key===R.key)b.innerHTML='<section class="card"><div class="p-empty">No pude traer los news del CRM. Probá de nuevo en un rato.</div></section>'});
    }else{
      const T=lmCalc(R,lmPais);
      b.innerHTML=lmTable(T,lmVer);mo.innerHTML=fqMore(T,R);reopen(b,fqOp);reopen(mo,fqOp);
      if(trInfoStale())trInfoLoad().then(again); // el mínimo del anuncio (después de editarlo, enseguida)
      const c=trC[R.key];if(!quieto()&&c&&Date.now()-c.at>LM_TTL)lmLoad(R).then(again); // lo guardado al toque; lo nuevo, después
    }
    const go2={piso:'#fqPiso',copiar:'#fqCopy'}[fqSec];if(lmOk(R))fqSec='';if(go2)setTimeout(()=>{const el=$(go2);if(el&&cur==='filtrar')el.scrollIntoView({block:'start'})},0); // "el piso" y "filtros" de antes: a su bloque (y de nuevo cuando llegan los news, que corren la página)
  }
};
