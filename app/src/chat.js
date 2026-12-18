/* ============================================================
   Chat: toda la mesa, grupos y privados. En vivo, con no leídos y avisos
   (acá y, con la extensión, en la pestaña que estés). Se silencia por chat.
   ============================================================ */
let chatCur=local.get('chatCur',null),chatSig='',chatSound=0,chatInitT=0;
const chatDrafts={},chatMore={},readSave={};
const EMOJIS=['👍','❤️','😂','😮','😢','🙏','🔥','🧉'];
let reacts={},reactVer=0,reactOk=false,chatReply=null; // reacciones por mensaje: id → [{uid,e}] · el mensaje al que estoy respondiendo
const reactFetch=async()=>{try{return await Q(sb.from('message_reactions').select('message_id,user_id,emoji').gte('created_at',new Date(Date.now()-30*864e5).toISOString()).limit(5000))}catch(e){return noTable(e)?null:undefined}}; // null: no hay tabla; undefined: no se pudo (se reintenta, reprobe)
function reactApply(rows){reactUnk=rows===undefined;if(reactUnk)return;if(rows)reactsLoaded(rows);else reactOk=false}
function reactsLoaded(rows){reactOk=true;reacts={};for(const r of rows||[])(reacts[r.message_id]||(reacts[r.message_id]=[])).push({uid:r.user_id,e:r.emoji});reactVer++}
function msgById(id){if(!id)return null;for(const k in msgs){const m=msgs[k].find(x=>x._id===id);if(m)return m}return null}
function reactLive(p){ // en vivo
  const r=p.eventType==='DELETE'?p.old:p.new;if(!r||!r.message_id)return;
  const L=reacts[r.message_id]||(reacts[r.message_id]=[]);
  if(p.eventType==='DELETE'){const i=L.findIndex(x=>x.uid===r.user_id&&x.e===r.emoji);if(i<0)return;L.splice(i,1)}
  else{if(L.some(x=>x.uid===r.user_id&&x.e===r.emoji))return;L.push({uid:r.user_id,e:r.emoji});reactEvent(r)}
  reactVer++;refresh();
}
function reactEvent(r){ // reaccionaron a un mensaje mío: aviso suave
  if(r.user_id===me)return;const m=msgById(r.message_id);if(!m||m.uid!==me)return;
  const c=chatOf(m.chat);if(!c||chatViewing(c.id)||muted(c.id))return;
  toast(`<b>${esc(first(r.user_id))}</b> reaccionó ${esc(r.emoji)} a tu mensaje: ${esc(clip(msgTxt(m.body),60))}`,'info',{ms:6000,key:'rx'+m._id,actions:[{l:'Ver',fn:()=>go('chat',{chat:c.id})}]});
}
const isLeadUid=uid=>{const m=members.find(x=>x.id===uid);return !!m&&m.role==='leader'}; // el team leader: sus @ llegan aunque esté silenciado
const todosIn=b=>/(^|\s)@todos\b/i.test(String(b||''));
function teamChat(){return chats.find(c=>c.kind==='team'&&!c._old)}
const chRank=c=>c.kind==='team'?0:c.kind==='floor'?1:2; // arriba Toda la mesa, después Todo el piso, después lo demás por lo último que se escribió
const isMember=uid=>members.some(m=>m.id===uid); // de mi mesa (tiene perfil para abrir)
// el chat viejo de quien se cambió de mesa: se lee hasta el día del cambio, no se escribe
const chX=c=>!!c&&c.kind==='dm'&&!!c.piso; // un privado entre dos mesas (dm_piso_20261218.sql)
const chPiso=c=>!!c&&(c.kind==='floor'||chX(c)); // entre mesas (todo el piso y esos privados) van mensajes, GIFs y datos compartidos
const dmPisoOk=()=>pisoOk()&&chats.some(c=>'piso' in c); // la base ya tiene los privados entre mesas: si no, no se ofrecen
const isOldChat=(c,cm=chatMem)=>!!(c&&c.kind!=='floor'&&(c.piso?!cm.some(x=>x.chat_id===c.id&&x.user_id===me):c.team_id!==profile.team_id)); // todo el piso y los privados entre mesas son de varias mesas: nunca son "el chat viejo"
function oldTeam(c){return oldTeams.find(t=>t.id===c.team_id)||{name:'tu mesa anterior',until:null}}
function chatsMine(ch,cm=chatMem){const l=[...ch];for(const c of l)c._old=isOldChat(c,cm);if(l.some(c=>c._old)&&!oldTeams.length)oldLoad();return l}
let oldAsk=0;
async function oldLoad(){if(Date.now()-oldAsk<6e4)return;oldAsk=Date.now();try{const r=await Q(sb.rpc('chat_archive_info'));oldTeams=r&&r.teams||[];oldPeople=r&&r.people||[];chatSig='';refresh()}catch(e){}}
function chatOf(id){return chats.find(c=>c.id===id)}
function chatPeople(c){return c.kind==='floor'?pisoGente():c.kind==='team'?(c._old?oldPeople.filter(p=>p.team_id===c.team_id&&p.active).map(p=>p.id):members.filter(m=>m.active).map(m=>m.id)):chatMem.filter(x=>x.chat_id===c.id).map(x=>x.user_id)}
function dmPisoPpl(){if(!pisoPpl)return;for(const c of chats)if(chX(c)&&!c._old){const u=dmOther(c);if(u!==me&&!pisoPpl.p[u]&&!members.some(m=>m.id===u)&&!pisoNoSe.has(u))pisoPplLoad(true,u)}} // el otro de un privado entre mesas que todavía no conozco (entró hoy): se pide una sola vez por persona
const chGone=c=>chX(c)&&!c._old&&!!pisoPpl&&(u=>u!==me&&!pisoPpl.p[u]&&!members.some(m=>m.id===u)&&pisoNoEsta.has(u))(dmOther(c)); // pregunté por él y la base no lo trae: lo dieron de baja (o a su mesa)
function dmOther(c){return chatPeople(c).find(u=>u!==me&&!isOldMe(u))||me}
const isOldMe=uid=>uid!==me&&oldTeams.some(t=>t.as_user===uid); // mi cuenta de la mesa anterior: sus mensajes son míos
function chatName(c){return !c?'':c.kind==='floor'?'Todo el piso':c.kind==='team'?(c._old?'Toda la mesa · '+oldTeam(c).name:'Toda la mesa'):c.kind==='dm'?(chGone(c)?'alguien que ya no está':memberName(dmOther(c))):(c.name||'Grupo')}
function myJoin(c){const r=chatMem.find(x=>x.chat_id===c.id&&x.user_id===me);return r?+new Date(r.added_at):0}
// un privado que borré (solo para mí, chat_clear): lo de antes de cleared_at no se ve y, sin nada nuevo, no sale en la lista (el dueño, 4/12/2026)
function clearT(cid){const r=chatMem.find(x=>x.chat_id===cid&&x.user_id===me);return r&&r.cleared_at?+new Date(r.cleared_at):0}
function clearPurge(){for(const k in msgs){const t=clearT(k);if(t)msgs[k]=msgs[k].filter(m=>m.t>t)}}
const chatDelOk=()=>chatMem.some(r=>'cleared_at' in r); // la base ya tiene borrar chats (chats_borrar_20261204.sql): si no, no se ofrece
const chatShown=c=>!(c.kind==='dm'&&clearT(c.id)&&!lastMsg(c.id)&&c.id!==chatCur);
function readT(cid){const r=reads[cid];if(r&&r.read_at)return +new Date(r.read_at);const c=chatOf(cid);return c&&c.kind!=='team'&&c.kind!=='floor'?myJoin(c):chatInitT}
function muted(cid){return !!(reads[cid]&&reads[cid].muted)}
function lastMsg(cid){const l=msgs[cid];return l&&l.length?l[l.length-1]:null}
function unread(cid){const c=chatOf(cid);if(c&&c._old)return 0;const t=readT(cid),fl=!!c&&c.kind==='floor';return (msgs[cid]||[]).filter(m=>m.uid!==me&&m.t>t&&!(fl&&isBot(m.uid))).length} // en todo el piso, los FTDs que anota Vitalis no cuentan como sin leer
function unreadAll(){return chats.reduce((a,c)=>a+(muted(c.id)||c.kind==='floor'?0:unread(c.id)),0)} // todo el piso no suma al número del menú: se ve adentro del chat
function mentionsMe(body){const f=nn((profile&&profile.name||'').split(/\s+/)[0]);return !!f&&(String(body).match(/@[A-Za-zÀ-ÿ]+/g)||[]).some(x=>nn(x.slice(1))===f)}
const clip=(s,n)=>{s=String(s||'').replace(/\s+/g,' ').trim();return s.length>n?s.slice(0,n-1)+'…':s};
/* imágenes: el mensaje empieza con [img:id:AnchoxAlto]; la imagen va aparte (chat_files) y se trae al verla */
const IMG_RE=/^\[img:([0-9a-f-]{36})(?::(\d+)x(\d+))?\]\s*/i;
const msgImg=b=>{const m=String(b||'').match(IMG_RE);return m?{id:m[1],w:+m[2]||0,h:+m[3]||0,rest:String(b).slice(m[0].length)}:null};
/* datos compartidos: el mensaje empieza con [card:id] y el título; la foto de la tarjeta va aparte (chat_cards) y se trae al verla */
const CARD_RE=/^\[card:([0-9a-f-]{36})\][ \t]*([^\n]*)\n?/i;
const msgCard=b=>{const m=String(b||'').match(CARD_RE);return m?{id:m[1],title:m[2].trim(),rest:String(b).slice(m[0].length).trim()}:null};
const POLL_RE=/^\[poll:([0-9a-f-]{36})\]\s?/;
const msgPoll=b=>{const m=String(b||'').match(POLL_RE);return m?{id:m[1],q:String(b).slice(m[0].length).trim()}:null};
const msgTxt=b=>{const i=msgImg(b);if(i)return '📷 Foto'+(i.rest?' · '+i.rest:'');const au=msgAud(b);if(au)return '🎤 '+(au.once?'Audio de una vez':'Audio '+secTxt(au.dur));const gf=msgGif(b);if(gf)return 'GIF'+(gf.rest?' · '+gf.rest:'');const k=msgCard(b);if(k)return '📊 '+(k.title||'Datos')+(k.rest?' · '+k.rest:'');const pl=msgPoll(b);return pl?'🗳️ Encuesta: '+pl.q:String(b||'')};
const cards={}; // id → {html, at} | {err} | {p: promesa}
let cardQ=new Set(),cardT=null;
function cardLoad(ids){ // se piden juntas las que faltan
  for(const id of ids)if(!cards[id]||(cards[id].err==='net'&&Date.now()-cards[id].t>3e4)){cards[id]={wait:1};cardQ.add(id)}
  if(!cardQ.size)return;
  clearTimeout(cardT);cardT=setTimeout(async()=>{const L=[...cardQ];cardQ=new Set();
    try{const rows=await Q(sb.from('chat_cards').select('id,html,created_at').in('id',L));
      for(const id of L)cards[id]={err:'gone'};
      for(const r of rows)cards[r.id]={html:shClean(r.html),at:+new Date(r.created_at)};
    }catch(e){for(const id of L)cards[id]={err:'net',t:Date.now()}}
    for(const el of document.querySelectorAll('[data-card]'))cardPaint(el);
  },40);
}
const cardWhen=t=>(ymd(new Date(t))===todayS()?'de las ':'del '+dm(ymd(new Date(t)))+' ')+hhmm(t);
// si lo compartido trae de dónde salió, la tarjeta se toca: lleva ahí (el botón "abrir" lo dice)
function cardLink(el){
  const ok=!!el.querySelector('.chc-b [data-ruta]')&&!el.closest('.sh-prev');el.classList.toggle('go',ok);
  const f=el.querySelector('.chc-f');if(!f)return;let g=f.querySelector('.chc-go');
  if(ok&&!g){g=document.createElement('span');g.className='chc-go';g.textContent='abrir ›';f.appendChild(g)}else if(!ok&&g)g.remove();
}
function cardPaint(el){ // pone la tarjeta si ya llegó
  const id=el.dataset.card,x=cards[id];
  if(!x||x.wait){cardLoad([id]);return}
  if(el.dataset.ok===id)return;
  const b=el.querySelector('.chc-b'),f=el.querySelector('.chc-w');
  if(x.html){b.innerHTML=x.html;shAvatars(b);if(f)f.textContent=' · datos '+cardWhen(x.at);el.dataset.ok=id;el.classList.remove('wait');cardLink(el)}
  else{b.innerHTML=`<span class="d">${x.err==='gone'?'Ya no está: la borró quien la compartió.':'No se pudo traer. Probá de nuevo en un rato.'}</span>`;el.classList.remove('wait')}
}

