'use strict';
/* ============================================================
   VITALIS — asistente de ventas para la mesa.
   Datos en Supabase: ventas compartidas en la mesa; sueldo, agenda, turnos y ajustes privados.
   ============================================================ */
const VERSION='1.70.0',VNAME='Alpha-1.1'; // VNAME es el nombre que se ve (el dueño, 18/12/2026); VERSION, el número de adentro
// la pestaña se actualiza sola cuando hay una versión nueva (1/12/2026: una pestaña fijada de la estación seguía con el código viejo y cargó la venta de Dayana Se a la mesa)
const BUILD='__BUILD__';let newBuild=false,lastInput=Date.now();
addEventListener('pointerdown',()=>{lastInput=Date.now()},true);addEventListener('keydown',()=>{lastInput=Date.now()},true);
async function verCheck(){
  if(BUILD.startsWith('__'))return;
  try{const r=await fetch('version.txt?t='+Date.now(),{cache:'no-store'});if(r.ok){const v=(await r.text()).trim();if(/^[0-9a-f]{8,}$/.test(v)&&v!==BUILD&&!newBuild){newBuild=true;newBuildAt=Date.now()}}}catch(e){}
  verReload();
}
function verBusy(){ // algo a medio hacer que se perdería: un modal, un campo con texto, una guía abierta para escribir
  const a=document.activeElement;
  if(typeof modals!=='undefined'&&modals.length)return true;
  if(typeof kbMode!=='undefined'&&kbMode==='edit')return true;
  if(a&&(a.isContentEditable||(/^(INPUT|TEXTAREA)$/.test(a.tagName)&&a.value)))return true;
  const ci=document.getElementById('chIn');return !!(ci&&ci.value.trim());
}
// cada compu espera un rato al azar (hasta 20 min) antes de recargar: 14/12/2026, al publicar Almendra las 13 compus se recargaron casi juntas,
// pidieron todo a la vez y la base quedó trabada (los pedidos pasaban los 30 s y salía "signal is aborted")
const VER_WAIT=Math.random()*20*6e4;let newBuildAt=0;
function verReload(){if(newBuild&&Date.now()-newBuildAt>=VER_WAIT&&!verBusy()&&(document.hidden||Date.now()-lastInput>3*6e4))location.reload()}
setInterval(verCheck,5*6e4);setInterval(verReload,6e4);document.addEventListener('visibilitychange',()=>{if(document.hidden)verReload()});
const EXT_VER='__EXT_VER__',EXT_NAME='__EXT_NAME__'; // la extensión que se baja desde Ajustes (la pone build.py)
const $=s=>document.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];

/* ---------- estado ---------- */
const local={
  get(k,d){try{const v=localStorage.getItem('vitalis.'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem('vitalis.'+k,JSON.stringify(v))}catch(e){}}
};
const DEF={base:33500,porftd:20,bonos:[[10,80],[16,150],[21,250],[26,350],[31,450]],tc:0,hora:'09:00',sep:',',tema:'oscuro',
  fonasa:'nadie',hijos:0,comRecibo:true,bpc:6864,fondoSol:0,tcFecha:'',jornada:450,entrada:'',
  laborables:[1,2,3,4,5],libres:['05-01','08-25'],faltas:[],inicio:'',sinFer:{no:true,lab:true},premios:[],descFalta:0,faltaJust:true};
  // libres: 'MM-DD' todos los años · faltas: [{d:'YYYY-MM-DD',j:true}] · sinFer: feriados que no se cuentan (no laborables / laborables)
  // premios: [{id,ym:'YYYY-MM',c:'concepto',m:monto,cur:'USD'|'UYU'}] · descFalta: UYU por falta (0 = el fijo ÷ 30) · faltaJust: las justificadas también descuentan
let cfg={...DEF};
let ftds=[];    // mis ventas: {_id,uid,n,date,time,id,country,name,aff,camp,amount,tx,reg,brand}
let pend=[];    // {_id,n,id,kw,due:'YYYY-MM-DDTHH:MM',notified,done,doneAt}
let turnos={};  // {'YYYY-MM-DD': {date,in,out,breaks:[{k:10|30,s,e}]}} en ms
let ajustes={}; // {'YYYY-MM': n} FTDs del mes sin detalle
let last=local.get('last',{country:'',aff:'',camp:''});
let ready=false,readOnly=false;

/* ---------- formato y fechas ---------- */
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sp=(cls,t)=>`<span class="${cls}">${esc(t)}</span>`;
const nf=(n,d=0)=>Number(n).toLocaleString('es-UY',{minimumFractionDigits:d,maximumFractionDigits:d});
const money=n=>nf(n,Number.isInteger(+n)?0:2);
const pesos=n=>'$ '+nf(Math.round(n));
const z=n=>String(n).padStart(2,'0');
const ymd=d=>`${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`;
const todayS=()=>ymd(new Date());
const ymNow=()=>todayS().slice(0,7);
const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','setiembre','octubre','noviembre','diciembre'];
const DIA=['dom','lun','mar','mié','jue','vie','sáb'];
const DIAL=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const normC=new Map();
const norm=s=>{s=String(s||'');let r=normC.get(s);if(r===undefined){r=s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');if(normC.size>50000)normC.clear();normC.set(s,r)}return r};
// lo que se calcula muchas veces en un mismo dibujo se guarda hasta el próximo dibujo (pass sube en cada go/refresh/status)
let pass=0;
function perPass(fn){let p=-1,v;return()=>{if(p!==pass){p=pass;v=fn()}return v}}
const dm=s=>{const p=s.split('-');return `${p[2]}/${p[1]}`};
const parseYMD=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const parseDue=s=>{const [a,b]=s.split('T');const d=parseYMD(a);const [h,mi]=(b||'09:00').split(':').map(Number);d.setHours(h,mi,0,0);return d};
const addDays=(s,n)=>{const d=parseYMD(s);d.setDate(d.getDate()+n);return ymd(d)};
const mLabel=ym=>MES[+ym.slice(5,7)-1].slice(0,3)+' '+ym.slice(0,4);
const mLong=ym=>MES[+ym.slice(5,7)-1]+' '+ym.slice(0,4);
const nowHM=()=>{const d=new Date();return `${z(d.getHours())}:${z(d.getMinutes())}`};
const plural=(n,a,b)=>n+' '+(n===1?a:(b||a+'s'));
const pct=v=>nf(v*100,0)+'%';
const WD={dom:0,domingo:0,lun:1,lunes:1,mar:2,martes:2,mie:3,miercoles:3,jue:4,jueves:4,vie:5,viernes:5,sab:6,sabado:6};

function parseDate(tok,dir='future'){ // usado al importar CSV
  if(!tok)return null;
  const t=norm(tok),now=new Date(),base=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const add=n=>{const d=new Date(base);d.setDate(d.getDate()+n);return d};
  if(t==='hoy')return base;if(t==='ayer')return add(-1);if(t==='manana')return add(1);
  if(t in WD){if(dir==='past'){let k=(base.getDay()-WD[t]+7)%7;return add(-(k||7))}let k=(WD[t]-base.getDay()+7)%7;return add(k||7)}
  let m=t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if(m){const r=new Date(+m[1],m[2]-1,+m[3]);return r.getMonth()===m[2]-1?r:null}
  m=t.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2}|\d{4}))?$/);
  if(m){
    const d=+m[1],mo=+m[2];let y=m[3]?+m[3]:base.getFullYear();if(y<100)y+=2000;
    const r=new Date(y,mo-1,d);if(r.getMonth()!==mo-1||r.getDate()!==d)return null;
    if(!m[3]&&dir==='future'&&r<base)r.setFullYear(y+1);
    if(!m[3]&&dir==='past'&&r>base)r.setFullYear(y-1);
    return r;
  }
  return null;
}
function parseTime(tok){
  const m=norm(tok).match(/^([01]?\d|2[0-3])(?:[:.h]([0-5]\d))?(hs?)?$/);
  return m?`${z(+m[1])}:${m[2]||'00'}`:null;
}
function parseAmount(s){
  s=String(s??'').trim().replace(/us\$|usd|uyu|u\$s|\$|\s/gi,'');
  if(!s||!/^-?[\d.,]+$/.test(s))return NaN;
  const hasC=s.includes(','),hasD=s.includes('.');
  if(hasC&&hasD){s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'')}
  else if(hasC){const p=s.split(',');s=(p.length===2&&p[1].length!==3)?s.replace(',','.'):s.replace(/,/g,'')}
  else if(hasD){const p=s.split('.');if(p.length>2||p[1].length===3)s=s.replace(/\./g,'')}
  const n=Number(s);return isFinite(n)?Math.round(n*100)/100:NaN;
}
function dayLabel(d){
  const t=new Date();t.setHours(0,0,0,0);const x=new Date(d);x.setHours(0,0,0,0);
  const diff=Math.round((x-t)/864e5);
  if(diff===0)return 'hoy';if(diff===1)return 'mañana';if(diff===-1)return 'ayer';
  return `${DIA[d.getDay()]} ${z(d.getDate())}/${z(d.getMonth()+1)}`;
}
const whenTxt=d=>`${dayLabel(d)} ${z(d.getHours())}:${z(d.getMinutes())}`;
function rel(d){
  let ms=d-new Date();const fut=ms>0;ms=Math.abs(ms);const m=Math.round(ms/6e4);let s;
  if(m<1)return 'ahora';
  if(m<60)s=m+' min';
  else if(m<1440){const h=Math.floor(m/60),mm=m%60;s=h+' h'+(mm&&h<5?' '+mm+' min':'')}
  else{const dd=Math.round(m/1440);s=dd+(dd>1?' días':' día')}
  return (fut?'en ':'hace ')+s;
}

/* ---------- base de datos (Supabase) ---------- */
// Ventas: compartidas en la mesa (team). "ftds" = las mías (sueldo, inicio, turnos); "team" = todas.
let sb=null,me=null,profile=null,teamInfo=null,members=[],team=[],chan=null,dl=null,snippets=[],leads=[],pings=[];
let chats=[],chatMem=[],msgs={},reads={};
let avatars={},avOk=false; // fotos de perfil: uid → {url, at}
let tasks=[],taskPeople=[]; // tareas que veo y quién ya las hizo // chat: chats que veo, integrantes de grupos/privados, mensajes por chat, hasta dónde leí
const isAdmin=()=>profile&&profile.role==='admin',isLeader=()=>profile&&(profile.role==='leader'||profile.role==='admin');
const isDirector=()=>!!profile&&profile.role==='director',isMgmt=()=>isLeader()||isDirector(); // director: solo ve Gerencia (los de arriba)
const canEdit=f=>f&&(f.uid===me||isLeader());
// Vitalis: el compañero ficticio que felicita las ventas en el chat. No es de la mesa (no va en `members`).
let botU=null,pisoPpl=null; // pisoPpl: quién es quién en todo el piso (mesas.js): {at, p:{id:{name,team_id,role,bot}}, t:{id:{name,slug}}}
const isBot=uid=>(!!botU&&uid===botU.id)||!!(pisoPpl&&pisoPpl.p[uid]&&pisoPpl.p[uid].bot); // también el Vitalis de otra mesa (en todo el piso)
function setMembers(list){botU=list.find(m=>m.bot)||null;members=list.filter(m=>!m.bot)}
let mesaCh=null,crmPingAt=0,crmPingT=null;function mesaPing(ev){try{if(mesaCh)mesaCh.send({type:'broadcast',event:ev,payload:{}})}catch(e){}}
const memberName=uid=>{if(botU&&uid===botU.id)return botU.name;const m=members.find(x=>x.id===uid)||oldPeople.find(x=>x.id===uid)||(pisoPpl&&pisoPpl.p[uid]);return m?m.name:'—'}; // lo último: alguien de otra mesa, en todo el piso
let oldPeople=[],oldTeams=[]; // el chat viejo de quien se cambió de mesa (chat_archive): la gente de esos chats y de qué mesa eran
const S2F=r=>({_id:r.id,uid:r.user_id,n:r.n,date:r.date,time:r.time||'',id:r.client_id,country:r.country||'',name:'',aff:r.aff||'',camp:r.camp??'',
  amount:+r.amount,tx:r.tx||undefined,reg:r.reg||r.date,brand:r.brand||''});
