---
name: arreglar-error
description: Usar cuando el dueño reporta algo que anda mal en Vitalis o en la extensión ("detecté un error", "no aparece", "sale mal", una captura de algo raro): reproducirlo, encontrar la causa, arreglarlo con una prueba que lo cubra y subirlo.
---

# Arreglar un error que reporta el dueño

1. **Entender qué ve él**: la pantalla, el rol (agente, team leader, admin), el país o el cliente que nombra. Si mandó captura, mirarla entera.
2. **Mirar los datos reales, solo leyendo**: `execute_sql` en Supabase con un `select` (nunca `update`/`delete`). Muchas veces el error está en la forma de los datos (el 4/12/2026: SafetyPay tenía sub-procesadores de Colombia y de México, y el filtro por país solo miraba la caja de afuera). Nada de nombres de clientes en lo que se copia.
3. **Encontrar la causa** en el código (leer `docs/claude/<parte>.md` primero). Arreglar la causa, no el síntoma, y buscar si el mismo error está en otro lado.
4. **Una prueba que lo reproduzca** con la misma forma de los datos reales, en `test/e2e.py` (o `sql.test.mjs` si es de la base): tiene que fallar sin el arreglo y pasar con él. Probar lo nuevo contra la base de prueba antes de la corrida entera (`node test/server.mjs <puerto>` + el pedacito de SQL de la prueba).
5. **Avisarle enseguida** (SendUserMessage) que ya encontraste qué era, en una línea, y cuándo queda subido.
6. Seguir la skill `subir-cambio`. Anotar en el archivo de la parte qué pasaba y la regla nueva.
7. **Al terminar**: qué era, qué cambió y qué va a ver la mesa. Corto, en rioplatense.
