/* ============================================================
   Clientes del CRM: solo los news (New y Talking) y los FTDs (crm_clients).
   Nuevo rumbo (el dueño, 24/11/2026): Vitalis es news y FTDs. Nada de otros status, nada de cola.
   Acá vive la carga (entera y solo lo que cambió), los new que entran por la estación, lo que manda la
   extensión, la conversión por día de registro y el registro de accesos.
   ============================================================ */
const ARCH='Trade24Seven',isArch=b=>norm(b)===norm(ARCH); // la marca que quedó como archivo
let crm={ok:null,rows:new Map(),byId:new Map(),at:0,busy:null,rot:[],fullAt:0,seenMs:0,rotMs:0,dBusy:false,ros:null,rosOk:null};
// 12/12/2026 (el dueño: "I have exceeded egress quota"): la carga entera pesaba ~1 MB dos veces y cada Vitalis la pedía cada 10 min (más de 1 GB
// por día entre todos). Ahora: la entera cada 3 h; cada 10 min solo cuáles siguen en New/Talking (`crmLive`, liviana); en el medio, lo que cambió.
const CRM_FULL=3*36e5,CRM_LIVE=9*6e4;
// solo las columnas que usa C2X (sin nombre, ni las de la lectura de leads)
const CRM_COLS='brand,client_id,country,reg,status,status_group,crm_agent,camp,aff,last_call,note,ftd_at,desk,first_agent,first_seen,first_seen_by,last_seen,status_since,left_new_at,gone_at';
// "cambió" (`changed_at`, crm_cambios_20261218.sql): lo que cambió de verdad. `last_seen` es solo "sigue en la lista" y ya no se renueva en cada
// lectura (18/12/2026: con cada lectura de la extensión todas las pestañas volvían a pedir esos leads). Sin la columna, como antes (`chgOk`).
const crmCols=()=>crm.chgOk?CRM_COLS+',changed_at':CRM_COLS;
const crmKey=()=>crm.chgOk&&crm.chgMs?'changed_at':'last_seen';
async function chgProbe(){
  try{await Q(sb.from('crm_clients').select('changed_at').limit(1));crm.chgOk=true}
  catch(e){if(/changed_at|42703|PGRST204/.test(String(e&&(e.message||e.code))))crm.chgOk=false}
}
const ckey=(b,id)=>norm(b||DEF_BRAND)+'|'+norm(id);
// salió de New/Talking: desapareció de la lista de news, o se lo vio con otro status (cuál, no se guarda). Sin etiqueta: "dejó de ser new"
// no existe más en Vitalis (el dueño, 15/12/2026: "Quiero que deje de existir lo de 'dejó de ser new' en todo vitalis")
const gone=r=>!!r.left_new_at&&r.status_group==='new';
const C2X=r=>({brand:r.brand,id:r.client_id,name:'',country:r.country||'',reg:r.reg||'',status:gone(r)?'':r.status||'',grp:gone(r)?'gone':r.status_group||'otro',agent:r.crm_agent||'',
  camp:r.camp||'',aff:r.aff||'',call:r.last_call||'',note:r.note||'',ftd:r.ftd_at||'',desk:r.desk||'',firstAgent:r.first_agent||'',first:r.first_seen,firstBy:r.first_seen_by,last:r.last_seen,since:r.status_since,left:r.left_new_at||''});
