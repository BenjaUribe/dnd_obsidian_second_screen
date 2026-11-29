import fs from 'fs';
import http from 'http';
import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { VaultWatcher } from './watcher';
import { AgyRunner, DmStreamEvent } from './agyRunner';
import { resolveCampaignsDir } from './parser';

// Cargar variables de entorno desde la raíz del monorepo o directorio actual
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const PORT = Number(process.env.PORT || 3001);
const VAULT_PATH = process.env.VAULT_PATH || 'C:/Users/baua2/Documents/DnD';
const DM_PIN = (process.env.DM_PIN || '1234').trim();

interface StoredDmMessage {
  id: string;
  role: 'player' | 'dm' | 'error' | 'system';
  content: string;
  timestamp: string;
}

interface StoredDmSuggestion {
  id: string;
  playerName: string;
  text: string;
  timestamp: string;
}

const MAX_DM_HISTORY = 200;
const MAX_DM_SUGGESTIONS = 50;
let dmHistory: StoredDmMessage[] = [];
let dmSuggestions: StoredDmSuggestion[] = [];
let allowPlayerLevelUp = false;

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function pushDmHistory(msg: StoredDmMessage): void {
  dmHistory.push(msg);
  if (dmHistory.length > MAX_DM_HISTORY) {
    dmHistory = dmHistory.slice(-MAX_DM_HISTORY);
  }
}

function extractRequestPin(req: Request): string {
  const headerPin = req.headers['x-dm-pin'];
  if (typeof headerPin === 'string') return headerPin.trim();
  if (Array.isArray(headerPin) && headerPin[0]) return headerPin[0].trim();
  if (req.body && typeof req.body.pin === 'string') return req.body.pin.trim();
  return '';
}

function isAuthorizedDm(req: Request): boolean {
  return extractRequestPin(req) === DM_PIN;
}

function requireDmPin(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthorizedDm(req)) {
    res.status(401).json({
      error: 'PIN de DM requerido o incorrecto. Desbloquea el modo DM en la barra superior.',
    });
    return;
  }
  next();
}

const app = express();
app.use(cors());
app.use(express.json());

const vaultWatcher = new VaultWatcher(VAULT_PATH);
vaultWatcher.start();

const agyRunner = new AgyRunner(VAULT_PATH, vaultWatcher.getActiveCampaign());

// Conjunto de clientes SSE activos
const sseClients = new Set<Response>();

/**
 * Endpoint de estado y diagnóstico rápido
 */
app.get('/api/health', (_req: Request, res: Response) => {
  const state = vaultWatcher.getState();
  res.json({
    status: 'ok',
    vaultPath: VAULT_PATH,
    activeCampaign: state.activeCampaign,
    campaigns: state.campaigns,
    lastUpdated: state.lastUpdated,
    stats: {
      characters: state.characters.length,
      sessions: state.sessions.length,
      activeSession: state.activeSession?.title ?? null,
      quests: state.quests.length,
      entitiesIndexed: state.entityList.length,
      sseClients: sseClients.size,
    },
  });
});

/**
 * Carga inicial del estado completo de la bóveda (soporta ?campaign=...)
 */
app.get('/api/vault', (req: Request, res: Response) => {
  const requestedCampaign =
    typeof req.query.campaign === 'string' && req.query.campaign.trim()
      ? req.query.campaign.trim()
      : undefined;

  const prevCampaign = vaultWatcher.getActiveCampaign();
  if (requestedCampaign && requestedCampaign !== prevCampaign && !isAuthorizedDm(req)) {
    res.status(401).json({
      error: 'Solo el DM (con PIN) puede cambiar la campaña activa para la mesa.',
    });
    return;
  }

  const state = requestedCampaign
    ? vaultWatcher.setActiveCampaign(requestedCampaign)
    : vaultWatcher.getState();

  agyRunner.setActiveCampaign(state.activeCampaign);

  if (requestedCampaign && state.activeCampaign !== prevCampaign) {
    dmHistory = [];
    dmSuggestions = [];
    broadcastDmControl({ type: 'dm-reset' });
    broadcastDmControl({ type: 'dm-suggestion-clear' });
    broadcastVaultState(state, 'campaign-switch', `Campañas/${state.activeCampaign}`);
  }

  res.json(state);
});

