// ---------- comandos de Vitalis (el dueño, 10/12/2026) ----------
// "Hagamos que vitalis sea un bot y que se puedan poner comandos. Por ejemplo /tests y que te mande el listado de cuentas test. Que estos se
// puedan configurar por los administradores." Un comando es una palabra y lo que Vitalis contesta (tabla bot_commands; los cambia solo el admin
// con bot_cmd_set / bot_cmd_del). Cualquiera escribe /tests en un chat y Vitalis responde ahí (lo hace la base, trigger bot_cmd_run).
// En la app: al escribir "/" en el chat sale la lista (#chCmd); el admin tiene ahí "configurar comandos" (botCmdModal).
let botCmds=[],botOk=false,botAt=0;
async function botLoad(force){
  if(!force&&Date.now()-botAt<60e3)return;botAt=Date.now();
  try{const r=await Q(sb.from('bot_commands').select(isAdmin()?'cmd,about,body':'cmd,about').order('cmd'));botCmds=Array.isArray(r)?r:[];botOk=true}catch(e){botOk=false;botCmds=[]} // sin la migración no se ofrece
}
function botCmdBox(){let b=$('#chCmd');if(!b){b=document.createElement('div');b.id='chCmd';b.className='ch-men ch-cmd';b.hidden=true;b.setAttribute('role','listbox');b.setAttribute('aria-label','Comandos de Vitalis');$('#chMen').after(b);
    b.addEventListener('mousedown',e=>e.preventDefault()); // no le saca el cursor a la caja de texto
    b.addEventListener('click',e=>{const c=e.target.closest('[data-bcmd]');if(c){const i=$('#chIn');i.value='/'+c.dataset.bcmd;botCmdSug(true);V.chat.send();return}
      if(e.target.closest('[data-bcfg]')){botCmdSug(true);botCmdModal()}})}
  return b}
