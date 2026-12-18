# Todas las mesas se ven entre sí

El dueño, 17/12/2026: **"Buscar la forma de que todas las mesas nos podamos ver nuestros datos entre sí (busca no volver a hacer vitalis un laberinto de información), que sea casi una red social colectiva."**

## Qué eligió, y entre qué (18/12/2026)
Se le mostraron tres capturas (skill `opciones-en-capturas`) y cuatro preguntas:
- **A · en equipo** (la eligió): un interruptor "mi mesa · todas las mesas" adentro de equipo → la mesa. Sin sección nueva.
- **B · chat todo el piso** (la eligió también): un chat más en la lista, donde escriben todas las mesas.
- C · una tarjeta "el piso hoy" en home. **No la eligió**: no vuelve sin que la pida.
- Qué se ve de otra mesa: eligió **"mesas y agentes"**: los números de cada mesa y el ranking de agentes del piso con sus FTDs. **No eligió "también la ficha"**: la ficha de un agente de otra mesa no se abre. Desde ese mismo día, por "cada mención a un nombre es un perfil", sí se abre **su perfil del piso** (solo FTDs; `perfil.md`).
- Quién lo ve: **"todos"** (agentes y team leaders).
- Nunca se ve de otra mesa: sueldo, agenda, turnos, descuentos, leads (ni su ID), montos, ni el chat de la mesa.

## La base (`supabase/piso_20261218.sql`)
- Un solo chat `kind='floor'` ("Todo el piso"; índice único `chats_floor_one`). `on_floor()` = mi mesa está activa y no soy director. `in_chat`, `my_chats` y la política `chats_read` lo suman para todos los que están `on_floor()`. Una mesa dada de baja sale sola.
- `msg_piso_guard` (trigger en `messages`): en el piso no van avisos, encuestas, audios, fotos ni `/comandos` (`PISO: …`). Van texto, GIFs, reacciones y datos compartidos (tarjetas). `piso_no_media` (trigger en `chat_files`, `chat_audios` y `polls`) evita que quede el archivo suelto. `chat_reads_of` no devuelve nada del piso.
- `piso_people()` → `{teams:[{id,slug,name}], people:[{id,name,team_id,role,bot}]}`: quién es quién (sin directores). Igual que `piso_mesas`, solo para quien está `on_floor()`.
- `piso_mesas(d1, d2, solo_ftd)` → por mesa `ftd, late, target, reg, dep, calls, call_days, leader, agents`; `people` (hasta 80, `ftd` y `late`); `days` (FTDs por día y mesa); `resto` (ventas de `floor_sales` que no están en `sales`). `reg` y `dep` salen de una sola pasada por `crm_clients` con el índice `(team_id, reg)`: los news del período que siguen siendo de la mesa (`gone_at is null`, sin Trade24Seven) y cuántos depositaron (status, `ftd_at` o una venta de la mesa). Puede diferir un poco de "mi mesa", que cuenta solo los news con un agente de la mesa (`trMine`). Con `solo_ftd`, solo los FTDs por mesa (la franja del chat). No acepta más de 92 días ni a quien no tiene mesa.
- `sale_piso` (trigger en `sales`): una venta **de hoy** cae sola en el piso como "🔥 nombre hizo un FTD[ late][ · país]", escrita por el Vitalis de esa mesa. Sin lead ni monto. Tope: 8 por minuto.

