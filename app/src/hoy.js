/* ============================================================
   El día: las llamadas (cada toque en Omega, Gizat, Voiso o VoiceSpin desde la ficha del CRM), los news del día y la pastilla de los que están en New.
   Un cliente en New es lo más urgente, pase lo que pase y haya pasado el tiempo que haya pasado (lo dijo el dueño): no hay "repaso" ni reloj.
   Lo que pide la empresa: un mínimo de llamadas (lo fija el team leader) o 2 h 30 habladas, y cada new llamado. Un intento completo es por todas las líneas del orden de la mesa (callOrder).
   ============================================================ */
let calls=[],callsOk=null,callsDay='',stLog=[]; // stLog: los cambios de status de hoy (para saber qué llamadas fueron conversación)
const LINES={omega:'Omega',gizat:'Gizat',voiso:'Voiso',voicespin:'VoiceSpin'}; // VoiceSpin: el VOIP nuevo (el dueño, 17/12/2026: "debemos contarlo en todo el software")
// 16/12/2026: sin horario fijo (el dueño: "Saca ya mismo lo de fuera de horario. Necesito que se prenda con la primer llamada y que se apague con la ultima"):
// la estación y la pestaña que se actualiza sola andan desde la primera llamada del día de la mesa hasta CALL_GAP después de la última
const CALL_GAP=30*6e4;
const callWin=()=>{if(callsDay!==todayS()||!calls.length)return null;let a=Infinity,b=0;for(const c of calls){if(c.at<a)a=c.at;if(c.at>b)b=c.at}return {first:a,last:b}};
const callsOn=()=>{const w=callWin();return !!w&&Date.now()-w.last<CALL_GAP};
const callOnSince=()=>{if(callsDay!==todayS()||!calls.length)return 0;const t=calls.map(c=>c.at).sort((a,b)=>a-b);let s=t[0];for(let i=1;i<t.length;i++)if(t[i]-t[i-1]>=CALL_GAP)s=t[i];return s}; // desde cuándo está prendida (la primera llamada después de un hueco de 30 min)
const C2C=r=>({cid:r.id,uid:r.user_id,id:String(r.client_id),brand:r.brand,line:r.line,at:+new Date(r.at),dur:r.dur==null?null:+r.dur,res:r.res||''}); // dur: la duración real que dice el CRM (segundos; null = no se sabe)
const minCalls=()=>+(teamInfo&&teamInfo.min_calls)||250;
// el orden de las líneas para llamar a cada cliente (teams.call_order, 14/12/2026): lo elige el admin; la extensión pinta el botón que toca
const callOrder=()=>{const o=teamInfo&&teamInfo.call_order;return Array.isArray(o)&&o.length?o.filter(x=>LINES[x]):['omega','omega','voiso','gizat']};
const callOrderOk=()=>!!(teamInfo&&'call_order' in teamInfo); // la migración se atrasa: no se ofrece
async function callsFetch(){ // las de hoy de toda la mesa
  const day=todayS(),from=parseYMD(day).toISOString();
  const page=i=>Q(sb.from('calls').select('id,user_id,client_id,brand,line,at,dur,res').gte('at',from).order('at').order('id').range(i*1000,i*1000+999));
  try{const [pages,log]=await Promise.all([Promise.all([page(0),page(1)]),QO(sb.from('crm_status_log').select('client_id,new_status,new_group,seen_at').gte('seen_at',from).order('seen_at').limit(5000))]);
    while(pages[pages.length-1].length===1000)pages.push(await page(pages.length));return {day,rows:pages.flat(),log}}
  catch(e){return null}
}
// los cambios de status de hoy desde el último que tengo (no llegan en vivo): para saber qué llamadas fueron conversación sin traer todo el día
async function stLogDelta(){
  if(!callsOk||callsDay!==todayS())return;
  const d0=+parseYMD(todayS()),last=stLog.length?stLog[stLog.length-1].at:d0;
  try{const rows=await QO(sb.from('crm_status_log').select('client_id,new_status,new_group,seen_at').gte('seen_at',new Date(Math.max(d0,last-6e4)).toISOString()).order('seen_at').limit(2000));
    const have=new Set(stLog.map(l=>l.id+'|'+l.at+'|'+l.st));let n=0;
    for(const l of rows||[]){const x={id:norm(l.client_id),grp:l.new_group||'',st:norm(l.new_status),at:+new Date(l.seen_at)},k=x.id+'|'+x.at+'|'+x.st;if(x.at<d0||have.has(k))continue;have.add(k);stLog.push(x);n++}
    if(n){stLog.sort((a,b)=>a.at-b.at);refresh()}
  }catch(e){}
}
// en la puesta al día (12/12/2026, la cuota de salida de Supabase): las llamadas llegan en vivo, así que acá solo las que no tengo (por id);
// el día entero de toda la mesa (hasta 1 MB) se vuelve a pedir como mucho cada 30 min, o si cambió el día
let callsFullAt=0;
async function callsCatch(){
  const day=todayS();
  if(!rtOk||!callsOk||callsDay!==day||Date.now()-callsFullAt>25*6e4){ // sin tiempo real no llegan las duraciones que el CRM le pega a un toque: el día entero, como antes
   const x=await callsFetch();if(!x)return false;const n=calls.length;callsApply(x);return calls.length!==n}
  stLogDelta(); // los cambios de status de hoy desde el último (para saber qué llamadas fueron conversación)
  let max=0;const have=new Set();for(const c of calls)if(c.cid){have.add(c.cid);if(c.cid>max)max=c.cid}
  if(!max){callsFullAt=0;return callsCatch()}
  try{const rows=await Q(sb.from('calls').select('id,user_id,client_id,brand,line,at,dur,res').gt('id',max).gte('at',parseYMD(day).toISOString()).order('id').limit(1000));
    if(rows.length>=1000){callsFullAt=0;return callsCatch()}
    let n=0;for(const r of rows)if(!have.has(r.id)&&callAdd(C2C(r)))n++;
    if(n){calls.sort((a,b)=>a.at-b.at);autoEntrada()}
    return n>0}
  catch(e){return false}
}
// la copia del mismo toque que la base guardó dos veces (mismo segundo, antes del arreglo del 15/12/2026) cuenta una
function callsApply(x){if(!x){callsOk=false;return}callsOk=true;callsDay=x.day;callsFullAt=Date.now();calls=[];if(x.day===todayS()){const last=new Map();for(const r of x.rows){const c=C2C(r),k=c.uid+'|'+norm(c.id)+'|'+c.line,p=last.get(k);if(p&&Math.abs(c.at-p.at)<7e3){if(c.dur!=null){p.dur=c.dur;p.res=c.res}continue}last.set(k,c);calls.push(c)}}stLog=(x.log||[]).map(l=>({id:norm(l.client_id),grp:l.new_group||'',st:norm(l.new_status),at:+new Date(l.seen_at)}));autoEntrada()}
const sameCall=(a,b)=>a.uid===b.uid&&norm(a.id)===norm(b.id)&&a.line===b.line&&Math.abs(a.at-b.at)<7e3; // 7 s (el dueño, 15/12/2026): volver a marcar la misma línea enseguida es otra llamada, como en el CRM
function callAdd(c){
  if(c.dur!=null){ // lo que dice el CRM: va al toque más cercano (±3 min) o entra solo
    const near=calls.filter(x=>x.uid===c.uid&&norm(x.id)===norm(c.id)&&x.line===c.line&&Math.abs(x.at-c.at)<=3*6e4).sort((a,b)=>Math.abs(a.at-c.at)-Math.abs(b.at-c.at))[0];
    if(near){if(near.dur===c.dur&&near.res===c.res)return false;near.dur=c.dur;near.res=c.res;if(c.cid)near.cid=c.cid;return true}
    calls.push(c);return true;
  }
  if(calls.some(x=>sameCall(x,c)))return false;calls.push(c);return true;
}
function callLive(p){
  if(!p.new||p.new.team_id!==profile.team_id)return;
  if(p.eventType==='UPDATE'){const c=C2C(p.new),byId=calls.find(y=>y.cid===c.cid),x=byId||calls.find(y=>y.uid===c.uid&&norm(y.id)===norm(c.id)&&y.line===c.line&&Math.abs(y.at-c.at)<7e3);if(!x||(x.dur===c.dur&&x.res===c.res))return;x.dur=c.dur;x.res=c.res;if(byId||!x.cid)x.cid=c.cid;refresh();return} // sin id: la copia del mismo toque (7 s, como callsApply) le pasa la duración
  if(p.eventType!=='INSERT')return;
  const c=C2C(p.new);if(!(c.at>=+parseYMD(todayS())))return; // el historial del CRM trae llamadas de días anteriores: no son de hoy
  if(callAdd(c)){if(p.new.user_id===me)autoEntrada();refresh()}
}
// lo que mandó la extensión: los toques (pueden venir atrasados si Vitalis estaba cerrado)
async function callsFromExt(rows){
  const list=rows.filter(r=>r&&Object.hasOwn(LINES,r.ln)&&String(r.id||'').trim()).slice(0,500).map(r=>({id:String(r.id).trim().slice(0,60),brand:String(r.brand||'').slice(0,40),line:r.ln,at:r.at,...(Number.isFinite(+r.dur)&&r.dur!==null&&r.dur!==''?{dur:Math.max(0,Math.round(+r.dur)),res:String(r.res||'').slice(0,40)}:{})}));
  if(!list.length)return true;
  await Q(sb.rpc('calls_add',{rows:list}));
  let ch=false;for(const c of list){const t=+new Date(c.at);if(isFinite(t)&&t>=+parseYMD(todayS()))ch=callAdd({uid:me,id:c.id,brand:c.brand||DEF_BRAND,line:c.line,at:t,dur:c.dur==null?null:c.dur,res:c.res||''})||ch}
  if(ch){autoEntrada();refresh()}return true;
}
/* ---------- la entrada es la primera llamada del día (el dueño, 30/11/2026: "que la hora de entrada sea la primer llamada del día") ----------
   Nada que marcar: con la primera llamada de hoy se abre el turno a esa hora. Si la entrada ya estaba marcada a otra hora y no hay marcas
   antes de la llamada, se corrige a la hora de la llamada. Un día cerrado no se toca. "Marcar entrada" queda para cuando no hay llamadas. */
