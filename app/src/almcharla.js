/* ============================================================
   Almendra contesta con números (el dueño, 14/12/2026, "todo eso" sobre: "responder preguntas con números de la mesa
   (¿cómo voy contra noviembre?)"). En la ventana de Almendra: si la pregunta es de campañas (qué filtrar, qué atacar), van los
   círculos de siempre; si no, Almendra contesta en un globo y, si sirve, con una tablita (almCharla).
   Los números los arma Vitalis (almDatos) de lo que ya tiene cargado (`team`, `floor`, targets, la hora de cada país): sumas
   por período, por agente, por campaña y por país. A la función filtros-ia (modo charla) van esas sumas y la pregunta: nunca
   clientes ni IDs. Sin IA, contesta lo más común sola (almSola: yo o la mesa, contra el mes pasado al mismo día).
   ============================================================ */
const ALM_CAMP=/filtr|atac|sugeri|recomend|cual(es)? (llamo|busco|trabajo)|que (llamo|busco|trabajo)|que campa\w* (conviene|me conviene|hay)|campa\w* (para|que) (filtrar|llamar|trabajar)/;
// la ventana de los círculos es para "qué filtro / qué ataco"; una pregunta concreta (la que más convierte, cuántos, por qué, cuándo) la contesta Almendra con los números
const ALM_CONCRETA=/\b(mas|menos|mejor|peor|mayor|cuant\w*|cuando|por que|porque|hora|compar\w*|contra|tendencia|afiliad\w*|conver\w*|convierte)\b/;
const almEsCamp=q=>{const n=' '+norm(q)+' ';return ALM_CAMP.test(n)&&!ALM_CONCRETA.test(n)};
const ALM_EJ=['¿cómo voy contra noviembre?','¿qué campaña de México convierte más?','¿qué afiliador anda mejor este mes?','¿a qué hora caen más FTDs?','¿cuántos lates llevo?'];
const almMes=ym=>MES[+ym.slice(5,7)-1];
const almMesAnt=(ym,n=1)=>{const d=parseYMD(ym+'-01');d.setMonth(d.getMonth()-n);return ymd(d).slice(0,7)};
// el mismo día del mes anterior (el 31 de un mes de 30 días = el 30)
const almMismoDia=(te,n=1)=>{const ym=almMesAnt(te.slice(0,7),n),fin=+monthEnd(ym).slice(8);return `${ym}-${z(Math.min(+te.slice(8),fin))}`};
function almSum(a,b){ // FTDs y lates de un tramo: míos, de la mesa y del piso
  const ok=f=>f.date>=a&&f.date<=b&&!isArch(f.brand),M=team.filter(ok),P=floor.filter(ok);
  const yo=M.filter(f=>f.uid===me);
  return {desde:a,hasta:b,yo:{ftds:yo.length,lates:yo.filter(isLate).length},mesa:{ftds:M.length,lates:M.filter(isLate).length},piso:{ftds:P.length}};
}
function almDatos(R){ // R: el rango de la pregunta, con los news del CRM ya traídos (almLoad) para el detalle por campaña, afiliador y país
  const te=todayS(),ym=te.slice(0,7),m1=almMesAnt(ym),m2=almMesAnt(ym,2),ws=weekStart(te),S=mesaMes(ym);
  const y=typeof ayerBase==='function'?ayerBase():addDays(te,-1);
  const per={
    hoy:almSum(te,te),ayer:almSum(y,y),esta_semana:almSum(ws,te),semana_pasada:almSum(addDays(ws,-7),addDays(ws,-1)),
    semana_pasada_al_mismo_dia:almSum(addDays(ws,-7),addDays(te,-7)),
    [`${almMes(ym)}_hasta_hoy`]:almSum(ym+'-01',te),[`${almMes(m1)}_al_mismo_dia`]:almSum(m1+'-01',almMismoDia(te)),
    [`${almMes(m1)}_entero`]:almSum(m1+'-01',monthEnd(m1)),[`${almMes(m2)}_al_mismo_dia`]:almSum(m2+'-01',almMismoDia(te,2)),[`${almMes(m2)}_entero`]:almSum(m2+'-01',monthEnd(m2))};
  const inM=(f,a)=>f.date.slice(0,7)===a&&!isArch(f.brand);
  const ag=a=>sellers(team.filter(f=>inM(f,a))).map(m=>{const L=team.filter(f=>f.uid===m.id&&inM(f,a));return {nombre:m.name,ftds:L.length,lates:L.filter(isLate).length}}).filter(x=>x.ftds).sort((a,b)=>b.ftds-a.ftds).slice(0,16);
  const cm=new Map();for(const f of [...team,...floor]){if(!inM(f,ym)||(!f.aff&&!camN(f.camp)))continue;const k=comboKey(f.aff,f.camp,f.country);
    const o=cm.get(k)||cm.set(k,{campana:campTxt(f.aff,f.camp,f.country),mesa:0,yo:0,piso:0,lates_mesa:0}).get(k);if(f.piso)o.piso++;else{o.mesa++;if(f.uid===me)o.yo++;if(isLate(f))o.lates_mesa++}}
  const pa=(a,b,who)=>{const m=new Map();for(const f of team){if(f.date<a||f.date>b||isArch(f.brand)||(who&&f.uid!==who))continue;const p=paisOf(f.country)||'sin país';m.set(p,(m.get(p)||0)+1)}return Object.fromEntries([...m].sort((x,y)=>y[1]-x[1]).slice(0,10))};
  const hs={};try{for(const o of [...hourBy().values()].filter(o=>o.n>=HOUR_MIN).sort((a,b)=>b.n-a.n).slice(0,8))hs[o.p]=`${o.top} a ${(o.top+2)%24} h (hora de Uruguay)`}catch(e){}
  return {
    yo:{nombre:memberName(me),rol:tlView()?'team leader (no vende)':isLeader()?'admin':'agente',target_del_mes:utOf(me,ym)||null},
    mesa:{target_del_mes:S.T||null,ftds_del_mes:S.n,faltan:S.T?S.falta:null,dias_habiles_que_quedan:S.quedan,por_dia_para_llegar:S.T?Math.round(S.porDia*10)/10:null,
      [`target_de_${almMes(m1)}`]:targets[m1]||null},
    periodos:per,
    por_agente:{[almMes(ym)]:ag(ym),[almMes(m1)]:ag(m1)},
    campanas_del_mes:[...cm.values()].sort((a,b)=>b.mesa+b.piso-a.mesa-a.piso).slice(0,10),
    paises:{esta_semana:pa(ws,te),[`${almMes(ym)}_mesa`]:pa(ym+'-01',te),[`${almMes(ym)}_yo`]:pa(ym+'-01',te,me)},
    hora_fuerte_por_pais:hs,
    ...almDetalle(R),
    tendencias:almTend(te),
    piso_vende_y_la_mesa_no_14_dias:(typeof almPiso==='function'?almPiso():[]).map(o=>({campana:campTxt(o.aff,o.camp,o.pais),ftds_piso:o.piso,ftds_mesa:o.mesa,news_mesa:o.news||null,hora_fuerte_del_piso:o.hora!=null?`${o.hora} a ${(o.hora+2)%24} h`:null,ojo:o.piso<6?'pocos datos del piso':null})),
  };
}
// el detalle para contestar en serio (el dueño, 14/12/2026: "profundiza en las preguntas. que de información realmente increíble"):
// cada campaña del rango con news, cuántos depositaron, de cada 10 contra el rango anterior, FTDs de la mesa y del piso, lates y la hora fuerte;
// y lo mismo sumado por afiliador y por país. Solo sumas: nunca clientes.
function almDetalle(R){
  if(!R||typeof almOk!=='function'||!almOk(R))return {};
  let L=[];try{L=almCalc(R,{all:1})}catch(e){return {}}
  const r1=v=>v==null?null:Math.round(v*100)/10;
  const camp=L.slice(0,25).map(x=>({campana:campTxt(x.aff,x.camp,x.pais),afiliador:x.aff||null,pais:x.pais||null,news:x.news,depositaron:x.dep,de_cada_10:r1(x.rate),de_cada_10_antes:r1(x.brate),
    ftds_mesa:x.ftds,ftds_mesa_antes:x.antes,ftds_piso:x.piso,lates:x.lt,dias_hasta_el_late:x.ldias,hora_fuerte:x.hora!=null?`${x.hora} a ${(x.hora+2)%24} h`:null}));
  const sum=key=>{const m=new Map();for(const x of L){const k=key(x)||'sin dato';const o=m.get(k)||m.set(k,{news:0,depositaron:0,news_antes:0,dep_antes:0,ftds_mesa:0,ftds_mesa_antes:0,ftds_piso:0,lates:0,campanas:0}).get(k);
      o.news+=x.news;o.depositaron+=x.dep;o.news_antes+=x.bnews;o.dep_antes+=x.bdep;o.ftds_mesa+=x.ftds;o.ftds_mesa_antes+=x.antes;o.ftds_piso+=x.piso;o.lates+=x.lt;o.campanas++}
    return Object.fromEntries([...m].sort((a,b)=>b[1].ftds_mesa+b[1].ftds_piso-a[1].ftds_mesa-a[1].ftds_piso).slice(0,15).map(([k,o])=>{
      const r={...o,de_cada_10:o.news?r1(o.depositaron/o.news):null,de_cada_10_antes:o.news_antes>=8?r1(o.dep_antes/o.news_antes):null};delete r.news_antes;delete r.dep_antes;return [k,r]}))};
  return {rango_de_la_pregunta:{desde:R.from,hasta:R.to,se_compara_con:`${R.bfrom} a ${R.bto}`,nota:'news y de_cada_10 son de la mesa (los news que registró la mesa y cuántos depositaron); el rango anterior tuvo más días para que sus news depositen'},
    campanas:camp,por_afiliador:sum(x=>x.aff),por_pais:sum(x=>x.pais)};
}
// tendencias de la mesa: las últimas 6 semanas, el día de la semana y la hora en que caen los FTDs (8 semanas)
function almTend(te){
  const ws=weekStart(te),ok=f=>!isArch(f.brand),sem=[];
  for(let i=5;i>=0;i--){const a=addDays(ws,-7*i),b=addDays(a,6),M=team.filter(f=>ok(f)&&f.date>=a&&f.date<=b);sem.push({semana_del:a,ftds:M.length,lates:M.filter(isLate).length,piso:floor.filter(f=>ok(f)&&f.date>=a&&f.date<=b).length})}
  const a8=addDays(te,-56),M=team.filter(f=>ok(f)&&f.date>=a8&&f.date<=te),D=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'],dw={},hr={};
  for(const f of M){const d=D[parseYMD(f.date).getDay()];dw[d]=(dw[d]||0)+1;const h=parseInt(f.time,10);if(h>=0&&h<24){const k=`${z(h)} h`;hr[k]=(hr[k]||0)+1}}
  return {semanas:sem,ftds_por_dia_de_la_semana_8_semanas:dw,ftds_por_hora_uruguay_8_semanas:Object.fromEntries(Object.entries(hr).sort())};
}
// sin IA: yo (o la mesa, si pregunta por la mesa o es team leader) contra el mes pasado al mismo día
function almSola(q){
  const D=almDatos(),te=todayS(),ym=te.slice(0,7),m1=almMesAnt(ym),mesa=tlView()||/ mesa | equipo | todos /.test(' '+norm(q)+' ');
  const A=D.periodos[`${almMes(ym)}_hasta_hoy`],B=D.periodos[`${almMes(m1)}_al_mismo_dia`],w=mesa?'mesa':'yo';
  const a=A[w],b=B[w],dif=(x,y)=>{const d=x-y;return d>0?'+'+d:String(d)};
  const al=`al ${+te.slice(8)}/${+te.slice(5,7)}`,bl=`al ${+B.hasta.slice(8)}/${+B.hasta.slice(5,7)}`;
  const t=`${mesa?'la mesa va':'vas'} ${a.ftds>b.ftds?'mejor':a.ftds<b.ftds?'peor':'igual'}: ${al} ${mesa?'lleva':'llevás'} **${plural(a.ftds,'FTD')}** y ${bl} ${mesa?'tenía':'tenías'} **${b.ftds}**.${a.lates?` de esos, ${a.lates} ${a.lates===1?'fue late':'fueron lates'}.`:''}`;
  return {texto:t,columnas:[al,bl,'diferencia'],filas:[{dato:'FTDs',valores:[String(a.ftds),String(b.ftds),dif(a.ftds,b.ftds)]},{dato:'lates',valores:[String(a.lates),String(b.lates),dif(a.lates,b.lates)]}]};
}
const almMd=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>'); // lo único que se toma del texto de Almendra: la negrita
// lo que escribe Almendra vuelve con mayúscula en los nombres propios (países, gente de la mesa, marcas) y en las siglas (FTDs, KYC):
// la IA a veces lo pasa todo a minúscula (el dueño, 14/12/2026: "hay mucha información que quedó fea")
let almNomRe=null,almNomSig='';
function almNombres(){
  const sig=(members||[]).length+'|'+(typeof teamInfo!=='undefined'&&teamInfo?teamInfo.name:'');if(almNomRe&&sig===almNomSig)return almNomRe;
  const S=new Map(),add=x=>{x=String(x||'').trim();if(x.length<3||!/\p{Lu}/u.test(x))return;S.set(x.toLowerCase(),x);const d=x.normalize('NFD').replace(/[\u0300-\u036f]/g,'');S.set(d.toLowerCase(),x)};
  try{(typeof PAISES!=='undefined'?PAISES:[]).forEach(add);['Brasil','Argentina','Uruguay','Ecuador','Venezuela','Bolivia','Paraguay','Honduras','Nicaragua','El Salvador','República Dominicana','Novara','Omega','Gizat','Voiso','Vitalis','Almendra','Team Matías'].forEach(add);
    for(const m of members||[]){add(m.name);const f=String(m.name||'').split(' ')[0];if(f.length>=4)add(f)}}catch(e){}
  const k=[...S.keys()].sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  almNomRe=k.length?{re:new RegExp('(?<![\\p{L}\\p{N}])('+k.join('|')+')(?![\\p{L}\\p{N}])','giu'),S}:null;almNomSig=sig;return almNomRe;
}
function almProlijo(t){
  t=String(t??'').replace(/(?<![\p{L}])ftd(s?)(?![\p{L}])/giu,(m,s)=>'FTD'+(s?'s':'')).replace(/(?<![\p{L}])(kyc|usd|crm)(?![\p{L}])/giu,m=>m.toUpperCase());
  const N=almNombres();return N?t.replace(N.re,m=>N.S.get(m.toLowerCase())||m):t;
}
const almCel=v=>almProlijo(String(v??'').replace(/\*\*/g,'').trim()); // en la tabla, el valor solo: sin asteriscos
function almCharlaHTML(C){
  if(C.busy&&!C.r)return `<div class="al-ch"><div class="al-me">${esc(C.q)}</div><div class="p-empty">Almendra está pensando…</div></div>`;
  const r=C.r||{},cols=(r.columnas||[]).slice(0,4),fil=(r.filas||[]).slice(0,10);
  const dv=v=>{const s=almCel(v);return `<span class="${/^\+\d/.test(s)?'up':/^[-−]\d/.test(s)?'dn':''}">${esc(s)}</span>`};
  return `<div class="al-ch"><div class="al-me">${esc(C.q)}</div>
    <div class="al-say"><svg class="al-ic"><use href="#i-almendra"/></svg><p>${almMd(r.texto||'')}</p></div>
    ${cols.length&&fil.length?`<div class="al-tb" style="grid-template-columns:auto repeat(${cols.length},minmax(70px,max-content))"><span></span>${cols.map(c=>`<span class="h">${esc(almCel(c))}</span>`).join('')}
      ${fil.map(f=>`<b>${esc(almCel(f.dato))}</b>${cols.map((_,i)=>dv((f.valores||[])[i])).join('')}`).join('')}</div>`:''}
    <p class="p-sub al-foot">${C.ia?'lo dice Almendra con los números de Vitalis':'Almendra no está conectada: lo armó Vitalis con los números'}</p></div>
    <div class="al-ej">${ALM_EJ.map(x=>`<button type="button" class="chip" data-alq="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
}
const almChCache=new Map(); // pregunta → respuesta, 5 min (los números cambian con cada venta)
async function almCharla(q){
  const S=almS,seq=++S.seq;S.q=q;S.R=null;S.items=[];S.busy=false;S.ch={q,busy:true,r:null,ia:false};almDraw();
  const qa=q.replace(/\d{4,}/g,' ').replace(/\s+/g,' ').trim(),k=norm(qa)+'|'+team.length+'|'+floor.length,hit=almChCache.get(k);
  if(hit&&Date.now()-hit.at<5*6e4){S.ch={q,r:hit.r,ia:true};almDraw();return}
  let r=null;
  let R=null;try{R=almFechas(qa)||almRange();await almLoad(R)}catch(e){} // los news del CRM del rango (los mismos que usa la ventana de campañas)
  if(seq!==S.seq)return;
  try{const j=await fnPost('filtros-ia',{modo:'charla',q:qa,hoy:todayS(),datos:almDatos(R)},16000);
    if(j&&typeof j.texto==='string'&&j.texto.trim())r={texto:almProlijo(clip(j.texto.trim(),1400)),columnas:Array.isArray(j.columnas)?j.columnas.map(String):[],filas:Array.isArray(j.filas)?j.filas:[]}}catch(e){}
  if(seq!==S.seq)return;
  if(r)almChCache.set(k,{at:Date.now(),r});
  S.ch={q,r:r||almSola(q),ia:!!r};almDraw();
}
const almFechasSolo=q=>/^(del?|desde|entre) /.test(norm(q).replace(/[¿?¡!]/g,'').trim()+' '); // "del 1 al 12": las campañas de esas fechas
