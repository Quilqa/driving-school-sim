import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  type Material,
  type MeshStandardMaterialParameters,
  type Texture,
} from 'three';
import { CONFIG, type SignType } from '../config/GameConfig';

/**
 * Procedural low-poly asset generation (TRD §8, §10).
 *
 * Instead of shipping .glb models with a Draco pipeline, the MVP builds simple
 * but readable meshes in code. This keeps the bundle tiny, avoids asset loading
 * stalls, and is easy to tweak. Models can be swapped for glTF later — the
 * factory returns stable shapes that the entity layer depends on.
 */
export class MeshFactory {
  /** Build a stylised passenger car body with separately-addressable wheels. */
  buildCar(opts: { bodyColor: number; isPlayer?: boolean }): {
    root: Group;
    wheels: Mesh[];
    frontWheelPivots: Group[];
    steeringWheelMesh: Mesh;
    brakeLightMeshes: Mesh[];
    reverseLightMeshes: Mesh[];
    headlightMeshes: Mesh[];
    signalLeftMeshes: Mesh[];
    signalRightMeshes: Mesh[];
  } {
    const root = new Group();
    const cfg = CONFIG.car;

    const bodyMat = mat({ color: opts.bodyColor, metalness: 0.35, roughness: 0.45 });
    const glassMat = mat({
      color: 0x223044,
      metalness: 0.6,
      roughness: 0.15,
      transparent: true,
      opacity: 0.75,
    });
    const darkMat = mat({ color: 0x14161a, roughness: 0.7 });
    const chromeMat = mat({ color: 0xb8c0cc, metalness: 0.9, roughness: 0.3 });
    const lightMat = mat({
      color: 0xfff2cc,
      emissive: 0x88774a,
      emissiveIntensity: 0.6,
    });
    const redMat = mat({ color: 0xc81e1e, emissive: 0x440000, emissiveIntensity: 0.3 });
    const amberMat = mat({ color: 0xff9e1b, emissive: 0x000000, emissiveIntensity: 0 });

    // Lower body
    const lower = new Mesh(new BoxGeometry(cfg.width, 0.6, cfg.length), bodyMat);
    lower.position.y = 0.55;
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    // Cabin
    const cabin = new Mesh(
      new BoxGeometry(cfg.width * 0.86, 0.62, cfg.length * 0.5),
      bodyMat,
    );
    cabin.position.set(0, 1.12, -cfg.length * 0.05);
    cabin.castShadow = true;
    root.add(cabin);

    // Greenhouse windows
    const greenhouse = new Mesh(
      new BoxGeometry(cfg.width * 0.9, 0.5, cfg.length * 0.54),
      glassMat,
    );
    greenhouse.position.set(0, 1.16, -cfg.length * 0.05);
    root.add(greenhouse);

    // Slanted windshield + rear window for a less boxy silhouette.
    const windshield = slab(glassMat, cfg.width * 0.84, 0.5, 0.06);
    windshield.position.set(0, 1.16, cfg.length * 0.2);
    windshield.rotation.x = -0.5;
    root.add(windshield);
    const rearWindow = slab(glassMat, cfg.width * 0.84, 0.46, 0.06);
    rearWindow.position.set(0, 1.16, -cfg.length * 0.3);
    rearWindow.rotation.x = 0.55;
    root.add(rearWindow);

    // Bumpers
    const bumperGeo = new BoxGeometry(cfg.width * 1.02, 0.18, 0.3);
    const fBumper = new Mesh(bumperGeo, chromeMat);
    fBumper.position.set(0, 0.45, cfg.length / 2 - 0.05);
    root.add(fBumper);
    const rBumper = new Mesh(bumperGeo, chromeMat);
    rBumper.position.set(0, 0.45, -cfg.length / 2 + 0.05);
    root.add(rBumper);

    // Headlights
    const headlightGeo = new BoxGeometry(0.34, 0.16, 0.06);
    const headlightMeshes: Mesh[] = [];
    for (const sx of [-1, 1]) {
      const hl = new Mesh(headlightGeo, lightMat.clone());
      hl.position.set(sx * cfg.width * 0.36, 0.62, cfg.length / 2 - 0.02);
      root.add(hl);
      headlightMeshes.push(hl);
    }

    // Tail lights + reverse lights
    const brakeGeo = new BoxGeometry(0.42, 0.18, 0.06);
    const brakeLightMeshes: Mesh[] = [];
    const reverseLightMeshes: Mesh[] = [];
    const reverseGeo = new BoxGeometry(0.12, 0.1, 0.06);
    const reverseMat = mat({ color: 0xffffff, emissive: 0x222222, emissiveIntensity: 0 });
    for (const sx of [-1, 1]) {
      const tl = new Mesh(brakeGeo, redMat.clone());
      tl.position.set(sx * cfg.width * 0.34, 0.62, -cfg.length / 2 + 0.02);
      root.add(tl);
      brakeLightMeshes.push(tl);
      const rl = new Mesh(reverseGeo, reverseMat.clone());
      rl.position.set(sx * cfg.width * 0.2, 0.62, -cfg.length / 2 + 0.02);
      root.add(rl);
      reverseLightMeshes.push(rl);
    }

    // Turn signals (front, for clarity of indicating direction).
    const signalGeo = new BoxGeometry(0.16, 0.1, 0.05);
    const signalLeftMeshes: Mesh[] = [];
    const signalRightMeshes: Mesh[] = [];
    for (const sx of [-1, 1]) {
      const sg = new Mesh(signalGeo, amberMat.clone());
      sg.position.set(sx * cfg.width * 0.46, 0.62, cfg.length / 2 - 0.02);
      root.add(sg);
      (sx < 0 ? signalLeftMeshes : signalRightMeshes).push(sg);
    }

    // Door handles
    for (const sx of [-1, 1]) {
      for (const sz of [-0.3, 0.6]) {
        const h = new Mesh(new BoxGeometry(0.04, 0.05, 0.18), chromeMat);
        h.position.set(sx * cfg.width * 0.5, 0.78, sz);
        root.add(h);
      }
    }

    // Wheels — front pair wrapped in pivots (for visual steering), rear direct.
    const wheelGeo = new CylinderGeometry(
      cfg.wheelRadius,
      cfg.wheelRadius,
      cfg.wheelWidth,
      16,
    );
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = mat({ color: 0x1a1a1c, roughness: 0.85 });
    const hubMat = mat({ color: 0x9aa3ad, metalness: 0.8, roughness: 0.3 });
    const wheels: Mesh[] = [];
    const frontWheelPivots: Group[] = [];
    const halfWheelBase = cfg.wheelBase / 2;
    const halfTrack = cfg.trackWidth / 2;
    const positions: Array<[number, number, boolean]> = [
      [halfTrack, halfWheelBase, true],
      [-halfTrack, halfWheelBase, true],
      [halfTrack, -halfWheelBase, false],
      [-halfTrack, -halfWheelBase, false],
    ];
    for (const [px, pz, isFront] of positions) {
      const wheel = new Mesh(wheelGeo, wheelMat);
      wheel.castShadow = true;

      const hub = new Mesh(
        new CylinderGeometry(cfg.wheelRadius * 0.45, cfg.wheelRadius * 0.45, cfg.wheelWidth + 0.01, 8),
        hubMat,
      );
      hub.rotation.z = Math.PI / 2;
      wheel.add(hub);

      if (isFront) {
        const pivot = new Group();
        pivot.position.set(px, cfg.wheelRadius, pz);
        wheel.position.set(0, 0, 0);
        pivot.add(wheel);
        pivot.userData.isFrontWheel = true;
        root.add(pivot);
        frontWheelPivots.push(pivot);
      } else {
        wheel.position.set(px, cfg.wheelRadius, pz);
        root.add(wheel);
      }
      wheels.push(wheel);
    }

    // Interior: dashboard + steering wheel for first-person immersion.
    const dash = new Mesh(new BoxGeometry(cfg.width * 0.8, 0.18, 0.4), darkMat);
    dash.position.set(-0.4, 0.92, 0.55);
    root.add(dash);

    const steeringWheelMesh = new Mesh(new TorusGeometry(0.18, 0.022, 8, 24), darkMat);
    steeringWheelMesh.position.set(-0.4, 0.95, 0.42);
    steeringWheelMesh.rotation.set(Math.PI / 2 - 0.35, 0, 0);
    root.add(steeringWheelMesh);

    // Driver headrest to anchor first-person sense of place.
    const seat = new Mesh(new BoxGeometry(0.5, 0.6, 0.5), darkMat);
    seat.position.set(-0.4, 0.85, -0.2);
    root.add(seat);

    void opts.isPlayer;

    return {
      root,
      wheels,
      frontWheelPivots,
      steeringWheelMesh,
      brakeLightMeshes,
      reverseLightMeshes,
      headlightMeshes,
      signalLeftMeshes,
      signalRightMeshes,
    };
  }