/* ---------- el piso: depósitos de las otras mesas (el dueño, 30/11/2026) ----------
   La estación ve los depósitos de todo el piso; los de un Sales Rep que no es de la mesa van a floor_sales (compartida), no a la mesa.
   Sirven para la campaña caliente del día aunque no vendamos nosotros y para la tarjeta "todo el piso" de Campañas. */
let floor=[];
const F2L=r=>({_id:r.id,date:r.date,time:r.time||'',id:r.client_id,country:r.country||'',aff:r.aff||'',camp:r.camp??'',amount:r.amount==null?null:+r.amount,reg:r.reg||r.date,brand:r.brand||'',rep:r.rep||'',desk:r.desk||'',piso:true});
function floorFetch(){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return Q(sb.from('floor_sales').select('*').gte('date',ymd(d)).order('date').order('id').limit(5000)).catch(()=>null)}
function floorApply(rows){if(Array.isArray(rows))floor=rows.map(F2L)}
// las ventas llegan en vivo; si una se perdió (la pestaña dormida, el canal caído justo cuando la estación la cargó), ponerse al día entero las
// vuelve a pedir desde el 1º del mes anterior (3/12/2026: la venta de Sofía entró a las 9:13 y no todas las pestañas la vieron)
function salesFetch(){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);const from=ymd(d);
  return Q(sb.from('sales').select('*').gte('date',from).order('date').order('id').limit(5000)).then(rows=>{
    if(!Array.isArray(rows))return false;
    const F=rows.map(S2F),sig=L=>L.map(f=>[f._id,f.uid,f.date,f.time,f.id,f.amount,f.aff,f.camp,f.country].join('|')).sort().join('\n');
    const before=team.filter(f=>f.date>=from);if(sig(before)===sig(F))return false;
    team=team.filter(f=>f.date<from).concat(F);mine();return true}).catch(()=>false)}
const F2S=f=>({n:f.n??null,date:f.date,time:f.time||null,client_id:String(f.id),country:f.country||null,name:null,aff:f.aff||null,camp:f.camp??null,
  amount:+f.amount,tx:f.tx||null,reg:f.reg||null,brand:f.brand||DEF_BRAND,...(f.uid?{user_id:f.uid}:{})}); // el team leader carga a nombre de otro
const A2P=r=>({_id:r.id,n:r.n,id:r.client_id,kw:r.kw||'',due:r.due,notified:!!r.notified,done:!!r.done,doneAt:r.done_at||null});
const P2A=p=>({n:p.n??null,client_id:String(p.id),kw:p.kw||'',due:p.due,notified:!!p.notified,done:!!p.done,done_at:p.doneAt||null});
const N2S=r=>({_id:r.id,uid:r.user_id,shortcut:r.shortcut,title:r.title||'',body:r.body||'',shared:!!r.shared,global:!!r.global,updated:r.updated_at});
const L2C=r=>({_id:r.id,uid:r.user_id,id:r.client_id,name:'',country:r.country||'',date:r.date,source:r.source});
const G2P=r=>({_id:r.id,from:r.from_id,to:r.to_id||null,kind:r.kind,body:r.body||'',reply:r.reply||null,by:r.reply_by||null,at:r.created_at,rat:r.replied_at||null});
const M2X=r=>({_id:r.id,chat:r.chat_id,uid:r.user_id,body:r.body||'',reply:r.reply_to||null,aviso:!!r.aviso,at:r.created_at,t:+new Date(r.created_at),edited:r.edited_at||null});
const quiet=(m=profile)=>!!(m&&m.quiet_until&&new Date(m.quiet_until)>new Date()); // avisos sociales silenciados
function mine(){ftds=team.filter(f=>f.uid===me)}
function errMsg(e){
  const m=String(e&&(e.message||e.error_description||e.msg)||e||'');
  const k=m.match(/^[A-Z_]+:\s*(.+)$/);if(k)return k[1];
  if(e&&e.code==='23505')return 'ya existe (misma transacción en la misma marca)';
  if(/pings_kind_check/.test(m))return 'los toques se activan en un rato';
  if(/task_create|relation "public.tasks"/.test(m))return 'las tareas se activan en un rato';
  if(e&&e.code==='42501'||/row-level security|permission denied/i.test(m))return 'no tenés permiso para eso';
  if(/Failed to fetch|NetworkError|fetch failed/i.test(m))return 'sin conexión';
  if(/Could not find the function|PGRST202|Solo el administrador puede sumar/i.test(m))return 'se activa en un rato (falta actualizar la base)';
  if(/abort|timed? ?out/i.test(m))return 'la base tardó demasiado: probá de nuevo en un rato'; // "AbortError: signal is aborted without reason" (el límite de 30 s de fetchT)
  if(/JWT|session|refresh token/i.test(m))return 'tu sesión venció: volvé a entrar';
  return m||'error desconocido';
}
function dbErr(e){toast('No se pudo guardar: '+esc(errMsg(e)),'err');refresh()}
// Freno a la API: si la base empieza a dar errores de sobrecarga (5xx, timeout, sin red), el sondeo se espacia solo
// (cada vez más, con un toque al azar para que los 13 no caigan juntos) y vuelve a la normalidad apenas responde bien.
// Un rechazo normal (RLS, duplicado, lógica) NO cuenta como caída: eso no frena nada.
let apiFail=0,apiCoolUntil=0;
function apiDown(e){
  const code=String(e&&e.code||'');if(/^(PGRST|22|23|42|P0|40001)/.test(code))return false; // rechazos normales
  const st=+(e&&(e.status||e.statusCode))||0;if(st>=400&&st<500)return false;
  const s=String(e&&(e.message||e)||'').toLowerCase();
  return st>=500||/failed to fetch|network|load failed|timeout|timed out|fetch failed|gateway|unavailable|aborted|too many|rate ?limit|50[0234]/.test(s);
}
function apiBad(){apiFail=Math.min(apiFail+1,8);const base=Math.min(90e3,1500*2**apiFail);apiCoolUntil=Date.now()+Math.round(base*(0.7+Math.random()*0.6))}
const apiCooling=()=>Date.now()<apiCoolUntil;
// Si el token venció justo antes de que el cliente lo renueve (pasa con la pestaña en segundo plano: el 401 de "no tenés permiso"), se renueva y se repite una vez
const jwtOld=e=>!!e&&(e.code==='PGRST301'||e.code==='PGRST303'||e.status===401||/jwt expired|JWT expired|invalid jwt|session_not_found/i.test(String(e.message||'')));
// Con la pestaña escondida mucho rato Chrome congela los relojes y el token vence sin renovarse (se veía como "no tenés permiso" al escribir en el chat o agendar):
// cada vez que la extensión despierta la pestaña, y al volver a verla, se revisa la sesión (getSession renueva sola si venció)
let sessChk=0;
async function sessionFresh(){if(!sb||!me||Date.now()-sessChk<20000)return;sessChk=Date.now();try{const {data}=await sb.auth.getSession();if(data&&data.session&&data.session.expires_at*1000-Date.now()<120000)await sb.auth.refreshSession()}catch(e){}}
let jwtRefreshing=null;
async function Q(p){try{let r=await p;if(r.error&&(r.status===401||jwtOld(r.error))&&sb){try{await(jwtRefreshing||(jwtRefreshing=sb.auth.refreshSession().finally(()=>{jwtRefreshing=null})))}catch(e){}r=await p}if(r.error)throw r.error;apiFail=0;apiCoolUntil=0;return r.data}catch(e){if(apiDown(e))apiBad();throw e}}
async function QO(p){try{return await Q(p)}catch(e){return []}} // opcional: si la tabla todavía no está en la base, sigo sin eso
async function QN(p){try{return await Q(p)}catch(e){return null}} // opcional, pero distingo "no está" (null) de "vacío"
/* ---------- errores del navegador (auditoría 14/12/2026, IT) ----------
   Lo que se rompe en esta página (window.onerror y las promesas sin catch) se guarda en client_errors: quién, la versión (BUILD), el mensaje,
   el principio del stack y la URL; sin datos de clientes. Como mucho 20 por día por persona (`errq` en localStorage, compartido entre pestañas)
   y el mismo mensaje una sola vez por sesión. La falta de red o un timeout no es un error de la app (`apiDown`) y no se manda. Si la tabla no
   está (migración atrasada), no se vuelve a intentar (`errOk===false`, como `dedOk`). Lo ve el team leader/admin en Gerencia (`errsCard`). */
let errOk=null;const errSeen=new Set(),errPend=[]; // errPend: los de antes de entrar (el arranque, la pantalla de PIN), se mandan al estar listo (hasta 5)
const ERR_MAX=20,ERR_SKIP=/ResizeObserver loop|^Script error\.?$|Failed to fetch|NetworkError|Load failed|fetch failed|sin conexión|^SLOW|AbortError|JWT|jwt expired|session_not_found|refresh token|QuotaExceeded/i;
function errReport(kind,msg,stack,src){
  try{
    if(errOk===false)return;
    msg=String(msg==null?'':msg).slice(0,500);if(!msg||msg==='[object Object]'||ERR_SKIP.test(msg))return;
    const k=kind+'|'+msg.slice(0,120);if(errSeen.has(k))return;errSeen.add(k);
    if(!sb||!me||!profile){if(errPend.length<5)errPend.push([kind,msg,stack,src]);return}
    const d=todayS(),q=local.get('errq',null)||{},n=q.d===d?+q.n||0:0;if(n>=ERR_MAX)return;local.set('errq',{d,n:n+1});
    const row={build:BUILD.startsWith('__')?'v'+VERSION:BUILD,msg:(kind==='promesa'?'(promesa) ':'')+msg,stack:String(stack||'').slice(0,1500)||null,url:String(src||location.href).slice(0,300)};
    sb.from('client_errors').insert(row).then(r=>{if(!r.error)errOk=true;else if(r.error.code==='42P01'||r.error.code==='PGRST205'||/does not exist|could not find the table/i.test(String(r.error.message||'')))errOk=false},()=>{});
  }catch(e){}
}
function errFlush(){const L=errPend.splice(0);for(const a of L){errSeen.delete(a[0]+'|'+a[1].slice(0,120));errReport(...a)}} // al entrar (views.js, ready=true)
addEventListener('error',e=>{const x=e.error;errReport('error',e.message||(x&&x.message),x&&x.stack,e.filename)});
addEventListener('unhandledrejection',e=>{const x=e.reason;if(x&&apiDown(x))return;errReport('promesa',x&&typeof x==='object'?(x.message||x.msg||x.code||'[objeto]'):x,x&&x.stack,'')}); // de un objeto, solo el mensaje o el código: nunca una fila de datos

/* ---------- lo último que cargué, guardado en esta computadora (IndexedDB) ----------
   Al abrir Vitalis con la sesión abierta se dibuja al instante con eso y en paralelo se pide lo nuevo.
   Uno por persona; se borra al salir. */
