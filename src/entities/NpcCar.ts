import { Group, MathUtils, Mesh, Vector3 } from 'three';
import { CONFIG } from '../config/GameConfig';
import { MeshFactory } from '../render/MeshFactory';
import { TrafficLight } from './TrafficLight';

/**
 * A single NPC car that follows a closed loop of waypoints (TRD §7.1).
 *
 * The MVP keeps exactly one NPC, per PRD §5.3. It cruises at a fixed speed,
 * stops for a red traffic light at the stop line, and brakes for the player if
 * they are directly ahead and close. This is deliberately a thin behavioural
 * layer (cruise / yield / stop) — the full city AI is roadmap stage 2.
 */
export class NpcCar {
  readonly root: Group;
  private readonly wheels: Mesh[];
  private readonly brakeLights: Mesh[];
  private readonly waypoints: Vector3[];
  private index = 0;
  private speed = 0;
  private wheelSpin = 0;
  private braking = false;

  constructor(factory: MeshFactory, waypoints: Vector3[], spawnIndex = 0) {
    const car = factory.buildCar({ bodyColor: 0xc0392b });
    this.root = car.root;
    this.wheels = car.wheels;
    this.brakeLights = car.brakeLightMeshes;
    this.waypoints = waypoints;
    this.index = spawnIndex % waypoints.length;
    const p = waypoints[this.index];
    this.root.position.set(p.x, 0, p.z);
  }

  /** Reset to a waypoint index at rest (used on game restart). */
  reset(spawnIndex = 0): void {
    this.index = spawnIndex % this.waypoints.length;
    this.speed = 0;
    this.wheelSpin = 0;
    this.braking = false;
    const p = this.waypoints[this.index];
    this.root.position.set(p.x, 0, p.z);
  }

  /**
   * @param dt          fixed step
   * @param playerPos   player car world position (for collision avoidance)
   * @param light       the traffic light to obey (may be null)
   * @param stopLineX   world X of the stop line the NPC should respect
   */
  step(
    dt: number,
    playerPos: Vector3,
    light: TrafficLight | null,
    stopLineX: number,
  ): void {
    const cfg = CONFIG.npc;
    const pos = this.root.position;
    const target = this.waypoints[this.index];
    const toTarget = new Vector3(target.x - pos.x, 0, target.z - pos.z);
    const distToTarget = toTarget.length();
    const dir = toTarget.clone().normalize();

    // --- Decide desired speed ---------------------------------------------
    let desired: number = cfg.cruiseSpeed;

    // Obey red light when approaching the stop line from behind.
    const approachingStop = dir.x > 0.2 && pos.x < stopLineX && pos.x > stopLineX - cfg.brakeDistance;
    if (light && light.isRed && approachingStop) {
      const distToStop = stopLineX - pos.x;
      desired = Math.min(desired, lerp(0, cfg.cruiseSpeed, clamp01(distToStop / cfg.brakeDistance)));
    }

    // Avoid the player if they're ahead on our path.
    const toPlayer = new Vector3(playerPos.x - pos.x, 0, playerPos.z - pos.z);
    const playerAhead = toPlayer.dot(dir) > 0 && toPlayer.length() < cfg.brakeDistance;
    if (playerAhead) {
      const dist = toPlayer.length();
      desired = Math.min(desired, lerp(0, cfg.cruiseSpeed, clamp01((dist - cfg.stopDistance) / cfg.brakeDistance)));
      desired = Math.max(0, desired);
    }

    // Smoothly approach the desired speed.
    this.speed = MathUtils.lerp(this.speed, desired, 1 - Math.exp(-3 * dt));
    this.braking = this.speed < desired - 0.5;

    // --- Move -------------------------------------------------------------
    const stepLen = this.speed * dt;
    if (distToTarget <= stepLen + 0.5) {
      // Snap to waypoint and advance; loop wraps around.
      this.index = (this.index + 1) % this.waypoints.length;
    } else {
      pos.addScaledVector(dir, stepLen);
    }

    // --- Orient toward movement ------------------------------------------
    // Car mesh faces local +Z. rotation.y is a yaw around +Y measured from +Z
    // toward +X, so atan2(dx, dz) gives the correct heading directly.
    const nextTarget = this.waypoints[this.index];
    this.root.rotation.y = Math.atan2(nextTarget.x - pos.x, nextTarget.z - pos.z);

    // --- Wheel spin + brake lights ---------------------------------------
    this.wheelSpin += (this.speed / CONFIG.car.wheelRadius) * dt;
    for (const w of this.wheels) w.rotation.x = this.wheelSpin;
    for (const bl of this.brakeLights) {
      (bl.material as unknown as { emissiveIntensity: number }).emissiveIntensity = this.braking ? 1.4 : 0.3;
    }
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
