/* ---------- home (27/11/2026, lo definió el dueño): lo de hoy, tuyo y de la mesa, en una sola página con un selector grande de partes.
   1) para hacer ahora: el new en New → copiar ID; la agenda vencida → ya lo llamé; la tarea → ya la hice; el aviso del team leader → leído; la falla de pago → ok
      (lista tipo movimientos, `.mv`; lo marcado ok/leído queda dos días en `local` `hmDone`). Debajo, las acciones redondas (agendar, copiar el new, baño, 10, 30, compartir).
   2) mi turno (lo que era la franja del Inicio, `#iTurno`, con el RMO). 3) la mesa hoy (la mesa contra su target y las ventas de hoy).
   Para el team leader y el admin, en "para hacer ahora" van los avisos de la mesa (`cmData().al`), **uno por tipo** (el dueño, 27/11/2026, sacó "Para atender ya": llamó a otro con uno en Talking · descanso pasado · agendas vencidas sin cerrar · sin llamar o RMO t3),
   y debajo de "la mesa hoy" el Manager (news en curso y por agente, `V.callman` en `#cmBody`). Se entra siempre acá (`landing`). ---------- */
const HM_KEEP=2*864e5;
const hmDone=()=>{const d=local.get('hmDone',{}),now=Date.now();let ch=false;for(const k in d)if(now-(d[k]||0)>HM_KEEP){delete d[k];ch=true}if(ch)local.set('hmDone',d);return d};
const hmAgo=ms=>cmAgo(Math.max(0,ms));
const hmRow=(lv,ic,t,s,acts)=>`<div class="mv-i ${lv}"><div class="ic"><svg class="ic" aria-hidden="true"><use href="#i-${ic}"/></svg></div><div><div class="tt">${t}</div>${s?`<div class="ss">${s}</div>`:''}</div><div class="ac">${acts}</div></div>`;
const hmBtn=(l,a,cls='')=>`<button type="button" class="btn ${cls}" ${a}>${esc(l)}</button>`;
// lo que hay que hacer ahora (el agente); el team leader no gestiona clientes
function hmAhora(){
  // lo mínimo (el dueño, 27/11/2026: "hay demasiadas notificaciones"): cada new es una fila (es lo urgente); las agendas vencidas, las tareas y los avisos van en una fila cada uno, con la cuenta
  const now=Date.now(),te=todayS(),D=hmDone(),L=[];
  if(!tlView()){
    const news=newsOf(me).filter(inNew).map(r=>({r,a:assignedAt(r)||+regAt(r)||0})).sort((a,b)=>(a.a||0)-(b.a||0));
    for(const x of news.slice(0,5))L.push({w:0,h:hmRow('urg','cliente',`new <b>${esc(x.r.id)}</b>${x.r.country?` · ${esc(paisOf(x.r.country))}`:''}`,`pasalo a Talking${x.a?` · te llegó hace ${hmAgo(now-x.a)}`:''}${x.r.camp||x.r.aff?` · ${esc(campNom(x.r.aff,x.r.camp,''))}`:''}`,hmBtn('copiar ID',`data-hm="copiar" data-id="${esc(x.r.id)}"`,'pri'))});
    if(news.length>5)L.push({w:0,h:hmRow('urg','cliente',`y <b>${news.length-5}</b> news más sin gestionar`,'',hmBtn('ver',`data-go="agenda"`))});
    const venc=pend.filter(p=>!p.done&&parseDue(p.due)<=now&&!soldOf(p.id)).sort((a,b)=>parseDue(a.due)-parseDue(b.due));
    if(venc.length===1){const p=venc[0];L.push({w:1,h:hmRow('imp','agenda',`agenda <b>${esc(p.id)}</b>${p.kw?` · ${esc(p.kw)}`:''}`,`era a las ${esc(p.due.slice(11,16))} · hace ${hmAgo(now-parseDue(p.due))}`,hmBtn('ya lo llamé',`data-hm="agHecho" data-id="${esc(p._id)}"`,'pri')+hmBtn('+1 h',`data-hm="agPos" data-id="${esc(p._id)}"`))})}
    else if(venc.length)L.push({w:1,h:hmRow('imp','agenda',`<b>${venc.length}</b> agendas vencidas`,`la más vieja, <b>${esc(venc[0].id)}</b>, era a las ${esc(venc[0].due.slice(11,16))}`,hmBtn('ver agenda',`data-go="agenda"`,'pri'))});
    const tk=pendingTasks();
    if(tk.length===1){const t=tk[0];L.push({w:2,h:hmRow('imp','tareas',`tarea de <b class="nm">${esc(first(t.by))}</b>: ${esc(clip(taskTxt(t),120))}`,t.due?`para ${esc(dueTxt(t.due))}`:'',hmBtn('ya la hice',`data-hm="tkHecha" data-id="${esc(t._id)}"`,'pri'))})}
    else if(tk.length)L.push({w:2,h:hmRow('imp','tareas',`<b>${tk.length}</b> tareas pendientes`,esc(clip(taskTxt(tk[0]),100))+' …',hmBtn('ver tareas',`data-go="tareas"`,'pri'))});
  }
  const av=[];for(const c of chats)for(const m of (msgs[c.id]||[]))if(m.aviso&&m.uid!==me&&now-m.t<12*36e5&&!D['av:'+m._id])av.push({m,c});
  if(av.length){const {m,c}=av[av.length-1],sh=chatShut(),k=sh?null:msgCard(m.body),txt=sh?'abrí el chat para verlo.':k?(k.title||'datos')+(k.rest?': '+k.rest:''):msgTxt(m.body);
    L.push({w:3,h:hmRow('inf','campana',av.length===1?`aviso de <b class="nm">${esc(first(m.uid))}</b>`:`<b>${av.length}</b> avisos, el último de <b class="nm">${esc(first(m.uid))}</b>`,esc(clip(txt,140)),hmBtn('ver',`data-hm="chat" data-id="${esc(c.id)}"`)+hmBtn('leído',`data-hm="ok" data-key="${av.map(x=>'av:'+x.m._id).join(' ')}"`,'pri'))})}
  if(isLeader()&&crm.ok){ // los avisos de la mesa, uno por tipo, con todos los agentes en la misma situación juntos (lo pidió el dueño)
    const by=new Map();for(const a of cmData().al){const k=a.k==='quiet'||a.k==='q3'?'ritmo':a.k;(by.get(k)||by.set(k,[]).get(k)).push(a)}
    const KD={talk:[0,'urg','cliente','llamó a otro con uno en Talking','llamaron a otro con uno en Talking'],rest:[1,'imp','turnos','pasado del descanso','pasados del descanso'],agenda:[1,'imp','agenda','con agendas vencidas sin cerrar','con agendas vencidas sin cerrar'],ritmo:[2,'inf','alerta','sin llamar o RMO t3','sin llamar o RMO t3'],nocrm:[3,'inf','alerta','sin la duración del CRM (¿extensión vieja?)','sin la duración del CRM (¿extensión vieja?)']};
    for(const [k,xs] of by){const d=KD[k];if(!d)continue;const us=[...new Set(xs.map(a=>a.uid))];
      L.push({w:4+d[0],h:hmRow(d[1],d[2],us.length===1?esc(xs[0].t):`<b>${us.length}</b> agentes ${d[4]}`,us.length===1&&xs.length===1?'':esc(xs.map(a=>a.t).join(' · ')),hmBtn('ver',`data-hmsec="cmBody"`))})}}
  L.sort((a,b)=>a.w-b.w);
  return {n:L.length,html:L.length?`<div class="mv">${L.map(x=>x.h).join('')}</div>`:`<div class="mv"><div class="mv-empty"><b>todo al día.</b> cuando entre un new, venza una agenda o te manden una tarea, aparece acá.</div></div>`};
}
function hmActs(){
  const nx=tlView()?null:newsOf(me).filter(inNew)[0];
  return `<button type="button" class="act pri" data-go="agenda" title="Agendar un contacto"><i><svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg></i>agendar</button>
    ${nx?`<button type="button" class="act" data-hm="copiar" data-id="${esc(nx.id)}" title="Copiar el ID del próximo new en New"><i>ID</i>copiar new</button>`:''}
    ${turnoState().t?`<button type="button" class="act" data-act="bano"><i><svg class="ic" aria-hidden="true"><use href="#i-turnos"/></svg></i>baño</button><button type="button" class="act" data-act="d10"><i>10</i>10 min</button><button type="button" class="act" data-act="d30"><i>30</i>30 min</button>`:`<button type="button" class="act" data-act="entrada"><i><svg class="ic" aria-hidden="true"><use href="#i-turnos"/></svg></i>entrada</button>`}
    ${isLeader()&&dedOk!==false?`<button type="button" class="act" data-ded="new" title="Descontar tiempo de la jornada: una reunión, una capacitación, el sistema caído"><i><svg class="ic" aria-hidden="true"><use href="#i-clock"/></svg></i>descontar</button>`:''}
    <button type="button" class="act" data-go="chat"><i><svg class="ic" aria-hidden="true"><use href="#i-chat"/></svg></i>chat</button>`;
}
V.home={
  k:'',
  build(){
    V.callman.build();
    document.addEventListener('click',e=>{
      const hs=e.target.closest('[data-hmsec]');if(hs){const el=$('#'+hs.dataset.hmsec);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});return}
      const sl=e.target.closest('#hmSel [data-sec]');if(sl){const el=$('#'+sl.dataset.sec);if(el)el.scrollIntoView({behavior:'smooth',block:'start'});$$('#hmSel button').forEach(b=>b.classList.toggle('on',b===sl));return}
      const b=e.target.closest('[data-hm]');if(!b||!ready)return;
      const {hm,id,key}=b.dataset;
      if(hm==='copiar')openFicha(id);
      else if(hm==='chat')go('chat',{chat:id});
      else if(hm==='ok'){const d=hmDone();for(const k of key.split(' '))d[k]=Date.now();local.set('hmDone',d);refresh()}
      else if(hm==='agHecho'){const p=pend.find(x=>x._id===id);if(p&&noRO())pendHecho(p)}
      else if(hm==='agPos'){const p=pend.find(x=>x._id===id);if(p&&noRO())posponer(p,60)}
      else if(hm==='tkHecha'){if(noRO())B.taskDone(id,true)}
    });
    setInterval(()=>{if(ready&&cur==='home'&&!document.hidden&&!quieto())refresh()},6e4); // los "hace X min" se mueven solos
  },
  render(){
    const now=new Date(),te=todayS(),h=now.getHours(),TL=tlView();
    $('#hmHola').textContent=`${h<13?'buen día':h<20?'buenas tardes':'buenas noches'}, ${profile.name.split(/\s+/)[0]}`;
    $('#hmFecha').textContent=`${DIAL[now.getDay()]} ${+te.slice(8)} de ${MES[now.getMonth()]}`;
    $('#hmActs').innerHTML=hmActs(); // sin "para hacer ahora" (el dueño, 27/11/2026: "no sirve de nada"); `hmAhora` queda sin uso
    almDiaCard();almDiaLoad(); // Almendra: el resumen del día y los avisos, arriba (almdia.js)
    previaCard();if(!quieto())previaLoad().then(()=>{if(cur==='home')previaCard()}); // la previa de hoy, arriba
    $('#hmSel').innerHTML=[...($('#iPrevia').hidden?[]:[['hmPreviaH','la previa',0]]),...(TL?[]:[['hmTurnoH','mi turno',0]]),['hmAyerH','ayer',0],['hmMesaH','la mesa hoy',0]].map(([k,l,n],i)=>`<button type="button" data-sec="${k}"${i===0?' class="on"':''}>${esc(l)}${n?`<span class="n">${n}</span>`:''}</button>`).join('');
    {const b=$('#nbHome');if(b)b.textContent=''}
    $('#iTurno').hidden=TL;$('#hmTurnoH').hidden=TL;
    crmLoad();
    $('#iMesa').hidden=false;$('#iMesa').innerHTML=TL?mesaBoard():mesaCard();
    $('#iHoy').innerHTML=hoyMesaCard();
    ayerCard();
    const L=isLeader();$('#cmBody').hidden=!L;$('#cmSub').hidden=!L;if(L)V.callman.render({});
    hotNotify();
    this.turno(true);
  },
  turno(force){
    if(cur!=='home'||tlView())return;
    const {t,b,h,key}=turnoState(),now=Date.now(),day=t||h;
    if(force||key!==this.k){
      this.k=key;let bt='';
      if(!t)bt=h&&h.out?'<button type="button" class="btn" data-act="entrada">reabrir turno</button>':'<button type="button" class="btn pri big" data-act="entrada">marcar entrada</button>';
      else if(b)bt=`<button type="button" class="btn pri big" data-act="vuelta">volví ${isBano(b)?'del baño':'del descanso'}</button>`;
      if(day)bt+='<button type="button" class="btn" data-go="turnos" title="Ver, deshacer o corregir las marcas en Turnos">corregir</button>';
      $('#itBtns').innerHTML=bt;
    }
    let st='<span class="dim">la entrada se marca sola con tu primera llamada.</span>';
    if(day){
      const m=metr(day,now);
      if(b&&isBano(b))st=`<span class="big">${mmss(now-b.s)}</span><span>en el baño desde las ${hhmm(b.s)}</span>`;
      else if(b){const left=b.s+b.k*6e4-now;st=`<span class="big${left<0?' hot':''}">${left>=0?mmss(left):'+'+mmss(-left)}</span><span>descanso de ${b.k}': ${left>=0?'volvés a las '+hhmm(b.s+b.k*6e4):sp('hot','te pasaste')}</span>`}
      else if(t){const rest=m.salidaEst-now;st=`<span class="big">${durS(m.total)}</span><span>${rest>0?`salís a las ${hhmm(m.salidaEst)}, faltan ${dur(rest)}`:m.extra>0?sp('hot','+'+dur(m.extra)+' extra'):`ya es tu hora de salida (${hhmm(m.salidaEst)})`}</span>`}
      else st=`<span class="big">${durS(m.total)}</span><span>${hhmm(day.in)} a ${hhmm(day.out)}, ${Math.abs(m.extra)<6e4?'justo':m.extra>0?sp('hot','+'+dur(m.extra)+' extra'):dur(-m.extra)+' menos'}</span>`;
    }
    $('#itState').innerHTML=st;
    {const el=$('#itRitmo');if(el){const h=ritmoKpis(me);el.hidden=!h;el.innerHTML=h}}
    $('#itMarks').innerHTML=day?`<span class="marks">${marksHTML(day)}</span>`:'';
    $('#itTl').innerHTML=day?timeline(day,now):'';
    lowerize($('#iTurno'));
  },
};