const SNAP_V=3;
const snapDb=(()=>{let p=null;return()=>p||(p=new Promise((ok,no)=>{try{const r=indexedDB.open('vitalis',2);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains('snap'))db.createObjectStore('snap');if(!db.objectStoreNames.contains('img'))db.createObjectStore('img')};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}catch(e){no(e)}}))})();
async function snapOp(mode,fn){try{const db=await snapDb();return await new Promise((ok,no)=>{const t=db.transaction('snap',mode),q=fn(t.objectStore('snap'));t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})}catch(e){return null}}
const snapGet=k=>snapOp('readonly',s=>s.get(k));
const snapPut=(k,v)=>snapOp('readwrite',s=>s.put(v,k));
const snapClear=()=>Promise.all([snapOp('readwrite',s=>s.clear()),imgOp('readwrite',s=>s.clear())]); // al salir, también las imágenes del chat guardadas
// caché de imágenes del chat: son inmutables (una foto nueva es un id nuevo), así que una vez bajadas no se vuelven a pedir
async function imgOp(mode,fn){try{const db=await snapDb();if(!db.objectStoreNames.contains('img'))return null;return await new Promise((ok,no)=>{const t=db.transaction('img',mode),q=fn(t.objectStore('img'));t.oncomplete=()=>ok(q&&q.result);t.onerror=t.onabort=()=>no(t.error)})}catch(e){return null}}
const imgCacheGet=id=>imgOp('readonly',s=>s.get(id));
const imgCachePut=(id,rec)=>imgOp('readwrite',s=>s.put(rec,id));
let imgTrimDone=false; // cada tanto deja las más nuevas y borra el resto para no crecer sin fin; y las de más de 60 días (la base las borra a esa edad, retención 14/12/2026)
const IMG_CACHE_MS=60*864e5;
async function imgCacheTrim(max=400){
  if(imgTrimDone)return;imgTrimDone=true;
  try{const db=await snapDb();if(!db.objectStoreNames.contains('img'))return;
    const all=await new Promise((ok,no)=>{const s=db.transaction('img','readonly').objectStore('img'),out=[],c=s.openCursor();c.onsuccess=()=>{const cur=c.result;if(cur){out.push({k:cur.key,at:(cur.value&&cur.value.at)||0});cur.continue()}else ok(out)};c.onerror=()=>no(c.error)});
    const old=Date.now()-IMG_CACHE_MS;all.sort((a,b)=>b.at-a.at);const drop=all.filter((x,i)=>i>=max||x.at<old).map(x=>x.k);if(!drop.length)return;
    await imgOp('readwrite',s=>{for(const k of drop)s.delete(k)});
  }catch(e){}
}
function snapCrm(rows,rot){if(me)snapPut('crm:'+me,{v:SNAP_V,at:Date.now(),rows,rot})}
async function W(fn){try{await fn();return true}catch(e){dbErr(e);return false}}
// todas las filas, de a 1000: las páginas que espero las pido juntas (no una detrás de otra); orden estable con el id
async function fetchAll(table,cols='*',order='created_at',guess=0){
  const page=i=>Q(sb.from(table).select(cols).order(order,{ascending:true}).order('id',{ascending:true}).range(i*1000,i*1000+999));
  const n=Math.max(1,Math.ceil((guess+200)/1000));
  const pages=await Promise.all(Array.from({length:n},(_,i)=>page(i)));
  for(let i=n;pages[pages.length-1].length===1000;i++)pages.push(await page(i));
  return pages.flat();
}
const B={ // todas las escrituras pasan por acá
  async addFtd(r){
    try{const row=await Q(sb.from('sales').insert(F2S(r)).select().single());const f=S2F(row);team=team.filter(x=>x._id!==f._id);team.push(f);mine();Object.assign(r,f);refresh();return true}
    catch(e){dbErr(e);return false}
  },
  async updFtd(f,fields){
    const nf_={...f,...fields};for(const k of Object.keys(nf_))if(nf_[k]===undefined)delete nf_[k];
    try{const row=await Q(sb.from('sales').update(F2S(nf_)).eq('id',f._id).select().single());const g=S2F(row);
      const i=team.findIndex(x=>x._id===f._id);if(i>=0)team[i]=g;for(const k of Object.keys(f))delete f[k];Object.assign(f,g);mine();refresh();return true}
    catch(e){dbErr(e);return false}
  },
  async delFtd(f){
    try{await Q(sb.from('sales').delete().eq('id',f._id));team=team.filter(x=>x._id!==f._id);mine();refresh();return true}
    catch(e){dbErr(e);return false}
  },
  async addMany(list,onProg){ // de a 100; si alguna ya existía, sigue con las demás
    let done=0,dup=0;
    for(let i=0;i<list.length;i+=100){
      const chunk=list.slice(i,i+100);
      let rows=null;
      try{rows=await Q(sb.from('sales').insert(chunk.map(F2S)).select())}
      catch(e){
        if(e.code!=='23505'){dbErr(e);return false}
        rows=[];for(const r of chunk){try{rows.push(await Q(sb.from('sales').insert(F2S(r)).select().single()))}catch(e2){if(e2.code==='23505'){dup++;continue}dbErr(e2);return false}}
      }
      for(const row of rows){const f=S2F(row);team=team.filter(x=>x._id!==f._id);team.push(f)}
      done+=chunk.length;onProg&&onProg(done,list.length);
    }
    mine();refresh();return dup?{dup}:true;
  },
  async addPend(p){
    try{const row=await Q(sb.from('agenda').insert(P2A(p)).select().single());Object.assign(p,A2P(row));pend=pend.filter(x=>x._id!==p._id);pend.push(p);refresh();return true}
    catch(e){dbErr(e);return false}
  },
  async updPend(p,fields){
    Object.assign(p,fields);
    try{await Q(sb.from('agenda').update(P2A(p)).eq('id',p._id));refresh();return true}catch(e){dbErr(e);return false}
  },
  async delPend(p){
    pend=pend.filter(x=>x!==p);
    try{await Q(sb.from('agenda').delete().eq('id',p._id));refresh();return true}catch(e){dbErr(e);return false}
  },
  async setAjuste(ym,n){
    const prev=ajustes[ym];if(n)ajustes[ym]=n;else delete ajustes[ym];
    try{if(n)await Q(sb.from('adjustments').upsert({user_id:me,ym,n}));else await Q(sb.from('adjustments').delete().eq('user_id',me).eq('ym',ym));refresh();return true}
    catch(e){if(prev)ajustes[ym]=prev;else delete ajustes[ym];dbErr(e);return false}
  },
  async saveTurno(t){
    turnos[t.date]=t;
    try{await Q(sb.from('shifts').upsert({user_id:me,date:t.date,data:JSON.parse(JSON.stringify(t))}));refresh();return true}catch(e){dbErr(e);return false}
  },
  async delTurno(date){
    delete turnos[date];
    try{await Q(sb.from('shifts').delete().eq('user_id',me).eq('date',date));refresh();return true}catch(e){dbErr(e);return false}
  },
  async saveCfg(){
    try{await Q(sb.from('settings').upsert({user_id:me,cfg:JSON.parse(JSON.stringify(cfg))}));refresh();return true}catch(e){dbErr(e);return false}
  },
  async saveSnip(sn,fields){ // nuevo (sin _id) o edición
    const row={shortcut:fields.shortcut,title:fields.title||null,body:fields.body,shared:!!fields.shared||!!fields.global};
    if(fields.global||(sn&&sn.global))row.global=!!fields.global; // solo si hace falta (así anda aunque la base no tenga la columna)
    try{
      const r=sn&&sn._id?await Q(sb.from('snippets').update(row).eq('id',sn._id).select().single()):await Q(sb.from('snippets').insert(row).select().single());
      const s=N2S(r);snippets=snippets.filter(x=>x._id!==s._id);snippets.push(s);refresh();return s;
    }catch(e){if(e.code==='23505'){toast(`Ya tenés un snippet /${esc(fields.shortcut)}.`,'err');return false}dbErr(e);return false}
  },
  async delSnip(sn){
    try{await Q(sb.from('snippets').delete().eq('id',sn._id));snippets=snippets.filter(x=>x._id!==sn._id);refresh();return true}catch(e){dbErr(e);return false}
  },
  async addLeads(rows,source='crm'){ // clientes new; los que ya estaban en la mesa se ignoran
    const te=todayS(),body=rows.map(r=>({client_id:String(r.id).slice(0,60),name:null,country:r.country?String(r.country).slice(0,60):null,date:r.date||te,source}));
    try{const out=await Q(sb.from('leads').upsert(body,{onConflict:'team_id,client_id',ignoreDuplicates:true}).select());
      for(const r of out){const l=L2C(r);leads=leads.filter(x=>x._id!==l._id);leads.push(l)}refresh();return out.length}
    catch(e){dbErr(e);return false}
  },
  async ping(kind,to,body){ // social: pedir un mate, salir a los 10 / a la media, mensaje
    try{const row=await Q(sb.from('pings').insert({kind,to_id:to||null,body:body||null}).select().single());const g=G2P(row);pings=pings.filter(x=>x._id!==g._id);pings.unshift(g);refresh();if(kind==='mate')mateWait(g);return g}
    catch(e){if(kind==='ayuda'&&/pings_kind_check|check constraint/i.test(String(e&&(e.message||e.details)||''))){toast('Pedir ayuda se activa en un rato: falta actualizar la base. Mientras, avisale al team leader por el chat.','warn');return null}
      toast(esc(errMsg(e)),String(e.message||'').startsWith('COOLDOWN')?'warn':'err');return null}
  },
  async replyPing(id,r){
    try{const res=await Q(sb.rpc('reply_ping',{pid:id,r}));const p=pings.find(x=>x._id===id);
      if(res&&res.skip){soNoAdd(id);closeToast('so'+id);extSocialClose(id);refresh();return true} // "ahora no" a un mate: solo se te va el aviso
      if(res&&res.ok){if(p){p.reply=r;p.by=me;p.rat=new Date().toISOString()}refresh();return true}
      if(res&&res.taken){if(p){p.reply=res.reply;p.by=res.by}toast(`Ya contestó ${esc(memberName(res.by).split(/\s+/)[0])}.`,'warn');refresh()}return false}
    catch(e){toast(esc(errMsg(e)),'err');return false}
  },
  async delPing(id){try{await Q(sb.from('pings').delete().eq('id',id));pings=pings.filter(x=>x._id!==id);refresh();return true}catch(e){dbErr(e);return false}},
  async setQuiet(until){
    try{const row=await Q(sb.from('profiles').update({quiet_until:until}).eq('id',me).select().single());profile=row;const i=members.findIndex(x=>x.id===me);if(i>=0)members[i]=row;refresh();return true}catch(e){dbErr(e);return false}
  },
  async delLead(l){
    try{await Q(sb.from('leads').delete().eq('id',l._id));leads=leads.filter(x=>x._id!==l._id);refresh();return true}catch(e){dbErr(e);return false}
  },
  async saveName(name){
    try{await Q(sb.from('profiles').update({name}).eq('id',me));profile.name=name;const m=members.find(x=>x.id===me);if(m)m.name=name;refresh();return true}catch(e){dbErr(e);return false}
  },
  async setMember(id,fields){
    try{const row=await Q(sb.from('profiles').update(fields).eq('id',id).select().single());const i=members.findIndex(x=>x.id===id);if(i>=0)members[i]=row;refresh();return true}catch(e){dbErr(e);return false}
  },
  async rpc(fn,args){ // funciones de la base (PIN, gente de la mesa)
    try{return await Q(sb.rpc(fn,args))}catch(e){toast(esc(errMsg(e)),'err');return null}
  },
};
// el arranque: todo en paralelo (las reglas de la base ya filtran por mesa), y se guarda para la próxima vez
async function bootFetch(hint={}){
  const lead=!!hint.lead,ago=ms=>new Date(Date.now()-ms).toISOString();
  const [prof,tm,mem,sales,ag,adj,sh,st,sn,ld,pg,ch,cm,rd,ms,tk,tp,mesa,av,rx,bkx,fic,cl,fl,ded]=await Promise.all([
    Q(sb.from('profiles').select('*').eq('id',me)),
    Q(sb.from('teams').select('*').limit(20)), // los globales ven todas: se queda con la suya en bootApply
    Q(sb.from('profiles').select('*').order('name')),
    fetchAll('sales','*','date',hint.nSales||0),
    Q(sb.from('agenda').select('*').eq('user_id',me)),
    Q(sb.from('adjustments').select('*').eq('user_id',me)),
    Q(sb.from('shifts').select('*').eq('user_id',me)),
    Q(sb.from('settings').select('*').eq('user_id',me)),
    Q(sb.from('snippets').select('*').order('shortcut')),
    fetchAll('leads','*','date',hint.nLeads||0),
    Q(sb.from('pings').select('*').gte('created_at',ago(36e5*24)).order('created_at',{ascending:false}).limit(300)),
    QO(sb.from('chats').select('*')),
    QO(sb.from('chat_members').select('*')),
    QO(sb.from('chat_reads').select('*').eq('user_id',me)),
    QO(sb.from('messages').select('*').gte('created_at',ago(7*864e5)).order('created_at',{ascending:false}).limit(1500)),
    QO(sb.from('tasks').select('*').gte('created_at',ago(60*864e5)).order('created_at',{ascending:false}).limit(300)),
    QO(sb.from('task_people').select('*').limit(5000)),
    mesaFetch(lead).catch(()=>null),
    avFetch(),
    reactFetch(),
    bkFetch().catch(()=>null),
    ficFetch(),
    callsFetch(),
    floorFetch(),
    dedFetch(), // los descuentos de la jornada (jornada.js)
  ]);
  const raw={prof:prof[0]||null,tm:(prof[0]&&tm.find(t=>t.id===prof[0].team_id))||tm[0]||null,mem,sales,ag,adj,sh,st,sn,ld,pg,ch,cm,rd,ms,tk,tp,mesa,av,rx,bkx,fic,cl,fl,ded};
  if(raw.prof&&['admin','leader','director'].includes(raw.prof.role)!==lead)raw.mesa=await mesaFetch(!lead).catch(()=>null); // adiviné mal el rol
  return raw;
}
function bootApply(R,quiet){
  if(!R.prof)throw new Error('NO_PROFILE');
  profile=R.prof;
  if(!profile.active)throw new Error('INACTIVE');
  teamInfo=R.tm;setMembers(R.mem.filter(m=>m.team_id===profile.team_id));
  chatsLoaded(R.ch,R.cm,R.rd,R.ms);tasksLoaded(R.tk,R.tp);
  snippets=R.sn.map(N2S);leads=R.ld.map(L2C);pings=R.pg.map(G2P);
  team=R.sales.map(S2F);mine();
  pend=R.ag.map(A2P);
  ajustes=Object.fromEntries(R.adj.map(r=>[r.ym,+r.n||0]));
  turnos=Object.fromEntries(R.sh.map(r=>{const t={...r.data};t.date=t.date||r.date;t.breaks=t.breaks||[];return [r.date,t]}));
  cfg={...DEF,...((R.st[0]&&R.st[0].cfg)||{})};
  if(R.mesa)mesaApply(R.mesa);else mesaOk=false;
  avApply(R.av);reactApply(R.rx);bkApply(R.bkx,quiet);ficUnk=R.fic===undefined;if(!ficUnk)ficOk=R.fic;callsApply(R.cl);floorApply(R.fl);dedApply(R.ded);
}
async function loadAll(first){
  const snap=me?await snapGet('boot:'+me):null,h=snap&&snap.raw?{lead:snap.raw.prof&&['admin','leader','director'].includes(snap.raw.prof.role),nSales:snap.raw.sales.length,nLeads:snap.raw.ld.length}:{lead:!!(authPerson&&['admin','leader','director'].includes(authPerson.role))};
  const R=await bootFetch(h);
  bootApply(R,!!first);liveData=true;
  if(!(profile.login&&!profile.pin_set))snapPut('boot:'+me,{v:SNAP_V,at:Date.now(),ver:VERSION,raw:R});
}
// tiempo real: si el canal se cae, me pongo al día enseguida y sondeo cada 5 s hasta que vuelva
let rtOk=false,rtGen=0,rtWd=null,rtEver=false,lastCatch=0,catching=null,rtFails=0,rtCatchAt=0,rtWdGen=0;
let floorAt=0,salesAt=0;
let liveData=false; // ya llegó lo de la base (no solo lo guardado en la compu): recién ahí se corrige el turno solo (autoEntrada, autoVuelta)
async function catchUp(force){
  if(!ready||!sb)return;
  if(catching){if(force)catchAgain=true;return catching} // uno forzado mientras otro corre: se repite al terminar (si no, lo nuevo se perdía)
  if(!force&&(Date.now()-lastCatch<4e3||apiCooling()))return; // la API está mal: espero a que afloje el freno
  lastCatch=Date.now();tcAuto();
  // liviano (1/12/2026): con el tiempo real andando, lo que ya llega en vivo (tareas, snippets, la mesa, fotos, banking, reacciones, todas las
  // llamadas del día) se vuelve a pedir entero solo cada 30 min; en cada vuelta, lo que no llega en vivo (pings recientes, chat nuevo, CRM,
  // piso) y los cambios de status de hoy desde el último. Forzado (al volver, al despertar, sin canal): todo.
  const full=!!force||Date.now()-slowAt>(rtOk?30*6e4:6e4)||callsDay!==todayS();if(full)slowAt=Date.now(); // sin tiempo real, la completa como mucho cada minuto (8/12/2026)
  // 12/12/2026 (la cuota de salida de Supabase): el piso y las ventas de dos meses no se bajan en cada vuelta. Las ventas llegan en vivo; enteras,
  // como mucho cada 10 min. El piso, cada 10 min. Sin tiempo real, como antes (en cada vuelta completa).
  const jobs=[socialPoll(),chatPoll(full),crmLoad()];
  if((full&&!rtOk)||Date.now()-floorAt>9*6e4){floorAt=Date.now();jobs.push(floorFetch().then(x=>{if(x&&x.length!==floor.length){floorApply(x);refresh()}}))}
  if(full&&(!rtOk||Date.now()-salesAt>9*6e4)){salesAt=Date.now();jobs.push(salesFetch().then(ch=>{if(ch)refresh()}))}
  if(full)jobs.push(taskPoll(),snipPoll(),mesaPoll(),avPoll(),bkLoad(),kbLoad().then(kbNewbieCheck),campReqPoll(),callsCatch().then(ch=>{if(ch)refresh()}),...(dedOk===false?[]:[dedFetch().then(x=>{if(x!==undefined){dedApply(x);if(x)refresh()}})]),...(aiDue()?[aiLoad()]:[]),...(ficUnk||reactUnk?[reprobe()]:[]));
  else jobs.push(stLogDelta());
  catching=Promise.all(jobs).catch(()=>{}).finally(()=>{catching=null;if(catchAgain){catchAgain=false;setTimeout(()=>catchUp(true),0)}});
  return catching;
}
let slowAt=0,catchAgain=false;
// con el tiempo real andando todo llega solo: ponerse al día es solo una red de seguridad (cada 5 min, o al volver después de un rato).
// Sin tiempo real: cada 5 s con la pestaña a la vista, cada minuto escondida. Los clientes del CRM no van en tiempo real: cada 45 s a la vista.
let hidAt=0;
const needCatch=()=>!rtOk?Date.now()-lastCatch>(document.hidden?60e3:10e3):Date.now()-lastCatch>10*6e4; // con el canal andando, la red de seguridad cada 10 min
// Modo quieto (el dueño, 1/12/2026: "que funcione mientras alguien haya realizado un llamado o estado en Talking recientemente").
// Si nadie de la mesa llamó ni pasó un cliente a Talking en 30 min (QUIET_MS) y nadie tocó este Vitalis, deja de consultar la base:
// ponerse al día, los clientes del CRM, los news, lo que se redibuja solo. El tiempo real y la sesión siguen andando: una llamada (llega en
// vivo), un Talking o un new (el aviso de la mesa), una venta, un mensaje o tocarlo lo despiertan, y al despertar se pone al día.
const QUIET_MS=30*6e4;let actAt=Date.now(),quietWas=false,lookAt=0;
const touch=()=>{actAt=Date.now()};
// quieto: lo que se pondría al día queda para cuando despierte (7/12/2026: el domingo, sin nadie trabajando, hubo ~60.000 pedidos:
// el canal que se reconecta, la pestaña que se ve y se tapa sola en Windows, la mini ficha y el Manager seguían pidiendo)
const catchOrWait=()=>{if(!quieto())return catchUp(true);quietWas=true;if(Date.now()-lookAt>QUIET_MS){lookAt=Date.now();catchUp(true)}}; // quieta: como mucho una vez cada 30 min (con el canal caído no llega lo que la despierta)
function lastWork(){ // la última llamada o el último paso a Talking de la mesa
  let t=0;for(const c of calls)if(c.at>t)t=c.at;
  for(const l of stLog)if(l.at>t&&/talk|habland/.test(l.st))t=l.at;
  for(const r of crm.rows.values())if(r.since&&isTalking(r)){const x=+new Date(r.since);if(x>t)t=x}
  return t;
}
const quieto=()=>!!ready&&Date.now()-Math.max(actAt,lastWork())>QUIET_MS;
setInterval(()=>{
  if(!ready||apiCooling())return;
  if(quieto()){quietWas=true;document.body.classList.add('quieto');return}
  if(quietWas){quietWas=false;document.body.classList.remove('quieto');catchUp(true);if(wantAll)setTimeout(()=>{if(wantAll&&!quieto())backCatch(0)},Math.random()*5*6e4);return} // se despertó: me pongo al día; si estuvo más de una hora sin verse, todo de nuevo un rato después (al azar: a la mañana despiertan todas juntas)
  if(needCatch())catchUp();else if(!document.hidden&&Date.now()-crm.at>45e3)crmLoad();else newPoll();
},5e3); // newPoll: los new de la estación, liviano
for(const ev of ['pointerdown','keydown','wheel','touchstart'])addEventListener(ev,touch,{capture:true,passive:true});
addEventListener('online',()=>{if(ready)catchOrWait()});
addEventListener('focus',()=>{touch();if(ready&&needCatch())catchUp()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){hidAt=Date.now();return}sessionFresh();if(!ready)return;
  const away=hidAt?Date.now()-hidAt:0;
  if(quieto()){if(away>BACK_ALL)wantAll=true;if(Date.now()-lookAt>QUIET_MS){lookAt=Date.now();catchUp(true)}return} // volver a ver la pestaña no es trabajar (Windows la tapa y destapa solo): quieta, como mucho una mirada cada 30 min; un clic o una tecla la despiertan
  backCatch(away)});
