/* ============ Legalizar: cómo baja el cliente cada comprobante, empresa por empresa (el dueño, 1/12/2026) ============
   LG_EMP[país][tipo] = [{n: empresa, d: nota corta, w: [{t: forma, l: link oficial, s: [pasos en "tú", como se los dice el agente al cliente]}]}]
   Por WhatsApp (el dueño, 1/12/2026: "hay muchas opciones de whatsapp que no están contempladas"): lgWa, siempre con el aviso de la cuenta oficial.
   Tipos: luz · agua · gas · net (internet o teléfono fijo) · cel (celular de plan) · banco · y los del gobierno de cada país
   (México: pred, csf · Colombia: rut, cert · Chile: rsh, cert).
   Sacado de las páginas y apps oficiales (y guías de consumo cuando la empresa no lo publica), diciembre 2026.
   Los menús de las apps cambian: los pasos dicen lo que hay que buscar, no cada botón. */
const lgWa=(...s)=>({t:'Por WhatsApp',s:[...s,'Que sea la cuenta oficial (con la insignia de verificada). Nunca pagues por links que te lleguen por WhatsApp.']});
const LG_EMP={
  México:{
    cel:[
      {n:'Telcel',d:'Solo el plan de renta: el Amigo (prepago) no tiene factura con domicilio.',w:[
        {t:'En la app o la web Mi Telcel',l:'https://www.telcel.com/personas/atencion-a-clientes/puntos-de-contacto/mi-telcel',s:['Entra a Mi Telcel (la app o telcel.com) con tu número a 10 dígitos y tu contraseña. Si no tienes cuenta, regístrate ahí mismo.','Ve a "Mis facturas y pagos" (en la app, en "Mi cuenta").','Descarga la factura del último mes en PDF.']},
        {t:'Por WhatsApp (TelcelBot)',l:'https://wa.me/message/IYEBH4WDY3EAI1',s:['Abre el WhatsApp oficial de Telcel desde telcel.com (botón "Conversar en WhatsApp").','Pide tu factura y sigue el menú con tu número Telcel a 10 dígitos.','Si no te la manda en PDF, bájala de Mi Telcel.','Que sea la cuenta oficial (con la insignia de verificada). Nunca pagues por links que te lleguen por WhatsApp.']},
        {t:'Que te llegue por correo',s:['En Mi Telcel, en la sección de facturas, activa el envío de la factura por correo y confirma el enlace que te llega.','Desde el siguiente corte te llega cada mes en PDF.']}]},
      {n:'AT&T',d:'Solo plan (pospago).',w:[
        {t:'En la app Mi AT&T',s:['Abre la app Mi AT&T e inicia sesión con tu número y tu contraseña.','Entra a la sección de factura o estado de cuenta.','Elige el último mes y descárgalo en PDF (o mándatelo al correo).']},
        lgWa('Escribe "menú" al WhatsApp de AT&T: 55 6932 9582.','Elige la opción de factura.','Escribe tu número AT&T a 10 dígitos y el código que te llega por SMS.')]},
      {n:'Movistar',d:'Solo plan (pospago).',w:[
        {t:'En Mi Movistar (web o app)',l:'https://www.movistar.com.mx',s:['Entra a Mi Movistar (movistar.com.mx o la app Mi Movistar MX) con tu número a 10 dígitos y tu contraseña. Si no tienes cuenta, créala.','Ve a "Mi cuenta" → "Factura".','Elige el último mes y descárgala en PDF (están los últimos 12 meses).']},
        lgWa('Escribe "Hola" o "Factura" al WhatsApp de Movistar: 56 1640 4000.','Sigue el menú hasta la opción de factura.','Da los datos de tu línea cuando te los pida.')]},
    ],
    net:[
      {n:'Telmex',w:[
        {t:'En Mi Telmex (web o app)',l:'https://telmex.com',s:['Entra a Mi Telmex (telmex.com o la app Telmex). Si no tienes cuenta, regístrate con tu número Telmex a 10 dígitos.','Busca "Descarga tu recibo".','Elige el último mes y descárgalo en PDF (están los últimos 12 meses).']},
        lgWa('Escribe "Hola" al WhatsApp de Telmex: 55 5222 2222.','Elige la opción de tu recibo y escribe tu número Telmex a 10 dígitos.','Te manda el recibo por el chat.')]},
      {n:'izzi',w:[
        {t:'En la app izzi o Mi cuenta en izzi.mx',l:'https://www.izzi.mx',s:['Entra a la app izzi o a izzi.mx → Mi cuenta, con tu correo y tu contraseña.','Ve a "Opciones de pago" → "Facturas" (en la app: "Ver estado de cuenta").','Descarga el estado de cuenta del último mes en PDF. Si la app te ofrece "comprobante de domicilio", también sirve.']},
        lgWa('Escribe "Hola" al WhatsApp de izzi: 55 8900 3103.','Elige la opción de tu estado de cuenta y da tu número de cuenta izzi (o el teléfono del servicio).','Te manda el estado de cuenta por el chat.')]},
      {n:'Totalplay',w:[
        {t:'En la app Totalplay o Mi Totalplay',s:['Entra a la app Totalplay (o Mi Totalplay en la web) con tu cuenta.','En el menú, "Saldo y estado de cuenta".','Descarga el estado de cuenta del último mes en PDF.']},
        {t:'Por WhatsApp',l:'https://www.totalplay.com.mx',s:['Entra a totalplay.com.mx y toca el botón de WhatsApp (así llegas al número oficial).','Pide tu estado de cuenta y da tu número de cuenta Totalplay.','Te lo manda por el chat.','Que sea la cuenta oficial (con la insignia de verificada). Nunca pagues por links que te lleguen por WhatsApp.']}]},
      {n:'Megacable',w:[
        {t:'En la app Megacable o en megacable.com.mx',l:'https://www.megacable.com.mx',s:['Entra a megacable.com.mx → "Mi cuenta" (o a la app Megacable). Si no tienes usuario, regístrate con tu número de suscriptor.','Ve a "Estado de cuenta" y elige el último mes.','Descárgalo en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Megacable: 33 9690 0001.','Elige la opción de estado de cuenta y da tu número de suscriptor.','Te lo manda por el chat.')]},
    ],
    luz:[
      {n:'CFE',d:'Toda la luz de México es de la CFE. No tiene WhatsApp: los números de "CFE" que circulan por WhatsApp son falsos. Tiene Telegram.',w:[
        {t:'En cfe.mx, sin registrarte',l:'https://www.cfe.mx',s:['Entra a cfe.mx → "Consulta tu recibo".','Escribe el nombre del titular tal cual aparece en el recibo, el número de servicio (12 dígitos, arriba en el recibo), lada y teléfono, y tu correo.','Descarga el recibo en PDF.']},
        {t:'En la app CFE Contigo',s:['Descarga la app CFE Contigo y regístrate con tu correo (o con Google o Apple).','Agrega tu servicio con el número de servicio de 12 dígitos (o escaneando el código de barras de un recibo).','Ve a "Recibos" → "Ver recibo más reciente" y descárgalo en PDF.']},
        {t:'Por Telegram (CFE Contigo)',s:['En Telegram busca @CFEContigoBot (el oficial de la CFE) y toca "Empezar".','Elige la opción 2 (tu recibo) y escribe tu número de servicio (12 dígitos) y tu número de medidor (los dos están en el recibo).','Te manda el recibo en PDF.']},
        {t:'Si no tienes el número de servicio',s:['Está en cualquier recibo viejo, arriba.','Algunos medidores tienen una etiqueta con el número.','Si no, en una oficina de la CFE te lo dan con tu identificación.']}]},
    ],
    agua:[
      {n:'Ciudad de México (SACMEX)',d:'La boleta es bimestral.',w:[
        {t:'Boleta digital ("Sin papel es más fácil")',l:'https://innovacion.finanzas.cdmx.gob.mx/sinpapel/',s:['Entra a la página "Sin papel es más fácil" de Finanzas CDMX y regístrate con tu correo.','En el módulo de agua, escribe tu cuenta de agua de 16 dígitos (arriba a la derecha en la boleta) y el cargo del bimestre corriente, sin puntos ni comas.','Toca el ícono de descargar y elige el bimestre.']}]},
      {n:'Guadalajara y zona (SIAPA)',w:[
        {t:'En siapa.gob.mx',l:'https://www.siapa.gob.mx',s:['Entra a siapa.gob.mx y crea tu usuario con tu cuenta contrato y tu clave SIAPA (están en el recibo).','Inicia sesión y busca tu recibo.','Descárgalo en PDF.']}]},
      {n:'Monterrey (Agua y Drenaje)',w:[
        {t:'En la app AYD o en sadm.gob.mx',l:'https://www.sadm.gob.mx',s:['Descarga la app AYD (Agua y Drenaje de Monterrey) o entra a sadm.gob.mx.','Busca tu recibo con tu NIS (número de identificación de suministro, está en el recibo).','Descárgalo en PDF. Si no te deja, pídelo al 073 o en una oficina de Agua y Drenaje.']}]},
      {n:'Otra ciudad',d:'El agua la cobra cada municipio.',w:[
        {t:'En la página del organismo del agua de tu municipio',s:['Mira el logo de tu recibo de agua: es el organismo de tu municipio.','Entra a su página oficial (cuidado con páginas falsas que piden la tarjeta) y busca "consulta tu recibo" o "pago en línea".','Escribe tu número de cuenta o contrato y descarga el recibo en PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    gas:[
      {n:'Naturgy',d:'Gas natural (el de tubería). El gas LP de cilindro o pipa no sirve: no trae recibo con domicilio.',w:[
        {t:'En la app Naturgy Contigo',s:['Descarga la app Naturgy Contigo e inicia sesión (o regístrate).','Entra a tu recibo.','Descárgalo en PDF.']},
        {t:'En naturgy.com.mx',l:'https://www.naturgy.com.mx',s:['Entra a naturgy.com.mx → Oficina Virtual.','Inicia sesión y busca tus recibos.','Descarga el del último mes en PDF.']}]},
    ],
    banco:[
      {n:'BBVA México',w:[
        {t:'En la app BBVA México',s:['Abre la app BBVA México y entra a tu cuenta o tarjeta.','Busca "Estado de cuenta" y elige el último mes.','Descárgalo en PDF (o pide que te lo manden al correo).']},
        {t:'En bbva.mx',l:'https://www.bbva.mx',s:['Entra a bbva.mx con tu usuario.','Elige "Estado de cuenta".','Descárgalo en PDF.']}]},
      {n:'Banamex',w:[
        {t:'En la App Banamex',l:'https://www.banamex.com/digital',s:['Entra a la App Banamex y, en el menú principal, elige tu cuenta de débito o tarjeta.','Toca el botón de estado de cuenta (te lo autoriza tu NetKey).','Elige el mes y toca descargar.']}]},
      {n:'Banorte',w:[
        {t:'En Banorte en línea o la app Banorte Móvil',s:['Entra a Banorte en línea (o la app Banorte Móvil) y busca "Estados de cuenta".','Elige la cuenta y el último periodo.','Pon tu contraseña y el código de tu token, y acepta: se descarga solo.']}]},
      {n:'Nu',d:'Para que el estado de cuenta valga como comprobante, Nu pide subir la Constancia de Situación Fiscal en la app.',w:[
        {t:'En la app Nu',s:['Abre la app Nu y entra a tu cuenta o a tu tarjeta.','Toca "Estados de cuenta" y elige el último mes.','Toca "Ver estado de cuenta" y descárgalo.']}]},
      ...['Santander','Banco Azteca','HSBC','Scotiabank','BanCoppel','Inbursa','Banregio','Hey Banco','Afirme'].filter((x,i,a)=>a.indexOf(x)===i).map(n=>({n,w:[{t:'En la app o la web del banco',s:[`Entra a la app de ${n} (o a su banca en línea) con tu usuario.`,'Elige tu cuenta y busca "Estados de cuenta".','Elige el último mes y descárgalo en PDF. Tiene que tener tu nombre y tu dirección.']}]})),
    ],
    pred:[
      {n:'Ciudad de México',w:[
        {t:'Boleta digital ("Sin papel es más fácil")',l:'https://innovacion.finanzas.cdmx.gob.mx/sinpapel/',s:['Entra a la página "Sin papel es más fácil" de Finanzas CDMX y regístrate con tu correo.','En el módulo de predial, agrega tu cuenta predial (está en la boleta).','Toca el ícono de descargar para ver tu boleta digital.']}]},
      {n:'Otra ciudad',d:'El predial lo cobra cada municipio.',w:[
        {t:'En la página de la tesorería de tu municipio',s:['Entra a la página oficial de tu municipio y busca "predial en línea".','Escribe tu clave o cuenta catastral (está en la boleta).','Descarga la boleta o el recibo de pago en PDF.']}]},
    ],
    csf:[
      {n:'SAT',w:[
        {t:'En sat.gob.mx',l:'https://www.sat.gob.mx',s:['Entra a sat.gob.mx y busca "Genera tu Constancia de Situación Fiscal".','Entra con tu RFC y tu contraseña (o tu e.firma).','Genera la constancia y descárgala en PDF. Revisa que el domicilio sea donde vives.']},
        {t:'En la app SAT Móvil',s:['Descarga la app SAT Móvil e inicia sesión con tu RFC y tu contraseña.','Ve a "Mi RFC" → "Constancia".','Descárgala en PDF.']},
        {t:'Si no tienes contraseña del SAT',s:['La puedes sacar con SAT ID (app o sat.gob.mx), con tu INE y una selfie.','Cuando te llegue, sigue los pasos de arriba.']}]},
    ],
  },
  Colombia:{
    cel:[
      {n:'Claro',d:'Solo el plan (pospago): con recargas no hay factura.',w:[
        {t:'En la app Mi Claro',s:['Abre la app Mi Claro e inicia sesión (con tu cédula o tu número).','Arriba elige "Pospago".','Toca "Administra tu factura" y después "Descargar": te queda el PDF.']},
        {t:'En mi.claro.com.co',l:'https://mi.claro.com.co',s:['Entra a mi.claro.com.co → "Personas" e inicia sesión.','Elige "Pospago" y haz clic en "Administra tu factura".','Toca "Descargar en PDF".']},
        lgWa('Escribe "Hola" al WhatsApp de Claro: 311 200 0000.','Elige la opción de factura y valida tus datos (tu cédula o tu número).','Te manda la factura por el chat.'),
        {t:'Por teléfono',s:['Llama al #611 desde tu línea Claro (o al 01 8000 341 818 desde otro teléfono).','Pide que te manden el duplicado de la factura a tu correo.']}]},
      {n:'Tigo',d:'Solo el plan (pospago). Los que eran de Movistar ahora también son Tigo.',w:[
        {t:'En la app Mi Tigo',s:['Abre la app Mi Tigo e inicia sesión con tu cédula y tu contraseña (si no tienes cuenta, regístrate ahí con el celular del plan).','Elige "Mi Móvil".','Entra a "Factura", elige el último mes y toca "Ver factura PDF".']},
        lgWa('Escribe "Hola" al WhatsApp de Tigo: 300 333 0000.','Sigue el menú hasta la factura y valida tus datos.','Te manda el PDF por el chat.'),
        {t:'En mi.tigo.com.co',l:'https://mi.tigo.com.co',s:['Entra a mi.tigo.com.co con tu cédula y tu contraseña.','Ve a "Factura" y elige el último mes.','Descárgala en PDF.']}]},
      {n:'Movistar (ahora Tigo)',d:'Desde octubre de 2026 Movistar pasa a llamarse Tigo: la factura cambia de marca y sigue sirviendo.',w:[
        {t:'En la app Mi Movistar',s:['Abre la app Mi Movistar Colombia e inicia sesión con tu correo y tu contraseña.','Elige tu línea y baja hasta "Facturación".','Elige el mes y toca "Descargar" (están los últimos 6).']},
        lgWa('Escribe "Hola" al WhatsApp de Movistar: 315 233 3333 (está en la factura).','Elige la opción de factura y valida tus datos.','Te manda la factura por el chat.'),
        {t:'Por mensaje de texto',s:['Desde tu línea Movistar manda un SMS con la palabra "Factura" al 85202.','Te responde con tu factura.']},
        {t:'En tu correo',s:['Busca en tu correo el mensaje de facturasmovistar: la factura llega de ahí cada mes.','Abre el PDF del último mes.']}]},
      {n:'WOM',d:'Solo el plan (pospago): el prepago no tiene factura.',w:[
        {t:'En la app Mi WOM',s:['Abre la app Mi WOM y entra con tu número: te llega un código por SMS.','Toca "Mi plan" → "Mis facturas".','Elige el último mes y toca "Descargar PDF".']},
        lgWa('Escribe "Hola" al WhatsApp de WOM: 302 777 0000.','Pide la copia de la factura del último mes y valida tus datos (tu cédula).','Te la manda por el chat.'),
        {t:'Por teléfono',s:['Marca *302 desde tu línea WOM.','Pide la copia de la factura del último mes (te piden tu cédula).']}]},
    ],
    net:[
      {n:'Claro (hogar)',w:[
        {t:'En la app Mi Claro',s:['Abre la app Mi Claro e inicia sesión.','Arriba elige "Hogar".','Toca "Administra tu factura" y después "Descargar".']},
        {t:'En mi.claro.com.co',l:'https://mi.claro.com.co',s:['Entra a mi.claro.com.co → "Personas" e inicia sesión.','Elige "Hogar" y haz clic en "Administra tu factura".','Toca "Descargar en PDF".']},
        lgWa('Escribe "Hola" al WhatsApp de Claro: 311 200 0000.','Elige la opción de factura del hogar y valida tus datos.','Te manda la factura por el chat.')]},
      {n:'Tigo (hogar)',d:'Los que eran de Movistar hogar ahora también son Tigo.',w:[
        {t:'En la app Mi Tigo',s:['Abre la app Mi Tigo e inicia sesión con tu cédula y tu contraseña.','Elige "Mi Hogar".','Entra a "Factura", elige el último mes y toca "Ver factura PDF".']},
        lgWa('Escribe "Hola" al WhatsApp de Tigo: 300 333 0000.','Sigue el menú hasta la factura del hogar y valida tus datos.','Te manda el PDF por el chat.')]},
      {n:'Movistar hogar (ahora Tigo)',w:[
        {t:'En la app Mi Movistar',s:['Abre la app Mi Movistar Colombia e inicia sesión.','Elige tu servicio de hogar y baja hasta "Facturación".','Elige el mes y toca "Descargar".']},
        lgWa('Escribe "Hola" al WhatsApp de Movistar: 315 233 3333 (está en la factura).','Elige la opción de factura del hogar y valida tus datos.','Te manda la factura por el chat.')]},
      {n:'ETB',w:[
        {t:'En Mi ETB (app o web)',s:['Entra a la app Mi ETB (o a Mi ETB en la web) con tu correo y tu contraseña. Si no tienes cuenta, regístrate con tu cédula.','Ve a "Facturas" → "Historial de facturas" (están los últimos 12 meses).','Toca "Descargar PDF" en la del último mes.']},
        lgWa('Escribe "Consultar factura" al WhatsApp de ETB: 305 780 0000.','Valida tus datos.','Te manda la factura para descargarla.')]},
      {n:'Otra empresa',d:'Emcali, Edatel, DirecTV y las demás.',w:[
        {t:'En la app o la página oficial de tu empresa',s:['Entra a la app o a la página oficial de tu empresa de internet con tu usuario.','Busca "Factura", "Mis facturas" o "Duplicado".','Descarga la del último mes en PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    luz:[
      {n:'Enel (Bogotá y Cundinamarca)',w:[
        {t:'En enel.com.co',l:'https://www.enel.com.co',s:['Entra a enel.com.co y toca el ícono de "Usuario".','Inicia sesión o regístrate (vas a necesitar tu número de cliente: está arriba a la derecha en el recibo).','Toca "Ver facturas" y después "Ver" en la del último mes: es una copia exacta.']},
        lgWa('Escribe "Hola" a Elena, la asistente de Enel en WhatsApp: 316 890 6003 (atiende las 24 horas).','Escribe el número de la opción de factura y da tu número de cliente (arriba a la derecha en el recibo).','Te manda la copia de la factura.'),
        {t:'En la app Enel Clientes Colombia',s:['Descarga la app Enel Clientes Colombia, regístrate e inicia sesión.','Agrega tu cuenta con el número de cliente.','Abre la factura del último mes y descárgala.']}]},
      {n:'EPM (Antioquia)',d:'En Medellín la luz, el agua y el gas llegan en la misma factura. Solo por epm.com.co: hubo páginas falsas.',w:[
        {t:'En epm.com.co',l:'https://www.epm.com.co',s:['Entra a epm.com.co (escríbelo tú, no entres por anuncios) y busca "Consultar factura".','Escribe tu número de contrato (está en el recibo).','Descarga la factura en PDF.']},
        {t:'En la app EPM',s:['Descarga la app EPM e inscribe tu contrato.','Abre la factura del último mes.','Descárgala.']},
        lgWa('Escribe "Hola" a Ema, la asistente de EPM en WhatsApp: 302 300 0115.','Acepta el tratamiento de datos y elige "Tu factura por WhatsApp": inscribe tu contrato (hasta 4).','Consulta la factura: te la manda por el chat.')]},
      {n:'Celsia (Valle y Tolima)',w:[
        {t:'En celsia.com, sin registrarte',l:'https://www.celsia.com',s:['Entra a celsia.com → "Servicio al cliente" → "Copia factura".','Escribe tu código de cuenta (10 dígitos, arriba a la derecha en el recibo).','Toca "Descargar factura".']},
        {t:'Por WhatsApp',s:['Escribe al WhatsApp de Celsia: 310 390 3468.','Elige la opción 3 (factura) y escribe tu código de cuenta.','Te manda el PDF del último mes.']}]},
      {n:'Emcali (Cali)',d:'En Cali la luz, el agua y el internet de Emcali llegan en la misma factura.',w:[
        {t:'En emcali.com.co',l:'https://www.emcali.com.co',s:['Entra a emcali.com.co → portal de servicios e inicia sesión (o regístrate con tu número de contrato).','Ve a "Duplicados de Facturas y Pagos".','Elige el contrato y descarga el PDF.']},
        {t:'En la app Mi Emcali',s:['Descarga la app Mi Emcali e inicia sesión.','Abre la factura del último mes.','Descárgala.']},
        lgWa('Escribe "Hola" a Mile, la asistente de Emcali en WhatsApp: 602 524 0177.','Elige la opción de factura y da tu número de contrato.','Te manda la factura por el chat.')]},
      {n:'Air-e (Atlántico, Magdalena, La Guajira)',w:[
        {t:'En la app Air-e o su página',s:['Descarga la app Air-e (o entra a la página oficial de Air-e).','Busca "Consulta tu factura" o "Duplicado" y escribe tu NIC (el número de cliente, está en el recibo).','Descarga la factura del último mes en PDF.']}]},
      {n:'Afinia (Bolívar, Córdoba, Sucre, Cesar)',w:[
        {t:'En la app Afinia o su página',s:['Descarga la app Afinia (o entra a la página oficial de Afinia).','Busca "Consulta tu factura" o "Duplicado" y escribe tu NIC (está en el recibo).','Descarga la factura del último mes en PDF.']}]},
      {n:'Otra empresa',d:'ESSA, CHEC, CENS, EBSA, Electrohuila, Cedenar y las demás.',w:[
        {t:'En la página oficial de tu empresa de energía',s:['Mira el logo de tu recibo de luz: esa es tu empresa.','Entra a su página oficial (cuidado con páginas falsas que piden la tarjeta) y busca "Duplicado de factura" o "Consulta tu factura".','Escribe tu número de cuenta o contrato (está en el recibo) y descarga el PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    agua:[
      {n:'Acueducto de Bogotá',w:[
        {t:'En acueducto.com.co',l:'https://www.acueducto.com.co',s:['Entra a acueducto.com.co → Oficina Virtual y registra tu cuenta contrato (está en el recibo).','Busca "Copia de la factura".','Descárgala en PDF.']},
        {t:'Si no sabes tu cuenta contrato',s:['Llama a la línea 116 (24 horas) y pídela.','Después sigue los pasos de acueducto.com.co.']}]},
      {n:'EPM (Medellín)',d:'Es la misma factura de la luz.',w:[
        {t:'En epm.com.co',l:'https://www.epm.com.co',s:['Entra a epm.com.co (escríbelo tú, no entres por anuncios) y busca "Consultar factura".','Escribe tu número de contrato.','Descarga la factura en PDF.']},
        lgWa('Escribe "Hola" a Ema, la asistente de EPM en WhatsApp: 302 300 0115.','Acepta el tratamiento de datos y elige "Tu factura por WhatsApp": inscribe tu contrato (hasta 4).','Consulta la factura: te la manda por el chat.')]},
      {n:'Emcali (Cali)',d:'Es la misma factura de la luz.',w:[
        {t:'En emcali.com.co',l:'https://www.emcali.com.co',s:['Entra a emcali.com.co → portal de servicios e inicia sesión.','Ve a "Duplicados de Facturas y Pagos".','Elige el contrato y descarga el PDF.']},
        lgWa('Escribe "Hola" a Mile, la asistente de Emcali en WhatsApp: 602 524 0177.','Elige la opción de factura y da tu número de contrato.','Te manda la factura por el chat.')]},
      {n:'Triple A (Barranquilla)',w:[
        {t:'En la página oficial de Triple A',s:['Entra a la página oficial de Triple A.','Busca "Duplicado de factura" o "Consulta tu factura" y escribe tu número de cuenta (está en el recibo).','Descarga la factura del último mes en PDF.']}]},
      {n:'Otra ciudad',d:'Aguas de Cartagena, Acueducto de Bucaramanga, Acuavalle y los demás.',w:[
        {t:'En la página oficial de tu empresa de agua',s:['Mira el logo de tu recibo de agua: esa es tu empresa.','Entra a su página oficial y busca "Duplicado de factura" o "Consulta tu factura".','Escribe tu número de cuenta o contrato y descarga el PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    gas:[
      {n:'Vanti (Bogotá y centro)',d:'El gas en cilindro (pipeta) no sirve: no trae recibo con la dirección.',w:[
        {t:'En la Oficina Virtual de Vanti',l:'https://oficinavirtual.grupovanti.com',s:['Entra a la Oficina Virtual de Vanti (desde grupovanti.com) y regístrate con tu número de cuenta (está en el recibo).','Busca tus facturas.','Descarga la del último mes en PDF.']},
        {t:'Con el cupón express',l:'https://www.grupovanti.com',s:['Entra a grupovanti.com y busca "Cupón express".','Escribe tu número de cuenta, acepta el tratamiento de datos y toca "Consultar".','Toca "Descarga tu cupón de pago express". Si no muestra tu nombre y tu dirección, usa la Oficina Virtual.']}]},
      {n:'Gases del Caribe',w:[
        {t:'En portal.gascaribe.com',l:'https://portal.gascaribe.com',s:['Entra a portal.gascaribe.com y crea tu cuenta con tu correo.','Asocia tu número de contrato (está en el recibo).','Abre la factura del último mes y descárgala.']},
        {t:'Que te llegue por WhatsApp',l:'https://portal.gascaribe.com',s:['En portal.gascaribe.com, con tu contrato asociado, elige WhatsApp como canal para recibir la factura.','Desde el siguiente corte te llega por WhatsApp cada mes.','Mientras tanto, descarga la del último mes del portal.']}]},
      {n:'Gases de Occidente (Valle)',w:[
        {t:'En gdo.com.co',l:'https://www.gdo.com.co',s:['Entra a gdo.com.co → "Pagos y Facturación".','Busca "Duplicado estado de cuenta/Factura" y escribe tu número de contrato.','Descarga la factura en PDF.']}]},
      {n:'EPM (Medellín)',d:'Es la misma factura de la luz.',w:[
        {t:'En epm.com.co',l:'https://www.epm.com.co',s:['Entra a epm.com.co (escríbelo tú, no entres por anuncios) y busca "Consultar factura".','Escribe tu número de contrato.','Descarga la factura en PDF.']},
        lgWa('Escribe "Hola" a Ema, la asistente de EPM en WhatsApp: 302 300 0115.','Acepta el tratamiento de datos y elige "Tu factura por WhatsApp": inscribe tu contrato (hasta 4).','Consulta la factura: te la manda por el chat.')]},
      {n:'Otra empresa',d:'Efigas, Surtigas, Alcanos, Gases del Oriente y las demás.',w:[
        {t:'En la página oficial de tu empresa de gas',s:['Mira el logo de tu recibo de gas: esa es tu empresa.','Entra a su página oficial y busca "Duplicado de factura" o "Consulta tu factura".','Escribe tu número de contrato y descarga el PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    banco:[
      {n:'Bancolombia',d:'En la app Mi Bancolombia no se puede: es por la Sucursal Virtual o la web. El de la cuenta de ahorros sale cada 3 meses. Si el PDF pide clave, es el número de cédula.',w:[
        {t:'En la Sucursal Virtual Personas',l:'https://www.bancolombia.com',s:['Entra a la Sucursal Virtual Personas con tu usuario y tu clave.','Arriba a la izquierda abre el menú (≡) → "Documentos" → "Extractos" y pon tu clave dinámica.','En tu cuenta toca los tres puntos (⁝) → "Descargar en PDF". Si el PDF pide clave, es tu número de cédula.']},
        {t:'En la web, con "Solicitar en línea"',l:'https://www.bancolombia.com',s:['Entra a bancolombia.com → "Trámites digitales" (arriba a la derecha).','En "Solicitud de documentos" elige "Extracto bancario" → "Solicitar en línea".','Escribe tu usuario y tu clave, elige el extracto, el año y el mes, y toca "Descargar PDF".']},
        lgWa('Escribe "Hola" a Tabot, el WhatsApp de Bancolombia: 301 353 6788.','Elige "Certificados y extractos" y después tu cuenta o tu tarjeta.','Entra con tu usuario y tu clave por el enlace que te manda (solo si es de bancolombia.com), elige el año y el mes y te llega el PDF.')]},
      {n:'Davivienda',w:[
        {t:'En davivienda.com',l:'https://www.davivienda.com',s:['Entra a davivienda.com → "Ingreso Clientes" con tu tipo y número de documento y tu clave virtual.','Elige "Cuentas" y tu cuenta de ahorros.','Abajo toca "Consulta de Extractos", elige el año y el mes, genera el extracto y descárgalo.']}]},
      {n:'Banco de Bogotá',d:'El de la cuenta de ahorros sale cada 3 meses: que baje el último.',w:[
        {t:'En la web del banco',s:['Entra a la zona transaccional del Banco de Bogotá con tu cédula, la clave de tu tarjeta débito y sus últimos 4 dígitos.','Elige tu cuenta → "Consultas" → "Extractos".','Elige el mes y descarga el PDF.']}]},
      {n:'BBVA Colombia',d:'También llega cada mes al correo.',w:[
        {t:'En bbva.com.co',l:'https://www.bbva.com.co',s:['Entra a bbva.com.co con tu cédula y tu clave.','Toca el número de tu cuenta → "Consultas".','En "Descargar extracto mensual" elige el año y el mes y toca "Descargar extracto".']}]},
      {n:'Nequi',d:'Mirá que el extracto tenga su dirección: si no la tiene, no sirve.',w:[
        {t:'En la app y la web de Nequi',l:'https://www.nequi.com.co',s:['En la app Nequi toca tu foto o tu nombre (arriba) → "Documentos y certificados" → "Certificados" → "Ir a web de Nequi".','Entra a la web con tu celular, tu clave y la clave dinámica de la app.','Ve a "Certificados" → "Extractos", elige el mes y toca "Generar".']}]},
      {n:'Daviplata',d:'Mirá que el extracto tenga su dirección: si no la tiene, no sirve.',w:[
        {t:'En la app DaviPlata',s:['Abre la app DaviPlata.','Busca "Extractos".','Elige el último mes y descárgalo (o mándalo a tu correo).']}]},
      ...['Nu','Banco Caja Social','Banco Popular','AV Villas','Scotiabank Colpatria','Banco Falabella','Itaú','Lulo Bank'].map(n=>({n,w:[{t:'En la app o la web del banco',s:[`Entra a la app de ${n} (o a su banca en línea) con tu usuario.`,'Elige tu cuenta o tu tarjeta y busca "Extractos".','Elige el último mes y descárgalo en PDF. Tiene que tener tu nombre y tu dirección.']}]})),
    ],
    rut:[
      {n:'DIAN',d:'Es gratis: si alguien le cobra, es una estafa.',w:[
        {t:'En dian.gov.co',l:'https://www.dian.gov.co',s:['Entra a dian.gov.co → "Usuario registrado" → "A nombre propio", con tu cédula y tu contraseña.','En el menú de la izquierda elige "Registro Único Tributario" → "Obtener copia RUT".','Descárgala en PDF y revisa que la dirección sea la de hoy.']},
        {t:'Si no tienes contraseña de la DIAN',s:['En dian.gov.co entra a "Usuario nuevo" y habilita tu cuenta con tu cédula.','Después sigue los pasos de dian.gov.co.']}]},
    ],
    cert:[
      {n:'Bogotá',d:'Gratis y en línea: llega al correo en 24 horas como máximo.',w:[
        {t:'En gobiernobogota.gov.co',l:'https://www.gobiernobogota.gov.co',s:['Entra a gobiernobogota.gov.co y busca "Certificado de residencia".','Llena la solicitud en línea con tus datos y tu dirección.','Te llega al correo en 24 horas como máximo.']}]},
      {n:'Medellín',d:'Gratis y en línea: sale en menos de 8 días hábiles.',w:[
        {t:'En medellin.gov.co',l:'https://www.medellin.gov.co',s:['Entra a medellin.gov.co → "Trámites y Servicios" y busca "Certificado de residencia".','Toca "Realizar trámite" y regístrate con tu usuario.','Llena el formulario: cuando esté listo lo descargas.']}]},
      {n:'Cali',d:'Pide el pago de unas estampillas y un recibo de servicios de hace menos de 60 días: si tiene ese recibo, que mande el recibo.',w:[
        {t:'En cali.gov.co',l:'https://www.cali.gov.co',s:['Entra a cali.gov.co → radicación de solicitudes, peticiones, quejas y reclamos.','Pide el certificado de residencia (o de vecindad) y adjunta tu cédula, el pago de las estampillas y un recibo de servicios.','Te lo mandan cuando esté listo.']}]},
      {n:'Otra ciudad',d:'Puede tardar hasta 15 días.',w:[
        {t:'En tu alcaldía',s:['Entra a la página oficial de tu alcaldía y busca "Certificado de residencia".','Si no se puede en línea, pídelo en la alcaldía con tu cédula.','Revisa que diga tu nombre completo y tu dirección.']}]},
    ],
  },
  Chile:{
    cel:[
      {n:'Entel',d:'Solo el plan (con boleta cada mes): la prepago no tiene boleta.',w:[
        {t:'En la app Entel o Mi Entel',l:'https://www.entel.cl',s:['Abre la app Entel (o entra a entel.cl → Mi Entel) con tu RUT y tu clave.','Busca tus boletas.','Elige la del último mes y descárgala en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Entel: +56 9 3407 2243 (atiende las 24 horas).','Pide tu boleta y valida tus datos (tu RUT).','Te la manda por el chat.')]},
      {n:'Movistar',d:'Solo el plan.',w:[
        {t:'En la app Mi Movistar o la Sucursal Virtual',l:'https://www.movistar.cl',s:['Abre la app Mi Movistar Chile (o entra a movistar.cl → Sucursal Virtual) con tu RUT y tu clave.','Elige tu plan móvil y busca tus boletas.','Descarga la del último mes en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Movistar: +56 9 9300 0103 (atiende las 24 horas).','Pide tu boleta y valida tus datos (tu RUT).','Te la manda por el chat.')]},
      {n:'Claro',d:'Solo el plan.',w:[
        {t:'En la app Mi Claro',s:['Abre la app Mi Claro (Chile) e inicia sesión.','Busca tus boletas.','Descarga la del último mes en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Claro: +56 9 7900 0000.','Pide tu boleta y sigue el menú.')]},
      {n:'WOM',d:'Solo el plan.',w:[
        {t:'En la app Mi WOM',s:['Abre la app Mi WOM (Chile) e inicia sesión.','Busca tus boletas.','Descarga la del último mes en PDF.']}]},
    ],
    net:[
      {n:'Movistar hogar',w:[
        {t:'En la app Mi Movistar o la Sucursal Virtual',l:'https://www.movistar.cl',s:['Abre la app Mi Movistar Chile (o entra a movistar.cl → Sucursal Virtual) con tu RUT y tu clave.','Elige tu plan Hogar y busca tus boletas.','Descarga la del último mes en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Movistar: +56 9 9300 0103.','Pide la boleta del hogar y valida tus datos (tu RUT).','Te la manda por el chat.')]},
      {n:'VTR',w:[
        {t:'En la Sucursal Virtual de vtr.com',l:'https://vtr.com',s:['Entra a vtr.com → "Sucursal Virtual" (arriba a la derecha) con tu RUT o tu correo y tu clave.','Ve a "Facturación".','Descarga la boleta del último mes en PDF.']}]},
      {n:'Entel hogar',w:[
        {t:'En la app Entel o Mi Entel Hogar',l:'https://www.entel.cl',s:['Abre la app Entel (o entra a entel.cl → Mi Entel Hogar) con tu RUT y tu clave.','Busca tus boletas.','Descarga la del último mes en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Entel: +56 9 3407 2243.','Pide la boleta del hogar y valida tus datos (tu RUT).','Te la manda por el chat.')]},
      {n:'Claro hogar',w:[
        {t:'En la app Mi Claro',s:['Abre la app Mi Claro (Chile) e inicia sesión.','Elige tu servicio Hogar y busca tus boletas.','Descarga la del último mes en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de Claro: +56 9 7900 0000.','Pide la boleta del hogar y sigue el menú.')]},
      ...['Mundo','GTD'].map(n=>({n,w:[{t:`En la sucursal virtual de ${n}`,s:[`Entra a la página oficial de ${n} → sucursal virtual (o a su app) con tu RUT.`,'Busca tus boletas.','Descarga la del último mes en PDF.']}]})),
    ],
    luz:[
      {n:'Enel (Santiago)',w:[
        {t:'En la Sucursal Virtual de enel.cl',l:'https://www.enel.cl',s:['Entra a enel.cl → Sucursal Virtual. Si no tienes cuenta, regístrate con tu RUT, tu número de cliente y el número de tu última boleta (están en la boleta).','Busca "Copia de boleta".','Descárgala en PDF.']},
        {t:'En la app Enel Clientes Chile',s:['Descarga la app Enel Clientes Chile.','Registra tu número de cliente (una sola vez).','Abre tu boleta y descárgala.']},
        lgWa('Escribe "Hola" al WhatsApp de Enel: +56 9 9444 7606.','Pide la copia de tu boleta y da tu número de cliente.','Te la manda por el chat.'),
        {t:'Si no tienes el número de cliente',s:['En enel.cl, en "Buscar número de cliente", lo encuentras con tu dirección.']}]},
      {n:'CGE',w:[
        {t:'En la Oficina Virtual de cge.cl',l:'https://www.cge.cl',s:['Entra a cge.cl → Oficina Virtual (o a la app CGE 1click) y regístrate con tu número de cliente (arriba a la derecha en la boleta).','Busca tus boletas.','Descarga la del último mes en PDF.']},
        lgWa('Escribe "Hola" al WhatsApp de CGE: +56 9 8956 8479.','Pide la copia de tu boleta y da tu número de cliente.','Te la manda por el chat.')]},
      ...['Chilquinta','Saesa','Frontel'].map(n=>({n,w:[{t:`En la sucursal virtual de ${n}`,s:[`Entra a la página oficial de ${n} → sucursal virtual (o a su app) y regístrate con tu número de cliente (está en la boleta).`,'Busca tus boletas.','Descarga la del último mes en PDF.']}]})),
      {n:'Otra empresa',w:[
        {t:'En la sucursal virtual de tu empresa',s:['Mira el logo de tu boleta de luz: esa es tu empresa.','Entra a su página oficial → sucursal virtual con tu número de cliente.','Descarga la boleta del último mes en PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    agua:[
      {n:'Aguas Andinas (Santiago)',w:[
        {t:'En la Oficina Virtual o la app Aguas Andinas',l:'https://www.aguasandinas.cl',s:['Entra a aguasandinas.cl → Oficina Virtual (o a la app Aguas Andinas) y regístrate con tu número de cliente (con el dígito verificador, está en la boleta).','Ve a tus boletas.','Descarga la del último mes en PDF.']}]},
      ...['Essbio','Esval','Aguas del Valle','Nuevosur','Aguas del Altiplano','Aguas Antofagasta'].map(n=>({n,w:[{t:`En la oficina virtual de ${n}`,s:[`Entra a la página oficial de ${n} → oficina virtual (o a su app) y regístrate con tu número de cliente (está en la boleta).`,'Busca tus boletas.','Descarga la del último mes en PDF.']}]})),
      {n:'Otra empresa',w:[
        {t:'En la oficina virtual de tu empresa de agua',s:['Mira el logo de tu boleta de agua: esa es tu empresa.','Entra a su página oficial → oficina virtual con tu número de cliente.','Descarga la boleta del último mes en PDF.']},
        lgWa('Busca el WhatsApp oficial de tu empresa: está en el recibo o en su página oficial (no lo busques en grupos ni en Google).','Pide la copia de la factura con tu número de cuenta o de contrato.')]},
    ],
    gas:[
      {n:'Metrogas (Santiago)',d:'Gas de red. El de cilindro no sirve.',w:[
        {t:'En la app Mi Metrogas o la sucursal virtual',l:'https://www.metrogas.cl',s:['Descarga la app Mi Metrogas (o entra a metrogas.cl → sucursal virtual) y regístrate con tu número de cliente.','Busca tus boletas.','Descarga la del último mes en PDF.']}]},
      {n:'Gasco (con medidor)',d:'Solo la boleta del medidor: la de cilindro no sirve.',w:[
        {t:'En la sucursal en línea de Gasco',l:'https://front.gasco.cl/documento-electronico',s:['Entra a la sucursal en línea de Gasco (si no tienes cuenta, regístrate con tu RUT).','Ve a "Descarga de Documento Electrónico" y escribe el número de la boleta.','Descárgala en PDF.']}]},
      ...['GasValpo','GasSur'].map(n=>({n,w:[{t:`En la sucursal virtual de ${n}`,s:[`Entra a la página oficial de ${n} → sucursal virtual con tu número de cliente.`,'Busca tus boletas.','Descarga la del último mes en PDF.']}]})),
    ],
    banco:[
      {n:'BancoEstado',d:'La cartola de la CuentaRUT no sale cada mes: sale cada tantos movimientos. Mirá que la fecha sea de los últimos 3 meses.',w:[
        {t:'En la Banca en Línea',l:'https://www.bancoestado.cl',s:['Entra a bancoestado.cl → Banca en Línea con tu RUT y tu clave.','Elige tu CuentaRUT (o tu cuenta) y busca "Cartola".','Descarga la última en PDF.']},
        {t:'Que te llegue por correo',s:['En la Banca en Línea, en el menú de la CuentaRUT, elige "cartola por e-mail".','Te llega sola al correo cada vez que se completa.']}]},
      {n:'Bci',d:'La cartola sale cada 120 movimientos, no cada mes: mirá la fecha.',w:[
        {t:'En la app Bci',s:['Entra a la app Bci con tu clave de internet.','Toca los tres puntos a la derecha de tu cuenta → "Buscar mi cartola histórica".','Elige el año y el mes y descárgala.']},
        {t:'En bci.cl',l:'https://www.bci.cl',s:['Entra a bci.cl → Banco en Línea con tu RUT y tu clave.','"Mi Banco" → "Mi Cuenta" → tu cuenta → "Cartola Histórica".','Elige el año y descárgala.']}]},
      {n:'Banco de Chile',w:[
        {t:'En la app Mi Banco o el Banco en Línea',l:'https://www.bancochile.cl',s:['Entra a la app Mi Banco (o al Banco en Línea de bancochile.cl) con tu RUT y tu clave.','Elige tu cuenta y busca "Cartola" (o el estado de cuenta de tu tarjeta).','Descarga la última en PDF.']}]},
      ...['Santander','Scotiabank','Itaú','Banco Falabella','Banco Ripley','Tenpo','Mach','Mercado Pago'].map(n=>({n,w:[{t:'En la app o la web',s:[`Entra a la app de ${n} (o a su página) con tu RUT y tu clave.`,'Elige tu cuenta o tu tarjeta y busca "Cartola" o "Estado de cuenta".','Descarga la última en PDF. Tiene que tener tu nombre y tu dirección.']}]})),
    ],
    rsh:[
      {n:'Registro Social de Hogares',d:'Solo si ya está en el Registro Social de Hogares: inscribirse tarda.',w:[
        {t:'En la Ventanilla Única Social',l:'https://www.ventanillaunicasocial.gob.cl',s:['Entra a la Ventanilla Única Social con tu RUN y tu ClaveÚnica.','Toca "Descargar mi Cartola Hogar".','Te queda el PDF con la dirección de tu hogar.']},
        {t:'En registrosocial.gob.cl',l:'https://www.registrosocial.gob.cl',s:['Entra a registrosocial.gob.cl → "Obtener cartola".','Escribe tu RUN y tu ClaveÚnica y toca "Continuar".','Toca "Descargar cartola RSH".']},
        {t:'Si no tienes ClaveÚnica',s:['Pídela en el Registro Civil o en ChileAtiende con tu cédula: te llega un código de activación al correo.','Actívala en claveunica.gob.cl/activar con tu RUN y el código.']}]},
    ],
    cert:[
      {n:'Junta de vecinos o unión comunal',d:'No es por internet. Cuesta entre $1.000 y $4.000. Carabineros y ChileAtiende no lo dan.',w:[
        {t:'En la junta de vecinos de tu barrio',s:['Ve a la junta de vecinos de tu barrio (o a la unión comunal) con tu cédula.','Pide un certificado de residencia.','Te lo dan en el momento o en pocos días.']}]},
      {n:'Notaría',w:[
        {t:'Declaración jurada de domicilio',s:['Ve a una notaría con tu cédula.','Pide una declaración jurada de domicilio.','Te la dan en el momento.']}]},
    ],
  },
};
