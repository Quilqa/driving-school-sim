import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three';
import { MeshFactory } from '../render/MeshFactory';
import type { CircleCollider } from '../physics/Collision';

/**
 * The driving-school autodrome (PRD §5.3) — modelled on the reference training
 * ground map: one big paved lot with a perimeter driving lane plus a set of
 * exercise stations laid out by region:
 *
 *   top-left   — serpentine (змейка)
 *   top        — start straight with stations 1–3
 *   top-right  — diagonal (45°) parking bays
 *   right      — perpendicular parking + roundabout
 *   centre     — crossroads with pedestrian crossings (station 5)
 *   bottom-left— slalom cones (stations 6, 8, 9)
 *   bottom-mid — garage / box parking
 *
 * Everything is painted/curbed onto the flat lot; grass islands break up the
 * tarmac the same way the map does. Numbered pins mark the 11 stations.
 *
 * Coordinate convention matches the rest of the sim: car forward is +Z, the
 * lot's long axis is X. World maps loosely to the image with +Z pointing "down".
 */

// --- lot + lane geometry ----------------------------------------------------
const LOT_HX = 98; // half-width of the paved lot (X)
const LOT_HZ = 52; // half-depth of the paved lot (Z)
const LANE_HX = 82; // perimeter lane half-extents
const LANE_HZ = 42;
const LANE_R = 14; // lane corner radius
const LANE_HALF = 4; // half lane width (≈8 m lane)

export class Track {
  readonly root = new Group();
  /** Perimeter driving lane centreline, clockwise (NPC + traffic path). */
  readonly centerline: Vector3[] = [];
  /** Solid obstacles the player car collides with. */
  readonly colliders: CircleCollider[] = [];
  private readonly factory: MeshFactory;

  // shared materials
  private readonly white = matte(0xf2f2ee, 0.75);
  private readonly yellow = matte(0xf2c20a, 0.7);
  private readonly islandGreen = matte(0x3f7d3a, 0.95);

  constructor(factory: MeshFactory) {
    this.factory = factory;

    this.buildGround();
    this.buildLot();
    this.buildPerimeterLane();
    this.buildGrassIslands();
    this.buildStartStraight();
    this.buildCrossroads();
    this.buildSerpentine();
    this.buildDiagonalParking();
    this.buildPerpendicularParking();
    this.buildParallelParking();
    this.buildGarageBoxes();
    this.buildSlalom();
    this.buildRoundabout();
    this.buildScenery();
    this.buildStationMarkers();
  }

  // ===========================================================================
  // Surfaces
  // ===========================================================================