let autoEnt=null;
function autoEntrada(){
  autoVuelta();
  if(!ready||!liveData||readOnly||!profile||isLeadUid(me)||autoEnt)return;
  const te=todayS();let first=Infinity;for(const c of calls)if(c.uid===me&&c.at<first)first=c.at;
  if(!isFinite(first)||ymd(new Date(first))!==te)return;
  const t=turnos[te];
  if(t&&(t.out||t.in===first||(t.breaks||[]).some(b=>b.s<first+6e4)))return;
  const nt=t?{...t,in:first}:{date:te,in:first,out:null,breaks:[]};
  autoEnt=B.saveTurno(nt).then(ok=>{autoEnt=null;if(!ok)return;turnoBar(true);toast(t?`▶ entrada corregida a las <b>${hhmm(first)}</b>: tu primera llamada.`:`▶ entrada <b>${hhmm(first)}</b> (tu primera llamada) · salida ${hhmm(salidaDe(nt))}`)}).catch(()=>{autoEnt=null});
}

/* ---------- la salida que no se marcó (16/12/2026, el dueño: "¿podemos mejorar la detección del fin de la jornada…?"; en diciembre, 32 de 108 días
   tenían la salida marcada): pasada media hora de tu hora de salida y sin llamar hace media hora, la salida queda a la hora de tu última llamada
   (unos minutos después). Si después volvés a llamar, se corrige sola. No para el team leader. ---------- */
let autoSal=null,autoBrOn=true;const SAL_WAIT=30*6e4; // autoBrOn: la media y los 10 sin marcar (las pruebas de la medición lo apagan un rato)
function autoSalida(){
  if(!ready||!liveData||readOnly||!profile||isLeadUid(me)||autoSal)return;
  const t=openTurno()||turnos[todayS()],now=Date.now();if(!t||!t.in)return;
  let lc=0,lt=0;for(const c of calls)if(c.uid===me&&c.at>=t.in){lt=Math.max(lt,c.at);lc=Math.max(lc,c.at+(c.dur||0)*1000)}if(!lc)return; // lc: cuándo terminó la última llamada (con la duración del CRM)
  let nt=null,msg='';
  if(t.out&&t.auto&&lt>t.out){nt={...t,out:null,auto:null};msg='volviste a llamar: la salida queda abierta.'} // llamó después de la salida que puso Vitalis
  else if(!t.out&&now>salidaDe(t)+SAL_WAIT&&now-lc>=SAL_WAIT){
    const out=Math.min(now,Math.max(lc+2*6e4,...(t.breaks||[]).map(b=>b.e||0)));
    nt={...t,out,auto:1,breaks:(t.breaks||[]).filter(b=>b.e||b.s<out).map(b=>b.e?b:{...b,e:out})};msg=`■ salida <b>${hhmm(out)}</b> (tu última llamada; no la habías marcado).`;
  }
  if(!nt)return;
  autoSal=B.saveTurno(nt).then(ok=>{autoSal=null;if(!ok)return;turnoBar(true);toast(msg)}).catch(()=>{autoSal=null});
}
setInterval(()=>{autoSalida();salidaVieja()},6e4); // también en modo quieto: se prende con la misma media hora sin llamadas
// los días anteriores que quedaron sin salida (18/12/2026, el dueño: "quedan jornadas larguísimas porque el agente no marca la salida. Hay algunas
// de 78, 80 horas (no tiene sentido), tenemos que buscar una forma de detectar el final de jornada"; `autoSalida` necesita Vitalis abierto media hora
// después de la salida, y quien cierra la compu al irse dejaba el día abierto para siempre; el 15/12, 9 de 14): una vez por sesión, cada día anterior
// sin salida (hasta 15 por vez, del más nuevo al más viejo; las llamadas se guardan 90 días) se cierra a la hora de su última llamada de ese día + 2 min
// y, si ese día no tiene llamadas, a su hora de salida (7:30 después de la entrada) o en su última marca (`turnoEnd`). Una consulta chica por día
// abierto; cerrado, no se vuelve a pedir. También para el team leader (sin llamadas: su entrada + 7:30).
let salVieja=false;
async function salidaVieja(){
  if(salVieja||!ready||!liveData||readOnly||!profile||!sb)return;salVieja=true;
  const te=todayS(),op=openTurno(),L=Object.values(turnos).filter(t=>t&&t.in&&!t.out&&t!==op&&t.date<te).sort((a,b)=>a.date<b.date?1:-1).slice(0,15);
  for(const t of L){
    let r=[];if(t.date>=addDays(te,-90)){try{r=await Q(sb.from('calls').select('at,dur').eq('user_id',me).gte('at',new Date(t.in).toISOString()).lt('at',new Date(Math.min(t.in+16*36e5,parseYMD(t.date).getTime()+26*36e5)).toISOString()).order('at',{ascending:false}).limit(1))||[]}catch(e){salVieja=false;return}} // sin red: se prueba de nuevo
    const u=turnos[t.date];if(!u||u.out)continue; // mientras tanto lo cerraron en otro lado
    const lc=r.length?Date.parse(r[0].at)+(r[0].dur||0)*1000:0,out=lc?Math.max(lc+2*6e4,...(u.breaks||[]).map(b=>b.e||0)):turnoEnd(u);
    if(!await B.saveTurno({...u,out,auto:1,breaks:(u.breaks||[]).filter(b=>b.e||b.s<out).map(b=>b.e?b:{...b,e:out})}))break;
  }
  if(L.length){pass++;refresh()}
}

/* ---------- el descanso termina con la siguiente llamada (el dueño, 7/12/2026: "que los descansos se terminen con la siguiente llamada, por
   ejemplo, si marco los treinta minutos, cuando llame un cliente se terminan. también con los 10, también con las aperturas y con el baño") ----------
   Los 30, los 10 y el baño: con mi primera llamada después de marcarlo, el descanso se cierra a la hora de esa llamada (como tocar "Volví").
   Las aperturas y los demás descuentos los corta `dedEff` (jornada.js) al contar, sin tocar la base. */
