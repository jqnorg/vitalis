/* ============================================================
   Amigo invisible de la mesa (el dueño, 8/12/2026: "un mini sistemita especial para estas fechas para el amigo invisible del equipo").
   Eligió la C entre tres capturas (sección propia + mensajes anónimos), "se anotan con un botón" y "agregá también lo de la lista de deseos".
   El team leader o un admin lo arma (monto tope y día de entrega); cada uno toca "me anoto" y arma su lista de deseos; el organizador
   sortea y cada uno ve solo a quién le regala, con su lista ("tocá para ver": se esconde para que nadie lo vea de reojo). Mensajes
   anónimos: le escribís a quien te tocó sin que sepa que sos vos, y le respondés a quien te regala sin saber quién es.
   Mínimo 4 anotados (con 3, a quien le regalás te dice quién te regala). Todo pasa por las funciones gift_* de la base (nadie lee las tablas, ni el organizador ve las parejas). Sin la base nueva no aparece
   (aiOk); en vivo por un canal propio (gift_events para la mesa, gift_nudge para "te escribieron"), así no toca el canal de siempre.
   ============================================================ */
let aiOk=null,aiS=null,aiCh=null,aiT=null,aiOpen=false,aiLast='',aiBusy=false;
const aiDraft={w:null,to:'',from:''}; // lo que estás escribiendo: no se pierde cuando se redibuja
const AI_MAX=10;
const aiNoFn=e=>{const c=String(e&&e.code||''),m=String(e&&e.message||'');return c==='PGRST202'||c==='42883'||/could not find the function|function .* does not exist/i.test(m)};
async function aiFetch(){if(!sb||isDirector())return null;try{return await Q(sb.rpc('gift_state'))}catch(e){return aiNoFn(e)?null:undefined}} // null: la base todavía no lo tiene; undefined: sin red
function aiApply(x){if(x===undefined)return;aiOk=!!x;aiS=x||null;aiNav()} // sin canal propio (8/12/2026): ni una suscripción más por compu
async function aiInit(){aiAt=Date.now();const x=await aiFetch();aiApply(x);if(!aiS)return;aiNews(null,aiS,0);if(cur==='amigo')V.amigo.render({})}
let aiAt=0;
async function aiLoad(){
  aiAt=Date.now();const x=await aiFetch();if(x===undefined)return;
  const p=aiS,u0=aiUn(p);
  if(p&&p.ev&&x&&x.ev&&p.ev.drawn_at!==x.ev.drawn_at){aiOpen=false;aiDraft.to='';aiDraft.from=''} // se volvió a sortear: a quién le regalás vuelve a estar escondido y lo que le escribías al de antes se va
  aiApply(x);aiNews(p,x,u0);
  if(cur==='amigo'&&ready)V.amigo.render({});
}
// en vivo solo "te escribieron" (gift_nudge, una fila por persona: le llega solo a quien le escribieron). Los cambios de la mesa (anotarse,
// la lista, el sorteo) NO van en vivo (8/12/2026: cada lista guardada hacía consultar a toda la mesa a la vez y, con el sorteo recién armado,
// Vitalis se puso lento): se traen al abrir Vitalis, cada 10 min en la puesta al día y cada minuto mientras mirás la sección.
function aiSub(){
  try{aiCh=sb.channel('vitalis-ai-'+me)
    .on('postgres_changes',{event:'*',schema:'public',table:'gift_nudge',filter:'user_id=eq.'+me},()=>aiSoon(300+Math.random()*1500))
    .subscribe()}catch(e){aiCh=null}
}
const aiDue=()=>aiWant()&&Date.now()-aiAt>10*6e4; // en la puesta al día completa, como mucho cada 10 min
setInterval(()=>{if(ready&&cur==='amigo'&&!document.hidden&&aiOk&&Date.now()-aiAt>6e4)aiLoad()},15e3); // mirando la sección: cada minuto
function aiSoon(ms){clearTimeout(aiT);aiT=setTimeout(aiLoad,ms)}
// en diciembre (del 15/11 al 10/1) el team leader y el admin lo ven para armarlo; armado, lo ve toda la mesa hasta una semana después de la entrega
const aiSeason=()=>{const d=new Date(),m=d.getMonth()+1,x=d.getDate();return m===12||(m===11&&x>=15)||(m===1&&x<=10)};
const aiWant=()=>!!(aiOk!==false&&!isDirector()&&((aiS&&aiS.ev)||aiSeason())); // fuera de diciembre y sin uno armado, no se pide nada ni se escucha (solo al abrir Vitalis)
const aiVisible=()=>!!(aiOk&&aiS&&!isDirector()&&(aiS.ev||(aiS.org&&aiSeason())));
const aiUnOf=(l,r)=>(l||[]).filter(m=>!m.mine&&(!r||+new Date(m.at)>+new Date(r))).length;
function aiUn(s){if(!s||!s.ev)return 0;return aiUnOf(s.to_msgs,s.read_to)+aiUnOf(s.from_msgs,s.read_from)}
function aiNav(){const b=$('#navAi');if(!b)return;b.hidden=!aiVisible();const n=$('#nbAi');if(n){const u=aiUn(aiS);n.textContent=u?String(u):''}}
// avisos: una sola vez cuando se arma (si no te anotaste) y cuando se sortea (si estás); los mensajes, cuando llegan y no estás mirando
function aiNote(k,html){const N=local.get('aiN',{});if(N[k])return;N[k]=Date.now();local.set('aiN',N);toast(html,'ok',{ms:15000,key:'ai',actions:[{l:'Ver',fn:()=>go('amigo')}]})}
function aiSeen(){if(!aiS||!aiS.ev)return;const N=local.get('aiN',{}),e=aiS.ev,ks=['open:'+e.id];if(e.drawn)ks.push('drawn:'+e.id+':'+e.drawn_at);const nw=ks.filter(k=>!N[k]);if(!nw.length)return;for(const k of nw)N[k]=Date.now();local.set('aiN',N)}
function aiNews(p,s,u0){
  if(!s||!s.ev||isDirector())return;const e=s.ev,looking=cur==='amigo'&&!document.hidden;
  if(looking)return aiSeen();
  if(!e.drawn&&!s.joined&&e.by!==me)aiNote('open:'+e.id,`🎁 Se armó el <b>amigo invisible</b> de la mesa${e.budget?`: regalo de hasta ${pesos(e.budget)}`:''}. Anotate y armá tu lista de deseos.`);
  if(e.drawn&&s.joined)aiNote('drawn:'+e.id+':'+e.drawn_at,'🎁 Ya se sorteó el <b>amigo invisible</b>: entrá a ver a quién le regalás.');
  if(!p||!p.ev||p.ev.id!==e.id)return;
  const to=aiUnOf(s.to_msgs,s.read_to)>aiUnOf(p.to_msgs,p.read_to),from=aiUnOf(s.from_msgs,s.read_from)>aiUnOf(p.from_msgs,p.read_from);
  if((to||from)&&aiUn(s)>u0)toast(from?'🎁 Tu <b>amigo invisible</b> te escribió.':'🎁 Te contestó la persona a la que le regalás.','ok',{ms:9000,key:'aim',actions:[{l:'Ver',fn:()=>go('amigo')}]});
}
function aiHide(){aiOpen=false} // al salir de la sección, a quién le regalás se vuelve a esconder

