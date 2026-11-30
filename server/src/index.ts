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
import { CharacterCurrencies } from './types';
import {
  addItemToCharacterFile,
  parseSessionCoins,
  removeItemFromCharacterFile,
  removeItemFromSessionLoot,
  updateCharacterCurrenciesInFile,
  updateSessionCoinsLine,
} from './lootService';
import {
  adjustCharacterHpInFile,
  applyLongRestToCharacterFile,
  applyShortRestToCharacterFile,
  setDeathSavesInFile,
  setSpellSlotExpendedInFile,
  toggleConditionInFile,
  toggleHeroicInspirationInFile,
} from './mechanicsService';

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

interface PartyPollOption {
  id: string;
  label: string;
  votes: string[];
}

interface PartyPoll {
  id: string;
  question: string;
  options: PartyPollOption[];
  createdAt: string;
  closed: boolean;
}

const MAX_DM_HISTORY = 200;
const MAX_DM_SUGGESTIONS = 50;
let dmHistory: StoredDmMessage[] = [];
let dmSuggestions: StoredDmSuggestion[] = [];
let allowPlayerLevelUp = false;
let activePoll: PartyPoll | null = null;

function getChatHistoryFilePath(campaign: string): string {
  const { dirPath: campaignsDir } = resolveCampaignsDir(VAULT_PATH);
  const baseDir = campaign
    ? path.join(campaignsDir, campaign)
    : VAULT_PATH;
  return path.join(baseDir, '.dm_chat_history.json');
}

function loadDmHistoryForCampaign(campaign: string): StoredDmMessage[] {
  try {
    const fp = getChatHistoryFilePath(campaign);
    if (!fs.existsSync(fp)) return [];
    const raw = fs.readFileSync(fp, 'utf-8');
    const parsed = JSON.parse(raw) as { messages?: StoredDmMessage[] };
    if (Array.isArray(parsed.messages)) {
      return parsed.messages.slice(-MAX_DM_HISTORY);
    }
  } catch (err) {
    console.warn(`[ChatHistory] No se pudo leer historial de ${campaign}:`, err);
  }
  return [];
}

function saveDmHistoryForCampaign(campaign: string, messages: StoredDmMessage[]): void {
  try {
    const fp = getChatHistoryFilePath(campaign);
    const dir = path.dirname(fp);
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(
      fp,
      JSON.stringify({ messages: messages.slice(-MAX_DM_HISTORY) }, null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn(`[ChatHistory] No se pudo guardar historial de ${campaign}:`, err);
  }
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function pushDmHistory(msg: StoredDmMessage): void {
  dmHistory.push(msg);
  if (dmHistory.length > MAX_DM_HISTORY) {
    dmHistory = dmHistory.slice(-MAX_DM_HISTORY);
  }
  saveDmHistoryForCampaign(vaultWatcher.getActiveCampaign(), dmHistory);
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
dmHistory = loadDmHistoryForCampaign(vaultWatcher.getActiveCampaign());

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
    dmHistory = loadDmHistoryForCampaign(state.activeCampaign);
    dmSuggestions = [];
    activePoll = null;
    broadcastDmControl({ type: 'dm-reset' });
    for (const msg of dmHistory) {
      broadcastDmControl({ type: 'dm-system', message: msg });
    }
    broadcastDmControl({ type: 'dm-suggestion-clear' });
    broadcastDmControl({ type: 'dm-poll-update', poll: null });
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
  | { type: 'dm-levelup-permission'; allowed: boolean }
  | { type: 'dm-poll-update'; poll: PartyPoll | null }
  | {
      type: 'dm-concentration-alert';
      characterId: string;
      characterName: string;
      damageTaken: number;
      dc: number;
      conModifier: number;
    };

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
  } else if (evt.type === 'dm-done') {
    saveDmHistoryForCampaign(vaultWatcher.getActiveCampaign(), dmHistory);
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
    activePoll,
  });
});

/**
 * Reclama un objeto del botín de la sesión y lo añade al inventario de un personaje
 */
