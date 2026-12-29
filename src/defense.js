import * as THREE from 'three';
import { DEFENSE_WAVES, GRENADE, MINES, TRENCH } from './constants.js';
import { Soldier } from './soldier.js';
import { getNoMansLandHeight } from './world.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const WAVE_NAMES_GERMAN = [
  'Gefr. Weber',
  'Sch. Brandt',
  'Uffz. Richter',
  'Soldat Koch',
  'Gefr. Meyer',
  'Sch. Vogel',
];

const WAVE_NAMES_US = [
  'Cpl. Davies',
  'Pvt. Miller',
  'Pvt. Baker',
  'Pfc. Carter',
  'Sgt. Cole',
  'Pvt. Hayes',
];

export class DefenseWaveManager {
  constructor(scene, textures, solidColliders, sound, effects, callbacks) {
    this.scene = scene;
    this.textures = textures;
    this.solidColliders = solidColliders;
    this.sound = sound;
    this.effects = effects;
    this.callbacks = callbacks;

    this.raycaster = new THREE.Raycaster();
    this.ally = null;
    this.allyMgNest = null;
    this.pool = []; // Reusable pool of up to 6 Wave Soldier slots
    this.difficulty = null;
    this.faction = null;

    this.waveIndex = 0; // 0..4
    this.waveConfig = DEFENSE_WAVES[0];
    this.remainingToSpawn = 0;
    this.totalKilledInWave = 0;
    this.spawnTimer = 0;
    this.breachWarnCooldown = 0;

    // Ally defending gun-bay state
    this.allyState = {
      slotIndex: 1,
      fireTimer: 0.5,
      burstRemaining: 3,
      ammo: 18,
      reloadTimer: 0,
      calloutCooldown: 0,
    };
  }

  setAllyMgNest(nest) {
    this.allyMgNest = nest;
  }

  setupForFaction(faction, allySoldier) {
    this.disposePool();
    this.faction = faction;
    this.ally = allySoldier;

    const enemyIsGerman = faction.id === 'us';
    const enemyTeam = enemyIsGerman ? 'central' : 'allies';
    const names = enemyIsGerman ? WAVE_NAMES_GERMAN : WAVE_NAMES_US;

    // Build reusable pool of 6 articulated WW1 attackers!
    for (let i = 0; i < 6; i++) {
      const helmet = enemyIsGerman ? (i % 3 === 1 ? 'pickelhaube' : 'stahlhelm') : 'brodie';
      const soldier = new Soldier(
        this.scene,
        {
          id: `wave_enemy_${i}`,
          name: names[i % names.length],
          shortName: names[i % names.length],
          team: enemyTeam,
          helmet,
          isFriendly: false,
        },
        this.textures
      );
      soldier.alive = false;
      soldier.root.visible = false;
      soldier.setHitboxesEnabled(false);

      this.pool.push({
        soldier,
        active: false,
        state: 'IDLE', // 'VAULT_START' | 'CHARGE_NML' | 'BREACH_HOME' | 'TRENCH_BRAWL' | 'DEAD_WAIT'
        vaultProgress: 0,
        vaultStart: new THREE.Vector3(),
        vaultEnd: new THREE.Vector3(),
        weavePhase: Math.random() * Math.PI * 2,
        targetSlotX: 0,
        fireTimer: 1.5,
        meleeTimer: 0.4,
        deadTimer: 0,
        hasThrownGrenade: false,
        speedMult: 0.92 + Math.random() * 0.22,
      });
    }
  }

  disposePool() {
    for (const slot of this.pool) {
      slot.soldier.dispose();
    }
    this.pool = [];
  }

