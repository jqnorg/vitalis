/* ============ Legalizar la cuenta: qué POI y POR sirven (el dueño, 1/12/2026) ============
   Un paso a paso como "¿cómo paga el cliente?" de banking: país → identidad o domicilio → qué documento tiene →
   sirve / preguntá antes / no sirve y lo que hay que revisar (con casillas). Sin mensajes para el cliente (el dueño, 1/12/2026).
   Si no tiene comprobante de domicilio: cómo conseguirlo, del más fácil al más difícil.
   Qué sirve en cada país sale de la referencia KYC de la empresa ("POI y POR — Referencia rápida", 18/09/2026, que mandó el dueño el 1/12/2026):
   México, Colombia, Chile, Brasil, Perú, Costa Rica y Guatemala. El POR, de los últimos 3 meses (el dueño); solo a nombre de otra persona, no sirve;
   si un dato no coincide con el registro, no se manda: se avisa (la referencia: escalar a Cumplimiento).
   Lo de cada país se verificó en las páginas oficiales en diciembre 2026 (Registraduría, DIAN, Alcaldía de Bogotá, INE, CFE, SAT, ChileAtiende, Registro Civil, RSH). */
let lgPais='',lgQue='',lgDoc='',lgEmp='',lgChk=new Set();
const LG_MESES=3; // antigüedad máxima del comprobante de domicilio (el dueño, 1/12/2026)
function lgDesde(){const t=new Date();let y=t.getFullYear(),m=t.getMonth()-LG_MESES;if(m<0){m+=12;y--}const last=new Date(y,m+1,0).getDate();return new Date(y,m,Math.min(t.getDate(),last))}
const lgFecha=d=>`${d.getDate()}/${d.getMonth()+1}/${d.getFullYear()}`;
// [clave, documento, ok|ask|no, por qué / qué mirar]
const LG={
  Colombia:{
    poi:[
      ['cc','Cédula amarilla con hologramas','ok','No vence: sigue valiendo aunque sea vieja. Las dos caras.'],
      ['ccd','Cédula digital (la tarjeta)','ok','Vale igual que la amarilla. Mirá que no esté vencida. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente (colombiano, o extranjero si no es colombiano). La hoja de la foto.'],
      ['ce','Cédula de extranjería','ok','Vigente. Las dos caras.'],
      ['lic','Licencia de conducción','ask','Para identidad no está en la lista de Colombia: pedile la cédula o el pasaporte. Si no tiene otro, lo decide Cumplimiento.'],
      ['cel','La cédula en el celular','ask','Pedile una foto de la tarjeta.'],
      ['ctr','Contraseña (el papel del trámite)','ask','Es el comprobante del trámite, no la cédula.'],
      ['otro','Carné de EPS, de trabajo o de estudiante','no','No es un documento de identidad. Pedile la cédula o el pasaporte.'],
    ],
    por:[
      ['luz','Recibo de luz','ok','El mejor. Si no lo tiene a mano, lo baja de la página de la empresa.'],
      ['agua','Recibo de agua','ok',''],
      ['gas','Recibo de gas natural','ok',''],
      ['net','Recibo de internet o teléfono fijo','ok',''],
      ['cel','Factura del celular (plan)','ok','Solo el plan con factura mensual: con recargas (prepago) no hay factura.'],
      ['banco','Extracto del banco o de la tarjeta','ok','El PDF del mes que baja de la app o la web del banco, con su dirección.'],
      ['rut','RUT de la DIAN','ok','Solo si la dirección es la de hoy. La fecha de generación (abajo a la derecha) tiene que ser reciente.'],
      ['cert','Certificado de residencia de la alcaldía','ok',''],
      ['gob','Carta o documento del gobierno con su dirección','ok','De una entidad pública, a su nombre, con la dirección completa y la fecha.'],
      ['alq','Contrato de arriendo','ok','A su nombre, con la dirección completa y vigente.'],
      ['lic','Licencia de conducir (con la dirección)','ok','Solo si está vigente y muestra la dirección completa, la misma del registro. Si no muestra la dirección, no sirve. Y no puede ser el mismo documento que mandó de identidad.'],
    ],
    get:[
      {t:'Bajar el recibo de luz, agua o gas',d:'Gratis y en el momento.',go:'luz',steps:['Que entre a la página o la app de la empresa (la de la luz, el agua o el gas).','Con el número de cuenta o de contrato (está en cualquier recibo viejo) busca la factura del último mes.','La descarga en PDF y te la manda tal cual.']},
      {t:'Bajar la factura del celular',go:'cel',d:'Solo si tiene plan (pospago). Gratis, desde la app del operador.',steps:['En la app de su operador (Mi Claro, Mi Tigo, Mi Movistar, Mi WOM), que busque la factura.','La descarga en PDF y te la manda tal cual.']},
      {t:'Bajar el extracto del banco',go:'banco',d:'Gratis, desde la app del banco.',steps:['En la app o la web del banco, que busque "extractos".','Descarga el del último mes en PDF. Tiene que tener su nombre y su dirección.']},
      {t:'Bajar la copia del RUT',go:'rut',d:'Gratis, si está inscrito en la DIAN.',link:['https://www.dian.gov.co','dian.gov.co'],steps:['Entra a dian.gov.co con su cédula y su contraseña, o en la APP DIAN.','Descarga la copia del RUT. Es gratis: si alguien le cobra, es una estafa.','Revisá que la dirección sea la de hoy. La fecha de generación va abajo a la derecha.']},
      {t:'Pedir el certificado de residencia',go:'cert',d:'En Bogotá es gratis y por internet.',link:['https://www.gobiernobogota.gov.co','gobiernobogota.gov.co'],steps:['Bogotá: se pide en línea en gobiernobogota.gov.co y llega al correo en 24 horas como máximo.','Medellín: en el portal de la Alcaldía de Medellín, trámite "Certificado de residencia".','Otra ciudad: en la alcaldía. Puede tardar hasta 15 días.']},
    ],
  },
  México:{
    poi:[
      ['ine','Credencial para votar (INE)','ok','Mirá la vigencia al frente: si dice 2026, sirve hasta el 31 de diciembre de 2026. Las dos caras.'],
      ['pas','Pasaporte mexicano','ok','Vigente. La hoja de la foto.'],
      ['ced','Cédula profesional','ok','Con foto. Las dos caras.'],
      ['lic','Licencia de conducir','ok','Vigente. Las dos caras.'],
      ['cart','Cartilla del servicio militar','ok','Con foto, se tiene que leer todo.'],
      ['mat','Matrícula consular','ok','Vigente. Las dos caras.'],
      ['res','Tarjeta de residente o pasaporte extranjero','ask','No están en la lista de México: los aprueba Cumplimiento.'],
      ['inev','INE vencida o de un modelo viejo','no','Ya no vale como identificación. Que mande el pasaporte, o que la renueve en un módulo del INE (con cita).'],
    ],
    por:[
      ['luz','Recibo de luz (CFE)','ok','El más fácil: lo baja gratis de la página de la CFE.'],
      ['agua','Recibo de agua','ok',''],
      ['gas','Recibo de gas natural','ok','El de tubería. El gas LP de cilindro o pipa no sirve: no trae recibo con domicilio.'],
      ['pred','Boleta del predial','ok',''],
      ['net','Recibo de internet o teléfono fijo','ok',''],
      ['cel','Factura del celular (plan)','ok','Solo el plan de renta: el prepago (recargas) no tiene factura con domicilio.'],
      ['banco','Estado de cuenta del banco','ok','El PDF del mes, con su dirección.'],
      ['csf','Constancia de situación fiscal (SAT)','ok','Solo si el domicilio fiscal es donde vive.'],
      ['gob','Carta o documento del gobierno con su dirección','ok','De una entidad pública, a su nombre, con la dirección completa y la fecha.'],
      ['alq','Contrato de arrendamiento','ok','A su nombre, con la dirección completa y vigente.'],
      ['lic','Licencia de conducir (con la dirección)','ok','Solo si está vigente y muestra la dirección completa, la misma del registro. Si no muestra la dirección, no sirve. Y no puede ser el mismo documento que mandó de identidad.'],
      ['inedom','La INE (trae el domicilio)','no','La INE no está en la lista de comprobantes de domicilio: hace falta otro documento.'],
    ],
    get:[
      {t:'Bajar el recibo de luz de la CFE',go:'luz',d:'Gratis y sin registrarse.',link:['https://www.cfe.mx','cfe.mx'],steps:['En cfe.mx, "consulta tu recibo" (no hace falta registrarse), o en la app CFE Contigo.','Pone el nombre del titular tal cual está en el recibo, el número de servicio (12 dígitos, arriba en el recibo), lada y teléfono, y un correo.','Descarga el recibo en PDF.','¿No tiene el número de servicio? Está en cualquier recibo viejo; algunos medidores lo tienen en una etiqueta; si no, se lo dan en una oficina de la CFE con su identificación.']},
      {t:'Bajar la factura del celular',d:'Si tiene plan (no recargas): Telcel, AT&T o Movistar.',go:'cel',steps:['Entra a la app o la web de su compañía (Mi Telcel, Mi AT&T o Mi Movistar) con su número y su contraseña.','En la sección de facturas, descarga la del último mes en PDF.']},
      {t:'Bajar la constancia de situación fiscal',go:'csf',d:'Gratis, si tiene RFC.',link:['https://www.sat.gob.mx','sat.gob.mx'],steps:['En sat.gob.mx, "genera tu constancia de situación fiscal", con su RFC y su contraseña o e.firma. También en la app SAT Móvil.','Revisá que el domicilio fiscal sea donde vive.']},
      {t:'Bajar el estado de cuenta del banco',go:'banco',d:'Gratis, desde la app del banco.',steps:['En la app o la banca en línea, que busque "estados de cuenta".','Descarga el del último mes en PDF. Tiene que tener su nombre y su dirección.']},
    ],
  },
  Chile:{
    poi:[
      ['ci','Cédula de identidad','ok','Vigente: mirá la fecha de vencimiento. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente (chileno o extranjero). La hoja de la foto.'],
      ['cie','Cédula para extranjeros','ok','Vigente. Las dos caras.'],
      ['lic','Licencia de conducir','no','Para identidad no está en la lista de Chile: pedile la cédula o el pasaporte.'],
      ['cel','La cédula en el celular','ask','Pedile una foto de la tarjeta.'],
      ['civ','Cédula vencida','no','Que la renueve: si se la dieron hace 8 años o menos, se pide en línea en registrocivil.cl con su ClaveÚnica.'],
    ],
    por:[
      ['luz','Cuenta de luz','ok','La baja de la sucursal virtual de la empresa.'],
      ['agua','Cuenta de agua','ok',''],
      ['gas','Cuenta de gas de red','ok','El gas de cilindro no sirve: no trae boleta con domicilio.'],
      ['net','Cuenta de internet del hogar','ok',''],
      ['cel','Cuenta del celular (plan)','ask','En la lista de Chile figura internet, no el celular. Y solo el plan: con recargas (prepago) no hay boleta.'],
      ['banco','Cartola del banco o estado de cuenta de la tarjeta','ok','El PDF del mes, con su dirección.'],
      ['rsh','Cartola Hogar (Registro Social de Hogares)','ok','Pedida con su ClaveÚnica, así sale su nombre y la dirección.'],
      ['cert','Certificado de residencia','ok','De la junta de vecinos o la unión comunal. Una declaración jurada de notaría no es un certificado: preguntá antes.'],
      ['gob','Carta o documento del gobierno con su dirección','ok','De una entidad pública, a su nombre, con la dirección completa y la fecha.'],
      ['lic','Licencia de conducir (con la dirección)','ok','Solo si está vigente y muestra la dirección completa, la misma del registro. Si no muestra la dirección, no sirve. Y no puede ser el mismo documento que mandó de identidad.'],
      ['alq','Contrato de arriendo','no','En Chile el contrato de arriendo no está en la lista: pedile una cuenta de luz, agua o gas.'],
    ],
    get:[
      {t:'Bajar la cuenta de luz, agua o gas',go:'luz',d:'Gratis, desde la sucursal virtual de la empresa.',steps:['En la página o la app de la empresa (la sucursal virtual), con el número de cliente que está en cualquier boleta.','Descarga la boleta del último mes en PDF.']},
      {t:'Bajar la boleta del celular',go:'cel',d:'Solo si tiene plan. Gratis, desde la app del operador.',steps:['En la app de su operador (Entel, Mi Movistar, Mi Claro, Mi WOM), que busque sus boletas.','La descarga en PDF y te la manda tal cual.']},
      {t:'Bajar la Cartola Hogar',go:'rsh',d:'Gratis con ClaveÚnica, si está en el Registro Social de Hogares.',link:['https://www.registrosocial.gob.cl','registrosocial.gob.cl'],steps:['Entra a registrosocial.gob.cl (o a la Ventanilla Única Social) con su RUN y su ClaveÚnica.','"Obtener cartola" y la descarga en PDF: trae la dirección del hogar.','Si no está en el Registro Social de Hogares, no sirve para hoy: inscribirse tarda.']},
      {t:'Bajar la cartola del banco',go:'banco',d:'Gratis, desde la app del banco.',steps:['En la app o la web del banco, que busque "cartolas".','Descarga la del último mes en PDF. Tiene que tener su nombre y su dirección.']},
      {t:'Pedir el certificado de residencia',go:'cert',d:'No es por internet. Cuesta entre $1.000 y $4.000.',steps:['Lo da la junta de vecinos de su barrio o la unión comunal.','Una declaración jurada de domicilio de notaría no es un certificado: preguntale a tu team leader antes.','Carabineros y ChileAtiende no lo dan.']},
    ],
  },
  Brasil:{
    poi:[
      ['cin','Carteira de Identidade Nacional (CIN)','ok','Las dos caras.'],
      ['rg','RG (Registro Geral)','ok','Sigue valiendo junto al nuevo CIN. Las dos caras.'],
      ['cnh','CNH (licencia de conducir)','ok','Vigente. Las dos caras.'],
      ['pas','Pasaporte brasileño','ok','Vigente. La hoja de la foto.'],
      ['crnm','CRNM (residentes extranjeros)','ok','Vigente. Las dos caras.'],
      ['prof','Carnet de colegio profesional o militar','ask','Lo aprueba Cumplimiento.'],
      ['cpf','Tarjeta del CPF','no','No tiene foto: sola no sirve.'],
    ],
    por:[
      ['luz','Recibo de luz','ok','La dirección tiene que tener el CEP.'],
      ['agua','Recibo de agua','ok',''],
      ['gas','Recibo de gas','ok',''],
      ['net','Recibo de teléfono o internet','ok',''],
      ['banco','Estado de cuenta del banco','ok','Con su dirección.'],
      ['iptu','Recibo del IPTU','ok','El impuesto predial municipal.'],
      ['alq','Contrato de arrendamiento','ok','A su nombre, con la dirección completa y vigente.'],
      ['gob','Carta o documento del gobierno con su dirección','ok',''],
    ],
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.','La dirección tiene que tener el CEP.']}],
  },
  Perú:{
    poi:[
      ['dni','DNI (también el electrónico)','ok','Vigente. Las dos caras.'],
      ['pas','Pasaporte peruano','ok','Vigente. La hoja de la foto.'],
      ['ce','Carné de Extranjería','ok','Vigente. Las dos caras.'],
      ['lic','Licencia de conducir','ok','Vigente. Las dos caras.'],
    ],
    por:[
      ['luz','Recibo de luz','ok',''],
      ['agua','Recibo de agua','ok',''],
      ['gas','Recibo de gas','ok',''],
      ['net','Recibo de internet','ok',''],
      ['banco','Estado de cuenta del banco','ok','Con su dirección.'],
      ['pred','Impuesto predial o autoavalúo','ok',''],
      ['alq','Contrato de arrendamiento','ok','A su nombre, con la dirección completa y vigente.'],
      ['gob','Carta o documento del gobierno con su dirección','ok',''],
      ['dnidom','El DNI (trae la dirección)','no','La dirección del DNI la declara la persona y puede estar vieja: hace falta otro comprobante.'],
    ],
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.']}],
  },
  'Costa Rica':{
    poi:[
      ['ced','Cédula de identidad','ok','Vigente. Las dos caras.'],
      ['dimex','DIMEX (extranjeros residentes)','ok','Vigente. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente (costarricense o extranjero). La hoja de la foto.'],
      ['lic','Licencia de conducir','ok','Vigente. Las dos caras.'],
    ],
    por:[
      ['luz','Recibo de luz (ICE, CNFL u otra)','ok','En Costa Rica las direcciones no suelen tener número ("100 m al norte de…"): así está bien.'],
      ['agua','Recibo de agua (AyA o municipal)','ok',''],
      ['banco','Estado de cuenta del banco','ok','Con su dirección.'],
      ['inm','Impuesto de bienes inmuebles','ok',''],
      ['alq','Contrato de arrendamiento','ok','A su nombre, con la dirección completa y vigente.'],
      ['gob','Carta o documento del gobierno con su dirección','ok',''],
    ],
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.','Las direcciones sin número están bien.']}],
  },
  Guatemala:{
    poi:[
      ['dpi','DPI (RENAP)','ok','Vigente. Las dos caras.'],
      ['dpie','DPI para extranjeros domiciliados','ok','Vigente. Las dos caras.'],
      ['pas','Pasaporte','ok','Vigente (guatemalteco o extranjero). La hoja de la foto.'],
      ['lic','Licencia de conducir','ok','Vigente. Las dos caras.'],
      ['vec','Cédula de vecindad','no','Se invalidó en 2013: no sirve.'],
    ],
    por:[
      ['luz','Recibo de luz (EEGSA o Energuate)','ok',''],
      ['agua','Recibo de agua (EMPAGUA o municipal)','ok',''],
      ['banco','Estado de cuenta del banco','ok','Con su dirección.'],
      ['iusi','Boleta del IUSI','ok',''],
      ['cvec','Constancia de vecindad de la municipalidad','ok',''],
      ['alq','Contrato de arrendamiento','ok','A su nombre, con la dirección completa y vigente.'],
      ['dpidom','El DPI','no','Solo dice el municipio, no la dirección completa.'],
    ],
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.']}],
  },
  Otro:{
    poi:[['pas','Pasaporte','ok','Vigente. La hoja de la foto.'],['dni','Documento de identidad del país','ok','Vigente. Las dos caras.'],['lic','Licencia de conducir','ask','Pedile mejor el documento o el pasaporte.']],
    por:[['srv','Recibo de luz, agua o gas','ok',''],['banco','Extracto del banco','ok','El PDF del mes, con su dirección.'],['gob','Un documento del gobierno con su dirección','ask',''],['cel','Factura del celular (plan)','ok','Solo el plan con factura mensual.']],
    get:[{t:'Bajar un recibo o el extracto',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz, agua o gas se baja de la página de la empresa con el número de cuenta de un recibo viejo.','El extracto, de la app o la web del banco.','Para lo demás, preguntale a tu team leader.']}],
  },
};
const LG_PAISES=[['Colombia','Colombia'],['México','México'],['Chile','Chile'],['Brasil','Brasil'],['Perú','Perú'],['Costa Rica','Costa Rica'],['Guatemala','Guatemala'],['Otro','Otro país']];
const LG_V={ok:'Sirve',ask:'Preguntá antes',no:'No sirve'};
function lgChecks(){
  if(lgQue==='poi')return [['vig','Está vigente: mirá la fecha de vencimiento'],['caras','Todas las caras: las dos de la cédula (el pasaporte: la hoja de la foto)'],['entero','Se ve entero: las 4 esquinas, sin dedos ni reflejos'],['nitido','Nítido: se leen todas las letras y el número del documento'],['foto','Se ve bien la foto de la persona'],['nombre','El nombre y la fecha de nacimiento son los del registro'],['orig','Es una foto del documento, no una captura de pantalla ni una imagen editada']];
  return [['suyo','Está a nombre del cliente'],['dir','Tiene la dirección completa, la misma del registro (no un apartado postal)'],['fecha',`Se ve la fecha y es del ${lgFecha(lgDesde())} o después (últimos ${LG_MESES} meses)`],['entero','Se ve entero y nítido: quién lo emite, la fecha, el nombre y la dirección'],['orig','Es el PDF original o una foto del papel, no una captura de pantalla'],['otro','No es el mismo documento que mandó de identidad']];
}
// el dibujito de cada documento y de cada forma de bajarlo (por palabras: sirve también para lo que se edite o se agregue)
function lgIcon(k,l){const s=' '+norm(k+' '+l)+' ';
  return /celular|movil| cel /.test(s)?'phone':/internet| net |wifi|cable/.test(s)?'wifi':/ luz|energia|electric/.test(s)?'bolt':/agua|acueducto/.test(s)?'drop':/ gas /.test(s)?'flame'
    :/licencia| lic | cnh /.test(s)?'car':/pasaporte| pas /.test(s)?'passport':/arriend|alquil|arrend| alq /.test(s)?'key':/predial|iptu|iusi|inmueble| pred | inm /.test(s)?'home'
    :/banco|extracto|cartola|estado de cuenta| conta /.test(s)?'bank2':/gobierno| gob |certificado| cert | rut |constancia| csf | rsh |registro social/.test(s)?'gov':'legal'}
const lgWayIc=t=>{const s=norm(t);return /whats|sms|mensaje de texto/.test(s)?'chat':/telegram/.test(s)?'send':/correo|mail/.test(s)?'mail':/telefono|llama/.test(s)?'tel':/^si no/.test(s)?'quest':/\bapp\b|aplicacion/.test(s)?'phone':/oficina|notar|junta|en persona/.test(s)?'home':'globe'};
const lgOps=(items,on,attr,cls='')=>`<div class="lg-ops${cls}">${items.map(([k,l,sub,ic])=>`<button type="button" class="lg-op${on(k)?' on':''}" ${attr}="${esc(k)}"><b>${ic||''}${esc(l)}</b>${sub?`<small>${esc(sub)}</small>`:''}</button>`).join('')}</div>`;
// ---- Editar (el dueño, 1/12/2026: "necesito tener la capacidad de modificar la información para no pedirte todo cambio") ----
// Lo editado de cada país va en legal_info (legal_set); sin fila, lo que trae el código (LG + LG_EMP). Editan admin y team leader, como Banking,
// y es de todas las mesas. lgEdit = el modo editar (botón Editar / Listo arriba del paso a paso).
let lgDb={},lgDbAt=0,lgEdit=false,lgDbOk=false; // lgDbOk: la tabla legal_info existe (sin la migración, no se ofrece editar)
const lgEd=()=>lgDbOk&&bkEd();
const lgBase=p=>LG[p]?{poi:LG[p].poi,por:LG[p].por,get:LG[p].get||[],emp:(typeof LG_EMP!=='undefined'&&LG_EMP[p])||{}}:null;
const lgData=p=>p?(lgDb[p]||lgBase(p)):null;
function lgPaises(){const l=LG_PAISES.filter(x=>x[0]!=='Otro');for(const p of Object.keys(lgDb))if(!LG[p])l.push([p,p]);return [...l,['Otro','Otro país']]}
async function lgLoad(force){
  if(!sb||(!force&&Date.now()-lgDbAt<5*60e3))return;lgDbAt=Date.now();
  const rows=await QN(sb.from('legal_info').select('pais,data'));if(!rows){if(lgDbOk){lgDbOk=false;if(cur==='legal')V.legal.render({})}return}
  const was=lgDbOk;lgDbOk=true;
  const n={};for(const r of rows)if(r.data&&typeof r.data==='object')n[r.pais]=r.data;
  const ch=!was||JSON.stringify(n)!==JSON.stringify(lgDb);lgDb=n;if(ch&&cur==='legal')V.legal.render({});
}
async function lgSave(p,d){
  try{await Q(sb.rpc('legal_set',{p,d}))}catch(e){toast('No se pudo guardar: '+esc(e.message||String(e)),'err');return false}
  if(d)lgDb[p]=d;else delete lgDb[p];lgDbAt=Date.now();V.legal.render({});return true;
}
const lgClone=p=>{const d=JSON.parse(JSON.stringify(lgData(p)||{}));d.poi=d.poi||[];d.por=d.por||[];d.get=d.get||[];d.emp=d.emp&&typeof d.emp==='object'?d.emp:{};return d};
async function lgMut(fn,msg){const d=lgClone(lgPais);if(fn(d)===false)return false;const ok=await lgSave(lgPais,d);if(ok&&msg)toast(msg,'ok');return ok}
function lgList(d,t){ // la lista que toca cada botón: doc (identidad o domicilio), get (cómo conseguirlo), emp (empresas del documento), way (formas de la empresa)
  if(t==='doc')return d[lgQue];if(t==='get')return d.get;
  const E=d.emp[lgDoc]||(d.emp[lgDoc]=[]);if(t==='emp')return E;const e=E.find(x=>x.n===lgEmp);return e?e.w:null;
}
const lgIb=(a,t,i,txt,lab,off)=>`<button type="button" class="lg-eb" data-lga="${a}" data-t="${t}" data-i="${i}" title="${lab}" aria-label="${lab}"${off?' disabled':''}>${txt}</button>`;
const lgTools=(t,i,n)=>`<span class="lg-et">${lgIb('up',t,i,'▲','subir',!i)}${lgIb('down',t,i,'▼','bajar',i>=n-1)}${lgIb('edit',t,i,'✎','editar')}${lgIb('del',t,i,'✕','borrar')}</span>`;
const lgAdd=(t,l)=>`<button type="button" class="btn sm lg-add" data-lga="add" data-t="${t}"><svg class="ic" aria-hidden="true"><use href="#i-plus"/></svg> ${l}</button>`;
const lgUrl=l=>typeof l==='string'&&/^https:\/\/\S+$/.test(l);
const lgSteps=t=>t.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,20).map(x=>x.slice(0,400));
const LG_WA_SAFE='Que sea la cuenta oficial (con la insignia de verificada). Nunca pagues por links que te lleguen por WhatsApp.';
async function lgAct(a,t,i){
  if(!lgEd())return;
  if(a==='mode'){lgEdit=!lgEdit;if(lgEdit)lgLoad(true);V.legal.render({});return}
  if(a==='pais')return lgPaisModal();
  if(a==='orig'){if(!await confirmar('Volver a lo original',`¿Borrar lo que se cambió en <b>${esc(lgPais)}</b> y volver a lo que trae Vitalis?`,'volver',true))return;
    if(await lgSave(lgPais,null)){lgDoc='';lgEmp='';toast('Volvió a lo original.','ok')}return}
  if(a==='delpais'){if(!await confirmar('Borrar país',`¿Borrar <b>${esc(lgPais)}</b> con todo lo que tiene?`,'borrar',true))return;
    if(await lgSave(lgPais,null)){lgPais='';lgQue='';lgDoc='';lgEmp='';V.legal.render({});toast('País borrado.','ok')}return}
  if(a==='add'||a==='edit'){const j=a==='add'?null:i;return t==='doc'?lgDocModal(j):t==='emp'?lgEmpModal(j):t==='way'?lgWayModal(j):lgGetModal(j)}
  if(a==='up'||a==='down'){const j=a==='up'?i-1:i+1;return lgMut(D=>{const L=lgList(D,t);if(!L||j<0||j>=L.length)return false;[L[i],L[j]]=[L[j],L[i]]})}
  if(a==='del'){
    const L=lgList(lgClone(lgPais),t),x=L&&L[i];if(!x)return;const nm=t==='doc'?x[1]:t==='emp'?x.n:x.t;
    if(!await confirmar('Borrar',`¿Borrar <b>${esc(nm)}</b>?${t==='doc'?' También sus empresas.':t==='emp'?' Con sus formas de bajarlo.':''}`,'borrar',true))return;
    await lgMut(D=>{const L2=lgList(D,t);if(!L2||!L2[i])return false;L2.splice(i,1);
      if(t==='doc'){delete D.emp[x[0]];if(lgDoc===x[0]){lgDoc='';lgEmp=''}}if(t==='emp'&&lgEmp===x.n)lgEmp=''},'Borrado.');
  }
}
function lgPaisModal(){
  modal({title:'Nuevo país',body:`<label class="fld"><span>País</span><input id="lgfN" maxlength="40" placeholder="Ej.: Ecuador"></label><p class="note">Arranca vacío: después le sumás qué documentos sirven.</p><div class="ebox" id="lgfE"></div>`,
    actions:[{l:'Cancelar'},{l:'Agregar',cls:'pri',fn:async api=>{
      const nm=api.q('#lgfN').value.trim();if(!nm){api.q('#lgfE').textContent='Poné el país.';return false}
      if(lgPaises().some(x=>x[0].toLowerCase()===nm.toLowerCase()||x[1].toLowerCase()===nm.toLowerCase())){api.q('#lgfE').textContent='Ese país ya está.';return false}
      if(!await lgSave(nm,{poi:[],por:[],get:[],emp:{}}))return false;
      lgPais=nm;lgQue='';lgDoc='';lgEmp='';V.legal.render({});toast(`<b>${esc(nm)}</b> agregado.`,'ok');
    }}]});
}
function lgDocModal(i){
  const L=lgData(lgPais)[lgQue]||[],x=i==null?null:L[i];
  modal({title:x?'Editar documento':`Nuevo documento de ${lgQue==='poi'?'identidad':'domicilio'}`,body:`<label class="fld"><span>Nombre</span><input id="lgfN" maxlength="80" value="${esc(x?x[1]:'')}" placeholder="${lgQue==='poi'?'Ej.: Cédula de ciudadanía':'Ej.: Recibo de luz'}"></label>
    <div class="fld"><span>¿Sirve?</span>${segPick('v',[['ok','Sirve'],['ask','Preguntá antes'],['no','No sirve']],x?x[2]:'ok')}</div>
    <label class="fld"><span>Nota <small class="dim">(opcional: qué mirar, o por qué no sirve)</small></span><textarea id="lgfD" rows="3" maxlength="600">${esc(x?x[3]||'':'')}</textarea></label><div class="ebox" id="lgfE"></div>`,
    onOpen:api=>pickWire(api),
    actions:[{l:'Cancelar'},{l:x?'Guardar':'Agregar',cls:'pri',fn:async api=>{
      const nm=api.q('#lgfN').value.trim(),v=pickVal(api,'v')||'ok',no=api.q('#lgfD').value.trim();
      if(!nm){api.q('#lgfE').textContent='Poné el nombre.';return false}
      const k=x?x[0]:'d'+Date.now().toString(36);
      if(!await lgMut(D=>{const L2=D[lgQue];if(x){const j=L2.findIndex(y=>y[0]===k);if(j<0)return false;L2[j]=[k,nm,v,no]}else L2.push([k,nm,v,no])},x?'Guardado.':'Documento agregado.'))return false;
      if(!x){lgDoc=k;lgEmp='';V.legal.render({})}
    }}]});
}
function lgEmpModal(i){
  const L=lgList(lgClone(lgPais),'emp'),x=i==null?null:L[i];
  modal({title:x?'Editar empresa':'Nueva empresa',body:`<label class="fld"><span>Nombre</span><input id="lgfN" maxlength="80" value="${esc(x?x.n:'')}" placeholder="Ej.: Enel (Bogotá)"></label>
    <label class="fld"><span>Nota <small class="dim">(opcional: lo que conviene saber de esta empresa)</small></span><textarea id="lgfD" rows="2" maxlength="600">${esc(x&&x.d||'')}</textarea></label><div class="ebox" id="lgfE"></div>`,
    actions:[{l:'Cancelar'},{l:x?'Guardar':'Agregar',cls:'pri',fn:async api=>{
      const nm=api.q('#lgfN').value.trim(),no=api.q('#lgfD').value.trim();
      if(!nm){api.q('#lgfE').textContent='Poné el nombre.';return false}
      if(L.some((y,j)=>j!==i&&y.n.toLowerCase()===nm.toLowerCase())){api.q('#lgfE').textContent='Esa empresa ya está.';return false}
      if(!await lgMut(D=>{const L2=lgList(D,'emp');if(x){const e=L2[i];if(!e)return false;e.n=nm;if(no)e.d=no;else delete e.d}else L2.push({n:nm,...(no?{d:no}:{}),w:[]})},x?'Guardado.':'Empresa agregada.'))return false;
      lgEmp=nm;V.legal.render({});
      if(!x)setTimeout(()=>lgWayModal(null),250); // una empresa nueva abre enseguida su primera forma
    }}]});
}
function lgStepsField(x){return `<label class="fld"><span>Pasos <small class="dim">(uno por renglón, en "tú": como se los decís al cliente)</small></span><textarea id="lgfS" rows="6" maxlength="6000" placeholder="Entra a…&#10;Busca…&#10;Descarga…">${esc(x?(x.s||x.steps||[]).join('\n'):'')}</textarea></label>`}
function lgWayModal(i){
  const W=lgList(lgClone(lgPais),'way')||[],x=i==null?null:W[i];
  modal({title:x?'Editar forma':`Nueva forma · ${esc(lgEmp)}`,body:`<label class="fld"><span>Cómo</span><input id="lgfT" maxlength="80" value="${esc(x?x.t:'')}" placeholder="Ej.: Por WhatsApp · En la app Mi Claro"></label>
    ${lgStepsField(x)}
    <label class="fld"><span>Link oficial <small class="dim">(opcional)</small></span><input id="lgfL" maxlength="300" value="${esc(x&&x.l||'')}" placeholder="https://"></label>
    <p class="note">Si es por WhatsApp, al final se suma solo: "${esc(LG_WA_SAFE)}"</p><div class="ebox" id="lgfE"></div>`,
    actions:[{l:'Cancelar'},{l:x?'Guardar':'Agregar',cls:'pri',fn:async api=>{
      const t=api.q('#lgfT').value.trim(),st=lgSteps(api.q('#lgfS').value),l=api.q('#lgfL').value.trim();
      if(!t){api.q('#lgfE').textContent='Poné cómo (ej.: por WhatsApp).';return false}
      if(!st.length){api.q('#lgfE').textContent='Poné al menos un paso.';return false}
      if(l&&!lgUrl(l)){api.q('#lgfE').textContent='El link tiene que empezar con https://';return false}
      if(/whats ?app/i.test(t)&&!st.some(y=>/cuenta oficial/i.test(y)))st.push(LG_WA_SAFE);
      const w={t,...(l?{l}:{}),s:st};
      return await lgMut(D=>{const W2=lgList(D,'way');if(!W2)return false;if(x){if(!W2[i])return false;W2[i]=w}else W2.push(w)},x?'Guardado.':'Forma agregada.')?undefined:false;
    }}]});
}
function lgGetModal(i){
  const G=lgData(lgPais).get||[],x=i==null?null:G[i],por=(lgData(lgPais).por||[]).filter(d=>d[2]!=='no');
  modal({title:x?'Editar cómo conseguirlo':'Nueva forma de conseguirlo',body:`<label class="fld"><span>Título</span><input id="lgfT" maxlength="80" value="${esc(x?x.t:'')}" placeholder="Ej.: Bajar el recibo de luz"></label>
    <label class="fld"><span>En una línea <small class="dim">(opcional)</small></span><input id="lgfD" maxlength="160" value="${esc(x&&x.d||'')}" placeholder="Ej.: Gratis, en 5 minutos"></label>
    ${lgStepsField(x)}
    <label class="fld"><span>"Ver los pasos por empresa" lleva a <small class="dim">(opcional)</small></span><select id="lgfG"><option value="">Nada</option>${por.map(d=>`<option value="${esc(d[0])}"${x&&x.go===d[0]?' selected':''}>${esc(d[1])}</option>`).join('')}</select></label>
    <label class="fld"><span>Link oficial <small class="dim">(opcional)</small></span><input id="lgfL" maxlength="300" value="${esc(x&&x.link?x.link[0]:'')}" placeholder="https://"></label>
    <label class="fld"><span>Texto del link</span><input id="lgfLT" maxlength="60" value="${esc(x&&x.link?x.link[1]:'')}" placeholder="Ej.: Ir a cfe.mx"></label><div class="ebox" id="lgfE"></div>`,
    actions:[{l:'Cancelar'},{l:x?'Guardar':'Agregar',cls:'pri',fn:async api=>{
      const t=api.q('#lgfT').value.trim(),dd=api.q('#lgfD').value.trim(),st=lgSteps(api.q('#lgfS').value),go=api.q('#lgfG').value,l=api.q('#lgfL').value.trim(),lt=api.q('#lgfLT').value.trim();
      if(!t){api.q('#lgfE').textContent='Poné el título.';return false}
      if(!st.length){api.q('#lgfE').textContent='Poné al menos un paso.';return false}
      if(l&&!lgUrl(l)){api.q('#lgfE').textContent='El link tiene que empezar con https://';return false}
      const g={t,d:dd,steps:st,...(go?{go}:{}),...(l?{link:[l,lt||l.replace(/^https:\/\/(www\.)?/,'').replace(/\/.*$/,'')]}:{})};
      return await lgMut(D=>{if(x){if(!D.get[i])return false;D.get[i]=g}else D.get.push(g)},x?'Guardado.':'Agregado.')?undefined:false;
    }}]});
}
function lgGetHTML(P){
  const G=P.get||[];
  return `<div class="lg-get"><span class="bk-sn">4. Cómo lo consigue, del más fácil al más difícil</span>${G.map((g,i)=>`<details class="lg-way" data-k="lgw${i}"${i?'':' open'}><summary><span class="lg-n">${i+1}</span><b>${esc(g.t)}</b>${g.d?`<small>${esc(g.d)}</small>`:''}</summary>
    <ol class="bk-steps">${(g.steps||[]).map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
    <div class="lg-acts">${g.go&&lgEmpOf(lgPais,g.go)?`<button type="button" class="btn pri sm" data-lgd="${esc(g.go)}" data-lggo="1">Ver los pasos por empresa</button>`:''}${g.link&&lgUrl(g.link[0])?`<a class="btn sm" href="${esc(g.link[0])}" target="_blank" rel="noopener">${esc(g.link[1]||g.link[0])}</a>`:''}${lgEdit?lgTools('get',i,G.length):''}</div></details>`).join('')}
    ${lgEdit?lgAdd('get','Forma de conseguirlo'):G.length?'':'<p class="p-sub">Preguntale a tu team leader.</p>'}</div>`;
}
// la empresa: el agente elige de quién es el comprobante y ve los pasos para bajarlo (LG_EMP en legal_emp.js, o lo editado)
const lgEmpOf=(pais,doc)=>{const D=lgData(pais),L=D&&D.emp&&D.emp[doc];return L&&L.length?L:null};
function lgEmpHTML(list,doc,n){
  const e=list.find(x=>x.n===lgEmp);
  const pick=lgEdit?`<div class="lg-edl">${list.map((x,i)=>`<div class="lg-er${x.n===lgEmp?' on':''}"><button type="button" class="lg-ern" data-lge="${esc(x.n)}"><b>${esc(x.n)}</b><small>${x.w.length} ${x.w.length===1?'forma':'formas'}</small></button>${lgTools('emp',i,list.length)}</div>`).join('')}${lgAdd('emp','Empresa')}</div>`
    :lgOps(list.map(x=>[x.n,x.n]),k=>k===lgEmp,'data-lge',' emp');
  return `<div class="lg-emp" id="lgEmpH"><span class="bk-sn">${n}. ¿No lo tiene a mano? Elegí la empresa</span>${pick}
    ${e?`${e.d?`<p class="lg-ed">${esc(e.d)}</p>`:''}${e.w.map((w,i)=>`<details class="lg-way" data-k="lgw-${esc(e.n)}-${i}"${i?'':' open'}><summary><span class="lg-n">${i+1}</span><b>${ico(lgWayIc(w.t),'lg-wi')}${esc(w.t)}</b></summary>
      <ol class="bk-steps">${(w.s||[]).map(x=>`<li>${esc(x)}</li>`).join('')}</ol>
      ${lgUrl(w.l)||lgEdit?`<div class="lg-acts">${lgUrl(w.l)?`<a class="btn sm" href="${esc(w.l)}" target="_blank" rel="noopener">${esc(w.l.replace(/^https?:\/\/(www\.)?/,'').replace(/\/.*$/,''))}</a>`:''}${lgEdit?lgTools('way',i,e.w.length):''}</div>`:''}</details>`).join('')}${lgEdit?lgAdd('way','Forma de bajarlo'):''}`:''}</div>`;
}
V.legal={
  build(){
    $('#lgBody').addEventListener('click',async e=>{
      const a=e.target.closest('[data-lga]');if(a){if(!a.disabled)lgAct(a.dataset.lga,a.dataset.t,a.dataset.i==null?null:+a.dataset.i);return}
      const p=e.target.closest('[data-lgp]');if(p){lgPais=p.dataset.lgp;lgQue='';lgDoc='';lgEmp='';lgChk=new Set();this.render({});return}
      const q=e.target.closest('[data-lgq]');if(q){lgQue=q.dataset.lgq;lgDoc='';lgEmp='';lgChk=new Set();this.render({});return}
      const d=e.target.closest('[data-lgd]');if(d){lgDoc=d.dataset.lgd;lgEmp='';lgChk=new Set();this.render({});if(d.dataset.lggo)$('#lgEmpH')?.scrollIntoView({block:'start',behavior:'smooth'});return}
      const em=e.target.closest('[data-lge]');if(em){lgEmp=em.dataset.lge===lgEmp&&!lgEdit?'':em.dataset.lge;this.render({});return}
      if(e.target.closest('[data-lgreset]')){lgPais='';lgQue='';lgDoc='';lgEmp='';lgChk=new Set();this.render({});return}
    });
    lgNacBuild();
    $('#lgBody').addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.lgc;if(!k)return;if(e.target.checked)lgChk.add(k);else lgChk.delete(k);lgDone()});
  },
  render(){
    lgLoad();
    if(lgEdit&&!lgEd())lgEdit=false;
    const body=$('#lgBody'),P=lgData(lgPais),opened=openKeys(body);
    const list=P&&lgQue?(P[lgQue]||[]):[],doc=list.find(x=>x[0]===lgDoc),none=lgQue==='por'&&lgDoc==='none';
    let paso3='',paso4='';
    if(P&&lgQue){
      const q3=`3. ¿Qué documento ${lgQue==='poi'?'tiene':'tiene para el domicilio'}?`;
      paso3=lgEdit
        ?`<div class="bk-step lg-step"><span class="bk-sn">${q3}</span><div class="lg-edl">${list.map((x,i)=>`<div class="lg-er${x[0]===lgDoc?' on':''}"><button type="button" class="lg-ern" data-lgd="${esc(x[0])}"><b>${ico(lgIcon(x[0],x[1]))}${esc(x[1])}</b><span class="lg-vb ${esc(x[2])}">${LG_V[x[2]]||''}</span></button>${lgTools('doc',i,list.length)}</div>`).join('')}
          ${lgQue==='por'?`<div class="lg-er${none?' on':''}"><button type="button" class="lg-ern" data-lgd="none"><b>No tiene ninguno</b><small>cómo conseguirlo</small></button></div>`:''}${lgAdd('doc','Documento')}</div></div>`
        :`<div class="bk-step lg-step"><span class="bk-sn">${q3}</span>${lgOps([...list.map(x=>[x[0],x[1],'',ico(lgIcon(x[0],x[1]))]),...(lgQue==='por'?[['none','No tiene ninguno','te digo cómo conseguirlo',ico('quest')]]:[])],k=>k===lgDoc,'data-lgd')}</div>`;
      if(none)paso4=lgGetHTML(P);
      else if(doc){
        const v=LG_V[doc[2]]?doc[2]:'ask',cks=lgChecks();
        const emp=v==='no'?null:(lgEmpOf(lgPais,lgDoc)||(lgEdit&&lgQue==='por'?[]:null));let n=4;
        paso4=`<div class="lg-v ${v}"><b>${ico(v==='ok'?'check':v==='ask'?'quest':'xx','lg-vi')}${LG_V[v]}</b>${doc[3]?`<span>${esc(doc[3])}</span>`:''}${v==='ask'?'<span>Preguntale a tu team leader antes de mandarlo.</span>':''}</div>`
          +(emp?lgEmpHTML(emp,doc,n++):'')
          +(v==='no'?'':`<div class="lg-chk"><span class="bk-sn">${n++}. Revisá antes de mandarlo</span>${cks.map(([k,l])=>`<label><input type="checkbox" data-lgc="${k}"${lgChk.has(k)?' checked':''}><span>${esc(l)}${k==='suyo'?'<small>Si está solo a nombre de otra persona (un familiar, el dueño de la casa), no sirve: pedile uno a su nombre.</small>':''}</span></label>`).join('')}
            <p class="lg-mm">¿Algún dato no coincide con el registro (nombre, dirección, fecha de nacimiento)? No lo mandes: avisale a tu team leader.</p><div class="lg-done" id="lgDone"></div></div>`);
      }
    }
    const edBtn=lgEd()?`<button type="button" class="btn sm${lgEdit?' pri':''}" data-lga="mode" id="lgEdBtn">${lgEdit?'Listo':'Editar'}</button>`:'';
    const paisEd=lgEdit?`<div class="lg-pe">${lgAdd('pais','País').replace('data-lga="add" data-t="pais"','data-lga="pais"')}${lgPais&&LG[lgPais]&&lgDb[lgPais]?'<button type="button" class="btn sm" data-lga="orig">Volver a lo original</button>':''}${lgPais&&!LG[lgPais]&&lgDb[lgPais]?'<button type="button" class="btn sm danger" data-lga="delpais">Borrar país</button>':''}</div>`:'';
    body.innerHTML=`<section class="card bk-paso lg-paso${lgEdit?' lg-editing':''}"><div class="card-h"><h3>${lgEdit?'Editando':'Paso a paso'}</h3><span class="grow"></span>${lgPais&&!lgEdit?allaHora(lgPais):''}${edBtn}${lgPais&&!lgEdit?'<button type="button" class="btn sm" data-lgreset>Empezar de nuevo</button>':''}</div>
      ${lgEdit?'<p class="lg-edh">Tocá ✎ para cambiar, ✕ para borrar y ▲▼ para ordenar. Se guarda solo, y lo ven todas las mesas.</p>':''}
      <div class="bk-step lg-step"><span class="bk-sn">1. País del cliente</span>${lgOps(lgPaises().map(([k,l])=>[k,l,'',bandera(k)]),k=>k===lgPais,'data-lgp')}${paisEd}</div>
      ${P?`<div class="bk-step lg-step"><span class="bk-sn">2. ¿Qué estás revisando?</span>${lgOps([['poi','Identidad (POI)','prueba quién es: cédula, pasaporte',ico('legal')],['por','Domicilio (POR)','prueba dónde vive: un recibo, el banco',ico('home')]],k=>k===lgQue,'data-lgq',' two')}</div>`:'<p class="p-sub bk-hint">Elegí el país del cliente y te digo qué documentos sirven.</p>'}
      ${paso3}${paso4}
      ${P&&lgQue&&!doc&&!none&&!lgEdit?`<p class="p-sub bk-hint">${lgQue==='por'?`El comprobante tiene que ser de los últimos ${LG_MESES} meses, a nombre del cliente, con la dirección completa y la fecha a la vista.`:'Tiene que estar vigente, entero y nítido, con la foto y todas las caras.'}</p>`:''}
    </section>`;
    reopen(body,opened);lgDone();lgNacDraw();
  },
};
function lgDone(){const el=$('#lgDone');if(!el)return;const n=lgChecks().length,ok=lgChk.size,doc=(lgData(lgPais)?.[lgQue]||[]).find(x=>x[0]===lgDoc),ask=doc&&doc[2]==='ask';
  el.className='lg-done'+(ok>=n?(ask?' ask':' ok'):'');
  el.textContent=ok>=n?(ask?'Todo en orden, pero este documento preguntalo antes de mandarlo.':'✓ Listo: sirve.'):`Te ${n-ok===1?'falta revisar 1 cosa':'faltan revisar '+(n-ok)+' cosas'}.`}

