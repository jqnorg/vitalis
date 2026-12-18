/* ---------- enlaces directos ---------- */
// Cada sección y cada rincón tiene su dirección (el dueño, 17/12/2026: "que cada sección y rincón de vitalis tenga un enlace directo. que cada cosa tenga una url").
// #vista?clave=valor&…  La barra del navegador siempre dice dónde estás: se copia, se pega y abre lo mismo (el período, el país, de quién, lo desplegado, la ficha abierta).
// - Solo va lo que no es lo de siempre: sin fecha es "hoy", así el enlace de hoy mañana sigue siendo el de hoy.
// - Nunca va lo que se escribe a mano (los buscadores buscan por nombre de lead), ni el amigo invisible, ni nada de otro que uno no pueda ver:
//   al abrirlo, cada uno ve lo que su rol le deja (go() y cada pantalla siguen decidiendo).
// - Cambiar de sección suma un paso al historial (atrás y adelante andan); moverse adentro de una sección solo corrige la dirección.
let rBoot=(()=>{try{return location.hash||''}catch(e){return ''}})(); // con qué dirección se abrió la página (go() la pisa enseguida)
let rBusy=false,ruT=0,rAb=null,rSeq=0; // rSeq: cada dirección que se abre; lo que una anterior dejó esperando no abre nada
let rFix=false,rPend=null; // rFix: la dirección con la fecha puesta (lo que se comparte es una foto de ese día); rPend: un enlace abierto con Vitalis bloqueado, para después del PIN
const rFecha=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!isNaN(parseYMD(s))&&ymd(parseYMD(s))===s?s:''; // un 31/11 no existe
const rMes=s=>/^\d{4}-(0[1-9]|1[0-2])$/.test(s||'')?s:'';
const rUid=s=>s&&members.some(m=>m.id===s)?s:'';
const rIn=(s,l)=>l.includes(s)?s:'';
const rTxt=s=>String(s||'').replace(/[\u0000-\u001f<>]/g,'').slice(0,200);
const rLead=()=>isLeader()&&!isDirector();
const rVenta=(k,v)=>v&&team.some(f=>String(f[k]||'')===String(v))?String(v):''; // afiliador y campaña se escriben a mano en ventas: a la dirección van solo si son de una venta de la mesa
// el período de equipo (la mesa y qué filtrar lo comparten): p = día · semana · mes; d = la fecha, solo si no es el período de hoy
function rLmGet(){
  const te=todayS(),k=lmP.k,d=lmP.d||te;
  const cur_=k==='dia'?d===te:k==='semana'?weekStart(d)===weekStart(te):d.slice(0,7)===te.slice(0,7);
  return {p:k!=='mes'?k:'',d:cur_&&!rFix?'':k==='dia'?d:k==='semana'?weekStart(d):d.slice(0,7)};
}
function rLmSet(o){
  const te=todayS(),k=rIn(o.p,['dia','semana','mes'])||'mes';
  let d=k==='mes'?(rMes(o.d)?o.d+'-01':rFecha(o.d)):rFecha(o.d);
  if(d&&(d>te||(k==='mes'?d.slice(0,7)<ymStep(te.slice(0,7),-12):d<addDays(te,k==='dia'?-90:-120))))d='';
  lmP={k,d};
}
// "yo": de quién (de), el período del resumen (p, d) y lo desplegado. "de" va siempre, también cuando sos vos: el enlace es para mandar,
// y quien lo abre tiene que ver lo tuyo, no lo suyo (el team leader, tu página; un compañero, tu ficha con tus ventas)
function rYoGet(v){
  const u=v==='analisis'?(rLead()?yoAn():me):yoUid();
  return u&&u!=='mesa'?{de:u}:{};
}
function rYoSet(v,o){
  const p=rUid(o.de);
  if(!rLead())return p&&p!==me?{ficha:p}:{}; // de un compañero el agente ve su ficha (sus ventas)
  if(v==='analisis'){if(p){yo.uid=p;yo.mesa=false}else yo.mesa=true}
  else{yo.uid=p||(tlView()?'':me);if(p)yo.mesa=false}
  if(typeof hiOpen!=='undefined')hiOpen={};
  return {};
}
const RUTAS={
  gerencia:{
    get:()=>({mes:rFix||gerP.ym!==ymNow()?gerP.ym:'',p:gerP.k!=='mes'?gerP.k:''}),
    set(o){gerP={ym:rMes(o.mes)&&o.mes<=ymNow()?o.mes:ymNow(),k:/^(hoy|w[1-6]|mes)$/.test(o.p||'')?o.p:'mes'}}},
  inicio:{
    get:()=>({...rYoGet('inicio'),p:yo.st.per!=='mes'?yo.st.per:'',d:rFix?yo.st.ref||todayS():yo.moved&&yo.st.ref&&yo.st.ref!==todayS()?yo.st.ref:''}),
    set(o){
      const x=rYoSet('inicio',o);if(x.ficha)return x;
      yo.st.per=rIn(o.p,['dia','sem','mes'])||'mes';const d=rFecha(o.d);yo.st.ref=d&&d<=todayS()?d:todayS();yo.moved=!!(o.p||d);yo.synced={};
      yo.open={};for(const k of String(o.abre||'').split(','))if(['turnos','agenda','leads','tareas'].includes(k))yo.open[k]=true;
    }},
  historial:{
    get:()=>({...rYoGet('historial'),tipo:hiTipo}),
    set(o){const x=rYoSet('historial',o);if(x.ficha)return x;hiTipo=rIn(o.tipo,['new','late']);hiQ='';const q=$('#hiQ');if(q)q.value=''}},
  analisis:{
    get:()=>({...rYoGet('analisis'),sem:rFix?anWk||anLastWeek():anWk&&anWk!==anLastWeek()?anWk:''}),
    set(o){const x=rYoSet('analisis',o);if(x.ficha)return x;const lim=weekStart(todayS()),w=rFecha(o.sem)?weekStart(o.sem):'';anWk=w&&w<=lim&&w>=addDays(lim,-35)?w:'';yo.synced.analisis=yo.st.per+yo.st.ref}},
  turnos:{
    get:()=>({p:tuYm?'':tuPer!=='semana'?tuPer:'',mes:tuYm}),
    set(o){tuYm=rMes(o.mes)&&o.mes<=ymNow()?o.mes:'';tuPer=rIn(o.p,PER.map(x=>x[0]))||'semana';yo.synced.turnos=yo.st.per+yo.st.ref}}, // lo que dice el enlace gana al período del resumen (yoSync)
  sueldo:{
    get:()=>({mes:suYm&&suYm!==ymNow()?suYm:''}),
    set(o){suYm=rMes(o.mes)&&o.mes<=ymNow()?o.mes:'';yo.synced.sueldo=yo.st.per+yo.st.ref}},
  banking:{
    get:()=>({pais:bkPais,via:bkPais?bkWay:''}),
    set(o){bkPais=rIn(o.pais,PAISES);bkWay=bkPais&&/^(efectivo|otro|[0-9a-f-]{36})$/.test(o.via||'')?o.via:''}},
  bkprocs:{get:()=>({pais:bkPais}),set(o){bkPais=rIn(o.pais,PAISES);bkQ=''}},
  bkbancos:{get:()=>({pais:bkPais}),set(o){bkPais=rIn(o.pais,PAISES)}},
  legal:{
    get:()=>({pais:lgPais,que:lgPais?lgQue:'',doc:lgQue?lgDoc:'',emp:lgDoc?lgEmp:'',nac:lgNac}),
    set(o){
      lgPais=rIn(o.pais,lgPaises().map(x=>x[0]));lgQue=lgPais?rIn(o.que,['poi','por']):'';
      lgDoc=lgQue?rTxt(o.doc):'';lgEmp=lgDoc?rTxt(o.emp):'';lgChk=new Set();lgNac=rIn(o.nac,[...LG_NAC_NO,...LG_NAC_FON,'libre']);lgNacQ='';
    }},
  cuest:{
    get:()=>({pag:cuAll||!cuP?'':cuP+1,todo:cuAll?1:''}),
    set(o){const n=parseInt(o.pag,10);cuP=n>=1&&n<=CU.length?n-1:0;cuAll=o.todo==='1';cuEnd=false}},
  kb:{
    get:()=>kbMode==='art'&&kbOpen?{guia:kbOpen}:kbMode==='cat'&&kbCat?{cat:kbCat}:{},
    set(o){
      const id=/^[\w-]{1,40}$/.test(o.guia||'')?o.guia:'',c=/^[\w-]{1,40}$/.test(o.cat||'')?o.cat:'';
      if(kbMode==='edit')return; // con una guía a medio escribir no se va a otra
      kbQ='';if(id){kbMode='art';kbOpen=id;kbCar={}}else if(c){kbMode='cat';kbCat=c}else{kbMode='home';kbCat='';kbOpen=null}
    }},
  ventas:{
    get:()=>{const f=pF||{};return {de:pWho==='all'?'todos':pWho==='me'?me:pWho,desde:f.desde||'',hasta:f.hasta||'',marca:f.marca||'',aff:rVenta('aff',f.aff),camp:rVenta('camp',f.camp),pais:f.pais||'',late:f.late||''}}, // "de" va siempre, como en "yo"
    set(o){
      const per=s=>rMes(s)||rFecha(s),f={};
      for(const k of ['desde','hasta'])if(per(o[k]))f[k]=o[k];
      for(const k of ['marca','pais'])if(rTxt(o[k]))f[k]=rTxt(o[k]);
      for(const k of ['aff','camp'])if(rVenta(k,o[k]))f[k]=rVenta(k,o[k]);
      if(rIn(o.late,['si','no']))f.late=o.late;
      return {opts:{f,who:o.de==='todos'?'all':rUid(o.de)&&o.de!==me?o.de:'me'}};
    }},
  clientes:{
    get:()=>({p:clPer!=='hoy'?clPer:''}),
    set(o){clPer=rIn(o.p,CLP.map(x=>x[0]))||'hoy';clQ='';clShow=60;const q=$('#clQ');if(q)q.value=''}},
  lamesa:{get:()=>({...rLmGet(),piso:lmTodas&&pisoOk()?1:''}),set(o){rLmSet(o);lmOp=new Set(rKeys(o.abre));lmTodas=o.piso==='1';pisoSel=''}}, // piso=1: todas las mesas (mesas.js)
  filtrar:{
    get:()=>({...rLmGet(),ver:lmVer!=='camp'?lmVer:'',pais:lmPais,sec:$('#fqCopy')&&$('#fqCopy').open?'copiar':''}),
    set(o){
      rLmSet(o);lmVer=rIn(o.ver,LM_VER.map(x=>x[0]))||'camp';lmPais=rIn(o.pais,PAISES);fqOp=new Set(rKeys(o.abre));
      const c=$('#fqCopy');if(c&&o.sec!=='copiar')c.open=false;
      return {opts:{sec:rIn(o.sec,['piso','copiar'])}};
    }},
  chat:{
    get:()=>({c:chatCur&&!(teamChat()&&teamChat().id===chatCur)?chatCur:''}),
    set(o){const t=teamChat();return {opts:o.c&&chatOf(o.c)?{chat:o.c}:t?{chat:t.id}:{},msj:/^[\w-]{1,40}$/.test(o.msj||'')?o.msj:''}}},
  social:{get:()=>({con:soTo}),set(o){soTo=rUid(o.con);const s=$('#soTo');if(s)s.value=soTo}},
  equipo:{
    get:()=>({mes:rFix?eqYm||ymNow():eqYm&&eqYm!==ymNow()?eqYm:''}),
    set(o){eqYm=rMes(o.mes)&&o.mes<=ymNow()?o.mes:ymNow();return {sec:{target:'#eqTarget',pool:'#eqPool',rmo:'#eqRmo',errores:'#eqErr'}[rIn(o.sec,['target','pool','rmo','errores'])]||''}}},
};
const rKeys=s=>String(s||'').split(',').filter(k=>/^[\w:.-]{1,60}$/.test(k)).slice(0,12);
// lo desplegado a la vista (los "N más", el embudo, una opción de banking, un mes del historial)
function rAbiertos(){
  const el=$('#v-'+cur),ks=[];if(!el||cur==='amigo')return ks;
  for(const d of el.querySelectorAll('details[open]')){
    const k=d.dataset.k||d.dataset.yx||(d.dataset.ym&&d.dataset.ym!==ymNow()?d.dataset.ym:'');
    if(k&&/^[\w:.-]{1,60}$/.test(k)&&!ks.includes(k))ks.push(k);
  }
  return ks.slice(0,12);
}
// la dirección de donde estás ahora; fija: con la fecha puesta aunque sea hoy (para lo que se comparte)
function rutaHash(fija){
  const R=RUTAS[cur];let o={};rFix=!!fija;
  try{o=Object.assign(o,R&&R.get?R.get():{});const ab=rAbiertos();if(ab.length)o.abre=ab.join(',');
    const m=modals[modals.length-1];if(m&&m.ruta)Object.assign(o,typeof m.ruta==='function'?m.ruta():m.ruta)}catch(e){}finally{rFix=false}
  const q=Object.keys(o).filter(k=>o[k]!==''&&o[k]!=null&&o[k]!==false).map(k=>k+'='+encodeURIComponent(o[k]).replace(/%2C/gi,',').replace(/%7C/gi,'|').replace(/%3A/gi,':').replace(/'/g,'%27')).join('&');
  return '#'+cur+(q?'?'+q:'');
}
// el enlace entero, para copiar o mandar
const rutaUrl=h=>location.origin+location.pathname+(h||rutaHash());
// cómo se llama un lugar (para los enlaces del chat): la sección y, si hay algo abierto, qué
const RUTA_NOM={home:'home',agenda:'agenda',tareas:'tareas',amigo:'amigo invisible',legal:'docs',kb:'knowledgebase',cuest:'cuestionario',gerencia:'gerencia',chat:'chat',social:'mate y toques',
  inicio:'yo',historial:'yo · ventas',turnos:'yo · turnos',analisis:'yo · la semana',sueldo:'yo · sueldo',lamesa:'equipo · la mesa',filtrar:'equipo · qué filtrar',equipo:'equipo · gestión',ventas:'equipo · ventas',
  clientes:'equipo · leads',banking:'banking',bkprocs:'banking · procesadores',bkbancos:'banking · bancos',config:'ajustes',snippets:'snippets',piso:'equipo · el piso',filtros:'equipo · lo más vendido',radar:'equipo · qué filtrar',campanas:'equipo · campañas',trafico:'equipo · la mesa'};
function rutaNom(r){
  const o=r.o||{};let t=RUTA_NOM[r.v]||r.v,x='';
  try{
    const f=rUid(o.ficha)||(['inicio','historial','analisis'].includes(r.v)&&rUid(o.de));
    if(f)x=(o.ficha?'ficha de ':'')+memberName(f);
    else if(o.guia&&kbArt(o.guia))x=kbArt(o.guia).title;
    else if(o.banco&&bk.banks.find(b=>b.id===o.banco))x=bk.banks.find(b=>b.id===o.banco).name;
    else if(o.camp)x=String(o.camp).split('|').filter(Boolean).slice(0,2).join(' · ');
    else if(o.pais)x=o.pais;
    else if(rFecha(o.d))x=dm(o.d);
  }catch(e){}
  return 'vitalis › '+t+(x?' › '+clip(x,40):'');
}
// un texto que es un enlace de esta misma página (como queda escrito en un mensaje, ya escapado): {h: la dirección, t: su nombre}
function rutaDe(u){
  try{
    const raw=String(u).replace(/&amp;/g,'&'),base=location.origin+location.pathname;
    if(!raw.startsWith(base+'#'))return null;
    const h=raw.slice(base.length),r=rutaParse(h);return r?{h,t:rutaNom(r)}:null;
  }catch(e){return null}
}
function rutaParse(h){
  h=String(h||'').replace(/^#/,'');if(!h)return null;
  const i=h.indexOf('?'),v=i<0?h:h.slice(0,i),o={};
  if(!(VIEWS.includes(v)||Object.hasOwn(VIEW_OLD,v)||v==='campanas'||v==='trafico'))return null;
  if(i>=0)for(const kv of h.slice(i+1).split('&')){
    const j=kv.indexOf('=');if(j<1)continue;const k=kv.slice(0,j);if(!/^[a-z]{1,8}$/.test(k))continue;
    try{o[k]=decodeURIComponent(kv.slice(j+1)).slice(0,300)}catch(e){}
  }
  return {v,o};
}
function rutaSync(){
  clearTimeout(ruT);if(!ready||rBusy)return;
  try{const h=rutaHash();if(location.hash!==h)history.replaceState(null,'',h)}catch(e){}
}
function rutaSoon(){clearTimeout(ruT);ruT=setTimeout(rutaSync,80)}
// lo llama go(): a otra sección, un paso más en el historial; en la misma, nada (lo de adentro lo corrige rutaSync)
function rutaGo(v){
  try{
    const h=location.hash,pv=h.slice(1).split('?')[0];
    if(pv!==v){if(ready&&!rBusy&&VIEWS.includes(pv))history.pushState(null,'','#'+v);else history.replaceState(null,'','#'+v)}
  }catch(e){}
  rutaSoon();
}
// una ventana que tiene dirección (la ficha, un perfil, un banco, una campaña, la ayuda) la trae en modal({ruta})
// abrir una dirección: deja la pantalla como dice, va, y abre lo que estaba abierto
function rutaIr(r){
  if(!r||!ready)return false;
  const o=r.o||{},v=r.v,real=Object.hasOwn(VIEW_OLD,v)||v==='campanas'?'filtrar':v==='trafico'?'lamesa':v;
  const puede=isDirector()?real==='gerencia'||real==='config':!((real==='equipo'||real==='clientes')&&!isLeader())&&!(real==='gerencia'&&!isMgmt());
  if(!puede){toast(isDirector()||real==='gerencia'?'Esa parte no está en tu Vitalis.':'Eso lo ve solo el team leader.','info');return false} // el enlace no saltea los permisos
  for(const m of modals.slice())try{m.close()}catch(e){}
  let x={};rBusy=true;rSeq++;
  try{
    if(real===v&&RUTAS[real]&&RUTAS[real].set)x=RUTAS[real].set(o)||{};
    else if(real==='filtrar'&&v!=='filtrar'){rLmSet(o);lmPais=rIn(o.pais,PAISES)}
    go(v,x.opts);
  }catch(e){console.warn('ruta',e)}finally{rBusy=false}
  if(cur===real){
    rAbre(o.abre);
    if(x.sec)setTimeout(()=>{const e=$(x.sec);if(e&&!e.hidden&&cur===real)e.scrollIntoView({block:'start'})},500);
    if(x.msj)setTimeout(()=>{try{if(cur==='chat')V.chat.goto(x.msj)}catch(e){}},700);
  }
  if(!locked)rVentana(x.ficha?{ficha:x.ficha}:o,real); // tapado, las ventanas no se abren atrás del PIN
  rutaSync();
  return true;
}
// lo desplegado: se abre al llegar y de nuevo cuando la pantalla termina de traer sus datos; un toque de la persona lo suelta
function rAbre(s){
  const ks=rKeys(s);rAb=ks.length?{v:cur,ks:new Set(ks),seen:false}:null;if(!rAb)return;
  const abrir=()=>{
    if(!rAb||cur!==rAb.v)return;const el=$('#v-'+cur);if(!el)return;
    for(const d of el.querySelectorAll('details')){
      const k=d.dataset.k||d.dataset.yx||d.dataset.ym;if(!k||!rAb.ks.has(k))continue;
      if(!d.open)d.open=true;
      if(!rAb.seen&&rAb.ks.size===1){rAb.seen=true;d.scrollIntoView({block:'center'})}
    }
  };
  for(const t of [0,350,1000,2200,4500])setTimeout(abrir,t);
}
// las ventanas con dirección
function rVentana(o,real){
  const u=rUid(o.ficha);
  if(u){fichaModal(u,rIn(o.fp,['dia','sem']),{ref:rFecha(o.fd),t:rTxt(o.ft)});return}
  if(o.perfil&&!isDirector()&&(rUid(o.perfil)||(/^[0-9a-f-]{36}$/.test(o.perfil)&&pisoOk()&&pisoPfHay()))){openProfile(o.perfil);return} // también el de alguien de otra mesa (mesas.js)
  if(o.ayuda==='1'&&!isDirector()){ayuda();return}
  if(o.banco&&/^[0-9a-f-]{36}$/.test(o.banco)&&!isDirector()){ // los bancos pueden no haber llegado todavía
    const q=rSeq;let n=0;const t=()=>{if(q!==rSeq||modals.length)return;const b=bk.banks.find(x=>x.id===o.banco);if(b)bankView(b);else if(bk.ok==null&&n++<20)setTimeout(t,400)};
    bkLoad();setTimeout(t,0);return;
  }
  if(o.camp&&cur==='filtrar'){
    const R=lmRange(),q=rSeq,k=rTxt(o.camp);
    campLoad(R.from,R.to).then(()=>{if(q===rSeq&&cur==='filtrar'&&lmRange().key===R.key&&!modals.length)campDetail(k,R.from,R.to,R.lab)}).catch(()=>{});
  }
}
// atrás, adelante, o una dirección pegada en la barra con Vitalis abierto
function rutaPop(){
  if(!ready||padUp())return; // con un teclado de PIN a la vista no se va a ningún lado
  let h='';try{h=location.hash}catch(e){}
  if(h===rutaHash())return;
  const r=rutaParse(h);if(!r||!rutaIr(r))rutaSync(); // lo que no es una dirección, o no se puede ver: la barra vuelve a decir dónde estás
}
// al entrar: si la página se abrió con una dirección, ahí; si no, a donde se entra siempre (landing).
// La primera entrada del día con la pestaña que quedó de ayer va a home: solo un enlace abierto a propósito ("navigate") gana.
function rutaEntrar(l,first){if(!rutaBoot(first)){rBusy=true;try{go(l)}finally{rBusy=false}}}
function rutaBoot(first){
  const r=rutaParse(rBoot);rBoot='';if(!r)return false;
  let t='';try{t=(performance.getEntriesByType('navigation')[0]||{}).type||''}catch(e){}
  if(first&&t!=='navigate')return false;
  if(locked&&t==='navigate')rPend=r; // un enlace abierto con Vitalis bloqueado: después del PIN va ahí (unlock)
  return rutaIr(r);
}
// al salir, la dirección no le queda al que entra después en esta compu
function rutaFuera(){try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}}
function rutaWire(){
  window.addEventListener('hashchange',rutaPop); // una sola escucha: atrás, adelante y pegar una dirección cambian el #; con popstate además, el aviso llegaba dos veces y el segundo cerraba la ventana recién abierta
  document.addEventListener('click',rutaSoon,true);document.addEventListener('change',rutaSoon,true);document.addEventListener('toggle',rutaSoon,true);
  document.addEventListener('pointerdown',()=>{rAb=null},true);
}
