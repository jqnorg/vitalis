/* ============================================================
   Almendra mira la ficha del CRM (el dueño, 14/12/2026: "quiero que puedas ayudar a mostrar clientes mal gestionados. Por ejemplo
   clientes que estén en día 4 pero solo hayan tenido 3 días de contacto"; "el 'dia 4' es dia de contacto"; "cada uno ve los clientes
   del crm. Yo quiero que analices la ficha del cliente dentro del crm"; "Vitalis también tiene que ayudar con Banking y documentos";
   y en la extensión "solo si es necesario. Como si fuera un mensaje").
   La extensión (1.39.0, crm.js `fichaExtra`, y `cmAdd` en `callLog`) lee de la ficha abierta, sin tocar nada: el Internal Sales Status
   ("NA - DAY4"), el KYC Status, el depósito y Communications (fecha y hora, línea, segundos y motivo de cada llamada; ni quién
   llamó ni el texto de las notas). Llega en `curCl.info` (`st`, `kyc`, `dep`, `cm`). Acá se cruza, sin la IA y sin la base:
   - días de contacto contra el DAY del status ("dice día 4 y se lo llamó 3 días: faltó el jueves");
   - la última vuelta sin respuesta sin todas las líneas (Omega, Gizat, Voiso);
   - rellamado antes de los 10 minutos de la vuelta anterior;
   - docs: depositó y sigue sin KYC; banking: boleto sin pagar o depósito fallido → mirar cómo paga su país.
   Con algo para decir, un mensaje de Almendra en el CRM (tarjeta de la extensión), una vez por cliente y por día y por lo mismo.
   La hora fuerte de su país va como sugerencia dentro del mensaje. Lo visto en Communications es lo que se mostró (10 por página):
   la extensión lo junta cada vez que se abre la ficha.
   ============================================================ */
const ALM_LINEAS=['omega','gizat','voiso'],ALM_RONDA=3*6e4,ALM_ESPERA=10*6e4;
const almTs=s=>{const m=String(s||'').match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})/);return m?new Date(+m[1].slice(0,4),+m[1].slice(5,7)-1,+m[1].slice(8,10),+m[2],+m[3]).getTime():null};
const almLinea=p=>({omega:'Omega',gizat:'Gizat',voiso:'Voiso'})[p]||p;
const almY=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' y '+a[a.length-1];
function almFichaVer(info,id){ // lo que Almendra tiene para decir de este cliente ([] = nada)
  const out=[];if(!info)return out;
  const C=(Array.isArray(info.cm)?info.cm:[]).filter(v=>Array.isArray(v)&&v[4]==='c'&&almTs(v[0])!=null).map(v=>({t:almTs(v[0]),d:String(v[0]).slice(0,10),p:String(v[1]||''),s:v[2],r:String(v[3]||'')})).sort((a,b)=>a.t-b.t);
  const st=String(info.st||''),day=+(st.match(/day\s*(\d+)/i)||[])[1]||0,te=todayS();
  // 1) días de contacto contra el DAY del status
  if(day>=2&&C.length){
    const dias=[...new Set(C.map(c=>c.d))].sort();
    if(dias.length<day){
      const falt=[];for(let d=dias[0];d<te&&falt.length<4;d=addDays(d,1)){const w=noTrabajo(d);if((!w||w==='falta')&&!dias.includes(d))falt.push(d)}
      out.push({k:'dia',t:`el status dice día ${day} y en Communications se ve que lo llamaron ${plural(dias.length,'día','días')}${falt.length?`: faltó ${almY(falt.map(d=>almDiaN(d)))}`:''}.`});
    }
  }
  // 2) la última vuelta sin respuesta: ¿se probaron todas las líneas?
  const rondas=[];for(const c of C){const r=rondas[rondas.length-1];if(r&&c.t-r[r.length-1].t<=ALM_RONDA)r.push(c);else rondas.push([c])}
  const ult=rondas[rondas.length-1];
  if(ult&&ult[0].d===te){
    const atendio=ult.some(c=>c.s!=null&&c.s>=20),usadas=new Set(ult.map(c=>c.p)),faltan=ALM_LINEAS.filter(l=>!usadas.has(l));
    if(!atendio&&faltan.length&&faltan.length<3)out.push({k:'lineas',t:`la última vuelta fue solo por ${almY([...usadas].filter(Boolean).map(almLinea))}: probá ${almY(faltan.map(almLinea))} antes del NA.`});
  }
  // 3) rellamado antes de los 10 minutos de la vuelta anterior (hoy)
  for(let i=1;i<rondas.length;i++){const a=rondas[i-1],b=rondas[i];if(b[0].d!==te)continue;const gap=b[0].t-a[a.length-1].t;
    if(gap<ALM_ESPERA){out.push({k:'espera',t:`a las ${hhmm(b[0].t)} se lo volvió a llamar a los ${Math.max(1,Math.round(gap/6e4))} min de la vuelta anterior: esperá 10 min después de la última línea.`});break}}
  // 4) documentos: depositó y sigue sin KYC
  const dep=parseFloat(String(info.dep||'').replace(/[^\d.,-]/g,'').replace(/,/g,''))||0,pagó=dep>0||(typeof soldOf==='function'&&!!soldOf(id));
  if(pagó&&/no\s*kyc|not\s*verified|pending|rejected/i.test(String(info.kyc||'')))out.push({k:'docs',t:`depositó y el KYC dice "${String(info.kyc).trim()}": pedile POI y POR (está en docs).`});
  // 5) banking: boleto sin pagar o depósito que falló
  if(!pagó&&/pending|failed|fail|declin/i.test(st))out.push({k:'bank',t:`está en "${st}": mirá en banking cómo paga ${paisOf((info.country||'').trim())||'su país'} y si hay fallas.`});
  return out;
}
function almFichaCrm(cl){
  if(!cl||!cl.info||!ready||tlView()||typeof extSocial!=='function')return;
  const L=almFichaVer(cl.info,cl.id);if(!L.length)return;
  const te=todayS(),K='almFi.'+me,h=local.get(K,{d:'',k:[]}),ks=h.d===te?h.k:[],sig=cl.id+':'+L.map(x=>x.k).join(',');
  if(ks.includes(sig))return;local.set(K,{d:te,k:[...ks,sig].slice(-200)});
  let tip='';try{const c=(cl.info.country||'').trim(),b=c&&hourBest(c);if(b){const ph=paisHora(b.h,c);tip=`${b.p} deposita más de ${ph!=null&&ph!==b.h?`${ph} a ${(ph+2)%24} h de allá`:`${b.h} a ${(b.h+2)%24} h`}.`}}catch(e){}
  const txt=L.map(x=>x.t).join(' ');
  extSocial({k:'alm:cl:'+String(cl.id).slice(0,40),lvl:'imp',title:'Almendra',id:`cliente ${cl.id}`,kw:clip(txt,200),meta:clip(tip,80),btns:[['open','Ver en Vitalis'],['close','Ok',1]]});
}
let almFiT=null;const almFichaSoon=()=>{clearTimeout(almFiT);almFiT=setTimeout(()=>{try{almFichaCrm(curCl)}catch(e){}},1500)};
