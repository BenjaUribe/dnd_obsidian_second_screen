import React, { useEffect, useRef, useState } from 'react';
import {
  ScrollText,
  MapPin,
  Calendar,
  Swords,
  Users,
  Compass,
  BookOpen,
  Flame,
  SearchCheck,
  Coins,
  Package,
  CheckCircle2,
  Circle,
  Sparkles,
  ArrowUp,
  Clock,
  Eye,
  Map,
  MessageSquare,
  HandCoins,
  Grid3X3,
} from 'lucide-react';
import {
  CharacterSheet,
  normalizeEntityKey,
  SessionLog,
  SessionLogCategory,
  VaultEntity,
  WorldMapGraph,
} from '../types';
import { WikiText } from './WikiText';
import { WorldMap } from './WorldMap';
import { DmChatSharedProps, DmChatView } from './DmChatPanel';
import { CampaignRecapData, PreviouslyOnBanner } from './PreviouslyOnBanner';
import { TacticalMap, TacticalMapState } from './TacticalMap';

interface SessionFeedProps {
  session: SessionLog | null;
  sessions: SessionLog[];
  characters?: CharacterSheet[];
  entities: Record<string, VaultEntity>;
  mapa: WorldMapGraph;
  onSelectEntity: (entityName: string) => void;
  dmChat: DmChatSharedProps;
  recap?: CampaignRecapData | null;
  dmPin?: string;
  onRecapUpdated?: (next: CampaignRecapData) => void;
  tacticalMap?: TacticalMapState | null;
  onTacticalMapUpdated?: (next: TacticalMapState) => void;
}

type SessionTab = 'feed' | 'discoveries' | 'map' | 'tactical' | 'dm-chat';