// Volver a ver la pestaña (18/12/2026, la base al límite: Supabase avisó que se gastaba el disco). Los agentes van y vienen del CRM todo el día y
// cada vuelta pedía casi todo: la puesta al día completa si estuvo tapada 2 min (13 a 18 por persona por hora) y, a los 10 min, además la carga
// entera del arranque (3 a 5 por persona por hora, con todas las ventas y los leads). Con el canal andando lo que cambió ya llegó en vivo:
// alcanza la liviana (avisos, chat nuevo, CRM, status); la completa, si estuvo tapada media hora o no hay canal; y todo de nuevo, pasada una
// hora (el almuerzo, la compu suspendida). Nunca las dos juntas.
const BACK_FULL=30*6e4,BACK_ALL=60*6e4;let wantAll=false,allAt=0;
function backCatch(away){
  if((away>BACK_ALL||wantAll)&&Date.now()-allAt>10*6e4){
    wantAll=false;allAt=hidAt=Date.now();
    const m=[lastCatch,slowAt,salesAt,floorAt];lastCatch=slowAt=salesAt=floorAt=Date.now(); // la carga entera ya trae lo de la completa: que el foco o el reloj no lancen otra encima
    return loadAll().then(()=>{refresh();lastCatch=0;catchUp()}) // y la liviana atrás: el CRM y el chat nuevo no van en la carga entera
      .catch(()=>{wantAll=true;[lastCatch,slowAt,salesAt,floorAt]=m}); // falló (el wifi todavía caído): queda anotada y se reintenta en la próxima vuelta, como mucho cada 10 min
  }
  if(!rtOk||away>BACK_FULL)return catchUp(true);
  if(away>2*6e4||needCatch()){
    if(Date.now()-salesAt>9*6e4){salesAt=Date.now();salesFetch().then(ch=>{if(ch)refresh()}).catch(()=>{})} // las ventas no van en la liviana: si el canal perdió una, aparece igual (como mucho cada 9 min)
    return catchUp();
  }
  if(Date.now()-crm.at>45e3)crmLoad();
}
// una sonda del arranque que falló porque la base estaba lenta (no porque falte la tabla) se repite en la puesta al día completa: si no, la
// ficha (mínimo, anuncio, comentarios) y las reacciones quedaban apagadas hasta la próxima carga entera, que ahora es mucho más espaciada
let ficUnk=false,reactUnk=false;
async function reprobe(){
  const f=ficUnk?await ficFetch():undefined,r=reactUnk?await reactFetch():undefined;let ch=false;
  if(f!==undefined){ficUnk=false;if(f!==ficOk){ficOk=f;ch=true}}
  if(r!==undefined){const was=reactOk;reactApply(r);if(reactOk!==was)ch=true}
  if(ch){live();refresh()} // el canal se arma con lo que hay: de nuevo, ahora con esas tablas
}
function live(){ // cambios en vivo: lo que carguen los compañeros o yo desde otro dispositivo
  if(chan)sb.removeChannel(chan);
  // canal de la mesa, solo para avisarse "cambió algo del CRM" (sin datos): así un new cuenta para todos apenas alguien lo ve, sin esperar los 45 s
  try{if(mesaCh)sb.removeChannel(mesaCh);mesaCh=sb.channel('vitalis-mesa-'+profile.team_id,{config:{broadcast:{self:false}}}).on('broadcast',{event:'crm'},()=>{touch();crmPingAt=Date.now();if(!crmPingT)crmPingT=setTimeout(()=>{crmPingT=null;crmDelta()},600)}).on('broadcast',{event:'poll'},()=>{if(cur==='chat'&&chatCur)pollsLoad(chatCur,true)}).subscribe()}catch(e){mesaCh=null}
  const gen=++rtGen;rtOk=false;
  const up=(arr,item,key='_id')=>{const i=arr.findIndex(x=>x[key]===item[key]);if(i>=0)arr[i]=item;else arr.push(item)};
  chan=sb.channel('vitalis-'+me)
    .on('postgres_changes',{event:'*',schema:'public',table:'sales'},p=>{
      if(p.eventType==='DELETE'){team=team.filter(x=>x._id!==(p.old&&p.old.id))}
      else{if(p.new.team_id!==profile.team_id)return;up(team,S2F(p.new));touch()}
      mine();refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'agenda',filter:'user_id=eq.'+me},p=>{
      if(p.eventType==='DELETE')pend=pend.filter(x=>x._id!==(p.old&&p.old.id));else up(pend,A2P(p.new));refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'adjustments',filter:'user_id=eq.'+me},p=>{
      if(p.eventType==='DELETE'){if(p.old&&p.old.ym)delete ajustes[p.old.ym]}else ajustes[p.new.ym]=+p.new.n||0;refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'shifts',filter:'user_id=eq.'+me},p=>{
      if(p.eventType==='DELETE'){if(p.old&&p.old.date)delete turnos[p.old.date]}else{const t={...p.new.data};t.date=t.date||p.new.date;t.breaks=t.breaks||[];turnos[p.new.date]=t}refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'settings',filter:'user_id=eq.'+me},p=>{
      if(p.new&&p.new.cfg){cfg={...DEF,...p.new.cfg};applyTheme();refresh()}
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'leads'},p=>{
      if(p.eventType==='DELETE')leads=leads.filter(x=>x._id!==(p.old&&p.old.id));else if(p.new.team_id===profile.team_id)up(leads,L2C(p.new));refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'snippets'},p=>{
      if(p.eventType==='DELETE')snippets=snippets.filter(x=>x._id!==(p.old&&p.old.id));
      else if(p.new.user_id===me||((p.new.shared||p.new.global)&&p.new.team_id===profile.team_id))up(snippets,N2S(p.new));
      else snippets=snippets.filter(x=>x._id!==p.new.id); // dejó de estar compartido
      refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'pings'},p=>{
      if(p.eventType==='DELETE'){const id=p.old&&p.old.id;pings=pings.filter(x=>x._id!==id);socialGone(id);refresh();return}
      if(p.new.team_id!==profile.team_id)return;
      const g=G2P(p.new),old=pings.find(x=>x._id===g._id),prev=old?{...old}:null;
      if(old)Object.assign(old,g);else pings.unshift(g);
      socialEvent(old||g,p.eventType,prev);refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'profiles'},p=>{
      if(p.eventType==='DELETE')return;
      if(p.new.team_id!==profile.team_id&&p.new.id!==me)return;
      if(p.new.bot){botU=p.new;refresh();return} // Vitalis no va en la lista de la mesa
      up(members,p.new,'id');
      if(p.new.id===me){profile=p.new;if(!p.new.active)return location.reload()}
      refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'messages'},p=>{
      if(p.eventType==='DELETE'){msgGone(p.old&&p.old.id);return}
      if(p.eventType==='INSERT'){const m_=M2X(p.new);msgIn(m_,true);if((chatOf(m_.chat)||{}).kind!=='floor')touch()} // un mensaje despierta (los de todo el piso no: son de todas las mesas, a toda hora)
      if(p.eventType==='UPDATE')msgEdit(M2X(p.new));
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'chats'},p=>{
      if(p.eventType==='DELETE'){chatGone(p.old&&p.old.id);return}
      if(p.new.team_id!==profile.team_id)return;
      up(chats,p.new,'id');refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'chat_members'},p=>{
      if(p.eventType==='DELETE'){const o=p.old||{};chatMem=chatMem.filter(x=>!(x.chat_id===o.chat_id&&x.user_id===o.user_id));if(o.user_id===me)chatGone(o.chat_id);else refresh();return}
      const r=p.new,ex=chatMem.find(x=>x.chat_id===r.chat_id&&x.user_id===r.user_id);if(ex)Object.assign(ex,r);else chatMem.push(r);
      if(p.eventType==='UPDATE'){if(r.user_id===me&&r.cleared_at){clearPurge();if(chatCur===r.chat_id&&!lastMsg(r.chat_id))chatCur=null;chatSig=''}refresh();return} // borré el privado en otra pestaña
      if(r.user_id===me||!chats.some(c=>c.id===r.chat_id))catchUp(true);else refresh(); // me sumaron a un grupo: lo traigo
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'tasks'},p=>{
      if(p.eventType==='DELETE'){taskGone(p.old&&p.old.id);return}
      if(p.new.team_id!==profile.team_id)return;
      const t=T2X(p.new),ex=taskOf(t._id);if(ex)Object.assign(ex,t);else tasks.unshift(t);refresh();
    })
    .on('postgres_changes',{event:'*',schema:'public',table:'task_people'},p=>{taskRow(p.eventType,p.new,p.old||{})});
  if(mesaOk)chan.on('postgres_changes',{event:'*',schema:'public',table:'targets'},p=>mesaLive('targets',p));
  if(utOk)chan.on('postgres_changes',{event:'*',schema:'public',table:'user_targets'},p=>mesaLive('user_targets',p));
  if(avOk)chan.on('postgres_changes',{event:'*',schema:'public',table:'avatars'},avLive);
  if(dedOk===true)chan.on('postgres_changes',{event:'*',schema:'public',table:'jornada_ded'},dedLive); // los descuentos de la jornada: el team leader descuenta una reunión y al agente le llega ya
  if(callsOk)chan.on('postgres_changes',{event:'*',schema:'public',table:'calls'},callLive); // las llamadas de la mesa, en vivo (INSERT y, con la duración del CRM, UPDATE)
  chan.on('postgres_changes',{event:'UPDATE',schema:'public',table:'teams'},p=>{if(p.new&&teamInfo&&p.new.id===teamInfo.id){teamInfo={...teamInfo,...p.new};refresh()}}); // tope de la cola, mínimo de llamadas
  if(ficOk){for(const t of ['client_comments','campaign_info'])chan.on('postgres_changes',{event:'*',schema:'public',table:t},fichaLive);if(bkEd())chan.on('postgres_changes',{event:'INSERT',schema:'public',table:'campaign_requests'},()=>campReqPoll())} // la ficha: comentarios y campañas en vivo
  if(bk.ok)for(const t of ['pay_incidents','processors','methods','banks','cash_orders',...(foldOk()?['pay_folders']:[])])chan.on('postgres_changes',{event:'*',schema:'public',table:t},()=>bkLoad(true)); // Banking: una falla avisa al instante
  if(reactOk)chan.on('postgres_changes',{event:'*',schema:'public',table:'message_reactions'},reactLive); // si la base todavía no tiene la tabla, no la pido (se caería el canal)
  // el team leader ve en vivo la agenda, los turnos y los FTDs sin detalle de todos
  if(isLeader())for(const t of ['agenda','shifts','adjustments'])chan.on('postgres_changes',{event:'*',schema:'public',table:t},p=>mesaLive(t,p));
  chan.subscribe(st=>{
      if(gen!==rtGen)return;
      if(st==='SUBSCRIBED'){clearTimeout(rtWd);rtFails=0;rtWdGen=0;const again=rtEver;rtOk=true;rtEver=true;if(again){salesAt=floorAt=0;callsFullAt=0;catchOrWait()}return} // volvió el canal: lo que pasó en el hueco se pide entero
      // CHANNEL_ERROR, TIMED_OUT, CLOSED: me pongo al día (como mucho una vez por minuto) y, si no vuelve solo, me vuelvo a suscribir cada vez
      // más espaciado (12 s, 24 s, 48 s… hasta 5 min, con un poco de azar). 8/12/2026: con el tiempo real caído, las 13 compus se volvían a
      // suscribir cada 12 s y se ponían al día enteras cada 10 s: la base no daba abasto y Vitalis quedó "sin conexión".
      rtOk=false;if(Date.now()-rtCatchAt>6e4){rtCatchAt=Date.now();catchOrWait()}
      if(gen!==rtWdGen){rtWdGen=gen;clearTimeout(rtWd);const w=Math.min(3e5,12e3*2**Math.min(rtFails++,5))*(.75+Math.random()*.5);rtWd=setTimeout(()=>{if(gen===rtGen&&!rtOk)live()},w)}
    });
}
// cached: ya se dibujó con lo guardado; acá llega lo nuevo y se vuelve a dibujar
async function connect(cached){
  if(cached)live(); // el tiempo real arranca ya: lo que cambie mientras cargo, llega
  for(let i=0;;i++){
    try{await loadAll(true);break}
    catch(e){
      const m=String(e&&e.message||e);
      if(m==='INACTIVE'||m==='NO_PROFILE'){snapClear();if(cached){ready=false;document.body.classList.add('auth')}return authScreen(m==='INACTIVE'?'inactive':'noprofile')}
      if(!cached){if(apiDown(e)&&i<5){await new Promise(r=>setTimeout(r,Math.round(Math.min(15e3,1500*2**i)*(0.7+Math.random()*0.6))));continue}return authScreen('error',errMsg(e))} // la API está sobrecargada: reintento con freno antes de rendirme
      if(i===0)toast('Sin conexión: ves lo último que cargó esta computadora. Sigo intentando.','warn',{key:'boot',sticky:true});
      await new Promise(r=>setTimeout(r,Math.round(Math.min(120e3,5e3*2**i)*(0.7+Math.random()*0.6)))); // con lo guardado a la vista, reintento solo, cada vez más espaciado y con azar (5 s, 10 s, 20 s… hasta 2 min): 8/12/2026, las 13 compus reintentando todo cada pocos segundos no dejaban levantar la base
    }
  }
  closeToast('boot');
  if(profile.login&&!profile.pin_set)return authScreen('newpin'); // primera vez: crear el PIN
  if(cached){applyTheme();navRoles();refresh();crmLoad(true);autoEntrada();return}
  enter();
}
// arranque instantáneo: con lo guardado de esta persona, antes de que conteste la base
async function bootCached(uid){
  const [s,c]=await Promise.all([snapGet('boot:'+uid),snapGet('crm:'+uid)]);
  if(!s||s.v!==SNAP_V||!s.raw||Date.now()-s.at>14*864e5)return false;
  try{me=uid;bootApply(s.raw,true);if(c&&c.v===SNAP_V&&c.rows)crmApply(c.rows,c.rot);crm.at=0}
  catch(e){return false}
  if(profile.login&&!profile.pin_set)return false;
  enter(true);return true;
}
function enter(cached){
  if(!cached)live();
  // al volver a la pestaña después de un rato largo se recarga todo: lo hace backCatch (arriba), una sola vez y pasada una hora
  onReady();
}

