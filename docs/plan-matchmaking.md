# Plan: partidas online contra jugadores aleatorios (emparejamiento)

Hoy solo se juega online **con un amigo**: uno crea una sala con un código de 4 letras y se lo pasa al otro
(`createRoom` / `joinRoom` en `src/net/firebase.ts`). Este plan añade **"Partida rápida"**: pulsar un botón y
quedar emparejado con cualquier capitán que esté esperando.

Relacionado: `docs/multiplayer-plan.md` (seguridad), `docs/plan-scaling.md` (costes; el emparejamiento está
estimado en 3–5 días).

## Lo que ya tenemos y sirve tal cual

- Salas en Realtime Database con registro de mensajes, anfitrión (asiento 0) e invitado (asiento 1).
- Identidad anónima por pestaña, presencia (`presence/<asiento>` con `onDisconnect`).
- Commit-and-reveal + `verify.ts`: un tramposo queda señalado al final.
- **Reloj de turno** (`TURN_SECONDS`, `src/main.ts`): un jugador ya no puede bloquear la partida en su turno.
- Borrado de salas terminadas y barrido de salas abandonadas (> 1 día).
- Revancha (`rematch` / `next`).

Es decir: el emparejamiento solo tiene que **juntar a dos desconocidos en una sala**. Todo lo demás ya funciona.

## Fase 1 — Partida rápida sin servidor (plan Spark gratuito)

### Datos nuevos en RTDB

```
queue/<modo>/<uid> = { t: serverTimestamp, name, commander?, v: <versión del juego>, room?: <código> }
rooms/<code>/meta/invite = <uid del rival reservado>
```

- Una cola por modo (`classic`, `blitz`, `convoy`) para no mezclar partidas distintas.
- `v` evita emparejar versiones incompatibles del protocolo (solo se empareja con la misma versión mayor/menor).

### Algoritmo (en el navegador)

1. El jugador elige modo (y comandante) y pulsa **Partida rápida**.
2. Lee los 10 más antiguos de `queue/<modo>` (`orderByChild('t')`, `limitToFirst`).
3. **Si hay alguien esperando** (que no sea él, sin `room`, de la misma versión):
   1. crea una sala normal con `meta/invite = uidRival`;
   2. con una **transacción** escribe `room = código` en la entrada del rival, solo si estaba vacía;
   3. si la transacción gana → entra como anfitrión y espera a que el rival se una;
      si pierde (otro le ganó) → borra su sala y prueba con el siguiente.
4. **Si no hay nadie**: escribe su propia entrada, `onDisconnect().remove()` sobre ella, y escucha su campo `room`.
   Cuando aparece → `joinRoom(código)`, borra su entrada.
5. **Carrera de "dos esperando a la vez"**: si dos entran con la cola vacía, los dos se quedan esperando. Para
   evitarlo, quien espera también escucha la cola: si aparece una entrada **más antigua** que la suya (orden por
   `t`, empate por `uid`), el más nuevo de los dos sale de la cola y ejecuta el paso 3 sobre el más antiguo.
6. **Cancelar** o cerrar la pestaña borra la entrada (y `onDisconnect` lo cubre si se cae la conexión).
7. **Sin rival a los ~60–90 s**: ofrecer "Jugar contra la máquina mientras tanto" o "seguir esperando".
   Nunca hacer pasar la máquina por un humano.

### Reglas de base de datos (`database.rules.json`)

- `queue/$modo/$uid`:
  - crear, editar y borrar la propia entrada solo si `$uid === auth.uid`;
  - `room` lo puede escribir **otro** jugador solo si estaba vacío y `rooms/<room>/meta/host === auth.uid` y
    `rooms/<room>/meta/invite === $uid`;
  - validar `t <= now`, `name` corto, sin campos extra;
  - una entrada por uid y como mucho una cola a la vez (se comprueba en las otras colas).
- `rooms/$code/meta/guest`: si `meta/invite` existe, el invitado **debe** ser ese uid (nadie más puede colarse
  en una sala de emparejamiento adivinando el código).
- Lectura de `queue` para cualquier usuario autenticado (solo contiene nombre, hora y versión).
- Barrido: entradas de cola de más de 10 minutos se pueden borrar por cualquiera (como `roomsByAge`).

### Cambios en el juego

| Dónde | Qué |
|---|---|
| `src/net/firebase.ts` | `quickMatch(mode, info, onStatus): Promise<FirebaseSession>` y `cancelQuickMatch()`; `createRoom` acepta `invite` |
| `src/ui/lobby.ts` | botón **Partida rápida** junto a "Crear sala"; pantalla de búsqueda con reloj de arena, contador "capitanes buscando: N", Cancelar y la oferta de jugar contra la máquina |
| `src/main.ts` | arrancar la batalla con la sesión devuelta igual que hoy con un código |
| `src/ui/i18n.ts` | textos en español |
| `database.rules.json` | lo descrito arriba |

### Lo que hace falta **sí o sí** con desconocidos (no con amigos)

