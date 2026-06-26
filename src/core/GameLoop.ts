import { CONFIG } from '../config/GameConfig';
import { Time } from './Time';

/**
 * Fixed-timestep game loop with a render accumulator (TRD §2.2).
 *
 * Per frame: clamp real dt -> step N fixed physics updates -> render with the
 * interpolation alpha. The fixed step keeps the vehicle dynamics deterministic.
 */
export interface LoopCallbacks {
  /** Called once per fixed physics step. `dt` is always {@link Time.fixedStep}. */
  onStep: (dt: number) => void;
  /** Called once per rendered frame. `alpha` ∈ [0,1) interpolates between steps. */
  onRender: (alpha: number, realDt: number) => void;
}

export class GameLoop {
  private readonly time: Time;
  private accumulator = 0;
  private rafId = 0;
  private running = false;
  private readonly callbacks: LoopCallbacks;

  constructor(callbacks: LoopCallbacks) {
    this.time = new Time(CONFIG.loop.physicsHz);
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.accumulator = 0;
    const tick = (nowMs: number) => {
      if (!this.running) return;
      const dt = this.time.frame(nowMs);
      this.accumulator += dt;

      let steps = 0;
      const step = this.time.fixedStep;
      while (this.accumulator >= step && steps < CONFIG.loop.maxSubSteps) {
        this.callbacks.onStep(step);
        this.accumulator -= step;
        steps++;
      }
      // If we hit the sub-step cap, drop the backlog to avoid runaway catch-up.
      if (steps >= CONFIG.loop.maxSubSteps) this.accumulator = 0;

      const alpha = this.accumulator / step;
      this.callbacks.onRender(alpha, dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }
}
