# Amigo invisible

Leelo antes de tocar: `amigo.js`, `#v-amigo`/`#navAi` en `body.html`, `.ai-*` en `style.css` y `gift_*` en `vitalis.sql` (también solo en `supabase/amigo_invisible_20261208.sql`).

## Qué pidió el dueño
- 8/12/2026: "Podes hacer un mini sistemita especial para estas fechas para el amigo invisible del equipo?"
- Se le mostraron tres capturas: **A** una tarjeta arriba del home, **B** una sección propia (a quién le regalás, sus ideas, tus ideas, cuenta regresiva, quiénes participan) y **C** la B más mensajes anónimos. **Eligió la C**, y que **"se anotan con un botón"** (no entra toda la mesa sola).
- Después: **"agregá también lo de la lista de deseos"** (en la C no se veía): cada uno arma una lista, un deseo por renglón con el link de la tienda si quiere.
- **No eligió** (las dejó sin marcar; no se hicieron): el aviso fijo en el home, mostrar al final quién le regaló a quién y las parejas que no se pueden tocar. El monto y el día no los dijo: los carga el organizador en la app.

## Cómo funciona
- **Quién lo ve**: el botón "amigo invisible" del menú (debajo de chat) sale si la base lo tiene (`aiOk`) y hay uno armado en la mesa, o si sos team leader o admin entre el 15/11 y el 10/1 (para armarlo) (`aiVisible`, `aiSeason`). El director no. Queda hasta una semana después del día de entrega (`gift_cur`).
- **Armarlo** (team leader o admin, `gift_open(amount, day)`): monto tope y día de entrega; "cambiar monto o día" después. A la mesa le llega un aviso una sola vez ("se armó el amigo invisible…", `aiNote` con `local` `aiN`) si no se anotó.
- **Anotarse** (`gift_join`): "me anoto" hasta que se sortea; "no voy a participar" para bajarse (pregunta antes: se borra la lista de deseos). El organizador ve quiénes faltan ("sin anotarse").
- **Lista de deseos** (`gift_wishes(items)`, `gift_people.wishes` = `[{t, url}]`): hasta 10, un deseo por renglón (120 letras) y un link opcional que tiene que empezar con `http(s)://` (lo revisan la app y la base). Enter o "guardar mi lista" guarda; el botón se pone violeta si hay algo sin guardar (`aiDirty`). La mesa ve solo quién ya armó su lista (✓), no qué pidió.
- **Sorteo** (`gift_draw`, **mínimo 4**: con 3, en un círculo, a quien le regalás te dice quién te regala —el que queda— y se sabría todo; lo vio el revisor): un solo círculo al azar (nadie se toca a sí mismo ni dos se regalan entre ellos). Solo entran los anotados que siguen en la mesa (`gift_can(u, team)`): quien se pasó a otra mesa no figura ni entra. **Nadie ve las parejas, ni el organizador**: ninguna tabla se lee directo (`gift_people`, `gift_pairs`, `gift_msgs` sin permisos); todo sale de `gift_state()`, que a cada uno le da solo a quién le regala, con su lista. "Volver a sortear" (`gift_undraw`, con confirmación) borra parejas y mensajes y vuelve a abrir para anotarse (así se suma alguien tarde); a quien lo tenía destapado se le vuelve a esconder y lo que estaba escribiendo se va (`aiLoad` mira `drawn_at`). Anotarse y mandar un mensaje esperan a un sorteo que está pasando (`for update` / `for share` sobre el evento).
- **A quién le regalás**: escondido ("tocá para ver", `aiOpen`) para que nadie lo vea de reojo; se vuelve a esconder al salir de la sección (`aiHide` en `go`). Destapado: nombre, su lista de deseos y la conversación.
- **Mensajes anónimos** (`gift_send(to_giftee, txt)`, hasta 500 letras, 30 cada 10 min): le escribís a quien te tocó sin que sepa que sos vos y le respondés a quien te regala sin saber quién es (la conversación se guarda por pareja; `gift_state` nunca devuelve quién regala). Leído: `gift_read` (lo de quien te regala al verlo; lo de a quién le regalás al destaparlo). Lo no leído va en el número del menú (`#nbAi`).
- **En vivo**: canal propio `vitalis-ai-<uid>` (no toca el de siempre): `gift_events` (la mesa: se armó, alguien se anotó, se sorteó; `rev` sube con cada cambio) y `gift_nudge` (solo a quien le escribieron, sin quién ni qué) → `aiLoad`. Aviso "🎁 Tu amigo invisible te escribió" / "Te respondió a quien le regalás" si no estás mirando la sección. Al arrancar `aiInit` (una consulta); el canal y `aiLoad` en la puesta al día completa (`catchUp`) solo en diciembre o con uno armado (`aiWant`). La ayuda (`?`) tiene su bloque solo cuando se ve la sección.
- Lo que escribís (la lista, los mensajes) no se pierde cuando la sección se redibuja (`aiDraft`, `aiPaint` compara el HTML y devuelve el foco).

## Ojo
- **La base**: `supabase/amigo_invisible_20261208.sql` (re-ejecutable, no borra nada). El 8/12/2026 el conector de Supabase canceló solo cuatro veces la confirmación: quedó para que el dueño la apruebe o la pegue en SQL Editor → Run. Hasta entonces la app no muestra nada (`aiOk` = false).
- "Ni el organizador" vale para la app: quien entre al panel de Supabase (Table Editor) puede abrir `gift_pairs` y `gift_msgs` y ver quién le regala a quién. Se le avisó al dueño (8/12/2026).

## Pruebas
- `sql.test.mjs` ("amigo invisible"): quién arma, días, anotarse, lista (links, máximo), nadie lee las tablas, el sorteo (círculo), el organizador no ve parejas, mensajes en los dos sentidos sin quién, el aviso en vivo solo al que corresponde, sortear de nuevo.
- `e2e.py` (antes de "privacidad"): sin la función no aparece, el director no lo ve, armar, aviso una vez, lista con link malo y bueno, bajarse (pregunta), con 3 no se sortea, sorteo entre 4, escondido/destapado, mensaje y respuesta con aviso y número en el menú, se vuelve a esconder, volver a sortear (borra y vuelve a esconder). Capturas `ai1_lista`, `ai2_mensajes`.