const crmAll=()=>[...crm.rows.values()];
const regDay=r=>r.reg?r.reg.slice(0,10):(r.first?ymd(new Date(r.first)):'');
const callAt=r=>r.call?parseDue(r.call.slice(0,10)+'T'+r.call.slice(11,16)):null; // "Last Communication Time" del CRM
const regAt=r=>r.reg?(r.reg.length>10?parseDue(r.reg.slice(0,10)+'T'+r.reg.slice(11,16)):parseYMD(r.reg)):(r.first?new Date(r.first):null);
// el team leader no tiene clientes: no llama ni gestiona
const notLead=u=>u&&!isLeadUid(u)?u:null;
function crmOwner(r){if(r.agent)return notLead(agentUid(r.agent));return notLead(r.firstBy)} // el agente del CRM; si no hay columna, quien lo vio primero
// la conversión del new es del primero que lo llamó (si lo rotaron antes de llamarlo, del que lo llamó); sin llamar todavía, del agente actual
// Leads exactos (el dueño, 9/12/2026: "que a partir de ahora el conteo de leads sea exacto"): desde que la estación lee la lista entera de leads
// de la mesa (`crm_roster_state.since`), el lead es de quien lo tiene en el CRM ahora, como lo cuenta el reporte de la empresa (rosOn).
const rosOn=d=>!!(crm.ros&&crm.ros.since&&crm.ros.at&&d&&d>=crm.ros.since&&Date.now()-Date.parse(crm.ros.at)<4*864e5); // si la lista dejó de leerse (más de 4 días), vuelve la regla de antes
function convOwner(r){if(rosOn(regDay(r)))return crmOwner(r);if(r.firstAgent)return notLead(agentUid(r.firstAgent));return crmOwner(r)}
// de quién es un cliente del registro de new: el del CRM si se lo vio; si no, quien lo anotó (nunca el team leader)
function leadOwner(l){const r=crmStatusOf(l.id);if(r&&(r.agent||r.firstAgent))return convOwner(r);return notLead(l.uid)}
const soldIdx=perPass(()=>{const m=new Map();for(const f of [...team].sort(byDate)){const k=ckey(f.brand,f.id);if(!m.has(k))m.set(k,f)}return m}); // la primera venta de cada cliente
function soldOf(id,brand){const k=norm(id);let best=null;for(const f of team)if(norm(f.id)===k&&(!brand||norm(f.brand)===norm(brand))&&(!best||byDate(f,best)<0))best=f;return best}
function crmStatusOf(id){let r=crm.rows.get(ckey(DEF_BRAND,id));if(r)return r;return crm.byId.get(norm(id))||null} // por ID, de cualquier marca menos el archivo
const paidCrm=r=>r.grp==='ftd'||!!r.ftd; // el CRM ya lo marca con FTD
const isTalking=r=>/talk|habl/.test(norm(r.status||''));
// está en New ahora: new de verdad (no Talking), no dejó de serlo, no depositó
const inNew=r=>r.grp==='new'&&!isArch(r.brand)&&!isTalking(r)&&!paidCrm(r)&&!soldIdx().has(ckey(r.brand,r.id));
// los news de alguien (uid; null = toda la mesa): los que están en New o Talking, y los registrados hoy (ya llamados o no), sin depositar
function newsOf(uid){
  const S=soldIdx(),te=todayS(),own=r=>uid==null||crmOwner(r)===uid;
  return crmAll().filter(r=>!isArch(r.brand)&&own(r)&&!paidCrm(r)&&!S.has(ckey(r.brand,r.id))&&(r.grp==='new'||regDay(r)===te)).sort((a,b)=>(regAt(b)||0)-(regAt(a)||0));
}
// palabra clave de confidencialidad del cliente (la pone el agente, la ve la mesa): dato propio del cliente
let ckw={};
const clientKw=id=>(ckw[norm(id)]||{}).kw||'';
const clientBrand=id=>{const r=crm.byId.get(norm(id));return r&&r.brand||DEF_BRAND};
let kwAt=0,kwBusy=null;
async function kwLoad(force){
  if(!ready||!sb||kwBusy||(!force&&Date.now()-kwAt<20e3))return;
  kwBusy=(async()=>{try{const rows=await Q(sb.from('client_keywords').select('client_id,brand,kw'));const m={};for(const r of rows)m[norm(r.client_id)]={kw:r.kw,brand:r.brand};ckw=m;kwAt=Date.now()}catch(e){}finally{kwBusy=null}})();
  return kwBusy;
}
// horas desde el registro hasta el depósito (dato: a la empresa le importa new o late, pero se muestra)
function regHrs(f){const r=String(f.reg||'');if(r.length<16||!/^\d{1,2}:\d{2}/.test(f.time||''))return null;
  const h=(parseDue(f.date+'T'+f.time.padStart(5,'0'))-parseDue(r.slice(0,10)+'T'+r.slice(11,16)))/36e5;return h>=0?h:null}
function demora(f){const h=regHrs(f);if(h==null)return isLate(f)?plural(lateDays(f),'día'):'';return h<1?Math.max(1,Math.round(h*60))+' min':h<48?nf(h,1)+' h':plural(Math.round(h/24),'día')}
const TZ={chile:'America/Santiago',colombia:'America/Bogota',mexico:'America/Mexico_City',peru:'America/Lima','costa rica':'America/Costa_Rica',guatemala:'America/Guatemala',
  panama:'America/Panama',ecuador:'America/Guayaquil',argentina:'America/Argentina/Buenos_Aires',uruguay:'America/Montevideo',paraguay:'America/Asuncion',bolivia:'America/La_Paz',
  venezuela:'America/Caracas',brazil:'America/Sao_Paulo',brasil:'America/Sao_Paulo','el salvador':'America/El_Salvador',honduras:'America/Tegucigalpa',nicaragua:'America/Managua',
  'republica dominicana':'America/Santo_Domingo','dominican republic':'America/Santo_Domingo',spain:'Europe/Madrid','espana':'Europe/Madrid'};
