# 🐉 D&D 5e Live Vault HUD — Guía Completa de Funcionalidades

**D&D 5e Live Vault HUD** es una mesa virtual táctica en tiempo real (_Second Screen_ y HUD multijugador) conectada bidireccionalmente con tu bóveda de **Obsidian**, con temática de **Grimorio / Pergamino, Cuero y Bronce**.

---

## 1. Arquitectura General y Sincronización en Vivo

- **Lectura en tiempo real (`server/src/watcher.ts` y `server/src/parser.ts`):**
  - Observa `VAULT_PATH` con `chokidar` (`awaitWriteFinish`) y reintenta ante bloqueos de archivo (`EBUSY` / `EACCES`), conservando el último estado válido si ocurre un error transitorio.
  - Emite actualizaciones instantáneas por **Server-Sent Events (`/api/events`)** y **WebSocket (`/ws`)** a todos los navegadores conectados.
- **Modo Puerto Único para Partidas (Tailscale / Cloudflare Tunnel / LAN):**
  - `npm run build` compila servidor y cliente (con *code-splitting* en Vite mediante `manualChunks`).
  - `npm start` sirve la aplicación completa (web + API + SSE + WebSockets + retratos) desde un único puerto (`http://localhost:3001`), accesible vía **Tailscale** (`http://<IP-Tailscale>:3001`), LAN o túnel HTTPS.
  - En desarrollo (`npm run dev`), Vite expone `host: true` en el puerto `5173`.

---

## 2. Soporte Multi-Campaña

- Escanea automáticamente las subcarpetas dentro de `VAULT_PATH/Campañas/` (y mantiene compatibilidad con `Campaña/`).
- Cada campaña es independiente y contiene:
  - `Personajes/` (fichas `.md` y carpeta opcional `retratos/`)
  - `Sesiones/` (`Sesion 01.md`, `Sesion 02.md`, ...)
  - `Mundo/` (`Lugares/`, `PNJs/`, `Facciones/`, `Bestiario_Botin/`)
  - `Tramas_Activas.md`
  - `.dm_chat_history.json` (historial persistente del Chat DM por campaña)
- La referencia de reglas `00_Sistema/Reglas/Motor_Reglas_5e.md` y plantillas `00_Sistema/Plantillas/` son compartidas entre campañas.
- Selector de campaña en la barra superior (protegido para DM). Al cambiar de campaña, el servidor carga el estado y el historial de chat correspondiente y reinicia el hilo activo de `agy`.

---

## 3. Roles y Seguridad: Modo Jugador vs. DM Activo (PIN)

Configurado mediante `DM_PIN` en `.env` (por defecto `1234`):

- **Modo Jugador (por defecto, sin PIN):**
  - Acceso completo de lectura a todas las pestañas: fichas de personajes, bitácora, pistas/botín, mapa del mundo, misiones, reglas 5e, buscador `Ctrl+K` y Chat DM en vivo.
  - Puede usar la **Bandeja de Dados** local y tirar pruebas rápidas de atributos.
  - Puede enviar **sugerencias de acción** al DM, **votar** en encuestas activas, **reclamar botín / comerciar** entre personajes y **subir de nivel** (cuando el DM habilita `Subida PJ: ON`).
  - No puede enviar comandos directos a `agy`, modificar HP/estados/espacios de conjuro, lanzar descansos, cambiar de campaña ni crear/cerrar votaciones.
- **Modo DM Activo (desbloqueado con `DM_PIN`):**
  - Se guarda en `localStorage` para comodidad del DM y puede bloquearse en cualquier momento.
  - Habilita la consola completa de `agy`, controles mecánicos instantáneos, asistente de descansos, permiso de subida de nivel para jugadores, cambio de campaña y gestión de votaciones.

---

## 4. Vistas del Dashboard (5 Pestañas Principales)

1. **Vista General:** Diseño a pantalla completa en 3 columnas: *Grupo de Aventureros + Atlas del Mundo*, *Sesión Activa* (Bitácora / Pistas y Botín / Mapa / Chat DM) y *Bandeja de Dados + Tramas y Reglas*.
2. **Personajes (`CharactersView`):** Vista maestro-detalle con lista de aventureros a la izquierda y ficha completa en grande a la derecha (vitales, atributos en escudos, combate/habilidades, inventario/monedas/sintonización, conjuros y hoja de ruta 1–20).
3. **Registro y Mundo:** Vista amplia centrada en la bitácora cronológica, pistas/botín, mapa Point-Crawl y Atlas del Mundo.
4. **Misiones y Reglas:** Vista dedicada a `Tramas_Activas.md`, secciones de `Motor_Reglas_5e.md` y Atlas del Mundo.
5. **Chat DM:** Vista amplia exclusiva para seguir o dirigir la narración del Dungeon Master en tiempo real, acompañada de la bandeja de dados y el resumen del grupo.

---