/* ---------- conversión: FTDs / clientes new ---------- */
function weekStart(d){const x=parseYMD(d);return addDays(d,-((x.getDay()+6)%7))}
function convPeriod(from,to,uid){ // uid: me | null (toda la mesa) | otro
  if(typeof cohortCovers==='function'&&cohortCovers(from,to)){ // con el registro del CRM: los registrados del período, del primero que los llamó
    const c=cohort(from,to,uid);return {leads:c.n,ftd:c.nw,rate:c.rate,conv:c.nw+c.lt,convRate:c.n?(c.nw+c.lt)/c.n:null};
  }
  const inR=x=>x.date>=from&&x.date<=to,own=x=>uid==null||x.uid===uid,ownL=x=>uid==null||(typeof leadOwner==='function'?leadOwner(x):x.uid)===uid;
  const L=leads.filter(x=>inR(x)&&ownL(x)),F=team.filter(x=>inR(x)&&own(x));
  const sold=new Set(team.filter(own).map(f=>norm(f.id)));
  const conv=L.filter(l=>sold.has(norm(l.id))).length; // de los clientes del período, cuántos ya depositaron
  return {leads:L.length,ftd:F.length,rate:L.length?F.length/L.length:null,conv,convRate:L.length?conv/L.length:null};
}