/* ---------- ¿qué pasó ayer? (el dueño, 1/12/2026) ----------
   El último día de trabajo antes de hoy, con lo guardado (rmo_days, ventas, agendas): para el agente lo suyo —llamadas, hablado,
   tiempo muerto y franja, FTDs, agendas— y la frase del cierre; para el team leader y el admin, la mesa: FTDs por agente,
   llamadas y quién llegó, las franjas y el hablado. Se dibuja en #iAyer (home) apenas llega rmo_days. */
function ayerBase(){let d=todayS();for(let k=0;k<10;k++){d=addDays(d,-1);const w=noTrabajo(d);if(!w||w==='falta')return d}return addDays(todayS(),-1)}
/* Un sábado, domingo o feriado en que igual se trabajó (el dueño, 14/12/2026: "el sábado se trabajó y no se contó como 'ayer'… puede volver
   a pasar"): Vitalis lo sabe solo, por las llamadas guardadas de ese día (rmo_days). "Ayer" pasa a ser esos días (todos los que hubo
   entre el último día hábil y hoy) y el último día hábil queda en un renglón. No cambia el sueldo, los días hábiles ni los targets. */
const EXTRA_MIN=30; // llamadas de la mesa en el día para contarlo como trabajado
let extraDays=new Set(),extraAt='',extraP=null;
function ayerGap(){const te=todayS(),o=[];for(let d=addDays(ayerBase(),1);d<te;d=addDays(d,1))if(['finde','feriado'].includes(noTrabajo(d)))o.push(d);return o} // mis días libres no cuentan: solo fines de semana y feriados
function extraLoad(){ // true = ya se sabe (una vez por día); el que llega mientras carga espera la misma consulta
  const te=todayS();if(!ready||!sb)return Promise.resolve(false);if(extraAt===te)return Promise.resolve(true);if(extraP)return extraP;
  const g=ayerGap();if(!g.length){extraDays=new Set();extraAt=te;return Promise.resolve(true)}
  return extraP=(async()=>{
    try{const r=await Q(sb.from('rmo_days').select('date,n').gte('date',g[0]).lte('date',g[g.length-1]).limit(500))||[],m={};
      for(const x of r)m[x.date]=(m[x.date]||0)+(+x.n||0);
      extraDays=new Set(Object.keys(m).filter(d=>m[d]>=EXTRA_MIN));extraAt=te;return true}
    catch(e){return false}finally{extraP=null}})();
}
function ayerDays(){const g=ayerGap().filter(d=>extraDays.has(d));return g.length?g:[ayerBase()]} // los días de "ayer", del más viejo al más nuevo
function ayerDate(){const D=ayerDays();return D[D.length-1]}
const ayerFinde=D=>D.every(d=>[0,6].includes(parseYMD(d).getDay()));
let ayerBusy=false;
function trNewsLi(y,li){ // el team leader y el admin: los news de ayer y cuántos depositaron, con el link a la mesa en ese día
  if(!trC[y]||!trC[y].ok)return '';
  const R=trC[y].rows.filter(r=>regDay(r)===y&&trMine(r));if(!R.length)return '';
  const g=trGroup(R,()=>'t',()=>'').get('t');
  return li('news',`${g.n} <span class="d">· ${g.dep} depositaron (${trPc(g.rate)})</span> <button type="button" class="btn sm" data-trgo="${y}">ver en la mesa</button>`,g.dep?'ok':'');
}
function ayerAgTable(y,ag,byU,cnt,Rof,ex){ // el team leader: agente por agente (Gonzalo quería ver las llamadas de cada uno; el dueño, 17/12/2026)
  const L=ag.filter(m=>byU.has(m.id)||cnt.get(m.id)).map(m=>({m,R:Rof(byU.get(m.id)),f:cnt.get(m.id)||0})).sort((a,b)=>((b.R&&b.R.n)||0)-((a.R&&a.R.n)||0)||b.f-a.f);
  if(!L.length)return '';
  const libre=uid=>{const t=teamDays[uid];if(!t)return false;const L=t.libres||[];return (t.laborables&&!t.laborables.includes(parseYMD(y).getDay()))||L.includes(y)||L.includes(y.slice(5))}; // su día libre no es "no vino"
  const no=ex?[]:ag.filter(m=>!byU.has(m.id)&&!cnt.get(m.id)&&!(teamSh[m.id]||{})[y]&&!libre(m.id)),d='<span class="d">—</span>';
  const row=({m,R,f})=>`<tr><td><span class="eq-who"${pfA(m.id)}>${avatar(memberName(m.id))}${esc(memberName(m.id))}</span></td>
    <td class="r">${R?`<b class="${ex?'':R.n>=R.req?'ok':R.ok?'':'hot'}">${nf(R.n)}</b>${ex?'':` <span class="d">de ${R.req}</span>`}`:d}</td>
    <td class="r">${R?`<span class="${ex||!R.talkOk?'':'ok'}">${esc(minsTxt(R.talk))}</span>`:d}</td>
    <td class="r">${R?`${esc(minsTxt(R.dead))} <span class="qb q${R.q}">t${R.q}</span>`:d}</td>
    <td class="r">${f?`<b class="ok">${f}</b>`:'0'}</td></tr>`;
  return `<p class="ay-ag">agente por agente</p><div class="p-tablewrap"><table class="pt ay-t"><thead><tr><th>agente</th><th class="r">llamadas</th><th class="r">hablado</th><th class="r" title="tiempo muerto y su franja">tiempo muerto</th><th class="r">FTDs</th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>${no.length?`<p class="p-sub ay-no">no vinieron: ${esc(no.map(m=>first(m.id)).join(', '))}</p>`:''}`;
}
async function ayerCard(){
  const el=$('#iAyer');if(!el||ayerBusy)return;ayerBusy=true;
  try{
    await extraLoad();
    const days=ayerDays(),base=ayerBase(),ext=days[0]!==base,TL=tlView(),all=await rmoLoad(days[0],days[days.length-1]);
    if(isLeader()&&!quieto())for(const d of days)await trLoad(d); // los news de ayer (el tráfico)
    const li=(k,v,c)=>`<li><span>${k}</span><b class="${c||''}">${v}</b></li>`,dtOf=d=>`${DIAL[parseYMD(d).getDay()]} ${dm(d)}`;
    const parts=[];
    for(const y of days){
    const rows=all.filter(r=>r.date===y),dt=dtOf(y),ex=ext, // un día extra no se mide con la vara de un día normal: sin "de 250", sin rojo
      F=team.filter(f=>f.date===y&&!isArch(f.brand));
    const Rof=r=>r?{n:r.n,req:r.req||(teamInfo&&teamInfo.min_calls)||250,talk:r.talk_ms,dead:r.dead_ms,q:r.q||qOf(r.dead_ms),ok:r.n>=(r.req||250)||r.talk_ms>=talkReqOf(r.ded_ms),talkOk:r.talk_ms>=talkReqOf(r.ded_ms),talkReq:talkReqOf(r.ded_ms),young:false}:null;
    let body;
    if(!TL){
      const r=rows.find(x=>x.user_id===me),R=Rof(r),mine=F.filter(f=>f.uid===me),hechas=agOf(me).filter(p=>p.done&&p.doneAt&&ymd(new Date(p.doneAt))===y).length;
      body=!R&&!mine.length?(ext?`<p class="p-sub" style="margin:4px 2px 0">${esc(dt)}: no te tocó trabajar. la mesa hizo ${plural(F.length,'FTD')}.</p>`:`<p class="p-sub" style="margin:4px 2px 0">${esc(dt)}: sin datos de tu jornada (no hubo entrada ni llamadas).</p>`)
      :`<ul class="dia-l">
        ${ex?li('llamadas',R?nf(R.n):'—'):li('llamadas',R?`${R.n} de ${R.req}`:'—',R?(R.n>=R.req?'ok':R.ok?'':'hot'):'')}
        ${ex?li('hablado',R?esc(minsTxt(R.talk)):'—'):li('hablado',R?`${esc(minsTxt(R.talk))} de ${esc(minsTxt(R.talkReq))}`:'—',R?(R.talkOk?'ok':R.ok?'':'hot'):'')}
        ${li('tiempo muerto',R?`${esc(minsTxt(R.dead))} ${qBadge(R)}`:'—',R?(R.q===3?'hot':R.q===2?'warn':'ok'):'')}
        ${li('FTDs',`${mine.length}${F.length?` <span class="d">· la mesa ${F.length}</span>`:''}`,mine.length?'ok':'')}
        ${li('agendas hechas',String(hechas))}
      </ul>${R&&!ex?`<p class="dia-f">${esc(cierreFrase({R,ftd:mine.length,venc:0}))}</p>`:''}`;
    }else{
      const ag=sellers(F),byU=new Map(rows.map(r=>[r.user_id,r])),cnt=new Map();for(const f of F)cnt.set(f.uid,(cnt.get(f.uid)||0)+1);
      const top=[...cnt.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([u,n])=>`${nmB(u,esc(first(u)))} ${n}`).join(' · ');
      const con=ag.filter(m=>byU.has(m.id)),ok=con.filter(m=>{const R=Rof(byU.get(m.id));return R&&R.ok}),calls=con.reduce((a,m)=>a+byU.get(m.id).n,0),talk=con.reduce((a,m)=>a+byU.get(m.id).talk_ms,0);
      const Q=[1,2,3].map(q=>con.filter(m=>byU.get(m.id).q===q).map(m=>first(m.id)));
      body=!F.length&&!con.length?`<p class="p-sub" style="margin:4px 2px 0">${esc(dt)}: sin datos de la mesa.</p>`
      :`<ul class="dia-l">
        ${li('FTDs de la mesa',`${F.length}${top?` <span class="d">· ${top}</span>`:''}`,F.length?'ok':'')}
        ${trNewsLi(y,li)}
        ${ex?li('llamadas',`${nf(calls)} <span class="d">· vinieron ${con.length}: ${esc(con.map(m=>first(m.id)).join(', '))}</span>`):li('llamadas',`${nf(calls)} <span class="d">· llegaron ${ok.length} de ${con.length}${ok.length?`: ${esc(ok.map(m=>first(m.id)).join(', '))}`:''}</span>`)}
        ${li('hablado',esc(minsTxt(talk)))}
        ${li('RMO',Q.map((L,i)=>L.length?`<span class="qb q${i+1}">t${i+1}</span> ${esc(L.join(', '))}`:'').filter(Boolean).join('<br>')||'—')}
      </ul>${ayerAgTable(y,ag,byU,cnt,Rof,ex)}`;
    }
    parts.push((days.length>1?`<p class="ay-d">${esc(dt)}</p>`:'')+body);
    }
    let foot='';
    if(ext){const F=team.filter(f=>f.date===base&&!isArch(f.brand)),mine=F.filter(f=>f.uid===me).length; // el último día hábil, en un renglón
      foot=`<p class="p-sub ay-b">el ${esc(dtOf(base))}: ${TL?`la mesa hizo ${plural(F.length,'FTD')}`:`${plural(mine,'FTD')} ${mine===1?'tuyo':'tuyos'} · la mesa ${F.length}`}.</p>`}
    const tit=!ext||(days.length===1&&days[0]===addDays(todayS(),-1))?'¿qué pasó ayer?':days.length>1?(ayerFinde(days)?'¿qué pasó el fin de semana?':'¿qué pasó estos días?'):`¿qué pasó el ${DIAL[parseYMD(days[0]).getDay()]}?`;
    el.innerHTML=`<div class="card-h"><h3>${tit}</h3><span class="p-sub">${esc(days.length>1?`${dm(days[0])} al ${dm(days[days.length-1])}`:dtOf(days[0]))}</span></div>${parts.join('')}${foot}`;
  }catch(e){el.innerHTML='';}
  finally{ayerBusy=false}
}

/* las campañas calientes de hoy ya no van en home: viven en el 🔥 de la barra (el dueño, 7/12/2026, "sí, sacalo"; ver radar.js) */
