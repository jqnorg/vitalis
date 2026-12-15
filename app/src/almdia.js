/* ============================================================
   Almendra en el día (el dueño, 14/12/2026, "todo eso" sobre: "resumen del día al abrir (cómo viene la mesa y qué campaña
   atacar primero)", "alertas cuando una campaña cae o aparecen lates para buscar, con razón" y "resumen automático de cierre
   de jornada para el chat de la mesa").
   - Avisos (almAvisos): salen de las ventas que ya están cargadas (`team` y `floor`, mesa y piso), sin pedirle nada a la base
     ni a la IA. Cae = una campaña que en los últimos 7 días vendió menos de la mitad de lo que venía (las dos semanas antes).
     Lates = una campaña con 2 o más lates en 7 días: a cuántos días del registro depositan y qué día se registraron esos.
     Cada aviso, una vez por día, como aviso de Vitalis (y por la extensión como mensaje, si hace falta).
   - Resumen del día (almDia): los números los arma Vitalis; Almendra (filtros-ia, modo dia) los pone en palabras una vez por
     día por persona (queda guardado en el navegador). Sin IA, las frases las arma Vitalis.
   - Cierre (almCierreCheck): a la hora del cierre, el Vitalis del team leader o del admin pide a Almendra (modo cierre) unos
     renglones del día y Vitalis los escribe en "Toda la mesa" (almendra_cierre_send, uno por día y mesa). Sin la función en
     la base, no se ofrece (almCierreOk).
   A la IA van sumas y nombres de campañas y de la mesa: nunca clientes ni IDs.
   ============================================================ */
