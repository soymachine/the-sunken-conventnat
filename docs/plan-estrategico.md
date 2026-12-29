# Plan estratégico: producto, mercado y monetización

**Estado:** propuesta del 29 de diciembre de 2026, para revisar. De la fase 1 está hecha la analítica (`analytics.md`).
Si se aprueba, sustituye las fases y los precios de `plan-monetization.md`.

## Veredicto

Como juego es viable. Como negocio, tal y como está planteado (1 contra 1 gratis en web, con cosméticos), no. La
oportunidad, modesta pero real, es una **campaña para un jugador en Steam**, con el duelo actual como combate y la web como demo.

## El juego

**Funciona**
- La idea: *hundir la flota* se entiende al momento, y los barcos que se mueven hacen que la información caduque.
- La mesa de cartas náuticas grabadas a tinta, su mejor identidad visual. La portada es mucho más genérica.
- La base técnica: online, móvil, verificación de partidas y pruebas.

**Falla**

1.500 partidas simuladas por modo, máquina contra máquina y sin comandantes. Son orientativas: falta contrastarlas con personas.

| | Clásica | Rápida |
|---|---|---|
| Rondas (mediana; 10 %–90 %) | 36 (30–44) | 22 (17–29) |
| Gana quien hunde primero | 53 % | 54 % |
| Gana quien llega a sacar 2 barcos | 66 % | 73 % |
| Gana quien empieza | 52 % | 53 % |

1. **Es largo.** Con turnos de 20–30 s, unos 25–35 minutos la Clásica y unos 15 la Rápida.
2. **Los golpes importantes pesan poco.** Hay emoción hasta el final, y riesgo de sentir que decide el azar.
3. **Los comandantes apenas cambian el resultado** (`commanders.md`). `commanders-v2.md` va en la buena dirección.
4. **Muchos sistemas a la vez** y ninguna progresión.
5. **No hay motivo para volver mañana:** ni campaña, ni desbloqueos, ni niveles de dificultad. Convoy está programado, pero
   no aparece en la portada.

## El mercado

- **Saturación:** más de 30.000 juegos nuevos en Steam en 2026 [1]. En 2025, el 66 % ganó menos de 1.000 $ [2].
- **Dos referencias** (consultadas el 29-12-2026):
  - *Battleships: FleetForge* [3], *hundir la flota* roguelite, 3,99 $: 1 reseña. La idea sola no vende.
  - *Dread Admiral* [4], campaña naval por turnos, 13,99 $: 97 reseñas, 87 % positivas. Hay público para una campaña con consecuencias.
- **Un 1 contra 1 sin comunidad nace vacío:** quien no encuentra rival no vuelve.
- **El arte con IA penaliza:** los juegos que lo declaran reciben un 52,6 % menos de reseñas que otros comparables [5].
  Es correlación, no causa probada. Steam obliga a declararlo.

## Producto: «la travesía»

Campaña de 60–90 minutos por un mapa de rutas:

- Combates de 5–8 minutos en tablero pequeño.
- Los daños y los barcos perdidos se arrastran de un combate a otro.
- Entre batallas se eligen cartas, mejoras y pactos con el Kraken: más poder a cambio de un precio.
- Los sistemas actuales aparecen de uno en uno: la campaña hace de tutorial.
- Los comandantes son formas distintas de jugar, y Convoy es un tipo de misión.

**Gancho comercial: «compra uno, juega con cualquiera».** El amigo entra gratis desde el navegador con un enlace.

## Fases, con condición para seguir

Los umbrales son criterio propio, no datos del sector: hay que ajustarlos con los primeros resultados.

| Fase | Qué se hace | Se sigue si… |
|---|---|---|
| **1. Medir** | Analítica (**hecha**), Rápida por defecto y 10 personas jugando mientras se las observa | El 60 % acaba la primera batalla y el 35 % empieza otra |
| **2. Probar la campaña** | Prototipo de 30 minutos: 5 combates, 2 comandantes, 15 mejoras | La mitad de los testers repite sin que se lo pidan |
| **3. Buscar público** | Web y CrazyGames (no exige exclusividad [6]); página de Steam con tráiler | 2.000 deseados antes del Next Fest |
| **4. Lanzar** | Demo en el Next Fest y lanzamiento poco después | 7.000 deseados. Con menos, sale como proyecto pequeño |

- Llegar al Next Fest con más de 2.000 deseados mejora claramente el resultado [7], y solo se participa una vez por juego.
- **Marketing:** vídeos cortos con un gancho claro («hundir la flota, pero los barcos se mueven… y hay un Kraken»). Evitar
  «Battleship», marca de Hasbro.
- **Primer gasto recomendado:** un ilustrador para la portada de Steam y los cinco comandantes.

## Monetización

1. **Steam, 12,99 €:** campaña, todos los modos e invitados gratis. Ingreso principal.
2. **Web gratis:** Rápida, una muestra de la campaña y el enlace a Steam.
3. **Expansión de 4,99–6,99 €**, solo si funciona: comandante, región y barcos nuevos.
4. **Edición de apoyo, +4 €:** banda sonora, libro de arte y una flota especial.

**Se aplazan** la tienda de cosméticos, la «Captain's Commission» y el ranking: `plan-monetization.md` calcula unos 1.900 €
brutos al mes con 10.000 jugadores mensuales, y exige crear contenido continuamente.

| Deseados al lanzar | Ventas el primer año | Neto aproximado |
|---|---|---|
| 2.000 | 600–1.200 | 3.000–6.000 € |
| 7.000 | 2.100–4.200 | 11.000–22.000 € |
| 20.000 | 6.000–12.000 | 31.000–62.000 € |

Supone que compra el 10–20 % la primera semana [8], que el año triplica esa semana y que quedan unos 5,20 € por copia antes de
los impuestos propios. Las dos últimas cifras son estimaciones, y la dispersión real es enorme.

## Por decidir

1. ¿Campaña para un jugador en Steam como producto principal?
2. ¿Rápida por defecto también en el ordenador?
3. ¿Presupuesto para un ilustrador, y cuándo?
4. ¿Convoy vuelve a la portada o se reserva para la campaña?

## Fuentes

1. https://indietooling.com/posts/steam-releases-30000-games-2026
2. https://egmatic.com/blog/how-many-copies-does-the-median-indie-game-sell
3. https://store.steampowered.com/app/5074010
4. https://store.steampowered.com/app/4492990/
5. https://www.notebookcheck.net/Study-suggests-AI-is-hurting-video-game-sales.1328725.0.html
6. https://docs.crazygames.com/faq/
7. https://howtomarketagame.com/2025/03/26/benchmarks-how-many-wishlists-can-i-get-from-steam-next-fest/
8. https://gamedevreports.substack.com/p/gamediscoverco-the-state-of-steam
