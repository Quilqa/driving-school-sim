import { GameLoop } from './core/GameLoop';
import { KeyboardInput, type InputState } from './core/Input';
import { useHud } from './core/Store';
import { TRACK } from './config/GameConfig';
import { SceneManager } from './render/SceneManager';
import { MeshFactory } from './render/MeshFactory';
import { Track } from './world/Track';
import { SignFactory } from './world/SignFactory';
import { PlayerCar } from './entities/PlayerCar';
import { NpcCar } from './entities/NpcCar';
import { TrafficLight } from './entities/TrafficLight';
import { Barrier } from './entities/Barrier';
import { CameraRig } from './camera/CameraRig';
import { Mirrors } from './camera/Mirrors';
import { HUD } from './ui/HUD';
import { EngineSound } from './audio/EngineSound';
import { PlayerController } from './physics/PlayerController';
import { resolvePlayerCollisions, type CircleCollider } from './physics/Collision';

/** Player car collision radius (approximates the 1.9 m-wide chassis). */
const PLAYER_COLLIDER_RADIUS = 1.3;

/**
 * Top-level composition root.
 *
 * Wires the autodrome world, player car + controller, NPC, traffic light,
 * barrier, cameras, mirrors, HUD and audio into the fixed-step game loop.
 * The order per frame follows TRD §2.2:
 *   input → physics step(s) → sync 3D → cameras/mirrors → render → HUD.
 */
export class Game {
  private readonly scene: SceneManager;
  private readonly loop: GameLoop;
  private readonly input: KeyboardInput;
  private readonly factory = new MeshFactory();
  private readonly track: Track;
  private readonly player: PlayerCar;
  private readonly controller: PlayerController;
  private readonly npc: NpcCar;
  private readonly light: TrafficLight;
  private readonly barrier: Barrier;
  private readonly rig: CameraRig;
  private readonly mirrors: Mirrors;
  private readonly hud: HUD;
  private readonly audio: EngineSound;

  /** Static obstacles (built once); the NPC is added dynamically each step. */
  private readonly staticColliders: CircleCollider[];
  private readonly canvas: HTMLCanvasElement;
  private readonly npcStartIndex: number;

  private cachedInput: InputState | null = null;
  private started = false;
  private paused = false;
  private disposed = false;
  private readonly onResize = () => this.handleResize();
  private readonly onFirstKey = () => this.audio.resume();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new SceneManager(canvas);

    // --- World ---
    this.track = new Track(this.factory);
    this.scene.scene.add(this.track.root);

    const signFactory = new SignFactory();
    const signs = signFactory.buildAll(this.factory);
    this.scene.scene.add(signs);

    // --- Player ---
    this.player = new PlayerCar(this.factory, {
      x: TRACK.spawn.x,
      y: TRACK.spawn.y,
      z: TRACK.spawn.z,
      heading: TRACK.spawn.heading,
    });
    this.scene.scene.add(this.player.root);

    // --- Traffic light beside the start-straight stop line (also obeyed by NPC) ---
    const lightPos: [number, number, number] = [-26, 0, -47];
    this.light = new TrafficLight(this.factory, lightPos, 0);
    this.scene.scene.add(this.light.root);

    // --- Boom barrier guarding the right-side parking/roundabout entrance ---
    const barrierPos: [number, number, number] = [44, 0, -36];
    this.barrier = new Barrier(this.factory, barrierPos, 0);
    this.scene.scene.add(this.barrier.root);

    // --- NPC, placed partway around the perimeter lane (away from the player) ---
    this.npcStartIndex = Math.floor(this.track.centerline.length * 0.45);
    this.npc = new NpcCar(this.factory, this.track.centerline, this.npcStartIndex);
    this.scene.scene.add(this.npc.root);

    // --- Collision world: scenery + roadside signs + light pole + barrier post.
    this.staticColliders = [
      ...this.track.colliders,
      ...signFactory.layout().map((s) => ({ x: s.position.x, z: s.position.z, radius: 0.3 })),
      { x: lightPos[0], z: lightPos[2], radius: 0.3 }, // traffic-light pole
      { x: barrierPos[0], z: barrierPos[2], radius: 0.4 }, // barrier post
    ];

