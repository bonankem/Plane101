export type AircraftId = 'skyhawk' | 'baron' | 'falcon' | 'airliner' | 'cyberjet' | 'custom';

export type WeatherId = 'clear' | 'crosswind' | 'fog' | 'storm' | 'blizzard' | 'dusk';

export type SceneId = 'city' | 'alpine' | 'canyon' | 'island' | 'arctic';

export type TimeOfDay = 'day' | 'dusk' | 'night';

export type CameraViewMode = 'cockpit' | 'chase' | 'orbit' | 'wingman';

export type SpawnLocation = 'runway' | 'approach' | 'cruise' | 'apron_gate' | 'race_grid';

export type FlightMode = 'passenger' | 'cruise' | 'race' | 'dogfight';

export type PassengerPhase = 'taxi_to_gate' | 'boarding' | 'enroute' | 'completed';

export interface CustomAircraftMeta {
  name: string;
  fileName: string;
  objectUrl: string;
  yawOffsetDeg: number;
}

export interface AiPlaneSnapshot {
  id: string;
  callsign: string;
  x: number;
  y: number;
  z: number;
  headingDeg: number;
  isRacer: boolean;
  gatesCleared: number;
  finished: boolean;
  /** Enemy fighter (Dogfight mode) */
  hostile?: boolean;
}

export interface SceneSpec {
  id: SceneId;
  name: string;
  subtitle: string;
  description: string;
  airportName: string;
  destAirportName: string;
}

export interface AircraftSpec {
  id: AircraftId;
  /** Reuse another aircraft's procedural model, audio and handling class. */
  base?: AircraftId;
  name: string;
  code: string;
  category: string;
  /** Pilot grade (1-5) required to fly this aircraft */
  grade: number;
  /** Crew + passenger seats */
  seats: number;
  description: string;
  engineType: 'prop' | 'twin-prop' | 'jet' | 'twin-jet';
  massKg: number;
  maxThrust: number;
  afterburnerMultiplier: number;
  wingArea: number;
  maxLiftCoeff: number;
  baseDragCoeff: number;
  stallSpeedMs: number;
  maxSpeedMs: number;
  pitchRate: number;
  rollRate: number;
  yawRate: number;
  stability: number;
  cockpitEyeOffset: [number, number, number];
  chaseDistance: number;
  chaseHeight: number;
  wingmanOffset: [number, number, number];
  primaryColor: string;
  accentColor: string;
}

export interface WeatherPreset {
  id: WeatherId;
  name: string;
  summary: string;
  skyTopColor: string;
  skyHorizonColor: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  windSpeedKts: number;
  windDirectionDeg: number;
  gustStrength: number;
  turbulence: number;
  precipitation: 'none' | 'rain' | 'snow';
  precipitationDensity: number;
  lightning: boolean;
  icingDragMultiplier: number;
  cloudCoverage: number;
  cloudTint: string;
  runwayLightsOn: boolean;
  ambientTempC: number;
}

export interface FlightTelemetry {
  airspeedKts: number;
  groundSpeedKts: number;
  altitudeFt: number;
  aglFt: number;
  verticalSpeedFpm: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  throttlePct: number;
  flapsDeg: number;
  gearDown: boolean;
  brakesOn: boolean;
  onGround: boolean;
  isStalling: boolean;
  overspeed: boolean;
  gForce: number;
  aoaDeg: number;
  hullHealth: number;
  lastDamageReason: string;
  damageTimestamp: number;
  crashed: boolean;
  crashReason: string;
  onRunway: boolean;
  onDestRunway: boolean;
  windCrossKts: number;
  windHeadKts: number;
  waypointsCleared: number;
  totalWaypoints: number;
  runwayDistNm: number;
  destDistNm: number;
  destBearingDeg: number;
  gateDistMeters: number;
  gateBearingDeg: number;
  passengerPhase: PassengerPhase;
  passengersBoarded: number;
  passengersTotal: number;
  boardingProgress: number;
  raceRank: number;
  raceTotalRacers: number;
  raceTimeSec: number;
  raceFinished: boolean;
  raceFinishRank: number | null;
  playerX: number;
  playerZ: number;
  aiPlanes: AiPlaneSnapshot[];
  lastLandingGrade: LandingEvaluation | null;
  combat?: CombatTelemetry;
  fuelPct: number;
  fuelKg: number;
  engineFailed: boolean;
  autopilotOn: boolean;
}

export interface CombatTarget {
  /** Normalised screen position (0..1) */
  x: number;
  y: number;
  distM: number;
  hp: number;
  locked: boolean;
  /** Target is behind the camera or outside the view */
  offscreen: boolean;
  callsign: string;
}

export interface CombatTelemetry {
  wave: number;
  totalWaves: number;
  enemiesLeft: number;
  kills: number;
  missiles: number;
  rounds: number;
  lock: 'none' | 'locking' | 'locked';
  lockProgress: number;
  targets: CombatTarget[];
  won: boolean;
  timeSec: number;
  /** Seconds until the next wave spawns (0 when none pending) */
  nextWaveIn: number;
  /** Countermeasures left */
  flares: number;
  /** Enemy radar lock / incoming missile state */
  warning: 'none' | 'radar' | 'missile';
  threatDistM: number;
  threatEtaSec: number;
  /** Bearing of the nearest incoming missile relative to the nose (-180..180, + = right) */
  threatBearingDeg: number;
}

export interface LandingEvaluation {
  id: number;
  grade: 'Butter' | 'Smooth' | 'Firm' | 'Hard' | 'Bounce';
  verticalSpeedFpm: number;
  onRunway: boolean;
  aircraftName: string;
  weatherName: string;
  sceneName: string;
  timestamp: number;
}

export interface FlightControlInput {
  pitch: number; // -1 (nose down) to +1 (nose up)
  roll: number;  // -1 (left wing down) to +1 (right wing down)
  yaw: number;   // -1 (left rudder) to +1 (right rudder)
  throttle: number; // 0 to 1
  gearDown: boolean;
  flapsIndex: number; // 0 -> 0 deg, 1 -> 15 deg, 2 -> 30 deg
  brakes: boolean;
}
