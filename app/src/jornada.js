/* ---------- descuentos de la jornada (el dueño, 4/12/2026: "agreguemos un sistema de deducciones de jornada. por ejemplo: si hace 10 minutos
   estás afk que te pregunte si estabas en los 10. agreguemos que el teamleader pueda agregar minutos de reunión a todas o a seleccionadas
   personas y demás") ----------
   Un descuento (`jornada_ded`) es un tramo del día que no cuenta como tiempo muerto y achica el mínimo del día (llamadas y hablados) en
   proporción a la jornada: una reunión, una capacitación, el sistema caído, un permiso u otra cosa. Lo carga el team leader o el admin a toda
   la mesa o a algunos (`dedModal`: home → descontar, Equipo → descuentos de hoy, o el RMO de un agente) y el agente para sí cuando contesta
   "en una reunión". El RMO (`ritmo`) los saca del tiempo muerto como a los descansos.
   10 min sin usar la compu (la extensión lo dice en cada tick: `idle`), en turno, sin descanso abierto ni llamada ni conversación que lo cubra →
   "¿estabas en los 10?" (aviso fijo en Vitalis y tarjeta de la extensión, `afk*`): sí, en los 10 → un descanso de 10' hacia atrás ·
   en el baño → baño hacia atrás · en una reunión → un descuento propio (el team leader lo ve y lo puede quitar) · no → queda como está.
   Con más de 15 min, "¿estabas en la media?": sí, en la media → un descanso de 30' hacia atrás · en una reunión · en el baño · no. */
const DED_K={reunion:'reunión',capacitacion:'capacitación',sistema:'sistema caído',permiso:'permiso',otro:'otro'};
const DED_IC={reunion:'chat',capacitacion:'kb',sistema:'bolt',permiso:'clock',otro:'info'};
let deds=[],dedOk=null; // dedOk: la base tiene la tabla (null = todavía no sé)
const D2X=r=>({_id:+r.id,uid:r.user_id,s:+new Date(r.s),e:+new Date(r.e),k:r.kind,note:r.note||'',by:r.added_by||null});
// null = la base no tiene la tabla (no se vuelve a pedir); undefined = no se pudo (red, límite de tiempo): se reintenta en la próxima vuelta
const noTable=e=>{const c=String(e&&e.code||''),m=String(e&&e.message||'');return c==='42P01'||c==='PGRST205'||/does not exist|could not find the table/i.test(m)};
async function dedFetch(){if(!sb)return null;try{return await Q(sb.from('jornada_ded').select('*').gte('e',new Date(Date.now()-3*864e5).toISOString()).order('s').limit(3000))}catch(e){return noTable(e)?null:undefined}}
function dedApply(rows){if(rows===undefined)return;dedOk=!!rows;if(rows)deds=rows.map(D2X)}
async function dedReload(){const x=await dedFetch();if(x){dedApply(x);pass++;refresh()}}
function dedLive(p){
  if(p.eventType==='DELETE'){const id=p.old&&+p.old.id;if(!id)return;deds=deds.filter(x=>x._id!==id);refresh();return}
  const r=p.new;if(!r||!profile||r.team_id!==profile.team_id)return;
  const x=D2X(r),i=deds.findIndex(y=>y._id===x._id);
  if(i>=0)deds[i]=x;else{deds.push(x);if(x.uid===me&&x.by&&x.by!==me)toast(`<b>${esc(first(x.by))}</b> te descontó ${esc(minsTxt(x.e-x.s))} de ${esc(DED_K[x.k]||x.k)} (de ${hhmm(x.s)} a ${hhmm(x.e)}): no cuentan como tiempo muerto.`,'imp',{key:'ded'+x._id,ms:15000})}
  refresh();
}
// los de alguien en un día, el que tiene ahora, la unión de tramos
// la apertura (reunión) termina con la siguiente llamada de esa persona (el dueño, 7/12/2026: "que los descansos se terminen con la
// siguiente llamada … también con las aperturas"): se corta al contar, sin tocar la base; la llamada tiene que ser 2 min después de que empezó
// (la que alguien hizo justo antes de entrar no la corta). `cut` = la hora en que la cortó una llamada.
const DED_GRACE=2*6e4;
const dedEff=perPass(()=>{ // solo las aperturas (reunión): un permiso o el sistema caído no terminan con una llamada; las llamadas son de hoy
  const t0=+parseYMD(todayS()),U=new Set(deds.filter(x=>x.k==='reunion'&&x.e>t0).map(x=>x.uid)),by=new Map();if(!U.size)return deds;
  for(const c of calls)if(U.has(c.uid))(by.get(c.uid)||by.set(c.uid,[]).get(c.uid)).push(c.at);
  return deds.map(x=>{if(x.k!=='reunion'||x.e<=t0)return x;let f=Infinity;for(const a of by.get(x.uid)||[])if(a>x.s+DED_GRACE&&a<x.e&&a<f)f=a;return isFinite(f)?{...x,e:f,cut:f}:x});
});
const dedOf=(uid,d=todayS())=>{const a=+parseYMD(d),b=a+864e5;return dedEff().filter(x=>x.uid===uid&&x.e>a&&x.s<b).sort((x,y)=>x.s-y.s)};
const dedNow=(uid,now=Date.now())=>dedEff().find(x=>x.uid===uid&&x.s<=now&&x.e>now)||null;
const dedEnded=(uid,now=Date.now())=>dedEff().reduce((m,x)=>x.uid===uid&&x.e<=now&&x.e>m?x.e:m,0); // el último que terminó (para "no llama hace…")
function unionIv(L){const o=[];for(const [a,b] of L.filter(x=>x[1]>x[0]).sort((x,y)=>x[0]-y[0])){const l=o[o.length-1];if(l&&a<=l[1])l[1]=Math.max(l[1],b);else o.push([a,b])}return o}
const ivLen=L=>L.reduce((t,[a,b])=>t+b-a,0);
const talkReqOf=ms=>Math.round(TALK_MIN*Math.max(0,1-(+ms||0)/jorMs())); // lo hablado que se pide, con lo descontado
const dedBy=x=>x.by&&x.by===x.uid?(x.uid===me?'lo contestaste al volver':`lo contestó ${first(x.uid)} al volver`):x.by?(x.by===me?'lo marcaste vos':`lo marcó ${first(x.by)}`):'';
const canDel=x=>isLeader()||(x.uid===me&&x.by===me);

