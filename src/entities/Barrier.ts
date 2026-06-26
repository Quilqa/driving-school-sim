import { Group, MathUtils } from 'three';
import { CONFIG } from '../config/GameConfig';
import { MeshFactory } from '../render/MeshFactory';

/**
 * Boom barrier (TRD §6.5).
 *
 * The arm tilts between closed (horizontal, 0°) and open (raised, ~78°). It
 * cycles on a timer; the player car must wait for the open phase. Future work
 * can replace the timer with a proximity trigger (the API exposes {@link open}).
 */
export class Barrier {
  readonly root: Group;
  private readonly arm: Group;
  /** Current target state: true = open (raised), false = closed (lowered). */
  open = false;
  private timer = 0;

  constructor(factory: MeshFactory, position: [number, number, number], faceY: number) {
    const built = factory.buildBarrier();
    this.root = built.root;
    this.arm = built.arm;
    this.root.position.set(...position);
    this.root.rotation.y = faceY;
  }

  step(dt: number): void {
    this.timer += dt;
    if (this.open && this.timer >= CONFIG.barrier.cycleOpen) {
      this.open = false;
      this.timer = 0;
    } else if (!this.open && this.timer >= CONFIG.barrier.cycleClosed) {
      this.open = true;
      this.timer = 0;
    }
    // Smoothly animate the arm to its target angle.
    const target = this.open ? -Math.PI * 0.43 : 0;
    this.arm.rotation.z = MathUtils.lerp(this.arm.rotation.z, target, 1 - Math.exp(-6 * dt));
  }
}
