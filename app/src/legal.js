/* ============ Legalizar la cuenta: qué POI y POR sirven (el dueño, 1/12/2026) ============
   Un paso a paso como "¿cómo paga el cliente?" de banking: país → identidad o domicilio → qué documento tiene →
   sirve / preguntá antes / no sirve, lo que hay que revisar (con casillas) y el mensaje para el cliente.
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
    ej:'un recibo de luz, agua o gas, o el extracto de tu banco',
    get:[
      {t:'Bajar el recibo de luz, agua o gas',d:'Gratis y en el momento.',go:'luz',steps:['Que entre a la página o la app de la empresa (la de la luz, el agua o el gas).','Con el número de cuenta o de contrato (está en cualquier recibo viejo) busca la factura del último mes.','La descarga en PDF y te la manda tal cual.'],
        msg:'Puedes descargar tu último recibo de luz, agua o gas en la página o la app de la empresa, con el número de cuenta que aparece en cualquier recibo anterior. Mándamelo en PDF tal cual lo descargas.'},
      {t:'Bajar la factura del celular',go:'cel',d:'Solo si tiene plan (pospago). Gratis, desde la app del operador.',steps:['En la app de su operador (Mi Claro, Mi Tigo, Mi Movistar, Mi WOM), que busque la factura.','La descarga en PDF y te la manda tal cual.'],
        msg:'Si tienes un plan de celular (no recargas), puedes descargar tu última factura en la app de tu operador (Mi Claro, Mi Tigo, Mi Movistar o Mi WOM). Mándamela en PDF tal cual la descargas.'},
      {t:'Bajar el extracto del banco',go:'banco',d:'Gratis, desde la app del banco.',steps:['En la app o la web del banco, que busque "extractos".','Descarga el del último mes en PDF. Tiene que tener su nombre y su dirección.'],
        msg:'Puedes descargar el extracto del último mes desde la app o la web de tu banco, en la sección de extractos. Mándamelo en PDF; tiene que tener tu nombre y tu dirección.'},
      {t:'Bajar la copia del RUT',go:'rut',d:'Gratis, si está inscrito en la DIAN.',link:['https://www.dian.gov.co','dian.gov.co'],steps:['Entra a dian.gov.co con su cédula y su contraseña, o en la APP DIAN.','Descarga la copia del RUT. Es gratis: si alguien le cobra, es una estafa.','Revisá que la dirección sea la de hoy. La fecha de generación va abajo a la derecha.'],
        msg:'Si estás inscrito en la DIAN, puedes descargar gratis la copia de tu RUT en dian.gov.co (con tu cédula y tu contraseña) o en la APP DIAN. Revisa que tenga tu dirección actual y mándamelo en PDF.'},
      {t:'Pedir el certificado de residencia',go:'cert',d:'En Bogotá es gratis y por internet.',link:['https://www.gobiernobogota.gov.co','gobiernobogota.gov.co'],steps:['Bogotá: se pide en línea en gobiernobogota.gov.co y llega al correo en 24 horas como máximo.','Medellín: en el portal de la Alcaldía de Medellín, trámite "Certificado de residencia".','Otra ciudad: en la alcaldía. Puede tardar hasta 15 días.'],
        msg:'Puedes pedir un certificado de residencia en tu alcaldía. En Bogotá es gratis y se pide en línea en gobiernobogota.gov.co: llega a tu correo en menos de 24 horas.'},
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
    ej:'tu recibo de luz de la CFE, el de agua o el estado de cuenta de tu banco',
    get:[
      {t:'Bajar el recibo de luz de la CFE',go:'luz',d:'Gratis y sin registrarse.',link:['https://www.cfe.mx','cfe.mx'],steps:['En cfe.mx, "consulta tu recibo" (no hace falta registrarse), o en la app CFE Contigo.','Pone el nombre del titular tal cual está en el recibo, el número de servicio (12 dígitos, arriba en el recibo), lada y teléfono, y un correo.','Descarga el recibo en PDF.','¿No tiene el número de servicio? Está en cualquier recibo viejo; algunos medidores lo tienen en una etiqueta; si no, se lo dan en una oficina de la CFE con su identificación.'],
        msg:'Puedes descargar gratis tu recibo de luz en cfe.mx, en "Consulta tu recibo", sin registrarte: pones el nombre del titular como aparece en el recibo, el número de servicio de 12 dígitos, tu teléfono y tu correo, y lo descargas en PDF. Mándamelo tal cual.'},
      {t:'Bajar la factura del celular',d:'Si tiene plan (no recargas): Telcel, AT&T o Movistar.',go:'cel',steps:['Entra a la app o la web de su compañía (Mi Telcel, Mi AT&T o Mi Movistar) con su número y su contraseña.','En la sección de facturas, descarga la del último mes en PDF.'],
        msg:'Si tienes plan, puedes descargar tu factura del celular en la app o la web de tu compañía (Mi Telcel, Mi AT&T o Mi Movistar): entras con tu número y tu contraseña, vas a facturas y descargas la del último mes en PDF. Mándamela tal cual.'},
      {t:'Bajar la constancia de situación fiscal',go:'csf',d:'Gratis, si tiene RFC.',link:['https://www.sat.gob.mx','sat.gob.mx'],steps:['En sat.gob.mx, "genera tu constancia de situación fiscal", con su RFC y su contraseña o e.firma. También en la app SAT Móvil.','Revisá que el domicilio fiscal sea donde vive.'],
        msg:'Si tienes RFC, puedes descargar gratis tu constancia de situación fiscal en sat.gob.mx o en la app SAT Móvil, con tu RFC y tu contraseña. Revisa que el domicilio sea donde vives y mándamela en PDF.'},
      {t:'Bajar el estado de cuenta del banco',go:'banco',d:'Gratis, desde la app del banco.',steps:['En la app o la banca en línea, que busque "estados de cuenta".','Descarga el del último mes en PDF. Tiene que tener su nombre y su dirección.'],
        msg:'Puedes descargar el estado de cuenta del último mes desde la app o la banca en línea de tu banco. Mándamelo en PDF; tiene que tener tu nombre y tu dirección.'},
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
    ej:'una cuenta de luz, agua o gas, o la cartola de tu banco',
    get:[
      {t:'Bajar la cuenta de luz, agua o gas',go:'luz',d:'Gratis, desde la sucursal virtual de la empresa.',steps:['En la página o la app de la empresa (la sucursal virtual), con el número de cliente que está en cualquier boleta.','Descarga la boleta del último mes en PDF.'],
        msg:'Puedes descargar tu última cuenta de luz, agua o gas en la sucursal virtual de la empresa, con el número de cliente que aparece en cualquier boleta. Mándamela en PDF tal cual la descargas.'},
      {t:'Bajar la boleta del celular',go:'cel',d:'Solo si tiene plan. Gratis, desde la app del operador.',steps:['En la app de su operador (Entel, Mi Movistar, Mi Claro, Mi WOM), que busque sus boletas.','La descarga en PDF y te la manda tal cual.'],
        msg:'Si tienes un plan de celular (no prepago), puedes descargar tu última boleta en la app de tu operador (Entel, Movistar, Claro o WOM). Mándamela en PDF tal cual la descargas.'},
      {t:'Bajar la Cartola Hogar',go:'rsh',d:'Gratis con ClaveÚnica, si está en el Registro Social de Hogares.',link:['https://www.registrosocial.gob.cl','registrosocial.gob.cl'],steps:['Entra a registrosocial.gob.cl (o a la Ventanilla Única Social) con su RUN y su ClaveÚnica.','"Obtener cartola" y la descarga en PDF: trae la dirección del hogar.','Si no está en el Registro Social de Hogares, no sirve para hoy: inscribirse tarda.'],
        msg:'Si estás en el Registro Social de Hogares, puedes descargar gratis tu Cartola Hogar en registrosocial.gob.cl con tu ClaveÚnica, en "Obtener cartola". Mándamela en PDF.'},
      {t:'Bajar la cartola del banco',go:'banco',d:'Gratis, desde la app del banco.',steps:['En la app o la web del banco, que busque "cartolas".','Descarga la del último mes en PDF. Tiene que tener su nombre y su dirección.'],
        msg:'Puedes descargar la cartola del último mes desde la app o la web de tu banco. Mándamela en PDF; tiene que tener tu nombre y tu dirección.'},
      {t:'Pedir el certificado de residencia',go:'cert',d:'No es por internet. Cuesta entre $1.000 y $4.000.',steps:['Lo da la junta de vecinos de su barrio o la unión comunal.','Una declaración jurada de domicilio de notaría no es un certificado: preguntale a tu team leader antes.','Carabineros y ChileAtiende no lo dan.'],
        msg:'Puedes pedir un certificado de residencia en la junta de vecinos de tu barrio. Cuesta poco (entre $1.000 y $4.000) y lo entregan en el momento o en pocos días.'},
    ],
  },
  Brasil:{
    pt:1,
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
    ej:'uma conta de luz, água ou gás, ou o extrato do seu banco',
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.','La dirección tiene que tener el CEP.'],
      msg:'Puedes descargar tu último recibo de luz o agua en la página o la app de la empresa, o el estado de cuenta del último mes desde la app de tu banco. Mándamelo en PDF; tiene que tener tu nombre, tu dirección completa y la fecha.'}],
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
    ej:'un recibo de luz, agua o internet, o el estado de cuenta de tu banco',
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.'],
      msg:'Puedes descargar tu último recibo de luz o agua en la página o la app de la empresa, o el estado de cuenta del último mes desde la app de tu banco. Mándamelo en PDF; tiene que tener tu nombre, tu dirección completa y la fecha.'}],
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
    ej:'un recibo de luz o agua, o el estado de cuenta de tu banco',
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.','Las direcciones sin número están bien.'],
      msg:'Puedes descargar tu último recibo de luz o agua en la página o la app de la empresa, o el estado de cuenta del último mes desde la app de tu banco. Mándamelo en PDF; tiene que tener tu nombre, tu dirección completa y la fecha.'}],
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
    ej:'un recibo de luz o agua, o el estado de cuenta de tu banco',
    get:[{t:'Bajar un recibo o el estado de cuenta',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz o agua se baja de la página o la app de la empresa, con el número de cuenta de un recibo viejo.','El estado de cuenta, de la app o la web del banco.'],
      msg:'Puedes descargar tu último recibo de luz o agua en la página o la app de la empresa, o el estado de cuenta del último mes desde la app de tu banco. Mándamelo en PDF; tiene que tener tu nombre, tu dirección completa y la fecha.'}],
  },
  Otro:{
    poi:[['pas','Pasaporte','ok','Vigente. La hoja de la foto.'],['dni','Documento de identidad del país','ok','Vigente. Las dos caras.'],['lic','Licencia de conducir','ask','Pedile mejor el documento o el pasaporte.']],
    por:[['srv','Recibo de luz, agua o gas','ok',''],['banco','Extracto del banco','ok','El PDF del mes, con su dirección.'],['gob','Un documento del gobierno con su dirección','ask',''],['cel','Factura del celular (plan)','ok','Solo el plan con factura mensual.']],
    ej:'un recibo de luz, agua o gas, o el extracto de tu banco',
    get:[{t:'Bajar un recibo o el extracto',d:'Gratis, desde la página de la empresa o la app del banco.',steps:['El recibo de luz, agua o gas se baja de la página de la empresa con el número de cuenta de un recibo viejo.','El extracto, de la app o la web del banco.','Para lo demás, preguntale a tu team leader.'],
      msg:'Puedes descargar tu último recibo de luz, agua o gas en la página de la empresa, o el extracto del último mes desde la app de tu banco. Mándamelo en PDF; tiene que tener tu nombre y tu dirección.'}],
  },
};
const LG_PAISES=[['Colombia','Colombia'],['México','México'],['Chile','Chile'],['Brasil','Brasil'],['Perú','Perú'],['Costa Rica','Costa Rica'],['Guatemala','Guatemala'],['Otro','Otro país']];
const LG_V={ok:'Sirve',ask:'Preguntá antes',no:'No sirve'};
function lgChecks(){
  if(lgQue==='poi')return [['vig','Está vigente: mirá la fecha de vencimiento'],['caras','Todas las caras: las dos de la cédula (el pasaporte: la hoja de la foto)'],['entero','Se ve entero: las 4 esquinas, sin dedos ni reflejos'],['nitido','Nítido: se leen todas las letras y el número del documento'],['foto','Se ve bien la foto de la persona'],['nombre','El nombre y la fecha de nacimiento son los del registro'],['orig','Es una foto del documento, no una captura de pantalla ni una imagen editada']];
  return [['suyo','Está a nombre del cliente'],['dir','Tiene la dirección completa, la misma del registro (no un apartado postal)'],['fecha',`Se ve la fecha y es del ${lgFecha(lgDesde())} o después (últimos ${LG_MESES} meses)`],['entero','Se ve entero y nítido: quién lo emite, la fecha, el nombre y la dirección'],['orig','Es el PDF original o una foto del papel, no una captura de pantalla'],['otro','No es el mismo documento que mandó de identidad']];
}
// baja solo las palabras que empiezan con mayúscula y siguen en minúscula: las siglas (DNI, DPI, IUSI) quedan
const lgLc=t=>t.replace(/(^|[\s(])([A-ZÁÉÍÓÚÑ])(?=[a-záéíóúñü])/g,(m,a,b)=>a+b.toLowerCase());
function lgMsg(d){
  const P=LG[lgPais];
  if(P.pt)return lgQue==='poi'?`Olá. Para legalizar sua conta preciso de uma foto do seu documento de identidade${d&&d[0]==='pas'?' (a página da foto)':' dos dois lados'}. Que apareça inteiro (os 4 cantos), colorido, sem reflexos, e que dê para ler todos os dados.`
    :`Olá. Para legalizar sua conta preciso de um comprovante de endereço no seu nome, dos últimos ${LG_MESES} meses (de ${lgFecha(lgDesde())} em diante), com seu endereço completo (com CEP), o mesmo do cadastro. Pode ser ${P.ej}. Me mande em PDF ou numa foto onde apareça inteiro.`;
  if(lgQue==='poi'){const pas=d&&d[0]==='pas',nm=!d?'documento de identidad':/^cc/.test(d[0])||d[0]==='ci'?'cédula':lgLc(d[1].replace(/ \(.*\)$/,''));return `Hola. Para legalizar tu cuenta necesito una foto de tu ${nm}${pas?' (la hoja de la foto)':' de los dos lados'}. Que se vea entero (las 4 esquinas), a color, sin reflejos y que se lean todos los datos.`}
  return `Hola. Para legalizar tu cuenta necesito un comprobante de domicilio a tu nombre, de los últimos ${LG_MESES} meses (del ${lgFecha(lgDesde())} en adelante), con tu dirección completa, la misma que registraste. Puede ser ${P.ej}. Mándamelo en PDF o en una foto donde se vea entero.`;
}
const lgOps=(items,on,attr,cls='')=>`<div class="lg-ops${cls}">${items.map(([k,l,sub])=>`<button type="button" class="lg-op${on(k)?' on':''}" ${attr}="${esc(k)}"><b>${esc(l)}</b>${sub?`<small>${esc(sub)}</small>`:''}</button>`).join('')}</div>`;
const lgCopy=(txt,lab='Copiar para el cliente')=>`<button type="button" class="btn sm" data-lgcopy="${esc(txt)}"><svg class="ic" aria-hidden="true"><use href="#i-copy"/></svg> ${lab}</button>`;
function lgGetHTML(P){
  return `<div class="lg-get"><span class="bk-sn">4. Cómo lo consigue, del más fácil al más difícil</span>${P.get.map((g,i)=>`<details class="lg-way" data-k="lgw${i}"${i?'':' open'}><summary><span class="lg-n">${i+1}</span><b>${esc(g.t)}</b><small>${esc(g.d)}</small></summary>
    <ol class="bk-steps">${g.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
    <div class="lg-acts">${g.go&&lgEmpOf(lgPais,g.go)?`<button type="button" class="btn pri sm" data-lgd="${g.go}" data-lggo="1">Ver los pasos por empresa</button>`:''}${g.link?`<a class="btn sm" href="${esc(g.link[0])}" target="_blank" rel="noopener">${esc(g.link[1])}</a>`:''}${lgCopy(g.msg)}</div></details>`).join('')}</div>`;
}
// la empresa: el agente elige de quién es el comprobante y le pasa al cliente los pasos para bajarlo (LG_EMP en legal_emp.js)
const lgEmpOf=(pais,doc)=>{const L=typeof LG_EMP!=='undefined'&&LG_EMP[pais];return L&&L[doc]&&L[doc].length?L[doc]:null};
const LG_MSGN={banco:{Colombia:'extracto',México:'estado de cuenta',Chile:'cartola'},rut:'copia del RUT',cert:'certificado de residencia',rsh:'Cartola Hogar',csf:'Constancia de Situación Fiscal'};
function lgWayMsg(doc,e,w){const m=LG_MSGN[doc[0]],gov=/^(rut|cert|rsh|csf)$/.test(doc[0]),nm=(m&&typeof m==='object'?m[lgPais]:m)||lgLc(doc[1].replace(/ \(.*\)$/,''));
  return `Para ${gov?'conseguir':'descargar'} tu ${nm} ${gov?'':`de ${e.n.replace(/ \(.*\)$/,'')} `}(${w.t.charAt(0).toLowerCase()+w.t.slice(1)}):\n${w.s.map((x,i)=>`${i+1}. ${x}`).join('\n')}\nMándamelo en PDF tal cual lo descargas (o una foto donde se vea entero).`}
function lgEmpHTML(list,doc,n){
  const e=list.find(x=>x.n===lgEmp);
  return `<div class="lg-emp" id="lgEmpH"><span class="bk-sn">${n}. ¿No lo tiene a mano? Elegí la empresa y mandale los pasos</span>${lgOps(list.map(x=>[x.n,x.n]),k=>k===lgEmp,'data-lge',' emp')}
    ${e?`${e.d?`<p class="lg-ed">${esc(e.d)}</p>`:''}${e.w.map((w,i)=>`<details class="lg-way" data-k="lgw-${esc(e.n)}-${i}"${i?'':' open'}><summary><span class="lg-n">${i+1}</span><b>${esc(w.t)}</b></summary>
      <ol class="bk-steps">${w.s.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>
      <div class="lg-acts">${w.l?`<a class="btn sm" href="${esc(w.l)}" target="_blank" rel="noopener">${esc(w.l.replace(/^https?:\/\/(www\.)?/,'').replace(/\/.*$/,''))}</a>`:''}${lgCopy(lgWayMsg(doc,e,w),'Copiar los pasos para el cliente')}</div></details>`).join('')}`:''}</div>`;
}
V.legal={
  build(){
    $('#lgBody').addEventListener('click',async e=>{
      const p=e.target.closest('[data-lgp]');if(p){lgPais=p.dataset.lgp;lgQue='';lgDoc='';lgEmp='';lgChk=new Set();this.render({});return}
      const q=e.target.closest('[data-lgq]');if(q){lgQue=q.dataset.lgq;lgDoc='';lgEmp='';lgChk=new Set();this.render({});return}
      const d=e.target.closest('[data-lgd]');if(d){lgDoc=d.dataset.lgd;lgEmp='';lgChk=new Set();this.render({});if(d.dataset.lggo)$('#lgEmpH')?.scrollIntoView({block:'start',behavior:'smooth'});return}
      const em=e.target.closest('[data-lge]');if(em){lgEmp=em.dataset.lge===lgEmp?'':em.dataset.lge;this.render({});return}
      const c=e.target.closest('[data-lgcopy]');if(c){try{await navigator.clipboard.writeText(c.dataset.lgcopy);toast('Mensaje copiado: pegáselo al cliente.','ok')}catch(x){toast('No pude copiar.','err')}return}
      const cm=e.target.closest('[data-lgcm]');if(cm){const t=$('#lgMsg');try{await navigator.clipboard.writeText(t?t.value:'');toast('Mensaje copiado: pegáselo al cliente.','ok')}catch(x){toast('No pude copiar.','err')}return}
      if(e.target.closest('[data-lgreset]')){lgPais='';lgQue='';lgDoc='';lgEmp='';lgChk=new Set();this.render({});return}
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
        const emp=v==='no'?null:lgEmpOf(lgPais,lgDoc);let n=4;
        paso4=`<div class="lg-v ${v}"><b>${LG_V[v]}</b>${doc[3]?`<span>${esc(doc[3])}</span>`:''}${v==='ask'?'<span>Preguntale a tu team leader antes de mandarlo.</span>':''}</div>`
          +(emp?lgEmpHTML(emp,doc,n++):'')
          +(v==='no'?'':`<div class="lg-chk"><span class="bk-sn">${n++}. Revisá antes de mandarlo</span>${cks.map(([k,l])=>`<label><input type="checkbox" data-lgc="${k}"${lgChk.has(k)?' checked':''}><span>${esc(l)}${k==='suyo'?'<small>Si está solo a nombre de otra persona (un familiar, el dueño de la casa), no sirve: pedile uno a su nombre.</small>':''}</span></label>`).join('')}
            <p class="lg-mm">¿Algún dato no coincide con el registro (nombre, dirección, fecha de nacimiento)? No lo mandes: avisale a tu team leader.</p><div class="lg-done" id="lgDone"></div></div>`)
          +`<div class="lg-msg"><span class="bk-sn">${n}. Para el cliente</span><textarea id="lgMsg" rows="4" aria-label="Mensaje para el cliente">${esc(lgMsg(v==='no'?null:doc))}</textarea><div class="lg-acts"><button type="button" class="btn pri sm" data-lgcm><svg class="ic" aria-hidden="true"><use href="#i-copy"/></svg> Copiar el mensaje</button></div></div>`;
      }
    }
    body.innerHTML=`<section class="card bk-paso lg-paso"><div class="card-h"><h3>Paso a paso</h3>${lgPais?'<button type="button" class="btn sm" data-lgreset>Empezar de nuevo</button>':''}</div>
      <div class="bk-step lg-step"><span class="bk-sn">1. País del cliente</span>${lgOps(LG_PAISES,k=>k===lgPais,'data-lgp')}</div>
      ${P?`<div class="bk-step lg-step"><span class="bk-sn">2. ¿Qué estás revisando?</span>${lgOps([['poi','Identidad (POI)','prueba quién es: cédula, pasaporte'],['por','Domicilio (POR)','prueba dónde vive: un recibo, el banco']],k=>k===lgQue,'data-lgq',' two')}</div>`:'<p class="p-sub bk-hint">Elegí el país del cliente y te digo qué documentos sirven.</p>'}
      ${paso3}${paso4}
      ${P&&lgQue&&!doc&&!none?`<p class="p-sub bk-hint">${lgQue==='por'?`El comprobante tiene que ser de los últimos ${LG_MESES} meses, a nombre del cliente, con la dirección completa y la fecha a la vista.`:'Tiene que estar vigente, entero y nítido, con la foto y todas las caras.'}</p>`:''}
    </section>`;
    reopen(body,opened);lgDone();
  },
};
function lgDone(){const el=$('#lgDone');if(!el)return;const n=lgChecks().length,ok=lgChk.size,doc=(LG[lgPais]?.[lgQue]||[]).find(x=>x[0]===lgDoc),ask=doc&&doc[2]==='ask';
  el.className='lg-done'+(ok>=n?(ask?' ask':' ok'):'');
  el.textContent=ok>=n?(ask?'Todo en orden, pero este documento preguntalo antes de mandarlo.':'✓ Listo: sirve.'):`Te ${n-ok===1?'falta revisar 1 cosa':'faltan revisar '+(n-ok)+' cosas'}.`}