const imgs={}; // id → {url} | {err} | {p: promesa}
const imgBlob=(mime,data)=>{const bin=atob(data),u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);return URL.createObjectURL(new Blob([u8],{type:mime}))};
function imgLoad(id){
  const x=imgs[id];
  if(x&&!(x.err==='net'&&Date.now()-x.t>3e4))return x.p||Promise.resolve(x); // si falló la red, reintento después de 30 s
  const p=(async()=>{
    try{const c=await imgCacheGet(id);if(c&&c.data)return imgs[id]={url:imgBlob(c.mime,c.data)}}catch(e){} // ya la bajé antes en esta compu
    try{const [r]=await Q(sb.from('chat_files').select('mime,data').eq('id',id));
      if(!r)return imgs[id]={err:'gone'};
      imgCachePut(id,{mime:r.mime,data:r.data,at:Date.now()}); // la guardo para no volver a pedirla
      return imgs[id]={url:imgBlob(r.mime,r.data)}}
    catch(e){return imgs[id]={err:'net',t:Date.now()}}})();
  imgs[id]={p};return p;
}
function imgPaint(root){ // pone las imágenes que ya llegaron y pide las que faltan
  for(const el of root.querySelectorAll('[data-img]')){const id=el.dataset.img,x=imgs[id];
    if(x&&x.url){const im=el.querySelector('img');if(im&&im.getAttribute('src')!==x.url)im.src=x.url;el.classList.remove('wait','fail')}
    else if(x&&x.err&&!(x.err==='net'&&Date.now()-x.t>3e4)){el.classList.remove('wait');el.classList.add(x.err==='gone'?'gone':'fail')}
    else if(!el.dataset.w){el.dataset.w=1;imgLoad(id).then(()=>{delete el.dataset.w;if(el.isConnected)imgPaint(root)})}
  }
}
async function prepImg(file){ // la achico (1600 px como mucho) y la paso a webp para que pese poco
  if(!file||!/^image\//.test(file.type))throw new Error('IMG: eso no es una imagen');
  const bmp=await createImageBitmap(file);
  const k=Math.min(1,1600/Math.max(bmp.width,bmp.height)),w=Math.max(1,Math.round(bmp.width*k)),h=Math.max(1,Math.round(bmp.height*k));
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d').drawImage(bmp,0,0,w,h);bmp.close&&bmp.close();
  const enc=(t,q)=>new Promise(r=>cv.toBlob(r,t,q));
  let q=.82,blob=await enc('image/webp',q);
  if(!blob||blob.type!=='image/webp'){const c2=cv.getContext('2d');c2.globalCompositeOperation='destination-over';c2.fillStyle='#fff';c2.fillRect(0,0,w,h);blob=await enc('image/jpeg',q)}
  while(blob&&blob.size>950e3&&q>.35){q-=.15;blob=await enc(blob.type,q)}
  if(!blob||blob.size>1e6)throw new Error('IMG: la imagen es muy pesada');
  return {blob,mime:blob.type,w,h,url:URL.createObjectURL(blob)};
}
const b64=blob=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]||'');r.onerror=rej;r.readAsDataURL(blob)});
let chatAtt=null; // la imagen lista para mandar
const chatViewing=cid=>ready&&cur==='chat'&&chatCur===cid&&!document.hidden&&document.hasFocus()&&!locked&&!chatPadOn;

function chatsLoaded(ch,cm,rd,ms){
  chats=chatsMine(ch,cm);chatMem=cm;pisoPplLoad();dmPisoPpl(); // quién es quién en todo el piso (mesas.js)
  reads=Object.fromEntries(rd.map(r=>[r.chat_id,r]));
  msgs={};for(const r of ms){const m=M2X(r);if(m.t<=clearT(m.chat))continue;(msgs[m.chat]||(msgs[m.chat]=[])).push(m)}
  for(const k in msgs)msgs[k].sort((a,b)=>a.t-b.t);
  chatInitT=0;if(ready)setTimeout(avisoCheck,300);
  if(!rd.length&&chats.length){ // la primera vez, lo anterior cuenta como leído
    chatInitT=Date.now();
    const rows=chats.filter(c=>!c._old).map(c=>{const l=lastMsg(c.id);return {user_id:me,chat_id:c.id,read_at:new Date(l?l.t:0).toISOString(),muted:false}});
    for(const r of rows)reads[r.chat_id]=r;
    sb.from('chat_reads').upsert(rows,{onConflict:'user_id,chat_id'}).then(()=>{},()=>{});
  }
}
// llega un mensaje (en vivo o al ponerme al día)
function msgIn(m){
  if(!chatOf(m.chat)){catchUp(true);return false} // de un chat que todavía no tengo (me sumaron)
  if(m.t<=clearT(m.chat))return false; // de un privado que borré: lo de antes no vuelve
  const l=msgs[m.chat]||(msgs[m.chat]=[]);
  if(l.some(x=>x._id===m._id))return false;
  l.push(m);if(l.length>1&&l[l.length-2].t>m.t)l.sort((a,b)=>a.t-b.t);
  if(!chatOf(m.chat)._old)chatEvent(m);refresh();
  return true;
}
function msgGone(id){if(!id)return;for(const k in msgs)msgs[k]=msgs[k].filter(m=>m._id!==id);chatSig='';refresh()}
// un mensaje editado (hasta 1 minuto después de mandarlo): se cambia el texto, en el lugar
function msgEdit(m){const l=msgs[m.chat];if(!l)return;const x=l.find(y=>y._id===m._id);if(!x||(x.body===m.body&&x.edited===m.edited))return;x.body=m.body;x.edited=m.edited;chatSig='';refresh()}
// quién leyó: hasta dónde leyó cada uno del chat (chat_reads_of), se trae al abrir el chat y cada 30 s mientras se mira
let chatReads={},chatReadsAt={},chatEdit=null;
/* ---------- encuestas (pedido del dueño, 24/11/2026) ----------
   El mensaje es "[poll:id] pregunta"; los resultados se piden con polls_of al abrir el chat, cada 30 s como mucho mientras se mira, al votar y cuando
   otro vota (mesaPing('poll')). Se arma con el botón del chat o con "/vitalis encuesta ¿Pregunta? | opción | opción" (ahí el mensaje lo escribe Vitalis). */
let polls={},pollsAt={}; // chat → {id → encuesta}
async function pollsLoad(cid,force){
  if(!cid||!sb||!ready||chPiso(chatOf(cid)))return;if(!force&&(Date.now()-(pollsAt[cid]||0)<3e4||document.hidden))return;pollsAt[cid]=Date.now();
  try{const L=await Q(sb.rpc('polls_of',{cid}));const m={};for(const p of L||[])m[p.id]=p;
    if(JSON.stringify(m)!==JSON.stringify(polls[cid]||{})){polls[cid]=m;chatSig='';if(cur==='chat'&&chatCur===cid)V.chat.render({})}}catch(e){}
}
const pollOf=(cid,id)=>(polls[cid]||{})[id];
function pollEnd(p){ // cómo termina, en palabras
  if(p.closed)return `Cerrada${p.closed_at?' '+(ymd(new Date(p.closed_at))===todayS()?'a las '+hhmm(+new Date(p.closed_at)):dm(ymd(new Date(p.closed_at))))+'':''}`;
  if(p.closes_at){const d=new Date(p.closes_at);return `Cierra ${ymd(d)===todayS()?'hoy a las '+hhmm(+d):'el '+dm(ymd(d))+' a las '+hhmm(+d)}`}
  if(p.all_vote)return 'Termina cuando voten todos';
  return 'La cierra quien la armó';
}
function pollHTML(cid,p,pl){
  if(!p){if(Date.now()-(pollsAt[cid]||0)>2000)setTimeout(()=>pollsLoad(cid,true),0);return `<div class="ch-poll wait" data-poll="${esc(pl.id)}"><b class="pq">${esc(pl.q)}</b><span class="d">Trayendo la encuesta…</span></div>`}
  const tot=p.counts.reduce((a,b)=>a+b,0),mx=Math.max(1,...p.counts),mine=new Set(p.mine),canClose=!p.closed&&(p.by===me||isLeader());
  const who=i=>p.who?p.who.filter(w=>w.opt===i).map(w=>w.uid===me?'vos':first(w.uid)):[];
  const opts=p.options.map((o,i)=>{const n=p.counts[i]||0,w=who(i);return `<button type="button" class="po${mine.has(i)?' on':''}" data-pv="${i}" data-pid="${esc(p.id)}"${p.closed?' disabled':''} aria-pressed="${mine.has(i)}">
    <span class="po-l"><span class="po-k">${mine.has(i)?(p.multi?'☑':'●'):(p.multi?'☐':'○')}</span><span class="po-t">${esc(o)}</span><b class="po-n">${n}${tot?` · ${pct(n/tot)}`:''}</b></span>
    <i class="po-b"><i style="width:${n/mx*100}%"></i></i>${w.length?`<span class="po-w">${esc(w.join(', '))}</span>`:''}</button>`}).join('');
  return `<div class="ch-poll${p.closed?' off':''}" data-poll="${esc(p.id)}"><b class="pq">${esc(p.q)}</b><span class="d pk">${p.anon?'Anónima · ':''}${p.multi?'Varias opciones':'Una opción'} · ${pollEnd(p)}</span>
    <div class="po-l2">${opts}</div>
    <div class="po-f"><span class="d">${tot?`Votaron ${p.voted} de ${p.voters}`:'Nadie votó todavía'}${mine.size?' · votaste':''}</span>${p.multi&&!p.closed?`<button type="button" class="btn sm pri" data-pvote="${esc(p.id)}">Votar</button>`:''}${canClose?`<button type="button" class="btn sm" data-pclose="${esc(p.id)}">Cerrar encuesta</button>`:''}</div></div>`;
}
function pollModal(cid,pre){ // armar una encuesta
  const q=pre&&pre.q||'',o=pre&&pre.opts||[];
  modal({title:'Encuesta',body:`<label class="fld"><span>Pregunta</span><input id="plQ" maxlength="300" value="${esc(q)}" placeholder="¿Qué pedimos para el almuerzo?" autofocus></label>
    <label class="fld" style="margin-top:10px"><span>Opciones, una por línea (2 a 8)</span><textarea id="plO" rows="4" placeholder="Pizza\nEmpanadas">${esc(o.join('\n'))}</textarea></label>
    <div class="pl-opts"><label class="chk"><input type="checkbox" id="plAnon"> Anónima (no se ve quién votó qué)</label><label class="chk"><input type="checkbox" id="plMulti"> Se pueden elegir varias opciones</label></div>
    <div class="fld" style="margin-top:10px"><span>Termina</span><div class="seg pl-end"><button type="button" class="on" data-plend="manual">Cuando la cierre</button><button type="button" data-plend="all">Cuando voten todos</button><button type="button" data-plend="at">A una hora</button></div>
    <input type="datetime-local" id="plAt" hidden style="margin-top:8px"></div><div class="ebox" id="plErr"></div>`,
    actions:[{l:'Cancelar'},{l:'Mandar la encuesta',cls:'pri',fn:async api=>{
      const qq=api.q('#plQ').value.trim(),opts=api.q('#plO').value.split(/\n/).map(s=>s.trim()).filter(Boolean),end=(api.q('.pl-end .on')||{}).dataset.plend||'manual';
      if(!qq){api.q('#plErr').textContent='Escribí la pregunta.';return false}
      if(opts.length<2){api.q('#plErr').textContent='Poné al menos 2 opciones.';return false}
      let closes=null;if(end==='at'){const v=api.q('#plAt').value;if(!v||new Date(v)<=new Date()){api.q('#plErr').textContent='Elegí una hora que no haya pasado.';return false}closes=new Date(v).toISOString()}
      const ok=await B.pollCreate(cid,qq,opts,{anon:api.q('#plAnon').checked,multi:api.q('#plMulti').checked,closes,all:end==='all',bot:!!(pre&&pre.bot)});
      if(!ok){api.q('#plErr').textContent='No se pudo mandar. Probá de nuevo.';return false}}}]});
  const seg=$('.mbox .pl-end');if(seg)seg.addEventListener('click',e=>{const b=e.target.closest('[data-plend]');if(!b)return;for(const x of seg.children)x.classList.toggle('on',x===b);$('#plAt').hidden=b.dataset.plend!=='at';if(b.dataset.plend==='at'){const d=new Date(Date.now()+36e5);d.setSeconds(0,0);$('#plAt').value=new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,16);$('#plAt').focus()}});
}
const pollPick={}; // encuesta → opciones marcadas (de varias opciones, antes de Votar)
async function readsLoad(cid,force){
  if(!cid||!sb||!ready||(chatOf(cid)||{}).kind==='floor')return;if(!force&&(Date.now()-(chatReadsAt[cid]||0)<45e3||document.hidden))return;chatReadsAt[cid]=Date.now();
  audPlaysLoad(cid);audCheck();
  try{const rows=await Q(sb.rpc('chat_reads_of',{cid}));const m={};for(const r of rows||[])m[r.user_id]=+new Date(r.read_at);
    if(JSON.stringify(m)!==JSON.stringify(chatReads[cid]||{})){chatReads[cid]=m;chatSig='';if(cur==='chat'&&chatCur===cid)V.chat.render({})}}catch(e){}
}
function readersOf(m){const c=chatOf(m.chat);if(!c)return {yes:[],no:[]};const R=chatReads[m.chat]||{},yes=[],no=[];
  for(const u of chatPeople(c)){if(u===me||u===m.uid||isBot(u))continue;if((R[u]||0)>=m.t)yes.push(u);else no.push(u)}return {yes,no}}
