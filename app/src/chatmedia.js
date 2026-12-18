/* ---------- GIFs y audios en el chat (el dueño, 3/12/2026: "quiero poder enviar gifs de tenor al chat" y "agrega también la posibilidad
   de mandar audios, para siempre y para una sola vez, como whatsapp") ----------
   GIF: el mensaje es [gif:AnchoxAlto:url] (solo Tenor, GIPHY o Klipy; msg_guard lo revisa). Google apagó la API de Tenor el 30/06/2026:
   la búsqueda va por Klipy desde la función gifs de Supabase (la clave no llega al navegador); un link de tenor.com o giphy.com pegado
   también se manda como GIF (la función lee la página).
   Audio: se graba con un toque en el micrófono y se manda con "enviar"; [aud:id:segundos] o [aud1:id:segundos] el de una vez.
   El sonido se sube con audio_put y se escucha con audio_get (anota quién lo escuchó). El de una vez: cada uno lo escucha una sola vez
   y después dice "abierto"; el que lo mandó no lo escucha. Un solo reproductor para todo el chat (audP), así redibujar no lo corta. */
const GIF_RE=/^\[gif:(\d{1,4})x(\d{1,4}):(https:\/\/(?:(?:media\d?|c)\.tenor\.com|(?:media\d?|i)\.giphy\.com|static\.klipy\.com)\/[A-Za-z0-9._~%/+=-]{1,255})\]\s*/;
const msgGif=b=>{const m=String(b||'').match(GIF_RE);return m?{w:+m[1],h:+m[2],u:m[3],rest:String(b).slice(m[0].length)}:null};
const AUD_RE=/^\[aud(1?):([0-9a-f-]{36}):(\d{1,3})\]\s*/i;
const msgAud=b=>{const m=String(b||'').match(AUD_RE);return m?{once:!!m[1],id:m[2],dur:+m[3]}:null};
const secTxt=s=>{s=Math.max(0,Math.round(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const GIF_LINK=/^https?:\/\/(?:www\.)?(?:tenor\.com|giphy\.com|klipy\.com|(?:media\d?|c)\.tenor\.com|(?:media\d?|i)\.giphy\.com|static\.klipy\.com)\/\S+$/i;

// la función de Supabase (como el dólar): con la sesión de cada uno
async function fnPost(name,body,ms=10000){
  const c=window.VITALIS_CONFIG||{},s=(await sb.auth.getSession()).data.session;if(!s||!c.url)throw new Error('sin sesión');
  const r=await fetch(c.url.replace(/\/$/,'')+'/functions/v1/'+name,{method:'POST',headers:{Authorization:'Bearer '+s.access_token,apikey:c.key,'content-type':'application/json'},body:JSON.stringify(body||{}),signal:AbortSignal.timeout(ms)});
  const j=await r.json().catch(()=>({}));if(!r.ok&&!j.nokey)throw new Error(j.error||('error '+r.status));return j;
}
// el tamaño de un GIF cuando el link no lo dice
const gifSize=u=>new Promise(res=>{const i=new Image();i.referrerPolicy='no-referrer';i.onload=()=>res({w:i.naturalWidth||220,h:i.naturalHeight||165});i.onerror=()=>res({w:220,h:165});i.src=u;setTimeout(()=>res({w:220,h:165}),6000)});
async function gifSend(cid,g,reply){
  let {u,w,h}=g;if(!(w>0&&h>0))({w,h}=await gifSize(u));
  w=Math.min(9999,Math.round(w)||220);h=Math.min(9999,Math.round(h)||165);
  return B.sendMsg(cid,`[gif:${w}x${h}:${u}]`,reply);
}
// un link de Tenor, GIPHY o Klipy pegado solo en el mensaje: se manda como GIF (si no se puede leer, va como texto)
async function gifFromLink(url){try{const j=await fnPost('gifs',{url});return j&&j.g&&GIF_RE.test(`[gif:1x1:${j.g.u}]`)?j.g:null}catch(e){return null}}

function gifHTML(g){
  const w=g.w||220,h=g.h||165;
  return `<span class="ch-img ch-gif" style="width:min(100%,${Math.min(260,w)}px);aspect-ratio:${w}/${h}"><img src="${esc(g.u)}" alt="GIF" loading="lazy" decoding="async" referrerpolicy="no-referrer"></span>${g.rest?`<span class="ch-cap">${fmtBody(g.rest,typeof chatOf==='function'?chatOf(chatCur):null)}</span>`:''}`;
}

/* el buscador: un campo y la grilla; tocás uno y se manda */
let gifNoKey=false;
function gifModal(){
  const cid=chatCur;if(!cid)return;
  let q='',page=1,seq=0,tmr=0;
  const reply=chatReply&&chatReply.chat===cid?chatReply._id:null;
  const tile=(g,i)=>`<button type="button" class="gf-t" data-gfi="${i}" title="${esc(g.t||'GIF')}" style="aspect-ratio:${g.p.w}/${g.p.h}"><img src="${esc(g.p.u)}" alt="${esc(g.t||'GIF')}" loading="lazy" referrerpolicy="no-referrer"></button>`;
  let items=[];
  modal({title:'mandar un GIF',wide:true,
    body:`<input type="search" id="gfQ" placeholder="buscá un GIF (festejo, mate, gracias…) o pegá un link de tenor.com o giphy.com" autocomplete="off" aria-label="Buscar un GIF">
      <div class="gf-g" id="gfG"><div class="p-empty">cargando…</div></div><div class="gf-more" id="gfMore"></div><div class="gf-foot d">GIFs de <b>KLIPY</b></div>`,
    actions:[{l:'Cerrar'}],
    onOpen(api){
      const G=api.q('#gfG'),M=api.q('#gfMore'),I=api.q('#gfQ');
      const draw=(more)=>{G.innerHTML=items.length?items.map(tile).join(''):'';M.innerHTML=more?'<button type="button" class="btn sm" data-gfmore data-ic="0">ver más</button>':''};
      const load=async(add)=>{
        const s=++seq,v=I.value.trim();
        if(GIF_LINK.test(v)){G.innerHTML='<div class="p-empty">leyendo el link…</div>';M.innerHTML='';
          const g=await gifFromLink(v);if(s!==seq)return;
          if(!g){G.innerHTML='<div class="p-empty">no encontré el GIF en ese link.</div>';return}
          items=[{t:'GIF',p:{u:g.u,w:g.w||220,h:g.h||165},g}];draw(false);return}
        if(!add){page=1;q=v}
        if(!add)G.innerHTML='<div class="p-empty">buscando…</div>';
        try{const j=await fnPost('gifs',{q,page});if(s!==seq)return;
          if(j.nokey){gifNoKey=true;items=[];G.innerHTML=`<div class="p-empty">${isAdmin()?'la búsqueda se activa cuando se cargue la clave de Klipy.':'la búsqueda todavía no está activada.'} mientras, pegá acá un link de tenor.com o giphy.com.</div>`;M.innerHTML='';return}
          items=add?items.concat(j.items||[]):(j.items||[]);page=j.next||page;
          if(!items.length){G.innerHTML=`<div class="p-empty">${q?'no encontré GIFs con eso.':'no hay GIFs ahora.'}</div>`;M.innerHTML='';return}
          draw(!!j.next);
        }catch(e){if(s===seq)G.innerHTML='<div class="p-empty">no se pudieron traer los GIFs. probá de nuevo.</div>'}
      };
      I.addEventListener('input',()=>{clearTimeout(tmr);tmr=setTimeout(()=>load(false),GIF_LINK.test(I.value.trim())?0:350)});
      I.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(tmr);load(false)}});
      M.addEventListener('click',e=>{if(e.target.closest('[data-gfmore]')){e.target.closest('[data-gfmore]').disabled=true;load(true)}});
      G.addEventListener('click',async e=>{const b=e.target.closest('[data-gfi]');if(!b)return;const x=items[+b.dataset.gfi];if(!x)return;
        b.disabled=true;api.close();if(reply)V.chat.reply(null);await gifSend(cid,x.g,reply)});
      load(false);
    }});
}

