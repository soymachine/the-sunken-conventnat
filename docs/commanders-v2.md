# Comandantes más decisivos: propuesta

**Estado:** propuesta para estudiar. Nada de esto está programado. Las reglas actuales están en `commanders.md`.

## El problema

Los poderes actuales casi no cambian el resultado. En las simulaciones de `commanders.md`, los cinco comandantes ganan
entre el 50 y el 51 % de las partidas contra un capitán sin comandante. (El Guardamareas se midió con su poder antiguo;
desde la 0.59 es neutro.)

## La idea

Cada comandante tiene **una forma propia de ganar, un gran momento por batalla y una debilidad que duela**.

| Comandante | Gran poder | Ventaja constante | Debilidad |
|---|---|---|---|
| **Guardamareas** (resistir) | **Pleamar**, 1 vez, 3 PA: repara por completo un barco a flote y lo lleva hasta 4 casillas más allá | Sus barcos se hunden con tres vías de agua, no con dos | Sus impactos no dan doblones |
| **Llamatormentas** (controlar) | **Huracán**, 1 vez, 3 PA: arrastra la flota enemiga hasta 3 casillas; el barco que choca recibe un impacto. El rival no puede navegar en su próximo turno | Elige el viento cada dos rondas y navega contra él | No puede comprar catalejos ni anteojo; solo tiene el del Cúter |
| **Maestro Espía** (encontrar) | **Traidor a bordo**, 1 vez, 3 PA, desde la ronda 6: ve el barco enemigo más grande a flote hasta el final de su próximo turno | Un sondeo gratis cada 3 rondas, no cada 6 | Sin Andanada ni Brulote, y empieza sin doblones |
| **Artillero** (destruir) | **Fuego a discreción**, 2 veces, 3 PA: seis disparos en un turno, no tres | Cada impacto da 10 doblones, no 5 | Cada vez que lo usa, el fogonazo revela uno de sus barcos. Sin anteojo |
| **Voz del Abismo** (invocar) | **Kraken mayor**: cuesta 2 sellos y golpea las 9 casillas de la zona (5 y luego 4), no 6 | Empieza con un sello | Cada invocación daña una sección de un barco suyo. Sin Pacto de sangre |

## Por qué serían decisivos y justos

- **Siempre hay respuesta:** el rival puede mover el barco delatado, atacar al Artillero tras el fogonazo o hundir el
  Cúter del Llamatormentas.
- **Se compensan entre sí:** el Artillero gana deprisa pero se expone, el Guardamareas aguanta, y el Espía encuentra
  pero pega menos.

## Equilibrio que se busca

- Alrededor del **60 %** de victorias contra un capitán sin comandante.
- Entre el **45 y el 55 %** contra cualquier otro comandante.
- Las cifras de la tabla son un punto de partida, que hay que ajustar con miles de partidas simuladas
  (`src/game/commanders.sim.test.ts`).
- La máquina navega poco: Pleamar y Huracán hay que probarlos también con personas.

## Por decidir

1. **¿Guardamareas neutro o con poder?** Hoy es el estándar, sin poder ni debilidad. Si los otros cuatro se vuelven
   fuertes, elegirlo sería jugar en desventaja. Recomendación: darle estos poderes; seguiría siendo el más sencillo.
2. **¿Qué pasa con los poderes actuales** que no salen en la tabla (Turbonada y Doble carga)? La propuesta los sustituye.

## Qué habría que tocar

- Reglas y mensajes en `src/game/engine.ts`; la comprobación final en `src/game/verify.ts`.
- Que la máquina sepa usar cada poder (`src/game/bot.ts`) y las simulaciones.
- Cartas, textos y traducciones (`src/ui/commanders.ts`, `hud.ts`, `i18n.ts`, `howto.ts`).