function chatGone(cid){if(!cid)return;chats=chats.filter(c=>c.id!==cid);chatMem=chatMem.filter(x=>x.chat_id!==cid);delete msgs[cid];if(chatCur===cid)chatCur=null;closeToast('ch'+cid);extSocialClose('c:'+cid);refresh()}
// mientras el chat pide el PIN (o Vitalis está tapado), los avisos dicen quién escribió pero no lo que escribió
const chatShut=()=>locked||chatLocked();
const SHUT_TXT='Abrí el chat para verlo.';
// Vitalis escribe en "Toda la mesa" (felicita una venta o anuncia algo): avisa a todos aunque el chat esté silenciado.
let botAsk=0;
function cheerEvent(m,c){
  if(Date.now()-m.t>10*6e4)return;
  const gf=msgGif(m.body),txt=clip(gf&&gf.rest?gf.rest:msgTxt(m.body),160); // el festejo va con un GIF (4/12/2026): en el aviso, solo el texto. Lo de Vitalis (felicitar una venta, anunciar algo a la mesa) no es privado: se ve aunque el chat pida el PIN
  const pv=/^la previa/.test(m.body); // la previa del día (previa.js): aviso importante y la tarjeta de home se pone al día
  if(pv&&typeof previaLoad==='function')previaLoad(true).then(()=>{if(cur==='home')previaCard()});
  toast(pv?`<b>${esc(memberName(m.uid))}</b>: la previa de hoy ya está en Toda la mesa.`:`<b>${esc(memberName(m.uid))}</b>: ${esc(txt)}`,pv?'imp':'win',{ms:pv?15000:9000,key:'venta'+m._id,actions:chatViewing(c.id)?[]:[{l:'Abrir',fn:()=>go('chat',{chat:c.id})}]});
  if(Date.now()-chatSound>2500){chatSound=Date.now();pop()}
  if(pageAway())extSocial({k:'so:c:'+c.id,v:m._id,lvl:'info',title:'Vitalis en el chat',id:'Toda la mesa',kw:txt,meta:'',btns:[['open','Abrir chat',1],['close','Ok']]});
}
function chatEvent(m){
  if(m.uid===me)return;
  const c=chatOf(m.chat);if(!c)return;
  if(c.kind==='floor'){ // todo el piso no avisa cada mensaje ni cada FTD: solo si te nombran o te responden
    const nose=memberName(m.uid)==='—';if(nose)pisoPplLoad(true,m.uid);
    if(isBot(m.uid)||nose){for(const k in pisoPf)delete pisoPf[k];for(const k in pisoC)pisoC[k].at=0} // un FTD nuevo en el piso (o de alguien que todavía no conozco, que puede ser el Vitalis de otra mesa): los perfiles y las mesas guardadas ya no valen; se piden de nuevo al mirarlos (mesas.js)
    if(isBot(m.uid)&&Date.now()-m.t<6e4){pisoHoyAsk=0;if(chatViewing(c.id))pisoHoyLoad(true)} // la franja de hoy: se pide solo con el piso a la vista (si no, al abrirlo)
    if(isBot(m.uid)||!(mentionsMe(m.body)||(!!m.reply&&(msgById(m.reply)||{}).uid===me))){if(chatViewing(c.id))markRead(c.id);return}
  }
  if(chX(c)&&memberName(m.uid)==='—'&&!pisoNoSe.has(m.uid)){pisoPplLoad(true,m.uid);setTimeout(()=>chatEvent(m),2500);return} // me escribe alguien de otra mesa que todavía no conozco (entró hoy): pido quién es y aviso con su nombre
  if(!chX(c)&&!isBot(m.uid)&&memberName(m.uid)==='—'&&Date.now()-botAsk>6e4){ // alguien que todavía no conozco (la primera venta crea a Vitalis): traigo la lista y sigo
    botAsk=Date.now();Q(sb.from('profiles').select('*').eq('team_id',profile.team_id).order('name')).then(l=>{setMembers(l);chatEvent(m);refresh()}).catch(()=>{});return;
  }
  if(isBot(m.uid)&&m.reply){if(chatViewing(c.id))markRead(c.id);return} // la respuesta a un comando (/tests): no es un logro ni un anuncio, no avisa a toda la mesa
  if(isBot(m.uid)){cheerEvent(m,c);if(chatViewing(c.id))markRead(c.id);return}
  if(chatViewing(c.id)){markRead(c.id);return}
  if(m.aviso){avisoEvent(m,c);return} // un aviso del team leader o un administrador: llega aunque el chat esté silenciado
  if(Date.now()-m.t>10*6e4)return; // viejo (al reconectar): queda como no leído, sin aviso
  // silenciar un chat solo calla ese chat; si te nombran, te responden o el team leader escribe @todos / @vos, avisa igual
  const nm_=mentionsMe(m.body),rp=!!m.reply&&(msgById(m.reply)||{}).uid===me,td=todosIn(m.body);
  const force=isLeadUid(m.uid)&&(nm_||td),men=nm_||rp||force;
  if(muted(c.id)&&!men)return;
  const n=unread(c.id),who=first(m.uid),where=c.kind==='dm'?'':` en ${esc(chatName(c))}`,how=nm_?' te nombró':td&&force?' (a todos)':rp?' te respondió':'';
  const sh=chatShut(),txt=sh?SHUT_TXT:clip(msgTxt(m.body),140);
  toast(`<b>${esc(who)}</b>${where}${how}: ${sh?`<span class="dim">${SHUT_TXT}</span>`:esc(txt)}${n>1?` <span class="dim">· ${n} sin leer</span>`:''}`,force?'imp':'info',{ms:force?15000:9000,key:'ch'+c.id,actions:[{l:'Abrir',fn:()=>go('chat',{chat:c.id})}]});
  if(Date.now()-chatSound>2500){chatSound=Date.now();if(force)beep(1);else pop()}
  if(pageAway())extSocial({k:'so:c:'+c.id,v:m._id,lvl:force?'imp':'info',title:c.kind==='dm'?'Mensaje privado':chatName(c),id:who+how,kw:sh?SHUT_TXT+' (te pide el PIN)':clip(msgTxt(m.body),200),meta:n>1?`${n} sin leer`:'',btns:[['open','Abrir chat',1],['close','Ok']]});
}
// el aviso queda hasta que lo cierres (en Vitalis y en la tarjeta de la extensión); al entrar, los de hoy que no leíste
function avisoEvent(m,c){
  if(m.uid===me||Date.now()-m.t>12*36e5||m.t<=readT(c.id))return;
  const seen=local.get('avisos',[]);if(seen.includes(m._id))return;local.set('avisos',[...seen.slice(-60),m._id]);
  const sh=chatShut(),who=first(m.uid),k=sh?null:msgCard(m.body),txt=sh?SHUT_TXT:k?(k.title||'Datos')+(k.rest?': '+k.rest:''):msgTxt(m.body),where=c.kind==='team'?'':` en ${c.kind==='dm'?'tu privado':esc(chatName(c))}`;
  toast(`<b><svg class="ic" aria-hidden="true"><use href="#i-campana"/></svg> Aviso de ${esc(who)}</b>${where}: ${esc(clip(txt,180))}${k?' <span class="dim">(con datos)</span>':''}`,'imp',{sticky:true,key:'av'+m._id,actions:[{l:'Ver',fn:()=>go('chat',{chat:c.id})}]});
  if(Date.now()-chatSound>2500){chatSound=Date.now();beep(1)}
  if(pageAway())extSocial({k:'so:c:'+c.id+':a'+m._id,v:m._id,lvl:'imp',title:'Aviso de '+who,id:sh?SHUT_TXT:clip(k?(k.title||'Datos'):msgTxt(m.body),90),kw:sh?'Te pide el PIN.':clip(k?k.rest:'',200),meta:(c.kind==='team'?'Toda la mesa':chatName(c))+' · '+hhmm(m.t),btns:[['open','Ver',1],['close','Ok']]});
}
function avisoCheck(){if(!ready)return;for(const c of chats.filter(c=>!c._old))for(const m of (msgs[c.id]||[]).filter(x=>x.aviso&&!chatViewing(c.id)).slice(-3))avisoEvent(m,c)}
function markRead(cid){
  const l=lastMsg(cid);if(!l||isOldChat(chatOf(cid)))return;
  const r=reads[cid]||(reads[cid]={user_id:me,chat_id:cid,muted:false});
  if(r.read_at&&+new Date(r.read_at)>=l.t)return;
  r.read_at=new Date(l.t).toISOString();
  closeToast('ch'+cid);extSocialClose('c:'+cid);
  clearTimeout(readSave[cid]);readSave[cid]=setTimeout(()=>sb.from('chat_reads').upsert({user_id:me,chat_id:cid,read_at:r.read_at,muted:!!r.muted},{onConflict:'user_id,chat_id'}).then(()=>{},()=>{}),700);
  status();
}
// puesta al día (si el tiempo real se cortó): chats, integrantes y mensajes nuevos
let chatPolledAt=0;
async function chatPoll(full=true){
  if(!ready||!sb)return;
  try{
    let since=0;for(const k in msgs){const l=lastMsg(k);if(l&&l.t>since)since=l.t}
    if(!since&&chatPolledAt)since=chatPolledAt-5*6e4; // sin mensajes todavía: desde la vuelta anterior (con 5 min de margen por el reloj de la compu), no toda la semana otra vez
    const polled=Date.now();
    // los chats y quién está en cada uno llegan en vivo: se vuelven a pedir enteros solo en la vuelta completa (7/12/2026: eran ~70.000 pedidos)
    const [ch,cm,rows]=await Promise.all([
      full?Q(sb.from('chats').select('*')):null,
      full?Q(sb.from('chat_members').select('*')):null,
      Q(sb.from('messages').select('*').gte('created_at',new Date(since||Date.now()-7*864e5).toISOString()).order('created_at',{ascending:true}).limit(500)),
    ]);
    if(ch&&cm){const keep=new Set(ch.map(c=>c.id));
      for(const c of chats.filter(c=>!keep.has(c.id)))chatGone(c.id);
      chats=chatsMine(ch,cm);chatMem=cm;clearPurge();dmPisoPpl()}
    for(const r of rows)msgIn(M2X(r));chatPolledAt=polled;
    try{const ed=await Q(sb.from('messages').select('*').gte('edited_at',new Date(Date.now()-15*6e4).toISOString()).limit(100));for(const r of ed||[])msgEdit(M2X(r))}catch(e){} // lo editado hace poco
    if(chatCur&&cur==='chat'&&!document.hidden){readsLoad(chatCur);pollsLoad(chatCur)} // quién leyó y encuestas: solo con el chat a la vista
    if(reactOk&&full)try{ // reacciones de la última semana (por si se perdió alguna en vivo)
      const since7=Date.now()-7*864e5,rx=await Q(sb.from('message_reactions').select('message_id,user_id,emoji').gte('created_at',new Date(since7).toISOString()).limit(3000)),map={};
      for(const r of rx)(map[r.message_id]||(map[r.message_id]=[])).push({uid:r.user_id,e:r.emoji});
      let ch_=false;for(const k in msgs)for(const m of msgs[k])if(m.t>since7||map[m._id]){const a_=JSON.stringify(reacts[m._id]||[]),b_=JSON.stringify(map[m._id]||[]);if(a_!==b_&&(map[m._id]||reacts[m._id])){reacts[m._id]=map[m._id]||[];ch_=true}}
      if(ch_)reactVer++;
    }catch(e){}
    refresh();
  }catch(e){}
}