    // --- Cameras / mirrors / HUD / audio ---
    this.rig = new CameraRig(this.scene.camera);
    this.rig.attach(this.canvas); // mouse wheel zoom + hold-LMB free-look
    this.mirrors = new Mirrors(this.scene);
    this.hud = new HUD(document.body);
    this.audio = new EngineSound();

    this.controller = new PlayerController(this.player, this.audio);

    // --- Input ---
    this.input = new KeyboardInput();
    this.input.attach();
    window.addEventListener('keydown', this.onFirstKey, { once: true });
    window.addEventListener('resize', this.onResize);

    // --- Loop ---
    this.loop = new GameLoop({
      onStep: (dt) => this.step(dt),
      onRender: (alpha, realDt) => this.render(alpha, realDt),
    });
  }

  get isStarted(): boolean {
    return this.started;
  }
  get isPaused(): boolean {
    return this.paused;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.paused = false;
    useHud.getState().set({ ready: true });
    this.loop.start();
  }

  /** Pause the simulation (loop + audio). */
  pause(): void {
    if (!this.started || this.paused) return;
    this.paused = true;
    this.loop.stop();
    this.audio.setPaused(true);
  }

  /** Resume after a pause. */
  resume(): void {
    if (!this.started || !this.paused) return;
    this.paused = false;
    this.audio.setPaused(false);
    this.loop.start();
  }

  /** Reset the world to its initial state and keep playing. */
  restart(): void {
    this.player.reset({
      x: TRACK.spawn.x,
      y: TRACK.spawn.y,
      z: TRACK.spawn.z,
      heading: TRACK.spawn.heading,
    });
    this.controller.reset();
    this.npc.reset(this.npcStartIndex);
    this.rig.reset();
    this.cachedInput = null;
    if (this.paused) this.resume();
  }

  /** Fixed-step update: input → controller → entities → mirrors prep. */
  private step(dt: number): void {
    const input = this.input.sample();
    this.cachedInput = input;

    // Player
    this.controller.apply(input, dt);
    // Resolve collisions against static scenery + the moving NPC before the
    // pose is latched, so the car physically stops instead of driving through.
    const npcPos = this.npc.root.position;
    resolvePlayerCollisions(this.player.dynamics.state, PLAYER_COLLIDER_RADIUS, [
      ...this.staticColliders,
      { x: npcPos.x, z: npcPos.z, radius: 1.6 },
    ]);
    this.player.captureStep();

    // World entities
    this.light.step(dt);
    this.barrier.step(dt);

    // NPC obeys the light at the start-straight stop line & avoids the player.
    const stopX = -26;
    this.npc.step(dt, this.player.root.position, this.light, stopX);

    // Handle camera/help actions (edge-triggered).
    if (input.cycleCamera) this.rig.cycleMode();
    if (input.toggleMap) this.rig.toggleMap();
    if (input.resetLook) this.rig.resetLook();
    else this.rig.setLook(input.look);
    if (input.toggleHelp) useHud.getState().set({ showHelp: !useHud.getState().showHelp });
    useHud.getState().set({ cameraMode: this.rig.mode });
  }

  /** Per-frame render: sync visuals, position camera, render mirrors, blit. */
  private render(_alpha: number, realDt: number): void {
    this.player.renderUpdate(_alpha, realDt);
    this.rig.update(this.player, realDt);

    // Render mirrors into their targets, then the main frame, then the mirror
    // overlay on top.
    this.mirrors.update(this.player);
    this.scene.render();
    this.mirrors.renderOverlay();

    // Drive the engine audio from the latest RPM.
    const s = this.player.dynamics.state;
    this.audio.update(s.rpm, this.cachedInput?.throttle ?? 0, this.controller.engineOn);
  }

  private handleResize(): void {
    this.scene.onResize();
    this.mirrors.resize();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loop.stop();
    this.input.detach();
    this.rig.detach();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onFirstKey);
    this.mirrors.dispose();
    this.hud.dispose();
    this.scene.dispose();
  }
}
