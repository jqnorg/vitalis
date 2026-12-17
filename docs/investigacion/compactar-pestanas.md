# Compactar pestañas: investigación del 17/12/2026

El dueño (17/12/2026): "Necesito que realmente hagas un análisis y una investigación rigurosa para compactar pestañas, que haya menos lugares para buscar información pero que siga estando todo disponible. Porque ahora mismo siento Vitalis como un laberinto."

Esto es solo investigación: **no se cambió nada de la app**. Lo que se construya sale de acá, de a un paso, con capturas antes (skill `opciones-en-capturas`).

## Cómo se hizo
- Cinco lecturas completas del código y los docs, una por parte: pantallas del día, la mesa y análisis, utilidades (banking, docs, knowledgebase, cuestionario, snippets), la extensión, y la historia de decisiones (los 284 commits y las versiones viejas de `CLAUDE.md`).
- La app andando sobre la base de prueba (`test/server.mjs`, lunes 30/11/2026) con admin, team leader y agente: cada vista medida (solapas, selectores, tarjetas, botones, alto en pantallas) a 1440 px y a 800 px.
- Una consulta a las estadísticas de la base real (`pg_stat_user_tables`: no recorre tablas) para ver qué partes reciben escrituras.
- Lo que no se pudo medir: **qué pantallas abre la gente**. Vitalis no lo registra.

## El diagnóstico en una línea
Vitalis no tiene demasiada información: tiene **la misma información en demasiados lugares, cada uno con su propio selector**. Está ordenado por "cosa con nombre" (cada pedido se volvió un lugar), no por la pregunta que alguien se hace.

## Los números de hoy
| Qué | Cuánto |
|---|---|
| Botones del menú | 14 (home · yo · la mesa · Almendra · agenda · tareas · chat · amigo invisible · banking · docs · knowledgebase · cuestionario · turnos · sueldo), más ajustes · ayuda · salir bajo el nombre |
| Pantallas | 27 para team leader y admin, 24 para el agente |
| Solapas | 18: la mesa 8 (5 el agente), yo 3, banking 3, chat 2, ajustes 2 |
| Ventanas (modales) | unas 40; la ficha del agente, sola, tiene 6 pestañas |
| En la barra de arriba | hasta 11 cosas |
| La extensión sobre el CRM | 4 superficies en la misma página (panel abajo a la derecha, mini ficha abajo a la izquierda, aviso chico, tarjetas arriba a la derecha), más el popup, la ventanita y la notificación |
| Ayuda `?` | 3.550 palabras en 27 secciones, sin buscador y con rutas viejas |
| Buscadores | 8 locales que no se cruzan; ninguno global |

Pantallas más largas (alto medido, en pantallas de 920 px): sueldo 4,0 · equipo 3,8 · cuestionario 3,7 · ajustes 3,6 · historial 3,5 · ventas 3,0 · home del team leader 2,5.

A media pantalla (800 px, como la usan muchos al lado del CRM), "la mesa" tiene **cinco niveles de controles antes del primer número**: el menú que se corre de costado (se ven 7 de 14), las 8 solapas, el período, "ver por" y el país. Ocupan más de la mitad de la primera pantalla.

## La misma pregunta, en cuántos lugares
| Pregunta | Lugares | Dónde |
|---|---|---|
| ¿Cómo va cada agente? | ~17 (team leader) | hoy: Manager, "la mesa hoy" de home, equipo "llamadas de hoy" · ayer: home · semana: análisis, gerencia, ficha · mes: equipo (ranking, tabla, pronóstico, curva), gerencia, la mesa por agente, ficha, perfil · todo: historial, ventas, leads |
| ¿Cómo va la mesa? | 13 | barra, "tu estado" del menú, previa, Almendra, home (dos tarjetas), Manager, la mesa, equipo, gerencia, historial, ventas, el piso, cierre |
| ¿Qué campaña, afiliador o país rinde? | 13 | con news y conversión: la mesa, gerencia "lead quality", Almendra, la ventana de la campaña · solo FTDs: filtros, ventas, radar, el piso, historial, análisis, ficha · solo hoy: el 🔥, la previa |
| ¿A qué hora rinde cada país? | 10 | radar, filtros, la mesa por día, el piso, Almendra, el 🔥, historial, análisis, ficha, agenda |
| Agendas vencidas | 9 | barra, número del menú, agenda, avisos, Manager, home del team leader, "agendas de la mesa", ficha, cierre |
| "Hoy" (ventas · conversión · llamadas) | 8 | "tu estado", mi turno, tu mes, cierre, ficha, perfil, Manager, equipo |
| FTDs del mes y bono | 7 | barra, "tu estado", tu mes, sueldo, perfil, ficha, historial |
| ¿Cómo vengo yo? | 6 pantallas | tu mes (mes fijo), historial (todo), análisis (semana), ficha (día · semana · mes), perfil, sueldo |
| Una duda de pago | hasta 6 campos | descripción del método, notas del procesador, fotos del procesador, pasos del banco, fotos del banco, guía del knowledgebase; en 3 solapas de banking y otra sección |
| Callar avisos | 5 | "con sonido" y "no molestar" (ajustes, solo team leader), silencio social (mate y toques), silencio por chat, Almendra (popup de la extensión), permiso de Chrome |
| Marcar el turno | 4 | pastilla de la barra, acciones de home, mi turno, turnos |

