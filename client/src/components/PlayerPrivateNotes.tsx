import React, { useEffect, useState } from 'react';
import {
  NotebookPen,
  EyeOff,
  Copy,
  Trash2,
  Check,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { CharacterSheet } from '../types';

interface PlayerPrivateNotesProps {
  activeCampaign: string;
  characters: CharacterSheet[];
  myCharId?: string;
}

type NoteTab = 'suspects' | 'npcs' | 'plans' | 'free';

const NOTE_TABS: { id: NoteTab; label: string; placeholder: string }[] = [
  {
    id: 'suspects',
    label: '🕵️ Sospechas',
    placeholder:
      'Anota teorías, misterios sin resolver o pistas que no quieras olvidar...',
  },
  {
    id: 'npcs',
    label: '🎭 PNJs / Nombres',
    placeholder:
      'Nombres de contactos, aliados dudosos, deudas o promesas con PNJs...',
  },
  {
    id: 'plans',
    label: '🗺️ Planes',
    placeholder:
      'Estrategias para el próximo encuentro, compras pendientes o rutas...',
  },
  {
    id: 'free',
    label: '📜 Libre',
    placeholder: 'Cuaderno privado de campaña (solo se guarda en tu navegador)...',
  },
];

export const PlayerPrivateNotes: React.FC<PlayerPrivateNotesProps> = ({
  activeCampaign,
  characters,
  myCharId = '',
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [selectedOwner, setSelectedOwner] = useState<string>(
    myCharId || characters[0]?.id || 'player'
  );
  const [activeTab, setActiveTab] = useState<NoteTab>('suspects');
  const [notesByTab, setNotesByTab] = useState<Record<NoteTab, string>>({
    suspects: '',
    npcs: '',
    plans: '',
    free: '',
  });
  const [copied, setCopied] = useState(false);
  const [lastSaved, setLastSaved] = useState<string>('');

  useEffect(() => {
    if (myCharId) {
      setSelectedOwner(myCharId);
    }
  }, [myCharId]);

  const storageKey = `dnd_hud_private_notes_${activeCampaign || 'default'}_${selectedOwner}`;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<NoteTab, string>>;
        setNotesByTab({
          suspects: parsed.suspects || '',
          npcs: parsed.npcs || '',
          plans: parsed.plans || '',
          free: parsed.free || '',
        });
      } else {
        setNotesByTab({ suspects: '', npcs: '', plans: '', free: '' });
      }
    } catch {
      setNotesByTab({ suspects: '', npcs: '', plans: '', free: '' });
    }
  }, [storageKey]);

  const handleTextChange = (val: string) => {
    const next = { ...notesByTab, [activeTab]: val };
    setNotesByTab(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setLastSaved(
        new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    } catch {
      // Ignorar
    }
  };

  const handleCopyCurrent = async () => {
    const text = notesByTab[activeTab];
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignorar
    }
  };

  const handleClearCurrent = () => {
    handleTextChange('');
  };

  const currentTabMeta =
    NOTE_TABS.find((t) => t.id === activeTab) || NOTE_TABS[0];

  return (
    <section className="rounded-xl leather-panel overflow-hidden">
      <button
        type="button"
        onClick={() => setCollapsed((prev) => !prev)}
        className="w-full p-3.5 bg-black/35 border-b border-[#8c6223]/45 flex items-center justify-between text-left hover:bg-black/50 transition-colors"
      >
        <div className="flex items-center gap-2">
          <NotebookPen className="w-4 h-4 text-[#e0b861]" />
          <h2 className="font-display text-sm uppercase tracking-wider font-bold text-[#f3d99d]">
            Bloc de Notas Privado
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#140d09] border border-[#8c6223]/50 text-[10px] font-mono text-[#c8a870]"
            title="Solo se guarda en este navegador (no visible para otros jugadores ni en la bitácora oficial)"
          >
            <EyeOff className="w-2.5 h-2.5 text-[#e0b861]" />
            <span>Local</span>
          </span>
          {collapsed ? (
            <ChevronRight className="w-4 h-4 text-[#c8a870]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#c8a870]" />
          )}
        </div>
      </button>

      {!collapsed && (
        <div className="p-3.5 space-y-2.5">
          {/* Selector de cuaderno por personaje */}
          <div className="flex items-center justify-between gap-2">
            <label className="text-[11px] font-mono text-[#c8a870]">
              Cuaderno de:
            </label>
            <select
              value={selectedOwner}
              onChange={(e) => setSelectedOwner(e.target.value)}
              className="bg-[#120c08] border border-[#8c6223] rounded-lg px-2 py-1 text-xs font-bold text-[#f3d58d]"
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name.replace(/_/g, ' ')}
                </option>
              ))}
              <option value="dm-notes">Notas Personales / DM</option>
            </select>
          </div>

          {/* Pestañas de Categoría de Notas */}
          <div className="grid grid-cols-2 gap-1">
            {NOTE_TABS.map((tab) => {
              const hasContent = Boolean(notesByTab[tab.id]?.trim());
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border transition-all flex items-center justify-between ${
                    activeTab === tab.id
                      ? 'brass-btn'
                      : 'brass-btn-dark'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  {hasContent && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Área de Escritura en Pergamino */}
          <div className="rounded-xl parchment-panel p-2.5 space-y-2">
            <textarea
              rows={5}
              value={notesByTab[activeTab]}
              onChange={(e) => handleTextChange(e.target.value)}
              placeholder={currentTabMeta.placeholder}
              className="w-full bg-[#fffaf0] border border-[#b89154] rounded-lg p-2.5 text-xs text-[#2b1e14] placeholder-[#8c6d46] focus:outline-none focus:border-[#7a1e1e] resize-y leading-relaxed"
            />

            <div className="flex items-center justify-between text-[10px] font-mono text-[#5c412b]">
              <span>
                {lastSaved
                  ? `Autoguardado a las ${lastSaved}`
                  : 'Guardado privado en tu navegador'}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyCurrent}
                  title="Copiar nota al portapapeles"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded parchment-card font-bold text-[#3d1611] hover:border-[#7a1e1e]"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-[#1d6b45]" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
                {notesByTab[activeTab]?.trim() && (
                  <button
                    type="button"
                    onClick={handleClearCurrent}
                    title="Limpiar esta pestaña"
                    className="p-1 rounded parchment-card text-[#7a1e1e] hover:bg-rose-100"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
