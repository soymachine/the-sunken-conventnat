# Publicar el juego para jugar online (Firebase, plan gratuito)

Contra la computadora el juego funciona sin nada de esto. Para jugar con otra persona hace falta un
proyecto de Firebase en el plan **Spark** (gratuito, sin tarjeta) y publicar la web. Unos 15 minutos.

## Requisitos

- Una cuenta de Google.
- **Node.js 20 o superior** y **git** instalados en tu ordenador.

## 1. Crear el proyecto (consola web)

1. Entra en <https://console.firebase.google.com> y pulsa **Crear un proyecto**. Ponle un nombre
   (por ejemplo `sunken-covenant`). Google Analytics no hace falta: desactívalo.
2. **Compilación → Authentication → Comenzar → Método de acceso → Anónimo → Habilitar → Guardar.**
3. **Compilación → Realtime Database → Crear base de datos.** Elige ubicación (Bélgica,
   `europe-west1`, va bien) y **modo bloqueado**.
4. **Rueda dentada → Configuración del proyecto → Tus apps → icono `</>` (Web).** Ponle un apodo,
   **no** marques Hosting ahí, y pulsa Registrar. Copia el bloque `firebaseConfig` que aparece.

## 2. Preparar el juego en tu ordenador

```bash
git clone -b claude/dreamy-wright-ki736d https://github.com/soymachine/the-sunken-conventnat.git
```

```bash
cd the-sunken-conventnat
```

```bash
npm install
```

Copia `.env.example` a `.env.local` y rellénalo con los valores de `firebaseConfig`:

```
VITE_FIREBASE_API_KEY=...            (apiKey)
VITE_FIREBASE_AUTH_DOMAIN=...        (authDomain)
VITE_FIREBASE_PROJECT_ID=...         (projectId)
VITE_FIREBASE_APP_ID=...             (appId)
VITE_FIREBASE_DATABASE_URL=...       (databaseURL)
```

`.env.local` no se sube a git. Estas claves no son secretas (viajan en el navegador de cada jugador);
lo que protege los datos son las reglas que se publican en el paso 3.

## 3. Publicar

```bash
npx firebase-tools login
```

```bash
npx firebase-tools use --add
```

Elige tu proyecto y, cuando pida un alias, escribe `default`.

```bash
npm run deploy
```

Este último comando compila el juego y publica las **reglas de la base de datos** y la **web**. Al
terminar imprime la dirección pública: `https://<tu-proyecto>.web.app`.

## 4. Jugar

1. Los dos abrís esa dirección en un ordenador.
2. Uno escribe su nombre, elige **Classic** o **Convoy** y pulsa **Create a room**.
3. Le pasa al otro el **código de cuatro caracteres**; el otro lo escribe y pulsa **Join**.
4. Cada uno coloca su flota y gira el cabrestante **Ready**.
5. Si alguien recarga la página, vuelve solo a su asiento (el código queda en la dirección, `#ABCD`).

**Partida rápida (contra cualquiera):** elige **Partida rápida** como rival y pulsa **Buscar rival**. El juego
te empareja con otro capitán que esté buscando el mismo tipo de batalla y la misma versión. Si nadie aparece en un
minuto, se ofrece jugar contra la máquina. Entre desconocidos las botellas solo llevan frases predefinidas y los
nombres groseros se muestran como "Captain". Si el rival lleva 2 minutos desconectado, puedes reclamar la victoria.

`npm run deploy` publica la web **y** las reglas de la base de datos. Antes de compilar comprueba que
`.env.local` está completo: si falta, se detiene con un aviso en lugar de publicar una web sin juego online.

## Actualizar cuando haya cambios nuevos

```bash
git pull
```

```bash
npm install
```

```bash
npm run deploy
```

## Publicación automática (GitHub Actions)

Con esto no hace falta `npm run deploy`: cada vez que algo llega a la rama `main` de GitHub, el archivo
`.github/workflows/deploy.yml` pasa los tests, compila el juego y publica la web y las reglas. Se configura una vez.

