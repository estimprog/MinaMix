# MinaMix

Buscaminas web moderno, con cuatro temáticas intercambiables, modo **Lógica Pura** sin adivinanzas, pistas inteligentes, sonido sintetizado y funcionamiento **offline** como PWA.

Hecho por **estimprog** · [https://github.com/estimprog](https://github.com/estimprog) · [estimprog@gmail.com](mailto:estimprog@gmail.com)

---

## Características

- **Cuatro temáticas en tiempo real** con `data-theme` y variables CSS:
  - **Neón Arcade**: azul profundo, bordes cian/magenta y minas con brillo energético.
  - **Retro 95**: gris clásico, biseles 3D, tipografía monoespaciada y colores tradicionales.
  - **Sonar Submarino**: verde radar, ondas al descubrir y minas navales.
  - **Zen Minimalista**: pasteles suaves, esquinas redondeadas y sombras delicadas.
- **Dificultades clásicas**: Principiante 9×9/10, Intermedio 16×16/40 y Experto 30×16/99. En móviles estrechos el Experto rota automáticamente a 16×30 para que las casillas sigan siendo jugables.
- **Personalizado**: filas, columnas y minas con validación automática (5–40 filas/columnas, máximo 1200 casillas).
- **Primer clic siempre seguro**: se despejan la casilla pulsada, sus 8 vecinas (recortadas en los bordes) y las zonas de ceros conectadas.
- **Lógica Pura**: un solver propio combina reglas básicas, subconjuntos, conteo global de minas y enumeración exacta por componentes para verificar que la partida se puede resolver sin adivinar.
- **Controles híbridos**:
  - PC: clic izquierdo descubre; derecho pone bandera; clic central o clic sobre un número con sus banderas completas hace _chording_.
  - Móvil: toque corto descubre; pulsación larga pone bandera (con vibración si el dispositivo la soporta); botón grande **Excavar / Bandera**.
- **Combo y puntuación** con multiplicador por despejes rápidos, cronómetro y minas restantes.
- **Pistas inteligentes**: dos por partida (una extra si el tablero lógico no se pudo verificar a tiempo). La pista nunca destapa una mina.
- **Audio sintetizado** con Web Audio API: excavar, bandera, cascada, pista, victoria y explosión. Silenciable y persistente.
- **Estadísticas locales** por dificultad: partidas, victorias, porcentaje, mejor tiempo, racha y mejor combo.
- **Reto diario**: mismo tablero para todos los jugadores, con semilla derivada de la fecha UTC.
- **Partículas en canvas** al ganar y al explotar.
- **PWA instalable y 100 % offline** tras la primera visita.
- **Consentimiento y privacidad**: banner de cookies con aceptar/rechazar, políticas de privacidad y términos, y borrado de datos locales desde la propia app.

---

## Controles y atajos

| Acción                 | PC                                                   | Móvil                                 | Teclado                |
| ---------------------- | ---------------------------------------------------- | ------------------------------------- | ---------------------- |
| Descubrir              | Clic izquierdo                                       | Toque corto                           | `Enter` / `Espacio`    |
| Bandera                | Clic derecho                                         | Pulsación larga o modo bandera        | `F` sobre la casilla   |
| Chording               | Clic central o clic en número con banderas completas | Clic en número con banderas completas | —                      |
| Reiniciar              | Botón reiniciar                                      | Botón reiniciar                       | `R`                    |
| Cambiar tema           | Selector de temática                                 | Selector de temática                  | `T`                    |
| Modo bandera           | Botón Excavar/Bandera                                | Botón Excavar/Bandera                 | `F`                    |
| Silenciar              | Botón de sonido                                      | Botón de sonido                       | `M`                    |
| Pista                  | Botón Pista                                          | Botón Pista                           | `H`                    |
| Moverse por el tablero | —                                                    | —                                     | Flechas, `Home`, `End` |

---

## PWA y modo offline

- `manifest.json` con `name`/`short_name` **MinaMix**, `display: standalone`, `start_url: "./"`, `scope: "./"`, iconos `any` y `maskable`.
- `sw.js` con estrategia **Cache-First** y precarga de todos los activos de ejecución (HTML, CSS, módulos JS, manifest e iconos).
- El botón **Instalar app** aparece cuando el navegador lanza `beforeinstallprompt`.
- En iOS/iPadOS no existe ese evento: usa **Compartir → Añadir a pantalla de inicio** (está explicado en el propio juego).

> Al publicar una actualización, sube la versión de `package.json` y `CACHE_NAME` en `sw.js` (por ejemplo de `minamix-v1.2.0` a `minamix-v1.2.1`) para que los usuarios reciban los archivos nuevos. `npm test` comprueba que ambos valores coincidan y que la lista `ASSETS` cubra todos los archivos de ejecución.

---

## Contador de visitas

El pie de página muestra un contador anónimo mediante la API de **Abacus**:

```
GET https://abacus.jasoncameron.dev/hit/estimprog/minamix
```

- **Solo se activa si aceptas** el banner de consentimiento. Si rechazas, no se hace ninguna petición al contador.
- El valor se guarda en `localStorage` y se muestra al instante.
- Si falla la red, hay timeout (4 s) o el usuario está sin conexión, se muestra el último valor cacheado o `—`, sin bloquear ni romper el juego.
- En una misma carga de página solo se envía un hit, aunque cambies de opinión varias veces.
- Para usar otro espacio o clave, cambia `API_URL` en `js/abacus.js`.

## Privacidad, términos y borrado de datos

- Banner de consentimiento con **Aceptar** y **Rechazar** (misma prominencia), reabrible desde el enlace **Cookies** del pie.
- Diálogos completos de **Privacidad** y **Términos y condiciones** en español.
- MinaMix **no usa cookies**: guarda preferencias, récords y consentimiento en `localStorage`.
- El botón **Eliminar mis datos** (dentro de Privacidad) borra todas las claves `minamix.*` de `localStorage`/`sessionStorage` tras una confirmación en dos pasos y recarga la app. La caché offline del service worker se conserva porque no contiene datos personales.

---

## Estructura del proyecto

```
MinaMix/
├── index.html
├── manifest.json
├── sw.js
├── icon.svg
├── icon-192.png
├── icon-512.png
├── apple-touch-icon.png
├── css/
│   └── styles.css          # Temas, tablero, HUD y responsive
├── js/
│   ├── main.js             # Arranque
│   ├── app.js              # Controlador de interfaz y eventos
│   ├── game.js             # Partida, combo, cronómetro y pistas
│   ├── board.js            # Minas, revelado, banderas y chording
│   ├── generator.js        # Primer clic seguro y generación lógica
│   ├── solver.js           # Solver lógico de Buscaminas
│   ├── config.js           # Dificultades y validación
│   ├── rng.js              # Aleatoriedad determinista
│   ├── themes.js           # Temáticas
│   ├── audio.js            # Sintetizador Web Audio
│   ├── stats.js            # Récords en localStorage
│   ├── particles.js        # Partículas en canvas
│   ├── abacus.js           # Contador de visitas
│   ├── consent.js          # Consentimiento y borrado de datos
│   ├── persistence.js      # Partida en curso
│   ├── pwa.js              # Service worker e instalación
│   ├── logic-worker.js     # Generación lógica en Web Worker
│   ├── types.d.ts          # Extensiones de tipos del navegador
│   └── ui/
│       ├── render.js       # Formato y HTML de estadísticas
│       ├── dialogs.js      # Diálogos nativos
│       └── consent.js      # Interfaz de consentimiento y privacidad
├── scripts/
│   ├── serve.mjs           # Servidor estático de desarrollo
│   ├── check-sw.mjs        # Versión y activos del service worker
│   ├── generate-icons.mjs  # Genera los PNG reales sin dependencias
│   └── test-core.mjs       # Pruebas del solver y la generación
├── tests/
│   └── smoke.spec.js       # Pruebas e2e con Playwright
├── .github/
│   └── workflows/ci.yml    # Lint, formato, tipos, pruebas y e2e
├── tsconfig.json           # Comprobación de tipos (checkJs)
└── package.json            # Scripts y dependencias de desarrollo
```

Todas las rutas son relativas (`./`) para que funcione tanto en la raíz como en un subdirectorio de GitHub Pages.

---

## Desarrollo local

No hay build: el juego se sirve tal cual. Solo necesitas servir la carpeta por HTTP (los módulos ES y el service worker no funcionan desde `file://`):

```bash
npm install        # dependencias de desarrollo (lint, tipos y pruebas)
npm run serve      # http://127.0.0.1:4173
```

También vale cualquier servidor estático: `python -m http.server 4173`.

### Pruebas

```bash
npm test           # núcleo + comprobación del service worker
npm run lint       # ESLint
npm run typecheck  # TypeScript en modo checkJs
npm run format:check
npm run test:e2e   # Playwright
```

`npm test` comprueba en Node que el solver nunca abre una mina, valida las probabilidades y la persistencia, y verifica que `CACHE_NAME` y `ASSETS` del service worker estén sincronizados con el proyecto.

Para las pruebas e2e hace falta instalar los navegadores de Playwright (`npx playwright install`, o solo Chromium) o indicar un Chrome del sistema:

```bash
# macOS / Linux
PW_CHANNEL=chrome npm run test:e2e
```

```powershell
# Windows (PowerShell)
$env:PW_CHANNEL='chrome'; npm run test:e2e
```

### Regenerar iconos

```bash
npm run icons
```

El script `scripts/generate-icons.mjs` dibuja el icono con supersampling y escribe `icon-192.png`, `icon-512.png` y `apple-touch-icon.png` usando solo `node:zlib` (sin librerías externas). `icon.svg` es el diseño vectorial editable.

---

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub, por ejemplo `MinaMix`.
2. Inicializa git en esta carpeta y sube el contenido:

   ```bash
   git init
   git add .
   git commit -m "MinaMix: buscaminas PWA"
   git branch -M main
   git remote add origin https://github.com/TU-USUARIO/MinaMix.git
   git push -u origin main
   ```

3. En GitHub entra en **Settings → Pages**.
4. En **Build and deployment** elige **Deploy from a branch**.
5. Selecciona la rama **main** y la carpeta **/ (root)**. Guarda.
6. Espera un minuto y abre:

   ```
   https://TU-USUARIO.github.io/MinaMix/
   ```

No hace falta configurar nada más: el manifest, el service worker y los iconos usan rutas relativas, por lo que funcionan en el subdirectorio del repositorio. GitHub Pages sirve por HTTPS, requisito para instalar la PWA.

---

## Datos y privacidad

- Las estadísticas, el tema, el silencio, el consentimiento y el último contador de visitas se guardan **solo en tu dispositivo** (`localStorage`).
- El contador de visitas solo envía una petición anónima a Abacus **si aceptas** el banner; no usa cookies ni identificadores personales.
- Puedes rechazarlo, cambiar de opinión desde **Cookies** y borrar todo desde **Privacidad → Eliminar mis datos**.
- No hay cuentas, anuncios ni analítica adicional.

---

## Licencia

Este proyecto se distribuye bajo licencia **GPL-3.0-or-later** (copyleft). Consulta el archivo [LICENSE](./LICENSE).

## Créditos

Diseño, código y solver: **estimprog**.
Hecho con HTML5, CSS3 moderno y JavaScript Vanilla ES6+ modular. Sin frameworks ni dependencias externas.
