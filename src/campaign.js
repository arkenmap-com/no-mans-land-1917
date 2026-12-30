import * as THREE from 'three';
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

// =========================================================================
// CAMPAIGN LANDMARKS & OPEN-WORLD TERRAIN HEIGHT ("THE QUIET SECTOR, 1917")
// =========================================================================
export const CAMPAIGN_LANDMARKS = [
  { id: 'camp', name: 'BASE CAMP & LISTENING TRENCH', x: 0, z: 24, radius: 10 },
  { id: 'chapel', name: 'RUINED STONE CHAPEL', x: -22, z: 6, radius: 10 },
  { id: 'flats', name: 'SUNKEN MINEFIELD FLATS', x: 0, z: 0, radius: 12 },
  { id: 'wagon', name: 'SHATTERED ARTILLERY CONVOY', x: 22, z: 5, radius: 10 },
  { id: 'pillbox', name: 'CONCRETE OFFICER PILLBOX', x: -15, z: -22, radius: 9.5 },
  { id: 'windmill', name: 'BROKEN WINDMILL HILL', x: 18, z: -20, radius: 11 },
  { id: 'orchard', name: 'NORTH ORCHARD OUTPOST', x: 0, z: -28, radius: 10 },
];

export function getCampaignHeight(x, z) {
  // Gentle rolling countryside base
  let y =
    Math.sin(x * 0.085) * Math.cos(z * 0.08) * 0.48 +
    Math.sin(x * 0.19 + z * 0.14) * 0.16;

  // Windmill Hill (scenic lookout to the NE!)
  const dWind = Math.hypot(x - 18, z + 20);
  if (dWind < 16) {
    const t = dWind / 16;
    const hill = Math.cos(t * Math.PI * 0.5);
    y += 2.25 * hill * hill;
  }

  // North Orchard gentle ridge
  const dOrch = Math.hypot(x, z + 29);
  if (dOrch < 13) {
    const t = dOrch / 13;
    y += 0.9 * Math.cos(t * Math.PI * 0.5);
  }

  // Shell craters across Sunken Minefield Flats
  const craters = [
    { x: -3.5, z: -1.5, r: 3.4, d: 0.68 },
    { x: 5.5, z: 3.5, r: 3.1, d: 0.62 },
    { x: 1.5, z: -7.5, r: 3.6, d: 0.72 },
    { x: -9.5, z: -7.0, r: 2.8, d: 0.54 },
    { x: 11.0, z: -5.5, r: 2.9, d: 0.52 },
    { x: -1.8, z: 9.2, r: 2.5, d: 0.44 },
  ];
  for (const c of craters) {
    const dist = Math.hypot(x - c.x, z - c.z);
    if (dist < c.r * 1.3) {
      const t = dist / c.r;
      if (t < 1.0) {
        y -= c.d * Math.cos(t * Math.PI * 0.5);
      } else {
        const rim = 1 - (t - 1) / 0.3;
        y += c.d * 0.2 * rim * rim;
      }
    }
  }

  // Smoothly flatten building pads so landmarks & props rest solidly on the ground!
  const pads = [
    { x: 0, z: 24, r: 7.5, targetY: 0.0 },       // Base Camp & Tent
    { x: -22, z: 6, r: 6.5, targetY: 0.45 },     // Ruined Stone Chapel
    { x: 22, z: 5, r: 6.2, targetY: 0.18 },      // Shattered Wagon
    { x: -15, z: -22, r: 5.8, targetY: 0.32 },   // Concrete Pillbox
    { x: 18, z: -20, r: 5.6, targetY: 2.15 },    // Windmill Hilltop
  ];
  for (const pad of pads) {
    const dist = Math.hypot(x - pad.x, z - pad.z);
    if (dist < pad.r * 1.55) {
      const blend =
        dist <= pad.r * 0.7
          ? 1.0
          : Math.cos(((dist - pad.r * 0.7) / (pad.r * 0.85)) * Math.PI * 0.5);
      const b2 = Math.max(0, blend) * Math.max(0, blend);
      y = y * (1 - b2) + pad.targetY * b2;
    }
  }

  return y;
}

const TRINKET_SPECS = [
  // 4 RARE WATCHES
  {
    id: 'watch_omega',
    category: 'watch',
    catLabel: 'RARE WATCH',
    name: '1916 Omega Trench Watch',
    value: 240,
    landmark: 'Base Camp & Listening Trench',
    hint: 'Left on an old crate right near the Base Camp listening trench.',
    note: 'Radium-painted dial with brass shrapnel guard — still ticking softly.',
    x: 4.8,
    z: 22.8,
    yOff: 0.52,
  },
  {
    id: 'watch_silver',
    category: 'watch',
    catLabel: 'RARE WATCH',
    name: "Silver Officer's Pocket Watch",
    value: 320,
    landmark: 'Ruined Stone Chapel',
    hint: 'Resting on a fallen limestone block inside the Ruined Chapel.',
    note: 'Sterling silver hunter case engraved "Flanders, Autumn 1916".',
    x: -22.2,
    z: 6.4,
    yOff: 0.62,
  },
  {
    id: 'watch_zenith',
    category: 'watch',
    catLabel: 'RARE WATCH',
    name: 'Engraved Zenith Wristlet',
    value: 280,
    landmark: 'Shattered Artillery Convoy',
    hint: 'Spotted glinting beside the overturned artillery wagon east of camp.',
    note: 'Swiss lever movement on a weathered saddle-leather strap.',
    x: 23.0,
    z: 3.9,
    yOff: 0.14,
  },
  {
    id: 'watch_chrono',
    category: 'watch',
    catLabel: 'RARE WATCH',
    name: 'Swiss Brass Chronometer',
    value: 450,
    landmark: 'Concrete Officer Pillbox',
    hint: "Tucked on the officer's wooden desk inside the Concrete Pillbox.",
    note: 'Artillery barrage-timing chronometer with twin brass crowns.',
    x: -15.0,
    z: -22.6,
    yOff: 0.92,
  },

  // 4 FINE CIGARS
  {
    id: 'cigar_havana',
    category: 'cigar',
    catLabel: 'FINE CIGARS',
    name: 'Havana Corona Tin',
    value: 160,
    landmark: 'North Orchard Outpost',
    hint: 'Sitting on a splintered apple stump up by the North Orchard.',
    note: 'Airtight brass-hinged tin of hand-rolled Cuban coronas.',
    x: 2.2,
    z: -27.2,
    yOff: 0.42,
  },
  {
    id: 'cigar_kaiser',
    category: 'cigar',
    catLabel: 'FINE CIGARS',
    name: "Kaiser's Cedar Cigar Box",
    value: 220,
    landmark: 'Sunken Minefield Flats',
    hint: 'Left on an old duckboard crate in the middle of the Minefield Flats.',
    note: 'Cedarwood humidor box with gilded imperial paper seals intact.',
    x: -5.4,
    z: 1.2,
    yOff: 0.52,
  },
  {
    id: 'cigar_belgian',
    category: 'cigar',
    catLabel: 'FINE CIGARS',
    name: 'Belgian Officer Cheroots',
    value: 190,
    landmark: 'Broken Windmill Hill',
    hint: 'Resting on the weathered steps of the Broken Windmill on the northeast hill.',
    note: 'Dark aromatic Flanders leaf wrapped in crimson foil bands.',
    x: 16.8,
    z: -17.6,
    yOff: 0.24,
  },
  {
    id: 'cigar_dutch',
    category: 'cigar',
    catLabel: 'FINE CIGARS',
    name: 'Dutch Gold-Band Panatellas',
    value: 175,
    landmark: 'Ruined Stone Chapel',
    hint: 'Tucked beside a mossy stone wall just outside the Ruined Chapel.',
    note: 'Dry and fragrant — worth a month of trench rations.',
    x: -18.8,
    z: 9.2,
    yOff: 0.14,
  },

  // 4 EURO GOLD STASHES
  {
    id: 'gold_napoleon',
    category: 'gold',
    catLabel: 'EURO GOLD',
    name: 'French 20-Franc Gold Napoleons',
    value: 500,
    landmark: 'Ruined Stone Chapel',
    hint: 'Hidden in a shadowed stone alcove at the back of the Ruined Chapel.',
    note: 'Heavy 21.6-karat rooster gold coins in a faded canvas roll.',
    x: -24.1,
    z: 4.5,
    yOff: 0.16,
  },
  {
    id: 'gold_marks',
    category: 'gold',
    catLabel: 'EURO GOLD',
    name: 'Imperial 20-Mark Gold Coins',
    value: 520,
    landmark: 'Concrete Officer Pillbox',
    hint: 'Stashed on a wooden crate inside the Concrete Pillbox.',
    note: 'Prussian Reichsgold paymaster stack — bright as the day it was minted.',
    x: -16.4,
    z: -21.2,
    yOff: 0.52,
  },
  {
    id: 'gold_sovereigns',
    category: 'gold',
    catLabel: 'EURO GOLD',
    name: 'British Gold Sovereigns',
    value: 480,
    landmark: 'Shattered Artillery Convoy',
    hint: 'Spilled beside the cracked supply crates at the Shattered Wagon.',
    note: 'St. George gold sovereigns tumbled from a split dispatch box.',
    x: 20.4,
    z: 6.4,
    yOff: 0.52,
  },
  {
    id: 'gold_ducats',
    category: 'gold',
    catLabel: 'EURO GOLD',
    name: 'Austro-Hungarian Gold Ducats',
    value: 560,
    landmark: 'Broken Windmill Hill',
    hint: 'Glinting atop a stone parapet up on Broken Windmill Hill.',
    note: 'Razor-thin 98.6% pure European trade gold tucked in oiled leather.',
    x: 19.6,
    z: -21.2,
    yOff: 0.65,
  },
];

const MINE_COORDS = [
  { id: 'cmine_0', x: 2.6, z: 12.2, area: 'South Crater Path' },
  { id: 'cmine_1', x: -7.8, z: 8.6, area: 'Chapel Approach' },
  { id: 'cmine_2', x: 5.8, z: 2.2, area: 'Minefield Flats East' },
  { id: 'cmine_3', x: -2.6, z: -2.2, area: 'Sunken Crater Rim' },
  { id: 'cmine_4', x: 14.5, z: 5.2, area: 'Artillery Convoy Track' },
  { id: 'cmine_5', x: -15.8, z: -6.8, area: 'Western Mud Track' },
  { id: 'cmine_6', x: -13.2, z: -16.8, area: 'Pillbox Doorway Approach' },
  { id: 'cmine_7', x: 9.8, z: -11.5, area: 'Windmill Lower Slope' },
  { id: 'cmine_8', x: 15.8, z: -14.8, area: 'Windmill Stone Trail' },
  { id: 'cmine_9', x: -2.4, z: -21.8, area: 'North Orchard Approach' },
];