Object.assign(B,{
  async react(mid,e){ // pone o saca mi reacción
    const L=reacts[mid]||(reacts[mid]=[]),had=L.some(x=>x.uid===me&&x.e===e),undo=()=>{const l=reacts[mid]||[];reacts[mid]=had?[...l,{uid:me,e}]:l.filter(x=>!(x.uid===me&&x.e===e));reactVer++;refresh()};
    reacts[mid]=had?L.filter(x=>!(x.uid===me&&x.e===e)):[...L,{uid:me,e}];reactVer++;refresh();
    try{if(had)await Q(sb.from('message_reactions').delete().eq('message_id',mid).eq('user_id',me).eq('emoji',e));else await Q(sb.from('message_reactions').insert({message_id:mid,emoji:e}));return true}
    catch(err){undo();if(/message_reactions|PGRST205|42P01/.test(String(err&&(err.message||err.code))))toast('Las reacciones se activan en un rato (falta actualizar la base).','warn');else if(err&&err.code!=='23505')toast(esc(errMsg(err)),'err');return false}
  },
  async sendImg(cid,att,text,reply){
    try{const data=await b64(att.blob);const [f]=await Q(sb.from('chat_files').insert({chat_id:cid,mime:att.mime,w:att.w,h:att.h,data}).select('id'));
      imgs[f.id]={url:att.url};imgCachePut(f.id,{mime:att.mime,data,at:Date.now()}); // la que mandé tampoco se vuelve a pedir
      return await B.sendMsg(cid,`[img:${f.id}:${att.w}x${att.h}]`+(text?' '+text.slice(0,1900):''),reply);
    }catch(e){if(/chat_files|PGRST205|42P01/.test(String(e&&(e.message||e.code))))toast('Las imágenes se activan en un rato (falta actualizar la base).','warn');else dbErr(e);return false}
  },
  async vitalisSay(cid,txt){ // admin / team leader: mandar por Vitalis (el mensaje llega a todos por tiempo real)
    try{await Q(sb.rpc('vitalis_say',{txt,cid}));return true}
    catch(e){if(/vitalis_say|PGRST202|42883|does not exist/.test(String(e&&(e.message||e.code))))toast('El comando /vitalis se activa en un rato (falta actualizar la base).','warn');else toast(esc(errMsg(e)),'err');return false}
  },
  async sendMsg(cid,body,reply){
    try{const row=await Q(sb.from('messages').insert(reply?{chat_id:cid,body,reply_to:reply}:{chat_id:cid,body}).select().single());msgIn(M2X(row));markRead(cid);botCmdAfter(row);return true}
    catch(e){toast(esc(errMsg(e)),/^SLOW/.test(String(e.message||''))?'warn':'err');return false}
  },
  async delMsg(id){try{await Q(sb.from('messages').delete().eq('id',id));msgGone(id);return true}catch(e){dbErr(e);return false}},
  async editMsg(id,body){try{const row=await Q(sb.from('messages').update({body}).eq('id',id).select().single());msgEdit(M2X(row));return true}
    catch(e){toast(/EDIT_LATE/.test(String(e&&e.message||''))?'Ya pasó el minuto: no se puede editar.':esc(errMsg(e)),'warn');return false}},
  async pollCreate(cid,q,opts,o={}){
    try{await Q(sb.rpc('poll_create',{cid,q,opts,anon:!!o.anon,multi:!!o.multi,closes_at:o.closes||null,all_vote:!!o.all,as_bot:!!o.bot}));await chatPoll();pollsLoad(cid,true);return true}
    catch(e){toast(esc(errMsg(e)),'err');return false}
  },
  async pollVote(cid,pid,opts){try{await Q(sb.rpc('poll_vote',{pid,opts}));delete pollPick[pid];await pollsLoad(cid,true);mesaPing('poll');return true}catch(e){toast(/CLOSED/.test(String(e&&e.message||''))?'La encuesta ya cerró.':esc(errMsg(e)),'warn');pollsLoad(cid,true);return false}},
  async pollClose(cid,pid){try{await Q(sb.rpc('poll_close',{pid}));await pollsLoad(cid,true);mesaPing('poll');return true}catch(e){toast(esc(errMsg(e)),'err');return false}},
  async chatCreate(nm,people){try{const id=await Q(sb.rpc('chat_create',{nm,people}));await chatPoll();return id}catch(e){toast(esc(errMsg(e)),'err');return null}},
  async chatAdd(cid,people){try{await Q(sb.rpc('chat_add',{cid,people}));await chatPoll();return true}catch(e){toast(esc(errMsg(e)),'err');return false}},
  async chatLeave(cid,uid){
    try{await Q(sb.rpc('chat_leave',{cid,uid:uid||null}));
      if(!uid||uid===me)chatGone(cid);else{chatMem=chatMem.filter(x=>!(x.chat_id===cid&&x.user_id===uid));refresh()}return true}
    catch(e){toast(esc(errMsg(e)),'err');return false}
  },
  async chatClear(cid){ // borrar un privado solo para mí
    try{const r=await Q(sb.rpc('chat_clear',{cid}));const row=chatMem.find(x=>x.chat_id===cid&&x.user_id===me);if(row)row.cleared_at=r&&r.at||new Date().toISOString();
      msgs[cid]=[];chatMore[cid]=false;if(chatCur===cid){chatCur=null;local.set('chatCur',null)}closeToast('ch'+cid);extSocialClose('c:'+cid);chatSig='';refresh();return true}
    catch(e){toast(esc(errMsg(e)),'err');return false}
  },
  async chatDelete(cid){ // borrar un grupo para todos (el admin)
    try{await Q(sb.rpc('chat_delete',{cid}));chatGone(cid);local.set('chatCur',null);return true}catch(e){toast(esc(errMsg(e)),'err');return false}
  },
  async chatRename(cid,nm){try{await Q(sb.rpc('chat_rename',{cid,nm}));const c=chatOf(cid);if(c)c.name=nm.trim().replace(/\s+/g,' ');refresh();return true}catch(e){toast(esc(errMsg(e)),'err');return false}},
  async chatDm(uid){try{const id=await Q(sb.rpc('chat_dm',{uid}));if(!chatOf(id))await chatPoll();return id}catch(e){toast(esc(errMsg(e)),'err');return null}},
  async chatMute(cid,v){
    const l=lastMsg(cid),r=reads[cid]||(reads[cid]={user_id:me,chat_id:cid,read_at:new Date(l?l.t:0).toISOString()});
    try{await Q(sb.from('chat_reads').upsert({user_id:me,chat_id:cid,read_at:r.read_at,muted:v},{onConflict:'user_id,chat_id'}));r.muted=v;refresh();return true}catch(e){dbErr(e);return false}
  },
  async olderMsgs(cid){
    const l=msgs[cid]||(msgs[cid]=[]),o=l[0];
    try{let q=sb.from('messages').select('*').eq('chat_id',cid);if(o)q=q.lt('created_at',o.at);const ct=clearT(cid);if(ct)q=q.gt('created_at',new Date(ct).toISOString());
      const rows=await Q(q.order('created_at',{ascending:false}).limit(100));
      for(const r of rows){const m=M2X(r);if(!l.some(x=>x._id===m._id))l.push(m)}
      l.sort((a,b)=>a.t-b.t);chatMore[cid]=rows.length===100;
      if(reactOk&&rows.length)try{const rx=await Q(sb.from('message_reactions').select('message_id,user_id,emoji').in('message_id',rows.map(r=>r.id)));
        for(const r of rows)reacts[r.id]=[];for(const r of rx)reacts[r.message_id].push({uid:r.user_id,e:r.emoji});reactVer++}catch(e){}
      return rows.length}
    catch(e){dbErr(e);return 0}
  },
});

