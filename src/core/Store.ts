import { create } from 'zustand';
import type { CameraMode, Gear } from '../config/GameConfig';

/**
 * UI-facing game state, kept separate from the 3D render loop (TRD §1, §8).
 * The HUD subscribes to this; the simulation writes to it at a throttled rate.
 */
export interface HudState {
  // Dynamic readouts
  speedKmh: number;
  gear: Gear;
  rpm: number;
  engineOn: boolean;
  handbrakeOn: boolean;
  seatbeltOn: boolean;
  movingWithoutBelt: boolean;

  // Turn signals
  leftSignal: boolean;
  rightSignal: boolean;

  // Camera & overlays
  cameraMode: CameraMode;
  showHelp: boolean;
  ready: boolean;

  // Actions
  set: (partial: Partial<HudState>) => void;
}

export const useHud = create<HudState>((set) => ({
  speedKmh: 0,
  gear: 'P',
  rpm: 0,
  engineOn: false,
  handbrakeOn: true,
  seatbeltOn: false,
  movingWithoutBelt: false,
  leftSignal: false,
  rightSignal: false,
  cameraMode: 'first',
  showHelp: false,
  ready: false,
  set: (partial) => set(partial),
}));
