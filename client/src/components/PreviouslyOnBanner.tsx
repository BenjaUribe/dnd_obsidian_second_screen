import React, { useState } from 'react';
import {
  Rewind,
  Sparkles,
  Save,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from 'lucide-react';
import { VaultEntity } from '../types';
import { WikiText } from './WikiText';

export interface CampaignRecapData {
  title: string;
  sessionTitle: string;
  lines: string[];
  summaryMarkdown: string;
  updatedAt: string;
  savedFilePath?: string;
}

interface PreviouslyOnBannerProps {
  recap: CampaignRecapData | null;
  entities: Record<string, VaultEntity>;
  onSelectEntity: (entityName: string) => void;
  isDmUnlocked: boolean;
  dmPin: string;
  onSendPrompt?: (prompt: string, newSession?: boolean) => Promise<void> | void;
  onRecapUpdated?: (next: CampaignRecapData) => void;
}

export const PreviouslyOnBanner: React.FC<PreviouslyOnBannerProps> = ({
  recap,
  entities,
  onSelectEntity,
  isDmUnlocked,
  dmPin,
  onSendPrompt,
  onRecapUpdated,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  if (!recap && !isDmUnlocked) return null;

  const handleSaveRecapToFile = async () => {
    if (!isDmUnlocked || saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/dm/recap/save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-dm-pin': dmPin,
        },
        body: JSON.stringify({
          title: recap?.title,
          sessionTitle: recap?.sessionTitle,
          lines: recap?.lines,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.recap) {
        onRecapUpdated?.(data.recap);
        setSavedNotice('Guardado en Resumen_Ultima_Sesion.md');
        setTimeout(() => setSavedNotice(null), 3500);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-3.5 mt-3 rounded-xl parchment-card border-2 border-[#c89b3c] overflow-hidden shadow-md">
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#3d1611] via-[#5c1916] to-[#28150d] text-[#fff1cf] flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="flex items-center gap-2 text-left"
        >
          <Rewind className="w-4 h-4 text-[#f0cb75] shrink-0" />
          <div>
            <span className="font-display text-xs font-extrabold uppercase tracking-wider text-[#f3d58d]">
              {recap?.title || 'Previamente en la Campaña…'}
            </span>
            {recap?.sessionTitle && (
              <span className="ml-2 text-[10px] font-mono text-[#e2cba0]">
                ({recap.sessionTitle})
              </span>
            )}
          </div>
          {isExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#f0cb75]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#f0cb75]" />
          )}
        </button>

        {isDmUnlocked && (
          <div className="flex flex-wrap items-center gap-1.5">
            {onSendPrompt && (
              <button
                type="button"
                onClick={() =>
                  onSendPrompt(
                    'Genera un resumen de apertura «Previamente en…» de 5 a 6 líneas a partir de la bitácora anterior para quienes retoman la sesión hoy, e incluye al final el bloque [[RECAP: línea 1 | línea 2 | línea 3 | línea 4 | línea 5]].',
                    false
                  )
                }
                title="Pedir a agy que genere un recap de 5-6 líneas desde la sesión anterior"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg brass-btn-dark text-[10px] font-bold"
              >
                <Sparkles className="w-3 h-3 text-[#f0cb75]" />
                <span>Generar con IA</span>
              </button>
            )}

            <button
              type="button"
              disabled={saving}
              onClick={handleSaveRecapToFile}
              title="Guardar este resumen en Campañas/[campaña]/Resumen_Ultima_Sesion.md"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg brass-btn text-[10px] font-extrabold"
            >
              <Save className="w-3 h-3" />
              <span>{saving ? 'Guardando...' : 'Guardar en Bóveda'}</span>
            </button>
          </div>
        )}
      </div>

      {isExpanded && (
        <div className="p-3.5 space-y-2">
          {recap && recap.lines.length > 0 ? (
            <ul className="space-y-1.5 text-xs text-[#2b1e14] leading-relaxed">
              {recap.lines.map((line, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-bold text-[#7a1e1e] select-none">•</span>
                  <div className="flex-1">
                    <WikiText
                      text={line}
                      entities={entities}
                      onSelectEntity={onSelectEntity}
                    />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#5c412b]">
              Aún no hay un resumen «Previamente en…» cargado. Haz clic en{' '}
              <strong>Generar con IA</strong> o completa{' '}
              <code className="text-[#7a1e1e]">## ⏪ En el Episodio Anterior...</code>.
            </p>
          )}

          {savedNotice && (
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1d6b45] pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
