import { Euler, Group, MathUtils, Mesh, Quaternion, Vector3 } from 'three';
import { CONFIG } from '../config/GameConfig';
import { VehicleDynamics } from '../physics/VehicleDynamics';
import { MeshFactory } from '../render/MeshFactory';

/**
 * The player-controlled car (TRD §entities/PlayerCar).
 *
 * Owns its {@link VehicleDynamics} simulation state and the visual mesh from
 * {@link MeshFactory}. Each render frame it interpolates the displayed pose
 * between the two latest fixed-step snapshots (TRD §2.2 interpolation) and
 * drives the visual frills: wheel spin/steer, brake/reverse/signal lights,
 * body roll/pitch.
 */
interface PoseSnapshot {
  x: number;
  z: number;
  heading: number;
  roll: number;
  pitch: number;
}

export class PlayerCar {
  readonly dynamics: VehicleDynamics;
  readonly root: Group;

  private readonly wheels: Mesh[];
  private readonly frontPivots: Group[];
  private readonly brakeLights: Mesh[];
  private readonly reverseLights: Mesh[];
  private readonly signalLeft: Mesh[];
  private readonly signalRight: Mesh[];

  private prevPose: PoseSnapshot;
  private currPose: PoseSnapshot;
  private wheelSpin = 0;
  private leftSignalOn = false;
  private rightSignalOn = false;
  private signalPhase = 0;

  constructor(factory: MeshFactory, spawn: { x: number; y: number; z: number; heading: number }) {
    this.dynamics = new VehicleDynamics(spawn);
    const car = factory.buildCar({ bodyColor: 0x2f6fed, isPlayer: true });
    this.root = car.root;
    this.wheels = car.wheels;
    this.frontPivots = car.frontWheelPivots;
    this.brakeLights = car.brakeLightMeshes;
    this.reverseLights = car.reverseLightMeshes;
    this.signalLeft = car.signalLeftMeshes;
    this.signalRight = car.signalRightMeshes;

    const s = this.dynamics.state;
    this.prevPose = this.currPose = { x: s.x, z: s.z, heading: s.heading, roll: 0, pitch: 0 };
    this.applyPose(this.currPose, 1);
  }

  /** Reset the car to a spawn pose (used on game restart). */
  reset(spawn: { x: number; y: number; z: number; heading: number }): void {
    this.dynamics.reset(spawn);
    const s = this.dynamics.state;
    this.prevPose = this.currPose = { x: s.x, z: s.z, heading: s.heading, roll: 0, pitch: 0 };
    this.wheelSpin = 0;
    this.leftSignalOn = false;
    this.rightSignalOn = false;
    this.isBrakingNow = false;
    this.applyPose(this.currPose, 1);
  }

  /** Called after a fixed physics step to latch the latest pose for interpolation. */
  captureStep(): void {
    const s = this.dynamics.state;
    this.prevPose = this.currPose;
    this.currPose = {
      x: s.x,
      z: s.z,
      heading: s.heading,
      roll: s.bodyRoll,
      pitch: s.bodyPitch,
    };
  }

  /** Smoothly advance the displayed visuals; alpha ∈ [0,1) interpolates poses. */
  renderUpdate(alpha: number, realDt: number): void {
    // Shortest-arc interpolation for heading.
    const yaw = lerpAngle(this.prevPose.heading, this.currPose.heading, alpha);
    const pose: PoseSnapshot = {
      x: MathUtils.lerp(this.prevPose.x, this.currPose.x, alpha),
      z: MathUtils.lerp(this.prevPose.z, this.currPose.z, alpha),
      heading: yaw,
      roll: MathUtils.lerp(this.prevPose.roll, this.currPose.roll, alpha),
      pitch: MathUtils.lerp(this.prevPose.pitch, this.currPose.pitch, alpha),
    };
    this.applyPose(pose, alpha);

    // Wheel spin derived from speed.
    const v = this.dynamics.state.speed;
    this.wheelSpin += (v / CONFIG.car.wheelRadius) * realDt;
    for (const w of this.wheels) {
      w.rotation.x = this.wheelSpin;
    }
    // Front wheel visual steer.
    const steer = this.dynamics.state.steerAngle;
    for (const p of this.frontPivots) p.rotation.y = steer;

    // Lights: brake lights glow when the car is moving forward (or reverse lights for reverse).
    const braking = this.isBrakingNow && Math.abs(v) > 0.05;
    for (const bl of this.brakeLights) {
      (bl.material as unknown as { emissiveIntensity: number }).emissiveIntensity = braking ? 1.4 : 0.3;
    }
    const reversing = this.dynamics.gear === 'R' && v < -0.1;
    for (const rl of this.reverseLights) {
      (rl.material as unknown as { emissiveIntensity: number }).emissiveIntensity = reversing ? 1.0 : 0;
    }

    // Turn signal blinking (self-cancelling above ~25 km/h, like a real stalk).
    this.signalPhase += realDt;
    const blink = Math.sin(this.signalPhase * 8) > 0;
    if (Math.abs(this.dynamics.state.speed) > 8) {
      this.leftSignalOn = false;
      this.rightSignalOn = false;
    }
    for (const s of this.signalLeft) {
      (s.material as unknown as { emissiveIntensity: number }).emissiveIntensity =
        this.leftSignalOn && blink ? 1.6 : 0;
    }
    for (const s of this.signalRight) {
      (s.material as unknown as { emissiveIntensity: number }).emissiveIntensity =
        this.rightSignalOn && blink ? 1.6 : 0;
    }
  }

  /** Tracks whether the brake pedal is currently down (set by controller). */
  isBrakingNow = false;

  toggleLeftSignal(): void {
    this.leftSignalOn = !this.leftSignalOn;
    if (this.leftSignalOn) this.rightSignalOn = false;
  }
  toggleRightSignal(): void {
    this.rightSignalOn = !this.rightSignalOn;
    if (this.rightSignalOn) this.leftSignalOn = false;
  }

  get position(): Vector3 {
    return this.root.position;
  }

  /** Forward unit vector in world space (used by NPC and cameras). */
  get forward(): Vector3 {
    const h = this.currPose.heading;
    // +Z-forward convention: forward = (sin h, 0, cos h).
    return new Vector3(Math.sin(h), 0, Math.cos(h));
  }

  private applyPose(p: PoseSnapshot, _alpha: number): void {
    this.root.position.set(p.x, 0, p.z);
    const q = new Quaternion();
    // YXZ so we can layer roll/pitch on top of heading cleanly.
    q.setFromEuler(new Euler(p.pitch, p.heading, -p.roll, 'YXZ'));
    this.root.quaternion.copy(q);
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