// ---------- nacionalidad restringida (el dueño, 9/12/2026: mandó el procedimiento interno "Clientes con nacionalidad de países restringidos" y pidió sumarlo) ----------
// Dos niveles: bloqueo total (no se opera) y restricción de fondos (opera solo con declaración de impuestos; no recibe plata desde países de la lista).
// Va en su tarjeta, debajo del paso a paso: el agente toca (o busca) la nacionalidad y le dice qué hacer. Lo que no está en la lista no tiene restricción.
const LG_NAC_NO=['Estados Unidos','Canadá','Uruguay','Irán','Irak','Corea del Norte'];
const LG_NAC_FON=['Bolivia','Cuba','Nicaragua','Haití','Jamaica','Unión Europea (cualquier país)','China','Rusia','Israel','Emiratos Árabes Unidos','Afganistán','Argelia','Bangladés','Bielorrusia','Burundi','Burkina Faso','Camboya','República Centroafricana','Congo (Brazzaville)','República Democrática del Congo','Gabón','Región de Jersón','Libia','Lesoto','Malí','Myanmar (Birmania)','Somalia','Sudán del Sur','Sudán','Siria','Ucrania (Crimea, Donetsk, Lugansk, Zaporiyia)','Islas Vírgenes (EE. UU.)','Yemen','Zimbabue'];
const LG_NAC_TOP=['Uruguay','Estados Unidos','Canadá','Bolivia','Cuba','Nicaragua','Haití','Jamaica']; // las que le tocan a la mesa, a la vista sin buscar
const LG_NAC_ALIAS={'Estados Unidos':'usa eeuu ee uu united states norteamericano','Unión Europea (cualquier país)':'europa españa italia francia alemania portugal europeo','Emiratos Árabes Unidos':'dubai eau','Myanmar (Birmania)':'burma','Corea del Norte':'north korea','Bielorrusia':'belarus','Irak':'iraq'};
let lgNac='',lgNacQ='';
const lgNacKind=p=>LG_NAC_NO.includes(p)?'no':LG_NAC_FON.includes(p)?'ask':'ok';
function lgNacList(){const q=norm(lgNacQ).trim();if(!q)return LG_NAC_TOP;return [...LG_NAC_NO,...LG_NAC_FON].filter(p=>norm(p+' '+(LG_NAC_ALIAS[p]||'')).includes(q))}
function lgNacOps(){const l=lgNacList(),q=lgNacQ.trim();
  return lgOps([...l.map(p=>[p,p,'',bandera(p)]),['libre',q&&!l.length?'no está en la lista':'otra nacionalidad',q&&!l.length?'':'si no la encontrás buscándola',ico('check')]],k=>k===lgNac,'data-lgn')}