const ALM_W=7; // los últimos 7 días contra los 14 de antes
function almCamps(a,b){ // las ventas de la mesa y el piso por campaña entre a y b
  const m=new Map();
  for(const f of [...team,...floor]){
    if(f.date<a||f.date>b||isArch(f.brand)||(!f.aff&&!camN(f.camp)))continue;
    const k=comboKey(f.aff,f.camp,f.country);
    const o=m.get(k)||m.set(k,{k,aff:String(f.aff||'').trim(),camp:camN(f.camp),pais:paisOf(f.country),n:0,mesa:0,lt:0,ld:[],regs:[]}).get(k);
    o.n++;if(!f.piso)o.mesa++;if(isLate(f)){o.lt++;o.ld.push(lateDays(f));o.regs.push(String(f.reg).slice(0,10))}
  }
  return m;
}
const almCN=o=>campNom(o.aff,o.camp,o.pais); // siempre con el afiliador
const almDiaN=d=>{const t=todayS(),n=Math.round((parseYMD(t)-parseYMD(d))/864e5);return n===0?'hoy':n===1?'ayer':n<7?`el ${DIAL[parseYMD(d).getDay()]}`:`el ${dm(d)}`};
function almAvisos(){
  const te=todayS(),a1=addDays(te,-(ALM_W-1)),b0=addDays(a1,-1),a0=addDays(a1,-2*ALM_W);
  const N=almCamps(a1,te),P=almCamps(a0,b0),L=[];
  for(const p of P.values()){ // cae: venía vendiendo y en 7 días vendió menos de la mitad
    const n=N.get(p.k),now=n?n.n:0,sem=p.n/2;
    if(p.n>=4&&now<=sem*.4)L.push({k:'cae:'+p.k,t:'cae',x:p,titulo:`cae ${almCN(p)}`,
      razon:`en los últimos 7 días ${now?`vendió ${plural(now,'FTD')}`:'no vendió nada'}; venía de ${nf(sem,sem%1?1:0)} por semana.`,consejo:'dejala para después: primero las que venden.',peso:sem-now});
  }
  for(const n of N.values()){ // lates: ya depositaron registrados de otros días, quedan más de esos días
    if(n.lt<2)continue;
    const d=Math.max(1,Math.round(quant(n.ld,.5))),r=[...n.regs].sort().pop(),dia=addDays(te,-d);
    L.push({k:'lt:'+n.k,t:'lates',x:n,titulo:`lates en ${almCN(n)}`,
      razon:`${n.lt} de sus ${plural(n.n,'FTD')} de la semana fueron lates, a los ${plural(d,'día')} del registro${r?` (el último, registrado ${almDiaN(r)})`:''}.`,
      consejo:`buscá a los registrados ${almDiaN(dia)}: es cuando más depositan.`,peso:n.lt*2});
  }
  for(const o of almPiso())L.push({k:'pi:'+o.k,t:'piso',x:o,titulo:`el piso vende ${almCN(o)}`,
    razon:`en 14 días el piso sacó ${plural(o.piso,'FTD')} y la mesa ${o.mesa}${o.news?`, con ${plural(o.news,'news','news')} de la mesa`:''}.${o.piso<6?' son pocos datos del piso: tomalo como pista.':''}`,
    consejo:o.hora!=null?`sus FTDs caen de ${o.hora} a ${(o.hora+2)%24} h: llamá a los news de esta campaña en esa franja.`:'llamá primero a los news de esta campaña.',peso:o.piso-o.mesa*2});
  return L.sort((a,b)=>b.peso-a.peso).slice(0,3);
}
// lo que el piso vende y la mesa no (el dueño, 14/12/2026, eligió esta idea: "me gusta. aunque actualmente tenemos pocos datos del piso"):
// 14 días, campañas con 3 o más FTDs del piso y la mesa con un tercio o menos; si se sabe, solo las que tienen news de la mesa
// (todos los news se llaman: si la mesa no recibe esa campaña no hay nada que hacer). La hora, si hay 3 FTDs del piso con hora.
function almPiso(){
  const te=todayS(),a=addDays(te,-13),M=almCamps(a,te),news=new Map();let hayCrm=false;
  try{for(const r of crmAll()){if(isArch(r.brand))continue;hayCrm=true;const d=regDay(r);if(d<a||d>te||(typeof trMine==='function'&&!trMine(r)))continue;const k=comboKey(r.aff,r.camp,r.country);news.set(k,(news.get(k)||0)+1)}}catch(e){}
  const out=[];
  for(const o of M.values()){
    const piso=o.n-o.mesa,nw=news.get(o.k)||0;
    if(piso<3||o.mesa>piso/3||(hayCrm&&!nw))continue;
    const H=Array(24).fill(0);let nh=0;for(const f of floor){if(f.date<a||f.date>te||comboKey(f.aff,f.camp,f.country)!==o.k)continue;const h=parseInt(f.time,10);if(h>=0&&h<24){H[h]++;nh++}}
    let hora=null;if(nh>=3){let b=-1;for(let h=0;h<24;h++){const v=H[h]+(H[h+1]||0);if(v>b){b=v;hora=h}}}
    out.push({...o,piso,news:nw,hora});
  }
  return out.sort((x,y)=>y.piso-y.mesa*2-(x.piso-x.mesa*2)).slice(0,2);
}
// qué campaña atacar primero: la que más vendió en la semana (mesa y piso), sin las que caen, con su hora fuerte
function almAtacar(cae){
  const te=todayS(),N=[...almCamps(addDays(te,-(ALM_W-1)),te).values()].filter(o=>!cae.has('cae:'+o.k)&&o.n>=2).sort((a,b)=>b.n-a.n||b.mesa-a.mesa);
  const o=N[0];if(!o)return null;
  let hora=null;try{const h=hourBest(o.pais);if(h)hora=h.h}catch(e){}
  return {...o,hora};
}
function almDiaDatos(){
  const te=todayS(),ym=te.slice(0,7),S=mesaMes(ym),av=almAvisos(),at=almAtacar(new Set(av.map(a=>a.k)));
  const y=typeof ayerBase==='function'?ayerBase():addDays(te,-1),yo=team.filter(f=>f.uid===me&&f.date.slice(0,7)===ym&&!isArch(f.brand));
  return {D:{nombre:first(me),rol:tlView()?'team leader':'agente',
    mes:{ftds:S.n,target:S.T||null,faltan:S.T?S.falta:null,dias_que_quedan:S.quedan,por_dia:S.T?Math.round(S.porDia*10)/10:null},
    ayer:{dia:almDiaN(y),ftds_mesa:team.filter(f=>f.date===y&&!isArch(f.brand)).length},
    yo:tlView()?null:{ftds_del_mes:yo.length,target:utOf(me,ym)||null},
    campanas:at?[{campana:campTxt(at.aff,at.camp,at.pais),ftds_semana:at.n,de_la_mesa:at.mesa,lates:at.lt,hora_fuerte:at.hora!=null?`${at.hora} a ${(at.hora+2)%24} h (hora de Uruguay)`:''}]:[],
    avisos:av.map(a=>({tipo:a.t,campana:campTxt(a.x.aff,a.x.camp,a.x.pais),razon:a.razon,consejo:a.consejo}))},av,at};
}
function almDiaLocal(X){ // las frases sin IA
  const {D,at,av}=X,m=D.mes,lt=av.find(a=>a.t==='lates');
  return {saludo:`${new Date().getHours()<13?'buen día':'buenas tardes'}, ${D.nombre}`,
    mesa:m.target?(m.faltan?`la mesa lleva **${m.ftds} de ${m.target}**: hacen falta unos **${nf(m.por_dia,m.por_dia%1?1:0)} por día**${m.dias_que_quedan?` en ${plural(m.dias_que_quedan,'día','días')}`:''}. ${D.ayer.dia}, ${plural(D.ayer.ftds_mesa,'FTD')}.`:`la mesa ya cumplió el target: **${m.ftds} de ${m.target}**.`):`la mesa lleva **${plural(m.ftds,'FTD')}** en el mes. ${D.ayer.dia}, ${plural(D.ayer.ftds_mesa,'FTD')}.`,
    atacar:at?`**${almCN(at)}**: ${plural(at.n,'FTD')} en la semana entre la mesa y el piso${at.hora!=null?`; su hora fuerte, de **${at.hora} a ${(at.hora+2)%24} h**`:''}.`:'',
    lates:lt?`**${almCN(lt.x)}**: ${lt.razon} ${lt.consejo}`:''};
}
let almD={d:'',r:null,ia:false,busy:false};
async function almDiaLoad(){ // una vez por día por persona (lo de la IA queda guardado en el navegador)
  if(!ready||almD.busy||!team.length)return;
  const te=todayS(),K='almDia.'+me,c=local.get(K,null),X=almDiaDatos(),L=almDiaLocal(X);
  if(c&&c.d===te&&c.r){ // ya se pidió hoy: la frase de la IA queda; los números de la mesa, al día. Sin IA, se reintenta a los 30 min
    Object.assign(almD,{d:te,r:c.ia?{...c.r,mesa:Date.now()-(c.at||0)>2*36e5?L.mesa:c.r.mesa}:L,ia:!!c.ia});
    if(c.ia||Date.now()-(c.at||0)<30*6e4){almDiaCard();return}
  }
  almD={d:te,r:L,ia:false,busy:true};almDiaCard();local.set(K,{d:te,r:L,ia:false,at:Date.now()}); // el intento queda: no se vuelve a pedir con cada dibujo
  let r=null;try{const j=await fnPost('filtros-ia',{modo:'dia',hoy:te,datos:X.D},14000);if(j&&typeof j.saludo==='string'&&typeof j.mesa==='string'){r=j;for(const k of ['saludo','mesa','atacar','lates'])if(typeof r[k]==='string')r[k]=almProlijo(r[k])}}catch(e){}
  const s=v=>clip(String(v||'').replace(/\s+/g,' ').trim(),320);
  if(r){almD.r={saludo:s(r.saludo)||almD.r.saludo,mesa:s(r.mesa)||almD.r.mesa,atacar:s(r.atacar)||almD.r.atacar,lates:s(r.lates)};almD.ia=true;local.set(K,{d:te,r:almD.r,ia:true,at:Date.now()})}
  almD.busy=false;almDiaCard();
}
// la tarjeta de Almendra arriba de home (opción B: el resumen y los avisos, siempre a la vista)
function almDiaCard(){
  const el=$('#iAlm');if(!el)return;
  if(!ready||cur!=='home'||!almD.r){el.hidden=true;return}
  const r=almD.r,A=almAvisos(),lt=r.lates?A.find(a=>a.t==='lates'):null,av=A.filter(a=>a!==lt); // los lates de arriba no se repiten abajo
  const blk=(h,t)=>t?`<div class="ad-b"><h4>${h}</h4><p>${almMd(almProlijo(t))}</p></div>`:'';
  el.hidden=false;
  el.innerHTML=`<div class="ad-h"><svg class="al-ic lg"><use href="#i-almendra"/></svg><span><b>Almendra</b><small>tu resumen de hoy</small></span><span class="grow"></span><button type="button" class="btn ad-q" data-act="almendra">preguntale</button></div>
    <div class="ad-s">${blk('cómo viene la mesa',r.mesa)}${blk('atacá primero',r.atacar)}${blk('lates para buscar',r.lates)}</div>
    ${av.length?`<div class="ad-al">${av.map(a=>`<div class="ad-a"><span class="dot ${a.t==='cae'?'dn':a.t==='piso'?'pi':'up'}"></span><span class="t"><b class="keep">${esc(a.titulo)}</b>: ${esc(a.razon)} ${esc(a.consejo)}</span></div>`).join('')}</div>`:''}`;
}
// los avisos, una vez por día cada uno: aviso de Vitalis y, con la extensión, como mensaje (almExtMsg)
function almAvisar(){
  if(!ready||quieto()||!team.length)return;
  const te=todayS(),w=noTrabajo(te);if(w&&w!=='falta')return;
  const hecho=local.get('almAv.'+me,{d:'',k:[]}),ks=hecho.d===te?hecho.k:[];
  const nuevos=almAvisos().filter(a=>!ks.includes(a.k));if(!nuevos.length)return;
  for(const a of nuevos){
    toast(`<b>Almendra</b> · ${esc(a.titulo)}: ${esc(a.razon)} ${esc(a.consejo)}`,a.t==='cae'?'warn':'imp');
    if(typeof almExtMsg==='function')almExtMsg(a);
  }
  local.set('almAv.'+me,{d:te,k:[...ks,...nuevos.map(a=>a.k)]});
}
setInterval(()=>{if(ready&&nowHM()>='09:05'&&nowHM()<'17:30')almAvisar()},5*6e4);

