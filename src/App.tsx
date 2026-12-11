import { useEffect, useRef, useState } from 'react';
import { CityMapModal } from './components/CityMapModal';
import { GameHud } from './components/GameHud';
import {
  GarageModal,
  InventoryWardrobeModal,
  PauseSettingsModal,
  TitleOverlay,
  WastedModal,
} from './components/Modals';
import { DEFAULT_APPEARANCE, DEFAULT_SETTINGS, WEAPONS } from './game/constants';
import { AfterhoursEngine } from './game/engine';
import type { CharacterAppearance, GameSettings, HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  health: 100,
  maxHealth: 100,
  armor: 50,
  money: 4500,
  wantedLevel: 0,
  wantedCooldownProgress: 0,
  policeSearching: false,
  inVehicle: false,
  vehicleName: '',
  vehicleColor: '#c9562b',
  vehicleSpeedKmh: 0,
  vehicleHealth: 100,
  headlightsOn: false,
  equippedWeapon: 'pistol',
  ammoInMag: WEAPONS.pistol.magSize,
  reserveAmmo: 90,
  isReloading: false,
  reloadProgress: 0,
  interactPrompt: null,
  interactKind: null,
  activeMissionId: null,
  activeMissionTitle: null,
  activeStageIndex: 0,
  activeStageTotal: 0,
  activeObjectiveText: null,
  activeObjectiveHint: null,
  activeObjectiveDistance: null,
  gpsRoute: [],
  gpsInstruction: null,
  districtName: 'Oceanfront Boulevard',
  timeOfDayLabel: 'Golden Hour',
  weatherLabel: 'Clear',
  collectiblesFound: 0,
  collectiblesTotal: 12,
  missionsCompleted: [],
  bannerTitle: null,
  bannerSubtitle: null,
  hitmarkerActive: false,
  damageFlash: 0,
  playerX: -61,
  playerZ: -22,
  playerYaw: 0,
  blips: [],
  pointerLocked: false,
  nearGarageIndex: -1,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AfterhoursEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [hasSave, setHasSave] = useState(false);
  const [settingsOpenFromTitle, setSettingsOpenFromTitle] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [appearance, setAppearance] = useState<CharacterAppearance>(DEFAULT_APPEARANCE);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    if (!mountRef.current) return;
    const engine = new AfterhoursEngine(mountRef.current, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    setHasSave(engine.hasSaveData());
    setSettings(engine.getSettings());
    setAppearance(engine.getAppearance());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const engine = engineRef.current;

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-[#08090c]">
      {/* Strictly locked 16:9 Horizontal Landscape Viewport */}
      <div className="landscape-stage">
        {/* Isolated WebGL mount container */}
        <div ref={mountRef} className="h-full w-full" />

        {/* Title Screen over live Golden-Hour Coastline */}
        {hud.phase === 'title' && !settingsOpenFromTitle && (
          <TitleOverlay
            hasSave={hasSave}
            onContinue={() => engine?.continueGame()}
            onNewGame={() => {
              engine?.startNewGame();
              setHasSave(true);
            }}
            onOpenSettings={() => setSettingsOpenFromTitle(true)}
          />
        )}

        {/* Settings opened from Title Screen */}
        {hud.phase === 'title' && settingsOpenFromTitle && (
          <PauseSettingsModal
            settings={settings}
            fromTitle={true}
            onUpdateSettings={(next) => {
              setSettings(next);
              engine?.updateSettings(next);
            }}
            onResume={() => setSettingsOpenFromTitle(false)}
            onSave={() => engine?.saveGame()}
            onReturnTitle={() => setSettingsOpenFromTitle(false)}
          />
        )}

        {/* Active Gameplay HUD */}
        <GameHud
          hud={hud}
          muted={muted}
          onToggleMute={() => {
            if (engine) setMuted(engine.toggleMute());
          }}
          onOpenPause={() => engine?.setPhase('paused')}
          onOpenMap={() => engine?.setPhase('map')}
        />

        {/* Pause & Settings Menu */}
        {hud.phase === 'paused' && (
          <PauseSettingsModal
            settings={settings}
            fromTitle={false}
            onUpdateSettings={(next) => {
              setSettings(next);
              engine?.updateSettings(next);
            }}
            onResume={() => engine?.setPhase('playing')}
            onSave={() => {
              engine?.saveGame();
              setHasSave(true);
            }}
            onReturnTitle={() => {
              engine?.saveGame();
              setHasSave(true);
              engine?.setPhase('title');
            }}
          />
        )}

        {/* Inventory, Wardrobe & Missions Modal */}
        {hud.phase === 'inventory' && engine && (
          <InventoryWardrobeModal
            hud={hud}
            weaponAmmo={engine.getWeaponAmmo()}
            appearance={appearance}
            onSelectWeapon={(w) => engine.selectWeapon(w)}
            onRefillAmmo={() => engine.refillAllAmmo()}
            onUpdateAppearance={(next) => {
              setAppearance(next);
              engine.updateAppearance(next);
            }}
            onStartMission={(id) => engine.startMissionById(id)}
            onClose={() => engine.setPhase('playing')}
          />
        )}

        {/* Garage Vehicle Selector */}
        {hud.phase === 'garage' && engine && (
          <GarageModal
            onSpawnVehicle={(cls, col) => engine.spawnGarageVehicle(cls, col)}
            onClose={() => engine.setPhase('playing')}
          />
        )}

        {/* Full Interactive City Map & Mission Guide */}
        {hud.phase === 'map' && engine && (
          <CityMapModal
            hud={hud}
            onStartMission={(id) => engine.startMissionById(id)}
            onAbandonMission={() => engine.abandonMission()}
            onClose={() => engine.setPhase('playing')}
          />
        )}

        {/* Downed / Wasted Respawn */}
        {hud.phase === 'wasted' && engine && (
          <WastedModal onRespawn={() => engine.respawnPlayer(true)} />
        )}
      </div>
    </div>
  );
}