function lgNacRes(){if(!lgNac)return '';const k=lgNac==='libre'?'ok':lgNacKind(lgNac);
  if(k==='no')return `<div class="lg-v no"><b>${ico('xx','lg-vi')}No se opera</b><span>Bloqueo total: con nacionalidad de <span class="keep">${esc(lgNac)}</span> no se habilita ninguna operación.</span><span>Avisale a tu team leader.</span></div>`;
  if(k==='ask')return `<div class="lg-v ask"><b>${ico('quest','lg-vi')}Solo con declaración de impuestos</b><span>Pedile un documento de declaración de impuestos (el impuesto anual de renta o similar) del país donde vive.</span><span>No puede recibir plata desde ningún país de la lista.</span></div>
    <div class="lg-chk lg-nacl"><span class="bk-sn">Qué pedirle</span><ul><li>Documento de identidad vigente</li><li>Comprobante de residencia fiscal o de pago de impuestos en el país donde vive</li><li>Comprobante de domicilio</li></ul>
    <p class="lg-mm">Foto del original o PDF: capturas de pantalla no. La licencia de conducir como domicilio, solo si no tiene ninguna cuenta a su nombre.</p></div>`;
  return `<div class="lg-v ok"><b>${ico('check','lg-vi')}Sin restricción por nacionalidad</b><span>No está en la lista. Igual tiene que pagar impuestos en el país donde vive y no recibir plata desde un país de la lista.</span></div>`}
