/* ============================================================
   El buscador de la barra (el dueño, 17/12/2026: "siento Vitalis como un laberinto"; entre dos capturas eligió la A, "en la barra",
   y pidió: "¿se puede hacer que funcione con preguntas? powered by Almendra digamos. Por ejemplo que le preguntes, mostrame las
   ventas de Santiago Pa y te lleve al lugar donde verlas, o mostrame las llamadas de mi mesa y te la muestre. Que puedas
   encontrar todo en la aplicación por si te perdés").
   Una caja arriba que encuentra, sin salir de Vitalis:
     - pantallas (BQ_DEST: cada lugar con las palabras con las que la gente lo busca) · personas (su ficha) ·
       bancos, procesadores y métodos de banking · guías del knowledgebase · snippets · campañas (las ventas de la mesa de esa campaña)
     - frases: "ventas de sofía", "llamadas de mi mesa", "turnos de mateo ayer" (bqFrase: quién, qué y cuándo, sin IA)
     - y, si no alcanza, "preguntale a Almendra": la función filtros-ia (modo ir) elige el lugar de la lista y Vitalis te lleva;
       si lo que se pide es un número ("¿quién vendió más?"), se abre Almendra con la pregunta.
   A la IA van la pregunta (sin números de 4 cifras o más: un ID de lead no sale de Vitalis), la lista de lugares que ve ese rol
   y los nombres de la mesa. Lo que vuelve se revisa contra esas listas (bqIr). Si la función todavía no conoce el modo, no
   responde o no hay clave, se abre Almendra con la pregunta, como antes. Como mucho BQ_TOPE preguntas por persona por día.
   ============================================================ */