/* ---------- el cierre de Almendra en Toda la mesa ---------- */
let almCierreOk=true,almCierreBusy=false,almCierreErr=0;
function almCierreDatos(){
  const te=todayS(),ym=te.slice(0,7),S=mesaMes(ym),F=team.filter(f=>f.date===te&&!isArch(f.brand));
  const by=new Map();for(const f of F)by.set(f.uid,(by.get(f.uid)||0)+1);
  const H=[...almCamps(te,te).values()].sort((a,b)=>b.n-a.n)[0],lt=almAvisos().find(a=>a.t==='lates');
  return {dia:`${DIAL[parseYMD(te).getDay()]} ${dm(te)}`,ftds_hoy:F.length,lates_hoy:F.filter(isLate).length,
    quien_vendio:[...by].sort((a,b)=>b[1]-a[1]).map(([u,n])=>({nombre:first(u),ftds:n})),
    mes:{ftds:S.n,target:S.T||null,faltan:S.T?S.falta:null,dias_que_quedan:Math.max(0,S.quedan-1),por_dia:S.T&&S.quedan>1?Math.round(S.falta/(S.quedan-1)*10)/10:null},
    campana_del_dia:H&&H.n>=2?{campana:campTxt(H.aff,H.camp,H.pais),ftds:H.n,de_la_mesa:H.mesa}:null,
    lates_para_manana:lt?{campana:campTxt(lt.x.aff,lt.x.camp,lt.x.pais),razon:lt.razon}:null};
}
function almCierreLocal(D){
  const L=[D.ftds_hoy?`hoy la mesa hizo ${plural(D.ftds_hoy,'FTD')}${D.lates_hoy?` (${D.lates_hoy} ${D.lates_hoy===1?'late':'lates'})`:''}: ${D.quien_vendio.slice(0,8).map(x=>`${x.nombre} ${x.ftds}`).join(', ')}.`:'hoy no hubo FTDs en la mesa: mañana se recupera.'];
  const m=D.mes;L.push(m.target?(m.faltan?`el mes: ${m.ftds} de ${m.target}; faltan ${m.faltan}${m.por_dia?`, unos ${nf(m.por_dia,1)} por día`:''}.`:`el mes: ${m.ftds} de ${m.target}. ¡target cumplido!`):`el mes va ${plural(m.ftds,'FTD')}.`);
  if(D.campana_del_dia)L.push(`la campaña del día: ${D.campana_del_dia.campana}, ${plural(D.campana_del_dia.ftds,'FTD')}.`);
  if(D.lates_para_manana)L.push(`mañana, lates en ${D.lates_para_manana.campana}: ${D.lates_para_manana.razon}`);
  L.push('buen descanso.');return L.join('\n');
}
async function almCierreCheck(force){
  if(!ready||!sb||readOnly||!isLeader()||isDirector()||!almCierreOk||almCierreBusy)return;
  const te=todayS(),w=noTrabajo(te);if(w&&w!=='falta')return;
  const hm=nowHM();if(!force&&(hm<CIERRE_HM||hm>CIERRE_MAX||local.get('almCierre','')===te||Date.now()-almCierreErr<20*6e4))return; // tras un error, a los 20 min
  almCierreBusy=true;
  try{
    const D=almCierreDatos();let t='';
    try{const j=await fnPost('filtros-ia',{modo:'cierre',hoy:te,datos:D},14000);if(j&&typeof j.texto==='string')t=almProlijo(clip(j.texto.trim(),1300)).replace(/\*\*/g,'')}catch(e){}
    // los números (FTDs, quién vendió, el mes, la campaña) los escribe Vitalis; de Almendra van solo sus renglones sin números
    // (la felicitación y lo de mañana): el dueño, 15/12/2026, eligió pasar el cierre a reglas, y que se siga viendo como Almendra
    const base=almCierreLocal(D).split('\n'),fin=base.pop(),ia=t.split('\n').map(x=>x.trim()).filter(x=>x&&!/\d/.test(x)&&!/(?<![\p{L}])(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cuarenta|cincuenta|cien)(?![\p{L}])/iu.test(x)).slice(0,3);
    const txt=`almendra · cierre del ${D.dia}\n\n${[...base,...(ia.length?ia:[fin])].join('\n')}`;
    const r=await Q(sb.rpc('almendra_cierre_send',{d:te,txt}));local.set('almCierre',te);
    if(r&&!r.dup)toast('Almendra mandó el cierre del día a Toda la mesa.','ok');
  }catch(e){almCierreErr=Date.now();if(/almendra_cierre_send|function|404|PGRST202/i.test(String(e&&e.message||e)))almCierreOk=false} // sin la migración: no se ofrece
  finally{almCierreBusy=false}
}
setInterval(()=>almCierreCheck(),6e4);

