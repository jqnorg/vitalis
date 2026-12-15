/* ============================================================
   Almendra mira la ficha del CRM y avisa SOLO si el lead está mal codificado (el dueño, 15/12/2026: "Que avise solo cuando hay
   algo mal codificado. Algo que tendría que estar en un status que no está. Por ejemplo: Se lo llamó 3 días distintos pero está en
   no answer"; antes avisaba casi por cada lead: líneas, rellamados, docs y banking dejaron de avisar).
   La extensión (crm.js `fichaExtra`, y `cmAdd` en `callLog`) lee de la ficha abierta, sin tocar nada: el Internal Sales Status
   ("NA - DAY4") y Communications (fecha y hora, línea, segundos y motivo de cada llamada; ni quién llamó ni el texto de las notas).
   Llega en `curCl.info` (`st`, `cm`). Acá se cruza, sin la IA y sin la base, el DAY del status ("el 'dia 4' es dia de contacto",
   14/12/2026) contra los días distintos con llamadas:
   - **atrasado**: se lo llamó más días antes de hoy que lo que dice el DAY. Siempre es seguro: Communications muestra 10 por página y
     lo visto es como mucho lo que hubo, nunca más.
   - "adelantado" (el DAY dice más días que los vistos) no se avisa: lo visto puede tener huecos (páginas que nadie abrió) y daría
     avisos falsos.
   Un mensaje de Almendra en el CRM (tarjeta de la extensión), una vez por lead, por día y por lo mismo.
   ============================================================ */
const almTs=s=>{const m=String(s||'').match(/^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})/);return m?new Date(+m[1].slice(0,4),+m[1].slice(5,7)-1,+m[1].slice(8,10),+m[2],+m[3]).getTime():null};
// el día de contacto del status (el dueño, 15/12/2026: "hay 'No Answer' y luego 'NA-2', 'NA-3', 'NA-4', 'NA-5'"; también "NA - DAY4")
const ALM_NA_MAX=5;
function almNaDay(st){st=String(st||'').trim();if(/^no\s*answer$/i.test(st))return 1;const m=st.match(/^na\s*-?\s*(?:day\s*)?(\d+)$/i)||st.match(/day\s*(\d+)/i);return m?+m[1]:0}
const almNaTxt=n=>n<=1?'No Answer':'NA-'+n;
function almFichaVer(info,id){ // lo mal codificado de este lead ([] = nada)
  const out=[];if(!info)return out;
  const st=String(info.st||''),day=almNaDay(st);if(!day)return out;
  const dias=[...new Set((Array.isArray(info.cm)?info.cm:[]).filter(v=>Array.isArray(v)&&v[4]==='c'&&almTs(v[0])!=null).map(v=>String(v[0]).slice(0,10)))].sort();
  if(!dias.length)return out;
  const te=todayS(),antes=dias.filter(d=>d<te).length,hoy=dias.some(d=>d>=te),total=antes+(hoy?1:0);
  if(day<antes&&day<ALM_NA_MAX&&total<=ALM_NA_MAX)out.push({k:'atras',n:total,t:`se lo llamó ${plural(total,'día distinto','días distintos')} y el status sigue en "${st.trim()}": tendría que estar en ${almNaTxt(total)}.`});
  return out;
}
function almFichaCrm(cl){
  if(!cl||!cl.info||!ready||tlView()||typeof extSocial!=='function')return;
  const L=almFichaVer(cl.info,cl.id);
  if(!L.length){if(cl.info.st&&typeof postTop==='function')try{postTop({type:'ftd-agenda-social-close',v:1,k:'alm:cl:'+String(cl.id).slice(0,40)})}catch(e){}return} // ya lo corrigió: la tarjeta vieja se va
  const te=todayS(),K='almFi.'+me,h=local.get(K,{d:'',k:[]}),ks=h.d===te?h.k:[],sig=cl.id+':'+L.map(x=>x.k+x.n).join(',')+':'+String(cl.info.st||'').trim();
  if(ks.includes(sig))return;local.set(K,{d:te,k:[...ks,sig].slice(-200)});
  const txt=L.map(x=>x.t).join(' ');
  extSocial({k:'alm:cl:'+String(cl.id).slice(0,40),lvl:'imp',title:'Almendra · mal codificado',id:`lead ${cl.id}`,kw:clip(txt,200),meta:'',btns:[['open','Ver en Vitalis'],['close','Ok',1]]});
}
let almFiT=null;const almFichaSoon=()=>{clearTimeout(almFiT);almFiT=setTimeout(()=>{try{almFichaCrm(curCl)}catch(e){}},1500)};
