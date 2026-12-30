import * as THREE from 'three';
import { GRENADE, MINES, TRENCH, TUNNEL } from './constants.js';
import { getNoMansLandHeight } from './world.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

const ALLY_LINES = {
  spot: [
    'Movement across the wire — left flank!',
    'Enemy peeking dead center!',
    'Helmet up on the right bay!',
  ],
  reload: [
    'Reloading! Keep their heads down!',
    'Fresh clip going in — cover me!',
  ],
  suppressed: [
    'Watch your head — heavy fire!',
    'Down! They\'ve got our range!',
  ],
  whistle: [
    'OVER THE TOP! Cover me — I\'m rushing their trench!',
    'WHISTLE\'S BLOWN! Fix bayonets — I\'m going over the parapet!',
  ],
  charging: [
    'Crossing No Man\'s Land — keep their heads down!',
    'Taking fire in the open! Suppress them now!',
  ],
  breach: [
    'OVER THEIR SANDBAGS! Clearing the enemy trench!',
    'I\'M IN THEIR TRENCH! Bayonets!',
  ],
  kill: [
    'Got one!',
    'Target down!',
  ],
  hurt: [
    'Ugh — clipped me! Still in the fight!',
    'Hit! Need covering fire!',
  ],
};

export class TrenchAIManager {
  constructor(soldiers, solidColliders, sound, effects, callbacks) {
    this.solidColliders = solidColliders;
    this.sound = sound;
    this.effects = effects;
    this.callbacks = callbacks;

    this.raycaster = new THREE.Raycaster();
    this.difficulty = null;
    this.enemyGrenadeCooldown = 14;
    this.enemySapTimer = 5.5;
    this.enemySapAnnounced = false;
    this.enemySapOccupantId = null;
    this.setSoldiers(soldiers);
  }

  setSoldiers(soldiers) {
    this.ally = soldiers.ally;
    this.enemies = soldiers.enemies;
    this.allAI = [this.ally, ...this.enemies];
    this.brains = new Map();
    for (const s of this.allAI) {
      this.brains.set(s.id, this._createBrain(s));
    }
  }

  _createBrain(soldier) {
    return {
      soldier,
      state: 'COVER', // 'COVER' | 'RELOCATE' | 'PEEK_AIM' | 'COOLDOWN'
      slotIndex: soldier.preferredSlots[0] ?? 2,
      targetSlotIndex: soldier.preferredSlots[0] ?? 2,
      stateTimer: 1.0,
      aimTimer: 0,
      aimDuration: 1.1,
      shotsRemainingInPeek: 1,
      ammo: 5,
      reloading: false,
      suppressedTimer: 0,
      suppressBoostTimer: 0, // triggered for ally by player's trench whistle!
      prioritySlotX: null,
      moveStage: 0, // 0: step off firing step, 1: walk laterally, 2: step onto firing step
      calloutCooldown: 0,
      // Over-The-Top assault fields (for Cpl. Davies when player blows trench whistle!)
      vaultProgress: 0,
      vaultStart: new THREE.Vector3(),
      vaultEnd: new THREE.Vector3(),
      chargeFireTimer: 0,
      raidAttackTimer: 0,
      chargeWeavePhase: 0,
      breachSlotX: 0,
    };
  }

  resetForRound(difficulty, playerSpawnX) {
    this.difficulty = difficulty;
    this.enemyGrenadeCooldown = difficulty.enemyGrenadeInterval * 1.05;
    this.enemySapTimer = 5.2;
    this.enemySapAnnounced = false;
    this.enemySapOccupantId = null;

    // Assign clean starting slots (ally opposite side of player; enemies spaced apart)
    const playerSlot = this._nearestSlot(playerSpawnX);
    const allyStartSlot = playerSlot >= 2 ? 1 : 3;
    const enemySlots = [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5);

    this.ally.maxHp = 100; // Vulnerable normal soldier HP so Over-The-Top charges need real cover fire!
    this._resetUnit(this.ally, allyStartSlot, 0.8);
    this._resetUnit(this.enemies[0], enemySlots[0], 1.1 + Math.random() * 0.7);
    this._resetUnit(this.enemies[1], enemySlots[1], 1.7 + Math.random() * 0.9);
  }

  _resetUnit(soldier, slotIdx, initialDelay) {
    const side = soldier.isFriendly ? 1 : -1;
    const sx = TRENCH.SLOTS_X[slotIdx];
    const startZ = side * 13.62; // Start tucked behind firing step sandbags
    soldier.reset(sx, startZ);

    const b = this.brains.get(soldier.id);
    b.state = 'COVER';
    b.slotIndex = slotIdx;
    b.targetSlotIndex = slotIdx;
    b.stateTimer = initialDelay;
    b.aimTimer = 0;
    b.ammo = 5;
    b.reloading = false;
    b.suppressedTimer = 0;
    b.suppressBoostTimer = 0;
    b.prioritySlotX = null;
    b.calloutCooldown = 0;
    b.vaultProgress = 0;
    b.chargeFireTimer = 0;
    b.raidAttackTimer = 0;
    b.chargeWeavePhase = Math.random() * Math.PI * 2;
    soldier.isCharging = false;
    soldier.vaultHeightOverride = null;
    soldier.customFloorY = null;
    b.sapStage = 0;
    b.sapStayTimer = 0;
    b.sapPeekToggle = false;
  }

