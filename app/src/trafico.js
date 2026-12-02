/* ============================================================
   Tráfico: los news de un día, para el team leader y el admin (el dueño, 2/12/2026: "necesito un análisis del tráfico (news)
   de ayer para el teamleader. Que incluya conversión, campaña, países, afiliadores y demás"; "lo necesito en Vitalis").
   la mesa → tráfico. Arranca en ayer (el último día de trabajo); ‹ › para otros días.
   Sale de lo que ya hay: crm_clients (los registrados ese día con un agente de la mesa: antes del 27/11 entraban news de todo
   el piso) y las ventas (`team`). Cuántos entraron y cuántos depositaron (el mismo día o después), por campaña (afiliador ·
   campaña · país), país, afiliador, agente y hora; cada uno contra los 10 días de trabajo anteriores (TR_BASE), lo que tardaron
   en gestionarse (newSpeed) y en qué quedaron. Arriba, en palabras, lo que hay que mirar. Nada nuevo en la base.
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
  if(!force&&c.ok&&Date.now()-c.at<ttl)return;
  c.busy=(async()=>{try{
    const base=()=>sb.from('crm_clients').select('*').neq('brand',ARCH).gte('reg',from).lte('reg',to+' 23:59').order('client_id');
    const rows=await crmPage(base,30000);Object.assign(c,{rows:rows.map(C2X),at:Date.now(),ok:true});
  }catch(e){}finally{c.busy=null}})();
  return c.busy;
}
const trLoad=(d,force)=>trFetch(d,d,d,force,d===todayS()?60e3:5*6e4);
const trBaseLoad=(d,force)=>{const B=trBaseDays(d);return B.length?trFetch('b:'+d,B[B.length-1],B[0],force,30*6e4):Promise.resolve()};
const trOk=d=>!!(trC[d]&&trC[d].ok)&&(!trBaseDays(d).length||!!(trC['b:'+d]&&trC['b:'+d].ok));
async function trInfoLoad(){
  if(Date.now()-trInfo.at<10*6e4||typeof ficOk!=='undefined'&&ficOk===false)return;
  try{trInfo={at:Date.now(),list:await QO(sb.from('campaign_info').select('*'))||[]}}catch(e){trInfo.at=Date.now()}
}
const trInfoOf=(aff,cp,pais)=>trInfo.list.find(i=>comboKey(i.aff,i.camp,i.country)===comboKey(aff,cp,pais))||null;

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
  T.avg=T.bdays?BR.length/T.bdays:null;
  T.F=team.filter(f=>f.date===d&&!isArch(f.brand)); // los FTDs de la mesa ese día (también los late de días anteriores)
  return T;
}
const trB=(T,k,g)=>(T['b'+k]&&T['b'+k].get(g.k))||null;
const trCmp=b=>b&&b.n>=20&&b.dep>0; // con qué comparar: 20 news o más en los 10 días y algún depósito

// lo que hay que mirar, en palabras (al team leader: "que lo llamen", no "llamalo")
function trWords(T){
  const L=[],t=T.tot,b=T.btot,hoy=T.d===todayS();
  const add=(w,c,ic,txt)=>L.push({w,c,ic,t:txt});
  if(!t.n)return L;
  // la conversión del día, contra los 10 días anteriores
  {const bt=b.n?b.rate:null,lo=bt!=null&&t.rate<bt*.7,hi=bt!=null&&t.rate>=bt*1.3&&t.dep>=2;
    add(10,lo?'urg':hi?'an-ok':'inf',lo?'alerta':hi?'check':'diana',`depositaron ${t.dep} de ${t.n} news (${trPc(t.rate)})${t.dep?`: ${t.nw} el mismo día${t.lt?` y ${t.lt} después`:''}`:''}${bt!=null?`. en los ${TR_BASE} días de trabajo antes, ${trPc(bt)}`:''}.`)}
  // el volumen
  if(T.avg){const dv=(t.n-T.avg)/T.avg;if(Math.abs(dv)>=.15)add(8,'inf','cliente',`entraron ${t.n} news, ${pct(Math.abs(dv))} ${dv>0?'más':'menos'} que el promedio (${Math.round(T.avg)} por día).`)}
  // las campañas que anduvieron y las que no
  for(const g of T.camp.filter(g=>g.dep>=2).sort((a,b)=>b.dep-a.dep||b.rate-a.rate).slice(0,2))
    add(9+g.dep,'an-ok','check',`${g.l}: ${g.dep} de ${g.n} depositaron (${trPc(g.rate)}). es la que mejor anduvo: que llamen primero los news de ahí.`);
  for(const g of T.camp.filter(g=>g.n>=TR_MIN&&!g.dep).slice(0,2)){const bb=trB(T,'camp',g);
    add(6+g.n/10,'urg','alerta',`${g.l}: ${g.n} news y ningún depósito${bb&&bb.n>=TR_MIN?`; en los ${TR_BASE} días antes, ${bb.dep} de ${bb.n} (${trPc(bb.rate)})`:''}.`)}
  // países y afiliadores contra lo que suelen dar
  for(const [k,nm] of [['pais','país'],['aff','afiliador']])for(const g of T[k].filter(g=>g.n>=TR_MIN)){const bb=trB(T,k,g);if(!trCmp(bb))continue;
    const who=k==='pais'?g.l:`el afiliador ${g.l}`;
    if(g.rate<bb.rate*.5)add(5+g.n/20,'urg','alerta',`${who} convirtió ${trPc(g.rate)} (${g.dep} de ${g.n}); suele convertir ${trPc(bb.rate)}.`);
    else if(g.dep>=2&&g.rate>=bb.rate*1.5)add(5+g.dep,'an-ok','check',`${who} convirtió ${trPc(g.rate)} (${g.dep} de ${g.n}); suele convertir ${trPc(bb.rate)}.`)}
  // lo que tardaron en gestionarse (en horario: lo que entra de noche espera a la mañana)
  {const sl=T.ag.filter(g=>g.slow).sort((a,b)=>b.slow-a.slow),ns=sl.reduce((a,g)=>a+g.slow,0),nin=T.ag.reduce((a,g)=>a+g.spIn.length,0);
    if(ns>=3)add(7,'urg','turnos',`${ns} news tardaron más de 5 min en gestionarse: ${sl.slice(0,5).map(g=>`${first(g.k)} ${g.slow}`).join(', ')}${sl.length>5?'…':''}.`);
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
    if(sin.length&&trInfo.at&&trInfo.list.length)add(2,'inf','info',`sin el mínimo ni el anuncio cargados: ${sin.slice(0,3).map(g=>g.l).join('; ')}${sin.length>3?'…':''}. se cargan en campañas.`)}
  return L.sort((a,b)=>b.w-a.w).slice(0,9);
}

/* ---------- la página: la mesa → tráfico ---------- */
const trDayTxt=d=>`${d===todayS()?'hoy · ':d===ayerDate()?'ayer · ':''}${DIAL[parseYMD(d).getDay()]} ${dm(d)}`;
function trStep(d,dir){let x=d;for(let k=0;k<20;k++){x=addDays(x,dir);if(x>todayS())return d;if(habil(x)||x===todayS())return x}return d}
function trList(items){
  return `<div class="mv">${items.map(x=>`<div class="mv-i ${x.c}"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-${x.ic}"/></svg></div><div><div class="tt">${esc(x.t)}</div></div><div class="ac"></div></div>`).join('')}</div>`;
}
function trLeg(g){return `<div class="lq-leg">${CG.filter(([k])=>g.grp[k]).map(([k,l])=>`<span><i class="cg-${k}"></i>${esc(l)} <b>${g.grp[k]}</b></span>`).join('')}</div>`}
// una fila: news · depositaron · antes · al new en · en qué quedaron
function trRow(T,k,g,first_,extra=''){
  const bb=trB(T,k,g),cmp=trCmp(bb),hot=g.n>=TR_MIN&&cmp&&g.rate<bb.rate*.5,ok=g.dep>=2&&(!cmp||g.rate>=bb.rate*1.3);
  return `<tr><td>${first_}</td><td class="r">${g.n}${g.n<TR_MIN?' <span class="d" title="pocos news: los porcentajes dicen poco">*</span>':''}</td>
    <td class="r"><b class="${hot?'hot':ok?'ok':''}">${g.dep}</b> <span class="d">${g.dep?trPc(g.rate):''}${g.lt?` · ${g.lt} late`:''}</span></td>
    <td class="r">${bb&&bb.n?`${trPc(bb.rate)} <span class="d">${bb.dep}/${bb.n}</span>`:'<span class="d">—</span>'}</td>
    <td class="r">${g.spIn.length?`${minTxt2(quant(g.spIn,.5))}${g.slow?` <span class="d hot" title="más de 5 min">${g.slow}</span>`:''}`:'<span class="d">—</span>'}</td>${extra}
    <td>${stBar(g)}</td></tr>`;
}
const trHead=(first_,extra='')=>`<thead><tr><th>${first_}</th><th class="r">News</th><th class="r" title="de esos news, cuántos depositaron (el mismo día o después)">Depositaron</th><th class="r" title="lo que depositaron los news de los ${TR_BASE} días de trabajo anteriores">${TR_BASE} días antes</th><th class="r" title="mediana de minutos de que lo tiene el agente a que lo pasa a Talking (en horario); en rojo, cuántos pasaron de 5 min">Al new en</th>${extra}<th>En qué quedaron</th></tr></thead>`;
function trTable(T,k,title,sub,first_,max){
  const L=T[k];if(!L.length)return '';
  const inf=k==='camp'?g=>{const i=trInfoOf(g.r0.aff,g.r0.camp,g.r0.country);return `<td class="r">${i&&i.min_amount?esc(i.min_amount):'<span class="d">—</span>'}</td>`}:()=>'';
  const lab=g=>k==='pais'?`${typeof bandera==='function'?bandera(g.l):''} ${esc(g.l)}`:k==='ag'?`<span class="eq-who">${avatar(g.l)}${esc(g.l)}</span>`:esc(g.l);
  const rows=L.map(g=>trRow(T,k,g,lab(g),inf(g)));
  const head=trHead(first_,k==='camp'?'<th class="r" title="el mínimo del anuncio, de campañas">Mín.</th>':'');
  return `<section class="card tr-c"><div class="card-h"><h3>${title}</h3><span class="p-sub">${sub}</span></div>
    <div class="p-tablewrap"><table class="pt tr-t">${head}<tbody>${rows.slice(0,max).join('')}</tbody></table></div>
    ${rows.length>max?`<details class="ger-d" data-k="tr-${k}"><summary>${plural(rows.length-max,'más','más')}</summary><div class="p-tablewrap"><table class="pt tr-t">${head}<tbody>${rows.slice(max).join('')}</tbody></table></div></details>`:''}</section>`;
}
function trHours(T){
  if(!T.hora.length)return '';
  const hs=T.hora.map(g=>g.k),h0=Math.min(...hs),h1=Math.max(...hs),mx=Math.max(...T.hora.map(g=>g.n)),by=new Map(T.hora.map(g=>[g.k,g]));
  const cols=[];for(let h=h0;h<=h1;h++){const g=by.get(h)||TR0();
    cols.push(`<div class="hi-h" title="${h}:00 · ${plural(g.n,'news','news')}${g.dep?` · ${g.dep} depositaron`:''}"><b class="tr-n">${g.n||''}</b><i style="height:${Math.round(g.n/mx*76)}%">${g.dep?`<u style="height:${Math.round(g.dep/g.n*100)}%"></u>`:''}</i><span>${h}</span></div>`)}
  return `<h4 class="tr-h4">a qué hora entraron <span class="d">(la hora del registro · en verde, los que depositaron)</span></h4>
    <div class="hi-hours tr-hours" style="grid-template-columns:repeat(${h1-h0+1},1fr)">${cols.join('')}</div>`;
}
function trHTML(T){
  const t=T.tot,b=T.btot,F=T.F,fn=F.filter(f=>!isLate(f)).length;
  if(!t.n)return `<section class="card"><div class="p-empty">Ese día no entraron news de la mesa (o la estación no los vio).</div></section>`;
  const K=kpi('news',`${t.n} ${T.avg?arrow(t.n,Math.round(T.avg)):''}`,T.avg?`el promedio de los ${TR_BASE} días de trabajo antes: ${Math.round(T.avg)}`:'sin días para comparar','hero')+
    kpi('depositaron',String(t.dep),`${trPc(t.rate)} de los news · ${t.nw} el mismo día${t.lt?` · ${t.lt} después`:''}${b.n?` · en los días antes, ${trPc(b.rate)}`:''}`)+
    kpi('al new en',minTxt2(t.spIn.length?quant(t.spIn,.5):t.med),t.sp.length?`mediana en horario · ${plural(t.slow,'de más de 5 min','de más de 5 min')}`:'sin datos')+
    kpi('FTDs de la mesa ese día',String(F.length),`${fn} de news del día · ${F.length-fn} late de días anteriores`);
  const W=trWords(T);
  return `<div class="kpis">${K}</div>
    <div class="an-grid">
      <section class="card"><div class="card-h"><h3>lo que hay que mirar</h3></div>${W.length?trList(W):'<div class="mv"><div class="mv-empty">Nada que se destaque.</div></div>'}</section>
      <section class="card"><div class="card-h"><h3>en qué quedaron</h3><span class="p-sub">los ${t.n} news del día</span></div><div class="tr-st">${stBar(t)}${trLeg(t)}</div>
        <p class="p-sub" style="margin:10px 2px 0">llamados: ${t.at} de ${t.n} · gestionados: ${t.sp.length}${t.med!=null?` · al new en ${minTxt2(t.med)} de mediana`:''}</p>${trHours(T)}</section>
    </div>
    ${trTable(T,'camp','por campaña','afiliador · campaña · país · en rojo, mucho menos que lo que suele dar; en verde, lo que mejor anduvo','Campaña',12)}
    <div class="an-grid">
      ${trTable(T,'pais','por país','contra los mismos países en los días antes','País',12)}
      ${trTable(T,'aff','por afiliador','contra el mismo afiliador en los días antes','Afiliador',12)}
    </div>
    ${trTable(T,'ag','por agente','los news que le llegaron a cada uno (del primero que lo llamó) · en los días antes, su propia conversión','Agente',30)}
    <p class="p-sub" style="margin:12px 2px 0">* pocos news. Los ${TR_BASE} días antes son los días de trabajo anteriores con news del CRM. Solo news de la mesa (con un agente de la mesa).</p>`;
}
V.trafico={
  build(){
    $('#v-trafico').addEventListener('click',e=>{
      const b=e.target.closest('[data-trd]');if(b){const nd=trStep(trDay,+b.dataset.trd);if(nd!==trDay&&nd>=addDays(todayS(),-90)){trDay=nd;this.render()}}
    });
  },
  render(){
    if(!trDay)trDay=ayerDate();
    const d=trDay,te=todayS();
    $('#trDay').innerHTML=`<button type="button" class="ib" data-trd="-1" aria-label="Día anterior">‹</button><span>${esc(trDayTxt(d))}</span><button type="button" class="ib" data-trd="1" aria-label="Día siguiente"${d>=te?' disabled':''}>›</button>`;
    $('#trSub').textContent=`los news de ese día: cuántos depositaron, de qué campaña, país y afiliador, y cómo se gestionaron${d===te?' · todavía en curso':''}`;
    const again=()=>{if(cur==='trafico'&&trDay===d)this.render()};
    if(!trOk(d)){$('#trBody').innerHTML='<section class="card"><div class="p-empty">Trayendo los news…</div></section>';Promise.all([trLoad(d),trBaseLoad(d),trInfoLoad()]).then(()=>{if(trOk(d))again()});return}
    $('#trBody').innerHTML=trHTML(trCalc(d));
    const c=trC[d];if(!quieto()&&c&&Date.now()-c.at>(d===te?60e3:5*6e4))trLoad(d).then(again); // lo guardado al toque; lo nuevo, después
  }
};
// desde home ("¿qué pasó ayer?"): abre el tráfico de ese día
document.addEventListener('click',e=>{const b=e.target.closest('[data-trgo]');if(b){e.preventDefault();trDay=b.dataset.trgo;go('trafico')}});