let autoVu=null;const vuDone=new Set(); // un descanso se cierra solo una vez (si lo reabrís con "Deshacer", queda abierto)
function autoVuelta(){
  if(!ready||!liveData||readOnly||!profile||autoVu)return;
  const t=openTurno(),b=breakAbierto(t);if(!b||vuDone.has(t.date+':'+b.s))return;
  let first=Infinity;for(const c of calls)if(c.uid===me&&c.at>b.s+6e4&&c.at<first)first=c.at; // 1 min de margen: la línea que faltaba del intento no lo corta
  if(!isFinite(first)||first>Date.now()+6e4)return;
  const nt={...t,breaks:t.breaks.map(x=>x===b?{...x,e:first}:x)},d=first-b.s,ex=isBano(b)?0:d-b.k*6e4;
  vuDone.add(t.date+':'+b.s);
  autoVu=B.saveTurno(nt).then(ok=>{autoVu=null;if(!ok)return;const a=$('#toasts [data-key="brk"]');if(a)a.remove();turnoBar(true);
    toast(`↩ volviste <b>${hhmm(first)}</b> (llamaste a un lead) · ${brTxt(b)}: ${mins(d)} min${ex>=6e4?' '+sp('warn','(+'+mins(ex)+' min)'):''}`)}).catch(()=>{autoVu=null});
}

/* ---------- cuentas del día ---------- */
const callIdx=perPass(()=>{
  const te=todayS();if(callsDay!==te){calls=[];callsDay=te}
  const by=new Map(),n=new Map();
  for(const c of calls){const k=norm(c.id);let o=by.get(k);if(!o)by.set(k,o={lines:new Set(),last:0,first:Infinity,uids:new Set()});o.lines.add(c.line);o.last=Math.max(o.last,c.at);o.first=Math.min(o.first,c.at);o.uids.add(c.uid);n.set(c.uid,(n.get(c.uid)||0)+1)}
  return {by,n};
});
const callsOf=uid=>callIdx().n.get(uid)||0;
// contacto de hoy: las llamadas registradas y, de respaldo, el último contacto que muestra el CRM
function contactOf(r){
  const c=callIdx().by.get(norm(r.id)),ca=callAt(r),crmHoy=!!ca&&ymd(ca)===todayS();
  return {lines:c?c.lines:new Set(),last:Math.max(c?c.last:0,ca?+ca:0),first:c?c.first:Infinity,today:!!c||crmHoy,full:!!c&&callOrder().every(l=>c.lines.has(l))};
}
// los news del día de alguien: los que están en New o Talking y los registrados hoy, sin los depositados
const poolMemo={p:-1,m:new Map()};
function dayPool(uid){
  if(poolMemo.p!==pass){poolMemo.p=pass;poolMemo.m.clear()}
  if(poolMemo.m.has(uid))return poolMemo.m.get(uid);
  const now=Date.now(),items=[];
  for(const r of newsOf(uid)){const k=contactOf(r);items.push({r,k,g:'news',due:inNew(r)})} // en New: urgente siempre
  const done=items.filter(x=>managedAt(x.r)!=null).length,half=items.filter(x=>x.k.today&&!x.k.full&&x.k.lines.size&&now-x.k.last>3*6e4);
  const P={items,done,total:items.length,due:items.filter(x=>x.due),half,n:callsOf(uid)};
  poolMemo.m.set(uid,P);return P;
}
// el ritmo: desde tu entrada (o tu primera llamada) hasta el fin de tu jornada
function dayPace(uid){
  const n=callsOf(uid),R0=ritmo(uid),min=R0?R0.req:minCalls(),te=todayS(); // con lo descontado, el mínimo ya viene achicado
  const t=uid===me?(openTurno()||turnos[te]):(teamSh[uid]||{})[te];
  let start=t&&t.in;if(!start){for(const c of calls)if(c.uid===uid)start=Math.min(start||Infinity,c.at)}
  if(!start||!isFinite(start))return {n,min,exp:null,ok:null};
  const end=t&&t.out?t.out:Date.now(),f=Math.max(0,Math.min(1,(end-start)/jorMs())),exp=Math.round(min*f);
  return {n,min,exp,ok:n>=exp*.9,f};
}
const meNeedsDay=()=>!!profile&&!isLeadUid(me)&&crm.ok;

/* ---------- la franja: los news del día que piden repaso (sin sonido; se ve estando en Vitalis) ---------- */
function hoyBand(){ // los clientes en New, como pastilla en la barra (lo pidió el dueño): se ve en todas las secciones y lleva a la Cola
  const el=$('#hoyBand');if(el){el.hidden=true;el.innerHTML=''}
  const p=$('#sNew');if(!p)return;
  const due=meNeedsDay()?dayPool(me).due:[];
  p.hidden=!due.length;if(!due.length)return;
  p.innerHTML=`<span class="hb-dot" aria-hidden="true"></span>${due.length===1?'<b>1</b> en New':`<b>${due.length}</b> en New`}`;
  p.title=`${plural(due.length,'lead')} en New, sin gestionar: ${due.length===1?'pasalo':'pasalos'} a Talking. ${due.slice(0,6).map(x=>x.r.id).join(', ')}${due.length>6?'…':''}`;
}

/* ---------- el ritmo del día: tiempo muerto y franja Q (lo definió el dueño, noviembre 2026) ----------
   Hablar no suma ni resta: no depende del agente que el cliente atienda. Lo que se mide es si, cuando no está hablando, marca al ritmo.
   Lo que cubre una llamada se calibra con los datos de toda la mesa (`callCal`, 27/11/2026, lo pidió el dueño: "calibremos el costo de la llamada
   con los datos de todos juntos"): de las llamadas de hoy de todos, el tiempo entre un toque y el siguiente. La espera de una línea (`ring`) es la
   mediana entre dos toques al mismo cliente; lo que cubre un intento hasta el siguiente cliente (`cap`) es el cuartil 75 de los cambios de
   cliente. Con menos de 200 muestras quedan los fijos CALL_S (53 s) y RING_S (50 s). Los toques seguidos al mismo cliente (Omega, Gizat, Voiso, VoiceSpin) son un
   intento. Un intento es conversación si después el cliente pasó a Talking (o depositó) antes del siguiente intento, o si sigue la charla con el mismo
   cliente que ya estaba en Talking (hasta que lo dejó: la llamada larga, 7/12/2026). Lo hablado es el tiempo
   en Talking menos 50 s por cada línea que hubo que marcar (1 línea: 50 s; 2: 100 s; 3: 150 s): el tiempo que costó llamarlo no es charla.
   Lo demás, sin descanso marcado, es tiempo muerto.
   El día se cumple con una de dos, sin compensar (lo corrigió el dueño, 24/11/2026): 250 llamadas (teams.min_calls) o 2 h 30 habladas
   (TALK_MIN). La franja sale del tiempo muerto proyectado al día, en tercios de la mesa: t1 el tercio con menos tiempo muerto, t2 el del medio, t3 el de más
   (el dueño, 16/12/2026: "cambiemos las Q por t porque son tercios" y "me parece poco justo, hay que mejorarlo"; eligió "tercios de la mesa").
   Los cortes salen de los días guardados de la mesa en las últimas 4 semanas (`qCutLoad`); con menos de `Q_N` días, los fijos `Q_DEF`. */
