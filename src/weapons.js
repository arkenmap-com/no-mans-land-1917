import * as THREE from 'three';
import { CLASSES, FACTIONS, WEAPONS } from './constants.js';

export class WeaponSystem {
  constructor(camera, sound, effects, textures = null) {
    this.camera = camera;
    this.sound = sound;
    this.effects = effects;
    this.textures = textures;

    // Root viewmodel group attached to camera
    this.root = new THREE.Group();
    this.camera.add(this.root);

    // Build detailed WW1 3D viewmodels
    this.models = {};
    this.rifleParts = {};
    this.revolverParts = {};
    this.smgParts = {};
    this.hmgParts = {};
    this.sapperParts = {};
    this.sleeveMaterials = [];
    this._buildSMLE();
    this._buildWebley();
    this._buildSMG();
    this._buildHMG();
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
        revolver: WEAPONS.revolver.magSize,
        shovel: 0,
        sapper: 0,
      },
      reserve: {
        rifle: WEAPONS.rifle.reserveAmmo,
        smg: WEAPONS.smg.reserveAmmo,
        hmg: WEAPONS.hmg.reserveAmmo,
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
  }

  setFaction(factionId) {
    const f = FACTIONS[factionId] || FACTIONS.us;
    this.state.factionId = f.id;
    for (const mat of this.sleeveMaterials) {
      mat.color.setHex(f.sleeveColor);
    }
  }