/* ---------- lo que se dibuja ---------- */
const aiDays=d=>Math.round((new Date(d+'T12:00:00')-new Date(todayS()+'T12:00:00'))/864e5);
const aiDayTxt=d=>DIAL[new Date(d+'T12:00:00').getDay()]+' '+dm(d);
const aiWhen=at=>{const d=new Date(at);return ymd(d)===todayS()?hhmm(+d):dm(ymd(d))+' '+hhmm(+d)};
const aiUrl=u=>/^https?:\/\/[^\s<>"']+$/i.test(String(u||''));
const aiRows=()=>{const w=aiDraft.w||((aiS&&aiS.wishes)||[]).map(x=>({t:x.t||'',url:x.url||''}));return w.length?w:[{t:'',url:''}]};
const aiNormW=l=>JSON.stringify((l||[]).map(x=>({t:String(x.t||'').trim().replace(/\s+/g,' '),url:String(x.url||'').trim()})).filter(x=>x.t||x.url));
const aiDirty=()=>!!aiDraft.w&&aiNormW(aiDraft.w)!==aiNormW(aiS&&aiS.wishes);
function aiVal(k){const p=k.split(':');if(p[0]==='w'){const r=aiRows()[+p[2]];return r?r[p[1]]||'':''}if(p[0]==='tx')return aiDraft[p[1]]||'';return null}
function aiChips(s){
  const e=s.ev,c=[];
  if(e.budget)c.push(`regalo de hasta <b>${pesos(e.budget)}</b>`);
  if(e.deliver_on){const n=aiDays(e.deliver_on);c.push(`se entrega el <b>${aiDayTxt(e.deliver_on)}</b>`);c.push(n>1?`faltan <b>${n} días</b>`:n===1?'<b>es mañana</b>':n===0?'<b>es hoy</b> 🎁':'ya se entregaron')}
  c.push(e.drawn?`sorteado entre <b>${s.people.length}</b>`:`anotados <b>${s.people.length}</b>`);
  return `<div class="ai-meta">${c.map(x=>`<span>${x}</span>`).join('')}</div>`;
}
const aiMsgs=(l,empty)=>`<div class="ai-msgs" role="log" aria-live="polite">${(l||[]).length?l.map(m=>`<div class="m ${m.mine?'yo':'el'}"><span class="keep">${esc(m.body)}</span><span class="t">${esc(aiWhen(m.at))}</span></div>`).join(''):`<p class="ai-empty">${empty}</p>`}</div>`;
const aiSend=(k,ph)=>`<div class="ai-send"><input data-aik="tx:${k}" data-aitx="${k}" maxlength="500" placeholder="${ph}" aria-label="${ph}"><button type="button" class="btn pri" data-ai="send" data-k="${k}">enviar</button></div>`;
function aiWishList(w){
  w=(w||[]).filter(x=>x&&(x.t||x.url));
  if(!w.length)return '<p class="ai-empty">Todavía no armó su lista. Preguntale acá abajo qué le gusta.</p>';
  return `<ul class="ai-wl">${w.map(x=>`<li><span class="keep">${esc(x.t||'un link')}</span>${x.url&&aiUrl(x.url)?` <a class="ai-lk" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">ver en la tienda</a>`:''}</li>`).join('')}</ul>`;
}
function aiEditor(drawn){
  const rows=aiRows();
  return `<section class="card ai-mine"><div class="card-h"><h3>tu lista de deseos</h3></div>
    <p class="p-sub">Un deseo por renglón; si querés, el link de la tienda. La ve solo quien te regala${drawn?'':', cuando se sortee'}.</p>
    <div class="ai-wed">${rows.map((r,i)=>`<div class="ai-wr"><input data-aik="w:t:${i}" data-aiw="t" maxlength="120" placeholder="ej.: chocolate amargo, un buzo talle M" aria-label="Deseo ${i+1}"><input data-aik="w:url:${i}" data-aiw="url" maxlength="300" inputmode="url" placeholder="link (si querés)" aria-label="Link del deseo ${i+1}"><button type="button" class="ai-x" data-ai="wdel" data-i="${i}" title="Sacar este deseo" aria-label="Sacar este deseo">✕</button></div>`).join('')}</div>
    <div class="ai-wf">${rows.length<AI_MAX?'<button type="button" class="btn" data-ai="wadd">+ otro deseo</button>':''}<span class="grow"></span><button type="button" class="btn" data-ai="wsave">guardar mi lista</button></div></section>`;
}
function aiPeople(s){
  const ps=s.people||[];
  return `<section class="card ai-ppl"><div class="card-h"><h3>${s.ev.drawn?'participan':'anotados'} ${ps.length}</h3></div>
    ${ps.length?`<p class="p-sub">✓ ya armó su lista de deseos</p><div class="ai-av">${ps.map(p=>{const n=memberName(p.uid);return `<span class="${p.list?'ai-y':''}"${pfA(p.uid)}>${avatar(n)}${esc(n)}</span>`}).join('')}</div>`:'<p class="ai-empty">Todavía no se anotó nadie.</p>'}</section>`;
}
function aiOrg(s){
  if(!s.org)return '';const e=s.ev,n=(s.people||[]).length;
  const edit='<span class="grow"></span><button type="button" class="lnk" data-ai="edit">cambiar monto o día</button>';
  if(e.drawn)return `<section class="card ai-org"><div class="card-h"><h3>sorteo</h3>${edit}</div>
    <p class="p-sub">Sorteado el ${esc(dm(ymd(new Date(e.drawn_at))))} a las ${esc(hhmm(+new Date(e.drawn_at)))} entre ${n}. Nadie ve las parejas, ni vos. Si alguien se quiere sumar, volvé a sortear: a todos les cambia a quién le regalan y se borran los mensajes.</p>
    <button type="button" class="btn" data-ai="undraw">volver a sortear</button></section>`;
  const inS=new Set((s.people||[]).map(p=>p.uid)),miss=members.filter(m=>m.active!==false&&!m.bot&&!m.former&&m.role!=='director'&&!inS.has(m.id)).map(m=>m.name);
  return `<section class="card ai-org"><div class="card-h"><h3>sorteo</h3>${edit}</div>
    <p class="p-sub">${n<4?`Hacen falta al menos 4 anotados (van ${n}).`:`Van ${n} anotados. Cuando estén todos, sorteá: a cada uno le toca otro al azar y nadie ve las parejas, ni vos.`}</p>
    ${miss.length?`<p class="p-sub">Sin anotarse: ${miss.map(esc).join(', ')}.</p>`:''}
    <button type="button" class="btn pri big" data-ai="draw"${n<4?' disabled':''}>sortear</button></section>`;
}
function aiHTML(){
  if(aiOk===null)return '<p class="ai-empty">Cargando…</p>';
  const s=aiS;
  if(!aiOk||!s)return '<p class="ai-empty">Falta actualizar la base para el amigo invisible.</p>';
  if(!s.ev){
    if(!s.org)return '<section class="card"><p class="ai-empty">Todavía no se armó el amigo invisible de la mesa. Lo arma el team leader.</p></section>';
    return `<section class="card ai-new"><div class="card-h"><h3>armar el amigo invisible</h3></div>
      <p class="p-sub">Elegí el monto tope y el día de entrega. Después la mesa se anota, cada uno arma su lista de deseos y vos sorteás.</p>
      <div class="ai-form"><label class="fld"><span>Monto tope ($)</span><input type="number" min="1" step="1" inputmode="numeric" data-aik="op:amt" id="aiAmt" placeholder="ej.: 1000"></label>
      <label class="fld"><span>Día de entrega</span><input type="date" min="${todayS()}" data-aik="op:day" id="aiDay"></label></div>
      <button type="button" class="btn pri big" data-ai="open">abrir para que se anoten</button></section>`;
  }
  const e=s.ev,top=aiChips(s);
  if(!e.drawn){
    const me1=s.joined?aiEditor(false)+`<p class="ai-out">Estás anotado ✓ · <button type="button" class="lnk" data-ai="leave">no voy a participar</button></p>`
      :`<section class="card ai-join"><div class="card-h"><h3>¿te anotás?</h3></div><p class="p-sub">Anotate, armá tu lista de deseos y, cuando estén todos, se sortea a quién le regala cada uno.</p><button type="button" class="btn pri big" data-ai="join">me anoto</button></section>`;
    return `${top}${aiOrg(s)}<div class="ai-grid"><div>${me1}</div>${aiPeople(s)}</div>`;
  }
  if(!s.joined)return `${top}${aiOrg(s)}<section class="card"><p class="ai-empty">Ya se sorteó entre ${s.people.length}. Si querés entrar, pedile a ${esc(memberName(e.by))} que vuelva a sortear.</p></section>${aiPeople(s)}`;
  const un=aiUnOf(s.to_msgs,s.read_to),nm=s.to?memberName(s.to.uid):'—';
  const toCard=!aiOpen?`<section class="card ai-to"><div class="card-h"><h3>a quién le regalás</h3></div>
      <div class="ai-hid"><div class="grow"><div class="p-sub">Te tocó regalarle a</div><div class="ai-dots" aria-hidden="true">● ● ● ● ●</div>${un?`<div class="ai-newm">${un} mensaje${un>1?'s':''} nuevo${un>1?'s':''}</div>`:''}</div><button type="button" class="btn pri big" data-ai="show">tocá para ver</button></div>
      <p class="p-sub">Está escondido para que nadie lo vea de reojo.</p></section>`
    :`<section class="card ai-to"><div class="card-h"><h3>a quién le regalás</h3><span class="grow"></span><button type="button" class="lnk" data-ai="hide">esconder</button></div>
      <div class="ai-who">${avatar(nm)}<b>${esc(nm)}</b></div>
      <div class="ai-sub">su lista de deseos</div>${aiWishList(s.to&&s.to.wishes)}
      <div class="ai-sub">preguntale sin que sepa que sos vos</div>${aiMsgs(s.to_msgs,'Todavía no le escribiste. Preguntale qué le gusta: no va a saber que sos vos.')}${aiSend('to','escribile sin que sepa que sos vos…')}</section>`;
  const fromCard=`<section class="card ai-from"><div class="card-h"><h3>quién te regala a vos</h3></div>
      <p class="p-sub">No sabés quién es. Lo que le respondas le llega solo a esa persona.</p>${aiMsgs(s.from_msgs,'Todavía no te escribió.')}${aiSend('from','respondele a tu amigo invisible…')}</section>`;
  return `${top}<div class="ai-grid">${toCard}${fromCard}</div><div class="ai-grid">${aiEditor(true)}${aiPeople(s)}</div>${aiOrg(s)}`;
}
function aiPaint(){
  const b=$('#aiBody');if(!b)return;const html=aiHTML();
  if(html!==aiLast||!b.firstChild){
    const a=document.activeElement,k=a&&b.contains(a)&&a.dataset?a.dataset.aik||'':'',sel=k&&typeof a.selectionStart==='number'?[a.selectionStart,a.selectionEnd]:null;
    b.innerHTML=html;aiLast=html;
    for(const el of b.querySelectorAll('[data-aik]')){const v=aiVal(el.dataset.aik);if(v!=null)el.value=v}
    if(k){const el=b.querySelector(`[data-aik="${k}"]`);if(el){el.focus();if(sel)try{el.setSelectionRange(sel[0],sel[1])}catch(e){}}}
    for(const l of b.querySelectorAll('.ai-msgs'))l.scrollTop=l.scrollHeight;
  }
  aiSaveBtn();
}
const aiSaveBtn=()=>{const s=$('#aiBody [data-ai="wsave"]');if(s)s.classList.toggle('pri',aiDirty())};
// lo leído: lo de quien te regala apenas lo ves; lo de a quién le regalás, cuando lo destapás
function aiReadMark(){
  if(!aiS||!aiS.ev||!aiS.ev.drawn||document.hidden||cur!=='amigo'||readOnly)return;
  const mk=(k,l,rk)=>{if(!aiUnOf(l,aiS[rk]))return;let t=Date.now();for(const m of l)t=Math.max(t,+new Date(m.at));aiS[rk]=new Date(t).toISOString();Q(sb.rpc('gift_read',{to_giftee:k})).catch(()=>{})};
  mk(false,aiS.from_msgs,'read_from');if(aiOpen)mk(true,aiS.to_msgs,'read_to');aiNav();
}

/* ---------- lo que se toca ---------- */
async function aiCall(fn,args,ok){
  if(!noRO()||aiBusy)return false;aiBusy=true;
  try{const r=await Q(sb.rpc(fn,args));if(ok)ok(r);await aiLoad();return r||true}catch(e){toast(esc(errMsg(e)),'warn');return false}finally{aiBusy=false}
}
function aiDraftSync(){const b=$('#aiBody');if(!b)return;aiDraft.w=[...b.querySelectorAll('.ai-wr')].map(r=>({t:r.querySelector('[data-aiw="t"]').value,url:r.querySelector('[data-aiw="url"]').value}))}
async function aiSaveW(){
  aiDraftSync();const w=(aiDraft.w||[]).map(x=>({t:x.t.trim(),url:x.url.trim()})).filter(x=>x.t||x.url);
  const bad=w.find(x=>x.url&&!aiUrl(x.url));if(bad)return toast('El link tiene que empezar con https:// (copialo de la barra de la tienda).','warn');
  const r=await aiCall('gift_wishes',{items:w},r=>{if(aiS&&r)aiS.wishes=r.wishes});if(r){aiDraft.w=null;aiPaint();toast('✔ Lista de deseos guardada.')}
}
async function aiMsg(k){
  const txt=String(aiDraft[k]||'').trim();if(!txt)return;
  const r=await aiCall('gift_send',{to_giftee:k==='to',txt});
  if(r){aiDraft[k]='';const el=$(`#aiBody [data-aik="tx:${k}"]`);if(el){el.value='';el.focus()}}
}
function aiForm(title,s,fn){
  const e=s&&s.ev;
  modal({title,body:`<div class="fgrid"><label class="fld"><span>Monto tope ($)</span><input type="number" min="1" step="1" inputmode="numeric" id="aiMA" value="${e&&e.budget||''}"></label>
    <label class="fld"><span>Día de entrega</span><input type="date" id="aiMD" min="${todayS()}" value="${e&&e.deliver_on||''}"></label></div>`,
    actions:[{l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>fn(api.q('#aiMA').value,api.q('#aiMD').value)}]});
}
const aiArgs=(a,d)=>({amount:a?Math.round(+a)||null:null,day:d||null});
V.amigo={
  build(){
    const b=$('#aiBody');
    b.addEventListener('click',async e=>{
      const t=e.target.closest('[data-ai]');if(!t||t.disabled)return;const a=t.dataset.ai;
      if(a==='show'){aiOpen=true;aiPaint();aiReadMark();return}
      if(a==='hide'){aiOpen=false;aiPaint();return}
      if(a==='join'){await aiCall('gift_join',{yes:true});const f=$('#aiBody [data-aik="w:t:0"]');if(f)f.focus();return}
      if(a==='leave'){modal({title:'¿No vas a participar?',body:'<p>Salís del amigo invisible y se borra tu lista de deseos. Hasta el sorteo te podés volver a anotar.</p>',
          actions:[{l:'Sí participo'},{l:'No voy a participar',cls:'danger',fn:async()=>{if(await aiCall('gift_join',{yes:false}))aiDraft.w=null}}]});return}
      if(a==='wadd'){aiDraftSync();aiDraft.w=aiRows().concat([{t:'',url:''}]).slice(0,AI_MAX);aiPaint();const l=$$('#aiBody [data-aiw="t"]');if(l.length)l[l.length-1].focus();return}
      if(a==='wdel'){aiDraftSync();const w=aiRows();w.splice(+t.dataset.i,1);aiDraft.w=w;aiPaint();return}
      if(a==='wsave'){aiSaveW();return}
      if(a==='send'){aiMsg(t.dataset.k);return}
      if(a==='open'){const am=$('#aiAmt').value,d=$('#aiDay').value;if(!am||!d)return toast('Poné el monto tope y el día de entrega.','warn');
        if(await aiCall('gift_open',aiArgs(am,d)))toast('🎁 Listo: a la mesa le aparece en el menú para anotarse.');return}
      if(a==='edit'){aiForm('Cambiar monto o día',aiS,async(am,d)=>!!(await aiCall('gift_open',aiArgs(am,d))));return}
      if(a==='draw'){const n=aiS.people.length;
        modal({title:'¿Sortear el amigo invisible?',body:`<p>Entre los ${n} anotados. A cada uno le toca otro al azar y nadie ve las parejas, ni vos. Después no se anota nadie más, salvo que sortees de nuevo.</p>`,
          actions:[{l:'Todavía no'},{l:'Sortear',cls:'pri',fn:async()=>{if(await aiCall('gift_draw',{}))toast(`🎁 Sorteado entre ${n}. Cada uno ya puede ver a quién le regala.`)}}]});return}
      if(a==='undraw'){modal({title:'¿Volver a sortear?',body:'<p>A todos les cambia a quién le regalan y se borran los mensajes. Se vuelve a abrir para anotarse; después tenés que tocar <b>sortear</b> otra vez.</p>',
          actions:[{l:'Cancelar'},{l:'Volver a sortear',cls:'danger',fn:async()=>{await aiCall('gift_undraw',{})}}]});return}
    });
    b.addEventListener('input',e=>{const t=e.target;if(t.dataset.aiw){aiDraftSync();aiSaveBtn()}else if(t.dataset.aitx)aiDraft[t.dataset.aitx]=t.value});
    b.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.shiftKey||e.isComposing)return;const t=e.target;
      if(t.dataset.aitx){e.preventDefault();aiMsg(t.dataset.aitx)}else if(t.dataset.aiw){e.preventDefault();aiSaveW()}});
  },
  render(){aiPaint();aiReadMark();aiSeen()},
};
