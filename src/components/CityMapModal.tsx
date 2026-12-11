import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, MapPin, Navigation, X } from 'lucide-react';
import {
  BOUTIQUE_LOCATION,
  GARAGE_LOCATIONS,
  GAS_STATION_LOCATION,
  HELIPAD_ZONES,
  MAP_LANDMARKS,
  MISSIONS,
} from '../game/constants';
import { computeGpsRoute } from '../game/navigation';
import type { HudSnapshot, MissionObjective } from '../game/types';
import { CITY_ROADS } from '../game/world';

interface CityMapModalProps {
  hud: HudSnapshot;
  onStartMission: (missionId: string) => void;
  onAbandonMission: () => void;
  onClose: () => void;
}

const WORLD_MIN_X = -145;
const WORLD_MAX_X = 185;
const WORLD_MIN_Z = -168;
const WORLD_MAX_Z = 340;

const STREET_MAP_LABELS: { name: string; x: number; z: number; vertical?: boolean }[] = [
  { name: 'Oceanfront Blvd', x: -64, z: -18, vertical: true },
  { name: 'Downtown Ave', x: -12, z: -26, vertical: true },
  { name: 'Sunset Strip', x: 34, z: -18, vertical: true },
  { name: 'Hillside Ave', x: 84, z: -18, vertical: true },
  { name: 'Harbor Bridge Way', x: 12, z: -120 },
  { name: 'Central Ave', x: 10, z: 0 },
  { name: 'Parkside St', x: 12, z: 68 },
  { name: 'Dockyard Rd', x: 12, z: 200 },
  { name: 'Runway 09 / 27', x: 18, z: 294 },
];

function missionTypeLabel(t: MissionObjective['type']): string {
  if (t === 'taxi') return 'Easy Taxi Job';
  if (t === 'delivery') return 'Delivery Job';
  if (t === 'race') return 'Street Race';
  if (t === 'heist') return 'Heist Job';
  if (t === 'ambush') return 'Combat Job';
  return 'Finale Heist';
}

