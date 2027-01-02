import * as THREE from 'three';
import { TRENCH } from './constants.js';
import { getNoMansLandHeight } from './world.js';

export class Soldier {
  static assetLibrary = null;

  static setAssetLibrary(lib) {
    Soldier.assetLibrary = lib;
  }

  constructor(scene, profile, textures = null) {
    this.scene = scene;
    this.textures = textures;
    this.id = profile.id;
    this.name = profile.name;
    this.shortName = profile.shortName;
    this.team = profile.team; // 'allies' | 'central'
    this.isFriendly = Boolean(profile.isFriendly); // true = home (+Z) teammate, false = enemy (-Z)
    this.helmetType = profile.helmet; // 'brodie' | 'stahlhelm' | 'pickelhaube'
    this.preferredSlots = profile.preferredSlots || [0, 1, 2, 3, 4];

    this.maxHp = 100;
    this.hp = 100;
    this.alive = true;

    this.position = new THREE.Vector3();
    this.facingYaw = this.isFriendly ? 0 : Math.PI;
    this.crouchAmount = 1; // 0 = standing, 1 = crouched
    this.aimAmount = 0;
    this.recoilAmount = 0;
    this.flinchAmount = 0;
    this.deathProgress = 0;
    this.walkPhase = 0;
    this.idlePhase = Math.random() * 10;
    this.helmetPopped = false;
    this.isCharging = false;
    this.vaultHeightOverride = null;
    this.customFloorY = null;
    this.bayonetLunge = 0;

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.hitboxes = [];
    this._buildModel();
  }

