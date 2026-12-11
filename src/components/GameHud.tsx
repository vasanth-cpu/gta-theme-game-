import { Map, Navigation, Star, Volume2, VolumeX } from 'lucide-react';
import { MISSIONS, WEAPONS } from '../game/constants';
import type { HudSnapshot, WeaponId } from '../game/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onOpenPause: () => void;
  onOpenMap: () => void;
}

function WeaponIcon({ id }: { id: WeaponId }) {
  if (id === 'pistol' || id === 'revolver') {
    return (
      <svg viewBox="0 0 64 32" className="h-6 w-12 fill-current">
        <path d="M8 10h34v6H24l-5 12h-7l4-12H8v-6zm34 1h12v4H42v-4z" />
      </svg>
    );
  }
  if (id === 'smg') {
    return (
      <svg viewBox="0 0 72 32" className="h-6 w-14 fill-current">
        <path d="M10 10h38v6H36v11h-6V16h-8l-4 10h-6l3-10h-5v-6zm38 2h14v3H48v-3z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 84 32" className="h-6 w-16 fill-current">
      <path d="M4 13l14-2h34v5H40l-2 10h-6l1-10h-9l-3 9h-6l2-9-13 2v-5zm48 0h26v3H52v-3z" />
    </svg>
  );
}

export function GameHud({ hud, muted, onToggleMute, onOpenPause, onOpenMap }: GameHudProps) {
  if (hud.phase !== 'playing') return null;

  const weaponSpec = WEAPONS[hud.equippedWeapon];

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-5">
      {/* Subtle red vignette flash on taking damage */}
      {hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, transparent 55%, rgba(185, 38, 32, 0.52) 100%)',
            opacity: hud.damageFlash,
          }}
        />
      )}

      {/* TOP ROW: Minimap (Left) & Status/Wanted/Money (Right) */}
      <div className="flex items-start justify-between">
        <Minimap
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerYaw={hud.playerYaw}
          blips={hud.blips}
          gpsRoute={hud.gpsRoute}
          districtName={hud.districtName}
          timeLabel={hud.timeOfDayLabel}
          weatherLabel={hud.weatherLabel}
          onOpenMap={onOpenMap}
        />

        {/* Top-Right Cluster: Wanted Stars, Cash, Health/Armor, Audio */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-4 rounded-lg border border-white/10 bg-[#0d1016]/85 px-4 py-2.5 shadow-lg">
            {/* Money */}
            <div className="text-right">
              <div className="font-mono-hud text-lg font-bold leading-none text-[#e5a345]">
                ${hud.money.toLocaleString()}
              </div>
              <div className="mt-1 text-[10px] tracking-wider text-white/45">
                {hud.collectiblesFound}/{hud.collectiblesTotal} Stashes · {hud.missionsCompleted.length}/{MISSIONS.length} Jobs
              </div>
            </div>

            <div className="h-7 w-px bg-white/10" />

            {/* Health & Armor Bars */}
            <div className="flex w-32 flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] text-white/70">
                <span>Health</span>
                <span className="font-mono-hud">{hud.health}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100))}%`,
                    backgroundColor: hud.health > 30 ? '#4ca771' : '#d9483b',
                  }}
                />
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#6da3c7] transition-all duration-150"
                  style={{ width: `${Math.max(0, Math.min(100, hud.armor * 2))}%` }}
                />
              </div>
            </div>

            {/* Interactive Map, Mute & Pause */}
            <div className="pointer-events-auto flex items-center gap-1.5 pl-1">
              <button
                onClick={onOpenMap}
                title="Open City Map & Mission Guide [M]"
                className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#e5a345] transition hover:bg-white/15"
              >
                <Map className="h-3.5 w-3.5" />
                Map
              </button>
              <button
                onClick={onToggleMute}
                title={muted ? 'Unmute Audio' : 'Mute Audio'}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                onClick={onOpenPause}
                className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                Menu
              </button>
            </div>
          </div>

          {/* Wanted Level Indicator */}
          {hud.wantedLevel > 0 && (
            <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#0d1016]/88 px-3.5 py-1.5 shadow-lg">
              <span className="text-[11px] font-semibold tracking-wide text-white/80">
                {hud.policeSearching ? 'Evading Pursuit' : 'Wanted'}
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`h-3.5 w-3.5 ${
                      star <= hud.wantedLevel
                        ? hud.policeSearching
                          ? 'fill-white/50 text-white/50'
                          : 'fill-[#e5a345] text-[#e5a345]'
                        : 'text-white/15'
                    }`}
                  />
                ))}
              </div>
              {hud.policeSearching && (
                <div className="h-1.5 w-14 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full bg-[#e5a345]"
                    style={{ width: `${Math.round(hud.wantedCooldownProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* CENTER OVERLAYS: Mission Banner, Crosshair, Interaction Prompt */}
      {hud.bannerTitle && (
        <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 text-center">
          <div className="rounded-lg border border-[#e5a345]/30 bg-[#0c0e13]/90 px-6 py-2.5 shadow-2xl">
            <div className="font-display text-lg font-semibold tracking-wider text-[#f3eee4]">
              {hud.bannerTitle}
            </div>
            {hud.bannerSubtitle && (
              <div className="mt-0.5 text-xs text-[#e5a345]">{hud.bannerSubtitle}</div>
            )}
          </div>
        </div>
      )}

      {/* Precision Crosshair when on foot */}
      {!hud.inVehicle && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-5 w-5">
            <span className="absolute left-1/2 top-0 h-1.5 w-[1.5px] -translate-x-1/2 bg-white/75" />
            <span className="absolute bottom-0 left-1/2 h-1.5 w-[1.5px] -translate-x-1/2 bg-white/75" />
            <span className="absolute left-0 top-1/2 h-[1.5px] w-1.5 -translate-y-1/2 bg-white/75" />
            <span className="absolute right-0 top-1/2 h-[1.5px] w-1.5 -translate-y-1/2 bg-white/75" />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80" />
            {hud.hitmarkerActive && (
              <div className="absolute inset-0 rotate-45">
                <span className="absolute left-1/2 top-0 h-2 w-0.5 -translate-x-1/2 bg-[#e5a345]" />
                <span className="absolute bottom-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-[#e5a345]" />
                <span className="absolute left-0 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-[#e5a345]" />
                <span className="absolute right-0 top-1/2 h-0.5 w-2 -translate-y-1/2 bg-[#e5a345]" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Contextual Interaction Prompt */}
      {hud.interactPrompt && (
        <div className="pointer-events-none absolute bottom-24 left-1/2 -translate-x-1/2">
          <div className="rounded-md border border-white/15 bg-[#0d1016]/90 px-4 py-1.5 text-xs font-medium text-[#f3eee4] shadow-lg">
            {hud.interactPrompt}
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Active Mission Objective (Left) & Weapon/Speedometer (Right) */}
      <div className="flex items-end justify-between">
        <div className="max-w-md">
          {hud.activeMissionTitle ? (
            <div className="rounded-lg border border-white/12 bg-[#0d1016]/90 px-4 py-3 shadow-lg">
              <div className="flex items-center justify-between gap-4 text-[11px] font-semibold tracking-wide text-[#e5a345]">
                <span>{hud.activeMissionTitle}</span>
                <span className="font-mono-hud text-white/60">
                  Step {hud.activeStageIndex + 1} of {hud.activeStageTotal}
                </span>
              </div>
              <div className="mt-1 text-sm font-semibold text-[#f3eee4]">
                {hud.activeObjectiveText}
                {hud.activeObjectiveDistance !== null && (
                  <span className="font-mono-hud ml-2 text-xs text-[#e5a345]">
                    {hud.activeObjectiveDistance}m
                  </span>
                )}
              </div>
              {hud.activeObjectiveHint && (
                <div className="mt-1 text-xs leading-snug text-white/75">
                  {hud.activeObjectiveHint}
                </div>
              )}
              {hud.gpsInstruction && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#f8d78e]">
                  <Navigation className="h-3 w-3 shrink-0" />
                  <span>{hud.gpsInstruction}</span>
                </div>
              )}
              <button
                type="button"
                onClick={onOpenMap}
                className="pointer-events-auto mt-2 text-[11px] font-medium text-[#e5a345] underline-offset-2 hover:underline"
              >
                Open Full Map &amp; All Steps [M]
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-white/10 bg-[#0d1016]/85 px-3.5 py-2.5 text-[11px] text-white/70">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[#f3eee4]">Ready for a Taxi Shift or Job?</span>
                <button
                  type="button"
                  onClick={onOpenMap}
                  className="font-semibold text-[#e5a345] hover:underline"
                >
                  Open Map [M]
                </button>
              </div>
              <span className="text-white/55">
                WASD Move · E Interact · M Map &amp; GPS · Tab Wardrobe · Esc Menu
              </span>
            </div>
          )}
        </div>

        {/* Bottom-Right: Vehicle Speedometer OR Firearm Ammo */}
        {hud.inVehicle ? (
          <div className="flex items-center gap-4 rounded-lg border border-white/10 bg-[#0d1016]/88 px-4 py-2.5 shadow-lg">
            <div className="text-right">
              <div className="text-xs font-semibold text-[#f3eee4]">{hud.vehicleName}</div>
              <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/55">
                <span>Body {hud.vehicleHealth}%</span>
                <span>·</span>
                <span className={hud.headlightsOn ? 'text-[#e5a345]' : 'text-white/40'}>
                  Lights [L] {hud.headlightsOn ? 'On' : 'Off'}
                </span>
                <span>·</span>
                <span>[E] Exit</span>
              </div>
            </div>
            <div className="h-8 w-px bg-white/10" />
            <div className="text-right">
              <div className="font-mono-hud text-2xl font-bold leading-none text-[#f3eee4]">
                {hud.vehicleSpeedKmh}
              </div>
              <div className="mt-0.5 text-[10px] tracking-wider text-white/50">KM/H</div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3.5 rounded-lg border border-white/10 bg-[#0d1016]/88 px-4 py-2.5 shadow-lg">
            <div className="text-[#d6cfc2]">
              <WeaponIcon id={hud.equippedWeapon} />
            </div>
            <div className="text-right">
              <div className="text-xs font-semibold text-[#f3eee4]">{weaponSpec.name}</div>
              <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                {hud.isReloading ? (
                  <span className="text-[11px] font-medium text-[#e5a345]">Reloading...</span>
                ) : (
                  <>
                    <span className="font-mono-hud text-lg font-bold leading-none text-[#f3eee4]">
                      {hud.ammoInMag}
                    </span>
                    <span className="font-mono-hud text-xs text-white/45">/ {hud.reserveAmmo}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
