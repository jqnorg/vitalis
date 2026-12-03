/* ---------- Banking 3 (el dueño, 26/11/2026): procesadores, sub-procesadores, métodos y bancos, por país ----------
   Tres solapas: ¿Cómo paga el cliente? (la del agente) · Procesadores (cajas con sus métodos adentro; un sub-procesador es una cajita
   adentro de la caja; todo se arrastra) · Bancos (sus pasos y el orden de qué conviene ofrecer con cada uno).
   Un método es un renglón propio del procesador o del sub-procesador, con UN país (tabla methods): "Nequi · Colombia" y
   "Nequi · Panamá" conviven. Editan admin y team leader; la mesa mira. Una falla avisa a todos (urgente) y la vuelta, normal. */
const PAISES=['Colombia','México','Chile','Panamá','Guatemala','Costa Rica','Perú']; // los países donde trabaja la mesa
let bk={ok:null,procs:[],methods:[],banks:[],inc:[],files:[],at:0,busy:null},bkPais='',bkQ='',bkTipo='',bkWay=''; // bkWay: '' · 'efectivo' · 'otro' (otro banco) · id de un banco
let bkHow='',bkBank=''; // el paso a paso del agente: cómo paga ('' · 'efectivo' · 'banco') y qué banco tiene (id de banks · 'n:<nombre>' de la lista · 'otro')
let bkAsk='',bkBq=''; // qué pregunta está abierta ('' = la primera sin contestar; las contestadas quedan arriba como un resumen que se toca para cambiar) y la búsqueda de bancos
// los bancos de cada país (el dueño, 1/12/2026: "falta la pregunta de ¿qué banco tiene? y un listado de bancos por país"): de mayor a menor, con las billeteras
// donde la gente tiene la plata. [nombre, otros nombres con los que puede estar cargado en Bancos]. Uno que el admin armó en Bancos usa su orden y sus pasos;
// uno sin armar muestra todo lo digital (como "otro banco"). Scotiabank pasó a Davivienda en Colombia y Panamá y a Davibank en Costa Rica (diciembre 2025).
const BK_BANCOS={
  Colombia:['Bancolombia',['Davivienda (ex Scotiabank)',['Davivienda','Davibank','Scotiabank Colpatria','Colpatria','Scotiabank']],'Banco de Bogotá',['BBVA',['BBVA Colombia']],'Banco de Occidente','Banco Popular','AV Villas','Banco Caja Social','Banco Agrario','Itaú','Banco Falabella',['GNB Sudameris',['Sudameris']],'Banco Pichincha','Nequi','Daviplata',['Nu',['Nubank']],['Lulo Bank',['Lulo']]],
  México:[['BBVA',['BBVA México','Bancomer']],'Banorte','Santander',['Banamex',['Citibanamex']],'HSBC','Scotiabank','Inbursa','Banco Azteca','BanCoppel','Banregio','Afirme','Hey Banco',['Nu',['Nubank']],'Mercado Pago',['Spin by OXXO',['Spin']]],
  Chile:[['BancoEstado',['Banco Estado']],['Banco de Chile',['Banco Edwards','Edwards']],'Santander','Bci','Scotiabank','Itaú','Banco Falabella','Banco Ripley','BICE','Security','Consorcio','Banco Internacional','Coopeuch','MACH','Tenpo','Mercado Pago'],
  Panamá:['Banco General',['Banco Nacional',['Banco Nacional de Panamá','BNP']],'Banistmo','BAC',['Caja de Ahorros',['La Caja de Ahorros']],'Global Bank',['Davivienda (ex Scotiabank)',['Davivienda','Scotiabank']],'Banesco','Multibank','Credicorp Bank','St. Georges Bank','Banco Azteca'],
  Guatemala:['Banco Industrial','Banrural',['G&T Continental',['G&T','GyT Continental']],['BAM',['Banco Agromercantil']],'BAC','Banco Promerica','Bantrab','Interbanco','Ficohsa','Banco Azteca','Banco Inmobiliario','Vivibanco'],
  'Costa Rica':[['Banco Nacional',['Banco Nacional de Costa Rica','BN']],['Banco de Costa Rica (BCR)',['Banco de Costa Rica','BCR']],'BAC','Banco Popular',['Davibank (ex Scotiabank)',['Davibank','Scotiabank']],'Davivienda','Promerica','Lafise','Banco Cathay','Banco BCT'],
  Perú:[['BCP',['Banco de Crédito','Banco de Crédito del Perú']],'Interbank',['BBVA',['BBVA Perú']],'Scotiabank','BanBif','Banco Pichincha','Banco de la Nación','Mibanco','Banco Falabella','Banco Ripley','Caja Arequipa','Caja Huancayo','Yape'],
};
const BK_APP=new Set(['nequi','daviplata','nu','lulo bank','mercado pago','spin by oxxo','hey banco','mach','tenpo','yape']); // los que son solo app: llevan el celular
const bkN=s=>norm(s).replace(/\s*\(.*\)\s*$/,'').replace(/^banco (de (la )?)?/,'').replace(/\s+/g,' ').trim();
function bkBankList(pais){ // la lista del país, con el banco de Bancos que corresponde a cada uno; los de Bancos que no están en la lista, al final
  const db=banksIn(pais),used=new Set(),out=[];
  for(const x of BK_BANCOS[pais]||[]){const [n,al]=Array.isArray(x)?x:[x,[]],keys=[n,...al].map(bkN);
    const b=db.find(y=>!used.has(y.id)&&keys.includes(bkN(y.name)));if(b)used.add(b.id);out.push({k:b?b.id:'n:'+n,name:n,b})}
  for(const b of db)if(!used.has(b.id))out.push({k:b.id,name:b.name,b});
  return out;
}
const KINDS={efectivo:'Efectivo',transferencia:'Transferencia',tarjeta:'Tarjeta'};
const kindGuess=n=>/transf|spei|pse|khipu|wire|nequi|daviplata|yape|plin|yappy/i.test(n)?'transferencia':/tarjeta|card|cr[eé]dito|d[eé]bito|visa|master/i.test(n)?'tarjeta':/efectivo|boleto|cash|oxxo|efecty|baloto|pagoefectivo|servipag/i.test(n)?'efectivo':null;
const kindOkFor=(tipo,k)=>!tipo||(tipo==='digital'?k==='transferencia'||k==='tarjeta':k===tipo);
let bkSeenAt=+local.get('bkSeen',0)||0;
const bkImgs=new Map(); // id → data URL (se piden cuando se muestran)
const bkEd=()=>!!profile&&['admin','leader'].includes(profile.role);
const procOf=id=>bk.procs.find(p=>p.id===id),methOf=id=>bk.methods.find(m=>m.id===id);
const procParent=p=>p&&p.parent_id?bk.procs.find(x=>x.id===p.parent_id):null;
const procName=p=>{const pa=procParent(p);return pa?pa.name+' · '+p.name:p?p.name:'Procesador'}; // "PayPros · Cash"
const bySort=(a,b)=>a.sort-b.sort||a.name.localeCompare(b.name);
const subsOf=p=>bk.procs.filter(r=>r.parent_id===p.id&&r.active!==false).sort(bySort);
const methodsOf=pid=>bk.methods.filter(m=>m.processor_id===pid).sort(bySort);
const famOf=p=>[p,...subsOf(p)]; // el procesador con sus sub-procesadores
// los países de un método (el dueño, 2/12/2026: "que pueda asignarlos a más de un país"): [] = todos
const mCs=m=>m&&m.countries&&m.countries.length?m.countries:m&&m.country?[m.country]:[];
// los países de una caja: los suyos o, si no tiene, los de su caja grande ([] = todos)
const procCs=p=>{for(let x=p,i=0;x&&i<4;x=x.parent_id?procOf(x.parent_id):null,i++)if(x.countries&&x.countries.length)return x.countries;return []};
// los países donde vale un método: los suyos; sin país, los de su caja (el dueño, 2/12/2026: en Panamá salían procesadores que no son de Panamá)
const mCsE=m=>{const c=mCs(m);return c.length?c:procCs(m&&procOf(m.processor_id))};
const inPais=(m,pais)=>{const c=mCsE(m);return !pais||!c.length||c.includes(pais)}; // sin país en el método ni en la caja: en todos
// con un país elegido, una caja sale si tiene algún método ahí o si el procesador dice que está ahí; una caja sin métodos ni países, también
const procIn=(p,pais)=>!pais||famOf(p).some(r=>methodsOf(r.id).some(m=>inPais(m,pais))||procCs(r).includes(pais))||famOf(p).every(r=>!methodsOf(r.id).length&&!procCs(r).length);
const bkName=(pid,mid)=>{const p=procOf(pid),m=mid?methOf(mid):null;return procName(p)+(m?' · '+m.name:'')};
const incName=i=>{const ids=i.method_ids&&i.method_ids.length>1?i.method_ids:null;return ids?procName(procOf(i.processor_id))+' · '+ids.map(id=>(methOf(id)||{}).name||'?').join(', '):bkName(i.processor_id,i.method_id)};
// una falla del procesador puede ser en todos los países o solo en algunos (fail_countries): null = anda · [] = en todos · [..] = ahí
const failCs=r=>r&&r.status==='falla'?(r.fail_countries||[]):null;
const failsIn=(r,pais)=>{const c=failCs(r);return c!=null&&(!c.length||!pais||c.includes(pais))}; // sin país: cualquier falla cuenta
const procFails=(p,pais)=>!!p&&(failsIn(p,pais)||failsIn(procParent(p),pais)); // la caja, o la caja grande de la cajita
// el método falla ahí (en sus países, o en los que diga fail_countries) o falla su procesador; sin país: en alguno de los del método
const mFails=(m,pais)=>{const p=procOf(m.processor_id);if(pais)return failsIn(m,pais)||procFails(p,pais);const c=mCsE(m);return failCs(m)!=null||(c.length?c.some(x=>procFails(p,x)):procFails(p,''))};
const failTxt=(r,scope)=>{const c=failCs(r);return c==null?'anda':c.length&&!(scope&&scope.length&&scope.every(x=>c.includes(x)))?'falla en '+c.join(', '):'falla'+(scope&&scope.length>1?' en todos':'')};
const enTxt=c=>c&&c.length?' en '+c.join(', '):'';
// lo que está fallando ahora (para el inicio y los avisos)