export class CampaignManager {
  constructor(scene, textures, sound, effects, callbacks = {}, assets = null) {
    this.scene = scene;
    this.textures = textures;
    this.sound = sound;
    this.effects = effects;
    this.callbacks = callbacks;
    this.assets = assets;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.scene.add(this.group);

    this.active = false;
    this.factionId = 'us';
    this.obstacles = []; // 2D AABB walls for clean walking collisions
    this.mines = [];
    this.trinkets = [];
    this.companions = [];
    this.lanterns = [];
    this.campfireLight = null;
    this.campfireFlames = [];
    this.motes = null;
    this.moteSpeeds = null;

    // Slow Mine Defusal State
    this.defuseTarget = null;
    this.defuseProgress = 0; // 0..1
    this.defuseTickTimer = 0;
    this.isHoldingDefuse = false;

    // Proximity Chat & Social State
    this.chatLog = []; // { id, sender, text, distLabel, clarity, isPlayer, time }
    this.chatSeq = 1;
    this.pendingReplies = []; // delayed natural companion replies
    this.hailCooldown = 0;
    this.calloutCooldown = 0;
    this.lastTrinketToast = null;

    // Campaign Stats
    this.minesDefused = 0;
    this.minesExploded = 0;
    this.collectedIds = new Set();
    this.totalGoldValue = 0;
    this.completedBannerShown = false;

    this.campTentPos = new THREE.Vector3(-4.2, getCampaignHeight(-4.2, 24.4), 24.4);
    this.spawnPos = new THREE.Vector3(0, getCampaignHeight(0, 21.5), 21.5);

    this._built = false;
  }

  _buildWorld() {
    if (this._built) return;
    this._built = true;

    const rand = mulberry32(191711);

    const mudMat = new THREE.MeshStandardMaterial({
      map: this.textures.mud,
      color: 0xa49982, // Warmer misty dawn Flanders earth (Big Walk daylight warmth!)
      roughness: 0.94,
      metalness: 0.03,
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x8f8a7c,
      roughness: 0.92,
      metalness: 0.04,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x737570,
      roughness: 0.88,
      metalness: 0.08,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures.wood,
      roughness: 0.86,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: this.textures.wood,
      color: 0x6f5d49,
      roughness: 0.9,
    });
    const sandbagMat = new THREE.MeshStandardMaterial({
      map: this.textures.sandbag,
      roughness: 0.92,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      map: this.textures.crate,
      roughness: 0.85,
    });
    const tentMat = new THREE.MeshStandardMaterial({
      color: 0x6c6e55,
      roughness: 0.92,
      side: THREE.DoubleSide,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x35393d,
      roughness: 0.56,
      metalness: 0.74,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4ad4b,
      roughness: 0.32,
      metalness: 0.88,
    });

    // Bind real photoscanned CC0 Poly Haven PBR texture sets across the entire Campaign Valley!
    if (this.assets) {
      this.assets.bindPBRMaterial(mudMat, 'mud', { repeatX: 26, repeatY: 26, normalScale: 1.15, roughness: 0.94, tint: 0xbcb19c });
      this.assets.bindPBRMaterial(stoneMat, 'stone', { repeatX: 2.6, repeatY: 1.8, normalScale: 1.25, roughness: 0.95, tint: 0xbdb9ad });
      this.assets.bindPBRMaterial(concreteMat, 'concrete', { repeatX: 2.2, repeatY: 1.6, normalScale: 1.15, roughness: 0.92, tint: 0xa4a89f });
      this.assets.bindPBRMaterial(woodMat, 'planks', { repeatX: 2, repeatY: 2, normalScale: 1.05, roughness: 0.88, tint: 0xb8a185 });
      this.assets.bindPBRMaterial(darkWoodMat, 'planks', { repeatX: 2, repeatY: 2, normalScale: 1.0, roughness: 0.92, tint: 0x7a6651 });
      this.assets.bindPBRMaterial(sandbagMat, 'sandbag', { repeatX: 2, repeatY: 1, normalScale: 1.1, roughness: 0.95, tint: 0xb8a685 });
    }

    const gltfLanterns = [];
    const gltfTrees = [];
    const gltfCrates = [];

    const addObstacle = (cx, cz, w, d) => {
      this.obstacles.push({
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
      });
    };

    const addLantern = (x, y, z, color = 0xffba66, intensity = 3.0) => {
      const bulb = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.09, 0.22, 8),
        new THREE.MeshStandardMaterial({
          color: 0xffd796,
          emissive: 0xff9e3d,
          emissiveIntensity: 1.9,
          roughness: 0.25,
        })
      );
      bulb.position.set(x, y, z);
      this.group.add(bulb);