const tzFmt=new Map();
function cliTime(country){const tz=TZ[norm(country).trim()];if(!tz)return '';try{let f=tzFmt.get(tz);if(!f)tzFmt.set(tz,f=new Intl.DateTimeFormat('es-UY',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:tz}));return f.format(new Date())}catch(e){return ''}}
// el status en palabras simples (en New, en llamada o depositó; el que salió de New no lleva etiqueta)
function sgPlain(r){if(!r)return '';if(paidCrm(r))return 'Ya depositó';if(r.grp==='gone')return '';if(isTalking(r))return 'En llamada (Talking)';if(r.grp==='new')return 'New: llamalo ya';return ''}
const stBadge=r=>{const t=sgPlain(r);return t?`<span class="badge st st-${esc(paidCrm(r)?'ftd':r.grp)}">${esc(t)}</span>`:''};

/* ---------- carga: los news y los registrados este mes y la semana, y los de la agenda ---------- */
async function crmPage(build,max=20000){const out=[];for(let i=0;i<max;i+=1000){const rows=await Q(build().range(i,i+999));out.push(...rows);if(rows.length<1000)break}return out}
async function crmLoad(force){
  if(!ready||!sb)return;
  if(crm.busy)return crm.busy;
  if(!force&&(Date.now()-crm.at<20e3||apiCooling()))return; // la base anda mal: no se insiste desde los dibujos
  if(!force&&crm.ok&&crm.seenMs&&Date.now()-crm.fullAt<CRM_FULL){if(Date.now()-(crm.liveAt||0)>=CRM_LIVE)crmLive();return crmDelta()} // en el medio, solo lo que cambió (liviano)
  kwLoad(force);
  crm.busy=(async()=>{
    try{
      if(crm.chgOk===undefined)await chgProbe();
      const te=todayS(),from=[te.slice(0,8)+'01',weekStart(te)].sort()[0],fromTs=parseYMD(from).toISOString();
      const base=()=>sb.from('crm_clients').select(crmCols()).neq('brand',ARCH);
      const ids=[...new Set([...pend,...teamAg].filter(p=>!p.done).map(p=>String(p.id)))].slice(0,300);
      // todo junto: los que están en New o Talking, los registrados del mes y la semana, los de la agenda y las rotaciones de hoy
      const [act,coh,cohS,cohN,ag,rot,ros,top]=await Promise.all([
        crmPage(()=>base().eq('status_group','new').is('left_new_at',null).order('client_id')),
        crmPage(()=>base().gte('reg',from).is('gone_at',null).order('client_id')), // gone_at: ya no es de la mesa (leads.md)
        crmPage(()=>base().gte('first_seen',fromTs).lt('reg',from).is('gone_at',null).order('client_id')), // vistos este mes pero registrados antes (los registrados este mes ya vienen arriba: no se bajan dos veces)
        crmPage(()=>base().gte('first_seen',fromTs).is('reg',null).is('gone_at',null).order('client_id')), // y los que no traen registro
        ids.length?Q(base().in('client_id',ids)):Promise.resolve([]),
        QO(sb.from('crm_agent_log').select('client_id,brand,old_agent,new_agent,status,seen_at').gte('seen_at',parseYMD(te).toISOString()).order('seen_at').limit(2000)), // las rotaciones de hoy (el reparto de news)
        rosLoad(),
        crm.chgOk?QO(sb.from('crm_clients').select('changed_at').order('changed_at',{ascending:false}).limit(1)):Promise.resolve([]), // el último cambio de la tabla: si no, con muchos cambios fuera de lo cargado la consulta de cambios traería 1000 y volvería a la carga entera
      ]);
      void ros;
      const rows=[...act,...coh,...cohS,...cohN,...ag];crmApply(rows,rot);if(crm.chgOk&&top&&top[0])crm.chgMs=Math.max(crm.chgMs||0,Date.parse(top[0].changed_at)||0);crm.fullAt=crm.liveAt=Date.now();
      if(Date.now()-crmSnapAt>12e4){crmSnapAt=Date.now();snapCrm(rows,rot)} // lo guardado para arrancar rápido: como mucho cada 2 min
    }catch(e){if(/crm_clients|PGRST205|42P01|does not exist/.test(String(e&&(e.message||e.code))))crm.ok=false}
    finally{crm.busy=null}
  })();
  return crm.busy;
}
// cómo le fue a la última lectura de la lista de leads (una fila por mesa; si la base todavía no la tiene, no se pide más)
async function rosLoad(){
  if(crm.rosOk===false)return null;
  crm.rosAt=Date.now();
  try{const r=await Q(sb.from('crm_roster_state').select('at,full_at,from_day,since,max_reg,n,total,pages,problem,fails,updated_at').limit(1));crm.rosOk=true;crm.ros=(r&&r[0])||null}
  catch(e){if(/crm_roster_state|PGRST205|42P01|does not exist/.test(String(e&&(e.message||e.code))))crm.rosOk=false}
  return crm.ros;
}
let crmSnapAt=0;
const tsMax=(L,k)=>{let m=0;for(const r of L){const t=Date.parse(r[k]);if(t>m)m=t}return m};
const CRM_VIEWS=['home','inicio','clientes','lamesa','equipo','agenda','callman','gerencia'];
function crmApply(rows,rot){
  const m=new Map();for(const r of rows){if(r.gone_at)continue;const x=C2X(r);m.set(ckey(x.brand,x.id),x)} // gone_at: ya no está en la lista de leads de la mesa (no se cuenta)
  crm.seenMs=tsMax(rows,'last_seen');crm.chgMs=crm.chgOk?tsMax(rows,'changed_at'):0;crm.rotMs=Math.max(tsMax(rot||[],'seen_at'),parseYMD(todayS()).getTime());
  const by=new Map();for(const x of m.values())if(!isArch(x.brand)&&!by.has(norm(x.id)))by.set(norm(x.id),x);
  const was=crm.ok;crm.rows=m;crm.byId=by;crm.rot=rot||[];crm.ok=true;crm.at=Date.now();
  newCheck();
  if(ready&&(!was||CRM_VIEWS.includes(cur)))refresh();
}
// cuáles siguen en New o Talking (solo marca e ID): el que yo tengo como new y ya no está, dejó de ser new. Reemplaza a la carga entera de cada
// 10 min para eso (sin la migración de changed_at, un lead que sale de la lista de news no cambia `last_seen` y `crmDelta` no lo ve).
async function crmLive(){
  if(!ready||!sb||crm.lBusy||!crm.ok||apiCooling())return;crm.lBusy=true;crm.liveAt=Date.now();kwLoad();
  const mine=new Set();for(const [k,x] of crm.rows)if(x.grp==='new'&&!x.left)mine.add(k); // solo los que ya tenía como new antes de preguntar: el que entra mientras tanto no se toca
  try{const t0=Date.now(),act=await crmPage(()=>sb.from('crm_clients').select('brand,client_id').neq('brand',ARCH).eq('status_group','new').is('left_new_at',null).order('client_id'));
    const keep=new Set(act.map(r=>ckey(r.brand,r.client_id)));let n=0;
    for(const [k,x] of crm.rows)if(mine.has(k)&&x.grp==='new'&&!x.left&&!keep.has(k)){x.left=new Date(t0).toISOString();x.grp='gone';x.status='';n++} // el recién visto puede no haber llegado a la consulta
    if(n&&ready&&CRM_VIEWS.includes(cur))refresh();
  }catch(e){crm.liveAt=0}finally{crm.lBusy=false}
}
let crmT=null;const crmSoon=(ms=1500)=>{clearTimeout(crmT);crmT=setTimeout(()=>crmDelta(),ms)};
/* Solo lo que cambió desde la última vez (changed_at; sin la migración crm_cambios_20261218, last_seen). Margen de 60 s: changed_at es la hora en que empieza
   la transacción y una tanda lenta puede guardarse después de otra más nueva. la estación lee el CRM cada pocos segundos y antes cada lectura recargaba
   todos los clientes en cada Vitalis abierto. Cada 3 h, la carga entera; cada 9 min, quiénes siguen en New o Talking (`crmLive`). */