  getDisplayWeaponName() {
    const f = FACTIONS[this.state.factionId] || FACTIONS.us;
    const id = this.state.current;
    if (id === 'rifle') return f.rifleName;
    if (id === 'revolver') return f.revolverName;
    if (id === 'smg') return f.smgName;
    if (id === 'hmg') return f.hmgName;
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
    this.state.ammo.revolver = WEAPONS.revolver.magSize;
    this.state.reserve.rifle = WEAPONS.rifle.reserveAmmo;
    this.state.reserve.smg = WEAPONS.smg.reserveAmmo;
    this.state.reserve.hmg = WEAPONS.hmg.reserveAmmo;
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

  _buildSMLE() {
    const g = new THREE.Group();

    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures?.woodGrain || null,
      color: this.textures?.woodGrain ? 0xffffff : 0x5c3921,
      roughness: 0.64,
      metalness: 0.06,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: this.textures?.woodGrain || null,
      color: 0x8a6448,
      roughness: 0.72,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.006,
      color: 0x2a2d30,
      roughness: 0.36,
      metalness: 0.85,
      envMapIntensity: 1.25,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.004,
      color: 0xc29a48,
      roughness: 0.28,
      metalness: 0.9,
      envMapIntensity: 1.3,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.woolBump || null,
      bumpScale: 0.015,
      color: 0x675b42, // Updates dynamically for U.S. khaki vs German feldgrau!
      roughness: 0.92,
    });
    this.sleeveMaterials.push(sleeveMat);
    const handMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.leatherBump || null,
      bumpScale: 0.012,
      color: 0x4b3322, // Worn brown WW1 leather trench gloves!
      roughness: 0.68,
      metalness: 0.08,
    });

    // Full wooden forend stock (signature SMLE full-length stock!)
    const forend = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.052, 0.62), woodMat);
    forend.position.set(0, 0.022, -0.32);
    g.add(forend);

    // Upper handguard
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.022, 0.44), darkWoodMat);
    handguard.position.set(0, 0.056, -0.34);
    g.add(handguard);

    // Buttstock & wrist sloping back toward shoulder
    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.048, 0.2), woodMat);
    wrist.position.set(0, 0.0, 0.07);
    wrist.rotation.x = 0.24;
    g.add(wrist);

    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.088, 0.26), darkWoodMat);
    butt.position.set(0, -0.045, 0.24);
    butt.rotation.x = 0.14;
    g.add(butt);

    // Steel barrel extending slightly past nosecap
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.74, 10), gunmetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, -0.36);
    g.add(barrel);

    // Receiver body & protruding 10-rd-style box magazine
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.042, 0.18), gunmetalMat);
    receiver.position.set(0, 0.052, -0.02);
    g.add(receiver);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.058, 0.085), gunmetalMat);
    mag.position.set(0, -0.012, -0.05);
    g.add(mag);

    // Brass barrel bands & iconic blunt SMLE nosecap
    const bandMid = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.062, 0.024), brassMat);
    bandMid.position.set(0, 0.036, -0.36);
    g.add(bandMid);

    const nosecap = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.064, 0.048), gunmetalMat);
    nosecap.position.set(0, 0.042, -0.63);
    g.add(nosecap);

    // Trigger guard
    const tGuard = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.028, 0.075), gunmetalMat);
    tGuard.position.set(0, -0.015, 0.03);
    g.add(tGuard);

    // === IRON SIGHTS (Aligned at local y = 0.092, x = 0!) ===
    // Rear sight base & U-notch ears
    const rearBase = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.014, 0.042), gunmetalMat);
    rearBase.position.set(0, 0.072, -0.14);
    g.add(rearBase);

    const rearEarL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.016), gunmetalMat);
    rearEarL.position.set(-0.011, 0.085, -0.13);
    g.add(rearEarL);

    const rearEarR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.016), gunmetalMat);
    rearEarR.position.set(0.011, 0.085, -0.13);
    g.add(rearEarR);

    // Front sight blade post (tip sits right at y = 0.092!) + protective SMLE ears
    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.022, 0.008), gunmetalMat);
    frontPost.position.set(0, 0.081, -0.64);
    g.add(frontPost);

    // Subtle ivory/brass tip highlight on front post so aiming in foggy trenches stays crisp
    const frontTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.0038, 0.004, 0.009),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ad })
    );
    frontTip.position.set(0, 0.090, -0.64);
    g.add(frontTip);

    const frontEarL = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.026, 0.02), gunmetalMat);
    frontEarL.position.set(-0.014, 0.082, -0.64);
    frontEarL.rotation.z = 0.14;
    g.add(frontEarL);

    const frontEarR = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.026, 0.02), gunmetalMat);
    frontEarR.position.set(0.014, 0.082, -0.64);
    frontEarR.rotation.z = -0.14;
    g.add(frontEarR);

    // === ANIMATED BOLT ASSEMBLY ===
    const boltPivot = new THREE.Group();
    boltPivot.position.set(0, 0.06, 0.0);
    const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.11, 8), gunmetalMat);
    boltBody.rotation.x = Math.PI / 2;
    boltPivot.add(boltBody);

    const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.048, 6), gunmetalMat);
    boltStem.rotation.z = Math.PI / 2;
    boltStem.position.set(0.024, -0.004, 0.025);
    boltPivot.add(boltStem);

    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), gunmetalMat);
    boltKnob.position.set(0.048, -0.01, 0.025);
    boltPivot.add(boltKnob);
    g.add(boltPivot);

    // Supporting left hand & khaki cuff holding forend
    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.085), handMat);
    leftHand.position.set(-0.012, -0.004, -0.34);
    g.add(leftHand);

    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.34), sleeveMat);
    leftArm.position.set(-0.095, -0.105, -0.16);
    leftArm.rotation.set(0.32, -0.36, 0.2);
    g.add(leftArm);

    // Muzzle & ejection port reference anchors
    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.056, -0.76);
    g.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(0.032, 0.064, -0.03);
    g.add(ejectAnchor);

    this.rifleParts = { boltPivot, muzzleAnchor, ejectAnchor, leftHand };
    this.models.rifle = g;
    this.root.add(g);
  }

  _buildWebley() {
    const g = new THREE.Group();

    const gunmetalMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.006,
      color: 0x2f3338,
      roughness: 0.32,
      metalness: 0.88,
      envMapIntensity: 1.3,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.leatherBump || null,
      bumpScale: 0.014,
      color: 0x2b221b,
      roughness: 0.78,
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

    // Grip & frame
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.052), gripMat);
    grip.position.set(0, -0.035, 0.04);
    grip.rotation.x = 0.34;
    g.add(grip);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.058, 0.13), gunmetalMat);
    frame.position.set(0, 0.025, -0.02);
    g.add(frame);

    // Fluted 6-shot cylinder
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.062, 12), gunmetalMat);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.042, -0.045);
    g.add(cylinder);

    // Top-break octagonal barrel & rib
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.034, 0.21), gunmetalMat);
    barrel.position.set(0, 0.052, -0.18);
    g.add(barrel);

    // Hammer
    const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.028, 0.024), gunmetalMat);
    hammer.position.set(0, 0.064, 0.036);
    hammer.rotation.x = -0.35;
    g.add(hammer);

    // Iron sights aligned to local y = 0.088, x = 0
    const rearL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.012), gunmetalMat);
    rearL.position.set(-0.009, 0.081, -0.005);
    g.add(rearL);
    const rearR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.012), gunmetalMat);
    rearR.position.set(0.009, 0.081, -0.005);
    g.add(rearR);

    const frontBlade = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.02, 0.016), gunmetalMat);
    frontBlade.position.set(0, 0.078, -0.275);
    g.add(frontBlade);
    const frontTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.0042, 0.004, 0.012),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ad })
    );
    frontTip.position.set(0, 0.086, -0.275);
    g.add(frontTip);

    // Right hand & wrist holding revolver
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.064, 0.068), handMat);
    rightHand.position.set(0.004, -0.03, 0.048);
    g.add(rightHand);

    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.3), sleeveMat);
    rightArm.position.set(0.035, -0.095, 0.2);
    rightArm.rotation.x = 0.35;
    g.add(rightArm);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.056, -0.3);
    g.add(muzzleAnchor);

    this.revolverParts = { cylinder, hammer, muzzleAnchor };
    this.models.revolver = g;
    this.root.add(g);
  }

  // Iconic 1918 WW1 MP 18 Trench SMG (perforated cooling shroud + left-side 32rd magazine!)
  _buildSMG() {
    const g = new THREE.Group();

    const woodMat = new THREE.MeshStandardMaterial({
      map: this.textures?.woodGrain || null,
      color: this.textures?.woodGrain ? 0xffffff : 0x623f24,
      roughness: 0.68,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.006,
      color: 0x2c3035,
      roughness: 0.36,
      metalness: 0.85,
      envMapIntensity: 1.25,
    });
    const darkHoleMat = new THREE.MeshStandardMaterial({
      color: 0x101214,
      roughness: 0.9,
    });
    const magMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.gunmetalBump || null,
      bumpScale: 0.005,
      color: 0x24272b,
      roughness: 0.4,
      metalness: 0.82,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.woolBump || null,
      bumpScale: 0.015,
      color: 0x675b42,
      roughness: 0.92,
    });
    this.sleeveMaterials.push(sleeveMat);
    const handMat = new THREE.MeshStandardMaterial({
      bumpMap: this.textures?.leatherBump || null,
      bumpScale: 0.012,
      color: 0x4b3322,
      roughness: 0.68,
      metalness: 0.08,
    });

    // Wooden carbine stock & lower receiver cradle
    const foreStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.052, 0.30), woodMat);
    foreStock.position.set(0, 0.015, -0.14);
    g.add(foreStock);

    const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.048, 0.16), woodMat);
    wrist.position.set(0, -0.008, 0.07);
    wrist.rotation.x = 0.25;
    g.add(wrist);

    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.086, 0.22), woodMat);
    butt.position.set(0, -0.048, 0.22);
    butt.rotation.x = 0.14;
    g.add(butt);

    // Heavy tubular steel receiver
    const receiver = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 12), gunmetalMat);
    receiver.rotation.x = Math.PI / 2;
    receiver.position.set(0, 0.054, -0.11);
    g.add(receiver);

    // Signature perforated cooling barrel shroud!
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 12), gunmetalMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.set(0, 0.054, -0.37);
    g.add(shroud);

    // Cooling vent slots stamped along top & sides of shroud
    for (let i = 0; i < 6; i++) {
      const vz = -0.27 - i * 0.036;
      const ventTop = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.006, 0.02), darkHoleMat);
      ventTop.position.set(0, 0.074, vz);
      g.add(ventTop);
      const ventSide = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.012, 0.018), darkHoleMat);
      ventSide.position.set(0, 0.054, vz);
      g.add(ventSide);
    }

    // Inner barrel muzzle protruding slightly past jacket
    const muzzleBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.08, 10), gunmetalMat);
    muzzleBarrel.rotation.x = Math.PI / 2;
    muzzleBarrel.position.set(0, 0.054, -0.52);
    g.add(muzzleBarrel);

    // ICONIC MP 18 SIDE-MOUNTED 32-ROUND STICK MAGAZINE (protruding left!)
    const magWell = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.036, 0.048), gunmetalMat);
    magWell.position.set(-0.042, 0.052, -0.21);
    g.add(magWell);

    const sideMag = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.024, 0.034), magMat);
    sideMag.position.set(-0.145, 0.052, -0.22);
    sideMag.rotation.y = 0.08;
    g.add(sideMag);

    // Reciprocating right-side charging bolt handle
    const boltKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.038, 8), gunmetalMat);
    boltKnob.rotation.z = Math.PI / 2;
    boltKnob.position.set(0.036, 0.056, -0.08);
    g.add(boltKnob);

    // Simple open WW1 SMG iron sights (aligned at local y = 0.088, x = 0)
    const rearL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.015, 0.012), gunmetalMat);
    rearL.position.set(-0.011, 0.082, -0.05);
    g.add(rearL);
    const rearR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.015, 0.012), gunmetalMat);
    rearR.position.set(0.011, 0.082, -0.05);
    g.add(rearR);

    const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018, 0.01), gunmetalMat);
    frontPost.position.set(0, 0.081, -0.49);
    g.add(frontPost);
    const frontTip = new THREE.Mesh(
      new THREE.BoxGeometry(0.0042, 0.004, 0.01),
      new THREE.MeshBasicMaterial({ color: 0xe8d9ad })
    );
    frontTip.position.set(0, 0.088, -0.49);
    g.add(frontTip);

    // Supporting left hand gripping the underside of the wooden forend
    const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.082), handMat);
    leftHand.position.set(-0.01, -0.012, -0.22);
    g.add(leftHand);

    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.30), sleeveMat);
    leftArm.position.set(-0.095, -0.105, -0.06);
    leftArm.rotation.set(0.32, -0.36, 0.2);
    g.add(leftArm);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.054, -0.58);
    g.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(0.035, 0.06, -0.18);
    g.add(ejectAnchor);

    this.smgParts = { boltKnob, muzzleAnchor, ejectAnchor };
    this.models.smg = g;
    this.root.add(g);
  }

  // Iconic High-Caliber Water-Cooled WW1 Heavy Machine Gun (Browning M1917 / MG 08!)
  _buildHMG() {
    const g = new THREE.Group();

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2b2f33,
      roughness: 0.44,
      metalness: 0.82,
    });
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x454b47,
      roughness: 0.5,
      metalness: 0.72,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc59f47,
      roughness: 0.34,
      metalness: 0.88,
    });
    const beltClothMat = new THREE.MeshStandardMaterial({
      color: 0x9b8c6b,
      roughness: 0.92,
    });
    const boxMat = new THREE.MeshStandardMaterial({
      color: 0x3b4436,
      roughness: 0.78,
      metalness: 0.25,
    });
    const woodGripMat = new THREE.MeshStandardMaterial({
      color: 0x52341c,
      roughness: 0.8,
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x675b42,
      roughness: 0.92,
    });
    this.sleeveMaterials.push(sleeveMat);
    const handMat = new THREE.MeshStandardMaterial({
      color: 0xc29978,
      roughness: 0.85,
    });

    // Heavy rectangular steel breech receiver box
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.095, 0.34), steelMat);
    receiver.position.set(0, 0.024, -0.10);
    g.add(receiver);

    // Top cover latch plate
    const topCover = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.016, 0.28), steelMat);
    topCover.position.set(0, 0.076, -0.10);
    g.add(topCover);

    // Massive cylindrical corrugated water-cooling barrel jacket!
    const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.046, 0.48, 14), jacketMat);
    jacket.rotation.x = Math.PI / 2;
    jacket.position.set(0, 0.032, -0.50);
    g.add(jacket);

    // Signature brass steam-cap & reinforcement cooling rings along the jacket
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0045, 6, 14), brassMat);
      ring.position.set(0, 0.032, -0.32 - i * 0.11);
      g.add(ring);
    }
    const steamCap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 8), brassMat);
    steamCap.position.set(0.024, 0.074, -0.35);
    g.add(steamCap);

    // Heavy conical flash hider / muzzle booster
    const muzzleCone = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.014, 0.09, 10), steelMat);
    muzzleCone.rotation.x = Math.PI / 2;
    muzzleCone.position.set(0, 0.032, -0.78);
    g.add(muzzleCone);

    // Twin iconic WW1 spade-grip handles at the rear!
    for (const sx of [-0.042, 0.042]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.09, 8), woodGripMat);
      grip.position.set(sx, 0.018, 0.11);
      g.add(grip);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.06), handMat);
      hand.position.set(sx * 1.15, 0.012, 0.12);
      g.add(hand);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.068, 0.26), sleeveMat);
      arm.position.set(sx * 2.1, -0.065, 0.25);
      arm.rotation.set(0.28, sx < 0 ? 0.25 : -0.25, 0);
      g.add(arm);
    }

    // Cloth ammo belt + gleaming brass high-caliber cartridges feeding from the right ammo box!
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.13, 0.18), boxMat);
    ammoBox.position.set(0.145, -0.035, -0.14);
    g.add(ammoBox);

    const beltGroup = new THREE.Group();
    beltGroup.position.set(0.088, 0.032, -0.14);
    const beltStrip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.01, 0.068), beltClothMat);
    beltStrip.rotation.z = -0.32;
    beltGroup.add(beltStrip);
    for (let c = 0; c < 4; c++) {
      const round = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.006, 0.062, 6), brassMat);
      round.rotation.x = Math.PI / 2;
      round.position.set(-0.03 + c * 0.02, 0.015 - c * 0.007, 0);
      beltGroup.add(round);
    }
    g.add(beltGroup);

    // Low-profile top reference bead (no tall ADS sight ring — mounted HMG cannot be sighted!)
    const frontPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.006, 0.01, 0.014),
      brassMat
    );
    frontPost.position.set(0, 0.082, -0.71);
    g.add(frontPost);

    const muzzleAnchor = new THREE.Object3D();
    muzzleAnchor.position.set(0, 0.032, -0.86);
    g.add(muzzleAnchor);

    const ejectAnchor = new THREE.Object3D();
    ejectAnchor.position.set(-0.055, 0.02, -0.14);
    g.add(ejectAnchor);

    const steamAnchor = new THREE.Object3D();
    steamAnchor.position.set(0.024, 0.092, -0.35);
    g.add(steamAnchor);

    this.hmgParts = { jacketMat, beltGroup, muzzleAnchor, ejectAnchor, steamAnchor };
    this.models.hmg = g;
    this.root.add(g);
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

  toggleWeapon(dir = 1) {
    const order = [this.state.primaryId, 'revolver', 'shovel'];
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
    this.state.fireCooldown = spec.fireRate;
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
      this.sound.playHmgShot();
      if (mountedNest) {
        mountedNest.turretGroup.updateMatrixWorld(true);
        mountedNest.muzzleAnchor.getWorldPosition(muzzleWorld);
        mountedNest.beltGroup.position.y = 0.030 + Math.random() * 0.011;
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
    } else {
      this.rifleParts.boltPivot.rotation.z = 0;
      this.rifleParts.boltPivot.position.z = 0;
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
        mountedNest.ammoBox.position.y = -0.042 - dip * 0.11;
        mountedNest.beltGroup.position.y = 0.034 - dip * 0.06;
      } else {
        mountedNest.ammoBox.position.y = -0.042;
        mountedNest.beltGroup.position.y = THREE.MathUtils.lerp(
          mountedNest.beltGroup.position.y,
          0.034,
          Math.min(1, dt * 16)
        );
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
    const isShovel = this.state.current === 'shovel';
    const isSapper = this.state.current === 'sapper';
    const hipPos = isRifle
      ? new THREE.Vector3(0.21, -0.22, -0.34)
      : isHmg
        ? new THREE.Vector3(0.14, -0.22, -0.25)
        : isSmg
          ? new THREE.Vector3(0.21, -0.21, -0.28)
          : isSapper
            ? new THREE.Vector3(0.0, -0.22, -0.34)
            : isShovel
              ? new THREE.Vector3(0.18, -0.24, -0.28)
              : new THREE.Vector3(0.19, -0.20, -0.34);
    const adsPos = isRifle
      ? new THREE.Vector3(0.0, -0.092, -0.28)
      : isHmg
        ? new THREE.Vector3(0.0, -0.106, -0.21)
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