  private buildGround(): void {
    const tex = makeNoiseTexture(0x4f7a3a, 0x3c5f2d);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set(80, 80);
    const ground = new Mesh(
      new PlaneGeometry(460, 460),
      new MeshStandardMaterial({ map: tex, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.04;
    ground.receiveShadow = true;
    this.root.add(ground);
  }

  private buildLot(): void {
    const tex = makeNoiseTexture(0x33373d, 0x2a2d32);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set(70, 40);
    const lot = new Mesh(
      new PlaneGeometry(LOT_HX * 2, LOT_HZ * 2),
      new MeshStandardMaterial({ map: tex, roughness: 0.96 }),
    );
    lot.rotation.x = -Math.PI / 2;
    lot.position.y = 0;
    lot.receiveShadow = true;
    this.root.add(lot);

    // Painted lot border line.
    this.paintPath(roundedRect(LOT_HX - 1.5, LOT_HZ - 1.5, 6), 0.25, this.white, 0.02);
  }

  private buildGrassIslands(): void {
    // Infield greens roughly where the map shows grass between exercise zones.
    const islands: Array<[number, number, number, number]> = [
      // x, z, halfW, halfD
      [-62, -24, 16, 9], // top-left serpentine infield
      [-30, -22, 8, 7],
      [-58, 26, 12, 9], // bottom-left slalom infield
      [-30, 30, 9, 8],
      [22, -2, 10, 6], // central island by the crossroads
    ];
    for (const [x, z, hw, hd] of islands) {
      this.grassPatch(x, z, hw, hd);
    }
  }

  // ===========================================================================
  // Perimeter driving lane (NPC path)
  // ===========================================================================

  private buildPerimeterLane(): void {
    const center = roundedRect(LANE_HX, LANE_HZ, LANE_R);
    this.centerline.push(...center);

    // Lane edge lines (solid) + dashed centreline.
    this.paintPath(roundedRect(LANE_HX + LANE_HALF, LANE_HZ + LANE_HALF, LANE_R + LANE_HALF), 0.25, this.white, 0.021);
    this.paintPath(roundedRect(LANE_HX - LANE_HALF, LANE_HZ - LANE_HALF, LANE_R - LANE_HALF), 0.25, this.white, 0.021);
    this.paintDashed(center, 0.2, this.yellow, 0.022, 1.6, 1.8);
  }

  // ===========================================================================
  // Stations / zones
  // ===========================================================================

  private buildStartStraight(): void {
    // Start/finish bar + a couple of crossings on the top straight (z=-LANE_HZ).
    const z = -LANE_HZ;
    this.crosswalk(-20, z, 8, Math.PI / 2);
    this.stopLine(-26, z, 8, Math.PI / 2);
  }

  private buildCrossroads(): void {
    // Central crossroads (station 5): two crossings forming an intersection.
    this.crosswalk(-2, -10, 8, 0);
    this.crosswalk(-2, 6, 8, 0);
    this.crosswalk(-12, -2, 8, Math.PI / 2);
    this.crosswalk(8, -2, 8, Math.PI / 2);
    // central stop lines
    this.stopLine(-2, -15, 8, 0);
    this.stopLine(13, -2, 8, Math.PI / 2);
  }

  private buildSerpentine(): void {
    // Painted serpentine lane (top-left) + cone gates to weave through.
    const pts: Vector3[] = [];
    const baseX = -86;
    const amp = 9;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = baseX + t * 40; // -86 .. -46
      const z = -30 + Math.sin(t * Math.PI * 2.2) * amp;
      pts.push(new Vector3(x, 0, z));
    }
    this.paintPath(pts, 0.2, this.white, 0.02, true);
    // Cones marking the gates.
    for (let i = 2; i < pts.length; i += 4) {
      const p = pts[i];
      this.cone(p.x, p.z - 2.4);
      this.cone(p.x, p.z + 2.4);
    }
  }

  private buildDiagonalParking(): void {
    // 45° echelon parking, top-right (x 46..86, z ≈ -46..-30).
    const mat = this.white;
    const angle = Math.PI / 4;
    const slotW = 3.0;
    const slotL = 5.4;
    const z = -42;
    for (let i = 0; i < 7; i++) {
      const x = 48 + i * 5.2;
      // each bay = two side lines drawn at 45°.
      for (const off of [-slotW / 2, slotW / 2]) {
        this.lineSeg(
          x + off,
          z + slotL / 2,
          x + off + Math.cos(angle) * slotL,
          z + slotL / 2 - Math.sin(angle) * slotL,
          0.18,
          mat,
        );
      }
    }
  }

  private buildPerpendicularParking(): void {
    // Perpendicular bays on the right (near station 10).
    const cx = 76;
    const startZ = -14;
    for (let i = 0; i < 4; i++) {
      this.paintBay(cx, startZ + i * 3.0, 2.7, 5.2, 0);
    }
  }

  private buildParallelParking(): void {
    // Parallel-parking pocket along the bottom lane (station near 6).
    const z = LANE_HZ - LANE_HALF - 3.2;
    const startX = -6;
    for (let i = 0; i < 3; i++) {
      this.paintBay(startX + i * 6.4, z, 6.0, 2.6, 0);
    }
  }

  private buildGarageBoxes(): void {
    // Garage / box-parking comb (bottom-mid, x 4..40, z 16..40).
    const baseX = 6;
    const baseZ = 30;
    const boxW = 3.0;
    const boxD = 6.0;
    for (let i = 0; i < 6; i++) {
      const x = baseX + i * 5.4;
      // painted bay floor outline
      this.paintBay(x, baseZ, boxW, boxD, 0);
      // curb side walls (the comb teeth)
      for (const off of [-boxW / 2 - 0.6, boxW / 2 + 0.6]) {
        this.curb(x + off, baseZ, 0.4, boxD, 0);
        this.colliders.push({ x: x + off, z: baseZ, radius: 0.5 });
        this.colliders.push({ x: x + off, z: baseZ - boxD / 2 + 1, radius: 0.5 });
        this.colliders.push({ x: x + off, z: baseZ + boxD / 2 - 1, radius: 0.5 });
      }
      // back wall
      this.curb(x, baseZ - boxD / 2 - 0.3, boxW + 1.4, 0.4, 0);
    }
  }

  private buildSlalom(): void {
    // Slalom cone line (bottom-left, stations 6/8/9 area).
    let i = 0;
    for (let x = -80; x <= -34; x += 6) {
      const z = 40 + (i % 2 === 0 ? -1.6 : 1.6);
      this.cone(x, z);
      i++;
    }
  }

  private buildRoundabout(): void {
    // Roundabout (right side, station 7) — grass island + curb ring + dashed ring.
    const cx = 66;
    const cz = 8;
    const islandR = 6;

    const island = new Mesh(
      new CircleGeometry(islandR, 32),
      this.islandGreen,
    );
    island.rotation.x = -Math.PI / 2;
    island.position.set(cx, 0.015, cz);
    island.receiveShadow = true;
    this.root.add(island);

    const curb = new Mesh(
      new TorusGeometry(islandR + 0.25, 0.22, 8, 36),
      matte(0xcfcfcf, 0.85),
    );
    curb.rotation.x = -Math.PI / 2;
    curb.position.set(cx, 0.12, cz);
    this.root.add(curb);

    // Dashed lane ring around the island.
    const ringPts: Vector3[] = [];
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 24) {
      ringPts.push(new Vector3(cx + Math.cos(a) * (islandR + 5), 0, cz + Math.sin(a) * (islandR + 5)));
    }
    this.paintDashed(ringPts, 0.2, this.white, 0.02, 1.4, 1.4);

    // The island itself is a solid obstacle.
    this.colliders.push({ x: cx, z: cz, radius: islandR + 0.4 });
  }

  private buildScenery(): void {
    // Trees fringing the lot (outside the tarmac).
    const positions: Array<[number, number]> = [
      [-105, -40], [-108, 10], [-104, 44], [-70, -60],
      [-10, -62], [40, -62], [104, -42], [108, 6],
      [104, 44], [60, 60], [10, 60], [-50, 61],
    ];
    for (const [x, z] of positions) {
      const t = this.factory.buildTree();
      t.position.set(x, 0, z);
      t.scale.setScalar(0.9 + Math.random() * 0.6);
      this.root.add(t);
      this.colliders.push({ x, z, radius: 0.7 });
    }
  }

  private buildStationMarkers(): void {
    const stations: Array<[string, number, number]> = [
      ['1', 31, -47],
      ['2', 2, -47],
      ['3', -22, -47],
      ['4', -49, -12],
      ['5', -10, -10],
      ['6', -8, 36],
      ['7', 60, 16],
      ['8', -85, 40],
      ['9', -50, 44],
      ['10', 80, -16],
      ['11', 55, -34],
    ];
    for (const [label, x, z] of stations) {
      const m = this.factory.buildStationMarker(label);
      m.position.set(x, 0, z);
      this.root.add(m);
    }
  }

  // ===========================================================================
  // Painting / construction helpers
  // ===========================================================================

  /** A flat grass rectangle laid over the tarmac. */
  private grassPatch(x: number, z: number, halfW: number, halfD: number): void {
    const m = new Mesh(new PlaneGeometry(halfW * 2, halfD * 2), this.islandGreen);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.012, z);
    m.receiveShadow = true;
    this.root.add(m);
  }