/* ---------- pantalla ---------- */
// a quién nombra un @ (el dueño, 18/12/2026: "cada vez que un usuario sea mencionado, se pueda clickear para ver su ficha"): por el primer nombre,
// entre los de la mesa (los activos primero). @todos, Vitalis y los de otra mesa (todo el piso) no tienen ficha acá: quedan como texto.
const atFirst=s=>nn(String(s||'').split(/\s+/)[0]).split(' ')[0]; // el primer tramo de letras del nombre ("Jean-Pierre" → jean), como lo corta el @
function atWho(n,c){ // a quién nombra un @ (por el primer nombre): los de la mesa y, en todo el piso, los de todas
  const f=atFirst(n);if(!f||(c&&c._old))return [];
  if(chPiso(c)){if(!pisoPpl)return [];
    return Object.keys(pisoPpl.p).filter(u=>!pisoPpl.p[u].bot&&pisoPpl.p[u].role!=='director'&&atFirst(pisoPpl.p[u].name)===f&&profOk(u)).map(u=>({id:u,name:pisoPpl.p[u].name}))}
  const L=members.filter(m=>!isBot(m.id)&&m.role!=='director'&&atFirst(m.name)===f),a=L.filter(m=>m.active);return a.length?a:L;
}
function atOpen(n){ // el @ abre el perfil (18/12/2026: "cada mención a un nombre es un perfil"); si hay dos con ese nombre, pregunta
  const c=cur==='chat'?chatOf(chatCur):null,L=atWho(n,c);if(!L.length)return;
  if(L.length===1){openProfile(L[0].id);return}
  modal({title:'¿De quién?',body:`<div class="at-pick">${L.map(m=>`<button type="button" class="btn" data-atp="${esc(m.id)}">${avatar(m.name)}<span class="keep">${esc(m.name)}</span>${chPiso(c)?pisoChip(m.id):''}</button>`).join('')}</div>`,
    onOpen:api=>api.box.addEventListener('click',e=>{const p=e.target.closest('[data-atp]');if(!p)return;api.close();openProfile(p.dataset.atp)})});
}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-at]');if(!b||!ready)return;e.preventDefault();atOpen(b.dataset.at)});
// lo que escribe Vitalis ("🔥 Camila Ro hizo un FTD"): el nombre de alguien de su mesa también es su perfil
const nmLk={}; // por mesa: la lista de nombres y su expresión, mientras no cambie la gente
function nmLinks(h,bu,c){
  const tid=pisoMesa(bu);if(!tid||(c&&c._old))return h;
  const sg=pisoVer+'|'+members.length+'|'+(pisoPpl?pisoPpl.at:0);let K=nmLk[tid];
  if(!K||K.sg!==sg){
  const P=tid===profile.team_id?members.map(m=>({id:m.id,name:m.name})):pisoPpl?Object.keys(pisoPpl.p).filter(u=>pisoPpl.p[u].team_id===tid).map(u=>({id:u,name:pisoPpl.p[u].name})):[];
  const by=new Map();for(const x of P){if(!x.name||x.name.length<3||!profOk(x.id))continue;const k=esc(x.name);by.set(k,by.has(k)?'':x.id)} // dos con el mismo nombre: no se sabe cuál es
  K=nmLk[tid]={sg,by,re:by.size?new RegExp('(^|[\\s(¡¿«:,;])('+[...by.keys()].sort((a,b)=>b.length-a.length).map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}\\p{N}])','gu'):null};
  }
  return K.re?h.replace(K.re,(x,s,nm)=>K.by.get(nm)?`${s}<span${pfA(K.by.get(nm))}>${nm}</span>`:x):h;
}
function fmtBody(t,c,bu){ // c: el chat donde se dibuja (para saber a quién nombra un @); bu: si lo escribió Vitalis, cuál
  let h=esc(t);
  if(bu)h=nmLinks(h,bu,c);
  h=h.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]]/g,u=>{
    const r=rutaDe(u);if(r)return `<a href="${esc(r.h)}" class="ch-ruta" title="Abrir en Vitalis">${esc(r.t)}</a>`; // un enlace de Vitalis se abre acá mismo, con su nombre (rutas.js)
    return `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`});
  h=h.replace(/(^|\s)@([A-Za-zÀ-ÿ]+)/g,(x,s,n)=>atWho(n,c).length?`${s}<button type="button" class="ch-at" data-at="${n}" title="Ver su perfil">@${n}</button>`:`${s}<span class="ch-at">@${n}</span>`); // un @ se toca y abre su perfil
  return h.replace(/\n/g,'<br>');
}
function chDay(d){const t=todayS();return d===t?'Hoy':d===addDays(t,-1)?'Ayer':`${DIAL[parseYMD(d).getDay()]} ${dm(d)}`}
function chatIcon(c){
  if(c.kind==='team')return `<span class="ch-ic team"><svg aria-hidden="true"><use href="#logo"/></svg></span>`;
  if(c.kind==='floor')return `<span class="ch-ic floor"><svg class="ic" aria-hidden="true"><use href="#i-globe"/></svg></span>`;
  if(chX(c)){const n=memberName(dmOther(c));return `<span class="av" style="--h:${avHue(n)}" aria-hidden="true">${esc(initials(n))}</span>`} // de otra mesa: sus iniciales (la foto es de cada mesa)
  if(c.kind==='dm')return avatar(memberName(dmOther(c)));
  return `<span class="ch-ic" style="--h:${avHue(c.name)}">${esc(initials(c.name))}</span>`;
}
function growIn(i){i.style.height='auto';i.style.height=Math.min(170,i.scrollHeight+2)+'px'}
function chatNew(){
  const act=members.filter(m=>m.active&&m.id!==me),otras=dmPisoOk()?pisoOtras():[];
  modal({title:'Nuevo chat',body:`<label class="fld"><span>Nombre del grupo</span><input name="nm" maxlength="40" placeholder="Ej.: Los del fondo"></label>
    <p class="note">Elegí una persona para hablar en privado, o varias para armar un grupo.</p>
    <div class="ch-pick">${act.map(m=>`<label class="ch-pk"><input type="checkbox" value="${esc(m.id)}">${avatar(m.name)}<span>${esc(m.name)}</span></label>`).join('')}</div>
    ${otras.length?`<details class="ger-d ch-otras"><summary>de otras mesas <span class="d">· ${plural(otras.length,'persona')}</span></summary>
      <p class="note">Tocá a alguien de otra mesa para escribirle en privado.</p>
      <input type="search" name="qx" placeholder="Buscar por nombre o por mesa" aria-label="Buscar a alguien de otra mesa" autocomplete="off">
      <div class="ch-pick">${otras.map(p=>`<button type="button" class="ch-pk" data-dmx="${esc(p.id)}" data-q="${esc(nn(p.name+' '+p.mesa))}"><span class="av" style="--h:${avHue(p.name)}" aria-hidden="true">${esc(initials(p.name))}</span><span class="keep">${esc(p.name)}</span>${mesaChip(p.team_id)}</button>`).join('')}</div></details>`:''}`,
    onOpen:api=>{ // alguien de otra mesa: un toque y se abre el privado (entre mesas no hay grupos)
      const q=api.q('[name=qx]');if(!q)return;
      q.addEventListener('input',()=>{const v=nn(q.value);for(const b of api.box.querySelectorAll('[data-dmx]'))b.hidden=!!v&&!b.dataset.q.includes(v)});
      api.box.addEventListener('click',async e=>{const b=e.target.closest('[data-dmx]');if(!b||b.disabled)return;b.disabled=true;const id=await B.chatDm(b.dataset.dmx);b.disabled=false;if(id){api.close();go('chat',{chat:id})}});
    },
    actions:[{l:'cancelar'},{l:'crear',cls:'pri',fn:async api=>{
      const ids=[...api.box.querySelectorAll('.ch-pick input:checked')].map(x=>x.value),nm=api.q('[name=nm]').value.trim();
      if(!ids.length){toast('Elegí al menos una persona.','warn');return false}
      if(ids.length===1&&!nm){const id=await B.chatDm(ids[0]);if(id)go('chat',{chat:id});return !!id}
      if(!nm){toast('Ponele un nombre al grupo.','warn');api.q('[name=nm]').focus();return false}
      const id=await B.chatCreate(nm,ids);if(id){go('chat',{chat:id});toast(`Grupo <b>${esc(nm)}</b> creado.`)}return !!id}}]});
}
function chatPeopleModal(c){
  const draw=api=>{
    const ppl=chatPeople(c),own=c.created_by===me,out=members.filter(m=>m.active&&!ppl.includes(m.id));
    api.mb.innerHTML=`<div class="frow"><label class="fld" style="flex:1"><span>Nombre</span><input name="nm" maxlength="40" value="${esc(c.name||'')}"></label><button type="button" class="btn sm" data-g="ren">Guardar</button></div>
      <div class="ch-ppl">${ppl.map(u=>`<div class="ch-pp"><button type="button" class="avb" data-prof="${esc(u)}" title="Ver perfil">${avatar(memberName(u))}</button><span class="nm">${esc(memberName(u))}${u===me?' <span class="dim">(vos)</span>':''}${u===c.created_by?' <span class="dim">· lo creó</span>':''}</span>${own&&u!==me?`<button type="button" class="ib del" data-g="rm" data-u="${esc(u)}">Sacar</button>`:''}</div>`).join('')}</div>
      ${out.length?`<div class="frow" style="margin-top:12px"><select name="add" style="flex:1" aria-label="Sumar a alguien"><option value="">Sumar a…</option>${out.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select><button type="button" class="btn sm" data-g="add">Sumar</button></div>`:''}`;
  };
  modal({title:esc(chatName(c)),body:'',actions:[
      {l:'Salir del grupo',cls:'danger',fn:async()=>{if(!await confirmar('Salir del grupo',`¿Salís de <b>${esc(chatName(c))}</b>?`,'salir',true))return false;const ok=await B.chatLeave(c.id);if(ok)toast(`Saliste de <b>${esc(chatName(c))}</b>.`);return ok}},
      {l:'listo',cls:'pri'}],
    onOpen:api=>{draw(api);api.mb.addEventListener('click',async e=>{const b=e.target.closest('[data-g]');if(!b)return;const g=b.dataset.g;
      if(g==='ren'){const v=api.q('[name=nm]').value;if(await B.chatRename(c.id,v)){toast('Nombre guardado.');api.box.querySelector('.mt').textContent=chatName(c);draw(api)}}
      else if(g==='add'){const v=api.q('[name=add]').value;if(v&&await B.chatAdd(c.id,[v])){toast(`${esc(memberName(v))} se sumó al grupo.`);draw(api)}}
      else if(g==='rm'){const u=b.dataset.u;if(await B.chatLeave(c.id,u)){toast(`Sacaste a ${esc(memberName(u))} del grupo.`);draw(api)}}
    })}});
}

V.chat={
  build(){
    $('#chList').addEventListener('click',e=>{const b=e.target.closest('[data-chat]');if(b)this.open(b.dataset.chat)});
    $('#chNew').addEventListener('click',chatNew);
    $('#chForm').addEventListener('submit',e=>{e.preventDefault();this.send()});
    const i=$('#chIn');
    i.addEventListener('keydown',e=>{
      if(this.menKey(e))return;
      if(botCmdKey(e))return;
      if(e.key==='Escape'&&$('#chCmd')&&!$('#chCmd').hidden){e.preventDefault();e.stopPropagation();botCmdSug(true);return}
      if(e.key==='Escape'&&chatReply){e.preventDefault();e.stopPropagation();this.reply(null);return}
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();this.send()}});
    i.addEventListener('input',()=>{if(chatCur)chatDrafts[chatCur]=i.value;growIn(i);this.men();botCmdSug()});
    i.addEventListener('blur',()=>setTimeout(()=>botCmdSug(true),150));
    i.addEventListener('click',()=>this.men());
    i.addEventListener('blur',()=>setTimeout(()=>this.men(true),150));
    $('#chMen').addEventListener('mousedown',e=>{const b=e.target.closest('[data-men]');if(!b)return;e.preventDefault();this.menPut(b.dataset.men)});
    $('#chRep').addEventListener('click',e=>{if(e.target.closest('[data-repx]')){if(chatEdit)this.editOff();else this.reply(null)}});
    i.addEventListener('paste',e=>{const it=[...(e.clipboardData&&e.clipboardData.items||[])].find(x=>x.kind==='file'&&/^image\//.test(x.type));
      if(!it)return;const f=it.getAsFile();if(!f)return;
      if(!e.clipboardData.types.includes('text/plain'))e.preventDefault();
      this.attFile(f)});
    $('#chPic').addEventListener('click',()=>$('#chFile').click());
    $('#chPoll').addEventListener('click',()=>{if(chatCur)pollModal(chatCur)});
    chatMediaWire(); // GIFs y audios
    $('#chFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(f)this.attFile(f)});
    $('#chAtt').addEventListener('click',e=>{if(e.target.closest('[data-attx]'))this.att(null)});
    const mn=$('#chMain');
    mn.addEventListener('dragover',e=>{if([...(e.dataTransfer&&e.dataTransfer.items||[])].some(x=>x.kind==='file')){e.preventDefault();mn.classList.add('drop')}});
    mn.addEventListener('dragleave',e=>{if(!mn.contains(e.relatedTarget))mn.classList.remove('drop')});
    mn.addEventListener('drop',e=>{mn.classList.remove('drop');const f=[...(e.dataTransfer&&e.dataTransfer.files||[])].find(x=>/^image\//.test(x.type));if(!f)return;e.preventDefault();this.attFile(f)});
    $('#chMsgs').addEventListener('click',async e=>{
      const kg=e.target.closest('.ch-card.go');if(kg&&!e.target.closest('[data-prof],a,summary')&&!String(getSelection()||'')){cardGo(kg);return} // algo compartido: abre de dónde salió (share.js)
      const rx=e.target.closest('[data-rx]');if(rx){B.react(rx.dataset.mid,rx.dataset.rx);return}
      const rp=e.target.closest('[data-reply]');if(rp){const m=msgById(rp.dataset.reply);if(m)this.reply(m);return}
      const pk=e.target.closest('[data-rpick]');if(pk){this.pick(pk);return}
      const q=e.target.closest('[data-goto]');if(q){this.goto(q.dataset.goto);return}
      const pic=e.target.closest('[data-img]');
      if(pic){const x=imgs[pic.dataset.img];if(x&&x.url)imgView(x.url);return}
      const d=e.target.closest('[data-del]');
      if(d){if(await confirmar('Borrar mensaje','¿Lo borro para todos?','borrar',true))B.delMsg(d.dataset.del);return}
      const ed=e.target.closest('[data-edit]');if(ed){const m=msgById(ed.dataset.edit);if(m)this.edit(m);return}
      const sn=e.target.closest('[data-seen]');if(sn){const m=msgById(sn.dataset.seen);if(m)this.seen(m);return}
      const pv=e.target.closest('[data-pv]');if(pv){const p=pollOf(chatCur,pv.dataset.pid);if(!p||p.closed)return;const k=+pv.dataset.pv;
        if(!p.multi){B.pollVote(chatCur,p.id,[k]);return}
        const S=pollPick[p.id]||(pollPick[p.id]=new Set(p.mine));if(S.has(k))S.delete(k);else S.add(k);pv.classList.toggle('on',S.has(k));pv.setAttribute('aria-pressed',S.has(k));pv.querySelector('.po-k').textContent=S.has(k)?'☑':'☐';return}
      const pvo=e.target.closest('[data-pvote]');if(pvo){const S=pollPick[pvo.dataset.pvote];if(!S||!S.size)return toast('Marcá al menos una opción.','warn');B.pollVote(chatCur,pvo.dataset.pvote,[...S]);return}
      const pc=e.target.closest('[data-pclose]');if(pc){const pid=pc.dataset.pclose;modal({title:'Cerrar la encuesta',body:'<p>No se vota más. Los resultados quedan a la vista.</p>',actions:[{l:'Cancelar'},{l:'Cerrar encuesta',cls:'pri',fn:()=>{B.pollClose(chatCur,pid)}}]});return}
      const o=e.target.closest('[data-older]');
      if(o){o.disabled=true;const el=$('#chMsgs'),h=el.scrollHeight;await B.olderMsgs(chatCur);chatSig='';this.render({});el.scrollTop=el.scrollHeight-h}
    });
    $('#chHead').addEventListener('click',async e=>{const b=e.target.closest('[data-ch]');if(!b)return;const c=chatOf(chatCur),a=b.dataset.ch;
      if(a==='back'){chatCur=null;local.set('chatCur',null);this.render({});return}
      if(a==='lock'){chatShutNow();return}
      if(!c)return;
      if(a==='mute'){const v=!muted(c.id);if(await B.chatMute(c.id,v))toast(v?`Silenciaste <b>${esc(chatName(c))}</b>: no te llegan avisos (salvo que te nombren con @).`:`Avisos de <b>${esc(chatName(c))}</b> activados.`,v?'warn':'ok')}
      else if(a==='people')chatPeopleModal(c);
      else if(a==='clear'){if(await confirmar('Borrar chat',`¿Borrás el chat con <b>${esc(chatName(c))}</b>? Se borra <b>solo para vos</b>: deja de aparecer en tu lista y no vas a ver los mensajes de antes. Si te escribe, vuelve a aparecer.`,'borrar',true)&&await B.chatClear(c.id))toast(`Borraste el chat con <b>${esc(chatName(c))}</b>.`)}
      else if(a==='del'){if(await confirmar('Borrar grupo',`¿Borrás <b>${esc(chatName(c))}</b> para todos? Se van sus mensajes, fotos y encuestas, y nadie lo va a ver más.`,'borrar para todos',true)&&await B.chatDelete(c.id))toast(`Borraste el grupo <b>${esc(chatName(c))}</b>.`)}
    });
    $('#chMsgs').addEventListener('scroll',()=>{const el=$('#chMsgs');if(chatCur&&el.scrollHeight-el.scrollTop-el.clientHeight<40&&chatViewing(chatCur))markRead(chatCur)},{passive:true});
  },
  open(cid){
    if(chatReply&&chatReply.chat!==cid)this.reply(null);
    if(chatEdit)this.editOff();
    if(rec&&rec.cid!==cid)recStop(false);if(cid!==chatCur)audStop();
    chatCur=cid;local.set('chatCur',cid);chatSig='';this.render({});readsLoad(cid,true);pollsLoad(cid,true);
    if(chatMore[cid]===undefined&&(msgs[cid]||[]).length<40)B.olderMsgs(cid).then(()=>{chatSig='';if(cur==='chat'&&chatCur===cid)this.render({})});
    setTimeout(()=>{const i=$('#chIn');if(i&&!matchMedia('(pointer:coarse)').matches)i.focus()},0);
  },
  async send(){
    botCmdSug(true);
    const i=$('#chIn'),v=i.value.trim(),cid=chatCur,att=chatAtt,rep=chatReply&&chatReply.chat===cid?chatReply._id:null;if((!v&&!att)||!cid)return;
    if(!att&&/^\/[A-Za-z]/.test(v)&&chPiso(chatOf(cid)))return toast(chX(chatOf(cid))?'Los comandos van en el chat de tu mesa, no entre mesas.':'Los comandos van en el chat de tu mesa, no en todo el piso.','warn');
    if(!att&&/^\/vitalis\b/i.test(v)){ // mandar por Vitalis (solo admin / team leader); "/vitalis encuesta …" la arma cualquiera
      const txt=v.replace(/^\/vitalis\b\s*/i,'').trim();
      const enc=/^encuestas?\b\s*/i.exec(txt);
      if(enc||!txt&&!isLeader()){ // /vitalis encuesta ¿Pregunta? | opción | opción  (sin opciones, abre el armador)
        const parts=txt.slice(enc?enc[0].length:0).split('|').map(s=>s.trim()).filter(Boolean),q=parts[0]||'',opts=parts.slice(1);
        i.value='';chatDrafts[cid]='';growIn(i);this.men(true);
        if(q&&opts.length>=2){if(!await B.pollCreate(cid,q,opts,{bot:true})){i.value=v;chatDrafts[cid]=v;growIn(i)}}
        else pollModal(cid,{q,opts,bot:true});
        return;
      }
      if(!isLeader())return toast('El comando /vitalis es solo para administradores y team leaders. Para una encuesta: <b>/vitalis encuesta ¿Pregunta? | opción | opción</b>','warn');
      if(!txt)return toast('Escribí el mensaje: <b>/vitalis tu mensaje</b>, o <b>/vitalis encuesta ¿Pregunta? | opción | opción</b>','warn');
      i.value='';chatDrafts[cid]='';growIn(i);this.men(true);
      const ok=await B.vitalisSay(cid,txt);
      if(!ok){i.value=v;chatDrafts[cid]=v;growIn(i)}
      return;
    }
    if(chatEdit){ // editar en vez de mandar
      const m=chatEdit,pre=(m.body.match(/^\[(?:img|card|gif):[^\]]*\]\s?/)||[''])[0];
      if(!v&&!pre)return;this.editOff();const ok=await B.editMsg(m._id,pre?pre.replace(/\s?$/,'')+(v?' '+v:''):v);if(!ok)this.edit(m);return;
    }
    i.value='';chatDrafts[cid]='';growIn(i);this.men(true);const back=chatReply;this.reply(null);
    if(!att&&GIF_LINK.test(v)){const g=await gifFromLink(v);if(g&&await gifSend(cid,g,rep))return} // un link de Tenor, GIPHY o Klipy solo: va como GIF
    if(att){this.att(null,true);const sb_=$('#chForm .pri');sb_.disabled=true;
      const ok=await B.sendImg(cid,att,v,rep);sb_.disabled=false;
      if(!ok){this.att(att);this.reply(back);if(!i.value){i.value=v;chatDrafts[cid]=v;growIn(i)}}return}
    const ok=await B.sendMsg(cid,v,rep);
    if(!ok){this.reply(back);if(!i.value){i.value=v;chatDrafts[cid]=v;growIn(i)}}
  },
  edit(m){ // editar el propio mensaje (hasta 1 minuto después de mandarlo)
    if(Date.now()-m.t>6e4)return toast('Ya pasó el minuto: no se puede editar.','warn');
    this.reply(null);chatEdit=m;const el=$('#chRep'),i=$('#chIn');el.hidden=false;
    el.innerHTML=`<span class="ic">✎</span><span class="tx">Editando tu mensaje <span class="d">(hasta 1 minuto después de mandarlo)</span></span><button type="button" class="ib" data-repx aria-label="No editar">✕</button>`;
    i.value=msgTxt(m.body);growIn(i);i.focus();
  },
  editOff(){if(!chatEdit)return;chatEdit=null;const el=$('#chRep'),i=$('#chIn');el.hidden=true;el.innerHTML='';i.value=chatDrafts[chatCur]||'';growIn(i)},
  seen(m){ // quién leyó este mensaje
    const {yes,no}=readersOf(m),c=chatOf(m.chat),R=chatReads[m.chat]||{};
    const li=(u,ok)=>`<li class="${ok?'ok':'d'}"${pfA(u)}>${avU(u,memberName(u))}<span>${esc(memberName(u))}</span><small>${ok?esc(whenTxt(new Date(R[u]))):'todavía no'}</small></li>`;
    modal({title:'Quién lo leyó',body:`<p class="p-sub" style="margin:0 0 8px">${esc(clip(msgTxt(m.body),120))}</p>${yes.length||no.length?`<ul class="ch-seen-l">${yes.map(u=>li(u,true)).join('')}${no.map(u=>li(u,false)).join('')}</ul>`:'<p class="p-sub">No hay nadie más en este chat.</p>'}`});
    readsLoad(m.chat,true);
  },
  reply(m){ // responder a un mensaje
    if(m)this.editOff();
    chatReply=m||null;const el=$('#chRep');el.hidden=!m;
    el.innerHTML=m?`<span class="ic">↩</span><span class="tx">Respondiendo a <b>${esc(m.uid===me?'vos':first(m.uid))}</b>: ${esc(clip(msgTxt(m.body),90))}</span><button type="button" class="ib" data-repx aria-label="No responder">✕</button>`:'';
    if(m)$('#chIn').focus();
  },
  goto(id){ // ir al mensaje respondido
    const el=$('#chMsgs').querySelector(`[data-mid="${CSS.escape(id)}"]`);
    if(!el)return toast('Ese mensaje es más viejo: tocá <b>Ver anteriores</b>.','warn');
    el.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),1400);
  },
  pick(btn){ // elegir una reacción
    document.querySelectorAll('.rx-pick').forEach(x=>x.remove());
    const mid=btn.dataset.rpick,mine=(reacts[mid]||[]).filter(x=>x.uid===me).map(x=>x.e);
    const p=document.createElement('div');p.className='rx-pick';p.setAttribute('role','menu');
    p.innerHTML=EMOJIS.map(e=>`<button type="button" role="menuitem" class="${mine.includes(e)?'on':''}" data-e="${e}" aria-label="Reaccionar ${e}">${e}</button>`).join('');
    document.body.appendChild(p);
    const r=btn.getBoundingClientRect(),w=p.offsetWidth,h=p.offsetHeight;
    p.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';p.style.top=(r.top-h-8<8?r.bottom+8:r.top-h-8)+'px';
    const close=()=>{p.remove();document.removeEventListener('mousedown',out,true);document.removeEventListener('keydown',esc_,true)};
    const out=e=>{if(!p.contains(e.target))close()},esc_=e=>{if(e.key==='Escape'){e.stopPropagation();close()}};
    p.addEventListener('click',e=>{const b=e.target.closest('[data-e]');if(!b)return;B.react(mid,b.dataset.e);close()});
    setTimeout(()=>{document.addEventListener('mousedown',out,true);document.addEventListener('keydown',esc_,true)},0);
    p.querySelector('button').focus();
  },
  /* @ con sugerencias: los del chat (y @todos para el team leader) */
  menState:null,
  men(hide){
    const i=$('#chIn'),box=$('#chMen'),c=chatOf(chatCur);
    const mm=!hide&&c&&i.selectionStart===i.selectionEnd?i.value.slice(0,i.selectionStart).match(/(^|\s)@([A-Za-zÀ-ÿ]{0,20})$/):null;
    if(!mm){this.menState=null;box.hidden=true;return}
    const q=nn(mm[2]),fl=chPiso(c),ppl=chatPeople(c).filter(u=>u!==me).map(u=>members.find(m=>m.id===u)||(fl&&pisoPpl&&pisoPpl.p[u]?{id:u,name:pisoPpl.p[u].name,active:true}:null)).filter(m=>m&&m.active); // en todo el piso, también los de las otras mesas
    let L=ppl.map(m=>({k:m.name.split(/\s+/)[0],sub:m.name+(fl&&pisoMesaNom(pisoMesa(m.id))?' · '+pisoMesaNom(pisoMesa(m.id)):''),m})).filter(x=>!q||nn(x.k).startsWith(q)||nn(x.sub).startsWith(q)).sort((a,b)=>a.k.localeCompare(b.k));
    if(profile.role==='leader'&&c.kind!=='dm'&&!fl&&(!q||'todos'.startsWith(q)))L.unshift({k:'todos',sub:'Avisa a todos los del chat, aunque lo tengan silenciado'});
    L=L.slice(0,7);
    if(!L.length){this.menState=null;box.hidden=true;return}
    const prev=this.menState,sel=prev&&prev.q===q?Math.min(prev.sel,L.length-1):0;
    this.menState={q,L,sel,start:i.selectionStart-mm[2].length-1};
    box.innerHTML=L.map((x,j)=>`<button type="button" role="option" aria-selected="${j===sel}" class="${j===sel?'on':''}" data-men="${j}">${x.m?avatar(x.m.name):'<span class="av all" aria-hidden="true">@</span>'}<span><b${fl?' class="keep"':''}>@${esc(x.k)}</b><small${fl?' class="keep"':''}>${esc(x.sub)}</small></span></button>`).join('');
    box.hidden=false;
    const mn=$('#chMain').getBoundingClientRect(),top=Math.min(...['#chRep','#chAtt','#chForm'].map(q=>$(q)).filter(x=>!x.hidden).map(x=>x.getBoundingClientRect().top));
    box.style.bottom=Math.max(8,mn.bottom-top+6)+'px';
  },
  menKey(e){
    const st=this.menState;if(!st||$('#chMen').hidden)return false;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();st.sel=(st.sel+(e.key==='ArrowDown'?1:-1)+st.L.length)%st.L.length;
      $$('#chMen [data-men]').forEach((b,j)=>{b.classList.toggle('on',j===st.sel);b.setAttribute('aria-selected',j===st.sel)});return true}
    if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();this.menPut(st.sel);return true}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();this.men(true);return true}
    return false;
  },
  menPut(j){
    const st=this.menState,i=$('#chIn');if(!st)return;const x=st.L[+j];if(!x)return;
    const ins='@'+x.k+' ',pos=i.selectionStart;
    i.value=i.value.slice(0,st.start)+ins+i.value.slice(pos);const p=st.start+ins.length;i.setSelectionRange(p,p);
    if(chatCur)chatDrafts[chatCur]=i.value;growIn(i);this.men(true);i.focus();
  },
  att(a,keep){ // la imagen que va con el próximo mensaje
    if(chatAtt&&chatAtt!==a&&!keep)URL.revokeObjectURL(chatAtt.url);
    chatAtt=a;const el=$('#chAtt');el.hidden=!a;
    el.innerHTML=a?`<img src="${a.url}" alt=""><span>Imagen lista · <b>Enviar</b> la manda${a.w?` <span class="dim">(${a.w}×${a.h})</span>`:''}</span><button type="button" class="ib" data-attx aria-label="Sacar la imagen">✕</button>`:'';
    if(a)$('#chIn').focus();
  },
  async attFile(f){
    if(chPiso(chatOf(chatCur))){toast(chX(chatOf(chatCur))?'Entre mesas van mensajes, GIFs y datos compartidos (sin fotos).':'En todo el piso van mensajes, GIFs y datos compartidos (sin fotos).','info');return}
    try{const a=await prepImg(f);this.att(a)}catch(e){toast(esc(errMsg(e)),'err')}
  },
  render(o){
    if(chatGate(o))return; // hace rato que no lo mirás: pide el PIN
    if(o&&o.chat&&chatOf(o.chat)&&o.chat!==chatCur){this.open(o.chat);return}
    if(chatCur&&!chatOf(chatCur))chatCur=null;
    const wide=matchMedia('(min-width:821px)').matches;
    if(!chatCur&&wide&&teamChat())chatCur=teamChat().id;
    pisoPplLoad();
    $('#vChat').classList.toggle('open',!!chatCur);
    // lista
    const list=chats.filter(chatShown).sort((a,b)=>(a._old?1:0)-(b._old?1:0)||chRank(a)-chRank(b)||((lastMsg(b.id)||{t:+new Date(b.created_at)}).t-(lastMsg(a.id)||{t:+new Date(a.created_at)}).t));
    $('#chList').innerHTML=list.map(c=>{const l=lastMsg(c.id),n=unread(c.id),mu=muted(c.id);
      return `<button type="button" class="ch-it${c.id===chatCur?' on':''}${n&&!mu?' un':''}" data-chat="${esc(c.id)}">${chatIcon(c)}<span class="ch-li"><span class="ch-nm">${chX(c)?`<span class="keep">${esc(chatName(c))}</span> ${pisoChip(dmOther(c))}`:esc(chatName(c))}${mu?' <span class="q" title="Silenciado"><svg class="ic" aria-hidden="true"><use href="#i-mudo"/></svg></span>':''}</span><span class="ch-pv">${l?`${l.uid===me||isOldMe(l.uid)?'Vos':esc(first(l.uid))}: ${esc(clip(msgTxt(l.body),60))}`:c.kind==='team'?'Toda la mesa junta':c.kind==='floor'?'Todas las mesas juntas':'Sin mensajes todavía'}</span></span><span class="ch-mt">${l?`<span class="ch-tm">${l.t>+parseYMD(todayS())?hhmm(l.t):esc(dm(ymd(new Date(l.t))))}</span>`:''}${n?`<span class="nb${mu?'':' hot'}">${n>99?'99+':n}</span>`:''}</span></button>`}).join('')||'<div class="p-empty">Cargando…</div>';
    const c=chatOf(chatCur),i=$('#chIn');
    $('#chMain').hidden=!c;
    if(!chats.length)$('#chList').innerHTML='<div class="p-empty">El chat se está activando. Probá de nuevo en un rato.</div>';
    if(!c){chatSig='';return}
    // encabezado
    const ppl=chatPeople(c),sub=c._old?esc(`chat viejo de ${oldTeam(c).name}: solo para leer`):c.kind==='floor'?pisoSub(ppl.length):c.kind==='team'?plural(ppl.length,'persona'):chX(c)?`Privado · <span class="keep">${esc(pisoMesaNm(dmOther(c))||'otra mesa')}</span>`:c.kind==='dm'?(quiet(members.find(m=>m.id===dmOther(c)))?'<svg class="ic" aria-hidden="true"><use href="#i-mudo"/></svg> avisos silenciados':'Privado'):
      esc(clip(ppl.map(u=>u===me?'vos':first(u)).sort((a,b)=>a==='vos'?1:b==='vos'?-1:a.localeCompare(b)).join(', '),70)); // sub ya es HTML (el ícono de silenciado, la mesa del otro)
    const hd=`<button type="button" class="ib ch-back" data-ch="back" aria-label="Volver a los chats">←</button>${chatIcon(c)}<div class="ch-ti"><b${chX(c)?' class="keep"':''}>${esc(chatName(c))}</b><small>${sub}</small></div><span class="grow"></span>`+
      (c._old?'':c.kind==='dm'&&!isBot(dmOther(c))&&profOk(dmOther(c))?`<button type="button" class="btn sm" data-prof="${esc(dmOther(c))}">Ver perfil</button>`:'')+ // el privado con Vitalis (el cierre del día) no tiene perfil
      (c.kind==='group'?`<button type="button" class="btn sm" data-ch="people">Gente</button>`:'')+
      (c._old?'':`<button type="button" class="btn sm" data-ch="mute" title="${muted(c.id)?'Volver a recibir avisos de este chat':'No recibir avisos de este chat'}">${muted(c.id)?'<svg class="ic" aria-hidden="true"><use href="#i-campana"/></svg> Activar avisos':'<svg class="ic" aria-hidden="true"><use href="#i-mudo"/></svg> Silenciar'}</button>`)+
      `<button type="button" class="btn sm" data-ch="lock" title="Bloquear el chat: pide tu PIN para verlo"><svg class="ic" aria-hidden="true"><use href="#i-candado"/></svg> Bloquear</button>`+
      (c._old||!chatDelOk()?'':c.kind==='dm'?`<button type="button" class="btn sm" data-ch="clear" data-ic="0" title="Borrar este chat solo para vos"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg> Borrar</button>`:
        c.kind==='group'&&isAdmin()?`<button type="button" class="btn sm" data-ch="del" data-ic="0" title="Borrar el grupo para todos"><svg class="ic" aria-hidden="true"><use href="#i-trash"/></svg> Borrar grupo</button>`:'');
    if($('#chHead').dataset.h!==hd){$('#chHead').innerHTML=hd;$('#chHead').dataset.h=hd}
    const gone=chGone(c);$('#chForm').hidden=!!c._old||gone;for(const id of ['chPic','chPoll']){const b_=$('#'+id);if(b_)b_.hidden=chPiso(c)}{const b_=$('#chMic');if(b_)b_.hidden=chPiso(c)||!audOk||AUD_HIDE} // entre mesas (todo el piso y los privados con otra mesa): mensajes, GIFs y datos compartidos
    const ro=$('#chRO');if(ro){ro.hidden=!c._old&&!gone;if(gone)ro.textContent='Ya no está en vitalis: lo que se escribieron queda para leer.';if(c._old){const u=oldTeam(c).until;ro.textContent=`Es tu chat de ${oldTeam(c).name}${u?' hasta el '+dm(ymd(new Date(u))):''}: lo podés leer, no escribir.`}}
    if(i.dataset.c!==c.id){i.dataset.c=c.id;i.value=chatDrafts[c.id]||'';growIn(i);i.placeholder=c.kind==='dm'?`Escribile a ${first(dmOther(c))}`:`Escribí en ${chatName(c)}`}
    // mensajes
    const el=$('#chMsgs'),l=msgs[c.id]||[];
    if(c.kind==='floor')pisoHoyLoad();else readsLoad(c.id); // en todo el piso no se mira quién leyó (son todas las mesas)
    const lastM=l.length?l[l.length-1]:null,seenSig=lastM?readersOf(lastM).yes.join(','):'',editable=l.filter(m=>m.uid===me&&Date.now()-m.t<6e4).length;
    const sig=c.id+'|'+l.length+'|'+(l.length?l[l.length-1]._id:'')+'|'+chatMore[c.id]+'|'+todayS()+'|'+reactVer+'|'+seenSig+'|'+editable+'|'+l.filter(m=>m.edited).length+'|'+audVer+'|'+(audCur?audCur.id:'')+(chPiso(c)?'|'+pisoVer:'')+'|'+members.length;
    if(sig!==chatSig){
      const same=chatSig.split('|')[0]===c.id,atBottom=!same||el.scrollHeight-el.scrollTop-el.clientHeight<90;
      chatSig=sig;
      let h=(c.kind==='floor'?pisoHoyHTML():'')+(chatMore[c.id]!==false&&l.length?`<div class="ch-older"><button type="button" class="btn sm" data-older>Ver anteriores</button></div>`:'');
      if(!l.length)h+=`<div class="ch-empty">${c.kind==='floor'?'El chat de todas las mesas. Acá cae cada FTD del piso 🔥':c.kind==='team'?'El chat de toda la mesa. Arrancá vos 🧉':chX(c)?`Tu chat privado con ${esc(first(dmOther(c)))}, de ${esc(pisoMesaNm(dmOther(c))||'otra mesa')}. Entre mesas van mensajes y GIFs.`:c.kind==='dm'?`Tu chat privado con ${esc(first(dmOther(c)))}.`:'Grupo nuevo. Mandá el primero.'}</div>`;
      let pd='',pu=null,pt=0;
      for(const m of l){
        const d=ymd(new Date(m.t));
        if(d!==pd){h+=`<div class="ch-day"><span>${esc(chDay(d))}</span></div>`;pd=d;pu=null}
        const mine=m.uid===me||isOldMe(m.uid),head=m.uid!==pu||m.t-pt>5*6e4,nm=memberName(m.uid),im=msgImg(m.body),cd=im?null:msgCard(m.body),pl=im||cd?null:msgPoll(m.body),gf=im||cd||pl?null:msgGif(m.body),au=im||cd||pl||gf?null:msgAud(m.body);
        const rq=m.reply?msgById(m.reply):null,quote=m.reply?`<button type="button" class="ch-q" data-goto="${esc(m.reply)}" title="Ir al mensaje"><b>${rq?esc(rq.uid===me?'Vos':first(rq.uid)):'Mensaje'}</b><span>${rq?esc(clip(msgTxt(rq.body),90)):'más viejo'}</span></button>`:'';
        const RX=reacts[m._id]||[],grp=EMOJIS.map(e=>({e,u:RX.filter(x=>x.e===e).map(x=>x.uid)})).filter(g=>g.u.length);
        const rxs=grp.length?`<div class="ch-rx">${grp.map(g=>`<button type="button" class="rx${g.u.includes(me)?' on':''}"${c._old?' disabled':''} data-rx="${g.e}" data-mid="${esc(m._id)}" title="${esc(g.u.map(u=>u===me?'vos':first(u)).join(', '))}">${g.e}<b>${g.u.length}</b></button>`).join('')}</div>`:'';
        const canEdit=mine&&Date.now()-m.t<6e4&&!/^\[(?:img|card|poll|gif|aud1?):/.test(m.body); // solo texto: una imagen, datos compartidos o una encuesta no se editan
        const tools=c._old?'':`<div class="ch-act"><button type="button" data-reply="${esc(m._id)}" title="Responder" aria-label="Responder">↩</button><button type="button" data-rpick="${esc(m._id)}" title="Reaccionar" aria-label="Reaccionar">☺</button>${c.kind==='floor'?'':`<button type="button" data-seen="${esc(m._id)}" title="Quién lo leyó" aria-label="Quién lo leyó">👁</button>`}${canEdit?`<button type="button" data-edit="${esc(m._id)}" title="Editar (hasta 1 minuto)" aria-label="Editar">✎</button>`:''}${mine?`<button type="button" class="del" data-del="${esc(m._id)}" title="Borrar mensaje" aria-label="Borrar mensaje">✕</button>`:''}</div>`;
        const seenLine=m===lastM&&!isBot(m.uid)&&!c._old&&c.kind!=='floor'?(()=>{const {yes,no}=readersOf(m);if(!yes.length&&!no.length)return '';const nm_=u=>first(u);
          return `<button type="button" class="ch-seen" data-seen="${esc(m._id)}" title="Quién lo leyó">${yes.length?`Leído por ${esc(yes.slice(0,4).map(nm_).join(', '))}${yes.length>4?` y ${yes.length-4} más`:''}`:'Nadie lo leyó todavía'}${yes.length&&no.length?` <span class="d">· faltan ${no.length}</span>`:''}</button>`})():'';
        h+=`<div class="ch-m${mine?' mine':''}${head?' head':''}${m.aviso?' aviso':''}" data-mid="${esc(m._id)}">`+
          (mine?'':head?(c._old||!profOk(m.uid)?`<span class="avb">${c._old?avatar(nm):avU(m.uid,nm)}</span>`:`<button type="button" class="avb" data-prof="${esc(m.uid)}" title="Ver el perfil de ${esc(nm)}">${avU(m.uid,nm)}</button>`):'<span class="ch-sp"></span>')+
          `<div class="ch-b">${!mine&&head&&c.kind!=='dm'?(c.kind==='floor'?'<span class="ch-wl">':'')+(c._old||!profOk(m.uid)?`<span class="ch-who" style="--h:${avHue(nm)}">${esc(nm)}</span>`:`<button type="button" class="ch-who" data-prof="${esc(m.uid)}" style="--h:${avHue(nm)}">${esc(nm)}</button>`)+(c.kind==='floor'?pisoChip(m.uid)+'</span>':''):''}<div class="ch-tx${im||gf?' pic':''}${cd||pl?' crd':''}${au?' aud':''}">${m.aviso?'<span class="ch-aviso"><svg class="ic" aria-hidden="true"><use href="#i-campana"/></svg>Aviso</span>':''}${quote}${au?audHTML(m,au):gf?gifHTML(gf):pl?pollHTML(c.id,pollOf(c.id,pl.id),pl):cd?`<div class="ch-card${cards[cd.id]&&cards[cd.id].html?'':' wait'}" data-card="${esc(cd.id)}"><div class="chc-b">${cards[cd.id]&&cards[cd.id].html?cards[cd.id].html:'<span class="d">Trayendo los datos…</span>'}</div><div class="chc-f"><b>${esc(cd.title||'Datos')}</b><span class="chc-w">${cards[cd.id]&&cards[cd.id].at?' · datos '+cardWhen(cards[cd.id].at):''}</span></div></div>${cd.rest?`<span class="ch-cap">${fmtBody(cd.rest,c)}</span>`:''}`:im?`<button type="button" class="ch-img${imgs[im.id]&&imgs[im.id].url?'':' wait'}" data-img="${esc(im.id)}" title="Ver la imagen" style="${im.w?`width:min(100%,${Math.min(300,im.w)}px);aspect-ratio:${im.w}/${im.h}`:''}"><img alt="Imagen"${imgs[im.id]&&imgs[im.id].url?` src="${imgs[im.id].url}"`:''}></button>${im.rest?`<span class="ch-cap">${fmtBody(im.rest,c)}</span>`:''}`:fmtBody(m.body,c,isBot(m.uid)?m.uid:'')}<span class="ch-tm">${m.edited?'<i class="ch-ed" title="Editado">editado · </i>':''}${hhmm(m.t)}</span></div>${rxs}${seenLine}</div>${tools}</div>`;
        pu=m.uid;pt=m.t;
      }
      el.innerHTML=h;imgPaint(el);audPaint();for(const k of el.querySelectorAll('[data-card]'))cardPaint(k);shAvatars(el);
      if(atBottom){el.scrollTop=el.scrollHeight;for(const im of el.querySelectorAll('.ch-img img'))im.addEventListener('load',()=>{if(el.scrollHeight-el.scrollTop-el.clientHeight<400)el.scrollTop=el.scrollHeight},{once:true})}
    }
    if(chatViewing(c.id)&&el.scrollHeight-el.scrollTop-el.clientHeight<90)markRead(c.id);
  },
};

function imgView(url){
  modal({title:'Imagen',wide:true,body:`<div class="imgv"><img src="${url}" alt="Imagen del chat"></div>`,actions:[
    {l:'Copiar',fn:async()=>{try{const im=new Image();im.src=url;await im.decode();const cv=document.createElement('canvas');cv.width=im.naturalWidth;cv.height=im.naturalHeight;cv.getContext('2d').drawImage(im,0,0);
      const png=await new Promise(r=>cv.toBlob(r,'image/png'));await navigator.clipboard.write([new ClipboardItem({'image/png':png})]);toast('Imagen copiada: pegala donde quieras.')}catch(e){toast('No se pudo copiar. Usá Descargar.','err')}return false}},
    {l:'Descargar',fn:()=>{const a=document.createElement('a');a.href=url;a.download='vitalis-'+ymd(new Date())+'.webp';document.body.appendChild(a);a.click();a.remove();return false}},
    {l:'Cerrar',cls:'pri'}]});
}
