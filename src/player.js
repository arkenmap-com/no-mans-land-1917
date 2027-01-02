import * as THREE from 'three';
import { PLAYER, TRENCH, TUNNEL } from './constants.js';

export class PlayerController {
  constructor(camera) {
    this.camera = camera;
    this.camera.rotation.order = 'YXZ';

    this.position = new THREE.Vector3(2.8, TRENCH.FLOOR_Y, 14.95);
    this.yaw = 0;   // 0 faces -Z (straight across No Man's Land at enemy trench!)
    this.pitch = 0.02;

    this.hp = PLAYER.MAX_HP;
    this.alive = true;
    this.freeRoam = false;
    this.crouchToggle = false;
    this.proneToggle = false;
    this.crouchAmount = 0; // 0 = standing, 1 = crouched
    this.proneAmount = 0;  // 0 = upright, 1 = belly-flat prone
    this.currentFloorY = TRENCH.FLOOR_Y;
    this.feetY = TRENCH.FLOOR_Y;
    this.jumpOffset = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.onFiringStep = false;
    this.inCover = true;
    this.inTunnel = false;
    this.underSapRoof = false;
    this.inNoMansLand = false;
    this.inEnemyTrench = false;
    this.inCraterCover = false;
    this.mountedMg = null;
    this.mountedEyePos = new THREE.Vector3();

    this.suppression = 0;
    this.damageFlash = 0;
    this.screenShake = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.sensitivity = 0.0021;

    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      crouchHold: false,
    };

