/**
 * Central tunable configuration. Per TRD §3.2 and §15 — all physics/world params
 * are externalised so the instructor can calibrate iteratively.
 */

/** Logical gear selection for the automatic transmission FSM (TRD §3.3). */
export type Gear = 'P' | 'R' | 'N' | 'D';

/** Camera rig modes (TRD §5). `map` is a top-down overview of the whole lot. */
export type CameraMode = 'first' | 'third' | 'map';

/** Semantic road-sign types (TRD §6.3). Decorative in MVP, semantic for future scoring. */
export type SignType =
  | 'stop'
  | 'priority' // главная дорога
  | 'yield' // уступи дорогу
  | 'one_way' // одностороннее движение
  | 'no_entry' // въезд запрещён
  | 'speed_limit_40'
  | 'speed_limit_60'
  | 'speed_limit_90';

export const CONFIG = {
  loop: {
    physicsHz: 60,
    maxSubSteps: 5,
  },

  // metres, seconds, etc. All SI.
  car: {
    // Chassis dimensions
    length: 4.3,
    width: 1.9,
    height: 1.45,
    wheelBase: 2.6, // distance between front & rear axles
    trackWidth: 1.6, // distance between left & right wheels
    wheelRadius: 0.34,
    wheelWidth: 0.22,
    mass: 1300, // kg (informational; used for inertia scaling)

    centreOfMassHeight: 0.55,

    // Longitudinal dynamics
    maxThrottleForce: 5600, // N at the contact patch (drive force in D)
    maxReverseForce: 3000, // N in R
    maxSpeedForward: 38, // m/s (~137 km/h)
    maxSpeedReverse: 6, // m/s
    brakingForce: 9500, // N total braking when pedal fully pressed
    handbrakeForce: 5200, // N on rear axle
    rollingResistance: 0.018, // dimensionless coefficient
    dragCoeff: 0.42, // aerodynamic drag area*coefficient
    idleCreep: 220, // N idle creep force in D (АКПП «ползёт»)

    // Lateral / steering (bicycle model)
    maxSteerAngle: 0.55, // rad at standstill (~31°)
    minSteerAngle: 0.12, // rad at high speed (~7°)
    steerSpeed: 2.4, // how fast the wheel turns toward target (1/s)
    steerReturn: 3.6, // how fast it returns to centre (1/s)
    corneringStiffness: 52000, // N/rad tyre lateral stiffness per axle
    rearBrakeBias: 0.42, // fraction of brake force on rear axle

    // Virtual gear ratios (only for sound/RPM, no physical effect per TRD §3.3)
    gearRatios: [3.4, 2.0, 1.35, 1.0, 0.8], // 5 virtual forward gears
    idleRpm: 750,
    maxRpm: 6500,
  },

  input: {
    keyboard: {
      throttle: ['KeyW', 'ArrowUp'],
      brake: ['KeyS', 'ArrowDown'],
      steerLeft: ['KeyA', 'ArrowLeft'],
      steerRight: ['KeyD', 'ArrowRight'],
      gearP: ['Digit1', 'KeyP'],
      gearR: ['Digit2', 'KeyR'],
      gearN: ['Digit3', 'KeyN'],
      gearD: ['Digit4'],
      handbrake: ['Space'],
      seatbelt: ['KeyB'],
      engine: ['KeyE'],
      cycleCamera: ['KeyC'],
      toggleMap: ['KeyM'],
      lookLeft: ['KeyQ'],
      lookRight: ['KeyX'],
      lookBack: ['KeyV'],
      resetLook: ['KeyZ'],
      toggleHelp: ['KeyH'],
      toggleLeftSignal: ['BracketLeft'],
      toggleRightSignal: ['BracketRight'],
    },
  },

  transmission: {
    shiftSpeedTolerance: 0.4, // |v| < this counts as "stopped" for shift locks (m/s)
  },

  trafficLight: {
    // seconds per phase (TRD §6.4 cycle: red -> red+yellow -> green -> yellow -> red)
    red: 6,
    redYellow: 1.2,
    green: 6,
    yellow: 2,
  },

  barrier: {
    cycleOpen: 7,
    cycleClosed: 4,
  },

  npc: {
    cruiseSpeed: 8.5, // m/s
    brakeDistance: 14, // distance to obstacle at which NPC brakes
    stopDistance: 5, // distance at which NPC fully stops
  },

  camera: {
    fov: 62,
    near: 0.1,
    far: 600,
    // First-person camera offset relative to chassis (driver's head)
    firstPerson: { x: -0.4, y: 1.05, z: 0.15 },
    // Third-person camera offset relative to chassis
    thirdPerson: { x: 0, y: 3.2, z: -7 },
    thirdPersonLerp: 6,
    headTurnSpeed: 4.5,
    maxHeadYaw: 1.4, // rad (~80°)
    maxHeadYawBack: 3.0, // look-back allows going past 90°
    maxHeadPitch: 0.4,
  },

  mirrors: {
    resolutionScale: 0.25,
    frameSkip: 2, // render mirrors every Nth frame
    fov: 55,
  },

  render: {
    pixelRatioCap: 1.75,
    maxAnisotropy: 8,
  },

  audio: {
    master: 0.6,
  },
} as const;

/** Layout of the autodrome (TRD §5.3). All units metres. Resolved after CONFIG. */
const loopCenterB = 26; // half-width
const loopRadius = 20; // corner radius
export const TRACK = {
  loopWidth: 8, // road width
  loopCenterA: 40, // half-length of straight section
  loopCenterB,
  loopRadius,
  parkingRows: 4,
  parkingSlotsPerRow: 4,
  parkingSlotWidth: 2.6,
  parkingSlotDepth: 5.2,
  // Spawn on the top start straight, facing +X (heading = π/2 in +Z-forward convention).
  spawn: { x: -40, y: 0, z: -42, heading: Math.PI / 2 },
} as const;

export type AppConfig = typeof CONFIG;
export type AppConfigTrack = typeof TRACK;
