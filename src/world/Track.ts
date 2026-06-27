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
 * The driving-school autodrome (PRD §5.3), modelled on the reference map.
 *
 * Design: a GRASS field base with a single-shade ASPHALT network laid on top —
 * a perimeter loop, a central 4-way crossroads and four quadrant pads for the
 * exercise zones. Because every paved piece shares one material, overlaps are
 * invisible (no z-fighting / shade seams), and the grass simply shows through
 * the gaps between pads and roads — curbed verges exactly like the real ground.
 *
 * Layout (top-down, north = -Z):
 *   perimeter      loop road (main circuit / NPC path)
 *   centre         crossroads with crossings (station 5)
 *   top-left       serpentine (змейка)
 *   top-right      diagonal parking + perpendicular parking (station 10)
 *   bottom-left    slalom + parallel parking
 *   bottom-right   garage boxes + roundabout (station 7)
 */

const LANE_HX = 80;
const LANE_HZ = 40;
const LANE_R = 13;
const PHALF = 6; // perimeter road half-width
const AHALF = 6; // avenue half-width
const BOX = 9; // half-size of the open crossroads box

const Y_GRASS = 0.012;
const Y_MARK = 0.02;
const Y_ZEBRA = 0.025;
const Y_ARROW = 0.03;

const ROUNDABOUT = { x: 64, z: 18, r: 6 };

// Quadrant pads: [cx, cz, halfW, halfD]
const PAD_TL: Pad = [-42, -21, 28, 11];
const PAD_TR: Pad = [42, -21, 28, 11];
const PAD_BL: Pad = [-42, 21, 28, 11];
const PAD_BR: Pad = [32, 21, 21, 11];
type Pad = [number, number, number, number];

export class Track {
  readonly root = new Group();
  readonly centerline: Vector3[] = [];
  readonly colliders: CircleCollider[] = [];
  private readonly factory: MeshFactory;

  private readonly asphalt = makeAsphalt();
  private readonly white = matte(0xece9df, 0.7);
  private readonly curbMat = matte(0xc8ced5, 0.8);
  private readonly islandGreen = matte(0x4a8b41, 0.95);