const TALK_MIN=150*6e4,CALL_S=53e3,RING_S=50e3,TALK_MAX=3*36e5,Q_DEF=[55*6e4,95*6e4],Q_MIN=[...Q_DEF],TALK_G=['ftd']; // solo news y FTDs: el resultado que se ve es Talking (o el depósito)
const qOf=ms=>ms<Q_MIN[0]?1:ms<Q_MIN[1]?2:3; // la franja (t1, t2, t3) de un tiempo muerto
// los tercios de la mesa: de los días guardados (rmo_days) de las últimas 4 semanas con 30 llamadas o más, desde Q_FROM (antes, el tiempo muerto
// seguía corriendo después de la salida y venía inflado); se recalculan cada hora. Con menos de Q_N días, quedan los fijos (Q_DEF, de diciembre ya corregido)
let Q_FROM='2026-12-17';const Q_N=40;let qCutAt=0,qCutN=0;
async function qCutLoad(){
  if(!ready||!sb||!me||Date.now()-qCutAt<36e5)return;qCutAt=Date.now();
  const to=addDays(todayS(),-1),f0=addDays(todayS(),-28),from=f0<Q_FROM?Q_FROM:f0;if(from>to)return;
  const L=(await rmoLoad(from,to)).filter(r=>r.n>=30&&!isLeadUid(r.user_id)).map(r=>+r.dead_ms).filter(isFinite).sort((a,b)=>a-b);
  const pc=p=>L[Math.min(L.length-1,Math.floor(L.length*p))],c=L.length>=Q_N?[pc(1/3),Math.max(pc(2/3),pc(1/3)+6e4)]:Q_DEF;
  qCutN=L.length;if(c[0]!==Q_MIN[0]||c[1]!==Q_MIN[1]){Q_MIN[0]=c[0];Q_MIN[1]=c[1];ritmoMemo.p=-1}
}
setInterval(()=>{if(!document.hidden&&!quieto())qCutLoad().catch(()=>{qCutAt=0})},6e4);
const qTxt=()=>`t1 menos de ${minsTxt(Q_MIN[0])} muertos en el día · t2 hasta ${minsTxt(Q_MIN[1])} · t3 más`; // los cortes de hoy, en palabras
const isTalk=l=>/talk|habl/.test(l.st); // Talking: tiempo de llamada justificado
// el costo de la llamada, de los datos de todos (hoy, toda la mesa): {ring, cap, n, learned}
const calMemo={p:-1,v:null};
function callCal(){
  if(calMemo.p===pass&&calMemo.v)return calMemo.v;
  const by=new Map();for(const c of calls){(by.get(c.uid)||by.set(c.uid,[]).get(c.uid)).push(c)}
  const same=[],other=[];
  for(const L of by.values()){L.sort((a,b)=>a.at-b.at);for(let i=1;i<L.length;i++){const s=L[i].at-L[i-1].at;if(s<5e3||s>10*6e4)continue;(norm(L[i].id)===norm(L[i-1].id)?same:other).push(s)}}
  const pct=(A,p)=>{if(!A.length)return 0;A.sort((a,b)=>a-b);return A[Math.min(A.length-1,Math.floor(A.length*p))]};
  const n=same.length+other.length,learned=same.length>=200&&other.length>=200;
  const v=learned?{ring:Math.round(pct(same,.5)),cap:Math.round(pct(other,.75)),n,learned}:{ring:RING_S,cap:CALL_S,n,learned:false};
  calMemo.p=pass;calMemo.v=v;return v;
}
const ritmoMemo={p:-1,m:new Map()};
function ritmo(uid){
  if(ritmoMemo.p!==pass){ritmoMemo.p=pass;ritmoMemo.m.clear()}
  if(ritmoMemo.m.has(uid))return ritmoMemo.m.get(uid);
  const te=todayS(),now=Date.now(),t=uid===me?(openTurno()||turnos[te]):(teamSh[uid]||{})[te];
  let R=null;
  if(t&&t.in){
    // sin salida marcada, el día termina a la hora de salida (7:30 después de la primera llamada) o con la última llamada si siguió después:
    // antes seguía sumando tiempo muerto mientras el Vitalis del team leader estuviera abierto (16/12/2026: en diciembre, 80 de 127 días)
    let lc=0;for(const c of calls)if(c.uid===uid&&c.at>=t.in&&c.at<=now)lc=Math.max(lc,c.at+(c.dur||0)*1000); // con la duración del CRM: una charla larga después de la salida no se corta
    const sal=salidaDe(t,uid),early=t.out&&t.auto&&t.out<sal; // la salida que puso Vitalis antes de hora no premia: el día sigue hasta la salida
    const end=t.out&&!early?t.out:Math.min(now,Math.max(sal,lc?lc+2*6e4:0)),brs=(t.breaks||[]).map(b=>[b.s,Math.min(b.e||end,end)]);
    // lo descontado de la jornada (reunión, capacitación, sistema caído…, `jornada_ded`): como un descanso, no es tiempo muerto; y achica el mínimo del día
    const dd=dedOf(uid,te).map(x=>({...x,a:Math.max(x.s,t.in),b:Math.min(x.e,end)})).filter(x=>x.b>x.a);
    const exc=unionIv([...brs,...dd.map(x=>[x.a,x.b])]);
    const dAll=unionIv(dedOf(uid,te).map(x=>[Math.max(x.s,t.in),Math.min(x.e,t.out||Math.max(end,salidaDe(t,uid)))])),dedDay=ivLen(dAll),dedFut=ivLen(dAll.map(([a,b])=>[Math.max(a,end),b]));
    const brIn=(a,b)=>{let x=0;for(const [s,e] of exc){const lo=Math.max(a,s),hi=Math.min(b,e);if(hi>lo)x+=hi-lo}return x}; // descanso o descuento dentro de un tramo
    const L=calls.filter(c=>c.uid===uid&&c.at>=t.in&&c.at<=end).sort((a,b)=>a.at-b.at);
    const talked=(id,from,until)=>{ // pasó a Talking (o ya lo estaba) o depositó antes del siguiente intento
      const k=norm(id),cur=crmStatusOf(id);
      if(cur&&/talk|habl/.test(norm(cur.status))&&cur.since){const t=Date.parse(cur.since);if(t>=from-10*6e4&&t<=until+10*6e4)return true} // pasó a Talking alrededor del intento (uno colgado de días es un error del CRM, no charla)
      return stLog.some(l=>l.id===k&&l.at>=from&&l.at<=until+10*6e4&&(isTalk(l)||TALK_G.includes(l.grp)));
    };
    // cuándo dejó de estar en Talking después de `from` (Infinity si sigue): otro status en el log, o que dejó la lista de news (`left`)
    // (7/12/2026, el dueño: "esa larga franja roja estuve en llamada con un cliente en talking": la llamada de una hora con el cliente que ya estaba
    // en Talking quedó como tiempo muerto, porque al terminar dejó de ser new y solo se miraba el status de ahora)
    const talkEnd=(id,from)=>{ // un depósito no corta la charla
      const k=norm(id),cur=crmStatusOf(id);let e=Infinity;
      for(const l of stLog)if(l.id===k&&l.at>from&&l.at<e&&!(isTalk(l)||TALK_G.includes(l.grp)))e=l.at;
      if(cur&&!paidCrm(cur)){const x=cur.left?Date.parse(cur.left):!/talk|habl/.test(norm(cur.status||''))&&cur.since?Date.parse(cur.since):NaN;if(x>from&&x<e)e=x}
      return e;
    };
    const inTalkAt=(id,t)=>{ // estaba en Talking (o depositó) a la hora t: el último del log hasta t, o el status de ahora si empezó antes (el que dejó la lista ya no dice cuál era)
      const k=norm(id),cur=crmStatusOf(id);let last=null;
      for(const l of stLog)if(l.id===k&&l.at<=t&&(!last||l.at>last.at))last=l;
      let on=!!last&&(isTalk(last)||TALK_G.includes(last.grp));
      if(cur){if(cur.left){if(Date.parse(cur.left)<=t)return false}
        else{const sx=cur.since?Date.parse(cur.since):NaN;if(sx<=t&&(!last||sx>=last.at))on=/talk|habl/.test(norm(cur.status||''))||paidCrm(cur)}}
      return on;
    };
    const CAL=callCal();
    let dead=0,talk=0,cur=t.in;const segs=[]; // segs: qué pasó en cada tramo del día (para el detalle)
    const seg=(k,a,b,x)=>{if(b-a>=1000)segs.push({k,a,b,...x})}; // k: call · talk · dead · br
    const deadSeg=(a,b)=>{const d=Math.max(0,b-a-brIn(a,b));dead+=d;if(d>0)seg('dead',a,b,{d})};
    // los toques seguidos al mismo cliente son un intento (una o más líneas)
    const G=[];for(const c of L){const g=G[G.length-1];if(g&&norm(g.id)===norm(c.id)&&c.at-g.last<2*6e4){g.n++;g.last=c.at;g.lines.push(c.line);g.durs.push(c.dur)}else G.push({id:c.id,at:c.at,last:c.at,n:1,lines:[c.line],durs:[c.dur]})}
    let known=0,prevT=null; // known: intentos con la duración que dice el CRM; prevT: el intento anterior, si fue conversación
    for(let i=0;i<G.length;i++){
      const g=G[i],nx=G[i+1],until=nx?nx.at:end;
      deadSeg(cur,g.at); // antes de este intento: nada cubría
      const ring=Math.min(until-g.at,g.last-g.at+CAL.cap),gap=Math.max(0,until-g.at-ring); // lo que cubren las líneas marcadas (calibrado con la mesa); después, el hueco
      seg('call',g.at,g.at+ring,{id:g.id,line:g.lines.join('+'),n:g.n});
      const D=g.durs.filter(d=>d!=null);
      if(D.length){ // el CRM dice cuánto duró la llamada (el dueño, 30/11/2026: "que todo salga del CRM"): eso es lo hablado, haya Talking o no
        known++;const d=Math.max(...D)*1000,a=Math.min(g.at+ring,until),x=Math.min(d,until-a,TALK_MAX);
        if(x>0){talk+=x;seg('talk',a,a+x,{id:g.id,n:g.n,crm:1})}
        deadSeg(a+Math.max(0,x),until);
        prevT=x>0?{id:g.id,at:g.at}:null;
      }else if(gap>0){
        const tk=talked(g.id,g.at,until);
        // sigue con el mismo cliente: el intento anterior fue conversación, el cliente estaba en Talking al marcar y lo dejó a más tardar 10 min
        // después del siguiente intento (una llamada larga, o volver a marcarle en la misma charla): también es conversación, hasta que lo dejó.
        // Sin saber cuándo lo dejó no se cuenta (una rellamada sin respuesta a un cliente que quedó en Talking no es charla); al dejarlo, se corrige
        const tEnd=!tk&&prevT&&norm(prevT.id)===norm(g.id)&&inTalkAt(g.id,g.at)?talkEnd(g.id,g.at):Infinity,chain=tEnd<=until+10*6e4;
        if(tk){const x=Math.min(Math.max(0,until-g.at-CAL.ring*g.n),TALK_MAX);talk+=x;seg('talk',g.at+ring,g.at+ring+Math.max(0,x-(ring-CAL.ring*g.n)),{id:g.id,n:g.n});prevT={id:g.id,at:g.at}} // sin duración del CRM: el hueco menos la espera de cada línea marcada, si pasó a Talking
        else if(chain){const a=g.at+ring,x=Math.min(Math.max(0,Math.min(until,tEnd)-a),TALK_MAX);if(x>0){talk+=x;seg('talk',a,a+x,{id:g.id,n:g.n})}deadSeg(a+x,until);prevT=x>0?{id:g.id,at:g.at}:null}
        else{deadSeg(g.at+ring,until);prevT=null}
      }else if(prevT&&norm(prevT.id)!==norm(g.id))prevT=null;
      cur=until;
    }
    if(!L.length)deadSeg(t.in,end);
    // la media y los 10 que no se marcaron (16/12/2026, el dueño: "¿podemos mejorar la detección del fin de la jornada, de la salida a los 10, a la
    // media y al baño?"; en diciembre, de 108 días, 67 tenían la media marcada y 56 los 10): a todos les tocan 30 + 10 por día, así que si no se
    // marcó, el hueco sin marcar más largo de 20 min o más es la media (hasta 30 min) y el siguiente de 8 min o más, los 10 (hasta 10 min).
    // Lo que pasa de eso sigue siendo tiempo muerto. El baño no se adivina: no tiene tiempo fijo.
    let autoBr=0;
    const hasK=k=>(t.breaks||[]).some(b=>+b.k===k);
    const autoGap=(min,cap,k)=>{
      let best=null;for(const x of segs)if(x.k==='dead'&&!x.used&&x.d>=min&&x.d>=x.b-x.a-1000&&(!best||x.d>best.d))best=x;
      if(!best)return;const y=Math.min(best.d,cap);
      segs.push({k:'br',a:best.a,b:best.a+y,auto:k});best.used=1;best.a+=y;best.d-=y;dead-=y;autoBr+=y;
    };
    if(autoBrOn&&!hasK(30))autoGap(20*6e4,30*6e4,30);
    if(autoBrOn&&!hasK(10))autoGap(8*6e4,10*6e4,10);
    for(let i=segs.length-1;i>=0;i--)if(segs[i].k==='dead'&&segs[i].d<1000)segs.splice(i,1);
    segs.sort((x,y)=>x.a-y.a);
    for(const [s,e] of brs)seg('br',s,e,{});
    for(const x of dd)seg('ded',x.a,x.b,{kind:x.k,did:x._id});
    const brTot=brIn(t.in,end),useful=Math.max(1,end-t.in-brTot-autoBr),closed=t.out||end<now,full=closed?useful:Math.max(useful,jorMs()-brTot-autoBr-dedFut);
    const proj=closed?dead:Math.round(dead/useful*full);
    const f=Math.max(0,1-dedDay/jorMs()),req=Math.round(minCalls()*f),talkReq=Math.round(TALK_MIN*f),ok=L.length>=req||talk>=talkReq; // una de las dos, sin compensar (con lo descontado, en proporción)
    R={n:L.length,dead,talk,proj,autoBr,req,ok,talkOk:talk>=talkReq,talkReq,ded:dedDay,useful,q:qOf(proj),young:useful<30*6e4,segs,in:t.in,end,open:!closed,cal:CAL,known,tries:G.length};
  }
  ritmoMemo.m.set(uid,R);return R;
}
// la historia del RMO (rmo_days): se guarda cada 5 min —lo propio; el team leader y el admin, lo de todos— y se lee en Equipo y en Turnos
let rmoLastSig='',rmoRows={},rmoAt={};
function rmoSave(){
  if(!ready||!sb||readOnly||!me)return;
  const te=todayS(),rows=[];
  const add=uid=>{const R=ritmo(uid);if(!R||!R.in)return;rows.push({uid,date:te,n:R.n,talk:Math.round(R.talk),dead:Math.round(R.dead),req:R.req,q:R.q,open:!!R.open,ded:Math.round(R.ded||0)})};
  if(isLeader())for(const m of members.filter(m=>m.active&&!isLeadUid(m.id)))add(m.id);else add(me);
  if(!rows.length)return;
  const sig=JSON.stringify(rows.map(r=>[r.uid,r.n,Math.round(r.talk/6e4),Math.round(r.dead/6e4),r.q,r.open,Math.round(r.ded/6e4)]));
  if(sig===rmoLastSig)return;rmoLastSig=sig;
  Q(sb.rpc('rmo_save',{rows})).catch(()=>{rmoLastSig=''});
}
setInterval(()=>{if(!document.hidden&&!quieto())rmoSave()},5*6e4);
async function rmoLoad(from,to){ // los días guardados de la mesa en un rango (cache de 2 min por rango)
  const k=from+'|'+to;if(Date.now()-(rmoAt[k]||0)<12e4||rmoRows[k]&&quieto())return rmoRows[k]||[];rmoAt[k]=Date.now(); // quieta: con lo que ya tiene
  const q=c=>Q(sb.from('rmo_days').select(c).gte('date',from).lte('date',to).limit(2000));
  try{rmoRows[k]=await q('user_id,date,n,talk_ms,dead_ms,req,q,open,ded_ms')||[]}
  catch(e){try{rmoRows[k]=await q('user_id,date,n,talk_ms,dead_ms,req,q,open')||[]}catch(x){rmoRows[k]=rmoRows[k]||[]}} // sin la columna ded_ms (la base todavía sin los descuentos), lo de siempre
  return rmoRows[k];
}
const rmoCell=r=>r?`<span class="qb q${qOf(r.dead_ms)}" title="${esc(`${r.n} llamadas de ${r.req??'—'} · ${minsTxt(r.talk_ms)} hablando · ${minsTxt(r.dead_ms)} muertos${r.ded_ms?` · ${minsTxt(r.ded_ms)} descontados`:''}${r.open?' · en curso':''}`)}">t${qOf(r.dead_ms)}</span>`:'<span class="d">—</span>';
function rmoHistCard(rows,people,title){ // una tabla agentes × días (los últimos 10 con datos)
  const days=[...new Set(rows.map(r=>r.date))].sort().slice(-10);if(!days.length)return '';
  const by=new Map(rows.map(r=>[r.user_id+'|'+r.date,r]));
  const tr=people.map(m=>{const cells=days.map(d=>`<td>${rmoCell(by.get(m.id+'|'+d))}</td>`).join('');if(!days.some(d=>by.has(m.id+'|'+d)))return '';
    const mine=days.map(d=>by.get(m.id+'|'+d)).filter(Boolean),avg=mine.reduce((a,r)=>a+r.dead_ms,0)/mine.length;
    return `<tr><td><span class="eq-who"${pfA(m.id)}>${avatar(m.name)}${esc(m.name)}</span></td>${cells}<td class="r"><span class="${avg>=Q_MIN[1]?'hot':avg>=Q_MIN[0]?'warn':''}">${esc(minsTxt(avg))}</span></td></tr>`}).join('');
  return `<div class="card-h"><h3>${esc(title)}</h3><span class="p-sub">la franja de cada día (t1 el tercio de la mesa con menos tiempo muerto, t3 el de más) · tocá una para ver llamadas, hablado y muerto</span></div>
    <div class="p-tablewrap"><table class="pt rmo-t"><thead><tr><th>Agente</th>${days.map(d=>`<th title="${esc(dm(d))}">${DIA[parseYMD(d).getDay()]} ${+d.slice(8)}</th>`).join('')}<th class="r">Muerto prom.</th></tr></thead><tbody>${tr}</tbody></table></div>`;
}
// lo hablado sale del CRM (la duración real) o se estima por el paso a Talking: si la mayoría es estimado, se dice (1/12/2026: medición confiable)
const estim=R=>!!(R&&R.tries>=5&&R.known/R.tries<.5);
const estTip=R=>`Lo hablado sale del CRM en ${R.known} de ${R.tries} intentos; el resto es estimado (por el paso a Talking). Para que sea exacto: la extensión al día y la ficha del lead abierta, con su historial de llamadas.`;
const estTag=R=>estim(R)?` <span class="d est" title="${esc(estTip(R))}">estimado</span>`:'';
const crmPct=R=>R&&R.tries?`<span class="${R.known/R.tries<.5?'hot':'ok'}" title="${esc(estTip(R))}">${Math.round(R.known/R.tries*100)}%</span>`:'<span class="d">—</span>';
const minsTxt=ms=>{const m=Math.round(ms/6e4);return m<60?`${m} min`:`${Math.floor(m/60)} h ${z(m%60)}`};
const qBadge=(R,full)=>!R?'<span class="d">sin entrada</span>':R.young?'<span class="d">recién empieza</span>':`<span class="qb q${R.q}">t${R.q}</span>${full?` <span class="d">${R.q===1?'muy bien':R.q===2?'justo':'mucho tiempo muerto'}</span>`:''}`;
// la tarjeta "mi turno" de home (27/11/2026, el dueño: "esto está muy feo, que esté todo alineado"): tres casillas iguales, llamadas · hablados · tiempo muerto con la franja
function ritmoKpis(uid){
  const R=ritmo(uid);if(!R)return '';
  const k=(lb,v,s)=>`<div class="k"><span class="lb">${lb}</span><span class="v">${v}</span><span class="s">${s}</span></div>`;
  return k('llamadas',`${R.n}<small> de ${R.req}</small>${R.ok&&R.n>=R.req?' <span class="ok">✓</span>':''}`,R.ded?`mínimo con <button type="button" class="lnk" data-hy="ritmo" data-uid="${esc(uid)}">${esc(minsTxt(R.ded))} descontados</button>`:`mínimo del día`)+
    k('hablados',`${esc(minsTxt(R.talk))}${R.talkOk?' <span class="ok">✓</span>':''}`,`de ${esc(minsTxt(R.talkReq))}`+estTag(R))+
    k('tiempo muerto',`<span class="${R.dead>=Q_MIN[1]?'hot':R.dead>=Q_MIN[0]?'warn':''}">${esc(minsTxt(R.dead))}</span>`,`${qBadge(R,true)} · <button type="button" class="lnk" data-hy="ritmo" data-uid="${esc(uid)}">ver qué pasó</button>`);
}
// el detalle del día: la línea de tiempo (llamadas, conversaciones, descansos y huecos) y los huecos más largos, para entender qué pasó
function ritmoModal(uid){
  const R=ritmo(uid);if(!R)return toast('Sin entrada marcada hoy.','warn');
  const nm=uid===me?'Tu día':first(uid),span=Math.max(1,R.end-R.in),P=ms=>Math.max(0,Math.min(100,(ms-R.in)/span*100));
  const name=id=>{const r=crmStatusOf(id);return r&&r.name?clip(r.name,22):''};
  const tl=R.segs.map(s=>`<div class="rs ${s.k}" style="left:${P(s.a)}%;width:${Math.max(.3,P(s.b)-P(s.a))}%" title="${esc(s.k==='call'?`Llamada ${hhmm(s.a)} · ${s.id}`:s.k==='talk'?`Conversación ${hhmm(s.a)}–${hhmm(s.b)} · ${s.id} ${name(s.id)}`:s.k==='br'?`${s.auto?`${s.auto===30?'La media':'Los 10'} (sin marcar: la tomó Vitalis)`:'Descanso'} ${hhmm(s.a)}–${hhmm(s.b)}`:s.k==='ded'?`${DED_K[s.kind]||'Descontado'} ${hhmm(s.a)}–${hhmm(s.b)}`:`Sin marcar ${hhmm(s.a)}–${hhmm(s.b)}`)}"></div>`).join('');
  const holes=R.segs.filter(s=>s.k==='dead'&&s.d>=3*6e4).sort((a,b)=>b.d-a.d).slice(0,8);
  const talks=R.segs.filter(s=>s.k==='talk').sort((a,b)=>a.a-b.a).reduce((A,s)=>{const p=A[A.length-1];if(p&&norm(p.id)===norm(s.id)&&s.a-p.b<3*6e4){A[A.length-1]={...p,b:Math.max(p.b,s.b),n:Math.max(p.n||1,s.n||1),crm:p.crm&&s.crm}}else A.push(s);return A},[]) // la llamada larga, un renglón
    .sort((a,b)=>(b.b-b.a)-(a.b-a.a)).slice(0,6);
  const before=(s)=>{const prev=[...R.segs].filter(x=>x.k==='call'&&x.b<=s.a+1000).sort((x,y)=>y.a-x.a)[0];return prev?`después de llamar a <b>${esc(prev.id)}</b> ${esc(name(prev.id))}${prev.n>1?` (${prev.n} líneas)`:''}`:'antes de la primera llamada'};
  modal({wide:true,title:`RMO · ${esc(nm)} · ${qBadge(R,true)}`,body:`
    <div class="rt-sum">${R.autoBr?`<span class="d" title="No marcaste la media o los 10: Vitalis tomó el hueco más largo como tu descanso, hasta su tiempo.">${esc(minsTxt(R.autoBr))} de descanso sin marcar (lo tomó Vitalis)</span>`:''}<span><b>${R.n}</b> llamadas <span class="d">de ${R.req}</span></span><span><b class="${R.talkOk?'ok':''}">${esc(minsTxt(R.talk))}</b> hablando <span class="d">de ${esc(minsTxt(R.talkReq))}</span></span>${R.ded?`<span><b>${esc(minsTxt(R.ded))}</b> descontados</span>`:''}<span><b class="${R.dead>=Q_MIN[1]?'hot':R.dead>=Q_MIN[0]?'warn':''}">${esc(minsTxt(R.dead))}</b> muertos${R.open?` <span class="d">(a fin de día serían ${esc(minsTxt(R.proj))})</span>`:''}</span></div>
    <div class="rt-tl" role="img" aria-label="Línea de tiempo del día">${tl}</div><div class="tll"><span>${hhmm(R.in)}</span><span>${R.open?'ahora':'salida'} ${hhmm(R.end)}</span></div>
    <div class="legend rt-lg"><span><i class="sw call"></i>Llamada</span><span><i class="sw talk"></i>Conversación</span><span><i class="sw br"></i>Descanso</span>${R.segs.some(x=>x.k==='ded')?'<span><i class="sw ded"></i>Descontado</span>':''}<span><i class="sw dead"></i>Sin marcar</span></div>
    <p class="p-sub" style="margin:6px 2px 0">${R.tries?`Lo hablado sale del CRM en ${R.known} de ${R.tries} intentos (la duración real de la llamada)${R.known<R.tries?'; en los demás, del paso a Talking':''}. `:''}${R.cal&&R.cal.learned?`Calibrado con la mesa de hoy (${nf(R.cal.n)} toques): una línea espera ${Math.round(R.cal.ring/1000)} s y un intento cubre hasta ${Math.round(R.cal.cap/1000)} s antes del siguiente lead.`:'Todavía pocos toques en la mesa: una línea espera 50 s y un intento cubre 53 s.'}</p>
    <h4 class="rt-h">Huecos sin marcar</h4>${holes.length?`<ul class="rt-list">${holes.map(s=>`<li><b>${esc(minsTxt(s.d))}</b> de ${hhmm(s.a)} a ${hhmm(s.b)}, ${before(s)}</li>`).join('')}</ul>`:'<p class="p-sub" style="margin:0">Ninguno de más de 3 minutos.</p>'}
    ${dedListHTML(uid)}
    ${talks.length?`<h4 class="rt-h">Conversaciones</h4><ul class="rt-list">${talks.map(s=>`<li><b>${esc(minsTxt(s.b-s.a))}</b> desde las ${hhmm(s.a)} con <b>${esc(s.id)}</b> ${esc(name(s.id))}${s.crm?' <span class="d">(según el CRM)</span>':s.n>1?` <span class="d">(atendió a la ${s.n}ª línea)</span>`:''}</li>`).join('')}</ul>`:''}
    <p class="p-sub" style="margin:10px 0 0">Lo hablado es la duración que registra el CRM en cada llamada (la ficha, historial de llamadas). Si el CRM todavía no la tiene, cuenta como conversación si el lead pasó a Talking antes del siguiente intento, menos la espera de cada línea marcada; y si le volvés a marcar en la misma charla, también, hasta que el lead deja el Talking. Los descansos marcados y lo descontado (reunión, capacitación, sistema caído) no cuentan; lo descontado también baja el mínimo del día en proporción.</p>`,
    actions:[...(isLeader()&&dedOk!==false&&uid!==me?[{l:'descontar tiempo',fn:()=>{setTimeout(()=>dedModal({uids:[uid]}),0)}}]:[]),{l:'Listo',cls:'pri'}]});
}

