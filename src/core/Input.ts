import { CONFIG } from '../config/GameConfig';

/**
 * Keyboard -> logical action abstraction (TRD §4).
 *
 * The raw key set is tracked here; a higher-level {@link InputState} exposes the
 * resolved logical actions so the rest of the game never touches key codes.
 * This indirection is what enables future gamepad/wheel support (roadmap stage 5).
 */
export interface InputState {
  throttle: number; // 0..1 (analogue-ready, but 0/1 from keyboard)
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  shiftTo: 'P' | 'R' | 'N' | 'D' | null; // one-shot request for this frame
  toggleHandbrake: boolean; // edge-triggered
  toggleSeatbelt: boolean; // edge-triggered
  toggleEngine: boolean; // edge-triggered
  cycleCamera: boolean; // edge-triggered
  toggleMap: boolean; // edge-triggered (top-down overview)
  look: number; // -1 left, 0 centre, 1 right, special: 2 = back
  resetLook: boolean;
  toggleHelp: boolean;
  toggleLeftSignal: boolean;
  toggleRightSignal: boolean;
}

interface ActionMaps {
  throttle: readonly string[];
  brake: readonly string[];
  steerLeft: readonly string[];
  steerRight: readonly string[];
  gearP: readonly string[];
  gearR: readonly string[];
  gearN: readonly string[];
  gearD: readonly string[];
  handbrake: readonly string[];
  seatbelt: readonly string[];
  engine: readonly string[];
  cycleCamera: readonly string[];
  toggleMap: readonly string[];
  lookLeft: readonly string[];
  lookRight: readonly string[];
  lookBack: readonly string[];
  resetLook: readonly string[];
  toggleHelp: readonly string[];
  toggleLeftSignal: readonly string[];
  toggleRightSignal: readonly string[];
}

export class KeyboardInput {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>(); // edge-triggered this frame
  private readonly maps: ActionMaps;
  private readonly target: EventTarget;
  private readonly onKeyDown = (e: KeyboardEvent) => this.handleDown(e);
  private readonly onKeyUp = (e: KeyboardEvent) => this.handleUp(e);
  private readonly onBlur = () => this.down.clear();

  constructor(target: EventTarget = window, maps = CONFIG.input.keyboard) {
    this.target = target;
    this.maps = maps;
  }

  attach(): void {
    this.target.addEventListener('keydown', this.onKeyDown as EventListener);
    this.target.addEventListener('keyup', this.onKeyUp as EventListener);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    this.target.removeEventListener('keydown', this.onKeyDown as EventListener);
    this.target.removeEventListener('keyup', this.onKeyUp as EventListener);
    window.removeEventListener('blur', this.onBlur);
    this.down.clear();
    this.pressed.clear();
  }

  private handleDown(e: KeyboardEvent): void {
    // Ignore auto-repeat for edge-triggered actions.
    if (e.repeat) return;
    if (this.isGameKey(e.code)) {
      // Prevent page scroll for arrows/space and the like.
      e.preventDefault();
    }
    if (!this.down.has(e.code)) {
      this.pressed.add(e.code);
    }
    this.down.add(e.code);
  }

  private handleUp(e: KeyboardEvent): void {
    this.down.delete(e.code);
  }

  private isGameKey(code: string): boolean {
    const all = Object.values(this.maps).flat();
    return all.includes(code);
  }

  private anyHeld(codes: readonly string[]): boolean {
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }

  private anyPressed(codes: readonly string[]): boolean {
    for (const c of codes) if (this.pressed.has(c)) return true;
    return false;
  }

  /** Resolve the current input into a logical state. Call once per frame. */
  sample(): InputState {
    const m = this.maps;
    const steer =
      (this.anyHeld(m.steerRight) ? 1 : 0) - (this.anyHeld(m.steerLeft) ? 1 : 0);

    let shiftTo: InputState['shiftTo'] = null;
    if (this.anyPressed(m.gearP)) shiftTo = 'P';
    else if (this.anyPressed(m.gearR)) shiftTo = 'R';
    else if (this.anyPressed(m.gearN)) shiftTo = 'N';
    else if (this.anyPressed(m.gearD)) shiftTo = 'D';

    let look = 0;
    if (this.anyHeld(m.lookBack)) look = 2;
    else {
      look = (this.anyHeld(m.lookRight) ? 1 : 0) - (this.anyHeld(m.lookLeft) ? 1 : 0);
    }

    const state: InputState = {
      throttle: this.anyHeld(m.throttle) ? 1 : 0,
      brake: this.anyHeld(m.brake) ? 1 : 0,
      steer,
      shiftTo,
      toggleHandbrake: this.anyPressed(m.handbrake),
      toggleSeatbelt: this.anyPressed(m.seatbelt),
      toggleEngine: this.anyPressed(m.engine),
      cycleCamera: this.anyPressed(m.cycleCamera),
      toggleMap: this.anyPressed(m.toggleMap),
      look,
      resetLook: this.anyPressed(m.resetLook),
      toggleHelp: this.anyPressed(m.toggleHelp),
      toggleLeftSignal: this.anyPressed(m.toggleLeftSignal),
      toggleRightSignal: this.anyPressed(m.toggleRightSignal),
    };
    // Clear the per-frame edge set so actions fire only once.
    this.pressed.clear();
    return state;
  }
}
