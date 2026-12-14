/* ============================================================
   Almendra, la IA de Vitalis (el dueño, 14/12/2026: "quiero que la IA sea una entidad dentro del sistema. Que se llame Almendra,
   que tenga un ícono de almendra"). Preguntale a almendra (el dueño, 14/12/2026: "una IA a la que preguntarle qué filtrar"; eligió la opción A).
   Arriba de Ventas: escribís "mis lates de este mes" y Vitalis pone los filtros. Pregunta a la función filtros-ia
   (Claude Haiku 5.5) y, si no hay clave o no responde, lee la pregunta él solo (preLocal: palabras clave).
   A la función va la pregunta y las listas de marcas, afiliadores, campañas, países y nombres de la mesa: nunca clientes.
   Lo que vuelve se revisa contra esas listas (preAplicar): un valor que no existe se descarta.
   ============================================================ */
let preBusy=false,preLast=0;
const PRE_EJ=['mis lates de este mes','la mesa hoy','lates de la semana pasada'];
const PRE_MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function preOpc(){ // lo que se puede elegir en Ventas, de las ventas que ve cada uno
  const u=fn=>{const m=new Map();for(const f of team){const v=String(fn(f)??'').trim();if(v&&!m.has(norm(v)))m.set(norm(v),v)}return [...m.values()].sort((a,b)=>a.localeCompare(b))};
  const gente=members.filter(m=>m.id!==me&&(m.active||team.some(f=>f.uid===m.id))).map(m=>({id:m.id,name:String(m.name||'')})).filter(m=>m.name);
  return {marcas:u(f=>f.brand),afs:u(f=>f.aff),camps:u(f=>f.camp),paises:u(f=>f.country),gente};
}
const preHas=(t,v)=>{const n=norm(v).trim();if(n.length<2)return false;const i=t.indexOf(n);if(i<0)return false;const a=t[i-1],b=t[i+n.length];return !(a&&/[a-z0-9]/.test(a))&&!(b&&/[a-z0-9]/.test(b))};
const preBest=(t,vals)=>vals.filter(v=>preHas(t,v)).sort((a,b)=>b.length-a.length)[0]||'';
function preLocal(q,O){ // sin IA: las palabras que se repiten
  const t=' '+norm(q).replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ')+' ',has=r=>r.test(t);
  const f={periodo:'',desde:'',hasta:'',marca:'',afiliador:'',campana:'',pais:'',tipo:'',quien:''};
  if(has(/ semana pasada | la otra semana /))f.periodo='semp';
  else if(has(/ mes pasado | el otro mes /))f.periodo='mesp';
  else if(has(/ (ultimos )?30 dias /))f.periodo='d30';
  else if(has(/ (ultimos )?7 dias /))f.periodo='d7';
  else if(has(/ hoy /))f.periodo='hoy';
  else if(has(/ ayer /))f.periodo='ayer';
  else if(has(/ (esta )?semana /))f.periodo='sem';
  else if(has(/ (este )?mes /))f.periodo='mes';
  else{const i=PRE_MES.findIndex(m=>t.includes(' '+m+' '));if(i>=0){const te=todayS();let y=+te.slice(0,4);if(i+1>+te.slice(5,7))y--;f.periodo='fechas';f.desde=f.hasta=`${y}-${z(i+1)}`}}
  if(has(/ lates? /))f.tipo='late';else if(has(/ news? /))f.tipo='new';
  if(has(/ (mis|mio|mia|mios|mias|yo) /))f.quien='me';else if(has(/ (mesa|todos|todas|equipo) /))f.quien='all';
  const g=preBest(t,O.gente.map(m=>m.name));if(g)f.quien=g;
  else{const p=O.gente.find(m=>{const w=norm(m.name).split(' ')[0];return w.length>2&&t.includes(' '+w+' ')});if(p)f.quien=p.name}
  f.pais=preBest(t,O.paises);f.marca=preBest(t,O.marcas);f.campana=preBest(t,O.camps);f.afiliador=preBest(t,O.afs);
  if(f.afiliador&&f.afiliador===f.campana)f.afiliador='';
  return f;
}
function preAplicar(f,O){ // de lo que vuelve al filtro de Ventas, solo con valores que existen
  const pick=(v,vals)=>{if(!v)return undefined;const n=norm(String(v).trim());return vals.find(x=>norm(x)===n)};
  const F={},per=String(f&&f.periodo||'');
  if(per==='fechas'){const ok=v=>/^\d{4}-\d{2}(-\d{2})?$/.test(v||'')?v:undefined;F.desde=ok(f.desde);F.hasta=ok(f.hasta)||F.desde;if(!F.desde)F.hasta=undefined}
  else if(per){const r=presetRange(per);if(r){F.desde=r[0];F.hasta=r[1]}}
  F.marca=pick(f.marca,O.marcas);F.aff=pick(f.afiliador,O.afs);F.camp=pick(f.campana,O.camps);F.pais=pick(f.pais,O.paises);
  F.late=f.tipo==='late'?'si':f.tipo==='new'?'no':undefined;
  for(const k in F)if(F[k]===undefined)delete F[k];
  const qn=norm(String(f&&f.quien||'').trim()),p=O.gente.find(m=>norm(m.name)===qn);
  const who=qn==='me'?'me':qn==='all'?'all':p?p.id:undefined;
  return {F,who};
}
function preDice(F,who){ // "entendí: …" en palabras simples
  const per=PRESETS.find(([k])=>{const r=presetRange(k);return r&&r[0]===F.desde&&r[1]===F.hasta});
  const p=[who==='me'?'tus ventas':who==='all'?'toda la mesa':who?memberName(who):'',
    F.late==='si'?'lates':F.late==='no'?'new':'',F.pais||'',F.camp?'campaña '+F.camp:'',F.aff?'afiliador '+F.aff:'',F.marca||'',
    per?per[1]:F.desde?(F.desde===F.hasta?(F.desde.length===7?mLabel(F.desde):F.desde):`${F.desde} a ${F.hasta}`):''].filter(Boolean);
  return p.join(' · ');
}
async function preAsk(q){
  q=String(q||'').replace(/\s+/g,' ').trim().slice(0,200);if(q.length<2||preBusy)return;
  const O=preOpc(),out=$('#preOut');let f=null,ia=false;
  preBusy=true;$('#preF').classList.add('busy');
  if(Date.now()-preLast>2500){ // como mucho una pregunta a la IA cada 2,5 s por persona
    preLast=Date.now();
    try{const j=await fnPost('filtros-ia',{q,hoy:todayS(),opc:{marcas:O.marcas,afs:O.afs,camps:O.camps,paises:O.paises,gente:O.gente.map(m=>m.name)}});if(j&&j.f){f=j.f;ia=true}}catch(e){}
  }
  if(!f)f=preLocal(q,O);
  preBusy=false;$('#preF').classList.remove('busy');
  const {F,who}=preAplicar(f,O),txt=preDice(F,who);
  if(!txt){out.hidden=false;out.innerHTML=`almendra no entendió qué filtrar. probá con algo como <b>${esc(PRE_EJ[0])}</b>.`;return}
  out.hidden=false;out.innerHTML=`<b>almendra entendió:</b> ${esc(txt)}${ia?'':' <span class="p-sub">(sin IA)</span>'}`;
  V.ventas.render(who?{f:F,who}:{f:F});
}
function preBuild(){
  const fm=$('#preF');if(!fm)return;
  $('#preEj').innerHTML=PRE_EJ.map(x=>`<button type="button" class="chip" data-pre="${esc(x)}">${esc(x)}</button>`).join('');
  fm.addEventListener('submit',e=>{e.preventDefault();preAsk($('#preQ').value)});
  $('#preEj').addEventListener('click',e=>{const b=e.target.closest('[data-pre]');if(!b)return;$('#preQ').value=b.dataset.pre;preAsk(b.dataset.pre)});
}