/* ---------- snippets ---------- */
async function snipPoll(){if(!ready||!sb)return;try{const r=await Q(sb.from('snippets').select('*'));const n=r.map(N2S),sig=a=>a.map(s=>s._id+s.updated).sort().join();if(sig(n)!==sig(snippets)){snippets=n;refresh()}}catch(e){}}
function activeSnips(){
  const own=snippets.filter(s=>s.uid===me),mine_=new Set(own.map(s=>s.shortcut));
  // el tuyo gana; después el global de la mesa; después el compartido más nuevo de un compañero
  const others=snippets.filter(s=>s.uid!==me&&(s.shared||s.global)&&!mine_.has(s.shortcut)).sort((a,b)=>(b.global-a.global)||((a.updated||'')<(b.updated||'')?1:-1));
  const seen=new Set(),out=[...own];for(const s of others)if(!seen.has(s.shortcut)){seen.add(s.shortcut);out.push(s)}
  return out.sort((a,b)=>a.shortcut.localeCompare(b.shortcut));
}
function fillSnip(body){ // variables: {fecha} {hora} {yo} {cursor}
  const d=new Date();
  return body.replace(/\{fecha\}/g,`${z(d.getDate())}/${z(d.getMonth()+1)}/${d.getFullYear()}`).replace(/\{hora\}/g,`${z(d.getHours())}:${z(d.getMinutes())}`)
    .replace(/\{yo\}/g,profile?profile.name:'').replace(/\{cursor\}/g,'');
}

/* ---------- sueldo ---------- */
const tiers=()=>[...cfg.bonos].map(x=>[...x]).sort((a,b)=>a[0]-b[0]);
function porCantidad(n){ // bono no acumulable: vale el escalón más alto alcanzado
  let bono=0,tier=0;for(const [t,b] of tiers())if(n>=t){bono=b;tier=t}
  const next=tiers().find(([t])=>n<t)||null;
  return {n,bono,tier,next,porftd:n*cfg.porftd,usd:n*cfg.porftd+bono};
}
function calc(ym){
  const list=ftds.filter(f=>f.date.slice(0,7)===ym),loaded=list.length,extra=ajustes[ym]||0;
  return {ym,list,loaded,extra,...porCantidad(loaded+extra),monto:list.reduce((a,f)=>a+(+f.amount||0),0)};
}
/* líquido: estimación de la retención mensual, trabajador dependiente, valores BPS 2026 */
const IRPF_ESCALA=[[7,0],[10,.10],[15,.15],[30,.24],[50,.25],[75,.27],[115,.31],[Infinity,.36]];
const FONASA_TASA={nadie:.045,hijos:.06,conyuge:.065,ambos:.08};
function liquido(N){
  const bpc=cfg.bpc||DEF.bpc,fam=FONASA_TASA[cfg.fonasa]?cfg.fonasa:'nadie';
  const rF=N<=2.5*bpc?((fam==='conyuge'||fam==='ambos')?.05:.03):FONASA_TASA[fam];
  const jub=N*.15,fon=N*rF,frl=N*.001,aportes=jub+fon+frl;
  const base=N>10*bpc?N*1.06:N;
  let bruto=0,prev=0;
  for(const [lim,t] of IRPF_ESCALA){const top=lim*bpc;if(base>prev)bruto+=(Math.min(base,top)-prev)*t;prev=top;if(base<=top)break}
  const ded=aportes+(+cfg.hijos||0)*20/12*bpc+(+cfg.fondoSol||0);
  const tasaDed=base<=15*bpc?.14:.08;
  const irpf=Math.max(0,bruto-ded*tasaDed);
  return {N,rF,jub,fon,frl,aportes,base,bruto,ded,tasaDed,irpf,neto:N-aportes-irpf};
}
// horas extras (el dueño, 12/12/2026: "en sueldo, agregá las horas extras", a mano y en el recibo; después: "hacelo según la ley uruguaya").
// Ley 15.996 y decreto 550/989, como lo explica el Ministerio de Trabajo: en un día de descanso o feriado, lo trabajado hasta completar la jornada
// lleva 100% de recargo (el doble) y lo que pasa de la jornada, 150% (2,5 veces); en un día hábil, todo al doble. Las fracciones de menos de
// 30 min cuentan media hora y las mayores, una hora. Se cargan por día: cfg.hsExtraD = [{d:'AAAA-MM-DD',h:horas}].
// La ley no fija cómo sacar la hora común de quien cobra por mes: acá, el fijo ÷ 30 ÷ las horas de la jornada (el criterio de la Suprema Corte
// para el mensual), o la que se ponga en cfg.horaVal (UYU). cfg.hsExtra ({'AAAA-MM': horas}, lo primero que hubo) se sigue contando a 2,5.
const HX_MULT=2.5;
const horaComun=()=>+cfg.horaVal>0?+cfg.horaVal:(+cfg.base||0)/30/(jorMs()/36e5);
const hxRound=h=>{const e=Math.floor(h+1e-9),f=h-e;return f<1e-9?e:f<0.5-1e-9?e+0.5:f<0.5+1e-9?e+0.5:e+1}; // menos de 30 min = media hora; más = una hora
function hxDia(x){ // {d,h} → horas al doble y a 2,5 según la ley
  const h=hxRound(Math.max(0,+x.h||0)),J=jorMs()/36e5,desc=!(cfg.laborables||DEF.laborables).includes(parseYMD(x.d).getDay())||!!feriado(x.d);
  // "Son 2.5x. Acabamos de verificarlo" (el dueño, 12/12/2026, después de pedirlo según la ley): la empresa paga todas las horas del fin de semana
  // o feriado a 2,5 (más que el mínimo legal, que sería el doble hasta completar la jornada). En un día hábil, el doble.
  void J;const h2=desc?0:h,h25=desc?h:0;
  return {d:x.d,h,desc,h2,h25,uyu:Math.round((h2*2+h25*2.5)*horaComun())};
}
// premios, faltas y horas extras del mes: los premios van como las comisiones (en el recibo o aparte); cada falta descuenta del fijo
function extrasMes(ym){
  const pr=(cfg.premios||[]).filter(p=>p.ym===ym);
  const usd=pr.filter(p=>p.cur!=='UYU').reduce((a,p)=>a+(+p.m||0),0),uyu=pr.filter(p=>p.cur==='UYU').reduce((a,p)=>a+(+p.m||0),0);
  const fl=(cfg.faltas||[]).filter(x=>x.d.slice(0,7)===ym),cuentan=fl.filter(x=>cfg.faltaJust!==false||!x.j);
  const porFalta=+cfg.descFalta>0?+cfg.descFalta:Math.round((+cfg.base||0)/30);
  const hxOld=Math.max(0,+((cfg.hsExtra||{})[ym])||0),hxD=(cfg.hsExtraD||[]).filter(x=>x.d.slice(0,7)===ym).sort((a,b)=>a.d<b.d?-1:1).map(hxDia);
  const hx=hxOld+hxD.reduce((a,x)=>a+x.h,0),hxUyu=Math.round(hxOld*horaComun()*HX_MULT)+hxD.reduce((a,x)=>a+x.uyu,0);
  return {pr,usd,uyu,fl,nDesc:cuentan.length,porFalta,desc:Math.min(+cfg.base||0,cuentan.length*porFalta),hx,hxUyu,hxD,hxOld};
}
function sueldoPesos(s){ // null si falta el dólar y hay dólares que van en el recibo
  const tc=+cfg.tc||0,ex=extrasMes(s.ym||ymNow()),fijo=Math.max(0,(+cfg.base||0)-ex.desc);
  if(cfg.comRecibo){const usd=s.usd+ex.usd;if(usd>0&&!(tc>0))return null;const L=liquido(fijo+ex.hxUyu+usd*tc+ex.uyu);return {...L,tc,ex,fijo,usdAparte:0,uyuAparte:0,total:L.neto}}
  const L=liquido(fijo+ex.hxUyu),usdA=s.usd+ex.usd; // las horas extras van siempre en el recibo
  return {...L,tc,ex,fijo,usdAparte:usdA,uyuAparte:ex.uyu,total:usdA>0?(tc>0?L.neto+usdA*tc+ex.uyu:null):L.neto+ex.uyu};
}
/* aguinaldo (Uruguay, lo pidió el dueño el 25/11/2026): la suma de lo nominal del semestre dividido 12, en dos medios:
   junio (diciembre a mayo) y diciembre (junio a noviembre). Entra lo que va en el recibo: el fijo menos las faltas, los premios en pesos
   y, si las comisiones van en el recibo, las comisiones y premios en dólares al dólar de hoy. Lo que se cobra aparte no entra. */