  /** A painted bay (floor tint + outline) of width w (X) and depth d (Z). */
  private paintBay(cx: number, cz: number, w: number, d: number, yaw: number): void {
    const lines: Array<[number, number, number, number]> = [
      [-w / 2, -d / 2, w / 2, -d / 2],
      [-w / 2, d / 2, w / 2, d / 2],
      [-w / 2, -d / 2, -w / 2, d / 2],
      [w / 2, -d / 2, w / 2, d / 2],
    ];
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (const [x0, z0, x1, z1] of lines) {
      this.lineSeg(
        cx + x0 * c - z0 * s,
        cz + x0 * s + z0 * c,
        cx + x1 * c - z1 * s,
        cz + x1 * s + z1 * c,
        0.14,
        this.white,
      );
    }
  }

  /** A low raised curb box (width w along X, depth d along Z). */
  private curb(x: number, z: number, w: number, d: number, yaw: number): void {
    const m = new Mesh(
      new BoxGeometry(w, 0.2, d),
      matte(0xc8c8c8, 0.9),
    );
    m.position.set(x, 0.1, z);
    m.rotation.y = yaw;
    m.castShadow = true;
    m.receiveShadow = true;
    this.root.add(m);
  }

  /** Zebra pedestrian crossing centred at (x,z); `width` spans across, yaw orients it. */
  private crosswalk(x: number, z: number, width: number, yaw: number): void {
    const stripes = 6;
    const gap = width / stripes;
    for (let i = 0; i < stripes; i++) {
      const off = -width / 2 + gap / 2 + i * gap;
      const m = new Mesh(new PlaneGeometry(gap * 0.55, 3.2), this.white);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = yaw;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      m.position.set(x + off * c, 0.025, z + off * s);
      this.root.add(m);
    }
  }