## La app (`app/src/mesas.js`)
- **Se ofrece solo si la base lo tiene**: `pisoOk()` = existe el chat `floor` (`pisoChat()`) y no soy director.
- **equipo → la mesa**: `pisoSw()` pone el interruptor (`.lm-sw`, `data-lmm`), `lmTodas` lo recuerda mientras dure la sesión. Con "todas las mesas", `V.lamesa` llama a `pisoRender` en vez de lo suyo, con el mismo período (día · semana · mes):
  - cuatro números: FTDs del piso · tu mesa (su puesto) · depositaron · llamadas por agente;
  - **mesa contra mesa** (`#pmMesas`): FTDs, "de su target" (solo en el mes), depositaron (de los news del período, cuántos), llamadas por agente (por día). La mesa propia, marcada. Una mesa sin ventas, news ni llamadas dice "todavía no carga sus números en vitalis". **El target del piso sale solo si todas las mesas con datos tienen el suyo.**
  - **quién vende en el piso** (`#pmQuien`): los diez primeros y el resto en una fila que se abre; cada uno con su mesa (`mesaChip`). Cada nombre se toca y abre su perfil (también el team leader de cada mesa, en mesa contra mesa). Tocar una mesa (`pisoSel`) deja solo a su gente; "ver todas" vuelve.
  - **FTDs por día** (`pisoChart`, semana y mes): tu mesa contra las otras (los dos colores de siempre).
  - Caché por período (`pisoC`, `LM_TTL`); un pedido que falla no se repite hasta que venza. La dirección: `#lamesa?piso=1`.
- **chat → todo el piso** (`chat.js`, `kind==='floor'`): segundo en la lista, ícono del globo. Al lado de cada nombre, su mesa (`pisoChip`, `.ch-mesa`; la propia en morado). Arriba, la franja de hoy (`pisoHoyHTML`, `.ch-piso`: FTDs de hoy por mesa; tocarla lleva a todas las mesas en el día). El nombre de alguien de otra mesa abre su perfil del piso (`pisoPerfil`, `perfil.md`).
  - **Es callado** (decisión mía, para no llenar de avisos a nadie): no suma al número del menú (`unreadAll`), no suena ni avisa salvo que te nombren o te respondan, y los FTDs que anota Vitalis no cuentan como sin leer. Sin "quién lo leyó".
  - Sin fotos, audios ni encuestas (se esconden `#chPic`, `#chMic`, `#chPoll`), sin avisos.
  - **Compartir al piso: solo lo de "todas las mesas"** (`alPiso` en `shareModal`, `share.js`). Lo de cada mesa (ventas, sueldo, fichas, leads, campañas) no ofrece el piso como destino: el dueño eligió que eso no se ve entre mesas. En la tarjeta no sale "tu mesa" (`.pm-yo`), porque la lee gente de otra mesa. La base no puede mirar qué lleva una tarjeta: el límite lo pone la app. Si el dueño quiere compartir más cosas al piso, se abre de a una.
  - El `@` ofrece a la gente de todas las mesas, con su mesa al lado; no hay `@todos`. Los `/comandos` y `/vitalis` son del chat de cada mesa.
  - **No despierta a nadie**: un mensaje del piso no saca del modo quieto (`core.js`, el `touch()` de `messages`): las otras mesas trabajan a otras horas.
- `pisoPpl` (`core.js`): quién es quién, guardado en la compu (`local` 'piso') y pedido cada 6 horas como mucho; `memberName` e `isBot` lo usan para los de otra mesa.
- Buscador: "todas las mesas" y "chat de todo el piso" (`BQ_DEST`, `buscar.js`).

## Carga en la base
La base está al límite (`velocidad.md`). Por eso: `piso_people` una vez cada 6 horas por persona (y al entrar, si no está guardado); `piso_mesas` solo con "todas las mesas" a la vista (caché de `LM_TTL`) y la versión corta cada 5 minutos como mucho, solo con el chat del piso a la vista (un FTD nuevo la pide de nuevo solo si el chat está abierto); ni `piso_mesas` ni la franja corren en modo quieto.

**Orden al publicar** (al revés de la regla general): primero la app y, media hora después, la migración. Una pestaña con la app vieja que ya ve el chat `floor` lo muestra como un grupo más (suena y suma al menú).

## Cosas a saber
- Hoy (18/12/2026) solo Team Matías y Team Toty tienen ventas en Vitalis; las mesas que solo tienen team leader salen como "todavía no carga sus números".
- "El piso" de qué filtrar (`piso-estacion.md`) es otra cosa: los depósitos de todas las mesas que lee la estación del CRM (`floor_sales`), que no dice de qué mesa es cada venta.
- Pruebas: `sql.test.mjs` ("todo el piso"), `e2e.py` ("todas las mesas se ven entre sí": reactiva la mesa de prueba, y al final la deja como estaba).