  _nearestSlot(x) {
    let best = 2;
    let bestD = Infinity;
    TRENCH.SLOTS_X.forEach((sx, i) => {
      const d = Math.abs(x - sx);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  // Called when a bullet impacts or passes close to an AI soldier
  notifySuppression(worldPoint, shooterTeam) {
    for (const s of this.allAI) {
      if (!s.alive || s.team === shooterTeam) continue;
      const dist = s.position.distanceTo(worldPoint);
      if (dist < 2.8) {
        const b = this.brains.get(s.id);
        b.suppressedTimer = Math.max(b.suppressedTimer, 1.35);
        // Duck back into cover if currently peeking!
        if (b.state === 'PEEK_AIM' && Math.random() < 0.72) {
          b.state = 'COVER';
          b.stateTimer = 1.0 + Math.random() * 0.9;
          s.setGlintIntensity(0);
          if (s === this.ally && b.calloutCooldown <= 0) {
            b.calloutCooldown = 7;
            this._emitCallout(ALLY_LINES.suppressed);
          }
        }
      }
    }
  }

  // Player blew the trench whistle (V) — send Cpl. Davies OVER THE TOP to rush the enemy trench!
  triggerAllyWhistle(lookTargetX) {
    if (!this.ally.alive) return false;
    const b = this.brains.get(this.ally.id);

    // If Davies is already over the top or raiding the enemy trench, rally him harder!
    if (
      b.state === 'OVER_TOP_PREP' ||
      b.state === 'OVER_TOP_VAULT' ||
      b.state === 'OVER_TOP_CHARGE' ||
      b.state === 'OVER_TOP_BREACH' ||
      b.state === 'TRENCH_RAID'
    ) {
      b.suppressBoostTimer = 6.0;
      this._emitCallout(
        b.state === 'TRENCH_RAID' ? ALLY_LINES.breach : ALLY_LINES.charging
      );
      return true;
    }

    // Commit trenchmate to vault over the nearest embrasure and rush the enemy trench!
    b.state = 'OVER_TOP_PREP';
    b.slotIndex = this._nearestSlot(this.ally.position.x);
    b.breachSlotX = TRENCH.SLOTS_X[this._nearestSlot(lookTargetX)];
    b.suppressedTimer = 0;
    b.reloading = false;
    b.ammo = Math.max(b.ammo, 5);
    b.chargeFireTimer = 0.9;
    b.raidAttackTimer = 0.25;
    b.vaultProgress = 0;
    this.ally.isCharging = true;
    this._emitCallout(ALLY_LINES.whistle);
    return true;
  }

  isAllyOverTheTop() {
    if (!this.ally.alive) return false;
    const st = this.brains.get(this.ally.id).state;
    return (
      st === 'OVER_TOP_PREP' ||
      st === 'OVER_TOP_VAULT' ||
      st === 'OVER_TOP_CHARGE' ||
      st === 'OVER_TOP_BREACH' ||
      st === 'TRENCH_RAID'
    );
  }

  getAllyStatusLabel() {
    if (!this.ally.alive) return 'KIA';
    const b = this.brains.get(this.ally.id);
    if (b.state === 'OVER_TOP_PREP' || b.state === 'OVER_TOP_VAULT') return 'GOING OVER THE TOP!';
    if (b.state === 'OVER_TOP_CHARGE') return 'CHARGING NO MAN\'S LAND!';
    if (b.state === 'OVER_TOP_BREACH') return 'BREACHING ENEMY WALL!';
    if (b.state === 'TRENCH_RAID') return 'RAIDING ENEMY TRENCH!';
    if (b.reloading) return 'RELOADING';
    if (b.suppressBoostTimer > 0) return 'SUPPRESSING';
    if (b.state === 'PEEK_AIM') return 'ENGAGING';
    if (b.state === 'RELOCATE') return 'SHIFTING BAY';
    return 'IN COVER';
  }

  _emitCallout(listOrStr) {
    if (!this.callbacks.onCallout) return;
    const raw = Array.isArray(listOrStr)
      ? listOrStr[Math.floor(Math.random() * listOrStr.length)]
      : listOrStr;
    const msg = raw.includes(':') ? raw : `${this.ally.shortName}: "${raw}"`;
    this.callbacks.onCallout(msg);
  }

  _pickNewSlot(soldier, player) {
    const occupied = new Set();
    for (const other of this.allAI) {
      if (other === soldier || !other.alive || other.isFriendly !== soldier.isFriendly) continue;
      const ob = this.brains.get(other.id);
      occupied.add(ob.slotIndex);
      occupied.add(ob.targetSlotIndex);
    }
    if (soldier.isFriendly && player.alive && !player.inNoMansLand && !player.inEnemyTrench) {
      occupied.add(this._nearestSlot(player.position.x));
    }

    const candidates = [0, 1, 2, 3, 4].filter((i) => !occupied.has(i));
    if (candidates.length === 0) return this.brains.get(soldier.id).slotIndex;

    // Prefer moving to a DIFFERENT slot from current to keep trench battles dynamic
    const b = this.brains.get(soldier.id);
    const others = candidates.filter((i) => i !== b.slotIndex);
    const pool = others.length > 0 ? others : candidates;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _hasLineOfSight(fromPos, toPos) {
    const dir = new THREE.Vector3().subVectors(toPos, fromPos);
    const dist = dir.length();
    if (dist < 0.05) return true;
    dir.normalize();
    this.raycaster.set(fromPos, dir);
    this.raycaster.far = dist - 0.15;
    const hits = this.raycaster.intersectObjects(this.solidColliders, false);
    return hits.length === 0;
  }

  _chooseTarget(soldier, player) {
    const targets = [];

    if (!soldier.isFriendly) {
      // Opposing trench soldiers target the player (unless underground in sap!) OR your AI teammate
      if (player.alive && !player.underSapRoof) {
        const pts = player.getTargetPoints();
        targets.push({
          type: 'player',
          ref: player,
          head: pts.head,
          chest: pts.chest,
          exposed: !player.inCover || player.inEnemyTrench,
          inEnemyTrench: player.inEnemyTrench,
          isCharging: player.inNoMansLand && player.proneAmount < 0.5,
        });
      }
      if (this.ally.alive) {
        const ab = this.brains.get(this.ally.id);
        const allyCharging =
          ab.state === 'OVER_TOP_VAULT' ||
          ab.state === 'OVER_TOP_CHARGE' ||
          ab.state === 'OVER_TOP_BREACH' ||
          ab.state === 'TRENCH_RAID';
        targets.push({
          type: 'soldier',
          ref: this.ally,
          head: this.ally.getHeadWorldPos(),
          chest: this.ally.getChestWorldPos(),
          exposed: ab.state === 'PEEK_AIM' || allyCharging,
          inEnemyTrench: ab.state === 'TRENCH_RAID',
          isCharging: allyCharging,
        });
      }
    } else {
      // Your trenchmate targets the 2 opposing trench soldiers (ignoring any enemy hidden underground under sap roof!)
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const eb = this.brains.get(e.id);
        if (eb.state === 'SAP_TRANSIT' && e.position.z < -TUNNEL.ROOF_END_Z) continue;
        targets.push({
          type: 'soldier',
          ref: e,
          head: e.getHeadWorldPos(),
          chest: e.getChestWorldPos(),
          exposed:
            eb.state === 'PEEK_AIM' ||
            (eb.state === 'SAP_FOXHOLE' && eb.sapPeekToggle) ||
            this.brains.get(this.ally.id).state === 'TRENCH_RAID',
        });
      }
    }

    if (targets.length === 0) return null;

    // Urgent priority 1: someone jumped right into the enemy trench!
    if (!soldier.isFriendly) {
      const raider = targets.find((t) => t.inEnemyTrench);
      if (raider) return raider;
    }

    // Prioritize exposed targets first — heavily focus any teammate sprinting openly across No Man's Land!
    const exposedTargets = targets.filter((t) => t.exposed);
    if (exposedTargets.length > 0) {
      if (exposedTargets.length === 2 && !soldier.isFriendly) {
        if (exposedTargets[1].isCharging && !exposedTargets[0].isCharging) {
          return Math.random() < 0.78 ? exposedTargets[1] : exposedTargets[0];
        }
        return Math.random() < 0.58 ? exposedTargets[0] : exposedTargets[1];
      }
      return exposedTargets[Math.floor(Math.random() * exposedTargets.length)];
    }

    return targets[Math.floor(Math.random() * targets.length)];
  }

  update(dt, player, isLiveCombat) {
    // Update grenade throw timer & Enemy Forward Sap digging progression!
    if (isLiveCombat) {
      if (this.enemyGrenadeCooldown > 0) this.enemyGrenadeCooldown -= dt;

      const anyEnemyAlive = this.enemies.some((e) => e.alive);
      if (anyEnemyAlive && this.callbacks.advanceEnemySap && (!this.callbacks.isEnemySapOpen || !this.callbacks.isEnemySapOpen())) {
        this.enemySapTimer -= dt;
        if (this.enemySapTimer <= 0) {
          this.enemySapTimer = 5.0;
          const res = this.callbacks.advanceEnemySap();
          if (res && res.breakthrough && !this.enemySapAnnounced) {
            this.enemySapAnnounced = true;
            this._emitCallout(
              'Watch the middle! Enemy broke through their Forward Sap — right across from ours!'
            );
          }
        }
      }
    }

    for (const s of this.allAI) {
      const b = this.brains.get(s.id);
      if (b.calloutCooldown > 0) b.calloutCooldown -= dt;
      if (b.suppressedTimer > 0) b.suppressedTimer -= dt;
      if (b.suppressBoostTimer > 0) b.suppressBoostTimer -= dt;

      if (!s.alive) {
        s.updatePose(dt, 0, false);
        continue;
      }

      if (!isLiveCombat) {
        // Idle crouched alert posture before/after combat
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.72, Math.min(1, dt * 6));
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.2, Math.min(1, dt * 6));
        s.setGlintIntensity(0);
        s.updatePose(dt, 0, false);
        continue;
      }

      const side = s.isFriendly ? 1 : -1;
      const baseYaw = side > 0 ? 0 : Math.PI;

      // =========================================================
      // TRENCHMATE "OVER THE TOP!" CHARGE & ENEMY TRENCH RAID!
      // =========================================================
      if (
        b.state === 'OVER_TOP_PREP' ||
        b.state === 'OVER_TOP_VAULT' ||
        b.state === 'OVER_TOP_CHARGE' ||
        b.state === 'OVER_TOP_BREACH' ||
        b.state === 'TRENCH_RAID'
      ) {
        this._updateOverTheTop(dt, s, b, player);
        continue;
      }

      // =========================================================
      // ENEMY FORWARD SAP TUNNEL ASSAULT (Emerge ~6.5 ft from Home Sap!)
      // =========================================================
      if (
        b.state === 'SAP_ENTER' ||
        b.state === 'SAP_TRANSIT' ||
        b.state === 'SAP_FOXHOLE' ||
        b.state === 'SAP_RETREAT'
      ) {
        this._updateEnemySap(dt, s, b, player);
        continue;
      }

      // Enemies react FAST if your teammate goes Over The Top OR someone enters their trench!
      const allyBrain = this.brains.get(this.ally.id);
      const urgentOverTop =
        (this.ally.alive &&
          (allyBrain.state === 'OVER_TOP_VAULT' ||
            allyBrain.state === 'OVER_TOP_CHARGE' ||
            allyBrain.state === 'OVER_TOP_BREACH' ||
            allyBrain.state === 'TRENCH_RAID')) ||
        (player.alive && player.inEnemyTrench);
      if (!s.isFriendly && urgentOverTop && b.state === 'COVER' && b.suppressedTimer <= 0) {
        b.stateTimer = Math.min(b.stateTimer, 0.22);
      }

      // Check for nearby incoming enemy grenades — sprint laterally to dodge!
      const nearGren = this.effects.getActiveEnemyGrenadesNear(s.position);
      if (nearGren && nearGren.dist < 4.5 && nearGren.grenade.team !== s.team && b.state !== 'RELOCATE') {
        b.state = 'RELOCATE';
        b.targetSlotIndex = this._pickNewSlot(s, player);
        b.moveStage = 0;
        s.setGlintIntensity(0);
      }

      let isMoving = false;
      let moveSpeed = 0;

      if (b.state === 'COVER') {
        // Crouched safely behind the sandbag sill
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 1.0, Math.min(1, dt * 10));
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.0, Math.min(1, dt * 8));
        s.facingYaw = lerpAngle(s.facingYaw, baseYaw, Math.min(1, dt * 6));
        s.setGlintIntensity(0);

        b.stateTimer -= dt;
        if (b.stateTimer <= 0) {
          if (b.reloading) {
            b.ammo = 5;
            b.reloading = false;
          }

          // If Enemy Forward Sap is open and unoccupied, let one enemy advance underground into mid-field sap foxhole!
          if (
            !s.isFriendly &&
            this.callbacks.isEnemySapOpen &&
            this.callbacks.isEnemySapOpen() &&
            (!this.enemySapOccupantId || !this.enemies.some((e) => e.id === this.enemySapOccupantId && e.alive)) &&
            Math.random() < 0.48
          ) {
            this.enemySapOccupantId = s.id;
            b.state = 'SAP_ENTER';
            b.sapStage = 0;
            b.sapStayTimer = 9 + Math.random() * 6;
            b.sapPeekToggle = false;
            b.stateTimer = 0.7;
          } else {
            // Decide whether to relocate to a different firing slot or peek right here
            const relocateChance = b.suppressedTimer > 0 ? 0.85 : 0.48;
            if (Math.random() < relocateChance) {
              const nextSlot = this._pickNewSlot(s, player);
              if (nextSlot !== b.slotIndex) {
                b.targetSlotIndex = nextSlot;
                b.state = 'RELOCATE';
                b.moveStage = 0;
              } else {
                this._enterPeek(b);
              }
            } else {
              this._enterPeek(b);
            }
          }
        }
      } else if (b.state === 'RELOCATE') {
        // Step back off firing step -> walk safely along deep trench floor -> step onto target firing step!
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.55, Math.min(1, dt * 9));
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.1, Math.min(1, dt * 8));
        s.setGlintIntensity(0);

