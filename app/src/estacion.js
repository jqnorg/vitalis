/* ---------- estación: las pestañas propias del CRM en el Chrome del team leader ---------- */
// Solo news y FTDs (el dueño, 24/11/2026): dos pestañas, News (New y Talking) y Transactions. Cada vista es una pestaña que la extensión fija,
// actualiza a su ritmo y vuelve a abrir si se cierra, solo en horario. La extensión late cada 30 s por la pestaña de Vitalis de esa compu
// (station_beat); acá se ve hace cuánto se leyó cada vista y se avisa a team leader y admin si algo anda mal.
const ST_VIEWS=[['news','News',10],['trx','Transactions',15],['leads','Leads',900]]; // leads (9/12/2026): la lista entera de leads de la mesa, se recorre sola cada 15 min (hoy y ayer) y cada 2 h (el mes)
const stName=v=>(ST_VIEWS.find(x=>x[0]===v)||[0,v])[1];
const ST_HOURS={days:[1,2,3,4,5],from:9*60,to:17*60+30}; // lunes a viernes, 9:00 a 17:30: el de una mesa sin horario propio (stHrs usa teams.hours_from/to)
const ST_QUIET=3*6e4; // sin latido en horario: la estación se calló
let stRows=[],stAt=0,stSent=0,stOkErr=0,stLoaded=false;
const stHrs=()=>teamInfo&&teamInfo.hours_to?{days:ST_HOURS.days,from:+teamInfo.hours_from,to:+teamInfo.hours_to}:ST_HOURS; // el de la mesa (teams.hours_from/to, 15/12/2026: Toty hasta las 00:00)
const stByCalls=()=>!!extVer&&vcmp(extVer,'1.45.0')>=0&&vcmp(extVer,'1.46.0')<0; // la 1.45 anda con las llamadas (la 1.44 sigue con el horario)
const stJornada=()=>!extVer||vcmp(extVer,'1.46.0')>=0; // 17/12/2026: la 1.46 anda todos los días de 8:30 a 00:30 (el dueño: "que Vitalis funcione desde 8:30 a 00:30")
const jornadaOn=(d=new Date())=>{const m=d.getHours()*60+d.getMinutes();if(!(m>=510||m<30))return false;const j=new Date(+d-30*6e4);return (j.getDay()>=1&&j.getDay()<=5)||stWorkDay===j.toDateString()||!!callWin()}; // sábado y domingo, con llamadas de la mesa (como sw.js)
const stLive=()=>!stJornada()||!!callWin()||new Date(stBeatAt()).toDateString()===new Date().toDateString(); // con la jornada fija: no hay "callada" ni "atrasada" hasta que la estación arrancó hoy o alguien llamó
const stInHours=(d=new Date())=>{if(stJornada())return jornadaOn(d);if(stByCalls())return callsOn();const h=stHrs(),m=d.getHours()*60+d.getMinutes();return (h.days.includes(d.getDay())||stWorkDay===d.toDateString())&&m>=h.from&&m<h.to}; // 16/12/2026: de la primera llamada de la mesa a 30 min después de la última (antes, el horario de la mesa)
let stWorkDay=''; // "Hoy trabajo" en la extensión (12/12/2026): si la estación late un sábado o domingo, ese día cuenta como hábil
const stAgo=ms=>{const s=Math.round((Date.now()-ms)/1e3);return s<45?'recién':s<3600?`hace ${Math.max(1,Math.round(s/60))} min`:s<86400?`hace ${Math.round(s/3600)} h`:`hace ${Math.round(s/86400)} días`};
const lc1=t=>t.charAt(0).toLowerCase()+t.slice(1); // "Sin sesión del CRM" → "sin sesión del CRM"
const stEvery=v=>(ST_VIEWS.find(x=>x[0]===v)||[0,0,30])[2];
const stLate=r=>!r.last_ok||Date.now()-Date.parse(r.last_ok)>Math.max(90e3,3*stEvery(r.vista)*1e3); // tres vueltas sin una lectura buena
const ST_LEADS={paginado:'No encuentra el paginado de la lista',orden:'No está ordenada por fecha de registro (la más nueva arriba)',columnas:'Le faltan columnas (ID, registro, Sales Rep, Sales Status)',tope:'Demasiadas páginas: filtrala por la mesa, 100 por página',filtro:'No está filtrada por la mesa',faltan:'De golpe le falta más de la mitad: revisá el filtro',incompleto:'La última lectura no llegó entera','sin-lectura':'No pudo leerla entera tres veces seguidas',vacio:'La última lectura vino vacía'};
const stBeatAt=()=>Math.max(0,...stRows.map(r=>Date.parse(r.updated_at)||0));
// la lista del CRM tiene más filas que las que se ven (varias páginas): se pueden perder clientes o depósitos (1/12/2026, el dueño: "que avise")
const stPaged=r=>r.vista!=='leads'&&r.total!=null&&+r.n>0&&+r.total>+r.n; // la de leads se recorre página por página
const stWorkSee=()=>{const b=stBeatAt();if(b&&Date.now()-b<ST_QUIET)stWorkDay=new Date().toDateString()};
const stQuiet=()=>stRows.length&&stInHours()&&stLive()&&Date.now()-stBeatAt()>ST_QUIET&&(!stByCalls()||Date.now()-callOnSince()>ST_QUIET)&&!(stJornada()&&(m=>m>=510&&m<510+ST_QUIET/6e4)(new Date().getHours()*60+new Date().getMinutes())); // recién prendida (primera llamada después de un hueco) todavía no cuenta como callada

