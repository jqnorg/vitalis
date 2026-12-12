/* ============================================================
   La mesa (trafico.js): los números de la mesa en una sola página (el dueño, 2/12/2026). Juntó la solapa Tráfico
   ("necesito un análisis del tráfico (news) de ayer para el teamleader…") y la sección Campañas ("lo que está en campañas
   no podríamos reubicarlo?"). Período hoy · ayer · semana · mes (‹ › para atrás), "ver por" agente · campaña · afiliador ·
   país y los países. Sale de lo que ya hay: crm_clients (los registrados en el período con un agente de la mesa), las
   ventas (`team`) y el piso (`floor`). Cada grupo contra su "antes" (el día: los 10 días de trabajo anteriores, TR_BASE;
   la semana: la anterior; el mes: el anterior), lo que tardaron en gestionarse (newSpeed) y en qué quedaron. Arriba, en
   palabras, lo que hay que mirar (trWords). Nada nuevo en la base.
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
  }catch(e){}finally{c.busy=null}})();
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
    if(sin.length&&trInfo.at&&trInfo.list.length)add(2,'inf','info',`sin el mínimo ni el anuncio cargados: ${sin.slice(0,3).map(g=>g.l).join('; ')}${sin.length>3?'…':''}. se cargan tocando la campaña.`)}
  return L.sort((a,b)=>b.w-a.w).slice(0,9);
}

/* ---------- lo que comparten las tablas ---------- */
const trDayTxt=d=>`${d===todayS()?'hoy · ':d===ayerDate()?'ayer · ':''}${DIAL[parseYMD(d).getDay()]} ${dm(d)}`;
function trStep(d,dir){let x=d;for(let k=0;k<20;k++){x=addDays(x,dir);if(x>todayS())return d;if(habil(x)||x===todayS())return x}return d}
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

/* ---------- la mesa: una sola página para los números de la mesa ----------
   (el dueño, 2/12/2026: "lo que está en campañas no podríamos reubicarlo?" → la sección campañas y la solapa tráfico se juntaron acá)
   período: hoy · ayer · semana · mes (‹ › para atrás) · ver por: agente · campaña · afiliador · país · y los países.
   Cada grupo contra su "antes" (el día: los 10 días de trabajo anteriores; la semana: la anterior; el mes: el anterior). */
