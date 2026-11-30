import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Sparkles,
  Loader2,
  Wrench,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  RefreshCw,
  Square,
  MessageSquare,
  Dices,
  Swords,
  Tent,
  Moon,
  Flag,
  Maximize2,
  Minimize2,
  Type,
  Lock,
  ShieldCheck,
  Lightbulb,
  PenLine,
  X,
  User,
  FastForward,
  Cpu,
  AlertTriangle,
} from 'lucide-react';
import {
  buildContextualRulesDictionary,
  enhanceReactChildrenWithRules,
  QuickRuleLookupBar,
} from './ContextualRulesText';

export interface DmChatMessage {
  id: string;
  role: 'player' | 'dm' | 'error' | 'system';
  content: string;
  timestamp: string;
}

export interface DmActionSuggestion {
  id: string;
  playerName: string;
  text: string;
  timestamp: string;
}

export interface DmContextStats {
  activeThreadTurns: number;
  activeThreadChars: number;
  estimatedTokens: number;
  recommendedMaxTokens: number;
  usagePct: number;
  shouldRefresh: boolean;
}

export interface DmChatSharedProps {
  messages: DmChatMessage[];
  suggestions: DmActionSuggestion[];
  characterNames: string[];
  isProcessing: boolean;
  activeToolLabel: string | null;
  conversationId: string | null;
  activeCampaign?: string;
  isDmUnlocked: boolean;
  conditionsMap?: Record<string, string>;
  contextStats?: DmContextStats | null;
  onRequestUnlockDm: () => void;
  onSendPrompt: (
    prompt: string,
    newSession?: boolean,
    suggestionId?: string
  ) => Promise<void>;
  onSendSuggestion: (playerName: string, text: string) => Promise<void>;
  onDismissSuggestion: (id: string) => Promise<void>;
  onRefreshContext: () => Promise<void>;
  onResetSession: () => Promise<void>;
  onAbort: () => Promise<void>;
}

interface DmChatPanelProps extends DmChatSharedProps {
  isOpen: boolean;
  onToggleOpen: () => void;
}

const REMARK_PLUGINS = [remarkGfm];