function botCmdSug(hide){
  const i=$('#chIn');if(!i)return;const box=botCmdBox(),m=!hide&&chatCur&&(chatOf(chatCur)||{}).kind!=='floor'?i.value.match(/^\/([A-Za-z0-9_]{0,20})$/):null;
  if(!m||!botOk){box.hidden=true;if(m&&!botOk)botLoad().then(()=>{if(botOk)botCmdSug()});return}
  botLoad().then(()=>{if(!box.hidden&&$('#chIn').value===i.value)botCmdDraw(m[1])});
  botCmdDraw(m[1]);
}
function botCmdDraw(q){
  const box=botCmdBox(),L=botCmds.filter(c=>c.cmd.startsWith(q.toLowerCase())).slice(0,8);
  if(!L.length&&(!isAdmin()||(q&&'vitalis'.startsWith(q.toLowerCase())))){box.hidden=true;return}
  box.innerHTML=L.map(c=>`<button type="button" role="option" data-bcmd="${esc(c.cmd)}"><span class="av all" aria-hidden="true">/</span><span><b class="keep">/${esc(c.cmd)}</b><small>${esc(c.about||'Vitalis te contesta acá')}</small></span></button>`).join('')
    +(isAdmin()?`<button type="button" data-bcfg><span class="av all" aria-hidden="true">+</span><span><b>Configurar comandos</b><small>${botCmds.length?'Agregar, cambiar o borrar':'Todavía no hay ninguno: creá el primero'}</small></span></button>`:'');
  const mn=$('#chMain').getBoundingClientRect(),top=Math.min(...['#chRep','#chAtt','#chForm'].map(s=>$(s)).filter(x=>x&&!x.hidden).map(x=>x.getBoundingClientRect().top));
  box.style.bottom=Math.max(8,mn.bottom-top+6)+'px';box.hidden=false;
}
function botCmdModal(){
  if(!isAdmin())return;
  const list=()=>botCmds.length?botCmds.map(c=>`<div class="bc-r"><span class="grow"><b class="keep">/${esc(c.cmd)}</b><small>${esc(c.about||'')}</small></span><button type="button" class="btn sm" data-bce="${esc(c.cmd)}">Editar</button><button type="button" class="btn sm danger" data-bcd="${esc(c.cmd)}">Borrar</button></div>`).join(''):'<p class="p-sub bk-hint">Todavía no hay comandos. Un ejemplo: <b class="keep">/tests</b> para que Vitalis mande la lista de cuentas de prueba.</p>';
  modal({title:'Comandos de Vitalis',body:`<p class="p-sub bk-hint">Cualquiera de la mesa escribe el comando en un chat y Vitalis contesta ahí mismo. Solo los administradores los cambian.</p><div id="bcL">${list()}</div>`,
    actions:[{l:'Cerrar'},{l:'Comando nuevo',cls:'pri',fn:()=>{botCmdEdit(null);return undefined}}],
    onOpen(api){api.q('#bcL').addEventListener('click',async e=>{
      const ed=e.target.closest('[data-bce]');if(ed){api.close();botCmdEdit(botCmds.find(c=>c.cmd===ed.dataset.bce)||null);return}
      const de=e.target.closest('[data-bcd]');if(de){if(de.dataset.sure!=='1'){de.dataset.sure='1';de.textContent='¿Seguro?';return}
        try{await Q(sb.rpc('bot_cmd_del',{p_cmd:de.dataset.bcd}));await botLoad(true);api.q('#bcL').innerHTML=list();toast('Comando borrado.','ok')}catch(x){toast(esc(errMsg(x)),'err')}}})}});
}
function botCmdEdit(x){
  modal({title:x?'Editar comando':'Comando nuevo',body:`<label class="fld"><span>Comando <small class="dim">(una palabra, sin espacios)</small></span><input id="bcC" class="keep" maxlength="21" value="${esc(x?'/'+x.cmd:'/')}" placeholder="/tests" autocomplete="off"></label>
    <label class="fld"><span>Para qué sirve <small class="dim">(se ve en la lista)</small></span><input id="bcA" maxlength="80" value="${esc(x&&x.about||'')}" placeholder="Ej.: las cuentas de prueba"></label>
    <label class="fld"><span>Lo que contesta Vitalis</span><textarea id="bcB" class="keep" rows="8" maxlength="1900" placeholder="Escribí acá el texto. Puede tener varios renglones.">${esc(x?x.body:'')}</textarea></label>
    <p class="p-sub bk-hint">Lo ve todo el que esté en el chat donde se pida.</p><div class="ebox" id="bcE"></div>`,
    actions:[{l:'Cancelar',fn:()=>{setTimeout(botCmdModal,0)}},{l:'Guardar',cls:'pri',fn:async api=>{
      const c=api.q('#bcC').value.trim().replace(/^\/+/,'').toLowerCase(),a=api.q('#bcA').value.trim(),b=api.q('#bcB').value.trim(),E=api.q('#bcE');
      if(!/^[a-z0-9_]{2,20}$/.test(c)){E.textContent='El comando es una sola palabra, de 2 a 20 letras o números, sin espacios ni acentos.';return false}
      if(!b){E.textContent='Escribí lo que contesta Vitalis.';return false}
      try{await Q(sb.rpc('bot_cmd_set',{p_cmd:c,p_about:a,p_body:b,p_old:x?x.cmd:null}));await botLoad(true);toast(`Listo: escribí <b>/${esc(c)}</b> en un chat y Vitalis contesta.`,'ok',{ms:7000});setTimeout(botCmdModal,0)}
      catch(e){E.textContent=errMsg(e).replace(/^BAD:\s*/,'');return false}
    }}]});
}
// la respuesta de Vitalis llega por tiempo real; por si el canal está caído, la pido yo un momento después de mandar el comando
function botCmdAfter(row){
  if(!row||!/^\/[A-Za-z0-9_]{2,20}$/.test(row.body||'')||!botOk)return;
  setTimeout(async()=>{try{for(const r of await Q(sb.from('messages').select('*').eq('chat_id',row.chat_id).gte('created_at',row.created_at).eq('reply_to',row.id).limit(3)))msgIn(M2X(r))}catch(e){}},900);
}
// Enter o Tab con la lista abierta: si lo escrito no es un comando entero, completa el primero de la lista (y Enter lo manda)
function botCmdKey(e){
  const box=$('#chCmd');if(!box||box.hidden||(e.key!=='Enter'&&e.key!=='Tab')||e.shiftKey)return false;
  const i=$('#chIn'),q=i.value.slice(1).toLowerCase(),first=box.querySelector('[data-bcmd]');
  if(!first||botCmds.some(c=>c.cmd===q))return false;
  e.preventDefault();i.value='/'+first.dataset.bcmd;botCmdSug(true);if(e.key==='Enter')V.chat.send();return true;
}