      const light = new THREE.PointLight(color, intensity, 13, 1.4);
      light.position.set(x, y, z);
      this.group.add(light);
      this.lanterns.push({ light, baseIntensity: intensity, phase: rand() * 10 });
      gltfLanterns.push({ pos: new THREE.Vector3(x, y, z), placeholder: bulb });
    };

    // =========================================================
    // 1. EXPANSIVE ROLLING FLANDERS VALLEY TERRAIN (88m × 88m)
    // =========================================================
    const terrainGeo = new THREE.PlaneGeometry(88, 88, 110, 110);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      pos.setY(i, getCampaignHeight(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrainMesh = new THREE.Mesh(terrainGeo, mudMat);
    terrainMesh.receiveShadow = true;
    this.group.add(terrainMesh);

    // Subtle rain puddles in central craters
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x3b484a,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.8,
    });
    for (const p of [
      { x: -3.5, z: -1.5, r: 1.75 },
      { x: 5.5, z: 3.5, r: 1.45 },
      { x: 1.5, z: -7.5, r: 1.9 },
    ]) {
      const gy = getCampaignHeight(p.x, p.z);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r, 16), puddleMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(p.x, gy + 0.16, p.z);
      this.group.add(disc);
    }

    // Weathered duckboard walking planks radiating from Base Camp across the mudflats!
    const layDuckboards = (x0, z0, x1, z1, count) => {
      const ang = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        const px = THREE.MathUtils.lerp(x0, x1, t) + (rand() - 0.5) * 0.18;
        const pz = THREE.MathUtils.lerp(z0, z1, t) + (rand() - 0.5) * 0.18;
        const py = getCampaignHeight(px, pz);
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.055, 0.42), woodMat);
        slat.position.set(px, py + 0.03, pz);
        slat.rotation.y = ang + (rand() - 0.5) * 0.14;
        slat.receiveShadow = true;
        this.group.add(slat);
      }
    };
    layDuckboards(0, 20, -18, 8, 22);
    layDuckboards(0, 20, 18, 6, 22);
    layDuckboards(0, 19, 0, -24, 34);
    layDuckboards(-14, -15, 14, -17, 20);

    // =========================================================
    // 2. LANDMARK 1: BASE CAMP, CAMPFIRE, SIGNPOST & FIELD TENT
    // =========================================================
    {
      const baseY = getCampaignHeight(0, 24);
      // Warm Field Tent (Extraction & Haul Tally point!)
      const tentGroup = new THREE.Group();
      tentGroup.position.set(-4.2, baseY, 24.4);
      tentGroup.rotation.y = 0.25;
      const roofL = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.5), tentMat);
      roofL.position.set(-0.85, 1.55, 0);
      roofL.rotation.set(0, Math.PI / 2, 0.65);
      roofL.castShadow = true;
      tentGroup.add(roofL);
      const roofR = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.5), tentMat);
      roofR.position.set(0.85, 1.55, 0);
      roofR.rotation.set(0, -Math.PI / 2, -0.65);
      roofR.castShadow = true;
      tentGroup.add(roofR);
      for (const pz of [-1.75, 1.75]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 2.4, 7), darkWoodMat);
        pole.position.set(0, 1.2, pz);
        tentGroup.add(pole);
      }
      this.group.add(tentGroup);
      addLantern(-4.2, baseY + 1.85, 23.0, 0xffc872, 3.4);

      // Glowing Campfire Ring (heart of Base Camp!)
      const fireX = 1.4;
      const fireZ = 24.5;
      const fireY = getCampaignHeight(fireX, fireZ);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), stoneMat);
        rock.position.set(fireX + Math.cos(a) * 0.62, fireY + 0.08, fireZ + Math.sin(a) * 0.62);
        this.group.add(rock);
      }
      for (let l = 0; l < 3; l++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 6), darkWoodMat);
        log.position.set(fireX, fireY + 0.12, fireZ);
        log.rotation.set(0.28, (l * Math.PI) / 3, Math.PI / 2 - 0.25);
        this.group.add(log);
      }
      const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8b2c });
      const innerFlameMat = new THREE.MeshBasicMaterial({ color: 0xffe278 });
      for (let f = 0; f < 3; f++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.16 - f * 0.03, 0.48 - f * 0.08, 6),
          f === 2 ? innerFlameMat : flameMat
        );
        cone.position.set(fireX + (f - 1) * 0.08, fireY + 0.28, fireZ + (f === 1 ? 0.05 : -0.04));
        this.group.add(cone);
        this.campfireFlames.push(cone);
      }
      this.campfireLight = new THREE.PointLight(0xff8e36, 4.2, 16, 1.4);
      this.campfireLight.position.set(fireX, fireY + 0.65, fireZ);
      this.group.add(this.campfireLight);

      // Wooden Direction Signpost pointing to landmarks (classic Big Walk navigation!)
      const spX = 2.8;
      const spZ = 18.8;
      const spY = getCampaignHeight(spX, spZ);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 2.35, 7), darkWoodMat);
      post.position.set(spX, spY + 1.15, spZ);
      post.castShadow = true;
      this.group.add(post);
      const makeSignBlade = (yOff, yaw) => {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.22, 0.06), woodMat);
        blade.position.set(spX + Math.sin(yaw) * 0.25, spY + yOff, spZ + Math.cos(yaw) * 0.25);
        blade.rotation.y = yaw;
        blade.castShadow = true;
        this.group.add(blade);
      };
      makeSignBlade(2.02, -0.55); // Chapel (West)
      makeSignBlade(1.74, 0.65);  // Convoy Wagon (East)
      makeSignBlade(1.46, 0.08);  // Minefield & Windmill (North)

      // Base camp supply crates (Omega Trench Watch sits on one!)
      const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.52, 0.58), crateMat);
      crate1.position.set(4.8, getCampaignHeight(4.8, 22.8) + 0.26, 22.8);
      crate1.castShadow = true;
      crate1.receiveShadow = true;
      this.group.add(crate1);
      gltfCrates.push({ pos: new THREE.Vector3(4.8, getCampaignHeight(4.8, 22.8), 22.8), height: 0.52, kind: 'militaryCrate', placeholder: crate1 });

      // Extra decorative real GLTF ammo box by campfire!
      gltfCrates.push({ pos: new THREE.Vector3(-1.4, baseY, 23.6), height: 0.36, kind: 'ammoBox', rot: 0.45 });

      const sandbagWall = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 0.65), sandbagMat);
      sandbagWall.position.set(4.5, baseY + 0.36, 20.6);
      sandbagWall.castShadow = true;
      this.group.add(sandbagWall);
      addObstacle(4.5, 20.6, 4.4, 0.7);
    }

    // =========================================================
    // 3. LANDMARK 2: RUINED STONE CHAPEL (X = -22, Z = +6)
    // =========================================================
    {
      const cx = -22;
      const cz = 6;
      const cy = getCampaignHeight(cx, cz);

      // Stone floor flagstones
      const floor = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.14, 7.6), stoneMat);
      floor.position.set(cx, cy + 0.02, cz);
      floor.receiveShadow = true;
      this.group.add(floor);

      // Back west wall + crumbling north & south side walls (wide east entrance open!)
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.2, 7.4), stoneMat);
      backWall.position.set(cx - 3.6, cy + 2.1, cz);
      backWall.castShadow = true;
      backWall.receiveShadow = true;
      this.group.add(backWall);
      addObstacle(cx - 3.6, cz, 0.65, 7.4);

      // Stepped gable silhouette on back wall
      const gable = new THREE.Mesh(new THREE.ConeGeometry(2.8, 2.2, 4), stoneMat);
      gable.rotation.y = Math.PI / 4;
      gable.scale.set(0.18, 1, 1.25);
      gable.position.set(cx - 3.6, cy + 5.1, cz);
      this.group.add(gable);

      // North & South crumbling chapel walls
      const nWall = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.6, 0.52), stoneMat);
      nWall.position.set(cx - 0.4, cy + 1.3, cz - 3.5);
      nWall.castShadow = true;
      this.group.add(nWall);
      addObstacle(cx - 0.4, cz - 3.5, 6.8, 0.62);

      const sWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.1, 0.52), stoneMat);
      sWall.position.set(cx - 0.6, cy + 1.05, cz + 3.5);
      sWall.castShadow = true;
      this.group.add(sWall);
      addObstacle(cx - 0.6, cz + 3.5, 6.4, 0.62);

      // Stone altar block inside chapel (Silver Pocket Watch rests here!)
      const altar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.6, 1.6), stoneMat);
      altar.position.set(-22.2, cy + 0.3, 6.4);
      altar.castShadow = true;
      this.group.add(altar);

      // Fallen bronze church bell
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.52, 0.68, 12), brassMat);
      bell.position.set(cx - 1.2, cy + 0.36, cz - 2.1);
      bell.rotation.z = 1.18;
      bell.castShadow = true;
      this.group.add(bell);

      addLantern(cx - 2.9, cy + 2.1, cz, 0xffbe68, 3.6);
    }

    // =========================================================
    // 4. LANDMARK 3: SHATTERED ARTILLERY WAGON CONVOY (X = +22, Z = +5)
    // =========================================================
    {
      const wx = 22;
      const wz = 5;
      const wy = getCampaignHeight(wx, wz);

      // Overturned wooden supply wagon hull
      const wagon = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 1.65), darkWoodMat);
      wagon.position.set(wx, wy + 0.62, wz);
      wagon.rotation.set(0.28, 0.42, 0.36);
      wagon.castShadow = true;
      this.group.add(wagon);
      addObstacle(wx, wz, 2.8, 1.8);

      // Spoked wooden artillery wheels
      for (const [ox, oz, tilt] of [
        [1.4, -1.1, 0.4],
        [-1.3, 1.15, 1.25],
      ]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.065, 6, 14), darkWoodMat);
        rim.position.set(wx + ox, wy + 0.48, wz + oz);
        rim.rotation.set(tilt, 0.4, 0.2);
        rim.castShadow = true;
        this.group.add(rim);
      }

      // Cracked supply crate beside wagon (British Gold Sovereigns!)
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.5, 0.6), crateMat);
      crate.position.set(20.4, getCampaignHeight(20.4, 6.4) + 0.25, 6.4);
      crate.castShadow = true;
      this.group.add(crate);
      gltfCrates.push({ pos: new THREE.Vector3(20.4, getCampaignHeight(20.4, 6.4), 6.4), height: 0.5, kind: 'militaryCrate', placeholder: crate });
      gltfCrates.push({ pos: new THREE.Vector3(21.4, getCampaignHeight(21.4, 7.1), 7.1), height: 0.36, kind: 'ammoBox', rot: -0.6 });

      addLantern(wx - 1.4, wy + 1.35, wz + 0.9, 0xffb862, 3.2);
    }

    // =========================================================
    // 5. LANDMARK 4: CONCRETE OFFICER PILLBOX (X = -15, Z = -22)
    // =========================================================
    {
      const px = -15;
      const pz = -22;
      const py = getCampaignHeight(px, pz);

      const floor = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.14, 5.4), concreteMat);
      floor.position.set(px, py + 0.02, pz);
      floor.receiveShadow = true;
      this.group.add(floor);

      // Thick reinforced concrete roof slab
      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.48, 5.8), concreteMat);
      roof.position.set(px, py + 2.75, pz);
      roof.castShadow = true;
      roof.receiveShadow = true;
      this.group.add(roof);

      // North, West, and East concrete walls (South +Z side has a wide 2.4m walkable doorway!)
      const pNorth = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.55, 0.48), concreteMat);
      pNorth.position.set(px, py + 1.28, pz - 2.5);
      pNorth.castShadow = true;
      this.group.add(pNorth);
      addObstacle(px, pz - 2.5, 6.2, 0.56);

      const pWest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.55, 5.2), concreteMat);
      pWest.position.set(px - 2.9, py + 1.28, pz);
      pWest.castShadow = true;
      this.group.add(pWest);
      addObstacle(px - 2.9, pz, 0.56, 5.2);

      const pEast = new THREE.Mesh(new THREE.BoxGeometry(0.48, 2.55, 5.2), concreteMat);
      pEast.position.set(px + 2.9, py + 1.28, pz);
      pEast.castShadow = true;
      this.group.add(pEast);
      addObstacle(px + 2.9, pz, 0.56, 5.2);

      // South flanking cheeks leaving wide open door X ∈ [-16.3, -13.7]
      for (const sx of [px - 2.25, px + 2.25]) {
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.55, 0.48), concreteMat);
        cheek.position.set(sx, py + 1.28, pz + 2.5);
        cheek.castShadow = true;
        this.group.add(cheek);
        addObstacle(sx, pz + 2.5, 1.5, 0.56);
      }

      // Officer's wooden field desk inside (Swiss Chronometer!) & paymaster crate (20-Mark Gold!)
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.88, 0.78), woodMat);
      desk.position.set(-15.0, py + 0.44, -22.6);
      desk.castShadow = true;
      this.group.add(desk);

      const pCrate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.58), crateMat);
      pCrate.position.set(-16.4, py + 0.25, -21.2);
      pCrate.castShadow = true;
      this.group.add(pCrate);
      gltfCrates.push({ pos: new THREE.Vector3(-16.4, py, -21.2), height: 0.5, kind: 'ammoBox', placeholder: pCrate });

      addLantern(px, py + 2.32, pz - 0.5, 0xffbe68, 3.8);
    }

    // =========================================================
    // 6. LANDMARK 5: BROKEN WINDMILL HILL (X = +18, Z = -20)
    // =========================================================
    {
      const mx = 18;
      const mz = -20;
      const my = getCampaignHeight(mx, mz);

      // Circular weathered limestone tower base (open doorway facing south!)
      const segs = 10;
      const radius = 3.0;
      for (let i = 0; i < segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        // Leave south-facing opening (ang near +PI/2 in Z)
        if (Math.sin(ang) > 0.72) continue;
        const wx = mx + Math.cos(ang) * radius;
        const wz = mz + Math.sin(ang) * radius;
        const h = 3.2 + (i % 3) * 0.65;
        const blk = new THREE.Mesh(new THREE.BoxGeometry(1.75, h, 0.62), stoneMat);
        blk.position.set(wx, my + h * 0.5 - 0.1, wz);
        blk.rotation.y = -ang + Math.PI / 2;
        blk.castShadow = true;
        blk.receiveShadow = true;
        this.group.add(blk);
        addObstacle(wx, wz, 1.25, 1.25);
      }

      // Iconic splintered wooden windmill sail beams jutting dramatically into the dawn sky!
      const sailHub = new THREE.Group();
      sailHub.position.set(mx, my + 3.9, mz + 1.8);
      sailHub.rotation.z = 0.42;
      const beam1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 6.2, 0.14), darkWoodMat);
      sailHub.add(beam1);
      const beam2 = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.18, 0.14), darkWoodMat);
      sailHub.add(beam2);
      // Lattice slats on surviving sail arm
      for (let s = 0.6; s <= 2.8; s += 0.45) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.04), woodMat);
        slat.position.set(0.35, s, 0.06);
        sailHub.add(slat);
      }
      this.group.add(sailHub);

      // Low stone parapet shelf on hill (Austro-Hungarian Gold Ducats!)
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.62, 0.8), stoneMat);
      ledge.position.set(19.6, getCampaignHeight(19.6, -21.2) + 0.31, -21.2);
      this.group.add(ledge);

      // Stone entry step (Belgian Cheroots!)
      const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 0.85), stoneMat);
      step.position.set(16.8, getCampaignHeight(16.8, -17.6) + 0.11, -17.6);
      this.group.add(step);

      addLantern(mx, my + 2.4, mz, 0xffc472, 3.6);
    }

    // =========================================================
    // 7. LANDMARK 6 & SCENIC DETAILS: ORCHARD, CRATES, TREES & FENCE POSTS
    // =========================================================
    // Minefield Flats crate for Kaiser's Cigar Box
    {
      const fCrate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.58), crateMat);
      fCrate.position.set(-5.4, getCampaignHeight(-5.4, 1.2) + 0.25, 1.2);
      fCrate.castShadow = true;
      this.group.add(fCrate);
      gltfCrates.push({ pos: new THREE.Vector3(-5.4, getCampaignHeight(-5.4, 1.2), 1.2), height: 0.5, kind: 'militaryCrate', placeholder: fCrate });
    }

    // North Orchard stump for Havana Corona Tin + twisted WW1 dead orchard trees around the valley
    {
      const stY = getCampaignHeight(2.2, -27.2);
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 0.42, 8), darkWoodMat);
      stump.position.set(2.2, stY + 0.21, -27.2);
      stump.castShadow = true;
      this.group.add(stump);

      const northBags = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.68, 0.65), sandbagMat);
      northBags.position.set(0, getCampaignHeight(0, -30.5) + 0.34, -30.5);
      this.group.add(northBags);
      addLantern(-2.8, getCampaignHeight(-2.8, -29.8) + 0.95, -29.8, 0xffbe68, 2.8);
    }

    const buildTree = (x, z, h, s) => {
      const gy = getCampaignHeight(x, z);
      const g = new THREE.Group();
      g.position.set(x, gy - 0.08, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.26 * s, h, 7), darkWoodMat);
      trunk.position.y = h / 2;
      trunk.rotation.z = (rand() - 0.5) * 0.16;
      trunk.castShadow = true;
      g.add(trunk);
      for (let b = 0; b < 3; b++) {
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.085 * s, (0.9 + rand()) * s, 5), darkWoodMat);
        const a = rand() * Math.PI * 2;
        br.position.set(Math.cos(a) * 0.15, h * (0.55 + rand() * 0.35), Math.sin(a) * 0.15);
        br.rotation.set(0, a, (rand() > 0.5 ? 1 : -1) * (0.55 + rand() * 0.45));
        g.add(br);
      }
      this.group.add(g);
      gltfTrees.push({ pos: new THREE.Vector3(x, gy - 0.1, z), height: h, rot: rand() * Math.PI * 2, placeholder: g });
    };

    const treeCoords = [
      [-6, -28, 4.4, 1.1],
      [5.5, -29, 4.1, 1.0],
      [-1.5, -31.5, 4.8, 1.2],
      [-28, 14, 5.0, 1.25],
      [-30, -8, 4.5, 1.1],
      [-26, -27, 5.2, 1.3],
      [29, 14, 4.7, 1.15],
      [31, -6, 5.1, 1.25],
      [27, -28, 4.6, 1.1],
      [12, 26, 4.3, 1.05],
      [-14, 27, 4.6, 1.1],
    ];
    for (const [tx, tz, th, ts] of treeCoords) buildTree(tx, tz, th, ts);

    // Subtle wooden perimeter stakes marking the valley edge (±39m)
    for (let p = -36; p <= 36; p += 6) {
      for (const [fx, fz] of [
        [p, -39],
        [p, 39],
        [-39, p],
        [39, p],
      ]) {
        const fy = getCampaignHeight(fx, fz);
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 5), darkWoodMat);
        stake.position.set(fx, fy + 0.48, fz);
        stake.rotation.z = (rand() - 0.5) * 0.2;
        this.group.add(stake);
      }
    }

    // Gentle drifting golden-mist pollen/ash motes
    const mCount = 340;
    const mPos = new Float32Array(mCount * 3);
    this.moteSpeeds = new Float32Array(mCount);
    for (let i = 0; i < mCount; i++) {
      mPos[i * 3] = (rand() - 0.5) * 76;
      mPos[i * 3 + 1] = 0.4 + rand() * 11;
      mPos[i * 3 + 2] = (rand() - 0.5) * 76;
      this.moteSpeeds[i] = 0.25 + rand() * 0.55;
    }
    const mGeo = new THREE.BufferGeometry();
    mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
    this.motes = new THREE.Points(
      mGeo,
      new THREE.PointsMaterial({
        color: 0xe6dec6,
        size: 0.085,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    this.group.add(this.motes);

    // =========================================================
    // 8. BUILD 10 SLOW-DEFUSE WW1 MINES
    // =========================================================
    const mineBodyMat = new THREE.MeshStandardMaterial({ color: 0x353a36, roughness: 0.58, metalness: 0.72 });
    const mineDangerMat = new THREE.MeshStandardMaterial({
      color: 0xc93a2b,
      emissive: 0x7a170e,
      emissiveIntensity: 0.55,
      roughness: 0.5,
    });
    const mineSafeMat = new THREE.MeshStandardMaterial({
      color: 0x54a862,
      emissive: 0x265e30,
      emissiveIntensity: 0.5,
      roughness: 0.45,
    });
    const scorchMat = new THREE.MeshStandardMaterial({ color: 0x241d15, roughness: 0.98 });

    for (const mc of MINE_COORDS) {
      const gy = getCampaignHeight(mc.x, mc.z);
      const mg = new THREE.Group();
      mg.position.set(mc.x, gy, mc.z);

      // Heavy cast-iron mine body
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.14, 14), mineBodyMat);
      disc.position.y = 0.05;
      disc.castShadow = true;
      disc.receiveShadow = true;
      mg.add(disc);

      // Red live-status pressure plate
      const dangerPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.045, 12), mineDangerMat.clone());
      dangerPlate.position.y = 0.125;
      mg.add(dangerPlate);

      // Rotating brass fuse horn assembly (physically spins & rises while holding [E] to defuse!)
      const hornsGroup = new THREE.Group();
      hornsGroup.position.y = 0.14;
      for (let h = 0; h < 3; h++) {
        const ang = (h * Math.PI * 2) / 3 + 0.4;
        const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.025, 0.13, 7), brassMat);
        horn.position.set(Math.cos(ang) * 0.115, 0.045, Math.sin(ang) * 0.115);
        horn.rotation.z = -Math.cos(ang) * 0.28;
        horn.rotation.x = Math.sin(ang) * 0.28;
        hornsGroup.add(horn);
      }
      const centerNut = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 6), brassMat);
      centerNut.position.y = 0.02;
      hornsGroup.add(centerNut);
      mg.add(hornsGroup);

      // Weathered warning marker stake beside mine
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.56, 6), darkWoodMat);
      stake.position.set(0.38, 0.24, 0.06);
      stake.rotation.z = -0.14;
      mg.add(stake);

      const stakeFlagRed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.02), mineDangerMat);
      stakeFlagRed.position.set(0.49, 0.44, 0.06);
      mg.add(stakeFlagRed);

      const stakeFlagGreen = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.13, 0.02), mineSafeMat);
      stakeFlagGreen.position.set(0.49, 0.44, 0.06);
      stakeFlagGreen.visible = false;
      mg.add(stakeFlagGreen);

      this.group.add(mg);

      const scorch = new THREE.Mesh(new THREE.CircleGeometry(1.1, 14), scorchMat);
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(mc.x, gy + 0.03, mc.z);
      scorch.visible = false;
      this.group.add(scorch);

      this.mines.push({
        id: mc.id,
        area: mc.area,
        pos: new THREE.Vector3(mc.x, gy + 0.08, mc.z),
        state: 'armed', // 'armed' | 'defused' | 'exploded'
        triggeredTimer: -1,
        defuseProgress: 0,
        group: mg,
        hornsGroup,
        dangerPlate,
        stakeFlagRed,
        stakeFlagGreen,
        scorch,
      });
    }

    // =========================================================
    // 9. BUILD 12 HAND-CRAFTED 3D WW1 TRINKETS (WATCHES, CIGARS, EURO GOLD)
    // =========================================================
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffcf4a,
      emissive: 0x6b4a08,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.94,
    });
    const silverMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ec,
      emissive: 0x2f3b48,
      emissiveIntensity: 0.3,
      roughness: 0.24,
      metalness: 0.9,
    });
    const dialMat = new THREE.MeshStandardMaterial({ color: 0xf6f0de, roughness: 0.4 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x4c2d18, roughness: 0.85 });
    const cedarMat = new THREE.MeshStandardMaterial({ color: 0x7b4423, roughness: 0.72 });
    const cigarMat = new THREE.MeshStandardMaterial({ color: 0x4a2a14, roughness: 0.88 });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffdf7a,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (const spec of TRINKET_SPECS) {
      const gy = getCampaignHeight(spec.x, spec.z);
      const basePos = new THREE.Vector3(spec.x, gy + spec.yOff, spec.z);

      const tg = new THREE.Group();
      tg.position.copy(basePos);

      const meshHolder = new THREE.Group();
      tg.add(meshHolder);

      if (spec.category === 'watch') {
        // Gleaming vintage WW1 Trench / Pocket Watch!
        const caseMat = spec.id === 'watch_silver' ? silverMat : goldMat;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), caseMat);
        body.rotation.x = Math.PI / 2 - 0.35;
        meshHolder.add(body);
        const dial = new THREE.Mesh(new THREE.CircleGeometry(0.088, 16), dialMat);
        dial.position.set(0, 0.012, 0.022);
        dial.rotation.x = -0.35;
        meshHolder.add(dial);
        const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.06, 0.005), ironMat);
        hand1.position.set(0.01, 0.026, 0.026);
        hand1.rotation.z = -0.45;
        meshHolder.add(hand1);
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 8), goldMat);
        crown.position.set(0, 0.115, -0.02);
        meshHolder.add(crown);
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.016, 0.34), leatherMat);
        strap.position.set(0, -0.03, 0);
        meshHolder.add(strap);
      } else if (spec.category === 'cigar') {
        // Open Cedar Cigar Box filled with Gold-Banded Cigars!
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.085, 0.2), cedarMat);
        meshHolder.add(box);
        const lid = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.2), cedarMat);
        lid.position.set(0, 0.11, -0.13);
        lid.rotation.x = -1.05;
        meshHolder.add(lid);
        for (let c = 0; c < 5; c++) {
          const cx = -0.095 + c * 0.048;
          const cigar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 8), cigarMat);
          cigar.rotation.x = Math.PI / 2;
          cigar.position.set(cx, 0.048, 0.01);
          meshHolder.add(cigar);
          const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0185, 0.026, 8), goldMat);
          band.rotation.x = Math.PI / 2;
          band.position.set(cx, 0.048, 0.035);
          meshHolder.add(band);
        }
      } else {
        // Gleaming Stacked Euro Gold Coins & Leather Paymaster Pouch!
        const pouch = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), leatherMat);
        pouch.scale.set(1.0, 0.85, 0.9);
        pouch.position.set(-0.08, 0.06, -0.04);
        meshHolder.add(pouch);
        const stacks = [
          { x: 0.06, z: 0.04, h: 0.09 },
          { x: 0.14, z: -0.02, h: 0.06 },
          { x: 0.01, z: 0.11, h: 0.04 },
          { x: 0.12, z: 0.09, h: 0.025 },
        ];
        for (const st of stacks) {
          const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, st.h, 14), goldMat);
          stack.position.set(st.x, st.h * 0.5, st.z);
          meshHolder.add(stack);
        }
      }

      // Subtle warm golden glint beacon ring so explorers notice hidden trinkets in the mist!
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.26, 18), haloMat.clone());
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.02;
      tg.add(halo);

      const glintLight = new THREE.PointLight(0xffd46b, 0.95, 3.8, 1.8);
      glintLight.position.y = 0.25;
      tg.add(glintLight);

      this.group.add(tg);

      this.trinkets.push({
        ...spec,
        pos: basePos,
        collected: false,
        group: tg,
        meshHolder,
        halo,
        glintLight,
        bobPhase: rand() * Math.PI * 2,
      });
    }

    // Upgrade Campaign landmarks, crates, dead trees, AND all 4 Rare Watch trinkets with real photoscanned GLTF 3D models!
    if (this.assets) {
      this.assets.onModelsReady((lib) => {
        for (const l of gltfLanterns) {
          const lamp = lib.cloneModel('oilLamp', 0.38);
          if (lamp) {
            lamp.position.set(l.pos.x, l.pos.y - 0.18, l.pos.z);
            this.group.add(lamp);
            l.placeholder.scale.set(0.5, 0.5, 0.5);
          }
        }
        for (const c of gltfCrates) {
          const model = lib.cloneModelByMaxDim(c.kind, c.height * 1.45);
          if (model) {
            model.position.copy(c.pos);
            model.rotation.y = c.rot || 0;
            this.group.add(model);
            if (c.placeholder) c.placeholder.visible = false;
          }
        }
        // Keep upright dead orchard trees standing cleanly, and rest grounded fallen GLTF logs along scenic edges!
        const fallenLogs = [
          { x: -13.5, z: 16.5, len: 2.8, rot: 0.6 },
          { x: 14.5, z: 14.0, len: 2.5, rot: -0.8 },
          { x: -8.5, z: -26.5, len: 3.0, rot: 1.2 },
          { x: 24.5, z: -13.5, len: 2.6, rot: 2.1 },
        ];
        for (const fl of fallenLogs) {
          const log = lib.cloneModelByMaxDim('deadTree', fl.len);
          if (log) {
            log.position.set(fl.x, getCampaignHeight(fl.x, fl.z) - 0.05, fl.z);
            log.rotation.y = fl.rot;
            this.group.add(log);
          }
        }
        // Photoscanned GLTF props enriching every Campaign landmark!
        // 1. Base Camp rusted trench barrel stove + field table + vintage binoculars!
        const baseY = getCampaignHeight(-2.6, 24.8);
        const campStove = lib.cloneModel('barrelStove', 1.02);
        if (campStove) {
          campStove.position.set(-2.6, baseY, 24.8);
          campStove.rotation.y = 0.5;
          this.group.add(campStove);
        }
        const campTable = lib.cloneModelByMaxDim('woodenTable', 1.35);
        if (campTable) {
          campTable.position.set(3.4, getCampaignHeight(3.4, 24.6), 24.6);
          campTable.rotation.y = -0.3;
          this.group.add(campTable);
        }
        // 2. Concrete Pillbox weathered wooden officer table + vintage field binoculars!
        const pillY = getCampaignHeight(-15.0, -22.6);
        const pillBino = lib.cloneModelByMaxDim('binoculars', 0.25);
        if (pillBino) {
          pillBino.position.set(-14.55, pillY + 0.88, -22.55);
          pillBino.rotation.y = 0.7;
          this.group.add(pillBino);
        }
        // 3. Real GLTF weathered wooden ladder leaning against Ruined Stone Chapel wall & Broken Windmill!
        const chapelLad = lib.cloneModel('woodenLadder', 2.45);
        if (chapelLad) {
          chapelLad.position.set(-20.4, getCampaignHeight(-20.4, 2.95), 2.95);
          chapelLad.rotation.x = 0.24;
          this.group.add(chapelLad);
        }
        // 4. Photoscanned gnarled tree stumps in North Orchard & near craters!
        for (const [sx, sz, size, rot] of [
          [2.2, -27.2, 0.95, 0.4],
          [-4.2, -26.0, 1.25, 1.8],
          [8.8, 12.2, 1.05, 2.4],
        ]) {
          const st = lib.cloneModelByMaxDim('treeStump', size);
          if (st) {
            st.position.set(sx, getCampaignHeight(sx, sz) - 0.06, sz);
            st.rotation.y = rot;
            this.group.add(st);
          }
        }
        // 5. Rugged photoscanned mossy boulders around Ruined Chapel, Windmill Hill & shell craters!
        for (const [bx, bz, bSize, bRot] of [
          [-18.2, 2.6, 1.4, 0.2],
          [-26.2, 8.8, 1.8, 1.5],
          [14.2, -22.8, 1.65, 2.2],
          [22.4, -18.2, 1.45, 0.9],
          [-9.5, -14.5, 1.3, 3.1],
          [9.2, -4.4, 1.2, 1.1],
        ]) {
          const b = lib.cloneModelByMaxDim('boulder', bSize);
          if (b) {
            b.position.set(bx, getCampaignHeight(bx, bz) - 0.14, bz);
            b.rotation.y = bRot;
            this.group.add(b);
          }
        }
        // 6. Swap all 4 Rare Watches to the real photoscanned vintage pocket watch + 2 Fine Cigars to vintage metallic cigarette case!
        for (const tr of this.trinkets) {
          if (tr.category === 'watch') {
            const watchMesh = lib.cloneModelByMaxDim('pocketWatch', 0.28);
            if (watchMesh) {
              while (tr.meshHolder.children.length > 0) {
                tr.meshHolder.remove(tr.meshHolder.children[0]);
              }
              watchMesh.rotation.x = 0.28;
              tr.meshHolder.add(watchMesh);
            }
          } else if (tr.id === 'cigar_havana' || tr.id === 'cigar_belgian') {
            const caseMesh = lib.cloneModelByMaxDim('cigaretteCase', 0.26);
            if (caseMesh) {
              while (tr.meshHolder.children.length > 0) {
                tr.meshHolder.remove(tr.meshHolder.children[0]);
              }
              caseMesh.rotation.x = 0.22;
              tr.meshHolder.add(caseMesh);
            }
          }
        }
      });
    }
  }

  _buildCompanions(factionId) {
    this._disposeCompanions();
    const isGerman = factionId === 'german';
    const team = isGerman ? 'central' : 'allies';

    const roster = isGerman
      ? [
          {
            id: 'camp_c1',
            name: 'Gefr. Weber',
            shortName: 'Weber',
            helmet: 'stahlhelm',
            pitch: 215,
            waypoints: [
              { x: -7, z: 18, label: 'Base Trail' },
              { x: -17, z: 9, label: 'Ruined Chapel' },
              { x: -20, z: 3, label: 'Chapel Arch' },
              { x: -11, z: 10, label: 'Western Flats' },
            ],
          },
          {
            id: 'camp_c2',
            name: 'Schütze Brandt',
            shortName: 'Brandt',
            helmet: 'pickelhaube',
            pitch: 252,
            waypoints: [
              { x: 8, z: 15, label: 'South Flats' },
              { x: 16, z: 8, label: 'Artillery Wagon' },
              { x: 18, z: 1, label: 'Convoy Wreck' },
              { x: 3, z: 6, label: 'Minefield Edge' },
            ],
          },
          {
            id: 'camp_c3',
            name: 'Uffz. Richter',
            shortName: 'Richter',
            helmet: 'stahlhelm',
            pitch: 174,
            waypoints: [
              { x: 12, z: -15, label: 'Windmill Slope' },
              { x: 16, z: -19, label: 'Windmill Hill' },
              { x: 2, z: -24, label: 'North Orchard' },
              { x: -11, z: -18, label: 'Concrete Pillbox' },
            ],
          },
        ]
      : [
          {
            id: 'camp_c1',
            name: 'Cpl. Davies',
            shortName: 'Davies',
            helmet: 'brodie',
            pitch: 224,
            waypoints: [
              { x: -6, z: 18, label: 'Base Trail' },
              { x: -17, z: 9, label: 'Ruined Chapel' },
              { x: -20, z: 3, label: 'Chapel Arch' },
              { x: -10, z: 11, label: 'Western Flats' },
            ],
          },
          {
            id: 'camp_c2',
            name: 'Pvt. Barnaby',
            shortName: 'Barnaby',
            helmet: 'brodie',
            pitch: 258,
            waypoints: [
              { x: 7, z: 15, label: 'South Flats' },
              { x: 16, z: 8, label: 'Artillery Wagon' },
              { x: 18, z: 1, label: 'Convoy Wreck' },
              { x: 2, z: 6, label: 'Minefield Edge' },
            ],
          },
          {
            id: 'camp_c3',
            name: 'Sgt. Miller',
            shortName: 'Miller',
            helmet: 'brodie',
            pitch: 176,
            waypoints: [
              { x: 12, z: -15, label: 'Windmill Slope' },
              { x: 16, z: -19, label: 'Windmill Hill' },
              { x: 2, z: -24, label: 'North Orchard' },
              { x: -11, z: -18, label: 'Concrete Pillbox' },
            ],
          },
        ];

    const idleLines = [
      "Quiet out here today... almost forgot there's a war on.",
      "Watch your boots near those red stakes — plenty of unexploded mines left in the mud.",
      "Swear I saw something gold glinting in the ruins earlier.",
      "Hey! Can you hear me over there? Fog carries voices funny across these craters.",
      "If you find any decent cigars, save one for the walk back to camp!",
      "Crouch down when unscrewing a mine fuse — keeps your hands steadier.",
      "Old Swiss pocket watches fetch a fortune back behind the lines.",
      "Funny how peaceful this valley gets right after sunrise.",
      "Check inside the concrete pillbox up northwest if you haven't yet!",
      "View from Broken Windmill Hill lets you spot half the sector.",
    ];

    roster.forEach((r, idx) => {
      const soldier = new Soldier(
        this.group,
        {
          id: r.id,
          name: r.name,
          shortName: r.shortName,
          team,
          helmet: r.helmet,
          isFriendly: true,
        },
        this.textures
      );
      const wp0 = r.waypoints[0];
      const gy = getCampaignHeight(wp0.x, wp0.z);
      soldier.reset(wp0.x, wp0.z);
      soldier.crouchAmount = 0;
      soldier.aimAmount = 0;
      soldier.position.set(wp0.x, gy, wp0.z);
      soldier.customFloorY = gy;
      soldier.root.position.copy(soldier.position);
      soldier.setHitboxesEnabled(false);

      this.companions.push({
        soldier,
        name: r.name,
        shortName: r.shortName,
        pitch: r.pitch,
        waypoints: r.waypoints,
        wpIndex: 1,
        pauseTimer: 1.5 + idx * 1.4,
        chatTimer: 4.5 + idx * 5.2,
        followPlayerTimer: 0,
        followTarget: null,
        bubbleText: '',
        bubbleTimer: 0,
        bubbleMaxTime: 4.6,
        lastDist: 10,
        lastPan: 0,
        idleLines,
      });
    });
  }

  _disposeCompanions() {
    for (const c of this.companions) {
      c.soldier.dispose();
    }
    this.companions = [];
  }

  start(factionId = 'us') {
    this._buildWorld();
    this.factionId = factionId;
    this.active = true;
    this.group.visible = true;

    // Reset mines
    this.minesDefused = 0;
    this.minesExploded = 0;
    this.defuseTarget = null;
    this.defuseProgress = 0;
    this.isHoldingDefuse = false;
    for (const m of this.mines) {
      m.state = 'armed';
      m.triggeredTimer = -1;
      m.defuseProgress = 0;
      m.group.visible = true;
      m.hornsGroup.visible = true;
      m.hornsGroup.position.y = 0.14;
      m.hornsGroup.rotation.y = 0;
      m.dangerPlate.visible = true;
      m.stakeFlagRed.visible = true;
      m.stakeFlagGreen.visible = false;
      m.scorch.visible = false;
    }

    // Reset trinkets
    this.collectedIds.clear();
    this.totalGoldValue = 0;
    this.completedBannerShown = false;
    for (const t of this.trinkets) {
      t.collected = false;
      t.group.visible = true;
    }

    // Reset proximity chat & spawn walking companions
    this.chatLog = [];
    this.pendingReplies = [];
    this.hailCooldown = 0;
    this.calloutCooldown = 0;
    this._buildCompanions(factionId);

    // Friendly opening proximity chat greeting from your closest walking pal!
    if (this.companions[0]) {
      this._queueCompanionSpeech(
        this.companions[0],
        "Morning! Quiet patrol today — walk slow around the mines, hold [E] to unscrew 'em, and let's hunt for watches, cigars & Euro gold!",
        1.1
      );
    }
    if (this.companions[1]) {
      this._queueCompanionSpeech(
        this.companions[1],
        "I'm heading east toward the shattered wagon — press [V] to hail me or [T] to talk in proximity chat!",
        5.8
      );
    }
  }

  stop() {
    this.active = false;
    this.group.visible = false;
    this.isHoldingDefuse = false;
    this.defuseTarget = null;
    this.defuseProgress = 0;
    this._disposeCompanions();
  }

  // =========================================================================
  // COLLISION & TERRAIN QUERIES FOR PLAYER CONTROLLER
  // =========================================================================
  getPlayerFloorY(x, z) {
    return getCampaignHeight(x, z);
  }

  clampPlayerPosition(pos, radius) {
    pos.x = THREE.MathUtils.clamp(pos.x, -38.5, 38.5);
    pos.z = THREE.MathUtils.clamp(pos.z, -38.5, 38.5);

    for (const ob of this.obstacles) {
      const closestX = THREE.MathUtils.clamp(pos.x, ob.minX, ob.maxX);
      const closestZ = THREE.MathUtils.clamp(pos.z, ob.minZ, ob.maxZ);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        if (dSq > 0.00001) {
          const d = Math.sqrt(dSq);
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // Inside box: push out along nearest edge
          const penL = Math.abs(pos.x - ob.minX);
          const penR = Math.abs(ob.maxX - pos.x);
          const penT = Math.abs(pos.z - ob.minZ);
          const penB = Math.abs(ob.maxZ - pos.z);
          const m = Math.min(penL, penR, penT, penB);
          if (m === penL) pos.x = ob.minX - radius;
          else if (m === penR) pos.x = ob.maxX + radius;
          else if (m === penT) pos.z = ob.minZ - radius;
          else pos.z = ob.maxZ + radius;
        }
      }
    }
  }

  getCurrentLandmarkName(pos) {
    let bestName = 'THE QUIET SECTOR • OPEN VALLEY';
    let bestD = Infinity;
    for (const lm of CAMPAIGN_LANDMARKS) {
      const d = Math.hypot(pos.x - lm.x, pos.z - lm.z);
      if (d < lm.radius && d < bestD) {
        bestD = d;
        bestName = lm.name;
      }
    }
    return bestName;
  }

  // =========================================================================
  // INTERACTIONS: TRINKET PICKUP, SLOW MINE DEFUSAL, EXTRACTION, PROXIMITY CHAT
  // =========================================================================
  getNearbyTrinket(playerPos, lookDir) {
    let best = null;
    let bestScore = Infinity;
    for (const t of this.trinkets) {
      if (t.collected) continue;
      const dx = t.pos.x - playerPos.x;
      const dz = t.pos.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.55) continue;
      const toDir = new THREE.Vector3(dx, 0, dz).normalize();
      const flatLook = new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize();
      const dot = toDir.dot(flatLook);
      if (dot < 0.25 && dist > 1.35) continue;
      const score = dist - dot * 0.8;
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  getNearbyArmedMine(playerPos, lookDir) {
    let best = null;
    let bestScore = Infinity;
    for (const m of this.mines) {
      if (m.state !== 'armed' || m.triggeredTimer >= 0) continue;
      const dx = m.pos.x - playerPos.x;
      const dz = m.pos.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.85) continue;
      const toDir = new THREE.Vector3(dx, 0, dz).normalize();
      const flatLook = new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize();
      const dot = toDir.dot(flatLook);
      if (dot < 0.2 && dist > 1.55) continue;
      const score = dist - dot * 0.9;
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  isNearCampTent(playerPos) {
    return Math.hypot(playerPos.x - this.campTentPos.x, playerPos.z - this.campTentPos.z) < 3.4;
  }

  // Tap [E]: collect nearby trinket OR finish patrol at camp tent (holding [E] handles mine defusal!)
  tryTapInteract(playerPos, lookDir) {
    const trinket = this.getNearbyTrinket(playerPos, lookDir);
    if (trinket) {
      this._collectTrinket(trinket, playerPos);
      return { type: 'trinket', trinket };
    }
    if (this.isNearCampTent(playerPos) && (this.minesDefused > 0 || this.collectedIds.size > 0)) {
      return { type: 'extract' };
    }
    return null;
  }

  _collectTrinket(trinket, playerPos) {
    trinket.collected = true;
    trinket.group.visible = false;
    this.collectedIds.add(trinket.id);
    this.totalGoldValue += trinket.value;
    this.sound.playTrinketPickup(trinket.category);

    if (this.callbacks.onTrinketCollected) {
      this.callbacks.onTrinketCollected(trinket);
    }

    // Closest companion within earshot reacts enthusiastically in proximity chat!
    const nearest = this._getClosestCompanion(playerPos, 28);
    if (nearest) {
      const reactions =
        trinket.category === 'gold'
          ? [
              `Blimey, ${trinket.name}! Real Euro gold out here in the mud!`,
              `Easy now, don't drop those gold coins — that's a small fortune!`,
            ]
          : trinket.category === 'watch'
            ? [
                `Look at the craftsmanship on that ${trinket.name} — still ticking too!`,
                `A rare timepiece like that will trade well back behind the lines!`,
              ]
            : [
                `Oh, ${trinket.name}! Save me one by the campfire later!`,
                `Smell that cedar — fine cigars beat trench tobacco any day!`,
              ];
      const msg = reactions[Math.floor(Math.random() * reactions.length)];
      this._queueCompanionSpeech(nearest, msg, 0.75);
    }
    this._check100Percent();
  }

  _completeMineDefusal(mine, playerPos) {
    mine.state = 'defused';
    mine.defuseProgress = 1;
    mine.hornsGroup.visible = false;
    mine.dangerPlate.visible = false;
    mine.stakeFlagRed.visible = false;
    mine.stakeFlagGreen.visible = true;
    this.minesDefused += 1;
    this.defuseTarget = null;
    this.defuseProgress = 0;

    this.sound.playDefuseComplete();
    this.effects.spawnImpact(mine.pos.clone().add(new THREE.Vector3(0, 0.12, 0)), new THREE.Vector3(0, 1, 0), 'dirt');

    if (this.callbacks.onMineDefused) {
      this.callbacks.onMineDefused(mine, this.minesDefused, this.mines.length);
    }

    const nearest = this._getClosestCompanion(playerPos, 30);
    if (nearest) {
      const lines = [
        `Steady hands! That mine on the ${mine.area} won't bother anyone now.`,
        `Nice work unscrewing those horns — I held my breath from over here!`,
        `Clean disarm! ${this.mines.length - this.minesDefused - this.minesExploded} live mines still out there.`,
      ];
      this._queueCompanionSpeech(nearest, lines[Math.floor(Math.random() * lines.length)], 0.65);
    }
    this._check100Percent();
  }

  _check100Percent() {
    if (
      !this.completedBannerShown &&
      this.minesDefused + this.minesExploded >= this.mines.length &&
      this.collectedIds.size >= this.trinkets.length
    ) {
      this.completedBannerShown = true;
      if (this.callbacks.onSectorComplete) {
        this.callbacks.onSectorComplete();
      }
    }
  }

  // [V] Instant Big Walk Voice Hail across the mist!
  triggerVoiceHail(playerPos, camera) {
    if (this.hailCooldown > 0) return;
    this.hailCooldown = 3.2;
    this.sound.playPlayerHail();
    this._pushChatLog('You', 'Hello! Anyone out there?', 'YOU', 1.0, true);

    let heardAny = false;
    this.companions.forEach((c, idx) => {
      const d = Math.hypot(c.soldier.position.x - playerPos.x, c.soldier.position.z - playerPos.z);
      if (d <= 38) {
        heardAny = true;
        const lm = this.getCurrentLandmarkName(c.soldier.position);
        const reply =
          d < 9
            ? `Right beside you! Watching the ground with you.`
            : d < 20
              ? `Over here near ${lm}! Only about ${Math.round(d)} meters off!`
              : `OY!! OVER BY ${lm.toUpperCase()} — FOLLOW MY VOICE!`;
        this._queueCompanionSpeech(c, reply, 0.55 + idx * 0.65);
      }
    });
    if (!heardAny) {
      this._pushChatLog('Mist', '(Your voice echoes into the fog — walk closer to your squad!)', 'FAR', 0.55, false);
    }
  }

  // [H] Call nearest companion over to walk with you & share a spot!
  triggerCallOver(playerPos) {
    if (this.calloutCooldown > 0) return;
    this.calloutCooldown = 3.5;
    this.sound.playPlayerHail();
    this._pushChatLog('You', 'Over here! Come take a look at this!', 'YOU', 1.0, true);

    const nearest = this._getClosestCompanion(playerPos, 32);
    if (nearest) {
      nearest.followPlayerTimer = 18.0;
      nearest.followTarget = playerPos.clone();
      this._queueCompanionSpeech(nearest, "Coming right over — hold on, minding my step!", 0.5);
    } else {
      this._pushChatLog('Mist', '(Nobody within earshot — try moving closer toward camp or the flats.)', 'FAR', 0.55, false);
    }
  }

  // [T] Player typed a custom proximity chat message!
  sendPlayerProximityChat(text, playerPos) {
    const clean = (text || '').trim().slice(0, 96);
    if (!clean) return;
    this.sound.playPlayerHail();
    this._pushChatLog('You', clean, 'YOU', 1.0, true);

    const lower = clean.toLowerCase();
    const listeners = this.companions
      .map((c) => ({
        c,
        dist: Math.hypot(c.soldier.position.x - playerPos.x, c.soldier.position.z - playerPos.z),
      }))
      .filter((item) => item.dist <= 32)
      .sort((a, b) => a.dist - b.dist);

    if (listeners.length === 0) {
      this._pushChatLog('Mist', '(Too far away — nobody heard you through the fog.)', 'OUT OF RANGE', 0.5, false);
      return;
    }

    const responder = listeners[0].c;
    const d = listeners[0].dist;
    let reply = '';

    if (lower.includes('watch') || lower.includes('time')) {
      const rem = this.trinkets.find((t) => !t.collected && t.category === 'watch');
      reply = rem ? rem.hint : "Think we've already found every rare watch in this sector!";
    } else if (lower.includes('cigar') || lower.includes('smoke')) {
      const rem = this.trinkets.find((t) => !t.collected && t.category === 'cigar');
      reply = rem ? rem.hint : "We already pocketed all the fine cigars around here!";
    } else if (lower.includes('gold') || lower.includes('coin') || lower.includes('euro') || lower.includes('money')) {
      const rem = this.trinkets.find((t) => !t.collected && t.category === 'gold');
      reply = rem ? rem.hint : "Every last Euro gold coin in the valley is already in your satchel!";
    } else if (lower.includes('mine') || lower.includes('bomb') || lower.includes('defuse')) {
      const rem = this.mines.find((m) => m.state === 'armed');
      reply = rem
        ? `Still a live mine over near the ${rem.area} — crouch [C] and hold [E] slowly!`
        : "Every single mine in the sector has been cleared — safe walking!";
    } else if (/\b(come|follow|here|help)\b/.test(lower)) {
      responder.followPlayerTimer = 20.0;
      responder.followTarget = playerPos.clone();
      reply = d < 8 ? "Right on your heels, lead the way!" : "Heard you! Walking over to you now.";
    } else if (lower.includes('where')) {
      const lm = this.getCurrentLandmarkName(responder.soldier.position);
      reply = `I'm hanging around ${lm} — about ${Math.round(d)}m from you!`;
    } else if (lower.includes('hi') || lower.includes('hello') || lower.includes('hey')) {
      reply = d < 10 ? "Hey there! Good day for a slow walk, eh?" : "Hey! Barely caught your voice through the mist!";
    } else {
      const generic = [
        "Loud and clear! Keep an eye out for glinting brass in the ruins.",
        "Haha, fair enough — beats sitting in a shelled trench!",
        "Right there with you. Let's check the windmill and pillbox before dusk.",
        "Copy that! Shout if you spot any gold or another live mine.",
      ];
      reply = generic[Math.floor(Math.random() * generic.length)];
    }

    this._queueCompanionSpeech(responder, reply, 0.55);
  }

  _getClosestCompanion(pos, maxDist = 32) {
    let best = null;
    let bestD = maxDist;
    for (const c of this.companions) {
      const d = Math.hypot(c.soldier.position.x - pos.x, c.soldier.position.z - pos.z);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  _queueCompanionSpeech(companion, text, delay = 0.5) {
    this.pendingReplies.push({ companion, text, timer: delay });
  }

  _speakCompanionNow(companion, text, playerPos, camera) {
    const pos = companion.soldier.position;
    const dx = pos.x - playerPos.x;
    const dz = pos.z - playerPos.z;
    const dist = Math.hypot(dx, dz);

    const maxRange = 36;
    if (dist > maxRange) return; // True proximity chat: out of range = unheard!

    const clarity = THREE.MathUtils.clamp(1 - dist / maxRange, 0.14, 1.0);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const toVec = new THREE.Vector3(dx, 0, dz).normalize();
    const pan = THREE.MathUtils.clamp(toVec.dot(camRight), -0.92, 0.92);

    const syllables = Math.min(8, Math.max(3, Math.round(text.length / 10)));
    this.sound.playProximityVoice(pan, Math.pow(clarity, 1.25), companion.pitch, syllables);

    companion.bubbleText = text;
    companion.bubbleMaxTime = Math.max(4.4, Math.min(7.0, text.length * 0.068));
    companion.bubbleTimer = companion.bubbleMaxTime;
    companion.lastDist = dist;
    companion.lastPan = pan;

    const distTag = dist < 8 ? `${Math.round(dist)}m` : dist < 20 ? `${Math.round(dist)}m` : `${Math.round(dist)}m • faint`;
    this._pushChatLog(companion.shortName, text, distTag, clarity, false);
  }

  _pushChatLog(sender, text, distLabel, clarity, isPlayer) {
    this.chatLog.push({
      id: this.chatSeq++,
      sender,
      text,
      distLabel,
      clarity,
      isPlayer,
      age: 0,
    });
    if (this.chatLog.length > 6) {
      this.chatLog.shift();
    }
  }

  // =========================================================================
  // PER-FRAME UPDATE
  // =========================================================================
  update(dt, elapsed, player, camera, holdingE) {
    if (!this.active) return null;

    if (this.hailCooldown > 0) this.hailCooldown = Math.max(0, this.hailCooldown - dt);
    if (this.calloutCooldown > 0) this.calloutCooldown = Math.max(0, this.calloutCooldown - dt);

    // Animate lanterns & cozy Base Camp campfire
    for (const l of this.lanterns) {
      l.light.intensity = l.baseIntensity + Math.sin(elapsed * 7.5 + l.phase) * 0.24;
    }
    if (this.campfireLight) {
      this.campfireLight.intensity = 4.0 + Math.sin(elapsed * 13.0) * 0.5 + Math.cos(elapsed * 21.0) * 0.25;
      this.campfireFlames.forEach((cone, i) => {
        cone.scale.y = 0.85 + Math.sin(elapsed * (11 + i * 3) + i) * 0.24;
      });
    }

    // Drift golden mist motes softly
    if (this.motes) {
      const arr = this.motes.geometry.attributes.position.array;
      for (let i = 0; i < this.moteSpeeds.length; i++) {
        arr[i * 3] += dt * 0.22 * this.moteSpeeds[i];
        arr[i * 3 + 1] += Math.sin(elapsed * 0.7 + i) * dt * 0.12;
        if (arr[i * 3] > 38) arr[i * 3] = -38;
      }
      this.motes.geometry.attributes.position.needsUpdate = true;
    }

    // Animate gleaming WW1 Trinkets (gentle shimmer & floating halo)
    let nearestTrinketDist = Infinity;
    for (const t of this.trinkets) {
      if (t.collected) continue;
      t.bobPhase += dt * 2.2;
      t.meshHolder.rotation.y += dt * 0.75;
      t.meshHolder.position.y = Math.sin(t.bobPhase) * 0.025;
      t.halo.material.opacity = 0.24 + (Math.sin(t.bobPhase * 1.6) * 0.5 + 0.5) * 0.34;
      const d = Math.hypot(t.pos.x - player.position.x, t.pos.z - player.position.z);
      if (d < nearestTrinketDist) nearestTrinketDist = d;
    }

    // Update Armed Mines (step-trigger safety check + slow [HOLD E] defusal!)
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const nearbyMine = player.alive ? this.getNearbyArmedMine(player.position, lookDir) : null;
    const nearbyTrinket = player.alive ? this.getNearbyTrinket(player.position, lookDir) : null;

    // Pulse red warning plate subtly on live mines & check direct footstep trips
    for (const m of this.mines) {
      if (m.state !== 'armed') continue;
      m.dangerPlate.material.emissiveIntensity = 0.35 + (Math.sin(elapsed * 4.5) * 0.5 + 0.5) * 0.55;

      const d = Math.hypot(player.position.x - m.pos.x, player.position.z - m.pos.z);
      // Only step-triggers if you walk directly ON TOP of it while standing (crouching carefully lets you creep up safely!)
      if (player.alive && d < 0.76 && player.crouchAmount < 0.45 && m.triggeredTimer < 0 && this.defuseTarget !== m) {
        m.triggeredTimer = 0.62;
        this.sound.playMineClick();
        if (this.callbacks.onMineWarning) {
          this.callbacks.onMineWarning('CLICK!! You stepped on a live mine — JUMP BACK!');
        }
      }

      if (m.triggeredTimer >= 0) {
        m.triggeredTimer -= dt;
        if (m.triggeredTimer <= 0) {
          this._explodeCampaignMine(m, player);
        }
      }
    }

    // Handle Slow Holding-[E] Mine Defusal!
    this.isHoldingDefuse = false;
    if (holdingE && player.alive && nearbyMine && !nearbyTrinket) {
      this.isHoldingDefuse = true;
      if (this.defuseTarget !== nearbyMine) {
        this.defuseTarget = nearbyMine;
        this.defuseTickTimer = 0.1;
      }
      const defuseDuration = player.crouchAmount > 0.5 ? 3.7 : 4.5;
      nearbyMine.defuseProgress = Math.min(1, nearbyMine.defuseProgress + dt / defuseDuration);
      this.defuseProgress = nearbyMine.defuseProgress;

      // Visually unscrew & lift the 3 brass pressure horns!
      nearbyMine.hornsGroup.rotation.y += dt * 4.6;
      nearbyMine.hornsGroup.position.y = 0.14 + nearbyMine.defuseProgress * 0.14;

      this.defuseTickTimer -= dt;
      if (this.defuseTickTimer <= 0) {
        this.defuseTickTimer = 0.46;
        this.sound.playDefuseTick(nearbyMine.defuseProgress);
      }

      if (nearbyMine.defuseProgress >= 1) {
        this._completeMineDefusal(nearbyMine, player.position);
      }
    } else {
      // Gently unwind unfinished defusal progress if released early
      if (this.defuseTarget && this.defuseTarget.state === 'armed') {
        this.defuseTarget.defuseProgress = Math.max(0, this.defuseTarget.defuseProgress - dt * 0.32);
        this.defuseTarget.hornsGroup.position.y = 0.14 + this.defuseTarget.defuseProgress * 0.14;
        this.defuseProgress = this.defuseTarget.defuseProgress;
        if (this.defuseTarget.defuseProgress <= 0) {
          this.defuseTarget = null;
        }
      } else {
        this.defuseTarget = null;
        this.defuseProgress = 0;
      }
    }

    // Fire queued companion replies
    for (let i = this.pendingReplies.length - 1; i >= 0; i--) {
      this.pendingReplies[i].timer -= dt;
      if (this.pendingReplies[i].timer <= 0) {
        const item = this.pendingReplies.splice(i, 1)[0];
        this._speakCompanionNow(item.companion, item.text, player.position, camera);
      }
    }

    // Update Wandering Big Walk Companions & Proximity Chat Bubbles!
    const bubbles = [];
    const edgePings = [];
    const inEarshot = [];
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);

    for (const c of this.companions) {
      const s = c.soldier;
      const distToPlayer = Math.hypot(s.position.x - player.position.x, s.position.z - player.position.z);
      c.lastDist = distToPlayer;
      if (distToPlayer <= 34) {
        inEarshot.push({ name: c.shortName, dist: Math.round(distToPlayer) });
      }

      // Movement: follow player if recently called over, else stroll leisurely between scenic waypoints!
      let moving = false;
      const walkSpeed = 1.68;

      if (c.followPlayerTimer > 0) {
        c.followPlayerTimer -= dt;
        const target = c.followTarget || player.position;
        const dx = target.x - s.position.x;
        const dz = target.z - s.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.8) {
          s.position.x += (dx / d) * walkSpeed * 1.25 * dt;
          s.position.z += (dz / d) * walkSpeed * 1.25 * dt;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 6));
          moving = true;
        } else {
          // Arrived next to player — face them warmly!
          const pdx = player.position.x - s.position.x;
          const pdz = player.position.z - s.position.z;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-pdx, -pdz), Math.min(1, dt * 6));
        }
      } else if (distToPlayer < 4.5 && c.bubbleTimer > 0) {
        // Pause & turn to face player while chatting up close!
        const pdx = player.position.x - s.position.x;
        const pdz = player.position.z - s.position.z;
        s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-pdx, -pdz), Math.min(1, dt * 6));
      } else if (c.pauseTimer > 0) {
        c.pauseTimer -= dt;
        if (distToPlayer < 9) {
          const pdx = player.position.x - s.position.x;
          const pdz = player.position.z - s.position.z;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-pdx, -pdz), Math.min(1, dt * 3));
        }
      } else {
        const wp = c.waypoints[c.wpIndex];
        const dx = wp.x - s.position.x;
        const dz = wp.z - s.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.1) {
          c.wpIndex = (c.wpIndex + 1) % c.waypoints.length;
          c.pauseTimer = 3.5 + Math.random() * 4.5;
        } else {
          s.position.x += (dx / d) * walkSpeed * dt;
          s.position.z += (dz / d) * walkSpeed * dt;
          s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 5));
          moving = true;
        }
      }

      s.customFloorY = getCampaignHeight(s.position.x, s.position.z);
      s.crouchAmount = 0;
      s.aimAmount = 0;
      s.updatePose(dt, moving ? walkSpeed : 0, moving);

      // Spontaneous Big Walk ambient proximity banter!
      c.chatTimer -= dt;
      if (c.chatTimer <= 0) {
        c.chatTimer = 14 + Math.random() * 14;
        if (distToPlayer <= 32 && c.bubbleTimer <= 0) {
          // Occasionally give a genuinely helpful organic tip about a nearby undiscovered trinket or mine!
          let line = null;
          if (Math.random() < 0.42) {
            const uncollected = this.trinkets.filter((t) => !t.collected);
            if (uncollected.length > 0) {
              const pick = uncollected[Math.floor(Math.random() * uncollected.length)];
              line = pick.hint;
            }
          }
          if (!line) {
            line = c.idleLines[Math.floor(Math.random() * c.idleLines.length)];
          }
          this._speakCompanionNow(c, line, player.position, camera);
        }
      }

      // Project floating 3D speech bubble OR off-screen directional edge ping!
      if (c.bubbleTimer > 0) {
        c.bubbleTimer = Math.max(0, c.bubbleTimer - dt);
        const headPos = s.getHeadWorldPos().add(new THREE.Vector3(0, 0.52, 0));
        const toHead = new THREE.Vector3().subVectors(headPos, camera.position);
        const inFront = toHead.dot(camForward) > 0.1;
        const proj = headPos.clone().project(camera);
        const clarity = THREE.MathUtils.clamp(1 - distToPlayer / 35, 0.2, 1.0);
        const fadeOut = Math.min(1, c.bubbleTimer / 0.65);

        if (inFront && proj.x >= -0.92 && proj.x <= 0.92 && proj.y >= -0.85 && proj.y <= 0.92) {
          bubbles.push({
            id: c.soldier.id,
            name: c.shortName,
            text: c.bubbleText,
            dist: Math.round(distToPlayer),
            xPct: (proj.x * 0.5 + 0.5) * 100,
            yPct: (-proj.y * 0.5 + 0.5) * 100,
            opacity: clarity * fadeOut,
            scale: THREE.MathUtils.clamp(1.06 - distToPlayer * 0.014, 0.72, 1.05),
          });
        } else if (distToPlayer <= 35) {
          const side = toHead.normalize().dot(camRight) >= 0 ? 'right' : 'left';
          edgePings.push({
            name: c.shortName,
            dist: Math.round(distToPlayer),
            side,
            text: c.bubbleText.length > 42 ? `${c.bubbleText.slice(0, 40)}…` : c.bubbleText,
            opacity: clarity * fadeOut,
          });
        }
      }
    }

    // Age proximity chat feed lines softly
    for (const entry of this.chatLog) {
      entry.age += dt;
    }

    // Build contextual prompt for HUD
    let prompt = null;
    if (nearbyTrinket) {
      prompt = {
        text: `[E] COLLECT ${nearbyTrinket.name.toUpperCase()} (${nearbyTrinket.catLabel} • ${nearbyTrinket.value} ₣)`,
        style: 'ration',
      };
    } else if (nearbyMine) {
      if (this.isHoldingDefuse) {
        const pct = Math.round(this.defuseProgress * 100);
        prompt = {
          text: `HOLD [E] — SLOWLY UNSCREWING MINE FUSE (${pct}%)`,
          style: 'shovel',
        };
      } else {
        prompt = {
          text: `[HOLD E] SLOWLY DEFUSE MINE (${player.crouchAmount > 0.5 ? 'STEADY CROUCH' : 'CROUCH [C] FOR STEADY HANDS'})`,
          style: 'urgent',
        };
      }
    } else if (this.isNearCampTent(player.position) && (this.minesDefused > 0 || this.collectedIds.size > 0)) {
      prompt = {
        text: `[E] FINISH PATROL AT CAMP TENT (${this.minesDefused}/${this.mines.length} MINES • ${this.collectedIds.size}/${this.trinkets.length} TRINKETS)`,
        style: 'ration',
      };
    }

    const counts = this.getTrinketCategoryCounts();
    return {
      landmark: this.getCurrentLandmarkName(player.position),
      minesDefused: this.minesDefused,
      minesTotal: this.mines.length,
      watchesFound: counts.watch,
      watchesTotal: 4,
      cigarsFound: counts.cigar,
      cigarsTotal: 4,
      goldFound: counts.gold,
      goldTotal: 4,
      totalGoldValue: this.totalGoldValue,
      trinketsCollected: this.collectedIds.size,
      trinketsTotal: this.trinkets.length,
      isDefusing: this.isHoldingDefuse,
      defuseProgress: this.defuseProgress,
      nearestTrinketDist,
      prompt,
      bubbles,
      edgePings,
      inEarshot,
      chatLog: this.chatLog,
    };
  }

  _explodeCampaignMine(mine, player) {
    mine.state = 'exploded';
    mine.triggeredTimer = -1;
    mine.group.visible = false;
    mine.scorch.visible = true;
    this.minesExploded += 1;
    if (this.defuseTarget === mine) {
      this.defuseTarget = null;
      this.defuseProgress = 0;
    }

    this.effects.spawnExplosionVisual(mine.pos.clone());
    this.sound.playExplosion(0.95);
    player.addExplosionShake(1.1);

    const dist = Math.hypot(player.position.x - mine.pos.x, player.position.z - mine.pos.z);
    if (dist < 4.6) {
      const dmg = Math.round(58 * Math.max(0.25, 1 - dist / 4.6));
      player.takeDamage(dmg);
      this.sound.playPlayerHurt();
      if (!player.alive) {
        // Gentle Big Walk recovery: squad drags you back to Base Camp keeping all your trinkets!
        player.alive = true;
        player.hp = 85;
        player.position.copy(this.spawnPos);
        player.feetY = this.spawnPos.y;
        player.currentFloorY = this.spawnPos.y;
        if (this.callbacks.onMineWarning) {
          this.callbacks.onMineWarning('Your squad pulled you back to Base Camp — watch your step around red mine stakes!');
        }
      }
    }
  }

  getTrinketCategoryCounts() {
    let watch = 0;
    let cigar = 0;
    let gold = 0;
    for (const t of this.trinkets) {
      if (!t.collected) continue;
      if (t.category === 'watch') watch++;
      else if (t.category === 'cigar') cigar++;
      else if (t.category === 'gold') gold++;
    }
    return { watch, cigar, gold };
  }

  // Co-Op WebRTC Sync Hooks: reflect mines defused, trinkets found & proximity chat from real friends!
  applyRemoteMineDefused(mineId, byName) {
    const m = this.mines.find((x) => x.id === mineId);
    if (!m || m.state !== 'armed') return;
    m.state = 'defused';
    m.defuseProgress = 1;
    m.hornsGroup.visible = false;
    m.dangerPlate.visible = false;
    m.stakeFlagRed.visible = false;
    m.stakeFlagGreen.visible = true;
    this.minesDefused += 1;
    this.sound.playDefuseComplete();
    this._pushChatLog(byName, `Defused mine on ${m.area}!`, 'CO-OP', 1.0, false);
    this._check100Percent();
  }

  applyRemoteTrinketCollected(trinketId, byName) {
    const t = this.trinkets.find((x) => x.id === trinketId);
    if (!t || t.collected) return;
    t.collected = true;
    t.group.visible = false;
    this.collectedIds.add(t.id);
    this.totalGoldValue += t.value;
    this.sound.playTrinketPickup(t.category);
    this._pushChatLog(byName, `Collected ${t.name} (+${t.value} ₣)!`, 'CO-OP', 1.0, false);
    this._check100Percent();
  }

  addRemoteProximityChat(name, text, remotePos, playerPos, camera) {
    const dist = Math.hypot(remotePos.x - playerPos.x, remotePos.z - playerPos.z);
    if (dist > 38) return; // True spatial proximity hearing limit!
    const clarity = THREE.MathUtils.clamp(1 - dist / 38, 0.2, 1.0);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const toVec = new THREE.Vector3(remotePos.x - playerPos.x, 0, remotePos.z - playerPos.z).normalize();
    const pan = THREE.MathUtils.clamp(toVec.dot(camRight), -0.92, 0.92);
    this.sound.playProximityVoice(pan, clarity, 238, 4);
    const tag = dist < 10 ? `${Math.round(dist)}m` : `${Math.round(dist)}m • co-op`;
    this._pushChatLog(name, text, tag, clarity, false);
  }

  getJournalEntries() {
    return this.trinkets.map((t) => ({
      id: t.id,
      category: t.category,
      catLabel: t.catLabel,
      name: t.name,
      value: t.value,
      landmark: t.landmark,
      note: t.note,
      collected: t.collected,
    }));
  }
}