/**
 * Sirve retratos de personajes desde `Campañas/[campaña]/Personajes/`
 */
app.get('/api/portraits', (req: Request, res: Response) => {
  const campaign =
    typeof req.query.campaign === 'string' && req.query.campaign.trim()
      ? req.query.campaign.trim()
      : vaultWatcher.getActiveCampaign();
  const relFile =
    typeof req.query.file === 'string' ? req.query.file.trim() : '';

  if (!relFile || relFile.includes('..')) {
    res.status(400).json({ error: 'Parámetro de archivo inválido.' });
    return;
  }

  const ext = path.extname(relFile).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) {
    res.status(400).json({ error: 'Formato de imagen no soportado.' });
    return;
  }

  const { dirPath: campaignsDir } = resolveCampaignsDir(VAULT_PATH);
  const charsDir = campaign
    ? path.resolve(campaignsDir, campaign, 'Personajes')
    : path.resolve(VAULT_PATH, 'Personajes');
  const fullPath = path.resolve(charsDir, relFile);

  if (!fullPath.startsWith(charsDir) || !fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Retrato no encontrado.' });
    return;
  }

  res.sendFile(fullPath);
});

/**
 * Fuerza una recarga manual del estado de la bóveda
 */
app.post('/api/refresh', (req: Request, res: Response) => {
  const requestedCampaign =
    (typeof req.body?.campaign === 'string' && req.body.campaign.trim()) ||
    (typeof req.query.campaign === 'string' && req.query.campaign.trim()) ||
    undefined;
  const state = vaultWatcher.refresh('manual-refresh', requestedCampaign);
  agyRunner.setActiveCampaign(state.activeCampaign);
  res.json(state);
});

/**
 * Stream Server-Sent Events (SSE) para sincronización en tiempo real (soporta ?campaign=...)
 */
