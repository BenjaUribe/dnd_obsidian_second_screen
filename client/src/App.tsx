import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Search,
  Radio,
  RefreshCw,
  BookOpen,
  ShieldAlert,
  Sparkles,
  Map,
  FolderKanban,
  Lock,
  Unlock,
  KeyRound,
  X,
  LayoutDashboard,
  Users,
  ScrollText,
  Compass,
  MessageSquare,
  AlertTriangle,
  Dices,
} from 'lucide-react';
import { CharacterSheet, VaultState } from './types';
import { PartyPanel, CharactersView } from './components/PartyPanel';
import { SessionFeed } from './components/SessionFeed';
import { QuestTracker } from './components/QuestTracker';
import { EntityDrawer } from './components/EntityDrawer';
import { CombatTracker } from './components/CombatTracker';
import {
  DmChatPanel,
  DmChatView,
  DmChatMessage,
  DmActionSuggestion,
  DmChatSharedProps,
  DmContextStats,
} from './components/DmChatPanel';
import { DiceRoller } from './components/DiceRoller';
import { PartyPoll, PartyPollWidget } from './components/PartyPollWidget';
import { DmRollRequest, RollRequestWidget } from './components/RollRequestWidget';
import {
  SpotlightCharacterStat,
  SpotlightMeter,
} from './components/SpotlightMeter';
import { ProgressClock } from './components/ProgressClocksPanel';
import { CampaignEpicStats, EpicStatsPanel } from './components/EpicStatsPanel';
import { CampaignRecapData } from './components/PreviouslyOnBanner';
import { PlayerPrivateNotes } from './components/PlayerPrivateNotes';
import { LocalRandomTables } from './components/LocalRandomTables';
import { TacticalMapState } from './components/TacticalMap';

const DM_PIN_STORAGE_KEY = 'dnd_hud_dm_pin';
const MY_CHAR_STORAGE_KEY = 'dnd_hud_my_character_id';
type DashboardTab = 'overview' | 'characters' | 'log' | 'quests' | 'dm-chat';

