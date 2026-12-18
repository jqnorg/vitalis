# Cada nombre es un perfil

El dueño, 18/12/2026, mirando "quién vende en el piso": **"acá se hace mención a los usuarios pero no son clickeables."** Y enseguida: **"tiene que ser como una red social. cada mención a un nombre es un perfil."** (Un rato antes había pedido: "Quiero que cada vez que un usuario sea mencionado, se pueda clickear para ver su ficha.")

## La regla
Donde Vitalis dibuja a una persona (su foto con el nombre, o el nombre solo en una frase), se toca y abre **su perfil** (`openProfile`, `social.js`). El perfil ya tiene los botones para lo demás: toque · mate · mensaje · "ver ficha" (team leader) o "ver sus ventas" (agente).

## Cómo está hecho
- `pfA(uid)` (`ui.js`): los atributos que vuelven tocable a lo que ya dibuja a la persona (` data-prof="…" role="button" tabindex="0" title="Ver su perfil"`). Se agregan al `span`/`b`/`li` que ya estaba: no cambia el dibujo. `nmB(uid, html)` envuelve un nombre suelto en un `span` con eso.
- `profOk(uid)`: tiene perfil quien es de la mesa (`members`) o figura en todo el piso (`pisoPpl`, si la base lo tiene). **Sin perfil** (queda como texto): Vitalis, alguien de una mesa anterior (`oldPeople`), un director visto desde el piso. **El director no abre ningún perfil** (`profOk` y `openProfile` lo cortan: mira, no da toques ni escribe).
- El clic es uno solo para toda la app (`[data-prof]` → `openProfile`, al final de `social.js`), y también Enter/espacio cuando no es un botón. El estilo: `[data-prof][role="button"]` en `style.css` (manito y morado al pasar; sin subrayado).
- **Lo compartido**: `data-prof` pasa la limpieza de las tarjetas (`share.js`), así un nombre dentro de una tarjeta del chat también abre su perfil.

## Dónde quedó puesto (18/12/2026)
Tablas con `eq-who` / `who-cell`: quién vende (mi mesa y el piso), home (la mesa hoy), hoy y llamadas, análisis y coaching, gerencia, radar, knowledgebase, usuarios, amigo invisible, quién leyó un mensaje. Nombres sueltos: la columna vendedor/agente de ventas y de leads, agendas de la mesa, historial, mate y toques, tareas ("de …"), "va primero con", "quien mejor lo hace ahí", "actualizado por".
En el chat: el autor (también el de otra mesa en todo el piso), el **`@nombre`** (`atWho`/`atOpen`, `chat.js`: ahora abre el perfil y no la ficha; en todo el piso busca entre todos los del piso; con dos que se llaman igual pregunta "¿de quién?", con su mesa al lado) y **el nombre que escribe Vitalis** ("🔥 Camila Ro hizo un FTD": `nmLinks`, solo en mensajes del bot, busca el nombre completo entre la gente de la mesa de ese Vitalis).

## Dónde no, y por qué
- **Nunca la fila entera** (el dueño, 18/12/2026, sobre "quién vende": "el perfil se abre tocando en cualquier lugar de la fila. yo quiero que se abra solo tocando en su foto de perfil + nombre"): en una tabla de personas se toca **solo la foto y el nombre**. Se sacó el clic de fila de "quién vende" (`trafico.js`) y de "agentes" de análisis (`analisis.js`).
- Para el team leader, en sus tablas de trabajo la foto y el nombre abren **la ficha** de una (`button.eq-who.lnkp[data-act="ficha"]`: "quién vende" de su mesa, llamadas, gerencia, la mesa) y en "agentes" de análisis eligen al agente (`data-anwho`). Las filas de mesas (`tr[data-pm]`) y de campañas (`tr[data-lmk]` en qué filtrar) no son personas: siguen tocándose enteras.
- Donde el nombre **es para elegir** (casillas de a quién mandarle una tarea, un grupo, descuentos, el selector de "yo"), el menú del `@`, los resultados del buscador, la lista de chats, y los avisos que se van solos (toasts).
- La entrada y el bloqueo (todavía no hay sesión).