export function CityMapModal({
  hud,
  onStartMission,
  onAbandonMission,
  onClose,
}: CityMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeMission = useMemo(
    () => MISSIONS.find((m) => m.id === hud.activeMissionId) ?? null,
    [hud.activeMissionId]
  );

  const [previewMissionId, setPreviewMissionId] = useState<string>(
    hud.activeMissionId ?? MISSIONS[0].id
  );
  const [tab, setTab] = useState<'steps' | 'jobs'>(activeMission ? 'steps' : 'jobs');

  const inspectedMission = useMemo(() => {
    if (tab === 'steps' && activeMission) return activeMission;
    return MISSIONS.find((m) => m.id === previewMissionId) ?? activeMission ?? MISSIONS[0];
  }, [tab, activeMission, previewMissionId]);

  const previewRoute = useMemo(() => {
    if (activeMission && inspectedMission.id === activeMission.id && hud.gpsRoute.length >= 2) {
      return { points: hud.gpsRoute, instruction: hud.gpsInstruction };
    }
    const firstTarget = inspectedMission.stages.find((s) => s.targetPos)?.targetPos ?? inspectedMission.startPos;
    // Route from player to start/first step so player always sees exact path
    const startTarget =
      activeMission?.id === inspectedMission.id ? firstTarget : inspectedMission.startPos;
    const res = computeGpsRoute(hud.playerX, hud.playerZ, startTarget.x, startTarget.z);
    return { points: res.points, instruction: res.instruction };
  }, [activeMission, inspectedMission, hud.gpsRoute, hud.gpsInstruction, hud.playerX, hud.playerZ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const pad = 16;
    const spanX = WORLD_MAX_X - WORLD_MIN_X;
    const spanZ = WORLD_MAX_Z - WORLD_MIN_Z;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5;
    const offsetY = (h - spanZ * scale) * 0.5;

    const toX = (wx: number) => offsetX + (wx - WORLD_MIN_X) * scale;
    const toY = (wz: number) => offsetY + (wz - WORLD_MIN_Z) * scale;

    ctx.clearRect(0, 0, w, h);

    // Urban background
    ctx.fillStyle = '#12161d';
    ctx.fillRect(0, 0, w, h);

    // Ocean (west of x = -85)
    ctx.fillStyle = '#143245';
    ctx.fillRect(toX(WORLD_MIN_X), toY(WORLD_MIN_Z), (-85 - WORLD_MIN_X) * scale, spanZ * scale);

    // Beach sand (-85 to -74.5)
    ctx.fillStyle = '#6c5c44';
    ctx.fillRect(toX(-85), toY(WORLD_MIN_Z), 10.5 * scale, spanZ * scale);

    // Miramar Park (-5..27, 76..138)
    ctx.fillStyle = '#243a29';
    ctx.fillRect(toX(-5), toY(76), 32 * scale, 62 * scale);

    // Roads
    ctx.fillStyle = '#2d333f';
    for (const r of CITY_ROADS) {
      if (r.axis === 'z') {
        ctx.fillRect(
          toX(r.coord - r.width * 0.5),
          toY(r.min),
          r.width * scale,
          (r.max - r.min) * scale
        );
      } else {
        ctx.fillRect(
          toX(r.min),
          toY(r.coord - r.width * 0.5),
          (r.max - r.min) * scale,
          r.width * scale
        );
      }
    }

    // Marina Pier + yachts
    ctx.fillStyle = '#69503b';
    ctx.fillRect(toX(-131), toY(32.5), 56 * scale, 7 * scale);
    ctx.fillStyle = '#d7dde6';
    ctx.fillRect(toX(-104), toY(27.5), 12 * scale, 3 * scale);
    ctx.fillRect(toX(-120), toY(41.5), 12 * scale, 3 * scale);

    // Sunset Bay Airport Apron & Runway 09/27 (z = 224..332)
    ctx.fillStyle = '#1b2029';
    ctx.fillRect(toX(-64), toY(224), 174 * scale, 108 * scale);
    ctx.fillStyle = '#2b3240';
    ctx.fillRect(toX(-56), toY(282), 148 * scale, 24 * scale); // Runway 09/27
    ctx.fillStyle = '#3f495c';
    ctx.fillRect(toX(-8), toY(236), 44 * scale, 16 * scale); // Passenger Terminal

    // Key Building Footprints
    ctx.fillStyle = '#3a4150';
    ctx.fillRect(toX(47), toY(-52), 22 * scale, 20 * scale); // Sunset Lounge
    ctx.fillRect(toX(14), toY(-26), 10 * scale, 8 * scale); // Boutique
    ctx.fillRect(toX(-41), toY(112), 14 * scale, 12 * scale); // Gas Station
    ctx.fillRect(toX(-2), toY(-48), 26 * scale, 24 * scale); // Solis Khalifa Tower

    // Street Names
    ctx.font = '10px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.textAlign = 'center';
    for (const sl of STREET_MAP_LABELS) {
      ctx.save();
      ctx.translate(toX(sl.x), toY(sl.z));
      if (sl.vertical) ctx.rotate(-Math.PI / 2);
      ctx.fillText(sl.name, 0, 3);
      ctx.restore();
    }

    // Helipad Markers (Cyan H Pads)
    for (const pad of HELIPAD_ZONES) {
      const hx = toX(pad.x);
      const hy = toY(pad.z);
      ctx.fillStyle = '#0f2730';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.6;
      ctx.fillRect(hx - 6, hy - 6, 12, 12);
      ctx.strokeRect(hx - 6, hy - 6, 12, 12);
      ctx.fillStyle = '#67e8f9';
      ctx.font = '700 8px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', hx, hy + 0.5);
    }
    ctx.textBaseline = 'alphabetic';

    // Landmark Labels
    ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
    const drawPin = (wx: number, wz: number, color: string, label: string, dy = -8) => {
      const px = toX(wx);
      const py = toY(wz);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(243,238,228,0.82)';
      ctx.textAlign = 'center';
      ctx.fillText(label, px, py + dy);
    };

    for (const g of GARAGE_LOCATIONS) drawPin(g.x, g.z, '#60a5fa', g.name);
    drawPin(BOUTIQUE_LOCATION.x, BOUTIQUE_LOCATION.z, '#5eead4', 'Atelier Sol Boutique');
    drawPin(GAS_STATION_LOCATION.x, GAS_STATION_LOCATION.z, '#fb923c', 'Pacific Fuel');
    for (const lm of MAP_LANDMARKS) {
      drawPin(lm.x, lm.z, '#94a3b8', lm.label);
    }

    // Available Mission Start Markers
    for (const m of MISSIONS) {
      const done = hud.missionsCompleted.includes(m.id);
      if (done && inspectedMission.id !== m.id) continue;
      const mx = toX(m.startPos.x);
      const my = toY(m.startPos.z);
      ctx.fillStyle = m.type === 'taxi' ? '#eab308' : m.type === 'finale' ? '#ef4444' : '#e5a345';
      ctx.beginPath();
      ctx.arc(mx, my, inspectedMission.id === m.id ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0d1016';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Active / Inspected GPS Route Line along streets
    if (previewRoute.points.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(toX(previewRoute.points[0].x), toY(previewRoute.points[0].z));
      for (let i = 1; i < previewRoute.points.length; i++) {
        ctx.lineTo(toX(previewRoute.points[i].x), toY(previewRoute.points[i].z));
      }
      ctx.strokeStyle = 'rgba(245, 176, 65, 0.35)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.8;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.restore();
    }

    // Numbered Step Waypoints for inspected mission
    let stepNum = 0;
    inspectedMission.stages.forEach((st, idx) => {
      stepNum++;
      if (!st.targetPos) return;
      const sx = toX(st.targetPos.x);
      const sy = toY(st.targetPos.z);
      const isCurrent =
        activeMission?.id === inspectedMission.id && idx === hud.activeStageIndex;
      const isDone =
        activeMission?.id === inspectedMission.id && idx < hud.activeStageIndex;

      ctx.beginPath();
      ctx.arc(sx, sy, isCurrent ? 10.5 : 8.5, 0, Math.PI * 2);
      ctx.fillStyle = isDone ? '#4ca771' : isCurrent ? '#f59e0b' : '#1e2532';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = isCurrent ? '#fef3c7' : '#e5a345';
      ctx.stroke();

      ctx.fillStyle = isDone || isCurrent ? '#0c0e13' : '#f3eee4';
      ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(stepNum), sx, sy + 0.5);
    });
    ctx.textBaseline = 'alphabetic';

    // Enemy & Police Blips
    for (const b of hud.blips) {
      if (b.kind !== 'police' && b.kind !== 'enemy') continue;
      ctx.beginPath();
      ctx.arc(toX(b.x), toY(b.z), 4, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
    }

    // Player Position Chevron
    const px = toX(hud.playerX);
    const py = toY(hud.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-hud.playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0c0e13';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud, inspectedMission, activeMission, previewRoute]);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-5">
      <div className="flex h-[88%] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-white/12 bg-[#101319] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-wider text-[#f3eee4]">
              SUNSET BAY MAP &amp; MISSION GUIDE
            </h2>
            <p className="text-xs text-white/55">
              {hud.districtName} · Follow the dashed gold road line and numbered circles to each step
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/75 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Main 2-Column Content */}
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
          {/* Left Map Canvas */}
          <div className="flex min-h-[240px] flex-col justify-between border-b border-white/10 bg-[#0b0e13] p-3 md:col-span-7 md:border-b-0 md:border-r md:p-4">
            <canvas
              ref={canvasRef}
              width={640}
              height={580}
              className="h-full w-full rounded-lg border border-white/10 object-contain"
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/60">
              <span>White Arrow: You</span>
              <span>·</span>
              <span className="text-cyan-300">Cyan [H]: Helipads (6)</span>
              <span>·</span>
              <span className="text-[#eab308]">Yellow: Taxi Job</span>
              <span>·</span>
              <span className="text-[#fbbf24]">Dashed Gold: Route</span>
              <span>·</span>
              <span className="text-[#60a5fa]">Blue: Garages</span>
              <span>·</span>
              <span className="text-[#ef4444]">Red: Enemies</span>
            </div>
          </div>

          {/* Right Guide & Job Selector */}
          <div className="flex min-h-0 flex-col bg-[#101319] md:col-span-5">
            {/* Tabs */}
            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-3">
              <button
                onClick={() => setTab('steps')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === 'steps'
                    ? 'bg-[#e5a345] text-[#111317]'
                    : 'bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                {activeMission ? 'Current Job Steps' : 'Selected Job Steps'}
              </button>
              <button
                onClick={() => setTab('jobs')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === 'jobs'
                    ? 'bg-[#e5a345] text-[#111317]'
                    : 'bg-white/5 text-white/70 hover:text-white'
                }`}
              >
                All Jobs ({MISSIONS.length})
              </button>
            </div>

            {/* Tab Body */}
            <div className="ah-scroll min-h-0 flex-1 overflow-y-auto p-5">
              {tab === 'steps' ? (
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-white/50">
                      <span>{missionTypeLabel(inspectedMission.type)}</span>
                      <span>·</span>
                      <span>{inspectedMission.district}</span>
                      <span>·</span>
                      <span className="font-mono-hud text-[#e5a345]">
                        +${inspectedMission.reward.toLocaleString()}
                      </span>
                    </div>
                    <h3 className="mt-1 text-lg font-semibold text-[#f3eee4]">
                      {inspectedMission.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-white/65">
                      {inspectedMission.description}
                    </p>
                  </div>

                  {/* GPS Direction Box */}
                  {previewRoute.instruction && (
                    <div className="flex items-center gap-2.5 rounded-lg border border-[#e5a345]/30 bg-[#171b24] px-3.5 py-2.5 text-xs text-[#f8e3b8]">
                      <Navigation className="h-4 w-4 shrink-0 text-[#e5a345]" />
                      <span>{previewRoute.instruction}</span>
                    </div>
                  )}

                  {/* Numbered Step-by-Step Guide */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-white/75">
                      Step-by-Step Checklist
                    </div>
                    {inspectedMission.stages.map((st, idx) => {
                      const isCurrent =
                        activeMission?.id === inspectedMission.id && idx === hud.activeStageIndex;
                      const isDone =
                        activeMission?.id === inspectedMission.id && idx < hud.activeStageIndex;

                      return (
                        <div
                          key={idx}
                          className={`rounded-lg border p-3 transition ${
                            isCurrent
                              ? 'border-[#e5a345] bg-[#1a1f29]'
                              : isDone
                              ? 'border-[#4ca771]/40 bg-[#0d1216] opacity-75'
                              : 'border-white/10 bg-[#0b0d12]'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <span
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                isDone
                                  ? 'bg-[#4ca771] text-[#0c0e13]'
                                  : isCurrent
                                  ? 'bg-[#e5a345] text-[#0c0e13]'
                                  : 'bg-white/10 text-white/75'
                              }`}
                            >
                              {isDone ? <Check className="h-3 w-3" /> : idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[#f3eee4]">
                                {st.label}
                              </div>
                              <div className="mt-1 text-[11px] leading-relaxed text-white/60">
                                {st.hint}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Start / Switch / Cancel Actions */}
                  <div className="flex items-center gap-2.5 pt-2">
                    {activeMission?.id !== inspectedMission.id ? (
                      <button
                        onClick={() => onStartMission(inspectedMission.id)}
                        className="w-full rounded-lg bg-[#e5a345] py-2.5 text-xs font-semibold text-[#111317] transition hover:bg-[#f0b45a]"
                      >
                        Start This Job &amp; Show Route
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={onClose}
                          className="flex-1 rounded-lg bg-[#e5a345] py-2.5 text-xs font-semibold text-[#111317] transition hover:bg-[#f0b45a]"
                        >
                          Resume Driving / Playing
                        </button>
                        <button
                          onClick={onAbandonMission}
                          className="rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-medium text-white/75 transition hover:bg-white/10 hover:text-white"
                        >
                          Cancel Job
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {MISSIONS.map((m) => {
                    const done = hud.missionsCompleted.includes(m.id);
                    const isActive = activeMission?.id === m.id;
                    const isPreview = inspectedMission.id === m.id;
                    return (
                      <div
                        key={m.id}
                        onClick={() => setPreviewMissionId(m.id)}
                        className={`cursor-pointer rounded-lg border p-3.5 transition ${
                          isActive
                            ? 'border-[#e5a345] bg-[#1a1f29]'
                            : isPreview
                            ? 'border-white/30 bg-[#141821]'
                            : 'border-white/10 bg-[#0b0d12] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[11px] text-white/55">
                              <span
                                className={
                                  m.type === 'taxi' ? 'font-semibold text-[#eab308]' : ''
                                }
                              >
                                {missionTypeLabel(m.type)}
                              </span>
                              <span>·</span>
                              <span className="font-mono-hud text-[#e5a345]">
                                +${m.reward.toLocaleString()}
                              </span>
                              {done && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#4ca771]">Done</span>
                                </>
                              )}
                            </div>
                            <div className="mt-0.5 text-sm font-semibold text-[#f3eee4]">
                              {m.title}
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-white/60">
                              {m.description}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartMission(m.id);
                            }}
                            className="flex items-center gap-1.5 rounded-md bg-[#e5a345] px-3 py-1.5 text-xs font-semibold text-[#111317] transition hover:bg-[#f0b45a]"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            {isActive ? 'Restart Route' : 'Start & Set Route'}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewMissionId(m.id);
                              setTab('steps');
                            }}
                            className="rounded-md border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/75 transition hover:bg-white/10 hover:text-white"
                          >
                            View {m.stages.length} Steps
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