  _buildModel() {
    const isAllied = this.team === 'allies';
    const tunicTex = this.textures
      ? isAllied
        ? this.textures.alliedTunic
        : this.textures.centralTunic
      : null;
    const faceTex = this.textures
      ? this.helmetType === 'pickelhaube' || isAllied
        ? this.textures.faceMustache
        : this.textures.faceClean
      : null;

    const woolBump = this.textures?.woolBump || null;
    const leatherBump = this.textures?.leatherBump || null;
    const metalBump = this.textures?.gunmetalBump || null;
    const woodTex = this.textures?.woodGrain || null;

    const tunicMat = new THREE.MeshStandardMaterial({
      map: tunicTex,
      bumpMap: woolBump,
      bumpScale: 0.015,
      color: tunicTex ? 0xffffff : isAllied ? 0x6f6347 : 0x515b53,
      roughness: 0.88,
      metalness: 0.04,
    });
    const woolMat = new THREE.MeshStandardMaterial({
      bumpMap: woolBump,
      bumpScale: 0.014,
      color: isAllied ? 0x6d6044 : 0x515d54,
      roughness: 0.9,
      metalness: 0.04,
    });
    const trouserMat = new THREE.MeshStandardMaterial({
      bumpMap: woolBump,
      bumpScale: 0.014,
      color: isAllied ? 0x5a4f38 : 0x454f48,
      roughness: 0.92,
    });
    const putteeMat = new THREE.MeshStandardMaterial({
      bumpMap: isAllied ? woolBump : leatherBump,
      bumpScale: 0.012,
      color: isAllied ? 0x74694d : 0x221d18, // Khaki leg wraps vs German leather jackboots
      roughness: isAllied ? 0.92 : 0.56,
      metalness: isAllied ? 0.02 : 0.16,
    });
    const webbingMat = new THREE.MeshStandardMaterial({
      bumpMap: leatherBump,
      bumpScale: 0.012,
      color: isAllied ? 0x8f8262 : 0x26211d, // Canvas webbing vs black German leather
      roughness: isAllied ? 0.86 : 0.58,
      metalness: isAllied ? 0.04 : 0.14,
    });
    const blanketMat = new THREE.MeshStandardMaterial({
      bumpMap: woolBump,
      bumpScale: 0.016,
      color: isAllied ? 0x534836 : 0x4b4c46,
      roughness: 0.95,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc59a77,
      roughness: 0.82,
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      color: faceTex ? 0xffffff : 0xc59a77,
      roughness: 0.82,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      bumpMap: leatherBump,
      bumpScale: 0.012,
      color: 0x231d17,
      roughness: 0.62,
      metalness: 0.12,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      color: woodTex ? 0xdcb896 : 0x694226,
      roughness: 0.6,
    });
    const darkWoodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      color: woodTex ? 0x9b7250 : 0x4c2f1a,
      roughness: 0.66,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      bumpMap: metalBump,
      bumpScale: 0.008,
      color: 0x424a53,
      roughness: 0.36,
      metalness: 0.56,
    });
    const polishedSteelMat = new THREE.MeshStandardMaterial({
      bumpMap: metalBump,
      bumpScale: 0.004,
      color: 0x98a2ac,
      roughness: 0.24,
      metalness: 0.66,
    });
    const canisterMat = new THREE.MeshStandardMaterial({
      bumpMap: metalBump,
      bumpScale: 0.01,
      color: 0x454c46,
      roughness: 0.46,
      metalness: 0.68,
    });
    const helmetMat = new THREE.MeshStandardMaterial({
      bumpMap: metalBump,
      bumpScale: 0.01,
      color:
        this.helmetType === 'brodie'
          ? 0x4c5340
          : this.helmetType === 'stahlhelm'
            ? 0x3d4642
            : 0x222326,
      roughness: this.helmetType === 'pickelhaube' ? 0.3 : 0.44,
      metalness: this.helmetType === 'pickelhaube' ? 0.28 : 0.62,
      envMapIntensity: 1.2,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xcba54b,
      roughness: 0.32,
      metalness: 0.88,
    });

    // Body rig container
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // === ARTICULATED LEGS WITH THIGHS, PUTTEES/JACKBOOTS, AND BOOTS ===
    function buildLeg(xSign) {
      const hip = new THREE.Group();
      hip.position.set(xSign * 0.115, 0.82, 0);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.074, 0.42, 10), trouserMat);
      thigh.position.y = -0.21;
      hip.add(thigh);

      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.072, 8, 6), trouserMat);
      knee.position.y = -0.42;
      hip.add(knee);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.34, 10), putteeMat);
      shin.position.y = -0.59;
      hip.add(shin);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.12, 0.23), bootMat);
      boot.position.set(0, -0.76, -0.04);
      hip.add(boot);

      const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 6), bootMat);
      toeCap.scale.set(1.0, 0.8, 1.1);
      toeCap.position.set(0, -0.77, -0.14);
      hip.add(toeCap);

      return hip;
    }

    this.legL = buildLeg(-1);
    this.legR = buildLeg(1);
    this.bodyPivot.add(this.legL);
    this.bodyPivot.add(this.legR);

    // Pelvis / hips block
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 0.18, 10), trouserMat);
    pelvis.scale.set(1.18, 1, 0.72);
    pelvis.position.set(0, 0.82, 0);
    this.bodyPivot.add(pelvis);

    // === SCULPTED UPPER BODY ===
    this.upperBody = new THREE.Group();
    this.upperBody.position.set(0, 0.86, 0);
    this.bodyPivot.add(this.upperBody);

    // Tapered torso tunic with textured wool front/back
    const torsoCore = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.23), [
      woolMat,
      woolMat,
      woolMat,
      woolMat,
      tunicMat, // +Z back
      tunicMat, // -Z front (button placket & breast pockets!)
    ]);
    torsoCore.position.set(0, 0.30, 0);
    torsoCore.castShadow = true;
    torsoCore.receiveShadow = true;
    this.upperBody.add(torsoCore);

    // Rounded chest & back curvature so torso doesn't look boxy
    const chestCurve = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.52, 12), woolMat);
    chestCurve.scale.set(1.16, 1, 0.66);
    chestCurve.position.set(0, 0.30, 0);
    this.upperBody.add(chestCurve);

    // Belted tunic skirt flaring cleanly over hips
    const tunicSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.225, 0.22, 12), woolMat);
    tunicSkirt.scale.set(1.15, 1, 0.72);
    tunicSkirt.position.set(0, -0.02, 0);
    this.upperBody.add(tunicSkirt);

    // High wool tunic collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.105, 0.10, 10), woolMat);
    collar.position.set(0, 0.59, 0);
    this.upperBody.add(collar);

    // Belt + brass buckle + Y-straps + ammo pouches
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.068, 0.27), webbingMat);
    belt.position.set(0, 0.07, 0);
    this.upperBody.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.062, 0.025), brassMat);
    buckle.position.set(0, 0.07, -0.14);
    this.upperBody.add(buckle);

    // Vertical Y-harness straps over shoulders
    for (const sx of [-0.115, 0.115]) {
      const strapF = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.022), webbingMat);
      strapF.position.set(sx, 0.31, -0.132);
      this.upperBody.add(strapF);

      const strapTop = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.024, 0.27), webbingMat);
      strapTop.position.set(sx, 0.565, 0);
      this.upperBody.add(strapTop);

      // Triple leather/canvas cartridge pouches on front belt
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.12, 0.072), webbingMat);
      pouch.position.set(sx * 1.1, 0.10, -0.148);
      this.upperBody.add(pouch);
    }

    // Field pack + rolled greatcoat/blanket + haversack on back
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.14), webbingMat);
    pack.position.set(0, 0.32, 0.185);
    this.upperBody.add(pack);

    const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.36, 10), blanketMat);
    bedroll.rotation.z = Math.PI / 2;
    bedroll.position.set(0, 0.51, 0.19);
    this.upperBody.add(bedroll);

    // Distinctive German corrugated metal gas mask canister slung on hip (Central Powers!)
    if (!isAllied) {
      const gasCan = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.24, 10), canisterMat);
      gasCan.position.set(0.19, 0.02, 0.16);
      gasCan.rotation.z = 0.26;
      gasCan.rotation.x = 0.2;
      this.upperBody.add(gasCan);
    } else {
      // British small box respirator gas-mask satchel on chest/side
      const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.15, 0.07), webbingMat);
      satchel.position.set(-0.21, 0.05, 0.08);
      satchel.rotation.y = 0.4;
      this.upperBody.add(satchel);
    }

    // Rounded anatomical shoulders + epaulette tabs
    for (const sx of [-0.245, 0.245]) {
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), woolMat);
      sh.position.set(sx, 0.50, 0);
      this.upperBody.add(sh);
    }

    // Body Hitbox (invisible raycast box)
    this.bodyHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.72, 0.38),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.bodyHitbox.position.set(0, 0.28, 0);
    this.bodyHitbox.userData = { soldier: this, part: 'body' };
    this.upperBody.add(this.bodyHitbox);
    this.hitboxes.push(this.bodyHitbox);

    // === SCULPTED HEAD, EXPRESSIVE FACE & HIGH-DETAIL WW1 HELMET ===
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.73, 0);
    this.upperBody.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.10, 8), skinMat);
    neck.position.y = -0.11;
    this.headGroup.add(neck);

    // Sculpted cranium + textured face panel facing -Z
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.124, 14, 12), skinMat);
    cranium.scale.set(0.92, 1.08, 0.96);
    cranium.castShadow = true;
    this.headGroup.add(cranium);

    // Curved front face mask bearing our painted eyes/brow/stubble/mustache texture!
    const faceArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.117, 0.106, 0.185, 12, 1, true, Math.PI * 0.64, Math.PI * 0.72),
      faceMat
    );
    faceArc.position.set(0, -0.008, -0.006);
    this.headGroup.add(faceArc);

    // Subtle sculpted nose & ears
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.045, 5), skinMat);
    nose.rotation.x = -Math.PI * 0.45;
    nose.position.set(0, -0.015, -0.125);
    this.headGroup.add(nose);

    for (const ex of [-0.114, 0.114]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), skinMat);
      ear.scale.set(0.55, 1.15, 0.85);
      ear.position.set(ex, -0.005, 0.01);
      this.headGroup.add(ear);
    }

    // Leather helmet chinstrap wrapping under the jaw
    const chinstrap = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.008, 6, 14, Math.PI), bootMat);
    chinstrap.rotation.z = Math.PI;
    chinstrap.position.set(0, -0.015, -0.015);
    this.headGroup.add(chinstrap);

    // Detachable Helmet Group (pops off on lethal headshots!)
    this.helmetGroup = new THREE.Group();
    this.helmetGroup.position.set(0, 0.055, 0);
    this.headGroup.add(this.helmetGroup);

    if (this.helmetType === 'brodie') {
      // Authentic British Brodie Mk I wide-brim steel soup-bowl helmet
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.148, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
        helmetMat
      );
      dome.position.y = 0.005;
      dome.castShadow = true;
      this.helmetGroup.add(dome);

      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.242, 0.022, 18), helmetMat);
      brim.position.y = 0.012;
      brim.castShadow = true;
      this.helmetGroup.add(brim);

      const rimBead = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.011, 6, 20), helmetMat);
      rimBead.rotation.x = Math.PI / 2;
      rimBead.position.y = 0.012;
      this.helmetGroup.add(rimBead);
    } else if (this.helmetType === 'stahlhelm') {
      // Authentic German M1916 Stahlhelm with flared neck skirt, brow visor, & stirnpanzer lugs!
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.156, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
        helmetMat
      );
      crown.position.y = 0.018;
      crown.castShadow = true;
      this.helmetGroup.add(crown);

      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.158, 0.194, 0.125, 16), helmetMat);
      skirt.position.set(0, -0.022, 0.024);
      skirt.castShadow = true;
      this.helmetGroup.add(skirt);

      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.172, 0.042, 12, 1, false, Math.PI * 0.68, Math.PI * 0.64), helmetMat);
      visor.position.set(0, 0.008, -0.022);
      visor.rotation.x = 0.15;
      this.helmetGroup.add(visor);

      // Iconic M1916 ventilation side lugs ("horns")
      for (const lx of [-0.148, 0.148]) {
        const lug = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.036, 6), helmetMat);
        lug.rotation.z = Math.PI / 2;
        lug.position.set(lx, 0.04, -0.045);
        this.helmetGroup.add(lug);
      }
    } else {
      // Authentic Imperial German Pickelhaube with glossy leather crown, brass crest, & tall brass spike!
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.148, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
        helmetMat
      );
      dome.position.y = 0.012;
      dome.castShadow = true;
      this.helmetGroup.add(dome);

      const visorF = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.11), helmetMat);
      visorF.position.set(0, -0.014, -0.115);
      visorF.rotation.x = 0.24;
      this.helmetGroup.add(visorF);

      const visorTrim = new THREE.Mesh(new THREE.BoxGeometry(0.245, 0.008, 0.02), brassMat);
      visorTrim.position.set(0, -0.026, -0.168);
      this.helmetGroup.add(visorTrim);

      const spikeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.076, 0.032, 12), brassMat);
      spikeBase.position.y = 0.155;
      this.helmetGroup.add(spikeBase);

      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.029, 0.175, 10), brassMat);
      spike.position.y = 0.255;
      spike.castShadow = true;
      this.helmetGroup.add(spike);

      // Imperial eagle front brass badge
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.085, 0.022), brassMat);
      crest.position.set(0, 0.052, -0.142);
      this.helmetGroup.add(crest);
    }

    // Crisp Head Hitbox
    this.headHitbox = new THREE.Mesh(
      new THREE.SphereGeometry(0.23, 10, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.headHitbox.position.set(0, 0.05, 0);
    this.headHitbox.userData = { soldier: this, part: 'head' };
    this.headGroup.add(this.headHitbox);
    this.hitboxes.push(this.headHitbox);

    // === ARTICULATED ARMS, HANDS & DETAILED WW1 RIFLE WITH BAYONET ===
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.16, 0.46, -0.14);
    this.upperBody.add(this.weaponPivot);

    // Right arm & hand gripping rifle wrist
    const armRUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.052, 0.26, 8), woolMat);
    armRUpper.rotation.x = Math.PI * 0.48;
    armRUpper.position.set(0.055, -0.03, 0.02);
    this.weaponPivot.add(armRUpper);

    const armRFore = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.044, 0.24, 8), woolMat);
    armRFore.rotation.x = Math.PI * 0.45;
    armRFore.rotation.z = 0.18;
    armRFore.position.set(0.025, -0.045, -0.14);
    this.weaponPivot.add(armRFore);

    const handR = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 6), skinMat);
    handR.position.set(0.0, -0.025, -0.14);
    this.weaponPivot.add(handR);

    // Left arm & hand supporting forend
    const armLUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.05, 0.28, 8), woolMat);
    armLUpper.rotation.set(Math.PI * 0.42, 0, -0.45);
    armLUpper.position.set(-0.32, -0.03, -0.05);
    this.weaponPivot.add(armLUpper);

    const armLFore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.34, 8), woolMat);
    armLFore.rotation.set(Math.PI * 0.5, 0, -0.62);
    armLFore.position.set(-0.16, -0.04, -0.28);
    this.weaponPivot.add(armLFore);

    const handL = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 6), skinMat);
    handL.position.set(-0.01, -0.02, -0.42);
    this.weaponPivot.add(handL);

    // Rifle visuals wrapper (hidden cleanly when soldier carries a Bunker Buster rocket launcher!)
    this.rifleVisualGroup = new THREE.Group();
    this.weaponPivot.add(this.rifleVisualGroup);
    this.isBunkerBuster = false;
    this.bunkerBusterGroup = null;
    this.bunkerBusterBand = null;

    // Procedural fallback rifle container (automatically upgraded to real Poly Haven CC0 bolt-action rifle + Bayonet!)
    const procRifleGroup = new THREE.Group();
    this.rifleVisualGroup.add(procRifleGroup);

    // High-Detail 3D WW1 Service Rifle (Contoured Walnut Stock + Receiver + Bolt + Bands + Sword Bayonet!)
    const butt = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.112, 0.25), woodMat);
    butt.position.set(0, -0.028, 0.09);
    butt.rotation.x = 0.12;
    procRifleGroup.add(butt);

    const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.116, 0.014), brassMat);
    buttPlate.position.set(0, -0.042, 0.218);
    buttPlate.rotation.x = 0.12;
    procRifleGroup.add(buttPlate);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.14, 8), darkWoodMat);
    wrist.rotation.x = Math.PI / 2 + 0.22;
    wrist.position.set(0, -0.002, -0.055);
    procRifleGroup.add(wrist);

    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.068, 0.68), woodMat);
    stock.position.set(0, 0.004, -0.42);
    procRifleGroup.add(stock);

    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.026, 0.46), darkWoodMat);
    handguard.position.set(0, 0.042, -0.46);
    procRifleGroup.add(handguard);

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.052, 0.20), gunmetalMat);
    receiver.position.set(0, 0.036, -0.17);
    procRifleGroup.add(receiver);

    // Swept polished steel bolt handle & knob on right side of receiver
    const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.052, 6), polishedSteelMat);
    boltStem.rotation.z = Math.PI / 2 - 0.35;
    boltStem.position.set(0.034, 0.032, -0.12);
    procRifleGroup.add(boltStem);
    const boltBall = new THREE.Mesh(new THREE.SphereGeometry(0.012, 7, 6), polishedSteelMat);
    boltBall.position.set(0.058, 0.022, -0.12);
    procRifleGroup.add(boltBall);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.017, 1.02, 10), gunmetalMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.047, -0.47);
    procRifleGroup.add(barrel);

    // Dual brass barrel bands + steel nosecap & front sight ears
    for (const bz of [-0.46, -0.71]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.076, 0.030), brassMat);
      band.position.set(0, 0.02, bz);
      procRifleGroup.add(band);
    }

    const nosecap = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.074, 0.056), gunmetalMat);
    nosecap.position.set(0, 0.024, -0.78);
    procRifleGroup.add(nosecap);

    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.024, 0.018), gunmetalMat);
    frontSight.position.set(0, 0.068, -0.79);
    procRifleGroup.add(frontSight);

    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.078, 0.092), gunmetalMat);
    mag.position.set(0, -0.042, -0.20);
    procRifleGroup.add(mag);

    const tGuard = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.005, 5, 10, Math.PI), gunmetalMat);
    tGuard.rotation.set(Math.PI, Math.PI / 2, 0);
    tGuard.position.set(0, -0.024, -0.11);
    procRifleGroup.add(tGuard);

    this.muzzleAnchor = new THREE.Object3D();
    this.muzzleAnchor.position.set(0, 0.047, -0.99);
    this.weaponPivot.add(this.muzzleAnchor);

    // Fixed Pattern 1907 / Seitengewehr 98 Sword Bayonet (wood hilt + hooked crossguard + gleaming steel blade!)
    const bayonetGroup = new THREE.Group();
    const bayonetMat = new THREE.MeshStandardMaterial({
      color: 0xcfd6dc,
      roughness: 0.22,
      metalness: 0.68,
    });
    const bayoHilt = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.11), darkWoodMat);
    bayoHilt.position.set(0, 0.008, -0.82);
    bayonetGroup.add(bayoHilt);

    const bayoGuard = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.068, 0.016), gunmetalMat);
    bayoGuard.position.set(0, 0.018, -0.88);
    bayonetGroup.add(bayoGuard);

    const bayonetBlade = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.026, 0.36), bayonetMat);
    bayonetBlade.position.set(0, 0.012, -1.07);
    bayonetGroup.add(bayonetBlade);

    const bayonetTip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.075, 4), bayonetMat);
    bayonetTip.rotation.x = -Math.PI / 2;
    bayonetTip.scale.set(0.45, 1, 1);
    bayonetTip.position.set(0, 0.012, -1.285);
    bayonetGroup.add(bayonetTip);

    this.rifleVisualGroup.add(bayonetGroup);
    this.bayonetMesh = bayonetGroup;

    // Upgrade soldier's world rifle seamlessly to real Poly Haven CC0 Bolt-Action Rifle + Quaternius CC0 Bayonet!
    if (Soldier.assetLibrary) {
      Soldier.assetLibrary.onModelsReady((lib) => {
        const rifleGltf = lib.cloneRawModel('boltRifle');
        if (!rifleGltf) return;
        rifleGltf.traverse((obj) => {
          const n = (obj.name || '').toLowerCase();
          if (n.includes('scope') || n.includes('bullet')) {
            obj.visible = false;
            return;
          }
          if (obj.isMesh && obj.material) {
            obj.castShadow = false;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m.isMeshStandardMaterial) {
                if (m.metalness > 0.6) m.metalness = 0.54;
                if (m.roughness < 0.28) m.roughness = 0.34;
              }
            }
          }
        });
        rifleGltf.rotation.y = Math.PI / 2;
        rifleGltf.scale.setScalar(0.95);
        rifleGltf.position.set(0, 0.018, -0.36);
        this.rifleVisualGroup.add(rifleGltf);
        procRifleGroup.visible = false;

        // Swap fixed bayonet to Quaternius CC0 3D Bayonet if available
        const bayoGltf = lib.cloneRawModel('bayonet');
        if (bayoGltf) {
          bayoGltf.rotation.y = Math.PI / 2;
          bayoGltf.scale.setScalar(0.68);
          bayoGltf.position.set(0, 0.012, -0.96);
          this.rifleVisualGroup.add(bayoGltf);
          bayonetGroup.visible = false;
          this.bayonetMesh = bayoGltf;
        }
      });
    }

    // Telegraphed aiming glint (warns player just before an enemy shoots!)
    this.glintMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.085, 0),
      new THREE.MeshBasicMaterial({
        color: 0xffe49e,
        transparent: true,
        opacity: 0,
      })
    );
    this.glintMesh.position.set(0, 0.09, -0.68);
    this.weaponPivot.add(this.glintMesh);

    // Friendly teammate brass-green diamond marker above your trenchmate!
    if (this.isFriendly) {
      this.allyMarker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.068, 0),
        new THREE.MeshBasicMaterial({ color: 0x9cd67d })
      );
      this.allyMarker.position.set(0, 0.42, 0);
      this.headGroup.add(this.allyMarker);
    }
  }

  // Equip or unequip an unmistakable shoulder-fired WW2 M1A1 Bunker Buster rocket launcher & engineer markings!
  setBunkerBuster(enabled) {
    this.isBunkerBuster = Boolean(enabled);
    if (this.rifleVisualGroup) {
      this.rifleVisualGroup.visible = !this.isBunkerBuster;
    }
    if (this.isBunkerBuster && !this.bunkerBusterGroup) {
      const tubeMat = new THREE.MeshStandardMaterial({ color: 0x454e37, roughness: 0.58, metalness: 0.42 });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x232724, roughness: 0.52, metalness: 0.58 });
      const hazardMat = new THREE.MeshStandardMaterial({
        color: 0xe6a62c,
        emissive: 0x6b4308,
        emissiveIntensity: 0.35,
        roughness: 0.48,
      });
      const warheadMat = new THREE.MeshStandardMaterial({
        color: 0xc94225,
        emissive: 0x7a1c0a,
        emissiveIntensity: 0.45,
        roughness: 0.45,
      });

      const bb = new THREE.Group();
      bb.position.set(0.05, 0.14, -0.05);

      // Long olive-drab steel rocket launch tube resting across right shoulder
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1.38, 12), tubeMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(0, 0, -0.14);
      bb.add(tube);

      // Rear flared exhaust venturi cone
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.088, 0.18, 12), darkMat);
      bell.rotation.x = Math.PI / 2;
      bell.position.set(0, 0, 0.62);
      bb.add(bell);

      // Front heat-shield funnel & yellow demolition stripe
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.056, 0.09, 12), darkMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0, -0.82);
      bb.add(collar);

      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.11, 12), hazardMat);
      stripe.rotation.x = Math.PI / 2;
      stripe.position.set(0, 0, -0.62);
      bb.add(stripe);

      // Loaded Bunker-Buster shaped-charge rocket warhead peeking out front!
      const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.19, 10), warheadMat);
      warhead.rotation.x = -Math.PI / 2;
      warhead.position.set(0, 0, -0.94);
      bb.add(warhead);

      // Under-tube wooden grip & trigger guard
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.055), darkMat);
      grip.position.set(0, -0.095, -0.22);
      grip.rotation.x = 0.2;
      bb.add(grip);

      this.weaponPivot.add(bb);
      this.bunkerBusterGroup = bb;

      // High-visibility demolition engineer band on helmet so MG-42 gunners can spot Bunker Busters!
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.017, 6, 16), hazardMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.045;
      this.helmetGroup.add(band);
      this.bunkerBusterBand = band;
    }

    if (this.bunkerBusterGroup) this.bunkerBusterGroup.visible = this.isBunkerBuster;
    if (this.bunkerBusterBand) this.bunkerBusterBand.visible = this.isBunkerBuster;
  }

  dispose() {
    this.scene.remove(this.root);
  }

  reset(x, z) {
    this.hp = this.maxHp;
    this.alive = true;
    this.crouchAmount = 1;
    this.aimAmount = 0;
    this.recoilAmount = 0;
    this.flinchAmount = 0;
    this.deathProgress = 0;
    this.helmetPopped = false;
    this.isCharging = false;
    this.vaultHeightOverride = null;
    this.customFloorY = null;
    this.bayonetLunge = 0;
    this.helmetGroup.visible = true;
    this.glintMesh.material.opacity = 0;
    if (this.allyMarker) this.allyMarker.visible = true;

    const absZ = Math.abs(z);
    const floorY = absZ < 14.15 ? TRENCH.STEP_Y : TRENCH.FLOOR_Y;
    this.position.set(x, floorY, z);
    this.facingYaw = this.isFriendly ? 0 : Math.PI;
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.facingYaw, 0);
    this.bodyPivot.rotation.set(0, 0, 0);
    this.bodyPivot.position.set(0, 0, 0);
    this.setHitboxesEnabled(true);
    this.updatePose(0.016, 0, false);
  }

  setHitboxesEnabled(enabled) {
    for (const h of this.hitboxes) {
      h.userData.active = enabled;
    }
  }

  takeDamage(amount, part = 'body', effects = null) {
    if (!this.alive) return { killed: false };
    this.hp = Math.max(0, this.hp - amount);
    this.flinchAmount = 1.0;

    if (this.hp <= 0) {
      this.alive = false;
      this.glintMesh.material.opacity = 0;
      if (this.allyMarker) this.allyMarker.visible = false;
      this.setHitboxesEnabled(false);

      if (part === 'head' && !this.helmetPopped && effects) {
        this.helmetPopped = true;
        const hPos = new THREE.Vector3();
        this.helmetGroup.getWorldPosition(hPos);
        const clone = this.helmetGroup.clone();
        this.helmetGroup.visible = false;
        effects.spawnPoppedHelmet(clone, hPos);
      }
      return { killed: true };
    }
    return { killed: false };
  }

  triggerRecoil() {
    this.recoilAmount = 1.0;
  }

  triggerBayonetLunge() {
    this.bayonetLunge = 1.0;
  }

  getMuzzleWorldPos() {
    const v = new THREE.Vector3();
    this.muzzleAnchor.getWorldPosition(v);
    return v;
  }

  getHeadWorldPos() {
    const v = new THREE.Vector3();
    this.headGroup.getWorldPosition(v);
    return v;
  }

  getChestWorldPos() {
    const v = new THREE.Vector3();
    this.upperBody.getWorldPosition(v);
    v.y += 0.34;
    return v;
  }

  setGlintIntensity(val) {
    this.glintMesh.material.opacity = THREE.MathUtils.clamp(val, 0, 0.92);
    const s = 0.7 + val * 0.9;
    this.glintMesh.scale.setScalar(s);
    this.glintMesh.rotation.y += 0.14;
  }

  updatePose(dt, moveSpeed, isMoving) {
    this.idlePhase += dt;

    // Ground elevation: parabolic vault -> custom campaign terrain -> No Man's Land craters -> Trench firing step / floor
    if (this.vaultHeightOverride !== null) {
      this.position.y = this.vaultHeightOverride;
    } else if (this.customFloorY !== null) {
      this.position.y = THREE.MathUtils.lerp(this.position.y, this.customFloorY, Math.min(1, dt * 14));
    } else {
      const absZ = Math.abs(this.position.z);
      let targetFloorY;
      if (absZ < 12.6) {
        targetFloorY = getNoMansLandHeight(this.position.x, this.position.z);
      } else if (absZ < 14.15) {
        targetFloorY = TRENCH.STEP_Y;
      } else {
        targetFloorY = TRENCH.FLOOR_Y;
      }
      this.position.y = THREE.MathUtils.lerp(this.position.y, targetFloorY, Math.min(1, dt * 14));
    }
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;

    // Death collapse animation
    if (!this.alive) {
      this.deathProgress = Math.min(1, this.deathProgress + dt * 3.2);
      const ease = 1 - Math.pow(1 - this.deathProgress, 3);
      this.bodyPivot.rotation.x = ease * 1.48;
      this.bodyPivot.position.y = -ease * 0.42;
      this.bodyPivot.position.z = ease * 0.32;
      this.setGlintIntensity(0);
      return;
    }

    // Decay transient animations
    this.recoilAmount = Math.max(0, this.recoilAmount - dt * 5.2);
    this.flinchAmount = Math.max(0, this.flinchAmount - dt * 4.5);
    this.bayonetLunge = Math.max(0, this.bayonetLunge - dt * 3.8);

    // Subtle breathing + crouch drop + heroic forward sprint lean
    const breath = Math.sin(this.idlePhase * 2.4) * 0.012;
    const crouchDrop = this.crouchAmount * 0.64;
    const vaultTuck = this.vaultHeightOverride !== null ? 0.14 : 0;
    this.upperBody.position.y = 0.86 - crouchDrop + vaultTuck + breath;
    const chargeLean = this.isCharging ? -0.24 : 0;
    this.upperBody.rotation.x = this.crouchAmount * 0.24 + chargeLean - this.flinchAmount * 0.22;

    // Subtle head scan while idling in cover
    this.headGroup.rotation.y = isMoving || this.aimAmount > 0.5 ? 0 : Math.sin(this.idlePhase * 0.9) * 0.18;

    // Leg walk / sprint / vault animation
    if (this.vaultHeightOverride !== null) {
      this.legL.rotation.x = 0.62;
      this.legR.rotation.x = -0.45;
    } else if (isMoving) {
      const strideMult = this.isCharging ? 1.55 : 1.0;
      this.walkPhase += dt * (7.5 + moveSpeed * 2.1 * strideMult);
      const swing = Math.sin(this.walkPhase) * (this.isCharging ? 0.62 : 0.38);
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
    } else {
      this.legL.rotation.x = THREE.MathUtils.lerp(this.legL.rotation.x, 0, Math.min(1, dt * 8));
      this.legR.rotation.x = THREE.MathUtils.lerp(this.legR.rotation.x, 0, Math.min(1, dt * 8));
    }

    // Weapon aiming, bayonet lunge thrust, & recoil kick
    const lungePush = Math.sin(this.bayonetLunge * Math.PI) * 0.38;
    this.weaponPivot.position.y = 0.46 + this.aimAmount * 0.14;
    this.weaponPivot.position.z = -0.14 + this.recoilAmount * 0.12 - lungePush;
    this.weaponPivot.rotation.x = (1 - this.aimAmount) * -0.42 + this.recoilAmount * 0.24;

    if (this.allyMarker) {
      this.allyMarker.rotation.y += dt * (this.isCharging ? 5.5 : 2.2);
    }
  }
}