const BQ_TOPE=30;
let bqSel=0,bqRows=[],bqBusyQ=false,bqLoaded=false,bqNoIr=false; // bqNoIr: la función desplegada todavía no conoce el modo ir (no se le vuelve a preguntar en esta sesión)
const bqLead=()=>isLeader()&&!isDirector();
// ir a una solapa de "yo": de quién (p), en qué período (per) y con qué plegable abierto (open)
function bqYo(v,p,per,open){
  if(p&&p!==me&&!bqLead()){fichaModal(p);return} // de un compañero el agente ve solo sus ventas: su ficha
  if(bqLead()){if(p)yo.uid=p;else if(!(tlView()&&(v==='historial'||v==='analisis')))yo.uid=me;if(p||v!=='analisis')yo.mesa=false}
  if(per){yo.st.per=per.per;yo.st.ref=per.ref;yo.moved=true}
  if(open)yo.open={...(yo.open||{}),[open]:true};
  go(v);
  if(open)setTimeout(()=>{const d=$(`#yoBody details[data-yx="${open}"]`);if(d)d.scrollIntoView({block:'center',behavior:'smooth'})},900);
}
const bqScroll=(v,sel)=>{if(v==='equipo'&&typeof eqYm!=='undefined')eqYm=ymNow();go(v);setTimeout(()=>{const e=$(sel);if(e&&!e.hidden)e.scrollIntoView({block:'start',behavior:'smooth'})},500)};
// los lugares de Vitalis. t: cómo se llama · s: dónde está · k: con qué palabras se lo busca · ia: qué se ve ahí (lo que lee Almendra) ·
// ok: quién lo tiene · yo: [solapa de "yo", plegable] (acepta persona y período) · go: cómo se llega
const BQ_DEST=[
  {id:'resumen',t:'yo: tu resumen',s:'yo → resumen',ic:'i-user',k:'ficha mis numeros rendimiento como vengo como voy mi mes bono racha conversion cr mis llamadas rmo tiempo muerto hablado franja calendario dia por dia',ia:'la ficha de una persona (o la propia): ventas, llamadas, tiempo hablado, jornada y seguimiento, por día, semana o mes',yo:['inicio']},
  {id:'ventas',t:'tus ventas',s:'yo → ventas',ic:'i-ventas',k:'mis ventas historial ftds lates mis lates venta por venta mes por mes mejor mes donde vendo',ia:'las ventas (FTDs y lates) de una persona de la mesa o las propias, venta por venta y mes por mes',yo:['historial'],idx:()=>!tlView()},
  {id:'turnos',t:'tus turnos',s:'yo → turnos',ic:'i-turnos',k:'turno entrada salida descanso descansos bano horas jornada horario faltas marcar',ia:'los turnos de una persona: entrada, salida, descansos, baño y horas',yo:['turnos','turnos']},
  {id:'semana',t:'la semana',s:'yo → la semana',ic:'i-trend',k:'analisis de la semana donde mejorar coaching que mejorar puntos flojos',ia:'el análisis de la semana de una persona o de toda la mesa: dónde mejorar y el coaching',yo:['analisis']},
  {id:'sueldo',t:'sueldo',s:'yo → sueldo',ic:'i-sueldo',k:'liquido cobro cuanto cobro plata aguinaldo dolar brou bono descuentos faltas recibo pesos',ia:'el sueldo propio del mes: líquido, bono, dólar, aguinaldo y descuentos',yo:['sueldo'],ok:()=>!tlView()},
  {id:'agenda_de',t:'su agenda',s:'yo → resumen → su agenda',ic:'i-agenda',k:'',ia:'la agenda (leads agendados) de otra persona de la mesa',yo:['inicio','agenda'],ok:bqLead,solo:1},
  {id:'leads_de',t:'sus leads',s:'yo → resumen → sus leads',ic:'i-user',k:'',ia:'los leads (news y FTDs) de una persona de la mesa en un período',yo:['inicio','leads'],solo:1},
  {id:'tareas_de',t:'sus tareas',s:'yo → resumen → sus tareas',ic:'i-tareas',k:'',ia:'las tareas de otra persona de la mesa',yo:['inicio','tareas'],ok:bqLead,solo:1},
  {id:'home',t:'home',s:'tu día: el turno, ayer y la mesa hoy',ic:'i-inicio',k:'inicio hoy mi turno que paso ayer la mesa hoy manager quien esta en turno',ia:'el día de hoy: el turno, qué pasó ayer, la mesa hoy y, para el team leader, el Manager (quién está en turno ahora)',go:()=>go('home')},
  {id:'mesa',t:'equipo: la mesa',s:'equipo → la mesa',ic:'i-equipo',k:'quien vende ranking ftds por agente ftds por dia conversion de la mesa cr embudo pronostico curva del agente nuevo como viene la mesa',ia:'la mesa en números: quién vende, FTDs por día y por agente, conversión, velocidad al new, RMO, el embudo y el pronóstico del mes',go:()=>go('lamesa')},
  {id:'filtrar',t:'qué filtrar',s:'equipo → qué filtrar',ic:'i-filtros',k:'campanas campana trafico news afiliador afiliadores pais paises que filtrar ahora de donde vienen los leads lead quality minimo del anuncio',ia:'las campañas: cuál conviene filtrar ahora, y news, FTDs y conversión por campaña, afiliador y país',go:()=>go('filtrar')},
  {id:'piso',t:'el piso',s:'equipo → qué filtrar → el piso',ic:'i-grid',k:'otras mesas todo el piso ranking del piso quien vende mas en el piso',ia:'las ventas de las otras mesas y de todo el piso',go:()=>go('piso')},
  {id:'mesas',t:'todas las mesas',s:'equipo → la mesa → todas las mesas',ic:'i-globe',k:'todas las mesas mesa contra mesa comparar mesas como va el piso como van las otras mesas ranking de mesas',ia:'todas las mesas del piso comparadas (FTDs, target, cuántos depositaron) y quién vende en el piso',go:()=>{lmTodas=true;pisoSel='';go('lamesa')},ok:()=>pisoOk()},
  {id:'chatpiso',t:'chat de todo el piso',s:'chat → todo el piso',ic:'i-globe',k:'chat de todo el piso hablar escribir a otra mesa a las otras mesas todas las mesas juntas',ia:'el chat donde escriben todas las mesas juntas',go:()=>{go('chat');const c=pisoChat();if(c)V.chat.open(c.id)},ok:()=>pisoOk()},
  {id:'gestion',t:'gestión',s:'equipo → gestión',ic:'i-equipo',k:'gestion equipo agentes target targets descuentos minimo de llamadas estacion gente errores',ia:'la gestión de la mesa: el target, los descuentos de hoy, las llamadas, la estación y el turno y la agenda de cada agente',go:()=>go('equipo'),ok:isLeader},
  {id:'llamadas_mesa',t:'llamadas de la mesa',s:'equipo → gestión → llamadas de hoy',ic:'i-phone',k:'llamadas de hoy de cada uno rmo por dia llamadas de mi mesa llamadas del equipo cuanto llamo cada uno',ia:'las llamadas de hoy de cada agente de la mesa y el RMO por día',go:()=>bqScroll('equipo','#eqPool'),ok:isLeader},
  {id:'target',t:'target del mes',s:'el target de la mesa',ic:'i-diana',k:'target meta objetivo del mes cuanto falta fijar target',ia:'el target (la meta) de FTDs de la mesa en el mes y cuánto falta',go:()=>isLeader()?bqScroll('equipo','#eqTarget'):go('home')},
  {id:'gerencia',t:'gerencia',s:'equipo → gestión → gerencia',ic:'i-trend',k:'gerencia reporte direccion resumen para gerencia',ia:'el reporte para gerencia',go:()=>go('gerencia'),ok:isMgmt},
  {id:'ventas_mesa',t:'ventas de la mesa',s:'equipo → la mesa → venta por venta',ic:'i-ventas',k:'todas las ventas ftds de la mesa lates de la mesa filtrar ventas por pais por campana por marca tabla de ventas',ia:'todas las ventas de la mesa, con filtros por fecha, país, campaña, afiliador, marca y lates',go:()=>go('ventas',{who:'all'})},
  {id:'leads',t:'leads del CRM',s:'equipo → la mesa → leads new por día',ic:'i-clientes',k:'leads news clientes del crm sin gestionar de quien es cada lead',ia:'los leads del CRM de toda la mesa (news y FTDs)',go:()=>go('clientes'),ok:isLeader},
  {id:'filtros',t:'lo más vendido, para copiar',s:'equipo → qué filtrar → lo más vendido',ic:'i-copy',k:'filtros copiar valores para el filtro del crm lo mas vendido campanas que convierten lates mandar como tarea',ia:'lo más vendido de los últimos días (campañas, afiliadores, países, lates), para copiar y pegar en el filtro del CRM',go:()=>go('filtros')},
  {id:'radar',t:'a qué hora deposita cada país',s:'equipo → qué filtrar',ic:'i-globe',k:'radar hora de cada pais mapa del dia campanas calientes fuego que pais llamar ahora dias de cobro nacen se apagan',ia:'a qué hora y en qué días del mes deposita cada país, y qué campañas están calientes, nacen o se apagan',go:()=>go('radar')},
  {id:'agenda',t:'agenda',s:'tu agenda',ic:'i-agenda',k:'agendar agendados agendas vencidas llamar despues recordatorio news new talking',ia:'la agenda propia: agendar un lead, los agendados y los vencidos',go:()=>go('agenda')},
  {id:'tareas',t:'tareas',s:'tus tareas',ic:'i-tareas',k:'tareas pendientes para hacer',ia:'las tareas propias',go:()=>go('tareas')},
  {id:'chat',t:'chat',s:'el chat de la mesa',ic:'i-chat',k:'chat mensajes escribir hablar encuestas gifs audios',ia:'el chat de la mesa y los mensajes directos',go:()=>go('chat')},
  {id:'social',t:'mate y toques',s:'chat → mate y toques',ic:'i-social',k:'mate toques cebar social saludar',ia:'mate y toques: lo social de la mesa',go:()=>go('social')},
  {id:'amigo',t:'amigo invisible',s:'amigo invisible',ic:'i-gift',k:'amigo invisible sorteo lista de deseos regalo',ia:'el amigo invisible de la mesa',go:()=>go('amigo'),ok:()=>typeof aiVisible==='function'&&aiVisible()},
  {id:'banking',t:'¿cómo paga el lead?',s:'banking',ic:'i-banking',k:'banking pagar pago depositar deposito metodo de pago como paga transferencia efectivo tarjeta no le deja pagar falla',ia:'cómo paga el lead según su país y su banco: qué método ofrecerle, en orden, y las fallas de pago',go:()=>go('banking')},
  {id:'procs',t:'procesadores',s:'banking → procesadores',ic:'i-bolt',k:'procesadores procesador pasarela metodos',ia:'los procesadores de pago y sus métodos',go:()=>go('bkprocs')},
  {id:'bancos',t:'bancos',s:'banking → bancos',ic:'i-bank2',k:'bancos banco lista de bancos por pais',ia:'la lista de bancos por país',go:()=>go('bkbancos')},
  {id:'docs',t:'docs',s:'docs: legalizar la cuenta',ic:'i-legal',k:'docs documentos legalizar verificar cuenta poi por cedula dni pasaporte comprobante de domicilio extracto factura selfie',ia:'los documentos para legalizar la cuenta del lead: qué POI y POR sirven en cada país',go:()=>go('legal')},
  {id:'kb',t:'knowledgebase',s:'las guías',ic:'i-kb',k:'knowledgebase guias guia manual como se hace paso a paso instructivo ayuda de la empresa',ia:'las guías paso a paso del knowledgebase',go:()=>typeof kbGo==='function'?kbGo('home'):go('kb')},
  {id:'cuest',t:'cuestionario',s:'el cuestionario de la plataforma',ic:'i-quest',k:'cuestionario preguntas de la plataforma simulador test de idoneidad',ia:'el simulador del cuestionario de la plataforma',go:()=>go('cuest')},
  {id:'ajustes',t:'ajustes',s:'tu nombre → ajustes',ic:'i-config',k:'ajustes configuracion mi cuenta pin tema claro noche apariencia sonido avisos notificaciones foto',ia:'los ajustes de la cuenta: PIN, tema, sonidos y avisos',go:()=>go('config')},
  {id:'snippets',t:'snippets',s:'tu nombre → ajustes → snippets',ic:'i-snippets',k:'snippets atajos textos rapidos plantillas mensajes guardados',ia:'los snippets: textos rápidos con atajo',go:()=>go('snippets')},
  {id:'ayuda',t:'ayuda',s:'cómo funciona Vitalis',ic:'i-ayuda',k:'ayuda como funciona vitalis como se usa',ia:'la ayuda: cómo funciona Vitalis',go:()=>ayuda()},
];
const bqDests=()=>BQ_DEST.filter(d=>!d.ok||d.ok());
const BQ_STOP=new Set('de del la el los las mi mis tu tus su sus un una y o a en que quiero ver mostrame mostra mostrar muestrame muestra donde esta estan como veo ir llevame abrir abri dame decime por para con lo al es son hay me se te necesito busco buscar encontrar encuentro tengo esto eso'.split(' '));
const bqClean=q=>' '+norm(q).replace(/[¿?¡!.,;:"«»()]/g,' ').replace(/\s+/g,' ').trim()+' ';
const bqToks=q=>bqClean(q).trim().split(' ').filter(w=>w&&!BQ_STOP.has(w));
// a quién nombra: el nombre entero, o el primer nombre (y la inicial o el arranque del apellido si hay dos con ese nombre)
function bqGente(){return bqLead()?[...yoGente()]:members.filter(m=>m.id!==me&&m.active&&m.role!=='director')}
function bqPersonas(q){
  const ws=bqClean(q).trim().split(' '),out=[];
  const yoM=members.find(m=>m.id===me);
  for(const m of [...bqGente(),...(yoM&&!tlView()?[yoM]:[])]){ // también uno mismo ("ventas de sofía" escrito por Sofía son sus ventas)
    const n=norm(m.name||'').split(/\s+/).filter(Boolean);if(!n.length)continue;
    const i=ws.findIndex(w=>w.length>=3&&!BQ_STOP.has(w)&&n[0].startsWith(w));if(i<0)continue;
    const nx=ws[i+1]||'',ape=n[1]&&nx&&n[1].startsWith(nx)?2:0;
    out.push({m,sc:(ws[i]===n[0]?2:1)+ape});
  }
  if(!out.length)return [];
  const top=Math.max(...out.map(o=>o.sc));return out.filter(o=>o.sc===top).map(o=>o.m);
}
const BQ_TEMA=[['ventas',/ (ventas?|vendio|vendi|vendieron|ftds?|lates?|deposit\w*) /],['llamadas',/ (llamadas?|llamo|llamaron|rmo|hablado|tiempo muerto) /],['turnos',/ (turnos?|entrada|salida|descansos?|bano|horario|llego|faltas?) /],
  ['agenda',/ (agenda|agendas|agendados?) /],['leads',/ (leads?|news?) /],['tareas',/ tareas? /],['sueldo',/ (sueldo|cobro|cobra|liquido|aguinaldo) /],['semana',/ (analisis|coaching|mejorar) /],['ficha',/ (ficha|numeros|rendimiento|resumen|como (va|viene|anda|vengo|voy)) /]];
const bqTema=t=>(BQ_TEMA.find(([,r])=>r.test(t))||[''])[0];
function bqPer(t){ // cuándo: hoy · ayer · la semana (pasada) · el mes (pasado)
  const te=todayS();
  if(/ ayer /.test(t))return {per:'dia',ref:typeof ayerDate==='function'?ayerDate():addDays(te,-1),l:'ayer'}; // el último día que se trabajó, como en home
  if(/ hoy /.test(t))return {per:'dia',ref:te,l:'hoy'};
  if(/ semana pasada /.test(t))return {per:'sem',ref:addDays(te,-7),l:'la semana pasada'};
  if(/ semana /.test(t))return {per:'sem',ref:te,l:'esta semana'};
  if(/ mes pasado /.test(t))return {per:'mes',ref:addDays(te.slice(0,8)+'01',-1),l:'el mes pasado'};
  if(/ mes /.test(t))return {per:'mes',ref:te,l:'este mes'};
  return null;
}
const BQ_PER={hoy:' hoy ',ayer:' ayer ',semana:' semana ',semana_pasada:' semana pasada ',mes:' mes ',mes_pasado:' mes pasado '};
// la frase, sin IA: quién + qué (+ cuándo) → la fila que lleva ahí
function bqFrase(q){
  const t=bqClean(q),tema=bqTema(t),per=bqPer(t),ps=bqPersonas(q),mesa=/ (mesa|equipo|todos|todas|agentes) /.test(t),rows=[],cu=per?' · '+per.l:'';
  const row=(tt,s,ic,fn)=>rows.push({t:tt,s,ic,tag:ps.length?(ps.length===1&&ps[0].id===me?'yo':'persona'):'equipo',go:fn,top:1});
  for(const m of ps.slice(0,3)){const n=m.name,id=m.id;
    if(id===me){ // lo propio
      if(tema==='ventas')row('tus ventas','yo → ventas','i-ventas',()=>bqYo('historial',me));
      else if(tema==='turnos')row('tus turnos','yo → turnos','i-turnos',()=>bqYo('turnos',me,per));
      else if(tema==='llamadas'||tema==='leads'||tema==='ficha')row(tema==='leads'?'tus leads':tema==='llamadas'?'tus llamadas':'tu resumen','yo → resumen'+cu,'i-user',()=>bqYo('inicio',me,per,tema==='leads'?'leads':''));
      continue}
    if(!bqLead()){if(tema==='ventas')row(`ventas de ${n}`,'su ficha (de un compañero se ven sus ventas)','i-ventas',()=>fichaModal(id));continue}
    if(tema==='ventas')row(`ventas de ${n}`,'yo → ventas','i-ventas',()=>bqYo('historial',id));
    else if(tema==='llamadas')row(`llamadas de ${n}`,'yo → resumen'+cu,'i-phone',()=>bqYo('inicio',id,per));
    else if(tema==='turnos'||tema==='agenda'||tema==='leads'||tema==='tareas')row(`${tema} de ${n}`,'yo → resumen → '+(tema==='agenda'?'su ':'sus ')+tema+cu,YO_EX[tema][1],()=>bqYo('inicio',id,per,tema));
    else if(tema==='semana'||(!tema&&per&&per.per==='sem'&&/ la semana de /.test(t)))row(`la semana de ${n}`,'yo → la semana','i-trend',()=>bqYo('analisis',id));
    else if(tema||per)row(`${n}${cu}`,'yo → resumen','i-user',()=>bqYo('inicio',id,per));
  }
  if(!ps.length&&mesa&&tema){
    if(tema==='ventas')row('ventas de la mesa','equipo → ventas','i-ventas',()=>go('ventas',{who:'all'}));
    else if(tema==='llamadas'&&isLeader())row('llamadas de la mesa','equipo → gestión → llamadas de hoy','i-phone',()=>bqScroll('equipo','#eqPool'));
    else if(tema==='turnos'&&isLeader())row('turnos de la mesa','equipo → gestión: el turno de cada uno','i-turnos',()=>go('equipo'));
    else if(tema==='leads'&&isLeader())row('leads de la mesa','equipo → leads','i-clientes',()=>go('clientes'));
    else if(tema==='semana'&&bqLead())row('la semana de toda la mesa','yo → la semana','i-trend',()=>{yo.mesa=true;go('analisis')});
  }
  return rows;
}
// lo que se puede encontrar: los lugares, la gente y lo que ya está cargado de banking, las guías, los snippets y las campañas
function bqIndex(){
  const it=[];
  for(const d of bqDests())if(!d.solo&&(!d.idx||d.idx()))it.push({t:d.t,s:d.s,ic:d.ic,k:d.k,tag:'pantalla',go:()=>bqDest(d)});
  for(const m of bqGente())it.push({t:m.name,s:bqLead()?'su ficha: todo lo suyo':'su ficha: sus ventas',av:m.name,k:'',tag:'persona',go:()=>bqYo('inicio',m.id)});
  if(typeof bk!=='undefined'&&bk.ok!==false){
    for(const b of bk.banks||[])it.push({t:b.name,s:`cómo paga con ${b.name}${b.country?' · '+b.country:''}`,ic:'i-bank2',k:(b.country||'')+' banco',tag:'banking',go:()=>{bkPais=b.country||bkPais;bkWay=b.id;go('banking')}});
    for(const p of bk.procs||[])it.push({t:p.name,s:'procesador de pago',ic:'i-bolt',k:'procesador',tag:'banking',go:()=>go('bkprocs')});
    for(const x of bk.methods||[]){const p=(bk.procs||[]).find(y=>y.id===x.processor_id);it.push({t:x.name,s:'método'+(p?' de '+p.name:''),ic:'i-banking',k:'metodo '+(p?p.name:''),tag:'banking',go:()=>go('bkprocs')})}
  }
  if(typeof kb!=='undefined'&&kb.ok!==false)for(const a of kb.arts||[])if(kbVisible(a))it.push({t:a.title,s:'guía del knowledgebase',ic:'i-kb',k:'guia',tag:'guía',go:()=>kbGo('art',a.id)});
  for(const s of snippets||[])it.push({t:'/'+s.shortcut,s:clip(s.title||s.body,70),ic:'i-snippets',k:(s.title||'')+' snippet',tag:'snippet',go:()=>go('snippets')});
  const desde=addDays(todayS(),-90),cs=new Map();
  for(const f of team)if(f.date>=desde&&f.camp&&!cs.has(norm(f.camp)))cs.set(norm(f.camp),f.camp);
  for(const c of cs.values())it.push({t:c,s:'campaña · sus ventas en la mesa',ic:'i-flame',k:'campana',tag:'campaña',go:()=>{const F={camp:c},a=typeof preAffs==='function'?preAffs(c):[];if(a.length===1)F.aff=a[0];go('ventas',{who:'all',f:F})}});
  return it;
}
function bqDest(d,pid,per){
  if(!d.yo){d.go();return}
  let [v,open]=d.yo;const otro=!!pid&&pid!==me;
  if(d.id==='turnos'){if(otro)v='inicio';else open=''} // la solapa turnos es solo de uno: los de otro van plegados en su resumen
  if(!otro&&d.id==='agenda_de'){go('agenda');return}
  if(!otro&&d.id==='tareas_de'){go('tareas');return}
  bqYo(v,pid,per,open||'');
}
function bqBuscar(q){
  const toks=bqToks(q);if(!toks.length)return [];
  const id=q.replace(/\s+/g,'');if(/^\d{4,}$/.test(id))return [{t:'lead '+id,s:'sus ventas en la mesa · equipo → ventas',ic:'i-cliente',tag:'lead',go:()=>go('ventas',{who:'all',f:{q:id}})}]; // un ID de lead se busca en las ventas (y nunca va a la IA)
  const fr=bqFrase(q),res=[];
  for(const x of bqIndex()){
    const tw=norm(x.t).split(/[^a-z0-9ñ]+/).filter(Boolean),kw=norm(x.k||'').split(/\s+/).filter(Boolean);let sc=0,ok=true;
    for(const w of toks){
      const a=tw.some(y=>y===w)?5:tw.some(y=>y.startsWith(w))?4:w.length>=3&&norm(x.t).includes(w)?3:kw.some(y=>y===w)?2:w.length>=3&&kw.some(y=>y.startsWith(w))?1:0;
      if(!a){ok=false;break}sc+=a;
    }
    if(ok)res.push({...x,sc:sc/toks.length+(x.tag==='pantalla'?.5:0)});
  }
  res.sort((a,b)=>b.sc-a.sc||a.t.length-b.t.length);
  const seen=new Set(fr.map(r=>norm(r.t)));
  return [...fr,...res.filter(r=>!seen.has(norm(r.t)))].slice(0,7);
}
function bqDraw(){
  const I=$('#bqI'),R=$('#bqR');if(!I||!R)return;
  const q=I.value.replace(/\s+/g,' ').trim();
  bqRows=q?bqBuscar(q):[];
  if(q.replace(/\d{4,}/g,' ').trim().length>=2&&!bqBusyQ)bqRows.push({alm:1,t:'preguntale a Almendra',s:`«${clip(q,70)}»: te lleva al lugar o te contesta`,tag:'Almendra',go:()=>bqAsk(q)});
  if(bqSel>=bqRows.length)bqSel=0;
  const rows=bqRows.map((r,i)=>`<button type="button" role="option" class="bq-o${i===bqSel?' on':''}${r.alm?' alm':''}" data-bq="${i}" aria-selected="${i===bqSel}">
    <span class="bq-i">${r.alm?'<svg class="al-ic"><use href="#i-almendra"/></svg>':r.av?avatar(r.av):`<svg class="ic" aria-hidden="true"><use href="#${r.ic||'i-list'}"/></svg>`}</span>
    <span class="bq-x"><b>${esc(r.t)}</b><span>${esc(tlView()?String(r.s||'').replace(/^yo →/,'agentes →'):r.s||'')}</span></span><span class="bq-g">${esc(r.tag||'')}</span></button>`).join('');
  R.innerHTML=(bqBusyQ?'<div class="bq-w"><svg class="al-ic"><use href="#i-almendra"/></svg>Almendra está buscando…</div>':rows)+
    `<div class="bq-h">${q?(bqBusyQ||bqRows.length>1||(bqRows.length&&!bqRows[0].alm)?'↑ ↓ para elegir · Enter para ir':bqRows.length?'no encontré un lugar con esas palabras: Enter y le pregunto a Almendra':'seguí escribiendo…'):`escribí lo que buscás: <b>nequi</b> · <b>sueldo</b> · <b>ventas de ${esc((bqGente()[0]||{name:'sofía'}).name.split(' ')[0])}</b>${isLeader()?' · <b>llamadas de mi mesa</b>':''}`}</div>`;
  const r=$('#bq').getBoundingClientRect();R.style.left=Math.max(12,Math.min(r.left,innerWidth-Math.min(560,innerWidth-24)-12))+'px';R.style.top=(r.bottom+8)+'px';
  R.hidden=false;I.setAttribute('aria-expanded','true');lowerize(R);
}
function bqClose(clear){const I=$('#bqI'),R=$('#bqR');if(!I)return;R.hidden=true;I.setAttribute('aria-expanded','false');if(clear){I.value='';I.blur()}}
function bqPick(i){const r=bqRows[i];if(!r||bqBusyQ)return;if(!r.alm)bqClose(true);r.go()}
function bqAlmendra(q){bqClose(true);almS.q=q;almS.ch={q};almendra()} // la pregunta, tal cual, a la ventana de Almendra
function bqCupo(){const te=todayS(),c=local.get('bqN',{})||{};if(c.d!==te||c.u!==me){c.d=te;c.u=me;c.n=0}if(c.n>=BQ_TOPE)return false;c.n++;local.set('bqN',c);return true}
// lo que eligió Almendra, revisado: el lugar tiene que ser uno de los que ve este rol y la persona, alguien de la mesa
function bqIr(j,q){
  const d=bqDests().find(x=>x.id===j.destino);if(!d)return false;
  const pn=norm(String(j.persona||'').trim()),soloMio=d.id==='sueldo'||(!bqLead()&&d.yo&&d.id!=='ventas'&&d.id!=='resumen'); // el sueldo es solo de uno; un agente, de otro, ve solo sus ventas
  const p=pn&&!soloMio?bqGente().find(m=>norm(m.name)===pn):null,per=BQ_PER[j.periodo]?bqPer(BQ_PER[j.periodo]):null;
  bqClose(true);bqDest(d,p?p.id:'',per);
  toast(`<b>Almendra te trajo acá:</b> ${esc(d.yo&&p?(bqLead()?d.t.replace(/^(tus|sus|su|yo: tu)\s/,''):'ventas')+' de '+p.name:d.t)}${per?' · '+esc(per.l):''}`,'ok',{ms:5000});
  return true;
}
async function bqAsk(q){
  if(bqBusyQ)return;
  const qa=String(q||'').replace(/\d{4,}/g,' ').replace(/\s+/g,' ').trim().slice(0,200); // un ID de lead no sale de Vitalis
  if(qa.length<2)return;
  let j=null;
  if(!bqNoIr&&bqCupo()){
    bqBusyQ=true;bqDraw();
    try{j=await fnPost('filtros-ia',{modo:'ir',q:qa,hoy:todayS(),datos:{soy:roleTxt(profile.role),destinos:bqDests().filter(d=>d.ia).map(d=>({id:d.id,que:d.ia})),gente:bqGente().map(m=>m.name)}},10000)}catch(e){}
    bqBusyQ=false;
    if(j&&j.f&&j.destino===undefined)bqNoIr=true; // contestó el modo viejo (filtros): la función todavía no tiene el modo ir
  }
  if(j&&typeof j.destino==='string'&&j.destino&&j.destino!=='almendra'&&bqIr(j,q))return;
  bqAlmendra(q); // pide un número, no hay un lugar o la función no contestó: que conteste Almendra
}
function bqBuild(){
  const I=$('#bqI'),R=$('#bqR'),B=$('#bq');if(!I||!R)return;
  I.addEventListener('focus',()=>{
    bqSel=0;bqDraw();
    if(!bqLoaded){bqLoaded=true; // banking y las guías se traen la primera vez que se busca (no al entrar)
      Promise.all([typeof bkLoad==='function'&&!bk.at?bkLoad():0,typeof kbLoad==='function'&&!kb.at?kbLoad():0]).then(()=>{if(document.activeElement===I)bqDraw()}).catch(()=>{})}
  });
  I.addEventListener('input',()=>{bqSel=0;bqDraw()});
  I.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(bqRows.length){bqSel=(bqSel+(e.key==='ArrowDown'?1:-1)+bqRows.length)%bqRows.length;bqDraw()}}
    else if(e.key==='Enter'){e.preventDefault();bqPick(bqSel)}
    else if(e.key==='Escape'){e.stopPropagation();bqClose(true)}
  });
  R.addEventListener('mousedown',e=>e.preventDefault()); // que el clic no le saque el foco a la caja antes de elegir
  R.addEventListener('click',e=>{const b=e.target.closest('[data-bq]');if(b)bqPick(+b.dataset.bq)});
  B.addEventListener('click',e=>{if(e.target.closest('.bq-b'))I.focus()});
  document.addEventListener('mousedown',e=>{if(!R.hidden&&!e.target.closest('#bq,#bqR'))bqClose(false)});
}
