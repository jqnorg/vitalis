/* ============================================================
   Almendra con herramientas (el dueño, 16/12/2026: "las respuestas son muy tontas e interpreta muy pocas"; con la captura de
   "¿quiénes tienen más ventas en todo el piso?", que contestó "no tengo datos por persona del piso": "todo esto está muy mal";
   eligió "Limitemonos hasta Haiku con herramientas. Pero mejoremoslo lo mejor posible").
   Antes a Almendra le iba una foto fija de los números (almDatos) y lo que no estaba ahí lo inventaba. Ahora ella pide lo que
   necesita: la función filtros-ia (modo agente) le pasa la pregunta a Claude Haiku 5.5 con cuatro herramientas y, cuando pide
   una, la calcula Vitalis acá con lo que ya tiene cargado (`team`, `floor`, los news del CRM, los targets) y se la devuelve.
   A la IA solo van sumas por vendedor, campaña, país, día u hora: nunca leads ni IDs (además se borra todo número de 5 cifras).
     ventas      FTDs y lates de la mesa, del piso o de todo el piso, filtrados y agrupados como pida (con el período de antes)
     conversion  los news de la mesa del CRM y cuántos depositaron, por campaña, afiliador o país (contra el período de antes)
     metas       el target de la mesa, cuánto falta, los días que quedan y el ritmo; el target propio (nunca el de otro)
     responder   la respuesta: el texto y, si sirve, una tabla
   Sigue la charla (las últimas 3 preguntas y respuestas) y cada número que dice tiene que estar en lo que pidió (almNumsOk):
   si no, se le devuelve el error una vez para que lo corrija. Tope de AG_TOPE_DIA preguntas por persona por día.
   ============================================================ */
