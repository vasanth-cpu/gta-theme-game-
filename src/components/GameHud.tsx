import { Map, Maximize2, Minimize2, Navigation, Star, Volume2, VolumeX } from 'lucide-react';
import { MISSIONS, WEAPONS } from '../game/constants';
import type { HudSnapshot, WeaponId } from '../game/types';
import { Minimap } from './Minimap';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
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

export function GameHud({
  hud,
  muted,
  isFullscreen,
  fullscreenSupported,
  onToggleFullscreen,
  onToggleMute,
  onOpenPause,
  onOpenMap,
}: GameHudProps) {
  if (hud.phase !== 'playing') return null;

  const weaponSpec = WEAPONS[hud.equippedWeapon];

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-5">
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
      <div className="flex items-start justify-between gap-2">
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

        {/* Top-Right Cluster: Wanted Stars, Cash, Health/Armor, Audio & Fullscreen */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-lg border border-white/10 bg-[#0d1016]/85 px-3 py-2 shadow-lg sm:gap-4 sm:px-4 sm:py-2.5">
            {/* Money */}
            <div className="text-right">
              <div className="font-mono-hud text-sm font-bold leading-none text-[#e5a345] sm:text-lg">
                ${hud.money.toLocaleString()}
              </div>
              <div className="mt-1 hidden text-[10px] tracking-wider text-white/45 sm:block">
                {hud.collectiblesFound}/{hud.collectiblesTotal} Stashes · {hud.missionsCompleted.length}/{MISSIONS.length} Jobs
              </div>
            </div>

            <div className="hidden h-7 w-px bg-white/10 sm:block" />

            {/* Health & Armor Bars */}
            <div className="flex w-20 flex-col gap-1 sm:w-32 sm:gap-1.5">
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

            {/* Interactive Map, Fullscreen, Mute & Pause */}
            <div className="pointer-events-auto flex items-center gap-1.5 pl-0.5 sm:pl-1">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenMap();
                }}
                title="Open City Map & Mission Guide [M]"
                className="flex items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-xs font-medium text-[#e5a345] transition hover:bg-white/15 sm:px-2.5"
              >
                <Map className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Map</span>
              </button>
              {fullscreenSupported && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleFullscreen();
                  }}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-white/75 transition hover:bg-white/15 hover:text-white"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                title={muted ? 'Unmute Audio' : 'Mute Audio'}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenPause();
                }}
                className="rounded-md border border-white/10 bg-white/5 px-2 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/15 hover:text-white sm:px-2.5"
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
        <div className="pointer-events-none absolute left-1/2 top-16 -translate-x-1/2 text-center sm:top-14">
          <div className="rounded-lg border border-[#e5a345]/30 bg-[#0c0e13]/90 px-4 py-2 shadow-2xl sm:px-6 sm:py-2.5">
            <div className="font-display text-base font-semibold tracking-wider text-[#f3eee4] sm:text-lg">
              {hud.bannerTitle}
            </div>
            {hud.bannerSubtitle && (
              <div className="mt-0.5 text-[11px] text-[#e5a345] sm:text-xs">{hud.bannerSubtitle}</div>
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
        <div className="pointer-events-none absolute bottom-28 left-1/2 hidden -translate-x-1/2 sm:bottom-24 sm:block">
          <div className="rounded-md border border-white/15 bg-[#0d1016]/90 px-4 py-1.5 text-xs font-medium text-[#f3eee4] shadow-lg">
            {hud.interactPrompt}
          </div>
        </div>
      )}

      {/* BOTTOM ROW: Active Mission Objective (Left) & Vehicle/Heli/Weapon Telemetry (Right) */}
      <div className="flex items-end justify-between gap-2">
        <div className="max-w-[215px] sm:max-w-md">
          {hud.activeMissionTitle ? (
            <div className="rounded-lg border border-white/12 bg-[#0d1016]/90 px-3 py-2 shadow-lg sm:px-4 sm:py-3">
              <div className="flex items-center justify-between gap-3 text-[10px] font-semibold tracking-wide text-[#e5a345] sm:text-[11px]">
                <span className="truncate">{hud.activeMissionTitle}</span>
                <span className="font-mono-hud shrink-0 text-white/60">
                  {hud.activeStageIndex + 1}/{hud.activeStageTotal}
                </span>
              </div>
              <div className="mt-1 text-xs font-semibold text-[#f3eee4] sm:text-sm">
                {hud.activeObjectiveText}
                {hud.activeObjectiveDistance !== null && (
                  <span className="font-mono-hud ml-2 text-[11px] text-[#e5a345] sm:text-xs">
                    {hud.activeObjectiveDistance}m
                  </span>
                )}
              </div>
              {hud.activeObjectiveHint && (
                <div className="mt-1 hidden text-xs leading-snug text-white/75 sm:block">
                  {hud.activeObjectiveHint}
                </div>
              )}
              {hud.gpsInstruction && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-[#f8d78e] sm:text-[11px]">
                  <Navigation className="h-3 w-3 shrink-0" />
                  <span className="truncate">{hud.gpsInstruction}</span>
                </div>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenMap();
                }}
                className="pointer-events-auto mt-1.5 hidden text-[11px] font-medium text-[#e5a345] underline-offset-2 hover:underline sm:inline-block"
              >
                Open Full Map &amp; All Steps [M]
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto hidden flex-col gap-1.5 rounded-lg border border-white/10 bg-[#0d1016]/85 px-3.5 py-2.5 text-[11px] text-white/70 sm:flex">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[#f3eee4]">Ready for a Taxi Shift or Flight?</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenMap();
                  }}
                  className="font-semibold text-[#e5a345] hover:underline"
                >
                  Open Map [M]
                </button>
              </div>
              <span className="text-white/55">
                WASD Move · E Enter/Exit · M Map &amp; Helipads · Tab Wardrobe · Esc Menu
              </span>
            </div>
          )}
        </div>

        {/* Bottom-Right: Helicopter Flight Telemetry OR Vehicle Speedometer OR Firearm Ammo */}
        {hud.isHelicopter ? (
          <div className="flex flex-col items-end gap-1.5 rounded-lg border border-white/12 bg-[#0d1016]/90 px-3 py-2 shadow-xl sm:px-4 sm:py-2.5">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <span className="text-xs font-semibold text-[#f3eee4]">{hud.vehicleName}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                      hud.heliLandedSafe
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {hud.heliLandedSafe ? 'Safe to Exit' : 'Airborne'}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/60">
                  <span>Rotor {Math.round(hud.rotorRpm * 100)}%</span>
                  <div className="h-1.5 w-14 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-100"
                      style={{ width: `${Math.round(hud.rotorRpm * 100)}%` }}
                    />
                  </div>
                  {hud.heliNearestPad && (
                    <span className="hidden text-cyan-300 sm:inline">· {hud.heliNearestPad}</span>
                  )}
                </div>
              </div>

              <div className="h-9 w-px bg-white/10" />

              <div className="flex items-baseline gap-3 text-right">
                <div>
                  <div className="font-mono-hud text-lg font-bold leading-none text-cyan-300 sm:text-xl">
                    {hud.altitudeMeters}m
                  </div>
                  <div className="mt-0.5 text-[9px] tracking-wider text-white/50">ALT</div>
                </div>
                <div>
                  <div className="font-mono-hud text-xl font-bold leading-none text-[#f3eee4] sm:text-2xl">
                    {hud.vehicleSpeedKmh}
                  </div>
                  <div className="mt-0.5 text-[9px] tracking-wider text-white/50">KM/H</div>
                </div>
              </div>
            </div>

            <div className="hidden items-center gap-2 text-[10px] text-white/50 sm:flex">
              <span>Space Ascend</span>
              <span>·</span>
              <span>Ctrl Descend</span>
              <span>·</span>
              <span>Shift Boost</span>
              <span>·</span>
              <span>L Searchlight</span>
              <span>·</span>
              <span className={hud.heliLandedSafe ? 'text-emerald-300' : 'text-amber-300/80'}>
                E {hud.heliLandedSafe ? 'Exit' : 'Land to Exit'}
              </span>
            </div>
          </div>
        ) : hud.inVehicle ? (
          <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#0d1016]/88 px-3 py-2 shadow-lg sm:gap-4 sm:px-4 sm:py-2.5">
            <div className="text-right">
              <div className="text-xs font-semibold text-[#f3eee4]">{hud.vehicleName}</div>
              <div className="mt-1 hidden items-center justify-end gap-2 text-[10px] text-white/55 sm:flex">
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
              <div className="font-mono-hud text-xl font-bold leading-none text-[#f3eee4] sm:text-2xl">
                {hud.vehicleSpeedKmh}
              </div>
              <div className="mt-0.5 text-[10px] tracking-wider text-white/50">KM/H</div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#0d1016]/88 px-3 py-2 shadow-lg sm:gap-3.5 sm:px-4 sm:py-2.5">
            <div className="hidden text-[#d6cfc2] sm:block">
              <WeaponIcon id={hud.equippedWeapon} />
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold text-[#f3eee4] sm:text-xs">{weaponSpec.name}</div>
              <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                {hud.isReloading ? (
                  <span className="text-[11px] font-medium text-[#e5a345]">Reloading...</span>
                ) : (
                  <>
                    <span className="font-mono-hud text-base font-bold leading-none text-[#f3eee4] sm:text-lg">
                      {hud.ammoInMag}
                    </span>
                    <span className="font-mono-hud text-[11px] text-white/45 sm:text-xs">
                      / {hud.reserveAmmo}
                    </span>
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