const ChatMessageBubble = React.memo<{
  msg: DmChatMessage;
  largeFont: boolean;
  rulesDict: ReturnType<typeof buildContextualRulesDictionary>;
}>(({ msg, largeFont, rulesDict }) => {
  const markdownComponents: Components = useMemo(
    () => ({
      p: ({ children }) => (
        <p>{enhanceReactChildrenWithRules(children, rulesDict)}</p>
      ),
      li: ({ children }) => (
        <li>{enhanceReactChildrenWithRules(children, rulesDict)}</li>
      ),
      strong: ({ children }) => (
        <strong>{enhanceReactChildrenWithRules(children, rulesDict)}</strong>
      ),
      em: ({ children }) => (
        <em>{enhanceReactChildrenWithRules(children, rulesDict)}</em>
      ),
    }),
    [rulesDict]
  );

  if (msg.role === 'system') {
    return (
      <div className="flex items-center justify-center py-1">
        <span className="px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700/80 text-[11px] font-mono text-slate-300 text-center">
          {msg.content}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col ${
        msg.role === 'player' ? 'items-end' : 'items-start'
      }`}
    >
      <div
        className={`max-w-[92%] rounded-xl px-4 py-3 leading-relaxed ${
          largeFont ? 'text-base' : 'text-sm'
        } ${
          msg.role === 'player'
            ? 'bg-amber-500/20 border border-amber-500/35 text-amber-100'
            : msg.role === 'error'
            ? 'bg-rose-950/60 border border-rose-500/40 text-rose-200'
            : 'bg-slate-950/85 border border-slate-800 text-slate-200'
        }`}
      >
        <div className="flex items-center justify-between gap-3 mb-1.5 text-[11px] font-mono opacity-70">
          <span className="uppercase font-bold">
            {msg.role === 'player'
              ? 'Jugador'
              : msg.role === 'error'
              ? 'Error'
              : 'Dungeon Master'}
          </span>
          <span>{msg.timestamp}</span>
        </div>

        {msg.role === 'dm' ? (
          <div
            className={`prose prose-invert max-w-none space-y-2 leading-relaxed ${
              largeFont ? 'prose-base' : 'prose-sm'
            }`}
          >
            <ReactMarkdown
              remarkPlugins={REMARK_PLUGINS}
              components={markdownComponents}
            >
              {msg.content || '...'}
            </ReactMarkdown>
          </div>
        ) : (
          <p className="whitespace-pre-wrap">
            {enhanceReactChildrenWithRules(msg.content, rulesDict)}
          </p>
        )}
      </div>
    </div>
  );
});

function getQuickMacros(activeCampaign?: string) {
  const campaignFolder = activeCampaign?.trim() || '[NOMBRE_CAMPAÑA]';
  return [
    {
      id: 'start',
      label: 'Iniciar Sesión',
      icon: Dices,
      newSession: true,
      prompt:
        'Inicia la sesión leyendo las directivas en 00_Sistema/ (Dungeon_Master.md, Motor_Reglas_5e.md, Protocolo_Archivos_DM.md), las fichas en Personajes/ y la sesión activa en Sesiones/ de la campaña activa. Presenta el resumen inicial y la escena actual.',
    },
    {
      id: 'next-session',
      label: 'Nueva Sesión (Continuar)',
      icon: FastForward,
      newSession: true,
      prompt: `Retomamos la campaña activa \`Campañas/${campaignFolder}/\`. Ejecuta la secuencia de inicio de nueva jornada: 1. Carga las reglas y directivas de \`00_Sistema/\` (\`Dungeon_Master.md\`, \`Motor_Reglas_5e.md\`, \`Protocolo_Archivos_DM.md\` y \`Gestion_Bitacora_DnD.md\`). 2. Identifica la última sesión completada en \`Campañas/${campaignFolder}/Sesiones/\`, lee su bloque resumen (\`[!summary]\`), revisa \`Campañas/${campaignFolder}/Tramas_Activas.md\` y lee las fichas actualizadas en \`Campañas/${campaignFolder}/Personajes/\`. 3. Crea la siguiente nota correlativa (\`Sesion 0X.md\`) en \`Campañas/${campaignFolder}/Sesiones/\` clonando \`00_Sistema/Plantillas/_Plantilla_Sesion.md\`, rellena \`## ⏪ En el Episodio Anterior...\` con el resumen previo y carga el estado actual de HP y recursos del grupo. 4. Recapitula brevemente dónde quedamos, registra la entrada \`[Inicio]\` en \`## 📜 Registro en Vivo\` de la nueva sesión y danos la iniciativa para actuar.`,
    },
    {
      id: 'initiative',
      label: 'Tirar Iniciativa',
      icon: Swords,
      newSession: false,
      prompt:
        '¡Comienza un combate! Tira iniciativa para todos los combatientes, actualiza la tabla ## ⚔️ Rastreador de Combate e Iniciativa en la sesión activa y anuncia el primer turno.',
    },
    {
      id: 'short-rest',
      label: 'Descanso Corto',
      icon: Tent,
      newSession: false,
      prompt:
        'El grupo toma un Descanso Corto (1 hora). Aplica las reglas de Motor_Reglas_5e.md para Dados de Golpe y habilidades de descanso corto, actualiza las fichas y regístralo en la sesión.',
    },
    {
      id: 'long-rest',
      label: 'Descanso Largo',
      icon: Moon,
      newSession: false,
      prompt:
        'El grupo toma un Descanso Largo (8 horas). Restaura HP máximos, mitad de Dados de Golpe y espacios de conjuro según Motor_Reglas_5e.md, actualiza las fichas y regístralo en la sesión.',
    },
    {
      id: 'end-session',
      label: 'Cerrar Sesión',
      icon: Flag,
      newSession: false,
      prompt:
        'Cierra la sesión actual: genera el bloque [!summary] en ## 🏁 Cierre de Sesión, sincroniza el estado final de todas las fichas en Personajes/ y actualiza Tramas_Activas.md de la campaña activa si corresponde.',
    },
  ] as const;
}

interface DmChatSurfaceProps extends DmChatSharedProps {
  variant: 'floating' | 'embedded' | 'fullscreen';
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  onMinimize?: () => void;
}

const PLAYER_NAME_STORAGE_KEY = 'dnd_hud_player_name';

const DmChatSurface: React.FC<DmChatSurfaceProps> = ({
  variant,
  messages,
  suggestions,
  characterNames,
  isProcessing,
  activeToolLabel,
  conversationId,
  activeCampaign,
  isDmUnlocked,
  conditionsMap = {},
  contextStats,
  onRequestUnlockDm,
  onSendPrompt,
  onSendSuggestion,
  onDismissSuggestion,
  onRefreshContext,
  onResetSession,
  onAbort,
  isExpanded = false,
  onToggleExpand,
  onMinimize,
}) => {
  const [input, setInput] = useState('');
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | undefined>(
    undefined
  );
  const [suggestionInput, setSuggestionInput] = useState('');
  const [sendingSuggestion, setSendingSuggestion] = useState(false);
  const [selectedPlayerName, setSelectedPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(PLAYER_NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [largeFont, setLargeFont] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const rulesDict = useMemo(
    () => buildContextualRulesDictionary(conditionsMap),
    [conditionsMap]
  );

  const effectivePlayerName =
    selectedPlayerName && characterNames.includes(selectedPlayerName)
      ? selectedPlayerName
      : characterNames[0] || 'Jugador';

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: isProcessing ? 'auto' : 'smooth',
    });
  }, [messages, activeToolLabel, isProcessing]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isProcessing || !isDmUnlocked) return;
    const text = input.trim();
    const sugId = activeSuggestionId;
    setInput('');
    setActiveSuggestionId(undefined);
    await onSendPrompt(text, false, sugId);
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suggestionInput.trim() || sendingSuggestion) return;
    const text = suggestionInput.trim();
    setSendingSuggestion(true);
    try {
      await onSendSuggestion(effectivePlayerName, text);
      setSuggestionInput('');
    } finally {
      setSendingSuggestion(false);
    }
  };

  const handlePlayerNameChange = (name: string) => {
    setSelectedPlayerName(name);
    try {
      localStorage.setItem(PLAYER_NAME_STORAGE_KEY, name);
    } catch {
      // Ignorar
    }
  };

  return (
    <div
      className={
        variant === 'fullscreen'
          ? 'rounded-2xl leather-panel flex flex-col overflow-hidden h-[75vh] lg:h-full min-h-[480px] shadow-2xl'
          : variant === 'embedded'
          ? 'rounded-xl leather-panel flex flex-col overflow-hidden h-[72vh] min-h-[480px]'
          : `mb-2 rounded-2xl leather-panel backdrop-blur-xl shadow-[0_12px_45px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden transition-all duration-200 ${
              isExpanded
                ? 'w-[95vw] sm:w-[760px] lg:w-[960px] h-[84vh]'
                : 'w-[92vw] sm:w-[500px] md:w-[560px] h-[580px] max-h-[78vh]'
            }`
      }
    >
      {/* Cabecera */}
      <div className="px-4 py-3 crimson-banner border-x-0 border-t-0 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold text-amber-300 truncate">
                {variant === 'embedded'
                  ? 'Vista Detallada — Chat del Dungeon Master'
                  : 'Consola del Dungeon Master'}
              </h2>
              {isDmUnlocked ? (
                <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono text-emerald-300">
                  <ShieldCheck className="w-3 h-3" />
                  DM
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-300">
                  <Lock className="w-3 h-3 text-amber-400" />
                  Solo lectura
                </span>
              )}
            </div>
            <p className="text-[10px] font-mono text-slate-400 truncate">
              {activeCampaign ? `[${activeCampaign}] • ` : ''}
              {conversationId
                ? `Hilo activo: ${conversationId.slice(0, 12)}...`
                : 'Sincronizado en vivo'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Indicador de Contexto / Tokens de agy */}
          {contextStats && contextStats.estimatedTokens > 0 && (
            <div
              title={`Uso estimado del hilo de agy: ~${contextStats.estimatedTokens.toLocaleString()} tokens (${contextStats.activeThreadTurns} turnos). ${
                contextStats.shouldRefresh
                  ? 'Se recomienda usar Refrescar hilo para acelerar respuestas.'
                  : 'Contexto en rango óptimo.'
              }`}
              className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-mono font-bold ${
                contextStats.shouldRefresh
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 animate-pulse'
                  : 'bg-slate-900/90 text-emerald-300 border-slate-800'
              }`}
            >
              <Cpu className="w-3 h-3" />
              <span>
                ~{(contextStats.estimatedTokens / 1000).toFixed(1)}k tok (
                {contextStats.usagePct}%)
              </span>
            </div>
          )}

          {/* Buscador Contextual de Conjuros y Condiciones */}
          <QuickRuleLookupBar conditionsMap={conditionsMap} />

          <button
            type="button"
            onClick={() => setLargeFont((prev) => !prev)}
            title={largeFont ? 'Tamaño de texto normal' : 'Aumentar tamaño de texto'}
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
              largeFont
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-100 border-slate-800'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>{largeFont ? 'A+' : 'A'}</span>
          </button>

          {variant === 'floating' && onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={isExpanded ? 'Tamaño compacto' : 'Agrandar ventana'}
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-300 border border-slate-800"
            >
              {isExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {isDmUnlocked && (
            <>
              <button
                type="button"
                onClick={onRefreshContext}
                disabled={isProcessing}
                title="Refrescar hilo de IA (acelera respuestas conservando el chat visible y leyendo la escena desde Obsidian)"
                className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-emerald-300 hover:text-emerald-200 border border-slate-800 hover:border-emerald-500/40 text-[11px] font-medium flex items-center gap-1 disabled:opacity-40 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Refrescar hilo</span>
              </button>
              <button
                type="button"
                onClick={onResetSession}
                disabled={isProcessing}
                title="Limpiar chat y reiniciar hilo"
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-300 border border-slate-800 disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {variant === 'floating' && onMinimize && (
            <button
              type="button"
              onClick={onMinimize}
              title="Minimizar consola"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-100 border border-slate-800"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Aviso cuando el hilo de agy acumula mucho contexto y conviene usar Refrescar hilo */}
      {isDmUnlocked && contextStats?.shouldRefresh && (
        <div className="px-3.5 py-2 bg-amber-950/75 border-b border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Hilo de <code className="text-amber-300">agy</code> con{' '}
              <strong>
                ~{(contextStats.estimatedTokens / 1000).toFixed(1)}k tokens
              </strong>{' '}
              ({contextStats.activeThreadTurns} turnos). Conviene{' '}
              <strong>Refrescar hilo</strong> para respuestas más rápidas.
            </span>
          </div>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onRefreshContext}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] disabled:opacity-40 shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Refrescar hilo ahora</span>
          </button>
        </div>
      )}

      {/* Historial de Mensajes */}
      <div
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto p-4 space-y-3.5"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2">
            <MessageSquare className="w-8 h-8 text-amber-400/50" />
            <p className="text-sm text-slate-300 font-medium">
              {isDmUnlocked
                ? 'Envía una acción o usa una macro inferior para hablar con tu Dungeon Master IA (agy).'
                : 'Aún no hay mensajes en esta sesión. Aquí aparecerá en vivo la narración del Dungeon Master.'}
            </p>
            <p className="text-xs text-slate-500">
              Pasa el cursor sobre cualquier conjuro o condición resaltada para ver sus reglas 5e sin salir del chat.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <ChatMessageBubble
              key={msg.id}
              msg={msg}
              largeFont={largeFont}
              rulesDict={rulesDict}
            />
          ))
        )}

        {/* Indicador sutil de ejecución de herramientas en la bóveda */}
        {isProcessing && activeToolLabel && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-sky-950/40 border border-sky-500/30 text-xs text-sky-300 animate-pulse">
            <Wrench className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{activeToolLabel}</span>
          </div>
        )}

        {isProcessing && !activeToolLabel && (
          <div className="flex items-center gap-2 text-xs text-amber-300/80 px-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>El Dungeon Master está pensando...</span>
          </div>
        )}
      </div>

      {/* Bandeja de Sugerencias de Acciones de los Jugadores */}
      {suggestions.length > 0 && (
        <div className="px-3.5 py-2.5 bg-slate-950/95 border-t border-amber-500/30 space-y-2 max-h-44 overflow-y-auto">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <span className="flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
              <span>Sugerencias de Jugadores ({suggestions.length})</span>
            </span>
            <span className="text-[10px] font-mono text-slate-400 normal-case font-normal">
              {isDmUnlocked
                ? 'Envía o edita la acción sugerida'
                : 'En cola para aprobación del DM'}
            </span>
          </div>

          <div className="space-y-1.5">
            {suggestions.map((sug) => (
              <div
                key={sug.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-bold text-amber-300">
                      <User className="w-2.5 h-2.5" />
                      {sug.playerName}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {sug.timestamp}
                    </span>
                  </div>
                  <p className="text-slate-200 break-words">{sug.text}</p>
                </div>

                {isDmUnlocked && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() =>
                        onSendPrompt(`${sug.playerName}: ${sug.text}`, false, sug.id)
                      }
                      title="Aprobar y enviar directamente al DM (agy)"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] disabled:opacity-40 transition-colors"
                    >
                      <Send className="w-3 h-3" />
                      <span>Enviar</span>
                    </button>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => {
                        setInput(`${sug.playerName}: ${sug.text}`);
                        setActiveSuggestionId(sug.id);
                      }}
                      title="Copiar al campo de texto para editar antes de enviar"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] disabled:opacity-40 transition-colors"
                    >
                      <PenLine className="w-3 h-3 text-amber-400" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismissSuggestion(sug.id)}
                      title="Descartar sugerencia"
                      className="p-1 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 border border-slate-700 hover:border-rose-500/40 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {isDmUnlocked ? (
        <>
          {/* Macros de Acción Rápida */}
          <div className="px-3 py-2 bg-slate-950/70 border-t border-slate-800/80 flex items-center gap-1.5 overflow-x-auto">
            {getQuickMacros(activeCampaign).map((macro) => {
              const Icon = macro.icon;
              return (
                <button
                  key={macro.id}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onSendPrompt(macro.prompt, macro.newSession)}
                  className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-amber-500/20 text-[11px] font-medium text-slate-300 hover:text-amber-200 border border-slate-800 hover:border-amber-500/40 transition-colors disabled:opacity-40"
                >
                  <Icon className="w-3 h-3 text-amber-400" />
                  <span>{macro.label}</span>
                </button>
              );
            })}
          </div>

          {/* Input del DM */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-slate-950/90 border-t border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isProcessing}
              placeholder={
                isProcessing
                  ? 'Esperando respuesta del DM...'
                  : 'Describe una acción o comando al DM...'
              }
              className={`flex-1 bg-slate-900 border border-slate-700/90 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-slate-100 placeholder-slate-500 focus:outline-none disabled:opacity-50 ${
                largeFont ? 'text-base' : 'text-sm'
              }`}
            />
            {isProcessing ? (
              <button
                type="button"
                onClick={onAbort}
                title="Detener respuesta"
                className="px-3 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        </>
      ) : (
        <div className="p-3 bg-slate-950/95 border-t border-slate-800 space-y-2">
          <form
            onSubmit={handleSubmitSuggestion}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <select
              value={effectivePlayerName}
              onChange={(e) => handlePlayerNameChange(e.target.value)}
              title="Personaje que sugiere la acción"
              className="bg-slate-900 border border-slate-700/90 rounded-xl px-2.5 py-2 text-xs font-semibold text-amber-300 focus:outline-none focus:border-amber-500 max-w-[160px] truncate"
            >
              {characterNames.map((name) => (
                <option key={name} value={name} className="bg-slate-900 text-slate-100">
                  {name}
                </option>
              ))}
              <option value="Jugador" className="bg-slate-900 text-slate-100">
                Jugador
              </option>
            </select>

            <input
              type="text"
              value={suggestionInput}
              onChange={(e) => setSuggestionInput(e.target.value)}
              disabled={sendingSuggestion}
              placeholder="Sugerir acción al DM (ej. Investigo el altar)..."
              className="flex-1 min-w-[180px] bg-slate-900 border border-slate-700/90 focus:border-amber-500 rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={!suggestionInput.trim() || sendingSuggestion}
              className="px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40 shrink-0"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
              <span>Sugerir al DM</span>
            </button>
          </form>

          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span className="flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-amber-400 shrink-0" />
              <span>Modo Jugador — Tus sugerencias aparecen en la consola del DM.</span>
            </span>
            <button
              type="button"
              onClick={onRequestUnlockDm}
              className="text-amber-300 hover:text-amber-200 font-semibold underline-offset-2 hover:underline"
            >
              Ingresar PIN DM
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Vista detallada exclusiva del Chat DM (para pestaña central o pestaña principal del dashboard)
 */
export const DmChatView: React.FC<
  DmChatSharedProps & { fullScreen?: boolean }
> = React.memo(({ fullScreen, ...props }) => {
  return (
    <DmChatSurface
      {...props}
      variant={fullScreen ? 'fullscreen' : 'embedded'}
    />
  );
});

/**
 * Versión flotante minimizable en la esquina inferior derecha
 */
export const DmChatPanel: React.FC<DmChatPanelProps> = React.memo(({
  isOpen,
  onToggleOpen,
  ...shared
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end max-w-[calc(100vw-2rem)]">
      {isOpen && (
        <DmChatSurface
          {...shared}
          variant="floating"
          isExpanded={isExpanded}
          onToggleExpand={() => setIsExpanded((prev) => !prev)}
          onMinimize={onToggleOpen}
        />
      )}

      {/* Botón flotante para abrir/cerrar la Consola del DM */}
      <button
        type="button"
        onClick={onToggleOpen}
        className={`flex items-center gap-2 px-4 py-2.5 rounded-full shadow-xl text-xs font-display font-extrabold transition-all ${
          shared.isProcessing
            ? 'brass-btn animate-pulse'
            : isOpen
            ? 'brass-btn-dark'
            : 'brass-btn'
        }`}
      >
        {shared.isProcessing ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <MessageSquare className="w-4 h-4" />
        )}
        <span>{shared.isProcessing ? 'DM escribiendo...' : 'Consola DM'}</span>
        {shared.suggestions.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold bg-slate-950 text-amber-300 border border-amber-400/50">
            {shared.suggestions.length}
          </span>
        )}
        {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
});