## 5. Personajes, Retratos y Agilidad Mecánica (0 Tokens de IA)

- **Retratos Automáticos:**
  - Lee imágenes (`.png`, `.jpg`, `.jpeg`, `.webp`) desde `Campañas/[campaña]/Personajes/retratos/` por nombre de ficha o mediante `retrato:` en YAML, servidas en `/api/portraits`. Si un PJ no tiene imagen, muestra un emblema SVG.
- **Selector «Mi Personaje»:**
  - Botón de chincheta (`Pin`) en cada tarjeta para fijar tu personaje en `localStorage`, destacarlo con borde dorado y ordenarlo primero.
- **Controles Instantáneos en `.md` (solo DM):**
  - **HP rápido:** Botones `-5`, `-1`, `+1`, `+5` que actualizan `hp_actual` y `- **HP:**` al instante (añadiendo `Inconsciente` al caer a 0 HP y limpiándolo al curar).
  - **Inspiración Heroica:** Estrella clickeable para activar/gastar `[x]` / `[ ]`.
  - **Salvaciones contra Muerte:** Puntos de Éxito y Fallo clickeables (visibles cuando `HP <= 0` o hay marcas).
  - **Estados y Tooltips 5e (`ConditionBadge`):** Selector `+ Estado`, botón `×` para quitar estados, y tarjetas flotantes al pasar el mouse o hacer clic con la descripción mecánica exacta en español de cada condición (en fichas y en `CombatTracker`).
  - **Espacios de Conjuro:** Puntos clickeables en la ficha para gastar/recuperar espacios por nivel.
- **Asistente Interactivo de Descansos (`RestAssistantModal`):**
  - **Descanso Corto:** Tira Dados de Golpe (`1dX + CON` con CSPRNG) por personaje y aplica la curación directo al `.md`.
  - **Descanso Largo:** Restaura HP máximos, mitad de Dados de Golpe, limpia salvaciones/Inconsciente y reinicia todos los espacios de conjuro del grupo en un clic.
- **Alerta de Concentración Automática:**
  - Cuando un personaje con estado `Concentración` pierde HP, aparece un estandarte de alerta con `CD = max(10, floor(daño / 2))` y botón **«Tirar Salv. CON»** (si falla, retira `Concentración` automáticamente).
- **Asistente Híbrido de Subida de Nivel (`LevelUpModal`):**
  - Disponible por PX acumulados o por hito. Permite elegir HP (promedio oficial o tirada `1dX`), subclase, mejora de característica/dote, hoja de ruta 1–20 y nuevos conjuros.
  - El DM cuenta con el interruptor **`Subida PJ: ON / OFF`** para permitir que los jugadores ejecuten su subida de nivel sin PIN.

---

## 6. Reparto Directo de Botín y Comercio entre PJs

- **Desde la pestaña *Pistas y Botín* (`SessionFeed`):**
  - Botón **«Reclamar»** junto a cada objeto del botín de la sesión para moverlo directamente a `### Inventario` del personaje elegido.
  - Botones **«Repartir entre todos»** (división equitativa conservando el resto en la sesión) y **«Dar al PJ»** para las monedas de la sesión.
- **Comercio entre PJs (`LootTradeModal`):**
  - Botón **«Comerciar»** en *Grupo de Aventureros* para transferir monedas (`PO`, `PP`, `PE`, `PC`, `PPT`) y/o ítems entre dos personajes editando ambos `.md` al instante y notificando en el chat.

---

## 7. Votaciones Rápidas de Grupo (*Party Polls*)

- El DM puede lanzar encuestas rápidas con pregunta y opciones (`PartyPollWidget`).
- Todos los jugadores votan en vivo eligiendo su personaje, viendo porcentajes y votos en tiempo real por SSE.
- Al cerrar la votación, el DM puede enviar la opción ganadora directamente al Chat DM (`agy`).

---

## 8. Bitácora, Combate, Mapa del Mundo y Buscador

- **Registro en Vivo (`SessionFeed`):**
  - Entradas en orden inverso (más reciente arriba) con filtros por categoría (`Narrativa`, `Combate`, `PNJ`, `Descubrimiento`), badge de nuevas entradas sin revisar y bloque ambiental de la ubicación actual.
  - Selector de sesiones pasadas para consultar jornadas anteriores.
- **Rastreador de Combate (`CombatTracker`):**
  - Se muestra automáticamente cuando el combate está activo en la sesión, sincronizando bidireccionalmente por fecha de modificación (`mtimeMs`) entre `Sesion XX.md` y `Personajes/*.md`.
- **Mapa de Rutas Point-Crawl (`WorldMap`):**
  - Grafo interactivo arrastrable (pan & zoom) construido desde `Mundo/Lugares/*.md` (`conexiones` con `[[Destino]] | Distancia | Vía`), resaltando la ubicación actual en dorado y las ubicaciones `Rumoreado` con niebla de guerra.