export const App: React.FC = () => {
  const [vault, setVault] = useState<VaultState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<boolean>(false);
  const [syncFlash, setSyncFlash] = useState<boolean>(false);
  const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [dashboardTab]);

  // Estado de la Consola de Chat del Dungeon Master (agy)
  const [isDmChatOpen, setIsDmChatOpen] = useState<boolean>(false);
  const [dmMessages, setDmMessages] = useState<DmChatMessage[]>([]);
  const [dmSuggestions, setDmSuggestions] = useState<DmActionSuggestion[]>([]);
  const [dmProcessing, setDmProcessing] = useState<boolean>(false);
  const [dmToolLabel, setDmToolLabel] = useState<string | null>(null);
  const [dmConversationId, setDmConversationId] = useState<string | null>(null);
  const [dmForceNewSession, setDmForceNewSession] = useState<boolean>(false);
  const [dmRehydrateContext, setDmRehydrateContext] = useState<boolean>(false);
  const [allowPlayerLevelUp, setAllowPlayerLevelUp] = useState<boolean>(false);
  const [activePoll, setActivePoll] = useState<PartyPoll | null>(null);
  const [rollRequests, setRollRequests] = useState<DmRollRequest[]>([]);
  const [spotlight, setSpotlight] = useState<SpotlightCharacterStat[]>([]);
  const [clocks, setClocks] = useState<ProgressClock[]>([]);
  const [epicStats, setEpicStats] = useState<CampaignEpicStats>({
    playerStats: {},
    hallOfFame: [],
  });
  const [recap, setRecap] = useState<CampaignRecapData | null>(null);
  const [tacticalMap, setTacticalMap] = useState<TacticalMapState | null>(null);
  const [contextStats, setContextStats] = useState<DmContextStats | null>(null);
  const [myCharId, setMyCharId] = useState<string>(() => {
    try {
      return localStorage.getItem(MY_CHAR_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const handleSelectMyCharId = useCallback((nextId: string) => {
    setMyCharId(nextId);
    try {
      if (nextId) localStorage.setItem(MY_CHAR_STORAGE_KEY, nextId);
      else localStorage.removeItem(MY_CHAR_STORAGE_KEY);
    } catch {
      // Ignorar
    }
  }, []);
  const [concentrationAlert, setConcentrationAlert] = useState<{
    characterId: string;
    characterName: string;
    damageTaken: number;
    dc: number;
    conModifier: number;
    rollResult?: { die: number; total: number; passed: boolean };
  } | null>(null);

  // Autenticación de DM mediante PIN
  const [dmPin, setDmPin] = useState<string>(() => {
    try {
      return localStorage.getItem(DM_PIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isDmUnlocked, setIsDmUnlocked] = useState<boolean>(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState<boolean>(false);

  const nowTime = () =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const triggerFlash = useCallback(() => {
    setSyncFlash(true);
    const timer = setTimeout(() => setSyncFlash(false), 1200);
    return () => clearTimeout(timer);
  }, []);

  const fetchVault = useCallback(
    async (campaign?: string, pinOverride?: string) => {
      try {
        const query = campaign
          ? `?campaign=${encodeURIComponent(campaign)}`
          : '';
        const headers: Record<string, string> = {};
        const effectivePin = pinOverride ?? dmPin;
        if (effectivePin) {
          headers['x-dm-pin'] = effectivePin;
        }
        const res = await fetch(`/api/vault${query}`, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: VaultState = await res.json();
        setVault(data);
        setError(null);
        triggerFlash();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo conectar con el servidor de la bóveda.'
        );
      } finally {
        setLoading(false);
      }
    },
    [triggerFlash, dmPin]
  );

  // Validar PIN guardado en localStorage al iniciar
  useEffect(() => {
    if (!dmPin) {
      setIsDmUnlocked(false);
      return;
    }
    fetch('/api/dm/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: dmPin }),
    })
      .then((r) => {
        if (r.ok) {
          setIsDmUnlocked(true);
        } else {
          setIsDmUnlocked(false);
          setDmPin('');
          try {
            localStorage.removeItem(DM_PIN_STORAGE_KEY);
          } catch {
            // Ignorar
          }
        }
      })
      .catch(() => setIsDmUnlocked(false));
  }, [dmPin]);

  // Carga inicial + suscripción SSE en vivo (bóveda + streaming del DM)
  useEffect(() => {
    fetchVault();

    fetch('/api/dm/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((st) => {
        if (st) {
          setDmProcessing(Boolean(st.isProcessing));
          setDmConversationId(st.activeConversationId ?? null);
          if (Array.isArray(st.messages)) {
            setDmMessages(st.messages);
          }
          if (Array.isArray(st.suggestions)) {
            setDmSuggestions(st.suggestions);
          }
          setAllowPlayerLevelUp(Boolean(st.allowPlayerLevelUp));
          setActivePoll(st.activePoll ?? null);
          if (Array.isArray(st.rollRequests)) {
            setRollRequests(st.rollRequests);
          }
          if (Array.isArray(st.spotlight)) {
            setSpotlight(st.spotlight);
          }
          if (Array.isArray(st.clocks)) {
            setClocks(st.clocks);
          }
          if (st.epicStats && typeof st.epicStats === 'object') {
            setEpicStats(st.epicStats);
          }
          setRecap(st.recap ?? null);
          if (st.tacticalMap && typeof st.tacticalMap === 'object') {
            setTacticalMap(st.tacticalMap);
          }
          if (st.contextStats && typeof st.contextStats === 'object') {
            setContextStats(st.contextStats);
          }
        }
      })
      .catch(() => {});

    const eventSource = new EventSource('/api/events');

    eventSource.onopen = () => {
      setConnected(true);
      setError(null);
    };

    eventSource.addEventListener('vault-update', (event: MessageEvent) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload && payload.state) {
          setVault(payload.state);
          setConnected(true);
          triggerFlash();
        }
      } catch (e) {
        console.error('[SSE] Error parseando actualización:', e);
      }
    });

    eventSource.addEventListener('dm-event', (event: MessageEvent) => {
      try {
        const evt = JSON.parse(event.data);
        if (evt.type === 'dm-user-message' && evt.message) {
          setDmMessages((prev) =>
            prev.some((m) => m.id === evt.message.id) ? prev : [...prev, evt.message]
          );
        } else if (evt.type === 'dm-system' && evt.message) {
          setDmMessages((prev) =>
            prev.some((m) => m.id === evt.message.id) ? prev : [...prev, evt.message]
          );
        } else if (evt.type === 'dm-reset') {
          setDmConversationId(null);
          setDmMessages([]);
          setDmProcessing(false);
          setDmToolLabel(null);
        } else if (evt.type === 'dm-suggestion-add' && evt.suggestion) {
          setDmSuggestions((prev) =>
            prev.some((s) => s.id === evt.suggestion.id)
              ? prev
              : [...prev, evt.suggestion]
          );
        } else if (evt.type === 'dm-suggestion-remove' && evt.id) {
          setDmSuggestions((prev) => prev.filter((s) => s.id !== evt.id));
        } else if (evt.type === 'dm-suggestion-clear') {
          setDmSuggestions([]);
        } else if (evt.type === 'dm-levelup-permission') {
          setAllowPlayerLevelUp(Boolean(evt.allowed));
        } else if (evt.type === 'dm-poll-update') {
          setActivePoll(evt.poll ?? null);
        } else if (evt.type === 'dm-roll-requests-update' && Array.isArray(evt.rollRequests)) {
          setRollRequests(evt.rollRequests);
        } else if (evt.type === 'dm-spotlight-update' && Array.isArray(evt.spotlight)) {
          setSpotlight(evt.spotlight);
        } else if (evt.type === 'dm-clocks-update' && Array.isArray(evt.clocks)) {
          setClocks(evt.clocks);
        } else if (evt.type === 'dm-epic-stats-update' && evt.epicStats) {
          setEpicStats(evt.epicStats);
        } else if (evt.type === 'dm-recap-update') {
          setRecap(evt.recap ?? null);
        } else if (evt.type === 'dm-tactical-map-update' && evt.tacticalMap) {
          setTacticalMap(evt.tacticalMap);
        } else if (evt.type === 'dm-context-stats' && evt.contextStats) {
          setContextStats(evt.contextStats);
        } else if (evt.type === 'dm-concentration-alert') {
          setConcentrationAlert({
            characterId: evt.characterId,
            characterName: evt.characterName,
            damageTaken: evt.damageTaken,
            dc: evt.dc,
            conModifier: evt.conModifier,
          });
        } else if (evt.type === 'dm-start') {
          setDmProcessing(true);
          setDmToolLabel(null);
          if (evt.conversationId !== undefined) {
            setDmConversationId(evt.conversationId);
          }
          // Crear burbuja vacía del DM para ir llenándola en streaming
          setDmMessages((prev) => [
            ...prev,
            {
              id: `dm-${Date.now()}`,
              role: 'dm',
              content: '',
              timestamp: nowTime(),
            },
          ]);
        } else if (evt.type === 'dm-tool') {
          setDmToolLabel(evt.label || 'Ejecutando herramienta...');
        } else if (evt.type === 'dm-chunk') {
          setDmToolLabel(null);
          setDmMessages((prev) => {
            if (prev.length === 0) return prev;
            const last = prev[prev.length - 1];
            if (last.role !== 'dm') {
              return [
                ...prev,
                {
                  id: `dm-${Date.now()}`,
                  role: 'dm',
                  content: evt.text,
                  timestamp: nowTime(),
                },
              ];
            }
            const updated = [...prev];
            updated[updated.length - 1] = {
              ...last,
              content: last.content + evt.text,
            };
            return updated;
          });
        } else if (evt.type === 'dm-done') {
          setDmProcessing(false);
          setDmToolLabel(null);
          if (evt.conversationId) {
            setDmConversationId(evt.conversationId);
          }
        } else if (evt.type === 'dm-error') {
          setDmProcessing(false);
          setDmToolLabel(null);
          setDmMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: 'error',
              content: evt.message || 'Error al comunicarse con el DM.',
              timestamp: nowTime(),
            },
          ]);
        }
      } catch (e) {
        console.error('[SSE] Error parseando dm-event:', e);
      }
    });

    eventSource.onerror = () => {
      setConnected(false);
    };

    return () => {
      eventSource.close();
    };
  }, [fetchVault, triggerFlash]);

  const handleResetDmSession = useCallback(async () => {
    if (!isDmUnlocked) return;
    try {
      await fetch('/api/dm/reset', {
        method: 'POST',
        headers: { 'x-dm-pin': dmPin },
      });
    } catch {
      // Ignorar
    } finally {
      setDmConversationId(null);
      setDmMessages([]);
      setDmForceNewSession(true);
      setDmRehydrateContext(false);
    }
  }, [isDmUnlocked, dmPin]);

  const handleRefreshDmContext = useCallback(async () => {
    if (!isDmUnlocked) return;
    try {
      await fetch('/api/dm/refresh-context', {
        method: 'POST',
        headers: { 'x-dm-pin': dmPin },
      });
    } catch {
      // Ignorar
    } finally {
      setDmConversationId(null);
      setDmForceNewSession(true);
      setDmRehydrateContext(true);
    }
  }, [isDmUnlocked, dmPin]);

  const handleCampaignChange = async (newCampaign: string) => {
    if (!isDmUnlocked) {
      setIsPinModalOpen(true);
      return;
    }
    if (!newCampaign || newCampaign === vault?.activeCampaign) return;
    setSelectedEntity(null);
    await Promise.all([
      fetchVault(newCampaign),
      handleResetDmSession(),
    ]);
  };

  const handleSendDmPrompt = useCallback(
    async (prompt: string, newSession = false, suggestionId?: string) => {
      if (!isDmUnlocked) {
        setIsPinModalOpen(true);
        return;
      }

      const startAsNewSession = newSession || dmForceNewSession;
      const shouldRehydrate = dmRehydrateContext && !newSession;
      if (dmForceNewSession) {
        setDmForceNewSession(false);
      }
      if (dmRehydrateContext) {
        setDmRehydrateContext(false);
      }

      const effectivePrompt = shouldRehydrate
        ? `Retoma la escena actual leyendo brevemente la sesión activa en Sesiones/ y las fichas en Personajes/ de la campaña activa antes de responder. Acción del jugador: ${prompt}`
        : prompt;

      if (dashboardTab !== 'dm-chat') {
        setIsDmChatOpen(true);
      }

      try {
        const res = await fetch('/api/dm/prompt', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-dm-pin': dmPin,
          },
          body: JSON.stringify({
            prompt: effectivePrompt,
            displayPrompt: prompt,
            newSession: startAsNewSession,
            campaign: vault?.activeCampaign,
            suggestionId,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setDmMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: 'error',
              content: errData.error || `Error HTTP ${res.status}`,
              timestamp: nowTime(),
            },
          ]);
        }
      } catch (err) {
        setDmMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'error',
            content:
              err instanceof Error
                ? err.message
                : 'No se pudo conectar con /api/dm/prompt',
            timestamp: nowTime(),
          },
        ]);
      }
    },
    [
      isDmUnlocked,
      dmPin,
      dmForceNewSession,
      dmRehydrateContext,
      vault?.activeCampaign,
      dashboardTab,
    ]
  );

  const handleSendSuggestion = useCallback(
    async (playerName: string, text: string) => {
      try {
        const res = await fetch('/api/dm/suggestions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerName, text }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setDmMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: 'error',
              content: errData.error || `Error HTTP ${res.status}`,
              timestamp: nowTime(),
            },
          ]);
        }
      } catch {
        // Ignorar
      }
    },
    []
  );

  const handleDismissSuggestion = useCallback(
    async (id: string) => {
      if (!isDmUnlocked) return;
      try {
        await fetch(`/api/dm/suggestions/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { 'x-dm-pin': dmPin },
        });
        setDmSuggestions((prev) => prev.filter((s) => s.id !== id));
      } catch {
        // Ignorar
      }
    },
    [isDmUnlocked, dmPin]
  );

  const handleToggleAllowLevelUp = useCallback(async () => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch('/api/dm/level-up-permission', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ allowed: !allowPlayerLevelUp }),
      });
      if (res.ok) {
        const data = await res.json();
        setAllowPlayerLevelUp(Boolean(data.allowPlayerLevelUp));
      }
    } catch {
      // Ignorar
    }
  }, [isDmUnlocked, dmPin, allowPlayerLevelUp]);

  const handleCreatePoll = useCallback(
    async (question: string, options: string[]) => {
      if (!isDmUnlocked) return;
      const res = await fetch('/api/polls', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ question, options }),
      });
      if (res.ok) {
        const data = await res.json();
        setActivePoll(data.poll ?? null);
      }
    },
    [isDmUnlocked, dmPin]
  );

  const handleVotePoll = useCallback(async (voterName: string, optionId: string) => {
    const res = await fetch('/api/polls/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voterName, optionId }),
    });
    if (res.ok) {
      const data = await res.json();
      setActivePoll(data.poll ?? null);
    }
  }, []);

  const handleClosePoll = useCallback(
    async (clear = false) => {
      if (!isDmUnlocked) return;
      const res = await fetch('/api/polls/close', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ clear }),
      });
      if (res.ok) {
        const data = await res.json();
        setActivePoll(data.poll ?? null);
      }
    },
    [isDmUnlocked, dmPin]
  );

  const handleSubmitLevelUp = useCallback(
    async (character: CharacterSheet, prompt: string) => {
      if (!isDmUnlocked && !allowPlayerLevelUp) {
        setIsPinModalOpen(true);
        return;
      }

      if (dashboardTab !== 'dm-chat') {
        setIsDmChatOpen(true);
      }

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (dmPin) {
          headers['x-dm-pin'] = dmPin;
        }
        const res = await fetch('/api/dm/player-level-up', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            prompt,
            characterName: character.name.replace(/_/g, ' '),
            targetLevel: character.level + 1,
            campaign: vault?.activeCampaign,
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setDmMessages((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              role: 'error',
              content: errData.error || `Error HTTP ${res.status}`,
              timestamp: nowTime(),
            },
          ]);
        }
      } catch (err) {
        setDmMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'error',
            content:
              err instanceof Error
                ? err.message
                : 'No se pudo enviar la subida de nivel.',
            timestamp: nowTime(),
          },
        ]);
      }
    },
    [
      isDmUnlocked,
      allowPlayerLevelUp,
      dmPin,
      vault?.activeCampaign,
      dashboardTab,
    ]
  );

  const handleAbortDm = useCallback(async () => {
    if (!isDmUnlocked) return;
    try {
      await fetch('/api/dm/abort', {
        method: 'POST',
        headers: { 'x-dm-pin': dmPin },
      });
      setDmProcessing(false);
      setDmToolLabel(null);
    } catch {
      // Ignorar
    }
  }, [isDmUnlocked, dmPin]);

  const handleToggleDmChat = useCallback(() => {
    setIsDmChatOpen((prev) => !prev);
  }, []);

  const handleRequestUnlockDm = useCallback(() => {
    setPinError(null);
    setPinInput('');
    setIsPinModalOpen(true);
  }, []);

  const handleLockDm = useCallback(() => {
    setIsDmUnlocked(false);
    setDmPin('');
    try {
      localStorage.removeItem(DM_PIN_STORAGE_KEY);
    } catch {
      // Ignorar
    }
  }, []);

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = pinInput.trim();
    if (!candidate || pinSubmitting) return;
    setPinSubmitting(true);
    setPinError(null);

    try {
      const res = await fetch('/api/dm/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: candidate }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setPinError(errData.error || 'PIN incorrecto.');
        return;
      }
      setDmPin(candidate);
      setIsDmUnlocked(true);
      setIsPinModalOpen(false);
      setPinInput('');
      try {
        localStorage.setItem(DM_PIN_STORAGE_KEY, candidate);
      } catch {
        // Ignorar
      }
    } catch {
      setPinError('No se pudo validar el PIN con el servidor.');
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleSendRollToDm = useCallback(
    (rollText: string) => {
      handleSendDmPrompt(rollText, false);
    },
    [handleSendDmPrompt]
  );

  const characterNames = useMemo(
    () => (vault?.characters || []).map((c) => c.name.replace(/_/g, ' ')),
    [vault?.characters]
  );

  const dmChatShared: DmChatSharedProps = useMemo(
    () => ({
      messages: dmMessages,
      suggestions: dmSuggestions,
      characterNames,
      isProcessing: dmProcessing,
      activeToolLabel: dmToolLabel,
      conversationId: dmConversationId,
      activeCampaign: vault?.activeCampaign,
      isDmUnlocked,
      conditionsMap: vault?.rules?.conditionsMap || {},
      contextStats,
      onRequestUnlockDm: handleRequestUnlockDm,
      onSendPrompt: handleSendDmPrompt,
      onSendSuggestion: handleSendSuggestion,
      onDismissSuggestion: handleDismissSuggestion,
      onRefreshContext: handleRefreshDmContext,
      onResetSession: handleResetDmSession,
      onAbort: handleAbortDm,
    }),
    [
      dmMessages,
      dmSuggestions,
      characterNames,
      dmProcessing,
      dmToolLabel,
      dmConversationId,
      vault?.activeCampaign,
      vault?.rules?.conditionsMap,
      isDmUnlocked,
      contextStats,
      handleRequestUnlockDm,
      handleSendDmPrompt,
      handleSendSuggestion,
      handleDismissSuggestion,
      handleRefreshDmContext,
      handleResetDmSession,
      handleAbortDm,
    ]
  );

  // Atajo global Ctrl + K para abrir el buscador rápido y ESC para cerrar modales
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setSelectedEntity(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-200 gap-3">
        <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
        <p className="font-display text-sm tracking-wider uppercase text-amber-300">
          Sincronizando con Bóveda de Obsidian...
        </p>
      </div>
    );
  }

  if (error || !vault) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-200 p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-slate-900 p-6 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="font-display text-lg font-bold text-rose-300">
            Servidor Backend Desconectado
          </h1>
          <p className="text-xs text-slate-400">{error}</p>
          <button
            type="button"
            onClick={() => fetchVault()}
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-semibold text-xs hover:bg-amber-400 transition-colors"
          >
            Reintentar conexión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col text-[#f3e5c8]">
      {/* Barra Superior Táctica (Header HUD) — estilo madera tallada y bronce */}
      <header className="sticky top-0 z-30 border-b-2 border-[#8c6223]/70 bg-gradient-to-b from-[#231710] via-[#1a110b] to-[#130c08] shadow-[0_6px_22px_rgba(0,0,0,0.65)] px-4 lg:px-8 pt-3 pb-0">
        <div className="w-full flex flex-wrap items-center justify-between gap-3 pb-3">
          {/* Identidad del HUD */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#5c1916] to-[#360d0b] border border-[#c89b3c] flex items-center justify-center shadow-[0_0_12px_rgba(200,155,60,0.28)]">
              <Sparkles className="w-5 h-5 text-[#f0cb75]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-base md:text-lg font-extrabold tracking-wider text-[#f3d58d] drop-shadow">
                  D&D 5e LIVE VAULT HUD
                </h1>
                <span className="hidden sm:inline-block text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#140d09] border border-[#8c6223]/60 text-[#cbb082]">
                  Grimorio Digital
                </span>
              </div>
              <p className="text-[11px] font-mono text-[#a98d62] truncate max-w-md">
                {vault.vaultPath}
              </p>
            </div>
          </div>

          {/* Controles derechos: Buscador (Ctrl+K), Reglas, Campaña, PIN DM y Sincronización */}
          <div className="flex items-center flex-wrap gap-2">
            {/* Botón Buscador Rápido Ctrl + K */}
            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl brass-btn-dark text-xs transition-all"
            >
              <Search className="w-3.5 h-3.5 text-[#e0b861]" />
              <span className="hidden sm:inline">Buscar entidad o regla...</span>
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-[#120c08] text-[#c8a870] rounded border border-[#8c6223]/50">
                Ctrl K
              </kbd>
            </button>

            {/* Botón de Reglas 5e */}
            {vault.rules && (
              <button
                type="button"
                onClick={() =>
                  setSelectedEntity(
                    vault.rules?.sections[0]?.title || '1. Economía de Acción y Estructura del Turno'
                  )
                }
                className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl brass-btn-dark text-xs transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#e0b861]" />
                <span>Reglas 5e</span>
              </button>
            )}

            {/* Selector de Campaña Activa */}
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl brass-btn-dark">
              <FolderKanban className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <label htmlFor="campaign-selector" className="sr-only">
                Campaña activa
              </label>
              <select
                id="campaign-selector"
                value={vault.activeCampaign || ''}
                onChange={(e) => handleCampaignChange(e.target.value)}
                disabled={!isDmUnlocked || !vault.campaigns || vault.campaigns.length === 0}
                title={
                  !isDmUnlocked
                    ? 'Solo el DM (con PIN) puede cambiar la campaña activa'
                    : vault.activeCampaign
                    ? `Campaña activa: Campañas/${vault.activeCampaign}`
                    : 'No se encontraron campañas en Campañas/'
                }
                className="bg-transparent text-xs font-semibold text-[#f3d99d] focus:outline-none cursor-pointer disabled:cursor-default disabled:opacity-80 pr-1 max-w-[180px] sm:max-w-[220px] truncate"
              >
                {vault.campaigns && vault.campaigns.length > 0 ? (
                  vault.campaigns.map((camp) => (
                    <option
                      key={camp}
                      value={camp}
                      className="bg-[#1b120d] text-[#f3e5c8]"
                    >
                      {camp.replace(/_/g, ' ')}
                    </option>
                  ))
                ) : (
                  <option value="" className="bg-[#1b120d] text-[#a98d62]">
                    Sin campañas
                  </option>
                )}
              </select>
            </div>

            {/* Botón de Rol: Modo Jugador vs DM (con PIN) */}
            <button
              type="button"
              onClick={isDmUnlocked ? handleLockDm : handleRequestUnlockDm}
              title={
                isDmUnlocked
                  ? 'Modo DM desbloqueado (clic para volver a Modo Jugador)'
                  : 'Modo Jugador (solo lectura) — Clic para ingresar PIN de DM'
              }
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                isDmUnlocked ? 'brass-btn' : 'brass-btn-dark'
              }`}
            >
              {isDmUnlocked ? (
                <>
                  <Unlock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">DM Activo</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-[#e0b861]" />
                  <span className="hidden sm:inline">Modo Jugador</span>
                </>
              )}
            </button>

            {/* Indicador de Estado de Conexión con Destello en Vivo */}
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${
                syncFlash
                  ? 'sync-flash bg-[#5c3c13] border-[#f0cb75] text-[#fff1cf]'
                  : connected
                  ? 'bg-[#173322] border-[#2e7d4f] text-[#a7f3c4]'
                  : 'bg-[#4f1919] border-[#b43c3c] text-[#fecaca]'
              }`}
              title={
                vault.lastChangedFile
                  ? `Último archivo actualizado: ${vault.lastChangedFile}`
                  : 'Observando cambios con Chokidar'
              }
            >
              <Radio
                className={`w-3.5 h-3.5 ${
                  syncFlash
                    ? 'text-[#f0cb75] animate-ping'
                    : connected
                    ? 'text-[#4ade80] animate-pulse'
                    : 'text-[#f87171]'
                }`}
              />
              <span className="hidden sm:inline">
                {syncFlash
                  ? '¡Bóveda actualizada!'
                  : connected
                  ? 'Sincronizado con bóveda'
                  : 'Reconectando...'}
              </span>
            </div>
          </div>
        </div>

        {/* Barra de Pestañas Principales del Dashboard estilo Grimorio */}
        <nav className="w-full flex items-center gap-1.5 overflow-x-auto border-t border-[#8c6223]/40 pt-2">
          {(
            [
              {
                id: 'overview',
                label: 'Vista General',
                icon: LayoutDashboard,
                badge: null,
              },
              {
                id: 'characters',
                label: 'Personajes',
                icon: Users,
                badge: vault.characters.length,
              },
              {
                id: 'log',
                label: 'Registro y Mundo',
                icon: ScrollText,
                badge: vault.activeSession?.liveFeed.length ?? 0,
              },
              {
                id: 'quests',
                label: 'Misiones y Reglas',
                icon: Compass,
                badge: vault.quests.length,
              },
              {
                id: 'dm-chat',
                label: 'Chat DM',
                icon: MessageSquare,
                badge:
                  dmSuggestions.length > 0
                    ? `${dmMessages.length} • +${dmSuggestions.length} sug.`
                    : dmMessages.length,
                highlightBadge: dmSuggestions.length > 0,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = dashboardTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDashboardTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-t-xl text-xs font-display font-bold border-b-2 transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#362417] text-[#f5d580] border-[#e0b861] shadow-[inset_0_1px_0_rgba(240,203,117,0.25)]'
                    : 'text-[#bfa478] hover:text-[#f3dcab] hover:bg-[#24170f] border-transparent'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    active ? 'text-[#e0b861]' : 'text-[#a98d62]'
                  }`}
                />
                <span>{tab.label}</span>
                {tab.badge !== null && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full border ${
                      'highlightBadge' in tab && tab.highlightBadge
                        ? 'bg-[#e0b861] text-[#1d1208] border-[#fff1cf] font-extrabold animate-pulse'
                        : active
                        ? 'bg-[#140d09] text-[#f0cb75] border-[#8c6223]/60'
                        : 'bg-[#18100b] text-[#b79d77] border-[#6e4d20]/40'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Votaciones Rápidas de Grupo (Party Polls) */}
      <PartyPollWidget
        poll={activePoll}
        characterNames={characterNames}
        isDmUnlocked={isDmUnlocked}
        onCreatePoll={handleCreatePoll}
        onVote={handleVotePoll}
        onClosePoll={handleClosePoll}
        onSendWinnerToDm={
          isDmUnlocked ? (txt) => handleSendDmPrompt(txt, false) : undefined
        }
      />

      {/* Peticiones de Tirada desde el DM IA (con modo Digital HUD o Dados físicos Manuales) */}
      <RollRequestWidget
        rollRequests={rollRequests}
        characters={vault.characters}
        myCharId={myCharId}
        onSelectMyCharId={handleSelectMyCharId}
        isDmUnlocked={isDmUnlocked}
        dmPin={dmPin}
        onRequestsChanged={setRollRequests}
      />

      {/* Alerta de Concentración en Vivo */}
      {concentrationAlert && (
        <section className="w-full px-4 lg:px-8 pt-3">
          <div className="rounded-xl crimson-banner p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xl">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-[#f0cb75] animate-pulse shrink-0" />
              <div className="text-xs">
                <div className="font-display font-bold text-[#fff1cf] text-sm">
                  ¡Prueba de Concentración para {concentrationAlert.characterName}!
                </div>
                <p className="text-[#e8cfa0]">
                  Recibió <strong>{concentrationAlert.damageTaken} de daño</strong>. Debe superar una
                  salvación de <strong>Constitución CD {concentrationAlert.dc}</strong>
                  {concentrationAlert.rollResult && (
                    <span className="ml-2 font-mono font-bold">
                      → Tirada: 1d20 ({concentrationAlert.rollResult.die}){' '}
                      {concentrationAlert.conModifier >= 0
                        ? `+ ${concentrationAlert.conModifier}`
                        : `- ${Math.abs(concentrationAlert.conModifier)}`}{' '}
                      = {concentrationAlert.rollResult.total}{' '}
                      {concentrationAlert.rollResult.passed ? '✅ MANTIENE' : '❌ PIERDE'}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!concentrationAlert.rollResult && (
                <button
                  type="button"
                  onClick={() => {
                    const arr = new Uint32Array(1);
                    window.crypto.getRandomValues(arr);
                    const die = (arr[0] % 20) + 1;
                    const total = die + concentrationAlert.conModifier;
                    const passed = total >= concentrationAlert.dc;
                    setConcentrationAlert((prev) =>
                      prev ? { ...prev, rollResult: { die, total, passed } } : null
                    );
                    if (!passed && isDmUnlocked) {
                      fetch('/api/mechanics/condition', {
                        method: 'POST',
                        headers: {
                          'Content-Type': 'application/json',
                          'x-dm-pin': dmPin,
                        },
                        body: JSON.stringify({
                          characterId: concentrationAlert.characterId,
                          condition: 'Concentración',
                          active: false,
                        }),
                      }).catch(() => {});
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg brass-btn text-xs font-extrabold"
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>Tirar Salv. CON</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setConcentrationAlert(null)}
                className="p-1.5 rounded-lg brass-btn-dark"
                title="Cerrar alerta"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Rastreador de Combate en vivo (visible solo cuando combateActivo === true) */}
      <CombatTracker
        session={vault.activeSession}
        entities={vault.entities}
        conditionsMap={vault.rules?.conditionsMap || {}}
        onSelectEntity={(name) => setSelectedEntity(name)}
      />

      {/* Contenedor Principal a Pantalla Completa según la Pestaña Activa */}
      <main className="flex-1 w-full p-4 lg:px-8 lg:py-6">
        {dashboardTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Columna Izquierda: Grupo de Personajes (3 cols) */}
            <div className="lg:col-span-3 space-y-4">
              <PartyPanel
                characters={vault.characters}
                entities={vault.entities}
                conditionsMap={vault.rules?.conditionsMap || {}}
                onSelectEntity={(name) => setSelectedEntity(name)}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                allowPlayerLevelUp={allowPlayerLevelUp}
                onToggleAllowLevelUp={handleToggleAllowLevelUp}
                onSubmitLevelUp={handleSubmitLevelUp}
                myCharId={myCharId}
                onMyCharIdChange={handleSelectMyCharId}
              />

              {/* Medidor de Equilibrio de Protagonismo y Reconocimientos («Bravo») */}
              <SpotlightMeter
                spotlight={spotlight}
                characters={vault.characters}
                myCharId={myCharId}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
                onSpotlightUpdated={setSpotlight}
              />

              {/* Estadísticas de Tiradas y Salón de la Fama */}
              <EpicStatsPanel
                epicStats={epicStats}
                characters={vault.characters}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                onStatsUpdated={setEpicStats}
              />

              {/* Bloc de Notas Privado por Jugador */}
              <PlayerPrivateNotes
                activeCampaign={vault.activeCampaign}
                characters={vault.characters}
                myCharId={myCharId}
              />

              {/* Tarjeta de Entidades del Mundo Indexadas en Pergamino */}
              <section className="rounded-xl parchment-panel p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#b89154]/60 pb-2">
                  <div className="flex items-center gap-2">
                    <Map className="w-4 h-4 text-[#7a1e1e]" />
                    <h2 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#3d1611]">
                      Atlas del Mundo
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-[#5c412b]">Mundo/**</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {vault.entityList
                    .filter((e) => e.category !== 'Regla' && e.category !== 'Personaje')
                    .map((ent) => (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => setSelectedEntity(ent.name)}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold parchment-card text-[#2b1e14] hover:border-[#7a1e1e] hover:text-[#7a1e1e] transition-all"
                      >
                        {ent.name}
                      </button>
                    ))}
                </div>
              </section>
            </div>

            {/* Columna Central: Feed de Sesión Activa en Tiempo Real (6 cols) */}
            <div className="lg:col-span-6">
              <SessionFeed
                session={vault.activeSession}
                sessions={vault.sessions}
                characters={vault.characters}
                entities={vault.entities}
                mapa={vault.mapa || { nodos: [], aristas: [] }}
                onSelectEntity={(name) => setSelectedEntity(name)}
                dmChat={dmChatShared}
                recap={recap}
                dmPin={dmPin}
                onRecapUpdated={setRecap}
                tacticalMap={tacticalMap}
                onTacticalMapUpdated={setTacticalMap}
              />
            </div>

            {/* Columna Derecha: Bandeja de Dados, Tablas Aleatorias, QuestTracker y Motor de Reglas 5e (3 cols) */}
            <div className="lg:col-span-3 space-y-4">
              <DiceRoller
                onSendToDm={isDmUnlocked ? handleSendRollToDm : undefined}
              />
              <LocalRandomTables
                isDmUnlocked={isDmUnlocked}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
              />
              <QuestTracker
                quests={vault.quests}
                rules={vault.rules}
                entities={vault.entities}
                onSelectEntity={(name) => setSelectedEntity(name)}
                clocks={clocks}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                onClocksChanged={setClocks}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
              />
            </div>
          </div>
        )}

        {dashboardTab === 'characters' && (
          <CharactersView
            characters={vault.characters}
            entities={vault.entities}
            conditionsMap={vault.rules?.conditionsMap || {}}
            onSelectEntity={(name) => setSelectedEntity(name)}
            onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
            onSuggestAction={handleSendSuggestion}
            isDmUnlocked={isDmUnlocked}
            dmPin={dmPin}
            allowPlayerLevelUp={allowPlayerLevelUp}
            onToggleAllowLevelUp={handleToggleAllowLevelUp}
            onSubmitLevelUp={handleSubmitLevelUp}
          />
        )}

        {dashboardTab === 'log' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-9">
              <SessionFeed
                session={vault.activeSession}
                sessions={vault.sessions}
                characters={vault.characters}
                entities={vault.entities}
                mapa={vault.mapa || { nodos: [], aristas: [] }}
                onSelectEntity={(name) => setSelectedEntity(name)}
                dmChat={dmChatShared}
                recap={recap}
                dmPin={dmPin}
                onRecapUpdated={setRecap}
                tacticalMap={tacticalMap}
                onTacticalMapUpdated={setTacticalMap}
              />
            </div>
            <div className="lg:col-span-3 space-y-4">
              <PlayerPrivateNotes
                activeCampaign={vault.activeCampaign}
                characters={vault.characters}
                myCharId={myCharId}
              />
              <EpicStatsPanel
                epicStats={epicStats}
                characters={vault.characters}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                onStatsUpdated={setEpicStats}
              />
              <section className="rounded-xl parchment-panel p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#b89154]/60 pb-2">
                  <div className="flex items-center gap-2">
                    <Map className="w-4 h-4 text-[#7a1e1e]" />
                    <h2 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#3d1611]">
                      Atlas del Mundo
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-[#5c412b]">Mundo/**</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {vault.entityList
                    .filter((e) => e.category !== 'Regla' && e.category !== 'Personaje')
                    .map((ent) => (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => setSelectedEntity(ent.name)}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold parchment-card text-[#2b1e14] hover:border-[#7a1e1e] hover:text-[#7a1e1e] transition-all"
                      >
                        {ent.name}
                      </button>
                    ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {dashboardTab === 'quests' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-9">
              <QuestTracker
                quests={vault.quests}
                rules={vault.rules}
                entities={vault.entities}
                onSelectEntity={(name) => setSelectedEntity(name)}
                clocks={clocks}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                onClocksChanged={setClocks}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
              />
            </div>
            <div className="lg:col-span-3 space-y-4">
              <LocalRandomTables
                isDmUnlocked={isDmUnlocked}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
              />
              <section className="rounded-xl parchment-panel p-4 space-y-2.5">
                <div className="flex items-center justify-between border-b border-[#b89154]/60 pb-2">
                  <div className="flex items-center gap-2">
                    <Map className="w-4 h-4 text-[#7a1e1e]" />
                    <h2 className="font-display text-xs uppercase tracking-wider font-extrabold text-[#3d1611]">
                      Atlas del Mundo
                    </h2>
                  </div>
                  <span className="font-mono text-[11px] text-[#5c412b]">Mundo/**</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {vault.entityList
                    .filter((e) => e.category !== 'Regla' && e.category !== 'Personaje')
                    .map((ent) => (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => setSelectedEntity(ent.name)}
                        className="px-2.5 py-1 rounded-lg text-xs font-bold parchment-card text-[#2b1e14] hover:border-[#7a1e1e] hover:text-[#7a1e1e] transition-all"
                      >
                        {ent.name}
                      </button>
                    ))}
                </div>
              </section>
            </div>
          </div>
        )}

        {dashboardTab === 'dm-chat' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch lg:h-[calc(100vh-165px)] lg:min-h-[540px]">
            {/* Contenedor 1: Chat DM independiente */}
            <div className="lg:col-span-8 xl:col-span-9 h-full min-h-0 flex flex-col">
              <DmChatView {...dmChatShared} fullScreen />
            </div>

            {/* Contenedor 2: Dados, Personajes y Equilibrio con scroll independiente */}
            <aside className="lg:col-span-4 xl:col-span-3 lg:h-full lg:overflow-y-auto lg:pr-1.5 space-y-4 min-h-0">
              <DiceRoller
                onSendToDm={isDmUnlocked ? handleSendRollToDm : undefined}
              />
              <PartyPanel
                characters={vault.characters}
                entities={vault.entities}
                conditionsMap={vault.rules?.conditionsMap || {}}
                onSelectEntity={(name) => setSelectedEntity(name)}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                allowPlayerLevelUp={allowPlayerLevelUp}
                onToggleAllowLevelUp={handleToggleAllowLevelUp}
                onSubmitLevelUp={handleSubmitLevelUp}
                myCharId={myCharId}
                onMyCharIdChange={handleSelectMyCharId}
              />

              {/* Medidor de Equilibrio de Protagonismo y Reconocimientos («Bravo») */}
              <SpotlightMeter
                spotlight={spotlight}
                characters={vault.characters}
                myCharId={myCharId}
                isDmUnlocked={isDmUnlocked}
                dmPin={dmPin}
                onSendPrompt={isDmUnlocked ? handleSendDmPrompt : undefined}
                onSpotlightUpdated={setSpotlight}
              />
            </aside>
          </div>
        )}
      </main>

      {/* Drawer Lateral para [[WikiLinks]] y Modal Buscador (Ctrl+K) */}
      <EntityDrawer
        selectedEntityName={selectedEntity}
        isSearchOpen={isSearchOpen}
        entities={vault.entities}
        entityList={vault.entityList}
        rules={vault.rules}
        onSelectEntity={(name) => setSelectedEntity(name)}
        onCloseDrawer={() => setSelectedEntity(null)}
        onCloseSearch={() => setIsSearchOpen(false)}
      />

      {/* Consola de Chat Interactiva con el Dungeon Master (agy) */}
      <DmChatPanel
        {...dmChatShared}
        isOpen={isDmChatOpen}
        onToggleOpen={handleToggleDmChat}
      />

      {/* Modal de PIN para desbloquear modo Dungeon Master */}
      {isPinModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsPinModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl leather-panel p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-amber-400" />
                <h3 className="font-display text-sm font-bold text-amber-300">
                  Desbloquear Modo DM
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPinModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Ingresa el <code className="text-amber-300">DM_PIN</code> configurado en el servidor para enviar comandos a <code className="text-amber-300">agy</code>, subir niveles y cambiar de campaña.
            </p>

            <form onSubmit={handleSubmitPin} className="space-y-3">
              <input
                type="password"
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="PIN del Dungeon Master"
                className="w-full bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />
              {pinError && (
                <p className="text-xs text-rose-400 font-medium">{pinError}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsPinModalOpen(false)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={!pinInput.trim() || pinSubmitting}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold disabled:opacity-40"
                >
                  {pinSubmitting ? 'Validando...' : 'Desbloquear'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;

