import { Group, Vector3 } from 'three';
import { type SignType } from '../config/GameConfig';
import { MeshFactory } from '../render/MeshFactory';

/**
 * Places road signs around the autodrome (TRD §6.3).
 *
 * Signs are decorative-semantic: each carries a {@link SignType} stored in its
 * mesh userData, ready for the future scoring system (roadmap stage 3) but
 * without enforcing any rule in the MVP.
 */
export interface PlacedSign {
  type: SignType;
  position: Vector3;
  /** Facing direction (yaw) so the sign faces oncoming traffic. */
  rotationY: number;
}

export class SignFactory {
  /** Returns the sign layout around the autodrome lot. */
  layout(): PlacedSign[] {
    // Roadside posts placed just outside the perimeter lane (≈ z=±46.5, x=±86.5).
    return [
      // STOP before the start-straight stop line (facing +X traffic).
      { type: 'stop', position: new Vector3(-30, 0, -47), rotationY: -Math.PI / 2 },
      // Priority on the top straight.
      { type: 'priority', position: new Vector3(10, 0, -47), rotationY: -Math.PI / 2 },
      // Speed limits along the straights.
      { type: 'speed_limit_40', position: new Vector3(0, 0, 47), rotationY: Math.PI / 2 },
      { type: 'speed_limit_60', position: new Vector3(87, 0, -10), rotationY: 0 },
      // Yield approaching the central crossroads.
      { type: 'yield', position: new Vector3(-12, 0, -18), rotationY: Math.PI / 2 },
      // One-way at the right-side parking entrance.
      { type: 'one_way', position: new Vector3(40, 0, -47), rotationY: -Math.PI / 2 },
      // No-entry by the garage boxes.
      { type: 'no_entry', position: new Vector3(-6, 0, 22), rotationY: Math.PI / 2 },
    ];
  }

  /** Build and place all signs as a group using the given mesh factory. */
  buildAll(factory: MeshFactory): Group {
    const g = new Group();
    for (const s of this.layout()) {
      const mesh = factory.buildSign(s.type);
      mesh.position.copy(s.position);
      mesh.rotation.y = s.rotationY;
      g.add(mesh);
    }
    return g;
  }
}
