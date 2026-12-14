# Orbit

Orbit es una aplicación de escritorio para conversar con tu gente: comunidades y canales, mensajes directos, fotos y archivos, y llamadas de voz y vídeo. Está construida con **Tauri 2 + React 19 + TypeScript** en el cliente y **Node.js + Express + Socket.IO + SQLite** en el servidor, así que puedes autoalojarla y tus datos se quedan en tu máquina.

La interfaz está íntegramente en español, con tema oscuro, cuatro acentos de color y diseño adaptado a ventanas pequeñas.

## Qué incluye

- **Comunidades y canales** de texto y voz, con códigos de invitación y roles (propietario, administrador, miembro).
- **Mensajes directos** entre cualquier par de personas.
- **Chat en tiempo real** con Socket.IO: mensajes, edición, borrado, reacciones, indicador de escritura, presencia y confirmaciones de lectura.
- **Markdown seguro** en los mensajes, con enlaces, código y tablas.
- **Fotos y archivos** con validación por contenido real (no solo por extensión), miniaturas y visor de imágenes.
- **Llamadas de voz y vídeo** WebRTC de hasta 8 personas, con cámara, micrófono, pantalla compartida y llamadas entrantes.
- **Búsqueda** de mensajes y de personas, perfiles con biografía y estado personalizado.
- **Notificaciones internas, sonidos sintetizados, atajos de teclado** y preferencias locales (acento, movimiento, sonido).
- **Instalador nativo de Windows** mediante Tauri 2 y NSIS.

## Estructura

```
Orbit/
├─ server/            API REST + Socket.IO + SQLite (node:sqlite)
│  ├─ src/
│  └─ data/           Base de datos generada en tiempo de ejecución
├─ desktop/           Cliente React + Vite
│  ├─ src/
│  └─ src-tauri/      Envoltorio nativo de Tauri 2
├─ scripts/smoke.mjs  Pruebas de humo de API, sockets y llamadas
└─ package.json       Monorepo npm con scripts de desarrollo y empaquetado
```

## Requisitos

- **Node.js 22.13 o superior** (probado con Node 26). Se usa `node:sqlite`, incluido en Node.
- **Rust** estable con el objetivo `x86_64-pc-windows-msvc`.
- **Visual Studio 2026** (o Build Tools) con la carga **Desarrollo para escritorio con C++** y el **Windows SDK**.
- **WebView2** en Windows 10/11 (viene preinstalado en Windows 11).

> El compilador de Rust no basta por sí solo: necesita `link.exe` y las librerías del Windows SDK. Si `cargo` falla con «link.exe not found» o errores de `kernel32.lib`, repara la instalación de Visual Studio o añade el SDK desde el instalador.

## Puesta en marcha

```bash
# 1. Dependencias
npm install

# 2. Configuración del servidor
copy server\.env.example server\.env
#   Edita server\.env y define un JWT_SECRET largo y aleatorio.

# 3. Arranca servidor y cliente web
npm run dev
```

Abre **http://localhost:5173**. El servidor de la API queda en **http://localhost:4000**.

Crea una cuenta. Al registrarte entras automáticamente en la comunidad pública **Orbit Community** (código de invitación `ORBIT`) y se crea tu espacio privado **Mi espacio** con canales de texto y voz.

### Aplicación de escritorio

```bash
npm run app        # Tauri en modo desarrollo (ventana nativa con recarga en caliente)
npm run app:build  # Instalador NSIS en desktop/src-tauri/target/release/bundle/nsis
```

> En Windows, si `cargo` no está en el PATH de la terminal, ejecuta `scripts\build-windows.bat`: carga el entorno de Visual Studio, añade el toolchain de Rust y compila el instalador. El `.exe` no está firmado digitalmente, así que SmartScreen puede pedir confirmación la primera vez.

El instalador permite instalar para el usuario actual sin permisos de administrador. La aplicación empaquetada guarda las preferencias y la dirección del servidor por usuario; en el primer arranque apunta a `http://localhost:4000`, pero puedes cambiarla desde la pantalla de acceso, en «Servidor de Orbit».

## Conectar personas de distintos equipos

El chat no necesita ningún servicio de terceros, pero todos los participantes tienen que poder llegar al mismo servidor.

### En la misma red (LAN)

1. Arranca el servidor con `npm run dev:server` (escucha en `0.0.0.0:4000`).
2. Averigua la IP local del equipo servidor: `ipconfig`.
3. En los demás equipos, abre la app o el navegador y usa `http://192.168.x.x:4000`.
4. Permite el puerto 4000 en el firewall de Windows si hace falta.

Para usar la app nativa en otro equipo no necesitas instalar Node: instala el `.exe` de Orbit y escribe la IP del servidor en la pantalla de acceso.

### En internet

Puedes desplegar el servidor en un VPS, Render, Railway, Fly.io o cualquier plataforma que permita WebSockets, y servir el cliente web desde el mismo proceso:

```bash
npm run build       # genera desktop/dist
npm run build:server
npm start           # el servidor sirve la web en http://localhost:4000
```

