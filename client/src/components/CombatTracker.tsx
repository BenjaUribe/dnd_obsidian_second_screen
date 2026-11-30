import React from 'react';
import { Swords, Shield, Heart, AlertCircle } from 'lucide-react';
import { SessionLog, VaultEntity } from '../types';
import { WikiText } from './WikiText';
import { ConditionBadge } from './ConditionBadge';

interface CombatTrackerProps {
  session: SessionLog | null;
  entities: Record<string, VaultEntity>;
  conditionsMap?: Record<string, string>;
  onSelectEntity: (entityName: string) => void;
}

function getHpBadgeClass(hpStr: string): string {
  const match = hpStr.match(/(\d+)\s*\/\s*(\d+)/);
  if (!match) {
    if (/^0\b|muerto|derrotado|ca[ií]do/i.test(hpStr)) {
      return 'text-rose-400 font-bold';
    }
    return 'text-slate-200';
  }
  const curr = parseInt(match[1], 10);
  const max = parseInt(match[2], 10);
  const ratio = max > 0 ? curr / max : 0;
  if (curr <= 0) return 'text-rose-400 font-extrabold';
  if (ratio <= 0.25) return 'text-rose-300 font-bold';
  if (ratio <= 0.5) return 'text-amber-300 font-bold';
  return 'text-emerald-300 font-bold';
}

function cleanConditionDisplay(raw: string): string {
  const cleaned = raw
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, '$2$1')
    .replace(/\[([^\]]+)\]/g, '$1')
    .trim();
  return cleaned || 'Ninguno';
}

export const CombatTracker: React.FC<CombatTrackerProps> = ({
  session,
  entities,
  conditionsMap = {},
  onSelectEntity,
}) => {
  if (!session || !session.combateActivo || session.combatTracker.length === 0) {
    return null;
  }

  return (
    <section className="w-full px-4 lg:px-8 pt-4">
      <div className="rounded-xl crimson-banner shadow-2xl overflow-hidden">
        {/* Cabecera del Tracker */}
        <div className="px-4 py-2.5 bg-black/35 border-b border-[#c89b3c]/50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords className="w-4 h-4 text-[#e0b861] animate-pulse" />
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#f8e5b8]">
              Rastreador de Combate e Iniciativa
            </h2>
            <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase bg-[#8b1e1e]/60 text-[#fde6b8] border border-[#c89b3c]/50">
              En Curso ({session.combatTracker.length})
            </span>
          </div>
          <span className="text-xs font-mono text-[#e8cfa0]/85 hidden sm:inline">
            {session.title}
          </span>
        </div>

        {/* Tabla de Iniciativa en Tiempo Real */}
        <div className="overflow-x-auto bg-[#1b120d]/90">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#8c6223]/40 bg-[#140d09] text-xs uppercase tracking-wider text-[#d9be8d]">
                <th className="py-2 px-4 font-semibold text-center w-20">Inic.</th>
                <th className="py-2 px-4 font-semibold">Combatiente</th>
                <th className="py-2 px-4 font-semibold text-center">
                  <span className="inline-flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-rose-400" /> HP
                  </span>
                </th>
                <th className="py-2 px-4 font-semibold text-center">
                  <span className="inline-flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5 text-[#e0b861]" /> CA
                  </span>
                </th>
                <th className="py-2 px-4 font-semibold">
                  <span className="inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-300" /> Estados / Concentración
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#8c6223]/25">
              {session.combatTracker.map((row, idx) => {
                const cleanConds = cleanConditionDisplay(row.conditions);
                const isNone = /^(ninguno|ninguna|—|-)$/i.test(cleanConds);
                return (
                  <tr
                    key={`${row.combatant}-${idx}`}
                    className="hover:bg-[#8c6223]/10 transition-colors"
                  >
                    <td className="py-2.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center min-w-[2rem] px-2 py-0.5 rounded bg-[#120c08] border border-[#c89b3c]/45 font-mono font-bold text-[#f0cb75]">
                        {row.initiative}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#f5e7ca]">
                      <WikiText
                        text={row.combatant}
                        entities={entities}
                        onSelectEntity={onSelectEntity}
                      />
                    </td>
                    <td
                      className={`py-2.5 px-4 text-center font-mono ${getHpBadgeClass(
                        row.hp
                      )}`}
                    >
                      {row.hp}
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono font-semibold text-[#e0b861]">
                      {row.ac}
                    </td>
                    <td className="py-2.5 px-4 text-[#e5d2ad]">
                      {isNone ? (
                        <span className="text-[#a98d62]">Ninguno</span>
                      ) : (
                        <span className="inline-flex flex-wrap gap-1.5">
                          {cleanConds.split(/,|;/).map((c, cIdx) => {
                            const label = c.trim();
                            if (!label) return null;
                            return (
                              <ConditionBadge
                                key={cIdx}
                                condition={label}
                                conditionsMap={conditionsMap}
                                variant="dark"
                              />
                            );
                          })}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
