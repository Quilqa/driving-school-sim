import {
  Euler,
  MathUtils,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { CONFIG, type CameraMode } from '../config/GameConfig';
import type { PlayerCar } from '../entities/PlayerCar';

/** Flips a +Z-facing orientation to the -Z a Three.js camera looks down. */
const FORWARD_FIX = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);

/**
 * Camera rig (TRD §5).
 *
 * Two modes:
 *  - `first` : sits at the driver's head position inside the car; the player
 *              can "turn their head" left/right/back via head-look input.
 *  - `third` : trails behind-and-above the car, smoothly lerped.
 *
 * Head-look is a damped target yaw/pitch so releasing the keys recentres the
 * view. The rig mutates the shared {@link SceneManager.camera}.
 */
export class CameraRig {
  mode: CameraMode = 'first';
  private prevMode: CameraMode = 'third';
  private headYaw = 0;
  private headPitch = 0;
  private headYawTarget = 0;
  private headPitchTarget = 0;

  // Mouse-driven free-look + zoom.
  private zoom = 1; // wheel: <1 closer / narrower FOV, >1 farther / wider
  private orbitYaw = 0;
  private orbitPitch = 0;
  private orbitYawTarget = 0;
  private orbitPitchTarget = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private target: HTMLElement | null = null;