async function bkLoad(force){
  if(!sb||!me)return;
  if(bk.busy)return bk.busy;
  if(!force&&Date.now()-bk.at<15e3)return;
  bk.busy=(async()=>{
    try{bkApply(await bkFetch())}
    catch(e){if(/processors|methods|pay_|PGRST205|42P01|does not exist/.test(String(e&&(e.message||e.code))))bk.ok=false}
    finally{bk.busy=null}
  })();
  return bk.busy;
}
async function bkFetch(){
  const [pr,ms,bn,inc,fl]=await Promise.all([Q(sb.from('processors').select('*').order('sort').order('name')),Q(sb.from('methods').select('*').order('sort').order('name')),
    Q(sb.from('banks').select('*').order('country').order('name')),
    Q(sb.from('pay_incidents').select('*').order('created_at',{ascending:false}).limit(60)),Q(sb.from('pay_files').select('id,ref_kind,ref_id,w,h,caption,created_at').order('created_at'))]);
  const co=await Q(sb.from('cash_orders').select('*')).catch(()=>null); // el orden del efectivo por país (sin la tabla todavía: null, no se ofrece)
  return {pr,ms,bn,inc,fl,co};
}
const BK_VIEWS=['banking','bkprocs','bkbancos'];
function bkApply(x,quiet){
  if(!x){bk.ok=false;return}
  const {pr,ms,bn,inc,fl,co}=x,was=bk.ok;Object.assign(bk,{ok:true,procs:pr,methods:ms,banks:bn,inc,files:fl,cash:co===undefined?bk.cash:co,at:Date.now()});
  if(was!==true||quiet){bkSeenAt=Math.max(bkSeenAt,0,...inc.map(i=>+new Date(i.created_at)));local.set('bkSeen',bkSeenAt)}else bkNotify(inc); // al entrar no avisa lo viejo
  if(ready&&[...BK_VIEWS,'home'].includes(cur))refresh();else if(ready)status();
}
function bkNotify(list){
  const fresh=list.filter(i=>+new Date(i.created_at)>bkSeenAt).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  if(!fresh.length)return;
  bkSeenAt=Math.max(...fresh.map(i=>+new Date(i.created_at)));local.set('bkSeen',bkSeenAt);
  for(const i of fresh){
    if(i.created_by===me)continue;
    const t=incName(i)+enTxt(i.countries),who=i.created_by?first(i.created_by):'';
    if(i.kind==='falla'){
      beep(2);
      toast(`⚠️ <b>${esc(t)}</b> está fallando${i.note?': '+esc(i.note):''}${who?` <span class="dim">· avisó ${esc(who)}</span>`:''}`,'alert',{sticky:1,key:'bk'+i.id,actions:[{l:'Ver Banking',fn:()=>go('banking')}]});
      if(pageAway())extSocial({k:'so:b:'+i.id,lvl:'urg',title:'Falla de pago',id:t,kw:i.note||'Está fallando: no lo ofrezcas por ahora.',meta:who?'Avisó '+who:'',btns:[['open','Ver Banking',1],['close','Ok']]});
    }else{
      toast(`✓ <b>${esc(t)}</b> volvió a andar${i.note?': '+esc(i.note):''}`,'info',{ms:9000,key:'bk'+i.id});
      if(pageAway())extSocial({k:'so:b:'+i.id,lvl:'info',title:'Volvió a andar',id:t,kw:i.note||'Ya se puede usar.',meta:who?'Avisó '+who:'',btns:[['close','Ok',1]]});
    }
  }
}

/* ---------- fotos ---------- */
const bkFilesOf=(kind,id)=>bk.files.filter(f=>f.ref_kind===kind&&f.ref_id===id);
// el ícono de cada procesador (el dueño, 2/12/2026: "iconos personalizados… que los podamos cargar solo los administradores"):
// pay_files con ref_kind 'icon', uno por procesador o sub-procesador; la cajita sin ícono propio usa el de su caja; sin ícono, las iniciales
const bkIconOwn=pid=>pid?bk.files.find(f=>f.ref_kind==='icon'&&f.ref_id===pid):null;
const bkIni=n=>{const s=String(n||'').trim(),up=s.match(/\p{Lu}/gu)||[];return (up.length?up.slice(0,2).join(''):s.slice(0,1).toUpperCase())||'?'};
const bkTone=n=>{let h=0;for(const c of String(n||''))h=(h*31+c.codePointAt(0))>>>0;return ['t-p','t-b','t-a','t-k','t-r'][h%5]};
function bkIcon(pid,o={}){ // o.sz: xs · sm · lg; o.sub: en la cajita (solo si tiene uno propio); o.ed: el admin lo toca para cambiarlo
  const p=procOf(pid);if(!p)return '';
  const own=bkIconOwn(p.id),f=own||(o.sub?null:bkIconOwn(p.parent_id)),adm=!!o.ed&&isAdmin(),top=procParent(p)||p;
  if(o.sub&&!own&&!adm)return '';
  const inner=f?`<img alt="" data-bkic="${esc(f.id)}">`:o.sub?'+':`<b>${esc(bkIni(top.name))}</b>`;
  const cls=`bk-pi${o.sz?' '+o.sz:''}${f?' img':o.sub?' add':' '+bkTone(top.name)}`;
  return adm?`<button type="button" class="${cls}" data-bkpi="${esc(p.id)}" data-ic="0" title="${f?'Cambiar el ícono':'Poner un ícono'}" aria-label="${f?'Cambiar el ícono':'Poner un ícono'} de ${esc(procName(p))}">${inner}</button>`:`<span class="${cls}" aria-hidden="true">${inner}</span>`;
}
async function prepIcon(file){ // cuadrado de 128 px: si es casi cuadrada la llena (sin margen); si es muy ancha o alta, entera adentro (no se recorta el logo)
  if(!file||!/^image\//.test(file.type))throw new Error('IMG: eso no es una imagen');
  let src,done=()=>{};
  try{src=await createImageBitmap(file);done=()=>src.close&&src.close()}
  catch(e){const u=URL.createObjectURL(file);done=()=>URL.revokeObjectURL(u);src=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(new Error('IMG: no pude leer la imagen'));i.src=u})} // un SVG
  const W=src.naturalWidth||src.width||128,H=src.naturalHeight||src.height||128,S=128,r=W/H,k=(r>=.8&&r<=1.25?Math.max:Math.min)(S/W,S/H),w=Math.max(1,Math.round(W*k)),h=Math.max(1,Math.round(H*k));
  const cv=document.createElement('canvas');cv.width=S;cv.height=S;const c=cv.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(src,Math.round((S-w)/2),Math.round((S-h)/2),w,h);done();
  const enc=t=>new Promise(r=>cv.toBlob(r,t,.92));let blob=await enc('image/webp');if(!blob||blob.type!=='image/webp')blob=await enc('image/png');
  const data=await b64(blob);if(data.length>120000)throw new Error('IMG: el ícono quedó muy pesado');
  return {mime:blob.type,data,w:S,h:S};
}
async function bkIconSet(pid,file){ // solo el administrador; sin archivo, lo quita
  if(!isAdmin()||!pid)return false;
  try{
    const im=file?await prepIcon(file):null;
    await Q(sb.from('pay_files').delete().eq('ref_kind','icon').eq('ref_id',pid));
    bk.files=bk.files.filter(f=>!(f.ref_kind==='icon'&&f.ref_id===pid));
    if(im){const r=await Q(sb.from('pay_files').insert({ref_kind:'icon',ref_id:pid,mime:im.mime,data:im.data,w:im.w,h:im.h}).select('id,ref_kind,ref_id,w,h,caption,created_at'));
      if(r&&r[0]){bk.files.push(r[0]);bkImgs.set(r[0].id,`data:${im.mime};base64,${im.data}`);imgCachePut(r[0].id,{mime:im.mime,data:im.data,at:Date.now()})}}
    return true;
  }catch(e){toast(esc(errMsg(e)),'err');return false}
}
function bkIconPick(pid){ // el admin toca el ícono en Procesadores: elige la imagen y queda
  if(!isAdmin())return;
  const i=document.createElement('input');i.type='file';i.accept='image/*';
  i.addEventListener('change',async()=>{const f=i.files[0];if(!f)return;if(await bkIconSet(pid,f)){toast('Ícono listo.','ok');bkpDraw()}});
  i.click();
}
const bkMini=pid=>{const fs=bkFilesOf('processor',pid);return fs.length?`<div class="bk-mini">${fs.map(f=>`<button type="button" class="bk-ico sm" data-bkimg="${esc(f.id)}" title="${esc(f.caption||'Ver la foto')}"><img alt=""></button>`).join('')}</div>`:''};
const bkThumbs=(kind,id,edit)=>{const fs=bkFilesOf(kind,id);if(!fs.length)return '';
  return `<div class="bk-ph${kind==='processor'?' ico':''}">${fs.map(f=>`<figure${edit?' class="ed"':''}><button type="button" class="bk-img" data-bkimg="${esc(f.id)}" title="${esc(f.caption||'Ver la foto')}"><img alt="${esc(f.caption||'Foto')}"></button>${edit?`<input class="bk-cap" data-bkcap="${esc(f.id)}" value="${esc(f.caption||'')}" placeholder="Para qué es" maxlength="200"><button type="button" class="ib" data-bkdelimg="${esc(f.id)}" title="Borrar la foto">✕</button>`:f.caption?`<figcaption>${esc(f.caption)}</figcaption>`:''}</figure>`).join('')}</div>`};
async function bkHydrate(root){
  let need=[...new Set([...root.querySelectorAll('[data-bkimg],[data-bkic]')].map(b=>b.dataset.bkimg||b.dataset.bkic).filter(id=>!bkImgs.has(id)))];
  if(need.length){const miss=[]; // primero las que ya bajé antes en esta compu
    for(const id of need){try{const c=await imgCacheGet(id);if(c&&c.data){bkImgs.set(id,`data:${c.mime};base64,${c.data}`);continue}}catch(e){}miss.push(id)}
    need=miss;}
  if(need.length){try{for(const r of await Q(sb.from('pay_files').select('id,mime,data').in('id',need.slice(0,60)))){bkImgs.set(r.id,`data:${r.mime};base64,${r.data}`);imgCachePut(r.id,{mime:r.mime,data:r.data,at:Date.now()})}}catch(e){}}
  root.querySelectorAll('[data-bkimg]').forEach(b=>{const u=bkImgs.get(b.dataset.bkimg),im=b.querySelector('img');if(u&&im&&im.src!==u)im.src=u});
  root.querySelectorAll('img[data-bkic]').forEach(im=>{const u=bkImgs.get(im.dataset.bkic);if(u&&im.src!==u)im.src=u});
}
function bkLightbox(id){const u=bkImgs.get(id),f=bk.files.find(x=>x.id===id);if(!u)return;
  modal({title:esc(f&&f.caption||'Foto'),wide:true,body:`<img class="bk-big" src="${u}" alt="${esc(f&&f.caption||'Foto')}">`,actions:[{l:'Cerrar',cls:'pri'}]})}
