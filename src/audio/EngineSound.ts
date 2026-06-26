import { CONFIG } from '../config/GameConfig';

/**
 * Procedural engine + event sounds via the Web Audio API (TRD §9).
 *
 * The engine is a pair of detuned oscillators (sawtooth) whose fundamental
 * frequency tracks the wheel-derived RPM, plus a low-pass filter to take the
 * harsh edge off. A subtle sub-oscillator adds body. This avoids shipping
 * sample assets and stays lightweight.
 *
 * One-shot events (brake squeal, handbrake, seatbelt buzzer, turn-signal tick,
 * shift-click) are short envelope-shaped bursts on dedicated oscillators.
 *
 * Audio must be created/resumed after a user gesture; call {@link resume}
 * (wired to the first keypress in main.ts).
 */
export class EngineSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;

  // Engine voice
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;

  private running = false;
  private buzzerTimer = 0;
  private buzzerOn = false;

  /** Lazily create the AudioContext (must follow a user gesture). */
  resume(): void {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = CONFIG.audio.master;
      this.master.connect(this.ctx.destination);
      this.buildEngineVoice();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Suspend/resume all audio (used when the game is paused). */
  setPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused && this.ctx.state === 'running') void this.ctx.suspend();
    else if (!paused && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private buildEngineVoice(): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 900;
    this.filter.Q.value = 4;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.oscA = ctx.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscA.frequency.value = 40;
    this.oscB = ctx.createOscillator();
    this.oscB.type = 'sawtooth';
    this.oscB.frequency.value = 40;
    this.oscB.detune.value = 8;
    this.sub = ctx.createOscillator();
    this.sub.type = 'square';
    this.sub.frequency.value = 20;

    this.oscA.connect(this.filter);
    this.oscB.connect(this.filter);
    this.sub.connect(this.filter);
    this.filter.connect(this.engineGain);
    this.engineGain.connect(this.master);

    this.oscA.start();
    this.oscB.start();
    this.sub.start();
  }

  /**
   * Drive the engine timbre from RPM. Called from the render loop.
   * @param rpm        engine RPM (0..~6500)
   * @param throttle   0..1 — opens up the volume & filter
   * @param engineOn   whether the engine is running
   */
  update(rpm: number, throttle: number, engineOn: boolean): void {
    if (!this.ctx || !this.engineGain || !this.filter) return;
    if (!this.running) return;
    const t = this.ctx.currentTime;
    const targetGain = engineOn ? 0.05 + throttle * 0.12 : 0;
    this.engineGain.gain.setTargetAtTime(targetGain, t, 0.08);
    // Map RPM (~700..6500) to a fundamental ~30..220 Hz (x4 for richer tone).
    const f = 30 + (rpm / 6500) * 190;
    this.oscA?.frequency.setTargetAtTime(f, t, 0.05);
    this.oscB?.frequency.setTargetAtTime(f, t, 0.05);
    this.sub?.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.filter.frequency.setTargetAtTime(500 + throttle * 2200 + (rpm / 6500) * 1500, t, 0.08);
  }

  /** Honk-style one-shot for the seatbelt buzzer while moving unbuckled. */
  setBuzzer(on: boolean): void {
    if (on === this.buzzerOn) return;
    this.buzzerOn = on;
    if (on) {
      this.scheduleBuzzer();
    } else {
      this.buzzerTimer = 0;
    }
  }

  /** Advance buzzer scheduling. Call each fixed step. */
  stepBuzzer(dt: number): void {
    if (!this.buzzerOn) return;
    this.buzzerTimer -= dt;
    if (this.buzzerTimer <= 0) {
      this.scheduleBuzzer();
    }
  }

  private scheduleBuzzer(): void {
    if (!this.ctx || !this.master) return;
    this.buzzerTimer = 0.45;
    this.blip(880, 0.12, 0.08, 'square');
  }

  /** Generic short envelope-shaped tone for events. */
  blip(freq: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = 0;
    osc.connect(g);
    g.connect(this.master);
    const t = ctx.currentTime;
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // --- Named event sounds -------------------------------------------------
  shiftClick(): void {
    this.blip(420, 0.06, 0.06, 'square');
  }
  shiftDenied(): void {
    this.blip(160, 0.12, 0.08, 'sawtooth');
  }
  engineStart(): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const g = ctx.createGain();
    g.gain.value = 0;
    osc.connect(g);
    g.connect(this.master);
    const t = ctx.currentTime;
    osc.frequency.setValueAtTime(28, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.5);
    g.gain.linearRampToValueAtTime(0.12, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    osc.start(t);
    osc.stop(t + 0.85);
  }
  brakeSqueal(): void {
    this.blip(1800, 0.18, 0.05, 'sawtooth');
  }
  handbrake(): void {
    this.blip(2400, 0.25, 0.05, 'square');
  }
  signalTick(): void {
    this.blip(1100, 0.04, 0.05, 'square');
  }

  /** Start/stop the continuous engine voice (called on engine toggle). */
  setRunning(on: boolean): void {
    this.running = on;
    if (on) {
      this.resume();
      this.engineStart();
    }
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }
}