async function crmDelta(){
  if(!ready||!sb)return;
  if(!crm.ok||!crm.seenMs||Date.now()-crm.fullAt>=CRM_FULL)return crmLoad(true);
  if(crm.busy||crm.dBusy||apiCooling()){crm.again=true;return} // un aviso que cae con una consulta en curso no se pierde: se repite al terminar
  crm.dBusy=true;crm.again=false;let full=false;
  if(Date.now()-(crm.rosAt||0)>5*6e4)rosLoad(); // de quién es cada lead depende de esto: que no tarde 10 min en llegarle a la mesa
  try{
    const te=todayS(),from=[te.slice(0,8)+'01',weekStart(te)].sort()[0],fromMs=parseYMD(from).getTime();
    const key=crmKey(),since=key==='changed_at'?crm.chgMs:crm.seenMs;
    const [rows,rot]=await Promise.all([
      Q(sb.from('crm_clients').select(crmCols()).neq('brand',ARCH).gt(key,new Date(since-(key==='changed_at'?6e4:3000)).toISOString()).order(key).limit(1000)),
      QO(sb.from('crm_agent_log').select('client_id,brand,old_agent,new_agent,status,seen_at').gt('seen_at',new Date(Math.max(crm.rotMs,parseYMD(te).getTime())).toISOString()).order('seen_at').limit(500)),
    ]);
    if(rows.length>=1000){full=true;return}
    const ag=new Set([...pend,...teamAg].filter(p=>!p.done).map(p=>norm(p.id)));
    let n=0;
    for(const r of rows){ // los mismos que trae la carga entera (news, registrados o vistos este mes, los de la agenda) o los que ya estaban
      if(r.gone_at){const k=ckey(r.brand,r.client_id),o=crm.rows.get(k);if(o){crm.rows.delete(k);if(crm.byId.get(norm(o.id))===o)crm.byId.delete(norm(o.id));n++}continue} // se fue de la mesa
      const x=C2X(r),k=ckey(x.brand,x.id),inSet=r.status_group==='new'||(r.reg||'')>=from||Date.parse(r.first_seen)>=fromMs||ag.has(norm(x.id));
      if(!inSet&&!crm.rows.has(k))continue;
      crm.rows.set(k,x);if(!isArch(x.brand))crm.byId.set(norm(x.id),x);n++;
    }
    crm.seenMs=Math.max(crm.seenMs,tsMax(rows,'last_seen'));if(crm.chgOk)crm.chgMs=Math.max(crm.chgMs||0,tsMax(rows,'changed_at'));
    const seenRot=new Set(crm.rot.map(r=>r.client_id+'|'+r.seen_at)),nr=(rot||[]).filter(r=>!seenRot.has(r.client_id+'|'+r.seen_at));
    if(nr.length){crm.rot=[...crm.rot,...nr];crm.rotMs=Math.max(crm.rotMs,tsMax(nr,'seen_at'))}
    crm.at=Date.now();
    if(n||nr.length){newCheck();if(ready&&CRM_VIEWS.includes(cur))refresh()}
  }catch(e){}
  finally{crm.dBusy=false;if(full)crmLoad(true);else if(crm.again){crm.again=false;crmSoon(1500)}}
}
/* ---------- los new que entran por la estación ----------
   El CRM del team leader (la estación) lee los new cada 10 s y los guarda en crm_clients: a cada agente le avisa de los
   suyos (Sales Rep), aunque no tenga una pestaña propia vigilando. Uno solo por cliente: lo que ya avisó la pestaña
   vigilada de la extensión (cmd "nuevo") no se repite. El team leader no recibe (no gestiona clientes). */