    // Spectator state when player is killed while Cpl. Davies still fights
    this.spectateYaw = 0;
  }

  resetForRound(spawnX = 2.8) {
    this.position.set(spawnX, TRENCH.FLOOR_Y, 14.95);
    this.currentFloorY = TRENCH.FLOOR_Y;
    this.feetY = TRENCH.FLOOR_Y;
    this.yaw = 0;
    this.pitch = 0.03;
    this.hp = PLAYER.MAX_HP;
    this.alive = true;
    this.freeRoam = false;
    this.crouchToggle = false;
    this.proneToggle = false;
    this.crouchAmount = 0;
    this.proneAmount = 0;
    this.jumpOffset = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.suppression = 0;
    this.damageFlash = 0;
    this.screenShake = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.onFiringStep = false;
    this.inCover = true;
    this.inTunnel = false;
    this.underSapRoof = false;
    this.inNoMansLand = false;
    this.inEnemyTrench = false;
    this.inCraterCover = false;
    if (this.mountedMg && this.mountedMg.handsGroup) {
      this.mountedMg.handsGroup.visible = false;
    }
    this.mountedMg = null;
    this.camera.fov = PLAYER.HIP_FOV;
    this.camera.updateProjectionMatrix();
    this._syncCamera(0, 0);
  }

  mountMg(nest) {
    if (!nest || !this.alive) return;
    if (this.mountedMg && this.mountedMg !== nest && this.mountedMg.handsGroup) {
      this.mountedMg.handsGroup.visible = false;
    }
    this.mountedMg = nest;
    this.position.copy(nest.standPos);
    this.feetY = nest.standPos.y;
    this.currentFloorY = nest.standPos.y;
    this.jumpOffset = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.crouchToggle = false;
    this.proneToggle = false;
    this.crouchAmount = 0;
    this.proneAmount = 0;
    this.inTunnel = false;
    this.underSapRoof = false;
    this.inNoMansLand = false;
    this.inEnemyTrench = false;
    this.inCraterCover = false;
    this.onFiringStep = true;
    this.inCover = false;
    const baseYaw = nest.baseYaw || 0;
    const yawLim = nest.yawLimit ?? 1.38;
    const minP = nest.minPitch ?? -0.56;
    const maxP = nest.maxPitch ?? 0.44;
    const curYaw = nest.turretGroup.rotation.y !== 0 ? nest.turretGroup.rotation.y : baseYaw;
    const curPitch = nest.turretGroup.rotation.x !== 0 ? nest.turretGroup.rotation.x : (nest.defaultPitch ?? -0.04);
    this.yaw = THREE.MathUtils.clamp(curYaw, baseYaw - yawLim, baseYaw + yawLim);
    this.pitch = THREE.MathUtils.clamp(curPitch, minP, maxP);
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    if (nest.handsGroup) nest.handsGroup.visible = true;
    this.camera.fov = PLAYER.HIP_FOV;
    this.camera.updateProjectionMatrix();
    this._syncMountedCamera();
  }

  dismountMg(intoCover = false) {
    if (!this.mountedMg) return null;
    const nest = this.mountedMg;
    if (nest.handsGroup) nest.handsGroup.visible = false;
    this.mountedMg = null;
    if (intoCover) {
      if (nest.coverPos) {
        this.position.copy(nest.coverPos);
        this.feetY = nest.coverPos.y;
        this.currentFloorY = nest.coverPos.y;
      } else {
        this.position.set(nest.x, TRENCH.FLOOR_Y, 14.42);
        this.feetY = TRENCH.FLOOR_Y;
        this.currentFloorY = TRENCH.FLOOR_Y;
      }
      this.crouchToggle = true;
      this.crouchAmount = 0.65;
    } else {
      this.position.copy(nest.dismountPos);
      this.feetY = nest.dismountPos.y;
      this.currentFloorY = nest.dismountPos.y;
    }
    this.velY = 0;
    this.isGrounded = true;
    this._syncCamera(0, 0);
    return nest;
  }

  resetForCampaign(spawnPos) {
    this.resetForRound(spawnPos.x);
    this.position.copy(spawnPos);
    this.currentFloorY = spawnPos.y;
    this.feetY = spawnPos.y;
    this.yaw = 0;
    this.pitch = -0.02;
    this.inCover = false;
    this.onFiringStep = false;
    this._syncCamera(0, 0);
  }

  resetForDday(spawnPos, startYaw = 0) {
    this.resetForRound(spawnPos.x);
    this.position.copy(spawnPos);
    this.currentFloorY = spawnPos.y;
    this.feetY = spawnPos.y;
    this.yaw = startYaw;
    this.pitch = startYaw === 0 ? 0.04 : -0.14;
    this.inCover = true;
    this.onFiringStep = false;
    this._syncCamera(0, 0);
  }

  enableFreeRoam() {
    if (!this.alive) return; // Never allow moving around after death!
    this.freeRoam = true;
    this.damageFlash = 0;
    this.suppression = 0;
    this.screenShake = 0;
    this.proneToggle = false;
    this.crouchToggle = false;
    this.proneAmount = 0;
    this.crouchAmount = 0;
    this.camera.rotation.z = 0;
    if (this.mountedMg) {
      this.dismountMg(false);
    }
    this._syncCamera(0, 0);
  }

  onMouseMove(dx, dy, adsAmount) {
    if (!this.alive) return;
    // Lower sensitivity while aiming down iron sights for precision marksmanship
    const adsMult = this.mountedMg ? 0.88 : THREE.MathUtils.lerp(1.0, 0.48, adsAmount);
    const scale = this.sensitivity * adsMult;
    this.yaw -= dx * scale;
    this.pitch -= dy * scale;
    if (this.mountedMg) {
      const baseYaw = this.mountedMg.baseYaw || 0;
      const yawLim = this.mountedMg.yawLimit ?? 1.38;
      const minP = this.mountedMg.minPitch ?? -0.56;
      const maxP = this.mountedMg.maxPitch ?? 0.44;
      this.yaw = THREE.MathUtils.clamp(this.yaw, baseYaw - yawLim, baseYaw + yawLim);
      this.pitch = THREE.MathUtils.clamp(this.pitch, minP, maxP);
    } else {
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.22, 1.18);
    }
  }

  addRecoil(pitchAmt, yawAmt, shakeAmt = 0.14) {
    const minPitch = this.mountedMg ? (this.mountedMg.minPitch ?? -0.56) : -1.22;
    const maxPitch = this.mountedMg ? (this.mountedMg.maxPitch ?? 0.44) : 1.18;
    this.pitch = THREE.MathUtils.clamp(this.pitch + pitchAmt * 0.72, minPitch, maxPitch);
    this.recoilPitchOffset += pitchAmt * 0.55;
    this.recoilYawOffset += (Math.random() - 0.5) * 2 * yawAmt;
    this.screenShake = Math.min(1, this.screenShake + shakeAmt);
  }

  addSuppression(amount) {
    this.suppression = Math.min(1, this.suppression + amount);
    this.screenShake = Math.min(1, this.screenShake + amount * 0.25);
  }

  addExplosionShake(intensity) {
    this.screenShake = Math.min(1.4, this.screenShake + intensity);
  }

  takeDamage(amount) {
    if (!this.alive) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlash = Math.min(1, this.damageFlash + 0.75);
    this.screenShake = Math.min(1.2, this.screenShake + 0.42);
    if (this.hp <= 0) {
      this.alive = false;
      if (this.mountedMg && this.mountedMg.handsGroup) {
        this.mountedMg.handsGroup.visible = false;
      }
      this.mountedMg = null;
      return true; // killed
    }
    return false;
  }

  toggleProne() {
    if (!this.alive) return;
    this.proneToggle = !this.proneToggle;
    if (this.proneToggle) {
      this.crouchToggle = false;
    }
  }

  toggleCrouch() {
    if (!this.alive) return;
    if (this.proneToggle) {
      this.proneToggle = false;
      this.crouchToggle = true;
    } else {
      this.crouchToggle = !this.crouchToggle;
    }
  }

  jump(sound = null) {
    if (!this.alive) return false;
    // Pressing Space while prone smoothly stands you back up!
    if (this.proneToggle) {
      this.proneToggle = false;
      return true;
    }
    if (!this.isGrounded) return false;
    if (this.crouchToggle) this.crouchToggle = false;

    // Extra athletic vault impulse on main firing step OR forward sap foxhole firing step!
    this.velY = this.underSapRoof ? 2.6 : this.onFiringStep ? 7.15 : 5.6;
    this.isGrounded = false;
    if (sound) sound.playImpactThud('wood');
    return true;
  }

  getEyeHeight() {
    const uprightH = THREE.MathUtils.lerp(PLAYER.STAND_EYE_HEIGHT, PLAYER.CROUCH_EYE_HEIGHT, this.crouchAmount);
    return THREE.MathUtils.lerp(uprightH, PLAYER.PRONE_EYE_HEIGHT, this.proneAmount);
  }

  getEyePosition() {
    if (this.mountedMg) {
      return this.mountedEyePos.clone();
    }
    return new THREE.Vector3(this.position.x, this.feetY + this.getEyeHeight(), this.position.z);
  }

  // World position of player's upper chest/head for enemy AI targeting
  getTargetPoints() {
    const eye = this.getEyePosition();
    const chestOffset = THREE.MathUtils.lerp(-0.34, -0.1, this.proneAmount);
    return {
      head: eye.clone().add(new THREE.Vector3(0, 0.04, 0)),
      chest: eye.clone().add(new THREE.Vector3(0, chestOffset, 0)),
    };
  }

  heal(amount) {
    if (!this.alive) return;
    this.hp = Math.min(PLAYER.MAX_HP, this.hp + amount);
    this.suppression = 0;
  }

  update(dt, weaponSystem, allySoldier, elapsed, world, campaign = null, dday = null) {
    // Decay visual effects
    this.suppression = Math.max(0, this.suppression - dt * 0.52);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.45);
    this.screenShake = Math.max(0, this.screenShake - dt * 2.8);
    this.recoilPitchOffset = THREE.MathUtils.lerp(this.recoilPitchOffset, 0, Math.min(1, dt * 11));
    this.recoilYawOffset = THREE.MathUtils.lerp(this.recoilYawOffset, 0, Math.min(1, dt * 11));

    // If player is dead, NEVER allow movement — stay fallen (or spectate surviving ally in 2v2)!
    if (!this.alive) {
      if (allySoldier && allySoldier.alive) {
        const ax = allySoldier.position.x;
        const ay = allySoldier.position.y;
        const az = allySoldier.position.z;
        const inNoMansOrEnemy = az < 12.2;
        const targetPos = inNoMansOrEnemy
          ? new THREE.Vector3(
              THREE.MathUtils.clamp(ax + 1.6, -9.5, 9.5),
              Math.max(ay + 2.35, 1.45),
              az + 4.4
            )
          : new THREE.Vector3(
              THREE.MathUtils.clamp(ax + 1.3, -7.6, 7.6),
              0.35,
              15.55
            );
        this.camera.position.lerp(targetPos, Math.min(1, dt * 3.8));
        const lookAt = inNoMansOrEnemy
          ? new THREE.Vector3(ax, ay + 0.9, az - 2.4)
          : new THREE.Vector3(ax * 0.45, 0.45, -13.0);
        this.camera.lookAt(lookAt);
      } else {
        // Low dramatic fallen camera inside trench
        this.camera.position.lerp(
          new THREE.Vector3(this.position.x, this.currentFloorY + 0.28, this.position.z),
          Math.min(1, dt * 4)
        );
        this.camera.rotation.z = THREE.MathUtils.lerp(this.camera.rotation.z, 0.42, Math.min(1, dt * 3));
      }
      return 0;
    }

    // If mounted on a raised parapet Heavy MG nest, lock gunner behind the tripod & rotate turret!
    if (this.mountedMg) {
      this.position.copy(this.mountedMg.standPos);
      this.feetY = this.mountedMg.standPos.y;
      this.currentFloorY = this.mountedMg.standPos.y;
      this.isGrounded = true;
      this.onFiringStep = true;
      this.inCover = false;
      this.inTunnel = false;
      this.underSapRoof = false;
      this.inNoMansLand = false;
      this.inEnemyTrench = false;
      this.inCraterCover = false;
      this.crouchAmount = 0;
      this.proneAmount = 0;
      if (this.mountedMg.handsGroup) this.mountedMg.handsGroup.visible = true;

      if (Math.abs(this.camera.fov - PLAYER.HIP_FOV) > 0.05) {
        this.camera.fov = PLAYER.HIP_FOV;
        this.camera.updateProjectionMatrix();
      }
      this._syncMountedCamera();
      return 0;
    }

    // Crouch & Prone smooth interpolation
    const wantsProne = this.proneToggle && this.isGrounded;
    const wantsCrouch = !wantsProne && (this.crouchToggle || this.keys.crouchHold);
    this.proneAmount = THREE.MathUtils.lerp(this.proneAmount, wantsProne ? 1 : 0, Math.min(1, dt * 10));
    this.crouchAmount = THREE.MathUtils.lerp(this.crouchAmount, wantsCrouch ? 1 : 0, Math.min(1, dt * 11));

    // Directional input projected onto horizontal XZ plane
    let moveForward = (this.keys.forward ? 1 : 0) - (this.keys.backward ? 1 : 0);
    let moveRight = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);

    let speedFactor = 0;
    if (moveForward !== 0 || moveRight !== 0) {
      const len = Math.hypot(moveForward, moveRight);
      moveForward /= len;
      moveRight /= len;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      const dx = -sinY * moveForward + cosY * moveRight;
      const dz = -cosY * moveForward - sinY * moveRight;

      const uprightSpeed = THREE.MathUtils.lerp(PLAYER.WALK_SPEED, PLAYER.CROUCH_SPEED, this.crouchAmount);
      let baseSpeed = THREE.MathUtils.lerp(uprightSpeed, PLAYER.PRONE_SPEED, this.proneAmount);

      // In Campaign mode, slow down steadily while carefully defusing a mine with [HOLD E]!
      if (campaign && campaign.isHoldingDefuse) {
        baseSpeed *= 0.25;
      }

      // Standing inside barbed wire slows you slightly (jump over with Space or crawl prone under with Z/X!)
      const nearWire =
        !campaign &&
        !dday &&
        this.inNoMansLand &&
        this.isGrounded &&
        this.proneAmount < 0.5 &&
        Math.abs(Math.abs(this.position.z) - 8.6) < 0.72;
      if (nearWire) baseSpeed *= 0.52;

      const adsMult = THREE.MathUtils.lerp(1.0, PLAYER.ADS_SPEED_MULT, weaponSystem.state.adsAmount);
      const speed = baseSpeed * adsMult;

      this.position.x += dx * speed * dt;
      this.position.z += dz * speed * dt;
      speedFactor = speed / PLAYER.WALK_SPEED;
    }

    // Softly keep player from overlapping directly into companions / D-Day squadmates
    if (dday && dday.allies) {
      for (const s of dday.allies) {
        if (!s.alive) continue;
        const dx = this.position.x - s.position.x;
        const dz = this.position.z - s.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.8 && dist > 0.001) {
          const push = (0.8 - dist) * 0.6;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        }
      }
    } else if (campaign && campaign.companions) {
      for (const comp of campaign.companions) {
        const s = comp.soldier;
        const dx = this.position.x - s.position.x;
        const dz = this.position.z - s.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.84 && dist > 0.001) {
          const push = (0.84 - dist) * 0.6;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        }
      }
    } else if (allySoldier && allySoldier.alive && Math.abs(this.feetY - allySoldier.position.y) < 1.0) {
      const dx = this.position.x - allySoldier.position.x;
      const dz = this.position.z - allySoldier.position.z;
      const dist = Math.hypot(dx, dz);
      const minSep = 0.82;
      if (dist < minSep && dist > 0.001) {
        const push = (minSep - dist) * 0.65;
        this.position.x += (dx / dist) * push;
        this.position.z += (dz / dist) * push;
      }
    }

    // Clamp player across D-Day Beach OR Campaign Open Valley OR Trench Warfare sectors!
    if (dday) {
      dday.clampPlayerPosition(this.position, PLAYER.RADIUS);
    } else if (campaign) {
      campaign.clampPlayerPosition(this.position, PLAYER.RADIUS);
    } else if (world && world.clampAlliedPosition) {
      world.clampAlliedPosition(this.position, PLAYER.RADIUS, this);
    } else {
      this.position.x = THREE.MathUtils.clamp(this.position.x, TRENCH.PLAYER_MIN_X, TRENCH.PLAYER_MAX_X);
      this.position.z = THREE.MathUtils.clamp(
        this.position.z,
        TRENCH.ALLIED_PARAPET_Z + PLAYER.RADIUS,
        TRENCH.ALLIED_REAR_Z - PLAYER.RADIUS
      );
    }

    // True world floor height & real vertical jump / fall physics!
    const groundY = dday
      ? dday.getPlayerFloorY(this.position.x, this.position.z)
      : campaign
        ? campaign.getPlayerFloorY(this.position.x, this.position.z)
        : world && world.getPlayerFloorY
          ? world.getPlayerFloorY(this.position.x, this.position.z, this.inTunnel)
          : TRENCH.FLOOR_Y;

    if (this.isGrounded) {
      if (groundY < this.feetY - 0.36) {
        // Stepped off a parapet or ledge -> fall smoothly under gravity!
        this.isGrounded = false;
        this.velY = 0;
      } else {
        this.feetY = THREE.MathUtils.lerp(this.feetY, groundY, Math.min(1, dt * 15));
      }
    }

    if (!this.isGrounded) {
      this.velY -= 17.5 * dt;
      this.feetY += this.velY * dt;

      // Clamp headroom ONLY while under the covered sap tunnel roof (not in the open-sky mid-field foxhole!)
      if (this.underSapRoof) {
        const maxFeetY = TUNNEL.CEILING_Y - 0.14 - this.getEyeHeight();
        if (this.feetY > maxFeetY) {
          this.feetY = maxFeetY;
          if (this.velY > 0) this.velY = 0;
        }
      }

      if (this.feetY <= groundY && this.velY <= 0) {
        this.feetY = groundY;
        this.velY = 0;
        this.isGrounded = true;
      }
    }

    this.currentFloorY = groundY;
    this.jumpOffset = Math.max(0, this.feetY - groundY);
    this.position.y = this.feetY;

    // Zone & cover detection
    if (campaign || dday) {
      this.underSapRoof = false;
      this.inTunnel = false;
      this.inNoMansLand = Boolean(dday);
      this.inEnemyTrench = false;
      this.onFiringStep = false;
      this.inCraterCover = false;
      this.inCover = this.crouchAmount > 0.5 || this.proneAmount > 0.5;
    } else {
    this.underSapRoof = Boolean(world && world.isUnderSapRoof && world.isUnderSapRoof(this.position, this.inTunnel));
    const inSapFoxhole = this.inTunnel && !this.underSapRoof;
    this.inNoMansLand =
      !this.inTunnel &&
      this.position.z < TRENCH.ALLIED_PARAPET_Z - 0.15 &&
      this.position.z > TRENCH.ENEMY_PARAPET_Z + 0.15;
    this.inEnemyTrench = !this.inTunnel && this.position.z <= TRENCH.ENEMY_PARAPET_Z + 0.15;
    this.onFiringStep =
      (inSapFoxhole &&
        ((this.position.z > 0 && this.position.z < TUNNEL.END_Z + 0.9) ||
          (this.position.z < 0 && this.position.z > -TUNNEL.END_Z - 0.9))) ||
      (!this.inTunnel &&
        !this.inNoMansLand &&
        Math.abs(this.position.x - TUNNEL.X) >= TUNNEL.HALF_W &&
        ((this.position.z > 0 && this.position.z < TRENCH.ALLIED_STEP_BACK_Z) ||
          (this.position.z < 0 && this.position.z > TRENCH.ENEMY_STEP_BACK_Z)));

    const eyeY = this.getEyePosition().y;
    this.inCraterCover = this.inNoMansLand && this.proneAmount > 0.55 && eyeY < 0.08;

    if (this.underSapRoof) {
      this.inCover = true;
    } else if (inSapFoxhole) {
      this.inCover = eyeY < TRENCH.SILL_Y - 0.04;
    } else if (this.inCraterCover) {
      this.inCover = true;
    } else if (this.inNoMansLand || this.inEnemyTrench) {
      this.inCover = false;
    } else {
      let nearSlot = false;
      for (const sx of TRENCH.EXPANDED_SLOTS_X) {
        if (Math.abs(this.position.x - sx) < TRENCH.SLOT_WIDTH * 0.56) {
          nearSlot = true;
          break;
        }
      }
      let behindDestroyedMerlon = false;
      if (world && world.destructibles && !nearSlot) {
        for (const def of world.destructibles) {
          if (def.destroyed && def.side === 'allies' && def.surface === 'sandbag') {
            if (Math.abs(this.position.x - def.center.x) < 1.0) {
              behindDestroyedMerlon = true;
              break;
            }
          }
        }
      }
      this.inCover = eyeY < TRENCH.SILL_Y - 0.04 || (!nearSlot && !behindDestroyedMerlon);
    }
    }

    // Smooth ADS FOV zoom
    const spec = weaponSystem.getSpec();
    const targetFov = THREE.MathUtils.lerp(PLAYER.HIP_FOV, spec.adsFov, weaponSystem.state.adsAmount);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this._syncCamera(elapsed, speedFactor);
    return speedFactor;
  }

  _syncMountedCamera() {
    const nest = this.mountedMg;
    if (!nest) return;

    const baseYaw = nest.baseYaw || 0;
    const yawLim = (nest.yawLimit ?? 1.38) + 0.04;
    const minP = (nest.minPitch ?? -0.56) - 0.04;
    const maxP = (nest.maxPitch ?? 0.44) + 0.04;

    const yawNow = THREE.MathUtils.clamp(this.yaw + this.recoilYawOffset, baseYaw - yawLim, baseYaw + yawLim);
    const pitchNow = THREE.MathUtils.clamp(this.pitch + this.recoilPitchOffset, minP, maxP);

    nest.turretGroup.rotation.set(pitchNow, yawNow, 0, 'YXZ');
    nest.turretGroup.updateMatrixWorld(true);

    // Position camera eye right behind & cleanly above the raised mounted MG breech!
    const eyeOffset = nest.eyeOffset || new THREE.Vector3(0, 0.195, 0.58);
    const localEye = eyeOffset.clone();
    localEye.applyQuaternion(nest.turretGroup.quaternion).add(nest.pivotPos);
    this.mountedEyePos.copy(localEye);

    const shakeAmp = this.screenShake * 0.024;
    const sx = (Math.random() - 0.5) * shakeAmp;
    const sy = (Math.random() - 0.5) * shakeAmp;

    this.camera.position.set(localEye.x + sx, localEye.y + sy, localEye.z);
    this.camera.rotation.y = yawNow;
    this.camera.rotation.x = pitchNow;
    this.camera.rotation.z = (Math.random() - 0.5) * this.screenShake * 0.018;
  }

  _syncCamera(elapsed, speedFactor) {
    const eye = this.getEyePosition();

    // Subtle walk head-bob and explosion/suppression camera shake
    const headBob = Math.sin(elapsed * 9.5) * 0.022 * speedFactor * (1 - this.crouchAmount * 0.4);
    const shakeAmp = this.screenShake * 0.032;
    const sx = (Math.random() - 0.5) * shakeAmp;
    const sy = (Math.random() - 0.5) * shakeAmp;

    this.camera.position.set(eye.x + sx, eye.y + headBob + sy, eye.z);
    this.camera.rotation.y = this.yaw + this.recoilYawOffset;
    this.camera.rotation.x = THREE.MathUtils.clamp(this.pitch + this.recoilPitchOffset, -1.3, 1.3);
    this.camera.rotation.z = (Math.random() - 0.5) * this.screenShake * 0.025;
  }
}