  /** A vertical pole of given height and radius. */
  buildPole(height: number, radius = 0.06, color = 0x8a8f98): Group {
    const g = new Group();
    const pole = new Mesh(
      new CylinderGeometry(radius, radius * 1.1, height, 10),
      mat({ color, metalness: 0.6, roughness: 0.4 }),
    );
    pole.position.y = height / 2;
    pole.castShadow = true;
    g.add(pole);
    return g;
  }

  /** A road-sign: pole + shaped plate with a generated label texture. */
  buildSign(type: SignType): Group {
    const g = new Group();
    g.add(this.buildPole(2.2, 0.05, 0x9aa0a8));
    const plate = this.buildSignPlate(type);
    plate.position.y = 1.95;
    plate.castShadow = true;
    g.add(plate);
    g.userData.signType = type;
    return g;
  }

  private buildSignPlate(type: SignType): Mesh {
    let shape: 'circle' | 'triangle' | 'octagon' | 'square' = 'circle';
    let bg = 0xffffff;
    let border = 0x000000;
    switch (type) {
      case 'stop':
        shape = 'octagon';
        bg = 0xc81e1e;
        border = 0xffffff;
        break;
      case 'priority':
        shape = 'square';
        bg = 0xffd400;
        border = 0x000000;
        break;
      case 'yield':
        shape = 'triangle';
        bg = 0xffffff;
        border = 0xc81e1e;
        break;
      case 'one_way':
      case 'no_entry':
        shape = 'circle';
        bg = 0xffffff;
        border = 0xc81e1e;
        break;
      case 'speed_limit_40':
      case 'speed_limit_60':
      case 'speed_limit_90':
        shape = 'circle';
        bg = 0xffffff;
        border = 0x000000;
        break;
    }
    const size = 0.6;
    let geo;
    if (shape === 'circle') geo = new CircleGeometry(size / 2, 28);
    else if (shape === 'octagon') geo = new CircleGeometry(size / 2, 8);
    else if (shape === 'triangle') geo = new CircleGeometry(size / 2, 3);
    else geo = new PlaneGeometry(size, size);

    const tex = this.makeSignTexture(type, bg, border);
    const plate = new Mesh(
      geo,
      mat({ map: tex, side: 2, roughness: 0.6 }),
    );
    plate.rotation.y = Math.PI; // face -Z by default; callers orient them
    if (shape === 'triangle') plate.rotation.z = Math.PI;
    return plate;
  }

