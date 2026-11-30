import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, BookOpen, X } from 'lucide-react';

export const STANDARD_CONDITIONS_ES: Record<string, string> = {
  agarrado:
    'Tu velocidad se reduce a 0 y no puedes beneficiarte de bonificadores a la velocidad. Termina si el agarrador queda incapacitado o te alejan de su alcance.',
  apresado:
    'Velocidad 0. Tus tiradas de ataque tienen desventaja y los ataques contra ti tienen ventaja. Desventaja en salvaciones de Destreza.',
  asustado:
    'Desventaja en pruebas de característica y tiradas de ataque mientras la fuente del miedo esté en tu línea de visión. No puedes acercarte voluntariamente a ella.',
  aturdido:
    'Incapacitado (no puedes realizar acciones ni reacciones), no puedes moverte y hablas de forma entrecortada. Fallas automáticamente salvaciones de FUE y DES; ataques contra ti tienen ventaja.',
  cegado:
    'Fallas automáticamente cualquier prueba que requiera vista. Tus ataques tienen desventaja y los ataques contra ti tienen ventaja.',
  concentracion:
    'Requiere mantener la concentración en un conjuro. Si recibes daño, debes superar una salvación de CON (CD = 10 o la mitad del daño, lo que sea mayor) o perder el conjuro.',
  concentración:
    'Requiere mantener la concentración en un conjuro. Si recibes daño, debes superar una salvación de CON (CD = 10 o la mitad del daño, lo que sea mayor) o perder el conjuro.',
  derribado:
    'Solo puedes arrastrarte salvo que te levantes gastando la mitad de tu velocidad. Desventaja en tus ataques; ataques cuerpo a cuerpo a 5 pies contra ti tienen ventaja (a distancia, desventaja).',
  ensordecido:
    'No puedes oír y fallas automáticamente cualquier prueba de característica que requiera el oído.',
  envenenado:
    'Tienes desventaja en todas las tiradas de ataque y pruebas de característica.',
  hechizado:
    'No puedes atacar al encantador ni dirigirle habilidades/conjuros dañinos. El encantador tiene ventaja en pruebas sociales contigo.',
  incapacitado:
    'No puedes realizar acciones ni reacciones.',
  inconsciente:
    'Incapacitado, no puedes moverte ni hablar, y no eres consciente de tu entorno. Sueltas lo que sostengas y caes derribado. Fallas salvaciones de FUE y DES; ataques contra ti tienen ventaja y los golpes a 5 pies son críticos automáticos.',
  invisible:
    'Eres imposible de ver sin magia o sentidos especiales. Tus ataques tienen ventaja y los ataques contra ti tienen desventaja.',
  paralizado:
    'Incapacitado, no puedes moverte ni hablar. Fallas salvaciones de FUE y DES; ataques contra ti tienen ventaja y cualquier golpe a 5 pies es crítico automático.',
  petrificado:
    'Transformado en piedra junto con objetos no mágicos. Incapacitado, peso x10, resistencia a todo daño e inmunidad a veneno/enfermedad.',
};

interface ConditionBadgeProps {
  condition: string;
  conditionsMap?: Record<string, string>;
  onRemove?: () => void;
  variant?: 'parchment' | 'dark';
}

export const ConditionBadge: React.FC<ConditionBadgeProps> = ({
  condition,
  conditionsMap = {},
  onRemove,
  variant = 'parchment',
}) => {
  const [pos, setPos] = useState<{
    left: number;
    top: number;
    placeBelow: boolean;
  } | null>(null);
  const ref = useRef<HTMLSpanElement | null>(null);

  const key = condition.trim().toLowerCase();
  const description =
    conditionsMap[key] ||
    STANDARD_CONDITIONS_ES[key] ||
    'Estado activo durante la sesión. Haz clic en Reglas 5e para consultar detalles adicionales.';

  const updatePos = () => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const width = 280;
    const rawCenter = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      12 + width / 2,
      Math.min(window.innerWidth - 12 - width / 2, rawCenter)
    );
    const placeBelow = rect.top < 160;
    setPos({
      left: clampedLeft,
      top: placeBelow ? rect.bottom + 8 : rect.top - 8,
      placeBelow,
    });
  };

  return (
    <>
      <span
        ref={ref}
        onMouseEnter={updatePos}
        onMouseLeave={() => setPos(null)}
        onClick={(e) => {
          e.stopPropagation();
          if (pos) setPos(null);
          else updatePos();
        }}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold border cursor-help transition-all ${
          variant === 'dark'
            ? 'bg-[#4f1919] border-[#c89b3c]/50 text-[#fecaca]'
            : 'bg-[#8b1e1e] border-[#5c1916] text-[#fff1cf]'
        }`}
      >
        <AlertTriangle className="w-3 h-3 text-[#f0cb75] shrink-0" />
        <span>{condition}</span>
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPos(null);
              onRemove();
            }}
            title={`Quitar estado ${condition}`}
            className="ml-0.5 hover:text-amber-300"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </span>

      {pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              left: `${pos.left}px`,
              top: `${pos.top}px`,
              transform: pos.placeBelow
                ? 'translate(-50%, 0)'
                : 'translate(-50%, -100%)',
            }}
            className="pointer-events-none z-[120] w-[280px] p-3 rounded-xl leather-panel shadow-2xl text-left"
          >
            <div className="flex items-center gap-1.5 mb-1 border-b border-[#8c6223]/40 pb-1">
              <BookOpen className="w-3.5 h-3.5 text-[#e0b861] shrink-0" />
              <span className="font-display text-xs font-bold uppercase text-[#f3d58d]">
                Estado: {condition}
              </span>
            </div>
            <p className="text-[11px] text-[#e8d4b0] leading-relaxed">{description}</p>
          </div>,
          document.body
        )}
    </>
  );
};
