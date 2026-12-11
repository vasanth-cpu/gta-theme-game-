export type TimeOfDayPreset = 'sunset' | 'day' | 'night';
export type WeatherPreset = 'clear' | 'cloudy' | 'rain';
export type GamePhase = 'title' | 'playing' | 'paused' | 'inventory' | 'garage' | 'map' | 'wasted';

export type WeaponId = 'pistol' | 'revolver' | 'smg' | 'rifle' | 'shotgun';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  category: string;
  damage: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  spread: number;
  pellets: number;
  range: number;
  twoHanded: boolean;
  recoil: number;
  description: string;
}

export interface WeaponInventoryItem {
  id: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
}

export type VehicleClass =
  | 'supercar'
  | 'coupe'
  | 'sedan'
  | 'muscle'
  | 'suv'
  | 'pickup'
  | 'motorcycle'
  | 'police'
  | 'yacht'
  | 'helicopter';

export interface VehicleSpec {
  id: VehicleClass;
  name: string;
  subtitle: string;
  maxSpeed: number; // m/s (1 m/s = 3.6 km/h)
  accel: number;
  brake: number;
  turnSpeed: number;
  grip: number;
  length: number;
  width: number;
  height: number;
  defaultColor: string;
  mass: number;
}

export type HairStyle = 'slick' | 'fade' | 'waves' | 'buzz';
export type BeardStyle = 'clean' | 'stubble' | 'full';
export type JacketStyle = 'bomber' | 'blazer' | 'moto' | 'henley' | 'overshirt';
export type PantsStyle = 'indigo_jeans' | 'charcoal_chinos' | 'sand_tailored';
export type ShoesStyle = 'white_lowtops' | 'cognac_boots' | 'black_runners';
export type AccessoryStyle = 'none' | 'aviators' | 'gold_chain' | 'both';
export type TouchControlsMode = 'auto' | 'on' | 'off';

export interface CharacterAppearance {
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  beardStyle: BeardStyle;
  jacketStyle: JacketStyle;
  jacketColor: string;
  pantsStyle: PantsStyle;
  shoesStyle: ShoesStyle;
  accessory: AccessoryStyle;
}

export interface GameSettings {
  timePreset: TimeOfDayPreset;
  dynamicTime: boolean;
  weather: WeatherPreset;
  dynamicWeather: boolean;
  cameraDistance: number; // 3.5 to 9.5
  mouseSensitivity: number; // 0.4 to 2.0
  masterVolume: number; // 0 to 1
  musicEnabled: boolean;
  shadowsEnabled: boolean;
  touchControlsMode: TouchControlsMode;
}

export interface RoutePoint {
  x: number;
  z: number;
}

export interface MissionStage {
  label: string;
  hint: string;
  targetPos?: { x: number; z: number };
  kind: 'goto' | 'eliminate' | 'steal_car' | 'escape_wanted' | 'race_checkpoints' | 'enter_car';
  radius?: number;
}

export interface MissionObjective {
  id: string;
  title: string;
  description: string;
  district: string;
  reward: number;
  type: 'taxi' | 'delivery' | 'heist' | 'race' | 'ambush' | 'finale';
  startPos: { x: number; z: number };
  stages: MissionStage[];
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'mission' | 'garage' | 'boutique' | 'gas' | 'police' | 'enemy' | 'collectible' | 'vehicle' | 'objective' | 'helipad';
  color?: string;
}

export interface HelipadZone {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface TouchInputState {
  moveX: number; // -1..1 (strafe / steer)
  moveY: number; // -1..1 (forward / throttle)
  sprint: boolean;
  jump: boolean;
  shoot: boolean;
  heliAscend: boolean;
  heliDescend: boolean;
  heliBoost: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  health: number;
  maxHealth: number;
  armor: number;
  money: number;
  wantedLevel: number; // 0 to 5
  wantedCooldownProgress: number; // 0 to 1 when evading
  policeSearching: boolean;
  inVehicle: boolean;
  isHelicopter: boolean;
  vehicleName: string;
  vehicleColor: string;
  vehicleSpeedKmh: number;
  vehicleHealth: number;
  headlightsOn: boolean;
  altitudeMeters: number;
  rotorRpm: number;
  heliLandedSafe: boolean;
  heliNearestPad: string | null;
  equippedWeapon: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
  isReloading: boolean;
  reloadProgress: number;
  interactPrompt: string | null;
  interactKind: 'vehicle' | 'garage' | 'boutique' | 'mission' | 'gas' | 'seat' | null;
  activeMissionId: string | null;
  activeMissionTitle: string | null;
  activeStageIndex: number;
  activeStageTotal: number;
  activeObjectiveText: string | null;
  activeObjectiveHint: string | null;
  activeObjectiveDistance: number | null;
  gpsRoute: RoutePoint[];
  gpsInstruction: string | null;
  districtName: string;
  timeOfDayLabel: string;
  weatherLabel: string;
  collectiblesFound: number;
  collectiblesTotal: number;
  missionsCompleted: string[];
  bannerTitle: string | null;
  bannerSubtitle: string | null;
  hitmarkerActive: boolean;
  damageFlash: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  pointerLocked: boolean;
  nearGarageIndex: number;
}

export interface SavedGameState {
  money: number;
  appearance: CharacterAppearance;
  settings: GameSettings;
  completedMissions: string[];
  collectedIds: number[];
  favoriteVehicle: VehicleClass;
  favoriteVehicleColor: string;
  weaponAmmo: Record<WeaponId, { mag: number; reserve: number }>;
}