app.post('/api/loot/claim-item', (req: Request, res: Response) => {
  const { itemText, characterId, sessionId } = req.body as {
    itemText?: string;
    characterId?: string;
    sessionId?: string;
  };

  if (!itemText?.trim() || !characterId?.trim()) {
    res.status(400).json({ error: 'itemText y characterId son obligatorios.' });
    return;
  }

  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  const session =
    (sessionId && state.sessions.find((s) => s.id === sessionId)) || state.activeSession;

  if (!char || !session) {
    res.status(404).json({ error: 'Personaje o sesión no encontrados.' });
    return;
  }

  const removed = removeItemFromSessionLoot(session, itemText);
  if (!removed) {
    res.status(404).json({ error: 'El objeto ya fue repartido o no está en el botín.' });
    return;
  }

  addItemToCharacterFile(char, itemText);
  const nextState = vaultWatcher.refresh('loot-claim');
  broadcastVaultState(nextState, 'change', char.filePath);

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🎒 ${char.name.replace(/_/g, ' ')} reclamó del botín: ${itemText.trim()}`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Reparte las monedas del botín de la sesión (a un PJ o equitativamente entre todo el grupo)
 */
app.post('/api/loot/distribute-coins', (req: Request, res: Response) => {
  const { mode, characterId, sessionId } = req.body as {
    mode?: 'equal' | 'single';
    characterId?: string;
    sessionId?: string;
  };

  const state = vaultWatcher.getState();
  const session =
    (sessionId && state.sessions.find((s) => s.id === sessionId)) || state.activeSession;

  if (!session) {
    res.status(404).json({ error: 'Sesión no encontrada.' });
    return;
  }

  const pool = parseSessionCoins(session.discoveries.coins || '');
  const totalAny = pool.pc + pool.pp + pool.pe + pool.po + pool.ppt;
  if (totalAny === 0) {
    res.status(400).json({ error: 'No hay monedas disponibles para repartir en esta sesión.' });
    return;
  }

  if (mode === 'single') {
    const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
    if (!char) {
      res.status(404).json({ error: 'Personaje destino no encontrado.' });
      return;
    }
    updateCharacterCurrenciesInFile(char, pool);
    updateSessionCoinsLine(session, { pc: 0, pp: 0, pe: 0, po: 0, ppt: 0 });
    const nextState = vaultWatcher.refresh('loot-coins');
    broadcastVaultState(nextState, 'change', char.filePath);

    const sysMsg: StoredDmMessage = {
      id: `sys-${Date.now()}`,
      role: 'system',
      content: `🪙 ${char.name.replace(/_/g, ' ')} recogió las monedas del botín.`,
      timestamp: nowTimeLabel(),
    };
    pushDmHistory(sysMsg);
    broadcastDmControl({ type: 'dm-system', message: sysMsg });

    res.json({ ok: true, state: nextState });
    return;
  }

  if (state.characters.length === 0) {
    res.status(400).json({ error: 'No hay personajes en la campaña para repartir.' });
    return;
  }

  const count = state.characters.length;
  const share: CharacterCurrencies = {
    pc: Math.floor(pool.pc / count),
    pp: Math.floor(pool.pp / count),
    pe: Math.floor(pool.pe / count),
    po: Math.floor(pool.po / count),
    ppt: Math.floor(pool.ppt / count),
  };
  const remainder: CharacterCurrencies = {
    pc: pool.pc % count,
    pp: pool.pp % count,
    pe: pool.pe % count,
    po: pool.po % count,
    ppt: pool.ppt % count,
  };

  for (const char of state.characters) {
    updateCharacterCurrenciesInFile(char, share);
  }
  updateSessionCoinsLine(session, remainder);

  const nextState = vaultWatcher.refresh('loot-coins-equal');
  broadcastVaultState(nextState, 'change', session.filePath);

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🪙 Botín de monedas repartido equitativamente entre ${count} aventureros.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Comercio / transferencia directa de monedas e ítems entre personajes
 */
app.post('/api/trade', (req: Request, res: Response) => {
  const { fromCharacterId, toCharacterId, itemText, coins } = req.body as {
    fromCharacterId?: string;
    toCharacterId?: string;
    itemText?: string;
    coins?: Partial<CharacterCurrencies>;
  };

  if (!fromCharacterId || !toCharacterId || fromCharacterId === toCharacterId) {
    res.status(400).json({ error: 'Debes elegir dos personajes distintos para comerciar.' });
    return;
  }

  const state = vaultWatcher.getState();
  const fromChar = state.characters.find(
    (c) => c.id === fromCharacterId || c.fileName === fromCharacterId
  );
  const toChar = state.characters.find(
    (c) => c.id === toCharacterId || c.fileName === toCharacterId
  );

  if (!fromChar || !toChar) {
    res.status(404).json({ error: 'Uno de los personajes no existe.' });
    return;
  }

  const coinKeys: (keyof CharacterCurrencies)[] = ['pc', 'pp', 'pe', 'po', 'ppt'];
  const cleanCoins: CharacterCurrencies = { pc: 0, pp: 0, pe: 0, po: 0, ppt: 0 };
  let hasCoins = false;

  if (coins) {
    for (const k of coinKeys) {
      const val = Math.max(0, Math.floor(Number(coins[k] || 0)));
      if (val > fromChar.currencies[k]) {
        res.status(400).json({
          error: `${fromChar.name.replace(/_/g, ' ')} no tiene suficiente ${k.toUpperCase()}.`,
        });
        return;
      }
      if (val > 0) {
        cleanCoins[k] = val;
        hasCoins = true;
      }
    }
  }

  const hasItem = Boolean(itemText && itemText.trim());
  if (!hasItem && !hasCoins) {
    res.status(400).json({ error: 'Selecciona al menos un objeto o monedas para transferir.' });
    return;
  }

  if (hasItem && itemText) {
    const removed = removeItemFromCharacterFile(fromChar, itemText);
    if (!removed) {
      res.status(404).json({ error: 'El objeto seleccionado no se encontró en el inventario origen.' });
      return;
    }
    addItemToCharacterFile(toChar, itemText);
  }

  if (hasCoins) {
    updateCharacterCurrenciesInFile(fromChar, {
      pc: -cleanCoins.pc,
      pp: -cleanCoins.pp,
      pe: -cleanCoins.pe,
      po: -cleanCoins.po,
      ppt: -cleanCoins.ppt,
    });
    updateCharacterCurrenciesInFile(toChar, cleanCoins);
  }

  const nextState = vaultWatcher.refresh('player-trade');
  broadcastVaultState(nextState, 'change', toChar.filePath);

  const summaryParts: string[] = [];
  if (hasItem && itemText) summaryParts.push(itemText.trim());
  if (hasCoins) {
    const cList = coinKeys
      .filter((k) => cleanCoins[k] > 0)
      .map((k) => `${cleanCoins[k]} ${k.toUpperCase()}`);
    summaryParts.push(cList.join(', '));
  }

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🤝 Comercio: ${fromChar.name.replace(/_/g, ' ')} entregó ${summaryParts.join(
      ' y '
    )} a ${toChar.name.replace(/_/g, ' ')}.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

/**
 * Crea una nueva votación rápida de grupo (Party Poll) — solo DM
 */
app.post('/api/polls', requireDmPin, (req: Request, res: Response) => {
  const { question, options } = req.body as {
    question?: string;
    options?: string[];
  };

  if (!question?.trim() || !Array.isArray(options) || options.filter((o) => o.trim()).length < 2) {
    res.status(400).json({ error: 'La votación requiere una pregunta y al menos 2 opciones.' });
    return;
  }

  activePoll = {
    id: `poll-${Date.now()}`,
    question: question.trim().slice(0, 200),
    options: options
      .map((o) => o.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((label, idx) => ({
        id: `opt-${idx + 1}`,
        label: label.slice(0, 100),
        votes: [],
      })),
    createdAt: nowTimeLabel(),
    closed: false,
  };

  broadcastDmControl({ type: 'dm-poll-update', poll: activePoll });
  res.status(201).json({ ok: true, poll: activePoll });
});

/**
 * Registra o cambia el voto de un jugador en la votación activa
 */
app.post('/api/polls/vote', (req: Request, res: Response) => {
  if (!activePoll || activePoll.closed) {
    res.status(400).json({ error: 'No hay ninguna votación abierta en este momento.' });
    return;
  }

  const { voterName, optionId } = req.body as {
    voterName?: string;
    optionId?: string;
  };

  const cleanVoter = (voterName || 'Jugador').trim().slice(0, 60) || 'Jugador';
  const targetOption = activePoll.options.find((o) => o.id === optionId);
  if (!targetOption) {
    res.status(404).json({ error: 'Opción de votación no encontrada.' });
    return;
  }

  for (const opt of activePoll.options) {
    opt.votes = opt.votes.filter((v) => v.toLowerCase() !== cleanVoter.toLowerCase());
  }
  targetOption.votes.push(cleanVoter);

  broadcastDmControl({ type: 'dm-poll-update', poll: activePoll });
  res.json({ ok: true, poll: activePoll });
});

/**
 * Cierra o limpia la votación activa — solo DM
 */
app.post('/api/polls/close', requireDmPin, (req: Request, res: Response) => {
  const { clear } = req.body as { clear?: boolean };
  if (clear || !activePoll) {
    activePoll = null;
  } else {
    activePoll = { ...activePoll, closed: true };
  }
  broadcastDmControl({ type: 'dm-poll-update', poll: activePoll });
  res.json({ ok: true, poll: activePoll });
});

/**
 * Acciones mecánicas instantáneas en fichas `.md` (0 tokens de IA, solo DM)
 */
app.post('/api/mechanics/hp', requireDmPin, (req: Request, res: Response) => {
  const { characterId, delta } = req.body as { characterId?: string; delta?: number };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char || typeof delta !== 'number' || !Number.isFinite(delta)) {
    res.status(400).json({ error: 'characterId y delta numérico son obligatorios.' });
    return;
  }

  const result = adjustCharacterHpInFile(char, Math.trunc(delta));
  const nextState = vaultWatcher.refresh('mechanics-hp');
  broadcastVaultState(nextState, 'change', char.filePath);

  if (result.needsConcentrationCheck) {
    broadcastDmControl({
      type: 'dm-concentration-alert',
      characterId: char.id,
      characterName: char.name.replace(/_/g, ' '),
      damageTaken: result.damageTaken,
      dc: result.concentrationDc,
      conModifier: char.attributes.CON.modifier,
    });
  }

  res.json({ ok: true, ...result, state: nextState });
});

app.post('/api/mechanics/inspiration', requireDmPin, (req: Request, res: Response) => {
  const { characterId, active } = req.body as { characterId?: string; active?: boolean };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char) {
    res.status(404).json({ error: 'Personaje no encontrado.' });
    return;
  }
  const nextVal = toggleHeroicInspirationInFile(char, active);
  const nextState = vaultWatcher.refresh('mechanics-inspiration');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, heroicInspiration: nextVal, state: nextState });
});

app.post('/api/mechanics/death-saves', requireDmPin, (req: Request, res: Response) => {
  const { characterId, successes, failures } = req.body as {
    characterId?: string;
    successes?: number;
    failures?: number;
  };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char) {
    res.status(404).json({ error: 'Personaje no encontrado.' });
    return;
  }
  setDeathSavesInFile(
    char,
    typeof successes === 'number' ? successes : char.deathSaves.successes,
    typeof failures === 'number' ? failures : char.deathSaves.failures
  );
  const nextState = vaultWatcher.refresh('mechanics-death-saves');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, state: nextState });
});

app.post('/api/mechanics/condition', requireDmPin, (req: Request, res: Response) => {
  const { characterId, condition, active } = req.body as {
    characterId?: string;
    condition?: string;
    active?: boolean;
  };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char || !condition?.trim()) {
    res.status(400).json({ error: 'characterId y condition son obligatorios.' });
    return;
  }
  const conditions = toggleConditionInFile(char, condition, active);
  const nextState = vaultWatcher.refresh('mechanics-condition');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, conditions, state: nextState });
});

app.post('/api/mechanics/spell-slot', requireDmPin, (req: Request, res: Response) => {
  const { characterId, level, expended } = req.body as {
    characterId?: string;
    level?: number;
    expended?: number;
  };
  const state = vaultWatcher.getState();
  const char = state.characters.find((c) => c.id === characterId || c.fileName === characterId);
  if (!char || typeof level !== 'number' || typeof expended !== 'number') {
    res.status(400).json({ error: 'characterId, level y expended son obligatorios.' });
    return;
  }
  setSpellSlotExpendedInFile(char, level, expended);
  const nextState = vaultWatcher.refresh('mechanics-spell-slot');
  broadcastVaultState(nextState, 'change', char.filePath);
  res.json({ ok: true, state: nextState });
});

app.post('/api/mechanics/short-rest', requireDmPin, (req: Request, res: Response) => {
  const { entries } = req.body as {
    entries?: { characterId: string; hitDiceSpent: number; hpHealed: number }[];
  };
  if (!Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: 'Se requiere al menos un personaje para el Descanso Corto.' });
    return;
  }
  const state = vaultWatcher.getState();
  const summaryParts: string[] = [];

  for (const entry of entries) {
    const char = state.characters.find(
      (c) => c.id === entry.characterId || c.fileName === entry.characterId
    );
    if (!char) continue;
    applyShortRestToCharacterFile(
      char,
      Math.max(0, Math.trunc(entry.hitDiceSpent || 0)),
      Math.max(0, Math.trunc(entry.hpHealed || 0))
    );
    summaryParts.push(
      `${char.name.replace(/_/g, ' ')} (+${Math.max(0, Math.trunc(entry.hpHealed || 0))} HP)`
    );
  }

  const nextState = vaultWatcher.refresh('mechanics-short-rest');
  broadcastVaultState(nextState, 'change', 'short-rest');

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `⛺ Descanso Corto aplicado: ${summaryParts.join(', ')}.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
});

app.post('/api/mechanics/long-rest', requireDmPin, (_req: Request, res: Response) => {
  const state = vaultWatcher.getState();
  for (const char of state.characters) {
    applyLongRestToCharacterFile(char);
  }
  const nextState = vaultWatcher.refresh('mechanics-long-rest');
  broadcastVaultState(nextState, 'change', 'long-rest');

  const sysMsg: StoredDmMessage = {
    id: `sys-${Date.now()}`,
    role: 'system',
    content: `🌙 Descanso Largo completado: HP, espacios de conjuro y mitad de Dados de Golpe restaurados para todo el grupo.`,
    timestamp: nowTimeLabel(),
  };
  pushDmHistory(sysMsg);
  broadcastDmControl({ type: 'dm-system', message: sysMsg });

  res.json({ ok: true, state: nextState });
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
  saveDmHistoryForCampaign(vaultWatcher.getActiveCampaign(), dmHistory);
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