  private makeSignTexture(type: SignType, bg: number, border: number): Texture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#' + bg.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#' + border.toString(16).padStart(6, '0');
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, 116, 116);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let label = '';
    switch (type) {
      case 'stop':
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 30px Arial';
        label = 'STOP';
        break;
      case 'priority':
        ctx.fillStyle = '#101216';
        ctx.fillRect(54, 6, 20, 116);
        ctx.fillRect(6, 54, 116, 20);
        break;
      case 'yield':
        break;
      case 'one_way':
        ctx.fillStyle = '#101216';
        ctx.font = 'bold 80px Arial';
        label = '→';
        break;
      case 'no_entry':
        ctx.fillStyle = '#c81e1e';
        ctx.beginPath();
        ctx.arc(64, 64, 36, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'speed_limit_40':
        ctx.fillStyle = '#101216';
        ctx.font = 'bold 48px Arial';
        label = '40';
        break;
      case 'speed_limit_60':
        ctx.fillStyle = '#101216';
        ctx.font = 'bold 48px Arial';
        label = '60';
        break;
      case 'speed_limit_90':
        ctx.fillStyle = '#101216';
        ctx.font = 'bold 48px Arial';
        label = '90';
        break;
    }
    if (label) ctx.fillText(label, 64, 66);

    const tex = new CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  /** A traffic light head: pole + arm + box with three emissive lamp discs. */
  buildTrafficLight(): { root: Group; red: Mesh; yellow: Mesh; green: Mesh } {
    const g = new Group();
    g.add(this.buildPole(3.4, 0.06, 0x6a6f78));

    const headMat = mat({ color: 0x1c2026, roughness: 0.7 });
    const head = new Mesh(new BoxGeometry(0.32, 0.92, 0.28), headMat);
    head.position.set(0, 2.9, 0.18);
    head.castShadow = true;
    g.add(head);

    const arm = new Mesh(new BoxGeometry(0.06, 0.06, 0.4), headMat);
    arm.position.set(0, 3.2, 0);
    g.add(arm);

    const lampGeo = new CircleGeometry(0.1, 18);
    const mk = (y: number, color: number) => {
      const m = new Mesh(lampGeo, mat({ color, emissive: color, emissiveIntensity: 0.1 }));
      m.position.set(0, y, 0.33);
      head.add(m);
      return m;
    };
    const red = mk(0.3, 0xff2222);
    const yellow = mk(0, 0xffcc00);
    const green = mk(-0.3, 0x22ff44);
    return { root: g, red, yellow, green };
  }

  /** A boom barrier: base post + a tilting arm (pivot at one end). */
  buildBarrier(): { root: Group; arm: Group } {
    const g = new Group();
    const postMat = mat({ color: 0xd8b94a, metalness: 0.3, roughness: 0.5 });
    const post = new Mesh(new BoxGeometry(0.2, 1.1, 0.2), postMat);
    post.position.y = 0.55;
    post.castShadow = true;
    g.add(post);

    const arm = new Group();
    const armMat = mat({ color: 0xc81e1e, roughness: 0.6 });
    const armMesh = new Mesh(new BoxGeometry(3.2, 0.1, 0.12), armMat);
    armMesh.position.x = 1.6;
    armMesh.castShadow = true;
    arm.add(armMesh);
    const stripeMat = mat({ color: 0xf5f5f5 });
    for (let i = 0; i < 4; i++) {
      const s = new Mesh(new BoxGeometry(0.3, 0.105, 0.13), stripeMat);
      s.position.set(0.5 + i * 0.7, 0, 0);
      arm.add(s);
    }
    arm.position.y = 1.05;
    g.add(arm);
    return { root: g, arm };
  }

  /** A simple kerb segment. */
  buildKerb(length: number): Mesh {
    const m = new Mesh(
      new BoxGeometry(length, 0.18, 0.3),
      mat({ color: 0xb8b8b8, roughness: 0.9 }),
    );
    m.receiveShadow = true;
    return m;
  }

  /** A small low-poly tree. */
  buildTree(): Group {
    const g = new Group();
    const trunk = new Mesh(
      new CylinderGeometry(0.12, 0.16, 1.6, 7),
      mat({ color: 0x6b4a2a, roughness: 0.9 }),
    );
    trunk.position.y = 0.8;
    trunk.castShadow = true;
    g.add(trunk);
    const leafMat = mat({ color: 0x3f7d3a, roughness: 0.85 });
    for (let i = 0; i < 3; i++) {
      const foliage = new Mesh(new OctahedronGeometry(0.9 + i * 0.15, 0), leafMat);
      foliage.position.y = 1.8 + i * 0.45;
      foliage.castShadow = true;
      g.add(foliage);
    }
    return g;
  }

  /** A numbered exercise-station marker: red map-pin on a thin post. */
  buildStationMarker(label: string): Group {
    const g = new Group();
    const post = new Mesh(
      new CylinderGeometry(0.06, 0.06, 2.0, 8),
      mat({ color: 0x2a2e35, roughness: 0.6 }),
    );
    post.position.y = 1.0;
    post.castShadow = true;
    g.add(post);

    const ball = new Mesh(
      new SphereGeometry(0.55, 20, 16),
      mat({ color: 0xd11a1a, roughness: 0.45, emissive: 0x3a0000, emissiveIntensity: 0.3 }),
    );
    ball.position.y = 2.35;
    ball.castShadow = true;
    g.add(ball);

    const tex = this.makeNumberTexture(label);
    for (const front of [true, false]) {
      const plate = new Mesh(
        new CircleGeometry(0.4, 20),
        mat({ map: tex, transparent: true, side: 2, roughness: 0.5 }),
      );
      plate.position.set(0, 2.35, front ? 0.56 : -0.56);
      if (!front) plate.rotation.y = Math.PI;
      g.add(plate);
    }
    g.userData.station = label;
    return g;
  }

  private makeNumberTexture(label: string): Texture {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d11a1a';
    ctx.font = 'bold 82px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 64, 72);
    const tex = new CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  /** A traffic cone for slalom/exercise markers. */
  buildCone(): Group {
    const g = new Group();
    const cone = new Mesh(
      new ConeGeometry(0.25, 0.6, 14),
      mat({ color: 0xe06a1a, roughness: 0.6 }),
    );
    cone.position.y = 0.3;
    cone.castShadow = true;
    g.add(cone);
    const base = new Mesh(
      new BoxGeometry(0.4, 0.05, 0.4),
      mat({ color: 0x1a1a1a }),
    );
    base.position.y = 0.025;
    g.add(base);
    return g;
  }
}

// --- tiny helpers to keep construction sites terse ---------------------------
function mat(p: MeshStandardMaterialParameters): MeshStandardMaterial {
  return new MeshStandardMaterial(p);
}
function slab(m: Material, w: number, h: number, d: number): Mesh {
  return new Mesh(new BoxGeometry(w, h, d), m);
}
