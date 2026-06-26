import { CONFIG, type Gear } from '../config/GameConfig';

/**
 * Automatic transmission selector FSM (TRD §3.3).
 *
 * States: P (park) / R (reverse) / N (neutral) / D (drive).
 * Guards implement the PRD §5.1 logical locks:
 *  - cannot shift out of P without brake pressed
 *  - cannot shift into R unless (nearly) stopped
 *  - cannot leave P/R into a driven gear while moving fast
 *
 * Pure logic — no Three.js dependency, so it is unit-testable (TRD §14).
 */
export interface TransmissionInputs {
  /** Requested target gear for this frame, or null. */
  request: Gear | null;
  /** Brake pedal input 0..1. */
  brake: number;
  /** Absolute forward speed in m/s (signed: + forward). */
  speed: number;
  /** Engine running flag — the car cannot drive off without it (PRD §5.1). */
  engineOn: boolean;
}

export interface TransmissionState {
  gear: Gear;
  /** True when a shift request was denied (for audio/UI feedback). */
  denied: boolean;
}

const STOP_TOLERANCE = CONFIG.transmission.shiftSpeedTolerance;

export class Transmission {
  private gear: Gear = 'P';

  get current(): Gear {
    return this.gear;
  }

  reset(gear: Gear = 'P'): void {
    this.gear = gear;
  }

  /**
   * Advance the FSM one step. Returns the resulting state including a `denied`
   * flag so callers can play a click/buzz sound on rejected shifts.
   */
  step(input: TransmissionInputs): TransmissionState {
    const target = input.request;
    const stopped = Math.abs(input.speed) < STOP_TOLERANCE;
    const brakePressed = input.brake > 0.05;

    if (target !== null && target !== this.gear) {
      if (this.canShift(this.gear, target, { stopped, brakePressed, engineOn: input.engineOn })) {
        this.gear = target;
        return { gear: this.gear, denied: false };
      }
      return { gear: this.gear, denied: true };
    }
    return { gear: this.gear, denied: false };
  }

  /**
   * Pure transition guard, exported for testing. Encodes the table in TRD §3.3
   * and the lock list in PRD §5.1.
   */
  canShift(
    from: Gear,
    to: Gear,
    ctx: { stopped: boolean; brakePressed: boolean; engineOn: boolean },
  ): boolean {
    // Shifting into the same gear is a no-op, not a denial.
    if (from === to) return true;

    // Leaving Park requires the brake (PRD: «нельзя переключиться из P без тормоза»).
    if (from === 'P' && !ctx.brakePressed) return false;

    // Reverse only engages when stopped (PRD: «R работает только при остановке»).
    if (to === 'R' && !ctx.stopped) return false;

    // Driving off requires a running engine.
    if ((to === 'D' || to === 'R') && !ctx.engineOn) return false;

    // Entering Park only when (nearly) stopped.
    if (to === 'P' && !ctx.stopped) return false;

    // Neutral is reachable from anywhere without speed constraints.
    return true;
  }

  /** Whether the wheels are physically locked (park pawl). */
  get wheelsLocked(): boolean {
    return this.gear === 'P';
  }

  /** Whether the powertrain transmits torque in the current gear. */
  get drives(): boolean {
    return this.gear === 'D' || this.gear === 'R';
  }

  get directionSign(): number {
    return this.gear === 'R' ? -1 : this.gear === 'D' ? 1 : 0;
  }
}
