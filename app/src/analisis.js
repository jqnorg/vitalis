/* ---------- Análisis de la semana: dónde flojea cada agente y qué hizo bien (el dueño, 1/12/2026) ----------
   "Empecemos a analizar debilidades de los agentes. ¿Qué campañas se vendieron mucho pero el agente no? ¿En qué país tiene menos
   conversión? Que haga un análisis humano de todo esto y todo lo demás que se te ocurra y te lo envíe todos los lunes. Pero que
   también tengas una página en rendimiento para poder verlo." A cada agente lo suyo por privado; al team leader, agente por agente.
   Sale de lo que ya hay: las ventas de la mesa (`team`), el piso (`floor`), los news del CRM registrados esa semana (crm_clients) y el
   ritmo guardado (`rmo_days`). En la base solo `week_send` (el mensaje del lunes: una vez por semana y mesa, `week_reports`). */
let anWho='',anWk='',anCache={}; // semana (el lunes) → {rows, rmo, at, busy}
const AN_MIN=8;           // con menos news de un país o una campaña no se compara
const AN_HOT=3;           // una campaña "se vendió" con 3 FTDs o más entre la mesa y el piso
const AN_SEND='09:30';    // el lunes (o el primer día de trabajo de la semana), desde esta hora
const anLastWeek=()=>addDays(weekStart(todayS()),-7);
const anLabel=w=>`${dm(w)} al ${dm(addDays(w,6))}`;
const anPct=x=>x==null?'—':Math.round(x*100)+'%';
const anAgents=()=>sellers(team).filter(m=>!isLeadUid(m.id)&&m.role!=='director');

const anOk=w=>!!(anCache[w]&&anCache[w].ok);
async function anLoad(w,force){
  if(!sb||!w)return;const c=anCache[w]||(anCache[w]={rows:[],rmo:[],at:0,busy:null,ok:false});if(c.busy)return c.busy;
  if(!force&&c.ok&&Date.now()-c.at<5*6e4)return;
  c.busy=(async()=>{try{
    const to=addDays(w,6);
    const base=()=>sb.from('crm_clients').select('*').neq('brand',ARCH).gte('reg',w).lte('reg',to+' 23:59').order('client_id');
    const [rows,rmo]=await Promise.all([crmPage(base,30000),rmoLoad(w,to)]);
    Object.assign(c,{rows:rows.map(C2X),rmo:rmo||[],at:Date.now(),ok:true});
  }catch(e){}finally{c.busy=null}})();
  return c.busy;
}