function lgNacDraw(){const el=$('#lgNac');if(!el)return;
  if(!el.firstChild)el.innerHTML=`<section class="card bk-paso lg-paso"><div class="card-h"><h3>Nacionalidad restringida</h3></div>
    <p class="p-sub bk-hint">¿De qué nacionalidad es el cliente? Tocala o buscala. Si tiene dos, mirá las dos.</p>
    <input type="search" id="lgNacQ" class="lg-nacq" placeholder="buscar nacionalidad…" autocomplete="off" maxlength="40">
    <div id="lgNacOps" class="keep"></div><div id="lgNacRes"></div>
    <p class="lg-mm">Doble nacionalidad y no tiene declaración de impuestos: no puede operar.</p></section>`;
  $('#lgNacOps').innerHTML=lgNacOps();$('#lgNacRes').innerHTML=lgNacRes()}
function lgNacBuild(){const el=$('#lgNac');if(!el)return;
  el.addEventListener('click',e=>{const b=e.target.closest('[data-lgn]');if(!b)return;lgNac=b.dataset.lgn===lgNac?'':b.dataset.lgn;lgNacDraw()});
  el.addEventListener('input',e=>{if(e.target.id!=='lgNacQ')return;lgNacQ=e.target.value;lgNac='';lgNacDraw()})}