  private readonly tmpPos = new Vector3();

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    // Wheel up (negative deltaY) zooms in.
    this.zoom = clamp(this.zoom * (1 + Math.sign(e.deltaY) * 0.12), 0.45, 2.6);
  };
  private readonly onDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    this.dragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };
  private readonly onMove = (e: MouseEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.orbitYawTarget = clamp(this.orbitYawTarget + dx * 0.006, -Math.PI, Math.PI);
    this.orbitPitchTarget = clamp(this.orbitPitchTarget - dy * 0.005, -0.5, 1.1);
  };
  private readonly onUp = () => {
    this.dragging = false;
  };

  constructor(private readonly camera: PerspectiveCamera) {
    this.applyNearFar();
  }

  /** Wire mouse zoom (wheel) + hold-LMB free-look on the given canvas. */
  attach(target: HTMLElement): void {
    this.target = target;
    target.addEventListener('wheel', this.onWheel, { passive: false });
    target.addEventListener('mousedown', this.onDown);
    window.addEventListener('mousemove', this.onMove);
    window.addEventListener('mouseup', this.onUp);
  }

  detach(): void {
    this.target?.removeEventListener('wheel', this.onWheel);
    this.target?.removeEventListener('mousedown', this.onDown);
    window.removeEventListener('mousemove', this.onMove);
    window.removeEventListener('mouseup', this.onUp);
    this.target = null;
  }

  /** Reset camera state (used on restart). */
  reset(): void {
    this.mode = 'first';
    this.zoom = 1;
    this.orbitYaw = this.orbitPitch = 0;
    this.orbitYawTarget = this.orbitPitchTarget = 0;
    this.headYaw = this.headPitch = 0;
    this.headYawTarget = this.headPitchTarget = 0;
    this.dragging = false;
  }

  private applyNearFar(): void {
    this.camera.fov = CONFIG.camera.fov;
    this.camera.near = CONFIG.camera.near;
    this.camera.far = CONFIG.camera.far;
    this.camera.updateProjectionMatrix();
  }

  cycleMode(): void {
    if (this.mode === 'map') return; // leave map via toggleMap, not the C key
    this.mode = this.mode === 'first' ? 'third' : 'first';
  }

  /** Toggle the top-down map overview, remembering the driving camera. */
  toggleMap(): void {
    if (this.mode === 'map') {
      this.mode = this.prevMode;
    } else {
      this.prevMode = this.mode;
      this.mode = 'map';
    }
  }

  /** Set head-look intent. `look` encodes direction; see {@link InputState}. */
  setLook(look: number): void {
    if (look === 2) {
      // look back
      this.headYawTarget = Math.PI;
      this.headPitchTarget = 0;
      return;
    }
    this.headYawTarget = look * CONFIG.camera.maxHeadYaw;
    this.headPitchTarget = 0;
  }

  resetLook(): void {
    this.headYawTarget = 0;
    this.headPitchTarget = 0;
  }

  /** Advance & position the camera for this frame. */
  update(car: PlayerCar, realDt: number): void {
    const cfg = CONFIG.camera;
    const rate = 1 - Math.exp(-cfg.headTurnSpeed * realDt);
    this.headYaw = MathUtils.lerp(this.headYaw, this.headYawTarget, rate);
    this.headPitch = MathUtils.lerp(this.headPitch, this.headPitchTarget, rate);

    // Mouse free-look eases back to centre once the button is released.
    if (!this.dragging) {
      this.orbitYawTarget = MathUtils.lerp(this.orbitYawTarget, 0, 1 - Math.exp(-4 * realDt));
      this.orbitPitchTarget = MathUtils.lerp(this.orbitPitchTarget, 0, 1 - Math.exp(-4 * realDt));
    }
    this.orbitYaw = MathUtils.lerp(this.orbitYaw, this.orbitYawTarget, rate);
    this.orbitPitch = MathUtils.lerp(this.orbitPitch, this.orbitPitchTarget, rate);

    // Hide the player's own bodywork in first-person so the camera (which sits
    // inside the solid chassis box) sees a clean view out instead of the dark
    // cabin interior. It reappears in the chase + map cameras.
    car.root.visible = this.mode !== 'first';

    if (this.mode === 'map') {
      this.updateMap();
      return;
    }
    // Restore world-up for the perspective driving cameras (map flips it).
    this.camera.up.set(0, 1, 0);
    if (this.mode === 'first') {
      this.updateFirst(car);
    } else {
      this.updateThird(car, realDt);
    }
  }

  /** Top-down overview of the whole lot (north = -Z up). Wheel zoom adjusts height. */
  private updateMap(): void {
    this.setFov(CONFIG.camera.fov);
    const h = clamp(190 / this.zoom, 90, 320);
    this.camera.position.set(0, h, 0.001);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);
  }

  private updateFirst(car: PlayerCar): void {
    const cfg = CONFIG.camera.firstPerson;
    // Local offset -> world via the car's orientation.
    const offset = new Vector3(cfg.x, cfg.y, cfg.z);
    offset.applyQuaternion(car.root.quaternion);
    this.camera.position.copy(car.root.position).add(offset);

    // First-person zoom narrows the field of view (a subtle "lean in").
    this.setFov(CONFIG.camera.fov / this.zoom);

    // Compose heading from car yaw + head yaw + mouse free-look.
    // The car mesh faces local +Z, but a Three.js camera looks down its local
    // -Z. Without correction the camera would stare out the back of the car, so
    // we add a 180° yaw to make the default gaze point through the windscreen.
    const carQuat = car.root.quaternion.clone();
    const headQuat = new Quaternion().setFromEuler(
      new Euler(this.headPitch + this.orbitPitch, this.headYaw + this.orbitYaw, 0, 'YXZ'),
    );
    this.camera.quaternion.copy(carQuat).multiply(FORWARD_FIX).multiply(headQuat);
  }

  private updateThird(car: PlayerCar, realDt: number): void {
    const cfg = CONFIG.camera.thirdPerson;
    this.setFov(CONFIG.camera.fov);

    // Offset in car-local space, scaled by the wheel zoom. The car faces +Z, so
    // a negative-Z offset places the camera behind the car.
    const offset = new Vector3(cfg.x, cfg.y, cfg.z).multiplyScalar(this.zoom);
    offset.applyQuaternion(car.root.quaternion);
    // Mouse free-look orbits the camera around the car (world yaw + pitch).
    if (this.orbitYaw !== 0 || this.orbitPitch !== 0) {
      offset.applyQuaternion(
        new Quaternion().setFromEuler(new Euler(this.orbitPitch, this.orbitYaw, 0, 'YXZ')),
      );
    }
    const desiredPos = this.tmpPos.copy(car.root.position).add(offset);

    const lerpRate = 1 - Math.exp(-CONFIG.camera.thirdPersonLerp * realDt);
    this.camera.position.lerp(desiredPos, lerpRate);

    // Look at a point slightly ahead of the car for a natural feel.
    const lookAt = car.root.position.clone().addScaledVector(car.forward, 4);
    this.camera.lookAt(lookAt);
  }

  private setFov(fov: number): void {
    const clamped = clamp(fov, 25, 85);
    if (Math.abs(this.camera.fov - clamped) > 0.01) {
      this.camera.fov = clamped;
      this.camera.updateProjectionMatrix();
    }
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