async function stLoad(force){
  if(!ready||!isLeader())return;
  if(!force&&(Date.now()-stAt<50e3||apiCooling()))return;
  stAt=Date.now();
  try{stRows=await Q(sb.from('station_state').select('vista,last_ok,last_try,n,total,off_pct,problem,updated_at'))||[];stLoaded=true;stWorkSee()}catch(e){}
}
// lo que manda la extensión de esta compu (si es la estación): a la base, como mucho cada 20 s
async function stationFromExt(views){
  if(!ready||readOnly||!isLeader()||Date.now()-stSent<2e4&&views.length||apiCooling())return; // la base anda mal: el latido espera
  stSent=Date.now();
  const clean=views.slice(0,10).map(v=>({vista:String(v.vista||'').slice(0,8),ok:v.ok||null,try:v.try||null,n:+v.n||0,total:v.total==null?null:+v.total,problem:String(v.problem||'').slice(0,12),
    statuses:v.statuses&&typeof v.statuses==='object'?Object.fromEntries(Object.entries(v.statuses).slice(0,80).map(([k,n])=>[String(k).slice(0,60),Math.max(0,Math.min(999999,+n||0))])):{}}));
  try{await Q(sb.rpc('station_beat',{p:clean}));stAt=0;if(cur==='equipo')stDraw()}catch(e){if(Date.now()-stOkErr>36e5){stOkErr=Date.now();toast('La estación no pudo avisar su estado a la base.','warn')}}
}
function stState(r){
  if(r.problem==='login')return ['err','Sin sesión del CRM'];
  if(r.problem==='cerrada')return ['err','Pestaña cerrada'];
  if(r.problem==='sin-tabla')return ['hot','No ve la lista'];
  if(r.vista==='leads'){const p=r.problem||(crm.ros&&crm.ros.problem)||'';if(ST_LEADS[p])return ['hot',ST_LEADS[p]];if(stInHours()&&stLive()&&stLate(r))return ['hot',r.last_ok?'Atrasada':'Todavía no leyó la lista'];return ['ok','Al día']}
  if(r.problem==='filtro')return ['hot',`Perdió el filtro (${r.off_pct}% no son de acá)`];
  if(stPaged(r))return ['hot',`No ve todo: ${r.n} de ${r.total} (la lista tiene varias páginas)`];
  if(stInHours()&&stLive()&&stLate(r))return ['hot','Atrasada'];
  return ['ok','Al día'];
}
function stationCard(){
  if(!isLeader())return '';
  const head=`<div class="card-h"><h3>Estación</h3><span class="p-sub">las pestañas del CRM que lee el Chrome del team leader</span></div>`;
  const how='tres pestañas del CRM: <b>News</b> (filtrada en New y Talking, con la columna Sales Status), <b>Transactions</b> y <b>Leads</b> (la lista de leads de la mesa con todos los status, la más nueva arriba, 100 por página). Elegí cada una en el botón de Vitalis del CRM';
  if(!stRows.length)return head+`<p class="p-sub" style="margin:4px 2px 0">Sin estación. En el Chrome del team leader, abrí ${how}. Desde ahí se actualizan solas, de 8:30 a 00:30.</p>`;
  const by=Object.fromEntries(stRows.map(r=>[r.vista,r]));
  const line=!stInHours()?(stJornada()?'<span class="d">Quieta: anda de 8:30 a 00:30 (el fin de semana, con la primera llamada de la mesa).</span>':!stByCalls()?'<span class="d">Fuera de horario: quieta.</span>':callWin()?'<span class="d">Sin llamadas hace 30 min: quieta hasta la próxima llamada de la mesa.</span>':'<span class="d">Quieta: se prende con la primera llamada de la mesa.</span>')
    :stQuiet()?`<b class="err">Callada ${esc(stAgo(stBeatAt()))}</b>: fijate que el Chrome del team leader esté prendido y con Vitalis abierto.`
    :`<span class="ok">Leyendo</span> <span class="d">· último aviso ${esc(stAgo(stBeatAt()))}</span>`;
  const rows=ST_VIEWS.map(([v,name,every])=>{
    const r=by[v];
    if(!r)return `<tr class="st-off"><td><b>${esc(name)}</b></td><td class="d">Sin pestaña${v==='leads'?': sin ella, los leads no se cuentan exacto':''}</td><td></td><td></td><td></td></tr>`;
    const [cls,txt]=stState(r);
    return `<tr><td><b>${esc(name)}</b><span class="d"> · cada ${every<60?every+' s':every/60+' min'}</span></td><td><span class="${cls}">${esc(txt)}</span></td><td>${nf(r.n||0)}</td><td>${r.total==null?'<span class="d">—</span>':nf(r.total)}</td><td>${r.last_ok?esc(stAgo(Date.parse(r.last_ok))):'<span class="d">nunca</span>'}</td></tr>`;
  }).join('');
  const ro=crm.ros&&crm.ros.at&&by.leads?`<p class="p-sub" style="margin:8px 2px 0">Leads exactos desde el ${esc(dm(crm.ros.since))}: ${nf(crm.ros.n||0)} de la mesa según el CRM (leído ${esc(stAgo(Date.parse(crm.ros.at)))}). Cada lead cuenta para quien lo tiene ahora en el CRM.</p>`:'';
  return head+`<p class="st-line">${line}</p><div class="p-tablewrap"><table class="pt st-t"><thead><tr><th>Vista</th><th>Estado</th><th>Vio</th><th>Total en el CRM</th><th>Última lectura buena</th></tr></thead><tbody>${rows}</tbody></table></div>${ro}`;
}
function stDraw(){const el=$('#eqStation');if(!el)return;const h=stLoaded?stationCard():'';el.hidden=!h;el.innerHTML=h}
// cada minuto, para team leader y admin: avisos si la estación se calla, queda sin sesión, se cierra una pestaña o pierde el filtro
let stWarn={};
async function stationCheck(){
  if(!ready||!isLeader())return;
  if(!stInHours()){stWarn={};return} // fuera de horario la estación no lee el CRM: no hay nada que mirar
  await stLoad(true);
  if(cur==='equipo')stDraw();
  if(!stRows.length||!stInHours()){stWarn={};return}
  const once=(k,html,kind,card)=>{if(stWarn[k])return;stWarn[k]=Date.now();toast(html,kind,{key:'st-'+k,sticky:kind==='alert',actions:[{l:'Ver gestión',fn:()=>go('equipo')}]});if(card)extSocial({k:'so:st:'+k,lvl:kind==='alert'?'urg':'imp',title:'Estación del CRM',id:card,kw:'Abrí equipo → gestión en Vitalis para ver qué vista.',meta:'',btns:[['close','Ok',1]]})};
  const quiet=stQuiet(),dead=stRows.filter(r=>r.problem==='login'||r.problem==='cerrada'),soft=stRows.filter(r=>r.problem==='filtro'||r.problem==='sin-tabla'||r.problem==='orden'||(r.vista==='leads'&&ST_LEADS[r.problem||(crm.ros&&crm.ros.problem)||''])||(!r.problem&&stPaged(r)));
  if(quiet)once('quiet','<b>La estación dejó de leer el CRM.</b> Fijate que el Chrome del team leader esté prendido y con Vitalis abierto.','alert','Dejó de leer el CRM');else delete stWarn.quiet;
  if(!quiet&&dead.length)once('dead:'+dead.map(r=>r.vista+r.problem).join(),`<b>La estación tiene un problema:</b> ${dead.map(r=>esc(stName(r.vista))+': '+esc(lc1(stState(r)[1]))).join(' · ')}.`,'alert',dead.some(r=>r.problem==='login')?'Quedó sin sesión del CRM':'Se cerró una pestaña');
  if(!dead.length)for(const k of Object.keys(stWarn))if(k.startsWith('dead:'))delete stWarn[k];
  if(!quiet&&soft.length)once('soft:'+soft.map(r=>r.vista+(r.problem||'pag')).join(),`La estación: ${soft.map(r=>esc(stName(r.vista))+' '+esc(lc1(stState(r)[1]))).join(' · ')}. Revisá esa pestaña en el Chrome del team leader${soft.some(r=>!r.problem)?': poné más filas por página para que entre toda la lista':''}.`,'warn');
}
