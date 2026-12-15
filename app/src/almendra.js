/* ============================================================
   Almendra · tu ayudante de campañas (el dueño, 14/12/2026: "necesito que me sugiera campañas y afiliadores, entre determinadas
   fechas y que me de razones", "que vitalis pueda mostrar esa información de manera más gráfica" y "quiero que la IA sea una
   entidad dentro del sistema. Que se llame Almendra, que tenga un ícono de almendra"). Eligió el diseño D entre seis: círculos
   con la ficha al lado. En el menú, arriba de agenda (#navAlm). Una ventana: la pregunta y las fechas arriba; a la izquierda
   los círculos (x = news, y = de cada 10 depositan, tamaño = lates, color = qué hacer) y la lista numerada; a la derecha la
   ficha de la campaña tocada (la razón de Almendra, 4 datos, un consejo, el mínimo y qué ve). En pantalla angosta se apila.
   Los números salen de lo que ya hay (crm_clients con trFetch, `team` y `floor`), cada campaña contra el rango anterior del
   mismo largo. Almendra (filtros-ia, modo razones) escribe el porqué: le van campañas y números, nunca clientes.
   El orden y el color los pone siempre Vitalis (almCalc, almVer); de Almendra solo se toman las razones que
   coinciden (15/12/2026). Sin la función o sin clave, las frases las arma la app (almLocal), igual como Almendra.
   ============================================================ */
let almS={q:'',R:null,items:[],sel:0,ia:false,seq:0,busy:false,ch:null},almApi=null;
const ALM_V={ya:['filtrá ya','ok'],lates:['hay lates para buscar','acc'],despues:['dejala para después','dim']};
const ALM_MAX=6;
const almDays=(a,b)=>Math.round((parseYMD(b)-parseYMD(a))/864e5)+1;
function almRange(desde,hasta){
  const te=todayS();let a=desde,b=hasta||desde;
  if(a&&a.length===7)a+='-01';if(b&&b.length===7)b=monthEnd(b);
  if(!a){a=te.slice(0,7)+'-01';b=te}
  if(a>b)[a,b]=[b,a];if(b>te)b=te;if(a>b)a=b;
  const n=Math.min(almDays(a,b),92);a=addDays(b,-(n-1));
  const bto=addDays(a,-1),bfrom=addDays(bto,-(n-1));
  return {from:a,to:b,bfrom,bto,n,key:'al:'+a+'|'+b,bkey:'al:'+bfrom+'|'+bto};
}
const almLab=R=>R.from===R.to?dm(R.from):R.from.slice(0,7)===R.to.slice(0,7)?`${+R.from.slice(8)} – ${+R.to.slice(8)} ${MES[+R.to.slice(5,7)-1].slice(0,3)}`:`${dm(R.from)} – ${dm(R.to)}`;
function almFechas(q){ // "del 1 al 12 de diciembre", "desde el 3", y lo de Ventas (esta semana, el mes pasado, noviembre…)
  const t=' '+norm(q).replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ')+' ',te=todayS();
  const mes=s=>{const i=PRE_MES.indexOf(s==='setiembre'?'septiembre':s);if(i<0)return null;let y=+te.slice(0,4);if(i+1>+te.slice(5,7))y--;return `${y}-${z(i+1)}`};
  let m=t.match(/ del? (\d{1,2}) (?:al?|hasta(?: el)?) (\d{1,2})(?: de ([a-z]+))? /);
  if(m&&!/ h(s|oras?)? /.test(t.slice(m.index+m[0].length-1,m.index+m[0].length+6))){const ym=(m[3]&&mes(m[3]))||te.slice(0,7),fin=+monthEnd(ym).slice(8),d1=Math.min(fin,Math.max(1,+m[1])),d2=Math.min(fin,Math.max(1,+m[2]));if(+m[1]<=31&&+m[2]<=31)return almRange(`${ym}-${z(d1)}`,`${ym}-${z(d2)}`)}
  m=t.match(/ desde el (\d{1,2})(?: de ([a-z]+))? /);
  if(m&&+m[1]>=1&&+m[1]<=31){const ym=(m[2]&&mes(m[2]))||te.slice(0,7);return almRange(`${ym}-${z(Math.min(+m[1],+monthEnd(ym).slice(8)))}`,te)}
  const O={marcas:[],afs:[],camps:[],paises:[],gente:[]},{F}=preAplicar(preLocal(q,O),O);
  return F.desde?almRange(F.desde,F.hasta):null;
}
const paisHora=(h,pais)=>{const tz=TZ[norm(paisOf(pais)).trim()];if(!tz)return null;try{const d=new Date();d.setHours(h,0,0,0);return +new Intl.DateTimeFormat('es-UY',{hour:'2-digit',hour12:false,timeZone:tz}).format(d)%24}catch(e){return null}};
async function almLoad(R,force){
  for(const k of Object.keys(trC))if(k.startsWith('al:')&&k!==R.key&&k!==R.bkey&&!trC[k].busy)delete trC[k]; // solo el rango de ahora (cada uno pesa)
 await Promise.all([trFetch(R.key,R.from,R.to,force,60e3),trFetch(R.bkey,R.bfrom,R.bto,force,30*6e4),trInfoLoad()])}