app.get('/api/events', (req: Request, res: Response) => {
  const requestedCampaign =
    typeof req.query.campaign === 'string' && req.query.campaign.trim()
      ? req.query.campaign.trim()
      : undefined;

  const state = requestedCampaign
    ? vaultWatcher.setActiveCampaign(requestedCampaign)
    : vaultWatcher.getState();
  agyRunner.setActiveCampaign(state.activeCampaign);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  // Enviar evento inicial de conexión con el estado actual
  const initialPayload = JSON.stringify({
    type: 'initial',
    timestamp: new Date().toISOString(),
    state,
  });
  res.write(`event: vault-update\ndata: ${initialPayload}\n\n`);

  sseClients.add(res);

  // Heartbeat cada 25 segundos para mantener viva la conexión
  const keepAlive = setInterval(() => {
    res.write(`: heartbeat ${Date.now()}\n\n`);
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

const server = http.createServer(app);

// Soporte dual: también exponemos WebSockets en ws://localhost:3001/ws
const wss = new WebSocketServer({ server, path: '/ws' });

function broadcastVaultState(
  state: ReturnType<typeof vaultWatcher.getState>,
  event: string,
  filePath: string
): void {
  const message = JSON.stringify({
    type: 'update',
    event,
    filePath,
    timestamp: new Date().toISOString(),
    state,
  });

  for (const client of sseClients) {
    client.write(`event: vault-update\ndata: ${message}\n\n`);
  }

  for (const wsClient of wss.clients) {
    if (wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(message);
    }
  }
}

type DmBroadcastPayload =
  | DmStreamEvent
  | { type: 'dm-user-message'; message: StoredDmMessage }
  | { type: 'dm-system'; message: StoredDmMessage }
  | { type: 'dm-reset' }
  | { type: 'dm-suggestion-add'; suggestion: StoredDmSuggestion }
  | { type: 'dm-suggestion-remove'; id: string }
  | { type: 'dm-suggestion-clear' }
  | { type: 'dm-levelup-permission'; allowed: boolean };

function broadcastDmControl(evt: DmBroadcastPayload): void {
  const sseData = JSON.stringify(evt);
  for (const client of sseClients) {
    client.write(`event: dm-event\ndata: ${sseData}\n\n`);
  }

  const wsData = JSON.stringify({ type: 'dm-event', payload: evt });
  for (const wsClient of wss.clients) {
    if (wsClient.readyState === WebSocket.OPEN) {
      wsClient.send(wsData);
    }
  }
}

function broadcastDmEvent(evt: DmStreamEvent): void {
  if (evt.type === 'dm-start') {
    pushDmHistory({
      id: `dm-${Date.now()}`,
      role: 'dm',
      content: '',
      timestamp: nowTimeLabel(),
    });
  } else if (evt.type === 'dm-chunk') {
    const last = dmHistory[dmHistory.length - 1];
    if (last && last.role === 'dm') {
      last.content += evt.text;
    } else {
      pushDmHistory({
        id: `dm-${Date.now()}`,
        role: 'dm',
        content: evt.text,
        timestamp: nowTimeLabel(),
      });
    }
  } else if (evt.type === 'dm-error') {
    pushDmHistory({
      id: `err-${Date.now()}`,
      role: 'error',
      content: evt.message || 'Error al comunicarse con el DM.',
      timestamp: nowTimeLabel(),
    });
  }

  broadcastDmControl(evt);
}

/**
 * Valida el PIN de DM para desbloquear acciones protegidas en el HUD
 */
app.post('/api/dm/auth', (req: Request, res: Response) => {
  if (isAuthorizedDm(req)) {
    res.json({ ok: true });
    return;
  }
  res.status(401).json({ error: 'PIN de DM incorrecto.' });
});

/**
 * Estado actual del runner del Dungeon Master (agy), historial compartido y sugerencias de jugadores
 */
app.get('/api/dm/status', (_req: Request, res: Response) => {
  res.json({
    ...agyRunner.getStatus(),
    messages: dmHistory,
    suggestions: dmSuggestions,
    allowPlayerLevelUp,
  });
});

/**
 * Permite al DM habilitar o deshabilitar la subida de nivel para los jugadores
 */
app.post('/api/dm/level-up-permission', requireDmPin, (req: Request, res: Response) => {
  const { allowed } = req.body as { allowed?: boolean };
  allowPlayerLevelUp = typeof allowed === 'boolean' ? allowed : !allowPlayerLevelUp;
  broadcastDmControl({ type: 'dm-levelup-permission', allowed: allowPlayerLevelUp });
  res.json({ ok: true, allowPlayerLevelUp });
});

/**
 * Permite a un jugador ejecutar la subida de nivel cuando el DM la ha habilitado
 */
app.post('/api/dm/player-level-up', (req: Request, res: Response) => {
  if (!allowPlayerLevelUp && !isAuthorizedDm(req)) {
    res.status(403).json({
      error: 'El DM aún no ha habilitado la subida de nivel para los jugadores.',
    });
    return;
  }

  const { prompt, characterName, targetLevel, campaign } = req.body as {
    prompt?: string;
    characterName?: string;
    targetLevel?: number;
    campaign?: string;
  };

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'Los datos de subida de nivel son obligatorios.' });
    return;
  }

  if (agyRunner.getStatus().isProcessing) {
    res.status(409).json({
      error: 'El Dungeon Master está procesando otra acción. Intenta en unos segundos.',
    });
    return;
  }

  const activeCampaign =
    (typeof campaign === 'string' && campaign.trim()) ||
    vaultWatcher.getActiveCampaign();

  const label =
    typeof characterName === 'string' && characterName.trim()
      ? `⬆️ Subida de Nivel (${characterName.trim()}${
          typeof targetLevel === 'number' ? ` → Nivel ${targetLevel}` : ''
        })`
      : '⬆️ Subida de Nivel de Jugador';

  const userMsg: StoredDmMessage = {
    id: `player-${Date.now()}`,
    role: 'player',
    content: label,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(userMsg);
  broadcastDmControl({ type: 'dm-user-message', message: userMsg });

  agyRunner
    .runPrompt(prompt.trim(), { newSession: false, activeCampaign }, (evt) => {
      broadcastDmEvent(evt);
    })
    .catch((err) => {
      broadcastDmEvent({
        type: 'dm-error',
        message: err instanceof Error ? err.message : 'Error al procesar subida de nivel.',
      });
    });

  res.status(202).json({ ok: true, status: 'started' });
});

/**
 * Permite a cualquier jugador (sin PIN de DM) enviar una sugerencia de acción a la cola del DM
 */
app.post('/api/dm/suggestions', (req: Request, res: Response) => {
  const { playerName, text } = req.body as {
    playerName?: string;
    text?: string;
  };

  if (!text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'El texto de la sugerencia es obligatorio.' });
    return;
  }

  const cleanPlayer =
    typeof playerName === 'string' && playerName.trim()
      ? playerName.trim().slice(0, 60)
      : 'Jugador';
  const cleanText = text.trim().slice(0, 600);

  const suggestion: StoredDmSuggestion = {
    id: `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    playerName: cleanPlayer,
    text: cleanText,
    timestamp: nowTimeLabel(),
  };

  dmSuggestions.push(suggestion);
  if (dmSuggestions.length > MAX_DM_SUGGESTIONS) {
    dmSuggestions = dmSuggestions.slice(-MAX_DM_SUGGESTIONS);
  }

  broadcastDmControl({ type: 'dm-suggestion-add', suggestion });
  res.status(201).json({ ok: true, suggestion });
});

/**
 * Descarta una sugerencia de acción específica (solo DM)
 */
app.delete('/api/dm/suggestions/:id', requireDmPin, (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  dmSuggestions = dmSuggestions.filter((s) => s.id !== id);
  broadcastDmControl({ type: 'dm-suggestion-remove', id });
  res.json({ ok: true });
});

/**
 * Limpia todas las sugerencias pendientes (solo DM)
 */
app.delete('/api/dm/suggestions', requireDmPin, (_req: Request, res: Response) => {
  dmSuggestions = [];
  broadcastDmControl({ type: 'dm-suggestion-clear' });
  res.json({ ok: true });
});

/**
 * Reinicia el hilo de conversación y limpia el historial compartido
 */
app.post('/api/dm/reset', requireDmPin, (_req: Request, res: Response) => {
  agyRunner.resetSession();
  dmHistory = [];
  broadcastDmControl({ type: 'dm-reset' });
  res.json({ ok: true, ...agyRunner.getStatus() });
});

/**
 * Refresca el hilo interno de agy conservando el historial visible para los jugadores
 */
app.post('/api/dm/refresh-context', requireDmPin, (_req: Request, res: Response) => {
  agyRunner.resetSession();
  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content:
      '⚡ Hilo de IA refrescado para mayor velocidad. El próximo mensaje retomará la escena desde Obsidian.',
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });
  res.json({ ok: true, ...agyRunner.getStatus() });
});

/**
 * Aborta la ejecución actual del DM si está colgada
 */
app.post('/api/dm/abort', requireDmPin, (_req: Request, res: Response) => {
  const aborted = agyRunner.abort();
  res.json({ ok: aborted, ...agyRunner.getStatus() });
});

/**
 * Envía un prompt al Dungeon Master (agy) y transmite la respuesta por SSE y WebSocket
 */
app.post('/api/dm/prompt', requireDmPin, (req: Request, res: Response) => {
  const { prompt, displayPrompt, newSession, conversationId, campaign, suggestionId } = req.body as {
    prompt?: string;
    displayPrompt?: string;
    newSession?: boolean;
    conversationId?: string;
    campaign?: string;
    suggestionId?: string;
  };

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    res.status(400).json({ error: 'El campo "prompt" es obligatorio.' });
    return;
  }

  if (agyRunner.getStatus().isProcessing) {
    res.status(409).json({
      error: 'El Dungeon Master ya está procesando una acción. Espera a que termine.',
    });
    return;
  }

  if (typeof suggestionId === 'string' && suggestionId.trim()) {
    const sid = suggestionId.trim();
    dmSuggestions = dmSuggestions.filter((s) => s.id !== sid);
    broadcastDmControl({ type: 'dm-suggestion-remove', id: sid });
  }

  const activeCampaign =
    (typeof campaign === 'string' && campaign.trim()) ||
    vaultWatcher.getActiveCampaign();

  const userMsg: StoredDmMessage = {
    id: `player-${Date.now()}`,
    role: 'player',
    content:
      typeof displayPrompt === 'string' && displayPrompt.trim()
        ? displayPrompt.trim()
        : prompt.trim(),
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(userMsg);
  broadcastDmControl({ type: 'dm-user-message', message: userMsg });

  // Ejecutar en segundo plano y emitir eventos en streaming
  agyRunner
    .runPrompt(prompt, { newSession, conversationId, activeCampaign }, (evt) => {
      broadcastDmEvent(evt);
    })
    .catch((err) => {
      broadcastDmEvent({
        type: 'dm-error',
        message: err instanceof Error ? err.message : 'Error al ejecutar agy.',
      });
    });

  res.status(202).json({ ok: true, status: 'started' });
});

wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
  let requestedCampaign: string | undefined;
  try {
    const parsedUrl = new URL(req.url || '', `http://localhost:${PORT}`);
    const campParam = parsedUrl.searchParams.get('campaign');
    if (campParam && campParam.trim()) {
      requestedCampaign = campParam.trim();
    }
  } catch {
    // Ignorar error de URL malformada
  }

  const state = requestedCampaign
    ? vaultWatcher.setActiveCampaign(requestedCampaign)
    : vaultWatcher.getState();
  agyRunner.setActiveCampaign(state.activeCampaign);

  ws.send(
    JSON.stringify({
      type: 'initial',
      timestamp: new Date().toISOString(),
      state,
    })
  );

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string; campaign?: string };
      if (
        (msg.type === 'set-campaign' || msg.type === 'select-campaign') &&
        typeof msg.campaign === 'string' &&
        msg.campaign.trim()
      ) {
        const nextState = vaultWatcher.setActiveCampaign(msg.campaign.trim());
        agyRunner.setActiveCampaign(nextState.activeCampaign);
        broadcastVaultState(
          nextState,
          'campaign-switch',
          `Campañas/${nextState.activeCampaign}`
        );
      }
    } catch {
      // Ignorar mensajes no JSON
    }
  });
});