let lmP={k:'mes',d:''},lmVer='camp',lmPais='';
const LM_VER=[['ag','agente'],['camp','campaña'],['aff','afiliador'],['pais','país']];
function lmRange(){
  const te=todayS();
  if(lmP.k==='dia'){const d=lmP.d||te;return {k:'dia',d,from:d,to:d,key:d,lab:trDayTxt(d),btxt:`en los ${TR_BASE} días de trabajo antes`}}
  if(lmP.k==='semana'){const ws=weekStart(lmP.d||te),we=minDate(addDays(ws,6),te);return {k:'semana',from:ws,to:we,key:ws+'|'+we,lab:`semana del ${dm(ws)}${we>ws?` al ${dm(we)}`:''}`,bfrom:addDays(ws,-7),bto:addDays(ws,-1),btxt:'la semana anterior'}}
  const ym=(lmP.d||te).slice(0,7),pm=ymStep(ym,-1),to=minDate(monthEnd(ym),te);
  return {k:'mes',from:ym+'-01',to,key:ym+'-01|'+to,lab:mLong(ym),bfrom:pm+'-01',bto:monthEnd(pm),btxt:`en ${mLong(pm)}`};
}
function lmLoad(R,force){
  const ttl=R.to>=todayS()?60e3:5*6e4,base=R.k==='dia'?trBaseLoad(R.d,force):trFetch('b:'+R.key,R.bfrom,R.bto,force,30*6e4);
  return Promise.all([trFetch(R.key,R.from,R.to,force,ttl),base,trInfoLoad()]);
}
const lmOk=R=>!!(trC[R.key]&&trC[R.key].ok)&&((R.k==='dia'&&!trBaseDays(R.d).length)||!!(trC['b:'+R.key]&&trC['b:'+R.key].ok));
function lmCalc(R){
  const inP=c=>!lmPais||paisOf(c)===lmPais,inR=d=>d>=R.from&&d<=R.to,BD=R.k==='dia'?new Set(trBaseDays(R.d)):null;
  const rows=((trC[R.key]||{}).rows||[]).filter(r=>inR(regDay(r))&&trMine(r)&&inP(r.country));
  const BR=((trC['b:'+R.key]||{}).rows||[]).filter(r=>{const d=regDay(r);return (BD?BD.has(d):d>=R.bfrom&&d<=R.bto)&&trMine(r)&&inP(r.country)});
  const T={d:R.k==='dia'?R.d:'',R:rows,BR,bdays:new Set(BR.map(regDay)).size,days:R.k==='dia'?1:Math.max(1,new Set(rows.map(regDay)).size),btxt:R.btxt};
  T.tot=trGroup(rows,()=>'t',()=>'').get('t')||TR0();T.btot=trGroup(BR,()=>'t',()=>'').get('t')||TR0();
  for(const [k,[kf,lf]] of Object.entries(TR_K)){T[k]=[...trGroup(rows,kf,lf).values()].sort((a,b)=>b.n-a.n||b.dep-a.dep);T['b'+k]=trGroup(BR,kf,lf)}
  T.avg=T.bdays?BR.length/T.bdays:null;
  T.F=team.filter(f=>inR(f.date)&&!isArch(f.brand)&&inP(f.country)); // los FTDs de la mesa (también los late de registros anteriores)
  T.P=floor.filter(f=>inR(f.date)&&!isArch(f.brand)&&inP(f.country)); // los de las otras mesas (el piso)
  return T;
}
// los FTDs por grupo: la misma clave que los news (campaña, país, afiliador, agente)
const LM_FK={camp:f=>comboKey(f.aff,f.camp,f.country),pais:f=>norm(paisOf(f.country)),aff:f=>norm(String(f.aff||'').trim()),ag:f=>f.uid};
const LM_FL={camp:f=>campTxt(f.aff,f.camp,f.country),pais:f=>paisOf(f.country)||'sin país',aff:f=>String(f.aff||'').trim()||'sin afiliador',ag:f=>memberName(f.uid)};
function lmCount(L,key){const o=new Map();for(const f of L){const x=key(f);if(x==null||x==='')continue;const c=o.get(x)||{n:0,nw:0,lt:0,f};c.n++;if(isLate(f))c.lt++;else c.nw++;o.set(x,c)}return o}
function lmTable(T,k){
  const FM=lmCount(T.F,LM_FK[k]),tl=isLeader();
  if(k==='ag'&&!tl){ // el agente: quién vende (sin la conversión ni la velocidad de los demás)
    const L=[...FM].map(([uid,c])=>({uid,...c})).sort((a,b)=>b.n-a.n||b.nw-a.nw);
    return `<section class="card"><div class="card-h"><h3>quién vende</h3><span class="p-sub">FTDs de la mesa en el período</span></div>${L.length?`<div class="p-tablewrap"><table class="pt"><thead><tr><th>#</th><th>agente</th><th class="r">FTDs</th><th class="r">new</th><th class="r">late</th></tr></thead><tbody>${L.map((x,i)=>`<tr${x.uid===me?' class="lm-me"':''}><td>${i+1}</td><td><span class="eq-who">${avatar(memberName(x.uid))}${esc(memberName(x.uid))}</span></td><td class="r"><b>${x.n}</b></td><td class="r">${x.nw}</td><td class="r">${x.lt}</td></tr>`).join('')}</tbody></table></div>`:'<div class="p-empty">Todavía nadie vendió en este período.</div>'}</section>`;
  }
  const FP=k==='ag'?new Map():lmCount(T.P,LM_FK[k]),m=new Map(T[k].map(g=>[g.k,g]));
  for(const [x,c] of [...FM,...FP])if(!m.has(x))m.set(x,Object.assign(TR0(),{k:x,l:LM_FL[k](c.f),r0:{aff:c.f.aff,camp:c.f.camp,country:c.f.country}})); // vendieron sin news en el período: lates de antes o solo el piso
  const L=[...m.values()].sort((a,b)=>b.n-a.n||((FM.get(b.k)||{}).n||0)+((FP.get(b.k)||{}).n||0)-((FM.get(a.k)||{}).n||0)-((FP.get(a.k)||{}).n||0)||String(a.l).localeCompare(String(b.l)));
  if(!L.length)return '';
  const hot=k==='camp'&&T.hoy?new Map(hotCamps().map(h=>[h.k,h])):new Map();
  const lab=g=>k==='pais'?`${bandera(g.l)} ${esc(g.l)}`:k==='ag'?`<span class="eq-who">${avatar(g.l)}${esc(g.l)}</span>`:k==='camp'?`${g.r0&&g.r0.country?bandera(paisOf(g.r0.country))+' ':''}<span class="keep">${esc(g.l)}</span>${hot.has(g.k)?` <span class="chip hot">🔥 ${hot.get(g.k).n} hoy</span>`:''}`:`<span class="keep">${esc(g.l)}</span>`;
  const row=g=>{const bb=trB(T,k,g),cmp=trCmp(bb),bad=g.n>=TR_MIN&&cmp&&g.rate<bb.rate*.5,ok=g.dep>=2&&(!cmp||g.rate>=bb.rate*1.3),fm=FM.get(g.k),fp=FP.get(g.k),i=k==='camp'&&g.r0?(trInfoOf(g.r0.aff,g.r0.camp,g.r0.country)||infoOf(g.r0.aff,g.r0.camp,g.r0.country)):null;
    return `<tr data-lmk="${esc(String(g.k))}" data-lml="${esc(g.l)}" tabindex="0"><td>${lab(g)}</td>
      <td class="r">${g.n||'<span class="d">—</span>'}${g.n&&g.n<TR_MIN?' <span class="d" title="pocos news: los porcentajes dicen poco">*</span>':''}</td>
      <td class="r">${g.n?`<b class="${bad?'hot':ok?'ok':''}">${g.dep}</b> <span class="d">${g.dep?trPc(g.rate):''}${g.lt?` · ${g.lt} late`:''}</span>`:'<span class="d">—</span>'}</td>
      <td class="r">${bb&&bb.n?`${trPc(bb.rate)} <span class="d">${bb.dep}/${bb.n}</span>`:'<span class="d">—</span>'}</td>
      <td class="r">${g.spIn.length?`${minTxt2(quant(g.spIn,.5))}${g.slow?` <span class="d hot" title="más de 5 min">${g.slow}</span>`:''}`:'<span class="d">—</span>'}</td>
      <td class="r">${fm?`<b>${fm.n}</b>${fm.lt?` <span class="d">${fm.lt} late</span>`:''}`:'<span class="d">—</span>'}</td>
      ${k==='ag'?'':`<td class="r">${fp?fp.n:'<span class="d">—</span>'}</td>`}${k==='camp'?`<td class="r">${i&&i.min_amount?esc(i.min_amount):'<span class="d">—</span>'}</td>`:''}
      <td>${g.n?stBar(g):''}</td></tr>`};
  const head=`<thead><tr><th>${LM_VER.find(x=>x[0]===k)[1]}</th><th class="r">news</th><th class="r" title="de esos news, cuántos depositaron (el mismo día o después)">depositaron</th><th class="r" title="lo que depositaron los news ${esc(T.btxt.replace(/^en /,''))}">antes</th><th class="r" title="mediana del registro a la gestión, en horario; en rojo, cuántos pasaron de 5 min">al new en</th><th class="r" title="FTDs de la mesa en el período (también los late de registros anteriores)">FTDs</th>${k==='ag'?'':'<th class="r" title="FTDs de las otras mesas que ve la estación">el piso</th>'}${k==='camp'?'<th class="r" title="el mínimo del anuncio">mín.</th>':''}<th>en qué quedaron</th></tr></thead>`;
  const sub={camp:'afiliador · campaña · país · tocá una para ver el anuncio y sus news',aff:`cada afiliador contra ${T.btxt.replace(/^en /,'')}`,pais:'tocá un país para ver sus campañas',ag:'los news que le llegaron a cada uno (del primero que lo llamó) · tocá uno para ver su ficha'}[k];
  const rows=L.map(row),MAX=30;
  return `<section class="card tr-c lm-t"><div class="card-h"><h3>por ${LM_VER.find(x=>x[0]===k)[1]}</h3><span class="p-sub">${sub}</span></div>
    <div class="p-tablewrap"><table class="pt tr-t">${head}<tbody>${rows.slice(0,MAX).join('')}</tbody></table></div>
    ${rows.length>MAX?`<details class="ger-d" data-k="lm-${k}"><summary>${plural(rows.length-MAX,'más','más')}</summary><div class="p-tablewrap"><table class="pt tr-t">${head}<tbody>${rows.slice(MAX).join('')}</tbody></table></div></details>`:''}</section>`;
}
function lmHTML(T,R){
  const t=T.tot,b=T.btot,F=T.F,fn=F.filter(f=>!isLate(f)).length,day=R.k==='dia',per=t.n/T.days;
  T.hoy=R.to>=todayS();
  if(!t.n&&!F.length&&!T.P.length)return `<section class="card"><div class="p-empty">${lmPais?`Sin news ni FTDs de ${esc(lmPais)} en este período.`:'Sin news ni FTDs de la mesa en este período (o la estación no los vio).'}</div></section>`;
  const K=kpi('news',`${t.n} ${T.avg?arrow(Math.round(per),Math.round(T.avg)):''}`,T.avg?`${day?'':`${Math.round(per)} por día · `}antes ${Math.round(T.avg)} por día`:'sin datos para comparar','hero')+
    kpi('depositaron',String(t.dep),`${trPc(t.rate)} de los news · ${t.nw} el mismo día${t.lt?` · ${t.lt} después`:''}${b.n?` · antes ${trPc(b.rate)}`:''}`)+
    kpi('al new en',minTxt2(t.spIn.length?quant(t.spIn,.5):t.med),t.sp.length?`mediana en horario · ${plural(t.slow,'de más de 5 min','de más de 5 min')}`:'sin datos')+
    kpi('FTDs de la mesa',String(F.length),`${fn} new · ${F.length-fn} late${T.P.length?` · el piso ${T.P.length}`:''}`);
  const W=trWords(T,isLeader());
  return `<div class="kpis">${K}</div>
    <div class="an-grid">
      <section class="card"><div class="card-h"><h3>lo que hay que mirar</h3></div>${W.length?trList(W):'<div class="mv"><div class="mv-empty">Nada que se destaque.</div></div>'}</section>
      <section class="card"><div class="card-h"><h3>en qué quedaron</h3><span class="p-sub">${t.n?`los ${plural(t.n,'news','news')} del período`:'sin news'}</span></div>${t.n?`<div class="tr-st">${stBar(t)}${trLeg(t)}</div>
        <p class="p-sub" style="margin:10px 2px 0">llamados: ${t.at} de ${t.n} · gestionados: ${t.sp.length}${t.med!=null?` · al new en ${minTxt2(t.med)} de mediana`:''}</p>`:''}${day?trHours(T):''}</section>
    </div>
    ${lmTable(T,lmVer)}
    <p class="p-sub" style="margin:12px 2px 0">* pocos news. "antes" es ${esc(T.btxt.replace(/^en /,''))}. Solo news de la mesa (con un agente de la mesa); "el piso" son los FTDs de las otras mesas que ve la estación.</p>`;
}
function lmBar(R){
  const te=todayS(),on=k=>(k==='hoy'?R.k==='dia'&&R.d===te:k==='ayer'?R.k==='dia'&&R.d===ayerDate()&&R.d!==te:R.k===k)?' class="on"':'';
  const nextOk=R.k==='dia'?R.d<te:R.to<te;
  return `<div class="lm-bar"><div class="seg" role="group" aria-label="Período">${[['hoy','hoy'],['ayer','ayer'],['semana','semana'],['mes','mes']].map(([k,l])=>`<button type="button" data-lmp="${k}"${on(k)}>${l}</button>`).join('')}</div>
      <span class="ger-m"><button type="button" class="ib" data-lmd="-1" aria-label="Anterior">‹</button><b>${esc(R.lab)}</b><button type="button" class="ib" data-lmd="1" aria-label="Siguiente"${nextOk?'':' disabled'}>›</button></span></div>
    <div class="lm-bar"><span class="lm-l">ver por</span><div class="seg" role="group" aria-label="Ver por">${LM_VER.map(([k,l])=>`<button type="button" data-lmv="${k}"${lmVer===k?' class="on"':''}>${l}</button>`).join('')}</div>
      <div class="seg wrap lm-pa" role="group" aria-label="País"><button type="button" data-lmpa=""${lmPais?'':' class="on"'}>todos</button>${PAISES.map(p=>`<button type="button" data-lmpa="${esc(p)}"${lmPais===p?' class="on"':''}>${bandera(p)}${esc(p)}</button>`).join('')}</div></div>`;
}
function lmStep(dir){
  const te=todayS(),R=lmRange();
  if(R.k==='dia'){const nd=trStep(R.d,dir);if(nd>=addDays(te,-90))lmP={k:'dia',d:nd};return}
  if(R.k==='semana'){const nd=addDays(R.from,7*dir);if(nd<=te&&nd>=addDays(te,-120))lmP={k:'semana',d:nd};return}
  const ym=ymStep(R.from.slice(0,7),dir);if(ym<=te.slice(0,7)&&ym>=ymStep(te.slice(0,7),-12))lmP={k:'mes',d:ym+'-01'};
}
async function lmOpen(tr){
  const k=tr.dataset.lmk,R=lmRange();
  if(lmVer==='camp'){await campLoad(R.from,R.to);if(!cmp.rows.some(r=>regIn(r,R.from,R.to)&&comboKey(r.aff,r.camp,r.country)===k)){toast('Sin news de esa campaña en este período.','info');return}campDetail(k,R.from,R.to,R.lab);return}
  if(lmVer==='ag'&&isLeader()){fichaModal(k);return}
  if(lmVer==='pais'&&PAISES.includes(tr.dataset.lml)){lmPais=tr.dataset.lml;lmVer='camp';V.lamesa.render()}
}
V.lamesa={
  build(){
    const v=$('#v-lamesa');
    v.addEventListener('click',e=>{
      const p=e.target.closest('[data-lmp]');if(p){const k=p.dataset.lmp,te=todayS();lmP=k==='hoy'?{k:'dia',d:te}:k==='ayer'?{k:'dia',d:ayerDate()}:{k,d:''};this.render();return}
      const st=e.target.closest('[data-lmd]');if(st){lmStep(+st.dataset.lmd);this.render();return}
      const vb=e.target.closest('[data-lmv]');if(vb){lmVer=vb.dataset.lmv;this.render();return}
      const pa=e.target.closest('[data-lmpa]');if(pa){lmPais=pa.dataset.lmpa;this.render();return}
      const tr=e.target.closest('tr[data-lmk]');if(tr)lmOpen(tr);
    });
    v.addEventListener('keydown',e=>{const tr=e.target.closest&&e.target.closest('tr[data-lmk]');if(tr&&(e.key==='Enter'||e.key===' ')){e.preventDefault();lmOpen(tr)}});
  },
  render(){
    const R=lmRange(),te=todayS();
    $('#lmSub').textContent=`${teamInfo&&teamInfo.name?teamInfo.name+' · ':''}news y FTDs: tocá el período, cómo verlo y el país`;
    $('#lmBar').innerHTML=lmBar(R);
    const again=()=>{if(cur==='lamesa'&&lmRange().key===R.key)this.render()};
    if(!lmOk(R)){$('#lmBody').innerHTML='<section class="card"><div class="p-empty">Trayendo los news…</div></section>';lmLoad(R).then(()=>{if(lmOk(R))again();else if(cur==='lamesa'&&lmRange().key===R.key)$('#lmBody').innerHTML='<section class="card"><div class="p-empty">No pude traer los news del CRM. Probá de nuevo en un rato.</div></section>'});return}
    $('#lmBody').innerHTML=lmHTML(lmCalc(R),R);
    if(trInfoStale())trInfoLoad().then(again); // el mínimo del anuncio (después de editarlo, enseguida)
    const c=trC[R.key];if(!quieto()&&c&&Date.now()-c.at>(R.to>=te?60e3:5*6e4))lmLoad(R).then(again); // lo guardado al toque; lo nuevo, después
  }
};
// desde home ("¿qué pasó ayer?"): abre la mesa en ese día
document.addEventListener('click',e=>{const b=e.target.closest('[data-trgo]');if(b){e.preventDefault();lmP={k:'dia',d:b.dataset.trgo};if(b.dataset.ver)lmVer=b.dataset.ver;go('lamesa')}});
