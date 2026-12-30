import * as THREE from 'three';
import { TRENCH, TUNNEL } from './constants.js';

function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Compute terrain height across No Man's Land (between Z = -12.6 and Z = +12.6)
export function getNoMansLandHeight(x, z) {
  const craters = [
    { x: -5.4, z: -2.5, r: 2.9, d: 0.72 },
    { x: 4.8, z: 2.2, r: 3.1, d: 0.76 },
    { x: -0.6, z: 0.4, r: 3.4, d: 0.85 },
    { x: -7.8, z: 4.5, r: 2.4, d: 0.55 },
    { x: 7.4, z: -4.2, r: 2.8, d: 0.68 },
    { x: 1.5, z: -6.4, r: 2.3, d: 0.52 },
    { x: -3.2, z: 6.2, r: 2.2, d: 0.48 },
    { x: 13.0, z: -1.0, r: 4.2, d: 0.95 },
    { x: -13.5, z: 1.8, r: 4.0, d: 0.9 },
  ];

  let y = Math.sin(x * 0.27) * Math.cos(z * 0.24) * 0.22 + Math.sin(x * 0.65 + z * 0.4) * 0.08;

  for (const c of craters) {
    const dx = x - c.x;
    const dz = z - c.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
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

  // Blend smoothly up toward parapet berms near Z = ±12.5
  const absZ = Math.abs(z);
  if (absZ > 10.6 && absZ < 13.0) {
    const f = (absZ - 10.6) / 2.4;
    y = y * (1 - f) + 0.12 * f;
  }

  // Gently mound a shallow WW1 "Russian sap" mud ridge over BOTH flat underground tunnel roofs (|Z| = 3.15..12.65)
  // with a clean flat crest wider than the tunnel ceiling so zero dark timber/roof corners ever poke through!
  if (absZ >= TUNNEL.ROOF_END_Z - 0.2 && absZ <= 12.65) {
    const dxRidge = Math.abs(x - TUNNEL.X);
    if (dxRidge < 2.55) {
      const flatHalf = 0.96;
      const fX =
        dxRidge <= flatHalf
          ? 1.0
          : Math.cos(((dxRidge - flatHalf) / (2.55 - flatHalf)) * Math.PI * 0.5);
      const endFade = Math.min(1, (absZ - (TUNNEL.ROOF_END_Z - 0.2)) / 0.55, (12.65 - absZ) / 0.5);
      const ridgeTarget = 0.36;
      const blend = fX * fX * Math.max(0, endFade);
      y = y * (1 - blend) + Math.max(y, ridgeTarget) * blend;
    }
  }

  // Carve genuine sunken crater rims around BOTH open-sky Forward Sap foxholes (just ~6.5 ft apart in mid-No Man's Land!)
  for (const sapSign of [1, -1]) {
    const sdx = x - TUNNEL.X;
    const sdz = z - sapSign * (TUNNEL.END_Z + 0.85);
    const sapDist = Math.hypot(sdx * 1.15, sdz * 0.9);
    if (sapDist < 2.05) {
      const t = sapDist / 2.05;
      y -= 0.42 * Math.cos(t * Math.PI * 0.5);
    }
  }

  return y;
}

export function buildWorld(scene, textures, assets = null) {
  const rand = mulberry32(191704);
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  // Solid colliders for raycasts & bullet occlusion
  const solidColliders = [];
  const registerSolid = (mesh, materialTag = 'dirt') => {
    mesh.userData.solid = true;
    mesh.userData.surface = materialTag;
    solidColliders.push(mesh);
    return mesh;
  };
  const unregisterSolid = (mesh) => {
    const idx = solidColliders.indexOf(mesh);
    if (idx !== -1) solidColliders.splice(idx, 1);
  };

  // Tracked destructible defenses (sandbag merlons, timber shields, steel plates, wire stakes)
  const destructibles = [];
  // Tracked No Man's Land mine lines (shootable, grenade-triggerable, step-triggered!)
  const landmines = [];
  // Tracked diggable dirt plugs inside the Home trench (left wing, right wing, 3 rear foxholes, flat sap)
  const digBlocks = [];
  // Player-shoveled custom earth cover mounds
  const dugMounds = [];
  // Defense-mode raised gun platforms & mounted heavy MG emplacements
  const mgNests = [];
  const mgSleeveMaterials = [];
  const homeSillPacks = [];
  let defenseModeActive = false;

  // Dynamic Home trench & dual forward sap expansion state
  const expansion = {
    leftStage: 0,         // 0..3 (each expands minX by ~1.28m)
    rightStage: 0,        // 0..3 (each expands maxX by ~1.28m)
    tunnelStage: 0,       // 0..5 (Home flat sap reaching Z = +1.35)
    enemyTunnelStage: 0,  // 0..5 (Enemy flat sap reaching Z = -1.35 — ~6.5 ft from Home sap!)
    alcoves: [
      { id: 'alcove_0', label: 'LEFT REAR FOXHOLE', xMin: -6.1, xMax: -3.5, stage: 0, maxStage: 1 },
      { id: 'alcove_1', label: 'CENTER REAR FOXHOLE', xMin: 0.3, xMax: 2.9, stage: 0, maxStage: 1 },
      { id: 'alcove_2', label: 'RIGHT REAR FOXHOLE', xMin: 4.5, xMax: 7.1, stage: 0, maxStage: 1 },
    ],
    totalScoops: 0,
  };

  // Materials
  const mudMat = new THREE.MeshStandardMaterial({
    map: textures.mud,
    roughness: 0.94,
    metalness: 0.04,
  });

  const mudWallMat = new THREE.MeshStandardMaterial({
    map: textures.mud,
    color: 0x8d7d6a,
    roughness: 0.96,
    metalness: 0.02,
  });

  const digDirtMat = new THREE.MeshStandardMaterial({
    map: textures.mud,
    color: 0xa48868, // Warm earth/clay tone so diggable trench expansion walls stand out clearly!
    roughness: 0.94,
    metalness: 0.02,
  });

  const sandbagMat = new THREE.MeshStandardMaterial({
    map: textures.sandbag,
    roughness: 0.92,
    metalness: 0.02,
  });

  const sandbagDarkMat = new THREE.MeshStandardMaterial({
    map: textures.sandbag,
    color: 0xc2b69e,
    roughness: 0.94,
    metalness: 0.02,
  });

  const corrugatedMat = new THREE.MeshStandardMaterial({
    map: textures.corrugated,
    roughness: 0.72,
    metalness: 0.42,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    roughness: 0.88,
    metalness: 0.04,
  });

  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: textures.wood,
    color: 0x7b6a58,
    roughness: 0.92,
    metalness: 0.04,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4045,
    roughness: 0.55,
    metalness: 0.72,
  });

  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.crate,
    roughness: 0.85,
    metalness: 0.05,
  });

  const wireMat = new THREE.MeshStandardMaterial({
    color: 0x2e2a27,
    roughness: 0.65,
    metalness: 0.65,
  });

  // Bind real photoscanned CC0 Poly Haven PBR texture sets (Albedo + Normal + Roughness)!
  if (assets) {
    assets.bindPBRMaterial(mudMat, 'mud', { repeatX: 16, repeatY: 11, normalScale: 1.2, roughness: 0.92, tint: 0xa99e8e });
    assets.bindPBRMaterial(mudWallMat, 'mud', { repeatX: 12, repeatY: 4, normalScale: 1.0, roughness: 0.96, tint: 0x8e8070 });
    assets.bindPBRMaterial(digDirtMat, 'mud', { repeatX: 2, repeatY: 2, normalScale: 1.15, roughness: 0.94, tint: 0xb69874 });
    assets.bindPBRMaterial(sandbagMat, 'sandbag', { repeatX: 1, repeatY: 1, normalScale: 1.1, roughness: 0.95, tint: 0xb8a584 });
    assets.bindPBRMaterial(sandbagDarkMat, 'sandbag', { repeatX: 1, repeatY: 1, normalScale: 1.1, roughness: 0.96, tint: 0x9c8b6e });
    assets.bindPBRMaterial(corrugatedMat, 'iron', { repeatX: 4, repeatY: 1, normalScale: 1.25, roughness: 0.86, tint: 0xb5aba0 });
    assets.bindPBRMaterial(woodMat, 'planks', { repeatX: 3, repeatY: 2, normalScale: 1.05, roughness: 0.9, tint: 0xb69e82 });
    assets.bindPBRMaterial(darkWoodMat, 'planks', { repeatX: 2, repeatY: 2, normalScale: 1.0, roughness: 0.92, tint: 0x7e6b56 });
  }

  // Track prop anchors to seamlessly upgrade into real photoscanned GLTF 3D models once loaded!
  const gltfLanternMounts = [];
  const gltfCrateMounts = [];
  const gltfTreeMounts = [];

  // =========================================================
  // 1. SKY DOME, FOG, AND LIGHTING
  // =========================================================
  scene.fog = new THREE.FogExp2(0x7c7d78, 0.0125);

  const skyGeo = new THREE.SphereGeometry(140, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: textures.sky,
    side: THREE.BackSide,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  worldGroup.add(skyDome);

  const hemiLight = new THREE.HemisphereLight(0xd2dde6, 0x625342, 1.45);
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0x888d90, 0.42);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xfff0d4, 1.85);
  dirLight.position.set(16, 28, 16);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 4;
  dirLight.shadow.camera.far = 75;
  const d = 26;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.0007;
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0xdde8f2, 0.72);
  rimLight.position.set(-10, 16, -26);
  scene.add(rimLight);

  // =========================================================
  // 2. NO MAN'S LAND TERRAIN & OUTER EARTHWORKS
  // =========================================================
  const nmlGeo = new THREE.PlaneGeometry(60, 25.4, 96, 48);
  nmlGeo.rotateX(-Math.PI / 2);
  const posAttr = nmlGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    let y = getNoMansLandHeight(x, z);
    // Cleanly open BOTH Forward Sap Foxhole pits in mid-No Man's Land (just a few feet apart!)
    const absZ = Math.abs(z);
    if (
      Math.abs(x - TUNNEL.X) < TUNNEL.HALF_W + 0.14 &&
      absZ >= TUNNEL.END_Z - 0.18 &&
      absZ <= TUNNEL.ROOF_END_Z - 0.05
    ) {
      y = TRENCH.FLOOR_Y - 0.08;
    }
    posAttr.setY(i, y);
  }
  nmlGeo.computeVertexNormals();
  const nmlMesh = new THREE.Mesh(nmlGeo, mudMat);
  nmlMesh.receiveShadow = true;
  registerSolid(nmlMesh, 'dirt');
  worldGroup.add(nmlMesh);

  // Water puddles inside major craters
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x2b3130,
    roughness: 0.14,
    metalness: 0.35,
    transparent: true,
    opacity: 0.85,
  });
  const puddleCoords = [
    { x: -1.7, z: 0.2, r: 1.55, y: -0.52 },
    { x: -5.4, z: -2.5, r: 1.5, y: -0.48 },
    { x: 4.8, z: 2.2, r: 1.6, y: -0.49 },
    { x: 7.4, z: -4.2, r: 1.25, y: -0.45 },
  ];
  for (const p of puddleCoords) {
    const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r, 18), puddleMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(p.x, p.y, p.z);
    disc.receiveShadow = true;
    worldGroup.add(disc);
  }

  const createGroundSlab = (w, dLen, x, y, z) => {
    const g = new THREE.BoxGeometry(w, 1.2, dLen);
    const m = new THREE.Mesh(g, mudWallMat);
    m.position.set(x, y - 0.6, z);
    m.receiveShadow = true;
    worldGroup.add(m);
    return m;
  };
  // Behind Allied trench (leaving clearance for rear alcoves up to Z = 17.85!)
  createGroundSlab(74, 30, 0, 0.25, 32.9);
  // Behind Enemy trench
  createGroundSlab(74, 32, 0, 0.25, -32.1);
  // Outer flank earthworks beyond the fully-dug Allied trench (±12.5) and Enemy trench (±8.7)
  registerSolid(createGroundSlab(24, 10, -24.5, 0.28, 15.2), 'dirt');
  registerSolid(createGroundSlab(24, 10, 24.5, 0.28, 15.2), 'dirt');
  registerSolid(createGroundSlab(24, 10, -20.6, 0.28, -14.6), 'dirt');
  registerSolid(createGroundSlab(24, 10, 20.6, 0.28, -14.6), 'dirt');

  // =========================================================
  // 3. DESTRUCTIBLE DEFENSE & SANDBAG BUILDERS
  // =========================================================
  const sandbagGeo = new THREE.BoxGeometry(0.68, 0.22, 0.36);
  const lanterns = [];

  function registerDestructible({ id, label, side, surface, maxHp, collider, visualMeshes, center }) {
    const def = {
      id,
      label,
      side, // 'allies' | 'central' | 'neutral'
      surface,
      hp: maxHp,
      maxHp,
      destroyed: false,
      collider,
      visualMeshes,
      center: center.clone(),
    };
    if (collider) {
      collider.userData.destructible = def;
    }
    destructibles.push(def);
    return def;
  }

  function buildSandbagWall(xStart, xEnd, zCenter, yBottom, yTop, seedOffset, destructibleOpts = null) {
    const width = xEnd - xStart;
    if (width <= 0.1) return null;

    const coreH = yTop - yBottom;
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(width, coreH, 0.62),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    core.position.set((xStart + xEnd) / 2, yBottom + coreH / 2, zCenter);
    registerSolid(core, 'sandbag');
    worldGroup.add(core);

    const bagMeshes = [];
    const rowH = 0.205;
    const rows = Math.max(1, Math.round(coreH / rowH));
    for (let r = 0; r < rows; r++) {
      const y = yBottom + (r + 0.5) * (coreH / rows);
      const stagger = (r % 2) * 0.32;
      for (let x = xStart + 0.32 - stagger * 0.5; x < xEnd - 0.1; x += 0.66) {
        const clampedX = Math.max(xStart + 0.24, Math.min(xEnd - 0.24, x));
        for (const zRow of [-0.14, 0.14]) {
          const bag = new THREE.Mesh(
            sandbagGeo,
            (r + Math.floor(x * 3) + seedOffset) % 3 === 0 ? sandbagDarkMat : sandbagMat
          );
          bag.position.set(
            clampedX + (rand() - 0.5) * 0.04,
            y + (rand() - 0.5) * 0.015,
            zCenter + zRow + (rand() - 0.5) * 0.04
          );
          bag.rotation.set(
            (rand() - 0.5) * 0.06,
            (rand() - 0.5) * 0.12,
            (rand() - 0.5) * 0.05
          );
          bag.scale.set(0.94 + rand() * 0.12, 0.94 + rand() * 0.12, 0.95 + rand() * 0.1);
          bag.castShadow = true;
          bag.receiveShadow = true;
          bag.userData.rowIndex = r;
          bag.userData.totalRows = rows;
          worldGroup.add(bag);
          bagMeshes.push(bag);
        }
      }
    }

    if (destructibleOpts) {
      return registerDestructible({
        id: destructibleOpts.id,
        label: destructibleOpts.label || 'Sandbag Parapet',
        side: destructibleOpts.side,
        surface: 'sandbag',
        maxHp: destructibleOpts.maxHp || 100,
        collider: core,
        visualMeshes: bagMeshes,
        center: core.position,
      });
    }
    return null;
  }

  // Build destructible timber gun-shield with firing slit across an embrasure
  function buildTimberShield(xCenter, zCenter, side, idx) {
    const meshes = [];
    const yBase = TRENCH.SILL_Y;
    // Left plank, right plank, and top lintel creating a narrow firing loophole!
    const plankL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.09), darkWoodMat);
    plankL.position.set(xCenter - 0.44, yBase + 0.27, zCenter);
    plankL.castShadow = true;
    plankL.receiveShadow = true;
    worldGroup.add(plankL);
    meshes.push(plankL);

    const plankR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.09), darkWoodMat);
    plankR.position.set(xCenter + 0.44, yBase + 0.27, zCenter);
    plankR.castShadow = true;
    plankR.receiveShadow = true;
    worldGroup.add(plankR);
    meshes.push(plankR);

    const topBoard = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.17, 0.1), woodMat);
    topBoard.position.set(xCenter, yBase + 0.52, zCenter);
    topBoard.castShadow = true;
    topBoard.receiveShadow = true;
    worldGroup.add(topBoard);
    meshes.push(topBoard);

    // Solid collider spanning the wooden frame (leaves central firing slit open!)
    const colL = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.56, 0.14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    colL.position.set(xCenter - 0.44, yBase + 0.28, zCenter);
    registerSolid(colL, 'wood');
    worldGroup.add(colL);

    const colR = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.56, 0.14),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    colR.position.set(xCenter + 0.44, yBase + 0.28, zCenter);
    registerSolid(colR, 'wood');
    worldGroup.add(colR);

    const def = registerDestructible({
      id: `timber_shield_${side > 0 ? 'a' : 'e'}_${idx}`,
      label: 'Timber Loophole Shield',
      side: side > 0 ? 'allies' : 'central',
      surface: 'wood',
      maxHp: 68,
      collider: colL,
      visualMeshes: meshes,
      center: new THREE.Vector3(xCenter, yBase + 0.3, zCenter),
    });
    def.extraColliders = [colR];
    colR.userData.destructible = def;
  }

  // Tracked cigarette ration groups & opposing flag material so choosing U.S. vs German swaps both trenches cleanly!
  const rationGroups = {
    homeLucky: [],
    homeGerman: [],
    enemyLucky: [],
    enemyGerman: [],
  };

  // =========================================================
  // 4. CIGARETTE RATION PROP BUILDER (LUCKY STRIKE & GERMAN)
  // =========================================================
  function buildCigaretteRation(pos, brand, yaw = 0) {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const tex = brand === 'lucky' ? textures.luckyStrike : textures.germanCigs;
    const sideColor = brand === 'lucky' ? 0x1e442b : 0xd5c59f;
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.08 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: sideColor, roughness: 0.72 });
    const packMaterials = [edgeMat, edgeMat, edgeMat, edgeMat, faceMat, faceMat];

    // Standing main ration pack (slightly oversized for great FPS readability!)
    const pack1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.065), packMaterials);
    pack1.position.set(-0.08, 0.11, 0);
    pack1.rotation.y = 0.28;
    pack1.castShadow = true;
    group.add(pack1);

    // Second pack lying flat beside it
    const pack2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.065), packMaterials);
    pack2.position.set(0.11, 0.033, 0.04);
    pack2.rotation.x = -Math.PI / 2;
    pack2.rotation.z = -0.35;
    pack2.castShadow = true;
    group.add(pack2);

    // Rolled cigarettes sticking out & resting beside the packs
    const paperMat = new THREE.MeshStandardMaterial({ color: 0xf4efe1, roughness: 0.9 });
    const filterMat = new THREE.MeshStandardMaterial({ color: 0xc29356, roughness: 0.85 });
    const cigOffsets = [
      { x: -0.05, y: 0.235, z: 0.0, rx: 0.08, rz: -0.1 },
      { x: -0.09, y: 0.23, z: -0.01, rx: -0.06, rz: 0.12 },
      { x: 0.02, y: 0.014, z: 0.15, rx: Math.PI / 2, rz: 0.72 },
      { x: 0.06, y: 0.014, z: 0.17, rx: Math.PI / 2, rz: 0.95 },
    ];
    for (const co of cigOffsets) {
      const cig = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 7), paperMat);
      cig.add(body);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.024, 7), filterMat);
      tip.position.y = -0.044;
      cig.add(tip);
      cig.position.set(co.x, co.y, co.z);
      cig.rotation.set(co.rx, 0, co.rz);
      group.add(cig);
    }

    // Dented tin trench mug next to the smokes
    const tinMat = new THREE.MeshStandardMaterial({ color: 0x62676a, roughness: 0.45, metalness: 0.7 });
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.13, 12), tinMat);
    mug.position.set(0.26, 0.065, -0.05);
    mug.castShadow = true;
    group.add(mug);

    // Small vintage matchbox
    const matchbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.028, 0.055),
      new THREE.MeshStandardMaterial({ color: brand === 'lucky' ? 0x8f3422 : 0x2f3b4a, roughness: 0.8 })
    );
    matchbox.position.set(-0.22, 0.014, 0.09);
    matchbox.rotation.y = 0.4;
    group.add(matchbox);

    worldGroup.add(group);
    return group;
  }

  // =========================================================
  // 5. BUILD BOTH TRENCHES (EXPANDABLE ALLIED + DESTRUCTIBLE DEFENSES)
  // =========================================================
  function buildTrench(side) {
    const isAllied = side > 0;
    const frontZ = side * 13.0;
    const stepBackZ = side * 14.15;
    const rearZ = side * 16.1;
    const halfW = isAllied ? TRENCH.EXPANDED_HALF_WIDTH : TRENCH.HALF_WIDTH;
    const trenchLen = halfW * 2;
    const floorY = TRENCH.FLOOR_Y;
    const stepY = TRENCH.STEP_Y;

    // 1. Deep trench muddy floor & duckboards
    const floorBase = new THREE.Mesh(new THREE.BoxGeometry(trenchLen + 0.8, 0.2, 5.4), mudWallMat);
    floorBase.position.set(0, floorY - 0.1, side * 15.3);
    floorBase.receiveShadow = true;
    registerSolid(floorBase, 'dirt');
    worldGroup.add(floorBase);

    // Duckboards along core sector + rough mud/planks inside expandable wings
    const walkwayZ = side * 15.12;
    for (let x = -halfW + 0.35; x <= halfW - 0.35; x += 0.38) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 1.45), woodMat);
      slat.position.set(x, floorY + 0.025, walkwayZ + (rand() - 0.5) * 0.04);
      slat.rotation.y = (rand() - 0.5) * 0.04;
      slat.receiveShadow = true;
      worldGroup.add(slat);
    }
    for (const rz of [-0.52, 0.52]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(trenchLen, 0.05, 0.1), darkWoodMat);
      rail.position.set(0, floorY + 0.01, walkwayZ + rz);
      worldGroup.add(rail);
    }

    // 2. Raised Firing Step along front wall (BOTH trenches leave a clean sap portal bay at X = +1.6!)
    const stepCenterZ = (frontZ + stepBackZ) / 2;
    const stepH = stepY - floorY;
    const tMinX = TUNNEL.X - TUNNEL.HALF_W;
    const tMaxX = TUNNEL.X + TUNNEL.HALF_W;
    const stepSpans = [
      [-halfW, tMinX],
      [tMaxX, halfW],
    ];
    for (const [x0, x1] of stepSpans) {
      const w = x1 - x0;
      const cx = (x0 + x1) / 2;
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(w, stepH, 1.15), woodMat);
      stepMesh.position.set(cx, floorY + stepH / 2, stepCenterZ);
      stepMesh.castShadow = true;
      stepMesh.receiveShadow = true;
      registerSolid(stepMesh, 'wood');
      worldGroup.add(stepMesh);

      const stepLip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.14), darkWoodMat);
      stepLip.position.set(cx, stepY - 0.02, stepBackZ - side * 0.06);
      worldGroup.add(stepLip);
    }

    // 3. Front trench revetment wall (BOTH trenches open into a braced Forward Sap Entrance!)
    const wallH = 1.72;
    const wallSpans = [
      [-halfW - 0.2, tMinX],
      [tMaxX, halfW + 0.2],
    ];
    for (const [x0, x1] of wallSpans) {
      const w = x1 - x0;
      const fw = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, 0.18), corrugatedMat);
      fw.position.set((x0 + x1) / 2, floorY + wallH / 2, frontZ - side * 0.09);
      fw.receiveShadow = true;
      registerSolid(fw, 'metal');
      worldGroup.add(fw);
    }

    // === HANDCRAFTED FORWARD SAP ENTRANCE ON BOTH TRENCHES (Timber Canopy, Sandbag Roof, Lantern & Sign!) ===
    {
      const sapGroup = new THREE.Group();
      worldGroup.add(sapGroup);

      // Stepped-out heavy oak vestibule frame protruding cleanly into the firing-step bay
      for (const px of [tMinX - 0.06, tMaxX + 0.06]) {
        for (const pz of [frontZ - side * 0.08, frontZ + side * 0.92]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.88, 0.18), darkWoodMat);
          post.position.set(px, floorY + 0.94, pz);
          post.castShadow = true;
          post.receiveShadow = true;
          sapGroup.add(post);
        }
        // Angled knee-braces supporting the canopy overhead
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.12), darkWoodMat);
        brace.position.set(px + (px < TUNNEL.X ? 0.18 : -0.18), floorY + 1.56, frontZ + side * 0.92);
        brace.rotation.z = px < TUNNEL.X ? -0.68 : 0.68;
        sapGroup.add(brace);

        // Timber plank side-cheeks lining the entry bay
        const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.82, 1.05), woodMat);
        cheek.position.set(px + (px < TUNNEL.X ? -0.04 : 0.04), floorY + 0.9, frontZ + side * 0.42);
        cheek.receiveShadow = true;
        sapGroup.add(cheek);
      }

      // Corrugated iron & heavy timber blast roof over the sap entrance
      const lintelFront = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL.HALF_W * 2 + 0.36, 0.22, 0.24), darkWoodMat);
      lintelFront.position.set(TUNNEL.X, floorY + 1.84, frontZ + side * 0.92);
      lintelFront.castShadow = true;
      sapGroup.add(lintelFront);

      const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL.HALF_W * 2 + 0.34, 0.14, 1.18), darkWoodMat);
      canopyRoof.position.set(TUNNEL.X, floorY + 1.92, frontZ + side * 0.42);
      canopyRoof.castShadow = true;
      canopyRoof.receiveShadow = true;
      sapGroup.add(canopyRoof);

      // Stacked sandbags reinforcing the top of the sap canopy roof!
      for (let bx = tMinX + 0.16; bx <= tMaxX - 0.16; bx += 0.48) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.72), sandbagMat);
        bag.position.set(bx, floorY + 2.04, frontZ + side * 0.44);
        bag.rotation.y = (rand() - 0.5) * 0.15;
        bag.castShadow = true;
        bag.receiveShadow = true;
        sapGroup.add(bag);
      }

      // Flat duckboard planks leading straight into the sap mouth (ZERO ramps!)
      for (let s = 0; s < 3; s++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(TUNNEL.HALF_W * 2 - 0.16, 0.05, 0.28), woodMat);
        slat.position.set(TUNNEL.X, floorY + 0.025, frontZ + side * (0.78 - s * 0.36));
        slat.receiveShadow = true;
        sapGroup.add(slat);
      }

      // Hanging brass-cage mine lantern on a short chain under the sap lintel!
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 5), wireMat);
      chain.position.set(tMinX + 0.26, floorY + 1.66, frontZ + side * 0.82);
      sapGroup.add(chain);

      const cageLantern = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.08, 0.2, 8),
        new THREE.MeshStandardMaterial({
          color: 0xffd185,
          emissive: 0xff9a34,
          emissiveIntensity: 1.9,
          roughness: 0.25,
        })
      );
      cageLantern.position.set(tMinX + 0.26, floorY + 1.48, frontZ + side * 0.82);
      sapGroup.add(cageLantern);

      const workLight = new THREE.PointLight(0xffad52, isAllied ? 3.2 : 2.2, 9.5, 1.4);
      workLight.position.set(tMinX + 0.28, floorY + 1.44, frontZ + side * 0.72);
      worldGroup.add(workLight);
      lanterns.push({ light: workLight, baseIntensity: workLight.intensity, phase: isAllied ? 2.1 : 5.4 });

      // Propped sapper's wooden pickaxe leaning against the right portal post!
      const pickGroup = new THREE.Group();
      pickGroup.position.set(tMaxX - 0.08, floorY + 0.48, frontZ + side * 0.98);
      pickGroup.rotation.set(-side * 0.14, 0.25, 0.18);
      const pickHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.95, 7), woodMat);
      pickGroup.add(pickHandle);
      const pickHead = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.045), steelMat);
      pickHead.position.y = 0.42;
      pickGroup.add(pickHead);
      sapGroup.add(pickGroup);

      // Weathered wooden "FORWARD SAP ▲" placard nailed cleanly onto the canopy beam
      if (textures.tunnelSign) {
        const signMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(1.32, 0.42),
          new THREE.MeshStandardMaterial({ map: textures.tunnelSign, roughness: 0.85 })
        );
        signMesh.position.set(TUNNEL.X, floorY + 1.84, frontZ + side * 1.05);
        if (!isAllied) signMesh.rotation.y = Math.PI;
        sapGroup.add(signMesh);
      }
    }

    // Rear wall: For Allied trench, leave 3 open alcove slots along Z = 16.1 so digging reveals real recessed foxholes!
    const rearWallH = 2.15;
    if (isAllied) {
      const alcoveBounds = expansion.alcoves.map((a) => [a.xMin, a.xMax]);
      const segments = [];
      let cx = -halfW - 0.2;
      for (const [ax0, ax1] of alcoveBounds) {
        if (ax0 > cx + 0.1) segments.push([cx, ax0]);
        cx = ax1;
      }
      if (cx < halfW + 0.2) segments.push([cx, halfW + 0.2]);

      for (const [s0, s1] of segments) {
        const w = s1 - s0;
        const rw = new THREE.Mesh(new THREE.BoxGeometry(w, rearWallH, 0.25), corrugatedMat);
        rw.position.set((s0 + s1) / 2, floorY + rearWallH / 2, rearZ + 0.12);
        rw.receiveShadow = true;
        registerSolid(rw, 'metal');
        worldGroup.add(rw);
      }

      // Build the back & side walls of each recessed rear foxhole alcove (Z = 16.1 to 17.75)
      for (const alc of expansion.alcoves) {
        const aw = alc.xMax - alc.xMin;
        const midX = (alc.xMin + alc.xMax) / 2;
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(aw + 0.3, rearWallH, 0.25), darkWoodMat);
        backWall.position.set(midX, floorY + rearWallH / 2, TRENCH.ALLIED_ALCOVE_REAR_Z + 0.12);
        backWall.receiveShadow = true;
        registerSolid(backWall, 'wood');
        worldGroup.add(backWall);

        // Side walls of alcove
        for (const sx of [alc.xMin, alc.xMax]) {
          const sw = new THREE.Mesh(new THREE.BoxGeometry(0.2, rearWallH, 1.75), darkWoodMat);
          sw.position.set(sx, floorY + rearWallH / 2, (rearZ + TRENCH.ALLIED_ALCOVE_REAR_Z) / 2);
          registerSolid(sw, 'wood');
          worldGroup.add(sw);
        }

        // Timber lintel frame above alcove mouth
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(aw + 0.35, 0.2, 0.45), darkWoodMat);
        lintel.position.set(midX, 0.38, rearZ + 0.1);
        worldGroup.add(lintel);

        // Rear earthwork cap behind alcove
        buildSandbagWall(alc.xMin - 0.1, alc.xMax + 0.1, TRENCH.ALLIED_ALCOVE_REAR_Z + 0.42, 0.15, TRENCH.PARADOS_Y, 9);
      }

      // Rear parados sandbags along non-alcove segments
      for (const [s0, s1] of segments) {
        buildSandbagWall(s0, s1, rearZ + 0.45, 0.15, TRENCH.PARADOS_Y, 1);
      }
    } else {
      const rearWall = new THREE.Mesh(
        new THREE.BoxGeometry(trenchLen + 0.4, rearWallH, 0.25),
        corrugatedMat
      );
      rearWall.position.set(0, floorY + rearWallH / 2, rearZ + side * 0.12);
      rearWall.receiveShadow = true;
      registerSolid(rearWall, 'metal');
      worldGroup.add(rearWall);
      buildSandbagWall(-halfW, halfW, rearZ + side * 0.45, 0.15, TRENCH.PARADOS_Y, 2);
    }

    // Outer permanent end walls at ±halfW
    for (const endX of [-halfW, halfW]) {
      const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.3, 3.4), darkWoodMat);
      endWall.position.set(endX, floorY + 1.15, side * 14.55);
      endWall.castShadow = true;
      endWall.receiveShadow = true;
      registerSolid(endWall, 'wood');
      worldGroup.add(endWall);

      const endBags = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.72, 3.4), sandbagMat);
      endBags.position.set(endX + Math.sign(endX) * 0.2, 0.42, side * 14.55);
      endBags.castShadow = true;
      endBags.receiveShadow = true;
      registerSolid(endBags, 'sandbag');
      worldGroup.add(endBags);
    }

    // Timber upright revetment posts
    for (let x = -halfW; x <= halfW; x += 1.72) {
      const postF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.95, 0.14), darkWoodMat);
      postF.position.set(x, floorY + 0.96, frontZ - side * 0.02);
      postF.castShadow = true;
      worldGroup.add(postF);

      if (!isAllied || !expansion.alcoves.some((a) => x > a.xMin + 0.15 && x < a.xMax - 0.15)) {
        const postR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.25, 0.14), darkWoodMat);
        postR.position.set(x, floorY + 1.1, rearZ + side * 0.02);
        postR.castShadow = true;
        worldGroup.add(postR);
      }
    }

    // 4. SANDBAG PARAPET WITH DESTRUCTIBLE UPPER MERLONS
    const parapetZ = frontZ - side * 0.42;
    // Continuous base sandbag sill up to SILL_Y (+0.34) — solid indestructible earth base
    buildSandbagWall(-halfW - 0.3, halfW + 0.3, parapetZ, -0.06, TRENCH.SILL_Y, isAllied ? 3 : 7);

    // Tall merlon stacks between firing slots — EVERY MERLON IS DESTRUCTIBLE!
    const slots = isAllied ? TRENCH.EXPANDED_SLOTS_X : TRENCH.SLOTS_X;
    const halfSlot = TRENCH.SLOT_WIDTH / 2;
    const intervals = [];
    let curX = -halfW - 0.3;
    for (const sx of slots) {
      const slotLeft = sx - halfSlot;
      const slotRight = sx + halfSlot;
      if (slotLeft > curX + 0.15) intervals.push([curX, slotLeft]);
      curX = slotRight;
    }
    if (curX < halfW + 0.3) intervals.push([curX, halfW + 0.3]);

    for (let i = 0; i < intervals.length; i++) {
      const [a, b] = intervals[i];
      buildSandbagWall(a, b, parapetZ, TRENCH.SILL_Y, TRENCH.MERLON_Y, i + (isAllied ? 10 : 20), {
        id: `merlon_${isAllied ? 'a' : 'e'}_${i}`,
        label: isAllied ? 'Allied Sandbag Merlon' : 'Enemy Sandbag Merlon',
        side: isAllied ? 'allies' : 'central',
        maxHp: 105,
      });
    }

    // Destructible Timber Loophole Shields across 3 firing bays on BOTH trenches!
    const shieldSlots = [-3.2, 0.0, 3.2];
    shieldSlots.forEach((sx, idx) => {
      buildTimberShield(sx, parapetZ - side * 0.04, side, idx);
    });

    // Destructible Steel Armor Trench Plates flanking inner bays
    for (const px of [-4.8, 4.8]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.62, 0.07), steelMat);
      plate.position.set(px, TRENCH.SILL_Y + 0.31, parapetZ - side * 0.34);
      plate.castShadow = true;
      plate.receiveShadow = true;
      registerSolid(plate, 'metal');
      worldGroup.add(plate);

      registerDestructible({
        id: `steel_plate_${isAllied ? 'a' : 'e'}_${px}`,
        label: 'Steel Trench Shield',
        side: isAllied ? 'allies' : 'central',
        surface: 'metal',
        maxHp: 135,
        collider: plate,
        visualMeshes: [plate],
        center: plate.position,
      });
    }

    // 5. TRENCH INTERIOR PROPS, DUGOUT, LANTERNS, AND CIGARETTE RATIONS!
    const dugoutX = isAllied ? -1.6 : 1.6;
    const dugoutFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 0.45), darkWoodMat);
    dugoutFrameL.position.set(dugoutX - 0.72, floorY + 0.95, rearZ - side * 0.1);
    worldGroup.add(dugoutFrameL);

    const dugoutFrameR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 0.45), darkWoodMat);
    dugoutFrameR.position.set(dugoutX + 0.72, floorY + 0.95, rearZ - side * 0.1);
    worldGroup.add(dugoutFrameR);

    const dugoutBeam = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.24, 0.55), darkWoodMat);
    dugoutBeam.position.set(dugoutX, floorY + 1.85, rearZ - side * 0.12);
    dugoutBeam.castShadow = true;
    worldGroup.add(dugoutBeam);

    const dugoutVoid = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.75),
      new THREE.MeshBasicMaterial({ color: 0x100d0a })
    );
    dugoutVoid.position.set(dugoutX, floorY + 0.88, rearZ - side * 0.02);
    if (!isAllied) dugoutVoid.rotation.y = Math.PI;
    worldGroup.add(dugoutVoid);

    // Warm flickering trench lanterns — positioned strictly on solid rear wall pillars, NEVER on foxholes!
    const lanternSpots = isAllied
      ? [
          new THREE.Vector3(-7.3, floorY + 1.42, rearZ - 0.24),
          new THREE.Vector3(-2.9, floorY + 1.42, rearZ - 0.24),
          new THREE.Vector3(dugoutX + 0.95, floorY + 1.45, rearZ - 0.24),
          new THREE.Vector3(3.7, floorY + 1.42, rearZ - 0.24),
          new THREE.Vector3(7.7, floorY + 1.42, rearZ - 0.24),
          new THREE.Vector3(-10.4, floorY + 1.42, rearZ - 0.24),
          new THREE.Vector3(10.4, floorY + 1.42, rearZ - 0.24),
        ]
      : [
          new THREE.Vector3(dugoutX + 0.95, floorY + 1.45, rearZ + 0.32),
          new THREE.Vector3(-5.2, floorY + 1.42, rearZ + 0.34),
          new THREE.Vector3(5.6, floorY + 1.42, rearZ + 0.34),
        ];
    for (const lanternPos of lanternSpots) {
      const lanternHousing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.085, 0.21, 8),
        new THREE.MeshStandardMaterial({
          color: 0xffc67a,
          emissive: 0xff9838,
          emissiveIntensity: 1.7,
          roughness: 0.3,
        })
      );
      lanternHousing.position.copy(lanternPos);
      worldGroup.add(lanternHousing);

      const lanternLight = new THREE.PointLight(0xffad58, isAllied ? 3.1 : 2.1, 11, 1.5);
      lanternLight.position.copy(lanternPos);
      worldGroup.add(lanternLight);
      lanterns.push({ light: lanternLight, baseIntensity: lanternLight.intensity, phase: rand() * 10 });
      gltfLanternMounts.push({ pos: lanternPos.clone(), placeholder: lanternHousing });
    }

    // Ammo supply crates
    const crateSpots = [
      { x: -7.55, z: rearZ - side * 0.45, y: floorY + 0.26, rot: 0.18 },
      { x: 7.4, z: rearZ - side * 0.48, y: floorY + 0.26, rot: -0.24 },
      { x: 7.45, z: rearZ - side * 0.46, y: floorY + 0.72, rot: 0.12, scale: 0.76 },
    ];
    for (const cs of crateSpots) {
      const s = cs.scale || 1;
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.46 * s, 0.44 * s), crateMat);
      crate.position.set(cs.x, cs.y, cs.z);
      crate.rotation.y = cs.rot;
      crate.castShadow = true;
      crate.receiveShadow = true;
      worldGroup.add(crate);
      gltfCrateMounts.push({
        pos: new THREE.Vector3(cs.x, cs.y - 0.23 * s, cs.z),
        rot: cs.rot,
        height: 0.46 * s,
        kind: cs.scale ? 'ammoBox' : 'militaryCrate',
        placeholder: crate,
      });
    }

    // === DEDICATED RATION CRATE WITH PERIOD CIGARETTES IN EACH TRENCH (Swaps cleanly with U.S. vs German side!) ===
    if (isAllied) {
      const rationCrate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.52), crateMat);
      rationCrate.position.set(-0.25, floorY + 0.31, rearZ - 0.44);
      rationCrate.castShadow = true;
      rationCrate.receiveShadow = true;
      worldGroup.add(rationCrate);

      const cratePos = new THREE.Vector3(-0.25, floorY + 0.62, rearZ - 0.44);
      rationGroups.homeLucky.push(buildCigaretteRation(cratePos, 'lucky', Math.PI * 0.08));
      const gHomeCrate = buildCigaretteRation(cratePos, 'german', Math.PI * 0.08);
      gHomeCrate.visible = false;
      rationGroups.homeGerman.push(gHomeCrate);

      const makeSillPack = (tex, sideHex) => {
        const fMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
        const sMat = new THREE.MeshStandardMaterial({ color: sideHex, roughness: 0.75 });
        const p = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.19, 0.058),
          [sMat, sMat, sMat, sMat, fMat, fMat]
        );
        p.position.set(-0.58, TRENCH.SILL_Y + 0.095, parapetZ + 0.16);
        p.rotation.y = 0.35;
        p.castShadow = true;
        worldGroup.add(p);
        return p;
      };
      const luckySill = makeSillPack(textures.luckyStrike, 0x1e442b);
      rationGroups.homeLucky.push(luckySill);
      const gHomeSill = makeSillPack(textures.germanCigs, 0xd5c59f);
      gHomeSill.visible = false;
      rationGroups.homeGerman.push(gHomeSill);
      homeSillPacks.push(luckySill, gHomeSill);
    } else {
      const rationCrate = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.52), crateMat);
      rationCrate.position.set(0.25, floorY + 0.31, rearZ + 0.44);
      rationCrate.castShadow = true;
      rationCrate.receiveShadow = true;
      worldGroup.add(rationCrate);

      const eCratePos = new THREE.Vector3(0.25, floorY + 0.62, rearZ + 0.44);
      const eSillPos = new THREE.Vector3(0.55, TRENCH.SILL_Y + 0.01, parapetZ - 0.05);

      rationGroups.enemyGerman.push(buildCigaretteRation(eCratePos, 'german', Math.PI));
      rationGroups.enemyGerman.push(buildCigaretteRation(eSillPos, 'german', Math.PI * 0.94));

      const eLucky1 = buildCigaretteRation(eCratePos, 'lucky', Math.PI);
      const eLucky2 = buildCigaretteRation(eSillPos, 'lucky', Math.PI * 0.94);
      eLucky1.visible = false;
      eLucky2.visible = false;
      rationGroups.enemyLucky.push(eLucky1, eLucky2);
    }

    // Destructible overhead timber shelter beam on one corner
    const shelterX = isAllied ? 6.6 : -6.6;
    const roofTimber = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 2.2), darkWoodMat);
    roofTimber.position.set(shelterX, 0.72, rearZ - side * 0.9);
    roofTimber.castShadow = true;
    roofTimber.receiveShadow = true;
    registerSolid(roofTimber, 'wood');
    worldGroup.add(roofTimber);

    registerDestructible({
      id: `shelter_roof_${isAllied ? 'a' : 'e'}`,
      label: 'Timber Dugout Roof',
      side: isAllied ? 'allies' : 'central',
      surface: 'wood',
      maxHp: 120,
      collider: roofTimber,
      visualMeshes: [roofTimber],
      center: roofTimber.position,
    });
  }

  buildTrench(1);  // Allied Trench (+Z)
  buildTrench(-1); // Central Powers Trench (-Z)

  // =========================================================
  // 6. DIGGABLE EARTH PLUGS (WINGS, ALCOVES, & SAPPER TUNNEL TO ENEMY TRENCH!)
  // =========================================================
  function createDigBlock({ id, zone, stageIndex, label, x, y, z, w, h, dLen, maxScoops = 2 }) {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    // Main earth block + irregular mud chunks for natural hand-dug wall look
    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, dLen), digDirtMat);
    main.castShadow = true;
    main.receiveShadow = true;
    group.add(main);

    // Wooden shoring stakes framing the diggable dirt face
    const stakeGeo = new THREE.BoxGeometry(0.11, h * 0.92, 0.11);
    const s1 = new THREE.Mesh(stakeGeo, darkWoodMat);
    s1.position.set(-w * 0.42, 0, -dLen * 0.42);
    group.add(s1);
    const s2 = new THREE.Mesh(stakeGeo, darkWoodMat);
    s2.position.set(w * 0.42, 0, dLen * 0.42);
    group.add(s2);

    // Subtle bumpy dirt clod relief on exposed face
    for (let i = 0; i < 4; i++) {
      const clod = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.28 + rand() * 0.18, 0),
        digDirtMat
      );
      clod.position.set(
        (rand() - 0.5) * w * 0.7,
        (rand() - 0.5) * h * 0.65,
        (rand() - 0.5) * dLen * 0.7
      );
      clod.scale.set(1.1, 0.85, 1.1);
      group.add(clod);
    }

    worldGroup.add(group);

    // Solid bullet collider on the dirt plug
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, dLen),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    col.position.set(x, y, z);
    registerSolid(col, 'dirt');
    worldGroup.add(col);

    const block = {
      id,
      zone,       // 'left' | 'right' | 'tunnel' | 'alcove_0' | 'alcove_1' | 'alcove_2'
      stageIndex, // progressive order from trench outward
      label,
      scoopsLeft: maxScoops,
      maxScoops,
      dugOut: false,
      group,
      collider: col,
      center: new THREE.Vector3(x, y, z),
      origPos: new THREE.Vector3(x, y, z),
      dLen,
      w,
      baseScale: new THREE.Vector3(1, 1, 1),
    };
    digBlocks.push(block);
    return block;
  }

  // === BUILD SYMMETRIC 100% FLAT UNDERGROUND FORWARD SAPS FOR BOTH SIDES (Emerging ~6.5 ft apart!) ===
  {
    const tx = TUNNEL.X;
    const hw = TUNNEL.HALF_W;
    const floorY = TUNNEL.FLOOR_Y; // -1.65 (exact same flat floor as the trenches!)
    const ceilY = TUNNEL.CEILING_Y; // +0.16 (1.81m clean standing headroom!)
    const shaftH = ceilY - floorY;
    const shaftLen = TUNNEL.START_Z - TUNNEL.END_Z; // 11.65m per side (Z = ±13.0 -> ±1.35!)
    const roofEndZ = TUNNEL.ROOF_END_Z; // ±3.35

    const tunnelEarthMat = new THREE.MeshStandardMaterial({
      map: textures.mud,
      color: 0x5c4a38,
      roughness: 0.96,
    });

    function buildSapShaft(side) {
      const isHome = side > 0;
      const startZ = side * TUNNEL.START_Z;
      const endZ = side * TUNNEL.END_Z;
      const midZ = (startZ + endZ) / 2;

      // Continuous 100% FLAT floor straight from trench into the mid-field sap foxhole!
      const tFloor = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.24, 0.18, shaftLen + 0.9), mudWallMat);
      tFloor.position.set(tx, floorY - 0.09, midZ);
      tFloor.receiveShadow = true;
      worldGroup.add(tFloor);

      // Flat duckboard planks laid evenly along the flat sap floor
      for (let d = 0.3; d <= shaftLen - 0.95; d += 0.42) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 - 0.18, 0.045, 0.28), woodMat);
        plank.position.set(tx, floorY + 0.022, startZ - side * d);
        plank.receiveShadow = true;
        worldGroup.add(plank);
      }

      // Flat timber-and-earth underground roof ONLY from ±13.0 to ±3.35 (buried cleanly under the +0.36 mud ridge!)
      const roofLen = TUNNEL.START_Z - roofEndZ;
      const tCeil = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.08, 0.06, roofLen), tunnelEarthMat);
      tCeil.position.set(tx, ceilY + 0.03, side * ((TUNNEL.START_Z + roofEndZ) / 2));
      worldGroup.add(tCeil);

      // Side earthen walls running cleanly along the flat sap shaft + open-sky foxhole walls
      for (const sx of [tx - hw - 0.1, tx + hw + 0.1]) {
        const sWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, shaftH, shaftLen + 0.25), tunnelEarthMat);
        sWall.position.set(sx, floorY + shaftH / 2, midZ);
        worldGroup.add(sWall);
      }

      // Front corrugated revetment wall & raised firing step inside the open-sky mid-field Sap Foxhole!
      const foxFrontWall = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.24, shaftH - 0.18, 0.22), corrugatedMat);
      foxFrontWall.position.set(tx, floorY + (shaftH - 0.18) / 2, endZ - side * 0.18);
      registerSolid(foxFrontWall, 'metal');
      worldGroup.add(foxFrontWall);

      const foxStepH = TRENCH.STEP_Y - floorY; // 0.60m
      const foxStep = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 - 0.04, foxStepH, 0.90), woodMat);
      foxStep.position.set(tx, floorY + foxStepH / 2, endZ + side * 0.44);
      foxStep.castShadow = true;
      foxStep.receiveShadow = true;
      registerSolid(foxStep, 'wood');
      worldGroup.add(foxStep);

      // Low protective sandbag lip along the facing edge (Z = +0.96 vs Z = -0.96 -> ~6.3 ft apart!)
      buildSandbagWall(tx - 1.15, tx + 1.15, side * 0.96, -0.22, 0.34, isHome ? 31 : 41, {
        id: isHome ? 'sap_outpost_bags_home' : 'sap_outpost_bags_enemy',
        label: isHome ? 'Home Forward Sap Sandbags' : 'Enemy Forward Sap Sandbags',
        side: isHome ? 'allies' : 'central',
        maxHp: 90,
      });

      // Timber mine-shaft shoring frames along the covered tunnel section
      for (let dist = 1.2; dist <= roofLen + 0.15; dist += 1.9) {
        const zf = startZ - side * dist;
        for (const sx of [tx - hw + 0.07, tx + hw - 0.07]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, shaftH, 0.14), darkWoodMat);
          post.position.set(sx, floorY + shaftH / 2, zf);
          worldGroup.add(post);
        }
        const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.06, 0.14, 0.16), darkWoodMat);
        beam.position.set(tx, ceilY - 0.05, zf);
        worldGroup.add(beam);
      }

      // Warm hanging mine lanterns inside the flat sap shaft
      for (const lDist of [3.0, 6.4, 9.5]) {
        const lPos = new THREE.Vector3(tx + hw - 0.16, ceilY - 0.24, startZ - side * lDist);
        const bulb = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.065, 0.16, 7),
          new THREE.MeshStandardMaterial({
            color: 0xffc675,
            emissive: 0xff922e,
            emissiveIntensity: 1.8,
          })
        );
        bulb.position.copy(lPos);
        worldGroup.add(bulb);

        const mLight = new THREE.PointLight(0xffa448, isHome ? 2.4 : 1.8, 8.2, 1.5);
        mLight.position.copy(lPos);
        worldGroup.add(mLight);
        lanterns.push({ light: mLight, baseIntensity: mLight.intensity, phase: rand() * 10 });
      }

      // 5 Progressive Flat Diggable Earth Plugs stretching from Trench -> Mid-Field Sap Foxhole!
      const segLen = shaftLen / TUNNEL.SEGMENTS;
      const zoneName = isHome ? 'tunnel' : 'enemy_tunnel';
      for (let i = 0; i < TUNNEL.SEGMENTS; i++) {
        const zMid = startZ - side * ((i + 0.5) * segLen);
        const isExit = i === TUNNEL.SEGMENTS - 1;

        createDigBlock({
          id: `dig_${zoneName}_${i}`,
          zone: zoneName,
          stageIndex: i,
          label: isExit
            ? 'FINAL SAP WALL (OPEN MID-FIELD FOXHOLE!)'
            : `${isHome ? 'FORWARD SAP' : 'ENEMY SAP'} (${Math.round(((i + 1) / TUNNEL.SEGMENTS) * 100)}% TO MID-FIELD)`,
          x: tx,
          y: floorY + shaftH / 2,
          z: zMid,
          w: hw * 2 - 0.04,
          h: shaftH + 0.04,
          dLen: segLen + 0.02,
          maxScoops: TUNNEL.SCOOPS_PER_SEGMENT,
        });
      }
    }

    buildSapShaft(1);  // Home Forward Sap (+13.0 -> +1.35)
    buildSapShaft(-1); // Enemy Forward Sap (-13.0 -> -1.35, opening just ~6.5 ft away!)
  }

  // Left Wing Expansion: 3 slices from X = -8.6 out to -12.4 (unlocks flank embrasure at X = -10.4!)
  for (let i = 0; i < 3; i++) {
    createDigBlock({
      id: `dig_left_${i}`,
      zone: 'left',
      stageIndex: i,
      label: 'LEFT TRENCH WALL (WIDEN)',
      x: -9.24 - i * 1.26,
      y: TRENCH.FLOOR_Y + 1.05,
      z: 14.55,
      w: 1.28,
      h: 2.15,
      dLen: 3.15,
    });
  }

  // Right Wing Expansion: 3 slices from X = +8.6 out to +12.4 (unlocks flank embrasure at X = +10.4!)
  for (let i = 0; i < 3; i++) {
    createDigBlock({
      id: `dig_right_${i}`,
      zone: 'right',
      stageIndex: i,
      label: 'RIGHT TRENCH WALL (WIDEN)',
      x: 9.24 + i * 1.26,
      y: TRENCH.FLOOR_Y + 1.05,
      z: 14.55,
      w: 1.28,
      h: 2.15,
      dLen: 3.15,
    });
  }

  // 3 Rear Foxholes along Z = 16.1 -> 17.75 (3 scoops each carves a deep blast shelter!)
  for (const alc of expansion.alcoves) {
    const midX = (alc.xMin + alc.xMax) / 2;
    const aw = alc.xMax - alc.xMin - 0.14;
    createDigBlock({
      id: `dig_${alc.id}_0`,
      zone: alc.id,
      stageIndex: 0,
      label: `${alc.label}`,
      x: midX,
      y: TRENCH.FLOOR_Y + 1.05,
      z: 16.62,
      w: aw,
      h: 2.1,
      dLen: 1.08,
      maxScoops: 3,
    });
  }

  // =========================================================
  // 7. BARBED WIRE ENTANGLEMENTS (WITH DESTRUCTIBLE POSTS!)
  // =========================================================
  function buildBarbedWireLine(zBase, xMin, xMax, destructibleRow = false) {
    const stakeGeo = new THREE.CylinderGeometry(0.032, 0.04, 1.05, 6);
    const wirePoints = [];

    let prevTop = null;
    let prevMid = null;
    let postIdx = 0;
    for (let x = xMin; x <= xMax; x += 2.0) {
      const jx = x + (rand() - 0.5) * 0.35;
      const jz = zBase + (rand() - 0.5) * 0.65;
      const gy = getNoMansLandHeight(jx, jz);

      const postMeshes = [];
      for (const tilt of [-0.42, 0.42]) {
        const stake = new THREE.Mesh(stakeGeo, darkWoodMat);
        stake.position.set(jx, gy + 0.36, jz);
        stake.rotation.z = tilt;
        stake.rotation.x = (rand() - 0.5) * 0.25;
        stake.castShadow = true;
        worldGroup.add(stake);
        postMeshes.push(stake);
      }

      if (destructibleRow) {
        const col = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 0.9, 0.55),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        col.position.set(jx, gy + 0.42, jz);
        registerSolid(col, 'wood');
        worldGroup.add(col);
        registerDestructible({
          id: `wire_post_${zBase}_${postIdx}`,
          label: 'Barbed Wire Post',
          side: 'neutral',
          surface: 'wood',
          maxHp: 50,
          collider: col,
          visualMeshes: postMeshes,
          center: col.position,
        });
      }
      postIdx++;

      const top = new THREE.Vector3(jx, gy + 0.68, jz);
      const mid = new THREE.Vector3(jx, gy + 0.36, jz);

      if (prevTop) {
        wirePoints.push(prevTop, top, prevMid, mid, prevTop, mid, prevMid, top);
        const coils = 5;
        for (let c = 0; c < coils; c++) {
          const t0 = c / coils;
          const t1 = (c + 1) / coils;
          const p0 = new THREE.Vector3().lerpVectors(prevMid, mid, t0);
          const p1 = new THREE.Vector3().lerpVectors(prevMid, mid, t1);
          p0.y += Math.sin(c * 2.1) * 0.24;
          p0.z += Math.cos(c * 2.1) * 0.22;
          p1.y += Math.sin((c + 1) * 2.1) * 0.24;
          p1.z += Math.cos((c + 1) * 2.1) * 0.22;
          wirePoints.push(p0, p1);
        }
      }
      prevTop = top;
      prevMid = mid;
    }

    const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePoints);
    const wireLines = new THREE.LineSegments(
      wireGeo,
      new THREE.LineBasicMaterial({ color: 0x262320 })
    );
    worldGroup.add(wireLines);
  }

  buildBarbedWireLine(8.6, -15, 15, true);
  buildBarbedWireLine(-8.6, -15, 15, true);
  buildBarbedWireLine(2.8, -14, -3, false);
  buildBarbedWireLine(-3.1, 3, 14, false);

  // =========================================================
  // 7B. NO MAN'S LAND LINE MINES (2 DEFENSIVE MINE LINES + CENTER BELT)
  // =========================================================
  const mineBodyMat = new THREE.MeshStandardMaterial({
    color: 0x363b36,
    roughness: 0.62,
    metalness: 0.68,
  });
  const mineHornMat = new THREE.MeshStandardMaterial({
    color: 0xc29c48, // Brass pressure horns
    roughness: 0.35,
    metalness: 0.85,
  });
  const mineTipMat = new THREE.MeshStandardMaterial({
    color: 0xb8352a, // Subtle weathered red warning band so sharp eyes can spot mines!
    roughness: 0.6,
  });
  const mineCraterMat = new THREE.MeshStandardMaterial({
    color: 0x241d15,
    roughness: 0.98,
  });
  const tripwireMat = new THREE.LineBasicMaterial({ color: 0x453f38 });

  function buildMineLine(coords, lineTag) {
    let prevPos = null;
    coords.forEach((pt, idx) => {
      const gy = getNoMansLandHeight(pt.x, pt.z);
      const group = new THREE.Group();
      group.position.set(pt.x, gy, pt.z);

      // Circular iron Teller-style pressure mine casing half-buried in mud
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.12, 12), mineBodyMat);
      disc.position.y = 0.04;
      disc.castShadow = true;
      disc.receiveShadow = true;
      group.add(disc);

      // Central pressure plate cap with subtle red warning paint ring
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.045, 10), mineTipMat);
      plate.position.y = 0.11;
      group.add(plate);

      // 3 iconic brass pressure prongs ("horns") sticking up out of the casing
      for (let h = 0; h < 3; h++) {
        const ang = (h * Math.PI * 2) / 3 + 0.4;
        const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.11, 6), mineHornMat);
        horn.position.set(Math.cos(ang) * 0.11, 0.145, Math.sin(ang) * 0.11);
        horn.rotation.z = -Math.cos(ang) * 0.28;
        horn.rotation.x = Math.sin(ang) * 0.28;
        group.add(horn);
      }

      // Small angled wooden warning marker stake beside each mine so lines are readable across No Man's Land!
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.44, 6), darkWoodMat);
      stake.position.set(0.32, 0.18, 0.05);
      stake.rotation.z = -0.14;
      group.add(stake);
      const stakeTip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.1, 6), mineTipMat);
      stakeTip.position.set(0.35, 0.36, 0.05);
      stakeTip.rotation.z = -0.14;
      group.add(stakeTip);

      worldGroup.add(group);

      // Scorched crater ring (shown ONLY after mine detonates!)
      const scorch = new THREE.Mesh(new THREE.CircleGeometry(0.95, 14), mineCraterMat);
      scorch.rotation.x = -Math.PI / 2;
      scorch.position.set(pt.x, gy + 0.03, pt.z);
      scorch.visible = false;
      worldGroup.add(scorch);

      // Generous invisible hitbox so players can shoot mines cleanly from their trench!
      const hitbox = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.38, 0.34, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitbox.position.set(pt.x, gy + 0.15, pt.z);
      registerSolid(hitbox, 'metal');
      worldGroup.add(hitbox);

      // Thin tripwire line connecting consecutive mines along the mine line
      let wireSeg = null;
      const curTop = new THREE.Vector3(pt.x, gy + 0.15, pt.z);
      if (prevPos) {
        const wGeo = new THREE.BufferGeometry().setFromPoints([prevPos, curTop]);
        wireSeg = new THREE.Line(wGeo, tripwireMat);
        worldGroup.add(wireSeg);
      }
      prevPos = curTop;

      const mineObj = {
        id: `mine_${lineTag}_${idx}`,
        pos: new THREE.Vector3(pt.x, gy + 0.08, pt.z),
        armed: true,
        triggeredTimer: -1, // > 0 when stepped on (brief click delay before boom)
        group,
        scorch,
        hitbox,
        wireSeg,
      };
      hitbox.userData.mine = mineObj;
      landmines.push(mineObj);
    });
  }

  // Allied-side mine line (Z ≈ +5.3), Central-side mine line (Z ≈ -5.3), and staggered middle line (Z ≈ 0)
  buildMineLine(
    [
      { x: -6.4, z: 5.5 },
      { x: -2.9, z: 5.1 },
      { x: 0.4, z: 5.6 },
      { x: 3.6, z: 5.0 },
      { x: 6.7, z: 5.4 },
    ],
    'south'
  );
  buildMineLine(
    [
      { x: -4.8, z: -0.4 },
      { x: -1.5, z: 0.35 },
      { x: 5.6, z: -0.7 },
    ],
    'mid'
  );
  buildMineLine(
    [
      { x: -6.5, z: -5.4 },
      { x: -3.1, z: -5.1 },
      { x: 0.2, z: -5.5 },
      { x: 3.5, z: -5.0 },
      { x: 6.6, z: -5.5 },
    ],
    'north'
  );

  // =========================================================
  // 8. DEAD TREES, WAGON WHEEL, PENNANT, & ATMOSPHERE
  // =========================================================
  function buildDeadTree(x, z, height, seedScale) {
    const gy = getNoMansLandHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, gy - 0.1, z);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11 * seedScale, 0.26 * seedScale, height, 7),
      darkWoodMat
    );
    trunk.position.y = height / 2;
    trunk.rotation.z = (rand() - 0.5) * 0.16;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const branchCount = 2 + Math.floor(rand() * 3);
    for (let i = 0; i < branchCount; i++) {
      const bLen = (0.7 + rand() * 1.1) * seedScale;
      const branch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.09 * seedScale, bLen, 5),
        darkWoodMat
      );
      const bh = height * (0.55 + rand() * 0.35);
      const angle = rand() * Math.PI * 2;
      branch.position.set(Math.cos(angle) * 0.14, bh, Math.sin(angle) * 0.14);
      branch.rotation.z = (rand() > 0.5 ? 1 : -1) * (0.55 + rand() * 0.5);
      branch.rotation.y = angle;
      branch.castShadow = true;
      group.add(branch);
    }
    worldGroup.add(group);
    gltfTreeMounts.push({ pos: new THREE.Vector3(x, gy - 0.12, z), height, rot: rand() * Math.PI * 2, placeholder: group });
  }

  buildDeadTree(-13.4, -3.5, 4.4, 1.1);
  buildDeadTree(-14.8, 3.8, 3.6, 0.9);
  buildDeadTree(13.8, 1.6, 4.8, 1.2);
  buildDeadTree(14.6, -5.8, 3.9, 1.0);
  buildDeadTree(-11.8, -10.2, 2.3, 0.75);
  buildDeadTree(12.8, 9.8, 2.5, 0.8);
  buildDeadTree(-15.5, -18.5, 5.5, 1.3);
  buildDeadTree(16.2, -20.0, 5.2, 1.25);
  buildDeadTree(-6.0, -24.0, 4.6, 1.15);
  buildDeadTree(8.2, -25.5, 4.1, 1.0);

  // Swap trench props into photorealistic CC0 Poly Haven GLTF models once loaded!
  if (assets) {
    assets.onModelsReady((lib) => {
      for (const m of gltfLanternMounts) {
        const lamp = lib.cloneModel('oilLamp', 0.34);
        if (lamp) {
          lamp.position.set(m.pos.x, m.pos.y - 0.16, m.pos.z);
          worldGroup.add(lamp);
          m.placeholder.scale.set(0.55, 0.55, 0.55); // Keeps glowing glass flame core inside the real brass oil lamp!
        }
      }
      for (const c of gltfCrateMounts) {
        const mesh = lib.cloneModelByMaxDim(c.kind, c.height * 1.45);
        if (mesh) {
          mesh.position.copy(c.pos);
          mesh.rotation.y = c.rot;
          worldGroup.add(mesh);
          c.placeholder.visible = false;
        }
      }
      // Keep upright shattered dead trees standing cleanly, and scatter 3 properly-scaled fallen GLTF logs, trench ladders, stumps & binoculars!
      const fallenSpots = [
        { x: -11.2, z: 3.4, rot: 0.7 },
        { x: 11.4, z: -2.8, rot: -0.9 },
        { x: -9.8, z: -8.2, rot: 1.4 },
      ];
      for (const fs of fallenSpots) {
        const log = lib.cloneModelByMaxDim('deadTree', 2.4);
        if (log) {
          log.position.set(fs.x, getNoMansLandHeight(fs.x, fs.z) - 0.06, fs.z);
          log.rotation.y = fs.rot;
          worldGroup.add(log);
        }
      }
      // Real GLTF shattered tree stumps in No Man's Land flanks
      for (const [sx, sz, rot] of [
        [-8.6, 2.2, 0.5],
        [9.2, -3.5, 2.1],
      ]) {
        const st = lib.cloneModelByMaxDim('treeStump', 1.15);
        if (st) {
          st.position.set(sx, getNoMansLandHeight(sx, sz) - 0.06, sz);
          st.rotation.y = rot;
          worldGroup.add(st);
        }
      }
      // Real GLTF wooden WW1 trench scaling ladders leaning against Home trench front wall!
      for (const lx of [-4.6, 4.6]) {
        const ladder = lib.cloneModel('woodenLadder', 1.72);
        if (ladder) {
          ladder.position.set(lx, TRENCH.STEP_Y, 13.18);
          ladder.rotation.x = -0.22;
          worldGroup.add(ladder);
        }
      }
      // Vintage field binoculars on parapet sill
      const bino = lib.cloneModelByMaxDim('binoculars', 0.24);
      if (bino) {
        bino.position.set(0.54, TRENCH.SILL_Y + 0.02, 12.76);
        bino.rotation.y = -0.4;
        worldGroup.add(bino);
      }
    });
  }

  // Shattered wagon wheel half-buried in No Man's Land
  {
    const wheelGroup = new THREE.Group();
    const wx = -2.4;
    const wz = -4.2;
    wheelGroup.position.set(wx, getNoMansLandHeight(wx, wz) + 0.18, wz);
    wheelGroup.rotation.set(0.75, 0.4, 0.35);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 6, 14), darkWoodMat);
    rim.castShadow = true;
    wheelGroup.add(rim);
    for (let s = 0; s < 6; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.06, 5), darkWoodMat);
      spoke.rotation.z = (s * Math.PI) / 6;
      wheelGroup.add(spoke);
    }
    worldGroup.add(wheelGroup);
  }

  // Fluttering German sector pennant
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 2.2, 6), wireMat);
  flagPole.position.set(-9.6, 0.95, -13.6);
  worldGroup.add(flagPole);

  const pennantMat = new THREE.MeshStandardMaterial({
    color: 0x702624,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.42, 6, 2), pennantMat);
  pennant.position.set(-9.2, 1.75, -13.6);
  worldGroup.add(pennant);

  // Atmospheric drifting ash / light drizzle particles
  const particleCount = 320;
  const pPositions = new Float32Array(particleCount * 3);
  const pSpeeds = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
    pPositions[i * 3] = (rand() - 0.5) * 44;
    pPositions[i * 3 + 1] = -1.2 + rand() * 14;
    pPositions[i * 3 + 2] = (rand() - 0.5) * 42;
    pSpeeds[i] = 0.6 + rand() * 1.4;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  const pMat = new THREE.PointsMaterial({
    color: 0xc2bcb0,
    size: 0.075,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const atmosphereParticles = new THREE.Points(pGeo, pMat);
  worldGroup.add(atmosphereParticles);

  // Distant artillery flash light
  const barrageLight = new THREE.PointLight(0xff7d33, 0, 120, 1.2);
  barrageLight.position.set(12, 14, -46);
  scene.add(barrageLight);
  let nextBarrageTime = 4.5;
  let barrageFlash = 0;

  // =========================================================
  // 8B. DEFENSE MODE: RAISED MG GUN PLATFORMS & HIGH-DETAIL MOUNTED HMGS
  // =========================================================
  const mgSteelMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.008,
    color: 0x424952,
    roughness: 0.34,
    metalness: 0.56,
  });
  const mgDarkSteelMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.008,
    color: 0x2b3036,
    roughness: 0.44,
    metalness: 0.5,
  });
  const mgPolishedMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.004,
    color: 0x8f98a2,
    roughness: 0.24,
    metalness: 0.66,
  });
  const mgTripodMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.008,
    color: 0x32373c,
    roughness: 0.48,
    metalness: 0.54,
  });
  const mgBrassMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.004,
    color: 0xdab458,
    roughness: 0.26,
    metalness: 0.66,
  });
  const mgCopperMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.003,
    color: 0xc97440,
    roughness: 0.28,
    metalness: 0.66,
  });
  const mgBoreMat = new THREE.MeshStandardMaterial({
    color: 0x090a0c,
    roughness: 0.95,
    metalness: 0.1,
  });
  const mgBeltClothMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.woolBump || null,
    bumpScale: 0.015,
    color: 0xa29371,
    roughness: 0.92,
  });
  const mgAmmoBoxMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.gunmetalBump || null,
    bumpScale: 0.008,
    color: 0x434f3d,
    roughness: 0.64,
    metalness: 0.3,
  });
  const mgHoseMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.woolBump || null,
    bumpScale: 0.018,
    color: 0x5c5548,
    roughness: 0.86,
  });
  const mgWoodGripMat = new THREE.MeshStandardMaterial({
    map: textures.woodGrain || null,
    color: textures.woodGrain ? 0xc2936c : 0x5a3920,
    roughness: 0.6,
  });
  const mgHandMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.leatherBump || null,
    bumpScale: 0.015,
    color: 0x4d3423, // Worn dark brown WW1 leather trench gloves on the MG spade grips!
    roughness: 0.66,
    metalness: 0.08,
  });
  const mgCuffMat = new THREE.MeshStandardMaterial({
    bumpMap: textures.leatherBump || null,
    bumpScale: 0.014,
    color: 0x382417,
    roughness: 0.72,
    metalness: 0.06,
  });

  function buildMountedMgNest({ id, x, forPlayer, label }) {
    const nestGroup = new THREE.Group();
    nestGroup.visible = false; // Activated only during MG Wave Defense!
    worldGroup.add(nestGroup);

    const platformTopY = TRENCH.SILL_Y + 0.08; // +0.42 wooden gun platform resting atop +0.34 sandbag sill
    const pivotY = platformTopY + 0.34;        // +0.76 — MG mounted cleanly HIGHER than the gun platform!
    const pivotZ = 12.64;

    // 1. Heavy timber MG Gun Platform bolted across the firing-bay parapet
    const platformDeck = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 0.94), woodMat);
    platformDeck.position.set(x, platformTopY - 0.04, 12.65);
    platformDeck.castShadow = true;
    platformDeck.receiveShadow = true;
    nestGroup.add(platformDeck);

    // Timber cross-beams anchoring the gun platform onto the sandbags
    for (const bx of [-0.56, 0.56]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.98), darkWoodMat);
      beam.position.set(x + bx, platformTopY - 0.11, 12.67);
      beam.castShadow = true;
      nestGroup.add(beam);
    }

    // Steel lip trim along the rear edge of the gun platform
    const lipTrim = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.03, 0.06), mgTripodMat);
    lipTrim.position.set(x, platformTopY + 0.005, 13.09);
    nestGroup.add(lipTrim);

    // Raised wooden gunner footboard on the firing step behind the platform
    const footboard = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.21, 1.04), darkWoodMat);
    footboard.position.set(x, TRENCH.STEP_Y + 0.105, 13.56);
    footboard.castShadow = true;
    footboard.receiveShadow = true;
    nestGroup.add(footboard);

    // 2. Heavy Steel Tripod & Raised Pintle Pedestal (lifts MG noticeably above the gun platform!)
    const hubPos = new THREE.Vector3(x, platformTopY + 0.18, pivotZ);
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.32, 12), mgTripodMat);
    pedestal.position.set(x, platformTopY + 0.16, pivotZ);
    pedestal.castShadow = true;
    nestGroup.add(pedestal);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.066, 0.06, 12), mgBrassMat);
    collar.position.set(x, platformTopY + 0.22, pivotZ);
    nestGroup.add(collar);

    // Brass azimuth clamping lever protruding from tripod hub
    const clampLever = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 8), mgBrassMat);
    clampLever.rotation.z = Math.PI / 2;
    clampLever.position.set(x - 0.095, platformTopY + 0.22, pivotZ);
    nestGroup.add(clampLever);

    // Three splayed cast-iron tripod legs bolted into iron foot-plates on the wooden gun platform
    const legTargets = [
      new THREE.Vector3(x, platformTopY + 0.015, 12.28),
      new THREE.Vector3(x - 0.38, platformTopY + 0.015, 12.96),
      new THREE.Vector3(x + 0.38, platformTopY + 0.015, 12.96),
    ];
    for (const foot of legTargets) {
      const dir = new THREE.Vector3().subVectors(foot, hubPos);
      const len = dir.length();
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, len, 10), mgTripodMat);
      leg.position.copy(hubPos).add(foot).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      leg.castShadow = true;
      nestGroup.add(leg);

      const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.13), mgTripodMat);
      footPad.position.copy(foot);
      nestGroup.add(footPad);

      // Anchor bolt heads securing each tripod footpad into the timber deck
      for (const [bx, bz] of [[-0.042, -0.042], [0.042, -0.042], [-0.042, 0.042], [0.042, 0.042]]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.014, 6), mgPolishedMat);
        bolt.position.set(foot.x + bx, foot.y + 0.018, foot.z + bz);
        nestGroup.add(bolt);
      }
    }

    // Traversing steel T&E bar + spoked brass elevation handwheel beneath breech
    const travBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.025, 0.042), mgTripodMat);
    travBar.position.set(x, platformTopY + 0.16, 12.82);
    nestGroup.add(travBar);

    const elevWheel = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.010, 8, 14), mgBrassMat);
    elevWheel.rotation.x = Math.PI / 2;
    elevWheel.position.set(x, platformTopY + 0.22, 12.80);
    nestGroup.add(elevWheel);
    for (let sp = 0; sp < 3; sp++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.105, 6), mgBrassMat);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = (sp * Math.PI) / 3;
      spoke.position.set(x, platformTopY + 0.22, 12.80);
      nestGroup.add(spoke);
    }

    // Authentic WW1 rectangular olive-green steel water condenser tin + curved braided steam hose!
    const tinPos = new THREE.Vector3(x - 0.34, platformTopY + 0.125, 12.46);
    const condenserTin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.25, 0.20), mgAmmoBoxMat);
    condenserTin.position.copy(tinPos);
    condenserTin.rotation.y = 0.22;
    condenserTin.castShadow = true;
    nestGroup.add(condenserTin);
    const tinCap = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.024, 10), mgBrassMat);
    tinCap.position.set(tinPos.x + 0.01, tinPos.y + 0.135, tinPos.z - 0.02);
    nestGroup.add(tinCap);
    const tinHandle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.006, 6, 10, Math.PI), mgDarkSteelMat);
    tinHandle.position.set(tinPos.x, tinPos.y + 0.125, tinPos.z + 0.045);
    nestGroup.add(tinHandle);

    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x - 0.04, pivotY - 0.015, pivotZ - 0.44),
      new THREE.Vector3(x - 0.16, pivotY - 0.11, pivotZ - 0.36),
      new THREE.Vector3(x - 0.28, platformTopY + 0.30, 12.38),
      new THREE.Vector3(tinPos.x + 0.01, tinPos.y + 0.14, tinPos.z - 0.02),
    ]);
    const steamHose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 14, 0.012, 8, false), mgHoseMat);
    steamHose.castShadow = true;
    nestGroup.add(steamHose);

    // Forked steel pintle yoke supporting the MG trunnion at pivotY (+0.76!)
    const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.036, 0.074), mgTripodMat);
    yokeBase.position.set(x, pivotY - 0.042, pivotZ);
    nestGroup.add(yokeBase);
    for (const yx of [-0.06, 0.06]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.088, 0.056), mgTripodMat);
      arm.position.set(x + yx, pivotY - 0.004, pivotZ);
      nestGroup.add(arm);
    }

    // 3. Rotating Water-Cooled Heavy Machine Gun Turret (sits cleanly at Y = +0.76!)
    const turretGroup = new THREE.Group();
    turretGroup.position.set(x, pivotY, pivotZ);
    turretGroup.rotation.order = 'YXZ';
    nestGroup.add(turretGroup);

    const gunBody = new THREE.Group();
    turretGroup.add(gunBody);

    const jacketMat = new THREE.MeshStandardMaterial({
      bumpMap: textures.gunmetalBump || null,
      bumpScale: 0.008,
      color: 0x4b534e,
      roughness: 0.42,
      metalness: 0.56,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });

    // Heavy rectangular riveted steel breech receiver box
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.106, 0.37), mgSteelMat);
    receiver.position.set(0, 0.022, 0.02);
    receiver.castShadow = true;
    gunBody.add(receiver);

    // Crisp side plate rivets along upper & lower receiver rails
    for (const sx of [-0.0495, 0.0495]) {
      for (let r = 0; r < 6; r++) {
        for (const ry of [-0.018, 0.060]) {
          const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 5), mgPolishedMat);
          rivet.position.set(sx, ry, -0.13 + r * 0.058);
          gunBody.add(rivet);
        }
      }
    }

    // Engraved brass maker's serial plate on left breech face + left brass ejection chute
    const serialPlate = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.032, 0.068), mgBrassMat);
    serialPlate.position.set(-0.049, 0.028, 0.11);
    gunBody.add(serialPlate);

    const ejectChute = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.064), mgDarkSteelMat);
    ejectChute.position.set(-0.054, 0.018, 0.01);
    gunBody.add(ejectChute);

    // Hinged top feed-cover plate with machined stiffening ribs & brass rear latch!
    const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.018, 0.295), mgDarkSteelMat);
    topCover.position.set(0, 0.078, 0.015);
    gunBody.add(topCover);

    for (const rx of [-0.026, 0.026]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.26), mgSteelMat);
      rib.position.set(rx, 0.089, 0.015);
      gunBody.add(rib);
    }

    const coverLatch = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.014, 0.026), mgBrassMat);
    coverLatch.position.set(0, 0.083, 0.172);
    gunBody.add(coverLatch);

    // Right-side iconic WW1 MG cocking crank arm & turned brass/wood crank handle
    const crankHub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 10), mgDarkSteelMat);
    crankHub.rotation.z = Math.PI / 2;
    crankHub.position.set(0.054, 0.024, 0.135);
    gunBody.add(crankHub);
    const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.018, 0.072), mgPolishedMat);
    crankArm.position.set(0.066, 0.032, 0.105);
    crankArm.rotation.x = -0.22;
    gunBody.add(crankArm);
    const crankHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.034, 8), mgBrassMat);
    crankHandle.rotation.z = Math.PI / 2;
    crankHandle.position.set(0.084, 0.038, 0.076);
    gunBody.add(crankHandle);

    // Massive corrugated water-cooled barrel jacket with brass end-caps & 7 ribs!
    const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.050, 0.57, 18), jacketMat);
    jacket.rotation.x = Math.PI / 2;
    jacket.position.set(0, 0.032, -0.445);
    jacket.castShadow = true;
    gunBody.add(jacket);

    // Heavy machined front & rear brass end-cap collars on the water jacket
    for (const cz of [-0.178, -0.718]) {
      const capCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.053, 0.028, 18), mgBrassMat);
      capCollar.rotation.x = Math.PI / 2;
      capCollar.position.set(0, 0.032, cz);
      gunBody.add(capCollar);
    }

    // 7 crisp corrugated cooling ribs along the barrel jacket
    for (let i = 0; i < 7; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0498, 0.0044, 6, 18), mgDarkSteelMat);
      ring.position.set(0, 0.032, -0.225 - i * 0.075);
      gunBody.add(ring);
    }

    // Brass water filler cap plug + front brass steam condenser outlet nozzle
    const steamCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.015, 0.024, 10), mgBrassMat);
    steamCap.position.set(0.024, 0.080, -0.31);
    gunBody.add(steamCap);
    const steamNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.010, 0.032, 8), mgBrassMat);
    steamNozzle.rotation.z = 0.7;
    steamNozzle.position.set(-0.042, -0.004, -0.44);
    gunBody.add(steamNozzle);

    // Heavy conical flash hider / recoil booster with vented collar + deep hollow bore!
    const boosterCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.036, 12), mgSteelMat);
    boosterCollar.rotation.x = Math.PI / 2;
    boosterCollar.position.set(0, 0.032, -0.745);
    gunBody.add(boosterCollar);

    const muzzleCone = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.015, 0.105, 14), mgDarkSteelMat);
    muzzleCone.rotation.x = Math.PI / 2;
    muzzleCone.position.set(0, 0.032, -0.805);
    gunBody.add(muzzleCone);

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.018, 10), mgBoreMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.032, -0.854);
    gunBody.add(bore);

    // Low-profile brass front reference nub (NO tall ADS sight ring — mounted MG cannot be sighted!)
    const lowBead = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.01, 0.016), mgBrassMat);
    lowBead.position.set(0, 0.087, -0.715);
    gunBody.add(lowBead);

    // Rear forged spade-grip cross-bridge, turned walnut spade grips & twin brass butterfly trigger!
    const gripBridge = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.024, 0.028), mgDarkSteelMat);
    gripBridge.position.set(0, 0.016, 0.224);
    gunBody.add(gripBridge);

    const thumbTrigBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 0.016), mgDarkSteelMat);
    thumbTrigBase.position.set(0, 0.034, 0.218);
    gunBody.add(thumbTrigBase);

    for (const tx of [-0.016, 0.016]) {
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.012), mgBrassMat);
      paddle.position.set(tx, 0.036, 0.228);
      paddle.rotation.y = tx < 0 ? 0.25 : -0.25;
      gunBody.add(paddle);
    }

    for (const sx of [-0.050, 0.050]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0135, 0.098, 10), mgWoodGripMat);
      grip.position.set(sx, 0.012, 0.242);
      gunBody.add(grip);

      // Brass top & bottom grip ferrules
      for (const fy of [-0.038, 0.062]) {
        const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.010, 10), mgBrassMat);
        ferrule.position.set(sx, fy, 0.242);
        gunBody.add(ferrule);
      }
    }

    // Side-mounted stamped olive steel 250-rd ammo box with brass latch & carry handle!
    const ammoBox = new THREE.Group();
    ammoBox.position.set(0.168, -0.042, 0.01);
    const boxBody = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.138, 0.195), mgAmmoBoxMat);
    boxBody.castShadow = true;
    ammoBox.add(boxBody);
    const boxLid = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.018, 0.201), mgDarkSteelMat);
    boxLid.position.set(0, 0.066, 0);
    ammoBox.add(boxLid);
    const boxLatch = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.032, 0.024), mgBrassMat);
    boxLatch.position.set(-0.051, 0.042, 0);
    ammoBox.add(boxLatch);
    const boxHandle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 6, 10, Math.PI), mgDarkSteelMat);
    boxHandle.rotation.y = Math.PI / 2;
    boxHandle.position.set(0.052, 0.018, 0);
    ammoBox.add(boxHandle);
    gunBody.add(ammoBox);

    // Gracefully draped canvas belt loaded with 7 brass cartridges & copper spitzer bullet tips!
    const beltGroup = new THREE.Group();
    beltGroup.position.set(0.098, 0.034, 0.01);
    for (let c = 0; c < 7; c++) {
      const t = c / 6;
      const bx = -0.046 + t * 0.118;
      const by = 0.016 - t * t * 0.058;
      const clothSeg = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.007, 0.072), mgBeltClothMat);
      clothSeg.position.set(bx, by - 0.005, 0);
      clothSeg.rotation.z = -t * 0.78;
      beltGroup.add(clothSeg);

      const brassCase = new THREE.Mesh(new THREE.CylinderGeometry(0.0056, 0.0062, 0.052, 8), mgBrassMat);
      brassCase.rotation.x = Math.PI / 2;
      brassCase.position.set(bx, by, 0.01);
      beltGroup.add(brassCase);

      const bulletTip = new THREE.Mesh(new THREE.ConeGeometry(0.0056, 0.026, 8), mgCopperMat);
      bulletTip.rotation.x = -Math.PI / 2;
      bulletTip.position.set(bx, by, -0.029);
      beltGroup.add(bulletTip);
    }
    gunBody.add(beltGroup);

    // Sculpted leather-gloved gunner hands & faction wool sleeves (visible ONLY while mounted here!)
    const handsGroup = new THREE.Group();
    handsGroup.visible = false;
    const sleeveMat = new THREE.MeshStandardMaterial({
      bumpMap: textures.woolBump || null,
      bumpScale: 0.016,
      color: 0x675b42,
      roughness: 0.92,
    });
    mgSleeveMaterials.push(sleeveMat);
    for (const sx of [-0.052, 0.052]) {
      const s = sx < 0 ? -1 : 1;
      const hand = new THREE.Group();
      hand.position.set(sx * 1.04, 0.012, 0.248);

      const palm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.068, 10), mgHandMat);
      palm.scale.set(0.85, 1.0, 1.25);
      palm.position.set(s * 0.013, -0.002, 0.006);
      hand.add(palm);

      for (let i = 0; i < 4; i++) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0078, 0.036, 7), mgHandMat);
        finger.rotation.z = Math.PI / 2;
        finger.position.set(0, 0.021 - i * 0.0145, -0.014);
        hand.add(finger);
      }

      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0088, 0.036, 7), mgHandMat);
      thumb.rotation.z = s * 1.18;
      thumb.rotation.y = -s * 0.28;
      thumb.position.set(-s * 0.016, 0.021, 0.007);
      hand.add(thumb);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.034, 0.036, 10), mgCuffMat);
      cuff.rotation.set(Math.PI * 0.44, -s * 0.2, 0);
      cuff.position.set(s * 0.022, -0.018, 0.048);
      hand.add(cuff);
      handsGroup.add(hand);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.26, 10), sleeveMat);
      arm.position.set(sx * 2.15, -0.062, 0.375);
      arm.rotation.set(Math.PI / 2 + 0.28, 0, -s * 0.24);
      handsGroup.add(arm);
    }
    gunBody.add(handsGroup);

    // Anchors for muzzle flash, brass ejection & steam puffs
    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.032, -0.89);
    gunBody.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(-0.068, 0.018, 0.01);
    gunBody.add(ejectAnchor);

    const steamAnchor = new THREE.Object3D();
    steamAnchor.position.set(0.024, 0.098, -0.31);
    gunBody.add(steamAnchor);

    const nest = {
      id,
      x,
      forPlayer,
      label,
      platformTopY,
      pivotPos: new THREE.Vector3(x, pivotY, pivotZ),
      standPos: new THREE.Vector3(x, TRENCH.STEP_Y + 0.21, 13.45),
      dismountPos: new THREE.Vector3(x, TRENCH.STEP_Y + 0.21, 13.78),
      nestGroup,
      turretGroup,
      gunBody,
      jacketMat,
      ammoBox,
      beltGroup,
      handsGroup,
      muzzleAnchor,
      ejectAnchor,
      steamAnchor,
    };
    mgNests.push(nest);
    return nest;
  }

  buildMountedMgNest({ id: 'mg_center', x: 0.0, forPlayer: true, label: 'CENTER HEAVY MG' });
  buildMountedMgNest({ id: 'mg_right', x: 6.4, forPlayer: true, label: 'RIGHT FLANK HEAVY MG' });
  buildMountedMgNest({ id: 'mg_ally', x: -3.2, forPlayer: false, label: 'ALLY HEAVY MG' });

  function setDefenseMode(enabled) {
    defenseModeActive = Boolean(enabled);
    for (const p of homeSillPacks) {
      p.position.y = TRENCH.SILL_Y + 0.095 + (defenseModeActive ? 0.08 : 0);
    }
    for (const nest of mgNests) {
      nest.nestGroup.visible = defenseModeActive;
      nest.handsGroup.visible = false;
      nest.turretGroup.rotation.set(0, 0, 0);
      nest.gunBody.position.set(0, 0, 0);
      nest.gunBody.rotation.set(0, 0, 0);
      nest.jacketMat.emissiveIntensity = 0;
    }

    // Clear cramped timber loophole shields at the MG bays (X = 0.0 & -3.2) in Defense mode so MGs sweep wide!
    const clearIds = ['timber_shield_a_0', 'timber_shield_a_1'];
    for (const def of destructibles) {
      if (!clearIds.includes(def.id)) continue;
      if (defenseModeActive) {
        def.destroyed = true;
        for (const m of def.visualMeshes) m.visible = false;
        if (def.collider) unregisterSolid(def.collider);
        if (def.extraColliders) {
          for (const c of def.extraColliders) unregisterSolid(c);
        }
      } else {
        def.hp = def.maxHp;
        def.destroyed = false;
        for (const m of def.visualMeshes) m.visible = true;
        if (def.collider && !solidColliders.includes(def.collider)) solidColliders.push(def.collider);
        if (def.extraColliders) {
          for (const c of def.extraColliders) {
            if (!solidColliders.includes(c)) solidColliders.push(c);
          }
        }
      }
    }
  }

  function getNearbyMgNest(pos, maxDist = 2.45) {
    if (!defenseModeActive) return null;
    let best = null;
    let bestD = maxDist;
    for (const nest of mgNests) {
      if (!nest.forPlayer) continue;
      const d = Math.hypot(pos.x - nest.x, pos.z - 13.45);
      if (d < bestD && pos.z > 12.6 && pos.z < 15.8) {
        bestD = d;
        best = nest;
      }
    }
    return best;
  }

  function getMgNestById(id) {
    return mgNests.find((n) => n.id === id) || null;
  }

  // =========================================================
  // 9. RUNTIME METHODS: DESTRUCTIBLES, DIGGING, BOUNDS, RATIONS
  // =========================================================
  function damageDestructible(def, amount, hitPos, effects, sound) {
    if (!def || def.destroyed) return false;
    def.hp = Math.max(0, def.hp - amount);

    // Progressive visual damage on sandbag merlons (hide top rows as HP drops!)
    const ratio = def.hp / def.maxHp;
    if (def.surface === 'sandbag') {
      for (const bag of def.visualMeshes) {
        const rowRatio = (bag.userData.rowIndex + 1) / (bag.userData.totalRows || 3);
        if (ratio < 0.66 && rowRatio > 0.72) {
          bag.visible = false;
        }
        if (ratio < 0.34 && rowRatio > 0.38) {
          bag.visible = false;
        }
      }
    }

    if (def.hp <= 0) {
      def.destroyed = true;
      for (const m of def.visualMeshes) m.visible = false;
      if (def.collider) unregisterSolid(def.collider);
      if (def.extraColliders) {
        for (const c of def.extraColliders) unregisterSolid(c);
      }

      if (effects) {
        effects.spawnDestructionBurst(hitPos || def.center, def.surface);
      }
      if (sound) {
        sound.playDefenseBreak(def.surface);
      }
      return true;
    }
    return false;
  }

  function damageDestructiblesInRadius(center, radius, maxDamage, effects, sound) {
    let destroyedCount = 0;
    for (const def of destructibles) {
      if (def.destroyed) continue;
      const dist = def.center.distanceTo(center);
      if (dist < radius) {
        const falloff = 1 - dist / radius;
        const dmg = maxDamage * Math.pow(falloff, 0.7);
        if (damageDestructible(def, dmg, def.center, effects, sound)) {
          destroyedCount++;
        }
      }
    }
    return destroyedCount;
  }

  function resetDestructibles() {
    const defenseHiddenShields = ['timber_shield_a_0', 'timber_shield_a_1'];
    for (const def of destructibles) {
      if (defenseModeActive && defenseHiddenShields.includes(def.id)) {
        def.destroyed = true;
        for (const m of def.visualMeshes) m.visible = false;
        if (def.collider) unregisterSolid(def.collider);
        if (def.extraColliders) {
          for (const c of def.extraColliders) unregisterSolid(c);
        }
        continue;
      }
      def.hp = def.maxHp;
      def.destroyed = false;
      for (const m of def.visualMeshes) m.visible = true;
      if (def.collider && !solidColliders.includes(def.collider)) {
        solidColliders.push(def.collider);
      }
      if (def.extraColliders) {
        for (const c of def.extraColliders) {
          if (!solidColliders.includes(c)) solidColliders.push(c);
        }
      }
    }

    // Clear player-built dirt mounds on round reset
    for (const m of dugMounds) {
      worldGroup.remove(m.mesh);
      unregisterSolid(m.collider);
      worldGroup.remove(m.collider);
    }
    dugMounds.length = 0;
  }

  function disarmMineVisual(mine) {
    if (!mine || !mine.armed) return false;
    mine.armed = false;
    mine.triggeredTimer = -1;
    mine.group.visible = false;
    mine.scorch.visible = true;
    if (mine.wireSeg) mine.wireSeg.visible = false;
    unregisterSolid(mine.hitbox);
    return true;
  }

  function resetMines() {
    for (const m of landmines) {
      m.armed = true;
      m.triggeredTimer = -1;
      m.group.visible = true;
      m.scorch.visible = false;
      if (m.wireSeg) m.wireSeg.visible = true;
      if (!solidColliders.includes(m.hitbox)) {
        solidColliders.push(m.hitbox);
      }
    }
  }

  function resetDigging() {
    expansion.leftStage = 0;
    expansion.rightStage = 0;
    expansion.tunnelStage = 0;
    expansion.enemyTunnelStage = 0;
    expansion.totalScoops = 0;
    for (const alc of expansion.alcoves) alc.stage = 0;

    for (const b of digBlocks) {
      b.scoopsLeft = b.maxScoops;
      b.dugOut = false;
      b.group.visible = true;
      b.group.scale.copy(b.baseScale);
      b.group.position.copy(b.origPos);
      if (!solidColliders.includes(b.collider)) {
        solidColliders.push(b.collider);
      }
    }
  }

  // Advance Enemy AI's North Forward Sap by one segment (spawns visible dirt puffs above their sap ridge!)
  function advanceEnemySap(effects = null) {
    if (expansion.enemyTunnelStage >= TUNNEL.SEGMENTS) {
      return { stage: expansion.enemyTunnelStage, pct: 100, breakthrough: false };
    }
    const target = digBlocks.find(
      (b) => b.zone === 'enemy_tunnel' && b.stageIndex === expansion.enemyTunnelStage && !b.dugOut
    );
    if (!target) {
      return { stage: expansion.enemyTunnelStage, pct: 100, breakthrough: false };
    }
    target.scoopsLeft = 0;
    target.dugOut = true;
    target.group.visible = false;
    unregisterSolid(target.collider);
    expansion.enemyTunnelStage += 1;

    const surfacePos = new THREE.Vector3(
      TUNNEL.X,
      getNoMansLandHeight(TUNNEL.X, target.origPos.z) + 0.16,
      target.origPos.z
    );
    if (effects) {
      effects.spawnImpact(surfacePos, new THREE.Vector3(0, 1, 0), 'dirt');
      if (expansion.enemyTunnelStage >= TUNNEL.SEGMENTS) {
        effects.spawnDestructionBurst(surfacePos, 'dirt');
      }
    }
    const pct = Math.round((expansion.enemyTunnelStage / TUNNEL.SEGMENTS) * 100);
    return {
      stage: expansion.enemyTunnelStage,
      pct,
      breakthrough: expansion.enemyTunnelStage >= TUNNEL.SEGMENTS,
    };
  }

  // Check if a dig block is the currently active front-most slice of its zone
  function isBlockAccessible(block) {
    if (block.dugOut) return false;
    if (block.zone === 'left') return block.stageIndex === expansion.leftStage;
    if (block.zone === 'right') return block.stageIndex === expansion.rightStage;
    if (block.zone === 'tunnel') return block.stageIndex === expansion.tunnelStage;
    if (block.zone === 'enemy_tunnel') return block.stageIndex === expansion.enemyTunnelStage;
    const alc = expansion.alcoves.find((a) => a.id === block.zone);
    return alc ? block.stageIndex === alc.stage : false;
  }

  // Find the best diggable dirt wall in front of / next to the player
  function getDigTarget(playerPos, lookDir) {
    let best = null;
    let bestScore = Infinity;

    for (const b of digBlocks) {
      if (!isBlockAccessible(b)) continue;
      // Measure distance to the NEAR face of the tunnel earth plug!
      const segLen = (TUNNEL.START_Z - TUNNEL.END_Z) / TUNNEL.SEGMENTS;
      const faceZ =
        b.zone === 'tunnel'
          ? TUNNEL.START_Z - b.stageIndex * segLen
          : b.zone === 'enemy_tunnel'
            ? -TUNNEL.START_Z + b.stageIndex * segLen
            : b.center.z;
      const dx = b.center.x - playerPos.x;
      const dz = faceZ - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.1) continue;

      const toDir = new THREE.Vector3(dx, 0, dz).normalize();
      const flatLook = new THREE.Vector3(lookDir.x, 0, lookDir.z).normalize();
      const dot = toDir.dot(flatLook);
      if (dot < 0.2 && dist > 1.65) continue;

      const score = dist - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    return best;
  }

  // Execute one shovel swing! Excavates expansion wall / sapper tunnel OR piles earth cover on parapet
  function performShovelDig(playerPos, lookDir, effects) {
    const target = getDigTarget(playerPos, lookDir);
    if (target) {
      target.scoopsLeft -= 1;
      expansion.totalScoops += 1;

      const fxPos = target.center.clone();
      if (target.zone === 'tunnel' || target.zone === 'enemy_tunnel') {
        const sSign = target.zone === 'tunnel' ? 1 : -1;
        const segLen = (TUNNEL.START_Z - TUNNEL.END_Z) / TUNNEL.SEGMENTS;
        fxPos.z = sSign * (TUNNEL.START_Z - target.stageIndex * segLen - 0.35);
        fxPos.y = target.stageIndex === 0 ? TRENCH.FLOOR_Y + 0.85 : TUNNEL.FLOOR_Y + 0.95;
      } else {
        fxPos.x = THREE.MathUtils.lerp(fxPos.x, playerPos.x, 0.35);
        fxPos.z = THREE.MathUtils.lerp(fxPos.z, playerPos.z, 0.35);
        fxPos.y = TRENCH.FLOOR_Y + 0.95;
      }
      if (effects) effects.spawnImpact(fxPos, new THREE.Vector3(0, 1, 0), 'dirt');

      if (target.scoopsLeft <= 0) {
        target.dugOut = true;
        target.group.visible = false;
        unregisterSolid(target.collider);
        if (effects) effects.spawnDestructionBurst(fxPos, 'dirt');

        if (target.zone === 'left') expansion.leftStage += 1;
        else if (target.zone === 'right') expansion.rightStage += 1;
        else if (target.zone === 'tunnel' || target.zone === 'enemy_tunnel') {
          if (target.zone === 'tunnel') expansion.tunnelStage += 1;
          else expansion.enemyTunnelStage += 1;
          const st = target.zone === 'tunnel' ? expansion.tunnelStage : expansion.enemyTunnelStage;
          const pct = Math.round((st / TUNNEL.SEGMENTS) * 100);
          return {
            type: 'tunnel_advanced',
            zone: target.zone,
            stage: st,
            pct,
            breakthrough: st >= TUNNEL.SEGMENTS,
          };
        } else {
          const alc = expansion.alcoves.find((a) => a.id === target.zone);
          if (alc) alc.stage += 1;
        }

        const unlockedBay =
          (target.zone === 'left' && expansion.leftStage >= 2) ||
          (target.zone === 'right' && expansion.rightStage >= 2);
        return {
          type: 'expanded',
          zone: target.zone,
          label: target.label,
          unlockedBay,
        };
      } else {
        // Shave dirt face cleanly backward toward its far edge (zero floating gaps!)
        const frac = Math.max(0.28, target.scoopsLeft / target.maxScoops);
        if (target.zone === 'left') {
          target.group.scale.x = frac;
          target.group.position.x = target.origPos.x - (1 - frac) * target.w * 0.5;
        } else if (target.zone === 'right') {
          target.group.scale.x = frac;
          target.group.position.x = target.origPos.x + (1 - frac) * target.w * 0.5;
        } else if (target.zone === 'tunnel') {
          target.group.scale.z = frac;
          target.group.position.z = target.origPos.z - (1 - frac) * target.dLen * 0.5;
        } else if (target.zone === 'enemy_tunnel') {
          target.group.scale.z = frac;
          target.group.position.z = target.origPos.z + (1 - frac) * target.dLen * 0.5;
        } else {
          target.group.scale.z = frac;
          target.group.position.z = target.origPos.z + (1 - frac) * target.dLen * 0.5;
        }
        return {
          type: 'chipped',
          zone: target.zone,
          label: target.label,
          scoopsLeft: target.scoopsLeft,
        };
      }
    }

    // Not near an expansion wall -> pile fresh mud berm onto home parapet (skip sap doorway & inside tunnel!)
    const nearSapMouth = Math.abs(playerPos.x - TUNNEL.X) < TUNNEL.HALF_W + 0.35;
    if (
      !nearSapMouth &&
      playerPos.z > TRENCH.ALLIED_PARAPET_Z &&
      playerPos.z < TRENCH.ALLIED_STEP_BACK_Z + 0.8 &&
      dugMounds.length < 6
    ) {
      const mx = THREE.MathUtils.clamp(playerPos.x, -11.5, 11.5);
      const mz = TRENCH.ALLIED_PARAPET_Z - 0.35;

      // Stack higher if an existing player mound is right here, otherwise build a new berm
      const existing = dugMounds.find((m) => Math.abs(m.x - mx) < 0.95);
      if (existing && existing.level < 2) {
        existing.level += 1;
        existing.mesh.scale.y = 1.65;
        existing.mesh.position.y = TRENCH.SILL_Y + 0.32;
        existing.collider.scale.y = 1.65;
        existing.collider.position.y = TRENCH.SILL_Y + 0.32;
        if (effects) effects.spawnImpact(existing.mesh.position, new THREE.Vector3(0, 1, 0), 'dirt');
        return { type: 'berm_raised' };
      } else if (!existing) {
        const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 1), digDirtMat);
        mound.scale.set(1.2, 0.72, 0.78);
        mound.position.set(mx, TRENCH.SILL_Y + 0.16, mz);
        mound.castShadow = true;
        mound.receiveShadow = true;
        worldGroup.add(mound);

        const col = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.42, 0.6),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        col.position.set(mx, TRENCH.SILL_Y + 0.21, mz);
        registerSolid(col, 'dirt');
        worldGroup.add(col);

        registerDestructible({
          id: `dug_mound_${dugMounds.length}`,
          label: 'Shoveled Earth Berm',
          side: 'allies',
          surface: 'dirt',
          maxHp: 85,
          collider: col,
          visualMeshes: [mound],
          center: col.position,
        });
        dugMounds.push({ x: mx, level: 1, mesh: mound, collider: col });
        if (effects) effects.spawnImpact(mound.position, new THREE.Vector3(0, 1, 0), 'dirt');
        return { type: 'berm_built' };
      }
    }

    // Just dig the trench floor mud for tactile feedback
    const floorSpot = new THREE.Vector3(
      playerPos.x + lookDir.x * 0.9,
      TRENCH.FLOOR_Y + 0.15,
      playerPos.z + lookDir.z * 0.9
    );
    if (effects) effects.spawnImpact(floorSpot, new THREE.Vector3(0, 1, 0), 'dirt');
    return { type: 'mud_scoop' };
  }

  // Clamp player across Home Trench + Dual Flat Sap Tunnels + Open-Sky Mid-Field Foxholes + No Man's Land + Enemy Trench!
  function clampAlliedPosition(pos, radius, playerState = null) {
    const segLen = (TUNNEL.START_Z - TUNNEL.END_Z) / TUNNEL.SEGMENTS;
    const homeFrontZ = TUNNEL.START_Z - expansion.tunnelStage * segLen;
    const enemyFrontZ = -TUNNEL.START_Z + expansion.enemyTunnelStage * segLen;
    const tMinX = TUNNEL.X - TUNNEL.HALF_W + radius * 0.82;
    const tMaxX = TUNNEL.X + TUNNEL.HALF_W - radius * 0.82;
    const alignedWithTunnel = pos.x >= tMinX - 0.16 && pos.x <= tMaxX + 0.16;
    const homeSapCompleted = expansion.tunnelStage >= TUNNEL.SEGMENTS;
    const enemySapCompleted = expansion.enemyTunnelStage >= TUNNEL.SEGMENTS;
    const inTunnel = Boolean(playerState && playerState.inTunnel);
    const feetY = playerState ? playerState.feetY : pos.y;

    // 1. DUAL FLAT SAP TUNNELS & OPEN-SKY MID-FIELD FOXHOLES (ZERO RAMPS!)
    if (inTunnel) {
      if (pos.z >= 0) {
        // Home (+Z) Sap Tunnel
        if (pos.z >= TRENCH.ALLIED_PARAPET_Z + 0.65) {
          if (playerState) playerState.inTunnel = false;
        } else if (homeSapCompleted && pos.z <= TUNNEL.ROOF_END_Z && feetY >= TRENCH.STEP_Y + 0.24) {
          if (playerState) playerState.inTunnel = false;
          pos.x = THREE.MathUtils.clamp(pos.x, -13.5, 13.5);
          return;
        } else {
          pos.x = THREE.MathUtils.clamp(pos.x, tMinX, tMaxX);
          const minZ = homeSapCompleted ? TUNNEL.END_Z + 0.08 : homeFrontZ + radius;
          pos.z = Math.max(pos.z, minZ);
          return;
        }
      } else {
        // Enemy (-Z) Sap Tunnel
        if (pos.z <= TRENCH.ENEMY_PARAPET_Z - 0.65) {
          if (playerState) playerState.inTunnel = false;
        } else if (enemySapCompleted && pos.z >= -TUNNEL.ROOF_END_Z && feetY >= TRENCH.STEP_Y + 0.24) {
          if (playerState) playerState.inTunnel = false;
          pos.x = THREE.MathUtils.clamp(pos.x, -13.5, 13.5);
          return;
        } else {
          pos.x = THREE.MathUtils.clamp(pos.x, tMinX, tMaxX);
          const maxZ = enemySapCompleted ? -TUNNEL.END_Z - 0.08 : enemyFrontZ - radius;
          pos.z = Math.min(pos.z, maxZ);
          return;
        }
      }
    }

    // 2. ABOVE GROUND: NO MAN'S LAND (Z between -12.75 and +12.75)!
    if (pos.z < TRENCH.ALLIED_PARAPET_Z - 0.15 && pos.z > TRENCH.ENEMY_PARAPET_Z + 0.15) {
      // Drop back down cleanly into EITHER open-sky completed Forward Sap Foxhole pit!
      if (homeSapCompleted && alignedWithTunnel && pos.z >= TUNNEL.END_Z - 0.05 && pos.z <= TUNNEL.ROOF_END_Z - 0.05 && feetY < -0.55) {
        if (playerState) playerState.inTunnel = true;
      } else if (enemySapCompleted && alignedWithTunnel && pos.z <= -TUNNEL.END_Z + 0.05 && pos.z >= -TUNNEL.ROOF_END_Z + 0.05 && feetY < -0.55) {
        if (playerState) playerState.inTunnel = true;
      }
      pos.x = THREE.MathUtils.clamp(pos.x, -13.5, 13.5);
      return;
    }

    // 3. OPPOSING ENEMY TRENCH (jumped over the enemy parapet or emerged from Enemy Sap!)
    if (pos.z <= TRENCH.ENEMY_PARAPET_Z + 0.15) {
      pos.x = THREE.MathUtils.clamp(pos.x, -8.0, 8.0);
      const canEnterEnemySap = expansion.enemyTunnelStage > 0 && alignedWithTunnel && feetY < -1.1;
      if (pos.z > TRENCH.ENEMY_PARAPET_Z - radius && feetY < TRENCH.STEP_Y + 0.26) {
        if (canEnterEnemySap) {
          if (playerState) playerState.inTunnel = true;
          pos.x = THREE.MathUtils.clamp(pos.x, tMinX, tMaxX);
          pos.z = Math.min(pos.z, enemyFrontZ - radius);
          return;
        }
        pos.z = TRENCH.ENEMY_PARAPET_Z - radius;
      }
      pos.z = Math.max(pos.z, TRENCH.ENEMY_REAR_Z + radius);
      return;
    }

    // 4. HOME TRENCH SECTOR (base + dug wings + rear fox dens + flat sap entry + JUMPING OVER PARAPET!)
    const minX = -8.0 - expansion.leftStage * 1.28;
    const maxX = 8.0 + expansion.rightStage * 1.28;

    const canEnterSap = expansion.tunnelStage > 0 && alignedWithTunnel && feetY < -1.1;
    const canVaultParapet = feetY >= TRENCH.STEP_Y + 0.26 && Math.abs(pos.x) <= 11.8;

    if (pos.z < TRENCH.ALLIED_PARAPET_Z + radius) {
      if (canEnterSap) {
        if (playerState) playerState.inTunnel = true;
        pos.x = THREE.MathUtils.clamp(pos.x, tMinX, tMaxX);
        pos.z = Math.max(pos.z, homeFrontZ + radius);
        return;
      } else if (canVaultParapet) {
        pos.x = THREE.MathUtils.clamp(pos.x, minX, maxX);
        return;
      } else {
        pos.z = TRENCH.ALLIED_PARAPET_Z + radius;
      }
    }

    let maxZ = TRENCH.ALLIED_REAR_Z - radius;
    for (const alc of expansion.alcoves) {
      if (alc.stage > 0 && pos.x >= alc.xMin + radius && pos.x <= alc.xMax - radius) {
        maxZ = TRENCH.ALLIED_ALCOVE_REAR_Z - radius - 0.18;
        break;
      }
    }

    if (pos.z > TRENCH.ALLIED_REAR_Z - radius + 0.05) {
      const alc = expansion.alcoves.find(
        (a) => a.stage > 0 && pos.x >= a.xMin - 0.15 && pos.x <= a.xMax + 0.15
      );
      if (alc) {
        pos.x = THREE.MathUtils.clamp(pos.x, alc.xMin + radius, alc.xMax - radius);
      } else {
        pos.z = TRENCH.ALLIED_REAR_Z - radius;
      }
    } else {
      pos.x = THREE.MathUtils.clamp(pos.x, minX, maxX);
    }

    pos.z = Math.min(pos.z, maxZ);
  }

  // Exact player floor height: 100% FLAT inside BOTH Sap Tunnels (-1.65) + Firing Step (-1.05) in mid-field Foxholes!
  function getPlayerFloorY(x, z, inTunnel = false) {
    const inPortalX = Math.abs(x - TUNNEL.X) < TUNNEL.HALF_W + 0.08;

    if (inTunnel) {
      if (z > 0 && expansion.tunnelStage >= TUNNEL.SEGMENTS && z < TUNNEL.END_Z + 0.9) {
        return TRENCH.STEP_Y;
      }
      if (z < 0 && expansion.enemyTunnelStage >= TUNNEL.SEGMENTS && z > -TUNNEL.END_Z - 0.9) {
        return TRENCH.STEP_Y;
      }
      return TRENCH.FLOOR_Y; // 100% FLAT everywhere else inside either sap tunnel!
    }

    // Above-ground No Man's Land sculpted craters & parapet lips!
    if (z < TRENCH.ALLIED_PARAPET_Z - 0.25 && z > TRENCH.ENEMY_PARAPET_Z + 0.25) {
      const absZ = Math.abs(z);
      if (absZ > 12.15) {
        return TRENCH.SILL_Y + 0.04;
      }
      // Stepping into EITHER open-sky completed Forward Sap Foxhole pit from No Man's Land!
      if (expansion.tunnelStage >= TUNNEL.SEGMENTS && inPortalX && z >= TUNNEL.END_Z - 0.05 && z <= TUNNEL.ROOF_END_Z - 0.05) {
        return z < TUNNEL.END_Z + 0.9 ? TRENCH.STEP_Y : TRENCH.FLOOR_Y;
      }
      if (expansion.enemyTunnelStage >= TUNNEL.SEGMENTS && inPortalX && z <= -TUNNEL.END_Z + 0.05 && z >= -TUNNEL.ROOF_END_Z + 0.05) {
        return z > -TUNNEL.END_Z - 0.9 ? TRENCH.STEP_Y : TRENCH.FLOOR_Y;
      }
      return getNoMansLandHeight(x, z);
    }

    if (Math.abs(Math.abs(z) - TRENCH.ALLIED_PARAPET_Z) <= 0.25) {
      return TRENCH.SILL_Y + 0.02;
    }

    if (z > 0) {
      if (z < TRENCH.ALLIED_STEP_BACK_Z && !inPortalX) {
        if (defenseModeActive) {
          for (const nest of mgNests) {
            if (Math.abs(x - nest.x) < 0.72) {
              return TRENCH.STEP_Y + 0.21;
            }
          }
        }
        return TRENCH.STEP_Y;
      }
      return TRENCH.FLOOR_Y;
    }

    if (z > TRENCH.ENEMY_STEP_BACK_Z && !inPortalX) {
      return TRENCH.STEP_Y;
    }
    return TRENCH.FLOOR_Y;
  }

  // Check if player is under EITHER covered sap tunnel roof (|Z| > ROOF_END_Z) vs open-sky mid-field foxholes
  function isUnderSapRoof(pos, inTunnel) {
    const absZ = Math.abs(pos.z);
    return Boolean(inTunnel && absZ > TUNNEL.ROOF_END_Z - 0.12 && absZ < TRENCH.ALLIED_PARAPET_Z + 0.15);
  }

  function applyPlayerFaction(factionId) {
    const isGerman = factionId === 'german';
    for (const g of rationGroups.homeLucky) g.visible = !isGerman;
    for (const g of rationGroups.homeGerman) g.visible = isGerman;
    for (const g of rationGroups.enemyGerman) g.visible = !isGerman;
    for (const g of rationGroups.enemyLucky) g.visible = isGerman;
    pennantMat.color.setHex(isGerman ? 0x5c6f46 : 0x702624);
    const sleeveHex = isGerman ? 0x4f5a52 : 0x675b42;
    for (const sm of mgSleeveMaterials) sm.color.setHex(sleeveHex);
  }

  function isInsideTunnel(pos) {
    return pos.z < 12.85 && pos.z > 0.1 && pos.y < -1.1;
  }

  function getExpansionMeters() {
    const wingM = (expansion.leftStage + expansion.rightStage) * 1.28;
    const alcM = expansion.alcoves.reduce((acc, a) => acc + a.stage * 0.8, 0);
    const tunM = expansion.tunnelStage * ((TUNNEL.START_Z - TUNNEL.END_Z) / TUNNEL.SEGMENTS);
    return Number((wingM + alcM + tunM).toFixed(1));
  }

  // Dynamic ambient update
  function update(dt, elapsed, onDistantArtillery) {
    for (const l of lanterns) {
      l.light.intensity =
        l.baseIntensity +
        Math.sin(elapsed * 8.5 + l.phase) * 0.22 +
        Math.sin(elapsed * 19.3 + l.phase * 1.7) * 0.1;
    }

    const fPos = pennant.geometry.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fx = fPos.getX(i) + 0.39;
      fPos.setZ(i, Math.sin(elapsed * 5.2 + fx * 6.5) * 0.08 * fx);
    }
    fPos.needsUpdate = true;

    const arr = atmosphereParticles.geometry.attributes.position.array;
    for (let i = 0; i < particleCount; i++) {
      arr[i * 3] += dt * (0.45 + pSpeeds[i] * 0.25);
      arr[i * 3 + 1] -= dt * (0.45 + pSpeeds[i] * 0.35);
      if (arr[i * 3 + 1] < -1.5) arr[i * 3 + 1] = 12.5;
      if (arr[i * 3] > 22) arr[i * 3] = -22;
    }
    atmosphereParticles.geometry.attributes.position.needsUpdate = true;

    nextBarrageTime -= dt;
    if (nextBarrageTime <= 0) {
      nextBarrageTime = 7 + Math.random() * 11;
      barrageLight.position.set((Math.random() - 0.5) * 60, 12 + Math.random() * 6, -48);
      barrageFlash = 38 + Math.random() * 26;
      if (onDistantArtillery) onDistantArtillery();
    }
    if (barrageFlash > 0.05) {
      barrageFlash *= Math.pow(0.04, dt);
      barrageLight.intensity = barrageFlash;
    } else {
      barrageLight.intensity = 0;
    }
  }

  // Allied Lucky Strike ration interaction anchors (both dugout ration crate & center sill pack!)
  const alliedCigaretteSpots = [
    new THREE.Vector3(-0.25, TRENCH.FLOOR_Y + 0.72, TRENCH.ALLIED_REAR_Z - 0.44),
    new THREE.Vector3(-0.58, TRENCH.SILL_Y + 0.095, TRENCH.ALLIED_PARAPET_Z - 0.26),
  ];
  const enemyCigarettePos = new THREE.Vector3(0.25, TRENCH.FLOOR_Y + 0.72, TRENCH.ENEMY_REAR_Z + 0.44);

  function isNearAlliedCigarettes(pos) {
    return alliedCigaretteSpots.some((spot) => {
      const dx = pos.x - spot.x;
      const dz = pos.z - spot.z;
      return Math.hypot(dx, dz) < 2.15;
    });
  }

  return {
    worldGroup,
    solidColliders,
    destructibles,
    landmines,
    digBlocks,
    expansion,
    mgNests,
    alliedCigaretteSpots,
    enemyCigarettePos,
    isNearAlliedCigarettes,
    setDefenseMode,
    getNearbyMgNest,
    getMgNestById,
    damageDestructible,
    damageDestructiblesInRadius,
    resetDestructibles,
    disarmMineVisual,
    resetMines,
    resetDigging,
    advanceEnemySap,
    getDigTarget,
    performShovelDig,
    clampAlliedPosition,
    getPlayerFloorY,
    isInsideTunnel,
    isUnderSapRoof,
    applyPlayerFaction,
    getExpansionMeters,
    update,
  };
}