## El perfil de alguien de otra mesa (`pisoPerfil`, `mesas.js`)
Hasta hoy "a los de otra mesa no se les abría el perfil" (el 18/12 el dueño no había elegido "también la ficha"). Con este pedido se abre **un perfil del piso**, con lo mismo que ya se veía entre mesas y nada más:
- nombre, rol y su mesa (`mesaChip`); hoy · esta semana · el mes (FTDs y cuántos late); puesto en su mesa y en el piso; último FTD y total; FTDs de los últimos 14 días (new y late). De un team leader sin ventas: los FTDs de su mesa en el mes y el puesto de la mesa.
- dos botones: **"mensaje"** (abre el privado entre mesas, `mesas.md`; el dueño, 18/12/2026: "Necesito poder enviar mensage cross-mesa") y **"ver su mesa"** (todas las mesas, con la suya elegida). Si la base todavía no tiene los privados entre mesas (`dmPisoOk()`), en vez de "mensaje" va **"escribirle en todo el piso"** (deja `@Nombre ` listo en el chat de todo el piso).
- **Nunca**: montos, leads, CR, sueldo, turnos, agenda, toque, mate ni ficha (el privado sí: el botón "mensaje"). Abajo lo dice: "de otra mesa se ven los FTDs. lo demás es de cada mesa." **Sin foto** (las fotos se subieron para la mesa; si el dueño las quiere en todo el piso, se abre aparte).
- La base: `piso_perfil(uid, d1, d2)` (`supabase/perfil_piso_20261218.sql`), solo para quien está `on_floor()`, hasta 45 días, sin bots ni directores ni mesas dadas de baja. Devuelve `days` (FTDs y lates por día), `total`, `last`, `mes`, `pos_mesa`/`de_mesa`, `pos_piso`/`de_piso`, `mesa_mes`, `mesa_pos`, `mesas`. Liviana: las ventas de esa persona por el índice `(user_id, date)` y las del mes del piso.
- **La app se fija si existe** (`pisoPfHay`, `pisoPfProbe`): mientras la base no tenga `piso_perfil`, los nombres de otra mesa quedan como texto. Pregunta con un pedido liviano (mi propio perfil) al entrar y, si no está, cada media hora como mucho; cuando está, queda anotado en la compu (`local` 'pisoPf1') y no pregunta más. Si un pedido falla, el perfil abre igual con nombre, rol y mesa, y dice "ahora no puedo traer sus números". Se guarda 5 minutos por persona (`pisoPf`, `LM_TTL`): no se pide de nuevo al reabrir, y se vacía cuando Vitalis anota un FTD en el piso. La foto es siempre las iniciales (no `avatar(nombre)`, que podría poner la de un compañero que se llame igual).
- Su dirección es la misma (`?perfil=<id>`, `rutas.js`); pegada por alguien que todavía no sabe quién es, abre solo si la base lo conoce.
- **Quién es quién, al día**: si aparece alguien que la compu no conoce (en "quién vende en el piso" o escribiendo en el chat: entró hoy a otra mesa, o es el Vitalis de una mesa que hizo su primera venta), `pisoPplLoad(true, uid)` lo pide ya, una vez por persona (`pisoNoSe`); si justo hay un pedido en curso, hace otro al terminar. Sin un desconocido nuevo, sigue el tope de un pedido forzado por minuto.

## Cosas a saber
- **Escape cierra el perfil** (18/12/2026): una ventana sin campos ni botón principal no tomaba el foco y Escape no la cerraba; ahora el foco entra a la ventana igual (`modal()` en `ui.js`, `box.focus()`).
- "Escribirle en todo el piso" deja `@Nombre`, y el `@` avisa por el primer nombre (`mentionsMe`): si en el piso hay dos Camilas, a las dos les llega "te nombró". Ya era así con el menú del `@`; si molesta, se afina.
- `piso_perfil` no dice si la persona está de baja (entre mesas eso no se ve).

## Pruebas
`sql.test.mjs` ("el perfil de alguien de otra mesa"), `e2e.py` (el @, el autor de otra mesa, el nombre que escribe Vitalis, "quién vende en el piso", el team leader de otra mesa con el teclado; captura `z7c_perfil_otra_mesa.png`).
