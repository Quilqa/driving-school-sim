import { CONFIG, type Gear } from '../config/GameConfig';
import { Transmission, type TransmissionInputs } from './Transmission';

/**
 * Vehicle dynamics for a front-wheel-drive automatic car.
 *
 * Implementation note (TRD §3.1): rather than pull in a heavy WASM physics
 * engine, we use a planar bicycle model with a 1-D rotational body. This gives
 * full control over the "training-realistic" feel the PRD asks for, runs on any
 * integrated GPU machine, and keeps the load to zero. The chassis body is
 * represented by position + heading + scalar speed (and a visual body-roll /
 * pitch that the renderer derives from accelerations).
 *
 * The state is fully serialisable (plain numbers) so the renderer can
 * interpolate between fixed steps (TRD §2.2) and so a future server could
 * replay it (roadmap stage 4).
 */
export interface VehicleState {
  x: number;
  y: number; // world-up; kept at 0 on the flat autodrome, here for future terrain
  z: number;
  heading: number; // yaw, radians; 0 = facing +X
  speed: number; // signed scalar along heading, m/s (+ forward)
  steerAngle: number; // current front-wheel angle, radians
  bodyRoll: number; // radians, derived from lateral accel (visual only)
  bodyPitch: number; // radians, derived from longitudinal accel (visual only)
  rpm: number;
  virtualGear: number; // 0-based index into gearRatios (for sound only)
}

export interface VehicleCommand {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1
  handbrake: boolean;
}

const G = 9.81;

export class VehicleDynamics {
  readonly state: VehicleState;
  readonly transmission = new Transmission();

  private prevLongAccel = 0;
  private steerTarget = 0;

  constructor(spawn: { x: number; y: number; z: number; heading: number }) {
    this.state = {
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      heading: spawn.heading,
      speed: 0,
      steerAngle: 0,
      bodyRoll: 0,
      bodyPitch: 0,
      rpm: 0,
      virtualGear: 0,
    };
  }

  get gear(): Gear {
    return this.transmission.current;
  }

  get speedKmh(): number {
    return Math.abs(this.state.speed) * 3.6;
  }

  get isMoving(): boolean {
    return Math.abs(this.state.speed) > 0.25;
  }

  reset(spawn: { x: number; y: number; z: number; heading: number }): void {
    const s = this.state;
    s.x = spawn.x;
    s.y = spawn.y;
    s.z = spawn.z;
    s.heading = spawn.heading;
    s.speed = 0;
    s.steerAngle = 0;
    s.bodyRoll = 0;
    s.bodyPitch = 0;
    s.rpm = 0;
    s.virtualGear = 0;
    this.transmission.reset('P');
  }