  startWave(waveIdx, difficulty, playerSpawnX) {
    this.waveIndex = waveIdx;
    this.waveConfig = DEFENSE_WAVES[Math.min(waveIdx, DEFENSE_WAVES.length - 1)];
    this.difficulty = difficulty;
    this.remainingToSpawn = this.waveConfig.count;
    this.totalKilledInWave = 0;
    this.spawnTimer = 0.6;
    this.breachWarnCooldown = 0;

    // Reset all wave attackers cleanly
    for (const slot of this.pool) {
      slot.active = false;
      slot.state = 'IDLE';
      slot.soldier.alive = false;
      slot.soldier.root.visible = false;
      slot.soldier.setHitboxesEnabled(false);
    }

    // Revive/reset trenchmate at the left-flank MG gun platform (X = -3.2) to hold the flank!
    if (this.ally) {
      this.ally.maxHp = 135;
      const allySlot = 1; // X = -3.2 (matches mg_ally mounted platform!)
      this.allyState.slotIndex = allySlot;
      this.allyState.fireTimer = 0.6;
      this.allyState.burstRemaining = 3;
      this.allyState.ammo = 20;
      this.allyState.reloadTimer = 0;
      this.ally.reset(TRENCH.SLOTS_X[allySlot], 13.55);
      if (this.allyMgNest) {
        this.allyMgNest.turretGroup.rotation.set(0, 0, 0);
      }
    }
  }

  getLiveEnemies() {
    const out = [];
    for (const slot of this.pool) {
      if (slot.active && slot.soldier.alive) {
        out.push(slot.soldier);
      }
    }
    return out;
  }

  getRemainingCount() {
    return this.remainingToSpawn + this.getLiveEnemies().length;
  }

  isWaveCleared() {
    return this.remainingToSpawn <= 0 && this.getLiveEnemies().length === 0;
  }

  getAllyStatusLabel() {
    if (!this.ally || !this.ally.alive) return 'KIA (REVIVES NEXT WAVE)';
    if (this.allyState.reloadTimer > 0) return 'LOADING BELT';
    return 'DEFENDING PARAPET';
  }

  _spawnNextAttacker() {
    const free = this.pool.find((s) => !s.active);
    if (!free || this.remainingToSpawn <= 0) return false;

    const aliveNow = this.getLiveEnemies().length;
    if (aliveNow >= this.waveConfig.maxAlive) return false;

    this.remainingToSpawn -= 1;
    const slotX = TRENCH.SLOTS_X[Math.floor(Math.random() * TRENCH.SLOTS_X.length)];
    const s = free.soldier;
    // Scale enemy HP slightly across waves, while letting high-caliber HMG shred them in 1–2 shots!
    s.maxHp = this.waveIndex >= 3 ? 115 : 95;
    s.reset(slotX, -13.52);
    s.root.visible = true;
    s.crouchAmount = 0;
    s.isCharging = true;

    free.active = true;
    free.state = 'VAULT_START';
    free.vaultProgress = 0;
    free.vaultStart.set(slotX, TRENCH.STEP_Y, -13.52);
    free.vaultEnd.set(slotX, getNoMansLandHeight(slotX, -11.4), -11.4);
    free.weavePhase = Math.random() * Math.PI * 2;
    free.targetSlotX = TRENCH.SLOTS_X[Math.floor(Math.random() * TRENCH.SLOTS_X.length)];
    free.fireTimer = 1.6 + Math.random() * 1.6;
    free.meleeTimer = 0.35;
    free.hasThrownGrenade = false;
    free.speedMult = 0.9 + Math.random() * 0.24;

    this.effects.spawnImpact(
      new THREE.Vector3(slotX, TRENCH.SILL_Y + 0.05, -12.6),
      new THREE.Vector3(0, 1, 0),
      'sandbag'
    );
    return true;
  }

  update(dt, player, isLive) {
    if (this.breachWarnCooldown > 0) this.breachWarnCooldown -= dt;

    // Spawn attackers smoothly over time during live wave
    if (isLive && this.remainingToSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        if (this._spawnNextAttacker()) {
          this.spawnTimer = this.waveConfig.spawnInterval * (0.78 + Math.random() * 0.44);
        } else {
          this.spawnTimer = 0.45;
        }
      }
    }

    // Update each pooled enemy wave attacker
    for (const slot of this.pool) {
      if (!slot.active) continue;
      const s = slot.soldier;

      if (!s.alive) {
        if (slot.state !== 'DEAD_WAIT') {
          slot.state = 'DEAD_WAIT';
          slot.deadTimer = 3.2;
        }
        s.updatePose(dt, 0, false);
        slot.deadTimer -= dt;
        if (slot.deadTimer <= 0) {
          slot.active = false;
          s.root.visible = false;
        }
        continue;
      }

      if (!isLive) {
        s.updatePose(dt, 0, false);
        continue;
      }

      this._updateAttacker(dt, slot, player);
    }

