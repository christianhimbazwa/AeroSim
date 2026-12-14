import React, { useRef, useState } from 'react';

interface StickPadProps {
  label: string;
  subLabel: string;
  onChange: (x: number, y: number) => void;
}

const SingleStickPad: React.FC<StickPadProps> = ({ label, subLabel, onChange }) => {
  const padRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const radius = 44;

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) {
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx / radius, -dy / radius);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div className="flex flex-col items-center gap-1.5 select-none">
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.preventDefault();
          activePointerId.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePointerId.current !== e.pointerId) return;
          updateFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePointerId.current === e.pointerId) resetStick();
        }}
        onPointerCancel={resetStick}
        className="relative h-28 w-28 rounded-full border border-white/20 bg-slate-950/65 touch-none flex items-center justify-center"
      >
        <div className="absolute inset-x-4 h-px bg-white/10 pointer-events-none" />
        <div className="absolute inset-y-4 w-px bg-white/10 pointer-events-none" />
        <div
          style={{
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
          className="h-11 w-11 rounded-full bg-sky-400/85 border border-white/60 shadow-lg pointer-events-none"
        />
      </div>
      <span className="text-[11px] font-medium text-slate-200">{label}</span>
      <span className="text-[10px] text-slate-400">{subLabel}</span>
    </div>
  );
};

interface VirtualJoysticksProps {
  onLeftChange: (x: number, y: number) => void;
  onRightChange: (x: number, y: number) => void;
}

/**
 * Doubles joysticks virtuels tactiles multi-touch (Mode 2 : Gaz/Lacet à gauche, Tangage/Roulis à droite).
 */
export const VirtualJoysticks: React.FC<VirtualJoysticksProps> = ({
  onLeftChange,
  onRightChange,
}) => {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-20 flex items-end justify-between px-4 sm:px-8">
      <div className="pointer-events-auto">
        <SingleStickPad
          label="Gaz / Lacet"
          subLabel="Monter · Pivoter"
          onChange={onLeftChange}
        />
      </div>
      <div className="pointer-events-auto">
        <SingleStickPad
          label="Tangage / Roulis"
          subLabel="Avancer · Incliner"
          onChange={onRightChange}
        />
      </div>
    </div>
  );
};