/* ---------- en Equipo: las llamadas de hoy de cada agente (texto; el team leader fija el mínimo) ---------- */
function callsMesaCard(){
  if(callsOk===false)return '';
  const all=sellers(team).filter(m=>!isLeadUid(m.id)).map(m=>({m,pc:dayPace(m.id),P:crm.ok?dayPool(m.id):null})).sort((a,b)=>b.pc.n-a.pc.n||a.m.name.localeCompare(b.m.name));
  const on=all.filter(x=>x.pc.n||(x.P&&x.P.total)),off=all.filter(x=>!(x.pc.n||(x.P&&x.P.total)));
  const row=({m,pc,P})=>{const R=ritmo(m.id),sp2=crm.ok?newSpeedOf(m.id,todayS(),todayS()):null;return `<tr><td><span class="eq-who"${pfA(m.id)}>${avatar(m.name)}<b>${esc(m.name)}</b></span></td><td><b class="${R&&pc.n>=R.req?'ok':''}">${pc.n}</b><span class="d">/${R?R.req:pc.min}</span>${R?` <span class="d">· <b class="${R.talkOk?'ok':''}">${esc(minsTxt(R.talk))}</b> hablados</span>${estTag(R)}`:''}</td><td>${crmPct(R)}</td>
    <td>${R?`<button type="button" class="lnkp" data-hy="ritmo" data-uid="${esc(m.id)}" title="Ver qué pasó">${esc(minsTxt(R.dead))}</button>`:'<span class="d">—</span>'}</td><td>${qBadge(R)}</td><td>${P?`${P.done}<span class="d">/${P.total}</span>`:''}</td><td>${P&&P.due.length?sp('hot b',String(P.due.length)):'<span class="d">—</span>'}</td><td title="De que lo tiene el agente a Talking (mediana de los news de hoy)">${sp2&&sp2.n?`<b class="${sp2.med>5?'hot':'ok'}">${esc(minTxt2(sp2.med))}</b>`:'<span class="d">—</span>'}</td></tr>`};
  return `<div class="card-h"><h3>Llamadas de hoy</h3><span class="p-sub">llamadas, tiempo muerto y franja: ${esc(qTxt())}</span><span class="grow"></span>${isAdmin()&&callOrderOk()?`<button type="button" class="btn sm" data-hy="orden" title="En qué orden se llama a cada lead: ${esc(callOrder().map(x=>LINES[x]).join(', '))}. La extensión marca en el CRM la línea que toca.">Orden ✎</button> `:''}${isLeader()?`<button type="button" class="btn sm" data-hy="min" title="Llamadas mínimas por día">Mínimo ${minCalls()} ✎</button>`:''}</div>
    ${on.length?`<div class="p-tablewrap"><table class="pt eq-calls"><thead><tr><th>Agente</th><th>Llamadas</th><th title="De sus intentos de hoy, cuántos traen la duración real del CRM. Si es poco, lo hablado y el tiempo muerto son estimados: hay que actualizar su extensión o que abra la ficha del lead.">Del CRM</th><th title="RMO: tiempo muerto del día">Muerto</th><th title="RMO: franja del día (t1 el tercio de la mesa con menos tiempo muerto, t3 el de más)">RMO</th><th title="De sus news de hoy, cuántos ya pasó a Talking">News de hoy gestionados</th><th>En New</th><th title="Velocidad al new: de que lo tiene el agente a Talking">Al new en</th></tr></thead><tbody>${on.map(row).join('')}</tbody></table></div>`:'<div class="p-empty">Todavía nadie llamó hoy.</div>'}
    ${off.length&&on.length?`<p class="p-sub" style="margin:10px 2px 0">Sin llamadas ni pool todavía: ${off.map(x=>nmB(x.m.id,esc(first(x.m.id)))).join(', ')}</p>`:''}`;
}
function orderModal(){
  if(!isAdmin()||!callOrderOk())return;
  const o=callOrder(),N=6,sel=i=>`<label class="fld" style="max-width:150px"><span>${i+1}ª llamada</span><select data-co="${i}"><option value="">—</option>${Object.entries(LINES).map(([k,n])=>`<option value="${k}"${o[i]===k?' selected':''}>${n}</option>`).join('')}</select></label>`;
  modal({title:'Orden de las líneas',body:`<p class="mp">Con qué línea se llama a cada lead la 1ª vez, la 2ª… En el CRM, la extensión marca con un borde finito la que toca.</p><div style="display:flex;flex-wrap:wrap;gap:10px">${Array.from({length:N},(_,i)=>sel(i)).join('')}</div><div class="ebox" id="coE"></div>`,
    actions:[{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>{const a=[...api.box.querySelectorAll('[data-co]')].map(x=>x.value),n=a.indexOf(''),v=n<0?a:a.slice(0,n);if(!v.length){api.q('#coE').textContent='Elegí al menos la 1ª.';return false}if(a.slice(v.length).some(Boolean)){api.q('#coE').textContent='No dejes huecos: después de un — van todos —.';return false}
      const r=await B.rpc('set_call_order',{o:v});if(!r)return false;teamInfo.call_order=v;toast(`Orden: ${v.map(x=>LINES[x]).join(', ')}.`);refresh()}}]});
}
function minModal(){
  if(!isLeader())return;
  modal({title:'Llamadas mínimas por día',body:`<p class="mp">Cada toque en Omega, Gizat, Voiso o VoiceSpin cuenta una (es un estimado). La meta de cada agente.</p><label class="fld" style="max-width:160px"><span>Mínimo</span><input id="mcN" inputmode="numeric" value="${minCalls()}"></label><div class="ebox" id="mcE"></div>`,
    actions:[{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>{const n=parseInt(api.q('#mcN').value,10);if(!(n>=1&&n<=2000)){api.q('#mcE').textContent='Entre 1 y 2000.';return false}
      const r=await B.rpc('set_min_calls',{n});if(!r)return false;teamInfo.min_calls=n;toast(`Mínimo de llamadas: ${n} por día.`);refresh()}}]});
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-hy],[data-hb]');if(!b||!ready)return;
  const a=b.dataset.hy||b.dataset.hb;
  if(a==='ficha')return openFicha(b.dataset.id);
  if(a==='min')return minModal();
  if(a==='orden')return orderModal();
  if(a==='ritmo')return ritmoModal(b.dataset.uid||me);
});

