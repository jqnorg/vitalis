/* ============================================================
   La previa (el dueño, 2/12/2026: "sumemos la previa… lo de la previa que se mande un mensaje apenas esté pronto"): como la
   reunión de un minuto antes del turno de los equipos de atención grandes. Apenas arranca el día de trabajo (desde las 9:00,
   PREVIA_HM), el Vitalis del team leader o del admin la arma y Vitalis la escribe en "Toda la mesa" (previa_send: una por día y
   mesa): lo de ayer (FTDs y quién, el que más llamó, los news y cuántos depositaron), la campaña caliente de ayer (mesa + piso),
   el mes contra el target y el mínimo de hoy. Sin regla, tema ni guía del día (los sacó el dueño).
   En home, arriba, la tarjeta de hoy (opción B, la eligió el dueño: el mes como titular en negro, la campaña caliente y el resto
   en pastillas; al team leader, antes de que salga, "mandarla ya").
   Es lo único que consulta la base aunque la mesa esté quieta (una vez por día, a la mañana).
   ============================================================ */
const PREVIA_HM='09:00',PREVIA_END='13:00';
// la previa espera a que la estación lea los depósitos de la mañana (3/12/2026: la venta de Sofía de las 18:35 entró a las 9:13, cuando la estación
// volvió a leer el CRM, y la previa ya había salido a las 9:00 sin ella). Si la estación no lee hasta las 9:45 (PREVIA_WAIT), sale igual.
const PREVIA_WAIT='09:45';let pvTrxAt=0;
function previaTrxReady(te){
  const r=(stRows||[]).find(x=>x.vista==='trx');if(!r)return true; // sin estación de depósitos: no hay a quién esperar
  const ok=r.last_ok&&new Date(r.last_ok)>=new Date(te+'T'+PREVIA_HM+':00');
  if(!ok){pvTrxAt=0;return nowHM()>=PREVIA_WAIT}
  if(!pvTrxAt)pvTrxAt=Date.now();
  return Date.now()-pvTrxAt>=2*6e4||nowHM()>=PREVIA_WAIT; // dos minutos más, para que terminen de entrar las ventas que leyó
}
let pv={d:'',row:null,at:0,busy:null,ok:false},previaBusy=false,previaErrAt=0;
async function previaLoad(force){
  if(!sb||isDirector())return;
  const te=todayS();if(pv.busy)return pv.busy;
  if(!force&&pv.d===te&&Date.now()-pv.at<5*6e4)return;
  pv.busy=(async()=>{try{const L=await Q(sb.from('previas').select('*').eq('date',te));Object.assign(pv,{d:te,row:(L||[])[0]||null,at:Date.now(),ok:true})}
    catch(e){Object.assign(pv,{d:te,at:Date.now()})}finally{pv.busy=null}})();
  return pv.busy;
}
const pvDia=d=>DIAL[parseYMD(d).getDay()];
// los datos de la previa (la tarjeta de home se dibuja de acá) y el texto para el chat
function previaData(d,y,rmo,ys){ // ys: los días de "ayer" cuando se trabajó un fin de semana o feriado (14/12/2026; ver ayerDays en home.js)
  ys=ys&&ys.length?ys:[y];const inY=x=>ys.includes(x);
  const D={d,y,yT:ys.length>1?(ys.every(x=>[0,6].includes(parseYMD(x).getDay()))?'el fin de semana':'estos días'):y===addDays(d,-1)?'ayer':`el ${pvDia(y)}`,ftd:0,by:[],best:null,calls:null,news:null,hot:null,mes:null,min:minCalls()};
  if(ys.length>1)D.ys=ys;
  if(typeof ayerBase==='function'){const b=ayerBase();if(ys[0]>b)D.prev={t:`el ${pvDia(b)}`,ftd:team.filter(f=>f.date===b&&!isArch(f.brand)).length}} // el último día hábil, en un renglón
  const F=team.filter(f=>inY(f.date)&&!isArch(f.brand));D.ftd=F.length;
  if(F.length){
    const c=new Map();for(const f of F)c.set(f.uid,(c.get(f.uid)||0)+1);
    const S=[...c].sort((a,b)=>b[1]-a[1]),[top,tn]=S[0];
    D.by=S.slice(0,8).map(([u,n])=>({nm:memberName(u),f:first(u),n}));
    if(tn>1&&(!S[1]||S[1][1]<tn)){const cs=[...new Set(F.filter(f=>f.uid===top).map(f=>camN(f.camp)?`${camN(f.camp)} · ${paisOf(f.country)}`:paisOf(f.country)).filter(Boolean))];D.best={nm:memberName(top),f:first(top),n:tn,camps:cs.slice(0,2)}}
  }
  {const sm=new Map();for(const x of rmo||[]){if(!inY(x.date)&&ys.length>1)continue;const o=sm.get(x.user_id)||sm.set(x.user_id,{user_id:x.user_id,n:0}).get(x.user_id);o.n+=+x.n||0} // varios días: la suma de cada uno
   const r=[...sm.values()].filter(x=>!isLeadUid(x.user_id)).sort((a,b)=>(b.n||0)-(a.n||0))[0];if(r&&r.n>=50)D.calls={nm:memberName(r.user_id),f:first(r.user_id),n:r.n}}
  if(typeof trC!=='undefined')for(const y1 of ys)if(trC[y1]&&trC[y1].ok){const R=trC[y1].rows.filter(r=>regDay(r)===y1&&trMine(r));if(R.length){const g=trGroup(R,()=>'t',()=>'').get('t');D.news={n:(D.news?D.news.n:0)+g.n,dep:(D.news?D.news.dep:0)+g.dep}}}
  {const m=new Map();for(const f of [...team,...floor]){if(!inY(f.date)||isArch(f.brand)||(!f.aff&&!camN(f.camp)))continue;const k=comboKey(f.aff,f.camp,f.country);const o=m.get(k)||m.set(k,{n:0,piso:0,aff:String(f.aff||''),camp:camN(f.camp),pais:paisOf(f.country)}).get(k);o.n++;if(f.piso)o.piso++}
    const H=[...m.values()].filter(o=>o.n>=2).sort((a,b)=>b.n-a.n)[0];if(H)D.hot=H}
  {const S=mesaMes(ymNow());D.mes={n:S.n,T:S.T,falta:S.falta,quedan:S.quedan,porDia:S.porDia}}
  return D;
}
function previaTxt(D){
  const L=[`la previa · ${pvDia(D.d)} ${dm(D.d)}`,''],yT=D.yT;
  if(D.ftd){L.push(`${yT} la mesa hizo ${plural(D.ftd,'FTD')}: ${D.by.slice(0,6).map(b=>`${b.f} ${b.n}`).join(', ')}${D.by.length>6?'…':''}.`);
    if(D.best)L.push(`${D.best.f} hizo ${D.best.n}${D.best.camps.length?` (${D.best.camps.join('; ')})`:''}: preguntale cómo los encaró.`)}
  else L.push(`${yT} no hubo FTDs en la mesa.`);
  if(D.prev)L.push(`${D.prev.t} la mesa hizo ${plural(D.prev.ftd,'FTD')}.`);
  if(D.calls)L.push(`más llamadas: ${D.calls.f}, ${D.calls.n}.`);
  if(D.news)L.push(`entraron ${D.news.n} news y depositaron ${D.news.dep} (${trPc(D.news.n?D.news.dep/D.news.n:0)}).`);
  if(D.hot)L.push(`la campaña caliente: ${campTxt(D.hot.aff,D.hot.camp,D.hot.pais)}, ${plural(D.hot.n,'FTD')} ${yT}${D.hot.piso?` (${D.hot.piso} en el piso)`:''}. si te entra un new de ahí, llamalo primero.`);
  {const S=D.mes;L.push(S.T?(S.falta?`el mes: ${S.n} de ${S.T} FTDs; faltan ${S.falta}${S.quedan?` en ${plural(S.quedan,'día','días')} de trabajo, unos ${nf(S.porDia,1)} por día`:''}.`:`el mes: ${S.n} de ${S.T} FTDs. ¡target cumplido!`):`el mes va ${plural(S.n,'FTD')}.`)}
  L.push(`hoy: ${D.min} llamadas o 2 h 30 habladas.`);
  L.push('','buen día y a vender.');
  let t=L.join('\n');if(t.length>1500)t=t.slice(0,1490)+'…';return t;
}
// apenas arranca el día de trabajo, el Vitalis del team leader o del admin la manda (si otro ya la mandó, previa_send contesta dup)
async function previaCheck(force){
  if(!ready||!sb||readOnly||!isLeader()||previaBusy)return;
  if(!force&&(Date.now()-previaErrAt<10*6e4||performance.now()<9e4))return; // recién abierto: que llegue lo nuevo antes de armarla
  const te=todayS();if(noTrabajo(te)||nowHM()<PREVIA_HM||nowHM()>=PREVIA_END)return;
  if(!force&&(local.get('previa','')||'')>=te)return;
  if(!force&&!previaTrxReady(te))return;
  previaBusy=true;
  try{
    await previaLoad(true);
    if(pv.row&&pv.row.sent_at){local.set('previa',te);return}
    if(!(await extraLoad())){previaErrAt=Date.now();return} // sin saber si se trabajó el fin de semana, no sale: reintenta
    const ys=ayerDays(),y=ys[ys.length-1];
    const [rm]=await Promise.all([rmoLoad(ys[0],y).catch(()=>[]),...ys.map(x=>trLoad(x))]);
    const D=previaData(te,y,rm||[],ys),r=await Q(sb.rpc('previa_send',{d:te,txt:previaTxt(D),data:D}));
    local.set('previa',te);await previaLoad(true);
    if(r&&!r.dup)toast('Vitalis mandó la previa a la mesa.','ok');
    if(cur==='home')previaCard();
  }catch(e){previaErrAt=Date.now();if(force)toast('No se pudo mandar la previa.','err')}finally{previaBusy=false}
}
setInterval(()=>previaCheck(),6e4);