En producción, coloca el servidor detrás de HTTPS (Caddy, Nginx, Cloudflare Tunnel…) y configura `PUBLIC_URL`. WebSocket y HTTPS son obligatorios para el micrófono y la cámara fuera de `localhost`.

### Docker

```bash
# Crea un archivo .env junto a docker-compose.yml con:
# JWT_SECRET=una-cadena-larga-y-aleatoria
docker compose up -d --build
```

El servicio queda en el puerto 4000, sirve la interfaz web y guarda la base de datos y los archivos en volúmenes persistentes.

### Variables de entorno

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `PORT` | `4000` | Puerto HTTP y de sockets. |
| `HOST` | `0.0.0.0` | Interfaz de escucha. |
| `JWT_SECRET` | — (obligatorio en producción) | Firma de los tokens de sesión. |
| `JWT_EXPIRES_IN` | `7d` | Duración de la sesión. |
| `DATA_DIR` | `server/data` | Carpeta de la base de datos SQLite. |
| `UPLOAD_DIR` | `server/uploads` | Carpeta de archivos subidos. |
| `MAX_UPLOAD_MB` | `20` | Tamaño máximo por archivo (1–100). |
| `PUBLIC_URL` | vacío | URL pública para enlaces externos. |
| `ICE_SERVERS` | STUN de Google | JSON con servidores STUN/TURN para WebRTC. |

## Llamadas entre redes distintas

Orbit usa WebRTC en malla: cada participante se conecta al resto. Con STUN público funciona en muchas redes domésticas, pero **para redes corporativas, simétricas o con NAT estricto necesitas un TURN**.

Ejemplo con coturn:

```env
ICE_SERVERS=[{"urls":"stun:turn.mi-dominio.com:3478"},{"urls":"turn:turn.mi-dominio.com:3478","username":"orbit","credential":"una-clave-larga"}]
```

El servidor entrega esa lista a los clientes en el arranque; no hace falta recompilar la app. Las llamadas admiten hasta 8 personas y la pantalla compartida usa la misma conexión de vídeo.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor + cliente web con recarga en caliente. |
| `npm run dev:server` | Solo el servidor (útil para una LAN). |
| `npm run dev:desktop` | Solo el cliente web. |
| `npm run build` | Typecheck y compilación del cliente. |
| `npm run build:server` | Compila la API a `server/dist`. |
| `npm start` | Servidor en modo producción (sirve `desktop/dist` si existe). |
| `npm run app` | App nativa Tauri en desarrollo. |
| `npm run app:build` | Instalador de Windows. |
| `node scripts/smoke.mjs` | Pruebas de humo: registro, chat, adjuntos, invitaciones, DMs y llamadas. |

Las pruebas de humo necesitan el servidor arrancado y crean cuentas de prueba con nombres aleatorios. Se pueden lanzar contra otro servidor con `ORBIT_TEST_URL=https://mi-orbit`.

## Datos, copias y seguridad

- La base de datos es un archivo SQLite (`server/data/orbit.db` o el que indique `DATA_DIR`). Para hacer una copia, detén el servidor y copia `orbit.db` junto con la carpeta `uploads`.
- Las contraseñas se guardan con bcrypt y las sesiones usan JWT firmados. No se almacena ningún token en el servidor.
- Los archivos se validan por sus primeros bytes, se renombran con un identificador aleatorio y se sirven con `X-Content-Type-Options: nosniff`.
- El registro está abierto por defecto. Si expones el servidor a internet, usa HTTPS, un `JWT_SECRET` fuerte y limita el acceso con el proxy o la red.
- Orbit no implementa cifrado de extremo a extremo: el servidor puede leer los mensajes. Es un chat autoalojado de confianza, no un servicio anónimo.

## Limitaciones conocidas

- Las llamadas usan malla P2P (máximo 8 personas). Para grupos grandes haría falta un SFU como LiveKit o mediasoup.
- No hay verificación por correo ni recuperación de contraseña; las cuentas se gestionan desde el servidor.
- Los archivos se guardan en disco local. Para varios servidores o alta disponibilidad habría que añadir almacenamiento compartido.
- La app nativa está configurada para Windows. Tauri permite compilar para macOS y Linux, pero no se han probado en esta entrega.

## Resolución de problemas

**«link.exe not found» al compilar Tauri.** Abre el instalador de Visual Studio, modifica la instalación y asegúrate de tener «Desarrollo para escritorio con C++» y un Windows SDK. Después, cierra y vuelve a abrir la terminal.

**La app no conecta.** Comprueba que el servidor esté arrancado, que la dirección sea la correcta y que el puerto 4000 esté permitido en el firewall. En la app, el botón «Servidor de Orbit» de la pantalla de acceso permite cambiarla.

**No se oye la llamada.** Revisa los permisos de micrófono de Windows y que el TURN esté configurado si las personas están en redes distintas. Los navegadores exigen HTTPS fuera de `localhost` para acceder al micrófono.

**Puerto 4000 ocupado.** Cambia `PORT` en `server/.env` y arranca de nuevo. En desarrollo, el cliente usa la URL guardada o `http://localhost:4000`; puedes ajustarla desde la pantalla de acceso.

---

Hecho con cariño para que tus conversaciones encuentren su órbita.