        const deepZ = side * 14.92;
        const stepZ = side * 13.6;
        const targetX = TRENCH.SLOTS_X[b.targetSlotIndex];
        moveSpeed = 3.1;
        isMoving = true;

        if (b.moveStage === 0) {
          const dz = deepZ - s.position.z;
          if (Math.abs(dz) < 0.08) {
            s.position.z = deepZ;
            b.moveStage = 1;
          } else {
            s.position.z += Math.sign(dz) * Math.min(Math.abs(dz), moveSpeed * dt);
          }
        } else if (b.moveStage === 1) {
          const dx = targetX - s.position.x;
          if (Math.abs(dx) < 0.08) {
            s.position.x = targetX;
            b.slotIndex = b.targetSlotIndex;
            b.moveStage = 2;
          } else {
            s.position.x += Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed * dt);
            s.facingYaw = dx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
          }
        } else {
          const dz = stepZ - s.position.z;
          s.facingYaw = lerpAngle(s.facingYaw, baseYaw, Math.min(1, dt * 9));
          if (Math.abs(dz) < 0.06) {
            s.position.z = stepZ;
            this._enterPeek(b);
          } else {
            s.position.z += Math.sign(dz) * Math.min(Math.abs(dz), moveSpeed * dt);
          }
        }
      } else if (b.state === 'PEEK_AIM') {
        // Stand up cleanly on the firing step so upper body & helmet clear the +0.34 sill!
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.0, Math.min(1, dt * 9.5));
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 1.0, Math.min(1, dt * 8.5));

        const target = this._chooseTarget(s, player);
        if (!target) {
          b.state = 'COVER';
          b.stateTimer = 1.0;
          s.setGlintIntensity(0);
          s.updatePose(dt, 0, false);
          continue;
        }

        // Aim toward target X
        const targetPos = target.head;
        const dx = targetPos.x - s.position.x;
        const dz = targetPos.z - s.position.z;
        // Three.js soldier front is -Z locally, so yaw = atan2(-dx, -dz)
        const desiredYaw = Math.atan2(-dx, -dz);
        s.facingYaw = lerpAngle(s.facingYaw, desiredYaw, Math.min(1, dt * 10));

        // Ally spot callout when seeing an exposed enemy
        if (s === this.ally && target.exposed && b.calloutCooldown <= 0 && Math.random() < 0.04) {
          b.calloutCooldown = 8.5;
          const slotIdx = this._nearestSlot(targetPos.x);
          const msg =
            slotIdx <= 1
              ? ALLY_LINES.spot[0]
              : slotIdx === 2
                ? ALLY_LINES.spot[1]
                : ALLY_LINES.spot[2];
          this._emitCallout(msg);
        }

        // Enemies lock onto an exposed Over-The-Top charger much faster!
        const aimSpeed = !s.isFriendly && target.isCharging ? 1.55 : 1.0;
        b.aimTimer += dt * aimSpeed;

        // Telegraph rifle sight glint for enemies during the last 0.45s before firing!
        const remaining = b.aimDuration - b.aimTimer;
        if (!s.isFriendly && remaining < 0.48 && remaining > 0) {
          s.setGlintIntensity(1 - remaining / 0.48);
        } else {
          s.setGlintIntensity(0);
        }

        if (b.aimTimer >= b.aimDuration) {
          // Check if enemy should lob a grenade when player is in cover inside home trench
          if (
            !s.isFriendly &&
            player.alive &&
            !player.inNoMansLand &&
            !target.isCharging &&
            this.enemyGrenadeCooldown <= 0 &&
            Math.random() < 0.48
          ) {
            this._throwEnemyGrenade(s, player);
            this.enemyGrenadeCooldown = this.difficulty.enemyGrenadeInterval * (0.85 + Math.random() * 0.4);
            b.state = 'COVER';
            b.stateTimer = 1.4 + Math.random() * 0.8;
            s.setGlintIntensity(0);
          } else {
            this._fireAIShot(s, b, target, player);
            b.ammo -= 1;
            b.shotsRemainingInPeek -= 1;
            s.setGlintIntensity(0);

            if (b.ammo <= 0) {
              b.reloading = true;
              b.state = 'COVER';
              b.stateTimer = 2.4;
              if (s === this.ally && b.calloutCooldown <= 0) {
                b.calloutCooldown = 6;
                this._emitCallout(ALLY_LINES.reload);
              }
            } else if ((b.shotsRemainingInPeek > 0 || (!s.isFriendly && target.isCharging)) && b.suppressedTimer <= 0) {
              b.aimTimer = 0;
              b.aimDuration = !s.isFriendly
                ? target.isCharging
                  ? 0.65 + Math.random() * 0.3
                  : 1.05 + Math.random() * 0.45
                : b.suppressBoostTimer > 0
                  ? 0.85
                  : 1.15;
            } else {
              b.state = 'COVER';
              b.stateTimer =
                s.isFriendly && b.suppressBoostTimer > 0
                  ? 0.65
                  : 1.05 + Math.random() * 1.3;
            }
          }
        }
      }

      s.updatePose(dt, moveSpeed, isMoving);
    }
  }

  _enterPeek(b) {
    const isEnemy = !b.soldier.isFriendly;
    b.state = 'PEEK_AIM';
    b.aimTimer = 0;
    if (isEnemy) {
      b.aimDuration =
        this.difficulty.enemyAimTimeMin +
        Math.random() * (this.difficulty.enemyAimTimeMax - this.difficulty.enemyAimTimeMin);
      b.shotsRemainingInPeek = Math.random() < 0.42 ? 2 : 1;
    } else {
      const fast = b.suppressBoostTimer > 0;
      b.aimDuration = fast ? 0.68 : 0.95 + Math.random() * 0.5;
      b.shotsRemainingInPeek = fast ? 3 : Math.random() < 0.55 ? 2 : 1;
    }
  }

  _throwEnemyGrenade(enemy, player) {
    const start = enemy.getMuzzleWorldPos().add(new THREE.Vector3(0, 0.25, 0));
    const target = new THREE.Vector3(
      THREE.MathUtils.clamp(player.position.x + (Math.random() - 0.5) * 2.2, -7.2, 7.2),
      TRENCH.FLOOR_Y + 0.3,
      14.5 + (Math.random() - 0.5) * 1.2
    );

    const T = 2.05;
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
    if (this.ally.alive) {
      this._emitCallout('INCOMING GRENADE! Press [E] to throw it back out — or MOVE!');
    }
  }

  _fireAIShot(shooter, brain, target, player) {
    const muzzle = shooter.getMuzzleWorldPos();
    shooter.triggerRecoil();
    this.effects.spawnMuzzleFlash(muzzle, 0.95);

    // Play rifle report scaled by distance to player
    const distToPlayer = muzzle.distanceTo(player.getEyePosition());
    const distGain = shooter === this.ally ? 0.68 : Math.max(0.24, 1 - distToPlayer / 48);
    this.sound.playRifleShot(distGain);

    // Choose aim point: head or chest with realistic spread
    const aimPoint = target.exposed ? target.chest.clone().lerp(target.head, 0.58) : target.head.clone();
    // If target is hidden behind sandbags, fire suppressive shot right over their sandbag lip!
    if (!target.exposed) {
      aimPoint.y = TRENCH.SILL_Y + 0.08 + Math.random() * 0.22;
    }

    // Sharper enemy aim against a computer teammate charging upright across open No Man's Land!
    const baseSpread = !shooter.isFriendly
      ? this.difficulty.enemySpread * (target.isCharging && target.type === 'soldier' ? 0.66 : 1.0)
      : 0.036 / this.difficulty.allySkillMult;
    const spread = baseSpread * (brain.suppressedTimer > 0 ? 1.85 : 1.0);

    const dir = new THREE.Vector3().subVectors(aimPoint, muzzle).normalize();
    dir.x += (Math.random() - 0.5) * 2 * spread;
    dir.y += (Math.random() - 0.5) * 1.6 * spread;
    dir.z += (Math.random() - 0.5) * 2 * spread;
    dir.normalize();

    // 1. Check solid world hit first
    this.raycaster.set(muzzle, dir);
    this.raycaster.far = 65;
    const worldHits = this.raycaster.intersectObjects(this.solidColliders, false);
    let maxDist = worldHits.length > 0 ? worldHits[0].distance : 65;
    let worldHit = worldHits.length > 0 ? worldHits[0] : null;

    // 2. Check AI target soldiers (enemy hitting ally, or ally hitting enemies)
    const candidateHitboxes = [];
    for (const other of this.allAI) {
      if (!other.alive || other.team === shooter.team) continue;
      candidateHitboxes.push(...other.hitboxes);
    }
    const soldierHits = this.raycaster.intersectObjects(candidateHitboxes, false);
    let hitSoldier = null;
    for (const h of soldierHits) {
      if (h.object.userData.active && h.distance < maxDist) {
        hitSoldier = h;
        maxDist = h.distance;
        break;
      }
    }

    // 3. Check if opposing enemy shot hits the Player!
    let hitPlayer = false;
    let playerHitDist = Infinity;
    let playerHitPoint = null;
    if (!shooter.isFriendly && player.alive && !player.underSapRoof) {
      const eye = player.getEyePosition();
      const torsoCenter = eye.clone().add(new THREE.Vector3(0, -0.22, 0));
      // Closest point on bullet ray to player's upper body
      const toPlayer = new THREE.Vector3().subVectors(torsoCenter, muzzle);
      const proj = toPlayer.dot(dir);
      if (proj > 0 && proj < maxDist) {
        const closest = muzzle.clone().addScaledVector(dir, proj);
        const lateralDist = Math.hypot(closest.x - torsoCenter.x, closest.z - torsoCenter.z);
        const vertDist = Math.abs(closest.y - torsoCenter.y);

        // Near-miss supersonic crack + suppression!
        if (lateralDist < 1.35 && vertDist < 1.15) {
          this.sound.playBulletWhiz();
          player.addSuppression(0.45);
        }

        // Actual hit on exposed player body/head (tighter hitbox when belly-down prone!)
        const hitVertLimit = THREE.MathUtils.lerp(0.42, 0.24, player.proneAmount || 0);
        if (lateralDist < 0.36 && vertDist < hitVertLimit) {
          hitPlayer = true;
          playerHitDist = proj;
          playerHitPoint = closest;
          maxDist = proj;
        }
      }
    }

    // Compute tracer end point and resolve damage
    const endPoint = muzzle.clone().addScaledVector(dir, maxDist);
    this.effects.spawnTracer(muzzle, endPoint, !shooter.isFriendly);

    if (hitPlayer) {
      const dmg = Math.round((22 + Math.random() * 12) * this.difficulty.enemyDamageScale);
      const killed = player.takeDamage(dmg);
      this.sound.playPlayerHurt();
      if (killed && this.callbacks.onPlayerKilled) {
        this.callbacks.onPlayerKilled(shooter);
      }
    } else if (hitSoldier) {
      const victim = hitSoldier.object.userData.soldier;
      const part = hitSoldier.object.userData.part;
      // Charging openly across No Man's Land makes the computer teammate much easier to gun down!
      const openFieldMult = victim.isCharging ? 1.5 : 1.0;
      const baseDmg = part === 'head' ? (victim === this.ally ? 85 : 95) : 38;
      const dmg = Math.round(baseDmg * openFieldMult);
      const res = victim.takeDamage(dmg, part, this.effects);
      this.effects.spawnImpact(hitSoldier.point, dir.clone().negate(), 'blood');

      if (victim === this.ally && !res.killed && brain.calloutCooldown <= 0) {
        this._emitCallout(ALLY_LINES.hurt);
      }
      if (res.killed && this.callbacks.onAIKill) {
        this.callbacks.onAIKill(shooter, victim, part === 'head');
        if (shooter === this.ally) {
          this._emitCallout(ALLY_LINES.kill);
        }
      }
    } else if (worldHit) {
      const surface = worldHit.object.userData.surface || 'sandbag';
      this.effects.spawnImpact(worldHit.point, worldHit.face?.normal, surface);
      if (worldHit.point.distanceTo(player.getEyePosition()) < 8) {
        this.sound.playImpactThud(surface);
      }
      if (worldHit.object.userData.destructible && this.callbacks.onDestructibleHit) {
        this.callbacks.onDestructibleHit(worldHit.object.userData.destructible, 26, worldHit.point);
      }
      // Suppress nearby opposing AI
      this.notifySuppression(worldHit.point, shooter.team);
    }
  }

  // Enemy Forward Sap Tunnel state machine: walk underground into North Sap -> emerge in mid-field Foxhole (~6.5 ft from Home Sap)!
  _updateEnemySap(dt, s, b, player) {
    const moveSpeed = 3.25;
    if (b.state === 'SAP_ENTER') {
      s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.55, Math.min(1, dt * 9));
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.1, Math.min(1, dt * 8));
      s.setGlintIntensity(0);
      const deepZ = -14.85;
      if (b.sapStage === 0) {
        const dz = deepZ - s.position.z;
        if (Math.abs(dz) < 0.1) {
          s.position.z = deepZ;
          b.sapStage = 1;
        } else {
          s.position.z += Math.sign(dz) * Math.min(Math.abs(dz), moveSpeed * dt);
        }
      } else if (b.sapStage === 1) {
        const dx = TUNNEL.X - s.position.x;
        if (Math.abs(dx) < 0.08) {
          s.position.x = TUNNEL.X;
          b.sapStage = 2;
        } else {
          s.position.x += Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed * dt);
          s.facingYaw = dx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
        }
      } else {
        const mouthZ = -TUNNEL.START_Z + 0.15;
        const dz = mouthZ - s.position.z;
        s.facingYaw = lerpAngle(s.facingYaw, Math.PI, Math.min(1, dt * 10));
        s.customFloorY = TRENCH.FLOOR_Y;
        if (Math.abs(dz) < 0.1) {
          s.position.z = mouthZ;
          b.state = 'SAP_TRANSIT';
        } else {
          s.position.z += Math.sign(dz) * Math.min(Math.abs(dz), moveSpeed * dt);
        }
      }
      s.updatePose(dt, moveSpeed, true);
      return;
    }

    if (b.state === 'SAP_TRANSIT') {
      const targetZ = -TUNNEL.END_Z - 0.42;
      s.position.x = TUNNEL.X;
      s.facingYaw = lerpAngle(s.facingYaw, Math.PI, Math.min(1, dt * 10));
      const underRoof = s.position.z < -TUNNEL.ROOF_END_Z;
      s.customFloorY = s.position.z > -TUNNEL.END_Z - 0.85 ? TRENCH.STEP_Y : TRENCH.FLOOR_Y;
      s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, underRoof ? 0.45 : 0.9, Math.min(1, dt * 10));
      s.setGlintIntensity(0);
      const dz = targetZ - s.position.z;
      if (Math.abs(dz) < 0.08) {
        s.position.z = targetZ;
        s.customFloorY = TRENCH.STEP_Y;
        b.state = 'SAP_FOXHOLE';
        b.sapPeekToggle = false;
        b.stateTimer = 0.65;
        b.aimTimer = 0;
        b.aimDuration = 0.78;
      } else {
        s.position.z += Math.sign(dz) * Math.min(Math.abs(dz), moveSpeed * dt);
      }
      s.updatePose(dt, moveSpeed, true);
      return;
    }

    if (b.state === 'SAP_FOXHOLE') {
      s.position.x = TUNNEL.X;
      s.position.z = -TUNNEL.END_Z - 0.42;
      s.customFloorY = TRENCH.STEP_Y;
      b.sapStayTimer -= dt;

      if (b.sapStayTimer <= 0 || b.suppressedTimer > 1.0) {
        b.state = 'SAP_RETREAT';
        s.setGlintIntensity(0);
        s.updatePose(dt, 0, false);
        return;
      }

      const target = this._chooseTarget(s, player);
      if (!target) {
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 1.0, Math.min(1, dt * 10));
        s.setGlintIntensity(0);
        s.updatePose(dt, 0, false);
        return;
      }

      if (!b.sapPeekToggle) {
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 1.0, Math.min(1, dt * 10));
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.0, Math.min(1, dt * 8));
        s.setGlintIntensity(0);
        b.stateTimer -= dt;
        if (b.stateTimer <= 0) {
          b.sapPeekToggle = true;
          b.aimTimer = 0;
          b.aimDuration = Math.max(0.55, this.difficulty.enemyAimTimeMin * 0.78);
        }
      } else {
        s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.0, Math.min(1, dt * 10));
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 1.0, Math.min(1, dt * 9));
        const dx = target.head.x - s.position.x;
        const dz = target.head.z - s.position.z;
        s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 12));
        b.aimTimer += dt;
        const rem = b.aimDuration - b.aimTimer;
        s.setGlintIntensity(rem > 0 && rem < 0.4 ? 1 - rem / 0.4 : 0);
        if (b.aimTimer >= b.aimDuration) {
          this._fireAIShot(s, b, target, player);
          s.setGlintIntensity(0);
          b.sapPeekToggle = false;
          b.stateTimer = 0.85 + Math.random() * 0.9;
        }
      }
      s.updatePose(dt, 0, false);
      return;
    }

    // SAP_RETREAT: walk back underground through Enemy Sap into main Enemy Trench!
    const exitZ = -14.85;
    s.position.x = TUNNEL.X;
    s.facingYaw = lerpAngle(s.facingYaw, 0, Math.min(1, dt * 10));
    s.customFloorY = TRENCH.FLOOR_Y;
    s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.5, Math.min(1, dt * 10));
    s.setGlintIntensity(0);
    const dz = exitZ - s.position.z;
    if (Math.abs(dz) < 0.12) {
      s.position.z = exitZ;
      s.customFloorY = null;
      if (this.enemySapOccupantId === s.id) this.enemySapOccupantId = null;
      b.state = 'RELOCATE';
      b.targetSlotIndex = this._pickNewSlot(s, player);
      b.moveStage = 1;
    } else {
      s.position.z += Math.sign(dz) * Math.min(Math.abs(dz), moveSpeed * dt);
    }
    s.updatePose(dt, moveSpeed, true);
  }

  // Full 5-stage Over-The-Top state machine for Cpl. Davies
  _updateOverTheTop(dt, s, b, player) {
    s.crouchAmount = THREE.MathUtils.lerp(s.crouchAmount, 0.0, Math.min(1, dt * 12));
    s.isCharging = true;
    s.setGlintIntensity(0);

    // Find nearest live enemy soldier
    let nearestEnemy = null;
    let nearestDist = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = s.position.distanceTo(e.position);
      if (d < nearestDist) {
        nearestDist = d;
        nearestEnemy = e;
      }
    }

    if (b.state === 'OVER_TOP_PREP') {
      // Sprint onto the nearest firing embrasure on the Allied firing step before vaulting!
      const slotX = TRENCH.SLOTS_X[b.slotIndex];
      const targetZ = 13.48;
      const dx = slotX - s.position.x;
      const dz = targetZ - s.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = 4.4;

      if (dist < 0.22) {
        s.position.x = slotX;
        s.position.z = targetZ;
        b.state = 'OVER_TOP_VAULT';
        b.vaultProgress = 0;
        b.vaultStart.set(slotX, TRENCH.STEP_Y, targetZ);
        b.vaultEnd.set(slotX, getNoMansLandHeight(slotX, 11.45), 11.45);
        this.effects.spawnImpact(new THREE.Vector3(slotX, TRENCH.SILL_Y + 0.05, 12.6), new THREE.Vector3(0, 1, 0), 'sandbag');
        this.sound.playImpactThud('sandbag');
      } else {
        s.position.x += (dx / dist) * Math.min(dist, speed * dt);
        s.position.z += (dz / dist) * Math.min(dist, speed * dt);
        s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 12));
      }
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.4, Math.min(1, dt * 8));
      s.updatePose(dt, speed, true);
      return;
    }

    if (b.state === 'OVER_TOP_VAULT') {
      // Smooth athletic parabolic leap UP AND OVER the Allied sandbag parapet!
      b.vaultProgress = Math.min(1, b.vaultProgress + dt / 0.82);
      const t = b.vaultProgress;
      s.position.x = THREE.MathUtils.lerp(b.vaultStart.x, b.vaultEnd.x, t);
      s.position.z = THREE.MathUtils.lerp(b.vaultStart.z, b.vaultEnd.z, t);
      const baseLineY = THREE.MathUtils.lerp(b.vaultStart.y, b.vaultEnd.y, t);
      const arcBoost = Math.sin(t * Math.PI) * 1.68; // cleanly clears sandbags & loophole top!
      s.vaultHeightOverride = baseLineY + arcBoost;
      s.facingYaw = lerpAngle(s.facingYaw, 0, Math.min(1, dt * 12));
      s.aimAmount = 0.3;

      if (t >= 1) {
        s.vaultHeightOverride = null;
        s.position.y = b.vaultEnd.y;
        this.effects.spawnImpact(s.position.clone(), new THREE.Vector3(0, 1, 0), 'dirt');
        this.sound.playImpactThud('dirt');
        b.state = 'OVER_TOP_CHARGE';
      }
      s.updatePose(dt, 4.5, true);
      return;
    }

    if (b.state === 'OVER_TOP_CHARGE') {
      // Charge heroically across No Man's Land weaving through shell craters toward the enemy parapet!
      const goalSlotIdx = nearestEnemy ? this._nearestSlot(nearestEnemy.position.x) : this._nearestSlot(b.breachSlotX);
      const targetX = TRENCH.SLOTS_X[goalSlotIdx];
      const targetZ = -11.4;

      b.chargeWeavePhase += dt * 3.1;
      const weaveOffset = Math.sin(b.chargeWeavePhase) * 0.95 * Math.min(1, Math.abs(s.position.z - targetZ) / 7);
      let desiredX = THREE.MathUtils.clamp(targetX + weaveOffset, -7.8, 7.8);

      // Check armed No Man's Land mines: steer gently around spotted mines, or trip if stepping right on one!
      if (this.callbacks.getLandmines) {
        const mines = this.callbacks.getLandmines();
        for (const m of mines) {
          if (!m.armed) continue;
          const mdx = s.position.x - m.pos.x;
          const mdz = s.position.z - m.pos.z;
          const mDist = Math.hypot(mdx, mdz);

          // Step directly onto an armed pressure mine -> CLICK... BOOM!
          if (mDist < MINES.TRIGGER_RADIUS && m.triggeredTimer < 0) {
            if (this.callbacks.onMineTripped) {
              this.callbacks.onMineTripped(m, s);
            }
          } else if (mDist < 3.4 && m.pos.z < s.position.z) {
            // Partial smart dodge around mines ahead (but dense mine lines still pose real danger until shot clear!)
            const dodgeDir = mdx >= 0 ? 1 : -1;
            desiredX = THREE.MathUtils.clamp(desiredX + dodgeDir * 1.15, -7.8, 7.8);
            if (b.calloutCooldown <= 0) {
              b.calloutCooldown = 8;
              this._emitCallout('Mine line in No Man\'s Land — shoot them clear!');
            }
          }
        }
      }

      const dx = desiredX - s.position.x;
      const dz = targetZ - s.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = 4.15;

      if (s.position.z <= -11.35) {
        b.state = 'OVER_TOP_BREACH';
        b.vaultProgress = 0;
        const bx = THREE.MathUtils.clamp(targetX, -7.2, 7.2);
        b.vaultStart.set(s.position.x, getNoMansLandHeight(s.position.x, s.position.z), s.position.z);
        b.vaultEnd.set(bx, TRENCH.FLOOR_Y, -14.65);
        this._emitCallout(ALLY_LINES.breach);
      } else {
        s.position.x += (dx / dist) * Math.min(dist, speed * dt);
        s.position.z += (dz / dist) * Math.min(dist, speed * dt);
        s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 10));
      }

      // Snap-fire on the run toward enemies to suppress them during the dash!
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.72, Math.min(1, dt * 8));
      b.chargeFireTimer -= dt;
      if (b.chargeFireTimer <= 0 && nearestEnemy) {
        b.chargeFireTimer = 1.45 + Math.random() * 0.55;
        const target = {
          type: 'soldier',
          ref: nearestEnemy,
          head: nearestEnemy.getHeadWorldPos(),
          chest: nearestEnemy.getChestWorldPos(),
          exposed: this.brains.get(nearestEnemy.id).state === 'PEEK_AIM',
        };
        this._fireAIShot(s, b, target, player);
      }

      s.updatePose(dt, speed, true);
      return;
    }

    if (b.state === 'OVER_TOP_BREACH') {
      // Dramatic leap OVER the enemy sandbag wall straight down into the German trench!
      b.vaultProgress = Math.min(1, b.vaultProgress + dt / 0.78);
      const t = b.vaultProgress;
      s.position.x = THREE.MathUtils.lerp(b.vaultStart.x, b.vaultEnd.x, t);
      s.position.z = THREE.MathUtils.lerp(b.vaultStart.z, b.vaultEnd.z, t);
      const baseLineY = THREE.MathUtils.lerp(b.vaultStart.y, b.vaultEnd.y, t);
      const arcBoost = Math.sin(t * Math.PI) * 1.95; // cleanly clears enemy parapet wall!
      s.vaultHeightOverride = baseLineY + arcBoost;
      s.facingYaw = lerpAngle(s.facingYaw, 0, Math.min(1, dt * 12));
      s.aimAmount = 0.65;

      if (t >= 1) {
        s.vaultHeightOverride = null;
        s.position.y = TRENCH.FLOOR_Y;
        this.effects.spawnImpact(s.position.clone(), new THREE.Vector3(0, 1, 0), 'dirt');
        this.sound.playImpactThud('wood');
        b.state = 'TRENCH_RAID';
        b.raidAttackTimer = 0.28;
      }
      s.updatePose(dt, 4.6, true);
      return;
    }

    if (b.state === 'TRENCH_RAID') {
      // Close-quarters trench raid INSIDE the Central Powers trench!
      if (!nearestEnemy) {
        s.isCharging = false;
        s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.3, Math.min(1, dt * 6));
        s.updatePose(dt, 0, false);
        return;
      }

      const targetX = THREE.MathUtils.clamp(nearestEnemy.position.x, -7.8, 7.8);
      const targetZ = THREE.MathUtils.clamp(nearestEnemy.position.z, -15.4, -13.5);
      const dx = targetX - s.position.x;
      const dz = targetZ - s.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = 4.35;

      s.facingYaw = lerpAngle(s.facingYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 14));
      s.aimAmount = THREE.MathUtils.lerp(s.aimAmount, 0.95, Math.min(1, dt * 10));

      let moving = false;
      if (dist > 1.45) {
        s.position.x = THREE.MathUtils.clamp(s.position.x + (dx / dist) * speed * dt, -8.0, 8.0);
        s.position.z = THREE.MathUtils.clamp(s.position.z + (dz / dist) * speed * dt, -15.65, -13.42);
        moving = true;
      }

      b.raidAttackTimer -= dt;
      if (b.raidAttackTimer <= 0) {
        if (dist <= 2.35) {
          // Decisive WW1 close-quarters BAYONET LUNGE!
          b.raidAttackTimer = 0.95;
          s.triggerBayonetLunge();
          this.sound.playBodyHit();
          const hitPos = nearestEnemy.getChestWorldPos();
          this.effects.spawnImpact(hitPos, new THREE.Vector3(0, 1, 0), 'blood');
          const res = nearestEnemy.takeDamage(120, 'body', this.effects);
          if (res.killed && this.callbacks.onAIKill) {
            this.callbacks.onAIKill(s, nearestEnemy, false, 'BAYONET');
            this._emitCallout(ALLY_LINES.kill);
          }
        } else {
          // Point-blank trench rifle fire while closing the gap!
          b.raidAttackTimer = 0.88;
          const target = {
            type: 'soldier',
            ref: nearestEnemy,
            head: nearestEnemy.getHeadWorldPos(),
            chest: nearestEnemy.getChestWorldPos(),
            exposed: true,
          };
          this._fireAIShot(s, b, target, player);
        }
      }

      s.updatePose(dt, moving ? speed : 0, moving);
    }
  }
}