function aguiPeriodo(d=new Date()){
  const m=d.getMonth(),y=d.getFullYear();
  if(m>=5&&m<=10)return {pago:'diciembre',pagoYm:`${y}-12`,meses:[6,7,8,9,10,11].map(k=>`${y}-${z(k)}`)};
  // diciembre: el que se cobra este mes (junio a noviembre) se sigue mostrando todo diciembre (el dueño, 12/12/2026: "seguí mostrando el aguinaldo
  // a cobrar en diciembre": el 1º de diciembre saltaba al de junio, antes de cobrarlo). El de junio (diciembre a mayo) aparece desde enero.
  if(m===11)return {pago:'diciembre',pagoYm:`${y}-12`,meses:[6,7,8,9,10,11].map(k=>`${y}-${z(k)}`)};
  return {pago:'junio',pagoYm:`${y}-06`,meses:[`${y-1}-12`,...[1,2,3,4,5].map(k=>`${y}-${z(k)}`)]};
}
function nominalMes(ym){
  const s=calc(ym),ex=extrasMes(ym),fijo=Math.max(0,(+cfg.base||0)-ex.desc),tc=+cfg.tc||0,usd=cfg.comRecibo?s.usd+ex.usd:0;
  return {ym,fijo,usd,uyu:ex.uyu,n:fijo+ex.hxUyu+ex.uyu+(tc>0?usd*tc:0),sinTc:usd>0&&!(tc>0),ftd:s.n};
}
function aguinaldo(){
  const P=aguiPeriodo(),now=ymNow(),desde=cfg.ingreso||'';
  const rows=P.meses.map(ym=>({...nominalMes(ym),futuro:ym>now,antes:!!desde&&ym<desde}));
  const hechos=rows.filter(r=>!r.futuro&&!r.antes),sum=hechos.reduce((a,r)=>a+r.n,0),prom=hechos.length?sum/hechos.length:0;
  const fut=rows.filter(r=>r.futuro).length,proy=sum+fut*prom;
  // Lo que se descuenta al cobrarlo (12/12/2026, el dueño: "verificá los cálculos… hay algo que no está bien"): solo los aportes —jubilatorio 15%,
  // FONASA con tu tasa y FRL 0,1%—. El IRPF del aguinaldo no se calcula en el mes en que se paga: se grava aparte, a la tasa más alta de tu
  // escala (DGI), y se adelanta con el 6% de los meses en que pasás 10 BPC o se cobra en el ajuste anual de diciembre. Antes se sumaba al recibo
  // del mes (`liquido(base+N)-liquido(base)`), que le restaba IRPF de más y podía subirle el FONASA.
  const bpc=cfg.bpc||DEF.bpc,ref=prom||nominalMes(now).n,rF=liquido(ref).rF,tAp=.15+rF+.001;
  let tasa=0;for(const [lim,t] of IRPF_ESCALA){tasa=t;if(ref<=lim*bpc)break}
  const liq=N=>N>0?N*(1-tAp):0;
  return {...P,rows,sum,nominal:sum/12,neto:liq(sum/12),aportes:sum/12*tAp,rF,tasa,irpf:sum/12*tasa,prom,proy:proy/12,proyNeto:liq(proy/12),hechos:hechos.length,fut,sinTc:rows.some(r=>!r.futuro&&!r.antes&&r.sinTc)};
}
function faltaErr(d){ // por qué no se puede cargar una falta ese día (o null)
  if(!d)return 'Elegí la fecha de la falta.';
  if(d>todayS())return 'Esa fecha todavía no llegó.';
  if((cfg.faltas||[]).some(x=>x.d===d))return 'Esa falta ya está cargada.';
  const r=noTrabajo(d);if(r==='finde')return 'Ese día no es laborable.';if(r==='feriado'||r==='libre')return 'Ese día ya no se cuenta.';
  const n=ftds.filter(f=>f.date===d).length;if(n)return `Ese día tenés ${plural(n,'venta')}.`;
  return null;
}
const parseNum=v=>{v=String(v||'').trim().replace(/\s|\$|usd|uyu/gi,'');if(v.includes(','))v=v.replace(/\./g,'').replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(v))v=v.replace(/\./g,'');const n=Number(v);return isFinite(n)?n:NaN};
const tcTxt=()=>cfg.tc>0?`BROU compra ${nf(cfg.tc,2)}${cfg.tcFecha?(cfg.tcFecha===todayS()?' de hoy':' del '+dm(cfg.tcFecha)):''}${cfg.tcAuto?' (automático)':''}`:'sin cargar';
const tcViejo=()=>cfg.tc>0&&cfg.tcFecha&&(parseYMD(todayS())-parseYMD(cfg.tcFecha))/864e5>=3;
// el dólar BROU (pizarra, compra) se trae solo una vez por día: la función dolar-brou de Supabase lo lee de brou.com.uy.
// Si lo cargás a mano, se respeta hasta el día siguiente. Si no se puede traer, queda el último (nunca otro número).
let tcBusy=false,tcTried='';
async function tcAuto(){
  const te=todayS();
  if(tcBusy||!ready||!sb||!me||readOnly||tcTried===te||(cfg.tc>0&&cfg.tcFecha===te))return;
  tcBusy=true;tcTried=te;
  try{
    const c=window.VITALIS_CONFIG||{},s=(await sb.auth.getSession()).data.session;if(!s||!c.url)return;
    const r=await fetch(c.url.replace(/\/$/,'')+'/functions/v1/dolar-brou',{headers:{Authorization:'Bearer '+s.access_token,apikey:c.key},signal:AbortSignal.timeout(9000)});
    if(!r.ok)return;
    const n=Math.round(+(await r.json()).compra*100)/100;
    if(!(n>=15&&n<=150)||(cfg.tc>0&&cfg.tcFecha===te))return; // lo cargó a mano mientras tanto
    cfg={...cfg,tc:n,tcFecha:te,tcAuto:true};await B.saveCfg();
  }catch(e){}finally{tcBusy=false}
}
const progressTxt=s=>s.next?`faltan ${s.next[0]-s.n} para ${s.next[1]} USD`:(s.n?'bono máximo 🔥':'');

/* ---------- ventas ---------- */
const DEF_BRAND='Novara Markets';
const isLate=f=>!!(f.reg&&String(f.reg).slice(0,10)<f.date);
const lateDays=f=>isLate(f)?Math.round((parseYMD(f.date)-parseYMD(String(f.reg).slice(0,10)))/864e5):0;
const byDate=(a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.time||'')<(b.time||'')?-1:(a.time||'')>(b.time||'')?1:(a.n||0)-(b.n||0);
const nextN=()=>ftds.reduce((a,f)=>Math.max(a,f.n||0),0)+1;
const nextNFor=uid=>team.reduce((a,f)=>f.uid===uid?Math.max(a,f.n||0):a,0)+1; // numeración de cada vendedor
const nn=s=>norm(s).replace(/[^a-z0-9]+/g,' ').trim();
const agentC={p:-1,m:new Map()};
function agentUid(txt){if(agentC.p!==pass){agentC.p=pass;agentC.m.clear()}const k=String(txt||'');if(agentC.m.has(k))return agentC.m.get(k);const r=agentUid0(k);agentC.m.set(k,r);return r}
function agentUid0(txt){ // nombre del agente en el CRM → persona de la mesa (primero los que están; después los desvinculados)
  const t=nn(txt);if(!t)return null;
  const pick=L=>{
    const m=L.find(x=>x.crm_name&&nn(x.crm_name)===t)||L.find(x=>nn(x.name)===t);if(m)return m.id;
    const F=L.filter(x=>!x.crm_name),one=l=>l.length===1?l[0].id:null; // al que ya tiene su nombre del CRM no se lo adivina
    // "Joaquín Or" en la lista y "Joaquin Ortega" en el CRM (o al revés)
    let r=one(F.filter(x=>{const n=nn(x.name);return t.startsWith(n)||n.startsWith(t)}));if(r)return r;
    // mismo nombre e inicial del apellido (o solo el nombre, si el CRM muestra solo el nombre y no se repite)
    const [f,l]=t.split(' ');
    return one(F.filter(x=>{const [a,b]=nn(x.name).split(' ');return a===f&&(!l||!b||b[0]===l[0])}));
  };
  return pick(members.filter(m=>m.active))||pick(members.filter(m=>!m.active));
}

/* ---------- filtros y estadísticas ---------- */
// desde/hasta: un mes (AAAA-MM) o un día (AAAA-MM-DD)
const lastDay=ym=>{const [y,m]=ym.split('-').map(Number);return ymd(new Date(y,m,0))};
function fRange(f){return {a:f.desde?(f.desde.length===7?f.desde+'-01':f.desde):null,b:f.hasta?(f.hasta.length===7?lastDay(f.hasta):f.hasta):null}}
const spanDays=(a,b)=>Math.round((parseYMD(b)-parseYMD(a))/864e5)+1;
function applyF(list,f){
  const q=f.q?norm(f.q.trim()):'',R=fRange(f);
  return list.filter(x=>{
    if(R.a&&x.date<R.a)return false;
    if(R.b&&x.date>R.b)return false;
    if(f.camp!=null&&f.camp!==''&&x.camp!==f.camp)return false;      // campaña exacta
    if(f.aff!=null&&f.aff!==''&&String(x.aff)!==f.aff)return false;  // afiliador exacto
    if(f.pais&&norm(x.country)!==norm(f.pais))return false;
    if(f.marca&&!norm(x.brand||'').includes(norm(f.marca)))return false;
    if(f.vend&&memberName(x.uid)!==f.vend)return false;
    if(f.late==='si'&&!isLate(x))return false;
    if(f.late==='no'&&isLate(x))return false;
    if(q&&!(norm(x.name).includes(q)||norm(x.id).includes(q)||norm(x.tx||'').includes(q)))return false;
    return true;
  });
}
function fDesc(f){
  const p=[];const q=v=>/\s/.test(v)?`"${v}"`:v;
  const pd=v=>v.length===7?mLabel(v):`${dm(v)}/${v.slice(2,4)}`;
  if(f.desde&&f.desde===f.hasta)p.push((f.desde.length===7?'mes:':'día:')+pd(f.desde));
  else{if(f.desde)p.push('desde:'+pd(f.desde));if(f.hasta)p.push('hasta:'+pd(f.hasta))}
  if(f.camp)p.push('camp:'+q(f.camp));if(f.aff)p.push('aff:'+f.aff);if(f.pais)p.push('pais:'+q(f.pais));
  if(f.marca)p.push('marca:'+q(f.marca));if(f.vend)p.push('vendedor:'+q(f.vend));if(f.late)p.push('tipo:'+(f.late==='si'?'late':'new'));
  if(f.q)p.push('"'+f.q+'"');
  return p.join(' ')||'todo el historial';
}
function resumen(list){
  const n=list.length,monto=list.reduce((a,x)=>a+(+x.amount||0),0),lat=list.filter(isLate);
  const bym={};for(const x of list){const k=x.date.slice(0,7);bym[k]=(bym[k]||0)+1}
  const best=Object.entries(bym).sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?1:-1))[0]||null;
  const meses=Object.keys(bym).length;
  return {n,monto,prom:n?monto/n:0,lates:lat.length,latePct:n?lat.length/n:0,lateDias:lat.length?lat.reduce((a,x)=>a+lateDays(x),0)/lat.length:0,
    meses,porMes:meses?n/meses:0,best};
}
const DIMS={
  campanas:{f:'camp',t:'Campañas',k:x=>`${String(x.aff||'')||'sin afiliador'} · ${x.camp||'sin campaña'}`}, // siempre con el afiliador: hay campañas con el mismo nombre en distintos afiliadores (15/12/2026)
  afiliados:{f:'aff',t:'Afiliadores',k:x=>String(x.aff||'—')},
  paises:{f:'pais',t:'Países',k:x=>x.country||'—',norm:1},
  marcas:{f:'marca',t:'Marcas',k:x=>x.brand||'—'},
  vendedores:{f:'vend',t:'Vendedores',k:x=>memberName(x.uid)},
};
function groupBy(list,dim){
  const D=DIMS[dim],m=new Map();
  for(const x of list){const lab=D.k(x),key=D.norm?norm(lab):lab;let g=m.get(key);if(!g){g={k:lab,x0:x,n:0,monto:0,lates:0};m.set(key,g)}g.n++;g.monto+=+x.amount||0;if(isLate(x))g.lates++}
  return [...m.values()].sort((a,b)=>b.n-a.n||b.monto-a.monto||String(a.k).localeCompare(String(b.k)));
}
function mesesRango(list,f){
  const ms=list.map(x=>x.date.slice(0,7)).sort();
  let a=(f.desde||ms[0]||'').slice(0,7),b=(f.hasta||ms[ms.length-1]||'').slice(0,7);if(!a||!b)return [];
  const out=[];let [y,m]=a.split('-').map(Number);
  while(true){const k=`${y}-${z(m)}`;if(k>b)break;out.push(k);m++;if(m>12){m=1;y++}if(out.length>120)break}
  return out;
}
function porMes(list,f){
  const b={};for(const x of list){const k=x.date.slice(0,7);const o=b[k]||(b[k]={n:0,late:0,monto:0});o.n++;o.monto+=+x.amount||0;if(isLate(x))o.late++}
  return mesesRango(list,f).map(k=>({ym:k,...(b[k]||{n:0,late:0,monto:0})}));
}
const sinFiltros=f=>!Object.values(f).some(v=>v!=null&&v!=='');