const NEW_FRESH=15*6e4;
let newAl=null,newAt=0,newBusy=false;
const newSeen=()=>newAl||(newAl=new Map(local.get('newAl',[])));
function newMark(id){
  const m=newSeen(),k=norm(id);if(!k||m.has(k))return false;
  m.set(k,Date.now());const cut=Date.now()-2*864e5;for(const [a,t] of m)if(t<cut)m.delete(a);
  local.set('newAl',[...m].slice(-400));return true;
}
function newFresh(x,now,te){
  return x.grp==='new'&&!isArch(x.brand)&&!isTalking(x)&&!paidCrm(x)&&x.first&&now-new Date(x.first)<NEW_FRESH&&(!x.reg||regDay(x)===te);
}
function newCheck(){
  if(!ready||!profile||isLeadUid(me)||readOnly)return;
  const now=Date.now(),te=todayS(),out=[];
  for(const x of crm.rows.values())if(newFresh(x,now,te)&&x.firstBy!==me&&crmOwner(x)===me&&!newSeen().has(norm(x.id))&&!soldOf(x.id))out.push(x); // los que viste vos en tu CRM ya los tenés
  if(!out.length)return;
  out.sort((a,b)=>new Date(b.first)-new Date(a.first));
  for(const x of out)newMark(x.id);
  const away=pageAway();
  fichaNew(out[0].id); // aviso con el ID (y queda como cliente actual para la mini ficha)
  if(out.length>1)toast(`Entraron ${out.length} news: ${out.slice(0,4).map(x=>`<b>${esc(x.id)}</b>`).join(', ')}${out.length>4?'…':''}`,'imp',{key:'news',actions:[{l:'Ver',fn:()=>go('cliente')}]});
  if(away)for(const x of out.slice(0,3))extSocial({k:'crm:id:'+x.id,v:x.id,lvl:'imp',title:'Lead nuevo en el CRM',id:x.id,kw:x.name||'',meta:[paisOf(x.country),'entró '+hhmm(+new Date(x.first))].filter(Boolean).join(' · '),btns:[['crm','Ver en el CRM',1],['close','Ok']]});
  else beep(1);
}
// consulta liviana (solo los new de los últimos minutos): con la pestaña escondida, la extensión la despierta cada 30 s.
// Es el respaldo del aviso de la mesa (`mesaPing('crm')`, que trae el new en segundos): cada 25 s solo si mi canal en vivo está caído; con el
// canal andando, cada 1 min por si se perdió un aviso (18/12/2026: eran ~30 de los 48 pedidos por minuto a crm_clients de la mesa).
const NEW_POLL_DOWN=25e3,NEW_POLL_UP=6e4;
const liveUp=()=>!!rtOk&&!!mesaCh&&mesaCh.state==='joined';
async function newPoll(){
  if(!ready||!sb||!profile||isLeadUid(me)||newBusy||crm.ok===false||apiCooling()||Date.now()-newAt<(liveUp()?NEW_POLL_UP:NEW_POLL_DOWN))return;
  newBusy=true;newAt=Date.now();
  try{
    const rows=await Q(sb.from('crm_clients').select(crmCols()).neq('brand',ARCH).eq('status_group','new').gte('first_seen',new Date(Date.now()-NEW_FRESH).toISOString()).limit(200));
    let n=0;for(const r of rows){const x=C2X(r),k=ckey(x.brand,x.id);if(!crm.rows.has(k))n++;crm.rows.set(k,x);if(!crm.byId.has(norm(x.id)))crm.byId.set(norm(x.id),x)}
    newCheck();if(n&&cur==='home')refresh();
  }catch(e){}finally{newBusy=false}
}
async function crmOne(id){const r=await Q(sb.from('crm_clients').select('*').eq('client_id',String(id)).limit(5));const x=r.map(C2X);return x.find(c=>!isArch(c.brand))||x[0]||null}
async function crmLog(id){ // New ↔ Talking ↔ FTD y rotaciones, en orden
  const [a,b]=await Promise.all([QO(sb.from('crm_status_log').select('*').eq('client_id',String(id)).order('seen_at',{ascending:true}).limit(60)),
    QO(sb.from('crm_agent_log').select('*').eq('client_id',String(id)).order('seen_at',{ascending:true}).limit(30)).catch(()=>[])]);
  return [...a,...b].filter(r=>!isArch(r.brand)).sort((x,y)=>new Date(x.seen_at)-new Date(y.seen_at));
}

