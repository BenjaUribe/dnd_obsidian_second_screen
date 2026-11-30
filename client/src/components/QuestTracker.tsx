import React, { useState } from 'react';
import {
  Compass,
  CheckCircle2,
  Circle,
  Clock,
  ChevronDown,
  ChevronRight,
  Scroll,
  BookOpen,
} from 'lucide-react';
import { QuestItem, RulesReference, VaultEntity } from '../types';
import { WikiText } from './WikiText';
import { ProgressClock, ProgressClocksPanel } from './ProgressClocksPanel';

interface QuestTrackerProps {
  quests: QuestItem[];
  rules: RulesReference | null;
  entities: Record<string, VaultEntity>;
  onSelectEntity: (entityName: string) => void;
  clocks?: ProgressClock[];
  isDmUnlocked?: boolean;
  dmPin?: string;
  onClocksChanged?: (next: ProgressClock[]) => void;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
}

export const QuestTracker: React.FC<QuestTrackerProps> = ({
  quests,
  rules,
  entities,
  onSelectEntity,
  clocks = [],
  isDmUnlocked = false,
  dmPin = '',
  onClocksChanged,
  onSendPrompt,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(true);

  const completedCount = quests.filter((q) => q.status === 'completed' || q.completed).length;
  const inProgressCount = quests.filter((q) => q.status === 'in_progress' && !q.completed).length;
  const totalCount = quests.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  // Agrupar misiones por sección (ej: Principales, Secundarias)
  const sections = Array.from(new Set(quests.map((q) => q.section)));

  const getQuestStatusMeta = (quest: QuestItem) => {
    const status = quest.completed ? 'completed' : quest.status || 'pending';
    if (status === 'completed') {
      return {
        icon: <CheckCircle2 className="w-4 h-4 text-[#1d6b45] shrink-0 mt-0.5" />,
        badge: 'Completada',
        badgeClass: 'bg-[#1d6b45] text-[#f4f0e4] border-[#134c30]',
        cardClass: 'parchment-card opacity-85 line-through',
      };
    }
    if (status === 'in_progress') {
      return {
        icon: <Clock className="w-4 h-4 text-[#9a5c13] shrink-0 mt-0.5 animate-pulse" />,
        badge: 'En curso',
        badgeClass: 'bg-[#b37422] text-[#fff6dc] border-[#7a4b10]',
        cardClass: 'parchment-card ring-1 ring-[#b37422]/60',
      };
    }
    return {
      icon: <Circle className="w-4 h-4 text-[#6d4f33] shrink-0 mt-0.5" />,
      badge: 'Pendiente',
      badgeClass: 'bg-[#5c412b] text-[#f5e7ca] border-[#3d2919]',
      cardClass: 'parchment-card',
    };
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Relojes de Progreso (Clocks) integrados con Tramas y Misiones */}
      <ProgressClocksPanel
        clocks={clocks}
        isDmUnlocked={isDmUnlocked}
        dmPin={dmPin}
        onClocksChanged={onClocksChanged}
        onSendPrompt={onSendPrompt}
      />

      {/* Panel de Tramas Activas */}
      <section className="rounded-xl leather-panel overflow-hidden">
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="w-full p-3.5 bg-black/35 border-b border-[#8c6223]/45 flex items-center justify-between text-left hover:bg-black/50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#e0b861]" />
            <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
              Tramas y Misiones
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {inProgressCount > 0 && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#4a2f12] border border-[#c89b3c]/50 text-[#f3d99d]">
                {inProgressCount} en curso
              </span>
            )}
            {collapsed ? (
              <ChevronRight className="w-4 h-4 text-[#c8a870]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#c8a870]" />
            )}
          </div>
        </button>

        {!collapsed && (
          <div className="p-4 space-y-4">
            {/* Barra única de progreso */}
            <div>
              <div className="flex justify-between text-xs text-[#e2cba0] mb-1.5">
                <span className="font-medium">Objetivos completados</span>
                <span className="font-mono font-bold text-[#f0cb75]">
                  {completedCount} de {totalCount}
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#120c08] border border-[#8c6223]/40 rounded-full overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#237a4b] to-[#43b574] transition-all duration-500"
                  style={{
                    width: `${
                      progressPct > 0 ? progressPct : inProgressCount > 0 ? 12 : 0
                    }%`,
                  }}
                />
              </div>
            </div>

            {quests.length === 0 ? (
              <p className="text-xs text-[#c8b08a] text-center py-4">
                No hay misiones en <code className="text-[#f0cb75]">Tramas_Activas.md</code>.
              </p>
            ) : (
              sections.map((sec) => {
                const secQuests = quests.filter((q) => q.section === sec);
                return (
                  <div key={sec} className="space-y-2.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#e2cba0] flex items-center gap-1.5">
                      <Scroll className="w-3.5 h-3.5 text-[#e0b861]" />
                      <span>{sec}</span>
                    </h3>
                    <div className="space-y-2.5">
                      {secQuests.map((quest) => {
                        const meta = getQuestStatusMeta(quest);
                        return (
                          <div
                            key={quest.id}
                            className={`relative p-3 rounded-xl text-xs transition-all ${meta.cardClass}`}
                          >
                            {/* Chincheta metálica decorativa */}
                            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-gradient-to-b from-stone-300 to-stone-600 border border-stone-800 shadow" />
                            <div className="flex items-start gap-2.5 pt-0.5">
                              {meta.icon}
                              <div className="flex-1 space-y-1.5 leading-relaxed">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="font-bold text-[#2b1e14] text-[13px]">
                                    <WikiText
                                      text={quest.title}
                                      entities={entities}
                                      onSelectEntity={onSelectEntity}
                                    />
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border shrink-0 shadow-sm ${meta.badgeClass}`}
                                  >
                                    {meta.badge}
                                  </span>
                                </div>
                                {quest.description && (
                                  <p className="text-[#4a3525] text-xs">
                                    <WikiText
                                      text={quest.description}
                                      entities={entities}
                                      onSelectEntity={onSelectEntity}
                                    />
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>

      {/* Acceso Rápido al Motor de Reglas 5e */}
      {rules && (
        <section className="rounded-xl leather-panel overflow-hidden">
          <button
            type="button"
            onClick={() => setRulesExpanded(!rulesExpanded)}
            className="w-full p-3.5 bg-black/35 border-b border-[#8c6223]/45 flex items-center justify-between text-left hover:bg-black/50 transition-colors"
          >
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#e0b861]" />
              <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
                Motor de Reglas 5e
              </h2>
            </div>
            {rulesExpanded ? (
              <ChevronDown className="w-4 h-4 text-[#c8a870]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#c8a870]" />
            )}
          </button>

          {rulesExpanded && (
            <div className="p-3 space-y-1.5">
              {rules.sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => onSelectEntity(sec.title)}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-medium text-[#eedcb7] bg-[#140d09]/75 hover:bg-[#3a281a] hover:text-[#fff1cf] border border-[#8c6223]/35 hover:border-[#c89b3c]/60 transition-all flex items-center justify-between"
                >
                  <span className="truncate">{sec.title}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#c8a870] shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