  constructor(factory: MeshFactory) {
    this.factory = factory;

    this.buildGround();
    this.buildAsphalt();
    this.buildPerimeter();
    this.buildCrossroads();
    this.buildVerges();
    this.buildPadDetails();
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
  // Base surfaces
  // ===========================================================================

  private buildGround(): void {
    const tex = makeNoiseTexture(0x53803d, 0x3f6630);
    tex.wrapS = tex.wrapT = RepeatWrapping;
    tex.repeat.set(70, 70);
    const ground = new Mesh(new PlaneGeometry(420, 320), new MeshStandardMaterial({ map: tex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.root.add(ground);
  }

  /** All paved surfaces, one shared material so overlaps never show. */
  private buildAsphalt(): void {
    // Perimeter ring.
    this.ribbon(roundedRect(LANE_HX, LANE_HZ, LANE_R), PHALF);
    // Central avenues (cross at origin).
    this.slab(0, 0, LANE_HX - PHALF, AHALF); // horizontal
    this.slab(0, 0, AHALF, LANE_HZ - PHALF); // vertical
    // Quadrant pads.
    for (const [cx, cz, hw, hd] of [PAD_TL, PAD_TR, PAD_BL, PAD_BR]) this.slab(cx, cz, hw, hd);
    // Roundabout band + connector up to the horizontal avenue.
    this.disc(ROUNDABOUT.x, ROUNDABOUT.z, ROUNDABOUT.r + AHALF + 1);
    this.slab(ROUNDABOUT.x, 9, AHALF, 6);
  }

  // ===========================================================================
  // Road markings
  // ===========================================================================

  private buildPerimeter(): void {
    const center = roundedRect(LANE_HX, LANE_HZ, LANE_R);
    this.centerline.push(...center);
    this.paintPath(roundedRect(LANE_HX + PHALF, LANE_HZ + PHALF, LANE_R + PHALF), 0.24, this.white, Y_MARK);
    this.paintPath(roundedRect(LANE_HX - PHALF, LANE_HZ - PHALF, LANE_R - PHALF), 0.24, this.white, Y_MARK);
    this.paintDashed(center, 0.18, this.white, Y_MARK, 2.6, 3.0);

    const n = center.length;
    for (let k = 0; k < 8; k++) {
      const i = Math.floor((k + 0.5) * (n / 8)) % n;
      const a = center[i];
      const b = center[(i + 2) % n];
      this.arrow((a.x + b.x) / 2, (a.z + b.z) / 2, Math.atan2(b.z - a.z, b.x - a.x));
    }
  }

  private buildCrossroads(): void {
    const innerX = LANE_HX - PHALF;
    const innerZ = LANE_HZ - PHALF;
    // Avenue edge lines, broken around the central box.
    this.edges(-innerX, 0, -BOX, 0, AHALF);
    this.edges(BOX, 0, innerX, 0, AHALF);
    this.edges(0, -innerZ, 0, -BOX, AHALF);
    this.edges(0, BOX, 0, innerZ, AHALF);
    this.dash(-innerX, 0, -BOX, 0);
    this.dash(BOX, 0, innerX, 0);
    this.dash(0, -innerZ, 0, -BOX);
    this.dash(0, BOX, 0, innerZ);

    // Crossings + stop bars (station 5).
    this.crosswalk(0, -BOX, AHALF * 2 - 1, 0);
    this.crosswalk(0, BOX, AHALF * 2 - 1, 0);
    this.crosswalk(-BOX, 0, AHALF * 2 - 1, Math.PI / 2);
    this.crosswalk(BOX, 0, AHALF * 2 - 1, Math.PI / 2);
    this.stopBar(0, -BOX - 1.4, AHALF - 0.5, 0);
    this.stopBar(0, BOX + 1.4, AHALF - 0.5, 0);
    this.stopBar(BOX + 1.4, 0, AHALF - 0.5, Math.PI / 2);
    this.stopBar(-BOX - 1.4, 0, AHALF - 0.5, Math.PI / 2);

    // Crossings where the vertical avenue meets the perimeter (top & bottom).
    this.crosswalk(0, -innerZ + 2, AHALF * 2 - 1, 0);
    this.crosswalk(0, innerZ - 2, AHALF * 2 - 1, 0);

    // Start bar + crossing on the top straight.
    this.lineSeg(-30, -LANE_HZ - PHALF + 0.6, -30, -LANE_HZ + PHALF - 0.6, 0.7, this.white);
    this.crosswalk(-20, -LANE_HZ, PHALF * 2 - 1.5, Math.PI / 2);
  }

  /** Painted borders framing each pad + a turn-circle exercise. */
  private buildPadDetails(): void {
    for (const [cx, cz, hw, hd] of [PAD_TL, PAD_TR, PAD_BL, PAD_BR]) {
      this.paintBay(cx, cz, (hw - 1.5) * 2, (hd - 1.5) * 2, 0);
    }
    // Turn-around circle in the empty right of the bottom-left pad.
    const circle: Vector3[] = [];
    const ccx = PAD_BL[0] + PAD_BL[2] - 8;
    const ccz = PAD_BL[1];
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += Math.PI / 24) {
      circle.push(new Vector3(ccx + Math.cos(a) * 6, 0, ccz + Math.sin(a) * 6));
    }
    this.paintPath(circle, 0.16, this.white, Y_MARK);
  }

  /** Decorative curbs lining the grass verges that frame the central avenues. */
  private buildVerges(): void {
    for (const [cx, cz, hw, hd] of [PAD_TL, PAD_TR, PAD_BL, PAD_BR]) {
      const innerX = cx > 0 ? cx - hw : cx + hw; // edge facing the vertical avenue
      const innerZ = cz > 0 ? cz - hd : cz + hd; // edge facing the horizontal avenue
      this.curbLine(innerX, cz - hd, innerX, cz + hd);
      this.curbLine(cx - hw, innerZ, cx + hw, innerZ);
    }
  }

  // ===========================================================================
  // Exercise zones (markings on the pads)
  // ===========================================================================

  private buildSerpentine(): void {
    const [cx, cz, hw] = PAD_TL;
    const x0 = cx - hw + 4;
    const x1 = cx + hw - 4;
    const amp = 6.5;
    const halfW = 4;
    const segs = 56;
    const center: Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      center.push(new Vector3(x0 + (x1 - x0) * t, 0, cz + Math.sin(t * Math.PI * 2) * amp));
    }
    // Two solid edge lines forming the corridor, dashed guide down the middle.
    this.offsetLine(center, halfW);
    this.offsetLine(center, -halfW);
    this.paintDashed(center, 0.14, this.white, Y_MARK, 1.4, 1.6);
    // Cones to weave through, down the centreline.
    for (let i = 6; i < center.length - 3; i += 7) this.cone(center[i].x, center[i].z);
  }

  private buildDiagonalParking(): void {
    const [cx, cz, hw] = PAD_TR;
    const count = 9;
    const pitch = 4.6;
    const slot = 5.0;
    const a = Math.PI / 4;
    const xStart = cx - hw + 4;
    // Two echelon rows back-to-back to fill the apron.
    for (const [z, dir] of [[cz - 7, 1], [cz + 6, -1]] as Array<[number, number]>) {
      this.lineSeg(xStart - 2, z, xStart + (count - 1) * pitch + 3.5, z, 0.2, this.white);
      for (let i = 0; i < count; i++) {
        const x = xStart + i * pitch;
        this.lineSeg(x, z, x + Math.cos(a) * slot, z + dir * Math.sin(a) * slot, 0.16, this.white);
      }
    }
  }

  private buildPerpendicularParking(): void {
    // Vertical row of bays on the right edge of the top-right pad (station 10).
    const [cx, , hw] = PAD_TR;
    const x = cx + hw - 4;
    for (let i = 0; i < 5; i++) this.paintBay(x, -30 + i * 3.0, 6.5, 2.7, Math.PI / 2);
  }

  private buildParallelParking(): void {
    const [cx, cz, hw, hd] = PAD_BL;
    const z = cz + hd - 2.2;
    for (let i = 0; i < 3; i++) this.paintBay(cx - hw + 6 + i * 7.2, z, 6.4, 2.6, 0);
  }

  private buildGarageBoxes(): void {
    const [cx, cz, hw] = PAD_BR;
    const boxW = 3.2;
    const boxD = 6.0;
    const baseX = cx - hw + 4;
    const baseZ = cz + 1;
    for (let i = 0; i < 5; i++) {
      const x = baseX + i * 5.6;
      this.paintBay(x, baseZ, boxW, boxD, 0);
      for (const off of [-boxW / 2 - 0.7, boxW / 2 + 0.7]) {
        this.curb(x + off, baseZ, 0.4, boxD, true);
      }
      this.curb(x, baseZ + boxD / 2 + 0.3, boxW + 1.8, 0.4, false);
    }
  }

  private buildSlalom(): void {
    const [cx, cz, hw] = PAD_BL;
    let i = 0;
    // Denser zig-zag in the left half (the turn-circle occupies the right half).
    for (let x = cx - hw + 5; x <= cx + 2; x += 4.5) {
      this.cone(x, cz - 4 + (i % 2 === 0 ? -1.8 : 1.8));
      i++;
    }
  }

  private buildRoundabout(): void {
    const { x: cx, z: cz, r } = ROUNDABOUT;
    const island = new Mesh(new CircleGeometry(r, 36), this.islandGreen);
    island.rotation.x = -Math.PI / 2;
    island.position.set(cx, Y_GRASS, cz);
    island.receiveShadow = true;
    this.root.add(island);
    const curb = new Mesh(new TorusGeometry(r + 0.3, 0.25, 8, 40), this.curbMat);
    curb.rotation.x = -Math.PI / 2;
    curb.position.set(cx, 0.12, cz);
    this.root.add(curb);

    const edge: Vector3[] = [];
    const dash: Vector3[] = [];
    for (let aa = 0; aa <= Math.PI * 2 + 0.01; aa += Math.PI / 32) {
      edge.push(new Vector3(cx + Math.cos(aa) * (r + AHALF + 1), 0, cz + Math.sin(aa) * (r + AHALF + 1)));
      dash.push(new Vector3(cx + Math.cos(aa) * (r + AHALF / 2), 0, cz + Math.sin(aa) * (r + AHALF / 2)));
    }
    this.paintPath(edge, 0.24, this.white, Y_MARK);
    this.paintDashed(dash, 0.16, this.white, Y_MARK, 1.4, 1.4);
    this.colliders.push({ x: cx, z: cz, radius: r + 0.5 });
  }

  private buildScenery(): void {
    const positions: Array<[number, number]> = [
      [-110, -46], [-112, 0], [-108, 48], [-58, -62],
      [0, -64], [58, -62], [108, -48], [112, 2],
      [108, 50], [58, 62], [-12, 63], [-64, 62],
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
    // Each marker sits on its zone (grey asphalt) so the red pin reads as a label.
    const stations: Array<[string, number, number]> = [
      ['1', -30, -44], // start stalls (top straight)
      ['2', -12, -44],
      ['3', 6, -44],
      ['4', PAD_TL[0], PAD_TL[1]], // serpentine
      ['5', -12, -12], // crossroads (offset off the zebra)
      ['6', -54, PAD_BL[1] - 4], // slalom
      ['7', ROUNDABOUT.x, ROUNDABOUT.z], // roundabout
      ['8', -30, PAD_BL[1] + PAD_BL[3] - 2.2], // parallel parking
      ['9', PAD_TR[0] + PAD_TR[2] - 4, -22], // perpendicular parking
      ['10', PAD_BR[0], PAD_BR[1]], // garage boxes
      ['11', 44, -27], // diagonal parking
    ];
    for (const [label, x, z] of stations) {
      const m = this.factory.buildStationMarker(label);
      m.position.set(x, 0, z);
      m.scale.setScalar(0.72);
      this.root.add(m);
    }
  }

  // ===========================================================================
  // Paving helpers (all use the shared asphalt material)
  // ===========================================================================

  private slab(cx: number, cz: number, hw: number, hd: number): void {
    const m = new Mesh(new PlaneGeometry(hw * 2, hd * 2), this.asphalt);
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, 0, cz);
    m.receiveShadow = true;
    this.root.add(m);
  }

  private disc(cx: number, cz: number, r: number): void {
    const m = new Mesh(new CircleGeometry(r, 48), this.asphalt);
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, 0, cz);
    m.receiveShadow = true;
    this.root.add(m);
  }

  private ribbon(points: Vector3[], halfW: number): void {
    for (let i = 0; i < points.length; i++) {
      const p0 = points[i];
      const p1 = points[(i + 1) % points.length];
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const m = new Mesh(new PlaneGeometry(halfW * 2, len * 1.12), this.asphalt);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = -Math.atan2(dz, dx) + Math.PI / 2;
      m.position.set((p0.x + p1.x) / 2, 0, (p0.z + p1.z) / 2);
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  // ===========================================================================
  // Marking helpers
  // ===========================================================================

  private edges(x0: number, z0: number, x1: number, z1: number, halfW: number): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const s of [-1, 1]) {
      this.lineSeg(x0 + nx * halfW * s, z0 + nz * halfW * s, x1 + nx * halfW * s, z1 + nz * halfW * s, 0.24, this.white);
    }
  }

  private dash(x0: number, z0: number, x1: number, z1: number): void {
    this.paintDashed([new Vector3(x0, 0, z0), new Vector3(x1, 0, z1)], 0.18, this.white, Y_MARK, 2.6, 3.0);
  }

  private offsetLine(center: Vector3[], off: number): void {
    const pts: Vector3[] = [];
    for (let i = 0; i < center.length; i++) {
      const a = center[Math.max(0, i - 1)];
      const b = center[Math.min(center.length - 1, i + 1)];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      pts.push(new Vector3(center[i].x + (-dz / l) * off, 0, center[i].z + (dx / l) * off));
    }
    this.paintPath(pts, 0.18, this.white, Y_MARK, false);
  }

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
      this.lineSeg(cx + x0 * c - z0 * s, cz + x0 * s + z0 * c, cx + x1 * c - z1 * s, cz + x1 * s + z1 * c, 0.14, this.white);
    }
  }

  private curb(x: number, z: number, w: number, d: number, collide: boolean): void {
    const m = new Mesh(new BoxGeometry(w, 0.2, d), this.curbMat);
    m.position.set(x, 0.1, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.root.add(m);
    if (collide) {
      const steps = Math.ceil(Math.max(w, d) / 2);
      for (let i = 0; i <= steps; i++) {
        const t = steps === 0 ? 0.5 : i / steps;
        this.colliders.push({ x: x + (w > d ? (t - 0.5) * w : 0), z: z + (d >= w ? (t - 0.5) * d : 0), radius: 0.4 });
      }
    }
  }

  /** A thin decorative curb following a straight grass-verge edge (no collision). */
  private curbLine(x0: number, z0: number, x1: number, z1: number): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    const m = new Mesh(new BoxGeometry(0.3, 0.16, len), this.curbMat);
    m.rotation.y = -Math.atan2(dz, dx) + Math.PI / 2;
    m.position.set((x0 + x1) / 2, 0.08, (z0 + z1) / 2);
    m.receiveShadow = true;
    this.root.add(m);
  }

  private crosswalk(x: number, z: number, width: number, yaw: number): void {
    const stripes = 6;
    const gap = width / stripes;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (let i = 0; i < stripes; i++) {
      const off = -width / 2 + gap / 2 + i * gap;
      const m = new Mesh(new PlaneGeometry(gap * 0.55, 3.0), this.white);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = yaw;
      m.position.set(x + off * c, Y_ZEBRA, z + off * s);
      this.root.add(m);
    }
  }

  private stopBar(x: number, z: number, width: number, yaw: number): void {
    const m = new Mesh(new PlaneGeometry(0.5, width), this.white);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = yaw + Math.PI / 2;
    m.position.set(x, Y_ZEBRA, z);
    this.root.add(m);
  }

  private arrow(x: number, z: number, dir: number): void {
    const len = 1.1;
    const tx = x + Math.cos(dir) * len;
    const tz = z + Math.sin(dir) * len;
    this.lineSeg(tx, tz, x + Math.cos(dir + 2.5) * len, z + Math.sin(dir + 2.5) * len, 0.24, this.white, Y_ARROW);
    this.lineSeg(tx, tz, x + Math.cos(dir - 2.5) * len, z + Math.sin(dir - 2.5) * len, 0.24, this.white, Y_ARROW);
  }

  private cone(x: number, z: number): void {
    const cone = this.factory.buildCone();
    cone.position.set(x, 0, z);
    this.root.add(cone);
    this.colliders.push({ x, z, radius: 0.35 });
  }

  private lineSeg(x0: number, z0: number, x1: number, z1: number, thickness: number, mat: Material, y = Y_MARK): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;
    const m = new Mesh(new PlaneGeometry(thickness, len), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(dz, dx) + Math.PI / 2;
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    this.root.add(m);
  }

  private paintPath(points: Vector3[], thickness: number, mat: Material, y: number, closed = true): void {
    const n = closed ? points.length : points.length - 1;
    for (let i = 0; i < n; i++) {
      const p0 = points[i];
      const p1 = points[(i + 1) % points.length];
      this.lineSeg(p0.x, p0.z, p1.x, p1.z, thickness, mat, y);
    }
  }

  private paintDashed(points: Vector3[], thickness: number, mat: Material, y: number, dash: number, gap: number): void {
    let carry = 0;
    let on = true;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
      if (segLen < 1e-4) continue;
      const ux = (p1.x - p0.x) / segLen;
      const uz = (p1.z - p0.z) / segLen;
      let cursor = 0;
      while (cursor < segLen) {
        const remaining = (on ? dash : gap) - carry;
        const step = Math.min(remaining, segLen - cursor);
        if (on && step > 0.05) {
          this.lineSeg(p0.x + ux * cursor, p0.z + uz * cursor, p0.x + ux * (cursor + step), p0.z + uz * (cursor + step), thickness, mat, y);
        }
        cursor += step;
        carry += step;
        if (carry >= (on ? dash : gap) - 1e-6) {
          carry = 0;
          on = !on;
        }
      }
    }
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