const AG_VUELTAS=6,AG_TOPE_DIA=40,AG_PLAZO=45000; // como mucho 6 vueltas y 45 s: si no, contesta Vitalis
const AG_AGRUPA=['vendedor','mesa','campana','afiliador','pais','marca','tipo','dia','semana','mes','hora','dia_semana'];
const AG_DSEM=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const agFecha=s=>/^\d{4}-\d{2}(-\d{2})?$/.test(String(s||''))?String(s):'';
function agRango(desde,hasta){ // sin fechas: este mes hasta hoy; "AAAA-MM" es el mes entero; nunca después de hoy
  const te=todayS();let a=agFecha(desde),b=agFecha(hasta)||a;
  if(a.length===7)a+='-01';if(b.length===7)b=monthEnd(b);
  if(!a){a=(b||te).slice(0,7)+'-01';b=b||te}
  if(a>b)[a,b]=[b,a];if(b>te)b=te;if(a>b)a=b;
  const n=Math.round((parseYMD(b)-parseYMD(a))/864e5)+1,bto=addDays(a,-1);
  return {a,b,n,ba:addDays(bto,-(n-1)),bb:bto};
}
const agHay=(v,q)=>{const x=norm(String(q||'')).trim();return !x||norm(String(v||'')).includes(x)};
const agNomMesa=()=>teamInfo&&teamInfo.name||'nuestra mesa';
// el piso como en la pantalla del piso (psCalc): lo de alguien activo de la mesa o lo que ya está en las ventas de la mesa no es del piso
function agPiso(a,b){
  const mine=new Set(members.filter(m=>m.active).flatMap(m=>[norm(m.name||''),norm(m.crm_name||'')]).filter(Boolean)),got=new Set(team.map(f=>norm(f.brand)+'|'+norm(String(f.id))));
  return floor.filter(f=>f.date>=a&&f.date<=b&&!mine.has(norm(f.rep||''))&&!got.has(norm(f.brand)+'|'+norm(String(f.id))));
}
const agVal={
  vendedor:(f,m)=>m?memberName(f.uid):String(f.rep||'').trim()||'sin nombre (otra mesa)',
  mesa:(f,m)=>m?agNomMesa():String(f.desk||'').trim()||'otra mesa (sin nombre)',
  campana:f=>campTxt(f.aff,f.camp,f.country),
  afiliador:f=>String(f.aff||'').trim()||'sin afiliador',
  pais:f=>paisOf(f.country)||'sin país',
  marca:f=>f.brand||'sin marca',
  tipo:f=>isLate(f)?'late':'new',
  dia:f=>f.date,
  semana:f=>'semana del '+weekStart(f.date),
  mes:f=>f.date.slice(0,7),
  hora:f=>{const h=parseInt(f.time,10);return h>=0&&h<24?`${z(h)} h`:'sin hora'},
  dia_semana:f=>AG_DSEM[parseYMD(f.date).getDay()],
};
const AG_TIEMPO=new Set(['dia','semana','mes','hora','dia_semana']);
function agVentas(I){
  I=I||{};const R=agRango(I.desde,I.hasta),de=['mesa','piso','todo'].includes(I.de)?I.de:'mesa';
  const G=(Array.isArray(I.agrupar)?I.agrupar:[]).filter(x=>AG_AGRUPA.includes(x)).filter((x,i,A)=>A.indexOf(x)===i).slice(0,2);
  const yo=/^(yo|me|mi|mio|mia)$/.test(norm(I.vendedor||'').trim()),vq=norm(I.vendedor||'').trim(),notas=[];
  // el vendedor: el nombre exacto o el que empieza así ("Ana" no suma a "Mariana"); si son varios, se avisa
  let vend=null;if(vq&&!yo){const all=new Set([...team.map(f=>agVal.vendedor(f,true)),...floor.map(f=>agVal.vendedor(f,false))]),N=[...all];
    const ex=N.filter(n=>norm(n).trim()===vq),pre=N.filter(n=>norm(n).startsWith(vq)||norm(n).split(' ').some(w=>w===vq));
    vend=new Set(ex.length?ex:pre.length?pre:N.filter(n=>norm(n).includes(vq)));if(vend.size>1)notas.push(`"${I.vendedor}" coincide con ${vend.size} vendedores: ${[...vend].slice(0,6).join(', ')}.`)}
  const ok=(f,m)=>(yo?m&&f.uid===me:!vend||vend.has(agVal.vendedor(f,m)))&&agHay(paisOf(f.country),I.pais)&&agHay(f.aff,I.afiliador)&&agHay(camN(f.camp),I.campana)&&agHay(f.brand,I.marca)&&(!I.tipo||agVal.tipo(f)===I.tipo);
  const rows=(a,b)=>[...(de!=='piso'?team.filter(f=>f.date>=a&&f.date<=b).map(f=>[f,true]):[]),...(de!=='mesa'?agPiso(a,b).map(f=>[f,false]):[])].filter(([f,m])=>ok(f,m));
  const sum=L=>{const M=new Map();for(const [f,m] of L){const k=G.map(g=>agVal[g](f,m)).join(' | ')+(G.includes('vendedor')&&de==='todo'?(m?'|m':'|p'):'');let o=M.get(k);if(!o){o={};G.forEach(g=>o[g]=agVal[g](f,m));if(G.includes('vendedor')&&de==='todo')o.de_nuestra_mesa=m;o.ftds=0;o.lates=0;M.set(k,o)}o.ftds++;if(isLate(f))o.lates++}return M};
  const A=rows(R.a,R.b),cmp=!!I.comparar,B=cmp?rows(R.ba,R.bb):[],MA=sum(A),MB=cmp?sum(B):null;
  let F=[...MA.entries()].map(([k,o])=>{if(cmp){const b=MB.get(k);o.ftds_antes=b?b.ftds:0;o.diferencia=o.ftds-o.ftds_antes}return o});
  if(cmp)for(const [k,b] of MB)if(!MA.has(k)){const o={};G.forEach(g=>o[g]=b[g]);if('de_nuestra_mesa' in b)o.de_nuestra_mesa=b.de_nuestra_mesa;Object.assign(o,{ftds:0,lates:0,ftds_antes:b.ftds,diferencia:-b.ftds});F.push(o)}
  const temp=G.length&&AG_TIEMPO.has(G[0]);
  if(temp)F.sort((x,y)=>G[0]==='dia_semana'?((AG_DSEM.indexOf(x.dia_semana)+6)%7)-((AG_DSEM.indexOf(y.dia_semana)+6)%7):String(x[G[0]]).localeCompare(String(y[G[0]])));
  else{F.sort((x,y)=>y.ftds-x.ftds||y.lates-x.lates);
    if(G.includes('vendedor')){const sn=F.filter(o=>/^sin nombre/.test(o.vendedor));if(sn.length){F=F.filter(o=>!sn.includes(o));notas.push(`${plural(sn.reduce((t,o)=>t+o.ftds,0),'venta')} del piso no traen vendedor: no entran en la lista.`)}}
    if(G.length===1){let p=0,prev=null;F.forEach((o,i)=>{if(o.ftds!==prev){p=i+1;prev=o.ftds}o.puesto=p})}}
  if(G.includes('hora')&&I.pais)for(const o of F){const h=parseInt(o.hora,10),ph=h>=0?paisHora(h,I.pais):null;if(ph!=null&&ph!==h)o.hora_en_el_pais=`${z(ph)} h`}
  const mx=Math.max(1,Math.min(40,+I.max_filas||20));
  if(de!=='mesa'){const d0=floor.reduce((d,f)=>!d||f.date<d?f.date:d,''),d1=floor.reduce((d,f)=>f.date>d?f.date:d,'');
    if(!d0)notas.push('Vitalis todavía no vio ventas del piso.');else{if(R.a<d0||(cmp&&R.ba<d0))notas.push(`del piso hay ventas desde el ${d0}: antes no se sabe${cmp&&R.ba<d0?', así que la comparación con el período de antes no vale para el piso':''}.`);if(d1<addDays(todayS(),-6))notas.push(`la última venta del piso que vio Vitalis es del ${d1}: puede faltar lo más nuevo.`)}
    if(G.includes('vendedor'))notas.push('los vendedores del piso son el Sales Rep del CRM.')}
  const tot=L=>({ftds:L.length,lates:L.filter(([f])=>isLate(f)).length});
  return {de:{mesa:`${agNomMesa()} (nuestra mesa)`,piso:'el piso (las otras mesas, sin la nuestra)',todo:'todo el piso (todas las mesas, la nuestra incluida)'}[de],
    desde:R.a,hasta:R.b,...(cmp?{antes:{desde:R.ba,hasta:R.bb}}:{}),total:{...tot(A),...(cmp?{ftds_antes:B.length,diferencia:A.length-B.length}:{})},
    filas:G.length?F.slice(0,mx):[],...(G.length&&F.length>mx?{filas_que_no_entraron:F.length-mx}:{}),...(notas.length?{notas}:{})};
}
async function agConversion(I){
  I=I||{};const g=agRango(I.desde,I.hasta),R=almRange(g.a,g.b);await almLoad(R);
  if(!almOk(R))return {error:'no pude traer los news del CRM en este momento'};
  const por=['campana','afiliador','pais','total'].includes(I.agrupar)?I.agrupar:'campana';
  const KF={campana:TR_K.camp,afiliador:TR_K.aff,pais:TR_K.pais,total:[()=>'t',()=>'total']}[por],FK={campana:LM_FK.camp,afiliador:LM_FK.aff,pais:LM_FK.pais,total:()=>'t'}[por];
  const okR=r=>agHay(paisOf(r.country),I.pais)&&agHay(r.aff,I.afiliador)&&agHay(camN(r.camp),I.campana),okF=f=>!isArch(f.brand)&&okR(f);
  const pick=(k,a,b)=>((trC[k]||{}).rows||[]).filter(r=>{const d=regDay(r);return d>=a&&d<=b&&trMine(r)&&okR(r)});
  const GA=trGroup(pick(R.key,R.from,R.to),KF[0],KF[1]),GB=trGroup(pick(R.bkey,R.bfrom,R.bto),KF[0],KF[1]);
  const FM=lmCount(team.filter(f=>f.date>=R.from&&f.date<=R.to&&okF(f)),FK),FP=lmCount(agPiso(R.from,R.to).filter(okF),FK);
  const d10=(d,n)=>n?Math.round(d/n*100)/10:null;
  let F=[...GA.values()].map(x=>{const b=GB.get(x.k),fm=FM.get(x.k),fp=FP.get(x.k);
    return {nombre:por==='total'?'todas':x.l,news:x.n,depositaron:x.dep,de_cada_10:d10(x.dep,x.n),...(x.n<TR_MIN?{pocos_news:true}:{}),
      news_antes:b?b.n:0,de_cada_10_antes:b&&b.n>=TR_MIN?d10(b.dep,b.n):null,ftds_mesa:fm?fm.n:0,lates_mesa:fm?fm.lt:0,ftds_piso:fp?fp.n:0}});
  const o=I.orden==='conversion'?(x,y)=>(y.news>=TR_MIN)-(x.news>=TR_MIN)||(y.de_cada_10??-1)-(x.de_cada_10??-1)||y.news-x.news:I.orden==='ftds'?(x,y)=>y.ftds_mesa+y.ftds_piso-x.ftds_mesa-x.ftds_piso||y.news-x.news:(x,y)=>y.news-x.news||y.depositaron-x.depositaron;
  F.sort(o);F.forEach((x,i)=>x.puesto=i+1);
  const mx=Math.max(1,Math.min(40,+I.max_filas||15));
  return {desde:R.from,hasta:R.to,antes:{desde:R.bfrom,hasta:R.bto},agrupado_por:por,filas:F.slice(0,mx),...(F.length>mx?{filas_que_no_entraron:F.length-mx}:{}),
    notas:[`news = los leads registrados de ${agNomMesa()} (solo Novara); del piso no hay news, solo FTDs.`,`con menos de ${TR_MIN} news no alcanza para hablar de conversión.`,'el período de antes tuvo más días para que sus news depositen.',...(R.n<g.n?[`solo se miran ${R.n} días (los últimos del rango).`]:[])]};
}
function agMetas(I){
  const ym=/^\d{4}-\d{2}$/.test(String((I||{}).mes||''))?I.mes:todayS().slice(0,7),S=mesaMes(ym),mio=team.filter(f=>f.uid===me&&f.date.slice(0,7)===ym).length,ut=utOf(me,ym);
  return {mes:ym,mesa:{target:S.T||null,ftds:S.n,faltan:S.T?S.falta:null,dias_habiles_del_mes:S.tot,dias_habiles_que_quedan:S.quedan,
      ftds_por_dia_para_llegar:S.T&&S.quedan?Math.round(S.porDia*10)/10:null,cierre_al_ritmo_de_ahora:S.ritmo,donde_tendria_que_estar_hoy:S.T&&S.enCurso?S.ideal:null},
    ...(tlView()?{}:{yo:{target:ut||null,ftds:mio,faltan:ut?Math.max(0,ut-mio):null}}),notas:['el target de cada agente solo lo sabe cada uno: el de otro no está.']};
}
const AG_TOOLS={ventas:agVentas,conversion:agConversion,metas:agMetas};
function agPaso(n,I){ // lo que se ve mientras Almendra mira (una línea)
  I=I||{};
  if(n==='ventas')return `mirando las ventas ${I.de==='piso'?'del piso':I.de==='todo'?'de todo el piso':'de la mesa'}${(I.agrupar||[]).length?' por '+I.agrupar.map(x=>({campana:'campaña',pais:'país',dia_semana:'día de la semana',dia:'día'})[x]||x).join(' y '):''}…`;
  if(n==='conversion')return 'mirando los news del CRM y cuántos depositaron…';
  if(n==='metas')return 'mirando el target…';
  return 'Almendra está pensando…';
}
function agContexto(){ // lo que Almendra sabe antes de pedir nada
  const te=todayS(),d60=addDays(te,-60),cnt=(L,f)=>{const m=new Map();for(const x of L){const k=f(x);if(k)m.set(k,(m.get(k)||0)+1)}return [...m].sort((a,b)=>b[1]-a[1]).map(x=>x[0])};
  const rec=[...team,...floor].filter(f=>f.date>=d60);
  const d0=L=>L.reduce((d,f)=>!d||f.date<d?f.date:d,'');
  return {hoy:te,dia:AG_DSEM[parseYMD(te).getDay()],hora_uruguay:nowHM(),
    quien_pregunta:{nombre:memberName(me),rol:tlView()?'team leader (no vende)':isLeader()?'admin':'agente'},
    nuestra_mesa:agNomMesa(),gente_de_nuestra_mesa:sellers(team).map(m=>m.name),
    ventas_de_la_mesa_desde:d0(team)||null,ventas_del_piso_desde:d0(floor)||null,
    paises:cnt(rec,f=>paisOf(f.country)).slice(0,20),afiliadores:cnt(rec,f=>String(f.aff||'').trim()).slice(0,30),marcas:cnt(team,f=>f.brand).slice(0,6)};
}
function agLimpio(v){ // por las dudas: ningún número de 5 cifras (un ID) sale
  if(typeof v==='string')return v.replace(/\d{5,}/g,'');if(typeof v==='number')return Number.isFinite(v)&&Math.abs(v)<1e4?v:null;
  if(Array.isArray(v))return v.map(agLimpio);if(v&&typeof v==='object'){const o={};for(const [k,x] of Object.entries(v))o[agLimpio(k)]=agLimpio(x);return o}return v??null;
}
function agTope(sumar){ // AG_TOPE_DIA preguntas por persona por día
  const k='almTope.'+(me||''),t=local.get(k,{d:'',n:0}),te=todayS(),n=t.d===te?t.n:0;
  if(sumar)local.set(k,{d:te,n:n+1});return n<AG_TOPE_DIA;
}
const agFin=x=>{const s=v=>String(v??'').replace(/(^|\*\*|\()\s*·\s+/g,'$1').trim(); // "· PrudentePortexia · Chile": sin el punto colgando
  return {texto:almProlijo(clip(s(x&&x.texto),1400)),columnas:(Array.isArray(x&&x.columnas)?x.columnas:[]).slice(0,4).map(s),
    filas:(Array.isArray(x&&x.filas)?x.filas:[]).slice(0,10).map(f=>({dato:s(f&&f.dato),valores:(Array.isArray(f&&f.valores)?f.valores:[]).map(s)}))}};
// la charla con herramientas: devuelve {r} (la respuesta), {nokey} o tira un error (la app contesta entonces sin IA)
async function agPreguntar(q,hist,paso){
  const ctx=agLimpio(agContexto()),msgs=[],vistos=[ctx,q];
  for(const h of (hist||[]).slice(-3)){msgs.push({role:'user',content:h.q});msgs.push({role:'assistant',content:h.texto});vistos.push(h.texto)}
  msgs.push({role:'user',content:`Datos de hoy: ${JSON.stringify(ctx)}\n\nPregunta: ${q}`});
  let arreglos=0;const t0=Date.now();
  for(let v=0;v<AG_VUELTAS;v++){
    const falta=AG_PLAZO-(Date.now()-t0);if(falta<5000)throw new Error('tardó mucho');
    const j=await fnPost('filtros-ia',{modo:'agente',hoy:todayS(),ultima:v===AG_VUELTAS-1||falta<20000,messages:msgs},Math.min(25000,falta));
    if(j&&j.nokey)return {nokey:true};
    if(!j||!Array.isArray(j.content))throw new Error((j&&j.error)||'sin respuesta');
    msgs.push({role:'assistant',content:j.content}); // tal cual (con sus bloques de pensamiento)
    const uses=j.content.filter(c=>c&&c.type==='tool_use'),fin=uses.find(c=>c.name==='responder');
    const prueba=r=>{const t=[r.texto,...r.columnas,...r.filas.flatMap(f=>[f.dato,...f.valores])].join(' ');return almNumsOk(t,vistos)&&almSentidoOk(r.texto)};
    if(!uses.length){ // contestó con texto, sin la herramienta
      const texto=j.content.filter(c=>c&&c.type==='text').map(c=>c.text).join(' ').trim();if(!texto)throw new Error('sin respuesta');
      const r=agFin({texto});if(prueba(r))return {r};throw new Error('números que no pidió');
    }
    const res=[];
    for(const u of uses){
      if(u.name==='responder'){
        const r=agFin(u.input);if(r.texto&&prueba(r))return {r};
        if(arreglos++>=1)throw new Error('números que no pidió');
        res.push({type:'tool_result',tool_use_id:u.id,is_error:true,content:r.texto?'en la respuesta hay números que no salen de las herramientas (o diste vuelta mejor y peor). usá solo los números tal como vienen; si te falta uno, pedilo con una herramienta. después volvé a responder.':'la respuesta vino vacía: volvé a responder.'});
        continue;
      }
      const fn=AG_TOOLS[u.name];if(paso)paso(agPaso(u.name,u.input));
      let out;try{out=fn?await fn(u.input||{}):{error:'esa herramienta no existe'}}catch(e){out={error:'no se pudo calcular'}}
      out=agLimpio(out);vistos.push(out);
      res.push({type:'tool_result',tool_use_id:u.id,content:JSON.stringify(out),...(out&&out.error?{is_error:true}:{})});
    }
    msgs.push({role:'user',content:res});
    if(paso)paso('Almendra está pensando…');
  }
  throw new Error('demasiadas vueltas');
}
