import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Stone } from '../objects/Stone.js';
import { Hand } from '../objects/Hand.js';
import { tikarTexture, papanTexture } from '../utils/textures.js';
import { HandSurface } from '../gameplay/HandSurface.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TossFx } from './TossFx.js';
import { Surroundings, VERANDAH } from './Surroundings.js';

/**
 * The 3D world: camera, lights, the mat (playing surface), stones and the hand.
 * Gameplay rules live in gameplay/, not here; this class only owns visuals/objects.
 */
export class GameScene {
  constructor(renderer, input) {
    this.renderer = renderer;
    this.input = input;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.colors.background);
    this.scene.fog = new THREE.Fog(CONFIG.colors.background, 5, 11);

    // Angled top-down view over the mat
    // Framed so a stone at the max toss height still stays on screen.
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    this.camera.position.set(0, 3.6, 3.0);
    this.camera.lookAt(0, 0.35, 0);
    this.view = 'play';
    this._lookAt = new THREE.Vector3(0, 0.35, 0);

    this._setupLights();
    this._setupMat();
    this.surroundings = new Surroundings(this.scene); // 12 traditional games round the mat, toured by the menu camera

    this.stones = [];
    const sizes = [...CONFIG.stoneSizes].sort(() => Math.random() - 0.5);
    for (let i = 0; i < CONFIG.stoneCount; i++) {
      const stone = new Stone(sizes[i % sizes.length]);
      this.stones.push(stone);
      this.scene.add(stone.mesh);
    }