Además:
- **Las 8 solapas de la mesa tienen 7 selectores de período distintos** y ninguno se comparte: hoy·ayer·semana·mes (la mesa) · semana·mes (el piso) · mes (equipo) · hoy·sem 1..n·mes (gerencia) · 10 opciones (ventas) · hoy·semana·mes·todo (leads) · hoy·3·7·14·30 días (filtros) · ninguno (radar). Cambiar de solapa cambia de período sin avisar.
- **La conversión se calcula de varias maneras** según dónde se mire (mismo día; mismo día o después; solo los news de hoy; sobre news en el embudo; "de cada 10" en Almendra). El mismo afiliador puede mostrar números distintos.
- **Cuatro listas de países distintas** (banking 7, docs 7 con Brasil y sin Panamá, cuestionario 23, nacionalidad 40) y el país se elige de nuevo en cada sección.
- **Configurar, ver el efecto y apagar casi nunca están en el mismo lugar**: mis avisos (ajustes → tarjetas en el CRM), orden de líneas (home → CRM → popup), estación (CRM → popup → equipo), snippets (ajustes → cualquier página).
- **Nombres**: "yo" / "por agente" / "tu mes" / "tu rendimiento" / "análisis" nombran casi lo mismo; "perfil" y "ficha" son dos ventanas para la misma persona; el botón del ID dice "ver la ficha" y solo copia el ID.

## Cómo se llegó hasta acá
- En un mes el menú cambió de forma siete veces: plano de 13 → 7 categorías → plano de 16 → 7 con solapas → 12 → 13 → 14.
- El 27/11/2026 el dueño ya lo había dicho: **"hay demasiada información distribuida por muchos lugares y rol-dependiente"** (de ahí salió la Bandeja, que se borró el mismo día). Esa cita se perdió de los docs al partir `CLAUDE.md`; está en el commit 4d26f07.
- En 30 días se crearon 15 entradas de menú y se sacaron 6.
- Desde el menú que eligió el 2/12/2026, de unos 33 pedidos, la mitad terminó en un lugar nuevo (2 secciones, 1 botón, 1 solapa, 1 pastilla, 2 ventanas, unas 8 tarjetas).
- Cada vez que la opción era "tarjeta en home" o "lugar propio", eligió lugar propio (el 🔥, amigo invisible, el piso; Almendra lo pidió así).
- Hay regla para lo descartado ("no vuelve") pero **no hay regla para lo que queda redundante**: radar, filtros, ventas, historial, análisis, equipo y gerencia conviven con la mesa, Almendra y la ficha, que llegaron después y responden lo mismo.

## Qué se usa (indicio, no medida)
Escrituras en la base real desde que arrancaron sus estadísticas (unas dos semanas, calculado por las llamadas; el dato no dice la fecha exacta):

| Mucho | Poco | Nada |
|---|---|---|
| chat: 2.642 mensajes, 125 reacciones, 73 audios · turnos: 94 jornadas, 260 cambios · amigo invisible: 66 mensajes | agenda: 19 agendas nuevas en toda la mesa · cierres del día: 18 · fallas de pago: 8 · efectivo: 5 · mínimo y anuncio de campañas: 3 · tareas: 2 · snippets: 1 · encuestas: 1 | coaching · registro de accesos · ajustes de sueldo · comentarios de leads · votos de guías |

Esto mide lo que la gente **carga**, no lo que **mira**: la mesa, banking o las guías pueden abrirse mucho sin dejar rastro. Para decidir con datos falta contar qué pantalla abre cada rol.

Un dato que importa para el propósito: traer lates depende del "buen seguimiento de los agendados" y la mesa entera agendó 19 veces en ese tiempo.

## Errores encontrados de paso
1. **El botón "ayuda" del menú no abre la ayuda: le pide ayuda al team leader.** Confirmado en la app de prueba. En `actions.js`, `ACT` tiene `ayuda` dos veces (gana `pedirAyuda`). La ayuda solo abre con la tecla `?`.
2. La ayuda tiene rutas viejas (teclas "1–7", "utilidades → cuestionario", lo que muestra la mini ficha).
3. Probables, sin probar: el botón del ID en historial ("ver la ficha") copia el ID y además abre la ficha de quien mira; el admin ve "¿qué pasó ayer?" en versión agente (`tlView()`), aunque `pantallas.md` dice que ve la de la mesa; "RMO por día" dice "tocá" y solo responde al mouse.
4. Restos: `hmAhora`, `cmData().al` (avisos que la web ya no muestra), nueve contadores escondidos que se siguen calculando, `mesaHero`/`mesaSide` sin camino, `bkSeg`, `bkTile`, `trCalc`, `newClock`, fotos de fallas que se suben y no se muestran. `README.md` y `PROPUESTAS.md` están desactualizados.