async function bkUpload(kind,id,files){ // las achica (1600 px, webp) y las guarda
  let n=0;
  for(const file of [...files].slice(0,10)){
    try{const im=await prepImg(file),data=await b64(im.blob);URL.revokeObjectURL(im.url);
      const r=await Q(sb.from('pay_files').insert({ref_kind:kind,ref_id:id,mime:im.mime,data,w:im.w,h:im.h}).select('id,ref_kind,ref_id,w,h,caption,created_at'));
      if(r&&r[0]){bk.files.push(r[0]);bkImgs.set(r[0].id,`data:${im.mime};base64,${data}`);imgCachePut(r[0].id,{mime:im.mime,data,at:Date.now()});n++}}
    catch(e){toast(esc(errMsg(e)),'err')}
  }
  return n;
}
// en los editores: fotos ya guardadas (con su para qué) y las nuevas que se suben al guardar
function bkPhotoField(kind,id){
  return `<div class="fld"><span>Fotos <small class="dim">(podés subir varias; escribí para qué es cada una)</small></span><div class="bk-phs">${id?bkThumbs(kind,id,true):''}</div>
    <label class="btn sm bk-up"><input type="file" accept="image/*" multiple hidden data-bkfiles>Agregar fotos</label><span class="dim bk-pend"></span></div>`;
}
function bkPhotoWire(api,kind,getId){
  const inp=api.q('[data-bkfiles]'),pend=api.q('.bk-pend');
  inp&&inp.addEventListener('change',()=>{pend.textContent=inp.files.length?`${plural(inp.files.length,'foto')} para subir al guardar`:''});
  api.box.addEventListener('click',async e=>{
    const v=e.target.closest('[data-bkimg]');if(v){e.preventDefault();return bkLightbox(v.dataset.bkimg)}
    const d=e.target.closest('[data-bkdelimg]');if(!d)return;
    if(!await confirmar('Borrar foto','¿Borrar esta foto?','borrar',true))return;
    try{await Q(sb.from('pay_files').delete().eq('id',d.dataset.bkdelimg));bk.files=bk.files.filter(f=>f.id!==d.dataset.bkdelimg);d.closest('figure').remove()}catch(err){toast(esc(errMsg(err)),'err')}
  });
  api.box.addEventListener('change',async e=>{const c=e.target.closest('[data-bkcap]');if(!c)return;
    try{await Q(sb.from('pay_files').update({caption:c.value.trim().slice(0,200)||null}).eq('id',c.dataset.bkcap));const f=bk.files.find(x=>x.id===c.dataset.bkcap);if(f)f.caption=c.value.trim()||null}catch(err){toast(esc(errMsg(err)),'err')}});
  bkHydrate(api.box);
  return async()=>{const id=getId();if(id&&inp&&inp.files.length)await bkUpload(kind,id,inp.files)};
}
const paisChecks=(sel,name)=>`<div class="bk-paises">${PAISES.map(p=>`<label class="chk"><input type="checkbox" name="${name}" value="${esc(p)}"${(sel||[]).includes(p)?' checked':''}>${esc(p)}</label>`).join('')}</div>`;
const ISO={Chile:'CL',Colombia:'CO','México':'MX','Perú':'PE',Ecuador:'EC','Costa Rica':'CR',Guatemala:'GT','Panamá':'PA',Argentina:'AR',Uruguay:'UY','España':'ES'};
const isoTxt=cs=>cs.map(c=>ISO[c]||c).join(' · ');
// botones grandes para elegir uno (tipo, país): una sola acción, sin desplegables
const segPick=(name,items,on)=>`<div class="seg wrap" role="group">${items.map(([k,l])=>`<button type="button" data-pick="${esc(name)}" data-val="${esc(k)}" class="${on===k?'on':''}">${esc(l)}</button>`).join('')}</div>`;
const pickWire=api=>api.box.addEventListener('click',e=>{const b=e.target.closest('[data-pick]');if(!b)return;b.parentElement.querySelectorAll('[data-pick]').forEach(x=>x.classList.toggle('on',x===b))});
const pickVal=(api,name)=>{const b=api.box.querySelector(`[data-pick="${name}"].on`);return b?b.dataset.val:''};

/* ---------- las opciones: qué ofrecerle al cliente ---------- */
function bkOptions(pais=bkPais,tipo=bkTipo){ // {p, m, pais, falla}: los métodos que sirven para ese país y tipo de pago (también los usa la ficha del cliente)
  const out=[];
  for(const m of bk.methods){const p=procOf(m.processor_id);if(!p||p.active===false||!inPais(m,pais)||!kindOkFor(tipo,m.kind))continue;
    const top=procParent(p)||p;if(top.active===false)continue;
    out.push({p,m,pais,falla:mFails(m,pais)})}
  return out.sort((a,b)=>(a.falla?1:0)-(b.falla?1:0)||bySort(procParent(a.p)||a.p,procParent(b.p)||b.p)||bySort(a.p,b.p)||bySort(a.m,b.m));
}
const optHit=(c,o)=>c.m===o.m.id;
// lo que conviene ofrecerle según cómo paga: efectivo → los de efectivo; un banco → solo lo que el admin puso como disponible, en su orden; otro banco → todo lo digital. Lo que falla, siempre último.
function bkRecom(pais,way){
  if(!pais||!way)return [];
  const ef=way==='efectivo',L=bkOptions(pais,ef?'efectivo':'digital'),b=ef?cashOf(pais):way==='otro'?null:bk.banks.find(x=>x.id===way);
  if(!b)return L;
  const U=b.use_pm||[];if(!U.length)return L; // sin orden armado: se ve todo
  const rank=o=>U.findIndex(c=>optHit(c,o));
  return L.map((o,i)=>({o,r:rank(o),i})).filter(x=>x.r>=0).sort((a,c)=>(a.o.falla?1:0)-(c.o.falla?1:0)||a.r-c.r||a.i-c.i).map(x=>x.o);
}
// el orden del efectivo de un país (el dueño, 3/12/2026): se arma como el de un banco; id 'ef:<país>'
const cashRow=pais=>(bk.cash||[]).find(r=>r.country===pais)||null;
const cashOf=pais=>{const r=cashRow(pais)||{};return {id:'ef:'+pais,name:'efectivo',country:pais,use_pm:r.use_pm||[],avoid_pm:r.avoid_pm||[],_ef:true}};
const ordOf=id=>/^ef:/.test(id||'')?cashOf(id.slice(3)):bk.banks.find(x=>x.id===id);
const banksIn=pais=>bk.banks.filter(b=>!b.country||b.country===pais).sort((a,b)=>a.name.localeCompare(b.name));
function bkOptHTML(o){
  const {p,m}=o,pf=procFails(p,o.pais),note=pf?(failsIn(p,o.pais)?p.status_note:(procParent(p)||{}).status_note):m.status_note,top=procParent(p)||p;
  const otros=methodsOf(p.id).filter(y=>y.id!==m.id&&inPais(y,o.pais)),gs=kbFor('metodo',m.name,o.pais),k=m.kind&&KINDS[m.kind];
  return `<details class="bk-opt${o.falla?' falla':''}${o.top?' top':''}" data-k="${esc(m.id)}"${o.top?' open':''}><summary>${o.n?`<span class="bk-n">${o.n}</span>`:''}${bkIcon(p.id,{sz:o.top?'md':'sm'})}<span class="bk-ot"><span><b>${esc(m.name)}</b> con ${esc(procName(p))}</span>${k?`<small>${ico(BK_KIC[m.kind],'bk-ki')}${esc(k)}</small>`:''}</span>${gs.length?`<span class="bk-hasg" title="Tiene guía en el knowledgebase">${ico('kb')}guía</span>`:''}<span class="grow"></span>${o.falla?`<span class="badge bad">falla</span>`:''}</summary>
    <div class="bk-od">${gs.length?`<p class="bk-guides">${kbGuideHTML(gs)}</p>`:''}${o.falla?`<p class="hot">⚠ ${esc(note||'Está fallando: no lo ofrezcas por ahora.')}</p>`:''}${m.note?`<div class="bk-mnote"><div class="bk-mnh"><svg class="ic" aria-hidden="true"><use href="#i-info"/></svg><b>${esc(m.name)}</b></div><p>${esc(m.note)}</p></div>`:''}${p.notes?`<p class="bk-notes">${esc(p.notes)}</p>`:''}
      ${otros.length?`<p class="dim">${esc(procName(p))} también tiene: ${otros.map(y=>esc(y.name)).join(', ')}</p>`:''}${!o.falla&&!gs.length&&!m.note&&!p.notes&&!otros.length?'<p class="dim">Sin notas.</p>':''}${bkMini(top.id)}</div></details>`;
}
const BK_KIC={efectivo:'cash',transferencia:'bank2',tarjeta:'banking'};
const comboTxt=x=>{const m=methOf(x.m);return m?m.name+' con '+procName(procOf(m.processor_id)):''};
function bankChips(b){ // los primeros del orden recomendado
  const U=(b.use_pm||[]).filter(x=>methOf(x.m)),u=U.slice(0,4).map((x,i)=>{const m=methOf(x.m),f=mFails(m,b.country||'');return `<span class="bk-chip use${f?' warn':''}" title="${f?'Ahora está fallando':''}">${bkIcon(m.processor_id,{sz:'xs'})}${i+1}. ${esc(comboTxt(x))}${f?' · ⚠ falla':''}</span>`});
  const more=U.length-4;
  return u.join('')+(more>0?`<span class="bk-chip">+${more}</span>`:'');
}
const bkSeg=(lab,items,on,attr)=>`<div class="bk-step"><span class="bk-sn">${lab}</span><div class="seg wrap" role="group" aria-label="${esc(lab)}">${items.map(([k,l,ic])=>`<button type="button" ${attr}="${esc(k)}" class="${on(k)?'on':''}">${ic||''}${esc(l)}</button>`).join('')}</div></div>`; // [clave, texto, ícono o bandera]
const bkEmpty=t=>`<section class="card"><div class="p-empty">${t}</div></section>`;
const bkStatus=body=>{if(bk.ok===false){body.innerHTML=bkEmpty('Banking se activa en un rato (falta actualizar la base).');return false}if(bk.ok==null){body.innerHTML=bkEmpty('Cargando…');return false}return true};

/* ---------- solapa 1: ¿Cómo paga el cliente? (la del agente) ----------
   (3/12/2026, el dueño: "criterio libre para mejorar lo visual de Banking"; "no todos usan Vitalis fullscreen")
   Una pregunta a la vez con botones grandes; lo contestado queda arriba como un resumen (se toca para cambiarlo) y la respuesta sale enseguida debajo,
   así con la ventana a media pantalla, al lado del CRM, se ve sin bajar. La primera opción va abierta y más grande; lo que falla, aparte. */