/* ---------- el cierre del día (pedido del dueño, noviembre 2026) ----------
   Al marcar Salida, el agente ve su resumen (cierreModal: llamadas, hablado, muerto y franja, FTDs y CR (%) del día, agendas).
   A las 17:35 (CIERRE_HM) el Vitalis del team leader o del admin arma el de la mesa (cierreTxt) y lo manda por el chat como Vitalis
   (day_close: lo guarda en day_closes —uno por día, así no se repite aunque haya varios abiertos— y lo escribe en el privado de
   cada team leader y admin con Vitalis). Los viernes va con el ranking de la semana. */
const CIERRE_HM='17:35',CIERRE_MAX='23:30';
function diaDe(uid){ // los números del día de alguien
  const te=todayS(),R=ritmo(uid),cv=convPeriod(te,te,uid),ag=agStats(uid),F=team.filter(f=>f.uid===uid&&f.date===te);
  const talks=R?new Set(R.segs.filter(s=>s.k==='talk').map(s=>norm(s.id))).size:0;
  const hechas=agOf(uid).filter(p=>p.done&&p.doneAt&&ymd(new Date(p.doneAt))===te).length;
  return {R,ftd:F.length,ftdNew:F.filter(f=>!isLate(f)).length,news:cv.leads,cr:cv.leads?cv.ftd/cv.leads:null,talks,venc:ag.venc,hechas};
}
function cierreFrase(D){ // una línea, en buena onda
  const R=D.R;if(!R)return '';
  const out=[];
  if(D.ftd)out.push(D.ftd===1?'Cerraste una venta.':`Cerraste ${D.ftd} ventas.`);
  if(R.ok)out.push(R.n>=R.req?'Llegaste a las llamadas del día.':'Cumpliste el día con lo hablado.');else out.push(`Te faltaron ${R.req-R.n} llamadas (o ${esc(minsTxt(R.talkReq-R.talk))} de charla) para cumplir el día.`);
  if(!R.young&&R.q===3)out.push(`Mucho tiempo muerto (${minsTxt(R.dead)}): mirá en "Ver qué pasó" dónde se fue.`);
  if(D.venc)out.push(`Tenés ${plural(D.venc,'agenda vencida','agendas vencidas')} sin cerrar.`);
  return out.join(' ');
}
async function cierreModal(){ // "Tu día", al marcar Salida
  if(!meNeedsDay())return;
  const D=diaDe(me),R=D.R;
  const li=(k,v,c)=>`<li><span>${k}</span><b class="${c||''}">${v}</b></li>`;
  modal({title:'Tu día',body:`<ul class="dia-l">
    ${li('Llamadas',R?`${R.n} de ${R.req}`:'—',R?(R.n>=R.req?'ok':R.ok?'':'hot'):'')}
    ${li('Hablado',R?`${esc(minsTxt(R.talk))} de ${esc(minsTxt(R.talkReq))} · ${plural(D.talks,'conversación','conversaciones')}`:'—',R?(R.talkOk?'ok':R.ok?'':'hot'):'')}
    ${li('Tiempo muerto',R?`${esc(minsTxt(R.dead))} ${qBadge(R)}`:'—',R?(R.young?'':R.q===3?'hot':R.q===2?'warn':'ok'):'')}
    ${li('FTDs',`${D.ftd}${D.cr!=null?` <span class="d">· CR (%) del día ${pct(D.cr)}: ${D.ftdNew} de ${plural(D.news,'new')}</span>`:''}`,D.ftd?'ok':'')}
    ${li('Agendas',`${D.hechas} hechas${D.venc?` · <span class="hot">${D.venc} vencidas sin cerrar</span>`:''}`)}
  </ul><p class="dia-f">${esc(cierreFrase(D))}</p>`,
  actions:[...(R?[{l:'Ver qué pasó',fn:()=>{setTimeout(()=>ritmoModal(me),50)}}]:[]),{l:'Listo',cls:'pri'}]});
}
const nombres=L=>L.map(x=>first(x.m.id)).join(', ');
async function cierreTxt(){ // el resumen de la mesa, en texto plano para el chat
  const te=todayS(),ym=ymNow(),D=cmData(),rows=D.rows.filter(p=>p.tu.k!=='none'||p.ftd||p.pc.n);
  const mes=team.filter(f=>f.date.slice(0,7)===ym).length,T=+targets[ym]||0,hoy=team.filter(f=>f.date===te);
  const L=[`Cierre del ${AG_DIA[parseYMD(te).getDay()].toLowerCase()} ${dm(te)}`];
  const porAg=rows.filter(p=>p.ftd).sort((a,b)=>b.ftd-a.ftd).map(p=>`${first(p.m.id)} ${p.ftd}`).join(', ');
  L.push(`FTDs de hoy: ${hoy.length}${porAg?` (${porAg})`:''} · el mes: ${mes}${T?` de ${T}`:''}`);
  const done=p=>p.R?p.R.ok:p.pc.n>=minCalls(),ok=rows.filter(done),no=rows.filter(p=>!done(p)); // 250 llamadas o 2 h 30 habladas
  L.push(`Llamadas: ${nf(D.callsN)}${ok.length?` · cumplieron el día (250 llamadas o 2 h 30 habladas): ${nombres(ok)}`:''}${no.length?` · no llegaron: ${no.map(p=>`${first(p.m.id)} ${p.pc.n} llamadas${p.R?`, ${minsTxt(p.R.talk)} hablados`:''}`).join(', ')}`:''}`);
  const q=n=>rows.filter(p=>p.R&&!p.R.young&&p.R.q===n);
  if(q(1).length+q(2).length+q(3).length)L.push(`RMO: ${[q(1).length&&`t1 ${nombres(q(1))}`,q(2).length&&`t2 ${nombres(q(2))}`,q(3).length&&`t3 ${q(3).map(p=>`${first(p.m.id)} (${minsTxt(p.R.dead)} muertos)`).join(', ')}`].filter(Boolean).join(' · ')}`);
  const cv=convPeriod(te,te,null);if(cv.leads)L.push(`CR (%) del día: ${pct(cv.ftd/cv.leads)} (${cv.ftd} de ${plural(cv.leads,'new')})`);
  const sp2=newSpeedOf(null,te,te);if(sp2.n)L.push(`Velocidad al new: ${minTxt2(sp2.med)} de que lo tiene el agente a Talking (mediana de ${plural(sp2.n,'new')}${sp2.slow?`; ${sp2.slow} tardaron más de 5 min`:''})`);
  const venc=rows.filter(p=>p.venc).map(p=>`${first(p.m.id)} ${p.venc}`).join(', ');
  L.push(`Agendas vencidas: ${venc||'ninguna'}`);
  if(parseYMD(te).getDay()===5){ // viernes: el ranking de la semana
    const w0=weekStart(te),W=new Map();for(const f of team)if(f.date>=w0&&f.date<=te&&!isLeadUid(f.uid))W.set(f.uid,(W.get(f.uid)||0)+1);
    let C=new Map();try{for(const r of await rmoLoad(w0,te))C.set(r.user_id,(C.get(r.user_id)||0)+(+r.n||0))}catch(e){}
    const rk=members.filter(m=>m.active&&!isLeadUid(m.id)).map(m=>({m,f:W.get(m.id)||0,c:C.get(m.id)||0})).sort((a,b)=>b.f-a.f||b.c-a.c);
    if(rk.length)L.push(`Ranking de la semana: ${rk.map((x,i)=>`${i+1}) ${first(x.m.id)} ${plural(x.f,'FTD')}${x.c?`, ${nf(x.c)} llamadas`:''}`).join(' · ')}`);
  }
  return L.join('\n');
}
let cierreBusy=false;
async function cierreCheck(){ // a las 17:35 de un día de trabajo, una vez por día (day_closes lo frena si otro ya lo mandó)
  if(!ready||!sb||readOnly||!isLeader()||cierreBusy)return;
  const te=todayS(),w=noTrabajo(te);if(w&&w!=='falta')return;
  const hm=nowHM();if(hm<CIERRE_HM||hm>CIERRE_MAX||local.get('cierre')===te)return;
  cierreBusy=true;
  try{const txt=await cierreTxt();const r=await Q(sb.rpc('day_close',{d:te,txt}));local.set('cierre',te);if(r&&!r.dup)toast('Vitalis mandó el cierre del día de la mesa al chat.','ok')}
  catch(e){}finally{cierreBusy=false}
}
setInterval(cierreCheck,6e4);