// los números de un agente en la semana, contra la mesa
function anCalc(uid,w){
  const to=addDays(w,6),inW=f=>f.date>=w&&f.date<=to,ag=anAgents(),agIds=new Set(ag.map(m=>m.id));
  const F=team.filter(f=>inW(f)&&!isArch(f.brand)),mine=F.filter(f=>f.uid===uid),P=floor.filter(inW);
  const pw=addDays(w,-7),prev=team.filter(f=>f.uid===uid&&!isArch(f.brand)&&f.date>=pw&&f.date<w).length;
  const sold=new Set(team.map(f=>norm(f.id))),dep=r=>r.grp==='ftd'||sold.has(norm(r.id));
  const AC=anCache[w]&&anCache[w].ok?anCache[w]:{rows:[],rmo:[]},R=AC.rows.filter(r=>!isArch(r.brand)),own=new Map();
  for(const r of R){const u=convOwner(r);if(u&&agIds.has(u))own.set(r,u)}
  const mineR=R.filter(r=>own.get(r)===uid),allR=R.filter(r=>own.has(r));
  const cr=L=>{const n=L.length,d=L.filter(dep).length;return {n,d,rate:n?d/n:null}};
  const C=cr(mineR),CM=cr(allR);
  // por país: el agente contra la mesa, y quién de la mesa convierte mejor ahí
  const byPais=L=>{const m=new Map();for(const r of L){const k=paisOf(r.country)||'';if(!k)continue;const o=m.get(k)||{n:0,d:0};o.n++;if(dep(r))o.d++;m.set(k,o)}return m};
  const pMe=byPais(mineR),pMesa=byPais(allR),best={};
  for(const m of ag){if(m.id===uid)continue;for(const [k,o] of byPais(allR.filter(r=>own.get(r)===m.id)))if(o.n>=AN_MIN){const rt=o.d/o.n;if(!best[k]||rt>best[k].rate)best[k]={uid:m.id,rate:rt,n:o.n}}}
  const paises=[...pMe].map(([k,o])=>{const t=pMesa.get(k)||{n:0,d:0};return {k,n:o.n,d:o.d,rate:o.n?o.d/o.n:0,mesa:t.n?t.d/t.n:null,mn:t.n,best:best[k]||null}}).sort((a,b)=>b.n-a.n);
  // campañas que se vendieron (mesa + piso) y él no, teniendo news de esa campaña
  const cb=new Map(),addC=(f,k2)=>{const k=comboKey(f.aff,f.camp,f.country);if(!f.aff&&!f.camp)return;const o=cb.get(k)||{k,aff:f.aff,camp:f.camp,pais:paisOf(f.country),mesa:0,piso:0,news:0,ftd:0};o[k2]++;cb.set(k,o)};
  for(const f of F)addC(f,'mesa');for(const f of P)addC(f,'piso');
  for(const r of mineR){const o=cb.get(comboKey(r.aff,r.camp,r.country));if(o)o.news++}
  for(const f of mine){const o=cb.get(comboKey(f.aff,f.camp,f.country));if(o)o.ftd++}
  const camps=[...cb.values()].filter(c=>c.mesa+c.piso>=AN_HOT).sort((a,b)=>(b.mesa+b.piso)-(a.mesa+a.piso));
  const missed=camps.filter(c=>c.news>=2&&!c.ftd).slice(0,3);
  // velocidad al new (de que lo tiene a que lo gestiona)
  const sp=L=>{const a=L.map(newSpeed).filter(x=>x!=null).sort((x,y)=>x-y);return {n:a.length,med:a.length?a[a.length>>1]:null,slow:a.filter(x=>x>5).length}};
  const S=sp(mineR),SM=sp(allR);
  // lates
  const lates=mine.filter(isLate),lateM=F.filter(f=>agIds.has(f.uid)),lateAff={};for(const f of lates){const k=f.aff||'sin afiliador';lateAff[k]=(lateAff[k]||0)+1}
  // el ritmo (rmo_days): llamadas, hablado y muerto por día, y cuántos días cumplió el mínimo
  const rr=AC.rmo,avg=(L,k)=>L.length?L.reduce((a,r)=>a+(+r[k]||0),0)/L.length:null;
  const myD=rr.filter(r=>r.user_id===uid),allD=rr.filter(r=>agIds.has(r.user_id));
  const okD=myD.filter(r=>(r.req&&r.n>=r.req)||(+r.talk_ms||0)>=TALK_MIN).length;
  // las horas: cuándo vende la mesa y cuánto vendió él ahí
  const hr=f=>{const h=parseInt(String(f.time||'').slice(0,2),10);return h>=0&&h<24?h:null};
  const hM={};for(const f of F){const h=hr(f);if(h!=null)hM[h]=(hM[h]||0)+1}
  let hb=null;for(let h=0;h<23;h++){const s=(hM[h]||0)+(hM[h+1]||0);if(s&&(!hb||s>hb.n))hb={h,n:s}}
  const hMine=hb?mine.filter(f=>{const h=hr(f);return h===hb.h||h===hb.h+1}).length:0;
  const act=new Set([...F.filter(f=>agIds.has(f.uid)).map(f=>f.uid),...own.values(),...rr.filter(r=>agIds.has(r.user_id)).map(r=>r.user_id)]); // los que trabajaron esa semana
  const ftdAvg=act.size?F.filter(f=>agIds.has(f.uid)).length/act.size:0;
  return {uid,w,ftd:mine.length,prev,ftdAvg,C,CM,paises,camps,missed,S,SM,lates:lates.length,lateRate:mine.length?lates.length/mine.length:null,lateMesa:lateM.length?lateM.filter(isLate).length/lateM.length:null,lateAff,
    rmo:{days:myD.length,n:avg(myD,'n'),talk:avg(myD,'talk_ms'),dead:avg(myD,'dead_ms'),ok:okD},rmoM:{n:avg(allD,'n'),talk:avg(allD,'talk_ms'),dead:avg(allD,'dead_ms')},hb,hMine,
    empty:!mine.length&&!mineR.length&&!myD.length};
}

