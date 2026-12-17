/* ============================================================
   Almendra contesta con números (el dueño, 14/12/2026, "todo eso" sobre: "responder preguntas con números de la mesa
   (¿cómo voy contra noviembre?)"). En la ventana de Almendra: si la pregunta es de campañas (qué filtrar, qué atacar), van los
   círculos de siempre; si no, Almendra contesta en un globo y, si sirve, con una tablita (almCharla).
   Desde el 16/12/2026 Almendra pide los números que necesita con herramientas (almagente.js, filtros-ia modo agente) y sigue la
   charla. Sin IA (o si falla) las preguntas comunes las calcula Vitalis (almRegla) y se muestran igual como Almendra; una pregunta
   libre pide que pruebe con una de las comunes.
   ============================================================ */
const ALM_CAMP=/filtr|atac|sugeri|recomend|cual(es)? (llamo|busco|trabajo)|que (llamo|busco|trabajo)|que campa\w* (conviene|me conviene|hay)|campa\w* (para|que) (filtrar|llamar|trabajar)/;
// la ventana de los círculos es para "qué filtro / qué ataco"; una pregunta concreta (la que más convierte, cuántos, por qué, cuándo) la contesta Almendra con los números
const ALM_CONCRETA=/\b(mas|menos|mejor|peor|mayor|cuant\w*|cuando|por que|porque|hora|compar\w*|contra|tendencia|afiliad\w*|conver\w*|convierte)\b/;
const almEsCamp=q=>{const n=' '+norm(q)+' ';return ALM_CAMP.test(n)&&!ALM_CONCRETA.test(n)};
const ALM_EJ=['¿quién vende más en todo el piso?','¿cómo voy contra noviembre?','¿qué campaña de México convierte más?','¿a qué hora caen más FTDs?','¿cuántos lates llevo?'];
const almMes=ym=>MES[+ym.slice(5,7)-1];
const almMesAnt=(ym,n=1)=>{const d=parseYMD(ym+'-01');d.setMonth(d.getMonth()-n);return ymd(d).slice(0,7)};
// el mismo día del mes anterior (el 31 de un mes de 30 días = el 30)
const almMismoDia=(te,n=1)=>{const ym=almMesAnt(te.slice(0,7),n),fin=+monthEnd(ym).slice(8);return `${ym}-${z(Math.min(+te.slice(8),fin))}`};
function almSum(a,b){ // FTDs y lates de un tramo: míos, de la mesa y del piso
  const ok=f=>f.date>=a&&f.date<=b,M=team.filter(ok),P=floor.filter(ok); // las cuentas van con todas las marcas (como el sueldo y la mesa)
  const yo=M.filter(f=>f.uid===me);
  return {desde:a,hasta:b,yo:{ftds:yo.length,lates:yo.filter(isLate).length},mesa:{ftds:M.length,lates:M.filter(isLate).length},piso:{ftds:P.length}};
}
// tendencias de la mesa: las últimas 6 semanas, el día de la semana y la hora en que caen los FTDs (8 semanas)
function almTend(te){
  const ws=weekStart(te),ok=f=>true,sem=[]; // todas las marcas, como la mesa
  for(let i=5;i>=0;i--){const a=addDays(ws,-7*i),b=addDays(a,6),M=team.filter(f=>ok(f)&&f.date>=a&&f.date<=b);sem.push({semana_del:a,ftds:M.length,lates:M.filter(isLate).length,piso:floor.filter(f=>ok(f)&&f.date>=a&&f.date<=b).length})}
  const a8=addDays(te,-56),M=team.filter(f=>ok(f)&&f.date>=a8&&f.date<=te),D=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'],dw={},hr={};
  for(const f of M){const d=D[parseYMD(f.date).getDay()];dw[d]=(dw[d]||0)+1;const h=parseInt(f.time,10);if(h>=0&&h<24){const k=`${z(h)} h`;hr[k]=(hr[k]||0)+1}}
  return {semanas:sem,ftds_por_dia_de_la_semana_8_semanas:dw,ftds_por_hora_uruguay_8_semanas:Object.fromEntries(Object.entries(hr).sort())};
}
// ---------- Vitalis calcula, Almendra pone las palabras (el dueño, 15/12/2026: "Hay algo de lo que hace Almendra que podría hacerlo
// Vitalis sin IA?" y "Que almendra igual tenga la misma o mas participacion, aunque no este realmente detrás de lo que se está mostrando").
// Las preguntas comunes (contra otro mes, la que más…, cuántos, a qué hora) las contesta Vitalis con sus cuentas: la respuesta y la tabla
// (almRegla). A Almendra le va esa respuesta y un poco de contexto para que la diga con sus palabras; si dice un número que no le
// mandamos (almNumsOk), queda el texto de Vitalis. Todo se muestra como Almendra.
const almNumN=s=>String(+String(s).replace(',','.'));
function almNumsOk(txt,datos){ // cada número del texto tiene que estar en lo que se le mandó: si inventa o hace una cuenta, no vale
  const ok=new Set(['0','1','2','10']);
  for(const m of JSON.stringify(datos??{}).match(/\d+(?:\.\d+)?/g)||[])ok.add(almNumN(m));
  return (String(txt||'').match(/\d+(?:[.,]\d+)?/g)||[]).every(m=>ok.has(almNumN(m)));
}
// si Vitalis dijo "mejor", Almendra no puede decir "peor" (y al revés): los lates son buenos, más lates es mejor (el dueño, 15/12/2026)
function almSentidoOk(txt,base){
  const b=norm(base||''),t=norm(txt),m=/\bmejor\b/.test(b),p=/\bpeor\b/.test(b);
  if(/lates? menos[^.]{0,60}\bmejor\b|\bmejor\b[^.]{0,60}(lates? menos|menos lates?)|(mas lates?|lates? mas)[^.]{0,60}\bpeor\b|\bpeor\b[^.]{0,60}(mas lates?|lates? mas)/.test(t))return false;
  return !(m&&!p&&/\bpeor\b/.test(t))&&!(p&&!m&&/\bmejor\b/.test(t));
}
const almSumP=(a,b,pais,hm)=>{ // FTDs y lates míos y de la mesa entre a y b (de un país; hm: solo hasta esa hora)
  const ok=f=>f.date>=a&&f.date<=b&&(!pais||norm(paisOf(f.country))===norm(pais))&&(!hm||String(f.time||'')<=hm),M=team.filter(ok),yo=M.filter(f=>f.uid===me);
  return {yo:{ftds:yo.length,lates:yo.filter(isLate).length},mesa:{ftds:M.length,lates:M.filter(isLate).length}};
};
const almDif=d=>d>0?'+'+d:String(d);
const almDM=s=>`${+s.slice(8)}/${+s.slice(5,7)}`;
function almMesQ(t){ // el mes que nombra la pregunta ("noviembre", "el mes pasado"), si no es este
  const te=todayS(),ym=te.slice(0,7);
  for(let i=0;i<12;i++){if(!t.includes(' '+PRE_MES[i]+' ')&&!(i===8&&t.includes(' setiembre ')))continue;
    let y=+te.slice(0,4);if(i+1>+te.slice(5,7))y--;const m=`${y}-${z(i+1)}`;if(m!==ym)return m}
  return / (mes pasado|otro mes|mes anterior) /.test(t)?almMesAnt(ym):null;
}
function almRegla(q,R){
  const t=' '+norm(q).replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ')+' ',te=todayS(),ym=te.slice(0,7);
  const mesa=tlView()||!team.some(f=>f.uid===me)||/ (mesa|equipo|todos|vamos|venimos|estamos|llevamos|hicimos|vendimos|hacemos) /.test(t),w=mesa?'mesa':'yo';
  const quien=mesa?'la mesa':`yo (${memberName(me)})`,Q=almQue(q);
  // quién vende más (de la mesa, o de todo el piso si lo dice): la misma cuenta que usa Almendra (agVentas)
  if(/ (quien|quienes) /.test(t)&&/ (vend\w*|ventas?|ftds?|mas) /.test(t)&&!/ (menos|peor|news|convier\w*|conversion) /.test(t)){
    const de=/ piso /.test(t)?'todo':'mesa',P=almFechas(q),V=agVentas({desde:P?P.from:'',hasta:P?P.to:'',de,agrupar:['vendedor'],pais:Q.pais||'',max_filas:8}),F=V.filas;
    const lab=`del ${almDM(V.desde)} al ${almDM(V.hasta)}`;
    if(!F.length)return {r:{texto:`no hay ventas${de==='todo'?' en el piso':' de la mesa'}${Q.pais?' de '+Q.pais:''} ${lab}.`,columnas:[],filas:[]},datos:null};
    const texto=`${de==='todo'?'en todo el piso':'en la mesa'}${Q.pais?' en '+Q.pais:''} ${lab} el que más vende es **${F[0].vendedor}** con **${plural(F[0].ftds,'FTD')}**.${F[1]?` le sigue **${F[1].vendedor}** (${F[1].ftds}).`:''}`;
    return {r:{texto,columnas:['FTDs','lates'],filas:F.map(o=>({dato:o.vendedor+(de==='todo'&&o.de_nuestra_mesa?' (nuestra mesa)':''),valores:[String(o.ftds),String(o.lates)]}))},datos:null};
  }
  // de otra persona, por agente o por país como dimensión: eso lo contesta Almendra con todos los números
  if(/ (quien|quienes|agente|agentes) /.test(t)||/ (que|cual|cuales|en que) (pais|paises|dia|dias) /.test(t))return null;
  if((members||[]).some(m=>{if(m.id===me)return false;const w=norm(String(m.name||'').split(' ')[0]).trim();return w.length>2&&t.includes(' '+w+' ')}))return null;
  const obj=/ (falta\w*|target|meta|objetivo) /.test(t);
  // a qué hora caen los FTDs (8 semanas de la mesa; si nombra un país, de ese país)
  if(/ (a )?que hora | hora | horas | horario | franja /.test(t)&&!/ (cuant\w*|campa\w*|afiliad\w*|news|lates?|esta hora) /.test(t)){
    const a=addDays(te,-55),H=Array(24).fill(0);let n=0;
    for(const f of team){if(f.date<a||f.date>te||(Q.pais&&norm(paisOf(f.country))!==norm(Q.pais)))continue;const h=parseInt(f.time,10);if(h>=0&&h<24){H[h]++;n++}}
    if(!n)return {r:{texto:`no tengo FTDs${Q.pais?' de '+Q.pais:''} con hora en las últimas 8 semanas.`,columnas:[],filas:[]},datos:null};
    let b=0,bh=0;for(let h=0;h<24;h++){const v=H[h]+(H[(h+1)%24]||0);if(v>b){b=v;bh=h}}
    const ph=Q.pais?paisHora(bh,Q.pais):null,top=H.map((v,h)=>[h,v]).filter(x=>x[1]).sort((x,y)=>y[1]-x[1]).slice(0,5);
    const texto=`los FTDs${Q.pais?' de '+Q.pais:' de la mesa'} caen más de **${bh} a ${(bh+2)%24} h** (hora de Uruguay${ph!=null&&ph!==bh?`; en ${Q.pais}, de ${ph} a ${(ph+2)%24} h`:''}): **${b} de ${n}** en las últimas 8 semanas.${n<8?' son pocos FTDs: tomalo como pista.':''}`;
    const r={texto,columnas:['FTDs'],filas:top.map(([h,v])=>({dato:`${h} a ${(h+1)%24} h`,valores:[String(v)]}))};
    return {r,datos:{tipo:'a_que_hora',pais:Q.pais||null,respuesta:{texto,tabla:r.filas},ftds_por_hora_uruguay_8_semanas:Object.fromEntries(H.map((v,h)=>[`${h} h`,v]).filter(x=>x[1])),ftds_por_dia_de_la_semana_8_semanas:almTend(te).ftds_por_dia_de_la_semana_8_semanas}};
  }
  // la que más… (convierte, vende, lates, news), de un país o por afiliador
  const sup=/ (mas|mejor|peor|menos|mayor|top) /.test(t);
  if((sup||Q.por)&&/ (campa\w*|afiliad\w*|convierte|conversion|anda|rinde|vende) /.test(t)&&R&&almOk(R)){
    const por=Q.por||'ftds',P=ALM_POR[por],aff=/ afiliad/.test(t);
    let L=almCalc(R,{pais:Q.pais,all:1});
    if(aff){const m=new Map();for(const x of L){const k=x.aff||'sin afiliador',o=m.get(k)||m.set(k,{k,aff:k,camp:'',pais:Q.pais||'',news:0,dep:0,ftds:0,piso:0,lt:0,antes:0}).get(k);o.news+=x.news;o.dep+=x.dep;o.ftds+=x.ftds;o.piso+=x.piso;o.lt+=x.lt;o.antes+=x.antes}
      L=[...m.values()].map(o=>({...o,rate:o.news?o.dep/o.news:null}))}
    L.sort(P.cmp);if(/ (peor|menos) /.test(t))L=L.filter(x=>por!=='conv'||x.news>=TR_MIN).reverse();
    const lab=almLab(R),que={conv:'convierte',late:'lates tiene',news:'news trae',ftds:'vende'}[por]+(/ (peor|menos) /.test(t)?' menos':' más');
    if(!L.length){const texto=`no encontré ${aff?'afiliadores':'campañas'}${Q.pais?' de '+Q.pais:''} con news o FTDs de la mesa del ${lab}.`;return {r:{texto,columnas:[],filas:[]},datos:null}}
    const [x,y]=L,nm=v=>aff?v.aff:campTxt(v.aff,v.camp,v.pais);
    const texto=`${aff?'el afiliador':'la campaña'} que ${que}${Q.pais&&!aff?'':Q.pais?' en '+Q.pais:''} (${lab}) es **${nm(x)}**: ${P.txt(x)}.${y?` le sigue **${nm(y)}** (${P.txt(y)}).`:''}${por==='conv'&&x.news<TR_MIN?` ojo: son pocos news para hablar de conversión.`:''}`;
    const T=L.slice(0,5),r={texto,columnas:['news','de cada 10','FTDs','lates'],filas:T.map(v=>({dato:nm(v),valores:[String(v.news),de10t(v.rate),String(v.ftds+(v.piso||0)),String(v.lt)]}))};
    return {r,datos:{tipo:'la_que_mas',por:que,pais:Q.pais||null,rango:{desde:R.from,hasta:R.to,se_compara_con:`${R.bfrom} a ${R.bto}`},respuesta:{texto,tabla:r.filas},
      detalle:T.map(v=>({nombre:nm(v),news:v.news,depositaron:v.dep,de_cada_10:de10(v.rate),de_cada_10_antes:v.brate!=null?de10(v.brate):null,ftds_mesa:v.ftds,ftds_mesa_antes:v.antes,ftds_piso:v.piso,lates:v.lt,dias_hasta_el_late:v.ldias??null,hora_fuerte:v.hora!=null?`${v.hora} a ${(v.hora+2)%24} h`:null})),
      nota:'FTDs de la tabla = mesa + piso; news y de_cada_10 son de la mesa'}};
  }
  // cuántos FTDs o lates (en el rango de la pregunta; si no dice, en el mes) contra los mismos días de antes
  if(/ cuant/.test(t)&&/ (lates?|ftds?|ventas?|vend\w*|deposit\w*|depositos) /.test(t)&&!obj&&R){
    const hoy=R.from===te&&R.to===te,hm=hoy?nowHM():'',lt=/ lates? /.test(t),u=lt?'lates':'ftds',U=lt?'late':'FTD',dp=Q.pais?' de '+Q.pais:'';
    const A=almSumP(R.from,R.to,Q.pais)[w],B=almSumP(R.bfrom,R.bto,Q.pais,hm)[w]; // hoy: contra ayer hasta esta misma hora
    const lab=R.from===R.to?(R.to===te?'hoy':`el ${almDM(R.to)}`):R.from===ym+'-01'&&R.to===te?'en el mes':`del ${almDM(R.from)} al ${almDM(R.to)}`;
    const antes=hoy?'ayer a esta hora':R.n===1?'el día antes':`en los ${R.n} días de antes`;
    const texto=`${mesa?'la mesa lleva':'llevás'} **${plural(A[u],U)}**${dp} ${lab}${lt?` (de ${plural(A.ftds,'FTD')})`:A.lates?` (${plural(A.lates,'late')})`:''}. ${antes}, ${B[u]}${hoy?'.':`: ${A[u]>B[u]?(mesa?'va mejor':'vas mejor'):A[u]<B[u]?(mesa?'va peor':'vas peor'):'igual'}.`}`;
    const ca=R.from===R.to?almDM(R.to):`${almDM(R.from)} – ${almDM(R.to)}`,cb=hoy?`ayer a las ${hm}`:R.bfrom===R.bto?almDM(R.bto):`${almDM(R.bfrom)} – ${almDM(R.bto)}`;
    const r={texto,columnas:[ca,cb,'diferencia'],filas:[{dato:'FTDs',valores:[String(A.ftds),String(B.ftds),almDif(A.ftds-B.ftds)]},{dato:'lates',valores:[String(A.lates),String(B.lates),almDif(A.lates-B.lates)]}]};
    return {r,datos:{tipo:'cuantos',quien,pais:Q.pais||null,ahora:{desde:R.from,hasta:R.to,...A},antes:{desde:R.bfrom,hasta:R.bto,...B},respuesta:{texto,tabla:r.filas},semanas:almTend(te).semanas}};
  }
  // cómo voy (o cómo va la mesa) contra otro mes, al mismo día
  if(obj||((/ (contra|compar\w*|vs|versus) /.test(t)||/ (como|que tal) (voy|vengo|va|viene|vamos|venimos|estoy|estamos|ando|anda) /.test(t))&&!Q.pais&&!/ (semana\w*|hoy|ayer|campa\w*|afiliad\w*|news) /.test(t))){
    const m2=almMesQ(t)||almMesAnt(ym),d2=`${m2}-${z(Math.min(+te.slice(8),+monthEnd(m2).slice(8)))}`;
    const A=almSum(ym+'-01',te)[w],B=almSum(m2+'-01',d2)[w],E=almSum(m2+'-01',monthEnd(m2))[w],al=`al ${almDM(te)}`,bl=`al ${almDM(d2)}`;
    const S=mesaMes(ym),tg=mesa?S.T:utOf(me,ym);
    let texto=`${mesa?'la mesa va':'vas'} ${A.ftds>B.ftds?'mejor':A.ftds<B.ftds?'peor':'igual'} que en ${almMes(m2)}: ${al} ${mesa?'lleva':'llevás'} **${plural(A.ftds,'FTD')}** y ${bl} ${mesa?'tenía':'tenías'} **${B.ftds}**. ${almMes(m2)} cerró con **${E.ftds}**.`;
    if(tg)texto+=A.ftds>=tg?` el target del mes (${tg}) ya está.`:` para el target (${tg}) ${mesa?'faltan':'te faltan'} ${tg-A.ftds}.`;
    const r={texto,columnas:[al,bl,'diferencia'],filas:[{dato:'FTDs',valores:[String(A.ftds),String(B.ftds),almDif(A.ftds-B.ftds)]},{dato:'lates',valores:[String(A.lates),String(B.lates),almDif(A.lates-B.lates)]}]};
    return {r,datos:{tipo:'contra_otro_mes',quien,este_mes:{hasta:te,...A},[almMes(m2)+'_al_mismo_dia']:{hasta:d2,...B},[almMes(m2)+'_entero']:E,target_del_mes:tg||null,faltan:tg?Math.max(0,tg-A.ftds):null,
      dias_habiles_que_quedan:S.quedan,respuesta:{texto,tabla:r.filas},semanas:almTend(te).semanas}};
  }
  return null;
}
const almMd=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>'); // lo único que se toma del texto de Almendra: la negrita
// lo que escribe Almendra vuelve con mayúscula en los nombres propios (países, gente de la mesa, marcas) y en las siglas (FTDs, KYC):
// la IA a veces lo pasa todo a minúscula (el dueño, 14/12/2026: "hay mucha información que quedó fea")
let almNomRe=null,almNomSig='';
function almNombres(){
  const sig=(members||[]).length+'|'+(typeof teamInfo!=='undefined'&&teamInfo?teamInfo.name:'');if(almNomRe&&sig===almNomSig)return almNomRe;
  const S=new Map(),add=x=>{x=String(x||'').trim();if(x.length<3||!/\p{Lu}/u.test(x))return;S.set(x.toLowerCase(),x);const d=x.normalize('NFD').replace(/[\u0300-\u036f]/g,'');S.set(d.toLowerCase(),x)};
  try{(typeof PAISES!=='undefined'?PAISES:[]).forEach(add);['Brasil','Argentina','Uruguay','Ecuador','Venezuela','Bolivia','Paraguay','Honduras','Nicaragua','El Salvador','República Dominicana','Novara','Omega','Gizat','Voiso','VoiceSpin','Vitalis','Almendra','Team Matías'].forEach(add);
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
  if(C.busy&&!C.r)return `<div class="al-ch"><div class="al-me">${esc(C.q)}</div><div class="p-empty">${esc(C.paso||'Almendra está pensando…')}</div></div>`;
  const r=C.r||{},cols=(r.columnas||[]).slice(0,4),fil=(r.filas||[]).slice(0,10);
  const dv=v=>{const s=almCel(v);return `<span class="${/^\+\d/.test(s)?'up':/^[-−]\d/.test(s)?'dn':''}">${esc(s)}</span>`};
  return `<div class="al-ch"><div class="al-me">${esc(C.q)}</div>
    <div class="al-say"><svg class="al-ic"><use href="#i-almendra"/></svg><p>${almMd(r.texto||'')}</p></div>
    ${cols.length&&fil.length?`<div class="al-tb" style="grid-template-columns:auto repeat(${cols.length},minmax(70px,max-content))"><span></span>${cols.map(c=>`<span class="h">${esc(almCel(c))}</span>`).join('')}
      ${fil.map(f=>`<b>${esc(almCel(f.dato))}</b>${cols.map((_,i)=>dv((f.valores||[])[i])).join('')}`).join('')}</div>`:''}
    <p class="p-sub al-foot">Almendra, con los números de la mesa</p></div>
    <div class="al-ej">${ALM_EJ.map(x=>`<button type="button" class="chip" data-alq="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
}
const almChCache=new Map(); // pregunta (y la anterior) → respuesta, 5 min (los números cambian con cada venta)
async function almCharla(q){
  const S=almS,seq=++S.seq;S.q=q;S.R=null;S.items=[];S.busy=false;S.ch={q,busy:true,r:null,ia:false};almDraw();
  if(!S.hist||Date.now()-(S.histAt||0)>30*6e4)S.hist=[]; // la charla sigue 30 min: "¿y en México?" se entiende con la anterior
  const qa=q.replace(/\d{4,}/g,' ').replace(/\s+/g,' ').trim(),prev=S.hist.length?S.hist[S.hist.length-1].q:'';
  const k=norm(prev)+'>'+norm(qa)+'|'+team.length+'|'+floor.length,hit=almChCache.get(k);
  const listo=(r,ia)=>{if(seq!==S.seq)return;if(ia){S.hist.push({q:qa,texto:r.texto});S.hist=S.hist.slice(-3);S.histAt=Date.now()}S.ch={q,r,ia};almDraw()};
  if(hit&&Date.now()-hit.at<5*6e4)return listo(hit.r,true);
  // Almendra con herramientas (almagente.js): ella pide los números que necesita y Vitalis los calcula
  const tope=!agTope();
  if(!tope){
    agTope(true); // cuenta cada pregunta que va a la IA, salga o no
    try{const o=await agPreguntar(qa,S.hist,p=>{if(seq===S.seq&&S.ch&&S.ch.busy){S.ch.paso=p;almDraw()}});
      if(o&&o.r){almChCache.set(k,{at:Date.now(),r:o.r});return listo(o.r,true)}}catch(e){}
    if(seq!==S.seq)return;
  }
  // sin IA, sin tope o si no pudo: las preguntas comunes las calcula Vitalis (almRegla)
  let R=null;try{R=almFechas(qa)||almRange();await almLoad(R)}catch(e){}
  if(seq!==S.seq)return;
  let loc=null;try{loc=almRegla(qa,R)}catch(e){}
  listo(loc?loc.r:{texto:tope?'por hoy ya me hiciste muchas preguntas: seguimos mañana. mientras, probá con una de estas:':'esa todavía no la sé contestar. probá con una de estas preguntas:',columnas:[],filas:[]},false);
}
const almFechasSolo=q=>/^(del?|desde|entre) /.test(norm(q).replace(/[¿?¡!]/g,'').trim()+' '); // "del 1 al 12": las campañas de esas fechas
