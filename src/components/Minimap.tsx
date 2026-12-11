import { useEffect, useRef } from 'react';
import { CITY_ROADS } from '../game/world';
import type { MinimapBlip, RoutePoint } from '../game/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  gpsRoute: RoutePoint[];
  districtName: string;
  timeLabel: string;
  weatherLabel: string;
  onOpenMap?: () => void;
}

export function Minimap({
  playerX,
  playerZ,
  playerYaw,
  blips,
  gpsRoute,
  districtName,
  timeLabel,
  weatherLabel,
  onOpenMap,
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 156;
    const half = size * 0.5;
    const scale = 0.62; // pixels per world meter

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, 8);
    ctx.clip();

    // Base urban background
    ctx.fillStyle = '#14181f';
    ctx.fillRect(0, 0, size, size);

    // Rotate & translate around player
    ctx.translate(half, half);
    ctx.rotate(playerYaw);

    const toMapX = (wx: number) => (wx - playerX) * scale;
    const toMapY = (wz: number) => (wz - playerZ) * scale;

    // Ocean (west of x = -85)
    ctx.fillStyle = '#153243';
    ctx.fillRect(toMapX(-450), toMapY(-400), 365 * scale, 800 * scale);

    // Sandy Beach (x = -85..-72)
    ctx.fillStyle = '#6e5e46';
    ctx.fillRect(toMapX(-85), toMapY(-400), 13 * scale, 800 * scale);

    // Miramar Park
    ctx.fillStyle = '#243627';
    ctx.fillRect(toMapX(-5), toMapY(76), 32 * scale, 62 * scale);

    // City Roads
    ctx.fillStyle = '#313742';
    for (const r of CITY_ROADS) {
      if (r.axis === 'z') {
        ctx.fillRect(
          toMapX(r.coord - r.width * 0.5),
          toMapY(r.min),
          r.width * scale,
          (r.max - r.min) * scale
        );
      } else {
        ctx.fillRect(
          toMapX(r.min),
          toMapY(r.coord - r.width * 0.5),
          (r.max - r.min) * scale,
          r.width * scale
        );
      }
    }

    // Marina Pier & Yacht Slips
    ctx.fillStyle = '#5c4734';
    ctx.fillRect(toMapX(-130), toMapY(32.5), 55 * scale, 7 * scale);
    ctx.fillStyle = '#d4d8df';
    ctx.fillRect(toMapX(-104), toMapY(27.5), 12 * scale, 3 * scale);
    ctx.fillRect(toMapX(-120), toMapY(41.5), 12 * scale, 3 * scale);

    // Road-following GPS Route Polyline
    if (gpsRoute.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(toMapX(gpsRoute[0].x), toMapY(gpsRoute[0].z));
      for (let i = 1; i < gpsRoute.length; i++) {
        ctx.lineTo(toMapX(gpsRoute[i].x), toMapY(gpsRoute[i].z));
      }
      ctx.strokeStyle = 'rgba(245, 176, 65, 0.38)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    // Blips
    for (const b of blips) {
      const bx = toMapX(b.x);
      const by = toMapY(b.z);
      const clampedDist = Math.hypot(bx, by);
      let drawX = bx;
      let drawY = by;
      if (clampedDist > half - 9 && (b.kind === 'objective' || b.kind === 'mission')) {
        const ratio = (half - 9) / clampedDist;
        drawX *= ratio;
        drawY *= ratio;
      }

      ctx.beginPath();
      if (b.kind === 'police') {
        ctx.fillStyle = '#ef4444';
        ctx.arc(drawX, drawY, 3.6, 0, Math.PI * 2);
      } else if (b.kind === 'enemy') {
        ctx.fillStyle = '#f87171';
        ctx.arc(drawX, drawY, 3.2, 0, Math.PI * 2);
      } else if (b.kind === 'objective') {
        ctx.fillStyle = '#f59e0b';
        ctx.arc(drawX, drawY, 4.8, 0, Math.PI * 2);
      } else if (b.kind === 'mission') {
        ctx.fillStyle = '#e5a345';
        ctx.arc(drawX, drawY, 3.8, 0, Math.PI * 2);
      } else if (b.kind === 'garage') {
        ctx.fillStyle = '#60a5fa';
        ctx.rect(drawX - 3, drawY - 3, 6, 6);
      } else if (b.kind === 'boutique') {
        ctx.fillStyle = '#5eead4';
        ctx.rect(drawX - 3, drawY - 3, 6, 6);
      } else if (b.kind === 'gas') {
        ctx.fillStyle = '#fb923c';
        ctx.rect(drawX - 2.5, drawY - 2.5, 5, 5);
      } else if (b.kind === 'helipad') {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(drawX - 4.5, drawY - 4.5, 9, 9);
        ctx.fillStyle = '#0c0e13';
        ctx.font = '700 7px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('H', drawX, drawY + 0.5);
      }
      ctx.fill();
    }

    ctx.restore();

    // Player heading chevron centered
    ctx.save();
    ctx.translate(half, half);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.4);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [playerX, playerZ, playerYaw, blips, gpsRoute]);

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onOpenMap?.();
        }}
        title="Open Full City Map & Mission Guide [M]"
        className="pointer-events-auto relative rounded-lg border border-white/15 bg-[#0c0e13]/90 p-1 text-left shadow-xl transition hover:border-[#e5a345]/60"
      >
        <canvas
          ref={canvasRef}
          width={156}
          height={156}
          className="block h-[112px] w-[112px] rounded-md sm:h-[156px] sm:w-[156px]"
        />
        <span className="absolute bottom-1.5 right-1.5 rounded bg-[#0c0e13]/85 px-1.5 py-0.5 text-[9px] font-medium text-[#e5a345] sm:bottom-2 sm:right-2 sm:text-[10px]">
          Map [M]
        </span>
      </button>
      <div className="max-w-[140px] truncate px-0.5 text-[10px] font-medium tracking-wide text-[#e8e3d9]/85 drop-shadow sm:max-w-none sm:text-[11px]">
        <span>{districtName}</span>
        <span className="mx-1 text-white/35 sm:mx-1.5">·</span>
        <span className="text-[#e5a345]">{timeLabel}</span>
        <span className="hidden sm:inline">
          <span className="mx-1.5 text-white/35">·</span>
          <span className="text-white/65">{weatherLabel}</span>
        </span>
      </div>
    </div>
  );
}