// lo que mandó la extensión: los clientes vistos en el CRM (la base se queda solo con los news y los FTDs)
async function crmSeenFromExt(rows){
  if(!ready||readOnly)return {err:'Vitalis todavía está cargando'};
  // las llamadas (toques en Omega, Gizat, Voiso, VoiceSpin) van aparte
  const callR=rows.slice(0,500).filter(r=>r&&r.ln);
  if(callR.length){try{await callsFromExt(callR)}catch(e){return {err:/calls_add|PGRST202|42883/.test(String(e&&(e.message||e.code)))?'falta actualizar la base':errMsg(e)}}}
  if(callR.length===rows.slice(0,500).length)return {keys:callR.map(r=>String(r.k||''))};
  if(crm.ok===false&&Date.now()-crm.at<5*6e4)return {err:'falta actualizar la base'};
  const s=v=>String(v??'').replace(/\s+/g,' ').trim(),batch=rows.slice(0,500);
  // la lista completa de la estación de news (1.29.0): lo que no está en ella dejó de ser new (`crm_full`)
  const fullR=batch.filter(r=>r&&r.full);
  if(fullR.length){const f=fullR[fullR.length-1],ids=(f.ids||[]).slice(0,2000).map(c=>({id:s(c.id).slice(0,60),brand:s(c.brand).slice(0,40)})).filter(c=>c.id);
    if(ids.length)try{const res=await Q(sb.rpc('crm_full',{ids}));if(res&&res.gone){crmSoon();mesaPing('crm')}}
    catch(e){const m=String(e&&(e.message||e.code));if(/crm_full|PGRST202|42883/.test(m))return {err:'falta actualizar la base'};return {err:errMsg(e)}}}
  // la lista entera de leads (la pestaña Leads de la estación): por partes a roster_put y, con la última, roster_fin. Va después de los clientes
  // vistos y nunca traba la cola: si una parte falla (la base lenta, sin la base nueva), esa lectura se pierde y la próxima sale en 15 min.
  const rosR=batch.filter(r=>r&&r.ros).sort((a,b)=>(+a.part||0)-(+b.part||0)).slice(0,3),rosK=new Set(rosR.map(r=>String(r.k||'')));
  const rosDo=async()=>{for(const x of rosR){
    try{
      await Q(sb.rpc('roster_put',{p_pass:String(x.pass||''),p_part:+x.part||0,p_rows:(x.rows||[]).slice(0,500).map(c=>({id:s(c.id).slice(0,60),country:s(c.country).slice(0,60),reg:s(c.reg).slice(0,16),agent:s(c.agent).slice(0,80),status:s(c.status).slice(0,60),camp:s(c.camp).slice(0,120),aff:s(c.aff).slice(0,60),desk:s(c.desk).slice(0,80)}))}));
      if(x.fin){const res=await Q(sb.rpc('roster_fin',{p_pass:String(x.pass||''),p_info:x.fin}));await rosLoad();if(res&&res.ok&&(res.new||res.changed||res.gone)){crmSoon();mesaPing('crm')}if(cur==='equipo')stDraw()}
    }catch(e){}
  }};
  const list=batch.filter(r=>r&&!r.ln&&!r.full&&!r.ros&&s(r.id)).map(r=>({id:s(r.id).slice(0,60),brand:s(r.brand).slice(0,40),name:null,country:s(r.country).slice(0,60),status:s(r.status).slice(0,60),
    reg:/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(r.reg||'')?r.reg:'',agent:s(r.agent).slice(0,80),camp:s(r.camp).slice(0,120),aff:s(r.aff).slice(0,60),
    call:/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.call||'')?r.call:'',note:s(r.note).slice(0,200),
    ftd:/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/.test(r.ftd||'')?r.ftd:'',desk:s(r.desk).slice(0,80),...(r.gone?{gone:1}:{})}));
  const keys=batch.filter(r=>!(r&&r.ros)||rosK.has(String(r.k||''))).map(r=>String(r&&r.k||'')); // las partes de la lista que no entraron en esta tanda quedan en la cola
  if(!list.length){await rosDo();return {keys}}
  try{const res=await Q(sb.rpc('crm_seen',{rows:list}));crm.ok=true;if(res&&(res.new||res.changed)){crmSoon();mesaPing('crm')}
    await rosDo();
    return {keys,added:res&&res.new||0}}
  catch(e){const m=String(e&&(e.message||e.code));if(/crm_seen|PGRST202|42883|crm_clients|does not exist/.test(m)){crm.ok=false;crm.at=Date.now();return {err:'falta actualizar la base'}}return {err:errMsg(e)}}
}
function agendarCliente(id,kw){agendarModal(id,kw)}