  /** A solid stop bar. */
  private stopLine(x: number, z: number, width: number, yaw: number): void {
    const m = new Mesh(new PlaneGeometry(0.5, width), this.white);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = yaw + Math.PI / 2;
    m.position.set(x, 0.025, z);
    this.root.add(m);
  }

  private cone(x: number, z: number): void {
    const cone = this.factory.buildCone();
    cone.position.set(x, 0, z);
    this.root.add(cone);
    this.colliders.push({ x, z, radius: 0.35 });
  }

  /** Draw a single thin painted segment between two ground points. */
  private lineSeg(x0: number, z0: number, x1: number, z1: number, thickness: number, mat: Material): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;
    const m = new Mesh(new PlaneGeometry(thickness, len), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(dz, dx) + Math.PI / 2;
    m.position.set((x0 + x1) / 2, 0.02, (z0 + z1) / 2);
    this.root.add(m);
  }

  /** Paint a continuous line following a polyline path. */
  private paintPath(points: Vector3[], thickness: number, mat: Material, y: number, open = false): void {
    const n = open ? points.length - 1 : points.length;
    for (let i = 0; i < n - (open ? 0 : 1); i++) {
      const p0 = points[i];
      const p1 = points[(i + 1) % points.length];
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.001) continue;
      const m = new Mesh(new PlaneGeometry(thickness, len * 1.05), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(dz, dx) + Math.PI / 2;
      m.position.set((p0.x + p1.x) / 2, y, (p0.z + p1.z) / 2);
      this.root.add(m);
    }
  }

  /** Paint a dashed line along a polyline using arc-length spacing. */
  private paintDashed(points: Vector3[], thickness: number, mat: Material, y: number, dash: number, gap: number): void {
    let carry = 0;
    let on = true;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      let segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      if (segLen < 1e-4) continue;
      const ux = (p1.x - p0.x) / segLen;
      const uz = (p1.z - p0.z) / segLen;
      let cursor = 0;
      while (cursor < segLen) {
        const remaining = (on ? dash : gap) - carry;
        const step = Math.min(remaining, segLen - cursor);
        if (on && step > 0.05) {
          const ax = p0.x + ux * cursor;
          const az = p0.z + uz * cursor;
          const bx = p0.x + ux * (cursor + step);
          const bz = p0.z + uz * (cursor + step);
          this.lineSeg(ax, az, bx, bz, thickness, mat);
        }
        cursor += step;
        carry += step;
        if (carry >= (on ? dash : gap) - 1e-6) {
          carry = 0;
          on = !on;
        }
      }
    }
    void y;
  }

  nearestCenterlineIndex(p: Vector3): number {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.centerline.length; i++) {
      const d = this.centerline[i].distanceToSquared(p);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }
}

// --- geometry / texture helpers --------------------------------------------

function matte(color: number, roughness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness });
}

/** Closed clockwise rounded-rectangle path centred at origin (XZ plane). */
function roundedRect(hx: number, hz: number, r: number, step = 2): Vector3[] {
  const pts: Vector3[] = [];
  const sx = hx - r;
  const sz = hz - r;
  const arc = (cx: number, cz: number, a0: number, a1: number) => {
    const steps = Math.max(4, Math.round((Math.abs(a1 - a0) * r) / step));
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      pts.push(new Vector3(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r));
    }
  };
  // top edge (z=-hz), +X
  for (let x = -sx; x <= sx; x += step) pts.push(new Vector3(x, 0, -hz));
  arc(sx, -sz, -Math.PI / 2, 0); // top-right
  for (let z = -sz; z <= sz; z += step) pts.push(new Vector3(hx, 0, z)); // right edge
  arc(sx, sz, 0, Math.PI / 2); // bottom-right
  for (let x = sx; x >= -sx; x -= step) pts.push(new Vector3(x, 0, hz)); // bottom edge
  arc(-sx, sz, Math.PI / 2, Math.PI); // bottom-left
  for (let z = sz; z >= -sz; z -= step) pts.push(new Vector3(-hx, 0, z)); // left edge
  arc(-sx, -sz, Math.PI, (3 * Math.PI) / 2); // top-left
  return pts;
}

function makeNoiseTexture(base: number, dark: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#' + base.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#' + dark.toString(16).padStart(6, '0');
  for (let i = 0; i < 220; i++) {
    ctx.globalAlpha = 0.25 + Math.random() * 0.4;
    ctx.beginPath();
    ctx.arc(Math.random() * 64, Math.random() * 64, Math.random() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return new CanvasTexture(c);
}
