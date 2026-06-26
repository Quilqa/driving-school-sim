import { useHud } from '../core/Store';
import type { InputState } from '../core/Input';
import type { PlayerCar } from '../entities/PlayerCar';
import { EngineSound } from '../audio/EngineSound';

/**
 * Maps a frame's logical {@link InputState} onto the player car and owns the
 * latched vehicle states that live outside the per-step physics (engine on/off,
 * handbrake latch, seatbelt, turn signals). Also feeds the HUD/audio.
 *
 * The split between this controller and {@link VehicleDynamics} keeps the
 * dynamics function pure (TRD §2.1): given the latched states + command + shift
 * request, the step is deterministic.
 */
export class PlayerController {
  engineOn = false;
  handbrakeOn = true;
  seatbeltOn = false;
  leftSignal = false;
  rightSignal = false;

  private prevBraking = false;
  private hudAccum = 0;

  constructor(
    private readonly car: PlayerCar,
    private readonly audio: EngineSound,
  ) {}

  /** Reset latched states to defaults (used on game restart). */
  reset(): void {
    this.engineOn = false;
    this.handbrakeOn = true;
    this.seatbeltOn = false;
    this.leftSignal = false;
    this.rightSignal = false;
    this.prevBraking = false;
    this.hudAccum = 0;
    this.audio.setRunning(false);
  }

  /** Apply one frame's input; runs inside the fixed step. */
  apply(input: InputState, dt: number): void {
    // --- Toggle latched states on edge-triggered actions -------------------
    if (input.toggleEngine) {
      this.engineOn = !this.engineOn;
      this.audio.setRunning(this.engineOn);
      // Engine off => dynamics applies no drive force; the car coasts to a stop.
    }
    if (input.toggleHandbrake) {
      this.handbrakeOn = !this.handbrakeOn;
      this.audio.handbrake();
    }
    if (input.toggleSeatbelt) {
      this.seatbeltOn = !this.seatbeltOn;
      this.audio.blip(660, 0.05, 0.05, 'sine');
    }
    if (input.toggleLeftSignal) {
      this.car.toggleLeftSignal();
      this.leftSignal = !this.leftSignal;
      if (this.leftSignal) this.rightSignal = false;
      this.audio.signalTick();
    }
    if (input.toggleRightSignal) {
      this.car.toggleRightSignal();
      this.rightSignal = !this.rightSignal;
      if (this.rightSignal) this.leftSignal = false;
      this.audio.signalTick();
    }

    // --- Build the physics command ----------------------------------------
    // Mirror the steer sign so pressing "right" (steer=+1) turns right in D.
    const cmd = {
      throttle: this.engineOn ? input.throttle : 0,
      brake: input.brake,
      steer: input.steer,
      handbrake: false, // Space toggles the latch (handled above), no momentary input
    };

    // Step the dynamics. `shiftRequest` flows through to the transmission FSM
    // which enforces the P/R/N/D locks.
    const beforeGear = this.car.dynamics.gear;
    this.car.dynamics.step(dt, cmd, input.shiftTo, this.engineOn, this.handbrakeOn);
    this.car.isBrakingNow = cmd.brake > 0.05;
    const afterGear = this.car.dynamics.gear;

    // Audio feedback for the shift attempt.
    if (input.shiftTo && beforeGear !== afterGear) {
      this.audio.shiftClick();
    } else if (input.shiftTo && beforeGear === afterGear) {
      this.audio.shiftDenied();
    }

    // Brake squeal when transition into braking at speed.
    const brakingNow = cmd.brake > 0.05 && Math.abs(this.car.dynamics.state.speed) > 4;
    if (brakingNow && !this.prevBraking) this.audio.brakeSqueal();
    this.prevBraking = brakingNow;

    // Seatbelt buzzer while moving unbuckled.
    const movingNoBelt = this.car.dynamics.isMoving && !this.seatbeltOn;
    this.audio.setBuzzer(movingNoBelt);
    this.audio.stepBuzzer(dt);

    this.publishHud(dt, movingNoBelt);
  }

  /** Throttle HUD writes to ~15 Hz so React-free DOM updates stay cheap. */
  private publishHud(dt: number, movingNoBelt: boolean): void {
    this.hudAccum += dt;
    if (this.hudAccum < 1 / 15) return;
    this.hudAccum = 0;
    useHud.getState().set({
      speedKmh: this.car.dynamics.speedKmh,
      gear: this.car.dynamics.gear,
      rpm: this.car.dynamics.state.rpm,
      engineOn: this.engineOn,
      handbrakeOn: this.handbrakeOn,
      seatbeltOn: this.seatbeltOn,
      movingWithoutBelt: movingNoBelt,
      leftSignal: this.leftSignal,
      rightSignal: this.rightSignal,
    });
  }
}