/* ---------- conversión por día de registro (new = depositó el mismo día; late = después) ---------- */
function cohort(from,to,uid){
  const S=soldIdx(),own=r=>uid==null||convOwner(r)===uid;
  const rows=crmAll().filter(r=>!isArch(r.brand)&&own(r)&&(()=>{const d=regDay(r);return d>=from&&d<=to})());
  let nw=0,lt=0;for(const r of rows){const f=S.get(ckey(r.brand,r.id));if(f){if(isLate(f))lt++;else nw++}else if(paidCrm(r)&&r.ftd){if(r.ftd.slice(0,10)!==regDay(r))lt++;else nw++}}
  return {n:rows.length,nw,lt,rate:rows.length?nw/rows.length:null,lrate:rows.length?lt/rows.length:null};
}
const cohortCovers=(from,to)=>crm.ok&&crmAll().some(r=>!isArch(r.brand)&&(()=>{const d=regDay(r);return d>=from&&d<=to})());
function cohortOn(){const te=todayS();return crm.ok&&crmAll().some(r=>!isArch(r.brand)&&regDay(r)>=te.slice(0,8)+'01')}
function convCardsX(uid){ // con el registro del CRM: conversión de verdad; sin él, la cuenta vieja
  if(!cohortOn())return convCards(uid);
  const te=todayS(),P=[['Hoy',te,te],['Esta semana',weekStart(te),te],['Este mes',te.slice(0,8)+'01',te]];
  return `<div class="conv3">${P.map(([l,a,b])=>{const c=cohort(a,b,uid);
    return `<div class="cv"><div class="lb">${l}</div><div class="v${c.rate==null?' none':''}">${c.rate==null?'—':pct(c.rate)}</div><div class="s">${c.nw} new de ${plural(c.n,'registrado')}${c.lt?` · ${c.lt} late`:''}</div><div class="bar"><i style="width:${c.rate==null?0:Math.min(100,c.rate*100)}%"></i></div></div>`}).join('')}</div>`;
}

/* ---------- el new y su reloj (lo definió el dueño, 27/11/2026) ----------
   New = sin gestionar. Talking = lo está gestionando ahora. El agente, apenas lo ve, lo pasa a Talking (conteste o no) y al terminar el primer contacto a otro status: nunca vuelve a New.
   El reloj corre desde que lo tiene el agente (cuando Vitalis lo vio por primera vez, o la última rotación de hoy hacia él), no desde que el cliente existe en el CRM.
   Gestionado = pasó a Talking (o ya a otro status). Las llamadas de Omega/Gizat/Voiso/VoiceSpin son un dato más (RMO), no la prueba. */