// --- helpers ----------------------------------------------------------------

function matte(color: number, roughness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness });
}

function makeAsphalt(): MeshStandardMaterial {
  const tex = makeNoiseTexture(0x3b4046, 0x33373c);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(8, 8);
  return new MeshStandardMaterial({ map: tex, roughness: 0.97 });
}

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
  for (let x = -sx; x <= sx; x += step) pts.push(new Vector3(x, 0, -hz));
  arc(sx, -sz, -Math.PI / 2, 0);
  for (let z = -sz; z <= sz; z += step) pts.push(new Vector3(hx, 0, z));
  arc(sx, sz, 0, Math.PI / 2);
  for (let x = sx; x >= -sx; x -= step) pts.push(new Vector3(x, 0, hz));
  arc(-sx, sz, Math.PI / 2, Math.PI);
  for (let z = sz; z >= -sz; z -= step) pts.push(new Vector3(-hx, 0, z));
  arc(-sx, -sz, Math.PI, (3 * Math.PI) / 2);
  return pts;
}

function makeNoiseTexture(base: number, dark: number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#' + base.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#' + dark.toString(16).padStart(6, '0');
  for (let i = 0; i < 200; i++) {
    ctx.globalAlpha = 0.2 + Math.random() * 0.35;
    ctx.beginPath();
    ctx.arc(Math.random() * 64, Math.random() * 64, Math.random() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return new CanvasTexture(c);
}
