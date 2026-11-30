import React, { useState } from 'react';
import {
  Grid3X3,
  Move,
  Ruler,
  Sparkles,
  Plus,
  Trash2,
  Swords,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  RotateCcw,
  Send,
  Mountain,
  Flame,
  DoorOpen,
  Eraser,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { CharacterSheet } from '../types';

export type TacticalTokenKind = 'pc' | 'enemy' | 'ally' | 'object';
export type TacticalTerrainType = 'wall' | 'difficult' | 'hazard' | 'door';

export interface TacticalToken {
  id: string;
  name: string;
  kind: TacticalTokenKind;
  x: number;
  y: number;
  size: 1 | 2 | 3;
  portraitUrl?: string;
  hpLabel?: string;
  characterId?: string;
}

export interface TacticalMapState {
  enabled: boolean;
  cols: number;
  rows: number;
  allowPlayerMove: boolean;
  backgroundImageUrl?: string;
  tokens: TacticalToken[];
  terrain: Record<string, TacticalTerrainType>;
  updatedAt: string;
}

interface TacticalMapProps {
  tacticalMap: TacticalMapState;
  characters: CharacterSheet[];
  isDmUnlocked: boolean;
  dmPin: string;
  onMapUpdated: (next: TacticalMapState) => void;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
}

type ToolMode = 'move' | 'measure' | 'spell' | 'terrain';
type SpellTemplate = 'none' | 'sphere-15' | 'sphere-20' | 'cone-15';

function colLabel(idx: number): string {
  return String.fromCharCode(65 + (idx % 26));
}

function calcDistanceFeet(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  return Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 5;
}

const TERRAIN_STYLES: Record<
  TacticalTerrainType,
  { label: string; cellCls: string; icon: React.ReactNode }
> = {
  wall: {
    label: 'Muro / Obstáculo',
    cellCls: 'bg-[#2a1d15] border-[#6e4d20] shadow-inner',
    icon: <Mountain className="w-3.5 h-3.5 text-[#a98d62]/70" />,
  },
  difficult: {
    label: 'Terreno Difícil',
    cellCls: 'bg-[#8c6223]/35 border-[#8c6223]/70',
    icon: (
      <span className="text-[10px] font-mono font-extrabold text-[#5c3c13]">
        ≈≈
      </span>
    ),
  },
  hazard: {
    label: 'Fuego / Peligro',
    cellCls: 'bg-rose-900/45 border-rose-500/60',
    icon: <Flame className="w-3.5 h-3.5 text-rose-500 animate-pulse" />,
  },
  door: {
    label: 'Puerta',
    cellCls: 'bg-[#6b4423]/55 border-[#e0b861]/70',
    icon: <DoorOpen className="w-3.5 h-3.5 text-[#f0cb75]" />,
  },
};

export const TacticalMap: React.FC<TacticalMapProps> = ({
  tacticalMap,
  characters,
  isDmUnlocked,
  dmPin,
  onMapUpdated,
  onSendPrompt,
}) => {
  const [tool, setTool] = useState<ToolMode>('move');
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [draggedTokenId, setDraggedTokenId] = useState<string | null>(null);
  const [hoverCell, setHoverCell] = useState<{ x: number; y: number } | null>(
    null
  );
  const [measureStart, setMeasureStart] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [measureEnd, setMeasureEnd] = useState<{ x: number; y: number } | null>(
    null
  );
  const [spellTemplate, setSpellTemplate] = useState<SpellTemplate>('sphere-15');
  const [spellOrigin, setSpellOrigin] = useState<{ x: number; y: number } | null>(
    null
  );
  const [terrainBrush, setTerrainBrush] = useState<TacticalTerrainType | 'clear'>(
    'wall'
  );

  // Formulario de nueva ficha
  const [showAddToken, setShowAddToken] = useState(false);
  const [newTokName, setNewTokName] = useState('');
  const [newTokKind, setNewTokKind] = useState<TacticalTokenKind>('enemy');
  const [newTokSize, setNewTokSize] = useState<1 | 2 | 3>(1);
  const [newTokHp, setNewTokHp] = useState('');

  // Configuración de fondo
  const [showSettings, setShowSettings] = useState(false);
  const [bgUrlInput, setBgUrlInput] = useState(
    tacticalMap.backgroundImageUrl || ''
  );

  const selectedToken =
    tacticalMap.tokens.find((t) => t.id === selectedTokenId) || null;

  const canMoveToken = (tok: TacticalToken) =>
    isDmUnlocked || (tacticalMap.allowPlayerMove && tok.kind === 'pc');

  const postConfig = async (payload: Record<string, unknown>) => {
    if (!isDmUnlocked) return;
    const res = await fetch('/api/tactical-map/config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dm-pin': dmPin,
      },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.tacticalMap) onMapUpdated(data.tacticalMap);
    }
  };

  const moveTokenTo = async (tokenId: string, x: number, y: number) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (dmPin) headers['x-dm-pin'] = dmPin;

    const res = await fetch('/api/tactical-map/move', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tokenId, x, y }),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.tacticalMap) onMapUpdated(data.tacticalMap);
    }
  };

  const handleCellClick = async (x: number, y: number) => {
    if (tool === 'terrain' && isDmUnlocked) {
      const res = await fetch('/api/tactical-map/terrain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({ x, y, type: terrainBrush }),
      }).catch(() => null);
      if (res && res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data.tacticalMap) onMapUpdated(data.tacticalMap);
      }
      return;
    }

    if (tool === 'measure') {
      if (!measureStart || (measureStart && measureEnd)) {
        setMeasureStart({ x, y });
        setMeasureEnd(null);
      } else {
        setMeasureEnd({ x, y });
      }
      return;
    }

    if (tool === 'spell') {
      setSpellOrigin({ x, y });
      return;
    }

    if (tool === 'move' && selectedToken && canMoveToken(selectedToken)) {
      await moveTokenTo(selectedToken.id, x, y);
      setSelectedTokenId(null);
    }
  };

  const handleAddToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDmUnlocked || !newTokName.trim()) return;
    const res = await fetch('/api/tactical-map/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dm-pin': dmPin,
      },
      body: JSON.stringify({
        action: 'add',
        name: newTokName.trim(),
        kind: newTokKind,
        size: newTokSize,
        hpLabel: newTokHp.trim() || undefined,
        x: Math.floor(tacticalMap.cols / 2),
        y: Math.floor(tacticalMap.rows / 2),
      }),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.tacticalMap) onMapUpdated(data.tacticalMap);
      setNewTokName('');
      setNewTokHp('');
      setShowAddToken(false);
    }
  };

  const handleDeleteToken = async (id: string) => {
    if (!isDmUnlocked) return;
    const res = await fetch('/api/tactical-map/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dm-pin': dmPin,
      },
      body: JSON.stringify({ action: 'delete', id }),
    }).catch(() => null);
    if (res && res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.tacticalMap) onMapUpdated(data.tacticalMap);
      if (selectedTokenId === id) setSelectedTokenId(null);
    }
  };

  const handleSendPositionsToAgy = () => {
    if (!onSendPrompt || tacticalMap.tokens.length === 0) return;
    const pcTokens = tacticalMap.tokens.filter((t) => t.kind === 'pc');
    const enemyTokens = tacticalMap.tokens.filter((t) => t.kind === 'enemy');

    const tokenPosList = tacticalMap.tokens
      .map(
        (t) =>
          `${t.name} (${colLabel(t.x)}${t.y + 1}${
            t.kind === 'enemy' ? ', hostil' : ''
          })`
      )
      .join('; ');

    const distList: string[] = [];
    for (const pc of pcTokens) {
      for (const en of enemyTokens) {
        const d = calcDistanceFeet(pc.x, pc.y, en.x, en.y);
        distList.push(`${pc.name} ↔ ${en.name}: ${d} pies`);
      }
    }

    const summary = `Posiciones actuales en el Mapa Táctico (casillas de 5 pies): ${tokenPosList}.${
      distList.length > 0 ? ` Distancias: ${distList.join(' | ')}.` : ''
    }`;
    onSendPrompt(summary, false);
  };

  const activeMeasureTarget = measureEnd || hoverCell;
  const activeMeasureFeet =
    measureStart && activeMeasureTarget
      ? calcDistanceFeet(
          measureStart.x,
          measureStart.y,
          activeMeasureTarget.x,
          activeMeasureTarget.y
        )
      : null;

  const movePreviewFeet =
    tool === 'move' && selectedToken && hoverCell
      ? calcDistanceFeet(
          selectedToken.x,
          selectedToken.y,
          hoverCell.x,
          hoverCell.y
        )
      : null;

  const isCellInSpellTemplate = (cx: number, cy: number): boolean => {
    if (!spellOrigin || spellTemplate === 'none') return false;
    const dist = calcDistanceFeet(spellOrigin.x, spellOrigin.y, cx, cy);
    if (spellTemplate === 'sphere-15') return dist <= 15;
    if (spellTemplate === 'sphere-20') return dist <= 20;
    if (spellTemplate === 'cone-15') {
      return (
        cx >= spellOrigin.x &&
        cx <= spellOrigin.x + 3 &&
        Math.abs(cy - spellOrigin.y) <= cx - spellOrigin.x
      );
    }
    return false;
  };

  if (!tacticalMap.enabled && !isDmUnlocked) {
    return (
      <div className="p-6 text-center space-y-2">
        <Grid3X3 className="w-8 h-8 text-[#8c6223] mx-auto" />
        <p className="text-sm font-bold text-[#3d1611]">
          Mapa Táctico en espera (Teatro de la Mente activo)
        </p>
        <p className="text-xs text-[#5c412b]">
          El Dungeon Master activará esta cuadrícula de 5 pies solo cuando un
          encuentro requiera posiciones y alcances exactos.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      {/* Barra de Herramientas Tácticas */}
      <div className="rounded-xl leather-panel p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Grid3X3 className="w-4 h-4 text-[#e0b861]" />
            <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#f3d58d]">
              Mapa Táctico ({tacticalMap.cols}×{tacticalMap.rows} • 5 pies/casilla)
            </span>
            {tacticalMap.enabled ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-500/50 text-[10px] font-bold text-emerald-300">
                ACTIVO PARA LA MESA
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-bold text-slate-300">
                OCULTO A JUGADORES
              </span>
            )}
          </div>

          {isDmUnlocked && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => postConfig({ enabled: !tacticalMap.enabled })}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  tacticalMap.enabled ? 'brass-btn' : 'brass-btn-dark'
                }`}
              >
                {tacticalMap.enabled ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Visible</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Activar Mapa</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  postConfig({ allowPlayerMove: !tacticalMap.allowPlayerMove })
                }
                title="Permitir que los jugadores muevan sus propias fichas"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-[11px] font-bold"
              >
                {tacticalMap.allowPlayerMove ? (
                  <>
                    <Unlock className="w-3 h-3 text-emerald-400" />
                    <span>PJs mueven: SÍ</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3 text-rose-400" />
                    <span>PJs mueven: NO</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => postConfig({ action: 'sync-combat' })}
                title="Cargar automáticamente los PJs con sus retratos y enemigos del Rastreador de Combate"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn text-[11px] font-extrabold"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Cargar Grupo/Combate</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddToken((p) => !p)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-[11px] font-bold"
              >
                <Plus className="w-3.5 h-3.5 text-[#e0b861]" />
                <span>Ficha</span>
              </button>

              {onSendPrompt && tacticalMap.tokens.length > 0 && (
                <button
                  type="button"
                  onClick={handleSendPositionsToAgy}
                  title="Enviar resumen de posiciones y distancias a agy (0 tokens al mover)"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg brass-btn-dark text-[11px] font-bold"
                >
                  <Send className="w-3 h-3 text-[#e0b861]" />
                  <span>Resumir a agy</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowSettings((p) => !p)}
                className="px-2 py-1 rounded-lg brass-btn-dark text-[11px] font-bold"
              >
                ⚙️
              </button>
            </div>
          )}
        </div>

        {/* Selector de Herramienta */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#8c6223]/40">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTool('move');
                setMeasureStart(null);
                setMeasureEnd(null);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                tool === 'move' ? 'brass-btn' : 'brass-btn-dark'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              <span>Mover Fichas</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTool('measure');
                setSelectedTokenId(null);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                tool === 'measure' ? 'brass-btn' : 'brass-btn-dark'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>Medir (pies)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTool('spell');
                setSelectedTokenId(null);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                tool === 'spell' ? 'brass-btn' : 'brass-btn-dark'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Área Conjuro</span>
            </button>

            {isDmUnlocked && (
              <button
                type="button"
                onClick={() => {
                  setTool('terrain');
                  setSelectedTokenId(null);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                  tool === 'terrain' ? 'brass-btn' : 'brass-btn-dark'
                }`}
              >
                <Mountain className="w-3.5 h-3.5" />
                <span>Pintar Terreno</span>
              </button>
            )}
          </div>

          {/* Indicador en vivo de medición o selección */}
          <div className="text-[11px] font-mono text-[#f0cb75]">
            {tool === 'move' && selectedToken && (
              <span>
                Ficha: <strong>{selectedToken.name}</strong>
                {movePreviewFeet !== null
                  ? ` → ${movePreviewFeet} pies (${movePreviewFeet / 5} cas.)`
                  : ' (clic en casilla destino)'}
              </span>
            )}
            {tool === 'measure' && (
              <span>
                {activeMeasureFeet !== null
                  ? `📏 Distancia: ${activeMeasureFeet} pies (${
                      activeMeasureFeet / 5
                    } casillas)`
                  : 'Clic en origen y destino para medir'}
              </span>
            )}
            {tool === 'spell' && (
              <div className="flex items-center gap-1.5">
                <select
                  value={spellTemplate}
                  onChange={(e) =>
                    setSpellTemplate(e.target.value as SpellTemplate)
                  }
                  className="bg-[#120c08] border border-[#8c6223] rounded px-1.5 py-0.5 text-[11px] text-[#f3d58d]"
                >
                  <option value="sphere-15">Esfera 15 pies</option>
                  <option value="sphere-20">Esfera 20 pies (Bola de fuego)</option>
                  <option value="cone-15">Cono 15 pies (Manos ardientes)</option>
                  <option value="none">Ocultar plantilla</option>
                </select>
                {spellOrigin && (
                  <button
                    type="button"
                    onClick={() => setSpellOrigin(null)}
                    className="text-rose-300 hover:text-white underline"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sub-barra de pinceles de terreno */}
        {isDmUnlocked && tool === 'terrain' && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(
              [
                ['wall', 'Muro'],
                ['difficult', 'Difícil'],
                ['hazard', 'Fuego/Peligro'],
                ['door', 'Puerta'],
                ['clear', 'Borrar'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTerrainBrush(k)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold border ${
                  terrainBrush === k
                    ? 'bg-[#e0b861] text-[#1d1208] border-[#fff1cf]'
                    : 'bg-[#140d09] text-[#e5c99b] border-[#8c6223]/50'
                }`}
              >
                {k === 'clear' ? (
                  <Eraser className="w-3 h-3" />
                ) : (
                  TERRAIN_STYLES[k].icon
                )}
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Formulario Añadir Ficha (DM) */}
        {isDmUnlocked && showAddToken && (
          <form
            onSubmit={handleAddToken}
            className="rounded-xl parchment-panel p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 items-end"
          >
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                Nombre
              </label>
              <input
                type="text"
                required
                value={newTokName}
                onChange={(e) => setNewTokName(e.target.value)}
                placeholder="Ej. Trasgo 1"
                className="w-full px-2 py-1 rounded bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                Tipo
              </label>
              <select
                value={newTokKind}
                onChange={(e) =>
                  setNewTokKind(e.target.value as TacticalTokenKind)
                }
                className="w-full px-2 py-1 rounded bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
              >
                <option value="enemy">Enemigo</option>
                <option value="ally">Aliado / PNJ</option>
                <option value="pc">Personaje (PJ)</option>
                <option value="object">Objeto / Carreta</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                Tamaño
              </label>
              <select
                value={newTokSize}
                onChange={(e) =>
                  setNewTokSize(Number(e.target.value) as 1 | 2 | 3)
                }
                className="w-full px-2 py-1 rounded bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
              >
                <option value={1}>1×1 (Mediano)</option>
                <option value={2}>2×2 (Grande)</option>
                <option value={3}>3×3 (Enorme)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                HP (opcional)
              </label>
              <input
                type="text"
                value={newTokHp}
                onChange={(e) => setNewTokHp(e.target.value)}
                placeholder="Ej. 15/15"
                className="w-full px-2 py-1 rounded bg-[#fff8e8] border border-[#8c6223] text-xs font-mono text-[#2b1e14]"
              />
            </div>

            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg brass-btn text-xs font-extrabold"
            >
              Añadir
            </button>
          </form>
        )}

        {/* Configuración de Tamaño y Fondo (DM) */}
        {isDmUnlocked && showSettings && (
          <div className="rounded-xl parchment-panel p-3 flex flex-wrap items-end justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                  Tamaño de Grilla
                </label>
                <select
                  value={`${tacticalMap.cols}x${tacticalMap.rows}`}
                  onChange={(e) => {
                    const [c, r] = e.target.value.split('x').map(Number);
                    postConfig({ cols: c, rows: r });
                  }}
                  className="px-2 py-1 rounded bg-[#fff8e8] border border-[#8c6223] text-xs font-bold text-[#2b1e14]"
                >
                  <option value="10x8">10×8 (50×40 pies)</option>
                  <option value="14x10">14×10 (70×50 pies)</option>
                  <option value="18x12">18×12 (90×60 pies)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-[#3d1611] mb-0.5">
                  Imagen de Fondo (URL opcional)
                </label>
                <input
                  type="text"
                  value={bgUrlInput}
                  onChange={(e) => setBgUrlInput(e.target.value)}
                  placeholder="https://... o vacío para pergamino"
                  className="w-56 px-2 py-1 rounded bg-[#fff8e8] border border-[#8c6223] text-xs text-[#2b1e14]"
                />
              </div>

              <button
                type="button"
                onClick={() => postConfig({ backgroundImageUrl: bgUrlInput })}
                className="px-2.5 py-1 rounded brass-btn text-xs font-bold"
              >
                Aplicar Fondo
              </button>
            </div>

            <button
              type="button"
              onClick={() => postConfig({ action: 'reset' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-900 text-white text-xs font-bold"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpiar Tablero</span>
            </button>
          </div>
        )}
      </div>

      {/* Tablero de Cuadrícula Táctica */}
      <div className="overflow-x-auto rounded-xl border-2 border-[#8c6223] bg-[#1a110b] p-2 shadow-inner">
        <div
          className="relative mx-auto select-none rounded-lg overflow-hidden border border-[#c89b3c]/70"
          style={{
            width: `${tacticalMap.cols * 44}px`,
            height: `${tacticalMap.rows * 44}px`,
            backgroundImage: tacticalMap.backgroundImageUrl
              ? `url(${tacticalMap.backgroundImageUrl})`
              : 'radial-gradient(circle at center, #f4e4c1 0%, #dfc48e 100%)',
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        >
          {/* Celdas de la Cuadrícula */}
          <div
            className="grid w-full h-full"
            style={{
              gridTemplateColumns: `repeat(${tacticalMap.cols}, 44px)`,
              gridTemplateRows: `repeat(${tacticalMap.rows}, 44px)`,
            }}
          >
            {Array.from({ length: tacticalMap.rows }).map((_, y) =>
              Array.from({ length: tacticalMap.cols }).map((__, x) => {
                const key = `${x},${y}`;
                const terrainType = tacticalMap.terrain[key];
                const terrainMeta = terrainType
                  ? TERRAIN_STYLES[terrainType]
                  : null;
                const inSpell = isCellInSpellTemplate(x, y);
                const isHovered =
                  hoverCell?.x === x && hoverCell?.y === y;

                return (
                  <div
                    key={key}
                    onMouseEnter={() => setHoverCell({ x, y })}
                    onMouseLeave={() => setHoverCell(null)}
                    onDragOver={(e) => {
                      if (draggedTokenId) e.preventDefault();
                    }}
                    onDrop={async (e) => {
                      e.preventDefault();
                      if (draggedTokenId) {
                        await moveTokenTo(draggedTokenId, x, y);
                        setDraggedTokenId(null);
                      }
                    }}
                    onClick={() => handleCellClick(x, y)}
                    title={`${colLabel(x)}${y + 1}${
                      terrainMeta ? ` (${terrainMeta.label})` : ''
                    }`}
                    className={`relative border border-[#8c6223]/30 flex items-center justify-center cursor-pointer transition-colors ${
                      terrainMeta ? terrainMeta.cellCls : ''
                    } ${
                      inSpell
                        ? 'bg-amber-500/35 ring-1 ring-inset ring-amber-400'
                        : ''
                    } ${isHovered ? 'bg-[#e0b861]/25' : ''}`}
                  >
                    {/* Coordenada sutil en primera fila y columna */}
                    {(x === 0 || y === 0) && !terrainMeta && (
                      <span className="absolute top-0.5 left-0.5 text-[8px] font-mono text-[#5c412b]/55 pointer-events-none">
                        {y === 0 ? colLabel(x) : y + 1}
                      </span>
                    )}
                    {terrainMeta && (
                      <span className="pointer-events-none">
                        {terrainMeta.icon}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Línea SVG de Medición de Distancia */}
          {measureStart && activeMeasureTarget && (
            <svg
              className="absolute inset-0 pointer-events-none z-10"
              width={tacticalMap.cols * 44}
              height={tacticalMap.rows * 44}
            >
              <line
                x1={measureStart.x * 44 + 22}
                y1={measureStart.y * 44 + 22}
                x2={activeMeasureTarget.x * 44 + 22}
                y2={activeMeasureTarget.y * 44 + 22}
                stroke="#7a1e1e"
                strokeWidth="3"
                strokeDasharray="6 4"
              />
              <circle
                cx={measureStart.x * 44 + 22}
                cy={measureStart.y * 44 + 22}
                r="5"
                fill="#7a1e1e"
              />
              <circle
                cx={activeMeasureTarget.x * 44 + 22}
                cy={activeMeasureTarget.y * 44 + 22}
                r="5"
                fill="#e0b861"
                stroke="#7a1e1e"
                strokeWidth="2"
              />
            </svg>
          )}

          {/* Fichas (Tokens) */}
          {tacticalMap.tokens.map((tok) => {
            const pxSize = tok.size * 44;
            const movable = canMoveToken(tok);
            const isSelected = selectedTokenId === tok.id;
            const liveChar = tok.characterId
              ? characters.find((c) => c.id === tok.characterId)
              : undefined;
            const hpDisplay = liveChar
              ? `${liveChar.hpCurrent}/${liveChar.hpMax}`
              : tok.hpLabel;

            const ringCls =
              tok.kind === 'pc'
                ? 'border-[#e0b861] bg-[#22160f]'
                : tok.kind === 'enemy'
                ? 'border-rose-400 bg-[#7a1e1e]'
                : tok.kind === 'ally'
                ? 'border-emerald-400 bg-[#1d6b45]'
                : 'border-stone-400 bg-[#4a3525]';

            return (
              <div
                key={tok.id}
                draggable={movable && tool === 'move'}
                onDragStart={() => {
                  if (movable) {
                    setDraggedTokenId(tok.id);
                    setSelectedTokenId(tok.id);
                  }
                }}
                onDragEnd={() => setDraggedTokenId(null)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (tool === 'spell') {
                    setSpellOrigin({ x: tok.x, y: tok.y });
                    return;
                  }
                  if (tool === 'measure') {
                    if (!measureStart || (measureStart && measureEnd)) {
                      setMeasureStart({ x: tok.x, y: tok.y });
                      setMeasureEnd(null);
                    } else {
                      setMeasureEnd({ x: tok.x, y: tok.y });
                    }
                    return;
                  }
                  if (tool === 'move' && movable) {
                    setSelectedTokenId((prev) =>
                      prev === tok.id ? null : tok.id
                    );
                  }
                }}
                style={{
                  left: `${tok.x * 44 + 2}px`,
                  top: `${tok.y * 44 + 2}px`,
                  width: `${pxSize - 4}px`,
                  height: `${pxSize - 4}px`,
                }}
                title={`${tok.name}${hpDisplay ? ` (HP: ${hpDisplay})` : ''} — ${
                  movable ? 'Arrastra o haz clic para mover' : 'Ficha del tablero'
                }`}
                className={`absolute z-20 rounded-full border-2 shadow-[0_3px_10px_rgba(0,0,0,0.6)] flex items-center justify-center transition-all duration-150 ${ringCls} ${
                  movable && tool === 'move'
                    ? 'cursor-grab active:cursor-grabbing hover:scale-105'
                    : 'cursor-pointer'
                } ${
                  isSelected
                    ? 'ring-4 ring-[#fff1cf] scale-105'
                    : ''
                }`}
              >
                {tok.portraitUrl ? (
                  <img
                    src={tok.portraitUrl}
                    alt={tok.name}
                    className="w-full h-full rounded-full object-cover pointer-events-none"
                  />
                ) : (
                  <span className="font-display text-xs font-extrabold text-[#fff1cf] pointer-events-none">
                    {tok.name.slice(0, 2).toUpperCase()}
                  </span>
                )}

                {/* Etiqueta de Nombre + HP debajo de la ficha */}
                <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded bg-[#140d09]/95 border border-[#8c6223]/80 text-[9px] font-bold text-[#fff1cf] whitespace-nowrap pointer-events-none shadow">
                  {tok.name.split(' ')[0]}
                  {hpDisplay ? ` (${hpDisplay})` : ''}
                </div>

                {/* Botón eliminar ficha (solo DM al seleccionar) */}
                {isDmUnlocked && isSelected && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteToken(tok.id);
                    }}
                    title="Quitar ficha del tablero"
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-700 hover:bg-rose-600 text-white flex items-center justify-center shadow"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Leyenda rápida de uso */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4a3525] px-1">
        <span className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-[#7a1e1e]" />
          <span>
            Arrastra una ficha o tócala y luego haz clic en la casilla destino
            (ideal para móvil/tablet).
          </span>
        </span>
        {tacticalMap.tokens.length === 0 && isDmUnlocked && (
          <span className="flex items-center gap-1 font-bold text-[#7a1e1e]">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Usa «Cargar Grupo/Combate» para colocar los retratos.</span>
          </span>
        )}
      </div>
    </div>
  );
};