// lo mismo, en palabras: lo que hizo bien, dónde puede mejorar y una o dos cosas para la semana.
// tu = le habla al agente (vos); si no, al team leader sobre el agente.
function anWords(A,tu){
  const nm=first(A.uid),v=(a,b)=>tu?a:b,su=tu?'tu':'su',good=[],weak=[],todo=[];
  // lo que hizo bien
  if(A.ftd&&A.ftd>=A.ftdAvg*1.2)good.push(`${v('estás entre','está entre')} los que más vendieron: ${plural(A.ftd,'FTD')} (la mesa promedió ${nf(A.ftdAvg,1)} por agente).`);
  if(A.C.rate!=null&&A.CM.rate!=null&&A.C.n>=AN_MIN&&A.C.rate>A.CM.rate*1.15)good.push(`${v('convertiste','convirtió')} más que la mesa: ${anPct(A.C.rate)} contra ${anPct(A.CM.rate)}.`);
  if(A.S.n>=5&&A.SM.med!=null&&A.S.med<=5&&A.S.med<=A.SM.med)good.push(`${v('fuiste','fue')} rápido al new: ${minTxt2(A.S.med)} de mediana (la mesa, ${minTxt2(A.SM.med)}).`);
  const pBest=A.paises.filter(p=>p.n>=AN_MIN&&p.mesa!=null&&p.d>=2&&p.rate>=p.mesa*1.5).sort((a,b)=>b.rate-a.rate)[0];
  if(pBest)good.push(`en ${pBest.k} ${v('te fue','le fue')} muy bien: ${pBest.d} de ${pBest.n} (${anPct(pBest.rate)}), la mesa ${anPct(pBest.mesa)}.`);
  if(A.rmo.days>=3&&A.rmo.ok===A.rmo.days)good.push(`${v('cumpliste','cumplió')} el mínimo de llamadas o de hablado los ${A.rmo.days} días.`);
  else if(A.rmo.dead!=null&&A.rmoM.dead!=null&&A.rmo.days>=3&&A.rmo.dead<A.rmoM.dead*0.8)good.push(`poco tiempo muerto: ${minsTxt(A.rmo.dead)} por día (la mesa, ${minsTxt(A.rmoM.dead)}).`);
  // dónde puede mejorar (con un peso para ordenar)
  for(const c of A.missed)weak.push({w:10+c.mesa+c.piso,t:`${camN(c.camp)||'sin campaña'} (${c.aff||'sin afiliador'} · ${c.pais||'sin país'}) se vendió ${c.mesa+c.piso} veces${c.piso?` (${c.mesa} en la mesa, ${c.piso} en el piso)`:''}: ${v('tuviste','tuvo')} ${c.news} news de esa campaña y ningún FTD.`,
    hacer:`cuando ${v('te','le')} entre un new de ${camN(c.camp)||'esa campaña'} (${c.pais||'ese país'}), ${v('llamalo','que lo llame')} primero: es la que se está vendiendo.`,kind:'camp',k:c.k});
  for(const p of A.paises.filter(p=>p.n>=AN_MIN&&p.mesa!=null&&p.mesa>0&&p.rate<p.mesa*0.6).slice(0,2)){
    const b=p.best&&p.best.rate>p.rate?p.best:null;
    weak.push({w:8+(p.mesa-p.rate)*p.n,t:`en ${p.k} ${v('convertiste','convirtió')} ${p.d} de ${p.n} news (${anPct(p.rate)}); la mesa, ${anPct(p.mesa)}.`,
      hacer:b?`${v('preguntale','que le pregunte')} a ${first(b.uid)} cómo encara a los de ${p.k}: le va ${anPct(b.rate)}.`:`${v('repasá','que repase')} cómo ${v('encarás','encara')} a los de ${p.k}.`,kind:'pais',k:p.k});
  }
  if(A.S.n>=5&&A.S.med!=null&&A.S.med>5)weak.push({w:7.5,t:`${v('tardaste','tardó')} ${minTxt2(A.S.med)} de mediana en gestionar el new${A.SM.med!=null?` (la mesa, ${minTxt2(A.SM.med)})`:''}; ${A.S.slow} de ${A.S.n} ${A.S.slow===1?'pasó':'pasaron'} de 5 min.`,
    hacer:`${v('pasalo','que lo pase')} a Talking apenas ${v('te','le')} llega, aunque no conteste.`,kind:'speed'});
  if(A.rmo.dead!=null&&A.rmoM.dead!=null&&A.rmo.days>=2&&A.rmo.dead>A.rmoM.dead*1.2&&A.rmo.dead>60*6e4)weak.push({w:6,t:`tiempo muerto: ${minsTxt(A.rmo.dead)} por día en promedio; la mesa, ${minsTxt(A.rmoM.dead)}.`,
    hacer:`${v('mirá','que mire')} "ver qué pasó" en el RMO: ahí se ven los huecos más largos y después de qué llamada fueron.`,kind:'dead'});
  if(A.rmo.days>=2&&A.rmo.ok<A.rmo.days&&A.rmo.n!=null&&A.rmoM.n!=null&&A.rmo.n<A.rmoM.n*0.8)weak.push({w:5,t:`${Math.round(A.rmo.n)} llamadas por día en promedio (la mesa, ${Math.round(A.rmoM.n)}); ${v('llegaste','llegó')} al mínimo ${A.rmo.ok} de ${A.rmo.days} días.`,
    hacer:`${v('apuntá','que apunte')} a ${minCalls()} llamadas o 2 h 30 habladas por día.`,kind:'calls'});
  if(A.ftd>=4&&A.lateRate!=null&&A.lateMesa!=null&&A.lateRate>A.lateMesa+0.15){const top=Object.entries(A.lateAff).sort((a,b)=>b[1]-a[1])[0];
    weak.push({w:4,t:`${A.lates} de ${v('tus','sus')} ${A.ftd} FTDs fueron late (${anPct(A.lateRate)}; la mesa, ${anPct(A.lateMesa)})${top&&top[1]>1?`, sobre todo de ${top[0]}`:''}.`,
      hacer:`${v('intentá','que intente')} cerrar el depósito el mismo día: el new en caliente convierte más.`,kind:'lates'})}
  if(A.hb&&A.hb.n>=4&&!A.hMine&&A.ftd)weak.push({w:3,t:`la mesa vendió más entre las ${A.hb.h} y las ${A.hb.h+2} (${plural(A.hb.n,'FTD')}); ${v('vos','él')}, ninguno a esa hora.`,
    hacer:`${v('guardate','que se guarde')} esa franja para los news más calientes.`,kind:'hora',k:String(A.hb.h)});
  if(!A.ftd&&A.C.n>=AN_MIN)weak.push({w:9,t:`ningún FTD en la semana, con ${A.C.n} news.`,hacer:`${v('hablá','que hable')} con el team leader para repasar juntos un par de llamadas.`,kind:'ftd'});
  weak.sort((a,b)=>b.w-a.w);
  for(const x of weak.slice(0,2))todo.push(x.hacer);
  return {good,weak:weak.map(x=>x.t),weakX:weak,todo,nm};
}
// el texto del mensaje (máximo 2000 caracteres, lo que entra en un mensaje del chat)
function anText(A,tu){
  const W=anWords(A,tu),v=(a,b)=>tu?a:b,L=[];
  L.push(tu?`tu semana del ${anLabel(A.w)}`:`${memberName(A.uid)} · semana del ${anLabel(A.w)}`);
  L.push('');
  L.push(`${plural(A.ftd,'FTD')} (la semana anterior, ${A.prev}); la mesa promedió ${nf(A.ftdAvg,1)} por agente.${A.C.n?` CR ${anPct(A.C.rate)}: ${A.C.d} de ${A.C.n} news (la mesa, ${anPct(A.CM.rate)}).`:''}`);
  if(W.good.length){L.push('');L.push(v('lo que hiciste bien','lo que hizo bien'));for(const g of W.good.slice(0,3))L.push('• '+g)}
  if(W.weak.length){L.push('');L.push(v('dónde podés mejorar','dónde puede mejorar'));for(const g of W.weak.slice(0,4))L.push('• '+g)}
  else{L.push('');L.push(v('esta semana no encontré nada flojo. seguí así.','esta semana no encontré nada flojo.'))}
  if(W.todo.length){L.push('');L.push(v('para esta semana','para esta semana, que'));for(const g of W.todo)L.push('• '+g)}
  L.push('');L.push('el detalle, en rendimiento → análisis.');
  let t=L.join('\n');if(t.length>2000)t=t.slice(0,1990)+'…';return t;
}