1. **Abandono = derrota.** Hoy, si el rival desaparece, solo se muestra "esperar o volver a puerto". Con
   desconocidos: tras 2 minutos sin presencia, el que sigue conectado puede **reclamar la victoria**
   (mensaje `forfeit` en el registro; queda en el Captain's Log como "el rival abandonó").
   Lo mismo si el perdedor no revela su flota al final.
2. **Mensajes en botellas.** Hoy son texto libre (hasta 80 caracteres). Con desconocidos: **frases
   predefinidas** ("¡Buen disparo!", "Buena partida", …) o un filtro de palabras + botón de silenciar.
   Texto libre solo en salas con código (amigos).
3. **Nombres.** Filtro de palabras en el nombre del capitán; si no pasa, se muestra "Capitán anónimo".
4. **Límites antiabuso.** App Check en la base de datos; como mucho una sala abierta y una entrada de cola por uid.
5. **Volver a la partida.** Recargar ya recupera el asiento; mostrar en la portada "Tienes una batalla en curso".

### Pruebas

- Reglas en el emulador con casos hostiles: escribir `room` en una entrada ajena sin ser anfitrión, colarse
  como invitado en una sala con `invite`, escribir en la cola de otro uid, entradas retrofechadas.
- Playwright con 2, 3 y 4 navegadores entrando a la vez contra el emulador (`npm run emulators` +
  `npm run dev:emu`): siempre parejas, nadie emparejado dos veces, nadie se queda esperando junto a otro.
- Cancelar a mitad de búsqueda, cerrar la pestaña, cortar la red.

**Esfuerzo:** 3–5 días. **Coste:** prácticamente cero (unas pocas lecturas/escrituras por partida).

### Hecho (0.55.0)

- **Partida rápida** en la portada (4.º rival). Cola `queue/<modo>/<uid>` con la versión `mayor.menor`; quien
  encuentra a alguien esperando abre una sala reservada (`meta/invite`) y escribe su código en la entrada del
  otro; si dos esperan a la vez, el más nuevo reclama al más antiguo. Al minuto se ofrece la máquina.
  Código: `quickMatch()` en `src/net/firebase.ts`, panel en `src/ui/lobby.ts`.
- **Reglas** (`database.rules.json`): cada uno escribe solo su entrada; `room` solo lo escribe una vez el anfitrión
  de una sala reservada para ese uid; en una sala con `invite` solo se sienta el invitado; el anfitrión puede
  retirar su sala mientras nadie se haya sentado; entradas de más de 10 minutos las puede borrar cualquiera.
- **Abandono:** tras `FORFEIT_SECONDS` (120 s) sin el rival, aparece **Reclamar la victoria** (mensaje `forfeit`,
  razón "rival left" en el Captain's Log). Vale para todas las partidas online.
- **Entre desconocidos:** botellas con 8 frases predefinidas (`src/game/phrases.ts`); el navegador que recibe
  convierte cualquier otro texto en "La botella solo traía agua de mar", y cambia un nombre grosero por "Captain".
  La revancha entre desconocidos sigue siendo una sala reservada.
- **Probado:** 26 casos hostiles de reglas en el emulador (todos rechazados o permitidos según lo esperado);
  Playwright con 2, 3, 4 y 5 navegadores a la vez (siempre parejas, el impar sigue esperando); cancelar deja la
  cola vacía; texto libre de un cliente modificado llega como agua de mar; reclamar la victoria tras 2 minutos.

**Pendiente de la fase 1:** App Check (se activa en la consola de Firebase) y un aviso en la portada de
"tienes una batalla en curso". Las victorias por abandono siguen siendo autodeclaradas, como el resto del registro:
la fase 2 las verificará en el servidor.

## Fase 2 — Emparejamiento por nivel (requiere plan Blaze)

Cuando haya suficientes jugadores y resultados fiables:

- Una **Cloud Function** verifica cada batalla con `verify.ts` y escribe el resultado (no el navegador), como
  propone `plan-scaling.md`.
- **Puntuación Elo/Glicko** en `players/<uid>/rating` (solo la escribe la función).
- La cola guarda `rating`; se empareja con alguien a ±100 puntos, ampliando el margen cada 10 s de espera.
- El emparejamiento lo hace una función (disparada al escribir en la cola) en lugar de los navegadores:
  desaparecen las carreras y nadie puede elegir rival.
- Opcional: región (Europa / América) si la latencia molesta; para un juego por turnos casi no importa.

**Esfuerzo:** 4–6 días además de la verificación en servidor. **Coste:** céntimos al mes.

## Fase 3 — Clasificatorias (ranked)

Solo cuando haya premios o tablas de clasificación públicas: servidor autoritativo (Opción B de
`multiplayer-plan.md`, Cloud Run), que guarda ambas flotas y no deja hacer trampas ni durante la partida.
Cuentas obligatorias para ranked; las partidas rápidas siguen permitiendo invitados.

**Esfuerzo:** 2–3 semanas. **Coste:** ~10–40 $/mes de base.

## Orden recomendado

1. Abandono = derrota y frases predefinidas en botellas (necesario antes de abrir a desconocidos).
2. Cola + reglas + botón **Partida rápida** (Fase 1).
3. Pruebas en el emulador con varios navegadores; publicar.
4. Medir: tiempo medio de espera y partidas abandonadas. Si la espera es larga, mostrar "capitanes en línea" en
   la portada y ofrecer la máquina mientras se espera.
5. Con jugadores suficientes → Fase 2; con premios o clasificaciones públicas → Fase 3.