/* ---------- en agenda: a qué late llamar hoy y a qué hora (el dueño, 14/12/2026: "en Agenda, sugerir a qué late llamar y a qué hora
   según cuándo suelen depositar") ----------
   De mis news de los últimos días que no depositaron (lo que ya trae crmLoad, sin pedir nada más a la base): los que hoy están
   en el día en que suelen depositar los de su campaña (o, si la campaña tiene pocos lates, los de su país), según las ventas de
   las últimas 6 semanas; con la hora fuerte de su país. Sin los que ya tienen una agenda abierta. A la IA no va nada de esto. */
const ALM_AG_MAX=5;
function almLateDias(){ // campaña y país → a cuántos días del registro depositan los lates (mediana), de las últimas 6 semanas
  const te=todayS(),a=addDays(te,-42),C=new Map(),P=new Map(),put=(m,k,v)=>{(m.get(k)||m.set(k,[]).get(k)).push(v)};
  for(const f of [...team,...floor]){if(f.date<a||isArch(f.brand)||!isLate(f))continue;const d=lateDays(f);if(d<1||d>10)continue;put(C,comboKey(f.aff,f.camp,f.country),d);put(P,norm(paisOf(f.country)),d)}
  const med=m=>new Map([...m].filter(([,v])=>v.length>=2).map(([k,v])=>[k,{d:Math.round(quant(v,.5)),n:v.length}]));
  return {C:med(C),P:med(P)};
}
function almAgenda(){
  if(typeof crm==='undefined'||!crm.ok)return [];
  const te=todayS(),S=soldIdx(),L=almLateDias(),abiertas=new Set(pend.filter(p=>!p.done).map(p=>norm(p.id||'')));
  const out=[];
  for(const r of crmAll()){
    if(isArch(r.brand)||crmOwner(r)!==me||paidCrm(r)||S.has(ckey(r.brand,r.id))||abiertas.has(norm(r.id)))continue;
    const rd=regDay(r);if(!rd||rd>=te)continue;
    const dias=Math.round((parseYMD(te)-parseYMD(rd))/864e5);if(dias<1||dias>7)continue;
    const c=L.C.get(comboKey(r.aff,r.camp,r.country)),p=L.P.get(norm(paisOf(r.country))),m=c||p;if(!m)continue;
    if(Math.abs(dias-m.d)>1)continue;
    let h=null;try{const b=hourBest(r.country);if(b)h=b.h}catch(e){}
    out.push({id:r.id,pais:paisOf(r.country),dias,m,camp:!!c,campTxt:c?campNom(r.aff,r.camp,''):'',h,peso:(c?2:1)*m.n-Math.abs(dias-m.d)});
  }
  return out.sort((a,b)=>b.peso-a.peso).slice(0,ALM_AG_MAX);
}
function almAgendaCard(){
  const el=$('#agAlm');if(!el)return;
  if(tlView()){el.hidden=true;return}
  const L=almAgenda();el.hidden=!L.length;if(!L.length)return;
  const hr=new Date().getHours();
  el.innerHTML=`<div class="ad-h"><svg class="al-ic"><use href="#i-almendra"/></svg><span><b>lates para llamar hoy</b><small>Almendra: según cuándo suelen depositar</small></span></div>
    ${L.map(x=>{const ph=x.h!=null?paisHora(x.h,x.pais):null,hora=x.h!=null?(ph!=null&&ph!==x.h?`de <b>${ph} a ${(ph+2)%24} h</b> de allá (${x.h} a ${(x.h+2)%24} h acá)`:`de <b>${x.h} a ${(x.h+2)%24} h</b>`):'';
      return `<div class="ad-g">${bandera(x.pais)}<span class="id">${esc(x.id)}</span><span class="t">registrado ${esc(almDiaN(addDays(todayS(),-x.dias)))} · ${x.camp?`los de <span class="keep">${esc(x.campTxt)}</span>`:`los de ${esc(x.pais)}`} depositan a ${plural(x.m.d,'día')}${hora?`, ${hora}`:''}${x.h!=null&&hr>=x.h&&hr<x.h+2?' · <b>es ahora</b>':''}</span><button type="button" class="btn pri" data-alag="${esc(x.id)}">agendar</button></div>`}).join('')}`;
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-alag]');if(!b||!ready)return;agendarCliente(b.dataset.alag)});
// en la extensión, Almendra solo aparece si hace falta y como un mensaje (el dueño, 14/12/2026: "que almendra aparezca en la extensión
// solo si es necesario. Como si fuera un mensaje"): un aviso nuevo, con Vitalis tapado, va como tarjeta (la clave alm: abre Vitalis con
// "Ver en Vitalis"; anda con la extensión que ya tienen, sin actualizarla)
function almExtMsg(a){if(typeof extSocial==='function'&&pageAway())extSocial({k:'alm:'+a.k.slice(0,70),lvl:a.t==='cae'?'imp':'info',title:'Almendra',id:a.titulo,kw:a.razon,meta:a.consejo,btns:[['open','Ver en Vitalis',1],['close','Ok']]})}