// el lunes (o el primer día de trabajo de la semana) desde las 9:30, el Vitalis del team leader o del admin manda el de la semana pasada:
// a cada agente el suyo y al team leader y a los admins, agente por agente (week_send lo frena si otro ya lo mandó)
let anBusy=false;
async function anMonday(){
  if(!ready||!sb||readOnly||!isLeader()||anBusy||quieto())return;
  const te=todayS(),w0=weekStart(te);let d=w0;while(d<te&&noTrabajo(d))d=addDays(d,1);
  if(d!==te||noTrabajo(te)||nowHM()<AN_SEND)return;
  const lw=addDays(w0,-7);if((local.get('anSent','')||'')>=lw)return;
  anBusy=true;
  try{
    await anLoad(lw,true);if(!anOk(lw))return;
    const items=[],tl=[];
    for(const m of anAgents()){const A=anCalc(m.id,lw);if(A.empty)continue;items.push({uid:m.id,txt:anText(A,true)});tl.push({lead:true,txt:anText(A,false)})}
    if(!items.length){local.set('anSent',lw);return}
    const head=`el análisis de la semana del ${anLabel(lw)}, agente por agente: abajo va uno por cada uno (${items.length}). a cada agente ya le llegó el suyo. también lo ves en rendimiento → análisis.`;
    const r=await Q(sb.rpc('week_send',{w:lw,items:[...items,{lead:true,txt:head},...tl]}));
    local.set('anSent',lw);if(r&&!r.dup)toast('Vitalis mandó el análisis de la semana a cada agente.','ok');
  }catch(e){}finally{anBusy=false}
}
setInterval(anMonday,6e4);

