# Versión móvil, pensada desde el móvil

**Estado:** hechas las fases 0 a 4, publicadas en la 0.60.0, y la 5, sin publicar todavía (ver [Estado](#estado)). Falta probarlo en aparatos reales.

![Hoy y propuesta](ui/mobile_first.jpg)

*La primera pantalla es el juego actual. Las demás son maquetas sobre imágenes reales del motor; los textos y precios de
la tienda son de ejemplo.*

## La idea

**Un solo juego con dos mesas.** Las reglas, el rival, el modo online, el 3D, el sonido y las cuentas son los mismos. Lo que
cambia es la mesa: qué se ve, dónde está y cómo se toca. Un capitán en el móvil y otro en el ordenador juegan la misma batalla.

No se hace una aplicación aparte: habría que mantener las reglas dos veces y ya no se podría entrar con un enlace.

## Qué falla hoy

Medido con un iPhone 13 y un Android pequeño (360×640) emulados:

| Qué | Hoy | Consecuencia |
|---|---|---|
| Casilla enemiga | 13×9 px (12×8 en el Android) | Un dedo cubre unas 44 px: se dispara a la casilla de al lado |
| Disparo | Un toque y ya está | No hay vista previa sin ratón, y un disparo no se puede deshacer |
| Tableros | Siempre los dos | El que se usa para atacar es el más pequeño |
| Explicaciones | Al pasar el ratón: barcos, cartas, sellos, viento | En el móvil cuesta encontrarlas o no salen |
| Tutorial | «Haz clic», «pulsa R» | Habla de un ratón y un teclado que no hay |
| Letra en batalla | 10 px o menos en casi toda | Cuesta leerla |
| Inicio | 1.019 px de alto en una pantalla de 664 | El botón de jugar queda fuera de la vista |
| Salir un momento a otra app | Solo tu propio navegador termina tu turno | Si el móvil lo congela, el rival espera |
| Instalación | Sin manifiesto ni márgenes para la muesca | No se instala como una app |

## Cómo se juega en el móvil

1. **Un tablero cada vez, a todo el ancho.** La cámara mira casi desde arriba y la casilla pasa a 24×23 px, unas cinco veces más
   superficie. Al empezar tu turno se ven las aguas enemigas; en el turno rival, tu flota. Se cambia con dos pestañas o al
   elegir una carta que se usa en el otro tablero.
2. **Apuntar y luego confirmar.** El primer toque acerca la carta (45×45 px) y coloca la mira. Se ajusta arrastrando, con la
   casilla escrita encima para que el dedo no la tape. Dispara el botón grande. Vale para todas las cartas, y las que tienen
   dirección añaden un botón de girar.
3. **Todo lo importante, abajo.** Cartas, timón, confirmar y fin de turno quedan al alcance del pulgar. Arriba solo se mira.
4. **Hojas que suben desde abajo** para tienda, comandantes, bitácora, mensajes, ajustes y ayuda. Una pulsación larga
   sobre un barco o una carta la explica.
5. **La Rápida, primero.** Con 10×10 la casilla mide unos 37 px y los turnos son de 30 s: encaja mejor en un móvil. La Clásica y
   el Convoy siguen completas.
6. **En vertical.** Es la postura principal. En horizontal se mantiene la mesa actual, con el nuevo modo de apuntar.

### Las demás pantallas

- **Inicio:** un botón de jugar siempre visible, con la última modalidad elegida; el resto se despliega.
- **Comandante:** una ficha por pantalla, se pasa deslizando.
- **Colocar la flota:** se arrastra el barco; girar y listo son botones, y se añade «Al azar».
- **Final:** resultado y revancha primero; estadísticas debajo.

## Qué hay que hacer

| Fase | Trabajo | Al terminar |
|---|---|---|
| **0. Separar la mesa** | Definir lo que cualquier mesa debe ofrecer (hoy `main.ts` usa 28 funciones de `hud.ts`) y sacar de `main.ts` el apuntar y el confirmar. El escritorio queda igual | Se puede abrir otra mesa con `?ui=mobile` |
| **1. La batalla** | Cámara de un tablero, pestañas, mira con zoom, confirmar, mano, timón, deshacer, turno rival | Una batalla completa contra la máquina en el móvil |
| **2. Antes y después** | Comandante, colocación, tienda, resultados, bitácora y tutorial propio | Todas las modalidades completas |
| **3. Inicio y online** | Inicio nuevo, invitar con el menú de compartir del móvil, volver a la batalla tras cambiar de app, turno que termina aunque el móvil esté bloqueado | Partidas entre móvil y ordenador |
| **4. App y rendimiento** | Instalable, márgenes de la muesca, pantalla encendida en tu turno, carga propia del móvil, dibujar solo el tablero visible, ahorro de batería | Versión lista para publicar |
| **5. Horizontal y tableta** | Tableta con la mesa de escritorio adaptada al dedo; repaso del móvil en horizontal | Todos los tamaños cubiertos |

La fase 0 es la clave: sin ella habría dos copias de la lógica, y cada carta nueva se programaría dos veces.

### Estado

**Hechas las fases 0, 1, 2, 3 y 4 (publicadas en la 0.60.0).** Un teléfono recibe ya la mesa móvil (y desde la fase 5 también una tableta: toda pantalla táctil sin ratón). Se cambia en
Ajustes → Mesa, o con `?ui=mobile` y `?ui=desktop` mientras dure la pestaña.

- `src/ui/table.ts`: lo que toda mesa debe ofrecer a `main.ts`, y qué mesa se abre.
- `src/ui/aiming.ts`: del toque a la orden. En el escritorio, al momento; en el móvil, apuntar y confirmar.
- `src/ui/mobile/hud.ts` y `mobile.css`: la mesa móvil. Reutiliza las piezas que rellena `Hud`, así que una carta nueva sale en las dos.
- `src/ui/mobile/play.ts`: qué tablero se ve, qué carta está abierta, a qué se apunta.
- `src/ui/mobile/tutorial.ts`: la primera batalla guiada, con los pasos y las palabras del móvil.
- `src/ui/howto.ts` (`phone`): los párrafos y las imágenes de «Cómo se juega» que cambian en el móvil. Las imágenes
  (`public/ui/howto/phone_*`) son capturas de la mesa móvil: hay que rehacerlas si cambia.
- `src/ui/i18n.ts` (`TOUCH`): cambia «haz clic» y «pulsa R» por las palabras del móvil, en los dos idiomas.

#### Fase 3: inicio y online

- **Inicio** (`src/ui/lobby.ts`, disposición 4): «Zarpar» siempre a la vista con la última elección; batalla y rival se
  despliegan. La primera vez propone la Rápida. Si quedó una batalla a medias, «Seguir la batalla» va primero.
- **Invitar:** abre el menú de compartir del móvil; copiar el código o el enlace sigue ahí. Si el móvil recarga la página mientras
  se espera, se vuelve a la misma sala.
- **Volver a la batalla:** en el móvil la identidad vive en el navegador, no en la pestaña. Contra la máquina, la batalla entera
  se guarda en el móvil (`tsc:solo`, solo vale para la misma versión del juego). Al volver tras más de 15 s se rehace la conexión.
  Si la misma batalla se abre en otra pestaña, la primera la suelta.
- **El reloj** va con la hora del servidor: recargar no devuelve tiempo. Mientras se espera la respuesta del rival, se para.
- **Cerrar el turno del ausente:** mensaje `timeout`. Lo manda el juego del rival cuando se acaba el tiempo, con 10 s de margen si
  consta que el otro se ha ido y 25 s si aún parece conectado. Las reglas lo rechazan si por la hora del servidor es pronto, si
  es de otra ronda o si hay una respuesta pendiente. Solo se usa si los dos juegos lo entienden (`PROTO`).
- **Jugadas que llegan tarde:** cada acción lleva la ronda en que se hizo (`r`). Si el turno ya estaba cerrado no cuenta para
  nadie, y el barco vuelve a su sitio. Por eso un mensaje propio solo vale cuando el servidor lo ha aceptado, en su orden; los
  que aún no han salido se guardan y se mandan al volver.
- `src/game/timeout.test.ts` juega batallas enteras con conexiones que van y vienen: los dos ven lo mismo y las dos bitácoras
  cuadran.

**Lo que no resuelve:** un disparo necesita la respuesta del defensor, porque solo su móvil sabe dónde están sus barcos. Si está
bloqueado, el disparo espera; a los 120 s sin contacto se puede reclamar la victoria, como antes.

**Falta medir:** si 30 s bastan en la Rápida, con personas y móviles de verdad.

#### Fase 4: app y rendimiento

- **Instalable:** `public/manifest.webmanifest` e iconos. En Android sale un botón en Ajustes; en iPhone, la explicación
  (Compartir → Añadir a pantalla de inicio). En iPhone la app instalada guarda sus datos aparte de Safari, así que hay que volver
  a entrar con la cuenta. **No hay service worker:** sin conexión no abre, a cambio de no servir nunca una versión vieja.
- **Muesca** (`--m-in-t/b/l/r` en `mobile.css`): la página llega hasta los bordes (`viewport-fit=cover`, solo en el móvil) y
  los controles se quedan dentro.
- **Pantalla encendida** (`keepAwake` en `src/ui/app.ts`): durante toda la batalla, no solo en tu turno, porque al bloquearse el
  móvil se corta la partida. Se suelta tras 3 min sin tocar.
- **Carga propia** (`tools/phone-assets.py`): portada, logotipo y madera a su tamaño, y sonidos en un canal. La portada se abre sin
  esperar a los barcos ni a las cartas. La música se baja cuando toca y solo se guarda una pieza en memoria. Si cambia un sonido
  original, `phone-assets.test.mjs` avisa de que hay que rehacer las copias.
- **Dibujo** (`due`, `pace`, `onlySeen` en `src/render/scene.ts`): solo el tablero a la vista y solo lo que las barras no tapan. Sin
  resplandor, desenfoque ni grabado final. 60 imágenes por segundo con el dedo o la cámara en marcha, 30 en calma, 20 tras 25 s sin
  tocar y ninguna detrás de la portada o de un libro abierto.
- **Calidad «Auto»:** si más de la mitad de las imágenes llegan tarde durante 2 s, baja un escalón: nitidez, sombras, nitidez. Lo recuerda.
- Al guardar el móvil se calla el sonido.

| Medido en el emulador, con la compilación real | Fase 3 | Fase 4 |
|---|---|---|
| Descarga hasta ver la portada | 4,3 MB | 1,3 MB |
| Portada lista con 4G simulado (9 Mb/s) | 4,8 s | 2,2 s |
| Descarga con sonido, en la portada | 17,1 MB | 5,8 MB |
| Coste de una imagen a calidad alta (sin tarjeta gráfica) | 585 ms | 224 ms |

**Falta medir en móviles de verdad:** las 30 imágenes por segundo, el calor y la batería. El emulador dibuja sin tarjeta gráfica:
sirve para comparar antes y después, no para saber cómo irá un teléfono.

### Qué se comparte

| Se comparte | Es propio de cada mesa |
|---|---|
| Reglas, máquina, protocolo, Firebase, cuentas | Disposición y tamaño de los controles |
| Barcos, mar, Kraken, efectos, sonido | Encuadre de la cámara |
| Textos de cartas y comandantes, traducciones | Textos de ayuda que hablan de ratón o de dedo |
| Decidir si una jugada es legal y qué casillas toca | Cómo se elige y se confirma |

El juego elige la mesa al abrirse, por el tipo de puntero y el lado corto de la pantalla. Un ajuste permite cambiarla.

## Cuándo está bien hecho

- Ningún control de batalla mide menos de 44 px y ninguna letra, menos de 12.
- Ningún disparo sale sin confirmar.
- Toda acción del ordenador se puede hacer en el móvil, sin teclado ni ratón.
- 30 imágenes por segundo estables en un Android de gama media, sin calentarse en una batalla entera.
- Cambiar de app un minuto y volver no pierde la batalla.
- Las pruebas de reglas siguen pasando y las capturas del escritorio no cambian.
- Cada fase se prueba en un iPhone y un Android de verdad. El emulador no mide ni el rendimiento ni la comodidad.

## Riesgos

- **El tiempo del turno.** Apuntar y confirmar cuesta más que un clic. Hay que medir si 30 s bastan en la Rápida; si no, se dan
  unos segundos más a los dos jugadores.
- **Perder de vista tu flota.** Cuando recibes un disparo, la vista cambia sola a tu tablero y un aviso marca la pestaña.
- **El turno con el móvil bloqueado.** Que el rival pueda cerrar un turno vencido toca el protocolo y su verificación: es lo más
  delicado del plan.
- **iPhone.** Safari no vibra desde la web y limita la pantalla completa: nada importante debe depender de eso.

## Decisiones pendientes

1. **¿Confirmar siempre?** Recomendado: sí, con un ajuste para quien prefiera disparar con un segundo toque en la misma casilla.
2. **¿Vertical primero?** Recomendado: sí.
3. **¿Tiendas de apps?** Recomendado: ahora no. Primero la web instalable; más adelante, la misma versión se puede empaquetar.

`plan-monetization.md` dice que el juego no se dirige al móvil. Si se aprueba este plan, hay que actualizarlo.

#### Fase 5: horizontal y tableta

- **La tableta recibe la mesa táctil** en vez de la de escritorio, que le dejaba casillas de 18 px, letra de 8 a 11 px, botones de 30 px y disparaba al primer toque. Quien prefiera la otra la tiene en Ajustes → Mesa → Ordenador.
- **Tableta tumbada: las dos cartas a la vez**, como en el escritorio. Tocar una casilla de cualquiera de las dos se vuelve hacia ella y acerca la vista a 45 px; se confirma igual que en el teléfono. Las barras comparten línea y cuentan las dos flotas.
- **Tableta en vertical:** una sola carta, grande, con las pestañas del teléfono.
- Portada, comandantes, reglas y hojas tienen un ancho máximo en lugar de estirarse. Girar la tableta a medio apuntar conserva la mira.
- **Móvil tumbado:** la mano va en filas y se ven todas las cartas sin deslizar.

| Casilla con la carta entera | Antes | Fase 5 |
|---|---|---|
| Tableta 1180×820 | 18 px | 31,7 px |
| Tableta 1133×744 | 16,7 px | 27,6 px |
| Tableta 820×1180 | 27,3 px | 45 px |

Medido en un navegador que simula los tamaños. No probado en una tableta ni en un teléfono de verdad.