    // Soft studio reflections, used only by metal skins (gold, copper)
    if (renderer && !Hand.envMap) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      Hand.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    }
    this.hand = new Hand();
    this.tossFx = new TossFx(this.scene); // Legend skins: fire / gold on tossed stones
    this.scene.add(this.hand.mesh);

    this._setupMarkers();

    // One screen point, two places in the world: the palm's centre is put
    // right under the cursor (on the hand-height plane), and grabbing aims at
    // the spot on the mat under the cursor. So on screen the palm, the aim
    // ring and the stone you'll grab all line up.
    this._raycaster = new THREE.Raycaster();
    this._handPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -CONFIG.hand.height);
    this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._tmp = new THREE.Vector3();
    this.pointerGround = new THREE.Vector3(); // where the cursor is on the mat
    this.aiming = false;                      // pointerGround is live (false in tests)

    // Aim ring on the mat under the cursor; locks onto the stone you'd grab
    this.reticle = new THREE.Mesh(
      new THREE.RingGeometry(0.085, 0.105, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false })
    );
    this.reticle.rotation.x = -Math.PI / 2;
    this.reticle.renderOrder = 2;
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    this.reset();
  }

  _setupLights() {
    this.scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b4a2b, 0.9));
    const sun = new THREE.DirectionalLight(0xffe2b8, 1.6);
    sun.position.set(2, 5, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    this.scene.add(sun);
    this.sun = sun;
  }

  _setupMat() {
    // The verandah floor (lantai papan) of the kampung house (scene/Surroundings.js)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(VERANDAH.x * 2, VERANDAH.front - VERANDAH.back),
      new THREE.MeshStandardMaterial({ map: papanTexture(), color: 0xffffff, roughness: 0.85 })
    );
    if (floor.material.map) floor.material.map.repeat.set(VERANDAH.x / 2, (VERANDAH.front - VERANDAH.back) / 4);
    else floor.material.color.set(CONFIG.colors.mat);
    floor.position.z = (VERANDAH.front + VERANDAH.back) / 2;
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.051;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Woven mengkuang mat (tikar) the game is played on
    const tikar = new THREE.Mesh(
      new THREE.BoxGeometry(CONFIG.mat.halfWidth * 2, 0.05, CONFIG.mat.halfDepth * 2),
      new THREE.MeshStandardMaterial({ map: tikarTexture(), color: 0xffffff, roughness: 0.95 })
    );
    if (!tikar.material.map) tikar.material.color.set(0xc9a25e);
    tikar.position.y = -0.025;
    tikar.receiveShadow = true;
    this.scene.add(tikar);
  }

  /** One ring per stone, drawn on the mat under it while it's in the air. */
  _setupMarkers() {
    this.markers = this.stones.map(() => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.06, 0.085, 32),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.scene.add(ring);
      return ring;
    });
  }

  /**
   * Aim ring: off (null) / on the mat under the cursor, or locked onto
   * `target` (the stone a grab would take), in gold.
   */
  setReticle(show, target = null) {
    const r = this.reticle;
    r.visible = !!show;
    if (!show) return;
    if (target) {
      const p = target.mesh.position;
      r.position.set(p.x, 0.006, p.z);
      r.scale.setScalar((target.radius / CONFIG.stoneRadius) * 1.05);
      r.material.color.set(0xffc94d);
      r.material.opacity = 0.95;
    } else {
      r.position.set(this.pointerGround.x, 0.006, this.pointerGround.z);
      r.scale.setScalar(0.7);
      r.material.color.set(0xffffff);
      r.material.opacity = 0.55;
    }
  }

  /** Spot on the mat that grabbing aims at: under the cursor (or under the hand). */
  aimPoint() {
    return this.aiming ? this.pointerGround : this.hand.base;
  }

  /** Show where airborne stones are; green when the hand is under one. */
  _updateMarkers() {
    const hp = this.hand.base; // the palm, even while it reaches for a stone
    this.stones.forEach((s, i) => {
      const ring = this.markers[i];
      ring.visible = s.state === 'air';
      if (!ring.visible) return;
      const p = s.mesh.position;
      ring.position.set(p.x, 0.005, p.z);
      // Palm-up: within catch reach. Back of hand: would land on the hand's footprint.
      const under = this.hand.flipped
        ? HandSurface.onFootprint('back', p.x - hp.x, p.z - hp.z, HandSurface.radius(s))
        : Math.hypot(p.x - hp.x, p.z - hp.z) <= CONFIG.hand.catchRadius * (this.reachScale ?? 1);
      ring.material.color.set(under ? 0x4cd964 : 0xffffff);
      // grows as the stone falls closer to the hand
      const s01 = THREE.MathUtils.clamp(1 - (p.y - CONFIG.hand.height) / 1.5, 0.4, 1.3);
      ring.scale.setScalar(s01);
    });
  }

  /**
   * Scatter the stones in groups, like a real player's throw: for Buah Dua the
   * stones land in pairs, for Buah Empat in one tight bunch, so each toss's
   * stones can be swept up together. `groups` = stones per group (sum = 5).
   * The last group (a lone stone) lands in the middle as the natural ibu,
   * so every group is the same short reach away.
   */
  reset(groups = [1, 1, 1, 1, 1]) {
    this.reticle.visible = false;
    groups = [...groups];
    const lone = groups.pop();
    const order = [...this.stones].sort(() => Math.random() - 0.5);
    const ringR = 0.55;
    const spin = Math.random() * Math.PI * 2;
    // tight cluster radius per group size, just wide enough that stones don't overlap
    const clusterR = { 1: 0, 2: 0.08, 3: 0.09, 4: 0.1 };
    let next = 0;
    groups.forEach((count, gi) => {
      const angle = spin + (gi / groups.length) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const r = ringR + (Math.random() - 0.5) * 0.2;
      const cx = Math.cos(angle) * r;
      const cz = Math.sin(angle) * r * 0.8;
      const cr = clusterR[count] ?? 0.2;
      const turn = Math.random() * Math.PI * 2;
      for (let k = 0; k < count && next < order.length; k++) {
        const a = turn + (k / count) * Math.PI * 2;
        const s = order[next++];
        s.placeOnGround(cx + Math.cos(a) * cr, cz + Math.sin(a) * cr);
        s.setIbu(false);
        s.setHighlight(false);
      }
    });
    // Remaining stone(s): near the centre, where the hand starts
    this.loneStone = null;
    for (let k = 0; k < lone && next < order.length; k++) {
      const s = order[next++];
      s.placeOnGround((Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1);
      s.setIbu(false);
      s.setHighlight(false);
      this.loneStone = s;
    }
    this.hand.reset();
  }

  update(dt) {
    // Mouse -> palm centre (hand height) and aim point (on the mat)
    this._raycaster.setFromCamera(this.input.pointer, this.camera);
    const ray = this._raycaster.ray;
    const { halfWidth, halfDepth } = CONFIG.mat;
    const clampXZ = (v) => {
      v.x = THREE.MathUtils.clamp(v.x, -halfWidth - 0.4, halfWidth + 0.4);
      v.z = THREE.MathUtils.clamp(v.z, -halfDepth - 0.4, halfDepth + 0.6);
      return v;
    };
    if (ray.intersectPlane(this._handPlane, this._tmp)) {
      clampXZ(this._tmp);
      this.hand.setTarget(this._tmp.x, this._tmp.z);
    }
    if (ray.intersectPlane(this._groundPlane, this._tmp)) {
      this.pointerGround.copy(clampXZ(this._tmp));
      this.aiming = true;
    }

    // Finger pose and flipping are rule-dependent, so Round handles them.

    this.hand.update(dt);
    this.landings = 0;
    this.stones.forEach((s) => {
      s.update(dt);
      if (s.landed) { this.landings++; s.landed = false; }
    });
    this._collideOnMat();
    this._updateMarkers();
  }

  /**
   * 'tour': title screen, the camera visits the traditional games.
   * 'menu': menus, looking at the batu seremban mat. 'play': fixed game view.
   * 'preview': close-up of the hand (skins screen).
   */
  setView(view) {
    if (view === this.view) return;
    this.view = view;
    this.hand.mesh.visible = view === 'play' || view === 'preview';
    this.reticle.visible = false;
    if (view === 'preview') this.hand.reset();
    // Shadows: tight round the mat in play (sharp), wide on the title tour (the whole yard)
    const cam = this.sun.shadow.camera, r = view === 'tour' ? 14 : 5;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.far = 40;
    cam.updateProjectionMatrix();
    this.sun.position.set(2, view === 'tour' ? 8 : 5, view === 'tour' ? 9 : 3);
    this.sun.target.position.set(0, 0, view === 'tour' ? 5 : 0);
    this.sun.target.updateMatrixWorld();
    if (view === 'menu' || view === 'tour') {
      this.reset([1, 1, 1, 1, 1]);               // a tidy scatter to look at
      this.markers.forEach((m) => { m.visible = false; });
    }
  }

  /** Ease the camera toward the current view every frame. */
  updateCamera(dt) {
    this.hand.updateFx(dt);
    const showcase = this.view === 'menu' || this.view === 'tour';
    this.surroundings.update(dt, !showcase); // quiet in play
    // title / menus: push the fog back so the ring of games stays clear
    const fogFar = showcase ? 16 : 11;
    this.scene.fog.far += (fogFar - this.scene.fog.far) * Math.min(1, dt * 2);
    this.scene.fog.near = this.scene.fog.far - 6;
    this.tossFx.update(dt, this.stones, this.hand.tossFx, this.view === 'play');
    let pos, look;
    if (this.view === 'preview') {
      // Skins screen: close-up of the hand, left of the panel on wide screens
      const wide = this.camera.aspect > 1.1;
      const x = wide ? -0.42 : 0;
      this.hand.showcase(dt, x);
      pos = new THREE.Vector3(0, wide ? 1.45 : 1.75, wide ? 1.1 : 1.25);
      look = new THREE.Vector3(0, wide ? 0.5 : 0.3, -0.05);
    } else if (this.view === 'tour') {
      // title screen: the traditional games one by one (scene/Surroundings.js)
      ({ pos, look } = this.surroundings.tour(dt, this.camera));
    } else if (this.view === 'menu') {
      ({ pos, look } = this.surroundings.menuShot(this.camera.aspect));
    } else {
      pos = new THREE.Vector3(0, 3.6, 3.0);
      look = new THREE.Vector3(0, 0.35, 0);
    }
    // long moves (leaving the title tour, menu -> play) a little slower, so they read as a flight
    const k = Math.min(1, dt * (this.camera.position.distanceTo(pos) > 2 ? 2.2 : 3));
    this.camera.position.lerp(pos, k);
    this._lookAt.lerp(look, k);
    this.camera.lookAt(this._lookAt);
  }

  /** Is this point on the tikar? */
  onMat(x, z) {
    return Math.abs(x) <= CONFIG.mat.halfWidth && Math.abs(z) <= CONFIG.mat.halfDepth;
  }

  /**
   * Stones on the mat can't overlap: push apart any that do, and if one is
   * moving into the other, share the momentum (equal masses, some energy lost).
   */
  _collideOnMat() {
    const list = this.stones.filter((s) => s.onMat);
    const e = CONFIG.ground.restitution;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const pa = a.mesh.position, pb = b.mesh.position;
        let dx = pb.x - pa.x, dz = pb.z - pa.z;
        let d = Math.hypot(dx, dz);
        const min = a.radius + b.radius;
        if (d >= min) continue;
        if (d < 1e-6) { dx = 1; dz = 0; d = 1e-6; }
        const nx = dx / d, nz = dz / d;
        const overlap = min - d;
        pa.x -= nx * overlap / 2; pa.z -= nz * overlap / 2;
        pb.x += nx * overlap / 2; pb.z += nz * overlap / 2;

        const approach = (a.velocity.x - b.velocity.x) * nx + (a.velocity.z - b.velocity.z) * nz;
        if (approach <= 0) continue; // already separating
        const j2 = ((1 + e) / 2) * approach;
        a.push(-j2 * nx, -j2 * nz);
        b.push(j2 * nx, j2 * nz);
      }
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    // Narrow (portrait phone) screens: widen the view so the whole mat fits
    this.camera.fov = this.camera.aspect < 1.2 ? Math.min(85, 50 * Math.sqrt(1.2 / this.camera.aspect)) : 50;
    this.camera.updateProjectionMatrix();
  }
}