/* ---------- en home ---------- */
const pvIc=(ic,t)=>`<span class="h-ic ${t}"><svg class="ic" aria-hidden="true"><use href="#i-${ic}"/></svg></span>`;
const pvAvs=D=>D.by.slice(0,6).map(b=>`<span class="pv-av" title="${esc(b.nm)}">${avatar(b.nm)}<b>${b.n}</b></span>`).join('');
const pvK=x=>`<span class="keep">${esc(x)}</span>`;
const pvHot=D=>D.hot?{t:`${pvK(D.hot.camp||'sin campaña')} · ${esc(D.hot.pais||'')}`,s:`${pvK(D.hot.aff)} · ${plural(D.hot.n,'FTD')} ${esc(D.yT)}${D.hot.piso?` (${D.hot.piso} en el piso)`:''} · si te entra un new de ahí, llamalo primero`}:null;
function pvB(D){
  const S=D.mes,pc=S.T?Math.min(100,Math.round(S.n/S.T*100)):0,H=pvHot(D);
  const head=S.T?(S.falta?`faltan ${S.falta} FTDs`:'¡target cumplido!'):`${plural(S.n,'FTD')} en el mes`;
  const chips=[D.best?`${pvIc('racha','t-a')}<span>preguntale a ${esc(D.best.f)}: hizo ${D.best.n}${D.best.camps.length?` (${pvK(D.best.camps[0])})`:''}</span>`:'',
    D.news?`${pvIc('clientes','t-k')}<span>news ${esc(D.yT)}: ${D.news.n} · ${trPc(D.news.n?D.news.dep/D.news.n:0)} depositaron</span>`:'',
    `${pvIc('phone','t-b')}<span>hoy: ${D.min} llamadas o 2 h 30${D.calls?` · más llamadas ${esc(D.yT)}: ${esc(D.calls.f)} ${D.calls.n}`:''}</span>`].filter(Boolean);
  return `<div class="pv-hero">
      <div class="pv-h1"><div class="lb">el mes</div><div class="big">${head}</div>${S.T?`<div class="pv-bar"><i style="width:${pc}%"></i></div><div class="s">${S.n} de ${S.T}${S.falta&&S.quedan?` · unos ${nf(S.porDia,1)} por día en ${plural(S.quedan,'día','días')} de trabajo`:''}</div>`:''}</div>
      <div class="pv-h2"><div class="lb">${esc(D.yT)}</div><div class="big">${plural(D.ftd,'FTD')}</div><div class="pv-avs">${pvAvs(D)}</div>${D.late?`<div class="s">${plural(D.late,'llegó','llegaron')} después de la previa</div>`:''}</div>
    </div>
    ${H?`<div class="pv-box">${pvIc('flame','t-r')}<div><div class="lb">la campaña caliente</div><div class="pv-x">${H.t}</div><div class="s">${H.s}</div></div></div>`:''}
    <div class="pv-chips">${chips.map(c=>`<span class="pv-chip">${c}</span>`).join('')}</div>`;
}
// lo de ayer y el mes, con las ventas de ahora (3/12/2026: la venta de Sofía de las 18:35 entró a las 9:13 y la previa siguió diciendo 4 FTDs y
// "el mes va 9"): la tarjeta toma de las ventas cargadas quién vendió ayer, la campaña caliente y el mes; las llamadas y los news quedan como salieron
function pvLive(D){
  if(!ready||!team.length||!D.y)return D;
  const L=previaData(D.d,D.y,null,D.ys),late=Math.max(0,L.ftd-(D.ftd||0));
  return {...D,ftd:L.ftd,by:L.by,best:L.best,hot:L.hot||D.hot,mes:L.mes,late};
}
function previaCard(){
  const el=$('#iPrevia'),h=$('#hmPreviaH');if(!el||!h)return;
  const te=todayS(),row=pv.d===te?pv.row:null,L=isLeader()&&!isDirector();
  const sent=!!(row&&row.body),show=sent||(L&&pv.ok&&!noTrabajo(te)&&nowHM()<PREVIA_END);
  el.hidden=h.hidden=!show;if(!show)return;
  if(sent){
    const D=row.data&&row.data.mes?pvLive(row.data):null,ls=row.body.split('\n');
    const top=`<div class="pv-top"><span class="p-sub">${esc(ls[0].replace(/^la previa · /,''))} · de Vitalis, en Toda la mesa${row.sent_at?` a las ${esc(hhmm(Date.parse(row.sent_at)))}`:''}</span></div>`;
    el.innerHTML=top+(D?pvB(D)
      :`<div class="pv-b">${ls.slice(1).filter(x=>x.trim()).map(x=>`<p>${esc(x)}</p>`).join('')}</div>`); // sin datos, como texto
  }else{
    el.innerHTML=`<div class="pv-top"><span class="p-sub">sale sola a partir de las ${PREVIA_HM} en Toda la mesa: lo de ayer, la campaña caliente y el mes.</span><span class="grow"></span>${nowHM()>=PREVIA_HM?'<button type="button" class="btn sm pri" data-pv="ya">mandarla ya</button>':''}</div>`;
  }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-pv]');if(!b||!ready)return;if(b.dataset.pv==='ya'){b.disabled=true;previaCheck(true)}});