function assignedAt(r){ // desde cuándo lo tiene su agente
  const k=norm(r.id);let t=r.first?Date.parse(r.first):0;
  for(const x of (crm.rot||[]))if(norm(x.client_id)===k){const s=Date.parse(x.seen_at);if(s>t)t=s}
  return t||null;
}
function managedAt(r){ // cuándo lo gestionaron: el paso a Talking (si está en Talking, desde cuándo; si no, el primer Talking del log de hoy) o cuando dejó de ser new
  const a=assignedAt(r)||0;
  if(isTalking(r)&&r.since){const s=Date.parse(r.since);if(s>=a)return s}
  const l=stLog.filter(x=>x.id===norm(r.id)&&isTalk(x)&&x.at>=a).sort((p,q)=>p.at-q.at)[0];if(l)return l.at;
  if(r.left){const s=Date.parse(r.left);if(s>=a)return s}
  return null;
}
function newSpeed(r){ // minutos desde que lo tiene el agente hasta que lo gestionó; null si sigue sin gestionar o no hay hora
  const a=assignedAt(r),t=managedAt(r);if(!a||!t)return null;const m=(t-a)/6e4;return m>=0&&m<24*60?m:null;
}
function newSpeedOf(uid,from,to){ // {n, med, p90, slow} de los news registrados en el rango que ya se gestionaron
  const own=r=>uid==null||convOwner(r)===uid,ms=[];
  for(const r of crmAll()){if(isArch(r.brand)||!own(r))continue;const d=regDay(r);if(d<from||d>to)continue;const m=newSpeed(r);if(m!=null)ms.push(m)}
  ms.sort((a,b)=>a-b);const q=p=>ms.length?ms[Math.min(ms.length-1,Math.floor(ms.length*p))]:null;
  return {n:ms.length,med:q(.5),p90:q(.9),slow:ms.filter(m=>m>5).length};
}
const minTxt2=m=>m==null?'—':m<1?'<1 min':m<60?Math.round(m)+' min':nf(m/60,1)+' h';

/* ---------- calidad de datos y registro de accesos (Ajustes) ---------- */
let datosAt=0,auditAt=0;
async function datosCard(force){
  const el=$('#cfDatos');if(!el)return;
  el.hidden=!isAdmin();if(!isAdmin())return;
  if(!force&&Date.now()-datosAt<30e3)return;datosAt=Date.now();
  const sinTx=team.filter(f=>!f.tx),sinHora=team.filter(f=>String(f.reg||'').length<16),nullC=team.filter(f=>!flVal(f.camp));
  const byU=l=>{const m={};for(const f of l)m[f.uid]=(m[f.uid]||0)+1;return Object.entries(m).sort((a,b)=>b[1]-a[1]).map(([u,n])=>`${nmB(u,esc(memberName(u)))} ${n}`).join(' · ')};
  el.innerHTML=`<div class="card-h"><h3>Calidad de datos</h3><span class="p-sub">solo el admin</span></div>
    <div class="fi-r"><span>Ventas sin transacción</span><b>${sinTx.length}</b></div>${sinTx.length?`<p class="p-sub" style="margin:0 0 8px">${byU(sinTx)}</p>`:''}
    <div class="fi-r"><span>Ventas sin hora de registro</span><b>${sinHora.length}</b></div>
    <div class="fi-r"><span>Ventas sin campaña (o "null")</span><b>${nullC.length}</b></div>`;
}
async function auditCard(force){
  const el=$('#cfAudit');if(!el)return;
  el.hidden=!isLeader();if(!isLeader())return;
  if(!force&&Date.now()-auditAt<30e3)return;auditAt=Date.now();
  const rows=await QO(sb.from('audit_log').select('*').order('at',{ascending:false}).limit(40));
  const dt=r=>{const d=r.detail||{};return [d.client_id&&('lead '+d.client_id),d.de&&d.de!==r.user_id&&('de '+memberName(d.de)),d.a&&d.a!==d.de&&('a '+memberName(d.a)),Array.isArray(d.campos)&&d.campos.length&&d.campos.join(', '),d.filas!=null&&plural(d.filas,'fila')].filter(Boolean).join(' · ')};
  el.innerHTML=`<div class="card-h"><h3>Registro de accesos</h3><span class="p-sub">exportaciones y cambios a ventas ajenas</span></div>`+(rows.length?`<div class="p-tablewrap"><table class="pt"><tbody>${rows.map(r=>`<tr><td class="d">${esc(whenTxt(new Date(r.at)))}</td><td>${nmB(r.user_id,esc(memberName(r.user_id)))}</td><td>${esc(r.action)}</td><td class="d">${esc(dt(r))}</td></tr>`).join('')}</tbody></table></div>`:'<p class="p-sub" style="margin:0">Nada registrado todavía.</p>');
}
const auditNote=(act,detail)=>{try{sb.rpc('audit_note',{act,detail:detail||null}).then(()=>{},()=>{})}catch(e){}};
