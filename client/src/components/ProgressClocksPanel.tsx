import React, { useState } from 'react';
import {
  Clock,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
  Compass,
  Hourglass,
  Send,
  X,
} from 'lucide-react';

export type ClockCategory = 'threat' | 'quest' | 'countdown';

export interface ProgressClock {
  id: string;
  title: string;
  current: number;
  segments: number;
  category: ClockCategory;
  completed: boolean;
  updatedAt: string;
}

interface ProgressClocksPanelProps {
  clocks: ProgressClock[];
  isDmUnlocked: boolean;
  dmPin: string;
  onClocksChanged?: (next: ProgressClock[]) => void;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
}

const CATEGORY_META: Record<
  ClockCategory,
  {
    label: string;
    badgeCls: string;
    fillColor: string;
    barCls: string;
  }
> = {
  threat: {
    label: 'Amenaza',
    badgeCls: 'bg-[#7a1e1e] text-[#fff1cf] border-[#e0b861]',
    fillColor: '#991b1b',
    barCls: 'bg-gradient-to-r from-[#7a1e1e] to-[#b91c1c]',
  },
  quest: {
    label: 'Misión',
    badgeCls: 'bg-[#8c6223] text-[#fff1cf] border-[#f0cb75]',
    fillColor: '#b45309',
    barCls: 'bg-gradient-to-r from-[#8c6223] to-[#d97706]',
  },
  countdown: {
    label: 'Plazo',
    badgeCls: 'bg-[#1e4e79] text-[#f0f7ff] border-[#60a5fa]',
    fillColor: '#1d4ed8',
    barCls: 'bg-gradient-to-r from-[#1e4e79] to-[#2563eb]',
  },
};

/**
 * Dial circular SVG segmentado al estilo Blades / Grimorio D&D
 */
const SegmentedClockDial: React.FC<{
  current: number;
  segments: number;
  fillColor: string;
}> = ({ current, segments, fillColor }) => {
  const size = 44;
  const cx = size / 2;
  const cy = size / 2;
  const r = 18;

  const slices: React.ReactNode[] = [];
  for (let i = 0; i < segments; i++) {
    const startAngle = (i * 2 * Math.PI) / segments - Math.PI / 2;
    const endAngle = ((i + 1) * 2 * Math.PI) / segments - Math.PI / 2;
    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const pathData = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    const isFilled = i < current;

    slices.push(
      <path
        key={i}
        d={pathData}
        fill={isFilled ? fillColor : '#1c120c'}
        stroke="#c89b3c"
        strokeWidth="1.2"
      />
    );
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      {slices}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="#e0b861"
        strokeWidth="1.5"
      />
    </svg>
  );
};

