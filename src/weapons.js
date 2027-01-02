import * as THREE from 'three';
import { CLASSES, FACTIONS, WEAPONS } from './constants.js';

export class WeaponSystem {
  constructor(camera, sound, effects, textures = null, assets = null) {
    this.camera = camera;
    this.sound = sound;
    this.effects = effects;
    this.textures = textures;
    this.assets = assets;

    // Root viewmodel group attached to camera
    this.root = new THREE.Group();
    this.camera.add(this.root);

    // Build detailed WW1 3D viewmodels (procedural fallbacks upgraded seamlessly to real CC0/CC-BY 3D models!)
    this.models = {};
    this.rifleParts = {};
    this.revolverParts = {};
    this.smgParts = {};
    this.hmgParts = {};
    this.bazookaParts = {};
    this.sapperParts = {};
    this.sleeveMaterials = [];
    this._buildSMLE();
    this._buildWebley();
    this._buildSMG();
    this._buildHMG();
    this._buildBazooka();
    this._buildShovel();
    this._buildSapperKit();
    this._buildCigaretteView();

    this.state = {
      factionId: 'us',
      classId: 'rifleman',
      primaryId: 'rifle',
      current: 'rifle',
      ammo: {
        rifle: WEAPONS.rifle.magSize,
        smg: WEAPONS.smg.magSize,
        hmg: WEAPONS.hmg.magSize,
        bazooka: WEAPONS.bazooka.magSize,
        revolver: WEAPONS.revolver.magSize,
        shovel: 0,
        sapper: 0,
      },
      reserve: {
        rifle: WEAPONS.rifle.reserveAmmo,
        smg: WEAPONS.smg.reserveAmmo,
        hmg: WEAPONS.hmg.reserveAmmo,
        bazooka: WEAPONS.bazooka.reserveAmmo,
        revolver: WEAPONS.revolver.reserveAmmo,
        shovel: 0,
        sapper: 0,
      },
      grenades: 2,
      adsAmount: 0,
      isAds: false,
      bloom: 0,
      hmgHeat: 0,
      hmgOverheated: false,
      hmgSteamTimer: 0,
      fireCooldown: 0,
      boltTimer: 0,
      boltDuration: 0.68,
      boltCasingEjected: false,
      smgBoltKick: 0,
      pistolSlideKick: 0,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: 0,
      swapTimer: 0,
      recoilKickZ: 0,
      recoilKickRot: 0,
      throwAnimTimer: 0,
      digAnimTimer: 0,
    };

    this.bobPhase = 0;
    this.swayTime = 0;
    this._setVisibleWeapon('rifle');

    if (this.assets) {
      this.assets.onModelsReady((lib) => this._attachLoadedWeapons(lib));
    }
  }

  _syncFactionSidearm() {
    if (!this.revolverParts.usGltf && !this.revolverParts.germanGltf) return;
    const isGerman = this.state.factionId === 'german';
    if (this.revolverParts.usGltf) this.revolverParts.usGltf.visible = !isGerman;
    if (this.revolverParts.germanGltf) this.revolverParts.germanGltf.visible = isGerman;
    // Align sculpted right hand cleanly to the active sidearm grip
    if (this.revolverParts.rightHand) {
      if (isGerman && this.revolverParts.germanGltf) {
        this.revolverParts.rightHand.position.set(0, -0.022, 0.024);
      } else {
        this.revolverParts.rightHand.position.set(0, -0.028, 0.032);
      }
    }
  }