/* ---------- audios ---------- */
const auds={};        // id → {url} de los que son para siempre (los de una vez no se guardan)
const audPlays={};    // id → Set de quién lo escuchó (lo mío; y si lo mandé yo, de todos)
const audBusy={};
let audVer=0,audCur=null,audRaf=0,audRate=+local.get('audRate',1)||1;
const audP=new Audio();audP.preload='auto';
const audHeard=(id,u)=>!!(audPlays[id]&&audPlays[id].has(u));
function audMark(id,u){const S=audPlays[id]||(audPlays[id]=new Set());if(!S.has(u)){S.add(u);audVer++}}
async function audPlaysLoad(cid){
  const ids=[...new Set((msgs[cid]||[]).map(m=>msgAud(m.body)).filter(Boolean).map(a=>a.id))].slice(-80);if(!ids.length)return;
  try{const L=await Q(sb.from('chat_audio_plays').select('audio_id,user_id').in('audio_id',ids));const v=audVer;for(const r of L||[])audMark(r.audio_id,r.user_id);
    if(audVer!==v){chatSig='';if(cur==='chat'&&chatCur===cid)V.chat.render({})}}catch(e){}
}
const I_PLAY='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4c0 .8.9 1.3 1.6.8l9.4-6.2a1 1 0 0 0 0-1.6L9.6 5c-.7-.5-1.6 0-1.6.8z"/></svg>';
const I_PAUSE='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.3"/><rect x="13.5" y="5" width="4" height="14" rx="1.3"/></svg>';
function audHTML(m,a){
  const mine=m.uid===me||isOldMe(m.uid),L=[...(audPlays[a.id]||[])].filter(u=>u!==m.uid);
  const who=L.length?(L.length>3?`${L.slice(0,3).map(first).join(', ')} y ${L.length-3} más`:L.map(first).join(', ')):'';
  if(a.once&&mine)return `<div class="ch-aud once sent" data-aud="${esc(a.id)}"><span class="au-1">1</span><span class="au-tx"><b>audio de una vez</b><small>${secTxt(a.dur)} · ${who?'abierto por '+esc(who):'sin abrir todavía'}</small></span></div>`;
  if(a.once&&audHeard(a.id,me)&&!(audCur&&audCur.id===a.id))return `<div class="ch-aud once used" data-aud="${esc(a.id)}"><span class="au-1">1</span><span class="au-tx"><b>abierto</b><small>audio de una vez</small></span></div>`;
  return `<div class="ch-aud${a.once?' once':''}" data-aud="${esc(a.id)}" data-dur="${a.dur}">
    <button type="button" class="au-p" data-aplay="${esc(a.id)}" data-once="${a.once?1:0}" aria-label="${a.once?'escuchar (una sola vez)':'escuchar'}">${I_PLAY}</button>
    <span class="au-mid"><span class="au-bar" data-aseek="${esc(a.id)}"><i></i></span><span class="au-meta"><span class="au-t">${secTxt(a.dur)}</span>${a.once?'<span class="au-1s"><span class="au-1">1</span>una vez: se escucha una sola vez</span>':mine&&who?`<span class="au-who">escuchado por ${esc(who)}</span>`:''}</span></span>
    <button type="button" class="au-r" data-arate title="velocidad">${audRate}×</button></div>`;
}
function audPaint(){ // el reproductor es uno solo: pinto su estado en el audio que suena
  const el=$('#chMsgs');if(!el)return;
  for(const b of el.querySelectorAll('[data-aud]')){
    const id=b.dataset.aud,on=audCur&&audCur.id===id,dur=+b.dataset.dur||0,bt=b.querySelector('.au-p');if(!bt)continue;
    const playing=on&&!audP.paused;b.classList.toggle('on',!!on);b.classList.toggle('wait',!!audBusy[id]);
    const ic=playing?I_PAUSE:I_PLAY;if(bt.dataset.ic!==(playing?'p':'s')){bt.innerHTML=ic;bt.dataset.ic=playing?'p':'s'}
    const t=on?audP.currentTime:0,d=on&&isFinite(audP.duration)&&audP.duration>0?audP.duration:dur;
    const i=b.querySelector('.au-bar i');if(i)i.style.width=(d?Math.min(100,t/d*100):0)+'%';
    const tt=b.querySelector('.au-t');if(tt)tt.textContent=on&&t>0?secTxt(t):secTxt(dur);
    const r=b.querySelector('.au-r');if(r)r.textContent=audRate+'×';
  }
}
function audLoop(){cancelAnimationFrame(audRaf);if(!audCur||audP.paused){audPaint();return}audPaint();audRaf=requestAnimationFrame(audLoop)}
audP.addEventListener('play',audLoop);audP.addEventListener('pause',audLoop);
audP.addEventListener('ended',()=>{const c=audCur;audStop();if(c&&c.once){chatSig='';if(cur==='chat')V.chat.render({})}});
function audStop(){
  const c=audCur;if(!c)return;audCur=null;try{audP.pause()}catch(e){}
  if(c.once){try{URL.revokeObjectURL(c.url)}catch(e){}audP.removeAttribute('src');try{audP.load()}catch(e){}audVer++;chatSig='';if(cur==='chat')V.chat.render({})}
  audPaint();
}
async function audPlay(id,once){
  if(audCur&&audCur.id===id){if(audP.paused)audP.play().catch(()=>{});else audP.pause();return}
  audStop();
  let x=once?null:auds[id];
  if(!x){
    if(audBusy[id])return;
    if(once&&audHeard(id,me))return toast('Ya lo escuchaste (era de una vez).','warn');
    audBusy[id]=1;audPaint();
    try{const r=await Q(sb.rpc('audio_get',{a:id}));x={url:URL.createObjectURL(b64Blob(r.data,(r.mime||'audio/webm').split(';')[0]))};if(!once)auds[id]=x}
    catch(e){delete audBusy[id];audPaint();const s=String(e&&e.message||'');
      if(/ONCE_USED/.test(s)){audMark(id,me);chatSig='';V.chat.render({})}
      return toast(/ONCE_MINE/.test(s)?'Es de una vez: el que lo manda no lo escucha.':/ONCE_USED/.test(s)?'Ya lo escuchaste (era de una vez).':/AUD_GONE/.test(s)?'Ese audio ya no está.':esc(errMsg(e)),'warn')}
    delete audBusy[id];audMark(id,me);
  }
  audCur={id,once,url:x.url};audP.src=x.url;audP.playbackRate=audRate;
  try{await audP.play()}catch(e){toast('No se pudo reproducir el audio.','warn')}
  audPaint();
}
// grabar: un toque en el micrófono; mientras graba, la barra con el tiempo, "1" (una vez), borrar y enviar
let rec=null;
const REC_MAX=300;
async function recStart(){
  if(rec||!chatCur)return;
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder)return toast('Este navegador no graba audio.','warn');
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
  catch(e){return toast(/NotAllowed|Security|Permission/i.test(e&&e.name||'')?'Vitalis no tiene permiso para usar el micrófono: tocá el candado al lado de la dirección y permitilo.':'No encontré un micrófono.','warn')}
  const type=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
  let mr;try{mr=new MediaRecorder(stream,type?{mimeType:type,audioBitsPerSecond:24000}:{audioBitsPerSecond:24000})}catch(e){stream.getTracks().forEach(t=>t.stop());return toast('No se pudo grabar.','warn')}
  audStop();
  rec={mr,stream,chunks:[],t0:Date.now(),once:false,cid:chatCur,tick:0};
  mr.ondataavailable=e=>{if(e.data&&e.data.size&&rec&&rec.mr===mr)rec.chunks.push(e.data)};
  mr.start(1000);
  recUI(true);
  rec.tick=setInterval(()=>{if(!rec)return;const s=(Date.now()-rec.t0)/1000;const t=$('#chRecT');if(t)t.textContent=secTxt(s);if(s>=REC_MAX)recStop(true)},250);
}
function recStop(send){
  const r=rec;if(!r)return;rec=null;clearInterval(r.tick);recUI(false);
  const dur=Math.min(REC_MAX,Math.round((Date.now()-r.t0)/1000));
  r.mr.onstop=async()=>{r.stream.getTracks().forEach(t=>t.stop());if(!send)return;
    if(dur<1)return toast('Muy corto: grabá un poco más.','warn');
    const type=r.mr.mimeType||r.chunks[0]&&r.chunks[0].type||'audio/webm',blob=new Blob(r.chunks,{type});
    const reply=chatReply&&chatReply.chat===r.cid?chatReply._id:null;if(reply)V.chat.reply(null);
    await B.sendAud(r.cid,blob,type,dur,r.once,reply)};
  try{r.mr.requestData&&r.mr.state==='recording'&&r.mr.requestData()}catch(e){}
  try{r.mr.stop()}catch(e){r.stream.getTracks().forEach(t=>t.stop())}
}
function recUI(on){
  const f=$('#chForm');if(!f)return;f.classList.toggle('rec',!!on);
  const o=$('#chRecOnce');if(o){o.setAttribute('aria-pressed','false');o.classList.remove('on')}
  const t=$('#chRecT');if(t)t.textContent='0:00';
  if(!on){const i=$('#chIn');if(i&&!matchMedia('(pointer:coarse)').matches)i.focus()}
}
Object.assign(B,{
  async sendAud(cid,blob,mime,dur,once,reply){
    try{const data=await b64(blob);const id=await Q(sb.rpc('audio_put',{c:cid,m:String(mime).slice(0,60),d:dur,one:!!once,b64:data}));
      if(!once)auds[id]={url:URL.createObjectURL(blob)};
      return await B.sendMsg(cid,`[aud${once?'1':''}:${id}:${dur}]`,reply);
    }catch(e){if(/audio_put|PGRST202|42883|does not exist/.test(String(e&&(e.message||e.code))))toast('Los audios se activan en un rato (falta actualizar la base).','warn');else toast(esc(errMsg(e)),/^SLOW/.test(String(e&&e.message||''))?'warn':'err');return false}
  }
});
// sin la migración de los audios (chat_audios), el micrófono no se muestra; se vuelve a fijar cada 10 min
// AUD_HIDE: el dueño, 3/12/2026, "no borres la opción, pero por ahora ocultá los audios": el micrófono no se muestra (los audios ya mandados se siguen escuchando).
// El 10/12/2026 pidió "que vuelvan los audios": AUD_HIDE=false y el micrófono se ve de nuevo. Para esconderlo otra vez, AUD_HIDE=true.
let AUD_HIDE=false;
let audOk=null,audOkAt=0;
function audCheck(){
  const b=$('#chMic');if(b&&AUD_HIDE)b.hidden=true;
  if(AUD_HIDE||audOk||!sb||!ready||Date.now()-audOkAt<10*6e4)return;audOkAt=Date.now();
  Q(sb.from('chat_audios').select('id').limit(1)).then(()=>{audOk=true},()=>{audOk=false}).finally(()=>{const b=$('#chMic');if(b)b.hidden=!audOk||AUD_HIDE||(chatOf(chatCur)||{}).kind==='floor'});
}
function chatMediaWire(){
  $('#chMic').hidden=true;
  $('#chGif').addEventListener('click',gifModal);
  $('#chMic').addEventListener('click',()=>{if(!AUD_HIDE)recStart()});
  $('#chRec').addEventListener('click',e=>{const b=e.target.closest('[data-rec]');if(!b||!rec)return;const a=b.dataset.rec;
    if(a==='x')recStop(false);else if(a==='send')recStop(true);
    else if(a==='once'){rec.once=!rec.once;b.classList.toggle('on',rec.once);b.setAttribute('aria-pressed',String(rec.once));toast(rec.once?'Audio de una vez: cada uno lo escucha una sola vez.':'Audio normal: queda para escucharlo cuando quieran.','info',{ms:2500,key:'recOnce'})}});
  document.addEventListener('keydown',e=>{if(!rec)return;if(e.key==='Escape'){e.preventDefault();recStop(false)}else if(e.key==='Enter'&&!modals.length){e.preventDefault();recStop(true)}},true);
  $('#chMsgs').addEventListener('click',e=>{
    const p=e.target.closest('[data-aplay]');if(p){e.stopPropagation();audPlay(p.dataset.aplay,p.dataset.once==='1');return}
    const r=e.target.closest('[data-arate]');if(r){e.stopPropagation();audRate=audRate===1?1.5:audRate===1.5?2:1;local.set('audRate',audRate);audP.playbackRate=audRate;audPaint();return}
    const s=e.target.closest('[data-aseek]');if(s&&audCur&&audCur.id===s.dataset.aseek){const b=s.getBoundingClientRect(),d=isFinite(audP.duration)&&audP.duration>0?audP.duration:+(s.closest('[data-dur]')||{dataset:{}}).dataset.dur||0;
      if(d){try{audP.currentTime=Math.max(0,Math.min(d-0.05,(e.clientX-b.left)/b.width*d))}catch(x){}audPaint()}}
  },true);
}
