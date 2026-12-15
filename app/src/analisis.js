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
  c.tried=Date.now();
  c.busy=(async()=>{try{
    const to=addDays(w,6);
    const base=()=>sb.from('crm_clients').select(CRM_COLS).neq('brand',ARCH).gte('reg',w).lte('reg',to+' 23:59').order('client_id');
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
  const okD=myD.filter(r=>(r.req&&r.n>=r.req)||(+r.talk_ms||0)>=talkReqOf(r.ded_ms)).length;
  // las horas: cuándo vende la mesa y cuánto vendió él ahí
  const hr=f=>{const h=parseInt(String(f.time||'').slice(0,2),10);return h>=0&&h<24?h:null};
  const hM={};for(const f of F){const h=hr(f);if(h!=null)hM[h]=(hM[h]||0)+1}
  let hb=null;for(let h=0;h<23;h++){const s=(hM[h]||0)+(hM[h+1]||0);if(s&&(!hb||s>hb.n))hb={h,n:s}}
  const hMine=hb?mine.filter(f=>{const h=hr(f);return h===hb.h||h===hb.h+1}).length:0;
  const cm=new Map(),cmo=k=>cm.get(k)||cm.set(k,{news:0,ftd:0}).get(k);for(const r of mineR)cmo(comboKey(r.aff,r.camp,r.country)).news++;for(const f of mine)cmo(comboKey(f.aff,f.camp,f.country)).ftd++;
  const hrs=Array(24).fill(0);for(const f of mine){const h=hr(f);if(h!=null)hrs[h]++}
  const act=new Set([...F.filter(f=>agIds.has(f.uid)).map(f=>f.uid),...own.values(),...rr.filter(r=>agIds.has(r.user_id)).map(r=>r.user_id)]); // los que trabajaron esa semana
  const ftdAvg=act.size?F.filter(f=>agIds.has(f.uid)).length/act.size:0;
  return {uid,w,ftd:mine.length,prev,ftdAvg,C,CM,paises,camps,missed,S,SM,lates:lates.length,lateRate:mine.length?lates.length/mine.length:null,lateMesa:lateM.length?lateM.filter(isLate).length/lateM.length:null,lateAff,
    cm,hrs,rmo:{days:myD.length,n:avg(myD,'n'),talk:avg(myD,'talk_ms'),dead:avg(myD,'dead_ms'),ok:okD},rmoM:{n:avg(allD,'n'),talk:avg(allD,'talk_ms'),dead:avg(allD,'dead_ms')},hb,hMine,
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
    hacer:`cuando ${v('te','le')} entre un new de ${camN(c.camp)?`${camN(c.camp)} (${c.aff||'sin afiliador'} · ${c.pais||'ese país'})`:'esa campaña'}, ${v('llamalo','que lo llame')} primero: es la que se está vendiendo.`,kind:'camp',k:c.k});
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
function anText(A,tu,co){ // co: lo del coaching de la semana anterior, ya en palabras (si hubo)
  const W=anWords(A,tu),v=(a,b)=>tu?a:b,L=[];
  L.push(tu?`tu semana del ${anLabel(A.w)}`:`${memberName(A.uid)} · semana del ${anLabel(A.w)}`);
  L.push('');
  if(co){L.push(co);L.push('')}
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
    const pw=addDays(lw,-7);await coachLoad(pw,true);if(((coachC[pw]||{}).rows||[]).length)await anLoad(pw); // ¿mejoró lo que charlaron la semana anterior?
    const coTxt=(A,tu)=>{const c=coachOf(pw,A.uid);if(!c||!anOk(pw))return '';const b=anBetter(c,anCalc(A.uid,pw),A);
      return `${tu?'lo que acordaste con tu team leader':'lo que charlaron'}: ${clip(c.acuerdo||c.punto,200)} → ${b.v==='up'?'mejoró':b.v==='same'?'sigue igual':'todavía no se ve'} (${b.t}).`};
    const items=[],tl=[];
    for(const m of anAgents()){const A=anCalc(m.id,lw);if(A.empty)continue;items.push({uid:m.id,txt:anText(A,true,coTxt(A,true))});tl.push({lead:true,txt:anText(A,false,coTxt(A,false))})}
    if(!items.length){local.set('anSent',lw);return}
    const head=`el análisis de la semana del ${anLabel(lw)}, agente por agente: abajo va uno por cada uno (${items.length}). a cada agente ya le llegó el suyo. en rendimiento → análisis ("toda la mesa") está el coaching de la semana: un punto por agente para charlar 10 minutos; tocá "lo hablamos" y anotá lo que acordaron.`;
    const r=await Q(sb.rpc('week_send',{w:lw,items:[...items,{lead:true,txt:head},...tl]}));
    local.set('anSent',lw);if(r&&!r.dup)toast('Vitalis mandó el análisis de la semana a cada agente.','ok');
  }catch(e){}finally{anBusy=false}
}
setInterval(anMonday,6e4);

/* ---------- el coaching de la semana (el dueño, 2/12/2026: "sumemos … el coaching para el teamleader") ----------
   Del análisis de la semana, el team leader charla 10 minutos con cada agente un punto (el más flojo, o el que elija) y anota lo que
   acordaron (coaching_set: la primera vez Vitalis se lo escribe al agente por privado). La semana siguiente, el análisis dice si
   mejoró (anBetter: el mismo número, semana contra semana). La fila es de la semana analizada (el lunes). */
let coachC={},coachOk=null; // semana → {rows, at, busy, ok}; coachOk: la tabla existe (sin la migración no se ofrece)
async function coachLoad(w,force){
  if(!sb||!w||coachOk===false)return;
  const c=coachC[w]||(coachC[w]={rows:[],at:0,busy:null,ok:false});if(c.busy)return c.busy;
  if(!force&&c.ok&&Date.now()-c.at<2*6e4)return;
  c.tried=Date.now();
  c.busy=(async()=>{try{Object.assign(c,{rows:await Q(sb.from('coaching').select('*').eq('week',w))||[],at:Date.now(),ok:true});coachOk=true}
    catch(e){if(/coaching|does not exist|PGRST20|42P01/i.test(String(e&&(e.message||e.code)||e)))coachOk=false}finally{c.busy=null}})();
  return c.busy;
}
const coachOf=(w,uid)=>((coachC[w]||{}).rows||[]).find(r=>r.user_id===uid)||null;
// ¿mejoró? c = lo charlado sobre la semana A0; A1 = la semana siguiente. {v: 'up' · 'same' · null (no se puede ver todavía), t}
function anBetter(c,A0,A1){
  if(!A1||A1.empty)return {v:null,t:'sin datos de la semana todavía'};
  const tr=(x1,x0,low,tol,txt)=>{if(x1==null||x0==null)return {v:null,t:txt};const up=low?x1<x0*(1-tol):x1>x0*(1+tol);return {v:up?'up':'same',t:txt}};
  switch(c.kind){
    case 'camp':{const a=A1.cm.get(c.k)||{news:0,ftd:0};return a.ftd?{v:'up',t:`${plural(a.ftd,'FTD')} de esa campaña`}:a.news>=2?{v:'same',t:`${a.news} news de esa campaña y ningún FTD`}:{v:null,t:'no le entraron news de esa campaña'}}
    case 'pais':{const p0=A0.paises.find(p=>p.k===c.k),p1=A1.paises.find(p=>p.k===c.k);if(!p1||p1.n<3)return {v:null,t:`pocos news de ${c.k}`};const r0=p0?p0.rate:0;return tr(p1.rate,r0,false,.1,`${c.k}: ${anPct(p1.rate)} (${p1.d} de ${p1.n}); antes ${anPct(r0)}`)}
    case 'speed':{const m1=A1.S.med,m0=A0.S.med;if(m1==null)return {v:null,t:'sin news gestionados todavía'};return {v:m1<=5||m0!=null&&m1<m0*.8?'up':'same',t:`al new en ${minTxt2(m1)}; antes ${minTxt2(m0)}`}}
    case 'dead':return tr(A1.rmo.dead,A0.rmo.dead,true,.15,`tiempo muerto ${A1.rmo.dead==null?'—':minsTxt(A1.rmo.dead)} por día; antes ${A0.rmo.dead==null?'—':minsTxt(A0.rmo.dead)}`);
    case 'calls':return A1.rmo.days&&A1.rmo.ok===A1.rmo.days?{v:'up',t:`cumplió el mínimo los ${A1.rmo.days} días`}:tr(A1.rmo.n,A0.rmo.n,false,.1,`${A1.rmo.n==null?'—':Math.round(A1.rmo.n)} llamadas por día; antes ${A0.rmo.n==null?'—':Math.round(A0.rmo.n)}`);
    case 'lates':if(!A1.ftd)return {v:null,t:'sin FTDs todavía'};return tr(A1.lateRate,A0.lateRate,true,.15,`${anPct(A1.lateRate)} late; antes ${anPct(A0.lateRate)}`);
    case 'hora':{const h=+c.k,n=(A1.hrs[h]||0)+(A1.hrs[h+1]||0);return n?{v:'up',t:`${plural(n,'FTD')} entre las ${h} y las ${h+2}`}:{v:A1.ftd?'same':null,t:`ninguno entre las ${h} y las ${h+2}`}}
    case 'ftd':return A1.ftd?{v:'up',t:plural(A1.ftd,'FTD')}:{v:A1.C.n>=AN_MIN?'same':null,t:`ningún FTD${A1.C.n?`, con ${A1.C.n} news`:''}`};
    default:return tr(A1.C.rate,A0.C.rate,false,.1,`CR ${anPct(A1.C.rate)}; antes ${anPct(A0.C.rate)}`);
  }
}
const coachChip=b=>b.v==='up'?'<span class="chip ok">mejoró</span>':b.v==='same'?'<span class="chip hot">sigue igual</span>':'<span class="chip">todavía no se ve</span>';
function coachModal(uid,w){
  if(!isLeader()||!noRO())return;
  if(!anOk(w))return toast('Esperá que cargue la semana.','warn');
  const A=anCalc(uid,w),W=anWords(A,true),was=coachOf(w,uid);
  const opts=W.weakX.slice(0,4).map(x=>({kind:x.kind||'otro',k:x.k==null?'':String(x.k),t:x.t,hacer:x.hacer}));
  let sel=was?opts.findIndex(o=>o.kind===was.kind&&o.k===(was.k||'')):opts.length?0:-1;
  const o0=sel>=0?opts[sel]:null;
  modal({title:`coaching con ${esc(memberName(uid))}`,
    body:`<p class="mp">un punto, 10 minutos. Lo que anoten le llega a ${esc(first(uid))} por privado, y la semana que viene se ve si mejoró.</p>
      <div class="co-alm" id="coAlm" hidden></div>
      <div class="co-ops">${opts.map((o,i)=>`<label class="co-op"><input type="radio" name="coOp" value="${i}"${i===sel?' checked':''}><span>${esc(o.t)}</span></label>`).join('')}<label class="co-op"><input type="radio" name="coOp" value="-1"${sel===-1?' checked':''}><span>otra cosa</span></label></div>
      <label class="fld"><span>¿de qué hablaron?</span><textarea id="coPunto" rows="2" maxlength="400">${esc(was?was.punto:o0?o0.t:'')}</textarea></label>
      <label class="fld"><span>¿qué acordaron?</span><textarea id="coAc" rows="3" maxlength="600" placeholder="lo concreto para esta semana">${esc(was?was.acuerdo||'':o0?o0.hacer:'')}</textarea></label><div class="ebox" id="coE"></div>`,
    actions:[...(was?[{l:'Borrar',cls:'l',fn:async()=>{await coachSave(w,uid,{kind:'otro',k:'',punto:'',acuerdo:''})}}]:[]),{l:'Cancelar'},
      {l:was?'Guardar':'Lo hablamos',cls:'pri',fn:async api=>{
        const i=+((api.box.querySelector('[name=coOp]:checked')||{}).value??-1),o=i>=0?opts[i]:null,punto=api.q('#coPunto').value.trim();
        if(!punto){api.q('#coE').textContent='Escribí de qué hablaron.';return false}
        return await coachSave(w,uid,{kind:o?o.kind:'otro',k:o?o.k:'',punto,acuerdo:api.q('#coAc').value.trim()})?undefined:false}}],
    onOpen:api=>{let edited=false;api.q('#coAc').addEventListener('input',()=>{edited=true});if(typeof almCoach==='function')almCoach(api,A,W,opts);
      api.box.addEventListener('change',e=>{if(e.target.name!=='coOp')return;const o=opts[+e.target.value];api.q('#coPunto').value=o?o.t:'';if(!edited)api.q('#coAc').value=o?o.hacer:'';if(!o)api.q('#coPunto').focus()})}});
}
async function coachSave(w,uid,c){
  try{const r=await Q(sb.rpc('coaching_set',{w,uid,kind:c.kind,k:c.k||null,punto:c.punto,acuerdo:c.acuerdo||null}));
    await coachLoad(w,true);if(cur==='analisis')V.analisis.render();
    toast(r&&r.deleted?'Coaching borrado.':r&&r.new?`Anotado: a ${esc(first(uid))} le llegó por privado.`:'Coaching guardado.','ok');return true}
  catch(e){toast('No se pudo guardar el coaching.','err');return false}
}
// el team leader, en "Toda la mesa": un punto por agente y "lo hablamos"; abajo, si mejoró lo de la semana anterior
function coachMesaHTML(w,rows){
  if(coachOk===false||!isLeader()||w>=weekStart(todayS()))return ''; // se charla sobre una semana cerrada (la que viene por defecto: la pasada)
  const done=rows.filter(({m})=>coachOf(w,m.id)).length;
  const it=rows.map(({m,A})=>{const c=coachOf(w,m.id),W=anWords(A,false),wk=c&&W.weakX.find(x=>(x.kind||'otro')===c.kind&&String(x.k??'')===(c.k||'')),p=c?(wk?wk.t:c.punto):W.weak[0]||''; // al team leader, en tercera persona
    return `<div class="mv-i ${c?'an-ok':''}"><div class="ic">${avatar(m.name)}</div><div><div class="tt"><span class="co-n">${esc(first(m.id))}</span> · ${p?esc(clip(p,150)):'<span class="d">nada flojo: a felicitar</span>'}</div>${c&&c.acuerdo?`<div class="ss">acordaron: ${esc(clip(c.acuerdo,160))}</div>`:''}</div>
      <div class="ac"><button type="button" class="btn sm${c?'':' pri'}" data-coach="${esc(m.id)}">${c?'✓ hablado':'lo hablamos'}</button></div></div>`}).join('');
  return `<section class="card co-c"><div class="card-h"><h3>coaching de la semana</h3><span class="p-sub">un punto por agente, 10 minutos · ${done} de ${rows.length} charlados</span></div><div class="mv">${it}</div></section>`;
}
function coachBetterHTML(w,uids){ // lo charlado sobre la semana anterior, contra esta
  if(coachOk===false)return '';
  const pw=addDays(w,-7),L=((coachC[pw]||{}).rows||[]).filter(c=>uids.includes(c.user_id));
  if(!L.length||!anOk(pw))return '';
  const it=L.map(c=>{const A0=anCalc(c.user_id,pw),b=anBetter(c,A0,anCalc(c.user_id,w)),wk=anWords(A0,false).weakX.find(x=>(x.kind||'otro')===c.kind&&String(x.k??'')===(c.k||''));
    return `<tr><td><span class="eq-who">${avatar(memberName(c.user_id))}${esc(first(c.user_id))}</span></td><td class="an-w">${esc(clip(wk?wk.t:c.punto,120))}${c.acuerdo?`<div class="d">acordaron: ${esc(clip(c.acuerdo,120))}</div>`:''}</td><td>${coachChip(b)}<div class="d">${esc(b.t)}</div></td></tr>`}).join('');
  return `<section class="card co-c"><div class="card-h"><h3>¿mejoró lo que charlaron?</h3><span class="p-sub">el coaching de la semana del ${esc(anLabel(pw))}, contra esta</span></div><div class="p-tablewrap"><table class="pt an-t"><thead><tr><th>Agente</th><th>Lo que charlaron</th><th>Esta semana</th></tr></thead><tbody>${it}</tbody></table></div></section>`;
}
// el agente (o el team leader mirando a uno): lo acordado sobre esta semana y si mejoró lo de la anterior
function coachAgentHTML(A){
  if(coachOk===false)return '';
  const tu=A.uid===me,w=A.w,pw=addDays(w,-7),c=coachOf(w,A.uid),c0=coachOf(pw,A.uid),lead=isLeader()&&!tu;
  if(!c&&!c0&&!lead)return '';
  let h='';
  if(c)h+=`<div class="mv-i an-ok"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-check"/></svg></div><div><div class="tt">${esc(c.punto)}</div>${c.acuerdo?`<div class="ss">${tu?'acordaste':'acordaron'}: <b>${esc(c.acuerdo)}</b></div>`:''}<div class="ss">con ${esc(first(c.done_by)||'el team leader')} · ${esc(dm(ymd(new Date(c.done_at))))}</div></div><div class="ac">${lead?`<button type="button" class="btn sm" data-coach="${esc(A.uid)}">editar</button>`:''}</div></div>`;
  else if(lead)h+=`<div class="mv-i"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-diana"/></svg></div><div><div class="tt">${esc(anWords(A,false).weak[0]||'nada flojo: a felicitar')}</div><div class="ss">todavía no lo charlaron</div></div><div class="ac"><button type="button" class="btn sm pri" data-coach="${esc(A.uid)}">lo hablamos</button></div></div>`;
  if(c0&&anOk(pw)){const b=anBetter(c0,anCalc(A.uid,pw),A);h+=`<div class="mv-i ${b.v==='up'?'an-ok':b.v==='same'?'urg':''}"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-${b.v==='up'?'check':b.v==='same'?'alerta':'info'}"/></svg></div><div><div class="tt">la semana anterior: ${esc(clip(c0.punto,140))}</div><div class="ss">${coachChip(b)} ${esc(b.t)}</div></div><div class="ac"></div></div>`}
  return `<section class="card co-c"><div class="card-h"><h3>${tu?'lo que acordaste con tu team leader':'coaching'}</h3></div><div class="mv">${h}</div></section>`;
}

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
    ${coachAgentHTML(A)}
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
  return coachMesaHTML(w,rows)+coachBetterHTML(w,rows.map(x=>x.m.id))+`<section class="card"><div class="card-h"><h3>la mesa, agente por agente</h3><span class="p-sub">tocá uno para ver su análisis completo</span></div><div class="p-tablewrap"><table class="pt an-t"><thead><tr><th>Agente</th><th class="r">FTDs</th><th class="r">CR</th><th class="r">Al new en</th><th class="r">Muerto</th><th>Lo más flojo</th></tr></thead><tbody>${rows.map(({m,A})=>{const W=anWords(A,false);
    return `<tr class="an-row" data-anwho="${esc(m.id)}"><td><span class="eq-who">${avatar(m.name)}<b>${esc(m.name)}</b></span></td><td class="r"><b>${A.ftd}</b> ${arrow(A.ftd,A.prev)}</td><td class="r">${anPct(A.C.rate)}</td><td class="r">${minTxt2(A.S.med)}</td><td class="r">${A.rmo.dead==null?'—':esc(minsTxt(A.rmo.dead))}</td><td class="an-w">${W.weak.length?esc(clip(W.weak[0],120)):'<span class="ok">nada flojo</span>'}</td></tr>`}).join('')}</tbody></table></div></section>`;
}
V.analisis={
  build(){
    $('#anWho').addEventListener('change',e=>{anWho=e.target.value;this.render()});
    $('#v-analisis').addEventListener('click',e=>{
      const b=e.target.closest('[data-anwk]');if(b){const d=+b.dataset.anwk,nw=addDays(anWk,7*d),lim=weekStart(todayS());if(nw<=lim&&nw>=addDays(lim,-7*5)){anWk=nw;this.render()}return}
      const co=e.target.closest('[data-coach]');if(co){coachModal(co.dataset.coach,anWk);return}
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
    { // el coaching de esta semana y de la anterior (para ver si mejoró), y la semana anterior entera si hubo coaching
      const pw=addDays(w,-7),need=[];
      const fresh=c=>c&&(c.ok||c.busy||Date.now()-(c.tried||0)<3e4); // lo que falló no se pide de nuevo enseguida
      for(const x of [w,pw])if(coachOk!==false&&!fresh(coachC[x]))need.push(coachLoad(x));
      if(((coachC[pw]||{}).rows||[]).length&&!fresh(anCache[pw]))need.push(anLoad(pw));
      if(need.length)Promise.all(need).then(()=>{if(cur==='analisis'&&anWk===w)this.render()});
    }
    $('#anBody').innerHTML=who?anAgentHTML(anCalc(who,w)):anMesaHTML(w);
  }
};