export const SessionFeed: React.FC<SessionFeedProps> = ({
  session,
  sessions,
  characters = [],
  entities,
  mapa,
  onSelectEntity,
  dmChat,
  recap = null,
  dmPin = '',
  onRecapUpdated,
  tacticalMap = null,
  onTacticalMapUpdated,
}) => {
  const [lootBusy, setLootBusy] = useState(false);
  const [claimTargetId, setClaimTargetId] = useState<string>('');
  const [lootFeedback, setLootFeedback] = useState<string | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SessionTab>('feed');
  const [filterCategory, setFilterCategory] = useState<SessionLogCategory | 'ALL'>('ALL');
  const [isScrolledDown, setIsScrolledDown] = useState<boolean>(false);
  const [unreadFeedCount, setUnreadFeedCount] = useState<number>(0);
  const [seenDiscoveryCounts, setSeenDiscoveryCounts] = useState<Record<string, number>>({});

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef<number>(0);
  const prevSessionIdRef = useRef<string | null>(null);
  const entryTimestampsRef = useRef<Record<string, string>>({});

  const displayedSession =
    sessions.find((s) => s.id === selectedSessionId) || session || null;

  const nowHHMM = () =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Registrar marca de tiempo para cada entrada y gestionar auto-scroll o indicador de "Nuevas entradas"
  useEffect(() => {
    if (!displayedSession) return;
    const isSameSession = prevSessionIdRef.current === displayedSession.id;
    const currentEntries = displayedSession.liveFeed;
    const currentCount = currentEntries.length;

    currentEntries.forEach((entry, index) => {
      const key = `${displayedSession.id}:${entry.id}`;
      if (!entryTimestampsRef.current[key]) {
        if (entry.timestamp) {
          entryTimestampsRef.current[key] = entry.timestamp;
        } else if (isSameSession && index >= prevCountRef.current) {
          // Entrada recién llegada en vivo durante esta sesión
          entryTimestampsRef.current[key] = nowHHMM();
        } else {
          entryTimestampsRef.current[key] = displayedSession.date || 'Inicio de sesión';
        }
      }
    });

    if (isSameSession && currentCount > prevCountRef.current) {
      const added = currentCount - prevCountRef.current;
      if (activeTab === 'feed' && !isScrolledDown) {
        feedContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        setUnreadFeedCount(0);
      } else {
        setUnreadFeedCount((prev) => prev + added);
      }
    } else if (!isSameSession) {
      setUnreadFeedCount(0);
      setIsScrolledDown(false);
    }

    prevCountRef.current = currentCount;
    prevSessionIdRef.current = displayedSession.id;
  }, [displayedSession, activeTab, isScrolledDown]);

  // Inicializar contador de pistas/botín vistos la primera vez que se carga la sesión
  useEffect(() => {
    if (!displayedSession) return;
    const totalDisc =
      displayedSession.discoveries.clues.length +
      displayedSession.discoveries.items.length +
      displayedSession.discoveries.newEntities.length;

    setSeenDiscoveryCounts((prev) => {
      if (prev[displayedSession.id] === undefined) {
        return { ...prev, [displayedSession.id]: totalDisc };
      }
      return prev;
    });
  }, [displayedSession?.id]);

  // Al abrir la pestaña de Pistas y Botín, marcar todos los ítems actuales como vistos
  useEffect(() => {
    if (!displayedSession || activeTab !== 'discoveries') return;
    const totalDisc =
      displayedSession.discoveries.clues.length +
      displayedSession.discoveries.items.length +
      displayedSession.discoveries.newEntities.length;
    setSeenDiscoveryCounts((prev) => ({
      ...prev,
      [displayedSession.id]: totalDisc,
    }));
  }, [
    activeTab,
    displayedSession?.id,
    displayedSession?.discoveries.clues.length,
    displayedSession?.discoveries.items.length,
    displayedSession?.discoveries.newEntities.length,
  ]);

  const handleFeedScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop;
    const scrolled = top > 80;
    setIsScrolledDown(scrolled);
    if (!scrolled && unreadFeedCount > 0) {
      setUnreadFeedCount(0);
    }
  };

  const scrollToLatest = () => {
    feedContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    setUnreadFeedCount(0);
    setIsScrolledDown(false);
  };

  const getCategoryStyle = (category: SessionLogCategory, isLatest: boolean) => {
    switch (category) {
      case 'Combate':
        return {
          badge: 'bg-[#8b1e1e]/15 text-[#6b1414] border-[#8b1e1e]/40',
          border: isLatest
            ? 'border-l-[6px] border-l-[#8b1e1e] parchment-card ring-2 ring-[#b37422]/60 shadow-lg'
            : 'border-l-4 border-l-[#8b1e1e]/80 parchment-card',
          filterActive: 'bg-[#8b1e1e] text-[#fff1cf] border-[#c89b3c] shadow-sm',
          filterIdle:
            'brass-btn-dark text-[#e5c99b] hover:text-[#fff1cf]',
          icon: <Swords className="w-3.5 h-3.5 text-[#8b1e1e] shrink-0" />,
        };
      case 'PNJ':
        return {
          badge: 'bg-[#9b441b]/15 text-[#68290b] border-[#9b441b]/40',
          border: isLatest
            ? 'border-l-[6px] border-l-[#9b441b] parchment-card ring-2 ring-[#b37422]/60 shadow-lg'
            : 'border-l-4 border-l-[#9b441b]/80 parchment-card',
          filterActive: 'bg-[#9b441b] text-[#fff1cf] border-[#c89b3c] shadow-sm',
          filterIdle:
            'brass-btn-dark text-[#e5c99b] hover:text-[#fff1cf]',
          icon: <Users className="w-3.5 h-3.5 text-[#9b441b] shrink-0" />,
        };
      case 'Descubrimiento':
        return {
          badge: 'bg-[#1d6b45]/15 text-[#114a2e] border-[#1d6b45]/40',
          border: isLatest
            ? 'border-l-[6px] border-l-[#1d6b45] parchment-card ring-2 ring-[#b37422]/60 shadow-lg'
            : 'border-l-4 border-l-[#1d6b45]/80 parchment-card',
          filterActive: 'bg-[#1d6b45] text-[#f4f0e4] border-[#c89b3c] shadow-sm',
          filterIdle:
            'brass-btn-dark text-[#e5c99b] hover:text-[#fff1cf]',
          icon: <Compass className="w-3.5 h-3.5 text-[#1d6b45] shrink-0" />,
        };
      default:
        return {
          badge: 'bg-[#1e4e79]/15 text-[#133554] border-[#1e4e79]/40',
          border: isLatest
            ? 'border-l-[6px] border-l-[#1e4e79] parchment-card ring-2 ring-[#b37422]/60 shadow-lg'
            : 'border-l-4 border-l-[#1e4e79]/80 parchment-card',
          filterActive: 'bg-[#1e4e79] text-[#f0f7ff] border-[#c89b3c] shadow-sm',
          filterIdle:
            'brass-btn-dark text-[#e5c99b] hover:text-[#fff1cf]',
          icon: <BookOpen className="w-3.5 h-3.5 text-[#1e4e79] shrink-0" />,
        };
    }
  };

  if (!displayedSession) {
    return (
      <section className="rounded-xl parchment-panel p-8 text-center">
        <p className="text-[#3a2617] text-sm font-medium">
          No hay ninguna sesión registrada en{' '}
          <code className="text-[#7a1e1e] font-bold">Sesiones/</code> de la campaña activa.
        </p>
      </section>
    );
  }

  const filteredEntries =
    filterCategory === 'ALL'
      ? displayedSession.liveFeed
      : displayedSession.liveFeed.filter((e) => e.category === filterCategory);

  const pendingCluesCount = displayedSession.discoveries.clues.filter(
    (c) => !c.resolved
  ).length;
  const lootCount = displayedSession.discoveries.items.length;
  const totalDiscoveryItems =
    displayedSession.discoveries.clues.length +
    lootCount +
    displayedSession.discoveries.newEntities.length;
  const seenDisc = seenDiscoveryCounts[displayedSession.id] ?? totalDiscoveryItems;
  const newDiscoveriesBadge = Math.max(0, totalDiscoveryItems - seenDisc);

  // Resolver entidad de la Ubicación / Escena actual para mostrar bloque ambiental
  const rawLocationName = displayedSession.location
    .replace(/^\[\[|\]\]$/g, '')
    .split('|')[0]
    .trim();
  const locationEntity =
    entities[normalizeEntityKey(rawLocationName)] ||
    Object.values(entities).find(
      (e) =>
        e.category === 'Lugar' &&
        displayedSession.location.toLowerCase().includes(e.name.toLowerCase())
    );

  return (
    <section className="flex flex-col rounded-xl parchment-panel overflow-hidden">
      {/* Cabecera de la Sesión Activa estilo Estandarte Carmesí */}
      <div className="p-4 crimson-banner border-x-0 border-t-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-black/40 text-[#f5d580] border border-[#c89b3c]">
              <Flame className="w-3.5 h-3.5 text-[#f0cb75]" />
              Sesión #{String(displayedSession.number).padStart(2, '0')}
            </span>
            <h2 className="font-display text-lg font-extrabold text-[#fff1cf] drop-shadow">
              {displayedSession.title}
            </h2>
          </div>

          {sessions.length > 1 && (
            <select
              value={displayedSession.id}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="bg-[#1b120d] border border-[#c89b3c]/70 text-xs text-[#f3dcab] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#f0cb75]"
            >
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.fileName})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Bloque Ambiental de Escena / Ubicación Actual en Pergamino */}
        <div className="rounded-xl parchment-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#1d6b45]">
                <MapPin className="w-4 h-4 text-[#1d6b45]" />
                <span>Escena Actual:</span>
              </span>
              <WikiText
                text={displayedSession.location}
                entities={entities}
                onSelectEntity={onSelectEntity}
              />
              {displayedSession.date && (
                <span className="inline-flex items-center gap-1.5 text-[#4a3525] font-mono pl-2 border-l border-[#b89154]">
                  <Calendar className="w-3.5 h-3.5 text-[#8c6223]" />
                  <span>{displayedSession.date}</span>
                </span>
              )}
            </div>

            {locationEntity?.excerpt && (
              <p className="text-xs text-[#4a3525] line-clamp-2 leading-relaxed pl-5">
                {locationEntity.excerpt.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, '$2$1')}
              </p>
            )}
          </div>

          {locationEntity && (
            <button
              type="button"
              onClick={() => onSelectEntity(locationEntity.name)}
              className="self-start sm:self-center shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1d6b45] hover:bg-[#175738] text-[#f4f0e4] border border-[#134c30] text-xs font-semibold transition-colors shadow-sm"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Ver Locación</span>
            </button>
          )}
        </div>
      </div>

      {/* Tarjeta de Apertura «Previamente en…» Automática */}
      <PreviouslyOnBanner
        recap={recap}
        entities={entities}
        onSelectEntity={onSelectEntity}
        isDmUnlocked={dmChat.isDmUnlocked}
        dmPin={dmPin}
        onSendPrompt={dmChat.isDmUnlocked ? dmChat.onSendPrompt : undefined}
        onRecapUpdated={onRecapUpdated}
      />

      {/* Pestañas: Registro en Vivo vs Pistas y Botín */}
      <div className="px-4 py-2.5 bg-[#231710] border-b border-[#8c6223]/60 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('feed')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'feed' ? 'brass-btn font-bold' : 'brass-btn-dark'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>Registro en Vivo</span>
            <span className="font-mono text-xs px-1.5 py-0.2 rounded bg-black/25">
              {displayedSession.liveFeed.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('discoveries')}
            className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'discoveries' ? 'brass-btn font-bold' : 'brass-btn-dark'
            }`}
          >
            <SearchCheck className="w-3.5 h-3.5" />
            <span>Pistas y Botín</span>
            <span className="font-mono text-xs px-1.5 py-0.2 rounded-full bg-black/25">
              {pendingCluesCount + lootCount}
            </span>
            {newDiscoveriesBadge > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[#8b1e1e] text-[#fff1cf] animate-bounce shadow">
                +{newDiscoveriesBadge} nuevo{newDiscoveriesBadge > 1 ? 's' : ''}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('map')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'map' ? 'brass-btn font-bold' : 'brass-btn-dark'
            }`}
          >
            <Map className="w-3.5 h-3.5" />
            <span>Mapa del Mundo</span>
            <span className="font-mono text-xs px-1.5 py-0.2 rounded-full bg-black/25">
              {mapa?.nodos?.length ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('tactical')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'tactical' ? 'brass-btn font-bold' : 'brass-btn-dark'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Mapa Táctico</span>
            {tacticalMap?.enabled && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dm-chat')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'dm-chat' ? 'brass-btn font-bold' : 'brass-btn-dark'
            }`}
          >
            <MessageSquare
              className={`w-3.5 h-3.5 ${
                dmChat.isProcessing ? 'animate-pulse' : ''
              }`}
            />
            <span>Chat DM</span>
            <span className="font-mono text-xs px-1.5 py-0.2 rounded-full bg-black/25">
              {dmChat.messages.length}
            </span>
          </button>
        </div>

        {/* Filtros de categoría con código de color idéntico a las entradas */}
        {activeTab === 'feed' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilterCategory('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                filterCategory === 'ALL'
                  ? 'brass-btn font-bold'
                  : 'brass-btn-dark'
              }`}
            >
              Todos
            </button>
            {(['Narrativa', 'Combate', 'PNJ', 'Descubrimiento'] as const).map((cat) => {
              const active = filterCategory === cat;
              const style = getCategoryStyle(cat, false);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCategory(cat)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all ${
                    active ? style.filterActive : style.filterIdle
                  }`}
                >
                  {style.icon}
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Contenido según la pestaña activa */}
      {activeTab === 'feed' ? (
        <div className="relative">
          {/* Píldora flotante cuando el usuario hizo scroll y hay entradas nuevas o está lejos del tope */}
          {(unreadFeedCount > 0 || isScrolledDown) && (
            <div className="sticky top-3 z-20 flex justify-center pointer-events-none px-4 pt-2">
              <button
                type="button"
                onClick={scrollToLatest}
                className={`pointer-events-auto inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold shadow-xl border transition-all ${
                  unreadFeedCount > 0
                    ? 'bg-amber-400 text-slate-950 border-amber-300 animate-bounce'
                    : 'bg-slate-900/95 text-amber-300 border-amber-500/40 hover:bg-slate-800'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                <span>
                  {unreadFeedCount > 0
                    ? `● En vivo · ↑ ${unreadFeedCount} nueva(s) entrada(s)`
                    : '● En vivo · ↑ Volver a la entrada más reciente'}
                </span>
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div
            ref={feedContainerRef}
            onScroll={handleFeedScroll}
            className="overflow-y-auto p-4 space-y-3.5 max-h-[calc(100vh-290px)]"
          >
            {filteredEntries.length === 0 ? (
              <div className="text-center py-12 text-[#4a3525] text-sm font-medium">
                No hay entradas registradas bajo el filtro{' '}
                <strong className="text-[#7a1e1e]">{filterCategory}</strong> en esta sesión.
              </div>
            ) : (
              filteredEntries.toReversed().map((entry, idx) => {
                const isLatest = idx === 0;
                const style = getCategoryStyle(entry.category, isLatest);
                const eventNumber = filteredEntries.length - idx;
                const timeKey = `${displayedSession.id}:${entry.id}`;
                const entryTime =
                  entry.timestamp ||
                  entryTimestampsRef.current[timeKey] ||
                  displayedSession.date ||
                  'En sesión';

                return (
                  <div
                    key={entry.id}
                    className={`relative rounded-r-xl rounded-l-sm ${
                      style.border
                    } p-4 transition-all ${
                      isLatest
                        ? 'opacity-100'
                        : 'opacity-90 hover:opacity-100'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-bold uppercase tracking-wider border ${style.badge}`}
                        >
                          {style.icon}
                          <span>{entry.category}</span>
                        </span>

                        {isLatest && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#8b1e1e] text-[#fff1cf] border border-[#c89b3c] shadow-sm">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#f0cb75] animate-pulse" />
                            <span>MÁS RECIENTE</span>
                          </span>
                        )}

                        {entry.title && (
                          <span className="text-sm font-bold text-[#2b1e14]">
                            {entry.title}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 text-xs font-mono text-[#5c412b]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-[#8c6223]" />
                          <span>{entryTime}</span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold border ${
                            isLatest
                              ? 'bg-[#b37422] text-[#fff6dc] border-[#7a4b10]'
                              : 'bg-[#e2cca0] text-[#4a3525] border-[#b89154]'
                          }`}
                        >
                          #{eventNumber}
                        </span>
                      </div>
                    </div>

                    <p
                      className={`${
                        isLatest ? 'text-[15px] font-semibold text-[#1f140c]' : 'text-sm text-[#352417]'
                      } leading-relaxed`}
                    >
                      <WikiText
                        text={entry.text}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : activeTab === 'discoveries' ? (
        <div className="overflow-y-auto p-4 space-y-5 max-h-[calc(100vh-290px)]">
          {/* Botín y Recompensas */}
          <div className="rounded-xl parchment-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#6b3b09] flex items-center gap-1.5">
                <Package className="w-4 h-4 text-[#9c6318]" />
                <span>Botín y Recompensas sin Repartir</span>
              </h3>

              {characters.length > 0 && (
                <select
                  value={claimTargetId || characters[0]?.id || ''}
                  onChange={(e) => setClaimTargetId(e.target.value)}
                  title="Personaje que recibe el botín reclamado"
                  className="rounded-lg bg-[#fff8e6] border border-[#b89154] px-2 py-1 text-[11px] font-bold text-[#2b1e14] focus:outline-none"
                >
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      Para: {c.name.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {lootFeedback && (
              <p className="text-[11px] font-semibold text-[#114a2e] bg-[#1d6b45]/15 border border-[#1d6b45]/40 rounded-lg px-2.5 py-1.5">
                {lootFeedback}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#e2cca0]/80 px-3 py-2 rounded-lg border border-[#b89154]">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-[#8c5a14] shrink-0" />
                <span className="text-[#4a3525] font-semibold">Monedas:</span>
                <span className="font-mono font-bold text-[#2b1e14]">
                  {displayedSession.discoveries.coins || '0 PO, 0 PP, 0 PC'}
                </span>
              </div>

              {characters.length > 0 &&
                /\d+\s*(PC|PP|PE|PO|PPT)/i.test(displayedSession.discoveries.coins || '') && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={lootBusy}
                      onClick={async () => {
                        setLootBusy(true);
                        setLootFeedback(null);
                        try {
                          const res = await fetch('/api/loot/distribute-coins', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              mode: 'equal',
                              sessionId: displayedSession.id,
                            }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (res.ok) {
                            setLootFeedback('Monedas repartidas equitativamente entre el grupo.');
                          } else {
                            setLootFeedback(data.error || 'No se pudieron repartir.');
                          }
                        } finally {
                          setLootBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg brass-btn text-[11px] font-bold disabled:opacity-40"
                    >
                      <HandCoins className="w-3 h-3" />
                      <span>Repartir entre todos</span>
                    </button>
                    <button
                      type="button"
                      disabled={lootBusy}
                      onClick={async () => {
                        const targetId = claimTargetId || characters[0]?.id;
                        if (!targetId) return;
                        setLootBusy(true);
                        setLootFeedback(null);
                        try {
                          const res = await fetch('/api/loot/distribute-coins', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              mode: 'single',
                              characterId: targetId,
                              sessionId: displayedSession.id,
                            }),
                          });
                          const data = await res.json().catch(() => ({}));
                          if (res.ok) {
                            setLootFeedback('Monedas asignadas al personaje seleccionado.');
                          } else {
                            setLootFeedback(data.error || 'No se pudieron asignar.');
                          }
                        } finally {
                          setLootBusy(false);
                        }
                      }}
                      className="px-2 py-1 rounded-lg brass-btn-dark text-[11px] font-semibold disabled:opacity-40"
                    >
                      Dar al PJ
                    </button>
                  </div>
                )}
            </div>

            {displayedSession.discoveries.items.length === 0 ? (
              <p className="text-xs text-[#5c412b]">
                No hay objetos o botín pendiente en esta sesión.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {displayedSession.discoveries.items.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#2b1e14] bg-[#f7ecd2] px-3 py-2 rounded-lg border border-[#c8a66a]"
                  >
                    <div className="min-w-0 flex-1">
                      <WikiText
                        text={item}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </div>
                    {characters.length > 0 && !/ninguno|repartido/i.test(item) && (
                      <button
                        type="button"
                        disabled={lootBusy}
                        onClick={async () => {
                          const targetId = claimTargetId || characters[0]?.id;
                          if (!targetId) return;
                          setLootBusy(true);
                          setLootFeedback(null);
                          try {
                            const res = await fetch('/api/loot/claim-item', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                itemText: item,
                                characterId: targetId,
                                sessionId: displayedSession.id,
                              }),
                            });
                            const data = await res.json().catch(() => ({}));
                            if (res.ok) {
                              setLootFeedback(`Objeto "${item}" enviado al inventario.`);
                            } else {
                              setLootFeedback(data.error || 'No se pudo reclamar el objeto.');
                            }
                          } finally {
                            setLootBusy(false);
                          }
                        }}
                        className="shrink-0 px-2.5 py-1 rounded-lg brass-btn text-[11px] font-bold disabled:opacity-40"
                      >
                        Reclamar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Pistas y Rumores */}
          <div className="rounded-xl parchment-card p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#114a2e] flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-[#1d6b45]" />
              <span>Pistas y Rumores Obtenidos</span>
            </h3>
            {displayedSession.discoveries.clues.length === 0 ? (
              <p className="text-xs text-[#5c412b]">Sin pistas registradas todavía.</p>
            ) : (
              <div className="space-y-2">
                {displayedSession.discoveries.clues.map((clue, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs ${
                      clue.resolved
                        ? 'bg-[#e2cca0]/60 border-[#b89154]/60 text-[#6d4f33] line-through'
                        : 'bg-[#f7ecd2] border-[#c8a66a] text-[#2b1e14]'
                    }`}
                  >
                    {clue.resolved ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <WikiText
                        text={clue.text}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Nuevas Entidades Descubiertas */}
          {displayedSession.discoveries.newEntities.length > 0 && (
            <div className="rounded-xl parchment-card p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#1e4e79] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#1e4e79]" />
                <span>PNJs y Lugares Descubiertos</span>
              </h3>
              <ul className="space-y-1.5">
                {displayedSession.discoveries.newEntities.map((ent, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-[#2b1e14] bg-[#f7ecd2] px-3 py-2 rounded-lg border border-[#c8a66a]"
                  >
                    <WikiText
                      text={ent}
                      entities={entities}
                      onSelectEntity={onSelectEntity}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Resumen de cierre si existe */}
          {displayedSession.summary && (
            <div className="rounded-xl parchment-card p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-[#7a1e1e] mb-1.5">
                Resumen de Sesión
              </div>
              <p className="text-xs text-[#2b1e14] leading-relaxed">
                <WikiText
                  text={displayedSession.summary}
                  entities={entities}
                  onSelectEntity={onSelectEntity}
                />
              </p>
            </div>
          )}
        </div>
      ) : activeTab === 'map' ? (
        <WorldMap
          mapa={mapa || { nodos: [], aristas: [] }}
          currentLocation={displayedSession.location}
          onSelectEntity={onSelectEntity}
        />
      ) : activeTab === 'tactical' ? (
        tacticalMap && onTacticalMapUpdated ? (
          <TacticalMap
            tacticalMap={tacticalMap}
            characters={characters}
            isDmUnlocked={dmChat.isDmUnlocked}
            dmPin={dmPin}
            onMapUpdated={onTacticalMapUpdated}
            onSendPrompt={dmChat.isDmUnlocked ? dmChat.onSendPrompt : undefined}
          />
        ) : null
      ) : (
        <DmChatView {...dmChat} />
      )}
    </section>
  );
};
