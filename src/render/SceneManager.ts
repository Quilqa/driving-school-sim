import {
  AmbientLight,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { CONFIG } from '../config/GameConfig';

/**
 * Owns the Three.js renderer, scene graph, camera, lighting and sky.
 * The simulation layers attach their object3Ds to {@link SceneManager.scene}.
 *
 * Per TRD §11 we cap pixel ratio and enable shadows cheaply (single directional
 * light with a reasonable shadow map).
 */
export class SceneManager {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatioCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    // Three.js r160+ defaults outputColorSpace to SRGBColorSpace; textures are
    // authored in sRGB, so the default colour pipeline is correct as-is.

    this.scene = new Scene();
    // Soft blue sky; a light fog hides the world edges on the flat autodrome.
    this.scene.background = new Color(0x9fc4e8);
    this.scene.fog = new Fog(0x9fc4e8, 120, 360);

    this.camera = new PerspectiveCamera(
      CONFIG.camera.fov,
      window.innerWidth / window.innerHeight,
      CONFIG.camera.near,
      CONFIG.camera.far,
    );

    this.setupLights();
  }

  private setupLights(): void {
    const hemi = new HemisphereLight(0xbfd8ff, 0x4a5560, 0.85);
    this.scene.add(hemi);

    const sun = new DirectionalLight(0xfff4e0, 1.15);
    sun.position.set(60, 90, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 300;
    const d = 110;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    this.scene.add(sun);
    this.scene.add(sun.target);

    const fill = new AmbientLight(0x404858, 0.4);
    this.scene.add(fill);
  }

  onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** Render with a specific camera (used by mirrors and mini-views). */
  renderWith(camera: PerspectiveCamera): void {
    this.renderer.render(this.scene, camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