// Emitir actualizaciones tanto por SSE como por WebSocket cuando Chokidar detecte cambios
vaultWatcher.onUpdate((state, event, filePath) => {
  agyRunner.setActiveCampaign(state.activeCampaign);
  broadcastVaultState(state, event, filePath);
});

// Servir frontend compilado (`client/dist`) en puerto único para partidas LAN/Tailscale
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

server.listen(PORT, () => {
  const state = vaultWatcher.getState();
  console.log('====================================================');
  console.log(`🐉 D&D 5e Live Vault HUD - Backend activo`);
  console.log(`📡 HTTP API:   http://localhost:${PORT}/api/vault`);
  console.log(`⚡ SSE Stream: http://localhost:${PORT}/api/events`);
  console.log(`🔌 WebSocket:  ws://localhost:${PORT}/ws`);
  if (fs.existsSync(clientDistDir)) {
    console.log(`🌐 Web HUD:    http://localhost:${PORT}/ (client/dist)`);
  }
  console.log(`🔐 DM PIN:     configurado (${DM_PIN.length} caracteres)`);
  console.log(`📂 Bóveda:     ${VAULT_PATH}`);
  console.log(
    `🏕️ Campaña:    ${state.activeCampaign || '(ninguna)'} (${state.campaigns.length} disponibles)`
  );
  console.log(
    `📊 Indexados:  ${state.characters.length} PJs | ${state.sessions.length} Sesiones | ${state.quests.length} Misiones | ${state.entityList.length} Entidades`
  );
  console.log('====================================================');
});

