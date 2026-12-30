import * as THREE from 'three';
import { GRENADE, TRENCH, TUNNEL } from './constants.js';
import { getNoMansLandHeight } from './world.js';

export class EffectsManager {
  constructor(scene, sound) {
    this.scene = scene;
    this.sound = sound;
    this.tracers = [];
    this.particles = [];
    this.flashes = [];
    this.casings = [];
    this.helmets = [];
    this.grenades = [];
    this.smokePuffs = [];
    this.customFloorFn = null;

    // Reusable geometries & materials
    this.particleGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    this.casingGeo = new THREE.CylinderGeometry(0.007, 0.008, 0.042, 6);
    this.casingMat = new THREE.MeshStandardMaterial({
      color: 0xd4a94d,
      metalness: 0.85,
      roughness: 0.25,
    });
    this.flashGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.smokeGeo = new THREE.DodecahedronGeometry(0.28, 0);

    // Pre-allocate ONE reusable muzzle/explosion flash PointLight so shots NEVER trigger WebGL shader recompiles!
    this.flashLight = new THREE.PointLight(0xffa43a, 0, 15, 1.45);
    this.flashLight.position.set(0, -100, 0);
    this.scene.add(this.flashLight);
    this.flashLightTimer = 0;

    // Shared impact debris materials (avoids allocating ~10 PBR materials per bullet impact!)
    this.impactMats = {
      sandbag: new THREE.MeshStandardMaterial({ color: 0x7c6c52, roughness: 0.9 }),
      dirt: new THREE.MeshStandardMaterial({ color: 0x4b3c2c, roughness: 0.92 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x6e5237, roughness: 0.88 }),
      metal: new THREE.MeshStandardMaterial({
        color: 0xffcf73,
        roughness: 0.2,
        emissive: 0xff9922,
        emissiveIntensity: 1.5,
      }),
      blood: new THREE.MeshStandardMaterial({ color: 0x7a1616, roughness: 0.85 }),
    };

    // Mills bomb & German Stielhandgranate geometries
    this.millsMat = new THREE.MeshStandardMaterial({
      color: 0x3b4032,
      roughness: 0.65,
      metalness: 0.45,
    });
    this.stickWoodMat = new THREE.MeshStandardMaterial({
      color: 0x6b4c30,
      roughness: 0.85,
    });
    this.stickHeadMat = new THREE.MeshStandardMaterial({
      color: 0x4b5349,
      roughness: 0.55,
      metalness: 0.55,
    });
  }

  // Visible streaking tracer round across No Man's Land
  spawnTracer(start, end, isEnemy = false) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const totalLen = dir.length();
    if (totalLen < 0.1) return;
    dir.normalize();