const almOk=R=>!!(trC[R.key]&&trC[R.key].ok&&trC[R.bkey]&&trC[R.bkey].ok);
function almCalc(R,Q){ // las campañas del rango con sus números, de la que más vende a la que menos (Q: el país y el orden que pidió la pregunta)
  const inR=d=>d>=R.from&&d<=R.to,inB=d=>d>=R.bfrom&&d<=R.bto,[kf,lf]=TR_K.camp,K=LM_FK.camp;
  const G=trGroup(((trC[R.key]||{}).rows||[]).filter(r=>inR(regDay(r))&&trMine(r)),kf,lf);
  const B=trGroup(((trC[R.bkey]||{}).rows||[]).filter(r=>inB(regDay(r))&&trMine(r)),kf,lf);
  const F=team.filter(f=>inR(f.date)&&!isArch(f.brand)),P=floor.filter(f=>inR(f.date)&&!isArch(f.brand)),FB=team.filter(f=>inB(f.date)&&!isArch(f.brand));
  const FM=lmCount(F,K),FP=lmCount(P,K),FMB=lmCount(FB,K),hrs=new Map(),late=new Map();
  for(const f of [...F,...P]){const h=parseInt(f.time,10);if(!(h>=0&&h<24))continue;const k=K(f);let a=hrs.get(k);if(!a)hrs.set(k,a=Array(24).fill(0));a[h]++}
  for(const f of F)if(isLate(f)){const k=K(f);(late.get(k)||late.set(k,[]).get(k)).push(lateDays(f))}
  const keys=new Set([...G.keys(),...FM.keys(),...FP.keys()]),L=[];
  for(const k of keys){
    const g=G.get(k),b=B.get(k),fm=FM.get(k),fp=FP.get(k),fb=FMB.get(k),src=g&&g.r0||fm&&fm.f||fp&&fp.f;if(!src)continue;
    const x={k,aff:String(src.aff||'').trim(),camp:camN(src.camp),pais:paisOf(src.country),news:g?g.n:0,dep:g?g.dep:0,bnews:b?b.n:0,bdep:b?b.dep:0,
      ftds:fm?fm.n:0,lt:fm?fm.lt:0,piso:fp?fp.n:0,antes:fb?fb.n:0};
    if(!x.camp&&!x.aff)continue;
    x.rate=x.news?x.dep/x.news:null;x.brate=x.bnews>=8?x.bdep/x.bnews:null;
    const H=hrs.get(k);if(H){let best=-1,bi=null;for(let h=0;h<24;h++){const v=H[h]+(H[h+1]||0);if(v>best){best=v;bi=h}}x.hora=best>0?bi:null}else x.hora=null;
    const ld=late.get(k);x.ldias=ld&&ld.length?Math.round(quant(ld,.5)):null;
    x.score=x.ftds*2+x.piso+x.dep*2+x.lt+(x.rate!=null&&x.brate!=null&&x.rate>x.brate?2:0);
    if(x.news>=TR_MIN||x.ftds+x.piso>=2)L.push(x);
  }
  const M=Q&&Q.pais?L.filter(x=>norm(x.pais)===norm(Q.pais)):L;
  M.sort((a,b)=>b.score-a.score||b.news-a.news);if(Q&&Q.por)M.sort(ALM_POR[Q.por].cmp);
  return M.slice(0,Q&&Q.all?40:ALM_MAX);
}
// lo que pide la pregunta (el dueño, 14/12/2026: "cual es la campaña con mas conversión de méxico" mostraba todas): el país y por qué ordenar
const ALM_POR={
  conv:{re:/conver|convierte|deposita|de cada 10/,cmp:(a,b)=>(b.news>=TR_MIN)-(a.news>=TR_MIN)||(b.rate??-1)-(a.rate??-1)||b.ftds-a.ftds,txt:x=>x.news?`${de10t(x.rate)} de cada 10 news depositan (${x.dep} de ${x.news})`:'sin news en estas fechas'},
  late:{re:/late/,cmp:(a,b)=>b.lt-a.lt||b.ftds-a.ftds,txt:x=>`${plural(x.lt,'late')} de ${plural(x.ftds,'FTD')}`},
  news:{re:/\bnews\b|registr|trafico|leads?\b/,cmp:(a,b)=>b.news-a.news,txt:x=>plural(x.news,'news','news')},
  ftds:{re:/ftd|vend|venta|deposito|sac/,cmp:(a,b)=>b.ftds+b.piso-a.ftds-a.piso||b.ftds-a.ftds,txt:x=>`${plural(x.ftds,'FTD')} de la mesa${x.piso?` y ${x.piso} del piso`:''}`},
};
function almQue(q){
  const n=' '+norm(q||'')+' ';let pais='';
  for(const p of (typeof PAISES!=='undefined'?PAISES:[]))if(n.includes(' '+norm(p)+' ')||n.includes(' '+norm(p)+'?')){pais=p;break}
  const sup=/\b(mas|mejor|peor|menos|mayor|top)\b/.test(n);let por='';
  if(sup)for(const k of ['conv','late','news','ftds'])if(ALM_POR[k].re.test(n)){por=k;break}
  return {pais,por};
}
const de10=v=>v==null?null:Math.round(v*100)/10;
const de10t=v=>v==null?'—':nf(de10(v),de10(v)%1?1:0);
function almVer(x){ // qué hacer, sin IA
  const tot=x.ftds+x.piso;
  if((tot>=3&&(x.rate==null||x.brate==null||x.rate>=x.brate))||(x.dep>=2&&x.brate!=null&&x.rate>=x.brate*1.3))return 'ya';
  if(x.lt>=2&&x.lt*2>=x.ftds)return 'lates';
  return 'despues';
}
function almLocal(x){ // la razón, el consejo y la línea corta, sin IA
  const v=almVer(x),cmp=x.rate!=null&&x.brate!=null?(x.rate>=x.brate*1.8&&x.brate>0?'el doble que antes':x.rate>x.brate?'mejor que antes':x.rate<x.brate?'peor que antes':'igual que antes'):'';
  let razon,consejo,corto;
  if(v==='ya'){razon=`${x.news?`de cada 10 news depositan ${de10t(x.rate)}${x.brate!=null?` (antes ${de10t(x.brate)})`:''}. `:''}la mesa sacó ${plural(x.ftds,'FTD')}${x.piso?` y el piso ${x.piso}`:''} en estos días.`;
    consejo=x.hora!=null?`filtrala ahora y llamá sobre todo de ${x.hora} a ${(x.hora+2)%24} h.`:'filtrala ahora, mientras vende.';corto=[cmp,x.lt?plural(x.lt,'late'):plural(x.ftds+x.piso,'FTD')].filter(Boolean).join(' · ')}
  else if(v==='lates'){razon=`${x.lt} de sus ${plural(x.ftds,'FTD')} fueron lates${x.ldias?`, ${plural(x.ldias,'día')} después del registro`:''}: los news de días anteriores todavía pueden depositar.`;
    consejo=`llamá primero a los registrados hace ${x.ldias&&x.ldias>1?`${x.ldias-1} o ${x.ldias}`:'1 o 2'} días: es cuando más depositan.`;corto=`${plural(x.news,'news','news')} · ${x.lt} de ${x.ftds} depositan otro día`}
  else{razon=x.antes>x.ftds?`bajando: ${plural(x.ftds,'FTD')} contra ${x.antes} antes.`:x.news?`pocos depósitos: ${x.dep} de ${plural(x.news,'news','news')}.`:'casi sin news de la mesa en estos días.';
    consejo='dejala para cuando termines con las otras.';corto=x.antes>x.ftds?`bajando: ${plural(x.ftds,'FTD')} contra ${x.antes} antes`:`${x.dep} de ${plural(x.news,'news','news')} depositaron`}
  return {v,razon,consejo,corto};
}
const almName=x=>campNom(x.aff,x.camp,x.pais); // siempre con el afiliador
function almChart(items,sel){ // los círculos: x = news, y = de cada 10 depositan, tamaño = lates
  const W=560,H=330,l=46,r=24,t=18,b=44,mx=Math.max(4,...items.map(x=>x.news))*1.15,my=Math.min(10,Math.max(4,Math.ceil(Math.max(...items.map(x=>de10(x.rate)||0))+.5)));
  const X=v=>l+36+(W-l-r-72)*v/mx,Y=v=>H-b-(H-t-b)*v/my,mlt=Math.max(1,...items.map(x=>x.lt));
  let g='';for(let v=0;v<=my;v++)g+=`<line x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}" class="al-gl"/><text x="${l-12}" y="${Y(v)+4}" class="al-ax" text-anchor="end">${v}</text>`;
  const dots=items.map((x,i)=>({x,i})).sort((a,b)=>b.x.lt-a.x.lt).map(({x,i})=>{const R=14+20*Math.sqrt(x.lt/mlt),cx=X(x.news),cy=Y(de10(x.rate)||0);
    return `<g class="al-dot al-${x.v}${i===sel?' on':''}" data-ali="${i}" tabindex="0" role="button" aria-label="${esc(almName(x))}"><circle cx="${cx}" cy="${cy}" r="${R}"/><text x="${cx}" y="${cy+5}" text-anchor="middle">${i+1}</text></g>`}).join('');
  return `<svg class="al-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="cada círculo es una campaña">${g}
    <text x="${(W+l)/2}" y="${H-12}" class="al-ax" text-anchor="middle">más news →</text>
    <text transform="translate(16 ${(H-b+t)/2}) rotate(-90)" class="al-ax" text-anchor="middle">de cada 10, depositan →</text>${dots}</svg>`;
}
function almFicha(x){
  const [vl,vc]=ALM_V[x.v],i=trInfoOf(x.aff,x.camp,x.pais)||(typeof infoOf==='function'?infoOf(x.aff,x.camp,x.pais):null);
  const ph=x.hora!=null?paisHora(x.hora,x.pais):null;
  const d=(n,s)=>`<div class="al-d"><b>${n}</b><span>${s}</span></div>`;
  return `<div class="al-fh">${bandera(x.pais)}<b class="keep">${esc(campTxt(x.aff,x.camp,x.pais))}</b><span class="chip al-v ${vc}">${vl}</span></div>
    <div class="al-say"><svg class="al-ic"><use href="#i-almendra"/></svg><p>${esc(x.razon)}</p></div>
    <div class="al-ds">${d(x.news?`${de10t(x.rate)} <small>de cada 10</small>`:'—',`depositan${x.brate!=null?` (antes ${de10t(x.brate)})`:''}`)}
      ${d(x.ftds?`${x.lt} <small>de ${plural(x.ftds,'FTD')}</small>`:'—',`fueron lates${x.ldias?`, ${plural(x.ldias,'día')} después`:''}`)}
      ${d(x.hora!=null?(ph!=null&&ph!==x.hora?`${ph} a ${(ph+2)%24} h de ${esc(x.pais)} <small>(${x.hora} a ${(x.hora+2)%24} h acá)</small>`:`${x.hora} a ${(x.hora+2)%24} h`):'—','la hora en que más depositan')}
      ${d(x.news?plural(x.news,'news','news'):'sin news',x.ftds+x.piso?`la mesa sacó ${x.ftds} de ${x.ftds+x.piso}${x.piso?'; el resto, el piso':''}`:'sin FTDs en estos días')}</div>
    <p class="al-tip">💡 ${esc(x.consejo)}</p>
    ${i&&(i.min_amount||i.ad_text)?`<p class="al-ad">${i.min_amount?`mínimo <b class="keep">${esc(i.min_amount)}</b>`:''}${i.min_amount&&i.ad_text?' · ':''}${i.ad_text?`qué ve: <span class="keep">"${esc(clip(i.ad_text,140))}"</span>`:''}</p>`:'<p class="al-ad dim">sin el anuncio cargado</p>'}`;
}
function almDraw(){
  if(!almApi)return;const S=almS,box=almApi.q('#alBody'),lab=almApi.q('#alR'),bt=almApi.q('#alF .btn');if(!box)return;if(bt)bt.classList.toggle('busy',!!S.busy); // sin disabled: el foco se iría de la ventana y Escape no la cerraría
  if(lab){lab.textContent=S.R&&!S.ch?almLab(S.R)+(S.Q&&S.Q.pais?' · '+S.Q.pais:''):'';lab.hidden=!!S.ch}
  if(S.ch){box.innerHTML=almCharlaHTML(S.ch);return} // una pregunta que no es de campañas: Almendra contesta (almcharla.js)
  if(S.busy&&!S.items.length){box.innerHTML='<div class="p-empty">Almendra está mirando los números…</div>';return}
  if(!S.items.length){box.innerHTML=`<div class="p-empty">${S.err||`Sin campañas${S.Q&&S.Q.pais?' de '+esc(S.Q.pais):''} con news o FTDs de la mesa en estas fechas. Probá con más días.`}</div>`;return}
  const sel=Math.min(S.sel,S.items.length-1),x=S.items[sel];
  const P=S.Q&&S.Q.por?ALM_POR[S.Q.por]:null,top=S.items[0]; // la respuesta corta arriba: la que pidió y su número
  const ans=P&&top?`<div class="al-say al-ans"><svg class="al-ic"><use href="#i-almendra"/></svg><p><b class="keep">${esc(almName(top))}</b>: ${esc(P.txt(top))}.${S.items.length>1?` le sigue <b class="keep">${esc(almName(S.items[1]))}</b> (${esc(P.txt(S.items[1]))}).`:''}</p></div>`:'';
  box.innerHTML=ans+`<div class="al-g"><div class="al-l"><div class="al-ch">${almChart(S.items,sel)}</div>
      <p class="p-sub al-cap">cada círculo es una campaña · más grande = más lates · tocá uno</p>
      <ol class="al-li">${S.items.map((y,i)=>`<li data-ali="${i}" class="${i===sel?'on':''}" tabindex="0"><span class="al-n al-${y.v}">${i+1}</span><span><b class="keep">${esc(almName(y))}</b><span class="dim"> — ${esc(y.corto)}</span></span></li>`).join('')}</ol></div>
    <div class="al-f al-f-${x.v}">${almFicha(x)}</div></div>
    <p class="p-sub al-foot">el orden y las razones son de Almendra${S.busy?' · pensando…':''} · contra ${esc(dm(S.R.bfrom))} – ${esc(dm(S.R.bto))}</p>`;
}
const almCache=new Map(); // pregunta + rango → lo que dijo Almendra, 10 min (abrir y cerrar no vuelve a preguntar)
async function almAsk(q){
  const S=almS;if(S.busy&&Date.now()-(S.at||0)<2500)return;S.at=Date.now();const seq=++S.seq;S.q=String(q||'').trim().slice(0,200);
  S.ch=null;S.R=(S.q&&almFechas(S.q))||S.R||almRange();S.busy=true;S.err='';S.items=[];S.sel=0;S.ia=false;almDraw();
  const R=S.R;await almLoad(R);if(seq!==S.seq)return;
  if(!almOk(R)){S.busy=false;S.err='No pude traer los news del CRM. Probá de nuevo en un rato.';almDraw();return}
  const Q=almQue(S.q);S.Q=Q;
  let L=almCalc(R,Q).map(x=>Object.assign(x,almLocal(x)));S.items=L;almDraw();
  const ck=R.key+'|'+L.map(x=>x.k+':'+x.news+':'+x.ftds+':'+x.piso).join(','),hit=almCache.get(ck);
  if(hit&&Date.now()-hit.at<10*6e4){const sel=(S.items[S.sel]||{}).k;S.items=hit.items.map(h=>Object.assign(L.find(x=>x.k===h.k)||{},h)).filter(x=>x.k);S.ia=true;S.sel=Math.max(0,S.items.findIndex(x=>x.k===sel));if(Q.por){S.items.sort(ALM_POR[Q.por].cmp);S.sel=0}S.busy=false;almDraw();return}
  if(L.length){
    try{
      const filas=L.map(x=>({campana:campTxt(x.aff,x.camp,x.pais),pais:x.pais,veredicto:x.v,news:x.news,dep_de_10:de10(x.rate),antes_de_10:de10(x.brate),ftds_mesa:x.ftds,ftds_piso:x.piso,lates:x.lt,ftds_antes:x.antes,hora:x.hora!=null?`${x.hora} a ${(x.hora+2)%24} h (hora de Uruguay)`:''}));
      const j=await fnPost('filtros-ia',{modo:'razones',q:S.q.replace(/\d{4,}/g,' '),hoy:todayS(),desde:R.from,hasta:R.to,filas},12000);
      if(seq!==S.seq)return;
      if(j&&Array.isArray(j.items)&&j.items.length){
        // el orden y el color (qué hacer) los pone Vitalis (almCalc, almVer: el dueño, 15/12/2026, "los 3 primeros"); de Almendra se toman
        // la razón y el consejo de cada campaña, si dice lo mismo que Vitalis y no usa números que no le mandamos
        const s=v=>String(v||'').replace(/\s+/g,' ').trim();let n=0;
        for(const it of j.items){const i=+it.n-1,x=L[i];if(!x||it.veredicto!==x.v||!almNumsOk(s(it.razon)+' '+s(it.consejo),filas[i]))continue;
          const ra=clip(s(it.razon),320),co=clip(s(it.consejo),180);if(ra){x.razon=almProlijo(ra);n++}if(co)x.consejo=almProlijo(co)}
        if(n){almCache.set(ck,{at:Date.now(),items:L.map(x=>({k:x.k,v:x.v,razon:x.razon,consejo:x.consejo}))});const k=(S.items[S.sel]||{}).k;S.items=L;S.ia=true;const i=L.findIndex(x=>x.k===k);S.sel=i>=0?i:0}
      }
    }catch(e){}
  }
  if(seq!==S.seq)return;if(Q.por){const o=ALM_POR[Q.por].cmp;S.items.sort(o);S.sel=0}S.busy=false;almDraw(); // si preguntó "la que más…", ese orden manda
}
function almendra(){ // la ventana de Almendra (menú, arriba de agenda)
  if(almApi)return;
  const body=`<form class="pre al-q" id="alF" autocomplete="off"><input id="alQ" type="text" maxlength="200" placeholder="qué campañas filtro del 1 al 12 · cómo voy contra noviembre" aria-label="preguntale a Almendra" value="${esc(almS.q)}"><span class="chip al-r" id="alR"></span><button type="submit" class="btn pri">preguntar</button></form>
    <div id="alBody"></div>`;
  almApi=modal({title:`<span class="al-t"><svg class="al-ic lg"><use href="#i-almendra"/></svg><span><b>Almendra</b><small>tu ayudante</small></span></span>`,body,wide:1,
    onOpen:api=>{api.box.classList.add('al-box')},onClose:()=>{almApi=null;almS.seq++}});
  almApi.box.classList.add('al-box');
  const mb=almApi.mb;
  const ask=q=>{q=String(q||'').replace(/\s+/g,' ').trim().slice(0,200);if(q.length>=2&&!almEsCamp(q)&&!almFechasSolo(q))almCharla(q);else almAsk(q)};
  mb.querySelector('#alF').addEventListener('submit',e=>{e.preventDefault();ask(mb.querySelector('#alQ').value)});
  mb.addEventListener('click',e=>{const b=e.target.closest('[data-alq]');if(!b)return;mb.querySelector('#alQ').value=b.dataset.alq;ask(b.dataset.alq)});
  const pick=e=>{const t=e.target.closest('[data-ali]');if(!t)return;almS.sel=+t.dataset.ali;almDraw()};
  mb.addEventListener('click',pick);mb.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){if(e.target.closest('[data-ali]')){e.preventDefault();pick(e)}}});
  if(almS.ch&&almS.ch.q)ask(almS.ch.q);else almAsk(almS.q);
}
