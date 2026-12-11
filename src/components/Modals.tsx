import { useState } from 'react';
import {
  Check,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  HAIR_COLORS,
  JACKET_COLORS,
  MISSIONS,
  SKIN_TONES,
  VEHICLE_PAINTS,
  VEHICLES,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/constants';
import type {
  AccessoryStyle,
  BeardStyle,
  CharacterAppearance,
  GameSettings,
  HairStyle,
  HudSnapshot,
  JacketStyle,
  PantsStyle,
  ShoesStyle,
  TimeOfDayPreset,
  TouchControlsMode,
  VehicleClass,
  WeaponId,
  WeatherPreset,
} from '../game/types';

interface TitleOverlayProps {
  hasSave: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
  onContinue: () => void;
  onNewGame: () => void;
  onOpenSettings: () => void;
}

export function TitleOverlay({
  hasSave,
  isFullscreen,
  fullscreenSupported,
  onToggleFullscreen,
  onContinue,
  onNewGame,
  onOpenSettings,
}: TitleOverlayProps) {
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-10">
      {/* Measured atmospheric left scrim so typography pops against live 3D coastline */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(95deg, rgba(8,10,15,0.88) 0%, rgba(8,10,15,0.52) 44%, rgba(8,10,15,0.08) 100%)',
        }}
      />

      <div className="relative z-10 flex items-center justify-between text-xs tracking-wider text-white/55">
        <span>Sunset Bay Metropolis &amp; Airport</span>
        <span>{isFullscreen ? 'Fullscreen Active' : 'Full-Viewport 3D'}</span>
      </div>

      <div className="relative z-10 max-w-lg">
        {/* Bespoke inline SVG Title Lockup */}
        <svg viewBox="0 0 540 96" className="w-[300px] max-w-full overflow-visible sm:w-[420px]">
          <text
            x="0"
            y="72"
            fill="#f4efe6"
            fontFamily="Oswald, sans-serif"
            fontWeight="700"
            fontSize="78"
            letterSpacing="6"
          >
            AFTERHOURS
          </text>
          <rect x="2" y="84" width="110" height="3" fill="#e5a345" />
        </svg>

        <p className="mt-3 max-w-md text-xs leading-relaxed text-[#dfd8cb]/85 sm:mt-4 sm:text-sm">
          Explore Sunset Bay&apos;s skyscraper skyline, pilot the Bellator helicopter across rooftop
          helipads, drive exotic cars to the international airport, and rule the coast.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:mt-8 sm:gap-3">
          {hasSave && (
            <button
              onClick={onContinue}
              className="flex items-center gap-2.5 rounded-lg bg-[#e5a345] px-5 py-2.5 text-sm font-semibold text-[#111317] transition hover:bg-[#f0b45a] active:scale-[0.99] sm:px-6 sm:py-3"
            >
              <Play className="h-4 w-4 fill-current" />
              Continue
            </button>
          )}
          <button
            onClick={onNewGame}
            className={`flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition active:scale-[0.99] sm:px-6 sm:py-3 ${
              hasSave
                ? 'border border-white/20 bg-[#141820]/90 text-white hover:bg-[#1d232e]'
                : 'bg-[#e5a345] text-[#111317] hover:bg-[#f0b45a]'
            }`}
          >
            {!hasSave && <Play className="h-4 w-4 fill-current" />}
            New Game
          </button>
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#12161e]/90 px-4 py-2.5 text-sm font-medium text-white/85 transition hover:bg-[#1c222d] hover:text-white sm:py-3"
          >
            <Settings className="h-4 w-4" />
            Settings
          </button>
          {fullscreenSupported && (
            <button
              onClick={onToggleFullscreen}
              className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#12161e]/90 px-4 py-2.5 text-sm font-medium text-white/85 transition hover:bg-[#1c222d] hover:text-white sm:py-3"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-4 w-4" />
                  Exit Fullscreen
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4" />
                  Fullscreen
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="relative z-10 text-[11px] tracking-wide text-white/55 sm:text-xs">
        WASD Move · Mouse Look · Shift Sprint/Boost · Space Jump/Ascend · Ctrl Descend · E
        Interact/Exit · Click Shoot · R Reload · M Map · Tab Inventory · Esc Menu
      </div>
    </div>
  );
}

interface PauseSettingsModalProps {
  settings: GameSettings;
  fromTitle: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  onToggleFullscreen: () => void;
  onUpdateSettings: (next: GameSettings) => void;
  onResume: () => void;
  onSave: () => void;
  onReturnTitle: () => void;
}

export function PauseSettingsModal({
  settings,
  fromTitle,
  isFullscreen,
  fullscreenSupported,
  onToggleFullscreen,
  onUpdateSettings,
  onResume,
  onSave,
  onReturnTitle,
}: PauseSettingsModalProps) {
  const [savedToast, setSavedToast] = useState(false);

  const set = <K extends keyof GameSettings>(key: K, val: GameSettings[K]) => {
    onUpdateSettings({ ...settings, [key]: val });
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-3 sm:p-6">
      <div className="w-full max-w-2xl rounded-xl border border-white/12 bg-[#101319] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 sm:px-6 sm:py-4">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-wider text-[#f3eee4] sm:text-2xl">
              {fromTitle ? 'SETTINGS' : 'PAUSED · SETTINGS'}
            </h2>
            <p className="text-xs text-white/50">
              Adjust lighting, weather, fullscreen display, camera, touch controls, and audio
            </p>
          </div>
          <button
            onClick={onResume}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/75 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="ah-scroll grid max-h-[64vh] grid-cols-1 gap-5 overflow-y-auto p-5 sm:grid-cols-2 sm:gap-6 sm:p-6">
          {/* Time of Day */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/85">Time of Day</span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-white/60">
                <input
                  type="checkbox"
                  checked={settings.dynamicTime}
                  onChange={(e) => set('dynamicTime', e.target.checked)}
                  className="accent-[#e5a345]"
                />
                Dynamic Cycle
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#090b0f] p-1">
              {(
                [
                  ['sunset', 'Golden Hour'],
                  ['day', 'Daylight'],
                  ['night', 'Nightlife'],
                ] as [TimeOfDayPreset, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => set('timePreset', val)}
                  className={`rounded-md px-2.5 py-2 text-xs font-medium transition ${
                    settings.timePreset === val && !settings.dynamicTime
                      ? 'bg-[#e5a345] text-[#111317]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Weather */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/85">Weather</span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-white/60">
                <input
                  type="checkbox"
                  checked={settings.dynamicWeather}
                  onChange={(e) => set('dynamicWeather', e.target.checked)}
                  className="accent-[#e5a345]"
                />
                Dynamic Weather
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#090b0f] p-1">
              {(
                [
                  ['clear', 'Clear'],
                  ['cloudy', 'Overcast'],
                  ['rain', 'Rainstorm'],
                ] as [WeatherPreset, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => set('weather', val)}
                  className={`rounded-md px-2.5 py-2 text-xs font-medium transition ${
                    settings.weather === val
                      ? 'bg-[#e5a345] text-[#111317]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Camera Distance */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-white/85">Camera Distance</span>
              <span className="font-mono-hud text-[#e5a345]">
                {settings.cameraDistance.toFixed(1)}m
              </span>
            </div>
            <input
              type="range"
              min={3.5}
              max={9.5}
              step={0.25}
              value={settings.cameraDistance}
              onChange={(e) => set('cameraDistance', parseFloat(e.target.value))}
              className="w-full accent-[#e5a345]"
            />
          </div>

          {/* Mouse Sensitivity */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-white/85">Mouse Sensitivity</span>
              <span className="font-mono-hud text-[#e5a345]">
                {settings.mouseSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={settings.mouseSensitivity}
              onChange={(e) => set('mouseSensitivity', parseFloat(e.target.value))}
              className="w-full accent-[#e5a345]"
            />
          </div>

          {/* Master Audio */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-white/85">Master Volume</span>
              <span className="font-mono-hud text-[#e5a345]">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.masterVolume}
              onChange={(e) => set('masterVolume', parseFloat(e.target.value))}
              className="w-full accent-[#e5a345]"
            />
          </div>

          {/* Toggles */}
          <div className="flex flex-col justify-center gap-2.5">
            <label className="flex cursor-pointer items-center justify-between text-xs text-white/80">
              <span>Atmospheric Background Score</span>
              <input
                type="checkbox"
                checked={settings.musicEnabled}
                onChange={(e) => set('musicEnabled', e.target.checked)}
                className="accent-[#e5a345]"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between text-xs text-white/80">
              <span>Dynamic Environmental Shadows</span>
              <input
                type="checkbox"
                checked={settings.shadowsEnabled}
                onChange={(e) => set('shadowsEnabled', e.target.checked)}
                className="accent-[#e5a345]"
              />
            </label>
          </div>

          {/* Touch Controls Mode */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/85">Mobile Touch Controls</span>
              <span className="text-[10px] text-white/50">
                {settings.touchControlsMode === 'auto'
                  ? 'Touchscreen Auto'
                  : settings.touchControlsMode === 'on'
                  ? 'Always On'
                  : 'Off'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#090b0f] p-1">
              {(
                [
                  ['auto', 'Auto'],
                  ['on', 'On'],
                  ['off', 'Off'],
                ] as [TouchControlsMode, string][]
              ).map(([val, label]) => (
                <button
                  key={val}
                  onClick={() => set('touchControlsMode', val)}
                  className={`rounded-md px-2.5 py-2 text-xs font-medium transition ${
                    settings.touchControlsMode === val
                      ? 'bg-[#e5a345] text-[#111317]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Fullscreen Mode */}
          <div className="flex flex-col justify-between space-y-2">
            <span className="text-xs font-semibold text-white/85">Display &amp; Fullscreen</span>
            {fullscreenSupported ? (
              <button
                onClick={onToggleFullscreen}
                className={`flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition ${
                  isFullscreen
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'border-white/15 bg-white/5 text-white hover:bg-white/12'
                }`}
              >
                {isFullscreen ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Exit Fullscreen
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Enter Fullscreen
                  </>
                )}
              </button>
            ) : (
              <div className="rounded-lg border border-white/10 bg-[#090b0f] px-3 py-2 text-[11px] text-white/50">
                Full-viewport mode active (browser fullscreen unavailable here)
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            {!fromTitle && (
              <>
                <button
                  onClick={() => {
                    onSave();
                    setSavedToast(true);
                    setTimeout(() => setSavedToast(false), 1800);
                  }}
                  className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white transition hover:bg-white/15"
                >
                  {savedToast ? 'Saved' : 'Save Progress'}
                </button>
                <button
                  onClick={onReturnTitle}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-white/65 transition hover:bg-white/10 hover:text-white"
                >
                  Return to Title
                </button>
              </>
            )}
          </div>
          <button
            onClick={onResume}
            className="rounded-lg bg-[#e5a345] px-5 py-2 text-xs font-semibold text-[#111317] transition hover:bg-[#f0b45a]"
          >
            {fromTitle ? 'Done' : 'Resume Game'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface InventoryWardrobeModalProps {
  hud: HudSnapshot;
  weaponAmmo: Record<WeaponId, { mag: number; reserve: number }>;
  appearance: CharacterAppearance;
  onSelectWeapon: (id: WeaponId) => void;
  onRefillAmmo: () => void;
  onUpdateAppearance: (next: CharacterAppearance) => void;
  onStartMission: (id: string) => void;
  onClose: () => void;
}

export function InventoryWardrobeModal({
  hud,
  weaponAmmo,
  appearance,
  onSelectWeapon,
  onRefillAmmo,
  onUpdateAppearance,
  onStartMission,
  onClose,
}: InventoryWardrobeModalProps) {
  const [tab, setTab] = useState<'weapons' | 'wardrobe' | 'missions'>('weapons');

  const setApp = <K extends keyof CharacterAppearance>(k: K, v: CharacterAppearance[K]) => {
    onUpdateAppearance({ ...appearance, [k]: v });
  };

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-3 sm:p-6">
      <div className="flex h-[88vh] w-full max-w-4xl flex-col rounded-xl border border-white/12 bg-[#101319] shadow-2xl sm:h-[82vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex flex-wrap items-center gap-3 sm:gap-6">
            <h2 className="font-display text-xl font-semibold tracking-wider text-[#f3eee4] sm:text-2xl">
              LOADOUT &amp; STYLE
            </h2>
            <div className="flex gap-1 rounded-lg bg-[#090b0f] p-1">
              {(
                [
                  ['weapons', 'Firearms'],
                  ['wardrobe', 'Wardrobe'],
                  ['missions', 'Missions'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition sm:px-3.5 ${
                    tab === key ? 'bg-[#e5a345] text-[#111317]' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <span className="font-mono-hud text-sm font-bold text-[#e5a345]">
              ${hud.money.toLocaleString()}
            </span>
            <button
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/75 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="ah-scroll flex-1 overflow-y-auto p-4 sm:p-6">
          {tab === 'weapons' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-white/60">
                  Select a firearm or use keys 1–5 in-game to swap instantly.
                </p>
                <button
                  onClick={onRefillAmmo}
                  disabled={hud.money < 450}
                  className="rounded-lg border border-[#e5a345]/40 bg-[#e5a345]/15 px-3.5 py-2 text-xs font-semibold text-[#e5a345] transition hover:bg-[#e5a345]/25 disabled:opacity-40"
                >
                  Refill All Ammunition ($450)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5">
                {WEAPON_ORDER.map((id, i) => {
                  const spec = WEAPONS[id];
                  const ammo = weaponAmmo[id];
                  const selected = hud.equippedWeapon === id;
                  return (
                    <button
                      key={id}
                      onClick={() => onSelectWeapon(id)}
                      className={`flex flex-col justify-between rounded-lg border p-4 text-left transition ${
                        selected
                          ? 'border-[#e5a345] bg-[#181c24]'
                          : 'border-white/10 bg-[#0b0d12] hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="text-[11px] text-white/45">
                            Slot {i + 1} · {spec.category}
                          </div>
                          <div className="mt-0.5 text-base font-semibold text-[#f3eee4]">
                            {spec.name}
                          </div>
                        </div>
                        <span className="font-mono-hud text-sm text-[#e5a345]">
                          {ammo.mag} / {ammo.reserve}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-white/60">{spec.description}</p>
                      <div className="mt-3 flex items-center gap-4 text-[11px] text-white/55">
                        <span>Damage {spec.damage * spec.pellets}</span>
                        <span>·</span>
                        <span>Rate {spec.fireRate}/s</span>
                        <span>·</span>
                        <span>Range {spec.range}m</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'wardrobe' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {/* Hair & Face */}
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-xs font-semibold text-white/85">Hairstyle</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['fade', 'Fade'],
                        ['slick', 'Slick'],
                        ['waves', 'Waves'],
                        ['buzz', 'Buzz'],
                      ] as [HairStyle, string][]
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        onClick={() => setApp('hairStyle', v)}
                        className={`rounded-md border px-2 py-2 text-xs font-medium ${
                          appearance.hairStyle === v
                            ? 'border-[#e5a345] bg-[#e5a345]/15 text-[#e5a345]'
                            : 'border-white/10 bg-[#0b0d12] text-white/70'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-white/85">Facial Hair</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['clean', 'Clean'],
                        ['stubble', 'Stubble'],
                        ['full', 'Full Beard'],
                      ] as [BeardStyle, string][]
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        onClick={() => setApp('beardStyle', v)}
                        className={`rounded-md border px-2 py-2 text-xs font-medium ${
                          appearance.beardStyle === v
                            ? 'border-[#e5a345] bg-[#e5a345]/15 text-[#e5a345]'
                            : 'border-white/10 bg-[#0b0d12] text-white/70'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-white/85">Skin Tone</div>
                  <div className="flex gap-2.5">
                    {SKIN_TONES.map((s) => (
                      <button
                        key={s.hex}
                        title={s.name}
                        onClick={() => setApp('skinTone', s.hex)}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          appearance.skinTone === s.hex ? 'border-[#e5a345] scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-white/85">Hair Color</div>
                  <div className="flex gap-2.5">
                    {HAIR_COLORS.map((h) => (
                      <button
                        key={h.hex}
                        title={h.name}
                        onClick={() => setApp('hairColor', h.hex)}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          appearance.hairColor === h.hex ? 'border-[#e5a345] scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: h.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Clothing & Accessories */}
              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-xs font-semibold text-white/85">Jacket &amp; Top</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['bomber', 'Bomber'],
                        ['blazer', 'Blazer'],
                        ['moto', 'Leather Moto'],
                        ['henley', 'Henley'],
                        ['overshirt', 'Overshirt'],
                      ] as [JacketStyle, string][]
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        onClick={() => setApp('jacketStyle', v)}
                        className={`rounded-md border px-2 py-2 text-xs font-medium ${
                          appearance.jacketStyle === v
                            ? 'border-[#e5a345] bg-[#e5a345]/15 text-[#e5a345]'
                            : 'border-white/10 bg-[#0b0d12] text-white/70'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2.5 flex gap-2.5">
                    {JACKET_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        title={c.name}
                        onClick={() => setApp('jacketColor', c.hex)}
                        className={`h-7 w-7 rounded-full border-2 transition ${
                          appearance.jacketColor === c.hex ? 'border-[#e5a345] scale-110' : 'border-white/20'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-semibold text-white/85">Trousers</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['indigo_jeans', 'Indigo Jeans'],
                        ['charcoal_chinos', 'Charcoal'],
                        ['sand_tailored', 'Sand Chinos'],
                      ] as [PantsStyle, string][]
                    ).map(([v, label]) => (
                      <button
                        key={v}
                        onClick={() => setApp('pantsStyle', v)}
                        className={`rounded-md border px-2 py-2 text-xs font-medium ${
                          appearance.pantsStyle === v
                            ? 'border-[#e5a345] bg-[#e5a345]/15 text-[#e5a345]'
                            : 'border-white/10 bg-[#0b0d12] text-white/70'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="mb-2 text-xs font-semibold text-white/85">Footwear</div>
                    <div className="flex flex-col gap-1.5">
                      {(
                        [
                          ['white_lowtops', 'White Low-Tops'],
                          ['cognac_boots', 'Cognac Boots'],
                          ['black_runners', 'Black Runners'],
                        ] as [ShoesStyle, string][]
                      ).map(([v, label]) => (
                        <button
                          key={v}
                          onClick={() => setApp('shoesStyle', v)}
                          className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium ${
                            appearance.shoesStyle === v
                              ? 'border-[#e5a345] bg-[#e5a345]/15 text-[#e5a345]'
                              : 'border-white/10 bg-[#0b0d12] text-white/70'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 text-xs font-semibold text-white/85">Accessories</div>
                    <div className="flex flex-col gap-1.5">
                      {(
                        [
                          ['none', 'None'],
                          ['aviators', 'Aviators'],
                          ['gold_chain', 'Gold Chain'],
                          ['both', 'Aviators & Chain'],
                        ] as [AccessoryStyle, string][]
                      ).map(([v, label]) => (
                        <button
                          key={v}
                          onClick={() => setApp('accessory', v)}
                          className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium ${
                            appearance.accessory === v
                              ? 'border-[#e5a345] bg-[#e5a345]/15 text-[#e5a345]'
                              : 'border-white/10 bg-[#0b0d12] text-white/70'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'missions' && (
            <div className="space-y-3">
              <div className="mb-2 flex items-center justify-between text-xs text-white/60">
                <span>Pick any Taxi or City job below to set your gold GPS route and checklist immediately.</span>
                <span>
                  Hidden Briefcases: {hud.collectiblesFound} / {hud.collectiblesTotal}
                </span>
              </div>
              {MISSIONS.map((m) => {
                const done = hud.missionsCompleted.includes(m.id);
                const active = hud.activeMissionTitle === m.title;
                return (
                  <div
                    key={m.id}
                    className="rounded-lg border border-white/10 bg-[#0b0d12] p-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="max-w-xl">
                        <div className="flex items-center gap-2 text-xs text-white/50">
                          {m.type === 'taxi' && (
                            <>
                              <span className="font-semibold text-[#eab308]">Easy Taxi Job</span>
                              <span>·</span>
                            </>
                          )}
                          <span>{m.district}</span>
                          <span>·</span>
                          <span className="font-mono-hud text-[#e5a345]">
                            +${m.reward.toLocaleString()}
                          </span>
                          {done && (
                            <>
                              <span>·</span>
                              <span className="text-[#4ca771]">Completed</span>
                            </>
                          )}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-[#f3eee4]">{m.title}</div>
                        <p className="mt-1 text-xs text-white/60">{m.description}</p>
                      </div>
                      <button
                        onClick={() => onStartMission(m.id)}
                        className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                          active
                            ? 'border border-[#e5a345]/50 bg-[#e5a345]/15 text-[#e5a345]'
                            : 'bg-[#e5a345] text-[#111317] hover:bg-[#f0b45a]'
                        }`}
                      >
                        {active ? 'Active' : done ? 'Replay' : 'Start & Route'}
                      </button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-white/8 pt-2.5 text-[11px] text-white/55">
                      {m.stages.map((st, sIdx) => (
                        <div key={sIdx} className="truncate">
                          <span className="font-mono-hud text-[#e5a345]">{sIdx + 1}.</span> {st.label}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface GarageModalProps {
  onSpawnVehicle: (cls: VehicleClass, color: string) => void;
  onClose: () => void;
}

export function GarageModal({ onSpawnVehicle, onClose }: GarageModalProps) {
  const selectable: VehicleClass[] = [
    'supercar',
    'coupe',
    'sedan',
    'muscle',
    'suv',
    'pickup',
    'motorcycle',
    'yacht',
    'helicopter',
  ];
  const [selectedClass, setSelectedClass] = useState<VehicleClass>('supercar');
  const [selectedColor, setSelectedColor] = useState<string>(VEHICLES.supercar.defaultColor);

  const spec = VEHICLES[selectedClass];

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/12 bg-[#101319] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5 sm:px-6 sm:py-4">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-wider text-[#f3eee4] sm:text-2xl">
              PRIVATE GARAGE &amp; HELIPORT
            </h2>
            <p className="text-xs text-white/55">
              Choose a vehicle, yacht, or helicopter with metallic finish for immediate delivery
            </p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/75 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="ah-scroll grid grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-5 md:gap-5 md:p-6">
          {/* Vehicle List */}
          <div className="grid grid-cols-2 gap-2.5 md:col-span-3">
            {selectable.map((cls) => {
              const v = VEHICLES[cls];
              const active = selectedClass === cls;
              return (
                <button
                  key={cls}
                  onClick={() => {
                    setSelectedClass(cls);
                    setSelectedColor(v.defaultColor);
                  }}
                  className={`rounded-lg border p-3 text-left transition ${
                    active
                      ? 'border-[#e5a345] bg-[#181c24]'
                      : 'border-white/10 bg-[#0b0d12] hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-semibold text-[#f3eee4]">{v.name}</div>
                  <div className="mt-0.5 text-[11px] text-white/50">{v.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* Paint & Specs */}
          <div className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#0b0d12] p-4 md:col-span-2">
            <div>
              <div className="text-base font-semibold text-[#f3eee4]">{spec.name}</div>
              <div className="text-xs text-white/50">{spec.subtitle}</div>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-white/60">Top Speed</span>
                  <span className="font-mono-hud text-white">
                    {Math.round(spec.maxSpeed * 3.6)} KM/H
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Acceleration</span>
                  <span className="font-mono-hud text-white">{spec.accel} m/s²</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/60">Handling Grip</span>
                  <span className="font-mono-hud text-white">{spec.grip.toFixed(1)}</span>
                </div>
              </div>

              <div className="mt-5">
                <div className="mb-2 text-xs font-semibold text-white/80">Metallic Paint</div>
                <div className="grid grid-cols-4 gap-2">
                  {VEHICLE_PAINTS.map((p) => (
                    <button
                      key={p.hex}
                      title={p.name}
                      onClick={() => setSelectedColor(p.hex)}
                      className={`flex h-8 items-center justify-center rounded-md border-2 transition ${
                        selectedColor === p.hex ? 'border-[#e5a345]' : 'border-white/15'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    >
                      {selectedColor === p.hex && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              onClick={() => onSpawnVehicle(selectedClass, selectedColor)}
              className="mt-6 w-full rounded-lg bg-[#e5a345] py-2.5 text-xs font-semibold text-[#111317] transition hover:bg-[#f0b45a]"
            >
              {selectedClass === 'helicopter'
                ? 'Deliver to Nearest Helipad & Fly'
                : selectedClass === 'yacht'
                ? 'Deliver to Marina Pier & Sail'
                : 'Deliver & Drive'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WastedModal({ onRespawn }: { onRespawn: () => void }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 p-6">
      <div className="w-full max-w-sm rounded-xl border border-red-500/30 bg-[#101319] p-6 text-center shadow-2xl">
        <ShieldAlert className="mx-auto h-10 w-10 text-[#d9483b]" />
        <h2 className="font-display mt-3 text-3xl font-bold tracking-wider text-[#f3eee4]">
          INCAPACITATED
        </h2>
        <p className="mt-2 text-xs text-white/60">
          Emergency response stabilized you at Sunset Bay Clinic (-$500 hospital fee).
        </p>
        <button
          onClick={onRespawn}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#e5a345] py-2.5 text-sm font-semibold text-[#111317] transition hover:bg-[#f0b45a]"
        >
          <RotateCcw className="h-4 w-4" />
          Return to Sunset Bay
        </button>
      </div>
    </div>
  );
}
