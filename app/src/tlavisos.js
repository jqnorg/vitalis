/* ---------- mis avisos del team leader (el dueño, 17/12/2026: "Necesito que los teamleaders puedan configurar qué notificaciones le llegan, por ejemplo:
   Gonzalo Gu es más trabajador y quiere que le avise todos los news que llegan (que se pueda desactivar) o que pueda configurar a cuántos minutos
   del new sin gestionar le avisa"; eligió: cada new, los minutos del new sin gestionar, cada FTD, agenda vencida, descanso pasado y sonido / no molestar).
   Se guarda en cfg.tlAv (settings, privado de cada uno) y viaja a la extensión con el tablero (dockBoard → board.av y board.ev); las tarjetas las arma tlCards en sw.js.
   El pedido de ayuda y la estación no se configuran: llegan siempre. ---------- */
const TLAV_DEF={nw:0,min:5,ftd:0,ag:0,rest:0,snd:1,nq:''}; // nw: cada new · min: new sin gestionar a los N min (0 = nunca) · nq: no molestar "HH:MM-HH:MM"
const tlAv=()=>({...TLAV_DEF,...(cfg.tlAv||{})});
function tlAvHTML(){
  const A=tlAv(),yn=(k,l,s)=>`<div class="av-r"><div><b>${l}</b>${s?`<small>${s}</small>`:''}</div><div class="seg">${[[1,'sí'],[0,'no']].map(([v,t])=>`<button type="button" data-av="${k}:${v}" class="${+A[k]===v?'on':''}">${t}</button>`).join('')}</div></div>`;
  const q=(A.nq||'-').split('-');
  return `<div class="av-l">
    ${yn('nw','cada new que entra','con su agente y el país')}
    <div class="av-r"><div><b>new sin gestionar</b><small>avisame a los</small></div><div class="seg">${[[2,'2 min'],[3,'3'],[5,'5'],[10,'10'],[0,'nunca']].map(([v,t])=>`<button type="button" data-av="min:${v}" class="${+A.min===v?'on':''}">${t}</button>`).join('')}</div></div>
    ${yn('ftd','cada FTD de la mesa','quién vendió, el país y si es new o late')}
    ${yn('ag','agenda vencida de un agente','cuando la deja vencer sin cerrarla')}
    ${yn('rest','descanso pasado','se pasó del 10 o del 30')}
    ${yn('snd','con sonido','')}
    <div class="av-r"><div><b>no molestar</b><small>sin estos avisos en esa franja</small></div><div class="av-q"><input type="time" data-avq="0" value="${esc(q[0]||'')}" aria-label="desde"><span>a</span><input type="time" data-avq="1" value="${esc(q[1]||'')}" aria-label="hasta"></div></div>
  </div><p class="note">el pedido de ayuda y la estación llegan siempre.</p>`;
}
// lo que va a la extensión del team leader con el tablero
// los FTDs nuevos: las ventas que aparecen en `team` mientras Vitalis está abierto (no la hora que se escribe en la venta); las que ya estaban al abrir no avisan
let tlFtdSeen=null;const tlFtdNew=[];
function tlAvBoard(D){
  const A=tlAv(),ev=[],now=Date.now(),te=todayS(),T=team.filter(f=>f.date===te&&!isArch(f.brand));
  if(!tlFtdSeen)tlFtdSeen=new Set(T.map(f=>f._id));
  for(const f of T)if(!tlFtdSeen.has(f._id)){tlFtdSeen.add(f._id);tlFtdNew.push({at:now,f})}
  while(tlFtdNew.length&&now-tlFtdNew[0].at>20*6e4)tlFtdNew.shift();
  if(A.ftd)for(const {f} of tlFtdNew)ev.push({k:'ftd:'+f._id,kind:'ftd',t:`${f.uid?memberName(f.uid):'la mesa'}${f.country?` · ${paisOf(f.country)||f.country}`:''} · ${isLate(f)?'late':'new'}`,id:String(f.id||'')}); // primero: que nunca queden afuera
  if(A.ag||A.rest)for(const a of D.al)if((A.ag&&a.k==='agenda')||(A.rest&&a.k==='rest'))ev.push({k:a.k==='agenda'?a.key.split(',')[0]:a.key,kind:a.k,t:a.t}); // agenda: una por agente, con la más vieja (la clave no cambia cuando vence otra)
  return {av:{nw:A.nw,min:A.min,snd:A.snd,nq:A.nq},ev:ev.slice(0,20)};
}
