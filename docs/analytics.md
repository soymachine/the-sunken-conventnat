# Estadística anónima

Responde a tres preguntas: ¿terminan la primera batalla?, ¿empiezan otra?, ¿vuelven? Se consulta en **`/stats.html`**.

## Cómo se ve

1. Publica el juego y las reglas de la base de datos (al fusionar en `main` se publican las dos cosas).
2. Entra en `/stats.html` con la misma cuenta que el panel de portales. Hace falta `admins/<uid> = true` en la base de datos.
3. Pulsa **No contar este navegador** en cada navegador con el que pruebes el juego. Si no, tus partidas ensucian los datos.

Para medir un enlace, añádele un origen: `https://the-sunken-covenant.web.app/?src=reddit`.

## Cómo cuenta sin seguir a nadie

- **No hay identificador de jugador.** El navegador lleva su propia cuenta (primer día, número de batallas) y envía solo la
  respuesta: «una visita, 7 días después de la primera» o «empieza la batalla número 2». Al sumarlas salen el embudo y la retención.
- **Va por HTTP directo**, no por el SDK de Firebase: así una visita no abre una conexión ni crea un usuario anónimo.
- **Se puede desactivar** en Ajustes → Estadística anónima. Con «Do Not Track» o «Global Privacy Control» empieza desactivada.
- No se envía nada desde `npm run dev` ni desde navegadores automatizados, salvo contra los emuladores.

## Qué se envía

A `stats/<día UTC>/<id>`. Todos llevan `src` (origen de la primera visita), `ui` (`desk` o `phone`), `lang`, `v` y `t`.

| `k` | Cuándo | Campos |
|---|---|---|
| `visit` | Primera visita de cada día | `d` días desde la primera, `r` días anteriores con visita |
| `open` | Se abre una batalla (una vez por número) | `n` número de batalla, `mode`, `vs`, `seat`, `again` si es revancha online |
| `fight` | Las dos flotas están colocadas | lo mismo y `cmd` |
| `end` | Acaba o se deja | lo mismo y `how` (`win`, `loss`, `quit`, `left`), `rounds`, `mins`, `reason` |
| `tutorial` | Se completa, se salta o se deja | `how`, `step` |
| `seek` | Termina una búsqueda de rival | `mode`, `found`, `secs` |
| `room` | Se abre una sala para un amigo | `mode` |

- `left` es cerrar la página. Quien vuelve y termina deja además su `win` o `loss`; por eso `left` no se resta de nada.
- Un campo nuevo hay que añadirlo también en `database.rules.json`: lo que no está en la lista se rechaza.
- Si se cambia lo que se envía, hay que actualizar `public/privacy.html`.

## Límites

- **Cuenta navegadores, no personas.** El móvil y el ordenador de alguien son dos; borrar los datos lo convierte en nuevo.
- **Cualquiera puede escribir datos falsos** con la forma correcta, igual que en los informes de errores. Si pasa, se notará
  en la gráfica diaria; la solución es App Check.
- Con menos de 30 casos, el panel avisa de que la muestra es pequeña.
- La limpieza de lo que tiene más de 400 días se hace al abrir el panel. Hay que abrirlo de vez en cuando para cumplir el
  plazo de la política de privacidad (unos 13 meses).

## Piezas

`src/net/stats.ts` (envío), `src/stats/tally.ts` (cuenta del navegador), `src/stats/figures.ts` (cálculos),
`src/stats/stats.ts` (panel), `src/stats/stats.test.ts` (pruebas).