    // Update your friendly defending trenchmate beside you!
    if (this.ally) {
      this._updateDefendingAlly(dt, player, isLive);
    }
  }

  _updateAttacker(dt, slot, player) {
    const s = slot.soldier;
    s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0, Math.min(1, dt * 12));
    s.isCharging = true;

    if (slot.state === 'VAULT_START') {
      slot.vaultProgress = Math.min(1, slot.vaultProgress + dt / 0.78);
      const t = slot.vaultProgress;
      s.position.x = THREE.MathUtils.lerp(slot.vaultStart.x, slot.vaultEnd.x, t);
      s.position.z = THREE.MathUtils.lerp(slot.vaultStart.z, slot.vaultEnd.z, t);
      const baseLineY = THREE.MathUtils.lerp(slot.vaultStart.y, slot.vaultEnd.y, t);
      s.vaultHeightOverride = baseLineY + Math.sin(t * Math.PI) * 1.72;
      s.facingYaw = Math.PI; // facing +Z toward YOUR trench!
      s.aimAmount = 0.35;

      if (t >= 1) {
        s.vaultHeightOverride = null;
        s.position.y = slot.vaultEnd.y;
        slot.state = 'CHARGE_NML';
      }
      s.updatePose(dt, 4.2, true);
      return;
    }

    if (slot.state === 'CHARGE_NML') {
      // Sprint relentlessly southward (+Z) across No Man's Land toward YOUR trench!
      slot.weavePhase += dt * 2.8;
      const targetX = player.alive ? THREE.MathUtils.clamp(player.position.x, -7.2, 7.2) : slot.targetSlotX;
      const goalX = THREE.MathUtils.lerp(slot.targetSlotX, targetX, 0.55);
      const weave = Math.sin(slot.weavePhase) * 1.05 * Math.min(1, Math.abs(11.4 - s.position.z) / 8);
      const desiredX = THREE.MathUtils.clamp(goalX + weave, -7.8, 7.8);
      const targetZ = 11.45;

      const dx = desiredX - s.position.x;
      const dz = targetZ - s.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = this.waveConfig.speed * slot.speedMult;

      // Check armed No Man's Land line mines! Charging enemies trigger mines they step on!
      if (this.callbacks.getLandmines) {
        for (const m of this.callbacks.getLandmines()) {
          if (!m.armed || m.triggeredTimer >= 0) continue;
          const md = Math.hypot(s.position.x - m.pos.x, s.position.z - m.pos.z);
          if (md < MINES.TRIGGER_RADIUS * 1.15) {
            if (this.callbacks.onMineTripped) this.callbacks.onMineTripped(m, s);
          }
        }
      }

      if (s.position.z >= 11.35) {
        // Reached YOUR parapet — vault straight over into YOUR trench!
        slot.state = 'BREACH_HOME';
        slot.vaultProgress = 0;
        const bx = THREE.MathUtils.clamp(s.position.x, -7.4, 7.4);
        slot.vaultStart.set(s.position.x, getNoMansLandHeight(s.position.x, s.position.z), s.position.z);
        slot.vaultEnd.set(bx, TRENCH.FLOOR_Y, 14.55);
        if (this.breachWarnCooldown <= 0 && this.callbacks.onCallout) {
          this.breachWarnCooldown = 5.0;
          this.callbacks.onCallout(`${this.ally?.shortName || 'Spotter'}: "BREACH! Enemy vaulting into our trench!"`);
        }
      } else {
        s.position.x += (dx / dist) * Math.min(dist, speed * dt);
        s.position.z += (dz / dist) * Math.min(dist, speed * dt);
        s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 10));
      }

      // Occasional snap-fire or trench grenade while charging!
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.72, Math.min(1, dt * 8));
      slot.fireTimer -= dt;
      if (slot.fireTimer <= 0) {
        slot.fireTimer = 2.0 + Math.random() * 1.5;
        if (!slot.hasThrownGrenade && s.position.z > -4 && s.position.z < 6 && Math.random() < this.waveConfig.grenadeChance) {
          slot.hasThrownGrenade = true;
          this._throwWaveGrenade(s, player);
        } else {
          this._fireEnemySnapShot(s, player, false);
        }
      }

      s.updatePose(dt, speed, true);
      return;
    }

    if (slot.state === 'BREACH_HOME') {
      slot.vaultProgress = Math.min(1, slot.vaultProgress + dt / 0.76);
      const t = slot.vaultProgress;
      s.position.x = THREE.MathUtils.lerp(slot.vaultStart.x, slot.vaultEnd.x, t);
      s.position.z = THREE.MathUtils.lerp(slot.vaultStart.z, slot.vaultEnd.z, t);
      const baseLineY = THREE.MathUtils.lerp(slot.vaultStart.y, slot.vaultEnd.y, t);
      s.vaultHeightOverride = baseLineY + Math.sin(t * Math.PI) * 1.85;
      s.facingYaw = Math.PI;
      s.aimAmount = 0.65;

      if (t >= 1) {
        s.vaultHeightOverride = null;
        s.position.y = TRENCH.FLOOR_Y;
        this.effects.spawnImpact(s.position.clone(), new THREE.Vector3(0, 1, 0), 'dirt');
        this.sound.playImpactThud('wood');
        slot.state = 'TRENCH_BRAWL';
        slot.meleeTimer = 0.45;
      }
      s.updatePose(dt, 4.4, true);
      return;
    }

    if (slot.state === 'TRENCH_BRAWL') {
      // Close-quarters raid INSIDE YOUR TRENCH!
      const targetIsPlayer = player.alive && (!this.ally || !this.ally.alive || Math.abs(player.position.x - s.position.x) < 6.5);
      const tx = targetIsPlayer ? player.position.x : this.ally && this.ally.alive ? this.ally.position.x : 0;
      const tz = targetIsPlayer ? THREE.MathUtils.clamp(player.position.z, 13.45, 15.65) : 14.5;

      const dx = tx - s.position.x;
      const dz = tz - s.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = 3.85;

      s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 12));
      s.aimAmount = 0.92;

      let moving = false;
      if (dist > 1.35) {
        s.position.x = THREE.MathUtils.clamp(s.position.x + (dx / dist) * speed * dt, -8.0, 8.0);
        s.position.z = THREE.MathUtils.clamp(s.position.z + (dz / dist) * speed * dt, 13.42, 15.68);
        moving = true;
      }

      slot.meleeTimer -= dt;
      if (slot.meleeTimer <= 0) {
        if (dist <= 2.15) {
          // Close-quarters bayonet lunge!
          slot.meleeTimer = 1.15;
          s.triggerBayonetLunge();
          this.sound.playBodyHit();
          if (targetIsPlayer && player.alive) {
            const dmg = Math.round(30 * this.difficulty.enemyDamageScale);
            const killed = player.takeDamage(dmg);
            this.sound.playPlayerHurt();
            if (killed && this.callbacks.onPlayerKilled) {
              this.callbacks.onPlayerKilled(s, 'BAYONET');
            }
          } else if (this.ally && this.ally.alive) {
            const res = this.ally.takeDamage(38, 'body', this.effects);
            if (res.killed && this.callbacks.onAIKill) {
              this.callbacks.onAIKill(s, this.ally, false, 'BAYONET');
            }
          }
        } else {
          slot.meleeTimer = 1.25;
          this._fireEnemySnapShot(s, player, true);
        }
      }

      s.updatePose(dt, moving ? speed : 0, moving);
    }
  }

  _throwWaveGrenade(enemy, player) {
    const start = enemy.getMuzzleWorldPos().add(new THREE.Vector3(0, 0.25, 0));
    const target = new THREE.Vector3(
      THREE.MathUtils.clamp(player.position.x + (Math.random() - 0.5) * 2.5, -7.2, 7.2),
      TRENCH.FLOOR_Y + 0.3,
      14.55 + (Math.random() - 0.5) * 1.1
    );
    const T = 1.65;
    const vx = (target.x - start.x) / T;
    const vz = (target.z - start.z) / T;
    const vy = (target.y - start.y + 0.5 * GRENADE.GRAVITY * T * T) / T;

    this.sound.playGrenadeThrow();
    this.effects.spawnGrenade({
      origin: start,
      velocity: new THREE.Vector3(vx, vy, vz),
      ownerId: enemy.id,
      team: enemy.team,
      onExplode: this.callbacks.onGrenadeExplode,
    });
  }

  _fireEnemySnapShot(shooter, player, closeRange) {
    const muzzle = shooter.getMuzzleWorldPos();
    shooter.triggerRecoil();
    this.effects.spawnMuzzleFlash(muzzle, 0.85);
    const distToPlayer = muzzle.distanceTo(player.getEyePosition());
    this.sound.playRifleShot(Math.max(0.22, 1 - distToPlayer / 48));

    // Aim at player or ally with generous run-and-gun spread so player can fight back cleanly!
    const aimPlayer = player.alive && !player.underSapRoof && (Math.random() < 0.72 || !this.ally?.alive);
    const aimPoint = aimPlayer
      ? player.getEyePosition().add(new THREE.Vector3(0, -0.18, 0))
      : this.ally && this.ally.alive
        ? this.ally.getChestWorldPos()
        : new THREE.Vector3(0, 0.4, 13.5);

    const spread = (closeRange ? 0.055 : 0.085) * (this.difficulty.enemySpread / 0.032);
    const dir = new THREE.Vector3().subVectors(aimPoint, muzzle).normalize();
    dir.x += (Math.random() - 0.5) * 2 * spread;
    dir.y += (Math.random() - 0.5) * 1.6 * spread;
    dir.z += (Math.random() - 0.5) * 2 * spread;
    dir.normalize();

    this.raycaster.set(muzzle, dir);
    this.raycaster.far = 55;
    const worldHits = this.raycaster.intersectObjects(this.solidColliders, false);
    let maxDist = worldHits.length > 0 ? worldHits[0].distance : 55;
    const worldHit = worldHits.length > 0 ? worldHits[0] : null;

    // Check hit on player
    let hitPlayer = false;
    if (player.alive && !player.underSapRoof) {
      const torso = player.getEyePosition().add(new THREE.Vector3(0, -0.22, 0));
      const toP = new THREE.Vector3().subVectors(torso, muzzle);
      const proj = toP.dot(dir);
      if (proj > 0 && proj < maxDist) {
        const closest = muzzle.clone().addScaledVector(dir, proj);
        const lat = Math.hypot(closest.x - torso.x, closest.z - torso.z);
        const vert = Math.abs(closest.y - torso.y);
        if (lat < 1.3 && vert < 1.1) {
          this.sound.playBulletWhiz();
          player.addSuppression(0.28);
        }
        const hitV = THREE.MathUtils.lerp(0.4, 0.24, player.proneAmount || 0);
        if (lat < 0.34 && vert < hitV) {
          hitPlayer = true;
          maxDist = proj;
        }
      }
    }

    // Check hit on defending ally
    let hitAlly = null;
    if (!hitPlayer && this.ally && this.ally.alive) {
      const hits = this.raycaster.intersectObjects(this.ally.hitboxes, false);
      if (hits.length > 0 && hits[0].object.userData.active && hits[0].distance < maxDist) {
        hitAlly = hits[0];
        maxDist = hits[0].distance;
      }
    }

    const endPt = muzzle.clone().addScaledVector(dir, maxDist);
    this.effects.spawnTracer(muzzle, endPt, true);

    if (hitPlayer) {
      const dmg = Math.round((13 + Math.random() * 8) * this.difficulty.enemyDamageScale);
      const killed = player.takeDamage(dmg);
      this.sound.playPlayerHurt();
      if (killed && this.callbacks.onPlayerKilled) {
        this.callbacks.onPlayerKilled(shooter);
      }
    } else if (hitAlly) {
      const res = this.ally.takeDamage(18, 'body', this.effects);
      this.effects.spawnImpact(hitAlly.point, dir.clone().negate(), 'blood');
      if (res.killed && this.callbacks.onAIKill) {
        this.callbacks.onAIKill(shooter, this.ally, false);
      }
    } else if (worldHit) {
      this.effects.spawnImpact(worldHit.point, worldHit.face?.normal, worldHit.object.userData.surface || 'sandbag');
    }
  }

  _updateDefendingAlly(dt, player, isLive) {
    const s = this.ally;
    if (!s.alive) {
      s.updatePose(dt, 0, false);
      return;
    }

    const st = this.allyState;
    if (st.calloutCooldown > 0) st.calloutCooldown -= dt;

    if (!isLive) {
      s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.45, Math.min(1, dt * 6));
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.3, Math.min(1, dt * 6));
      s.updatePose(dt, 0, false);
      return;
    }

    if (st.reloadTimer > 0) {
      st.reloadTimer -= dt;
      s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 1.0, Math.min(1, dt * 8));
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.0, Math.min(1, dt * 8));
      if (st.reloadTimer <= 0) {
        st.ammo = 20;
      }
      s.updatePose(dt, 0, false);
      return;
    }

    // Find closest live enemy rushing across No Man's Land or breaching the trench!
    const liveEnemies = this.getLiveEnemies();
    let target = null;
    let bestZ = -999;
    for (const e of liveEnemies) {
      if (e.position.z > bestZ) {
        bestZ = e.position.z;
        target = e;
      }
    }

    s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, target ? 0.0 : 0.6, Math.min(1, dt * 9));
    s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, target ? 1.0 : 0.2, Math.min(1, dt * 9));

    if (target) {
      const targetPos = target.getChestWorldPos();
      const dx = targetPos.x - s.position.x;
      const dz = targetPos.z - s.position.z;
      const aimYaw = Math.atan2(-dx, -dz);
      s.facingYaw = lerpAngle(s.facingYaw, aimYaw, Math.min(1, dt * 12));
      if (this.allyMgNest) {
        this.allyMgNest.turretGroup.rotation.y = lerpAngle(
          this.allyMgNest.turretGroup.rotation.y,
          THREE.MathUtils.clamp(aimYaw, -1.2, 1.2),
          Math.min(1, dt * 10)
        );
      }

      st.fireTimer -= dt;
      if (st.fireTimer <= 0) {
        // Fire rapid 3-round defensive MG support bursts from his mounted MG!
        let muzzle = s.getMuzzleWorldPos();
        if (this.allyMgNest) {
          this.allyMgNest.turretGroup.updateMatrixWorld(true);
          this.allyMgNest.muzzleAnchor.getWorldPosition(muzzle);
        }
        s.triggerRecoil();
        this.effects.spawnMuzzleFlash(muzzle, 1.15);
        this.sound.playRifleShot(0.55);

        const dir = new THREE.Vector3().subVectors(targetPos, muzzle).normalize();
        const spread = 0.048;
        dir.x += (Math.random() - 0.5) * 2 * spread;
        dir.y += (Math.random() - 0.5) * 1.4 * spread;
        dir.z += (Math.random() - 0.5) * 2 * spread;
        dir.normalize();

        this.raycaster.set(muzzle, dir);
        this.raycaster.far = 55;
        const wHits = this.raycaster.intersectObjects(this.solidColliders, false);
        let maxD = wHits.length > 0 ? wHits[0].distance : 55;

        const boxes = [];
        for (const e of liveEnemies) boxes.push(...e.hitboxes);
        const eHits = this.raycaster.intersectObjects(boxes, false);
        let hitE = null;
        for (const h of eHits) {
          if (h.object.userData.active && h.distance < maxD) {
            hitE = h;
            maxD = h.distance;
            break;
          }
        }

        this.effects.spawnTracer(muzzle, muzzle.clone().addScaledVector(dir, maxD), false);
        if (hitE) {
          const vic = hitE.object.userData.soldier;
          const part = hitE.object.userData.part;
          const res = vic.takeDamage(part === 'head' ? 90 : 42, part, this.effects);
          this.effects.spawnImpact(hitE.point, dir.clone().negate(), 'blood');
          if (res.killed && this.callbacks.onAIKill) {
            this.callbacks.onAIKill(s, vic, part === 'head');
          }
        }

        st.ammo -= 1;
        st.burstRemaining -= 1;
        if (st.ammo <= 0) {
          st.reloadTimer = 2.6;
          st.burstRemaining = 3;
        } else if (st.burstRemaining > 0) {
          st.fireTimer = 0.22;
        } else {
          st.burstRemaining = 3;
          st.fireTimer = 0.95 + Math.random() * 0.45;
        }
      }
    }

    s.updatePose(dt, 0, false);
  }
}