- **Chips Interactivos (`WikiText`) y Buscador Global (`Ctrl + K` / `EntityDrawer`):**
  - Tarjetas flotantes rápidas al pasar el mouse por cualquier `[[WikiLink]]` y visor lateral completo (incluyendo *statblocks* de monstruos y fichas de objetos mágicos).

---

## 9. Consola del Dungeon Master IA (`agy`) y Sugerencias de Jugadores

- **Streaming y Persistencia:**
  - Ejecuta `agy` en segundo plano transmitiendo texto y uso de herramientas por SSE/WebSocket, y guarda el historial en `.dm_chat_history.json` por campaña.
- **Gestión de Contexto:**
  - Incluye botones **«Refrescar hilo»** (reinicia el contexto de `agy` manteniendo el chat visible y retomando desde Obsidian) y **«Reiniciar hilo»**.
  - Incluye macros rápidas: *Iniciar Sesión*, *Nueva Sesión (Continuar)* (crea la siguiente `Sesion 0X.md` desde `_Plantilla_Sesion.md`), *Tirar Iniciativa*, *Descanso Corto*, *Descanso Largo* y *Cerrar Sesión*.
- **Cola de Sugerencias de Jugadores:**
  - Los jugadores sin PIN pueden enviar sugerencias de acción asociadas a su personaje; el DM las ve en una bandeja con acciones de **Enviar**, **Editar** o **Descartar**.

---

## 10. API del Backend (`http://localhost:3001`)

| Categoría | Método y Ruta | Acceso | Descripción |
| :--- | :--- | :--- | :--- |
| **Bóveda** | `GET /api/health` | Público | Diagnóstico, estadísticas y campaña activa |
| **Bóveda** | `GET /api/vault` | Público (cambio de campaña: DM) | Estado completo `VaultState` |
| **Bóveda** | `POST /api/refresh` | Público | Fuerza re-parseo manual de la bóveda |
| **Tiempo Real** | `GET /api/events` / `WS /ws` | Público | Stream SSE y WebSocket de bóveda y eventos DM |
| **Retratos** | `GET /api/portraits` | Público | Sirve retratos de `Personajes/` de la campaña |
| **DM / Auth** | `POST /api/dm/auth` | Público | Valida `DM_PIN` |
| **DM / Chat** | `GET /api/dm/status` | Público | Estado de `agy`, historial, sugerencias, permiso de nivel y encuesta |
| **DM / Chat** | `POST /api/dm/prompt` | DM (PIN) | Envía prompt a `agy` |
| **DM / Chat** | `POST /api/dm/refresh-context` | DM (PIN) | Refresca hilo de `agy` conservando chat visible |
| **DM / Chat** | `POST /api/dm/reset` | DM (PIN) | Limpia historial y reinicia hilo |
| **DM / Chat** | `POST /api/dm/abort` | DM (PIN) | Aborta ejecución actual de `agy` |
| **Jugadores** | `POST /api/dm/suggestions` | Público | Envía sugerencia de acción al DM |
| **Jugadores** | `DELETE /api/dm/suggestions/:id` | DM (PIN) | Descarta sugerencia |
| **Nivel** | `POST /api/dm/level-up-permission` | DM (PIN) | Activa/desactiva subida de nivel para jugadores |
| **Nivel** | `POST /api/dm/player-level-up` | DM o Jugador (si habilitado) | Ejecuta subida de nivel en Obsidian |
| **Botín** | `POST /api/loot/claim-item` | Público | Mueve un objeto del botín de sesión al inventario del PJ |
| **Botín** | `POST /api/loot/distribute-coins` | Público | Reparte monedas equitativamente o a un PJ |
| **Comercio** | `POST /api/trade` | Público | Transfiere monedas/ítems entre dos PJs |
| **Votaciones** | `POST /api/polls` / `POST /api/polls/close` | DM (PIN) | Crea o cierra/limpia una encuesta de grupo |
| **Votaciones** | `POST /api/polls/vote` | Público | Registra o actualiza voto de un jugador |
| **Mecánicas** | `POST /api/mechanics/hp` | DM (PIN) | Ajusta HP y dispara alerta de concentración si aplica |
| **Mecánicas** | `POST /api/mechanics/inspiration` | DM (PIN) | Alterna Inspiración Heroica |
| **Mecánicas** | `POST /api/mechanics/death-saves` | DM (PIN) | Actualiza éxitos/fallos de salvación contra muerte |
| **Mecánicas** | `POST /api/mechanics/condition` | DM (PIN) | Añade o quita estados en `.md` |
| **Mecánicas** | `POST /api/mechanics/spell-slot` | DM (PIN) | Actualiza espacios de conjuro gastados |
| **Mecánicas** | `POST /api/mechanics/short-rest` | DM (PIN) | Aplica Descanso Corto y Dados de Golpe |
| **Mecánicas** | `POST /api/mechanics/long-rest` | DM (PIN) | Aplica Descanso Largo completo al grupo |
