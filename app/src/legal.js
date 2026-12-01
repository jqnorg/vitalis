/* ============ Legalizar la cuenta: qué POI y POR sirven (el dueño, 1/12/2026) ============
   Un paso a paso como "¿cómo paga el cliente?" de banking: país → identidad o domicilio → qué documento tiene →
   sirve / preguntá antes / no sirve, lo que hay que revisar (con casillas) y el mensaje para el cliente.
   Si no tiene comprobante de domicilio: cómo conseguirlo, del más fácil al más difícil.
   Reglas: el POR, de los últimos 3 meses; a nombre de otra persona, preguntar al team leader (el dueño no lo sabe todavía).
   Lo de cada país se verificó en las páginas oficiales en diciembre 2026 (Registraduría, DIAN, Alcaldía de Bogotá, INE, CFE, SAT, ChileAtiende, Registro Civil, RSH). */
let lgPais='',lgQue='',lgDoc='',lgChk=new Set();
const LG_MESES=3; // antigüedad máxima del comprobante de domicilio (el dueño, 1/12/2026)
function lgDesde(){const t=new Date();let y=t.getFullYear(),m=t.getMonth()-LG_MESES;if(m<0){m+=12;y--}const last=new Date(y,m+1,0).getDate();return new Date(y,m,Math.min(t.getDate(),last))}
const lgFecha=d=>`${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()}`;
// [clave, documento, ok|ask|no, por qué / qué mirar]
const LG={
  Colombia:{
    poi:[
      ['cc','Cédula amarilla con hologramas','ok','No vence: sigue valiendo aunque sea vieja. Las dos caras.'],
      ['ccd','Cédula digital (la tarjeta)','ok','Vale igual que la amarilla. Mirá que no esté vencida. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente. La hoja de la foto.'],
      ['ce','Cédula de extranjería','ok','Vigente. Las dos caras.'],
      ['lic','Licencia de conducción','ask','Pedile mejor la cédula.'],
      ['cel','La cédula en el celular','ask','Pedile una foto de la tarjeta.'],
      ['ctr','Contraseña (el papel del trámite)','ask','Es el comprobante del trámite, no la cédula.'],
      ['otro','Carné de EPS, de trabajo o de estudiante','no','No es un documento de identidad. Pedile la cédula o el pasaporte.'],
    ],
    por:[
      ['srv','Recibo de luz, agua o gas','ok','El mejor. Si no lo tiene a mano, lo baja de la página de la empresa.'],
      ['fijo','Recibo de internet o teléfono fijo','ok',''],
      ['banco','Extracto del banco o de la tarjeta','ok','El PDF del mes que baja de la app o la web del banco, con su dirección.'],
      ['rut','RUT de la DIAN','ok','Solo si la dirección es la de hoy. La fecha de generación (abajo a la derecha) tiene que ser reciente.'],
      ['cert','Certificado de residencia de la alcaldía','ok',''],
      ['alq','Contrato de arriendo','ask',''],
      ['celu','Factura del celular','ask','Mejor un recibo de luz, agua o gas.'],
    ],
    ej:'un recibo de luz, agua o gas, o el extracto de tu banco',
    get:[
      {t:'Bajar el recibo de luz, agua o gas',d:'Gratis y en el momento.',steps:['Que entre a la página o la app de la empresa (la de la luz, el agua o el gas).','Con el número de cuenta o de contrato (está en cualquier recibo viejo) busca la factura del último mes.','La descarga en PDF y te la manda tal cual.'],
        msg:'Puedes descargar tu último recibo de luz, agua o gas en la página o la app de la empresa, con el número de cuenta que aparece en cualquier recibo anterior. Mándamelo en PDF tal cual lo descargas.'},
      {t:'Bajar el extracto del banco',d:'Gratis, desde la app del banco.',steps:['En la app o la web del banco, que busque "extractos".','Descarga el del último mes en PDF. Tiene que tener su nombre y su dirección.'],
        msg:'Puedes descargar el extracto del último mes desde la app o la web de tu banco, en la sección de extractos. Mándamelo en PDF; tiene que tener tu nombre y tu dirección.'},
      {t:'Bajar la copia del RUT',d:'Gratis, si está inscrito en la DIAN.',link:['https://www.dian.gov.co','dian.gov.co'],steps:['Entra a dian.gov.co con su cédula y su contraseña, o en la APP DIAN.','Descarga la copia del RUT. Es gratis: si alguien le cobra, es una estafa.','Revisá que la dirección sea la de hoy. La fecha de generación va abajo a la derecha.'],
        msg:'Si estás inscrito en la DIAN, puedes descargar gratis la copia de tu RUT en dian.gov.co (con tu cédula y tu contraseña) o en la APP DIAN. Revisa que tenga tu dirección actual y mándamelo en PDF.'},
      {t:'Pedir el certificado de residencia',d:'En Bogotá es gratis y por internet.',link:['https://www.gobiernobogota.gov.co','gobiernobogota.gov.co'],steps:['Bogotá: se pide en línea en gobiernobogota.gov.co y llega al correo en 24 horas como máximo.','Medellín: en el portal de la Alcaldía de Medellín, trámite "Certificado de residencia".','Otra ciudad: en la alcaldía. Puede tardar hasta 15 días.'],
        msg:'Puedes pedir un certificado de residencia en tu alcaldía. En Bogotá es gratis y se pide en línea en gobiernobogota.gov.co: llega a tu correo en menos de 24 horas.'},
    ],
  },
  México:{
    poi:[
      ['ine','Credencial para votar (INE)','ok','Mirá la vigencia al frente: si dice 2026, sirve hasta el 31 de diciembre de 2026. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente. La hoja de la foto.'],
      ['res','Tarjeta de residente (extranjeros)','ok','Vigente. Las dos caras.'],
      ['ced','Cédula profesional','ask','Pedile mejor la INE o el pasaporte.'],
      ['lic','Licencia de conducir','ask','Pedile mejor la INE.'],
      ['inev','INE vencida o de un modelo viejo','no','Ya no vale como identificación. Que mande el pasaporte, o que la renueve en un módulo del INE (con cita).'],
    ],
    por:[
      ['cfe','Recibo de luz (CFE)','ok','El más fácil: lo baja gratis de la página de la CFE.'],
      ['srv','Recibo de agua, gas o predial','ok',''],
      ['fijo','Recibo de internet o teléfono fijo','ok',''],
      ['banco','Estado de cuenta del banco','ok','El PDF del mes, con su dirección.'],
      ['csf','Constancia de situación fiscal (SAT)','ok','Solo si el domicilio fiscal es donde vive.'],
      ['inedom','La INE (trae el domicilio)','no','Si la INE ya es su identificación, para el domicilio hace falta otro documento.'],
      ['alq','Contrato de arrendamiento','ask',''],
      ['celu','Factura del celular','ask','Mejor el recibo de luz.'],
    ],
    ej:'tu recibo de luz de la CFE, el de agua o el estado de cuenta de tu banco',
    get:[
      {t:'Bajar el recibo de luz de la CFE',d:'Gratis y sin registrarse.',link:['https://www.cfe.mx','cfe.mx'],steps:['En cfe.mx, "consulta tu recibo" (no hace falta registrarse), o en la app CFE Contigo.','Pone el nombre del titular tal cual está en el recibo, el número de servicio (12 dígitos, arriba en el recibo), lada y teléfono, y un correo.','Descarga el recibo en PDF.','¿No tiene el número de servicio? Está en cualquier recibo viejo; algunos medidores lo tienen en una etiqueta; si no, se lo dan en una oficina de la CFE con su identificación.'],
        msg:'Puedes descargar gratis tu recibo de luz en cfe.mx, en "Consulta tu recibo", sin registrarte: pones el nombre del titular como aparece en el recibo, el número de servicio de 12 dígitos, tu teléfono y tu correo, y lo descargas en PDF. Mándamelo tal cual.'},
      {t:'Bajar la constancia de situación fiscal',d:'Gratis, si tiene RFC.',link:['https://www.sat.gob.mx','sat.gob.mx'],steps:['En sat.gob.mx, "genera tu constancia de situación fiscal", con su RFC y su contraseña o e.firma. También en la app SAT Móvil.','Revisá que el domicilio fiscal sea donde vive.'],
        msg:'Si tienes RFC, puedes descargar gratis tu constancia de situación fiscal en sat.gob.mx o en la app SAT Móvil, con tu RFC y tu contraseña. Revisa que el domicilio sea donde vives y mándamela en PDF.'},
      {t:'Bajar el estado de cuenta del banco',d:'Gratis, desde la app del banco.',steps:['En la app o la banca en línea, que busque "estados de cuenta".','Descarga el del último mes en PDF. Tiene que tener su nombre y su dirección.'],
        msg:'Puedes descargar el estado de cuenta del último mes desde la app o la banca en línea de tu banco. Mándamelo en PDF; tiene que tener tu nombre y tu dirección.'},
    ],
  },
  Chile:{
    poi:[
      ['ci','Cédula de identidad','ok','Vigente: mirá la fecha de vencimiento. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente. La hoja de la foto.'],
      ['cie','Cédula para extranjeros','ok','Vigente. Las dos caras.'],
      ['lic','Licencia de conducir','ask','Pedile mejor la cédula.'],
      ['cel','La cédula en el celular','ask','Pedile una foto de la tarjeta.'],
      ['civ','Cédula vencida','no','Que la renueve: si se la dieron hace 8 años o menos, se pide en línea en registrocivil.cl con su ClaveÚnica.'],
    ],
    por:[
      ['srv','Cuenta de luz, agua o gas','ok','La baja de la sucursal virtual de la empresa.'],
      ['fijo','Cuenta de internet o teléfono fijo','ok',''],
      ['banco','Cartola del banco o estado de cuenta de la tarjeta','ok','El PDF del mes, con su dirección.'],
      ['rsh','Cartola Hogar (Registro Social de Hogares)','ok','Pedida con su ClaveÚnica, así sale su nombre y la dirección.'],
      ['cert','Certificado de residencia','ok','De la junta de vecinos, la unión comunal o una notaría.'],
      ['alq','Contrato de arriendo','ask',''],
      ['celu','Cuenta del celular','ask','Mejor una de luz, agua o gas.'],
    ],
    ej:'una cuenta de luz, agua o gas, o la cartola de tu banco',
    get:[
      {t:'Bajar la cuenta de luz, agua o gas',d:'Gratis, desde la sucursal virtual de la empresa.',steps:['En la página o la app de la empresa (la sucursal virtual), con el número de cliente que está en cualquier boleta.','Descarga la boleta del último mes en PDF.'],
        msg:'Puedes descargar tu última cuenta de luz, agua o gas en la sucursal virtual de la empresa, con el número de cliente que aparece en cualquier boleta. Mándamela en PDF tal cual la descargas.'},
      {t:'Bajar la Cartola Hogar',d:'Gratis con ClaveÚnica, si está en el Registro Social de Hogares.',link:['https://www.registrosocial.gob.cl','registrosocial.gob.cl'],steps:['Entra a registrosocial.gob.cl (o a la Ventanilla Única Social) con su RUN y su ClaveÚnica.','"Obtener cartola" y la descarga en PDF: trae la dirección del hogar.','Si no está en el Registro Social de Hogares, no sirve para hoy: inscribirse tarda.'],
        msg:'Si estás en el Registro Social de Hogares, puedes descargar gratis tu Cartola Hogar en registrosocial.gob.cl con tu ClaveÚnica, en "Obtener cartola". Mándamela en PDF.'},
      {t:'Bajar la cartola del banco',d:'Gratis, desde la app del banco.',steps:['En la app o la web del banco, que busque "cartolas".','Descarga la del último mes en PDF. Tiene que tener su nombre y su dirección.'],
        msg:'Puedes descargar la cartola del último mes desde la app o la web de tu banco. Mándamela en PDF; tiene que tener tu nombre y tu dirección.'},
      {t:'Pedir el certificado de residencia',d:'No es por internet. Cuesta entre $1.000 y $4.000.',steps:['Lo da la junta de vecinos de su barrio, la unión comunal o una notaría (declaración jurada de domicilio).','Carabineros y ChileAtiende no lo dan.'],
        msg:'Puedes pedir un certificado de residencia en la junta de vecinos de tu barrio o en una notaría. Cuesta poco (entre $1.000 y $4.000) y lo entregan en el momento o en pocos días.'},
    ],
  },
  Otro:{
    poi:[['pas','Pasaporte','ok','Vigente. La hoja de la foto.'],['dni','Documento de identidad del país','ok','Vigente. Las dos caras.'],['lic','Licencia de conducir','ask','Pedile mejor el documento o el pasaporte.']],
    por:[['srv','Recibo de luz, agua o gas','ok',''],['banco','Extracto del banco','ok','El PDF del mes, con su dirección.'],['gob','Un documento del gobierno con su dirección','ask',''],['celu','Factura del celular','ask','']],
    ej:'un recibo de luz, agua o gas, o el extracto de tu banco',
    get:[{t:'Bajar un recibo o el extracto',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz, agua o gas se baja de la página de la empresa con el número de cuenta de un recibo viejo.','El extracto, de la app o la web del banco.','Para lo demás, preguntale a tu team leader.'],
      msg:'Puedes descargar tu último recibo de luz, agua o gas en la página de la empresa, o el extracto del último mes desde la app de tu banco. Mándamelo en PDF; tiene que tener tu nombre y tu dirección.'}],
  },
};
const LG_PAISES=[['Colombia','Colombia'],['México','México'],['Chile','Chile'],['Otro','Otro país']];
const LG_V={ok:'Sirve',ask:'Preguntá antes',no:'No sirve'};
function lgChecks(){
  if(lgQue==='poi')return [['vig','Está vigente: mirá la fecha de vencimiento'],['caras','Las dos caras (el pasaporte: la hoja de la foto)'],['entero','Se ve entero: las 4 esquinas, sin dedos ni reflejos'],['nitido','Nítido y a color: se leen todas las letras'],['nombre','El nombre y la fecha de nacimiento son los del registro']];
  return [['suyo','Está a nombre del cliente'],['dir','Tiene la dirección completa, la misma del registro'],['fecha',`Es del ${lgFecha(lgDesde())} o después (últimos ${LG_MESES} meses)`],['entero','Se ve entero: quién lo emite, la fecha, el nombre y la dirección'],['orig','Es el PDF original o una foto del papel, no una captura recortada'],['otro','No es el mismo documento que mandó de identidad']];
}
function lgMsg(d){
  const P=LG[lgPais];
  if(lgQue==='poi'){const pas=d&&d[0]==='pas',nm=!d?'documento de identidad':/^cc/.test(d[0])||d[0]==='ci'?'cédula':d[1].replace(/ \(.*\)$/,'').toLowerCase();return `Hola. Para legalizar tu cuenta necesito una foto de tu ${nm}${pas?' (la hoja de la foto)':' de los dos lados'}. Que se vea entero (las 4 esquinas), a color, sin reflejos y que se lean todos los datos.`}
  return `Hola. Para legalizar tu cuenta necesito un comprobante de domicilio a tu nombre, de los últimos ${LG_MESES} meses (del ${lgFecha(lgDesde())} en adelante), con tu dirección completa, la misma que registraste. Puede ser ${P.ej}. Mándamelo en PDF o en una foto donde se vea entero.`;
}
const lgOps=(items,on,attr,cls='')=>`<div class="lg-ops${cls}">${items.map(([k,l,sub])=>`<button type="button" class="lg-op${on(k)?' on':''}" ${attr}="${esc(k)}"><b>${esc(l)}</b>${sub?`<small>${esc(sub)}</small>`:''}</button>`).join('')}</div>`;
const lgCopy=(txt,lab='Copiar para el cliente')=>`<button type="button" class="btn sm" data-lgcopy="${esc(txt)}"><svg class="ic" aria-hidden="true"><use href="#i-copy"/></svg> ${lab}</button>`;
function lgGetHTML(P){
  return `<div class="lg-get"><span class="bk-sn">4. Cómo lo consigue, del más fácil al más difícil</span>${P.get.map((g,i)=>`<details class="lg-way" data-k="lgw${i}"${i?'':' open'}><summary><span class="lg-n">${i+1}</span><b>${esc(g.t)}</b><small>${esc(g.d)}</small></summary>
    <ol class="bk-steps">${g.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
    <div class="lg-acts">${g.link?`<a class="btn sm" href="${esc(g.link[0])}" target="_blank" rel="noopener">${esc(g.link[1])}</a>`:''}${lgCopy(g.msg)}</div></details>`).join('')}</div>`;
}
V.legal={
  build(){
    $('#lgBody').addEventListener('click',async e=>{
      const p=e.target.closest('[data-lgp]');if(p){lgPais=p.dataset.lgp;lgQue='';lgDoc='';lgChk=new Set();this.render({});return}
      const q=e.target.closest('[data-lgq]');if(q){lgQue=q.dataset.lgq;lgDoc='';lgChk=new Set();this.render({});return}
      const d=e.target.closest('[data-lgd]');if(d){lgDoc=d.dataset.lgd;lgChk=new Set();this.render({});return}
      const c=e.target.closest('[data-lgcopy]');if(c){try{await navigator.clipboard.writeText(c.dataset.lgcopy);toast('Mensaje copiado: pegáselo al cliente.','ok')}catch(x){toast('No pude copiar.','err')}return}
      const cm=e.target.closest('[data-lgcm]');if(cm){const t=$('#lgMsg');try{await navigator.clipboard.writeText(t?t.value:'');toast('Mensaje copiado: pegáselo al cliente.','ok')}catch(x){toast('No pude copiar.','err')}return}
      if(e.target.closest('[data-lgreset]')){lgPais='';lgQue='';lgDoc='';lgChk=new Set();this.render({});return}
    });
    $('#lgBody').addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.lgc;if(!k)return;if(e.target.checked)lgChk.add(k);else lgChk.delete(k);lgDone()});
  },
  render(){
    const body=$('#lgBody'),P=LG[lgPais],opened=openKeys(body);
    const list=P&&lgQue?P[lgQue]:[],doc=list.find(x=>x[0]===lgDoc),none=lgQue==='por'&&lgDoc==='none';
    let paso3='',paso4='';
    if(P&&lgQue){
      paso3=`<div class="bk-step lg-step"><span class="bk-sn">3. ¿Qué documento ${lgQue==='poi'?'tiene':'tiene para el domicilio'}?</span>${lgOps([...list.map(x=>[x[0],x[1]]),...(lgQue==='por'?[['none','No tiene ninguno','te digo cómo conseguirlo']]:[])],k=>k===lgDoc,'data-lgd')}</div>`;
      if(none)paso4=lgGetHTML(P);
      else if(doc){
        const v=doc[2],cks=lgChecks();
        paso4=`<div class="lg-v ${v}"><b>${LG_V[v]}</b>${doc[3]?`<span>${esc(doc[3])}</span>`:''}${v==='ask'?'<span>Preguntale a tu team leader antes de mandarlo.</span>':''}</div>`
          +(v==='no'?'':`<div class="lg-chk"><span class="bk-sn">4. Revisá antes de mandarlo</span>${cks.map(([k,l])=>`<label><input type="checkbox" data-lgc="${k}"${lgChk.has(k)?' checked':''}><span>${esc(l)}${k==='suyo'?'<small>¿Está a nombre de otra persona? Preguntale a tu team leader antes de mandarlo.</small>':''}</span></label>`).join('')}
            <div class="lg-done" id="lgDone"></div></div>`)
          +`<div class="lg-msg"><span class="bk-sn">${v==='no'?'4':'5'}. Para el cliente</span><textarea id="lgMsg" rows="4" aria-label="Mensaje para el cliente">${esc(lgMsg(v==='no'?null:doc))}</textarea><div class="lg-acts"><button type="button" class="btn pri sm" data-lgcm><svg class="ic" aria-hidden="true"><use href="#i-copy"/></svg> Copiar el mensaje</button></div></div>`;
      }
    }
    body.innerHTML=`<section class="card bk-paso lg-paso"><div class="card-h"><h3>Paso a paso</h3>${lgPais?'<button type="button" class="btn sm" data-lgreset>Empezar de nuevo</button>':''}</div>
      <div class="bk-step lg-step"><span class="bk-sn">1. País del cliente</span>${lgOps(LG_PAISES,k=>k===lgPais,'data-lgp')}</div>
      ${P?`<div class="bk-step lg-step"><span class="bk-sn">2. ¿Qué estás revisando?</span>${lgOps([['poi','Identidad (POI)','prueba quién es: cédula, pasaporte'],['por','Domicilio (POR)','prueba dónde vive: un recibo, el banco']],k=>k===lgQue,'data-lgq',' two')}</div>`:'<p class="p-sub bk-hint">Elegí el país del cliente y te digo qué documentos sirven.</p>'}
      ${paso3}${paso4}
      ${P&&lgQue&&!doc&&!none?`<p class="p-sub bk-hint">${lgQue==='por'?`El comprobante tiene que ser de los últimos ${LG_MESES} meses y estar a nombre del cliente.`:'Tiene que estar vigente y se tienen que ver las dos caras.'}</p>`:''}
    </section>`;
    reopen(body,opened);lgDone();
  },
};
function lgDone(){const el=$('#lgDone');if(!el)return;const n=lgChecks().length,ok=lgChk.size,doc=(LG[lgPais]?.[lgQue]||[]).find(x=>x[0]===lgDoc),ask=doc&&doc[2]==='ask';
  el.className='lg-done'+(ok>=n?(ask?' ask':' ok'):'');
  el.textContent=ok>=n?(ask?'Todo en orden, pero este documento preguntalo antes de mandarlo.':'✓ Listo: sirve.'):`Te ${n-ok===1?'falta revisar 1 cosa':'faltan revisar '+(n-ok)+' cosas'}.`}