/* ---------- días por cantidad de ventas ---------- */
function pascua(y){ // domingo de Pascua (algoritmo de Butcher)
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,
    i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),x=h+l-7*m+114;
  return ymd(new Date(y,Math.floor(x/31)-1,(x%31)+1));
}
const FER={};
function feriadosUY(y){ // feriados nacionales de Uruguay (ley 16.805 con la redacción de la 17.414)
  if(FER[y])return FER[y];
  const F=[],add=(d,n,t)=>F.push({d,n,t});
  const mov=md=>{const d=`${y}-${md}`,w=parseYMD(d).getDay();return w===2||w===3?addDays(d,1-w):w===4||w===5?addDays(d,8-w):d}; // mar/mié → lunes anterior · jue/vie → lunes siguiente
  const P=pascua(y);
  add(`${y}-01-01`,'Año Nuevo','no');add(`${y}-01-06`,'Reyes','lab');
  add(addDays(P,-48),'Carnaval','lab');add(addDays(P,-47),'Carnaval','lab');
  for(let i=-6;i<=-2;i++)add(addDays(P,i),'Turismo','lab');
  add(mov('04-19'),'Desembarco de los 33','lab');add(`${y}-05-01`,'Día de los Trabajadores','no');add(mov('05-18'),'Batalla de Las Piedras','lab');
  add(`${y}-06-19`,'Natalicio de Artigas','lab');add(`${y}-07-18`,'Jura de la Constitución','no');add(`${y}-08-25`,'Independencia','no');
  add(mov('10-12'),'Diversidad Cultural','lab');add(`${y}-11-02`,'Difuntos','lab');add(`${y}-12-25`,'Navidad','no');
  return FER[y]=F;
}
const feriado=d=>feriadosUY(+d.slice(0,4)).find(x=>x.d===d)||null;
function noTrabajo(d){ // por qué ese día no se cuenta ('' = se cuenta)
  if(!(cfg.laborables||DEF.laborables).includes(parseYMD(d).getDay()))return 'finde';
  const fe=feriado(d),sf=cfg.sinFer||DEF.sinFer;if(fe&&sf[fe.t])return 'feriado';
  const L=cfg.libres||[];if(L.includes(d)||L.includes(d.slice(5)))return 'libre';
  if((cfg.faltas||[]).some(x=>x.d===d))return 'falta';
  return '';
}
function diasDist(list,f){
  let first=cfg.inicio||null;if(!first)for(const x of ftds)if(!first||x.date<first)first=x.date;
  if(!first)return null;
  const byDay={};for(const x of list)byDay[x.date]=(byDay[x.date]||0)+1;
  const te=todayS();
  const R=fRange(f);let start=first;if(R.a&&R.a>start)start=R.a;
  let end=te;if(R.b&&R.b<end)end=R.b;
  const h={},lastD={},ex={finde:0,feriado:0,libre:0,falta:0};let dias=0,tot=0,best=null,fuera=0;
  for(let d=start,i=0;d<=end&&i<5000;d=addDays(d,1),i++){
    const n=byDay[d]||0,r=noTrabajo(d);
    if(r){ex[r]++;fuera+=n;continue}  // fines de semana, feriados, días libres y faltas no se cuentan (aunque haya ventas)
    if(!n&&d===te)continue;           // hoy entra cuando tenga ventas
    h[n]=(h[n]||0)+1;lastD[n]=d;dias++;tot+=n;if(n&&(!best||n>=best[1]))best=[d,n];
  }
  const max=Math.max(0,...Object.keys(h).map(Number)),rows=[];
  for(let n=0;n<=max;n++)rows.push({n,d:h[n]||0,last:lastD[n]||null});
  return {rows,dias,cero:h[0]||0,con:dias-(h[0]||0),tot,start,end,best,ex,fuera,fal:ex.falta};
}

/* ---------- CSV ---------- */
const CSV_H=['Date','Time','ID','Country','Full Name','Affiliate','Campaign','Amount','Transaction ID','Registration','Type','Brand'];
function csvText(bom=true){
  const sep=cfg.sep;
  const q=v=>{v=String(v??'');return (v.includes(sep)||/["\r\n]/.test(v))?'"'+v.replace(/"/g,'""')+'"':v};
  const amt=a=>sep===';'?String(a).replace('.',','):String(a);
  const rows=[...ftds].sort(byDate).map(f=>[f.date,f.time||'',f.id,f.country,f.aff,f.camp,amt(f.amount),f.tx||'',f.reg||'',isLate(f)?'late':'new',f.brand||'']);
  return (bom?'﻿':'')+[CSV_H,...rows].map(r=>r.map(q).join(sep)).join('\r\n')+'\r\n';
}
function parseCSV(text){
  text=text.replace(/^﻿/,'');
  const first=text.split(/\r?\n/)[0];
  const sep=[',',';','\t'].map(s=>[s,first.split(s).length]).sort((a,b)=>b[1]-a[1])[0][0];
  const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=ch}
    else if(ch==='"')q=true;
    else if(ch===sep){row.push(f);f=''}
    else if(ch==='\n'){row.push(f);rows.push(row);row=[];f=''}
    else if(ch!=='\r')f+=ch;
  }
  if(f||row.length){row.push(f);rows.push(row)}
  return rows.filter(r=>r.some(x=>x.trim()));
}
function csvToRows(rows){ // filas del CSV (export de la plataforma o de este panel) → ventas
  const H=rows[0].map(h=>norm(h.trim()));
  const ix=(...n)=>H.findIndex(h=>n.includes(h));
  const map={date:ix('date','fecha','time of ftd','ftd time','fecha ftd'),time:ix('time','hora'),id:ix('id','user id','userid'),
    country:ix('country','pais'),name:ix('full name','fullname','name','nombre','nombre completo'),aff:ix('affiliate','afiliado','afiliador'),
    camp:ix('campaign','campana','user source','source'),amount:ix('amount','monto'),tx:ix('transaction id','transaction','tx','transaccion'),
    reg:ix('registration','registration time','registro','fecha de registro'),brand:ix('brand','marca'),
    agent:ix('agent','agente','sales agent','retention agent','conversion agent','owner','assigned to','assigned agent','asignado','vendedor','employee','rep','sales rep')};
  if(map.date<0||map.id<0||map.amount<0)return null;
  const g=(r,k)=>map[k]>=0?(r[map[k]]||'').trim():'';
  const ok=[];let bad=0;
  for(const r of rows.slice(1)){
    const [dp,tp]=g(r,'date').split(/\s+/);const d=parseDate(dp,'past');const amt=parseAmount(g(r,'amount'));
    if(!d||!g(r,'id')||isNaN(amt)){bad++;continue}
    const date=ymd(d);
    let reg=date;const rr=g(r,'reg');
    if(rr){const [rp,rt]=rr.split(/\s+/);const rd=parseDate(rp,'past');if(rd){const t=rt?parseTime(rt):null;reg=ymd(rd)+(t?' '+t:'')}}
    const camp=g(r,'camp'); // tal cual viene de la plataforma (incluido "null")
    let name=g(r,'name'),deleted=false;if(/^deleted_/i.test(name)){name=name.replace(/^deleted_/i,'');deleted=true}
    const row={date,time:map.time>=0?(parseTime(g(r,'time'))||''):(tp&&parseTime(tp))||'',id:g(r,'id'),country:g(r,'country'),name,
      aff:g(r,'aff'),camp,amount:amt,tx:g(r,'tx'),reg,brand:g(r,'brand'),agent:g(r,'agent')};
    if(deleted)row.deleted=true;
    ok.push(row);
  }
  return {ok,bad};
}

/* ---------- avisos: sonido + destello (+ notificación del sistema si el navegador la permite) ---------- */
let actx=null;
function primeAudio(){try{if(!actx)actx=new (window.AudioContext||window.webkitAudioContext)();if(actx.state==='suspended')actx.resume()}catch(e){}}
function beep(times=3){
  try{
    primeAudio();if(!actx)return;const t=actx.currentTime;
    for(let i=0;i<times;i++)[[0,880],[.16,1320]].forEach(([d,f])=>{
      const o=actx.createOscillator(),g=actx.createGain(),s=t+i*.45+d;o.type='square';o.frequency.value=f;
      g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(.1,s+.01);g.gain.exponentialRampToValueAtTime(.0001,s+.14);
      o.connect(g).connect(actx.destination);o.start(s);o.stop(s+.15);
    });
  }catch(e){}
}
function flash(){document.body.classList.remove('flash');void document.body.offsetWidth;document.body.classList.add('flash');setTimeout(()=>document.body.classList.remove('flash'),3800)}
function sysNotify(title,body,tag){
  try{if('Notification' in window&&Notification.permission==='granted'){const nt=new Notification(title,{body,tag,requireInteraction:true});nt.onclick=()=>{window.focus();nt.close()};return true}}catch(e){}
  return false;
}

/* ---------- turno ---------- */
const hhmm=ms=>{const d=new Date(ms);return `${z(d.getHours())}:${z(d.getMinutes())}`};
const mins=ms=>Math.round(ms/6e4);
const dur=ms=>{const m=Math.max(0,mins(ms));return m<60?`${m} min`:`${Math.floor(m/60)} h ${z(m%60)} m`};
const durS=ms=>{const m=Math.max(0,mins(ms));return `${Math.floor(m/60)}h${z(m%60)}`};
const mmss=ms=>{const t=Math.max(0,Math.floor(ms/1e3));return `${z(Math.floor(t/60))}:${z(t%60)}`};
const jorMs=()=>(+cfg.jornada||450)*6e4;
// tu horario (el dueño, 7/12/2026: "hoy marqué 8:57 y me dijo que mi horario de salida era 16:27. eso está mal. entre a la hora que entre mi
// horario es mi horario"): la salida es la entrada de tu horario + la jornada, no tu entrada de hoy + la jornada. La entrada del horario es la de
// Ajustes; si no la pusiste, la que más se repite en tus últimos 20 días (a la hora: de 8:45 a 9:44 son las 9, de 9:45 a 10:44 las 10); si no, las 9.
const horarioIn=perPass(()=>{
  const e=cfg.entrada&&parseTime(String(cfg.entrada));if(e)return e;
  const c={};for(const t of Object.values(turnos).filter(t=>t&&t.in).sort((a,b)=>a.date<b.date?1:-1).slice(0,20)){const d=new Date(t.in),m=Math.floor((d.getHours()*60+d.getMinutes()+15)/60)*60%1440;c[m]=(c[m]||0)+1} // a la hora: de 8:45 a 9:44 son las 9 (la entrada es la primera llamada, que puede ser un rato después)
  let best=540,n=0;for(const k in c)if(c[k]>n){n=c[k];best=+k}
  return n>=3?`${z(Math.floor(best/60))}:${z(best%60)}`:'09:00';
});
// la salida es 7:30 después de la primera llamada del día (el dueño, 15/12/2026: "El horario de salida deben ser 7:30hs después de la primer llamada";
// antes salía del horario y fallaba cuando la primera llamada no coincidía con él). Sin llamadas, desde la entrada marcada.
const SAL_MS=450*6e4;
const primeraLlamada=(t,uid=me)=>{let f=Infinity;for(const c of calls)if(c.uid===uid&&c.at<f&&ymd(new Date(c.at))===t.date)f=c.at;return isFinite(f)?f:null};
const salidaDe=(t,uid=me)=>(primeraLlamada(t,uid)??t.in)+SAL_MS; // de otro agente, con sus llamadas (calls tiene las de hoy de toda la mesa)
const msAt=(date,hm)=>{const d=parseYMD(date);const [H,M]=hm.split(':').map(Number);d.setHours(H,M,0,0);return d.getTime()};
function openTurno(){ // el de hoy, o el de ayer si cruzó la medianoche
  const t=turnos[todayS()];if(t&&!t.out)return t;
  const ty=turnos[addDays(todayS(),-1)];
  return ty&&!ty.out&&Date.now()-ty.in<16*36e5?ty:null;
}
const breakAbierto=t=>t&&t.breaks.find(b=>!b.e);
const isBano=b=>!b.k; // el baño: un descanso sin tiempo fijo (no tiene exceso ni alarma)
const brTxt=b=>isBano(b)?'baño':`descanso de ${b.k}'`;
function lastMark(t){let m=t.in;for(const b of t.breaks){m=Math.max(m,b.s,b.e||0)}return Math.max(m,t.out||0)}
// hasta cuándo va un turno sin salida (el dueño, 18/12/2026: "quedan jornadas larguísimas porque el agente no marca la salida. Hay algunas de 78, 80
// horas"): solo el de hoy (o el de ayer que cruzó la medianoche) sigue corriendo; un día anterior que quedó abierto termina a su hora de salida
// (7:30 después de la entrada) o en su última marca, y `salidaVieja` (hoy.js) lo deja guardado con la hora de su última llamada
const turnoEnd=(t,now=Date.now())=>t.out||(t.date===todayS()||t===openTurno()?now:Math.min(now,Math.max(lastMark(t),t.in+SAL_MS)));
function metr(t,now=Date.now()){
  const end=turnoEnd(t,now),total=end-t.in;
  let desc=0,exceso=0;
  const br=t.breaks.map(b=>{const e=b.e||end,d=e-b.s,ex=isBano(b)?0:Math.max(0,d-b.k*6e4);desc+=d;exceso+=ex;return {...b,d,ex}});
  const ftd=ftds.filter(f=>f.date===t.date).length;
  const cont=pend.filter(p=>p.done&&p.doneAt&&ymd(new Date(p.doneAt))===t.date).length;
  const horas=total/36e5;
  return {total,desc,exceso,br,extra:end-salidaDe(t),ftd,cont,fph:horas>=.25?ftd/horas:null,salidaEst:salidaDe(t)};
}
