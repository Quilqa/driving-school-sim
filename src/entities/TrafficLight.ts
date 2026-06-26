import { Group, Mesh } from 'three';
import { CONFIG } from '../config/GameConfig';
import { MeshFactory } from '../render/MeshFactory';

/**
 * Traffic light FSM (TRD §6.4).
 *
 * Cycle: red → red+yellow → green → yellow → red, with configurable timings.
 * Only one lamp is brightly lit at a time; the red+yellow phase brightens both.
 * Pure logic (`step`) is decoupled from the mesh so it can be unit-tested.
 */
export type LightPhase = 'red' | 'redYellow' | 'green' | 'yellow';

const PHASE_ORDER: LightPhase[] = ['red', 'redYellow', 'green', 'yellow'];

export class TrafficLight {
  readonly root: Group;
  private readonly red: Mesh;
  private readonly yellow: Mesh;
  private readonly green: Mesh;

  private phase: LightPhase = 'red';
  private timeInPhase = 0;

  constructor(factory: MeshFactory, position: [number, number, number], faceY: number) {
    const built = factory.buildTrafficLight();
    this.root = built.root;
    this.root.position.set(...position);
    this.root.rotation.y = faceY;
    this.red = built.red;
    this.yellow = built.yellow;
    this.green = built.green;
    this.applyLamps();
  }

  get currentPhase(): LightPhase {
    return this.phase;
  }

  get isRed(): boolean {
    return this.phase === 'red' || this.phase === 'redYellow';
  }
  get isGreen(): boolean {
    return this.phase === 'green';
  }

  /** Advance the FSM by `dt` seconds. */
  step(dt: number): void {
    this.timeInPhase += dt;
    const durations: Record<LightPhase, number> = {
      red: CONFIG.trafficLight.red,
      redYellow: CONFIG.trafficLight.redYellow,
      green: CONFIG.trafficLight.green,
      yellow: CONFIG.trafficLight.yellow,
    };
    if (this.timeInPhase >= durations[this.phase]) {
      this.timeInPhase = 0;
      const i = PHASE_ORDER.indexOf(this.phase);
      this.phase = PHASE_ORDER[(i + 1) % PHASE_ORDER.length];
    }
    this.applyLamps();
  }

  private applyLamps(): void {
    const r = this.phase === 'red' || this.phase === 'redYellow';
    const y = this.phase === 'yellow' || this.phase === 'redYellow';
    const g = this.phase === 'green';
    (this.red.material as unknown as { emissiveIntensity: number }).emissiveIntensity = r ? 1.6 : 0.1;
    (this.yellow.material as unknown as { emissiveIntensity: number }).emissiveIntensity = y ? 1.6 : 0.1;
    (this.green.material as unknown as { emissiveIntensity: number }).emissiveIntensity = g ? 1.6 : 0.1;
  }
}
