/* ============================================================
   Almendra, la IA de Vitalis (el dueño, 14/12/2026: "quiero que la IA sea una entidad dentro del sistema. Que se llame Almendra,
   que tenga un ícono de almendra"). Preguntale a almendra (el dueño, 14/12/2026: "una IA a la que preguntarle qué filtrar"; eligió la opción A).
   Arriba de Ventas: escribís "mis lates de este mes" y Vitalis pone los filtros. Pregunta a la función filtros-ia
   (Claude Haiku 5.5) y, si no hay clave o no responde, lee la pregunta él solo (preLocal: palabras clave).
   A la función va la pregunta y las listas de marcas, afiliadores, campañas, países y nombres de la mesa: nunca clientes.
   Lo que vuelve se revisa contra esas listas (preAplicar): un valor que no existe se descarta.
   ============================================================ */
let preBusy=false,preLast=0,preSeq=0;
const PRE_EJ=['mis lates de este mes','la mesa hoy','lates de la semana pasada'];
const PRE_MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function preOpc(){ // lo que se puede elegir en Ventas, de las ventas que ve cada uno
  const u=fn=>{const m=new Map();for(const f of team){const v=String(fn(f)??'').trim();if(v&&!m.has(norm(v)))m.set(norm(v),v)}return [...m.values()].sort((a,b)=>a.localeCompare(b))};
  const gente=members.filter(m=>m.id!==me&&(m.active||team.some(f=>f.uid===m.id))).map(m=>({id:m.id,name:String(m.name||'')})).filter(m=>m.name);
  return {marcas:u(f=>f.brand),afs:u(f=>f.aff),camps:u(f=>f.camp),paises:u(f=>f.country),gente};
}
const preHas=(t,v)=>{const n=norm(v).trim();if(n.length<2)return false;const i=t.indexOf(n);if(i<0)return false;const a=t[i-1],b=t[i+n.length];return !(a&&/[a-z0-9]/.test(a))&&!(b&&/[a-z0-9]/.test(b))};
// "qué se vendió hoy", "cuánto vendimos", "hubo lates": habla de la mesa, no de uno (Joaquín, 14/12/2026: le dio "tus ventas" vacío)
const preMesa=q=>/ (se (vendio|vendieron|hizo|hicieron|cerro|cerraron|metio|metieron)|vendimos|hicimos|cerramos|metimos|hubo) /.test(' '+norm(q).replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ')+' ');
const preBest=(t,vals)=>vals.filter(v=>preHas(t,v)).sort((a,b)=>b.length-a.length)[0]||'';
function preLocal(q,O){ // sin IA: las palabras que se repiten
  const t=' '+norm(q).replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ')+' ',has=r=>r.test(t);
  const f={periodo:'',desde:'',hasta:'',marca:'',afiliador:'',campana:'',pais:'',tipo:'',quien:''};
  const mi=PRE_MES.findIndex(m=>t.includes(' '+m+' '));
  if(mi>=0){const te=todayS();let y=+te.slice(0,4);if(mi+1>+te.slice(5,7))y--;f.periodo='fechas';f.desde=f.hasta=`${y}-${z(mi+1)}`}
  else if(has(/ semana pasada | la otra semana /))f.periodo='semp';
  else if(has(/ mes pasado | el otro mes /))f.periodo='mesp';
  else if(has(/ (ultimos )?30 dias /))f.periodo='d30';
  else if(has(/ (ultimos )?7 dias /))f.periodo='d7';
  else if(has(/ hoy /))f.periodo='hoy';
  else if(has(/ ayer /))f.periodo='ayer';
  else if(has(/ (esta )?semana /))f.periodo='sem';
  else if(has(/ (este )?mes /))f.periodo='mes';
  if(has(/ lates? /))f.tipo='late';else if(has(/ news? /))f.tipo='new';
  if(has(/ (mis|mio|mia|mios|mias|yo) /))f.quien='me';else if(has(/ (mesa|todos|todas|equipo) /)||preMesa(q))f.quien='all';
  const g=preBest(t,O.gente.map(m=>m.name));if(g)f.quien=g;
  else{const p=O.gente.find(m=>{const w=norm(m.name).split(' ')[0];return w.length>2&&t.includes(' '+w+' ')});if(p)f.quien=p.name}
  f.pais=preBest(t,O.paises);f.marca=preBest(t,O.marcas);f.campana=preBest(t,O.camps);f.afiliador=preBest(t,O.afs);
  if(f.afiliador&&f.afiliador===f.campana)f.afiliador='';
  return f;
}
const preAffs=c=>[...new Set(team.filter(f=>norm(String(f.camp||'').trim())===norm(c)).map(f=>String(f.aff||'')).filter(x=>x.trim()))]; // de qué afiliadores es una campaña (hay nombres repetidos)
function preAplicar(f,O){ // de lo que vuelve al filtro de Ventas, solo con valores que existen
  const pick=(v,vals)=>{if(!v)return undefined;const n=norm(String(v).trim());return vals.find(x=>norm(x)===n)};
  const F={},per=String(f&&f.periodo||'');
  if(per==='fechas'){const ok=v=>/^\d{4}-\d{2}(-\d{2})?$/.test(v||'')?v:undefined;F.desde=ok(f.desde);F.hasta=ok(f.hasta)||(F.desde&&F.desde.length===7?F.desde:F.desde&&todayS()); // "desde el 3": hasta hoy
    if(!F.desde)F.hasta=undefined;else if(fRange(F).a>fRange(F).b)[F.desde,F.hasta]=[F.hasta,F.desde]}
  else if(per){const r=presetRange(per);if(r){F.desde=r[0];F.hasta=r[1]}}
  F.marca=pick(f.marca,O.marcas);F.aff=pick(f.afiliador,O.afs);F.camp=pick(f.campana,O.camps);F.pais=pick(f.pais,O.paises);
  if(F.camp&&!F.aff){const a=preAffs(F.camp);if(a.length===1)F.aff=a[0]} // la campaña va con su afiliador: si es de uno solo, se elige ese (15/12/2026)
  F.late=f.tipo==='late'?'si':f.tipo==='new'?'no':undefined;
  for(const k in F)if(F[k]===undefined)delete F[k];
  const qn=norm(String(f&&f.quien||'').trim()),p=O.gente.find(m=>norm(m.name)===qn);
  const who=qn==='me'?'me':qn==='all'?'all':p?p.id:undefined;
  return {F,who};
}
function preDice(F,who){ // "entendió: …" en palabras simples (si no dijo de quién, de quién se está viendo)
  if(!who)who=pWho;const per=PRESETS.find(([k])=>{const r=presetRange(k);return r&&r[0]===F.desde&&r[1]===F.hasta});
  const p=[who==='me'?'tus ventas':who==='all'?'toda la mesa':who?memberName(who):'',
    F.late==='si'?'lates':F.late==='no'?'new':'',F.pais||'',F.camp?'campaña '+F.camp+(F.aff?' de '+F.aff:(a=>a.length?' de '+a.join(' y '):'')(preAffs(F.camp))):'',F.aff&&!F.camp?'afiliador '+F.aff:'',F.marca||'',
    per?per[1]:F.desde?(F.desde===F.hasta?(F.desde.length===7?mLabel(F.desde):F.desde):`${F.desde} a ${F.hasta}`):''].filter(Boolean);
  return p.join(' · ');
}
async function preAsk(q){
  q=String(q||'').replace(/\s+/g,' ').trim().slice(0,200);if(q.length<2||preBusy)return;
  const O=preOpc(),out=$('#preOut'),fm=$('#preF'),seq=++preSeq,antes=JSON.stringify([pF,pWho]);let f=null,ia=false;
  const qa=q.replace(/\d{4,}/g,' ').replace(/\s+/g,' ').trim(); // un ID de cliente no sale de Vitalis
  if(qa.length>=2&&Date.now()-preLast>2500){ // como mucho una pregunta a la IA cada 2,5 s por persona
    preLast=Date.now();preBusy=true;fm.classList.add('busy');$$('input,button',fm).forEach(x=>x.disabled=true);
    out.hidden=false;out.textContent='Almendra está pensando…';
    try{const j=await fnPost('filtros-ia',{q:qa,hoy:todayS(),opc:{marcas:O.marcas,afs:O.afs,camps:O.camps,paises:O.paises,gente:O.gente.map(m=>m.name)}});if(j&&j.f){f=j.f;ia=true}}catch(e){}
    preBusy=false;fm.classList.remove('busy');$$('input,button',fm).forEach(x=>x.disabled=false);
  }
  if(seq!==preSeq||JSON.stringify([pF,pWho])!==antes){if(seq===preSeq)out.hidden=true;return} // cambió algo a mano mientras pensaba
  if(!f)f=preLocal(q,O);else if(!f.quien&&preMesa(q))f={...f,quien:'all'};
  const {F,who}=preAplicar(f,O),txt=preDice(F,who);
  if(!txt){out.hidden=false;out.innerHTML=`Almendra no entendió qué filtrar. probá con algo como <b>${esc(PRE_EJ[0])}</b>.`;return}
  const mesa=(who||pWho)==='me'&&!applyF(ftds,F).length?applyF(team,F).length:0; // vos no tenés, la mesa sí: que no parezca que no hubo
  out.hidden=false;out.innerHTML=`<b>Almendra entendió:</b> ${esc(txt)}${ia?'':' <span class="p-sub">(sin IA)</span>'}${mesa?` · vos no tenés, la mesa tiene ${esc(plural(mesa,'FTD'))} <button type="button" class="chip" id="preMesa">ver la mesa</button>`:''}`;
  preHecho='';V.ventas.render(who?{f:F,who}:{f:F});preHecho=JSON.stringify([pF,pWho]);
}
let preHecho='';
function preSync(){ // si después se cambia el filtro a mano, lo que dijo Almendra ya no vale: se esconde
  const o=$('#preOut');if(o&&!o.hidden&&preHecho&&JSON.stringify([pF,pWho])!==preHecho){o.hidden=true;preHecho=''}
}
function preBuild(){
  const fm=$('#preF');if(!fm)return;
  $('#preEj').innerHTML=PRE_EJ.map(x=>`<button type="button" class="chip" data-pre="${esc(x)}">${esc(x)}</button>`).join('');
  fm.addEventListener('submit',e=>{e.preventDefault();preAsk($('#preQ').value)});
  $('#preEj').addEventListener('click',e=>{const b=e.target.closest('[data-pre]');if(!b)return;$('#preQ').value=b.dataset.pre;preAsk(b.dataset.pre)});
  $('#preOut').addEventListener('click',e=>{if(!e.target.closest('#preMesa'))return;const F={...pF};preHecho='';V.ventas.render({f:F,who:'all'});$('#preOut').innerHTML=`<b>viendo:</b> ${esc(preDice(F,'all'))}`;preHecho=JSON.stringify([pF,pWho])});
}