  _tuneLoadedWeaponMaterials(root, opts = {}) {
    root.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = false; // Avoid close-up self-shadow artifacts on camera-attached viewmodels
      obj.receiveShadow = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || !m.isMeshStandardMaterial) continue;
        // Direct-lit PBR balance (without HDRI envMap, metalness=1.0 goes too dark in trench shadows)
        if (m.metalness > 0.58) m.metalness = 0.54;
        if (m.roughness < 0.28) m.roughness = 0.32;
        if (opts.tint !== undefined) m.color.multiply(new THREE.Color(opts.tint));
        if (opts.bumpMap && !m.normalMap && !m.bumpMap) {
          m.bumpMap = opts.bumpMap;
          m.bumpScale = opts.bumpScale ?? 0.008;
        }
        if (opts.minRoughness !== undefined && m.roughness < opts.minRoughness) {
          m.roughness = opts.minRoughness;
        }
        if (opts.maxMetalness !== undefined && m.metalness > opts.maxMetalness) {
          m.metalness = opts.maxMetalness;
        }
        m.needsUpdate = true;
      }
    });
  }

  _attachLoadedWeapons(lib) {
    // 1. REAL POLY HAVEN CC0 BOLT-ACTION RIFLE (with real rigged 2-piece 3D bolt cycling in the receiver!)
    const rifleGltf = lib.cloneRawModel('boltRifle');
    if (rifleGltf) {
      const gltfBolts = [];
      rifleGltf.traverse((obj) => {
        const n = (obj.name || '').toLowerCase();
        if (n.includes('scope') || n.includes('bullet')) {
          obj.visible = false;
          return;
        }
        if (n.includes('bolt_a') || n.includes('bolt_b')) {
          obj.userData.origX = obj.position.x;
          gltfBolts.push(obj);
        }
      });
      this._tuneLoadedWeaponMaterials(rifleGltf);
      // Original GLTF faces +X, top +Y, bolt handle +Z -> Ry(+PI/2) faces -Z with bolt handle cleanly on +X!
      rifleGltf.rotation.y = Math.PI / 2;
      rifleGltf.scale.setScalar(0.94);
      rifleGltf.position.set(0, 0.0226, -0.22); // Iron sights aligned at local y = 0.092 (exact ADS center!)
      this.models.rifle.add(rifleGltf);
      if (this.rifleParts.procGroup) this.rifleParts.procGroup.visible = false;
      this.rifleParts.gltfRoot = rifleGltf;
      this.rifleParts.gltfBolts = gltfBolts;
      if (this.rifleParts.leftHand) {
        this.rifleParts.leftHand.position.set(-0.002, 0.014, -0.36);
      }
      if (this.rifleParts.leftArm) {
        this.rifleParts.leftArm.position.set(-0.090, -0.084, -0.18);
      }
    }

    // 2A. REAL 2.2k-TRI REVOLVER (U.S. Colt M1917 .45 — with real rotating 6-shot cylinder & 6 individual bullets!)
    const revGltf = lib.cloneRawModel('revolver');
    if (revGltf) {
      this._tuneLoadedWeaponMaterials(revGltf, {
        bumpMap: this.textures?.gunmetalBump || null,
        bumpScale: 0.005,
        minRoughness: 0.36,
        maxMetalness: 0.56,
      });
      // Re-pivot Revolving_Cylinder & Bullets around their exact cylinder centerline (0, 3.40, -4.74) in Revovler_Magnum space!
      const cylNode = revGltf.getObjectByName('Revolving_Cylinder');
      const bulletsNode = revGltf.getObjectByName('Bullets');
      let usCylinderPivot = null;
      if (cylNode && cylNode.parent) {
        const parent = cylNode.parent;
        usCylinderPivot = new THREE.Group();
        usCylinderPivot.position.set(0, 3.40, -4.74);
        parent.add(usCylinderPivot);
        cylNode.position.set(0, -3.40, 4.74);
        usCylinderPivot.add(cylNode);
        if (bulletsNode) {
          bulletsNode.position.set(0, -3.40, 4.74);
          usCylinderPivot.add(bulletsNode);
        }
      }
      // Model already faces -Z, up +Y, right +X!
      revGltf.scale.setScalar(1.12);
      revGltf.position.set(0, -0.007, -0.11); // Iron sights aligned at local y = 0.088!
      this.models.revolver.add(revGltf);
      this.revolverParts.usGltf = revGltf;
      this.revolverParts.usCylinderPivot = usCylinderPivot;
    }

    // 2B. REAL POLY HAVEN CC0 SERVICE PISTOL (German Empire Luger P08 / Officer Sidearm — with real reciprocating slide!)
    const pistolGltf = lib.cloneRawModel('servicePistol');
    if (pistolGltf) {
      let germanSlide = null;
      pistolGltf.traverse((obj) => {
        const n = (obj.name || '').toLowerCase();
        if (n.endsWith('_b') || n.includes('magazine') || n.includes('bullet')) {
          obj.visible = false;
          return;
        }
        if (n.includes('slide_a')) {
          obj.userData.origX = obj.position.x;
          germanSlide = obj;
        }
      });
      this._tuneLoadedWeaponMaterials(pistolGltf);
      pistolGltf.rotation.y = Math.PI / 2;
      pistolGltf.scale.setScalar(1.22);
      pistolGltf.position.set(0, -0.0078, -0.04); // Iron sights aligned at local y = 0.088!
      this.models.revolver.add(pistolGltf);
      this.revolverParts.germanGltf = pistolGltf;
      this.revolverParts.germanSlide = germanSlide;
    }

    if ((revGltf || pistolGltf) && this.revolverParts.procGroup) {
      this.revolverParts.procGroup.visible = false;
      this._syncFactionSidearm();
    }

    // 3. REAL QUATERNIUS CC0 PERFORATED-SHROUD TRENCH SMG!
    const smgGltf = lib.cloneRawModel('trenchSmg');
    if (smgGltf) {
      this._tuneLoadedWeaponMaterials(smgGltf, {
        tint: 0xcbc0ae, // Weathered 1917 trench patina
        bumpMap: this.textures?.gunmetalBump || null,
        bumpScale: 0.007,
        minRoughness: 0.52,
        maxMetalness: 0.36,
      });
      // Original GLB faces +Z -> Ry(PI) points perforated barrel straight along -Z!
      smgGltf.rotation.y = Math.PI;
      smgGltf.scale.setScalar(0.64);
      smgGltf.position.set(0, -0.088, -0.12); // Top sight line right at local y = 0.088, full perforated shroud in view!
      this.models.smg.add(smgGltf);
      if (this.smgParts.procGroup) this.smgParts.procGroup.visible = false;
      this.smgParts.gltfRoot = smgGltf;
      if (this.smgParts.leftHand) {
        this.smgParts.leftHand.position.set(-0.002, -0.022, -0.26);
      }
    }
  }

  setFaction(factionId) {
    const f = FACTIONS[factionId] || FACTIONS.us;
    this.state.factionId = f.id;
    for (const mat of this.sleeveMaterials) {
      mat.color.setHex(f.sleeveColor);
    }
    this._syncFactionSidearm();
  }

  getDisplayWeaponName(mountedNest = null) {
    const f = FACTIONS[this.state.factionId] || FACTIONS.us;
    const id = this.state.current;
    if (id === 'rifle') return f.rifleName;
    if (id === 'revolver') return f.revolverName;
    if (id === 'smg') return f.smgName;
    if (id === 'hmg') return (mountedNest && mountedNest.displayName) || f.hmgName;
    return WEAPONS[id].name;
  }

  setClass(classId, swapNow = false) {
    const cls = CLASSES[classId] || CLASSES.rifleman;
    this.state.classId = cls.id;
    this.state.primaryId = cls.primary;
    if (swapNow) {
      this.state.ammo[cls.primary] = WEAPONS[cls.primary].magSize;
      this.state.reserve[cls.primary] = WEAPONS[cls.primary].reserveAmmo;
      this.state.grenades = Math.max(this.state.grenades, cls.grenades);
      this.switchWeapon(cls.primary);
    }
  }

  resetForRound(classId = this.state.classId, forcePrimary = null) {
    const cls = CLASSES[classId] || CLASSES.rifleman;
    const primary = forcePrimary || cls.primary;
    this.state.classId = cls.id;
    this.state.primaryId = primary;
    this.state.current = primary;
    this.state.ammo.rifle = WEAPONS.rifle.magSize;
    this.state.ammo.smg = WEAPONS.smg.magSize;
    this.state.ammo.hmg = WEAPONS.hmg.magSize;
    this.state.ammo.bazooka = WEAPONS.bazooka.magSize;
    this.state.ammo.revolver = WEAPONS.revolver.magSize;
    this.state.reserve.rifle = WEAPONS.rifle.reserveAmmo;
    this.state.reserve.smg = WEAPONS.smg.reserveAmmo;
    this.state.reserve.hmg = WEAPONS.hmg.reserveAmmo;
    this.state.reserve.bazooka = WEAPONS.bazooka.reserveAmmo;
    this.state.reserve.revolver = WEAPONS.revolver.reserveAmmo;
    this.state.grenades = forcePrimary === 'hmg' ? 3 : cls.grenades;
    this.state.adsAmount = 0;
    this.state.isAds = false;
    this.state.bloom = 0;
    this.state.hmgHeat = 0;
    this.state.hmgOverheated = false;
    this.state.hmgSteamTimer = 0;
    this.state.fireCooldown = 0;
    this.state.boltTimer = 0;
    this.state.smgBoltKick = 0;
    this.state.reloading = false;
    this.state.reloadTimer = 0;
    this.state.swapTimer = 0;
    this.state.recoilKickZ = 0;
    this.state.recoilKickRot = 0;
    this.state.throwAnimTimer = 0;
    this.state.digAnimTimer = 0;
    this._setVisibleWeapon(primary);
  }

  resupplyForWave() {
    this.state.ammo.hmg = WEAPONS.hmg.magSize;
    this.state.reserve.hmg = WEAPONS.hmg.reserveAmmo;
    this.state.ammo.revolver = WEAPONS.revolver.magSize;
    this.state.reserve.revolver = WEAPONS.revolver.reserveAmmo;
    this.state.grenades = Math.min(4, this.state.grenades + 2);
    this.state.hmgHeat = 0;
    this.state.hmgOverheated = false;
    this.state.reloading = false;
  }

  _makeGunMaterials() {
    const woodTex = this.textures?.woodGrain || null;
    const metalBump = this.textures?.gunmetalBump || null;
    const leatherBump = this.textures?.leatherBump || null;
    const woolBump = this.textures?.woolBump || null;
    const checkBump = this.textures?.checkeredGrip || leatherBump || null;

    const sleeveMat = new THREE.MeshStandardMaterial({
      bumpMap: woolBump,
      bumpScale: 0.016,
      color: 0x675b42, // Dynamically updated for U.S. khaki vs German feldgrau
      roughness: 0.92,
      metalness: 0.02,
    });
    this.sleeveMaterials.push(sleeveMat);

    return {
      woodMat: new THREE.MeshStandardMaterial({
        map: woodTex,
        color: woodTex ? 0xdcb896 : 0x694226,
        roughness: 0.56,
        metalness: 0.05,
      }),
      darkWoodMat: new THREE.MeshStandardMaterial({
        map: woodTex,
        color: woodTex ? 0x9b7250 : 0x4d2f1a,
        roughness: 0.64,
        metalness: 0.05,
      }),
      checkeredWoodMat: new THREE.MeshStandardMaterial({
        map: woodTex,
        bumpMap: checkBump,
        bumpScale: 0.018,
        color: woodTex ? 0x7e573a : 0x3f2716,
        roughness: 0.72,
        metalness: 0.04,
      }),
      gunmetalMat: new THREE.MeshStandardMaterial({
        bumpMap: metalBump,
        bumpScale: 0.008,
        color: 0x424a53,
        roughness: 0.34,
        metalness: 0.56,
      }),
      darkSteelMat: new THREE.MeshStandardMaterial({
        bumpMap: metalBump,
        bumpScale: 0.007,
        color: 0x2a2f35,
        roughness: 0.44,
        metalness: 0.5,
      }),
      polishedSteelMat: new THREE.MeshStandardMaterial({
        bumpMap: metalBump,
        bumpScale: 0.004,
        color: 0x8f98a2,
        roughness: 0.22,
        metalness: 0.66,
      }),
      boreMat: new THREE.MeshStandardMaterial({
        color: 0x090a0c,
        roughness: 0.95,
        metalness: 0.1,
      }),
      brassMat: new THREE.MeshStandardMaterial({
        bumpMap: metalBump,
        bumpScale: 0.004,
        color: 0xd9b256,
        roughness: 0.26,
        metalness: 0.66,
      }),
      copperMat: new THREE.MeshStandardMaterial({
        bumpMap: metalBump,
        bumpScale: 0.003,
        color: 0xc97440,
        roughness: 0.28,
        metalness: 0.66,
      }),
      handMat: new THREE.MeshStandardMaterial({
        bumpMap: leatherBump,
        bumpScale: 0.015,
        color: 0x4d3423, // Worn dark brown WW1 leather trench gloves
        roughness: 0.66,
        metalness: 0.08,
      }),
      cuffMat: new THREE.MeshStandardMaterial({
        bumpMap: leatherBump,
        bumpScale: 0.014,
        color: 0x382417,
        roughness: 0.72,
        metalness: 0.06,
      }),
      sleeveMat,
    };
  }

  // Sculpted multi-part leather-gloved hand (palm + 4 articulated fingers + opposable thumb + leather cuff)
  _buildGlovedHand(handMat, cuffMat, style = 'forend') {
    const h = new THREE.Group();

    if (style === 'forend') {
      // Left hand cradling the underside of a rifle or SMG forend
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.026, 0.072), handMat);
      palm.position.set(0, -0.016, 0.004);
      h.add(palm);

      const outerSide = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.072, 8), handMat);
      outerSide.rotation.x = Math.PI / 2;
      outerSide.position.set(-0.026, -0.006, 0.004);
      h.add(outerSide);

      // 4 curled leather fingers wrapping up the right side of the forend
      for (let i = 0; i < 4; i++) {
        const fz = -0.024 + i * 0.016;
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0078, 0.044, 7), handMat);
        finger.position.set(0.027, 0.002, fz);
        finger.rotation.z = 0.14;
        h.add(finger);

        const knuckle = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), handMat);
        knuckle.position.set(0.024, -0.016, fz);
        h.add(knuckle);
      }

      // Opposable thumb resting along the upper-left wood groove
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0095, 0.046, 7), handMat);
      thumb.rotation.set(Math.PI * 0.44, 0, -0.25);
      thumb.position.set(-0.029, 0.012, -0.018);
      h.add(thumb);

      // Stitched leather glove wrist cuff
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.033, 0.034, 10), cuffMat);
      cuff.rotation.set(Math.PI * 0.42, -0.26, 0);
      cuff.position.set(-0.018, -0.026, 0.052);
      h.add(cuff);
    } else if (style === 'revolver') {
      // Right gloved hand gripping checkered bird's-head revolver butt
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.064, 0.042), handMat);
      palm.position.set(0.014, -0.004, 0.018);
      palm.rotation.x = 0.3;
      h.add(palm);

      // 3 lower fingers wrapped tightly around front strap of grip
      for (let i = 0; i < 3; i++) {
        const fy = -0.006 - i * 0.016;
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0078, 0.044, 7), handMat);
        finger.rotation.z = Math.PI / 2;
        finger.position.set(0.0, fy, -0.016 + i * 0.006);
        h.add(finger);
      }

      // Trigger finger reaching cleanly forward into the trigger guard
      const trigFinger = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0072, 0.046, 7), handMat);
      trigFinger.rotation.x = Math.PI * 0.5;
      trigFinger.rotation.y = 0.14;
      trigFinger.position.set(0.018, 0.018, -0.028);
      h.add(trigFinger);

      // Thumb curled up left side of frame near hammer spur
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0096, 0.044, 7), handMat);
      thumb.rotation.set(Math.PI * 0.38, -0.22, 0.25);
      thumb.position.set(-0.022, 0.028, -0.004);
      h.add(thumb);

      // Leather cuff & wrist collar
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.036, 10), cuffMat);
      cuff.rotation.x = Math.PI * 0.4;
      cuff.position.set(0.012, -0.024, 0.056);
      h.add(cuff);
    } else {
      // Spade-grip gunner hand ('spadeL' or 'spadeR')
      const s = style === 'spadeL' ? -1 : 1;
      const palm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.066, 10), handMat);
      palm.scale.set(0.85, 1.0, 1.25);
      palm.position.set(s * 0.013, -0.002, 0.006);
      h.add(palm);

      // 4 wrapped fingers hugging front of walnut spade grip
      for (let i = 0; i < 4; i++) {
        const fy = 0.021 - i * 0.0145;
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0078, 0.036, 7), handMat);
        finger.rotation.z = Math.PI / 2;
        finger.position.set(0, fy, -0.014);
        h.add(finger);
      }

      // Thumb angled inward resting neatly on the brass butterfly trigger!
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0088, 0.036, 7), handMat);
      thumb.rotation.z = s * 1.18;
      thumb.rotation.y = -s * 0.28;
      thumb.position.set(-s * 0.016, 0.021, 0.008);
      h.add(thumb);

      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.033, 0.034, 10), cuffMat);
      cuff.rotation.set(Math.PI * 0.44, -s * 0.2, 0);
      cuff.position.set(s * 0.02, -0.016, 0.046);
      h.add(cuff);
    }

    return h;
  }

  // High-Detail WW1 Bolt-Action Service Rifle (SMLE Mk III / M1903 Springfield)
  _buildSMLE() {
    const g = new THREE.Group();
    const {
      woodMat,
      darkWoodMat,
      checkeredWoodMat,
      gunmetalMat,
      darkSteelMat,
      polishedSteelMat,
      boreMat,
      brassMat,
      handMat,
      cuffMat,
      sleeveMat,
    } = this._makeGunMaterials();

    // === 1. SCULPTED OILED-WALNUT FULL STOCK ===
    // Main forend bed tapering forward toward blunt SMLE nosecap
    const forendRear = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.052, 0.34), woodMat);
    forendRear.position.set(0, 0.021, -0.18);
    g.add(forendRear);

    const forendFront = new THREE.Mesh(new THREE.BoxGeometry(0.041, 0.046, 0.30), woodMat);
    forendFront.position.set(0, 0.026, -0.49);
    g.add(forendFront);

    // Machined side finger grooves recessed along forend flanks
    for (const sx of [-0.0235, 0.0235]) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.22), darkWoodMat);
      groove.position.set(sx, 0.028, -0.25);
      g.add(groove);
    }

    // Two-piece contoured upper wooden handguards with rounded top crown
    const rearGuard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.019, 0.19, 10, 1, false, Math.PI * 0.5, Math.PI),
      darkWoodMat
    );
    rearGuard.rotation.x = Math.PI / 2;
    rearGuard.position.set(0, 0.046, -0.25);
    g.add(rearGuard);

    const frontGuard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019, 0.017, 0.24, 10, 1, false, Math.PI * 0.5, Math.PI),
      darkWoodMat
    );
    frontGuard.rotation.x = Math.PI / 2;
    frontGuard.position.set(0, 0.047, -0.49);
    g.add(frontGuard);

    // Ergonomic checkered pistol-grip wrist + steel wrist socket band
    const wristCollar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.052, 0.024), darkSteelMat);
    wristCollar.position.set(0, 0.018, 0.032);
    g.add(wristCollar);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.17, 10), checkeredWoodMat);
    wrist.rotation.x = Math.PI / 2 + 0.28;
    wrist.scale.set(0.95, 1, 1.15);
    wrist.position.set(0, -0.002, 0.105);
    g.add(wrist);

    // Contoured walnut buttstock with raised cheek comb & brass buttplate!
    const buttBody = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.088, 0.24), woodMat);
    buttBody.position.set(0, -0.044, 0.25);
    buttBody.rotation.x = 0.14;
    g.add(buttBody);

    const cheekComb = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 10), darkWoodMat);
    cheekComb.rotation.x = Math.PI / 2 + 0.12;
    cheekComb.position.set(0, -0.005, 0.255);
    g.add(cheekComb);

    const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.094, 0.012), brassMat);
    buttPlate.position.set(0, -0.058, 0.372);
    buttPlate.rotation.x = 0.12;
    g.add(buttPlate);

    // === 2. STEPPED BLUED BARREL, NOSECAP & BAYONET LUG ===
    const barrelRear = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.0155, 0.42, 12), gunmetalMat);
    barrelRear.rotation.x = Math.PI / 2;
    barrelRear.position.set(0, 0.055, -0.26);
    g.add(barrelRear);

    const barrelFront = new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0128, 0.34, 12), gunmetalMat);
    barrelFront.rotation.x = Math.PI / 2;
    barrelFront.position.set(0, 0.055, -0.58);
    g.add(barrelFront);

    // Recessed dark rifle bore at muzzle crown
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.012, 10), boreMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.055, -0.748);
    g.add(bore);

    // Mid-barrel gleaming brass band + tightening screw + lower sling swivel loop
    const bandMid = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.062, 0.024), brassMat);
    bandMid.position.set(0, 0.036, -0.36);
    g.add(bandMid);

    const bandScrew = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.052, 6), polishedSteelMat);
    bandScrew.rotation.z = Math.PI / 2;
    bandScrew.position.set(0, 0.014, -0.36);
    g.add(bandScrew);

    const frontSwivel = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0024, 6, 10), darkSteelMat);
    frontSwivel.rotation.y = Math.PI / 2;
    frontSwivel.position.set(0, -0.004, -0.36);
    g.add(frontSwivel);

    // Iconic blunt SMLE Mk III steel nosecap + under-barrel bayonet boss & piling swivel!
    const nosecap = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.062, 0.054), darkSteelMat);
    nosecap.position.set(0, 0.041, -0.642);
    g.add(nosecap);

    const noseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.028, 10), gunmetalMat);
    noseCollar.rotation.x = Math.PI / 2;
    noseCollar.position.set(0, 0.055, -0.665);
    g.add(noseCollar);

    const bayonetLug = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0085, 0.058, 8), darkSteelMat);
    bayonetLug.rotation.x = Math.PI / 2;
    bayonetLug.position.set(0, 0.024, -0.688);
    g.add(bayonetLug);

    // === 3. MACHINED RECEIVER, CHARGER BRIDGE, BOX MAG & CURVED TRIGGER ===
    const receiverBase = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.04, 0.20), gunmetalMat);
    receiverBase.position.set(0, 0.048, -0.03);
    g.add(receiverBase);

    // Receiver front chamber ring
    const receiverRing = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.046, 12), gunmetalMat);
    receiverRing.rotation.x = Math.PI / 2;
    receiverRing.position.set(0, 0.054, -0.115);
    g.add(receiverRing);

    // Open ejection recess + gleaming brass .303 cartridge seated in the chamber!
    const breechRecess = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, 0.072), boreMat);
    breechRecess.position.set(0.004, 0.064, -0.042);
    g.add(breechRecess);

    const chamberRound = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0052, 0.056, 8), brassMat);
    chamberRound.rotation.x = Math.PI / 2;
    chamberRound.position.set(0.002, 0.059, -0.045);
    g.add(chamberRound);

    // Authentic SMLE arched stripper-clip charger guide bridge over receiver rear!
    const chargerBridge = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0045, 6, 12, Math.PI), darkSteelMat);
    chargerBridge.position.set(0, 0.062, 0.012);
    g.add(chargerBridge);

    // Protruding 10-round double-stack box magazine with beveled floorplate & catch
    const magBody = new THREE.Mesh(new THREE.BoxGeometry(0.031, 0.056, 0.084), darkSteelMat);
    magBody.position.set(0, -0.012, -0.052);
    magBody.rotation.x = -0.06;
    g.add(magBody);

    const magFloor = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.088), gunmetalMat);
    magFloor.position.set(0, -0.041, -0.054);
    g.add(magFloor);

    // Curved trigger guard loop + polished curved trigger!
    const tGuardBow = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0042, 6, 14, Math.PI), darkSteelMat);
    tGuardBow.rotation.set(Math.PI, Math.PI / 2, 0);
    tGuardBow.scale.set(1.45, 0.9, 1);
    tGuardBow.position.set(0, -0.004, 0.028);
    g.add(tGuardBow);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.022, 0.007), polishedSteelMat);
    trigger.position.set(0, -0.013, 0.032);
    trigger.rotation.x = 0.25;
    g.add(trigger);

    // === 4. GRADUATED TANGENT REAR SIGHT & CHAMFERED FRONT SIGHT (Aligned at y = 0.092, x = 0!) ===
    const rearRamp = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.014, 0.056), darkSteelMat);
    rearRamp.position.set(0, 0.071, -0.155);
    g.add(rearRamp);

    const sightSlide = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.007, 0.014), polishedSteelMat);
    sightSlide.position.set(0, 0.079, -0.152);
    g.add(sightSlide);

    const rearEarL = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.019, 0.018), darkSteelMat);
    rearEarL.position.set(-0.011, 0.084, -0.132);
    g.add(rearEarL);

    const rearEarR = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.019, 0.018), darkSteelMat);
    rearEarR.position.set(0.011, 0.084, -0.132);
    g.add(rearEarR);

    // Front sight ramp block + crisp post (tip sits right at y = 0.092!) + protective SMLE ears
    const frontRamp = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.011, 0.028), darkSteelMat);
    frontRamp.position.set(0, 0.070, -0.642);
    g.add(frontRamp);

    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.021, 0.008), darkSteelMat);
    frontPost.position.set(0, 0.081, -0.642);
    g.add(frontPost);

    const frontTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.0038, 0.004, 0.009),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ad })
    );
    frontTip.position.set(0, 0.090, -0.642);
    g.add(frontTip);

    const frontEarL = new THREE.Mesh(new THREE.BoxGeometry(0.0048, 0.027, 0.024), gunmetalMat);
    frontEarL.position.set(-0.014, 0.082, -0.642);
    frontEarL.rotation.z = 0.14;
    g.add(frontEarL);

    const frontEarR = new THREE.Mesh(new THREE.BoxGeometry(0.0048, 0.027, 0.024), gunmetalMat);
    frontEarR.position.set(0.014, 0.082, -0.642);
    frontEarR.rotation.z = -0.14;
    g.add(frontEarR);

    // === 5. ANIMATED POLISHED STEEL BOLT ASSEMBLY (Rest z MUST stay 0.0!) ===
    const boltPivot = new THREE.Group();
    boltPivot.position.set(0, 0.06, 0.0);

    const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.125, 10), polishedSteelMat);
    boltBody.rotation.x = Math.PI / 2;
    boltBody.position.z = -0.008;
    boltPivot.add(boltBody);

    // Rear serrated cocking piece & shroud cap
    const cockingPiece = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.032, 10), darkSteelMat);
    cockingPiece.rotation.x = Math.PI / 2;
    cockingPiece.position.z = 0.064;
    boltPivot.add(cockingPiece);

    const cockingPin = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.006, 0.014, 8), polishedSteelMat);
    cockingPin.rotation.x = Math.PI / 2;
    cockingPin.position.z = 0.082;
    boltPivot.add(cockingPin);

    // Swept bolt handle stem + turned steel bolt ball knob (connected cleanly via unit-vector alignment!)
    const boltStem1 = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0052, 0.030, 8), polishedSteelMat);
    boltStem1.rotation.z = Math.PI / 2 - 0.16;
    boltStem1.position.set(0.022, -0.002, 0.026);
    boltPivot.add(boltStem1);

    const boltStem2 = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.0044, 0.024, 8), polishedSteelMat);
    boltStem2.rotation.z = Math.PI / 2 - 0.92;
    boltStem2.position.set(0.042, -0.013, 0.026);
    boltPivot.add(boltStem2);

    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 10, 10), polishedSteelMat);
    boltKnob.position.set(0.050, -0.023, 0.026);
    boltPivot.add(boltKnob);
    g.add(boltPivot);

    // Group procedural fallback meshes separately so real Poly Haven CC0 rifle replaces them cleanly
    const procGroup = new THREE.Group();
    while (g.children.length) procGroup.add(g.children[0]);
    g.add(procGroup);

    // === 6. SCULPTED LEATHER-GLOVED LEFT HAND & WOOL TUNIC SLEEVE ===
    const leftHand = this._buildGlovedHand(handMat, cuffMat, 'forend');
    leftHand.position.set(-0.004, 0.002, -0.32);
    g.add(leftHand);

    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.34, 10), sleeveMat);
    leftArm.position.set(-0.092, -0.098, -0.14);
    leftArm.rotation.set(Math.PI / 2 + 0.32, 0, 0.36);
    g.add(leftArm);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.056, -0.77);
    g.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(0.034, 0.066, -0.035);
    g.add(ejectAnchor);

    this.rifleParts = { procGroup, boltPivot, muzzleAnchor, ejectAnchor, leftHand, leftArm, gltfBolts: [] };
    this.models.rifle = g;
    this.root.add(g);
  }

  // High-Detail WW1 Top-Break Heavy Service Revolver (Webley Mk VI / Colt M1917)
  _buildWebley() {
    const g = new THREE.Group();
    const {
      checkeredWoodMat,
      gunmetalMat,
      darkSteelMat,
      polishedSteelMat,
      boreMat,
      brassMat,
      copperMat,
      handMat,
      cuffMat,
      sleeveMat,
    } = this._makeGunMaterials();

    // === 1. CHECKERED BIRD'S-HEAD GRIP + STEEL BACKSTRAP + BRASS LANYARD RING ===
    const gripCore = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.112, 0.048), darkSteelMat);
    gripCore.position.set(0, -0.036, 0.042);
    gripCore.rotation.x = 0.34;
    g.add(gripCore);

    // Flared contoured checkered walnut grip panels on both sides
    for (const sx of [-0.015, 0.015]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.104, 0.044), checkeredWoodMat);
      panel.position.set(sx, -0.037, 0.041);
      panel.rotation.x = 0.34;
      g.add(panel);

      const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 8), brassMat);
      medallion.rotation.z = Math.PI / 2;
      medallion.position.set(sx + (sx > 0 ? 0.0042 : -0.0042), -0.032, 0.042);
      g.add(medallion);
    }

    // Iconic WW1 brass lanyard loop at butt heel
    const lanyardCap = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.01, 0.05), darkSteelMat);
    lanyardCap.position.set(0, -0.088, 0.062);
    lanyardCap.rotation.x = 0.34;
    g.add(lanyardCap);

    const lanyardRing = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0024, 6, 12), brassMat);
    lanyardRing.rotation.y = Math.PI / 2;
    lanyardRing.position.set(0, -0.098, 0.068);
    g.add(lanyardRing);

    // === 2. SCULPTED SOLID STEEL FRAME, TOP-BREAK STIRRUP & CURVED TRIGGER GUARD ===
    const lowerFrame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.044, 0.135), gunmetalMat);
    lowerFrame.position.set(0, 0.016, -0.025);
    g.add(lowerFrame);

    // Recoil shield behind the 6-shot cylinder
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.018, 12), gunmetalMat);
    shield.rotation.x = Math.PI / 2;
    shield.position.set(0, 0.043, -0.004);
    g.add(shield);

    // Top-break top strap bridging over the cylinder
    const topStrap = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.012, 0.102), darkSteelMat);
    topStrap.position.set(0, 0.075, -0.046);
    g.add(topStrap);

    // Top-break stirrup latch lever on left side of recoil shield
    const stirrupLatch = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.024, 0.032), polishedSteelMat);
    stirrupLatch.position.set(-0.018, 0.066, -0.008);
    g.add(stirrupLatch);

    // Barrel hinge knuckle under front frame
    const hingePin = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.036, 10), darkSteelMat);
    hingePin.rotation.z = Math.PI / 2;
    hingePin.position.set(0, 0.022, -0.096);
    g.add(hingePin);

    // Curved trigger guard bow + curved polished trigger
    const tGuard = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0042, 6, 14, Math.PI), darkSteelMat);
    tGuard.rotation.set(Math.PI, Math.PI / 2, 0);
    tGuard.scale.set(1.25, 0.95, 1);
    tGuard.position.set(0, -0.002, -0.022);
    g.add(tGuard);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.022, 0.007), polishedSteelMat);
    trigger.position.set(0, -0.009, -0.018);
    trigger.rotation.x = 0.28;
    g.add(trigger);

    // === 3. TRUE 6-CHAMBER FLUTED CYLINDER WITH VISIBLE BRASS CARTRIDGE RIMS! ===
    // Built along local Z axis so `cylinder.rotation.z += Math.PI / 3` indexes cleanly on every shot!
    const cylinder = new THREE.Group();
    cylinder.position.set(0, 0.043, -0.048);

    const cylCore = new THREE.Mesh(new THREE.CylinderGeometry(0.0275, 0.0275, 0.062, 18), gunmetalMat);
    cylCore.rotation.x = Math.PI / 2;
    cylinder.add(cylCore);

    // 6 machined dark flutes + 6 gleaming .455/.45 brass cartridge rims & copper primers peeking at rear!
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const fluteAng = ang + Math.PI / 6;
      const flute = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.046, 6), darkSteelMat);
      flute.rotation.x = Math.PI / 2;
      flute.position.set(Math.cos(fluteAng) * 0.0255, Math.sin(fluteAng) * 0.0255, -0.002);
      cylinder.add(flute);

      const cx = Math.cos(ang) * 0.0155;
      const cy = Math.sin(ang) * 0.0155;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0068, 0.004, 8), brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(cx, cy, 0.0315);
      cylinder.add(rim);

      const primer = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0048, 6), copperMat);
      primer.rotation.x = Math.PI / 2;
      primer.position.set(cx, cy, 0.0322);
      cylinder.add(primer);
    }

    // Center extraction star ratchet hub
    const cylPin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.068, 8), polishedSteelMat);
    cylPin.rotation.x = Math.PI / 2;
    cylinder.add(cylPin);
    g.add(cylinder);

    // === 4. TAPERED OCTAGONAL RIBBED BARREL + UNDERLUG + HOLLOW BORE ===
    const barrelGeo = new THREE.CylinderGeometry(0.0135, 0.0165, 0.21, 8);
    barrelGeo.rotateY(Math.PI / 8); // Align octagonal flats cleanly horizontal/vertical BEFORE tipping along -Z!
    const barrel = new THREE.Mesh(barrelGeo, gunmetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, -0.19);
    g.add(barrel);

    // Full-length top sight rib & under-barrel extractor lug/rod
    const topRib = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.009, 0.205), darkSteelMat);
    topRib.position.set(0, 0.069, -0.188);
    g.add(topRib);

    const underLug = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.145), darkSteelMat);
    underLug.position.set(0, 0.038, -0.16);
    g.add(underLug);

    const ejectorRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.12, 8), polishedSteelMat);
    ejectorRod.rotation.x = Math.PI / 2;
    ejectorRod.position.set(0, 0.034, -0.22);
    g.add(ejectorRod);

    // Recessed dark .455 muzzle bore
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.0082, 0.0082, 0.012, 10), boreMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.055, -0.294);
    g.add(bore);

    // === 5. SCULPTED SPURRED HAMMER ===
    const hammer = new THREE.Group();
    hammer.position.set(0, 0.052, 0.018);
    const hammerBody = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.028, 0.018), polishedSteelMat);
    hammerBody.position.set(0, 0.008, 0.008);
    hammerBody.rotation.x = -0.35;
    hammer.add(hammerBody);
    const hammerSpur = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.007, 0.018), darkSteelMat);
    hammerSpur.position.set(0, 0.022, 0.021);
    hammerSpur.rotation.x = 0.25;
    hammer.add(hammerSpur);
    g.add(hammer);

    // === 6. CRISP IRON SIGHTS (Aligned at local y = 0.088, x = 0!) ===
    const rearL = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.013, 0.014), darkSteelMat);
    rearL.position.set(-0.009, 0.081, -0.004);
    g.add(rearL);
    const rearR = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.013, 0.014), darkSteelMat);
    rearR.position.set(0.009, 0.081, -0.004);
    g.add(rearR);

    const frontBlade = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, 0.022), darkSteelMat);
    frontBlade.position.set(0, 0.079, -0.278);
    g.add(frontBlade);
    const frontTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.0042, 0.004, 0.012),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ad })
    );
    frontTip.position.set(0, 0.086, -0.278);
    g.add(frontTip);

    // Group procedural revolver meshes separately so real GLB Revolver / Poly Haven Service Pistol replaces them
    const procGroup = new THREE.Group();
    while (g.children.length) procGroup.add(g.children[0]);
    g.add(procGroup);

    // === 7. SCULPTED LEATHER-GLOVED RIGHT HAND & WOOL SLEEVE ===
    const rightHand = this._buildGlovedHand(handMat, cuffMat, 'revolver');
    rightHand.position.set(0, -0.024, 0.036);
    g.add(rightHand);

    const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.032, 0.30, 10), sleeveMat);
    rightArm.position.set(0.032, -0.095, 0.20);
    rightArm.rotation.x = Math.PI / 2 + 0.35;
    g.add(rightArm);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.055, -0.31);
    g.add(muzzleAnchor);

    this.revolverParts = { procGroup, cylinder, hammer, muzzleAnchor, rightHand };
    this.models.revolver = g;
    this.root.add(g);
  }

  // High-Detail 1918 Bergmann MP 18.I Trench SMG (Perforated Cooling Shroud + Angled Side 32rd Mag!)
  _buildSMG() {
    const g = new THREE.Group();
    const {
      woodMat,
      darkWoodMat,
      checkeredWoodMat,
      gunmetalMat,
      darkSteelMat,
      polishedSteelMat,
      boreMat,
      brassMat,
      handMat,
      cuffMat,
      sleeveMat,
    } = this._makeGunMaterials();

    // === 1. SCULPTED WALNUT CARBINE STOCK & CURVED TRIGGER GUARD ===
    const foreStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.31), woodMat);
    foreStock.position.set(0, 0.015, -0.145);
    g.add(foreStock);

    // Side grip grooves along wooden forend cradle
    for (const sx of [-0.0245, 0.0245]) {
      const groove = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.17), darkWoodMat);
      groove.position.set(sx, 0.018, -0.18);
      g.add(groove);
    }

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.022, 0.16, 10), checkeredWoodMat);
    wrist.rotation.x = Math.PI / 2 + 0.27;
    wrist.scale.set(0.95, 1, 1.15);
    wrist.position.set(0, -0.008, 0.072);
    g.add(wrist);

    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.086, 0.22), woodMat);
    butt.position.set(0, -0.048, 0.22);
    butt.rotation.x = 0.14;
    g.add(butt);

    const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.09, 0.011), brassMat);
    buttPlate.position.set(0, -0.062, 0.332);
    buttPlate.rotation.x = 0.12;
    g.add(buttPlate);

    const tGuard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14, Math.PI), darkSteelMat);
    tGuard.rotation.set(Math.PI, Math.PI / 2, 0);
    tGuard.scale.set(1.35, 0.9, 1);
    tGuard.position.set(0, -0.012, 0.008);
    g.add(tGuard);

    const trigger = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.02, 0.007), polishedSteelMat);
    trigger.position.set(0, -0.02, 0.01);
    trigger.rotation.x = 0.22;
    g.add(trigger);

    // === 2. MACHINED TUBULAR STEEL RECEIVER + MILLED EJECTION SLOT + BOLT ===
    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.0245, 0.0245, 0.28, 16), gunmetalMat);
    receiver.rotation.x = Math.PI / 2;
    receiver.position.set(0, 0.054, -0.11);
    g.add(receiver);

    // Rear receiver end-cap with takedown catch button
    const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0265, 0.0265, 0.026, 16), darkSteelMat);
    endCap.rotation.x = Math.PI / 2;
    endCap.position.set(0, 0.054, 0.036);
    g.add(endCap);

    const capKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 10), brassMat);
    capKnob.rotation.x = Math.PI / 2;
    capKnob.position.set(0, 0.054, 0.053);
    g.add(capKnob);

    // Right-side milled ejection port exposing gleaming polished steel inner bolt!
    const ejectSlot = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.056), boreMat);
    ejectSlot.position.set(0.022, 0.058, -0.175);
    g.add(ejectSlot);

    const innerBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.044, 10), polishedSteelMat);
    innerBolt.rotation.x = Math.PI / 2;
    innerBolt.position.set(0.010, 0.056, -0.172);
    g.add(innerBolt);

    // Longitudinal bolt-handle track slot on right receiver wall
    const boltTrack = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.009, 0.11), boreMat);
    boltTrack.position.set(0.0235, 0.056, -0.068);
    g.add(boltTrack);

    // Reciprocating right-side charging handle group (rest z = -0.08 preserved for animation!)
    const boltKnob = new THREE.Group();
    boltKnob.position.set(0.024, 0.056, -0.08);
    const chStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0048, 0.028, 8), polishedSteelMat);
    chStem.rotation.z = Math.PI / 2;
    chStem.position.set(0.012, 0, 0);
    boltKnob.add(chStem);
    const chBall = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 0.014, 10), darkSteelMat);
    chBall.rotation.z = Math.PI / 2;
    chBall.position.set(0.026, 0, 0);
    boltKnob.add(chBall);
    g.add(boltKnob);

    // Brass barrel-to-receiver takedown collar ring
    const barrelCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.0268, 0.0268, 0.018, 16), brassMat);
    barrelCollar.rotation.x = Math.PI / 2;
    barrelCollar.position.set(0, 0.054, -0.252);
    g.add(barrelCollar);

    // === 3. SIGNATURE PERFORATED COOLING JACKET + INNER BARREL + HOLLOW BORE ===
    // Inner blued steel barrel running continuously through the jacket to the muzzle
    const innerBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.013, 0.34, 12), darkSteelMat);
    innerBarrel.rotation.x = Math.PI / 2;
    innerBarrel.position.set(0, 0.054, -0.41);
    g.add(innerBarrel);

    // Outer ventilated air-cooling shroud
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0235, 0.27, 16), gunmetalMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.054, -0.39);
    g.add(shroud);

    // Front reinforced muzzle collar ring around shroud tip
    const shroudFrontCap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.016, 16), darkSteelMat);
    shroudFrontCap.rotation.x = Math.PI / 2;
    shroudFrontCap.position.set(0, 0.054, -0.52);
    g.add(shroudFrontCap);

    // Multi-angle dark oval cooling perforations stamped around the MP 18 barrel shroud!
    for (let i = 0; i < 6; i++) {
      const vz = -0.285 - i * 0.039;
      for (let a = 0; a < 6; a++) {
        const ang = (a / 6) * Math.PI * 2 + (i % 2) * (Math.PI / 6);
        const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.0058, 0.0058, 0.005, 8), boreMat);
        vent.scale.set(1.0, 1.0, 1.65);
        vent.position.set(Math.cos(ang) * 0.0218, 0.054 + Math.sin(ang) * 0.0218, vz);
        vent.rotation.z = ang - Math.PI / 2;
        g.add(vent);
      }
    }

    // Hollow 9mm muzzle bore at barrel crown
    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.0072, 0.0072, 0.012, 10), boreMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.054, -0.578);
    g.add(bore);

    // === 4. ICONIC LEFT-SIDE ANGLED 32-ROUND STICK MAGAZINE & MAGWELL ===
    const magWell = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.038, 0.054), darkSteelMat);
    magWell.position.set(-0.044, 0.052, -0.205);
    magWell.rotation.y = 0.08;
    g.add(magWell);

    // Brass knurled magazine release button on rear of magwell
    const magRelease = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.012, 8), brassMat);
    magRelease.rotation.x = Math.PI / 2;
    magRelease.position.set(-0.046, 0.052, -0.175);
    g.add(magRelease);

    // Ribbed 32-round side-mounted steel magazine + reinforced floorplate + brass feed lip glint!
    const sideMagGroup = new THREE.Group();
    sideMagGroup.position.set(-0.145, 0.052, -0.215);
    sideMagGroup.rotation.y = 0.09;

    const sideMag = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.024, 0.034), darkSteelMat);
    sideMagGroup.add(sideMag);

    // Stamped longitudinal strengthening ribs along the magazine casing
    for (const ry of [-0.0125, 0.0125]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.003, 0.014), gunmetalMat);
      rib.position.set(0, ry, 0);
      sideMagGroup.add(rib);
    }

    // Thickened magazine base floorplate
    const magBase = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.028, 0.039), gunmetalMat);
    magBase.position.set(-0.106, 0, 0);
    sideMagGroup.add(magBase);

    // Subtle brass 9mm witness dots visible near feed end
    for (let w = 0; w < 3; w++) {
      const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.004, 6), brassMat);
      dot.position.set(0.045 - w * 0.038, 0.013, 0);
      sideMagGroup.add(dot);
    }
    g.add(sideMagGroup);

    // === 5. CRISP FLIP-UP WW1 SMG IRON SIGHTS (Aligned at local y = 0.088, x = 0!) ===
    const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.01, 0.028), darkSteelMat);
    rearBase.position.set(0, 0.076, -0.055);
    g.add(rearBase);
    const rearL = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.014, 0.012), darkSteelMat);
    rearL.position.set(-0.011, 0.083, -0.05);
    g.add(rearL);
    const rearR = new THREE.Mesh(new THREE.BoxGeometry(0.0075, 0.014, 0.012), darkSteelMat);
    rearR.position.set(0.011, 0.083, -0.05);
    g.add(rearR);

    const frontBase = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.022), darkSteelMat);
    frontBase.position.set(0, 0.074, -0.505);
    g.add(frontBase);
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.016, 0.01), darkSteelMat);
    frontPost.position.set(0, 0.082, -0.505);
    g.add(frontPost);
    const frontTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.0042, 0.004, 0.01),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ad })
    );
    frontTip.position.set(0, 0.088, -0.505);
    g.add(frontTip);

    // Group procedural SMG meshes separately so real Quaternius CC0 Trench SMG GLB replaces them cleanly
    const procGroup = new THREE.Group();
    while (g.children.length) procGroup.add(g.children[0]);
    g.add(procGroup);

    // === 6. SCULPTED LEATHER-GLOVED LEFT HAND & WOOL SLEEVE ===
    const leftHand = this._buildGlovedHand(handMat, cuffMat, 'forend');
    leftHand.position.set(-0.004, -0.004, -0.22);
    g.add(leftHand);

    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.30, 10), sleeveMat);
    leftArm.position.set(-0.092, -0.098, -0.05);
    leftArm.rotation.set(Math.PI / 2 + 0.32, 0, 0.36);
    g.add(leftArm);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.054, -0.60);
    g.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(0.036, 0.062, -0.175);
    g.add(ejectAnchor);

    this.smgParts = { procGroup, boltKnob, muzzleAnchor, ejectAnchor, leftHand };
    this.models.smg = g;
    this.root.add(g);
  }

  // High-Detail Water-Cooled WW1 Heavy Machine Gun Fallback Viewmodel (Browning M1917 / MG 08)
  _buildHMG() {
    const g = new THREE.Group();
    const {
      darkWoodMat,
      gunmetalMat,
      darkSteelMat,
      polishedSteelMat,
      boreMat,
      brassMat,
      copperMat,
      handMat,
      cuffMat,
      sleeveMat,
    } = this._makeGunMaterials();

    const jacketMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.008,
      color: 0x4b534e,
      roughness: 0.42,
      metalness: 0.56,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const beltClothMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.woolBump || null,
      bumpScale: 0.015,
      color: 0x9b8c6b,
      roughness: 0.92,
    });
    const boxMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.008,
      color: 0x3f4a3a,
      roughness: 0.66,
      metalness: 0.3,
    });

    // Heavy riveted steel breech receiver box
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.098, 0.35), gunmetalMat);
    receiver.position.set(0, 0.024, -0.10);
    g.add(receiver);

    // Side rivets along receiver plates
    for (const sx of [-0.047, 0.047]) {
      for (let r = 0; r < 5; r++) {
        for (const ry of [-0.016, 0.056]) {
          const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 5), polishedSteelMat);
          rivet.position.set(sx, ry, -0.23 + r * 0.065);
          g.add(rivet);
        }
      }
    }

    // Hinged top feed-cover plate + brass latch
    const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.016, 0.28), darkSteelMat);
    topCover.position.set(0, 0.077, -0.10);
    g.add(topCover);
    const coverLatch = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.012, 0.024), brassMat);
    coverLatch.position.set(0, 0.082, 0.048);
    g.add(coverLatch);

    // Corrugated water-cooling barrel jacket with brass end-caps + 7 machined cooling ribs!
    const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.047, 0.49, 16), jacketMat);
    jacket.rotation.x = Math.PI / 2;
    jacket.position.set(0, 0.032, -0.50);
    g.add(jacket);

    for (const cz of [-0.275, -0.73]) {
      const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.024, 16), brassMat);
      endCap.rotation.x = Math.PI / 2;
      endCap.position.set(0, 0.032, cz);
      g.add(endCap);
    }
    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0465, 0.0042, 6, 16), darkSteelMat);
      ring.position.set(0, 0.032, -0.32 - i * 0.072);
      g.add(ring);
    }
    const steamCap = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.024, 10), brassMat);
    steamCap.position.set(0.024, 0.077, -0.34);
    g.add(steamCap);

    // Heavy conical muzzle booster + dark recessed bore
    const muzzleCone = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.014, 0.095, 12), darkSteelMat);
    muzzleCone.rotation.x = Math.PI / 2;
    muzzleCone.position.set(0, 0.032, -0.79);
    g.add(muzzleCone);

    const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 10), boreMat);
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0.032, -0.835);
    g.add(bore);

    // Twin turned walnut spade grips + brass butterfly trigger + sculpted gloved hands
    const gripBridge = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.022, 0.026), darkSteelMat);
    gripBridge.position.set(0, 0.018, 0.092);
    g.add(gripBridge);
    const butterflyTrig = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.018, 0.014), brassMat);
    butterflyTrig.position.set(0, 0.034, 0.096);
    g.add(butterflyTrig);

    for (const sx of [-0.046, 0.046]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.094, 10), darkWoodMat);
      grip.position.set(sx, 0.015, 0.112);
      g.add(grip);

      const hand = this._buildGlovedHand(handMat, cuffMat, sx < 0 ? 'spadeL' : 'spadeR');
      hand.position.set(sx * 1.05, 0.014, 0.12);
      g.add(hand);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.033, 0.26, 10), sleeveMat);
      arm.position.set(sx * 2.1, -0.062, 0.25);
      arm.rotation.set(Math.PI / 2 + 0.26, 0, sx < 0 ? -0.24 : 0.24);
      g.add(arm);
    }

    // Stamped steel ammo box + curved 7-round brass & copper-spitzer cartridge belt!
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.132, 0.185), boxMat);
    ammoBox.position.set(0.155, -0.036, -0.14);
    g.add(ammoBox);
    const boxLatch = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.028, 0.024), brassMat);
    boxLatch.position.set(0.108, 0.008, -0.14);
    g.add(boxLatch);

    const beltGroup = new THREE.Group();
    beltGroup.position.set(0.092, 0.032, -0.14);
    for (let c = 0; c < 6; c++) {
      const t = c / 5;
      const bx = -0.042 + t * 0.105;
      const by = 0.016 - t * t * 0.056;
      const clothSeg = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.007, 0.068), beltClothMat);
      clothSeg.position.set(bx, by - 0.005, 0);
      clothSeg.rotation.z = -t * 0.72;
      beltGroup.add(clothSeg);

      const brassCase = new THREE.Mesh(new THREE.CylinderGeometry(0.0054, 0.006, 0.048, 7), brassMat);
      brassCase.rotation.x = Math.PI / 2;
      brassCase.position.set(bx, by, 0.008);
      beltGroup.add(brassCase);

      const bulletTip = new THREE.Mesh(new THREE.ConeGeometry(0.0054, 0.024, 7), copperMat);
      bulletTip.rotation.x = -Math.PI / 2;
      bulletTip.position.set(bx, by, -0.028);
      beltGroup.add(bulletTip);
    }
    g.add(beltGroup);

    // Low-profile brass reference bead (NO tall sight ring — mounted HMG cannot be sighted!)
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.01, 0.015), brassMat);
    frontPost.position.set(0, 0.083, -0.72);
    g.add(frontPost);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.032, -0.87);
    g.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(-0.058, 0.02, -0.14);
    g.add(ejectAnchor);

    const steamAnchor = new THREE.Object3D();
    steamAnchor.position.set(0.024, 0.094, -0.34);
    g.add(steamAnchor);

    this.hmgParts = { jacketMat, beltGroup, muzzleAnchor, ejectAnchor, steamAnchor };
    this.models.hmg = g;
    this.root.add(g);
  }

  // =========================================================
  // WW2 M1A1 BAZOOKA 2.36" ANTI-BUNKER ROCKET LAUNCHER
  // =========================================================
  _buildBazooka() {
    const g = new THREE.Group();
    const { darkWoodMat, gunmetalMat, darkSteelMat, brassMat, skinMat, sleeveMat } =
      this._makeGunMaterials();

    const tubeMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.009,
      color: 0x454e37, // Authentic U.S. WW2 olive-drab steel rocket tube!
      roughness: 0.56,
      metalness: 0.44,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xdfb242, // Classic yellow ordnance band near muzzle
      roughness: 0.54,
      metalness: 0.14,
    });
    const warheadMat = new THREE.MeshStandardMaterial({
      color: 0xc24328,
      emissive: 0x421006,
      emissiveIntensity: 0.25,
      roughness: 0.48,
      metalness: 0.28,
    });

    // Main 2.36-inch cylindrical launch tube extending over right shoulder
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 1.18, 16), tubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0, -0.14);
    g.add(tube);

    // Dark hollow bore inside muzzle mouth
    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.08, 14),
      new THREE.MeshBasicMaterial({ color: 0x060708 })
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(0, 0, -0.71);
    g.add(bore);

    // Front flared blast ring + yellow ordnance identification stripe + twin barrel clamping rings
    const frontFunnel = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.046, 0.075, 16), darkSteelMat);
    frontFunnel.rotation.x = Math.PI / 2;
    frontFunnel.position.set(0, 0, -0.71);
    g.add(frontFunnel);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.0458, 0.0458, 0.082, 16), hazardMat);
    stripe.rotation.x = Math.PI / 2;
    stripe.position.set(0, 0, -0.56);
    g.add(stripe);

    for (const rz of [-0.42, -0.10, 0.18]) {
      const clamp = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.005, 6, 16), gunmetalMat);
      clamp.position.set(0, 0, rz);
      g.add(clamp);
    }

    // Rear flared venturi exhaust cone
    const rearCone = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.074, 0.16, 16), darkSteelMat);
    rearCone.rotation.x = Math.PI / 2;
    rearCone.position.set(0, 0, 0.50);
    g.add(rearCone);

    // Side-mounted WW2 M1A1 Flip-Up Rectangular Ladder Sight on the left side of the tube!
    const sightArm = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.014), darkSteelMat);
    sightArm.position.set(-0.058, 0.016, -0.44);
    g.add(sightArm);
    for (const sx of [-0.082, -0.054]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.058, 0.006), darkSteelMat);
      post.position.set(sx, 0.024, -0.44);
      g.add(post);
    }
    for (const sy of [0.002, 0.022, 0.042, 0.052]) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.0038, 0.005), sy === 0.022 ? brassMat : darkSteelMat);
      rung.position.set(-0.068, sy, -0.44);
      g.add(rung);
    }
    // Rear peep-sight ring aligned with the ladder sight at (-0.068, 0.022)
    const rearPeep = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0025, 6, 12), darkSteelMat);
    rearPeep.position.set(-0.068, 0.022, -0.08);
    g.add(rearPeep);

    // Wooden shoulder rest, dry-cell ignition battery box & contoured pistol trigger grip!
    const shoulderRest = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.058, 0.24), darkWoodMat);
    shoulderRest.position.set(0, -0.064, 0.04);
    g.add(shoulderRest);

    const batteryBox = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.044, 0.095), gunmetalMat);
    batteryBox.position.set(0.038, -0.044, -0.06);
    g.add(batteryBox);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.044), darkWoodMat);
    grip.position.set(0, -0.098, -0.22);
    grip.rotation.x = 0.22;
    g.add(grip);

    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 5, 10, Math.PI), darkSteelMat);
    guard.rotation.set(Math.PI, Math.PI / 2, 0);
    guard.position.set(0, -0.08, -0.26);
    g.add(guard);

    // Loaded M6A1 HEAT Rocket Warhead nose peeking inside the muzzle mouth (hidden when empty!)
    const warheadMesh = new THREE.Mesh(new THREE.ConeGeometry(0.031, 0.12, 10), warheadMat);
    warheadMesh.rotation.x = -Math.PI / 2;
    warheadMesh.position.set(0, 0, -0.71);
    g.add(warheadMesh);

    // Right trigger hand + forward stabilizing left hand & khaki sleeves!
    const handR = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.056, 0.066), skinMat);
    handR.position.set(0.008, -0.105, -0.21);
    g.add(handR);
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.28, 8), sleeveMat);
    armR.rotation.set(Math.PI / 2 - 0.35, 0, -0.25);
    armR.position.set(0.075, -0.18, -0.09);
    g.add(armR);

    const handL = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.046, 0.072), skinMat);
    handL.position.set(-0.014, -0.052, -0.42);
    g.add(handL);
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.34, 8), sleeveMat);
    armL.rotation.set(Math.PI / 2 - 0.25, 0, 0.62);
    armL.position.set(-0.14, -0.15, -0.32);
    g.add(armL);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0, -0.78);
    g.add(muzzleAnchor);

    const exhaustAnchor = new THREE.Object3D();
    exhaustAnchor.position.set(0, 0, 0.58);
    g.add(exhaustAnchor);

    g.visible = false;
    this.root.add(g);
    this.bazookaParts = { muzzleAnchor, exhaustAnchor, warheadMesh };
    this.models.bazooka = g;
  }

  _buildShovel() {
    const g = new THREE.Group();

    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x6e4b2a,
      roughness: 0.82,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x454a4e,
      roughness: 0.48,
      metalness: 0.72,
    });
    const mudBladeMat = new THREE.MeshStandardMaterial({
      color: 0x524231,
      roughness: 0.94,
    });
    const handMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.leatherBump || null,
      bumpScale: 0.012,
      color: 0x4b3322,
      roughness: 0.68,
      metalness: 0.08,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.woolBump || null,
      bumpScale: 0.015,
      color: 0x675b42,
      roughness: 0.92,
    });
    this.sleeveMaterials.push(sleeveMat);

    // Build entire shovel aligned along a single clean -Z axis inside shovelRig, then tilt together!
    const shovelRig = new THREE.Group();
    shovelRig.rotation.set(0.32, 0.08, -0.18);
    g.add(shovelRig);

    // Ash-wood entrenching shaft running from z = +0.16 forward to z = -0.36
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.54, 10), woodMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(0, 0, -0.10);
    shovelRig.add(shaft);

    // T-handle grip at back of shaft
    const tGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 8), woodMat);
    tGrip.rotation.z = Math.PI / 2;
    tGrip.position.set(0, 0, 0.16);
    shovelRig.add(tGrip);

    // Riveted steel socket collar firmly hugging the forward tip of the shaft
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.021, 0.10, 10), steelMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 0, -0.37);
    shovelRig.add(collar);

    // Broad beveled steel spade blade joined seamlessly to collar
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.016, 0.21), steelMat);
    blade.position.set(0, -0.004, -0.50);
    shovelRig.add(blade);

    // Raised reinforcing spine rib along the blade
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.026, 0.14), steelMat);
    spine.position.set(0, 0.004, -0.45);
    shovelRig.add(spine);

    // Pointed steel cutting tip
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.086, 0.085, 4), steelMat);
    tip.rotation.x = -Math.PI / 2;
    tip.rotation.y = Math.PI / 4;
    tip.scale.set(1.0, 1.0, 0.18);
    tip.position.set(0, -0.004, -0.64);
    shovelRig.add(tip);

    // Mud stains across the digging edge
    const mudPatch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.018, 0.10), mudBladeMat);
    mudPatch.position.set(0.008, 0.001, -0.54);
    shovelRig.add(mudPatch);

    // Hands & British khaki cuffs gripping the shovel shaft cleanly
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.058, 0.072), handMat);
    rightHand.position.set(0.005, -0.006, 0.06);
    shovelRig.add(rightHand);

    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.26), sleeveMat);
    rightArm.position.set(0.045, -0.035, 0.21);
    rightArm.rotation.set(0.12, 0.2, 0);
    shovelRig.add(rightArm);

    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.056, 0.076), handMat);
    leftHand.position.set(-0.008, -0.004, -0.20);
    shovelRig.add(leftHand);

    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.34), sleeveMat);
    leftArm.position.set(-0.12, -0.06, -0.05);
    leftArm.rotation.set(0.16, -0.52, 0.12);
    shovelRig.add(leftArm);

    this.models.shovel = g;
    this.root.add(g);
  }

  // Campaign Mode: Vintage Brass Pocket Compass (Left Hand) + Sapper Mine Defusal Wrench (Right Hand)!
  _buildSapperKit() {
    const g = new THREE.Group();

    const brassMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.004,
      color: 0xd0a94c,
      roughness: 0.28,
      metalness: 0.9,
      envMapIntensity: 1.35,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.006,
      color: 0x3b4046,
      roughness: 0.36,
      metalness: 0.86,
      envMapIntensity: 1.25,
    });
    const dialMat = new THREE.MeshStandardMaterial({
      map: this.textures?.compassDial || null,
      color: 0xffffff,
      roughness: 0.42,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xdff0ff,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
      envMapIntensity: 1.6,
    });
    const redNeedleMat = new THREE.MeshBasicMaterial({ color: 0xcc2c24 });
    const gripMat = new THREE.MeshStandardMaterial({
      map: this.textures?.woodGrain || null,
      color: 0xb8865c,
      roughness: 0.72,
    });
    const handMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.leatherBump || null,
      bumpScale: 0.012,
      color: 0x4b3322, // Worn brown WW1 leather trench gloves!
      roughness: 0.68,
      metalness: 0.08,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.woolBump || null,
      bumpScale: 0.015,
      color: 0x675b42,
      roughness: 0.92,
    });
    this.sleeveMaterials.push(sleeveMat);

    // === LEFT HAND: VINTAGE 1917 BRASS POCKET COMPASS ===
    const compassGroup = new THREE.Group();
    compassGroup.position.set(-0.115, 0.008, -0.05);
    compassGroup.rotation.set(0.62, 0.22, -0.08);
    g.add(compassGroup);

    const caseBody = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, 0.018, 24), brassMat);
    compassGroup.add(caseBody);

    const bezelRing = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.0055, 8, 24), brassMat);
    bezelRing.rotation.x = Math.PI / 2;
    bezelRing.position.y = 0.01;
    compassGroup.add(bezelRing);

    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.049, 24), dialMat);
    dial.rotation.x = -Math.PI / 2;
    dial.position.y = 0.011;
    compassGroup.add(dial);

    // Reflective glass crystal over the engraved 1917 compass rose!
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.051, 24), glassMat);
    glass.rotation.x = -Math.PI / 2;
    glass.position.y = 0.017;
    compassGroup.add(glass);

    // Brass pocket lanyard ring at top
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 12), brassMat);
    bail.position.set(0, 0.01, -0.068);
    compassGroup.add(bail);

    // Open brass hinged compass lid tilted gently back so full face & live North needle stay crystal clear!
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.007, 24), brassMat);
    lid.position.set(0, 0.048, -0.058);
    lid.rotation.x = 1.48;
    compassGroup.add(lid);

    // Live rotating magnetic compass needle (red end points true North!)
    const needlePivot = new THREE.Group();
    needlePivot.position.y = 0.013;
    const northHalf = new THREE.Mesh(new THREE.ConeGeometry(0.0065, 0.038, 4), redNeedleMat);
    northHalf.rotation.x = -Math.PI / 2;
    northHalf.position.z = -0.019;
    needlePivot.add(northHalf);
    const southHalf = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.032, 4), steelMat);
    southHalf.rotation.x = Math.PI / 2;
    southHalf.position.z = 0.016;
    needlePivot.add(southHalf);
    const capPin = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8), brassMat);
    needlePivot.add(capPin);
    compassGroup.add(needlePivot);

    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.042, 0.088), handMat);
    leftHand.position.set(0, -0.024, 0.02);
    compassGroup.add(leftHand);
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.28), sleeveMat);
    leftArm.position.set(-0.04, -0.06, 0.19);
    leftArm.rotation.set(0.28, -0.18, 0.12);
    compassGroup.add(leftArm);

    // === RIGHT HAND: SAPPER BRASS MINE-DEFUSAL WRENCH ===
    const wrenchGroup = new THREE.Group();
    wrenchGroup.position.set(0.20, -0.03, -0.02);
    wrenchGroup.rotation.set(0.18, -0.14, 0.12);
    g.add(wrenchGroup);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 8), gripMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, -0.04);
    wrenchGroup.add(handle);

    const shank = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.014, 0.14), steelMat);
    shank.position.set(0, 0, -0.19);
    wrenchGroup.add(shank);

    // Forked brass spanner jaws that unscrew mine pressure horns!
    const jawL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.056), brassMat);
    jawL.position.set(-0.018, 0, -0.27);
    jawL.rotation.y = 0.18;
    wrenchGroup.add(jawL);
    const jawR = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.056), brassMat);
    jawR.position.set(0.018, 0, -0.27);
    jawR.rotation.y = -0.18;
    wrenchGroup.add(jawR);

    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.058, 0.078), handMat);
    rightHand.position.set(0.006, -0.005, 0.0);
    wrenchGroup.add(rightHand);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.28), sleeveMat);
    rightArm.position.set(0.04, -0.06, 0.18);
    rightArm.rotation.set(0.28, 0.22, 0);
    wrenchGroup.add(rightArm);

    this.sapperParts = { compassGroup, needlePivot, wrenchGroup, brassMat };
    this.models.sapper = g;
    this.root.add(g);
  }

  // 3D Lit Cigarette held in left hand while taking a 10-second smoke break!
  _buildCigaretteView() {
    const g = new THREE.Group();
    g.visible = false;

    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x675b42,
      roughness: 0.92,
    });
    this.sleeveMaterials.push(sleeveMat);
    const handMat = new THREE.MeshStandardMaterial({
      color: 0xc29978,
      roughness: 0.85,
    });
    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xf2ece0,
      roughness: 0.9,
    });
    const filterMat = new THREE.MeshStandardMaterial({
      color: 0xc59254,
      roughness: 0.85,
    });
    const ashMat = new THREE.MeshStandardMaterial({
      color: 0x5c5b59,
      roughness: 0.98,
    });
    this.cigEmberMat = new THREE.MeshStandardMaterial({
      color: 0xff6b22,
      emissive: 0xff4c12,
      emissiveIntensity: 2.2,
      roughness: 0.4,
    });

    // Left cuff & fingers holding the cigarette
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.28), sleeveMat);
    arm.position.set(-0.08, -0.09, 0.14);
    arm.rotation.set(0.32, 0.28, -0.2);
    g.add(arm);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.048, 0.068), handMat);
    hand.position.set(-0.02, -0.02, 0.0);
    g.add(hand);

    // Cigarette stick aligned forward-inward
    const stickPivot = new THREE.Group();
    stickPivot.position.set(0.015, 0.008, -0.018);
    stickPivot.rotation.set(0.18, -0.45, -0.25);
    g.add(stickPivot);

    const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.024, 8), filterMat);
    filter.rotation.x = Math.PI / 2;
    filter.position.z = 0.012;
    stickPivot.add(filter);

    const burnBody = new THREE.Group();
    burnBody.position.z = 0.0;
    stickPivot.add(burnBody);

    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.0053, 0.0053, 0.072, 8), paperMat);
    paper.rotation.x = Math.PI / 2;
    paper.position.z = -0.036;
    burnBody.add(paper);

    const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0053, 0.012, 8), ashMat);
    ash.rotation.x = Math.PI / 2;
    ash.position.z = -0.076;
    burnBody.add(ash);

    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 7, 7), this.cigEmberMat);
    ember.position.z = -0.083;
    burnBody.add(ember);

    const emberLight = new THREE.PointLight(0xff6622, 0.55, 0.9, 2);
    emberLight.position.z = -0.085;
    burnBody.add(emberLight);

    const emberAnchor = new THREE.Object3D();
    emberAnchor.position.z = -0.09;
    burnBody.add(emberAnchor);

    this.cigGroup = g;
    this.cigParts = { burnBody, emberLight, emberAnchor };
    this.camera.add(g);
  }

  getCigEmberWorldPos() {
    const v = new THREE.Vector3();
    if (this.cigParts && this.cigParts.emberAnchor) {
      this.cigParts.emberAnchor.getWorldPosition(v);
    }
    return v;
  }

  _setVisibleWeapon(id) {
    this.models.rifle.visible = id === 'rifle';
    this.models.smg.visible = id === 'smg';
    this.models.hmg.visible = id === 'hmg';
    if (this.models.bazooka) this.models.bazooka.visible = id === 'bazooka';
    this.models.revolver.visible = id === 'revolver';
    this.models.shovel.visible = id === 'shovel';
    if (this.models.sapper) this.models.sapper.visible = id === 'sapper';
  }

  getSpec() {
    return WEAPONS[this.state.current];
  }

  getAmmo() {
    return this.state.ammo[this.state.current];
  }

  getReserve() {
    return this.state.reserve[this.state.current];
  }

  switchWeapon(id) {
    if (!WEAPONS[id] || this.state.current === id) return;
    this.state.current = id;
    if (WEAPONS[id].canAds === false || id === 'shovel') {
      this.state.isAds = false;
      this.state.adsAmount = 0;
    }
    this.state.reloading = false;
    this.state.reloadTimer = 0;
    this.state.boltTimer = 0;
    this.state.swapTimer = 0.28;
    this.state.fireCooldown = 0.28;
    this._setVisibleWeapon(id);
  }

  switchPrimary() {
    this.switchWeapon(this.state.primaryId);
  }

  toggleWeapon(dir = 1, thirdSlot = 'shovel') {
    const order = [this.state.primaryId, 'revolver', thirdSlot];
    const idx = order.indexOf(this.state.current);
    const next = order[(idx + dir + order.length) % order.length];
    this.switchWeapon(next);
  }

  setAds(active) {
    const spec = this.getSpec();
    if (this.state.current === 'shovel' || spec.canAds === false) {
      this.state.isAds = false;
      return;
    }
    this.state.isAds = active && !this.state.reloading && this.state.swapTimer <= 0;
  }

  startReload() {
    const spec = this.getSpec();
    if (spec.isTool) return false;
    const curAmmo = this.getAmmo();
    const res = this.getReserve();
    if (this.state.reloading || curAmmo >= spec.magSize || res <= 0 || this.state.swapTimer > 0) {
      return false;
    }
    this.state.reloading = true;
    this.state.isAds = false;
    this.state.boltTimer = 0;
    this.state.reloadDuration = spec.reloadTime;
    this.state.reloadTimer = spec.reloadTime;
    this.sound.playReload(spec.id === 'rifle');
    return true;
  }

  canFire() {
    return (
      !this.state.reloading &&
      this.state.fireCooldown <= 0 &&
      this.state.swapTimer <= 0 &&
      this.state.throwAnimTimer <= 0
    );
  }

  tryFire(mountedNest = null) {
    if (!this.canFire()) return null;

    const spec = this.getSpec();

    // Entrenching shovel swing!
    if (spec.id === 'shovel') {
      this.state.fireCooldown = spec.fireRate;
      this.state.digAnimTimer = 0.44;
      this.sound.playShovelDig();
      return { spec, isShovel: true };
    }
    if (spec.id === 'sapper') {
      return null; // Sapper kit interacts via [E] / [HOLD E]
    }

    if (spec.id === 'hmg' && this.state.hmgOverheated) {
      return null;
    }

    const curAmmo = this.getAmmo();
    if (curAmmo <= 0) {
      this.sound.playEmptyClick();
      this.state.fireCooldown = 0.25;
      this.startReload();
      return null;
    }

    this.state.ammo[spec.id] -= 1;
    const isBunkerMg42 = spec.id === 'hmg' && mountedNest && mountedNest.isMg42;
    this.state.fireCooldown = isBunkerMg42 ? 0.072 : spec.fireRate;
    this.state.recoilKickZ =
      spec.id === 'rifle' ? 0.088 : spec.id === 'hmg' ? 0.024 : spec.id === 'smg' ? 0.036 : 0.052;
    this.state.recoilKickRot =
      spec.id === 'rifle' ? 0.14 : spec.id === 'hmg' ? 0.018 : spec.id === 'smg' ? 0.08 : 0.19;

    let muzzleWorld = new THREE.Vector3();
    if (spec.id === 'rifle') {
      this.sound.playRifleShot(1.0);
      this.rifleParts.muzzleAnchor.getWorldPosition(muzzleWorld);
      this.effects.spawnMuzzleFlash(muzzleWorld, 1.1);
      if (this.state.ammo.rifle > 0) {
        this.state.boltTimer = this.state.boltDuration;
        this.state.boltCasingEjected = false;
      }
    } else if (spec.id === 'hmg') {
      if (isBunkerMg42) {
        this.sound.playMg42Shot(1.0);
      } else {
        this.sound.playHmgShot();
      }
      if (mountedNest) {
        mountedNest.turretGroup.updateMatrixWorld(true);
        mountedNest.muzzleAnchor.getWorldPosition(muzzleWorld);
        if (mountedNest.beltGroup) {
          mountedNest.beltGroup.position.y = 0.030 + Math.random() * 0.011;
        }
      } else {
        this.hmgParts.muzzleAnchor.getWorldPosition(muzzleWorld);
        this.hmgParts.beltGroup.position.y = 0.028 + Math.random() * 0.012;
      }
      this.effects.spawnMuzzleFlash(muzzleWorld, 1.42);

      // Eject heavy spinning brass shells from the mounted breech!
      const ejectPos = new THREE.Vector3();
      if (mountedNest) {
        mountedNest.ejectAnchor.getWorldPosition(ejectPos);
      } else {
        this.hmgParts.ejectAnchor.getWorldPosition(ejectPos);
      }
      const left = new THREE.Vector3(-1, 0, 0).applyQuaternion(this.camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.effects.spawnShellCasing(ejectPos, left, up);

      // Build water-jacket barrel heat!
      this.state.hmgHeat = Math.min(1, this.state.hmgHeat + spec.heatPerShot);
      if (this.state.hmgHeat >= 1) {
        this.state.hmgOverheated = true;
        this.sound.playSteamHiss();
      }
    } else if (spec.id === 'bazooka') {
      this.sound.playRocketLaunch(1.0);
      this.bazookaParts.muzzleAnchor.getWorldPosition(muzzleWorld);
      this.effects.spawnMuzzleFlash(muzzleWorld, 1.55);
      const backPos = new THREE.Vector3();
      this.bazookaParts.exhaustAnchor.getWorldPosition(backPos);
      this.effects.spawnSmokePuff(backPos, 0.72, 0xd8d5ce, 0.85);
    } else if (spec.id === 'smg') {
      this.sound.playSmgShot();
      this.smgParts.muzzleAnchor.getWorldPosition(muzzleWorld);
      this.effects.spawnMuzzleFlash(muzzleWorld, 0.72);
      this.state.smgBoltKick = 1.0;

      // Rapid 9mm brass casing ejection!
      const ejectPos = new THREE.Vector3();
      this.smgParts.ejectAnchor.getWorldPosition(ejectPos);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
      this.effects.spawnShellCasing(ejectPos, right, up);
    } else {
      this.sound.playRevolverShot();
      this.revolverParts.muzzleAnchor.getWorldPosition(muzzleWorld);
      this.effects.spawnMuzzleFlash(muzzleWorld, 0.72);
      this.revolverParts.cylinder.rotation.z += Math.PI / 3;
      if (this.revolverParts.usCylinderPivot) {
        this.revolverParts.usCylinderPivot.rotation.y += Math.PI / 3;
      }
      this.state.pistolSlideKick = 1.0;
    }

    // Apply current bloom BEFORE incrementing so first shot is base spread, follow-up burst blooms wildly!
    const currentSpread =
      THREE.MathUtils.lerp(spec.hipSpread, spec.adsSpread, this.state.adsAmount) + this.state.bloom;
    if (spec.bloomPerShot) {
      this.state.bloom = Math.min(spec.maxBloom || 0.06, this.state.bloom + spec.bloomPerShot);
    }

    // Auto-reload if magazine hits 0 and reserve available
    if (this.state.ammo[spec.id] === 0 && this.state.reserve[spec.id] > 0) {
      setTimeout(() => {
        if (this.state.current === spec.id && this.state.ammo[spec.id] === 0 && !this.state.reloading) {
          this.startReload();
        }
      }, 280);
    }

    return {
      spec,
      muzzleWorld,
      spread: currentSpread,
      isRocket: Boolean(spec.isLauncher),
    };
  }

  tryThrowGrenade() {
    if (this.state.grenades <= 0 || this.state.throwAnimTimer > 0) return false;
    this.state.grenades -= 1;
    this.triggerThrowAnim();
    this.sound.playGrenadeThrow();
    return true;
  }

  triggerThrowAnim() {
    this.state.throwAnimTimer = 0.42;
    this.state.reloading = false;
    this.state.reloadTimer = 0;
  }

  update(dt, moveSpeedFactor, isAlive, proneAmount = 0, smokeState = null, mountedNest = null, campaignInfo = null) {
    const usingWorldHmg = Boolean(isAlive && this.state.current === 'hmg' && mountedNest);
    this.root.visible = isAlive && !usingWorldHmg;
    const isSmoking = Boolean(isAlive && smokeState && smokeState.active);
    if (this.cigGroup) {
      this.cigGroup.visible = isSmoking;
    }
    if (!isAlive) return;

    // Animate lit 3D cigarette burning shorter & lifting periodically for drags over 10 seconds!
    if (isSmoking && this.cigGroup) {
      const progress = THREE.MathUtils.clamp(smokeState.progress, 0, 1); // 0 -> 1 over 10s
      // Cigarette burns down smoothly from 100% length to 22% stub!
      this.cigParts.burnBody.scale.z = THREE.MathUtils.lerp(1.0, 0.22, progress);
      // Periodic puff lift every ~3.2s
      const dragCycle = (smokeState.elapsed % 3.2) / 3.2;
      const dragLift = dragCycle < 0.28 ? Math.sin((dragCycle / 0.28) * Math.PI) : 0;

      this.cigGroup.position.set(
        -0.14 + dragLift * 0.11,
        -0.14 + dragLift * 0.085 + Math.sin(this.swayTime * 2.1) * 0.004,
        -0.27 + dragLift * 0.09
      );
      this.cigGroup.rotation.set(
        dragLift * 0.22,
        dragLift * 0.18,
        Math.sin(this.swayTime * 1.4) * 0.03
      );

      // Glow ember brighter when taking a drag!
      this.cigEmberMat.emissiveIntensity = 1.8 + dragLift * 2.6 + Math.sin(this.swayTime * 12) * 0.25;
      this.cigParts.emberLight.intensity = 0.45 + dragLift * 0.75;
    }

    this.swayTime += dt;

    // Cooldowns & dynamic SMG bloom decay
    if (this.state.fireCooldown > 0) this.state.fireCooldown = Math.max(0, this.state.fireCooldown - dt);
    if (this.state.swapTimer > 0) this.state.swapTimer = Math.max(0, this.state.swapTimer - dt);
    if (this.state.throwAnimTimer > 0) this.state.throwAnimTimer = Math.max(0, this.state.throwAnimTimer - dt);
    if (this.state.digAnimTimer > 0) this.state.digAnimTimer = Math.max(0, this.state.digAnimTimer - dt);
    if (this.state.bloom > 0) this.state.bloom = Math.max(0, this.state.bloom - dt * 0.095);

    // Cool down HMG water-cooling jacket & emit rising steam puffs when hot!
    const activeJacketMat = mountedNest ? mountedNest.jacketMat : this.hmgParts.jacketMat;
    if (this.state.hmgHeat > 0) {
      const rate = this.state.hmgOverheated ? WEAPONS.hmg.overheatCoolRate : WEAPONS.hmg.coolRate;
      this.state.hmgHeat = Math.max(0, this.state.hmgHeat - dt * rate);
      if (this.state.hmgOverheated && this.state.hmgHeat <= 0.12) {
        this.state.hmgOverheated = false;
      }
      if (activeJacketMat) {
        const glow = Math.max(0, (this.state.hmgHeat - 0.45) / 0.55);
        activeJacketMat.emissive.setHex(0xff3b14);
        activeJacketMat.emissiveIntensity = glow * 0.65;
      }
      if (this.state.current === 'hmg' && (this.state.hmgHeat > 0.65 || this.state.hmgOverheated)) {
        this.state.hmgSteamTimer -= dt;
        if (this.state.hmgSteamTimer <= 0) {
          this.state.hmgSteamTimer = this.state.hmgOverheated ? 0.14 : 0.34;
          const sp = new THREE.Vector3();
          if (mountedNest) {
            mountedNest.steamAnchor.getWorldPosition(sp);
          } else {
            this.hmgParts.steamAnchor.getWorldPosition(sp);
          }
          this.effects.spawnSmokePuff(sp, 0.32, 0xdbe2e6, 0.85);
        }
      }
    } else if (activeJacketMat) {
      activeJacketMat.emissiveIntensity = 0;
    }
    if (this.state.smgBoltKick > 0) {
      this.state.smgBoltKick = Math.max(0, this.state.smgBoltKick - dt * 16);
      this.smgParts.boltKnob.position.z = -0.08 + this.state.smgBoltKick * 0.055;
    } else {
      this.smgParts.boltKnob.position.z = -0.08;
    }
    if (this.state.pistolSlideKick > 0) {
      this.state.pistolSlideKick = Math.max(0, this.state.pistolSlideKick - dt * 14);
    }
    if (this.revolverParts.germanSlide) {
      const gs = this.revolverParts.germanSlide;
      gs.position.x = gs.userData.origX - this.state.pistolSlideKick * 0.036;
    }

    // Reload progress
    if (this.state.reloading) {
      this.state.reloadTimer -= dt;
      if (this.state.reloadTimer <= 0) {
        const spec = this.getSpec();
        const needed = spec.magSize - this.state.ammo[spec.id];
        const loaded = Math.min(needed, this.state.reserve[spec.id]);
        this.state.ammo[spec.id] += loaded;
        this.state.reserve[spec.id] -= loaded;
        this.state.reloading = false;
      }
    }

    // Bolt-action animation & shell casing ejection for SMLE
    let boltTiltRoll = 0;
    if (this.state.boltTimer > 0) {
      const prevT = this.state.boltTimer;
      this.state.boltTimer = Math.max(0, this.state.boltTimer - dt);
      const p = 1 - this.state.boltTimer / this.state.boltDuration; // 0 -> 1

      // Start bolt sound right after recoil settles
      if (prevT === this.state.boltDuration || (prevT > this.state.boltDuration - 0.14 && this.state.boltTimer <= this.state.boltDuration - 0.14)) {
        if (prevT > this.state.boltDuration - 0.14) {
          this.sound.playBoltCycle();
        }
      }

      // Animate bolt handle: 0..0.2 wait -> 0.2..0.38 lift -> 0.38..0.62 pull back -> 0.62..0.85 push -> 0.85..1.0 lock
      let rotZ = 0;
      let slideZ = 0;
      if (p > 0.18 && p < 0.96) {
        if (p < 0.34) {
          rotZ = ((p - 0.18) / 0.16) * 0.95;
        } else if (p < 0.58) {
          rotZ = 0.95;
          slideZ = ((p - 0.34) / 0.24) * 0.085;
          if (p > 0.48 && !this.state.boltCasingEjected) {
            this.state.boltCasingEjected = true;
            const ejectPos = new THREE.Vector3();
            this.rifleParts.ejectAnchor.getWorldPosition(ejectPos);
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
            const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
            this.effects.spawnShellCasing(ejectPos, right, up);
          }
        } else if (p < 0.82) {
          rotZ = 0.95;
          slideZ = (1 - (p - 0.58) / 0.24) * 0.085;
        } else {
          rotZ = (1 - (p - 0.82) / 0.14) * 0.95;
        }
        boltTiltRoll = Math.sin(((p - 0.18) / 0.78) * Math.PI) * 0.16;
      }
      this.rifleParts.boltPivot.rotation.z = rotZ;
      this.rifleParts.boltPivot.position.z = slideZ;
      if (this.rifleParts.gltfBolts) {
        for (const b of this.rifleParts.gltfBolts) {
          b.rotation.x = -rotZ;
          b.position.x = b.userData.origX - slideZ;
        }
      }
    } else {
      this.rifleParts.boltPivot.rotation.z = 0;
      this.rifleParts.boltPivot.position.z = 0;
      if (this.rifleParts.gltfBolts) {
        for (const b of this.rifleParts.gltfBolts) {
          b.rotation.x = 0;
          b.position.x = b.userData.origX;
        }
      }
    }

    // ADS smooth interpolation (strictly disabled on weapons with canAds === false!)
    const curSpec = this.getSpec();
    const wantAds =
      this.state.isAds &&
      curSpec.canAds !== false &&
      !this.state.reloading &&
      this.state.swapTimer <= 0;
    const adsTarget = wantAds ? 1 : 0;
    this.state.adsAmount = THREE.MathUtils.lerp(this.state.adsAmount, adsTarget, Math.min(1, dt * 13));

    // Recoil spring decay
    this.state.recoilKickZ = THREE.MathUtils.lerp(this.state.recoilKickZ, 0, Math.min(1, dt * 16));
    this.state.recoilKickRot = THREE.MathUtils.lerp(this.state.recoilKickRot, 0, Math.min(1, dt * 14));

    // Animate world-space mounted HMG recoil kick & belt-reload dip directly on the tripod!
    if (usingWorldHmg && mountedNest) {
      mountedNest.gunBody.position.z = this.state.recoilKickZ;
      mountedNest.gunBody.rotation.x = this.state.recoilKickRot;
      if (this.state.reloading) {
        const rp = 1 - this.state.reloadTimer / this.state.reloadDuration;
        const dip = Math.sin(rp * Math.PI);
        if (mountedNest.ammoBox) mountedNest.ammoBox.position.y = -0.042 - dip * 0.11;
        if (mountedNest.beltGroup) mountedNest.beltGroup.position.y = 0.034 - dip * 0.06;
      } else {
        if (mountedNest.ammoBox) mountedNest.ammoBox.position.y = -0.042;
        if (mountedNest.beltGroup) {
          mountedNest.beltGroup.position.y = THREE.MathUtils.lerp(
            mountedNest.beltGroup.position.y,
            0.034,
            Math.min(1, dt * 16)
          );
        }
      }
      return;
    }

    // Walk bob & breathing sway
    this.bobPhase += dt * (2.4 + moveSpeedFactor * 7.2);
    const bobScale = (1 - this.state.adsAmount * 0.86) * (0.0022 + moveSpeedFactor * 0.011);
    const bobX = Math.cos(this.bobPhase) * bobScale;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobScale * 1.1;
    const breathY = Math.sin(this.swayTime * 1.9) * (0.0025 - this.state.adsAmount * 0.0017);
    const breathX = Math.cos(this.swayTime * 1.2) * (0.0018 - this.state.adsAmount * 0.0012);

    // Base hip vs ADS camera-space placements (iron sight tip maps straight to camera (0, 0)!)
    const isRifle = this.state.current === 'rifle';
    const isSmg = this.state.current === 'smg';
    const isHmg = this.state.current === 'hmg';
    const isBazooka = this.state.current === 'bazooka';
    const isShovel = this.state.current === 'shovel';
    const isSapper = this.state.current === 'sapper';

    if (isBazooka && this.bazookaParts.warheadMesh) {
      this.bazookaParts.warheadMesh.visible = this.state.ammo.bazooka > 0 && !this.state.reloading;
    }

    const hipPos = isRifle
      ? new THREE.Vector3(0.21, -0.22, -0.34)
      : isHmg
        ? new THREE.Vector3(0.14, -0.22, -0.25)
        : isBazooka
          ? new THREE.Vector3(0.21, -0.14, -0.20)
          : isSmg
            ? new THREE.Vector3(0.21, -0.21, -0.28)
            : isSapper
              ? new THREE.Vector3(0.0, -0.22, -0.34)
              : isShovel
                ? new THREE.Vector3(0.18, -0.24, -0.28)
                : new THREE.Vector3(0.175, -0.162, -0.33);
    const adsPos = isRifle
      ? new THREE.Vector3(0.0, -0.092, -0.28)
      : isHmg
        ? new THREE.Vector3(0.0, -0.106, -0.21)
        : isBazooka
          ? new THREE.Vector3(0.068, -0.022, -0.20)
          : isSmg
            ? new THREE.Vector3(0.0, -0.088, -0.23)
            : isShovel || isSapper
              ? hipPos.clone()
              : new THREE.Vector3(0.0, -0.088, -0.31);

    const pos = new THREE.Vector3().lerpVectors(hipPos, adsPos, this.state.adsAmount);
    pos.x += bobX + breathX;
    pos.y += -bobY + breathY;
    pos.z += this.state.recoilKickZ;

    let rotX = this.state.recoilKickRot * (1 - this.state.adsAmount * 0.45);
    let rotY = (1 - this.state.adsAmount) * (isShovel ? 0.14 : isSapper ? 0.0 : 0.04);
    let rotZ = boltTiltRoll + proneAmount * (1 - this.state.adsAmount * 0.75) * (0.09 + Math.sin(this.bobPhase * 0.8) * 0.05 * moveSpeedFactor);

    // Animate live 3D Compass needle (points true North!) + Sapper Mine Wrench unscrewing motion!
    if (isSapper && this.sapperParts.needlePivot) {
      const playerYaw = campaignInfo ? campaignInfo.playerYaw || 0 : 0;
      // Rotate needle cleanly opposite camera yaw so red tip always points North (-Z)!
      this.sapperParts.needlePivot.rotation.y = -playerYaw;

      // Subtle warm golden compass shimmer when close to an undiscovered WW1 trinket!
      const nearDist = campaignInfo ? campaignInfo.nearestTrinketDist : 99;
      const glint = nearDist < 8 ? (1 - nearDist / 8) * (0.45 + Math.sin(this.swayTime * 7) * 0.25) : 0;
      this.sapperParts.brassMat.emissive.setHex(0xffc94d);
      this.sapperParts.brassMat.emissiveIntensity = glint;

      const defusing = Boolean(campaignInfo && campaignInfo.isDefusing);
      const wg = this.sapperParts.wrenchGroup;
      if (defusing) {
        const twist = Math.sin(this.swayTime * 11.5) * 0.48;
        wg.position.x = THREE.MathUtils.lerp(wg.position.x, 0.04, Math.min(1, dt * 10));
        wg.position.y = THREE.MathUtils.lerp(wg.position.y, -0.05, Math.min(1, dt * 10));
        wg.position.z = THREE.MathUtils.lerp(wg.position.z, -0.14, Math.min(1, dt * 10));
        wg.rotation.set(0.42, -0.08, twist);
      } else {
        wg.position.x = THREE.MathUtils.lerp(wg.position.x, 0.20, Math.min(1, dt * 9));
        wg.position.y = THREE.MathUtils.lerp(wg.position.y, -0.03, Math.min(1, dt * 9));
        wg.position.z = THREE.MathUtils.lerp(wg.position.z, -0.02, Math.min(1, dt * 9));
        wg.rotation.set(0.18, -0.14, 0.12);
      }
    }

    // Shovel digging scoop swing animation!
    if (isShovel && this.state.digAnimTimer > 0) {
      const p = 1 - this.state.digAnimTimer / 0.44; // 0 -> 1
      const thrust = Math.sin(p * Math.PI);
      const scoopLift = p > 0.45 ? Math.sin(((p - 0.45) / 0.55) * Math.PI) : 0;
      pos.z -= thrust * 0.24;
      pos.y -= thrust * 0.12 - scoopLift * 0.16;
      pos.x -= thrust * 0.08;
      rotX -= thrust * 0.62 - scoopLift * 0.52;
      rotZ += scoopLift * 0.38;
    }

    // Reload dip & tilt animation
    if (this.state.reloading) {
      const rp = 1 - this.state.reloadTimer / this.state.reloadDuration;
      const dip = Math.sin(rp * Math.PI);
      pos.y -= dip * 0.14;
      pos.x -= dip * 0.04;
      rotX -= dip * 0.35;
      rotZ += dip * 0.42;
    }

    // Weapon swap dip
    if (this.state.swapTimer > 0) {
      const sp = this.state.swapTimer / 0.28;
      pos.y -= sp * 0.26;
      rotX -= sp * 0.45;
    }

    // Grenade throw dip
    if (this.state.throwAnimTimer > 0) {
      const tp = Math.sin((this.state.throwAnimTimer / 0.45) * Math.PI);
      pos.y -= tp * 0.22;
      rotX -= tp * 0.32;
    }

    // Lower weapon casually to the side while smoking a cigarette!
    if (isSmoking) {
      pos.y -= 0.14;
      pos.x += 0.05;
      rotX -= 0.26;
      rotZ -= 0.14;
    }

    this.root.position.copy(pos);
    this.root.rotation.set(rotX, rotY, rotZ);
  }
}
