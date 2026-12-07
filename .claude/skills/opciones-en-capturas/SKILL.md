---
name: opciones-en-capturas
description: Usar antes de cualquier cambio visual grande en Vitalis (una pantalla nueva, rehacer una sección, otra estética) o cuando el dueño pide "mostrame opciones": armar dos o tres variantes, sacarles capturas y que él elija antes de construir.
---

# Mostrarle opciones en capturas

El dueño elige mirando: descartó un rediseño hecho sin consultar, y casi todo lo que hoy se ve lo eligió entre capturas (Revolut, Hack The Box, la C de banking, la B de la previa…).

1. **Leer** `docs/claude/diseno.md` y el archivo de la parte. Lo que ya descartó no vuelve como opción.
2. **Armar 2 o 3 variantes que de verdad sean distintas** (otra forma de ordenar la pantalla, no el mismo diseño con otro color). Siempre pensando en los agentes: una acción clara, palabras simples, botones grandes.
3. **Hacerlas sobre la app de verdad, con la base de prueba**, sin tocar el código todavía: inyectar CSS/HTML en la página (`add_style_tag`, `evaluate`) o, si hace falta, una maqueta HTML con el CSS de la app. Datos creíbles, sin nombres de clientes.
4. **Capturas** con `test/capturas.py` (ver el ejemplo de arriba del archivo): `sesion(fake_at=…)`, `entrar(nombre, pin, ancho=…)`, `foto(página, nombre, selector)`. En noche (el tema de todos) y, si importa, también angosto (~800 px: muchos tienen Vitalis a media pantalla al lado del CRM). Mirarlas con Read antes de mandarlas: nada cortado ni encimado.
5. **Mandarlas** (SendUserFile, juntas) y preguntar con AskUserQuestion: una opción por variante, con una línea de qué tiene de distinto; la que recomendás primero, con "(recomendada)".
6. **Construir solo la elegida**, con sus pruebas. En `docs/claude/<parte>.md` anotar qué eligió, entre qué, y sus palabras ("eligió la B entre tres…"), así no se vuelve a proponer lo descartado.
