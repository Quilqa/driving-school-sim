import {
  Color,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { CONFIG } from '../config/GameConfig';
import type { PlayerCar } from '../entities/PlayerCar';
import { SceneManager } from '../render/SceneManager';

/**
 * Three rear-view mirrors (TRD §5, §11): left wing, right wing, cabin rear-view.
 *
 * Each mirror renders the scene from a camera placed at the mirror's position
 * on the car into a {@link WebGLRenderTarget}. The textures are then shown as
 * planes in a lightweight screen-space overlay scene drawn on top of the main
 * render — this keeps everything on the GPU (no slow readback) while staying
 * decoupled from the DOM HUD (which draws text/indicators only).
 *
 * Per TRD §11 performance notes: mirrors render at reduced resolution and are
 * frame-skipped (every Nth frame) to keep FPS up on integrated GPUs.
 *
 * NOTE on display method: WebGLRenderTarget textures are GPU-side; they cannot
 * be blitted to a 2D canvas via drawImage. The overlay-scene approach below is
 * the standard, fast pattern in Three.js.
 */
interface MirrorView {
  target: WebGLRenderTarget;
  /** Where the mirror looks from (car-local, metres). */
  positionLocal: Vector3;
}

interface MirrorSlot {
  view: MirrorView;
  plane: Mesh;
  frame: Mesh;
}

export class Mirrors {
  private readonly overlayScene = new Scene();
  private readonly overlayCamera: OrthographicCamera;
  private readonly slots: MirrorSlot[] = [];
  private frameCount = 0;
  private mirrorW: number;
  private mirrorH: number;
  private readonly planeW: number;
  private readonly planeH: number;

  constructor(private readonly scene: SceneManager) {
    // Guard against a zero-sized window at construction (e.g. an off-screen or
    // not-yet-laid-out iframe): a 0 width would make the plane aspect NaN and
    // bake NaN vertices into the overlay geometry.
    this.mirrorW = Math.max(1, Math.floor(window.innerWidth * CONFIG.mirrors.resolutionScale));
    this.mirrorH = Math.max(1, Math.floor(window.innerHeight * CONFIG.mirrors.resolutionScale));

    this.overlayCamera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);

    const left: MirrorView = {
      target: this.makeTarget(),
      positionLocal: new Vector3(-0.72, 1.05, 0.45),
    };
    const right: MirrorView = {
      target: this.makeTarget(),
      positionLocal: new Vector3(0.72, 1.05, 0.45),
    };
    const rear: MirrorView = {
      target: this.makeTarget(),
      positionLocal: new Vector3(0, 1.18, 0.55),
    };

    // Overlay plane half-extents in NDC, keeping the mirror aspect ratio.
    this.planeW = 0.16;
    this.planeH = this.planeW * (this.mirrorH / this.mirrorW);

    // Top row: left | rear | right, from left to right.
    const top = 1 - this.planeH - 0.04;
    const gap = 0.02;
    this.slots.push(this.makeSlot(left, -1 + this.planeW + 0.04, top));
    this.slots.push(this.makeSlot(rear, 1 - this.planeW - 0.04 - 2 * (this.planeW + gap) - 0.04, top));
    this.slots.push(this.makeSlot(right, 1 - this.planeW - 0.04, top));
  }

  private makeTarget(): WebGLRenderTarget {
    return new WebGLRenderTarget(this.mirrorW, this.mirrorH);
  }

  private makeSlot(view: MirrorView, cx: number, cy: number): MirrorSlot {
    const mat = new MeshBasicMaterial({ map: view.target.texture });
    const plane = new Mesh(new PlaneGeometry(2 * this.planeW, 2 * this.planeH), mat);
    plane.position.set(cx, cy, 0);
    plane.renderOrder = 10;
    this.overlayScene.add(plane);

    const frame = new Mesh(
      new PlaneGeometry(2 * this.planeW + 0.012, 2 * this.planeH + 0.012),
      new MeshBasicMaterial({ color: new Color(0x05070a) }),
    );
    frame.position.set(cx, cy, -0.001);
    frame.renderOrder = 9;
    this.overlayScene.add(frame);

    return { view, plane, frame };
  }

  /**
   * Render the three mirror views into their targets. Frame-skipped per
   * {@link CONFIG.mirrors.frameSkip} for performance.
   */
  update(car: PlayerCar): void {
    this.frameCount++;
    if (this.frameCount % (CONFIG.mirrors.frameSkip + 1) !== 0) return;

    const cam = this.scene.camera;
    const savedAspect = cam.aspect;
    const savedFov = cam.fov;
    const savedPos = cam.position.clone();
    const savedQuat = cam.quaternion.clone();

    const back = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
    for (const slot of this.slots) {
      const v = slot.view;
      const world = v.positionLocal.clone().applyQuaternion(car.root.quaternion).add(car.root.position);
      cam.position.copy(world);
      cam.quaternion.copy(car.root.quaternion).multiply(back);
      cam.aspect = v.target.width / v.target.height;
      cam.fov = CONFIG.mirrors.fov;
      cam.updateProjectionMatrix();

      this.scene.renderer.setRenderTarget(v.target);
      this.scene.renderer.clear();
      this.scene.renderer.render(this.scene.scene, cam);
    }

    // Restore main camera for the subsequent main render.
    this.scene.renderer.setRenderTarget(null);
    cam.aspect = savedAspect;
    cam.fov = savedFov;
    cam.position.copy(savedPos);
    cam.quaternion.copy(savedQuat);
    cam.updateProjectionMatrix();
  }

  /** Render the mirror planes on top of the main frame. Call after main render. */
  renderOverlay(): void {
    this.scene.renderer.autoClear = false;
    this.scene.renderer.render(this.overlayScene, this.overlayCamera);
    this.scene.renderer.autoClear = true;
  }

  resize(): void {
    this.mirrorW = Math.max(1, Math.floor(window.innerWidth * CONFIG.mirrors.resolutionScale));
    this.mirrorH = Math.max(1, Math.floor(window.innerHeight * CONFIG.mirrors.resolutionScale));
    for (const slot of this.slots) slot.view.target.setSize(this.mirrorW, this.mirrorH);
  }

  dispose(): void {
    for (const slot of this.slots) {
      slot.view.target.dispose();
      (slot.plane.material as MeshBasicMaterial).dispose();
      slot.plane.geometry.dispose();
      (slot.frame.material as MeshBasicMaterial).dispose();
      slot.frame.geometry.dispose();
    }
  }
}