const bkTile=(attr,k,on,ic,name,sub)=>`<button type="button" class="bk-tile${on?' on':''}" ${attr}="${esc(k)}">${ic||''}<span><b>${esc(name)}</b>${sub?`<small>${sub}</small>`:''}</span></button>`;
const bkCnt=(pais,tipo)=>{const L=bkOptions(pais,tipo),n=L.filter(o=>!o.falla).length,f=L.length-n;return n?`${n} ${n===1?'opción':'opciones'}${f?` · ${f} falla${f>1?'n':''}`:''}`:L.length?'todo falla ahora':'nada cargado'};
V.banking={
  build(){
    const body=$('#bkBody');
    body.addEventListener('click',e=>{
      const ak=e.target.closest('[data-bkask]');if(ak){bkAsk=bkAsk===ak.dataset.bkask?'':ak.dataset.bkask;bkBq='';this.render({});return} // tocar lo contestado lo vuelve a preguntar
      const pa=e.target.closest('[data-bkp]');if(pa){if(pa.dataset.bkp!==bkPais){bkWay='';bkTipo='';bkHow='';bkBank=''}bkPais=pa.dataset.bkp;bkAsk='';this.render({});return} // 1: el país
      const h=e.target.closest('[data-bkw]');if(h){if(h.dataset.bkw!==bkHow){bkBank='';bkWay='';bkTipo=''}bkHow=h.dataset.bkw;if(bkHow==='efectivo'){bkWay='efectivo';bkTipo='efectivo'}bkAsk='';this.render({});return} // 2: en efectivo o desde su banco
      const bb=e.target.closest('[data-bkb]');if(bb){bkBank=bb.dataset.bkb;bkWay=/^n:|^otro$/.test(bkBank)?'otro':bkBank;bkTipo='digital';bkAsk='';bkBq='';this.render({});return} // 3: qué banco tiene
      const arm=e.target.closest('[data-bkarm]');if(arm)return bankModal(null,{name:arm.dataset.bkarm,country:bkPais});
      const ce=e.target.closest('[data-bkcash]');if(ce){bkOrdB='ef:'+ce.dataset.bkcash;bkOrd=null;go('bkbancos');return}
      const v=e.target.closest('[data-bkimg]');if(v)return bkLightbox(v.dataset.bkimg);
    });
    body.addEventListener('input',e=>{if(e.target.id!=='bkBq')return;bkBq=e.target.value;const q=norm(bkBq).trim();
      body.querySelectorAll('.bk-tiles.banks [data-bkb]').forEach(b=>{b.hidden=!!q&&b.dataset.bkb!=='otro'&&!norm(b.textContent).includes(q)})});
  },
  render(){
    bkLoad();kbNeed();const body=$('#bkBody');if(!bkStatus(body))return;
    if(bkWay==='efectivo')bkHow='efectivo';else if(bkWay){bkHow='banco';if(bkWay!=='otro')bkBank=bkWay;else if(!bkBank||!/^n:|^otro$/.test(bkBank))bkBank='otro'} // bkWay manda (lo ponen también otras secciones y las pruebas)
    const list=bkPais&&bkHow==='banco'?bkBankList(bkPais):[];
    if(/^n:/.test(bkBank)){const hit=list.find(x=>x.b&&x.name===bkBank.slice(2));if(hit){bkBank=hit.k;bkWay=hit.k}} // lo acaban de armar en Bancos
    if(bkBank&&bkBank!=='otro'&&!/^n:/.test(bkBank)&&!list.some(x=>x.k===bkBank)&&bkHow==='banco'){const b=bk.banks.find(x=>x.id===bkBank);if(b)list.push({k:b.id,name:b.name,b})}
    const pick=list.find(x=>x.k===bkBank),bsel=pick&&pick.b||null;
    const ask=bkAsk||(!bkPais?'pais':!bkHow?'how':bkHow==='banco'&&!bkBank?'bank':'');
    const all=bkPais&&bkWay?bkRecom(bkPais,bkWay):[],good=all.filter(o=>!o.falla).map((o,i)=>({...o,n:i+1,top:!i})),bad=all.filter(o=>o.falla).map(o=>({...o,n:0}));
    const opened=openKeys(body),wasQ=document.activeElement&&document.activeElement.id==='bkBq';
    const chip=(k,ic,txt)=>`<button type="button" class="bk-tr${ask===k?' on':''}" data-bkask="${k}" aria-label="Cambiar: ${esc(txt)}">${ic}<b>${esc(txt)}</b><span class="bk-tre">${ico('pencil')}</span></button>`;
    const trail=[bkPais&&chip('pais',bandera(bkPais),bkPais),bkHow&&chip('how',ico(bkHow==='efectivo'?'cash':'bank2'),bkHow==='efectivo'?'en efectivo':'desde su banco'),bkHow==='banco'&&bkBank&&chip('bank',ico(pick&&BK_APP.has(bkN(pick.name))?'phone':'bank2'),pick?pick.name:'otro banco')].filter(Boolean);
    const Q={
      pais:()=>`<h4 class="bk-qh">¿de qué país es?</h4><div class="bk-tiles paises">${PAISES.map(p=>bkTile('data-bkp',p,p===bkPais,bandera(p),p,(t=>t?`allá son las <span class="num">${t}</span>`:'')(cliTime(p)))).join('')}</div>`,
      how:()=>`<h4 class="bk-qh">¿cómo va a pagar?</h4><div class="bk-tiles how">${bkTile('data-bkw','efectivo',bkHow==='efectivo',ico('cash'),'en efectivo','en un local, con un código · '+bkCnt(bkPais,'efectivo'))}${bkTile('data-bkw','banco',bkHow==='banco',ico('bank2'),'desde su banco','transferencia o tarjeta · '+bkCnt(bkPais,'digital'))}</div>`,
      bank:()=>`<h4 class="bk-qh">¿qué banco tiene?</h4>${list.length>8?`<input id="bkBq" type="search" class="bk-bq" placeholder="Buscar el banco" autocomplete="off" aria-label="Buscar el banco" value="${esc(bkBq)}">`:''}<div class="bk-tiles banks">${list.map(x=>bkTile('data-bkb',x.k,x.k===bkBank,ico(BK_APP.has(bkN(x.name))?'phone':'bank2'),x.name,'')).join('')}${bkTile('data-bkb','otro',bkBank==='otro',ico('quest'),'otro banco','')}</div>`,
    };
    const res=()=>{
      if(!bkPais||!bkWay)return '';
      const g=pick?kbFor('banco',pick.name,bkPais):[];
      return `<div class="bk-res">${all.length?`${good.length?`<h4 class="bk-qh">ofrecele${good.length>1?', en este orden':''}</h4><div class="bk-opts">${good.map(bkOptHTML).join('')}</div>`:''}
        ${bad.length?`<p class="bk-nope">${ico('alerta')}no lo ofrezcas ahora: está fallando</p><div class="bk-opts">${bad.map(bkOptHTML).join('')}</div>`:''}`
        :`<div class="p-empty" style="padding:8px 0">No hay ${bkWay==='efectivo'?'efectivo':'pago digital'} cargado para ${esc(bkPais)}.${bkEd()?' Cargalo en Procesadores.':''}</div>`}
        ${g.length?`<p class="bk-guides">${kbGuideHTML(g)}</p>`:''}
        ${bkWay==='efectivo'&&bkEd()&&bk.cash?`<p class="p-sub bk-hint">${(cashOf(bkPais).use_pm||[]).length?'Este es el orden que armaste para el efectivo de '+esc(bkPais)+'.':'Todavía no armaste el orden del efectivo de '+esc(bkPais)+': sale en el orden de Procesadores.'} <button type="button" class="btn sm" data-bkcash="${esc(bkPais)}">ordenar el efectivo</button></p>`:''}
        ${pick&&!pick.b&&bkEd()?`<p class="p-sub bk-hint">Para ${esc(pick.name)} todavía no armaste qué ofrecer: se ve todo lo digital. <button type="button" class="btn sm" data-bkarm="${esc(pick.name)}">Armar ${esc(pick.name)}</button></p>`:''}
        ${bsel?`<details class="bk-bsteps" data-k="bsteps"><summary>${ico('list')}Cómo pagar con ${esc(bsel.name)}</summary>${(bsel.steps||[]).length?`<ol class="bk-steps">${bsel.steps.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:'<p class="dim">Sin pasos cargados.</p>'}${bsel.notes?`<p class="bk-notes">${esc(bsel.notes)}</p>`:''}</details>`:''}</div>`;
    };
    body.innerHTML=`<section class="card bk-paso"><div class="card-h"><h3>¿cómo paga el cliente?</h3><span class="grow"></span>${bkPais?allaHora(bkPais):''}</div>
      ${trail.length?`<div class="bk-trail">${trail.join('<span class="bk-sep" aria-hidden="true">›</span>')}</div>`:''}
      ${ask?`<div class="bk-q">${Q[ask]()}</div>`:res()}</section>`;
    reopen(body,opened);bkHydrate(body);
    if(wasQ){const n=body.querySelector('#bkBq');if(n){n.focus();n.setSelectionRange(n.value.length,n.value.length)}}
    if(bkBq)body.querySelector('#bkBq')&&body.querySelector('#bkBq').dispatchEvent(new Event('input',{bubbles:true}));
  },
};

/* ---------- solapa 2: Procesadores (cajas que se arrastran) ----------
   (3/12/2026) Como una página de estado: arriba, lo que falla (o "todo anda"); en cada caja, solo lo que falla se marca —"anda" ya no se repite en cada renglón—.
   Las banderas en vez de las siglas, el tipo con su ícono, y los nombres nunca se cortan (pasan de renglón). Las cajas van en columnas que se acomodan al ancho. */
const flag=c=>`<span class="bk-flag">${esc(c||'Todos')}</span>`;
const flags=cs=>!cs.length?`<span class="bk-flag all" title="Todos los países">${ico('globe')}todos</span>`:`<span class="bk-flag" title="${esc(cs.join(', '))}">${cs.slice(0,4).map(c=>bandera(c)).join('')}${esc(cs.length===1?cs[0]:isoTxt(cs.slice(0,4))+(cs.length>4?' +'+(cs.length-4):''))}</span>`;
const pflags=cs=>cs&&cs.length?`<span class="bk-pfl" title="${esc(cs.join(', '))}">${cs.slice(0,6).map(c=>bandera(c)).join('')}${cs.length>6?`<small>+${cs.length-6}</small>`:''}</span>`:'';
function mRow(m,ed){ // un renglón en dos líneas: el nombre y, abajo, tipo · países · falla; a la derecha nota · ✎ ⚠ (así entra igual a media pantalla o en el celular)
  const f=mFails(m,''),fc=failCs(m),cs=mCsE(m),g=kbFor('metodo',m.name,cs.length===1?cs[0]:'');
  return `<div class="bk-mr${f?' falla':''}" data-drag="meth" data-id="${esc(m.id)}"${ed?' draggable="true"':''}>${ed?'<span class="bk-grip" aria-hidden="true">⋮⋮</span>':''}<span class="bk-mk" title="${esc(KINDS[m.kind]||'Sin tipo')}">${ico(BK_KIC[m.kind]||'quest')}</span>
    <span class="bk-mn"><b>${esc(m.name)}</b><span class="bk-mm"><small>${esc((KINDS[m.kind]||'sin tipo').toLowerCase())}</small>${flags(cs)}${f?`<span class="bk-fst">${esc(fc!=null?(fc.length?'falla en '+isoTxt(fc):'falla'):'falla (el procesador)')}</span>`:''}</span></span>
    <span class="bk-mtools">${g.length?`<button type="button" class="ib bk-gi" data-kbguide="${esc(g[0].id)}" title="Guía: ${esc(g[0].title)}" aria-label="Guía de ${esc(m.name)}">${ico('kb')}</button>`:''}${m.note?`<button type="button" class="ib" data-bka="mnote" data-id="${esc(m.id)}" title="Ver la nota" aria-label="Ver la nota de ${esc(m.name)}">${ico('info')}</button>`:''}${ed?`<button type="button" class="ib" data-bka="medit" data-id="${esc(m.id)}" title="Editar" aria-label="Editar ${esc(m.name)}">✎</button><button type="button" class="ib${fc!=null?' on':''}" data-bka="${fc!=null?'mvuelve':'mfalla'}" data-id="${esc(m.id)}" title="¿Dónde falla?" aria-label="¿Dónde falla ${esc(m.name)}?">⚠</button>`:''}</span></div>`;
}
function procBadge(p,ms){const pf=failCs(p)||(procParent(p)?failCs(procParent(p)):null),here=pf!=null&&(!pf.length||(bkPais?pf.includes(bkPais):false)),nf=ms.filter(m=>m.status==='falla').length;
  return {here,html:here?'<span class="badge bad">falla</span>':pf&&pf.length&&!bkPais?`<span class="badge bad">falla en ${esc(isoTxt(pf))}</span>`:nf?`<span class="badge bad">${nf===1?'falla un método':nf+' métodos fallan'}</span>`:''}}
function procBox(p,ed,sub){ // la caja de un procesador (o la cajita de un sub-procesador)
  const q=norm(bkQ).trim(),hit=t=>!q||norm(t).includes(q);
  const ms=methodsOf(p.id).filter(m=>inPais(m,bkPais)&&(hit(m.name)||hit(procName(p)))),b=procBadge(p,ms),subs=sub?[]:subsOf(p);
  const head=`<div class="bk-bh">${ed?'<span class="bk-grip" aria-hidden="true">⋮⋮</span>':''}${bkIcon(p.id,{sub,ed,sz:sub?'sm':'md'})}<div class="bk-pt"><${sub?'h5':'h4'}>${esc(p.name)}</${sub?'h5':'h4'}>${pflags(p.countries)}</div>${b.html}<span class="grow"></span>
    ${ed?`<span class="bk-pact"><button type="button" class="btn sm${failCs(p)!=null?' bad':''}" data-bka="${failCs(p)!=null?'vuelve':'falla'}" data-id="${esc(p.id)}">${failCs(p)!=null?'volvió':'falla'}</button><button type="button" class="btn sm" data-bka="edit" data-id="${esc(p.id)}">editar</button></span>`:''}</div>`;
  const list=`<div class="bk-ml" data-list="meth" data-pid="${esc(p.id)}">${ms.map(m=>mRow(m,ed)).join('')||(subs.length&&!ed?'':`<div class="bk-mv dim">${bkPais?'Nada en '+esc(bkPais):'Sin métodos'}${ed?' · tocá + método':''}</div>`)}</div>`;
  const add=ed?`<div class="bk-add"><button type="button" class="btn sm" data-bka="madd" data-id="${esc(p.id)}">+ método</button>${sub?'':`<button type="button" class="btn sm" data-bka="sadd" data-id="${esc(p.id)}">+ sub-procesador</button>`}</div>`:'';
  if(sub)return `<section class="bk-sub${b.here?' falla':''}" data-drag="sub" data-id="${esc(p.id)}"${ed?' draggable="true"':''}>${head}${list}${p.notes?`<p class="bk-notes">${esc(p.notes)}</p>`:''}${add}</section>`;
  return `<article class="bk-proc${b.here?' falla':''}" data-drag="proc" data-id="${esc(p.id)}"${ed?' draggable="true"':''}>${head}${list}
    <div class="bk-subs" data-list="sub" data-pid="${esc(p.id)}">${subs.map(r=>procBox(r,ed,true)).join('')}</div>
    ${p.notes?`<p class="bk-notes">${esc(p.notes)}</p>`:''}${bkMini(p.id)}${add}</article>`;
}
// arriba de Procesadores, como una página de estado: lo que falla ahora (con el país elegido, solo lo de ahí) o "todo anda"
function bkHealth(ed){
  const out=[],here=c=>!bkPais||!c.length||c.includes(bkPais);
  for(const p of bk.procs){if(p.active===false||(procParent(p)||{}).active===false)continue;const c=failCs(p);if(c!=null&&here(c.length?c:procCs(p)))out.push({p,m:null,cs:c,note:p.status_note})}
  for(const m of bk.methods){const p=procOf(m.processor_id),c=failCs(m);if(!p||p.active===false||c==null)continue;if(here(c.length?c:mCsE(m)))out.push({p,m,cs:c,note:m.status_note})}
  if(!out.length)return `<div class="bk-health ok"><span class="bk-dot" aria-hidden="true"></span><b>todo anda</b><span class="dim">${bkPais?'en '+esc(bkPais):'en todos los países'}: ningún método fallando</span></div>`;
  return `<section class="bk-health bad" aria-live="polite"><div class="bk-hh">${ico('alerta')}<b>${out.length===1?'falla 1':'fallan '+out.length}</b><span>no ${out.length===1?'lo':'los'} ofrezcas hasta que vuelva${out.length===1?'':'n'}</span></div>
    <ul>${out.map(x=>`<li>${bkIcon(x.p.id,{sz:'sm'})}<span class="bk-hn"><b>${esc(x.m?x.m.name:procName(x.p))}</b> <span class="dim">${x.m?'con '+esc(procName(x.p)):'(todo el procesador)'} · ${esc((c=>c.length?'en '+c.join(', '):'en todos lados')(x.cs.length?x.cs:x.m?mCsE(x.m):procCs(x.p)))}</span>${x.note?`<small>${esc(x.note)}</small>`:''}</span>${ed?`<button type="button" class="btn sm" data-bka="${x.m?'mvuelve':'vuelve'}" data-id="${esc(x.m?x.m.id:x.p.id)}">volvió</button>`:''}</li>`).join('')}</ul></section>`;
}
V.bkprocs={
  build(){
    const body=$('#bkpBody');
    body.addEventListener('input',e=>{if(e.target.id==='bkQ'){bkQ=e.target.value;bkpDraw()}});
    body.addEventListener('click',e=>{
      const pa=e.target.closest('[data-bkp]');if(pa){bkPais=pa.dataset.bkp;bkpDraw();return}
      const pi=e.target.closest('[data-bkpi]');if(pi)return bkIconPick(pi.dataset.bkpi);
      const v=e.target.closest('[data-bkimg]');if(v)return bkLightbox(v.dataset.bkimg);
      const b=e.target.closest('[data-bka]');if(!b)return;const a=b.dataset.bka,id=b.dataset.id;
      if(a==='padd')return procModal(null);
      if(a==='sadd')return procModal(null,id);
      if(a==='edit')return procModal(procOf(id));
      if(a==='falla')return reportModal(id,true);
      if(a==='vuelve')return reportModal(id,false);
      if(a==='madd')return methModal(id,null);
      if(a==='medit'){const m=methOf(id);return m&&methModal(m.processor_id,m)}
      if(a==='mfalla'){const m=methOf(id);return m&&reportModal(m.processor_id,true,m.id)}
      if(a==='mvuelve'){const m=methOf(id);return m&&reportModal(m.processor_id,false,m.id)}
      if(a==='mnote'){const m=methOf(id);if(m)modal({title:`${esc(m.name)} · ${esc(procName(procOf(m.processor_id)))}`,body:`<p class="mp" style="white-space:pre-wrap">${esc(m.note||'')}</p>`,actions:[{l:'Cerrar',cls:'pri'}]})}
    });
    bkDragWire(body);
  },
  render(){bkLoad();bkpDraw()},
};
function bkpDraw(){
  kbNeed();const body=$('#bkpBody');if(!bkStatus(body))return;
  const ed=bkEd(),q=norm(bkQ).trim(),hit=t=>!q||norm(t).includes(q);
  const tops=bk.procs.filter(p=>!p.parent_id&&p.active!==false).sort(bySort)
    .filter(p=>famOf(p).some(r=>hit(procName(r))||methodsOf(r.id).some(m=>inPais(m,bkPais)&&hit(m.name))))
    .filter(p=>procIn(p,bkPais)); // con un país: solo las cajas de ese país
  const qEl=body.querySelector('#bkQ'),focus=qEl&&document.activeElement===qEl,sel=qEl?[qEl.selectionStart,qEl.selectionEnd]:null;
  body.innerHTML=`<div class="bk-bar"><div class="seg wrap" role="group" aria-label="País"><button type="button" data-bkp="" class="${bkPais?'':'on'}">Todos</button>${PAISES.map(p=>`<button type="button" data-bkp="${esc(p)}" class="${bkPais===p?'on':''}">${bandera(p)}${esc(p)}</button>`).join('')}</div>
      <input id="bkQ" type="search" placeholder="Buscar" autocomplete="off" aria-label="Buscar procesador o método" value="${esc(bkQ)}"><span class="grow"></span>
      ${ed?`<span class="p-sub bk-hint">Arrastrá <b>⋮⋮</b> para cambiar el orden</span><button type="button" class="btn pri" data-bka="padd">+ Procesador</button>`:''}</div>
    ${bk.procs.length?bkHealth(ed):''}
    ${tops.length?`<div class="bk-grid" data-list="proc">${tops.map(p=>procBox(p,ed,false)).join('')}${ed?`<button type="button" class="bk-new" data-bka="padd">+ procesador</button>`:''}</div>`:bkEmpty(bk.procs.length?'Nada con ese filtro.':ed?'Cargá el primer procesador con "+ Procesador".':'Todavía no hay procesadores cargados.')}`;
  if(focus){const n=body.querySelector('#bkQ');n.focus();try{n.setSelectionRange(sel[0],sel[1])}catch(e){}}
  bkHydrate(body);
}
// arrastrar: cajas (procesadores) entre sí, cajitas (sub-procesadores) adentro de su caja y renglones (métodos) entre cualquier caja o cajita
function bkDragWire(root){
  let D=null; // {kind, id, el}
  root.addEventListener('dragstart',e=>{const el=e.target.closest('[data-drag][draggable]');if(!el)return;
    D={kind:el.dataset.drag,id:el.dataset.id,el};el.classList.add('drag');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',el.dataset.id)}catch(_){}e.stopPropagation()});
  const target=e=>{if(!D)return null;const L=D.kind==='meth'?'meth':D.kind==='sub'?'sub':'proc';
    let list=[...root.querySelectorAll(`[data-list="${L}"]`)].find(l=>l.contains(e.target));
    if(!list&&L==='meth'){const box=e.target.closest('[data-drag="sub"],[data-drag="proc"]');list=box&&box.querySelector(':scope > .bk-ml')} // soltado en la caja, fuera de la lista
    if(!list)return null;
    if(D.kind==='sub'&&list.dataset.pid!==procOf(D.id).parent_id)return null; // una cajita no se cambia de caja arrastrando (se edita)
    const over=e.target.closest(`[data-drag="${D.kind}"]`);return {list,over:over&&list.contains(over)&&over!==D.el?over:null}};
  root.addEventListener('dragover',e=>{const t=target(e);if(!t)return;e.preventDefault();root.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));(t.over||t.list).classList.add('over')});
  root.addEventListener('drop',async e=>{const t=target(e);if(!t)return;e.preventDefault();e.stopPropagation();const d=D;D=null;root.querySelectorAll('.drag,.over').forEach(x=>x.classList.remove('drag','over'));
    const {list,over}=t;if(over){const after=!!(d.el.compareDocumentPosition(over)&Node.DOCUMENT_POSITION_FOLLOWING);over.parentElement.insertBefore(d.el,after?over.nextSibling:over)}else list.appendChild(d.el); // soltado sobre otro: toma su lugar
    const ids=[...list.querySelectorAll(`:scope > [data-drag="${d.kind}"]`)].map(x=>x.dataset.id);
    try{await Q(sb.rpc('pay_order',d.kind==='meth'?{kind:'method',ids,parent:list.dataset.pid}:{kind:'proc',ids}))}
    catch(err){toast(esc(/23505|duplicate/i.test(String(err&&(err.code||err.message)))?'No se pudo mover: esa caja ya tiene un método con ese nombre, tipo y país.':errMsg(err)),'err')}
    await bkLoad(true)});
  root.addEventListener('dragend',()=>{D=null;root.querySelectorAll('.drag,.over').forEach(x=>x.classList.remove('drag','over'))});
}

/* ---------- solapa 3: Bancos ---------- */
V.bkbancos={
  build(){
    const body=$('#bkbBody');
    body.addEventListener('click',e=>{
      const pa=e.target.closest('[data-bkp]');if(pa){bkPais=pa.dataset.bkp;bkOrdB='';bkOrd=null;bkbDraw();return}
      const v=e.target.closest('[data-bkimg]');if(v)return bkLightbox(v.dataset.bkimg);
      const mv=e.target.closest('[data-bkmv]');if(mv){bkOrdMove(mv.closest('.bk-ord').dataset.i|0,mv.dataset.bkmv,mv.closest('[data-lst]').dataset.lst);return}
      const sv=e.target.closest('[data-bkordsave]');if(sv){bkOrdSave();return}
      const b=e.target.closest('[data-bka]');if(!b)return;const a=b.dataset.bka,id=b.dataset.id;
      if(a==='badd')return bankModal(null,b.dataset.name?{name:b.dataset.name,country:bkPais}:null);
      if(a==='bank')return bankView(bk.banks.find(x=>x.id===id));
      if(a==='bankEd')return bankModal(bk.banks.find(x=>x.id===id));
      if(a==='orden'){bkOrdB=bkOrdB===id?'':id;bkOrd=null;bkbDraw();return}
    });
    bkOrdDrag(body);
  },
  render(){bkLoad();bkbDraw()},
};
function bkbDraw(){
  kbNeed();const body=$('#bkbBody');if(!bkStatus(body))return;
  const ed=bkEd(),banks=bk.banks.filter(b=>!bkPais||!b.country||b.country===bkPais).sort((a,b)=>(a.country||'').localeCompare(b.country||'')||a.name.localeCompare(b.name));
  const bOrd=b=>{const U=(b.use_pm||[]).filter(x=>methOf(x.m));if(!U.length)return `<p class="dim bk-bnone">Sin orden armado: el agente ve ${b._ef?'todo el efectivo, en el orden de Procesadores':'todo lo digital'}.</p>`;
    return `<ol class="bk-bord">${U.slice(0,4).map(x=>{const m=methOf(x.m),f=mFails(m,b.country||'');return `<li class="${f?'falla':''}">${bkIcon(m.processor_id,{sz:'xs'})}<span><b>${esc(m.name)}</b> <span class="dim">con ${esc(procName(procOf(m.processor_id)))}</span>${f?' <span class="bk-fst">falla</span>':''}</span></li>`}).join('')}</ol>${U.length>4?`<p class="dim bk-bmore">y ${U.length-4} más</p>`:''}`};
  const bRow=b=>`<section class="card bk-bank2${b._ef?' ef':''}${bkOrdB===b.id?' open':''}" data-bank="${esc(b.id)}"><div class="bk-bh"><span class="bk-bav ${b._ef?'ef':bkTone(b.name)}" aria-hidden="true">${b._ef?ico('cash'):esc(bkIni(b.name))}</span><div class="bk-pt"><h4>${esc(b.name)}</h4>${b.country?`<span class="bk-bc">${bandera(b.country)}${esc(b.country)}</span>`:''}</div>${kbGuideHTML(kbFor('banco',b.name,b.country||''))}</div>
    ${bOrd(b)}
    <div class="bk-bact">${b._ef?'':`<button type="button" class="btn sm" data-bka="bank" data-id="${esc(b.id)}">ver pasos</button>`}${ed?`<button type="button" class="btn sm${bkOrdB===b.id?' on':''}" data-bka="orden" data-id="${esc(b.id)}">${bkOrdB===b.id?'cerrar el orden':'ordenar'}</button>${b._ef?'':`<button type="button" class="btn sm" data-bka="bankEd" data-id="${esc(b.id)}">editar</button>`}`:''}</div>
    ${ed&&bkOrdB===b.id?bkOrdHTML(b):''}</section>`;
  const efs=bk.cash?(bkPais?[bkPais]:PAISES).filter(p=>bkOptions(p,'efectivo').length||cashRow(p)).map(cashOf):[]; // el efectivo de cada país, con su orden (también se ordena)
  body.innerHTML=`<div class="bk-bar"><div class="seg wrap" role="group" aria-label="País"><button type="button" data-bkp="" class="${bkPais?'':'on'}">Todos</button>${PAISES.map(p=>`<button type="button" data-bkp="${esc(p)}" class="${bkPais===p?'on':''}">${bandera(p)}${esc(p)}</button>`).join('')}</div><span class="grow"></span>
      ${ed?`<span class="p-sub bk-hint">Con "ordenar" elegís qué ofrecer, de mejor a peor, a un cliente de ese banco o que paga en efectivo</span><button type="button" class="btn pri" data-bka="badd">+ Banco</button>`:''}</div>
    ${ed&&bkPais?(()=>{const sa=bkBankList(bkPais).filter(x=>!x.b);return sa.length?`<section class="card bk-sinarmar"><div class="card-h"><h3>Sin armar en ${esc(bkPais)}</h3><span class="p-sub">el agente los ve en "¿qué banco tiene?" con todo lo digital; tocá uno para armarlo</span></div><div class="bk-chips">${sa.map(x=>`<button type="button" class="btn sm" data-bka="badd" data-name="${esc(x.name)}">+ ${esc(x.name)}</button>`).join('')}</div></section>`:''})():''}
    ${efs.length||banks.length?`<div class="bk-bgrid">${[...efs,...banks].map(bRow).join('')}</div>`:bkEmpty(bk.banks.length?'Ningún banco en ese país.':ed?'Cargá un banco con sus pasos con "+ Banco".':'Todavía no hay bancos cargados.')}`;
  bkHydrate(body);
}
// en el inicio: si algo está fallando, arriba de todo (hoy escondido: #iBank)

/* ---------- editores (admin y team leader) ---------- */
async function bkSave(p){try{const r=await Q(p);await bkLoad(true);return r||true}catch(e){toast(esc(/23505|duplicate/i.test(String(e&&(e.code||e.message)))?'Ya hay uno con ese nombre y tipo en esos países en esa caja.':errMsg(e)),'err');return false}}
function procModal(p,parentId){ // un procesador, o un sub-procesador (parentId: adentro de cuál)
  if(!bkEd())return;
  let savedId=p&&p.id;
  const par=p?procParent(p):parentId?procOf(parentId):null,hasKids=p&&bk.procs.some(x=>x.parent_id===p.id),tops=bk.procs.filter(x=>!x.parent_id&&x.active!==false&&(!p||x.id!==p.id)).sort(bySort);
  const tit=par?(p?'Editar sub-procesador':'Nuevo sub-procesador'):(p?'Editar procesador':'Nuevo procesador');
  const adm=isAdmin(),hasIc=!!(p&&bkIconOwn(p.id));let icAct=null; // null: no cambia · {f}: el nuevo · 'del': quitarlo
  const icNone='<span class="bk-pi lg add">+</span>',icPrev=()=>p?bkIcon(p.id,{sz:'lg'}):par?bkIcon(par.id,{sz:'lg'}):icNone; // sin propio: el de su caja o las iniciales
  const icField=adm?`<div class="fld bk-icf"><span>Ícono <small class="dim">(solo los administradores; un logo cuadrado queda mejor)</small></span><div class="bk-icrow"><span id="bpIco">${icPrev()}</span>
      <label class="btn sm"><input type="file" accept="image/*" hidden id="bpIcF"><span id="bpIcL">${hasIc?'Cambiar ícono':'Subir ícono'}</span></label><button type="button" class="btn sm" id="bpIcX"${hasIc?'':' hidden'}>Quitar ícono</button></div></div>`:'';
  modal({title:tit,wide:true,body:`${icField}<label class="fld"><span>Nombre</span><input id="bpN" maxlength="60" value="${esc(p&&p.name||'')}" placeholder="${par?'Ej.: Cash, Bank':'Ej.: PayPros'}" autofocus></label>
    ${hasKids?'':`<div class="fld"><span>Dónde va</span><select id="bpP"><option value="">Es un procesador (caja propia)</option>${tops.map(x=>`<option value="${esc(x.id)}"${par&&par.id===x.id?' selected':''}>Adentro de ${esc(x.name)}</option>`).join('')}</select></div>`}
    <div class="fld"><span>Países donde está <small class="dim">(la caja sale en estos países; un método sin país vale para estos)</small></span>${paisChecks(p&&p.countries,'bpC')}</div>
    <label class="fld"><span>Notas <small class="dim">(cómo se usa, límites, horarios…)</small></span><textarea id="bpNo" rows="3" maxlength="4000">${esc(p&&p.notes||'')}</textarea></label>
    ${par||parentId?'':bkPhotoField('processor',p&&p.id)}<div class="ebox" id="bpE"></div>`,
    onOpen:api=>{api._up=(par||parentId)?async()=>{}:bkPhotoWire(api,'processor',()=>savedId);bkHydrate(api.box);
      const f=api.q('#bpIcF');if(f){
        f.addEventListener('change',()=>{const x=f.files[0];if(!x)return;icAct={f:x};const u=URL.createObjectURL(x);api.q('#bpIco').innerHTML=`<span class="bk-pi lg img"><img alt="" src="${u}"></span>`;api.q('#bpIcX').hidden=false;api.q('#bpIcL').textContent='Cambiar ícono'});
        api.q('#bpIcX').addEventListener('click',()=>{icAct=hasIc?'del':null;f.value='';api.q('#bpIco').innerHTML=icNone;api.q('#bpIcX').hidden=true;api.q('#bpIcL').textContent='Subir ícono'});
      }},
    actions:[...(p?[{l:'Borrar',cls:'danger',fn:async()=>{if(!await confirmar('Borrar',`¿Borrar <b>${esc(procName(p))}</b> con sus métodos${hasKids?', sus sub-procesadores':''}, fotos e historial?`,'borrar',true))return false;
        await bkSave(sb.from('pay_files').delete().eq('ref_kind','processor').eq('ref_id',p.id));if(await bkSave(sb.from('processors').delete().eq('id',p.id)))toast('Borrado.')}}]:[]),
      {l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>{
        const name=api.q('#bpN').value.trim(),countries=[...api.box.querySelectorAll('[name=bpC]:checked')].map(i=>i.value),notes=api.q('#bpNo').value.trim()||null;
        if(!name){api.q('#bpE').textContent='Poné el nombre.';return false}
        const row={name:name.slice(0,60),countries,notes,parent_id:hasKids?null:((api.q('#bpP')||{}).value||null),updated_at:new Date().toISOString()};
        const r=await bkSave(p?sb.from('processors').update(row).eq('id',p.id).select('id'):sb.from('processors').insert({...row,sort:bk.procs.length+1}).select('id'));if(!r)return false;
        savedId=p?p.id:r[0].id;await api._up();if(icAct)await bkIconSet(savedId,icAct==='del'?null:icAct.f);await bkLoad(true);toast(p?'Guardado.':`<b>${esc(name)}</b> cargado.${row.parent_id?'':' Ahora agregale métodos con "+ Método".'}`);
        if(!p&&!row.parent_id)setTimeout(()=>methModal(savedId,null),150); // un procesador nuevo: enseguida su primer método
      }}]});
}
function methModal(pid,m){ // un método de una caja: nombre, tipo, país, nota (y dónde está)
  if(!bkEd())return;
  const p=procOf(pid);if(!p)return;
  const top=procParent(p)||p,boxes=famOf(top);
  modal({title:m?`Editar método · ${esc(procName(p))}`:`Nuevo método en ${esc(procName(p))}`,body:`<label class="fld"><span>Nombre</span><input id="bmN" maxlength="60" value="${esc(m&&m.name||'')}" placeholder="Ej.: Nequi, OXXO, Tarjeta" autofocus></label>
    <div class="fld"><span>¿Cómo paga el cliente?</span>${segPick('kind',Object.entries(KINDS),m&&m.kind||'')}</div>
    <div class="fld"><span>Países <small class="dim">(uno o varios; sin elegir, ${procCs(p).length?'los del procesador: '+esc(procCs(p).join(', ')):'todos'})</small></span><div class="seg wrap" id="bmC">${PAISES.map(c=>`<button type="button" data-mc="${esc(c)}" class="${(m?mCs(m):bkPais?[bkPais]:[]).includes(c)?'on':''}">${bandera(c)}${esc(c)}</button>`).join('')}<button type="button" data-mc="" class="${(m?mCs(m):bkPais?[bkPais]:[]).length?'':'on'}">Todos</button></div></div>
    ${boxes.length>1?`<div class="fld"><span>Dónde va</span><select id="bmP">${boxes.map(x=>`<option value="${esc(x.id)}"${x.id===pid?' selected':''}>${esc(procName(x))}</option>`).join('')}</select></div>`:''}
    <label class="fld"><span>Nota <small class="dim">(opcional: cómo se usa, qué le pide al cliente)</small></span><textarea id="bmNo" rows="2" maxlength="1000">${esc(m&&m.note||'')}</textarea></label><div class="ebox" id="bmE"></div>`,
    onOpen:api=>{pickWire(api);
      api.q('#bmC').addEventListener('click',e=>{const b=e.target.closest('[data-mc]');if(!b)return;const all=api.q('#bmC [data-mc=""]');
        if(!b.dataset.mc)api.box.querySelectorAll('#bmC [data-mc]').forEach(x=>x.classList.toggle('on',x===b));
        else{b.classList.toggle('on');all.classList.toggle('on',!api.box.querySelector('#bmC [data-mc]:not([data-mc=""]).on'))}});
      api.q('#bmN').addEventListener('input',e=>{if(m||pickVal(api,'kind'))return;const k=kindGuess(e.target.value);if(k)api.box.querySelectorAll('[data-pick=kind]').forEach(b=>b.classList.toggle('on',b.dataset.val===k))})},
    actions:[...(m?[{l:'Borrar',cls:'danger',fn:async()=>{if(!await confirmar('Borrar método',`¿Borrar <b>${esc(m.name)}</b>${mCs(m).length?' de '+esc(mCs(m).join(', ')):''}?`,'borrar',true))return false;if(await bkSave(sb.from('methods').delete().eq('id',m.id)))toast('Método borrado.')}}]:[]),
      {l:'Cancelar'},{l:m?'Guardar':'Agregar',cls:'pri',fn:async api=>{
        const name=api.q('#bmN').value.trim(),kind=pickVal(api,'kind')||kindGuess(name),countries=[...api.box.querySelectorAll('#bmC [data-mc]:not([data-mc=""]).on')].map(b=>b.dataset.mc),note=api.q('#bmNo').value.trim()||null,where=(api.q('#bmP')||{}).value||pid;
        if(!name){api.q('#bmE').textContent='Poné el nombre.';return false}
        if(!kind){api.q('#bmE').textContent='Elegí cómo paga: efectivo, transferencia o tarjeta.';return false}
        const row={name:name.slice(0,60),kind,countries,country:'',note,processor_id:where};
        const r=await bkSave(m?sb.from('methods').update(row).eq('id',m.id).select('id'):sb.from('methods').insert({...row,sort:methodsOf(where).length+1}).select('id'));if(!r)return false;
        toast(m?'Método guardado.':`<b>${esc(name)}</b> agregado${countries.length?' en '+esc(countries.join(', ')):''}.`);
      }}]});
}
function reportModal(pid,falla,mid0){ // ¿dónde falla?: todo el procesador o uno o varios métodos, en uno, en varios, en todos o en ningún país
  if(!bkEd())return;
  const p=procOf(pid);if(!p)return;
  const ms=methodsOf(pid),pScope=p.countries&&p.countries.length?[...p.countries]:[...PAISES];
  let sel=mid0&&methOf(mid0)?[mid0]:[],cs=[],incId=null; // sel vacío = todo el procesador
  const scopeOf=()=>sel.length?PAISES.filter(c=>sel.some(id=>{const x=mCsE(methOf(id));return !x.length||x.includes(c)})):pScope;
  const curOf=()=>{const r=sel.length?methOf(sel[0]):p,fc=failCs(r);return fc==null?[]:fc.length?fc.filter(c=>scopeOf().includes(c)):scopeOf()};
  const pre=()=>{cs=falla?curOf():[]}; // "falla": lo que ya falla; "volvió": nada
  pre();
  modal({title:`¿Dónde falla? · ${esc(procName(p))}`,body:`${ms.length?`<div class="fld"><span>¿Qué? <small class="dim">(todo el procesador, o uno o varios métodos)</small></span>
      <label class="chk blk"><input type="checkbox" id="brAll"${sel.length?'':' checked'}><b>Todo el procesador</b> <small class="dim">· ${esc(failTxt(p,pScope))}</small></label>
      <div id="brMs">${ms.map(m=>`<label class="chk blk"><input type="checkbox" name="brM" value="${esc(m.id)}"${sel.includes(m.id)?' checked':''}>${esc(m.name)} <small class="dim">· ${esc(mCsE(m).length?mCsE(m).join(', '):'todos los países')} · ${esc(failTxt(m,mCsE(m)))}</small></label>`).join('')}</div></div>`:''}
    <div class="fld"><span>¿En qué países falla? <small class="dim">(en uno, en varios, en todos o en ninguno)</small></span><div id="brCW"></div></div>
    <label class="fld"><span>Qué pasa <small class="dim">(opcional; lo ve toda la mesa)</small></span><textarea id="brN" rows="3" maxlength="1000" placeholder="Ej.: rechaza todas las tarjetas desde las 14 h"></textarea></label>
    ${bkPhotoField('incident',null)}<p class="note">Donde empieza a fallar, le llega a toda la mesa un aviso urgente; donde vuelve a andar, un aviso.</p><div class="ebox" id="brE"></div>`,
    onOpen:api=>{
      api._up=bkPhotoWire(api,'incident',()=>incId);
      const draw=()=>{const sc=scopeOf(),now=curOf();cs=cs.filter(c=>sc.includes(c));
        api.q('#brCW').innerHTML=`<div class="seg wrap bk-cs">${sc.map(c=>`<button type="button" data-brc="${esc(c)}" class="${cs.includes(c)?'on':''}" aria-pressed="${cs.includes(c)}">${bandera(c)}${esc(c)}</button>`).join('')}</div>
          <div class="bk-csq"><button type="button" class="btn sm" data-brq="all">En todos</button><button type="button" class="btn sm" data-brq="none">En ninguno (anda)</button><span class="p-sub">${now.length?'Ahora falla en '+esc(now.length===sc.length&&sc.length>1?'todos':now.join(', ')):'Ahora anda'}${cs.length?' · va a fallar en '+esc(cs.length===sc.length&&sc.length>1?'todos':cs.join(', ')):' · va a quedar andando'}</span></div>`;
        const ma=api.q('#brMs');if(ma)ma.classList.toggle('off',!sel.length)};
      api.box.addEventListener('change',e=>{
        if(e.target.id==='brAll'){if(e.target.checked){sel=[];api.box.querySelectorAll('[name=brM]').forEach(i=>{i.checked=false})}else if(!sel.length)e.target.checked=true;pre();draw();return}
        if(e.target.name==='brM'){sel=[...api.box.querySelectorAll('[name=brM]:checked')].map(i=>i.value);const a=api.q('#brAll');if(a)a.checked=!sel.length;pre();draw()}});
      api.box.addEventListener('click',e=>{
        const b=e.target.closest('[data-brc]');if(b){const c=b.dataset.brc;cs=cs.includes(c)?cs.filter(x=>x!==c):[...cs,c];draw();return}
        const q=e.target.closest('[data-brq]');if(q){cs=q.dataset.brq==='all'?scopeOf():[];draw()}});
      draw();
    },
    actions:[{l:'Cancelar'},{l:'Guardar y avisar',cls:'pri',fn:async api=>{
      const note=api.q('#brN').value.trim(),sc=scopeOf(),list=sc.filter(c=>cs.includes(c));
      const r=await B.rpc('pay_fail_set',{pid,mids:sel,cs:list,note:note||null});if(!r)return false;
      if(!r.falla&&!r.vuelve){toast('No cambió nada.','info');return}
      incId=r.falla||null;if(incId)await api._up();await bkLoad(true);
      const t=`<b>${esc(sel.length?procName(p)+' · '+sel.map(id=>(methOf(id)||{}).name||'?').join(', '):procName(p))}</b>`,ls=a=>a&&a.length?esc(a.join(', ')):'todos';
      toast([r.falla?`Avisé a la mesa que ${t} falla en ${ls(r.added)}.`:'',r.vuelve?`${r.falla?'Y':'Avisé'} que volvió a andar en ${ls(r.removed)}.`:''].filter(Boolean).join(' '))}}]});
}
function bankModal(b,pre){ // pre: {name, country} para armar uno de la lista del país (BK_BANCOS)
  if(!bkEd())return;
  let savedId=b&&b.id;const v=b||pre||null;
  modal({title:b?'Editar banco':'Nuevo banco',wide:true,body:`<label class="fld"><span>Banco</span><input id="bbN" maxlength="80" value="${esc(v&&v.name||'')}" placeholder="Ej.: Falabella" autofocus></label>
    <div class="fld"><span>País</span>${segPick('pais',[...PAISES.map(c=>[c,c]),['','Todos']],v?v.country||'':(bkPais||''))}</div>
    <label class="fld"><span>Pasos para pagar con este banco <small class="dim">(uno por línea)</small></span><textarea id="bbS" rows="5" maxlength="4000" placeholder="1. Pedile que pague con tarjeta de crédito&#10;2. …">${esc((b&&b.steps||[]).join('\n'))}</textarea></label>
    ${b?`<p class="note">Qué conviene ofrecer con este banco se elige con <b>Ordenar</b>, en su tarjeta.</p>`:''}
    <label class="fld"><span>Notas</span><textarea id="bbNo" rows="3" maxlength="4000">${esc(b&&b.notes||'')}</textarea></label>
    ${bkPhotoField('bank',b&&b.id)}<div class="ebox" id="bbE"></div>`,
    onOpen:api=>{pickWire(api);api._up=bkPhotoWire(api,'bank',()=>savedId)},
    actions:[...(b?[{l:'Borrar',cls:'danger',fn:async()=>{if(!await confirmar('Borrar banco',`¿Borrar <b>${esc(b.name)}</b> y sus pasos?`,'borrar',true))return false;
        await bkSave(sb.from('pay_files').delete().eq('ref_kind','bank').eq('ref_id',b.id));if(await bkSave(sb.from('banks').delete().eq('id',b.id)))toast('Banco borrado.')}}]:[]),
      {l:'Cancelar'},{l:'Guardar',cls:'pri',fn:async api=>{
        const name=api.q('#bbN').value.trim();if(!name){api.q('#bbE').textContent='Poné el nombre del banco.';return false}
        const row={name:name.slice(0,80),country:pickVal(api,'pais'),steps:api.q('#bbS').value.split('\n').map(s=>s.replace(/^\s*\d+[.)-]?\s*/,'').trim()).filter(Boolean).slice(0,30),
          notes:api.q('#bbNo').value.trim()||null,updated_at:new Date().toISOString(),updated_by:me};
        if(!b)Object.assign(row,{use_pm:[],avoid_pm:[]});
        const r=await bkSave(b?sb.from('banks').update(row).eq('id',b.id).select('id'):sb.from('banks').insert(row).select('id'));if(!r)return false;
        savedId=b?b.id:r[0].id;await api._up();await bkLoad(true);toast(b?'Banco guardado.':`Banco <b>${esc(name)}</b> cargado.${bkEd()?' Ahora elegí qué ofrecer con "Ordenar".':''}`);
        if(!b&&cur==='bkbancos'){bkOrdB=savedId;bkOrd=null;bkbDraw()}
      }}]});
}
function bankView(b){
  if(!b)return;
  modal({title:`${esc(b.name)}${b.country?' · '+esc(b.country):''}`,wide:true,body:`${(b.use_pm||[]).length?`<div class="bk-chips" style="margin-bottom:12px">${bankChips(b)}</div>`:''}
    ${(b.steps||[]).length?`<ol class="bk-steps">${b.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:'<p class="dim">Sin pasos cargados.</p>'}
    ${b.notes?`<p class="bk-notes">${esc(b.notes)}</p>`:''}${bkThumbs('bank',b.id)}${b.updated_at?`<p class="note">Actualizado ${esc(rel(new Date(b.updated_at)))}${b.updated_by?' por '+esc(first(b.updated_by)):''}.</p>`:''}`,
    onOpen:api=>{bkHydrate(api.box);api.box.addEventListener('click',e=>{const v=e.target.closest('[data-bkimg]');if(v)bkLightbox(v.dataset.bkimg)})},
    actions:[...(bkEd()?[{l:'Editar',fn:()=>{setTimeout(()=>bankModal(b),0)}}]:[]),{l:'Cerrar',cls:'pri'}]});
}

// ── el orden por banco (admin y team leader): dos listas, Disponibles (de mejor a peor) y No disponibles; se arrastra o con + / ✕ / ▲▼
let bkOrdB='',bkOrd=null; // bkOrd: {b, l, n, dirty}
function bkOrdList(b){ // disponibles con el banco (use_pm, en orden) y no disponibles (todo lo demás digital de su país)
  const L=bkOptions(b.country||bkPais,b._ef?'efectivo':'digital'),rank=o=>(b.use_pm||[]).findIndex(c=>optHit(c,o));
  const R=L.map((o,i)=>({o,r:rank(o),i}));
  return {l:R.filter(x=>x.r>=0).sort((a,c)=>a.r-c.r||a.i-c.i).map(x=>x.o),n:R.filter(x=>x.r<0).map(x=>x.o)};
}
function bkOrdHTML(b){
  if(!bkOrd||bkOrd.b!==b.id)bkOrd={b:b.id,...bkOrdList(b),dirty:false};
  const pais=b.country||bkPais,li=(o,i,l)=>`<li class="bk-ord${o.falla?' falla':''}" draggable="true" data-i="${i}"><span class="bk-grip" aria-hidden="true">⋮⋮</span>${l?`<span class="bk-on">${i+1}</span>`:''}${bkIcon(o.p.id,{sz:'sm'})}<span class="grow"><b>${esc(o.m.name)}</b> con ${esc(procName(o.p))}${o.m.kind?` <small class="dim">· ${esc(KINDS[o.m.kind])}</small>`:''}${mCsE(o.m).length?'':' <small class="dim">· todos los países</small>'}</span>
    ${l?`<button type="button" class="ib" data-bkmv="up" title="Subir"${i?'':' disabled'}>▲</button><button type="button" class="ib" data-bkmv="down" title="Bajar"${i<bkOrd.l.length-1?'':' disabled'}>▼</button><button type="button" class="ib" data-bkmv="out" title="No disponible">✕</button>`:`<button type="button" class="ib" data-bkmv="in" title="Disponible">+</button>`}</li>`;
  return `<div class="bk-ord2">
    <div class="bk-ordb"><h4>${b._ef?'Disponibles en efectivo':'Disponibles con '+esc(b.name)} <small class="dim">· de mejor a peor</small></h4><ol class="bk-ordl" id="bkOrdL" data-lst="l">${bkOrd.l.length?bkOrd.l.map((o,i)=>li(o,i,true)).join(''):`<li class="dim bk-ordv">Arrastrá acá (o tocá +) lo que ${b._ef?'conviene ofrecer en efectivo':'anda con '+esc(b.name)}. Si no hay nada, el agente ve todo.</li>`}</ol></div>
    <div class="bk-ordb"><h4>No disponibles <small class="dim">· el agente no los ve</small></h4><ol class="bk-ordl no" id="bkOrdN" data-lst="n">${bkOrd.n.length?bkOrd.n.map((o,i)=>li(o,i,false)).join(''):`<li class="dim bk-ordv">${bkOrd.l.length?(b._ef?'Todo el efectivo':'Todo lo digital')+(pais?' de '+esc(pais):'')+' está disponible.':'No hay '+(b._ef?'efectivo':'pago digital')+' cargado'+(pais?' para '+esc(pais):'')+'.'}</li>`}</ol></div></div>
    <div class="bk-row"><button type="button" class="btn pri" data-bkordsave${bkOrd.dirty?'':' disabled'}>Guardar orden</button><span class="dim">${bkOrd.dirty?'Hay cambios sin guardar.':'Así lo ve la mesa.'}</span></div>`;
}
function bkOrdMove(i,dir,from){ // from: 'l' disponibles · 'n' no disponibles; dir: up · down · in · out · 'l:<j>' / 'n:<j>' (soltado en esa posición)
  if(!bkOrd)return;const L=bkOrd.l,N=bkOrd.n;from=from||'l';
  if(dir==='in'){const [o]=N.splice(i,1);if(!o)return;L.push(o)}
  else if(dir==='out'){const [o]=L.splice(i,1);if(!o)return;N.push(o)}
  else if(dir==='up'||dir==='down'){if(from!=='l')return;const j=dir==='up'?i-1:i+1;if(j<0||j>=L.length)return;const [o]=L.splice(i,1);L.splice(j,0,o)}
  else{const m=/^([ln]):(\d+)$/.exec(dir);if(!m)return;const to=m[1],j=+m[2],src=from==='l'?L:N,dst=to==='l'?L:N;if(src===dst&&j===i)return;const [o]=src.splice(i,1);if(!o)return;dst.splice(Math.min(j,dst.length),0,o)}
  bkOrd.dirty=true;bkbDraw();
}
function bkOrdDrag(root){ // arrastrar (HTML5 drag) entre las dos listas del orden y adentro de cada una
  let from=null;
  root.addEventListener('dragstart',e=>{const li=e.target.closest('.bk-ord');if(!li)return;from={i:li.dataset.i|0,l:li.closest('[data-lst]').dataset.lst};li.classList.add('drag');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain','x')}catch(_){}});
  root.addEventListener('dragover',e=>{const ol=e.target.closest('[data-lst]');if(!ol||!from)return;e.preventDefault();root.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));(e.target.closest('.bk-ord')||ol).classList.add('over')});
  root.addEventListener('dragleave',e=>{const t=e.target.closest('.bk-ord,[data-lst]');if(t)t.classList.remove('over')});
  root.addEventListener('drop',e=>{const ol=e.target.closest('[data-lst]');if(!ol||!from)return;e.preventDefault();const li=e.target.closest('.bk-ord'),to=ol.dataset.lst,j=li?li.dataset.i|0:(to==='l'?bkOrd.l:bkOrd.n).length,f=from;from=null;bkOrdMove(f.i,to+':'+j,f.l)});
  root.addEventListener('dragend',()=>{from=null;root.querySelectorAll('.drag,.over').forEach(x=>x.classList.remove('drag','over'))});
}
async function bkOrdSave(){
  if(!bkOrd||!bkEd())return;const b=ordOf(bkOrd.b);if(!b)return;
  const use_pm=bkOrd.l.map(o=>({m:o.m.id})).slice(0,120),avoid_pm=bkOrd.n.map(o=>({m:o.m.id})).slice(0,120); // avoid_pm = no disponibles (solo registro)
  if(b._ef){if(await bkSave(sb.from('cash_orders').upsert({country:b.country,use_pm,avoid_pm,updated_at:new Date().toISOString(),updated_by:me},{onConflict:'country'}))){bkOrd.dirty=false;toast(`Orden del efectivo de <b>${esc(b.country)}</b> guardado.`)}return}
  if(await bkSave(sb.from('banks').update({use_pm,avoid_pm,updated_at:new Date().toISOString(),updated_by:me}).eq('id',b.id))){bkOrd.dirty=false;toast(`Orden de <b>${esc(b.name)}</b> guardado.`)}
}
