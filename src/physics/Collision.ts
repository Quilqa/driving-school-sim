/**
 * Lightweight circle-vs-circle collision resolution (TRD §3.1 stays
 * engine-free). The player car is approximated by a single circle and tested
 * against a set of obstacle circles each fixed step. On penetration the car is
 * pushed back out and the speed component heading *into* the obstacle is killed,
 * so it can no longer drive through scenery, cones, poles or the NPC.
 *
 * This is intentionally simple (no oriented boxes, no restitution): at training
 * speeds a hard stop on contact reads clearly and stays stable.
 */
export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
}

/** Minimal slice of {@link VehicleState} the resolver needs to mutate. */
export interface CollidableState {
  x: number;
  z: number;
  speed: number;
  heading: number;
}

/**
 * Resolve the player against every collider. Returns true if any contact was
 * handled this step (useful for triggering a bump sound later).
 */
export function resolvePlayerCollisions(
  state: CollidableState,
  playerRadius: number,
  colliders: readonly CircleCollider[],
): boolean {
  let hit = false;
  const fwdX = Math.sin(state.heading);
  const fwdZ = Math.cos(state.heading);

  for (const c of colliders) {
    const dx = state.x - c.x;
    const dz = state.z - c.z;
    const minDist = playerRadius + c.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq >= minDist * minDist) continue;

    const dist = Math.sqrt(distSq) || 1e-4;
    // Outward normal: from the obstacle centre toward the car.
    const nx = dx / dist;
    const nz = dz / dist;

    // Push the car out of the obstacle to exactly touching.
    const push = minDist - dist;
    state.x += nx * push;
    state.z += nz * push;

    // The signed velocity along heading is `speed`. Its component along the
    // outward normal tells us whether we're driving into the obstacle.
    const radialVel = state.speed * (fwdX * nx + fwdZ * nz);
    if (radialVel < 0) state.speed = 0; // moving inward -> stop

    hit = true;
  }
  return hit;
}