/* ---------- ¿estabas en los 10? ---------- */
// hasta 15 min, "¿estabas en los 10?"; más, "¿estabas en la media?" (el dueño, 4/12/2026: "si son más de 10 minutos estaría en la media o en reunión";
// los 5 de margen son el rato antes de irse, que la compu ya cuenta, y lo que se pasa de los 10, que se ve como exceso)
const AFK_MS=10*6e4,AFK_LONG=15*6e4,AFK_ALL={d10:'sí, en los 10',d30:'sí, en la media',bano:'en el baño',reu:'en una reunión',no:'no'};
const afkLong=a=>((a.e||Date.now())-a.s)>AFK_LONG;
const afkR=a=>(afkLong(a)?['d30','reu','bano','no']:['d10','bano','reu','no']).filter(r=>r!=='reu'||dedOk!==false).map(r=>[r,AFK_ALL[r]]); // sin la tabla de descuentos en la base, "en una reunión" no se ofrece
let afk=null,afkShownK='',afkPrev=0; // afk: {s, e} el rato sin usar la compu que espera respuesta (compartido entre pestañas por localStorage)
const afkGet=()=>{const a=local.get('afk',null);return a&&a.s&&ymd(new Date(a.s))===todayS()?a:null};
const afkKey=()=>afk?afk.s+'|'+(afk.e||'')+'|'+(afkLong(afk)?'m':'d'):''; // cambia al volver y al pasar de 15 min (de los 10 a la media)
const afkWho=()=>!!profile&&!tlView()&&!isDirector()&&!readOnly;
// lo que queda sin cubrir de un rato (sin descansos, descuentos, llamadas ni conversación): el pedazo más largo, si llega a 10 min
function afkSpan(s,e){
  const t=openTurno();if(!t||!t.in||t.out||breakAbierto(t))return null;
  const now=Date.now(),end=Math.min(e||now,now);s=Math.max(s,t.in);if(end-s<AFK_MS)return null;
  const R=ritmo(me);
  const cov=unionIv([...(t.breaks||[]).map(b=>[b.s,b.e||now]),...dedOf(me).map(x=>[x.s,x.e]),...(R?R.segs.filter(x=>x.k==='talk'||x.k==='call').map(x=>[x.a,x.b]):[])]);
  let best=null,cur=s;const take=(a,b)=>{if(b-a>(best?best[1]-best[0]:0))best=[a,b]};
  for(const [a,b] of cov){if(b<=cur)continue;if(a>=end)break;if(a>cur)take(cur,a);cur=Math.max(cur,b)}
  if(cur<end)take(cur,end);
  return best&&best[1]-best[0]>=AFK_MS?best:null;
}
// cada tick de la extensión (cada 30 s): hace cuánto no se usa la compu
function afkTick(idle){
  if(typeof idle!=='number'||!isFinite(idle)||!ready||!afkWho())return;
  const now=Date.now(),act=now-idle,prev=afkPrev;afkPrev=act;
  afk=afkGet();
  if(afk&&afk.e)afkAuto(); // volvió y no contestó: si ya está llamando, se anota solo
  if(afk){
    if(!afk.e&&idle<9e4){afk.e=Math.max(afk.s,act);local.set('afk',afk);afkShow();return} // volvió: ahora sé hasta cuándo
    if(afkShownK!==afkKey())afkShow(); // otra pestaña lo abrió o recargué
  } // con una pregunta sin contestar igual se mira el rato nuevo: si se fue de nuevo, al volver la reemplaza
  // la pregunta sale recién al volver, con el rato entero (el dueño, 18/12/2026: "que cuando estés AFK 10 minutos no te pregunte a los 10 minutos si
  // estabas en los 10, sino que espere a ver cuándo volvés a la compu, tome el tiempo total y ahí pregunte mejor"): mientras sigue afuera solo se
  // guarda desde cuándo (`afkP`, también por si Vitalis se recarga en el medio)
  let span=null;
  if(idle>=AFK_MS){local.set('afkP',act);return}
  let ap=+local.get('afkP',0)||0;if(ap&&ymd(new Date(ap))!==todayS()){ap=0;local.set('afkP',0)} // lo que quedó de ayer (se fue y apagó) no es un rato de hoy
  const p0=Math.min(prev||Infinity,ap||Infinity);
  if(idle<9e4&&isFinite(p0)&&act-p0>=AFK_MS)span=afkSpan(p0,act); // volvió (o la compu durmió, o la pestaña estuvo frenada)
  if(idle<9e4&&ap)local.set('afkP',0);
  if(!span||(afk&&afk.s>=span[0]))return;
  afk={s:span[0],e:span[1]};local.set('afk',afk);afkShow();
}
function afkShow(){
  if(!afk)return;afkShownK=afkKey();
  const e=afk.e,m=Math.max(10,Math.round(((e||Date.now())-afk.s)/6e4));
  const lead=e?`Estuviste <b>${m} min</b> sin usar la compu (de ${hhmm(afk.s)} a ${hhmm(e)}).`:`Hace <b>${m} min</b> que no usás la compu (desde las ${hhmm(afk.s)}).`;
  const q=`¿Estabas en ${afkLong(afk)?'la media':'los 10'}?`,R=afkR(afk);
  toast(`${lead} <b>${q}</b>`,'imp',{key:'afk',sticky:true,actions:R.map(([r,l])=>({l,fn:()=>afkAnswer(r)}))});
  extSocial({k:'so:afk:'+afk.s,lvl:'imp',title:q,id:e?`${m} min sin usar la compu`:`Hace ${m} min que no usás la compu`,kw:e?`De ${hhmm(afk.s)} a ${hhmm(e)}.`:`Desde las ${hhmm(afk.s)}.`,meta:'',btns:R.map(([r,l],i)=>['r:'+r,l,i===0?1:0])});
}
function afkClear(){const a=afk||afkGet();afk=null;afkShownK='';local.set('afk',null);closeToast('afk');if(a)extSocialClose('afk:'+a.s)}
async function afkAnswer(r){
  const a=afk||afkGet();if(!a)return;
  afkClear();
  if(r==='no'||!noRO())return;
  const span=afkSpan(a.s,a.e||Date.now());if(!span)return toast('Ese rato ya quedó cubierto.','ok');
  const [s,e]=span;
  if(r==='d10'||r==='d30'||r==='bano'){
    const t=openTurno();if(!t)return;
    const k=r==='bano'?0:afkKind(r,e-s,t),ya=t.breaks.filter(x=>(x.k||0)===k).length,ex=k?e-s-k*6e4:0;
    if(!await B.saveTurno({...t,breaks:[...t.breaks,{k,s,e,v:1}].sort((x,y)=>x.s-y.s)}))return;
    toast(k?`☕ Anotado: descanso de ${k}' de <b>${hhmm(s)}</b> a <b>${hhmm(e)}</b>${ex>=6e4?' · '+sp('warn','+'+mins(ex)+' min'):''}${ya?' · '+sp('warn',(ya+1)+`º de ${k}' hoy`):''}.`:`Anotado: baño de <b>${hhmm(s)}</b> a <b>${hhmm(e)}</b>.`);
    turnoBar(true);
  }else if(r==='reu'){
    if(!await B.rpc('ded_add',{uids:[me],s:new Date(s).toISOString(),e:new Date(e).toISOString(),kind:'reunion',note:null}))return;
    await dedReload();
    toast(`Anotado: reunión de <b>${hhmm(s)}</b> a <b>${hhmm(e)}</b>. No cuenta como tiempo muerto; tu team leader lo ve.`);
  }
  pass++;refresh();
}
// qué descanso fue, por lo que duró (18/12/2026, el dueño: "mejoremos la detección de los descansos y el fin de la jornada"; el 16 y el 17, 5 medias
// de media hora quedaron guardadas como "los 10" con 20 min de exceso, porque la pregunta se contestó con el botón de cuando iban 10 min):
// 20 min o más sin la media de hoy es la media; menos de 15 sin los 10 de hoy, los 10. Si ese ya está tomado, queda lo que contestó.
const AFK_MEDIA=20*6e4;
function afkKind(r,len,t){
  const has=k=>(t.breaks||[]).some(b=>+b.k===k);
  if(r==='d10'&&len>=AFK_MEDIA&&!has(30))return 30;
  if(r==='d30'&&len<AFK_LONG&&!has(10))return 10;
  return r==='d10'?10:30;
}
// no contestó la pregunta y ya volvió a llamar (el 17/12, 5 de 12 agentes quedaron sin la media o sin los 10 anotados): a los 2 min de su primera
// llamada, Vitalis lo anota solo por lo que duró (la media si no la tomó y fueron 20 min o más; los 10 si no los tomó y fueron hasta 15), y lo dice
// con un aviso fijo y una tarjeta de la extensión (está en el CRM, llamando) que traen "no era descanso" para sacarlo. La pregunta queda, sin anotar
// nada, si ese descanso ya está tomado hoy (no se inventa un tercero), si fueron entre 15 y 20 min (no se sabe cuál fue) o si lo último antes del rato
// fue una llamada de la que el CRM todavía no dijo cuánto duró (puede haber sido una charla larga sin tocar la compu).
let afkAutoOn=false;const AFK_AUTO=2*6e4;
async function afkAuto(){
  if(afkAutoOn||!ready||!liveData||readOnly||!afkWho())return;const a=afkGet();if(!a||!a.e)return;
  let first=Infinity;for(const c of calls)if(c.uid===me&&c.at>=a.e-6e4&&c.at<first)first=c.at;
  if(!isFinite(first)||Date.now()-first<AFK_AUTO)return;
  const t=openTurno();if(!t||breakAbierto(t))return;
  const span=afkSpan(a.s,Math.min(a.e,first));if(!span){afk=a;afkClear();return}
  const [s,e]=span,len=e-s,has=k=>t.breaks.some(b=>+b.k===k),k=len>=AFK_MEDIA?30:len<=AFK_LONG?10:0;if(!k||has(k))return;
  let lastC=null;for(const c of calls)if(c.uid===me&&c.at<=s&&(!lastC||c.at>lastC.at))lastC=c;
  if(lastC&&s-lastC.at<5*6e4&&lastC.dur==null)return;
  afkAutoOn=true;
  try{
    if(!await B.saveTurno({...t,breaks:[...t.breaks,{k,s,e,v:2}].sort((x,y)=>x.s-y.s)}))return;
    afk=a;afkClear();turnoBar(true);pass++;refresh();
    const que=k===30?'la media':'los 10',tx=`de ${hhmm(s)} a ${hhmm(e)}`;
    toast(`☕ No contestaste: anoté <b>${que}</b> ${tx}.`,'imp',{key:'afkA',sticky:true,actions:[{l:'está bien',fn:()=>extSocialClose('afk:'+s)},{l:'no era descanso',fn:()=>afkUndo(s)}]});
    extSocial({k:'so:afk:'+s,lvl:'imp',title:`Anoté ${que}`,id:'No contestaste la pregunta',kw:tx[0].toUpperCase()+tx.slice(1)+'.',meta:'',btns:[['r:ok','está bien',1],['r:undo','no era descanso',0]]});
  }finally{afkAutoOn=false}
}
async function afkUndo(s){
  closeToast('afkA');extSocialClose('afk:'+s);
  const u=turnos[todayS()]||openTurno();if(!u||!u.breaks.some(b=>b.s===s&&b.v===2)||!noRO())return;
  if(await B.saveTurno({...u,breaks:u.breaks.filter(b=>!(b.s===s&&b.v===2))})){turnoBar(true);pass++;refresh();toast('Listo: ese rato no cuenta como descanso.')}
}
function afkCmd(d){ // desde la tarjeta de la extensión
  const s=+String(d.k||'').slice(4),r=String(d.r||'');if(d.cmd!=='reply')return;
  if(r==='undo')return afkUndo(s);if(r==='ok')return closeToast('afkA'); // la tarjeta de "lo anoté solo"
  if(!AFK_ALL[r])return;
  afk=afkGet();if(afk&&afk.s===s)afkAnswer(r);
}
addEventListener('storage',e=>{ // otra pestaña de Vitalis contestó (o abrió) el aviso
  if(e.key!=='vitalis.afk')return;afk=afkGet();
  if(!afk){afkShownK='';closeToast('afk')}else if(ready&&afkShownK!==afkKey())afkShow();
});

/* ---------- el team leader descuenta tiempo ---------- */
function dedModal(pre={}){
  if(!isLeader()||!noRO())return;
  if(dedOk===false)return toast('Falta actualizar la base para descontar tiempo.','warn');
  const ppl=sellers(team).filter(m=>!isLeadUid(m.id)&&m.active!==false),pick=pre.uids&&pre.uids.length?new Set(pre.uids):null;
  const M0=pre.min||30,f5=ms=>Math.floor(ms/3e5)*3e5;
  const body=`<p class="mp">no cuenta como tiempo muerto y el mínimo del día baja en proporción.</p>
    <div class="fld"><span>¿qué fue?</span>${segPick('dk',Object.entries(DED_K),pre.k||'reunion')}</div>
    <div class="fld"><span>¿cuánto?</span><div class="seg wrap ded-min" role="group">${[10,15,30,45,60,90].map(m=>`<button type="button" data-dm="${m}" class="${m===M0?'on':''}">${m<60?m+' min':m%60?Math.floor(m/60)+' h '+m%60:m/60+' h'}</button>`).join('')}<label class="ded-otro"><input id="dmM" inputmode="numeric" maxlength="3" placeholder="otro" aria-label="Otros minutos"> min</label></div></div>
    <label class="fld ded-t"><span>¿desde qué hora?</span><input type="time" id="dmS" value="${hhmm(pre.s||f5(Date.now()-M0*6e4))}"></label>
    <div class="fld"><span>¿a quiénes?</span><span class="seg" id="dmTo"><button type="button" data-to="all" class="${pick?'':'on'}">toda la mesa</button><button type="button" data-to="pick" class="${pick?'on':''}">elegir</button></span></div>
    <div class="ch-pick" id="dmPick"${pick?'':' hidden'}>${ppl.map(m=>`<label class="ch-pk"><input type="checkbox" value="${esc(m.id)}"${pick&&pick.has(m.id)?' checked':''}>${avatar(m.name)}<span>${esc(m.name)}</span></label>`).join('')}</div>
    <label class="fld"><span>nota <small class="dim">(opcional)</small></span><input id="dmN" maxlength="200" autocomplete="off"></label>
    <p class="ded-sum" id="dmSum"></p><div class="ebox" id="dmE"></div>`;
  let timeTouched=!!pre.s;
  const read=api=>{
    const mo=api.q('#dmM').value.trim(),mb=api.q('[data-dm].on'),min=mo?parseInt(mo,10):mb?+mb.dataset.dm:0;
    const hm=api.q('#dmS').value,s=hm?msAt(todayS(),hm):NaN,all=api.q('#dmTo [data-to="all"]').classList.contains('on');
    const uids=all?ppl.map(m=>m.id):[...api.box.querySelectorAll('#dmPick input:checked')].map(x=>x.value);
    return {k:pickVal(api,'dk')||'reunion',min,s,e:s+min*6e4,uids,all,note:api.q('#dmN').value.trim()};
  };
  const sum=api=>{const f=read(api),el=api.q('#dmSum');
    if(!(f.min>0)||!isFinite(f.s)){el.textContent='';return}
    const who=f.all?`a toda la mesa (${f.uids.length})`:f.uids.length===1?`a ${memberName(f.uids[0])}`:`a ${plural(f.uids.length,'persona')}`;
    el.innerHTML=`se ${f.min===1?'descuenta':'descuentan'} <b>${esc(minsTxt(f.min*6e4))}</b> de ${esc(DED_K[f.k])}, de ${hhmm(f.s)} a ${hhmm(f.e)}, ${esc(who)}. el mínimo del día les baja de ${minCalls()} a <b>${Math.round(minCalls()*Math.max(0,1-f.min*6e4/jorMs()))}</b> llamadas.`};
  modal({title:'descontar tiempo de la jornada',wide:true,body,actions:[{l:'cancelar'},{l:'descontar',cls:'pri',fn:async api=>{
      const f=read(api),err=t=>{api.q('#dmE').textContent=t;return false};
      if(!(f.min>=1&&f.min<=600))return err('¿Cuántos minutos? Entre 1 y 600.');
      if(!isFinite(f.s))return err('¿Desde qué hora?');
      if(f.s>Date.now()+12*36e5)return err('Solo de hoy.');
      if(!f.uids.length)return err('Elegí al menos a una persona.');
      const x=await B.rpc('ded_add',{uids:f.uids,s:new Date(f.s).toISOString(),e:new Date(f.e).toISOString(),kind:f.k,note:f.note||null});if(!x)return false;
      await dedReload();
      toast(x.n?`Descontado: ${esc(minsTxt(f.e-f.s))} de ${esc(DED_K[f.k])} ${f.all?'a toda la mesa':'a '+plural(x.n,'persona')}.`:'Ya estaba descontado.',x.n?'ok':'warn');
    }}],
    onOpen:api=>{
      pickWire(api);sum(api);
      api.box.addEventListener('input',e=>{if(e.target.id==='dmS')timeTouched=true;if(e.target.id==='dmM'){api.box.querySelectorAll('[data-dm]').forEach(b=>b.classList.remove('on'))}sum(api)});
      api.box.addEventListener('click',e=>{
        const m=e.target.closest('[data-dm]');
        if(m){api.box.querySelectorAll('[data-dm]').forEach(b=>b.classList.toggle('on',b===m));api.q('#dmM').value='';if(!timeTouched)api.q('#dmS').value=hhmm(f5(Date.now()-m.dataset.dm*6e4))}
        const s=e.target.closest('#dmTo [data-to]');
        if(s){api.box.querySelectorAll('#dmTo button').forEach(b=>b.classList.toggle('on',b===s));api.q('#dmPick').hidden=s.dataset.to!=='pick'}
        if(e.target.closest('[data-pick],[data-dm],#dmTo,#dmPick'))setTimeout(()=>sum(api),0);
      });
    }});
}
// Equipo → descuentos de hoy: lo de toda la mesa, juntando el mismo tramo
function dedCard(){
  if(!isLeader()||dedOk===false)return '';
  const te=todayS(),L=deds.filter(x=>ymd(new Date(x.s))===te),ppl=sellers(team).filter(m=>!isLeadUid(m.id));
  const G=new Map();for(const x of L){const k=[x.s,x.e,x.k,x.note,x.by===x.uid?x.uid:x.by].join('|');(G.get(k)||G.set(k,[]).get(k)).push(x)}
  const rows=[...G.values()].sort((a,b)=>a[0].s-b[0].s).map(g=>{
    const x=g[0],all=ppl.length>1&&ppl.every(m=>g.some(y=>y.uid===m.id));
    const who=all?`toda la mesa (${g.length})`:g.map(y=>first(y.uid)).join(', '),E=dedEff(),nc=g.filter(y=>{const z=E.find(w=>w._id===y._id);return z&&z.cut}).length;
    return hmRow('',DED_IC[x.k]||'info',`${esc(DED_K[x.k]||x.k)} · ${hhmm(x.s)} a ${hhmm(x.e)} <span class="d">(${esc(minsTxt(x.e-x.s))})</span>`,[esc(who),nc?esc(nc===1&&g.length===1?'terminó antes con su llamada':`a ${nc} les terminó antes con su llamada`):'',esc(dedBy(x)),x.note?`<span class="keep">${esc(x.note)}</span>`:''].filter(Boolean).join(' · '),
      `<button type="button" class="btn sm" data-ded="del" data-ids="${g.map(y=>y._id).join(',')}" data-ic="0">quitar</button>`);
  }).join('');
  return `<div class="card-h"><h3>descuentos de hoy</h3><span class="p-sub">reuniones, capacitaciones, el sistema caído: no cuentan como tiempo muerto y bajan el mínimo del día</span><span class="grow"></span><button type="button" class="btn sm pri" data-ded="new" data-ic="0">+ descontar tiempo</button></div>
    ${rows?`<div class="mv">${rows}</div>`:'<div class="p-empty">nada hoy. si hubo una reunión, una capacitación o se cayó el sistema, descontalo acá.</div>'}`;
}
// en "ver qué pasó" (el RMO de alguien): lo descontado ese día
function dedListHTML(uid){
  const L=dedOf(uid);if(!L.length)return '';
  return `<h4 class="rt-h">Descontado</h4><ul class="rt-list">${L.map(x=>`<li><b>${esc(minsTxt(x.e-x.s))}</b> de ${esc(DED_K[x.k]||x.k)}, de ${hhmm(x.s)} a ${hhmm(x.e)}${x.cut?' <span class="d">(terminó con su llamada)</span>':''}${dedBy(x)?` <span class="d">(${esc(dedBy(x))})</span>`:''}${x.note?` · <span class="keep">${esc(x.note)}</span>`:''}${canDel(x)?` <button type="button" class="lnk" data-ded="del" data-ids="${x._id}" data-uid="${esc(uid)}">quitar</button>`:''}</li>`).join('')}</ul>`;
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-ded]');if(!b||!ready)return;
  if(b.dataset.ded==='new'){dedModal(b.dataset.uid?{uids:[b.dataset.uid]}:{});return}
  if(b.dataset.ded!=='del'||!noRO())return;
  const ids=String(b.dataset.ids||'').split(',').map(Number).filter(Boolean),x=deds.find(y=>y._id===ids[0]);if(!x)return;
  const inM=!!b.closest('.mbox'),uid=b.dataset.uid;
  if(!await confirmar('quitar descuento',`¿Quitar <b>${esc(DED_K[x.k]||x.k)}</b> de ${hhmm(x.s)} a ${hhmm(x.e)}${ids.length>1?` a ${ids.length} personas`:''}? Ese rato vuelve a contar como tiempo muerto.`,'quitar',true))return;
  let n=0;for(const id of ids){if(!await B.rpc('ded_del',{i:id}))break;n++}
  deds=deds.filter(y=>!ids.includes(y._id));pass++;await dedReload();refresh();
  if(n)toast('Descuento quitado.');
  if(inM&&uid){modals.slice().forEach(m=>m.close());ritmoModal(uid)}
});