### 1. Una cuenta de servicio (la "llave" con la que GitHub publica)

1. Entra en <https://console.cloud.google.com/iam-admin/serviceaccounts> y elige el proyecto `the-sunken-covenant`.
2. **Crear cuenta de servicio.** Nombre: `github-deploy`. Pulsa **Crear y continuar**.
3. En **Rol**, busca y elige **Administrador de Firebase** (*Firebase Admin*). **Continuar → Listo.**
4. Pulsa la cuenta recién creada → pestaña **Claves** → **Agregar clave → Crear clave nueva → JSON**. Se descarga
   un archivo `.json`. **Esa sí es secreta:** no la subas a git ni la compartas; bórrala del ordenador al terminar.

### 2. Los secretos en GitHub

En <https://github.com/soymachine/the-sunken-conventnat/settings/secrets/actions> pulsa **New repository secret**
seis veces:

| Nombre | Valor |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT` | el contenido entero del archivo `.json` del paso anterior |
| `VITE_FIREBASE_API_KEY` | igual que en `.env.local` (`apiKey`) |
| `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` (`the-sunken-covenant`) |
| `VITE_FIREBASE_APP_ID` | `appId` |
| `VITE_FIREBASE_DATABASE_URL` | `databaseURL` |

### 3. Usarlo

- Fusiona los cambios en `main` (por ejemplo, aceptando un *pull request*). En la pestaña **Actions** del
  repositorio verás el trabajo **Deploy**; en 3–5 minutos la web está actualizada.
- Para publicar sin cambiar nada: **Actions → Deploy → Run workflow**.
- Si sale en rojo, abre el trabajo: el paso que falla dice qué falta (un secreto, un test roto…). Si falla un test,
  no se publica nada y la web sigue como estaba.

## Si algo falla

- **El lobby dice "Online rooms need a Firebase project"** ("Las salas online necesitan un proyecto de
  Firebase"): la web se compiló sin `.env.local` (o sin `VITE_FIREBASE_DATABASE_URL`). Pasa, por ejemplo, al
  clonar el repositorio en otra carpeta: `.env.local` no está en git. Créalo en la carpeta desde la que publicas
  y repite `npm run deploy` (ahora se niega a publicar si falta).
- **Se queda en "Hailing the room…" o da error de permisos:** el acceso anónimo no está habilitado
  (paso 1.2) o las reglas no se publicaron (repite `npm run deploy`).
- **`databaseURL` no aparece en `firebaseConfig`:** crea primero la base de datos (paso 1.3) y vuelve
  a mirar la configuración. Tiene la forma
  `https://<proyecto>-default-rtdb.europe-west1.firebasedatabase.app`.
- **"No room with that code":** el código no existe o tiene un carácter mal; no usa las letras I y O
  ni los números 0 y 1.

## Cómo funciona

- Cada sala es `/rooms/{código}` con un registro de mensajes que solo se puede ampliar, nunca editar.
- La partida rápida usa `/queue/{modo}/{uid}`: cada capitán solo escribe su propia entrada; otro capitán solo
  puede escribir en ella el código de una sala **suya** reservada para él (`meta/invite`), y nadie más puede
  sentarse en esa sala.
- `database.rules.json` solo deja leer y escribir a los dos capitanes de la sala, y cada uno solo
  puede firmar mensajes como sí mismo.
- La posición de tu flota **no sale de tu navegador** durante la partida: tu cliente responde a los
  disparos que caen en tus aguas. Al terminar, ambos revelan colocación y movimientos, y cada cliente
  reproduce la partida del otro para comprobar que no mintió. Un tramposo queda señalado al final;
  no se le bloquea en el momento (para eso haría falta un servidor de pago).

## Probar en local sin proyecto

Necesita Java instalado.

```bash
npm run emulators
```

```bash
npm run dev:emu
```

Abre la dirección en dos ventanas de navegador distintas (una normal y otra privada, para que sean
dos jugadores diferentes).