  /**
   * Advance one fixed physics step. `engineOn` and `handbrakeLatched` are the
   * latched states owned by the player controller; this function is pure given
   * those plus the command and the transmission request.
   */
  step(
    dt: number,
    cmd: VehicleCommand,
    shiftRequest: Gear | null,
    engineOn: boolean,
    handbrakeLatched: boolean,
  ): void {
    const s = this.state;
    const cfg = CONFIG.car;

    // --- Transmission (FSM) -------------------------------------------------
    const tInput: TransmissionInputs = {
      request: shiftRequest,
      brake: cmd.brake,
      speed: s.speed,
      engineOn,
    };
    const tState = this.transmission.step(tInput);

    // --- Steering (speed-sensitive) ----------------------------------------
    // Map input to a target wheel angle, narrowing the range with speed.
    const speedAbs = Math.abs(s.speed);
    const speedT = Math.min(1, speedAbs / 18); // fully narrowed by ~65 km/h
    const maxAngle = cfg.maxSteerAngle - (cfg.maxSteerAngle - cfg.minSteerAngle) * speedT;
    this.steerTarget = cmd.steer * maxAngle;

    const steerRate = cmd.steer === 0 ? cfg.steerReturn : cfg.steerSpeed;
    s.steerAngle = approach(s.steerAngle, this.steerTarget, steerRate * dt);
    // NOTE: do NOT mirror the steer angle when reversing. In the kinematic
    // bicycle model the signed speed `v` already carries the direction, so
    // steering right makes the nose go right in Drive and the tail go right in
    // Reverse — exactly like a real car (top of the wheel and top of the boot
    // move the same way). Mirroring delta here double-negates and flips it.

    // --- Longitudinal forces (all in Newtons) -----------------------------
    let driveForce = 0;
    const direction = this.transmission.directionSign;

    if (engineOn && this.transmission.drives) {
      if (this.transmission.current === 'D') {
        // Throttle force + АКПП idle creep.
        driveForce = cmd.throttle * cfg.maxThrottleForce + cfg.idleCreep;
        if (s.speed > cfg.maxSpeedForward) driveForce = 0;
      } else if (this.transmission.current === 'R') {
        driveForce = -(cmd.throttle * cfg.maxReverseForce);
        if (s.speed < -cfg.maxSpeedReverse) driveForce = 0;
      }
    }

    // Park pawl locks the wheels.
    if (this.transmission.wheelsLocked) {
      s.speed = 0;
    }

    // Braking — service brake opposes motion.
    let brakeForce = 0;
    if (cmd.brake > 0 && !this.transmission.wheelsLocked) {
      // Cap deceleration to ~14 m/s² so braking feels progressive.
      const maxDecel = 14;
      const requestedForce = cfg.brakingForce * cmd.brake;
      const requestedDecel = requestedForce / cfg.mass;
      const decel = Math.min(requestedDecel, maxDecel);
      const effectiveForce = decel * cfg.mass;
      brakeForce = -Math.sign(s.speed || (direction >= 0 ? 1 : -1)) * effectiveForce;
      // Snap to rest when slow + braking, to avoid jitter around zero.
      if (Math.abs(s.speed) < 0.35 && cmd.brake > 0.2) {
        s.speed = 0;
        brakeForce = 0;
      }
    }

    // Handbrake — latched parking brake (holds car) OR rear-axis braking on the move.
    let handbrakeForce = 0;
    if (handbrakeLatched) {
      if (Math.abs(s.speed) < 1.2) {
        s.speed = 0; // holds the car stationary
      } else {
        handbrakeForce = -Math.sign(s.speed) * cfg.handbrakeForce;
      }
    } else if (cmd.handbrake && Math.abs(s.speed) > 0.3) {
      // Held (not latched) while moving: sharp rear-axis braking (PRD §5.1).
      handbrakeForce = -Math.sign(s.speed) * cfg.handbrakeForce * 0.7;
    }

    // Rolling resistance + aero drag always oppose motion (N).
    const rolling = cfg.rollingResistance * cfg.mass * G * Math.sign(s.speed);
    const drag = cfg.dragCoeff * s.speed * Math.abs(s.speed);

    const longForce = driveForce + brakeForce + handbrakeForce - rolling - drag;
    // a = F / m  (proper Newton's second law).
    const longAccel = longForce / cfg.mass;

    // Integrate speed, clamp to the safe range.
    s.speed += longAccel * dt;
    if (Math.abs(s.speed) < 0.04 && cmd.throttle === 0 && cmd.brake === 0 && !handbrakeLatched) {
      s.speed = 0; // settle on flat ground
    }
    s.speed = clamp(s.speed, -cfg.maxSpeedReverse * 1.05, cfg.maxSpeedForward * 1.05);

    // --- Kinematic bicycle integration -------------------------------------
    // Rear-axle-centred kinematic model. The signed speed `v` makes the heading
    // rate flip naturally between Drive and Reverse, so the same steering input
    // turns the nose right in D and the tail right in R (real-car behaviour).
    const v = s.speed;
    const delta = s.steerAngle;
    // Negated so that steering right (delta > 0) curves the car to the driver's
    // right in Drive with the +Z-forward / heading-from-+Z convention above.
    const angularVel = -(v / cfg.wheelBase) * Math.tan(delta);
    s.heading += angularVel * dt;

    // Heading convention (Three.js): the car mesh faces local +Z, so we treat
    // `heading` as a yaw around +Y measured from +Z. Forward unit vector is
    // (sin h, 0, cos h). This matches rotation.y applied to a +Z-facing mesh.
    const fwdX = Math.sin(s.heading);
    const fwdZ = Math.cos(s.heading);
    s.x += v * fwdX * dt;
    s.z += v * fwdZ * dt;

    // --- Visual body attitude (roll/pitch from accelerations) --------------
    // Critically-damped springs toward the steady-state tilt for the current
    // acceleration, so the chassis leans naturally rather than snapping.
    const targetRoll = clamp(-angularVel * v * 0.06, -0.07, 0.07);
    const targetPitch = clamp((this.prevLongAccel - longAccel) * 0.012, -0.05, 0.05);
    s.bodyRoll = approach(s.bodyRoll, targetRoll, 8 * dt);
    s.bodyPitch = approach(s.bodyPitch, targetPitch, 8 * dt);
    this.prevLongAccel = longAccel;

    // --- Virtual RPM / gear (sound + HUD only) -----------------------------
    this.updateRpm(engineOn, cmd.throttle);

    // Touch the unused transition result so the field is observable if needed.
    void tState;
  }

  private updateRpm(engineOn: boolean, throttle: number): void {
    const cfg = CONFIG.car;
    const s = this.state;
    if (!engineOn) {
      s.rpm = approach(s.rpm, 0, 2500);
      s.virtualGear = 0;
      return;
    }
    const speedAbs = Math.abs(s.speed);
    // Choose a virtual gear based on speed so RPM dips on "upshifts".
    const ratios = cfg.gearRatios;
    let gear = 0;
    const thresholds = [0, 8, 16, 24, 32];
    for (let i = 0; i < thresholds.length; i++) {
      if (speedAbs >= thresholds[i]) gear = i;
    }
    s.virtualGear = Math.min(gear, ratios.length - 1);

    const wheelRps = speedAbs / (2 * Math.PI * cfg.wheelRadius);
    const baseRpm = wheelRps * ratios[s.virtualGear] * 60;
    const targetRpm =
      this.transmission.drives || throttle > 0
        ? clamp(baseRpm + throttle * 900, cfg.idleRpm, cfg.maxRpm)
        : cfg.idleRpm;
    s.rpm = approach(s.rpm, targetRpm, 8000);
  }
}

function approach(current: number, target: number, maxDelta: number): number {
  const d = target - current;
  if (Math.abs(d) <= maxDelta) return target;
  return current + Math.sign(d) * maxDelta;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
