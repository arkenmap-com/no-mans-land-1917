import * as THREE from 'three';
import { GRENADE } from './constants.js';
import { Soldier } from './soldier.js';

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const DDAY_CRATERS = [
  { x: -5.5, z: 24.5, r: 3.1, d: 0.65 },
  { x: 6.2, z: 21.0, r: 3.3, d: 0.72 },
  { x: -1.2, z: 14.2, r: 3.5, d: 0.78 },
  { x: -16.5, z: 15.5, r: 3.2, d: 0.66 },
  { x: 15.8, z: 12.8, r: 3.0, d: 0.64 },
  { x: 4.4, z: 6.2, r: 2.8, d: 0.56 },
  { x: -9.6, z: 7.4, r: 2.9, d: 0.58 },
  { x: 0.5, z: -13.5, r: 3.2, d: 0.68 },
  { x: -10.5, z: -13.0, r: 2.9, d: 0.62 },
  { x: 10.5, z: -13.0, r: 2.9, d: 0.62 },
];

export const DDAY_BUNKERS = [
  { id: 'wn62_west', name: 'WN-62 WEST BUNKER', cx: -13.0, cz: -29.5, halfW: 3.6, halfD: 3.1, floorY: 6.2 },
  { id: 'wn62_east', name: 'WN-62 EAST BUNKER', cx: 13.0, cz: -29.5, halfW: 3.6, halfD: 3.1, floorY: 6.2 },
];

export const DDAY_GAPS_X = [-14.0, 0.0, 14.0];

// Continuous Normandy Beach heightfield: English Channel (+Z) -> Tidal Sand -> Seawall (Z=0) -> Rising Bluffs -> Bunker Plateau (-Z)
export function getDdayHeight(x, z) {
  let y = 0;

  if (z >= 36) {
    // Gentle underwater sand slope beneath the foaming Channel surf
    const t = Math.min(1, (z - 36) / 18);
    y = -0.82 * t;
  } else if (z >= 0) {
    // Wide golden tidal flat rising steadily toward the concrete seawall at Z = 0
    const t = (36 - z) / 36;
    y = 1.35 * Math.pow(t, 1.08);
    y += Math.sin(x * 0.14) * Math.cos(z * 0.12) * 0.14;
  } else if (z >= -26) {
    // Rising grassy Normandy bluffs behind the seawall (1.35m -> 6.2m crest)
    const t = -z / 26;
    const smooth = t * t * (3 - 2 * t);
    y = 1.35 + (6.2 - 1.35) * smooth;
    y += Math.sin(x * 0.18 + z * 0.11) * 0.22;

    // Sculpt two subtle infantry assault gullies climbing up the bluff toward the bunkers
    for (const gx of [-6.8, 6.8]) {
      const d = Math.abs(x - gx);
      if (d < 3.6 && z < -2 && z > -24) {
        const gBlend = Math.cos((d / 3.6) * Math.PI * 0.5);
        y -= 0.45 * gBlend * gBlend;
      }
    }
  } else {
    // Atlantic Wall concrete bunker plateau (Z <= -26)
    y = 6.2 + Math.sin(x * 0.12) * Math.cos(z * 0.15) * 0.14;
  }

  // Carve authentic Normandy shell craters for vital cover from bunker MG fire!
  for (const c of DDAY_CRATERS) {
    const dist = Math.hypot(x - c.x, z - c.z);
    if (dist < c.r * 1.35) {
      const t = dist / c.r;
      if (t < 1.0) {
        y -= c.d * Math.cos(t * Math.PI * 0.5);
      } else {
        const rim = 1.0 - (t - 1.0) / 0.35;
        y += c.d * 0.22 * rim * rim;
      }
    }
  }

  // Flatten pads under the two Atlantic Wall Concrete Bunkers & connecting rear trench!
  for (const b of DDAY_BUNKERS) {
    const dx = Math.max(0, Math.abs(x - b.cx) - (b.halfW + 1.4));
    const dz = Math.max(0, Math.abs(z - b.cz) - (b.halfD + 1.4));
    const d = Math.hypot(dx, dz);
    if (d < 4.5) {
      const blend = d <= 0.1 ? 1.0 : Math.cos((d / 4.5) * Math.PI * 0.5);
      const b2 = blend * blend;
      y = y * (1 - b2) + b.floorY * b2;
    }
  }

  // Flatten connecting rear bluff parapet walkway between the two bunkers (Z ≈ -35)
  if (Math.abs(x) < 20 && Math.abs(z + 35.2) < 2.2) {
    const bz = Math.cos((Math.abs(z + 35.2) / 2.2) * Math.PI * 0.5);
    y = y * (1 - bz * bz) + 5.75 * (bz * bz);
  }

  return y;
}

export class DdayManager {
  constructor(scene, textures, sound, effects, callbacks, assets = null) {
    this.scene = scene;
    this.textures = textures;
    this.sound = sound;
    this.effects = effects;
    this.callbacks = callbacks;
    this.assets = assets;

    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.active = false;
    this.role = 'attacker'; // 'attacker' (U.S. landing craft assault) | 'defender' (German bunker defense)
    this.playerFaction = null;
    this.difficulty = null;

    this.solidColliders = [];
    this.landmines = [];
    this.wireBarriers = [];
    this.boats = [];
    this.smokeColumns = [];
    this.bunkerMgs = [];
    this.mgNests = [];
    this.mgSleeveMaterials = [];
    this.bunkerStructs = [];
    this.rockets = [];
    this.bunkerBusterWarned = false;
    this.waterMesh = null;
    this.surfFoamMesh = null;
    this.flagBanner = null;
    this.flagMat = null;

    this.allies = [];
    this.enemies = [];
    this.brains = new Map();

    this.rampState = 'closed'; // 'closed' | 'dropping' | 'open'
    this.rampProgress = 0;
    this.rampTimer = 2.4;
    this.seawallReached = false;
    this.breachedCount = 0;
    this.victoryTriggered = false;
    this.totalEnemies = 10;
    this.kills = 0;
    this.elapsed = 0;
    this.nextArtilleryTime = 3.2;
    this.barrageLight = null;
    this.barrageFlash = 0;
    this.defenderWaveTimer = 0;
    this.defenderSpawned = 0;

    this.raycaster = new THREE.Raycaster();
    this.spawnPos = new THREE.Vector3(0, 0.25, 42.4);

    this._buildEnvironment();
  }

  _registerSolid(mesh, surface = 'dirt') {
    mesh.userData.solid = true;
    mesh.userData.surface = surface;
    this.solidColliders.push(mesh);
    return mesh;
  }

  _unregisterSolid(mesh) {
    const idx = this.solidColliders.indexOf(mesh);
    if (idx !== -1) this.solidColliders.splice(idx, 1);
  }