## La propuesta
**Una regla: cada pregunta tiene un lugar principal.** Los demás lugares pueden mostrar el número, pero llevan ahí; no lo vuelven a armar con otro selector.

Resultado: de 14 botones a 8, de 27 pantallas a unas 19, de 18 solapas a unas 14, y cada pregunta de la tabla de arriba con un solo lugar. Nada se borra: todo queda a la vista en su lugar principal.

### Paso 0 · Sin mover nada (riesgo bajo)
- Arreglar el botón de ayuda y sus rutas viejas.
- **Un solo selector de período, igual en todas las pantallas** (día · semana · mes, con ‹ ›), que se conserva al cambiar de solapa.
- **El país se elige una vez** y vale para banking, docs y las guías.
- **Un buscador arriba** (hoy la tecla `/` lleva a ventas): una persona → su ficha; "nequi" → cómo paga, su guía y cómo bajar el extracto; una campaña → su ventana; "sueldo", "RMO", "target" → su pantalla.
- Nombres: una sola palabra para la persona ("ficha"); el botón del team leader lleva a donde dice.
- Volver de una guía a banking sin perder lo elegido.
- Borrar los restos.

### Paso 1 · "yo" es la ficha
La ficha (17/12/2026) ya tiene día · semana · mes con ventas, turnos, agenda, leads y tareas. Pasa de ventana a página y absorbe "tu mes", "historial", "análisis" y "turnos": resumen · ventas · turnos · la semana (análisis y coaching). Para el team leader, "por agente" es esa misma página con el selector de persona. El perfil queda como la tarjeta chica al tocar un nombre.
- De 6 pantallas para "cómo vengo yo" a 1. Sueldo puede quedar como botón o entrar como solapa que solo ve cada uno.

### Paso 2 · La mesa: de 8 solapas a 3
- **números**: la mesa de hoy con "ver por" agente · campaña · afiliador · país · **venta por venta**. Absorbe ventas, leads y los rankings, FTDs por día y pronóstico de equipo y gerencia.
- **qué filtrar**: filtros, radar y el piso en una página (qué campaña, a qué hora, qué vende el resto). Es lo que abre "ver todo" del 🔥.
- **equipo** (team leader y admin): lo que se gestiona: targets, descuentos, mínimo de llamadas, orden de líneas, estación, gente.
- Gerencia sigue siendo la página del director.
- A decidir por el dueño: **el piso lo eligió como solapa propia el 10/12/2026**; acá entra como bloque de "qué filtrar".
- "Llamadas de hoy" de equipo repite el Manager de home: queda uno solo.

### Paso 3 · "con el lead": de 4 botones (y snippets escondido) a 1
Banking, docs, knowledgebase, cuestionario y snippets son para el mismo momento. Un botón con el país elegido una vez y el buscador: cómo paga · documentos · guías · cuestionario · snippets.
- En banking el agente ve solo "¿cómo paga?"; procesadores y bancos pasan a ser "editar" para quien carga.
- El cuestionario queda al lado de docs, no adentro (lo pidió el 2/12/2026).
- Este paso mueve más costumbre (las teclas 5, 6, 8 y Q no cambian). Es el último, o se queda en la versión corta del paso 0.

### Paso 4 · Avisos y ajustes
- Una tarjeta "avisos" con todo lo que suena o aparece (hoy en 5 lugares, uno en el popup de la extensión).
- El sueldo se configura en sueldo (hoy mitad en ajustes, con dos notas que se contradicen y dos fechas de inicio).

### Lo que no se propone
- Juntar agenda y tareas en una lista: se parece a la Bandeja (27/11/2026, "Borremos lo de bandeja").
- Campañas como sección, la Cola, la sección Cliente, "para hacer ahora".
- Tocar la fila home · yo · la mesa, el botón de Almendra, "tu estado", el 🔥, ni las teclas.

### Para que no vuelva a crecer
- Cada pedido nuevo dice **a qué lugar existente entra y qué reemplaza**; un lugar nuevo solo si ninguna pantalla responde esa pregunta.
- Un tope: 8 botones en el menú, 4 solapas por sección.
- Contar qué pantalla abre cada rol (un contador chico por persona y por día: la base anda justa) y revisarlo antes de cada paso.

## Lo que cualquier cambio respeta
Capturas antes de construir · lo descartado no vuelve · el mínimo y qué ve en el anuncio no se sacan de donde estén · "lead", nunca "cliente" · todo en minúscula · el selector de partes, grande y visible · las teclas de antes no cambian · el sueldo es privado, lo laboral de otro solo lo ve el team leader y los de arriba · la app nueva se fija si existe lo nuevo de la base · medir la carga antes de juntar muchas consultas en una página (la base se cayó dos veces el 16/12/2026).
