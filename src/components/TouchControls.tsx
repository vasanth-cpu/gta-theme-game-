import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Crosshair, DoorOpen, Lightbulb, RotateCw, Zap } from 'lucide-react';
import type { HudSnapshot, TouchControlsMode, TouchInputState } from '../game/types';

interface TouchControlsProps {
  hud: HudSnapshot;
  mode: TouchControlsMode;
  onTouchInput: (patch: Partial<TouchInputState>) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onAction: () => void;
  onReload: () => void;
  onToggleLights: () => void;
}

export function TouchControls({
  hud,
  mode,
  onTouchInput,
  onTouchLook,
  onAction,
  onReload,
  onToggleLights,
}: TouchControlsProps) {
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Virtual joystick state
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [sprintToggle, setSprintToggle] = useState(false);

  // Camera look drag state
  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const check = () => {
      const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
      const touchPoints = (navigator.maxTouchPoints ?? 0) > 0;
      setIsTouchDevice(coarse || touchPoints);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const enabled = hud.phase === 'playing' && (mode === 'on' || (mode === 'auto' && isTouchDevice));

  useEffect(() => {
    if (!enabled) {
      stickPointerId.current = null;
      lookPointerId.current = null;
      setKnobOffset({ x: 0, y: 0 });
      setSprintToggle(false);
      onTouchInput({
        moveX: 0,
        moveY: 0,
        sprint: false,
        jump: false,
        shoot: false,
        heliAscend: false,
        heliDescend: false,
        heliBoost: false,
      });
    }
  }, [enabled, onTouchInput]);

  if (!enabled) return null;

  const maxRadius = 42;

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    onTouchInput({
      moveX: Number((dx / maxRadius).toFixed(3)),
      moveY: Number((-dy / maxRadius).toFixed(3)),
    });
  };

  const resetStick = () => {
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onTouchInput({ moveX: 0, moveY: 0 });
  };

  const holdBtn = (patchOn: Partial<TouchInputState>, patchOff: Partial<TouchInputState>) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      onTouchInput(patchOn);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      onTouchInput(patchOff);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.stopPropagation();
      onTouchInput(patchOff);
    },
  });

  return (
    <div className="pointer-events-none absolute inset-0 z-20 touch-none select-none">
      {/* Right-half transparent touch-drag camera look surface */}
      <div
        className="pointer-events-auto absolute bottom-24 left-[34%] right-0 top-20 touch-none"
        onPointerDown={(e) => {
          if (lookPointerId.current !== null) return;
          lookPointerId.current = e.pointerId;
          lookLast.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (lookPointerId.current !== e.pointerId) return;
          const dx = e.clientX - lookLast.current.x;
          const dy = e.clientY - lookLast.current.y;
          lookLast.current = { x: e.clientX, y: e.clientY };
          onTouchLook(dx, dy);
        }}
        onPointerUp={(e) => {
          if (lookPointerId.current === e.pointerId) {
            lookPointerId.current = null;
          }
        }}
        onPointerCancel={(e) => {
          if (lookPointerId.current === e.pointerId) {
            lookPointerId.current = null;
          }
        }}
      />

      {/* Left Virtual Analog Thumbstick */}
      <div className="pointer-events-auto absolute bottom-5 left-5 flex flex-col items-start gap-2.5">
        {!hud.inVehicle && (
          <button
            type="button"
            onClick={() => {
              const next = !sprintToggle;
              setSprintToggle(next);
              onTouchInput({ sprint: next });
            }}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold tracking-wide transition ${
              sprintToggle
                ? 'border-[#e5a345] bg-[#e5a345] text-[#111317]'
                : 'border-white/15 bg-[#0d1016]/85 text-white/80'
            }`}
          >
            {sprintToggle ? 'SPRINT ON' : 'SPRINT'}
          </button>
        )}

        <div
          ref={stickRef}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (stickPointerId.current !== null) return;
            stickPointerId.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (stickPointerId.current !== e.pointerId) return;
            updateStickFromClient(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (stickPointerId.current === e.pointerId) resetStick();
          }}
          onPointerCancel={(e) => {
            if (stickPointerId.current === e.pointerId) resetStick();
          }}
          className="relative flex h-28 w-28 items-center justify-center rounded-full border border-white/20 bg-[#0d1016]/75 shadow-xl"
        >
          <div className="h-14 w-14 rounded-full border border-white/10" />
          <div
            className="absolute h-11 w-11 rounded-full border border-[#e5a345]/75 bg-[#e5a345]/30 shadow-md"
            style={{
              transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Right Contextual Touch Action Cluster */}
      <div className="pointer-events-auto absolute bottom-5 right-5 flex flex-col items-end gap-2.5">
        {hud.isHelicopter ? (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleLights}
                className={`flex h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  hud.headlightsOn
                    ? 'border-[#e5a345] bg-[#e5a345]/25 text-[#f8d78e]'
                    : 'border-white/15 bg-[#0d1016]/85 text-white/80'
                }`}
              >
                <Lightbulb className="h-4 w-4" />
                Lights
              </button>
              <button
                type="button"
                onClick={onAction}
                className={`flex h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                  hud.heliLandedSafe
                    ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-200'
                    : 'border-amber-400/40 bg-[#0d1016]/85 text-amber-200/80'
                }`}
              >
                <DoorOpen className="h-4 w-4" />
                {hud.heliLandedSafe ? 'Exit' : 'Land First'}
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                {...holdBtn({ heliBoost: true }, { heliBoost: false })}
                className="flex h-14 w-16 flex-col items-center justify-center rounded-xl border border-amber-400/40 bg-[#0d1016]/85 text-[10px] font-semibold text-[#e5a345] active:bg-[#e5a345] active:text-[#111317]"
              >
                <Zap className="h-4 w-4" />
                BOOST
              </button>
              <button
                type="button"
                {...holdBtn({ heliDescend: true }, { heliDescend: false })}
                className="flex h-14 w-16 flex-col items-center justify-center rounded-xl border border-white/20 bg-[#0d1016]/85 text-[10px] font-semibold text-white active:bg-white/25"
              >
                <ArrowDown className="h-5 w-5" />
                DOWN
              </button>
              <button
                type="button"
                {...holdBtn({ heliAscend: true }, { heliAscend: false })}
                className="flex h-16 w-16 flex-col items-center justify-center rounded-xl border border-emerald-400/60 bg-emerald-500/25 text-[11px] font-bold text-emerald-200 active:bg-emerald-500 active:text-[#0d1016]"
              >
                <ArrowUp className="h-5 w-5" />
                UP
              </button>
            </div>
          </>
        ) : hud.inVehicle ? (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleLights}
              className={`flex h-12 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                hud.headlightsOn
                  ? 'border-[#e5a345] bg-[#e5a345]/25 text-[#f8d78e]'
                  : 'border-white/15 bg-[#0d1016]/85 text-white/80'
              }`}
            >
              <Lightbulb className="h-4 w-4" />
              Lights
            </button>
            <button
              type="button"
              {...holdBtn({ jump: true }, { jump: false })}
              className="flex h-14 w-20 items-center justify-center rounded-xl border border-white/20 bg-[#0d1016]/85 text-xs font-semibold text-white active:bg-white/25"
            >
              BRAKE
            </button>
            <button
              type="button"
              onClick={onAction}
              className="flex h-14 items-center gap-1.5 rounded-xl border border-[#e5a345]/60 bg-[#e5a345]/20 px-4 text-xs font-bold text-[#f8d78e] active:bg-[#e5a345] active:text-[#111317]"
            >
              <DoorOpen className="h-4 w-4" />
              EXIT
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {hud.interactPrompt && (
                <button
                  type="button"
                  onClick={onAction}
                  className="flex h-11 items-center gap-1.5 rounded-xl border border-[#e5a345] bg-[#e5a345] px-3.5 text-xs font-bold text-[#111317] shadow-lg"
                >
                  <DoorOpen className="h-4 w-4" />
                  ENTER / USE
                </button>
              )}
              <button
                type="button"
                onClick={onReload}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#0d1016]/85 text-white/85 active:bg-white/20"
                title="Reload"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                {...holdBtn({ jump: true }, { jump: false })}
                className="flex h-14 w-16 items-center justify-center rounded-xl border border-white/20 bg-[#0d1016]/85 text-xs font-semibold text-white active:bg-white/25"
              >
                JUMP
              </button>
              <button
                type="button"
                {...holdBtn({ shoot: true }, { shoot: false })}
                className="flex h-16 w-16 flex-col items-center justify-center rounded-full border border-[#e5a345]/70 bg-[#e5a345]/25 text-[10px] font-bold text-[#f8d78e] active:bg-[#e5a345] active:text-[#111317]"
              >
                <Crosshair className="h-5 w-5" />
                FIRE
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
