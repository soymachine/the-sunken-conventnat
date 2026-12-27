# Versión móvil, pensada desde el móvil

**Estado:** propuesta para estudiar. Nada de esto está programado.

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

**Hechas las fases 0, 1 y 2.** La mesa móvil se abre con `?ui=mobile` (`?ui=desktop` vuelve); mientras no esté la fase 3, el móvil sigue recibiendo la de siempre.

- `src/ui/table.ts`: lo que toda mesa debe ofrecer a `main.ts`, y qué mesa se abre.
- `src/ui/aiming.ts`: del toque a la orden. En el escritorio, al momento; en el móvil, apuntar y confirmar.
- `src/ui/mobile/hud.ts` y `mobile.css`: la mesa móvil. Reutiliza las piezas que rellena `Hud`, así que una carta nueva sale en las dos.
- `src/ui/mobile/play.ts`: qué tablero se ve, qué carta está abierta, a qué se apunta.
- `src/ui/mobile/tutorial.ts`: la primera batalla guiada, con los pasos y las palabras del móvil.
- `src/ui/howto.ts` (`phone`): los párrafos y las imágenes de «Cómo se juega» que cambian en el móvil. Las imágenes
  (`public/ui/howto/phone_*`) son capturas de la mesa móvil: hay que rehacerlas si cambia.
- `src/ui/i18n.ts` (`TOUCH`): cambia «haz clic» y «pulsa R» por las palabras del móvil, en los dos idiomas.

### Qué se comparte

| Se comparte | Es propio de cada mesa |
|---|---|
| Reglas, máquina, protocolo, Firebase, cuentas | Disposición y tamaño de los controles |
| Barcos, mar, Kraken, efectos, sonido | Encuadre de la cámara |
| Textos de cartas y comandantes, traducciones | Textos de ayuda que hablan de ratón o de dedo |
| Decidir si una jugada es legal y qué casillas toca | Cómo se elige y se confirma |

El juego elige la mesa al abrirse, por el tipo de puntero y el lado corto de la pantalla, y descarga solo esa. Un ajuste
permite cambiarla.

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