    const segLen = Math.min(4.8, totalLen * 0.45);
    const geo = new THREE.CylinderGeometry(0.012, 0.022, segLen, 5);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: isEnemy ? 0xffb35c : 0xfff0b0,
      transparent: true,
      opacity: 0.92,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir, segLen * 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);

    this.tracers.push({
      mesh,
      dir,
      speed: 95,
      traveled: segLen * 0.5,
      maxDist: totalLen,
      life: 0.35,
    });
  }

  // Muzzle flash burst + zero-recompile reusable orange flash light
  spawnMuzzleFlash(pos, scale = 1.0) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.95,
    });
    const mesh = new THREE.Mesh(this.flashGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    this.scene.add(mesh);

    const targetIntensity = 5.5 * scale;
    if (targetIntensity >= this.flashLight.intensity * 0.75) {
      this.flashLight.position.copy(pos);
      this.flashLight.intensity = targetIntensity;
      this.flashLightTimer = Math.max(this.flashLightTimer, scale > 2 ? 0.14 : 0.065);
    }

    this.flashes.push({ mesh, life: 0.065, maxLife: 0.065 });
  }

  // Impact dirt/sandbag/wood/spark/blood debris burst
  spawnImpact(pos, normal, surface = 'sandbag') {
    let count = 7;
    let speed = 3.8;
    if (surface === 'dirt') {
      count = 8;
    } else if (surface === 'wood') {
      count = 6;
    } else if (surface === 'metal') {
      count = 8;
      speed = 5.4;
    } else if (surface === 'blood') {
      count = 6;
      speed = 2.6;
    }

    const baseDir = normal ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const sharedMat = this.impactMats[surface] || this.impactMats.sandbag;

    for (let i = 0; i < count; i++) {
      const p = new THREE.Mesh(this.particleGeo, sharedMat);
      p.position.copy(pos);
      const s = surface === 'blood' ? 0.35 + Math.random() * 0.35 : 0.45 + Math.random() * 0.85;
      p.scale.setScalar(s);

      const vel = baseDir
        .clone()
        .multiplyScalar(speed * (0.4 + Math.random() * 0.7))
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * speed * 0.9,
            (Math.random() * 0.7 + 0.2) * speed * 0.6,
            (Math.random() - 0.5) * speed * 0.9
          )
        );
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        sharedMat: true,
        vel,
        rotVel: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
        life: 0.45 + Math.random() * 0.45,
        gravity: 13.5,
      });
    }

    // Small dust puff on sandbag/dirt
    if (surface === 'sandbag' || surface === 'dirt') {
      this.spawnSmokePuff(pos, 0.55, 0x8a7d68, 0.55);
    }
  }

  // Big chunky flying planks / sandbag chunks / steel shards / earth clods when a defense breaks or trench wall collapses
  spawnDestructionBurst(pos, surface = 'sandbag') {
    const count = 18;
    const colorMap = {
      sandbag: [0x8b7b5c, 0x6f6045, 0x4b3c2c],
      wood: [0x65482e, 0x4b3520, 0x7a593a],
      metal: [0x42474d, 0x5c4738, 0xffb347],
      dirt: [0x5b4632, 0x3e3022, 0x705841],
    };
    const palette = colorMap[surface] || colorMap.sandbag;

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        roughness: surface === 'metal' ? 0.35 : 0.92,
        metalness: surface === 'metal' ? 0.72 : 0.04,
      });
      const p = new THREE.Mesh(this.particleGeo, mat);
      p.position.copy(pos).add(
        new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.5)
      );
      if (surface === 'wood') {
        p.scale.set(0.6 + Math.random() * 0.7, 0.45, 2.4 + Math.random() * 2.2);
      } else if (surface === 'sandbag') {
        p.scale.set(1.8 + Math.random() * 1.4, 1.0 + Math.random() * 0.7, 1.4 + Math.random() * 1.0);
      } else {
        p.scale.setScalar(1.2 + Math.random() * 1.5);
      }

      const angle = Math.random() * Math.PI * 2;
      const horiz = 1.2 + Math.random() * 4.4;
      const vel = new THREE.Vector3(
        Math.cos(angle) * horiz,
        2.5 + Math.random() * 4.8,
        Math.sin(angle) * horiz
      );
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        vel,
        rotVel: new THREE.Vector3(Math.random() * 11, Math.random() * 11, Math.random() * 11),
        life: 0.7 + Math.random() * 0.7,
        gravity: 14.0,
      });
    }

    for (let s = 0; s < 4; s++) {
      this.spawnSmokePuff(
        pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.1 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6)),
        1.25 + Math.random() * 0.7,
        surface === 'dirt' ? 0x6b5c49 : 0x877d6b,
        1.4
      );
    }
  }

  // Soft curling cigarette smoke wisps when enjoying a Lucky Strike ration
  spawnCigaretteSmoke(origin) {
    for (let i = 0; i < 6; i++) {
      setTimeout(() => {
        this.spawnSmokePuff(
          origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.14, -0.05, (Math.random() - 0.5) * 0.14)),
          0.32 + Math.random() * 0.16,
          0xd2d8dc,
          1.6
        );
      }, i * 160);
    }
  }

  spawnSmokePuff(pos, scale = 1.0, color = 0x5c574f, maxLife = 1.2) {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 1.0,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(scale * 0.6);
    this.scene.add(mesh);
    this.smokePuffs.push({
      mesh,
      vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.65 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8),
      growRate: 1.4 * scale,
      life: maxLife,
      maxLife,
    });
  }

  // Ejected spinning brass shell casing from SMLE bolt cycle
  spawnShellCasing(pos, rightDir, upDir) {
    const mesh = new THREE.Mesh(this.casingGeo, this.casingMat);
    mesh.position.copy(pos);
    this.scene.add(mesh);

    const vel = rightDir
      .clone()
      .multiplyScalar(1.3 + Math.random() * 0.5)
      .addScaledVector(upDir, 1.5 + Math.random() * 0.5);

    this.casings.push({
      mesh,
      vel,
      rotVel: new THREE.Vector3(14 + Math.random() * 10, 12 + Math.random() * 10, 8),
      life: 2.2,
    });
  }

  // Popped-off spinning steel helmet on a lethal headshot!
  spawnPoppedHelmet(helmetClone, worldPos) {
    helmetClone.position.copy(worldPos);
    this.scene.add(helmetClone);
    this.helmets.push({
      mesh: helmetClone,
      vel: new THREE.Vector3((Math.random() - 0.5) * 2.4, 3.6 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
      rotVel: new THREE.Vector3(8 + Math.random() * 6, 6 + Math.random() * 6, 9),
      life: 4.5,
    });
  }

  // Throw a physical Mills Bomb (Allied) or Stielhandgranate (Central Powers)
  spawnGrenade({ origin, velocity, ownerId, team, onExplode }) {
    const group = new THREE.Group();
    if (team === 'allies') {
      // Mills Bomb pineapple body
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), this.millsMat);
      body.scale.set(0.88, 1.18, 0.88);
      group.add(body);
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.03), this.stickHeadMat);
      lever.position.set(0.055, 0.02, 0);
      group.add(lever);
    } else {
      // German Stielhandgranate ("potato masher")
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.24, 7), this.stickWoodMat);
      group.add(handle);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.12, 9), this.stickHeadMat);
      head.position.y = 0.16;
      group.add(head);
    }

    // Glowing fuse spark tip so grenades are readable in mid-air (no dynamic PointLight to prevent shader stutter!)
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc858 });
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.036, 6, 6), sparkMat);
    spark.position.y = team === 'allies' ? 0.095 : -0.13;
    group.add(spark);

    group.position.copy(origin);
    this.scene.add(group);

    this.grenades.push({
      mesh: group,
      pos: origin.clone(),
      vel: velocity.clone(),
      fuse: GRENADE.FUSE_TIME,
      ownerId,
      team,
      returned: false,
      onExplode,
      smokeTimer: 0,
      bounced: false,
    });
  }

  // Find a live grenade sitting inside or near the Allied trench within reach to throw back out!
  getThrowableGrenadeNear(playerPos, maxDist = GRENADE.RETHROW_REACH) {
    let best = null;
    let bestDist = Infinity;
    for (const g of this.grenades) {
      if (g.pos.z < 11.2) continue; // only grab grenades in/near the Allied trench
      const d = g.pos.distanceTo(playerPos);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best ? { grenade: best, dist: bestDist } : null;
  }

  // Grab a live grenade and hurl it back out across No Man's Land!
  rethrowGrenade(grenade, origin, velocity, newOwnerId, newTeam) {
    if (!grenade || !this.grenades.includes(grenade)) return false;
    grenade.pos.copy(origin);
    grenade.vel.copy(velocity);
    grenade.mesh.position.copy(origin);
    grenade.ownerId = newOwnerId;
    grenade.team = newTeam;
    grenade.returned = true;
    grenade.bounced = false;
    // Give a brief grace floor so grabbing a hot grenade lets it clear the parapet!
    grenade.fuse = Math.max(grenade.fuse, GRENADE.MIN_RETHROW_FUSE);
    return true;
  }

  spawnExplosionVisual(pos) {
    // Bright flash core
    this.spawnMuzzleFlash(pos.clone().add(new THREE.Vector3(0, 0.35, 0)), 3.6);

    // Big plume of mud, dirt, and dark smoke
    for (let i = 0; i < 34; i++) {
      const isEmber = i < 8;
      const mat = new THREE.MeshStandardMaterial({
        color: isEmber ? 0xff9a2e : i % 2 === 0 ? 0x3b2f22 : 0x594936,
        roughness: isEmber ? 0.2 : 0.95,
        emissive: isEmber ? 0xff6600 : 0x000000,
        emissiveIntensity: isEmber ? 2.0 : 0,
      });
      const p = new THREE.Mesh(this.particleGeo, mat);
      p.position.copy(pos).add(new THREE.Vector3(0, 0.2, 0));
      p.scale.setScalar(isEmber ? 0.9 : 1.1 + Math.random() * 1.9);

      const angle = Math.random() * Math.PI * 2;
      const horiz = 1.6 + Math.random() * 6.4;
      const vel = new THREE.Vector3(
        Math.cos(angle) * horiz,
        4.5 + Math.random() * 7.5,
        Math.sin(angle) * horiz
      );
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        vel,
        rotVel: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 0.75 + Math.random() * 0.85,
        gravity: 14.5,
      });
    }

    // Thick rising explosion smoke clouds
    for (let s = 0; s < 8; s++) {
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 1.4,
        0.25 + Math.random() * 0.9,
        (Math.random() - 0.5) * 1.4
      );
      this.spawnSmokePuff(pos.clone().add(offset), 1.8 + Math.random() * 1.2, s < 2 ? 0x3e3933 : 0x625b52, 2.2);
    }
  }

  getActiveEnemyGrenadesNear(point) {
    let closestDist = Infinity;
    let closest = null;
    for (const g of this.grenades) {
      const d = g.pos.distanceTo(point);
      if (d < closestDist) {
        closestDist = d;
        closest = g;
      }
    }
    return closest ? { grenade: closest, dist: closestDist } : null;
  }

  setCustomFloorFn(fn) {
    this.customFloorFn = fn || null;
  }

  // Helper floor height for grenades & debris anywhere in the battlefield
  getSurfaceFloorY(x, z) {
    if (this.customFloorFn) {
      return this.customFloorFn(x, z);
    }
    // Allied trench (supports expanded wings ±12.4 and rear alcoves up to 17.85!)
    if (z >= 12.95 && z <= 17.9 && Math.abs(x) <= TRENCH.EXPANDED_HALF_WIDTH + 0.1) {
      if (z <= 14.15 && Math.abs(x - TUNNEL.X) >= TUNNEL.HALF_W) return TRENCH.STEP_Y + 0.06;
      return TRENCH.FLOOR_Y + 0.06;
    }
    // Enemy trench
    if (z <= -12.95 && z >= -16.25 && Math.abs(x) <= TRENCH.HALF_WIDTH + 0.1) {
      if (z >= -14.15 && Math.abs(x - TUNNEL.X) >= TUNNEL.HALF_W) return TRENCH.STEP_Y + 0.06;
      return TRENCH.FLOOR_Y + 0.06;
    }
    return getNoMansLandHeight(x, z) + 0.07;
  }

  update(dt) {
    // 1. Tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      const step = t.speed * dt;
      t.traveled += step;
      t.life -= dt;
      t.mesh.position.addScaledVector(t.dir, step);
      t.mesh.material.opacity = Math.max(0, Math.min(1, t.life * 4.5));
      if (t.traveled >= t.maxDist || t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        t.mesh.material.dispose();
        this.tracers.splice(i, 1);
      }
    }

    // 2. Muzzle flashes & reusable flash PointLight decay
    if (this.flashLightTimer > 0) {
      this.flashLightTimer -= dt;
      this.flashLight.intensity *= Math.pow(0.008, dt);
      if (this.flashLightTimer <= 0) {
        this.flashLight.intensity = 0;
      }
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      const ratio = Math.max(0, f.life / f.maxLife);
      f.mesh.scale.multiplyScalar(1 + dt * 5);
      f.mesh.material.opacity = ratio;
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        f.mesh.material.dispose();
        this.flashes.splice(i, 1);
      }
    }

    // 3. Debris particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      if (p.life < 0.25) {
        p.mesh.scale.multiplyScalar(0.92);
      }
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        if (!p.sharedMat) p.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    // 4. Smoke puffs
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.life -= dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.scale.addScalar(s.growRate * dt);
      s.mesh.material.opacity = Math.max(0, (s.life / s.maxLife) * 0.48);
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.smokePuffs.splice(i, 1);
      }
    }

    // 5. Brass shell casings
    for (let i = this.casings.length - 1; i >= 0; i--) {
      const c = this.casings[i];
      c.life -= dt;
      c.vel.y -= 13.5 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.rotVel.x * dt;
      c.mesh.rotation.y += c.rotVel.y * dt;
      const fy = this.getSurfaceFloorY(c.mesh.position.x, c.mesh.position.z);
      if (c.mesh.position.y < fy) {
        c.mesh.position.y = fy;
        c.vel.y = Math.abs(c.vel.y) * 0.32;
        c.vel.x *= 0.6;
        c.vel.z *= 0.6;
        c.rotVel.multiplyScalar(0.5);
      }
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.casings.splice(i, 1);
      }
    }

    // 6. Popped-off helmets
    for (let i = this.helmets.length - 1; i >= 0; i--) {
      const h = this.helmets[i];
      h.life -= dt;
      h.vel.y -= 13.0 * dt;
      h.mesh.position.addScaledVector(h.vel, dt);
      h.mesh.rotation.x += h.rotVel.x * dt;
      h.mesh.rotation.y += h.rotVel.y * dt;
      h.mesh.rotation.z += h.rotVel.z * dt;
      const fy = this.getSurfaceFloorY(h.mesh.position.x, h.mesh.position.z) + 0.08;
      if (h.mesh.position.y < fy) {
        h.mesh.position.y = fy;
        h.vel.y = Math.abs(h.vel.y) * 0.25;
        h.vel.x *= 0.5;
        h.vel.z *= 0.5;
        h.rotVel.multiplyScalar(0.45);
      }
      if (h.life <= 0) {
        this.scene.remove(h.mesh);
        this.helmets.splice(i, 1);
      }
    }

    // 7. Thrown Grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= GRENADE.GRAVITY * dt;
      const prevZ = g.pos.z;
      g.pos.addScaledVector(g.vel, dt);

      // Bounce off trench rear walls so grenades stay inside trenches!
      if (g.pos.z < -15.8 && prevZ >= -15.85) {
        g.pos.z = -15.75;
        g.vel.z *= -0.42;
        g.vel.x *= 0.65;
      } else if (g.pos.z > 15.85 && prevZ <= 15.9) {
        g.pos.z = 15.8;
        g.vel.z *= -0.42;
        g.vel.x *= 0.65;
      }
      // Bounce off trench front inner walls if already inside a trench below parapet
      if (Math.abs(prevZ) > 13.1 && Math.abs(g.pos.z) < 13.1 && g.pos.y < 0.35) {
        g.pos.z = Math.sign(prevZ) * 13.15;
        g.vel.z *= -0.35;
      }
      // Side end walls
      const maxXBound = g.pos.z > 0 ? TRENCH.EXPANDED_HALF_WIDTH - 0.25 : TRENCH.HALF_WIDTH - 0.25;
      if (Math.abs(g.pos.x) > maxXBound && Math.abs(g.pos.z) > 12.6) {
        g.pos.x = Math.sign(g.pos.x) * (maxXBound - 0.05);
        g.vel.x *= -0.4;
      }

      // Floor collision & bounce
      const fy = this.getSurfaceFloorY(g.pos.x, g.pos.z);
      if (g.pos.y < fy) {
        g.pos.y = fy;
        if (Math.abs(g.vel.y) > 1.2) {
          g.vel.y = Math.abs(g.vel.y) * 0.34;
          g.vel.x *= 0.55;
          g.vel.z *= 0.55;
          if (!g.bounced) {
            g.bounced = true;
            this.sound.playImpactThud('dirt');
          }
        } else {
          g.vel.y = 0;
          g.vel.x *= 0.85;
          g.vel.z *= 0.85;
        }
      }

      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 7.5;
      g.mesh.rotation.z += dt * 5.2;

      // Tiny fuse smoke trail
      g.smokeTimer -= dt;
      if (g.smokeTimer <= 0) {
        g.smokeTimer = 0.09;
        this.spawnSmokePuff(g.pos, 0.28, 0xaaa59a, 0.45);
      }

      if (g.fuse <= 0) {
        const explodePos = g.pos.clone();
        this.scene.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.spawnExplosionVisual(explodePos);
        if (g.onExplode) g.onExplode(explodePos, g.ownerId, g.team, g.returned);
      }
    }
  }

  clearRoundObjects() {
    for (const g of this.grenades) this.scene.remove(g.mesh);
    this.grenades.length = 0;
    for (const h of this.helmets) this.scene.remove(h.mesh);
    this.helmets.length = 0;
    for (const c of this.casings) this.scene.remove(c.mesh);
    this.casings.length = 0;
  }
}