export const ProgressClocksPanel: React.FC<ProgressClocksPanelProps> = ({
  clocks,
  isDmUnlocked,
  dmPin,
  onClocksChanged,
  onSendPrompt,
}) => {
  const [isAdding, setIsAdding] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [segmentsInput, setSegmentsInput] = useState<number>(6);
  const [categoryInput, setCategoryInput] = useState<ClockCategory>('threat');

  if (clocks.length === 0 && !isDmUnlocked) {
    return null;
  }

  const handleCreateClock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDmUnlocked || !titleInput.trim()) return;
    try {
      const res = await fetch('/api/clocks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({
          title: titleInput.trim(),
          segments: segmentsInput,
          current: 0,
          category: categoryInput,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.clocks)) {
        onClocksChanged?.(data.clocks);
        setTitleInput('');
        setIsAdding(false);
      }
    } catch {
      // Ignorar
    }
  };

  const handleUpdateClock = async (
    clockId: string,
    payload: { action?: 'update' | 'delete'; delta?: number }
  ) => {
    if (!isDmUnlocked) return;
    try {
      const res = await fetch(`/api/clocks/${encodeURIComponent(clockId)}/update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.clocks)) {
        onClocksChanged?.(data.clocks);
      }
    } catch {
      // Ignorar
    }
  };

  return (
    <section className="rounded-xl leather-panel overflow-hidden">
      <div className="p-3.5 bg-black/35 border-b border-[#8c6223]/45 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Hourglass className="w-4 h-4 text-[#e0b861]" />
          <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
            Relojes de Progreso ({clocks.length})
          </h2>
        </div>

        {isDmUnlocked && (
          <button
            type="button"
            onClick={() => setIsAdding((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-[11px] font-bold"
          >
            {isAdding ? (
              <>
                <X className="w-3 h-3" />
                <span>Cerrar</span>
              </>
            ) : (
              <>
                <Plus className="w-3 h-3 text-[#e0b861]" />
                <span>Nuevo Reloj</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-3">
        {isDmUnlocked && isAdding && (
          <form
            onSubmit={handleCreateClock}
            className="rounded-xl parchment-panel p-3 space-y-2.5"
          >
            <div>
              <label className="block text-[11px] font-bold text-[#3d1611] mb-1">
                Nombre del Reloj / Amenaza
              </label>
              <input
                type="text"
                required
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Ej. Los mercenarios de Kaelen llegan"
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#3d1611] mb-1">
                  Segmentos
                </label>
                <select
                  value={segmentsInput}
                  onChange={(e) => setSegmentsInput(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                >
                  <option value={4}>4 segmentos (Corto)</option>
                  <option value={6}>6 segmentos (Estándar)</option>
                  <option value={8}>8 segmentos (Largo)</option>
                  <option value={10}>10 segmentos (Épico)</option>
                  <option value={12}>12 segmentos (Campaña)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#3d1611] mb-1">
                  Categoría
                </label>
                <select
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value as ClockCategory)}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                >
                  <option value="threat">Amenaza / Peligro</option>
                  <option value="quest">Misión / Progreso</option>
                  <option value="countdown">Cuenta Regresiva</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg brass-btn text-xs font-extrabold"
              >
                Crear Reloj
              </button>
            </div>
          </form>
        )}

        {clocks.length === 0 ? (
          <p className="text-xs text-[#c8b08a] text-center py-2">
            No hay relojes activos. Crea uno para medir amenazas o plazos en vivo (o pide a{' '}
            <code className="text-[#f0cb75]">[[RELOJ: Nombre | 1/6]]</code>).
          </p>
        ) : (
          <div className="space-y-2.5">
            {clocks.map((clock) => {
              const meta = CATEGORY_META[clock.category] || CATEGORY_META.threat;
              return (
                <div
                  key={clock.id}
                  className={`rounded-xl parchment-panel p-3 space-y-2 transition-all ${
                    clock.completed
                      ? 'ring-2 ring-[#7a1e1e] shadow-[0_0_16px_rgba(122,30,30,0.45)]'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <SegmentedClockDial
                      current={clock.current}
                      segments={clock.segments}
                      fillColor={meta.fillColor}
                    />

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border shrink-0 ${meta.badgeCls}`}
                          >
                            {meta.label}
                          </span>
                          <h3 className="font-display text-xs font-extrabold text-[#3d1611] truncate">
                            {clock.title}
                          </h3>
                        </div>

                        <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-[#22160f] text-[#f0cb75] border border-[#8c6223]">
                          {clock.current} / {clock.segments}
                        </span>
                      </div>

                      {/* Barra Segmentada */}
                      <div
                        className="grid gap-1"
                        style={{
                          gridTemplateColumns: `repeat(${clock.segments}, minmax(0, 1fr))`,
                        }}
                      >
                        {Array.from({ length: clock.segments }).map((_, idx) => {
                          const filled = idx < clock.current;
                          return (
                            <div
                              key={idx}
                              className={`h-2 rounded-sm border transition-all ${
                                filled
                                  ? `${meta.barCls} border-[#e0b861]`
                                  : 'bg-[#1c120c]/75 border-[#8c6223]/50'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Controles del DM o aviso de Reloj Completado */}
                  {(isDmUnlocked || clock.completed) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#b89154]/50">
                      {clock.completed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#7a1e1e]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>¡Reloj completado!</span>
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-[#5c412b]">
                          Actualizado: {clock.updatedAt}
                        </span>
                      )}

                      {isDmUnlocked && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={clock.current <= 0}
                            onClick={() =>
                              handleUpdateClock(clock.id, {
                                action: 'update',
                                delta: -1,
                              })
                            }
                            title="Retroceder 1 segmento"
                            className="p-1 rounded bg-[#22160f] hover:bg-[#382418] text-[#f0cb75] border border-[#8c6223] disabled:opacity-40"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={clock.current >= clock.segments}
                            onClick={() =>
                              handleUpdateClock(clock.id, {
                                action: 'update',
                                delta: 1,
                              })
                            }
                            title="Avanzar 1 segmento"
                            className="p-1 rounded bg-[#22160f] hover:bg-[#382418] text-[#f0cb75] border border-[#8c6223] disabled:opacity-40"
                          >
                            <Plus className="w-3 h-3" />
                          </button>

                          {clock.completed && onSendPrompt && (
                            <button
                              type="button"
                              onClick={() =>
                                onSendPrompt(
                                  `¡El reloj de progreso "${clock.title}" se ha completado (${clock.current}/${clock.segments})! Narra la consecuencia inmediata en la escena y actualiza la bitácora.`,
                                  false
                                )
                              }
                              title="Enviar consecuencia del reloj completado a agy"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#7a1e1e] hover:bg-[#5c1616] text-[#fff1cf] text-[10px] font-bold"
                            >
                              <Send className="w-2.5 h-2.5" />
                              <span>Narrar</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateClock(clock.id, { action: 'delete' })
                            }
                            title="Eliminar reloj"
                            className="p-1 rounded bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-500/40"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