  _buildEnvironment() {
    const rand = mulberry32(19440606);

    // === MATERIALS (Normandy Beach Sand + Grass Bluffs + Poly Haven CC0 Concrete/Wood/Iron!) ===
    const sandMat = new THREE.MeshStandardMaterial({
      map: this.textures.beachSand || this.textures.mud,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x8d8d86,
      roughness: 0.9,
      metalness: 0.06,
    });
    const darkConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x676863,
      roughness: 0.94,
      metalness: 0.06,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.wood,
      roughness: 0.88,
      metalness: 0.04,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: this.textures.wood,
      color: 0x6e5c4a,
      roughness: 0.92,
    });
    const rustSteelMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures.gunmetalBump || null,
      bumpScale: 0.012,
      color: 0x4b423b,
      roughness: 0.66,
      metalness: 0.68,
    });
    const boatHullMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures.gunmetalBump || null,
      bumpScale: 0.01,
      color: 0x4e5658, // Authentic U.S. Navy haze-grey LCVP hull!
      roughness: 0.68,
      metalness: 0.38,
    });
    const boatDeckMat = new THREE.MeshStandardMaterial({
      map: this.textures.wood,
      color: 0x766c60,
      roughness: 0.9,
    });
    const sandbagMat = new THREE.MeshStandardMaterial({
      map: this.textures.sandbag,
      roughness: 0.95,
    });
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0x2d2a27,
      roughness: 0.68,
      metalness: 0.65,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      map: this.textures.crate,
      roughness: 0.86,
    });
    const mgMetalMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures.gunmetalBump || null,
      bumpScale: 0.008,
      color: 0x2b3036,
      roughness: 0.38,
      metalness: 0.58,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd2aa4e,
      roughness: 0.3,
      metalness: 0.68,
    });

    if (this.assets) {
      this.assets.bindPBRMaterial(concreteMat, 'concrete', { repeatX: 2.5, repeatY: 1.5, normalScale: 1.2, roughness: 0.9, tint: 0xb6b6ae });
      this.assets.bindPBRMaterial(darkConcreteMat, 'concrete', { repeatX: 2, repeatY: 2, normalScale: 1.15, roughness: 0.94, tint: 0x898a84 });
      this.assets.bindPBRMaterial(woodMat, 'planks', { repeatX: 2, repeatY: 2, normalScale: 1.0, roughness: 0.88, tint: 0xb39b7e });
      this.assets.bindPBRMaterial(sandbagMat, 'sandbag', { repeatX: 1, repeatY: 1, normalScale: 1.05, roughness: 0.95, tint: 0xb8a686 });
    }

    // =========================================================
    // 1. NORMANDY TERRAIN (WET SURF -> GOLDEN BEACH -> GRASSY BLUFFS!)
    // =========================================================
    const tGeo = new THREE.PlaneGeometry(104, 114, 72, 76);
    tGeo.rotateX(-Math.PI / 2);
    const posAttr = tGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    const wetSandCol = new THREE.Color(0x7c6e55);
    const drySandCol = new THREE.Color(0xcab68d);
    const shingleCol = new THREE.Color(0x888172);
    const bluffGrassCol = new THREE.Color(0x5b6440);
    const dirtScarCol = new THREE.Color(0x6d5c45);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i) + 4; // Center covers Z = -53 .. +61
      posAttr.setZ(i, z);
      const y = getDdayHeight(x, z);
      posAttr.setY(i, y);

      if (z > 31) {
        const f = THREE.MathUtils.clamp((z - 31) / 8, 0, 1);
        tmpCol.copy(drySandCol).lerp(wetSandCol, f);
      } else if (z > 2.5) {
        tmpCol.copy(drySandCol);
      } else if (z > -2.5) {
        const f = THREE.MathUtils.clamp((2.5 - z) / 5, 0, 1);
        tmpCol.copy(drySandCol).lerp(shingleCol, f);
      } else {
        const f = THREE.MathUtils.clamp((-2.5 - z) / 14, 0, 1);
        tmpCol.copy(shingleCol).lerp(bluffGrassCol, f);
        // Darken shell craters & approach gullies to torn Normandy earth
        if (Math.abs(Math.abs(x) - 6.8) < 3.2 && z > -24) {
          tmpCol.lerp(dirtScarCol, 0.55);
        }
      }
      // Subtle organic crater scorch darkening
      for (const c of DDAY_CRATERS) {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < c.r) {
          tmpCol.lerp(dirtScarCol, (1 - d / c.r) * 0.65);
        }
      }

      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    tGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    tGeo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(tGeo, sandMat);
    terrainMesh.receiveShadow = true;
    this._registerSolid(terrainMesh, 'dirt');
    this.root.add(terrainMesh);

    // =========================================================
    // 2. ENGLISH CHANNEL ANIMATED SURF & DISTANT ALLIED ARMADA
    // =========================================================
    const waterGeo = new THREE.PlaneGeometry(160, 86, 20, 14);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x38535d,
      roughness: 0.24,
      metalness: 0.22,
      transparent: true,
      opacity: 0.88,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.set(0, -0.06, 78);
    this.root.add(this.waterMesh);

    // White rolling shoreline surf foam strip lapping onto wet sand at Z ≈ 35.5
    const foamMat = new THREE.MeshBasicMaterial({
      color: 0xd9e4e8,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.surfFoamMesh = new THREE.Mesh(new THREE.PlaneGeometry(108, 2.8), foamMat);
    this.surfFoamMesh.rotation.x = -Math.PI / 2;
    this.surfFoamMesh.position.set(0, 0.04, 35.8);
    this.root.add(this.surfFoamMesh);

    // Distant Naval Destroyers + Floating Silver Barrage Balloons on the Channel horizon!
    const shipMat = new THREE.MeshStandardMaterial({ color: 0x454f56, roughness: 0.78, metalness: 0.25 });
    for (const [sx, sz, rot] of [
      [-34, 92, 0.25],
      [38, 98, -0.18],
    ]) {
      const ship = new THREE.Group();
      ship.position.set(sx, 0, sz);
      ship.rotation.y = rot;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(24, 3.2, 4.4), shipMat);
      hull.position.y = 1.1;
      ship.add(hull);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.2, 3.2), shipMat);
      bridge.position.set(-2.5, 4.4, 0);
      ship.add(bridge);
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 4.4, 8), shipMat);
      stack.position.set(3.2, 4.6, 0);
      ship.add(stack);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8.5, 6), shipMat);
      mast.position.set(-2.5, 8.2, 0);
      ship.add(mast);
      this.root.add(ship);
    }

    const balloonMat = new THREE.MeshStandardMaterial({ color: 0x9aa4aa, roughness: 0.65 });
    for (const [bx, by, bz] of [
      [-28, 22, 62],
      [-8, 26, 72],
      [14, 24, 68],
      [32, 21, 58],
    ]) {
      const bGroup = new THREE.Group();
      bGroup.position.set(bx, by, bz);
      const body = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), balloonMat);
      body.scale.set(0.7, 0.68, 1.65);
      bGroup.add(body);
      for (const fa of [0, 1.57, 3.14, 4.71]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, 1.4), balloonMat);
        fin.position.set(Math.cos(fa) * 1.1, Math.sin(fa) * 1.1, 3.0);
        fin.rotation.z = fa;
        bGroup.add(fin);
      }
      this.root.add(bGroup);
    }

    // =========================================================
    // 3. THREE 3D HIGGINS LCVP LANDING CRAFTS WITH ANIMATED BOW RAMPS!
    // =========================================================
    const buildHigginsBoat = (cx, cz, isPlayerBoat = false) => {
      const boat = new THREE.Group();
      boat.position.set(cx, 0.0, cz);
      this.root.add(boat);

      const deckY = 0.22;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.26, 7.6), boatDeckMat);
      deck.position.set(0, deckY - 0.13, 0);
      deck.receiveShadow = true;
      this._registerSolid(deck, 'wood');
      boat.add(deck);

      // Left & right armored side gunwales
      for (const sx of [-1.72, 1.72]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.52, 7.6), boatHullMat);
        sideWall.position.set(sx, deckY + 0.72, 0);
        sideWall.castShadow = true;
        sideWall.receiveShadow = true;
        this._registerSolid(sideWall, 'metal');
        boat.add(sideWall);

        // Wooden rub rail along outer gunwale
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 7.64), darkWoodMat);
        rail.position.set(sx, deckY + 1.46, 0);
        boat.add(rail);
      }

      // Stern bulkhead & armored coxswain wheelhouse at rear (+Z = +3.6)
      const stern = new THREE.Mesh(new THREE.BoxGeometry(3.66, 1.82, 0.36), boatHullMat);
      stern.position.set(0, deckY + 0.88, 3.62);
      this._registerSolid(stern, 'metal');
      boat.add(stern);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.15, 1.25), boatHullMat);
      cab.position.set(0, deckY + 1.68, 3.1);
      cab.castShadow = true;
      boat.add(cab);

      // White stenciled boat hull stripe along front side
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 0.22, 1.2),
        new THREE.MeshBasicMaterial({ color: 0xe8e4d8 })
      );
      stripe.position.set(1.84, deckY + 1.05, -2.2);
      boat.add(stripe);

      // HINGED STEEL BOW RAMP (pivots cleanly at Z = -3.8, Y = deckY!)
      const rampPivot = new THREE.Group();
      rampPivot.position.set(0, deckY, -3.76);
      boat.add(rampPivot);

      const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(3.38, 1.72, 0.16), rustSteelMat);
      rampSlab.position.set(0, 0.86, 0);
      rampSlab.castShadow = true;
      rampSlab.receiveShadow = true;
      rampPivot.add(rampSlab);

      // Horizontal steel anti-slip traction ribs on inside face of bow ramp!
      for (let r = 0; r < 5; r++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.06, 0.05), boatHullMat);
        rib.position.set(0, 0.28 + r * 0.3, 0.09);
        rampPivot.add(rib);
      }

      // Ramp steel chains & pulley winches on bow posts
      for (const px of [-1.62, 1.62]) {
        const pulley = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 8), rustSteelMat);
        pulley.rotation.z = Math.PI / 2;
        pulley.position.set(px, deckY + 1.56, -3.65);
        boat.add(pulley);
      }

      this.boats.push({ boat, rampPivot, cx, cz, isPlayerBoat });
    };

    buildHigginsBoat(0.0, 41.8, true);
    buildHigginsBoat(-17.5, 42.4, false);
    buildHigginsBoat(17.5, 42.0, false);

    // =========================================================
    // 4. STEEL CZECH HEDGEHOGS, ROMMEL STAKES, WRECKS & BEACH MINES
    // =========================================================
    const buildCzechHedgehog = (x, z, rotY) => {
      const gy = getDdayHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, gy + 0.68, z);
      g.rotation.y = rotY;

      const beamGeo = new THREE.BoxGeometry(0.16, 2.25, 0.16);
      const b1 = new THREE.Mesh(beamGeo, rustSteelMat);
      b1.rotation.set(0.68, 0.3, 0.62);
      b1.castShadow = true;
      g.add(b1);

      const b2 = new THREE.Mesh(beamGeo, rustSteelMat);
      b2.rotation.set(-0.68, 0.1, 0.64);
      b2.castShadow = true;
      g.add(b2);

      const b3 = new THREE.Mesh(beamGeo, rustSteelMat);
      b3.rotation.set(0.12, 0.4, -0.78);
      b3.castShadow = true;
      g.add(b3);

      // Solid central bullet-cover collider so crouching behind a hedgehog blocks bunker MG bursts!
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 1.32, 1.15),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      col.position.set(x, gy + 0.66, z);
      this._registerSolid(col, 'metal');
      this.root.add(col);
      this.root.add(g);
    };

    const hedgehogSpots = [
      [-24, 30], [-14, 31], [-4.5, 31.5], [5.2, 30.8], [14.5, 31.2], [24, 29.5],
      [-20, 23], [-10.5, 22.5], [-1.2, 23.2], [8.8, 22.8], [19.2, 23.5],
      [-25, 14.5], [-13.2, 13.8], [-5.2, 15.2], [3.6, 14.4], [12.5, 15.5], [22.8, 14.2],
      [-7.8, 6.8], [8.2, 7.2],
    ];
    hedgehogSpots.forEach(([hx, hz], i) => buildCzechHedgehog(hx, hz, i * 0.72));

    // Angled wooden "Rommel's Asparagus" timber ramps & camouflaged sandy beach Teller mines!
    const mineBodyMat = new THREE.MeshStandardMaterial({ color: 0x9b8a6b, roughness: 0.88, metalness: 0.16 });
    const mineRedMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 0.90, metalness: 0.10 });
    const mineHornMat = new THREE.MeshStandardMaterial({ color: 0x76684f, roughness: 0.80, metalness: 0.26 });

    for (const [rx, rz] of [[-18, 27], [-7.5, 26.5], [2.4, 27.2], [11.6, 26.8], [21.5, 26.4]]) {
      const gy = getDdayHeight(rx, rz);
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 2.6, 7), darkWoodMat);
      log.position.set(rx, gy + 0.78, rz);
      log.rotation.x = 0.75; // Angled toward incoming landing craft
      this.root.add(log);

      const topMine = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 10), mineBodyMat);
      topMine.position.set(rx, gy + 1.65, rz + 0.85);
      topMine.rotation.x = 0.75;
      this.root.add(topMine);
    }

    // Two burned-out smoking landing craft / tank wrecks on outer beach flanks for dramatic atmosphere
    const wreckMat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.9, metalness: 0.45 });
    for (const [wx, wz, rot] of [[-25.5, 19.5, 0.45], [25.0, 16.0, -0.55]]) {
      const gy = getDdayHeight(wx, wz);
      const hulk = new THREE.Group();
      hulk.position.set(wx, gy + 0.65, wz);
      hulk.rotation.set(0.12, rot, -0.14);
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.35, 5.4), wreckMat);
      hull.castShadow = true;
      hull.receiveShadow = true;
      hulk.add(hull);
      const turret = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.82, 2.0), wreckMat);
      turret.position.set(0, 1.0, 0.2);
      hulk.add(turret);
      this.root.add(hulk);

      const col = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.8, 5.4), new THREE.MeshBasicMaterial({ visible: false }));
      col.position.set(wx, gy + 0.9, wz);
      col.rotation.y = rot;
      this._registerSolid(col, 'metal');
      this.root.add(col);

      // Rising dark smoke column puffs
      const smokeGroup = new THREE.Group();
      smokeGroup.position.set(wx, gy + 1.5, wz);
      const puffs = [];
      for (let p = 0; p < 6; p++) {
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.65 + p * 0.18, 0),
          new THREE.MeshBasicMaterial({
            color: 0x23211e,
            transparent: true,
            opacity: 0.42 - p * 0.05,
            depthWrite: false,
          })
        );
        puff.position.set(0, p * 1.35, 0);
        smokeGroup.add(puff);
        puffs.push({ mesh: puff, phase: p * 1.1 });
      }
      this.root.add(smokeGroup);
      this.smokeColumns.push({ group: smokeGroup, puffs });
    }

    // Active Beach Teller Mines across tidal flats (shootable & step-triggered!)
    const mineCoords = [
      { x: -12.5, z: 19.2 }, { x: -3.2, z: 18.8 }, { x: 7.4, z: 19.5 }, { x: 16.5, z: 18.6 },
      { x: -15.0, z: 9.8 }, { x: -2.4, z: 9.2 }, { x: 6.2, z: 10.1 }, { x: 14.8, z: 9.5 },
    ];
    mineCoords.forEach((pt, idx) => {
      const gy = getDdayHeight(pt.x, pt.z);
      const mGroup = new THREE.Group();
      mGroup.position.set(pt.x, gy, pt.z);

      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.11, 12), mineBodyMat);
      disc.position.y = 0.025;
      mGroup.add(disc);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.04, 10), mineRedMat);
      plate.position.y = 0.09;
      mGroup.add(plate);
      for (let h = 0; h < 3; h++) {
        const ang = (h * Math.PI * 2) / 3;
        const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.02, 0.095, 6), mineHornMat);
        horn.position.set(Math.cos(ang) * 0.11, 0.125, Math.sin(ang) * 0.11);
        mGroup.add(horn);
      }
      this.root.add(mGroup);

      const scorch = new THREE.Mesh(
        new THREE.CircleGeometry(1.0, 14),
        new THREE.MeshStandardMaterial({ color: 0x26201a, roughness: 0.98 })
      );
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(pt.x, gy + 0.03, pt.z);
      scorch.visible = false;
      this.root.add(scorch);

      const hitbox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.4, 0.35, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(pt.x, gy + 0.15, pt.z);
      this._registerSolid(hitbox, 'metal');
      this.root.add(hitbox);

      const mineObj = {
        id: `dday_mine_${idx}`,
        pos: new THREE.Vector3(pt.x, gy + 0.08, pt.z),
        armed: true,
        triggeredTimer: -1,
        group: mGroup,
        scorch,
        hitbox,
      };
      hitbox.userData.mine = mineObj;
      this.landmines.push(mineObj);
    });

    // =========================================================
    // 5. CONCRETE SEAWALL (Z = 0) WITH 3 BANGALORE-BREACHABLE WIRE GAPS!
    // =========================================================
    const wallSpans = [
      [-38.0, -15.9],
      [-12.1, -1.9],
      [1.9, 12.1],
      [15.9, 38.0],
    ];
    for (const [x0, x1] of wallSpans) {
      const w = x1 - x0;
      const cx = (x0 + x1) / 2;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.85, 1.05), concreteMat);
      wall.position.set(cx, 1.35 + 0.68, 0.0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this._registerSolid(wall, 'metal');
      this.root.add(wall);

      // Sloped concrete wave-deflector coping lip on top of seawall
      const lip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, 1.24), darkConcreteMat);
      lip.position.set(cx, 1.35 + 1.66, 0.08);
      this.root.add(lip);
    }

    // 3 Breachable Concertina Wire Gaps at X = -14, 0, +14 (Plant Bangalore Torpedo [E] or toss Frag Grenade!)
    DDAY_GAPS_X.forEach((gx, idx) => {
      const wireGroup = new THREE.Group();
      const gy = getDdayHeight(gx, 0.0);
      wireGroup.position.set(gx, gy, 0.0);

      // X-shaped wooden/iron knife-rest wire frames & coiled concertina rings
      for (let ox = -1.35; ox <= 1.35; ox += 0.9) {
        for (const tilt of [-0.45, 0.45]) {
          const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, 1.35, 6), darkWoodMat);
          stake.position.set(ox, 0.56, 0);
          stake.rotation.x = tilt;
          wireGroup.add(stake);
        }
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.032, 6, 12), wireMat);
        coil.position.set(ox, 0.62, 0.06);
        coil.rotation.y = 0.4 + ox * 0.2;
        wireGroup.add(coil);
      }

      // Red/yellow engineer breach target marker stake so players instantly spot where to plant Bangalores!
      const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.03, 1.25, 6),
        new THREE.MeshStandardMaterial({ color: 0xd9a838, emissive: 0x7c5412, emissiveIntensity: 0.4 })
      );
      marker.position.set(0, 0.62, 0.55);
      wireGroup.add(marker);

      this.root.add(wireGroup);

      const col = new THREE.Mesh(
        new THREE.BoxGeometry(3.75, 1.5, 1.15),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      col.position.set(gx, gy + 0.72, 0.0);
      this._registerSolid(col, 'wood');
      this.root.add(col);

      this.wireBarriers.push({
        id: `wire_gap_${idx}`,
        x: gx,
        pos: new THREE.Vector3(gx, gy + 0.6, 0.0),
        breached: false,
        group: wireGroup,
        collider: col,
      });
    });

    // =========================================================
    // 6. BLUFF RIFLE PITS & SANDBAG EMPLACEMENTS
    // =========================================================
    const buildSandbagArc = (cx, cz, radius, count) => {
      const gy = getDdayHeight(cx, cz);
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < count; i++) {
          const ang = -Math.PI * 0.35 + (i / (count - 1)) * Math.PI * 0.7;
          const bx = cx + Math.sin(ang) * radius;
          const bz = cz + Math.cos(ang) * radius;
          const bag = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.34), sandbagMat);
          bag.position.set(bx, gy + 0.12 + row * 0.23, bz);
          bag.rotation.y = ang;
          bag.receiveShadow = true;
          this.root.add(bag);
        }
      }
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(radius * 2.1, 0.76, 0.55),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      col.position.set(cx, gy + 0.38, cz + radius * 0.85);
      this._registerSolid(col, 'sandbag');
      this.root.add(col);
    };

    buildSandbagArc(-10.5, -13.0, 2.2, 6);
    buildSandbagArc(10.5, -13.0, 2.2, 6);
    buildSandbagArc(0.0, -20.5, 2.5, 7);

    // =========================================================
    // 7. TWO MASSIVE WALK-IN ATLANTIC WALL CONCRETE BUNKERS (WN-62 WEST & EAST!)
    // =========================================================
    for (const b of DDAY_BUNKERS) {
      const bg = new THREE.Group();
      bg.position.set(b.cx, b.floorY, b.cz);
      this.root.add(bg);

      const W = b.halfW * 2; // 7.2m
      const D = b.halfD * 2; // 6.2m
      const H = 2.85;

      // Solid concrete bunker floor slab
      const floor = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.35, D + 0.4), darkConcreteMat);
      floor.position.set(0, -0.17, 0);
      floor.receiveShadow = true;
      this._registerSolid(floor, 'metal');
      bg.add(floor);

      // Thick overhanging reinforced concrete blast roof!
      const roof = new THREE.Mesh(new THREE.BoxGeometry(W + 1.4, 0.72, D + 1.6), concreteMat);
      roof.position.set(0, H + 0.32, 0.25);
      roof.castShadow = true;
      roof.receiveShadow = true;
      this._registerSolid(roof, 'metal');
      bg.add(roof);

      // Left & right thick reinforced side walls
      for (const sx of [-b.halfW + 0.28, b.halfW - 0.28]) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(0.56, H, D), concreteMat);
        sw.position.set(sx, H / 2, 0);
        sw.castShadow = true;
        sw.receiveShadow = true;
        this._registerSolid(sw, 'metal');
        bg.add(sw);
      }

      // Front wall facing Omaha Beach (+Z = +b.halfD):
      // Lower concrete apron (0 .. 1.06m) + upper concrete brow (2.06 .. 2.85m) + corner piers -> WIDE OPEN MG FIRING SLIT!
      const frontApron = new THREE.Mesh(new THREE.BoxGeometry(W, 1.06, 0.62), concreteMat);
      frontApron.position.set(0, 0.53, b.halfD - 0.31);
      frontApron.castShadow = true;
      frontApron.receiveShadow = true;
      this._registerSolid(frontApron, 'metal');
      bg.add(frontApron);

      const frontBrow = new THREE.Mesh(new THREE.BoxGeometry(W, 0.80, 0.78), darkConcreteMat);
      frontBrow.position.set(0, 2.45, b.halfD - 0.25);
      frontBrow.castShadow = true;
      this._registerSolid(frontBrow, 'metal');
      bg.add(frontBrow);

      const frontPiers = [];
      for (const px of [-b.halfW + 0.7, b.halfW - 0.7]) {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.02, 0.62), concreteMat);
        pier.position.set(px, 1.56, b.halfD - 0.31);
        this._registerSolid(pier, 'metal');
        bg.add(pier);
        frontPiers.push(pier);
      }

      // Jagged blown-out concrete rubble & scorch group (shown when Bunker Busters shatter this bunker!)
      const rubbleGroup = new THREE.Group();
      rubbleGroup.visible = false;
      for (let r = 0; r < 11; r++) {
        const rx = -2.8 + r * 0.56 + (rand() - 0.5) * 0.22;
        const chunk = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.28 + rand() * 0.26, 0),
          r % 2 === 0 ? darkConcreteMat : concreteMat
        );
        chunk.scale.set(1.2, 0.68, 1.0);
        chunk.position.set(rx, 0.22 + rand() * 0.18, b.halfD - 0.25 + (rand() - 0.5) * 0.85);
        chunk.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        rubbleGroup.add(chunk);
      }
      bg.add(rubbleGroup);

      // Rear wall (-Z = -b.halfD) with a TRUE WALK-IN STEEL BLAST DOORWAY (2.4m wide!)
      for (const side of [-1, 1]) {
        const rw = new THREE.Mesh(new THREE.BoxGeometry(2.4, H, 0.56), concreteMat);
        rw.position.set(side * (b.halfW - 1.2), H / 2, -b.halfD + 0.28);
        rw.castShadow = true;
        this._registerSolid(rw, 'metal');
        bg.add(rw);
      }
      const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 0.58), darkConcreteMat);
      doorLintel.position.set(0, H - 0.32, -b.halfD + 0.28);
      this._registerSolid(doorLintel, 'metal');
      bg.add(doorLintel);

      // Interior warm oil lamp lighting + ammo crates + tripod MG-42 facing out the firing slit!
      const bLight = new THREE.PointLight(0xffb45e, 3.2, 12, 1.4);
      bLight.position.set(0, H - 0.45, -0.4);
      bg.add(bLight);

      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.55, 0.55), crateMat);
      crate.position.set(-2.1, 0.28, -0.8);
      crate.rotation.y = 0.25;
      bg.add(crate);

      // Usable Tripod-Mounted German MG-42 centered on the bunker concrete firing apron ([E] to man!)
      const apronTopY = 1.06;
      const mgPivotLocalY = apronTopY + 0.36; // 1.42m above bunker floor -> clears apron & brow cleanly!
      const mgPivotLocalZ = b.halfD - 0.34;

      const mgDarkMat = new THREE.MeshStandardMaterial({
        bumpMap: this.textures.gunmetalBump || null,
        bumpScale: 0.008,
        color: 0x1e2226,
        roughness: 0.44,
        metalness: 0.68,
      });
      const mgBoreMat = new THREE.MeshBasicMaterial({ color: 0x050506 });
      const mgGripWoodMat = new THREE.MeshStandardMaterial({
        map: this.textures.wood,
        color: 0x4b311e,
        roughness: 0.72,
      });
      const mgDrumMat = new THREE.MeshStandardMaterial({ color: 0x3b4238, roughness: 0.58, metalness: 0.38 });
      const mgHandMat = new THREE.MeshStandardMaterial({ color: 0x3d3024, roughness: 0.85 });
      const mgCopperMat = new THREE.MeshStandardMaterial({ color: 0xb86d3b, roughness: 0.35, metalness: 0.75 });
      const mgJacketMat = new THREE.MeshStandardMaterial({
        bumpMap: this.textures.gunmetalBump || null,
        bumpScale: 0.008,
        color: 0x2c3136,
        roughness: 0.4,
        metalness: 0.66,
        emissive: 0x000000,
        emissiveIntensity: 0,
      });

      // Fixed Lafette Steel Tripod Base bolted atop the concrete bunker apron
      const mountBase = new THREE.Group();
      mountBase.position.set(0, apronTopY, mgPivotLocalZ);
      bg.add(mountBase);

      const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.04, 12), mgDarkMat);
      basePlate.position.y = 0.02;
      mountBase.add(basePlate);

      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 0.34, 10), mgDarkMat);
      pedestal.position.y = 0.19;
      mountBase.add(pedestal);

      for (const lx of [-0.26, 0.26]) {
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.34, 8), mgDarkMat);
        strut.position.set(lx * 0.55, 0.13, -0.08);
        strut.rotation.z = lx > 0 ? 0.62 : -0.62;
        strut.rotation.x = 0.28;
        mountBase.add(strut);
      }

      const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.036, 0.07), mgMetalMat);
      yoke.position.y = 0.33;
      mountBase.add(yoke);

      // Rotating MG-42 Turret (built pointing along local -Z; world rotation.y = Math.PI aims out +Z toward Omaha Beach!)
      const turretGroup = new THREE.Group();
      turretGroup.position.set(b.cx, b.floorY + mgPivotLocalY, b.cz + mgPivotLocalZ);
      turretGroup.rotation.order = 'YXZ';
      turretGroup.rotation.set(-0.14, Math.PI, 0, 'YXZ');
      this.root.add(turretGroup);

      const gunBody = new THREE.Group();
      turretGroup.add(gunBody);

      // Stamped steel MG-42 receiver & hinged top feed tray cover
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.092, 0.38), mgMetalMat);
      receiver.position.set(0, 0.02, 0.02);
      gunBody.add(receiver);

      const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.018, 0.28), mgDarkMat);
      topCover.position.set(0, 0.072, 0.01);
      gunBody.add(topCover);

      const cockHandle = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.018, 0.024), mgDarkMat);
      cockHandle.position.set(0.056, 0.022, 0.06);
      gunBody.add(cockHandle);

      // Iconic MG-42 square perforated ventilated steel barrel shroud (glows orange when hot!)
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.072, 0.62), mgJacketMat);
      shroud.position.set(0, 0.026, -0.46);
      gunBody.add(shroud);

      // Dark cooling ventilation slots along both sides & top of the MG-42 barrel shroud
      for (let s = 0; s < 6; s++) {
        const sz = -0.22 - s * 0.088;
        for (const sx of [-0.034, 0.034]) {
          const vent = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.028, 0.046), mgBoreMat);
          vent.position.set(sx, 0.026, sz);
          gunBody.add(vent);
        }
        const topVent = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.004, 0.042), mgBoreMat);
        topVent.position.set(0, 0.063, sz);
        gunBody.add(topVent);
      }

      // Inner heavy barrel + iconic MG-42 conical recoil booster flash hider & hollow bore
      const booster = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.017, 0.11, 12), mgDarkMat);
      booster.rotation.x = Math.PI / 2;
      booster.position.set(0, 0.026, -0.82);
      gunBody.add(booster);

      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.02, 8), mgBoreMat);
      bore.rotation.x = Math.PI / 2;
      bore.position.set(0, 0.026, -0.872);
      gunBody.add(bore);

      // Low front blade reference nub (non-ADS mounted MG)
      const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.016, 0.012), mgDarkMat);
      frontPost.position.set(0, 0.072, -0.74);
      gunBody.add(frontPost);

      // Rear MG-42 pistol grip & turned walnut buttstock / twin Lafette grips
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.082, 0.24), mgGripWoodMat);
      stock.position.set(0, 0.005, 0.31);
      gunBody.add(stock);

      const gripBridge = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.022, 0.026), mgDarkMat);
      gripBridge.position.set(0, 0.01, 0.22);
      gunBody.add(gripBridge);
      for (const gx of [-0.048, 0.048]) {
        const gHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.012, 0.09, 8), mgGripWoodMat);
        gHandle.position.set(gx, -0.02, 0.23);
        gunBody.add(gHandle);
      }

      // Side-mounted 50-rd Gurttrommel drum / ammo box + draped 7.92mm brass belt
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.105, 14), mgDrumMat);
      drum.rotation.x = Math.PI / 2;
      drum.position.set(-0.14, -0.025, 0.01);
      gunBody.add(drum);

      const beltGroup = new THREE.Group();
      beltGroup.position.set(-0.085, 0.032, 0.01);
      for (let c = 0; c < 6; c++) {
        const t = c / 5;
        const bx = 0.04 - t * 0.095;
        const by = 0.012 - t * t * 0.048;
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.006, 0.052, 7), brassMat);
        shell.rotation.x = Math.PI / 2;
        shell.position.set(bx, by, 0.01);
        beltGroup.add(shell);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0054, 0.024, 7), mgCopperMat);
        tip.rotation.x = -Math.PI / 2;
        tip.position.set(bx, by, -0.028);
        beltGroup.add(tip);
      }
      gunBody.add(beltGroup);

      // Gunner gloved hands & faction wool sleeves (visible ONLY while player mans this bunker MG-42!)
      const handsGroup = new THREE.Group();
      handsGroup.visible = false;
      const sleeveMat = new THREE.MeshStandardMaterial({
        bumpMap: this.textures.woolBump || null,
        bumpScale: 0.016,
        color: 0x5c645b,
        roughness: 0.92,
      });
      this.mgSleeveMaterials.push(sleeveMat);
      for (const sx of [-0.05, 0.05]) {
        const s = sx < 0 ? -1 : 1;
        const palm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.068, 8), mgHandMat);
        palm.position.set(sx * 1.15, -0.015, 0.24);
        handsGroup.add(palm);

        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.28, 8), sleeveMat);
        arm.position.set(sx * 2.3, -0.068, 0.38);
        arm.rotation.set(Math.PI / 2 + 0.26, 0, -s * 0.24);
        handsGroup.add(arm);
      }
      gunBody.add(handsGroup);

      const muzzleAnchor = new THREE.Object3D();
      muzzleAnchor.position.set(0, 0.026, -0.92);
      gunBody.add(muzzleAnchor);

      const ejectAnchor = new THREE.Object3D();
      ejectAnchor.position.set(0.066, 0.018, 0.01);
      gunBody.add(ejectAnchor);

      const steamAnchor = new THREE.Object3D();
      steamAnchor.position.set(0, 0.075, -0.44);
      gunBody.add(steamAnchor);

      const nestObj = {
        id: `dday_mg_${b.id}`,
        x: b.cx,
        forPlayer: true,
        destroyed: false,
        isMg42: true,
        displayName: 'MG-42 7.92mm (Bunker)',
        label: `${b.name.toUpperCase()} MG-42`,
        baseYaw: Math.PI,
        yawLimit: 1.02,
        minPitch: -0.52,
        maxPitch: 0.28,
        defaultPitch: -0.14,
        eyeOffset: new THREE.Vector3(0, 0.175, 0.56),
        pivotPos: new THREE.Vector3(b.cx, b.floorY + mgPivotLocalY, b.cz + mgPivotLocalZ),
        standPos: new THREE.Vector3(b.cx, b.floorY, b.cz + b.halfD - 1.15),
        dismountPos: new THREE.Vector3(b.cx, b.floorY, b.cz + b.halfD - 1.75),
        coverPos: new THREE.Vector3(b.cx, b.floorY, b.cz + b.halfD - 1.65),
        turretGroup,
        gunBody,
        jacketMat: mgJacketMat,
        ammoBox: drum,
        beltGroup,
        handsGroup,
        muzzleAnchor,
        ejectAnchor,
        steamAnchor,
      };
      this.mgNests.push(nestObj);

      this.bunkerStructs.push({
        id: b.id,
        name: b.name,
        bunker: b,
        hp: 100,
        maxHp: 100,
        breached: false,
        frontApron,
        frontBrow,
        frontPiers,
        mountBase,
        rubbleGroup,
        nest: nestObj,
        targetWorld: new THREE.Vector3(b.cx, b.floorY + 1.5, b.cz + b.halfD),
      });

      this.bunkerMgs.push({
        bunker: b,
        muzzleWorld: new THREE.Vector3(b.cx, b.floorY + mgPivotLocalY + 0.02, b.cz + b.halfD + 0.56),
      });

      // Sandbag flank wall next to bunker
      buildSandbagArc(b.cx + (b.cx < 0 ? 5.6 : -5.6), b.cz + 1.2, 1.8, 5);
    }

    // Rear Atlantic Wall Concrete Trench Parapet connecting WN-62 West & East + Command Flagpole!
    const connWall = new THREE.Mesh(new THREE.BoxGeometry(18.0, 1.35, 0.65), darkConcreteMat);
    connWall.position.set(0, 6.2 + 0.67, -33.2);
    connWall.castShadow = true;
    this._registerSolid(connWall, 'metal');
    this.root.add(connWall);

    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 5.2, 8), rustSteelMat);
    flagPole.position.set(0, 6.2 + 2.6, -32.2);
    this.root.add(flagPole);

    this.flagMat = new THREE.MeshStandardMaterial({
      color: 0x8a2622, // German Crimson Banner -> flips to Allied Olive/Gold upon capture!
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    this.flagBanner = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.05, 8, 2), this.flagMat);
    this.flagBanner.position.set(0.9, 6.2 + 4.45, -32.2);
    this.root.add(this.flagBanner);

    // Distant naval bombardment artillery flash light
    this.barrageLight = new THREE.PointLight(0xff8e42, 0, 140, 1.1);
    this.barrageLight.position.set(-20, 18, -42);
    this.root.add(this.barrageLight);

    // Scatter optional CC0 GLTF crates & boulders onto the Normandy bluff once loaded!
    if (this.assets) {
      this.assets.onModelsReady((lib) => {
        for (const [bx, bz, s] of [[-22, -16, 2.2], [23, -18, 2.4], [-4, -27, 1.5], [5, -27, 1.6]]) {
          const rock = lib.cloneModelByMaxDim('boulder', s);
          if (rock) {
            rock.position.set(bx, getDdayHeight(bx, bz) - 0.15, bz);
            rock.rotation.y = bx;
            this.root.add(rock);
          }
        }
        for (const b of DDAY_BUNKERS) {
          const box = lib.cloneModelByMaxDim('ammoBox', 0.65);
          if (box) {
            box.position.set(b.cx + 2.0, b.floorY, b.cz - 0.6);
            box.rotation.y = 0.5;
            this.root.add(box);
          }
        }
      });
    }
  }

  // =========================================================
  // START / STOP / RESET D-DAY BEACH LANDING ASSAULT
  // =========================================================
  start(faction, difficulty) {
    this.stop();
    this.active = true;
    this.root.visible = true;
    this.playerFaction = faction;
    this.difficulty = difficulty;
    this.role = faction.id === 'german' ? 'defender' : 'attacker';

    this.elapsed = 0;
    this.kills = 0;
    this.victoryTriggered = false;
    this.seawallReached = false;
    this.breachedCount = 0;
    this.defenderWaveTimer = 4.0;
    this.defenderSpawned = 0;

    // Reset boat ramps
    this.rampState = this.role === 'attacker' ? 'closed' : 'open';
    this.rampProgress = this.role === 'attacker' ? 0 : 1;
    this.rampTimer = 2.4;
    for (const b of this.boats) {
      b.rampPivot.rotation.x = this.rampProgress * (-Math.PI * 0.48);
    }

    // Reset seawall concertina wire gaps
    for (const wb of this.wireBarriers) {
      wb.breached = false;
      wb.group.visible = true;
      if (!this.solidColliders.includes(wb.collider)) {
        this.solidColliders.push(wb.collider);
      }
    }

    // Reset beach mines
    for (const m of this.landmines) {
      m.armed = true;
      m.triggeredTimer = -1;
      m.group.visible = true;
      m.scorch.visible = false;
      if (!this.solidColliders.includes(m.hitbox)) {
        this.solidColliders.push(m.hitbox);
      }
    }

    // Reset usable bunker MG-42 turrets, destructible concrete bunker walls & sleeves!
    this.bunkerBusterWarned = false;
    for (const mat of this.mgSleeveMaterials) {
      mat.color.setHex(faction ? faction.sleeveColor : 0x5c645b);
    }
    for (const nest of this.mgNests) {
      nest.destroyed = false;
      nest.turretGroup.visible = true;
      nest.handsGroup.visible = false;
      nest.turretGroup.rotation.set(nest.defaultPitch, nest.baseYaw, 0, 'YXZ');
      nest.gunBody.position.set(0, 0, 0);
      nest.jacketMat.emissiveIntensity = 0;
    }
    for (const bs of this.bunkerStructs) {
      bs.hp = bs.maxHp;
      bs.breached = false;
      bs.frontApron.visible = true;
      bs.frontBrow.visible = true;
      bs.mountBase.visible = true;
      bs.rubbleGroup.visible = false;
      if (!this.solidColliders.includes(bs.frontApron)) this.solidColliders.push(bs.frontApron);
      if (!this.solidColliders.includes(bs.frontBrow)) this.solidColliders.push(bs.frontBrow);
      for (const pier of bs.frontPiers) {
        pier.visible = true;
        if (!this.solidColliders.includes(pier)) this.solidColliders.push(pier);
      }
    }

    // Reset command flagpole color
    this.flagMat.color.setHex(0x8a2622);
    this.flagBanner.position.y = 6.2 + 4.45;

    if (this.role === 'attacker') {
      // Spawn inside center Higgins LCVP landing craft!
      this.spawnPos.set(0.0, 0.25, 42.6);
      this._spawnAlliedLandingSquad();
      this._spawnGermanBeachGarrison();
    } else {
      // German Defender Role: Spawn directly behind the usable WN-62 East Bunker MG-42 overlooking Omaha Beach!
      this.spawnPos.set(13.0, 6.2, -26.65);
      this._spawnGermanDefenderTeam();
      this._spawnAlliedWaveAttackers();
    }
  }

  stop() {
    this.active = false;
    this.root.visible = false;
    for (const r of this.rockets) {
      this.root.remove(r.mesh);
    }
    this.rockets = [];
    for (const s of [...this.allies, ...this.enemies]) {
      s.dispose();
    }
    this.allies = [];
    this.enemies = [];
    this.brains.clear();
  }

  _spawnAlliedLandingSquad() {
    const specs = [
      { id: 'dday_ally_1', name: 'Sgt. Miller', shortName: 'Sgt. Miller', x: -0.95, z: 41.2, laneX: -4.2, hasBazooka: false },
      { id: 'dday_ally_2', name: 'Cpl. Davies', shortName: 'Cpl. Davies', x: -17.4, z: 41.5, laneX: -14.0, hasBazooka: false },
      { id: 'dday_ally_3', name: 'Pvt. Kowalski (Bazooka)', shortName: 'Pvt. Kowalski', x: 17.4, z: 41.2, laneX: 14.0, hasBazooka: true },
    ];
    for (const sp of specs) {
      const s = new Soldier(
        this.scene,
        { id: sp.id, name: sp.name, shortName: sp.shortName, team: 'allies', isFriendly: true, helmet: 'brodie' },
        this.textures
      );
      s.maxHp = 160;
      s.reset(sp.x, sp.z);
      if (sp.hasBazooka) s.setBunkerBuster(true);
      s.customFloorY = 0.22;
      s.position.set(sp.x, 0.22, sp.z);
      s.facingYaw = 0;
      s.updatePose(0.016, 0, false);
      this.allies.push(s);
      this.brains.set(s.id, {
        role: 'ally_assault',
        hasBazooka: sp.hasBazooka,
        laneX: sp.laneX,
        targetZ: 22.0,
        fireTimer: sp.hasBazooka ? 4.8 : 1.4 + Math.random(),
        pauseTimer: 0,
        stage: 0, // 0=boat, 1=beach cover, 2=seawall, 3=bluff assault
      });
    }
  }

  _spawnGermanBeachGarrison() {
    const specs = [
      // 2 Bunker MG-42 Gunners inside WN-62 West & East firing slits!
      { id: 'dd_g1', name: 'MG-42 West', shortName: 'WN-62 West MG', x: -13.0, z: -27.2, y: 6.2, helmet: 'stahlhelm', isMg: true },
      { id: 'dd_g2', name: 'MG-42 East', shortName: 'WN-62 East MG', x: 13.0, z: -27.2, y: 6.2, helmet: 'stahlhelm', isMg: true },
      // 2 Bunker Interior / Rear Door Guards
      { id: 'dd_g3', name: 'Gefr. Weber', shortName: 'Gefr. Weber', x: -14.2, z: -30.6, y: 6.2, helmet: 'stahlhelm', isMg: false },
      { id: 'dd_g4', name: 'Sch. Brandt', shortName: 'Sch. Brandt', x: 14.2, z: -30.6, y: 6.2, helmet: 'stahlhelm', isMg: false },
      // 4 Bluff Sandbag Rifle-Pit Defenders
      { id: 'dd_g5', name: 'Sch. Kruger', shortName: 'Sch. Kruger', x: -10.8, z: -13.5, helmet: 'stahlhelm', isMg: false },
      { id: 'dd_g6', name: 'Sch. Vogel', shortName: 'Sch. Vogel', x: -9.4, z: -13.7, helmet: 'stahlhelm', isMg: false },
      { id: 'dd_g7', name: 'Sch. Bauer', shortName: 'Sch. Bauer', x: 9.8, z: -13.6, helmet: 'stahlhelm', isMg: false },
      { id: 'dd_g8', name: 'Sch. Richter', shortName: 'Sch. Richter', x: 11.4, z: -13.4, helmet: 'stahlhelm', isMg: false },
      // 2 Upper Bluff Center Trench Defenders
      { id: 'dd_g9', name: 'Uffz. Klein', shortName: 'Uffz. Klein', x: -1.4, z: -21.2, helmet: 'stahlhelm', isMg: false },
      { id: 'dd_g10', name: 'Hptm. Wolff', shortName: 'Hptm. Wolff', x: 1.6, z: -34.2, helmet: 'stahlhelm', isMg: false },
    ];
    this.totalEnemies = specs.length;

    for (const sp of specs) {
      const fy = sp.y ?? getDdayHeight(sp.x, sp.z);
      const s = new Soldier(
        this.scene,
        { id: sp.id, name: sp.name, shortName: sp.shortName, team: 'central', isFriendly: false, helmet: sp.helmet },
        this.textures
      );
      s.maxHp = sp.isMg ? 115 : 85;
      s.reset(sp.x, sp.z);
      s.customFloorY = fy;
      s.position.set(sp.x, fy, sp.z);
      s.facingYaw = Math.PI;
      s.crouchAmount = sp.isMg ? 0.12 : 0.72;
      s.updatePose(0.016, 0, false);
      this.enemies.push(s);
      this.brains.set(s.id, {
        role: sp.isMg ? 'bunker_mg' : 'garrison',
        homeX: sp.x,
        homeZ: sp.z,
        burstLeft: 0,
        fireTimer: 1.2 + Math.random() * 1.8,
        peekTimer: 1.5 + Math.random() * 1.5,
        peeking: sp.isMg,
      });
    }
  }

  _spawnGermanDefenderTeam() {
    // 6 German AI defenders + Player = 7 total Atlantic Wall defenders holding WN-62 & the Normandy bluffs!
    const specs = [
      // WN-62 West Bunker MG-42 Gunner
      { id: 'dd_de_a1', name: 'Gefr. Weber', shortName: 'Gefr. Weber', x: -13.0, z: -27.2, y: 6.2, isMg: true },
      // WN-62 East Bunker Flank Rifleman right beside the player
      { id: 'dd_de_a2', name: 'Sch. Brandt', shortName: 'Sch. Brandt', x: 15.1, z: -27.4, y: 6.2, isMg: false },
      // Upper Center Bluff Sandbag Trench (2 defenders covering center wire breach)
      { id: 'dd_de_a3', name: 'Uffz. Klein', shortName: 'Uffz. Klein', x: -1.1, z: -21.2, y: getDdayHeight(-1.1, -21.2), isMg: false },
      { id: 'dd_de_a4', name: 'Hptm. Wolff', shortName: 'Hptm. Wolff', x: 1.5, z: -21.3, y: getDdayHeight(1.5, -21.3), isMg: false },
      // Lower West & East Bluff Sandbag Rifle Pits (covering left & right seawall wire breaches)
      { id: 'dd_de_a5', name: 'Sch. Kruger', shortName: 'Sch. Kruger', x: -10.5, z: -13.6, y: getDdayHeight(-10.5, -13.6), isMg: false },
      { id: 'dd_de_a6', name: 'Sch. Bauer', shortName: 'Sch. Bauer', x: 10.5, z: -13.6, y: getDdayHeight(10.5, -13.6), isMg: false },
    ];
    for (const sp of specs) {
      const s = new Soldier(
        this.scene,
        { id: sp.id, name: sp.name, shortName: sp.shortName, team: 'central', isFriendly: true, helmet: 'stahlhelm' },
        this.textures
      );
      s.maxHp = sp.isMg ? 165 : 135;
      s.reset(sp.x, sp.z);
      s.customFloorY = sp.y;
      s.position.set(sp.x, sp.y, sp.z);
      s.facingYaw = Math.PI;
      s.crouchAmount = sp.isMg ? 0.14 : 0.65;
      s.updatePose(0.016, 0, false);
      this.allies.push(s);
      this.brains.set(s.id, {
        role: 'ally_bunker',
        isMg: sp.isMg,
        burstLeft: 0,
        peeking: sp.isMg || Math.random() < 0.6,
        peekTimer: 1.6 + Math.random() * 1.8,
        fireTimer: 0.9 + Math.random() * 1.3,
      });
    }
  }

  _spawnAlliedWaveAttackers() {
    this.totalEnemies = 50; // Full 50-soldier American Omaha Beach invasion!
    this.defenderSpawned = 0;
    this.defenderWaveTimer = 1.4;
    // Initial massive opening wave: 10 U.S. attackers storming off all 3 Higgins crafts (including Bunker Busters!)
    for (let i = 0; i < 10; i++) {
      this._spawnSingleBeachAttacker();
    }
  }

  _spawnSingleBeachAttacker(reuseSoldier = null) {
    if (this.defenderSpawned >= this.totalEnemies) return;
    const idx = this.defenderSpawned++;
    const isBunkerBuster = idx % 5 === 3; // 10 Bunker Busters out of 50 attackers (#4, #9, #14, ... #49)!
    const boatX = this.boats[idx % this.boats.length].cx;
    const sx = boatX + (Math.random() - 0.5) * 2.6;
    const sz = 35.8 + Math.random() * 2.8;
    const fy = getDdayHeight(sx, sz);

    let s = reuseSoldier;
    if (!s) {
      s = new Soldier(
        this.scene,
        {
          id: `dd_us_atk_${idx}`,
          name: isBunkerBuster ? `U.S. Bunker Buster #${idx + 1}` : `U.S. GI #${idx + 1}`,
          shortName: isBunkerBuster ? 'U.S. Bunker Buster' : `U.S. GI #${idx + 1}`,
          team: 'allies',
          isFriendly: false,
          helmet: 'brodie',
        },
        this.textures
      );
      this.enemies.push(s);
    } else {
      s.name = isBunkerBuster ? `U.S. Bunker Buster #${idx + 1}` : `U.S. GI #${idx + 1}`;
      s.shortName = isBunkerBuster ? 'U.S. Bunker Buster' : `U.S. GI #${idx + 1}`;
    }

    s.maxHp = isBunkerBuster ? 115 : 70;
    s.reset(sx, sz);
    s.setBunkerBuster(isBunkerBuster);
    s.customFloorY = fy;
    s.position.set(sx, fy, sz);
    s.facingYaw = 0;
    s.isCharging = true;
    s.updatePose(0.016, 0, false);

    // Choose target lane (Bunker Busters angle toward WN-62 East/West to get clean firing shots!)
    const targetBunker = isBunkerBuster
      ? (Math.random() < 0.65 ? 'wn62_east' : 'wn62_west')
      : null;
    const laneX = isBunkerBuster
      ? (targetBunker === 'wn62_east' ? 11.5 : -11.5) + (Math.random() - 0.5) * 5.5
      : DDAY_GAPS_X[idx % DDAY_GAPS_X.length] + (Math.random() - 0.5) * 3.2;

    this.brains.set(s.id, {
      role: isBunkerBuster ? 'bunker_buster' : 'beach_rusher',
      laneX,
      targetBunkerId: targetBunker,
      stopZ: isBunkerBuster ? 14.5 - Math.random() * 20.0 : -26.0,
      speed: isBunkerBuster ? 2.85 + Math.random() * 0.45 : 3.55 + Math.random() * 0.95,
      fireTimer: isBunkerBuster ? 3.2 + Math.random() * 2.2 : 1.7 + Math.random() * 1.4,
      aimingTimer: 0,
      wireBreachTimer: 0,
      wireTarget: null,
      deadTimer: 0,
    });

    if (isBunkerBuster && !this.bunkerBusterWarned && this.callbacks.onCallout) {
      this.bunkerBusterWarned = true;
      this.callbacks.onCallout(
        'ACHTUNG! American BUNKER BUSTERS on Omaha Beach! Prioritize rocket troops before they breach WN-62!'
      );
    }
  }

  getLiveEnemies() {
    return this.enemies.filter((e) => e.alive);
  }

  getAllSoldiers() {
    return [...this.allies, ...this.enemies];
  }

  getNearbyMgNest(playerPos, maxDist = 2.65) {
    if (!this.active) return null;
    let best = null;
    let bestD = maxDist;
    for (const nest of this.mgNests) {
      if (!nest.forPlayer || nest.destroyed) continue;
      if (Math.abs(playerPos.y - nest.standPos.y) > 1.35) continue;
      const d = Math.hypot(playerPos.x - nest.standPos.x, playerPos.z - nest.standPos.z);
      if (d < bestD) {
        bestD = d;
        best = nest;
      }
    }
    return best;
  }

  getMgNestById(id) {
    return this.mgNests.find((n) => n.id === id) || null;
  }

  // Bangalore Torpedo Seawall Wire Breach ([E] or Frag Grenade blast!)
  getNearbyBreachWire(playerPos) {
    if (!this.active || this.role !== 'attacker') return null;
    let best = null;
    let bestD = 3.2;
    for (const wb of this.wireBarriers) {
      if (wb.breached) continue;
      const d = Math.hypot(playerPos.x - wb.x, playerPos.z - wb.pos.z);
      if (d < bestD) {
        bestD = d;
        best = wb;
      }
    }
    return best;
  }

  breachWire(wb, byPlayer = true) {
    if (!wb || wb.breached) return false;
    wb.breached = true;
    wb.group.visible = false;
    this._unregisterSolid(wb.collider);
    this.breachedCount += 1;

    // Chained Bangalore Torpedo explosion blasts the shingle wire sky-high!
    this.effects.spawnExplosionVisual(wb.pos.clone().add(new THREE.Vector3(0, 0.4, 0)));
    this.effects.spawnDestructionBurst(wb.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 'wood');
    this.sound.playExplosion(0.92);

    if (byPlayer && this.callbacks.onCallout) {
      this.callbacks.onCallout(
        'BANGALORE DETONATED! Seawall wire breached — push up the Normandy bluffs and clear both bunkers!'
      );
    }
    return true;
  }

  checkGrenadeBreach(pos, radius) {
    let breachedAny = false;
    for (const wb of this.wireBarriers) {
      if (!wb.breached && wb.pos.distanceTo(pos) <= radius * 1.15) {
        this.breachWire(wb, true);
        breachedAny = true;
      }
    }
    return breachedAny;
  }

  disarmMineVisual(mine) {
    if (!mine || !mine.armed) return false;
    mine.armed = false;
    mine.triggeredTimer = -1;
    mine.group.visible = false;
    mine.scorch.visible = true;
    this._unregisterSolid(mine.hitbox);
    return true;
  }

  rallySquad() {
    if (!this.active || this.role !== 'attacker') return false;
    for (const s of this.allies) {
      if (!s.alive) continue;
      const b = this.brains.get(s.id);
      if (b) b.targetZ = Math.max(-28, b.targetZ - 9);
    }
    if (this.callbacks.onCallout) {
      this.callbacks.onCallout('Sgt. Miller: "Move up the beach! Suppress those concrete bunkers!"');
    }
    return true;
  }

  getObjectiveState(playerPos) {
    const aliveEnemies = this.enemies.filter((e) => e.alive).length +
      (this.role === 'defender' ? Math.max(0, this.totalEnemies - this.defenderSpawned) : 0);
    const aliveAllies = this.allies.filter((a) => a.alive).length;

    if (this.role === 'defender') {
      const eastBs = this.bunkerStructs.find((bs) => bs.id === 'wn62_east');
      const westBs = this.bunkerStructs.find((bs) => bs.id === 'wn62_west');
      const eTxt = eastBs ? (eastBs.breached ? 'BREACHED' : `${Math.ceil(eastBs.hp)}%`) : '100%';
      const wTxt = westBs ? (westBs.breached ? 'BREACHED' : `${Math.ceil(westBs.hp)}%`) : '100%';
      const activeBB = this.enemies.filter((e) => e.alive && e.isBunkerBuster).length;
      return {
        stageTitle:
          activeBB > 0
            ? `⚠ ${activeBB} BUNKER BUSTER${activeBB > 1 ? 'S' : ''} • WN-62 E:${eTxt} W:${wTxt}`
            : `HOLD WN-62 • EAST ${eTxt} • WEST ${wTxt}`,
        hint: 'Repel all 50 American attackers — shoot Bunker Busters before they blow WN-62!',
        hostilesLeft: aliveEnemies,
        squadAlive: aliveAllies + 1,
        squadTotal: this.allies.length + 1,
      };
    }

    if (this.rampState !== 'open') {
      return {
        stageTitle: 'APPROACHING OMAHA BEACH',
        hint: '30 seconds! Brace for steel ramp drop!',
        hostilesLeft: aliveEnemies,
        squadAlive: aliveAllies + 1,
        squadTotal: this.allies.length + 1,
      };
    }
    if (!this.seawallReached && this.breachedCount === 0 && playerPos.z > 3.5) {
      return {
        stageTitle: 'HIT THE SEAWALL',
        hint: 'Use Czech Hedgehogs & craters for cover from MG-42 fire',
        hostilesLeft: aliveEnemies,
        squadAlive: aliveAllies + 1,
        squadTotal: this.allies.length + 1,
      };
    }
    if (this.breachedCount === 0) {
      return {
        stageTitle: 'BREACH SEAWALL WIRE [E]',
        hint: 'Plant Bangalore Torpedo [E] or grenade a yellow wire marker',
        hostilesLeft: aliveEnemies,
        squadAlive: aliveAllies + 1,
        squadTotal: this.allies.length + 1,
      };
    }
    return {
      stageTitle: 'CLEAR BUNKERS WN-62',
      hint: 'Assault up the Normandy bluffs — clear both concrete bunkers!',
      hostilesLeft: aliveEnemies,
      squadAlive: aliveAllies + 1,
      squadTotal: this.allies.length + 1,
    };
  }

  // =========================================================
  // PLAYER MOVEMENT COLLISION & FLOOR HEIGHT ON OMAHA BEACH
  // =========================================================
  getPlayerFloorY(x, z) {
    // Inside any Higgins LCVP landing craft deck or lowered steel ramp
    for (const b of this.boats) {
      if (Math.abs(x - b.cx) < 1.65 && z >= b.cz - 3.9 && z <= b.cz + 3.6) {
        return 0.22;
      }
      if (this.rampState === 'open' && Math.abs(x - b.cx) < 1.65 && z >= b.cz - 5.6 && z < b.cz - 3.9) {
        const t = (b.cz - 3.9 - z) / 1.7;
        return THREE.MathUtils.lerp(0.22, getDdayHeight(x, b.cz - 5.6), t);
      }
    }
    // Inside either Atlantic Wall concrete bunker interior floor
    for (const b of DDAY_BUNKERS) {
      if (Math.abs(x - b.cx) <= b.halfW && Math.abs(z - b.cz) <= b.halfD) {
        return b.floorY;
      }
    }
    return getDdayHeight(x, z);
  }

  clampPlayerPosition(pos, radius) {
    // If ramp isn't dropped yet, keep attacker safely inside the center Higgins landing craft!
    if (this.role === 'attacker' && this.rampState !== 'open') {
      pos.x = THREE.MathUtils.clamp(pos.x, -1.42, 1.42);
      pos.z = THREE.MathUtils.clamp(pos.z, 38.6, 44.8);
      return;
    }

    // Outer beach & bluff perimeter bounds
    pos.x = THREE.MathUtils.clamp(pos.x, -36.5, 36.5);
    pos.z = THREE.MathUtils.clamp(pos.z, -39.5, 44.8);

    // Concrete Seawall (Z = 0) collision — strictly solid everywhere (and across intact barbed wire!) except blown-open gaps!
    const wallHalfZ = 0.78 + radius;
    if (Math.abs(pos.z) < wallHalfZ) {
      let inOpenGap = false;
      for (const wb of this.wireBarriers) {
        if (wb.breached && Math.abs(pos.x - wb.x) < 1.82 - radius) {
          inOpenGap = true;
          break;
        }
      }
      if (!inOpenGap) {
        if (pos.z >= 0) pos.z = wallHalfZ;
        else pos.z = -wallHalfZ;
      }
    }

    // Walk-in Atlantic Wall Concrete Bunkers (solid intact front/side/rear walls + OPEN 2.3m rear doorway!)
    for (const b of DDAY_BUNKERS) {
      const bs = this.bunkerStructs.find((st) => st.id === b.id);
      const minX = b.cx - b.halfW;
      const maxX = b.cx + b.halfW;
      const minZ = b.cz - b.halfD;
      const maxZ = b.cz + b.halfD;
      const nearX = pos.x > minX - radius - 0.1 && pos.x < maxX + radius + 0.1;
      const nearZ = pos.z > minZ - radius - 0.1 && pos.z < maxZ + radius + 0.1;
      if (!nearX || !nearZ) continue;

      const inDoorX = Math.abs(pos.x - b.cx) < 1.12 - radius * 0.4;
      // Front wall (Z = maxZ) — solid unless shattered by a Bunker Buster / Bazooka!
      if ((!bs || !bs.breached) && Math.abs(pos.z - maxZ) < 0.45 + radius && pos.x > minX - 0.2 && pos.x < maxX + 0.2) {
        pos.z = pos.z >= maxZ ? maxZ + 0.45 + radius : maxZ - 0.45 - radius;
      }
      // Rear wall (Z = minZ) — solid EXCEPT through the open rear blast doorway!
      if (!inDoorX && Math.abs(pos.z - minZ) < 0.42 + radius && pos.x > minX - 0.2 && pos.x < maxX + 0.2) {
        pos.z = pos.z <= minZ ? minZ - 0.42 - radius : minZ + 0.42 + radius;
      }
      // Left & Right side walls
      if (pos.z > minZ && pos.z < maxZ) {
        if (Math.abs(pos.x - minX) < 0.42 + radius) {
          pos.x = pos.x <= minX ? minX - 0.42 - radius : minX + 0.42 + radius;
        }
        if (Math.abs(pos.x - maxX) < 0.42 + radius) {
          pos.x = pos.x >= maxX ? maxX + 0.42 + radius : maxX - 0.42 - radius;
        }
      }
    }
  }

  // =========================================================
  // LIVE FRAME UPDATE: SURF, BOAT RAMPS, ARTILLERY & AI COMBAT
  // =========================================================
  update(dt, elapsed, player, isLiveCombat) {
    if (!this.active) return;
    this.elapsed += dt;

    // 1. Animate English Channel waves & lapping surf foam
    if (this.waterMesh) {
      const wPos = this.waterMesh.geometry.attributes.position;
      for (let i = 0; i < wPos.count; i++) {
        const wx = wPos.getX(i);
        const wz = wPos.getZ(i);
        wPos.setY(i, Math.sin(elapsed * 1.9 + wz * 0.22 + wx * 0.08) * 0.14);
      }
      wPos.needsUpdate = true;
    }
    if (this.surfFoamMesh) {
      this.surfFoamMesh.position.z = 35.6 + Math.sin(elapsed * 1.55) * 0.9;
      this.surfFoamMesh.material.opacity = 0.42 + Math.sin(elapsed * 1.55) * 0.16;
    }

    // 2. Animate rising dark smoke columns above beach wrecks + fluttering command banner
    for (const sc of this.smokeColumns) {
      for (const p of sc.puffs) {
        const cyc = (elapsed * 0.35 + p.phase) % 6.0;
        p.mesh.position.y = cyc * 1.45;
        p.mesh.position.x = Math.sin(elapsed * 0.9 + p.phase) * 0.5 + cyc * 0.22;
        p.mesh.scale.setScalar(0.75 + cyc * 0.24);
      }
    }
    if (this.flagBanner) {
      const fp = this.flagBanner.geometry.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const fx = fp.getX(i) + 0.875;
        fp.setZ(i, Math.sin(elapsed * 5.8 + fx * 3.2) * 0.12 * fx);
      }
      fp.needsUpdate = true;
    }

    // 3. Drop Higgins LCVP Steel Bow Ramps on landing start!
    if (this.rampState === 'closed' && isLiveCombat) {
      this.rampTimer -= dt;
      if (this.rampTimer <= 0) {
        this.rampState = 'dropping';
        this.sound.playRampDrop();
        if (this.callbacks.onCallout) {
          this.callbacks.onCallout('RAMP DOWN! GO! GO! GO! Sprint for the Czech Hedgehogs and the Seawall!');
        }
      }
    } else if (this.rampState === 'dropping') {
      this.rampProgress = Math.min(1, this.rampProgress + dt * 2.1);
      for (const b of this.boats) {
        b.rampPivot.rotation.x = this.rampProgress * (-Math.PI * 0.48);
      }
      if (this.rampProgress >= 1) {
        this.rampState = 'open';
        // Spawn white surf splash puffs at each boat bow!
        for (const b of this.boats) {
          this.effects.spawnSmokePuff(new THREE.Vector3(b.cx, 0.35, b.cz - 4.8), 1.4, 0xdbe6ec, 1.1);
        }
      }
    }

    // Track seawall objective progress
    if (this.role === 'attacker' && !this.seawallReached && player.position.z < 3.2) {
      this.seawallReached = true;
      if (this.breachedCount === 0 && this.callbacks.onCallout) {
        this.callbacks.onCallout(
          'At the Seawall! Walk to a yellow wire breach and press [E] to blow a Bangalore Torpedo!'
        );
      }
    }

    // 4. Periodic distant naval bombardment flashes & beach shell splashes
    this.nextArtilleryTime -= dt;
    if (this.nextArtilleryTime <= 0) {
      this.nextArtilleryTime = 5.5 + Math.random() * 7.5;
      const ax = (Math.random() - 0.5) * 54;
      const az = -12 + Math.random() * 34;
      this.barrageLight.position.set(ax, 14, az);
      this.barrageFlash = 34 + Math.random() * 22;
      if (this.callbacks.onDistantArtillery) this.callbacks.onDistantArtillery();
    }
    if (this.barrageFlash > 0.05) {
      this.barrageFlash *= Math.pow(0.05, dt);
      this.barrageLight.intensity = this.barrageFlash;
    } else {
      this.barrageLight.intensity = 0;
    }

    if (!isLiveCombat) return;

    // 5. Defender mode: Continuous 50-soldier Allied invasion pouring off Higgins crafts (recycles defeated pool slots for silky FPS!)
    if (this.role === 'defender' && this.defenderSpawned < this.totalEnemies) {
      this.defenderWaveTimer -= dt;
      const liveNow = this.getLiveEnemies().length;
      if (this.defenderWaveTimer <= 0 && liveNow < 12) {
        let slot = null;
        if (this.enemies.length >= 12) {
          slot = this.enemies.find((e) => {
            if (e.alive) return false;
            const br = this.brains.get(e.id);
            return br && br.deadTimer >= 2.6;
          });
        }
        if (this.enemies.length < 12 || slot) {
          this._spawnSingleBeachAttacker(slot);
          this.defenderWaveTimer = liveNow < 7 ? 0.75 : 1.35 + Math.random() * 0.55;
        }
      }
    }

    // 6. Update ALL Allied & Enemy D-Day AI Soldiers + Live Bunker-Buster Rockets!
    this._updateAllies(dt, player);
    this._updateEnemies(dt, player);
    this._updateRockets(dt, player);

    // 7. Check Victory (All hostiles eliminated!)
    const remEnemies =
      this.getLiveEnemies().length +
      (this.role === 'defender' ? Math.max(0, this.totalEnemies - this.defenderSpawned) : 0);
    if (!this.victoryTriggered && remEnemies === 0) {
      this.victoryTriggered = true;
      if (this.role === 'attacker') {
        this.flagMat.color.setHex(0x527a46);
        this.flagBanner.position.y = 6.2 + 4.55;
      }
      if (this.callbacks.onVictory) this.callbacks.onVictory();
    }
  }

  // Hard physical barrier enforcement for AI soldiers (cannot walk through concrete seawall, intact wire, or intact bunker walls!)
  _clampAiObstacles(pos, prevZ, radius = 0.46) {
    pos.x = THREE.MathUtils.clamp(pos.x, -35.5, 35.5);
    pos.z = THREE.MathUtils.clamp(pos.z, -38.5, 44.0);

    const wallBand = 0.82 + radius;
    const crossedWall =
      (prevZ >= 0 && pos.z < wallBand) ||
      (prevZ <= 0 && pos.z > -wallBand) ||
      Math.abs(pos.z) < wallBand;
    if (crossedWall) {
      let inOpenGap = false;
      for (const wb of this.wireBarriers) {
        if (wb.breached && Math.abs(pos.x - wb.x) < 1.75 - radius) {
          inOpenGap = true;
          break;
        }
      }
      if (!inOpenGap) {
        pos.z = prevZ >= 0 ? Math.max(pos.z, wallBand) : Math.min(pos.z, -wallBand);
      }
    }

    // Prevent AI attackers from walking straight through intact concrete bunker walls!
    for (const bs of this.bunkerStructs) {
      const b = bs.bunker;
      const minX = b.cx - b.halfW;
      const maxX = b.cx + b.halfW;
      const minZ = b.cz - b.halfD;
      const maxZ = b.cz + b.halfD;
      if (pos.x < minX - radius - 0.1 || pos.x > maxX + radius + 0.1) continue;
      if (pos.z < minZ - radius - 0.1 || pos.z > maxZ + radius + 0.1) continue;

      if (!bs.breached && Math.abs(pos.z - maxZ) < 0.55 + radius) {
        pos.z = prevZ >= maxZ ? maxZ + 0.55 + radius : maxZ - 0.55 - radius;
      }
      if (pos.z > minZ && pos.z < maxZ) {
        if (Math.abs(pos.x - minX) < 0.45 + radius) {
          pos.x = pos.x <= minX ? minX - 0.45 - radius : minX + 0.45 + radius;
        }
        if (Math.abs(pos.x - maxX) < 0.45 + radius) {
          pos.x = pos.x >= maxX ? maxX + 0.45 + radius : maxX - 0.45 - radius;
        }
      }
    }
  }

  // Navigate beach AI smoothly around the concrete seawall so they ONLY cross through blown-open barbed wire gaps!
  _moveAiToward(soldier, goalX, goalZ, speed, dt) {
    let navX = goalX;
    let navZ = goalZ;

    // If soldier is on the beach side (+Z) trying to advance past the concrete seawall (Z = 0)
    if (soldier.position.z > 0.65 && goalZ < 0.65) {
      const breachedGaps = this.wireBarriers.filter((wb) => wb.breached);
      if (breachedGaps.length === 0) {
        // No barbed wire has been blown up yet -> hold cover on the beach side of the concrete seawall!
        navZ = Math.max(goalZ, 1.85);
      } else {
        // Pick the closest blown-open barbed wire gap and funnel strictly through its opening!
        let bestGap = breachedGaps[0];
        let bestD = Math.abs(soldier.position.x - bestGap.x);
        for (const wb of breachedGaps) {
          const d = Math.abs(soldier.position.x - wb.x);
          if (d < bestD) {
            bestD = d;
            bestGap = wb;
          }
        }
        if (Math.abs(soldier.position.x - bestGap.x) > 1.05) {
          // Slide along the beach side of the wall until squarely lined up with the blown-open gap
          navX = bestGap.x;
          navZ = Math.max(1.75, Math.min(soldier.position.z, 3.2));
        } else {
          // Aligned with the blown-open wire gap — surge straight through it onto the bluffs!
          navX = bestGap.x;
          navZ = -2.4;
        }
      }
    }

    const dx = navX - soldier.position.x;
    const dz = navZ - soldier.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.45) return false;

    const prevX = soldier.position.x;
    const prevZ = soldier.position.z;
    const step = Math.min(dist, speed * dt);
    soldier.position.x += (dx / dist) * step;
    soldier.position.z += (dz / dist) * step;
    this._clampAiObstacles(soldier.position, prevZ, 0.46);
    soldier.customFloorY = this.getPlayerFloorY(soldier.position.x, soldier.position.z);
    soldier.facingYaw = lerpAngle(soldier.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
    return Math.hypot(soldier.position.x - prevX, soldier.position.z - prevZ) > 0.002;
  }

  _updateAllies(dt, player) {
    const liveEnemies = this.getLiveEnemies();

    for (const s of this.allies) {
      if (!s.alive) {
        s.updatePose(dt, 0, false);
        continue;
      }
      const b = this.brains.get(s.id);
      if (!b) continue;

      if (b.role === 'ally_bunker') {
        // 6 German Atlantic Wall garrison teammates holding WN-62 West, East flank, & bluff rifle pits!
        let tgt = null;
        if (liveEnemies.length > 0) {
          let bestDist = Infinity;
          for (const e of liveEnemies) {
            const d = e.position.distanceTo(s.position);
            if (d < bestDist) {
              bestDist = d;
              tgt = e;
            }
          }
          if (tgt) {
            s.facingYaw = lerpAngle(
              s.facingYaw,
              Math.atan2(-(tgt.position.x - s.position.x), -(tgt.position.z - s.position.z)),
              Math.min(1, dt * 8)
            );
          }
        }

        if (b.isMg) {
          s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, b.burstLeft > 0 ? 0.08 : 0.35, Math.min(1, dt * 8));
          b.fireTimer -= dt;
          if (b.fireTimer <= 0 && tgt) {
            if (b.burstLeft > 0) {
              this._fireSoldierShot(s, tgt.getChestWorldPos(), null, liveEnemies, true);
              b.burstLeft -= 1;
              b.fireTimer = 0.12;
            } else {
              b.burstLeft = 3 + Math.floor(Math.random() * 4);
              b.fireTimer = 1.4 + Math.random() * 1.4;
            }
          }
        } else {
          b.peekTimer -= dt;
          if (b.peekTimer <= 0) {
            b.peeking = !b.peeking;
            b.peekTimer = b.peeking ? 2.1 + Math.random() * 1.6 : 1.2 + Math.random() * 1.2;
          }
          s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, b.peeking ? 0.14 : 0.78, Math.min(1, dt * 7));
          if (b.peeking) {
            b.fireTimer -= dt;
            if (b.fireTimer <= 0 && tgt) {
              this._fireSoldierShot(s, tgt.getChestWorldPos(), null, liveEnemies, false);
              b.fireTimer = 1.15 + Math.random() * 1.1;
            }
          }
        }
        s.updatePose(dt, 0, false);
        continue;
      }

      // Allied Landing Squad advancing ashore once ramp opens!
      if (this.rampState !== 'open') {
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.65, Math.min(1, dt * 6));
        s.updatePose(dt, 0, false);
        continue;
      }

      // Advance stage targets dynamically alongside player & seawall breaches (strictly through blown-open wire gaps!)
      const desiredZ =
        this.breachedCount > 0
          ? Math.max(-24, Math.min(player.position.z + 2.5, -10))
          : Math.max(2.1, Math.min(player.position.z + 1.5, 18));

      const distToGoal = Math.hypot(b.laneX - s.position.x, desiredZ - s.position.z);
      let moving = false;

      if (distToGoal > 1.8) {
        moving = this._moveAiToward(s, b.laneX, desiredZ, 3.6, dt);
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, moving ? 0.22 : 0.68, Math.min(1, dt * 8));
      } else {
        s.customFloorY = this.getPlayerFloorY(s.position.x, s.position.z);
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.68, Math.min(1, dt * 7));
        if (liveEnemies.length > 0) {
          const tgt = liveEnemies[0];
          s.facingYaw = lerpAngle(
            s.facingYaw,
            Math.atan2(-(tgt.position.x - s.position.x), -(tgt.position.z - s.position.z)),
            Math.min(1, dt * 8)
          );
        }
      }

      b.fireTimer -= dt;
      if (b.fireTimer <= 0 && liveEnemies.length > 0) {
        if (b.hasBazooka) {
          // Allied Bazooka specialist fires real M6A1 HEAT rockets up at Bunkers WN-62!
          const intactBunkers = this.bunkerStructs.filter((bs) => !bs.breached);
          const tgtPos =
            intactBunkers.length > 0
              ? intactBunkers[Math.floor(Math.random() * intactBunkers.length)].targetWorld
              : liveEnemies[Math.floor(Math.random() * liveEnemies.length)].getChestWorldPos();
          this._launchBunkerBusterRocket(s, tgtPos, null, player, true);
          b.fireTimer = 6.5 + Math.random() * 2.5;
        } else {
          const tgt = liveEnemies[Math.floor(Math.random() * liveEnemies.length)];
          this._fireSoldierShot(s, tgt.getChestWorldPos(), null, liveEnemies, false);
          b.fireTimer = 1.45 + Math.random() * 1.4;
        }
      }

      s.updatePose(dt, moving ? 3.6 : 0, moving);
    }
  }

  _updateEnemies(dt, player) {
    const liveAllies = this.allies.filter((a) => a.alive);

    for (const s of this.enemies) {
      const b = this.brains.get(s.id);
      if (!s.alive) {
        if (b) b.deadTimer = (b.deadTimer || 0) + dt;
        s.updatePose(dt, 0, false);
        continue;
      }
      if (!b) continue;

      // Defender-mode American BUNKER BUSTER Rocket Engineers!
      if (b.role === 'bunker_buster') {
        // Pick an intact bunker to target (prefer whichever intact bunker the player is closest to!)
        let targetBs = this.bunkerStructs.find((bs) => bs.id === b.targetBunkerId && !bs.breached);
        if (!targetBs) {
          const intact = this.bunkerStructs.filter((bs) => !bs.breached);
          if (intact.length > 0) {
            intact.sort((a, c) => a.targetWorld.distanceTo(player.position) - c.targetWorld.distanceTo(player.position));
            targetBs = intact[0];
          }
        }
        const aimPos = targetBs ? targetBs.targetWorld : player.getTargetPoints().chest;

        // If planting a demolition charge on an intact barbed wire gap to open the seawall for the invasion:
        if (b.wireBreachTimer > 0 && b.wireTarget) {
          if (b.wireTarget.breached) {
            b.wireBreachTimer = 0;
            b.wireTarget = null;
          } else {
            b.wireBreachTimer -= dt;
            s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.62, Math.min(1, dt * 9));
            s.setGlintIntensity(0.92);
            if (b.wireBreachTimer <= 0) {
              s.setGlintIntensity(0);
              this.breachWire(b.wireTarget, false);
              if (this.callbacks.onCallout) {
                this.callbacks.onCallout(
                  'SEAWALL BARBED WIRE BLOWN OPEN! American troops pouring through the breach up the bluffs!'
                );
              }
              b.wireTarget = null;
            }
            s.updatePose(dt, 0, false);
            continue;
          }
        }

        // If telegraphing a Bunker-Buster rocket shot, kneel & glow bright orange before launch!
        if (b.aimingTimer > 0) {
          b.aimingTimer -= dt;
          const dxA = aimPos.x - s.position.x;
          const dzA = aimPos.z - s.position.z;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dxA, -dzA), Math.min(1, dt * 10));
          s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.55, Math.min(1, dt * 9));
          s.setGlintIntensity(0.92);
          if (b.aimingTimer <= 0) {
            s.setGlintIntensity(0);
            this._launchBunkerBusterRocket(s, aimPos, targetBs, player);
            b.fireTimer = 5.4 + Math.random() * 2.2;
            b.stopZ = Math.max(-16.0, s.position.z - 6.5);
          }
          s.updatePose(dt, 0, false);
          continue;
        }

        s.setGlintIntensity(0);

        // If still on beach side and NO barbed wire gap has been blown open yet, head to the nearest barbed wire gap to blow it!
        let navGoalX = b.laneX;
        let navGoalZ = b.stopZ;
        let nearIntactWire = null;
        if (s.position.z > 0.65 && this.breachedCount === 0) {
          const intactWires = this.wireBarriers.filter((wb) => !wb.breached);
          if (intactWires.length > 0) {
            intactWires.sort((a, c) => Math.abs(s.position.x - a.x) - Math.abs(s.position.x - c.x));
            nearIntactWire = intactWires[0];
            navGoalX = nearIntactWire.x;
            navGoalZ = 2.2;
          }
        }

        const dist = Math.hypot(navGoalX - s.position.x, navGoalZ - s.position.z);
        let moving = false;
        if (dist > 1.4) {
          moving = this._moveAiToward(s, navGoalX, navGoalZ, b.speed, dt);
          s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, moving ? 0.14 : 0.45, Math.min(1, dt * 8));
        } else if (nearIntactWire && !nearIntactWire.breached && Math.abs(s.position.z - 2.2) < 1.8) {
          // Reached intact seawall barbed wire -> start planting explosive charge to blow it open!
          b.wireTarget = nearIntactWire;
          b.wireBreachTimer = 1.6;
          if (this.callbacks.onCallout) {
            this.callbacks.onCallout(
              'ACHTUNG! U.S. Bunker Buster planting explosive on the seawall barbed wire — stop him!'
            );
          }
        } else {
          const dxF = aimPos.x - s.position.x;
          const dzF = aimPos.z - s.position.z;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dxF, -dzF), Math.min(1, dt * 8));
          s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.35, Math.min(1, dt * 7));
        }

        b.fireTimer -= dt;
        if (b.fireTimer <= 0 && s.position.z < 24.5 && player.alive) {
          b.aimingTimer = 1.15; // Clear 1.15s visual telegraph so MG-42 gunners can snipe him!
          if (this.callbacks.onCallout && Math.random() < 0.55) {
            this.callbacks.onCallout(
              `INCOMING! U.S. Bunker Buster aiming rocket at ${targetBs ? targetBs.name : 'your position'}!`
            );
          }
        }
        s.updatePose(dt, moving ? b.speed : 0, moving);
        continue;
      }

      // Defender-mode Allied Beach Rushers charging up from Higgins crafts (MUST wait for & funnel through blown-open barbed wire gaps!)
      if (b.role === 'beach_rusher') {
        const targetZ = -25.2;
        const distToGoal = Math.hypot(b.laneX - s.position.x, targetZ - s.position.z);
        let moving = false;
        if (distToGoal > 2.2) {
          moving = this._moveAiToward(s, b.laneX, targetZ, b.speed, dt);
          if (!moving && s.position.z > 0.6 && this.breachedCount === 0) {
            // Pinned behind concrete seawall waiting for a Bunker Buster to blow the barbed wire!
            const dxP = player.position.x - s.position.x;
            const dzP = player.position.z - s.position.z;
            s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dxP, -dzP), Math.min(1, dt * 8));
            s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.68, Math.min(1, dt * 7));
          } else {
            s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, moving ? 0.15 : 0.55, Math.min(1, dt * 8));
          }
        } else {
          const dxP = player.position.x - s.position.x;
          const dzP = player.position.z - s.position.z;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dxP, -dzP), Math.min(1, dt * 8));
          s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.45, Math.min(1, dt * 7));
        }
        b.fireTimer -= dt;
        if (b.fireTimer <= 0 && (player.alive || liveAllies.length > 0)) {
          // Engage either the nearest German bluff defender or the player in WN-62!
          let shotTarget = player.alive ? player.getTargetPoints().chest : null;
          if (liveAllies.length > 0 && (!shotTarget || Math.random() < 0.55)) {
            let nearAlly = liveAllies[0];
            let bestD = nearAlly.position.distanceTo(s.position);
            for (const a of liveAllies) {
              const d = a.position.distanceTo(s.position);
              if (d < bestD) {
                bestD = d;
                nearAlly = a;
              }
            }
            shotTarget = nearAlly.getChestWorldPos();
          }
          if (shotTarget) {
            this._fireSoldierShot(s, shotTarget, player, liveAllies, false);
          }
          b.fireTimer = 1.85 + Math.random() * 1.4;
        }
        s.updatePose(dt, moving ? b.speed : 0, moving);
        continue;
      }

      // Attacker-mode German Bunker MG-42 Gunners & Bluff Garrison!
      if (this.rampState === 'closed') {
        s.updatePose(dt, 0, false);
        continue;
      }

      // Pick target: player (if in range & visible) or one of the Allied squadmates
      const targets = [];
      if (player.alive) targets.push({ isPlayer: true, pos: player.getTargetPoints().chest, dist: s.position.distanceTo(player.position) });
      for (const a of liveAllies) {
        targets.push({ isPlayer: false, soldier: a, pos: a.getChestWorldPos(), dist: s.position.distanceTo(a.position) });
      }
      if (targets.length === 0) {
        s.updatePose(dt, 0, false);
        continue;
      }
      targets.sort((a, c) => a.dist - c.dist);
      const chosen = Math.random() < 0.65 ? targets[0] : targets[Math.floor(Math.random() * targets.length)];

      // Face target
      const dx = chosen.pos.x - s.position.x;
      const dz = chosen.pos.z - s.position.z;
      s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 8));

      if (b.role === 'bunker_mg') {
        // Bunker MG-42 fires dramatic ripping 5-round bursts down onto Omaha Beach!
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, b.burstLeft > 0 ? 0.05 : 0.45, Math.min(1, dt * 9));
        b.fireTimer -= dt;
        if (b.fireTimer <= 0) {
          if (b.burstLeft > 0) {
            this._fireSoldierShot(s, chosen.pos, player, liveAllies, true);
            b.burstLeft -= 1;
            b.fireTimer = 0.11; // Fast iconic MG-42 cadence!
          } else {
            b.burstLeft = 4 + Math.floor(Math.random() * 4);
            b.fireTimer = 1.6 + Math.random() * 1.6;
          }
        }
      } else {
        // Bluff & interior German riflemen alternating cover crouch & aimed shots
        b.peekTimer -= dt;
        if (b.peekTimer <= 0) {
          b.peeking = !b.peeking;
          b.peekTimer = b.peeking ? 2.2 + Math.random() * 1.4 : 1.5 + Math.random() * 1.4;
        }
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, b.peeking ? 0.05 : 0.85, Math.min(1, dt * 8));
        if (b.peeking) {
          b.fireTimer -= dt;
          if (b.fireTimer <= 0 && chosen.dist < 58) {
            this._fireSoldierShot(s, chosen.pos, player, liveAllies, false);
            b.fireTimer = 1.35 + Math.random() * 1.2;
          }
        }
      }

      s.updatePose(dt, 0, false);
    }
  }

  // Fire a player-aimed WW2 M1A1 Bazooka rocket across Omaha Beach!
  launchPlayerRocket(origin, dir) {
    if (!this.active) return;
    const start = origin.clone();
    const aim = start.clone().addScaledVector(dir, 30);

    const rGroup = this._createRocketMesh();
    rGroup.position.copy(start);
    rGroup.lookAt(aim);
    this.root.add(rGroup);

    this.rockets.push({
      mesh: rGroup,
      pos: start,
      vel: dir.clone().normalize().multiplyScalar(34.0),
      shooter: 'player',
      isFriendlyRocket: true,
      targetBunker: null,
      life: 3.6,
      smokeTimer: 0,
    });
  }

  _createRocketMesh() {
    const rGroup = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.36, 8),
      new THREE.MeshStandardMaterial({ color: 0x454c38, roughness: 0.5, metalness: 0.4 })
    );
    body.rotation.x = Math.PI / 2;
    rGroup.add(body);

    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.14, 8),
      new THREE.MeshBasicMaterial({ color: 0xe64d24 })
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.24;
    rGroup.add(tip);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.32, 7),
      new THREE.MeshBasicMaterial({ color: 0xffb845 })
    );
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -0.3;
    rGroup.add(flame);
    return rGroup;
  }

  _launchBunkerBusterRocket(shooter, targetPos, targetBunkerStruct, player, isFriendlyRocket = false) {
    const start = shooter.getMuzzleWorldPos().clone().add(new THREE.Vector3(0, 0.14, 0));
    const aim = targetPos.clone();
    aim.x += (Math.random() - 0.5) * 1.4;
    aim.y += (Math.random() - 0.5) * 0.55;
    const dir = new THREE.Vector3().subVectors(aim, start).normalize();

    shooter.triggerRecoil();
    this.effects.spawnMuzzleFlash(start, 1.55);
    this.effects.spawnSmokePuff(start.clone().addScaledVector(dir, -0.45), 0.75, 0xd4d0c8, 0.9);
    const distToPlayer = player ? start.distanceTo(player.getEyePosition()) : 25;
    this.sound.playRocketLaunch(Math.max(0.28, 1 - distToPlayer / 75));

    const rGroup = this._createRocketMesh();
    rGroup.position.copy(start);
    rGroup.lookAt(aim);
    this.root.add(rGroup);

    this.rockets.push({
      mesh: rGroup,
      pos: start,
      vel: dir.multiplyScalar(isFriendlyRocket ? 28.0 : 25.0),
      shooter,
      isFriendlyRocket,
      targetBunker: targetBunkerStruct,
      life: 3.8,
      smokeTimer: 0,
    });
  }

  _updateRockets(dt, player) {
    const liveEnemies = this.getLiveEnemies();
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      const step = r.vel.clone().multiplyScalar(dt);
      const stepLen = step.length();
      const dir = step.clone().normalize();

      this.raycaster.set(r.pos, dir);
      this.raycaster.far = stepLen + 0.35;
      const hits = this.raycaster.intersectObjects(this.solidColliders, false);
      let impactPos = null;

      if (hits.length > 0) {
        impactPos = hits[0].point.clone();
      } else {
        r.pos.add(step);
        r.mesh.position.copy(r.pos);
        const groundY = getDdayHeight(r.pos.x, r.pos.z);
        if (r.pos.y <= groundY + 0.15) {
          impactPos = r.pos.clone();
        } else if (!r.isFriendlyRocket && player && player.alive && r.pos.distanceTo(player.getEyePosition()) < 1.15) {
          impactPos = r.pos.clone();
        } else if (r.isFriendlyRocket) {
          // Direct hit check on German defenders
          for (const e of liveEnemies) {
            if (r.pos.distanceTo(e.getChestWorldPos()) < 1.05) {
              impactPos = r.pos.clone();
              break;
            }
          }
        }
      }

      // Billowing rocket contrail smoke
      r.smokeTimer -= dt;
      if (r.smokeTimer <= 0 && !impactPos) {
        r.smokeTimer = 0.04;
        this.effects.spawnSmokePuff(r.pos.clone(), 0.42, 0xd9d6ce, 0.72);
      }

      if (impactPos || r.life <= 0) {
        const boomPos = impactPos || r.pos.clone();
        this.root.remove(r.mesh);
        this.rockets.splice(i, 1);
        this._detonateBunkerBuster(boomPos, r.shooter, player, Boolean(r.isFriendlyRocket));
      }
    }
  }

  _detonateBunkerBuster(pos, shooter, player, isFriendlyRocket = false) {
    this.effects.spawnExplosionVisual(pos);
    this.effects.spawnDestructionBurst(pos, 'metal');
    const distToPlayer = player ? pos.distanceTo(player.getEyePosition()) : 20;
    this.sound.playExplosion(Math.max(0.38, 1 - distToPlayer / 55));

    if (player && distToPlayer < 22) {
      player.addExplosionShake(Math.max(0.35, (1 - distToPlayer / 22) * 1.35));
      player.addSuppression(Math.max(0.25, (1 - distToPlayer / 18) * 0.9));
    }

    // Rockets also blast open Seawall Concertina Wire & chain-detonate beach mines!
    this.checkGrenadeBreach(pos, 5.2);
    if (isFriendlyRocket) {
      for (const m of this.landmines) {
        if (m.armed && m.triggeredTimer < 0 && m.pos.distanceTo(pos) <= 5.5) {
          m.triggeredTimer = 0.1;
          m.triggerOwner = shooter === 'player' ? 'player' : 'mine';
        }
      }
    }

    // Check if the warhead slammed into either Atlantic Wall Concrete Bunker!
    for (const bs of this.bunkerStructs) {
      if (bs.breached) continue;
      if (pos.distanceTo(bs.targetWorld) < 5.8) {
        bs.hp = Math.max(0, bs.hp - 34); // 3 direct hits blow the concrete bunker front open!
        if (shooter === 'player' && this.callbacks.onPlayerRocketHit) {
          this.callbacks.onPlayerRocketHit();
        }
        if (bs.hp <= 0) {
          bs.breached = true;
          bs.frontApron.visible = false;
          bs.frontBrow.visible = false;
          bs.mountBase.visible = false;
          bs.rubbleGroup.visible = true;
          this._unregisterSolid(bs.frontApron);
          this._unregisterSolid(bs.frontBrow);
          for (const pier of bs.frontPiers) {
            pier.visible = false;
            this._unregisterSolid(pier);
          }
          if (bs.nest) {
            bs.nest.destroyed = true;
            bs.nest.turretGroup.visible = false;
            bs.nest.handsGroup.visible = false;
            if (player && player.mountedMg === bs.nest) {
              player.dismountMg(false);
            }
          }
          if (this.callbacks.onCallout) {
            this.callbacks.onCallout(
              isFriendlyRocket
                ? `DIRECT BAZOOKA HIT! ${bs.name.toUpperCase()} SHATTERED — MG-42 DESTROYED!`
                : `${bs.name.toUpperCase()} SHATTERED BY BUNKER BUSTER! Front concrete & MG-42 destroyed!`
            );
          }
        } else if (this.callbacks.onCallout) {
          this.callbacks.onCallout(
            isFriendlyRocket
              ? `BAZOOKA HIT ON ${bs.name.toUpperCase()}! Concrete integrity down to ${Math.ceil(bs.hp)}%`
              : `${bs.name.toUpperCase()} ROCKED BY BUNKER BUSTER! Concrete integrity: ${Math.ceil(bs.hp)}%`
          );
        }
        break;
      }
    }

    // Friendly U.S. Bazooka splash obliterates German defenders in a 6.8m blast radius!
    if (isFriendlyRocket) {
      const blastR = 6.8;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = pos.distanceTo(e.getChestWorldPos());
        if (d < blastR) {
          const dmg = Math.round(165 * Math.pow(1 - d / blastR, 0.72));
          if (dmg > 8) {
            const res = e.takeDamage(dmg, 'body', this.effects);
            if (shooter === 'player' && this.callbacks.onPlayerRocketHit) {
              this.callbacks.onPlayerRocketHit();
            }
            if (res.killed) {
              if (shooter === 'player' && this.callbacks.onPlayerRocketKill) {
                this.callbacks.onPlayerRocketKill(e);
              } else if (shooter !== 'player' && this.callbacks.onAIKill) {
                this.callbacks.onAIKill(shooter, e, false, 'BAZOOKA');
              }
            }
          }
        }
      }
      // Small self-damage only if player shoots a Bazooka point-blank (<3.2m)
      if (shooter === 'player' && player && player.alive && distToPlayer < 3.2) {
        const selfDmg = Math.round(28 * (1 - distToPlayer / 3.2));
        if (selfDmg > 4) {
          const killed = player.takeDamage(selfDmg);
          this.sound.playPlayerHurt();
          if (killed && this.callbacks.onPlayerKilled) {
            this.callbacks.onPlayerKilled({ shortName: 'Own Bazooka', team: 'allies' }, 'BAZOOKA');
          }
        }
      }
      return;
    }

    // Hostile Bunker Buster concussive splash damage through the firing slit (crouching behind concrete reduces blast by 60%!)
    const blastRadius = 6.2;
    if (player && player.alive) {
      const pDist = pos.distanceTo(player.getEyePosition());
      if (pDist < blastRadius) {
        const falloff = 1 - pDist / blastRadius;
        const coverMult = player.crouchAmount > 0.5 || player.proneAmount > 0.5 ? 0.4 : 1.0;
        const dmg = Math.round(44 * Math.pow(falloff, 0.8) * coverMult);
        if (dmg > 4) {
          const killed = player.takeDamage(dmg);
          this.sound.playPlayerHurt();
          if (killed && this.callbacks.onPlayerKilled) {
            this.callbacks.onPlayerKilled(shooter, 'BUNKER BUSTER');
          }
        }
      }
    }

    // Splash damage to nearby AI defenders
    for (const a of this.allies) {
      if (!a.alive) continue;
      const d = pos.distanceTo(a.getChestWorldPos());
      if (d < blastRadius) {
        const dmg = Math.round(48 * (1 - d / blastRadius));
        if (dmg > 5) {
          const res = a.takeDamage(dmg, 'body', this.effects);
          if (res.killed && this.callbacks.onAIKill) {
            this.callbacks.onAIKill(shooter, a, false, 'BUNKER BUSTER');
          }
        }
      }
    }
  }

  _fireSoldierShot(shooter, targetPos, player, candidateSoldiers, isMg42) {
    const muzzle = shooter.getMuzzleWorldPos();
    shooter.triggerRecoil();
    this.effects.spawnMuzzleFlash(muzzle, isMg42 ? 1.15 : 0.85);

    const distToPlayer = player ? muzzle.distanceTo(player.getEyePosition()) : 20;
    const gain = Math.max(0.18, 1 - distToPlayer / 78);
    if (isMg42) this.sound.playMg42Shot(gain);
    else this.sound.playRifleShot(gain * 0.72);

    const spread = isMg42
      ? 0.052
      : shooter.isFriendly
        ? 0.048
        : (this.difficulty ? this.difficulty.enemySpread : 0.036) * 1.28;

    const dir = new THREE.Vector3().subVectors(targetPos, muzzle).normalize();
    dir.x += (Math.random() - 0.5) * 2 * spread;
    dir.y += (Math.random() - 0.5) * 1.5 * spread;
    dir.z += (Math.random() - 0.5) * 2 * spread;
    dir.normalize();

    this.raycaster.set(muzzle, dir);
    this.raycaster.far = 85;
    const worldHits = this.raycaster.intersectObjects(this.solidColliders, false);
    let maxDist = worldHits.length > 0 ? worldHits[0].distance : 85;
    const worldHit = worldHits.length > 0 ? worldHits[0] : null;

    // Check hits on opposing AI soldiers
    const hitboxes = [];
    for (const other of candidateSoldiers) {
      if (other.alive && other.team !== shooter.team) hitboxes.push(...other.hitboxes);
    }
    const sHits = this.raycaster.intersectObjects(hitboxes, false);
    let hitSoldier = null;
    for (const h of sHits) {
      if (h.object.userData.active && h.distance < maxDist) {
        hitSoldier = h;
        maxDist = h.distance;
        break;
      }
    }

    // Check hits on Player (when shooter is hostile!)
    let hitPlayer = false;
    if (!shooter.isFriendly && player && player.alive) {
      const eye = player.getEyePosition();
      const torso = eye.clone().add(new THREE.Vector3(0, -0.22, 0));
      const toP = new THREE.Vector3().subVectors(torso, muzzle);
      const proj = toP.dot(dir);
      if (proj > 0 && proj < maxDist) {
        const closest = muzzle.clone().addScaledVector(dir, proj);
        const lat = Math.hypot(closest.x - torso.x, closest.z - torso.z);
        const vert = Math.abs(closest.y - torso.y);
        if (lat < 1.6 && vert < 1.35) {
          this.sound.playBulletWhiz();
          player.addSuppression(isMg42 ? 0.34 : 0.28);
        }
        const hitV = THREE.MathUtils.lerp(0.4, 0.22, player.proneAmount || 0);
        if (lat < 0.34 && vert < hitV) {
          hitPlayer = true;
          maxDist = proj;
        }
      }
    }

    const endPt = muzzle.clone().addScaledVector(dir, maxDist);
    this.effects.spawnTracer(muzzle, endPt, !shooter.isFriendly);

    if (hitPlayer) {
      const baseDmg = isMg42 ? 12 + Math.random() * 6 : 16 + Math.random() * 9;
      const dmg = Math.round(baseDmg * (this.difficulty ? this.difficulty.enemyDamageScale : 1));
      const killed = player.takeDamage(dmg);
      this.sound.playPlayerHurt();
      if (killed && this.callbacks.onPlayerKilled) {
        this.callbacks.onPlayerKilled(shooter, isMg42 ? 'MG-42' : '');
      }
    } else if (hitSoldier) {
      const victim = hitSoldier.object.userData.soldier;
      const part = hitSoldier.object.userData.part;
      const dmg = isMg42 ? 18 : 28;
      const res = victim.takeDamage(dmg, part, this.effects);
      this.effects.spawnImpact(hitSoldier.point, dir.clone().negate(), 'blood');
      if (res.killed && this.callbacks.onAIKill) {
        this.callbacks.onAIKill(shooter, victim, part === 'head', isMg42 ? 'MG-42' : '');
      }
    } else if (worldHit) {
      const surf = worldHit.object.userData.surface || 'dirt';
      this.effects.spawnImpact(worldHit.point, worldHit.face?.normal, surf);
    }
  }
}
