/**
 * Wall-clock + fixed-step accumulator time bookkeeping (TRD §2.2).
 *
 * The physics loop runs at a fixed rate; render interpolation is derived from
 * the leftover accumulator (alpha).
 */
export class Time {
  /** Seconds since the previous `frame()`. */
  delta = 0;
  /** Fixed physics step in seconds. */
  readonly fixedStep: number;
  /** Clamped real-time delta to avoid spiral-of-death after a stall. */
  private static readonly MAX_DELTA = 0.25;
  private lastMs = 0;
  private started = false;

  constructor(physicsHz: number) {
    this.fixedStep = 1 / physicsHz;
  }

  /** Record a new frame; returns the clamped real-time delta in seconds. */
  frame(nowMs: number): number {
    if (!this.started) {
      this.lastMs = nowMs;
      this.started = true;
      this.delta = 0;
      return 0;
    }
    let dt = (nowMs - this.lastMs) / 1000;
    this.lastMs = nowMs;
    if (dt < 0) dt = 0;
    if (dt > Time.MAX_DELTA) dt = Time.MAX_DELTA;
    this.delta = dt;
    return dt;
  }

  reset(nowMs: number): void {
    this.lastMs = nowMs;
    this.started = true;
    this.delta = 0;
  }
}
