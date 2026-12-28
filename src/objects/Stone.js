import * as THREE from 'three';
import { CONFIG } from '../config.js';


/**
 * One "batu". Uses simple custom kinematics (no physics engine) so that
 * toss arcs are predictable and easy to tune.
 *
 * state: 'ground' | 'held' | 'air' | 'sliding' (on the mat, still moving)
 */
export class Stone {
  /** @param size 1 = normal; smaller stones are lighter and fly higher. */
  constructor(size = 1) {
    this.size = size;
    this.heightFactor = Math.pow(size, -1.5);
    this.restY = CONFIG.stoneRadius * 0.75 * size;
    const r = CONFIG.stoneRadius;
    // Slightly squashed, jittered sphere so each stone looks hand-picked.
    const geo = new THREE.IcosahedronGeometry(r, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) * (0.9 + Math.random() * 0.2),
        pos.getY(i) * 0.75,
        pos.getZ(i) * (0.9 + Math.random() * 0.2)
      );
    }
    geo.computeVertexNormals();

    this.material = new THREE.MeshStandardMaterial({
      color: CONFIG.colors.stone,
      roughness: 0.8,
      flatShading: true,
      emissive: CONFIG.colors.highlight,
      emissiveIntensity: 0,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.castShadow = true;
    this.mesh.scale.setScalar(size);

    this.velocity = new THREE.Vector3();
    this.gravity = CONFIG.gravity;
    this.state = 'ground';
  }

  placeOnGround(x, z) {
    this.state = 'ground';
    this.velocity.set(0, 0, 0);
    this.mesh.position.set(x, this.restY, z);
  }

  /** Launch with an initial velocity; `gravity` lets the toss arc be tuned separately. */
  toss(vx, vy, vz, gravity = CONFIG.gravity) {
    this.state = 'air';
    this.velocity.set(vx, vy, vz);
    this.gravity = gravity;
  }

  setHeld() {
    this.state = 'held';
    this.velocity.set(0, 0, 0);
  }

  setIbu(isIbu) {
    this.isIbu = isIbu;
    this.material.color.set(isIbu ? CONFIG.colors.ibu : CONFIG.colors.stone);
  }

  setHighlight(on) {
    this.material.emissiveIntensity = on ? 0.45 : 0;
  }

  get radius() {
    return CONFIG.stoneRadius * this.size;
  }

  /** On the mat (resting or still sliding). */
  get onMat() {
    return this.state === 'ground' || this.state === 'sliding';
  }

  update(dt) {
    if (this.state === 'air') this._fly(dt);
    else if (this.state === 'sliding') this._slide(dt);
  }

  _fly(dt) {
    this.velocity.y += this.gravity * dt;
    this.mesh.position.addScaledVector(this.velocity, dt);
    this.mesh.rotation.x += dt * 4;

    if (this.mesh.position.y <= this.restY) {
      this.landed = true; // read and cleared by GameScene (thud sound)
      const g = CONFIG.ground;
      const vx = this.velocity.x * g.landKeep;
      const vz = this.velocity.z * g.landKeep;
      this.placeOnGround(this.mesh.position.x, this.mesh.position.z);
      if (Math.hypot(vx, vz) > g.stopSpeed) {
        this.state = 'sliding';
        this.velocity.set(vx, 0, vz);
      }
    }
  }

  /** Slide along the mat, slowing by friction until it stops. */
  _slide(dt) {
    const g = CONFIG.ground;
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const newSpeed = speed - g.friction * -CONFIG.gravity * dt;
    if (newSpeed <= g.stopSpeed) {
      this.placeOnGround(this.mesh.position.x, this.mesh.position.z);
      return;
    }
    this.velocity.multiplyScalar(newSpeed / speed);
    this.mesh.position.x += this.velocity.x * dt;
    this.mesh.position.z += this.velocity.z * dt;
    // roll in the direction of travel
    this.mesh.rotation.x -= (this.velocity.z * dt) / this.radius;
    this.mesh.rotation.z += (this.velocity.x * dt) / this.radius;
  }

  /** Give a resting stone a push (from a collision). */
  push(vx, vz) {
    this.velocity.x += vx;
    this.velocity.z += vz;
    this.velocity.y = 0;
    if (Math.hypot(this.velocity.x, this.velocity.z) > CONFIG.ground.stopSpeed) this.state = 'sliding';
    else if (this.state === 'ground') this.velocity.set(0, 0, 0); // too gentle to move it
  }
}