/* ---------- la página: rendimiento → análisis ---------- */
function anList(items,ic,cls,empty){ // como las filas de home (.mv-i): ícono redondo y el texto
  return items.length?`<div class="mv">${items.map(t=>`<div class="mv-i ${cls}"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-${ic}"/></svg></div><div><div class="tt">${esc(t)}</div></div><div class="ac"></div></div>`).join('')}</div>`:`<div class="mv"><div class="mv-empty">${esc(empty)}</div></div>`;
}
function anAgentHTML(A){
  const W=anWords(A,A.uid===me),tu=A.uid===me,mesaTxt=(a,b)=>a==null?'':b;
  const K=kpi('FTDs',`${A.ftd} ${arrow(A.ftd,A.prev)}`,`la semana anterior ${A.prev} · la mesa ${nf(A.ftdAvg,1)} por agente`,'hero')+
    kpi('CR (%)',anPct(A.C.rate),A.C.n?`${A.C.d} de ${plural(A.C.n,'news','news')} · la mesa ${anPct(A.CM.rate)}`:'sin news del CRM esa semana')+
    kpi('al new en',minTxt2(A.S.med),A.S.n?`mediana · la mesa ${minTxt2(A.SM.med)}${A.S.slow?` · ${A.S.slow} de más de 5 min`:''}`:'sin datos')+
    kpi('tiempo muerto',A.rmo.dead==null?'—':esc(minsTxt(A.rmo.dead)),A.rmo.days?`por día · la mesa ${A.rmoM.dead==null?'—':esc(minsTxt(A.rmoM.dead))} · mínimo ${A.rmo.ok} de ${A.rmo.days} días`:'sin RMO guardado');
  const camps=A.camps.slice(0,12),paises=A.paises.filter(p=>p.n>=3).slice(0,12);
  const tC=camps.length?`<div class="p-tablewrap"><table class="pt"><thead><tr><th>Campaña</th><th class="r">Mesa</th><th class="r">Piso</th><th class="r">${tu?'Tus news':'Sus news'}</th><th class="r">${tu?'Tus FTDs':'Sus FTDs'}</th></tr></thead><tbody>${camps.map(c=>`<tr class="${c.news>=2&&!c.ftd?'an-miss':''}"><td>${esc(campTxt(c.aff,c.camp,c.pais))}</td><td class="r">${c.mesa}</td><td class="r">${c.piso}</td><td class="r">${c.news||'<span class="d">0</span>'}</td><td class="r"><b class="${c.ftd?'ok':c.news>=2?'hot':''}">${c.ftd}</b></td></tr>`).join('')}</tbody></table></div>`:'<div class="p-empty">Ninguna campaña llegó a 3 FTDs esa semana.</div>';
  const tP=paises.length?`<div class="p-tablewrap"><table class="pt"><thead><tr><th>País</th><th class="r">News</th><th class="r">FTDs</th><th class="r">CR</th><th class="r">La mesa</th><th>A quién le va mejor</th></tr></thead><tbody>${paises.map(p=>{const low=p.n>=AN_MIN&&p.mesa!=null&&p.rate<p.mesa*0.6,hi=p.n>=AN_MIN&&p.mesa!=null&&p.rate>=p.mesa*1.5&&p.d>=2;
    return `<tr><td>${typeof bandera==='function'?bandera(p.k):''} ${esc(p.k)}</td><td class="r">${p.n}</td><td class="r">${p.d}</td><td class="r"><b class="${low?'hot':hi?'ok':''}">${anPct(p.rate)}</b></td><td class="r">${anPct(p.mesa)}</td><td>${p.best?`${esc(first(p.best.uid))} <span class="d">${anPct(p.best.rate)}</span>`:'<span class="d">—</span>'}</td></tr>`}).join('')}</tbody></table></div>`:'<div class="p-empty">Sin news del CRM esa semana.</div>';
  return `<div class="kpis">${K}</div>
    <div class="an-grid">
      <section class="card"><div class="card-h"><h3>${tu?'lo que hiciste bien':'lo que hizo bien'}</h3></div>${anList(W.good,'check','an-ok','esta semana no hay algo que se destaque.')}</section>
      <section class="card"><div class="card-h"><h3>${tu?'dónde podés mejorar':'dónde puede mejorar'}</h3></div>${anList(W.weak,'alerta','urg','nada flojo esta semana.')}</section>
    </div>
    ${W.todo.length?`<section class="card"><div class="card-h"><h3>para esta semana</h3></div>${anList(tu?W.todo:W.todo.map(t=>t.replace(/^que /,'')),'diana','inf','')}</section>`:''}
    <section class="card"><div class="card-h"><h3>campañas que se vendieron</h3><span class="p-sub">${AN_HOT} FTDs o más entre la mesa y el piso · en rojo, las que ${tu?'tuviste':'tuvo'} news y ningún FTD</span></div>${tC}</section>
    <section class="card"><div class="card-h"><h3>por país</h3><span class="p-sub">news registrados esa semana y cuántos depositaron · en rojo, mucho menos que la mesa</span></div>${tP}</section>`;
}
function anMesaHTML(w){ // el team leader: la mesa, agente por agente
  const rows=anAgents().map(m=>({m,A:anCalc(m.id,w)})).filter(x=>!x.A.empty).sort((a,b)=>b.A.ftd-a.A.ftd||a.m.name.localeCompare(b.m.name));
  if(!rows.length)return '<section class="card"><div class="p-empty">Sin datos de esa semana.</div></section>';
  return `<section class="card"><div class="card-h"><h3>la mesa, agente por agente</h3><span class="p-sub">tocá uno para ver su análisis completo</span></div><div class="p-tablewrap"><table class="pt an-t"><thead><tr><th>Agente</th><th class="r">FTDs</th><th class="r">CR</th><th class="r">Al new en</th><th class="r">Muerto</th><th>Lo más flojo</th></tr></thead><tbody>${rows.map(({m,A})=>{const W=anWords(A,false);
    return `<tr class="an-row" data-anwho="${esc(m.id)}"><td><span class="eq-who">${avatar(m.name)}<b>${esc(m.name)}</b></span></td><td class="r"><b>${A.ftd}</b> ${arrow(A.ftd,A.prev)}</td><td class="r">${anPct(A.C.rate)}</td><td class="r">${minTxt2(A.S.med)}</td><td class="r">${A.rmo.dead==null?'—':esc(minsTxt(A.rmo.dead))}</td><td class="an-w">${W.weak.length?esc(clip(W.weak[0],120)):'<span class="ok">nada flojo</span>'}</td></tr>`}).join('')}</tbody></table></div></section>`;
}
V.analisis={
  build(){
    $('#anWho').addEventListener('change',e=>{anWho=e.target.value;this.render()});
    $('#v-analisis').addEventListener('click',e=>{
      const b=e.target.closest('[data-anwk]');if(b){const d=+b.dataset.anwk,nw=addDays(anWk,7*d),lim=weekStart(todayS());if(nw<=lim&&nw>=addDays(lim,-7*5)){anWk=nw;this.render()}return}
      const r=e.target.closest('[data-anwho]');if(r){anWho=r.dataset.anwho;this.render();$('#main').scrollTop=0}
    });
  },
  whoSelect(){
    const sel=$('#anWho'),lead=isLeader();sel.parentElement.hidden=!lead;
    if(!lead){anWho=me;return}
    if(sel===document.activeElement)return;
    const ag=anAgents();
    sel.innerHTML=`<option value="mesa">Toda la mesa</option>`+ag.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('');
    if(!anWho||(anWho!=='mesa'&&!ag.some(m=>m.id===anWho)))anWho='mesa';
    sel.value=anWho;
  },
  render(){
    if(!anWk)anWk=anLastWeek();
    this.whoSelect();
    const w=anWk,cur_=w===weekStart(todayS()),lim=weekStart(todayS());
    $('#anWk').innerHTML=`<button type="button" class="ib" data-anwk="-1" aria-label="Semana anterior"${w<=addDays(lim,-7*5)?' disabled':''}>‹</button><span>${cur_?'esta semana':'semana del '+esc(anLabel(w))}</span><button type="button" class="ib" data-anwk="1" aria-label="Semana siguiente"${w>=lim?' disabled':''}>›</button>`;
    const who=anWho==='mesa'?null:(anWho||me);
    $('#anSub').textContent=who?`${who===me?'lo tuyo':memberName(who)} · ${cur_?'esta semana (todavía en curso)':'semana del '+anLabel(w)} · contra la mesa`:`agente por agente · ${cur_?'esta semana (todavía en curso)':'semana del '+anLabel(w)}`;
    if(!anOk(w)){$('#anBody').innerHTML='<section class="card"><div class="p-empty">Trayendo la semana…</div></section>';anLoad(w).then(()=>{if(cur==='analisis')this.render()});return}
    $('#anBody').innerHTML=who?anAgentHTML(anCalc(who,w)):anMesaHTML(w);
  }
};
