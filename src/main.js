import * as THREE from 'three';
import {
  CLASSES,
  DEFENSE_WAVES,
  DIFFICULTIES,
  FACTIONS,
  GRENADE,
  MATCH,
  MINES,
  PLAYER,
  TRENCH,
  TUNNEL,
} from './constants.js';
import { createTextures } from './textures.js';
import { AssetLibrary } from './assets.js';
import { buildWorld } from './world.js';
import { SoundEngine } from './audio.js';
import { EffectsManager } from './effects.js';
import { WeaponSystem } from './weapons.js';
import { PlayerController } from './player.js';
import { Soldier } from './soldier.js';
import { TrenchAIManager } from './ai.js';
import { DefenseWaveManager } from './defense.js';
import { CampaignManager } from './campaign.js';
import { DdayManager } from './dday.js';
import { ProximityMultiplayer } from './multiplayer.js';
import { HUDController } from './hud.js';

// =========================================================
// CORE RENDERER, SCENE, AND CAMERA SETUP
// =========================================================
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// Cap pixelRatio at 1.25 and use PCFShadowMap for silky high-FPS rendering without Retina fill-rate lag
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x5e5c68);

const camera = new THREE.PerspectiveCamera(PLAYER.HIP_FOV, window.innerWidth / window.innerHeight, 0.06, 220);
scene.add(camera);

let skyDome = null;

function renderScene() {
  if (skyDome) {
    skyDome.position.set(camera.position.x, -4, camera.position.z);
  }
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// =========================================================
// BUILD ASSETS (CC0 POLY HAVEN PBR + GLTF), WORLD, AUDIO, EFFECTS
// =========================================================
const textures = createTextures();
const assets = new AssetLibrary(renderer);
Soldier.setAssetLibrary(assets);

// Shared Simple Starry Dawn Sky Dome across ALL maps (WW1 Trenches, Main Campaign, D-Day Omaha Beach)
skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(165, 24, 16),
  new THREE.MeshBasicMaterial({ map: textures.sky, side: THREE.BackSide, fog: false, depthWrite: false })
);
skyDome.renderOrder = -2;
{
  // Crisp pinpoint starfield dome (1 draw call, zero texture magnification blur!)
  const starCount = 340;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  let seed = 19170406;
  const sRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const palette = [
    [1.0, 1.0, 1.0],
    [0.84, 0.91, 1.0],
    [1.0, 0.94, 0.82],
    [0.78, 0.87, 1.0],
  ];
  for (let i = 0; i < starCount; i++) {
    const az = sRand() * Math.PI * 2;
    const elev = 0.14 + Math.pow(sRand(), 0.72) * (Math.PI * 0.46); // Upper twilight sky above dawn glow
    const r = 152;
    const cosE = Math.cos(elev);
    starPositions[i * 3] = Math.cos(az) * cosE * r;
    starPositions[i * 3 + 1] = Math.sin(elev) * r;
    starPositions[i * 3 + 2] = Math.sin(az) * cosE * r;

    const horizonFade = THREE.MathUtils.clamp((elev - 0.12) / 0.34, 0.18, 1.0);
    const bright = (0.45 + sRand() * 0.55) * horizonFade;
    const c = palette[Math.floor(sRand() * palette.length)];
    starColors[i * 3] = c[0] * bright;
    starColors[i * 3 + 1] = c[1] * bright;
    starColors[i * 3 + 2] = c[2] * bright;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMat = new THREE.PointsMaterial({
    size: 2.0,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    fog: false,
    depthWrite: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.renderOrder = -1;
  skyDome.add(starPoints);
}
scene.add(skyDome);

const world = buildWorld(scene, textures, assets);
const sound = new SoundEngine();
const effects = new EffectsManager(scene, sound);
const weapons = new WeaponSystem(camera, sound, effects, textures, assets);
const player = new PlayerController(camera);
const hud = new HUDController();

function applyAtmosphereForMode(mode) {
  if (mode === 'campaign') {
    scene.background = new THREE.Color(0x646774);
    if (scene.fog) {
      scene.fog.color.setHex(0x646774);
      scene.fog.density = 0.013;
    }
  } else if (mode === 'dday') {
    scene.background = new THREE.Color(0x6a7284);
    if (scene.fog) {
      scene.fog.color.setHex(0x6a7284);
      scene.fog.density = 0.0068;
    }
  } else {
    scene.background = new THREE.Color(0x5e5c68);
    if (scene.fog) {
      scene.fog.color.setHex(0x5e5c68);
      scene.fog.density = 0.011;
    }
  }
}

// Start loading CC0 Poly Haven PBR normal/roughness maps & GLTF 3D props asynchronously!
assets.loadAll();

let allySoldier = null;
let enemy1 = null;
let enemy2 = null;
let enemies = [];
let allSoldiers = [];

// =========================================================
// GAME STATE & MATCH LOOP
// =========================================================
const game = {
  mode: 'menu',          // 'menu' | 'playing' | 'paused' | 'ended'
  scenario: 'duel',      // 'campaign' | 'duel' | 'defense' | 'dday'
  phase: 'countdown',    // 'countdown' | 'live' | 'round_end' | 'postgame'
  phaseTimer: 0,
  lastRoundWinner: null, // 'allies' | 'central' | null (for accurate 2v2 Retry Round)
  splashPrimaryAction: null,
  splashSecondaryAction: null,
  splashSecondaryKey: 'KeyF',
  difficultyKey: 'veteran',
  factionId: 'us',       // 'us' | 'german'
  classId: 'rifleman',
  roundNumber: 1,
  waveIndex: 0,          // 0..4 in MG Wave Defense mode
  alliesScore: 0,        // U.S. score
  centralScore: 0,       // German score
  whistleCooldown: 0,
  cigsLeft: 3,
  smokeCooldown: 0,
  smokingTimer: 0,
  smokingDuration: 10.0,
  smokeWispTimer: 0,
  smokeDragTimer: 0,
  holdingInteract: false,
  chatOpen: false,
  satchelOpen: false,
  coopOpen: false,
  campaignBannerTimer: 0,
  stats: {
    playerKills: 0,
    headshots: 0,
    shotsFired: 0,
    shotsHit: 0,
    allyKills: 0,
  },
};

function getPlayerFaction() {
  return FACTIONS[game.factionId] || FACTIONS.us;
}

function getPlayerTeam() {
  return getPlayerFaction().team;
}

function getEnemyTeam() {
  return getPlayerTeam() === 'allies' ? 'central' : 'allies';
}

function spawnSquadForFaction(factionId) {
  if (allySoldier) allySoldier.dispose();
  if (enemy1) enemy1.dispose();
  if (enemy2) enemy2.dispose();

  const f = FACTIONS[factionId] || FACTIONS.us;
  allySoldier = new Soldier(scene, { ...f.allyProfile, isFriendly: true }, textures);
  enemy1 = new Soldier(scene, { ...f.enemyProfiles[0], isFriendly: false }, textures);
  enemy2 = new Soldier(scene, { ...f.enemyProfiles[1], isFriendly: false }, textures);
  enemies = [enemy1, enemy2];
  allSoldiers = [allySoldier, enemy1, enemy2];

  world.applyPlayerFaction(f.id);
  weapons.setFaction(f.id);
  hud.configureFaction(f);
}

spawnSquadForFaction('us');

const raycaster = new THREE.Raycaster();
let isMouseDown = false;

function getActiveEnemyList() {
  if (game.scenario === 'dday') return ddayManager.getLiveEnemies();
  return game.scenario === 'defense' ? defenseManager.getLiveEnemies() : enemies;
}

function getActiveAllSoldiers() {
  if (game.scenario === 'dday') return ddayManager.getAllSoldiers();
  return game.scenario === 'defense' ? [allySoldier, ...defenseManager.getLiveEnemies()] : allSoldiers;
}

function getActiveSolidColliders() {
  return game.scenario === 'dday' ? ddayManager.solidColliders : world.solidColliders;
}

function getActiveLandmines() {
  return game.scenario === 'dday' ? ddayManager.landmines : world.landmines;
}

function detonateMine(mine, triggerOwner = 'mine') {
  const disarmed =
    game.scenario === 'dday' ? ddayManager.disarmMineVisual(mine) : world.disarmMineVisual(mine);
  if (!mine || !disarmed) return;

  const pos = mine.pos.clone();
  effects.spawnExplosionVisual(pos);

  const distToPlayer = pos.distanceTo(player.getEyePosition());
  const volFactor = Math.max(0.32, 1 - distToPlayer / 45);
  sound.playExplosion(volFactor);
  if (distToPlayer < 28) {
    player.addExplosionShake(Math.max(0.22, (1 - distToPlayer / 28) * 1.1));
  }

  // Blast apart nearby barbed wire stakes or sandbag defenses
  world.damageDestructiblesInRadius(pos, MINES.BLAST_RADIUS * 1.1, 150, effects, sound);

  // Damage the player if they stepped on or stood near a detonating landmine in No Man's Land!
  if (player.alive && !player.inTunnel) {
    const pDist = pos.distanceTo(player.position.clone().add(new THREE.Vector3(0, 0.6, 0)));
    if (pDist < MINES.BLAST_RADIUS) {
      const falloff = 1 - pDist / MINES.BLAST_RADIUS;
      const dmg = Math.round(MINES.MAX_DAMAGE * Math.pow(falloff, 0.85));
      if (dmg > 6) {
        const killed = player.takeDamage(dmg);
        sound.playPlayerHurt();
        if (killed) {
          hud.addKillFeed('No Man\'s Land', getEnemyTeam(), 'You', getPlayerTeam(), 'LANDMINE');
          checkRoundOutcome();
        }
      }
    }
  }

  // Damage any soldier caught in the landmine blast!
  for (const s of getActiveAllSoldiers()) {
    if (!s.alive) continue;
    const sPos = s.position.clone().add(new THREE.Vector3(0, 0.8, 0));
    const dist = pos.distanceTo(sPos);
    if (dist < MINES.BLAST_RADIUS) {
      const falloff = 1 - dist / MINES.BLAST_RADIUS;
      const openMult = s.isCharging ? 1.25 : 1.0;
      const dmg = Math.round(MINES.MAX_DAMAGE * Math.pow(falloff, 0.8) * openMult);
      if (dmg > 6) {
        const res = s.takeDamage(dmg, 'body', effects);
        if (res.killed) {
          const killerName = triggerOwner === 'player' ? 'You' : 'No Man\'s Land';
          const killerTeam = triggerOwner === 'player' ? getPlayerTeam() : getEnemyTeam();
          if (triggerOwner === 'player' && !s.isFriendly) game.stats.playerKills += 1;
          hud.addKillFeed(killerName, killerTeam, s.shortName, s.team, 'LANDMINE');
          checkRoundOutcome();
        } else if (s === allySoldier) {
          hud.showCallout(`${allySoldier.shortName}: "Blast! Tripped a mine — badly hit!"`);
        }
      }
    }
  }

  // Chain-detonate adjacent armed landmines along the mine line!
  for (const other of world.landmines) {
    if (!other.armed || other.triggeredTimer >= 0) continue;
    if (other.pos.distanceTo(pos) <= MINES.CHAIN_RADIUS) {
      other.triggeredTimer = 0.16 + Math.random() * 0.14;
      other.triggerOwner = triggerOwner;
    }
  }

  aiManager.notifySuppression(pos, triggerOwner === 'player' ? getPlayerTeam() : getEnemyTeam());
}

function handleGrenadeExplosion(pos, ownerId, ownerTeam, returned = false) {
  const distToPlayer = pos.distanceTo(player.getEyePosition());
  const volFactor = Math.max(0.28, 1 - distToPlayer / 45);
  sound.playExplosion(volFactor);

  // Trigger any line/beach mines inside the grenade's shockwave!
  for (const m of getActiveLandmines()) {
    if (m.armed && m.triggeredTimer < 0 && m.pos.distanceTo(pos) <= GRENADE.EXPLOSION_RADIUS * 1.15) {
      m.triggeredTimer = 0.12 + Math.random() * 0.12;
      m.triggerOwner = ownerId;
    }
  }

  // On D-Day Omaha Beach, frag grenades can also blast open the concrete seawall concertina wire!
  if (game.scenario === 'dday') {
    ddayManager.checkGrenadeBreach(pos, GRENADE.EXPLOSION_RADIUS);
  } else {
    // Blast apart nearby destructible sandbags, timber shields, steel plates & barbed wire!
    const destroyedDefenses = world.damageDestructiblesInRadius(
      pos,
      GRENADE.EXPLOSION_RADIUS * 1.18,
      195,
      effects,
      sound
    );
    if (destroyedDefenses > 0 && ownerId === 'player') {
      hud.showCallout('Direct blast! Trench defenses breached!');
    }
  }

  // Screen shake scaled by distance
  if (distToPlayer < 26) {
    player.addExplosionShake(Math.max(0.2, (1 - distToPlayer / 26) * 1.15));
  }

  const grenadeTag = returned ? 'RETURNED GRENADE' : 'GRENADE';

  // Damage player if caught in blast radius
  if (player.alive) {
    const pDist = pos.distanceTo(player.position.clone().add(new THREE.Vector3(0, 0.9, 0)));
    if (pDist < GRENADE.EXPLOSION_RADIUS) {
      const falloff = 1 - pDist / GRENADE.EXPLOSION_RADIUS;
      const dmg = Math.round(GRENADE.MAX_DAMAGE * Math.pow(falloff, 0.85));
      if (dmg > 6) {
        const killed = player.takeDamage(dmg);
        sound.playPlayerHurt();
        if (killed) {
          const killerName = ownerId === 'player' ? 'Own Grenade' : ownerId === enemy1.id ? enemy1.shortName : enemy2.shortName;
          hud.addKillFeed(killerName, ownerTeam, 'You', getPlayerTeam(), grenadeTag);
          checkRoundOutcome();
        }
      }
    }
  }

  // Damage all active AI soldiers if caught in blast radius
  for (const s of getActiveAllSoldiers()) {
    if (!s.alive) continue;
    const sPos = s.position.clone().add(new THREE.Vector3(0, 0.8, 0));
    const dist = pos.distanceTo(sPos);
    if (dist < GRENADE.EXPLOSION_RADIUS) {
      const falloff = 1 - dist / GRENADE.EXPLOSION_RADIUS;
      const dmg = Math.round(GRENADE.MAX_DAMAGE * Math.pow(falloff, 0.82));
      const finalDmg = ownerTeam === s.team ? Math.round(dmg * 0.25) : dmg;
      if (finalDmg > 5) {
        const res = s.takeDamage(finalDmg, 'body', effects);
        if (ownerId === 'player' && !s.isFriendly) {
          hud.showHitmarker(false);
        }
        if (res.killed) {
          const killerName =
            ownerId === 'player'
              ? 'You'
              : ownerId === allySoldier.id
                ? allySoldier.shortName
                : ownerId === enemy1.id
                  ? enemy1.shortName
                  : enemy2.shortName;
          if (ownerId === 'player' && !s.isFriendly) game.stats.playerKills += 1;
          hud.addKillFeed(killerName, ownerTeam, s.shortName, s.team, grenadeTag);
          checkRoundOutcome();
        }
      }
    }
  }

  // Suppress surviving nearby AI
  aiManager.notifySuppression(pos, ownerTeam);
}

const aiManager = new TrenchAIManager(
  { ally: allySoldier, enemies },
  world.solidColliders,
  sound,
  effects,
  {
    onCallout: (msg) => hud.showCallout(msg),
    onGrenadeExplode: handleGrenadeExplosion,
    onDestructibleHit: (def, dmg, pt) => {
      world.damageDestructible(def, dmg, pt, effects, sound);
    },
    advanceEnemySap: () => world.advanceEnemySap(effects),
    isEnemySapOpen: () => world.expansion.enemyTunnelStage >= TUNNEL.SEGMENTS,
    getLandmines: () => world.landmines,
    onMineTripped: (mine) => {
      sound.playMineClick();
      mine.triggeredTimer = 0.22;
      mine.triggerOwner = 'mine';
    },
    onPlayerKilled: (shooter) => {
      hud.addKillFeed(shooter.shortName, shooter.team, 'You', getPlayerTeam());
      if (allySoldier.alive) {
        hud.showCallout(`${allySoldier.shortName}: "You're down! Hang on, I'll finish them!"`);
      }
      checkRoundOutcome();
    },
    onAIKill: (shooter, victim, isHeadshot, customTag = '') => {
      if (shooter === allySoldier && !victim.isFriendly) {
        game.stats.allyKills += 1;
      }
      hud.addKillFeed(
        shooter.shortName,
        shooter.team,
        victim.shortName,
        victim.team,
        customTag || (isHeadshot ? 'HEADSHOT' : '')
      );
      checkRoundOutcome();
    },
  }
);

const defenseManager = new DefenseWaveManager(
  scene,
  textures,
  world.solidColliders,
  sound,
  effects,
  {
    onCallout: (msg) => hud.showCallout(msg),
    onGrenadeExplode: handleGrenadeExplosion,
    getLandmines: () => world.landmines,
    onMineTripped: (mine) => {
      sound.playMineClick();
      mine.triggeredTimer = 0.2;
      mine.triggerOwner = 'mine';
    },
    onPlayerKilled: (shooter, tag = '') => {
      hud.addKillFeed(shooter.shortName, shooter.team, 'You', getPlayerTeam(), tag);
      checkRoundOutcome();
    },
    onAIKill: (shooter, victim, isHeadshot, tag = '') => {
      if (shooter === allySoldier && !victim.isFriendly) {
        game.stats.allyKills += 1;
      }
      hud.addKillFeed(
        shooter.shortName,
        shooter.team,
        victim.shortName,
        victim.team,
        tag || (isHeadshot ? 'HEADSHOT' : '')
      );
      checkRoundOutcome();
    },
  }
);

const ddayManager = new DdayManager(
  scene,
  textures,
  sound,
  effects,
  {
    onCallout: (msg) => hud.showCallout(msg),
    onDistantArtillery: () => {
      if (game.mode === 'playing' && game.scenario === 'dday') {
        sound.playDistantArtillery();
      }
    },
    onPlayerKilled: (shooter, tag = '') => {
      hud.addKillFeed(shooter.shortName, shooter.team, 'You', getPlayerTeam(), tag);
      checkRoundOutcome();
    },
    onAIKill: (shooter, victim, isHeadshot, tag = '') => {
      if (shooter.isFriendly && !victim.isFriendly) {
        game.stats.allyKills += 1;
      }
      hud.addKillFeed(
        shooter.shortName,
        shooter.team,
        victim.shortName,
        victim.team,
        tag || (isHeadshot ? 'HEADSHOT' : '')
      );
      checkRoundOutcome();
    },
    onPlayerRocketHit: () => {
      hud.showHitmarker(false);
    },
    onPlayerRocketKill: (victim) => {
      game.stats.playerKills += 1;
      hud.addKillFeed('You', getPlayerTeam(), victim.shortName, victim.team, 'BAZOOKA');
      checkRoundOutcome();
    },
    onVictory: () => {
      checkRoundOutcome();
    },
  },
  assets
);

const campaignManager = new CampaignManager(
  scene,
  textures,
  sound,
  effects,
  {
    onTrinketCollected: (trinket) => {
      hud.showTrinketToast(trinket);
      multiplayer.broadcastTrinketCollected(trinket.id);
    },
    onMineDefused: (mine, done, total) => {
      hud.showCallout(`Mine safely defused on ${mine.area}! (${done} / ${total} cleared)`);
      multiplayer.broadcastMineDefused(mine.id);
    },
    onMineWarning: (msg) => {
      hud.showCallout(msg);
    },
    onSectorComplete: () => {
      game.campaignBannerTimer = 5.5;
      hud.showRoundBanner(
        'THE QUIET SECTOR — 100% CLEARED!',
        'MASTER SAPPER & COLLECTOR',
        'All mines cleared & every watch, cigar box & Euro gold stash recovered! Walk back to Base Camp Tent [E] to tally haul.',
        'victory'
      );
    },
  },
  assets
);

const multiplayer = new ProximityMultiplayer(scene, textures, sound, {
  onStatusChange: (st) => hud.updateCoopStatus(st),
  onPeerJoined: (name) => hud.showCallout(`${name} joined your walking patrol! (3D proximity voice ready)`),
  onRemoteChat: (name, text, pos) => {
    if (game.scenario === 'campaign') {
      campaignManager.addRemoteProximityChat(name, text, pos, player.position, camera);
    }
  },
  onRemoteMineDefused: (mineId, byName) => {
    if (game.scenario === 'campaign') campaignManager.applyRemoteMineDefused(mineId, byName);
  },
  onRemoteTrinket: (trinketId, byName) => {
    if (game.scenario === 'campaign') campaignManager.applyRemoteTrinketCollected(trinketId, byName);
  },
});

function closeCampaignModals() {
  game.chatOpen = false;
  game.satchelOpen = false;
  game.coopOpen = false;
  hud.el.proxChatInputWrap.classList.add('hidden');
  hud.el.proxChatInput.blur();
  hud.el.satchelOverlay.classList.add('hidden');
  hud.el.coopOverlay.classList.add('hidden');
}

function toggleCoopModal() {
  if (game.mode !== 'playing' || game.scenario !== 'campaign' || game.chatOpen || game.satchelOpen) return;
  game.coopOpen = !game.coopOpen;
  if (game.coopOpen) {
    game.holdingInteract = false;
    player.keys.forward = false;
    player.keys.backward = false;
    player.keys.left = false;
    player.keys.right = false;
    hud.el.coopOverlay.classList.remove('hidden');
    exitPointerLockSafe();
  } else {
    hud.el.coopOverlay.classList.add('hidden');
    requestPointerLockSafe();
  }
}

function openProximityChat() {
  if (game.mode !== 'playing' || game.scenario !== 'campaign' || game.satchelOpen) return;
  game.chatOpen = true;
  game.holdingInteract = false;
  player.keys.forward = false;
  player.keys.backward = false;
  player.keys.left = false;
  player.keys.right = false;
  hud.el.proxChatInputWrap.classList.remove('hidden');
  hud.el.proxChatInput.value = '';
  exitPointerLockSafe();
  setTimeout(() => hud.el.proxChatInput.focus(), 10);
}

function closeProximityChat(relock = true) {
  if (!game.chatOpen) return;
  game.chatOpen = false;
  hud.el.proxChatInputWrap.classList.add('hidden');
  hud.el.proxChatInput.blur();
  if (relock && game.mode === 'playing') requestPointerLockSafe();
}

function toggleSatchel() {
  if (game.mode !== 'playing' || game.scenario !== 'campaign' || game.chatOpen) return;
  game.satchelOpen = !game.satchelOpen;
  if (game.satchelOpen) {
    game.holdingInteract = false;
    player.keys.forward = false;
    player.keys.backward = false;
    player.keys.left = false;
    player.keys.right = false;
    hud.renderSatchel(campaignManager);
    hud.el.satchelOverlay.classList.remove('hidden');
    exitPointerLockSafe();
  } else {
    hud.el.satchelOverlay.classList.add('hidden');
    requestPointerLockSafe();
  }
}

function startMatch() {
  if (document.activeElement && document.activeElement.blur) {
    document.activeElement.blur();
  }
  sound.ensureContext();
  sound.startAmbient();
  closeCampaignModals();
  game.holdingInteract = false;
  game.campaignBannerTimer = 0;

  game.roundNumber = 1;
  game.waveIndex = 0;
  game.alliesScore = 0;
  game.centralScore = 0;
  game.stats = {
    playerKills: 0,
    headshots: 0,
    shotsFired: 0,
    shotsHit: 0,
    allyKills: 0,
  };
  hud.el.killFeed.innerHTML = '';
  clearEndSplash();
  world.resetDigging();

  if (game.scenario === 'campaign') {
    player.dismountMg(false);
    ddayManager.stop();
    world.setDefenseMode(false);
    defenseManager.disposePool();
    world.worldGroup.visible = false;
    allySoldier.root.visible = false;
    enemy1.root.visible = false;
    enemy2.root.visible = false;
    enemy1.setHitboxesEnabled(false);
    enemy2.setHitboxesEnabled(false);

    applyAtmosphereForMode('campaign');
    effects.setCustomFloorFn(null);

    campaignManager.start(game.factionId);
    effects.clearRoundObjects();
    player.resetForCampaign(campaignManager.spawnPos);
    weapons.resetForRound(game.classId, 'sapper');
    game.phase = 'live';
    game.phaseTimer = 0;
  } else if (game.scenario === 'dday') {
    player.dismountMg(false);
    campaignManager.stop();
    world.setDefenseMode(false);
    defenseManager.disposePool();
    world.worldGroup.visible = false;
    allySoldier.root.visible = false;
    enemy1.root.visible = false;
    enemy2.root.visible = false;
    enemy1.setHitboxesEnabled(false);
    enemy2.setHitboxesEnabled(false);

    applyAtmosphereForMode('dday');
    effects.setCustomFloorFn((x, z) => ddayManager.getPlayerFloorY(x, z) + 0.06);
    effects.clearRoundObjects();
    ddayManager.start(getPlayerFaction(), DIFFICULTIES[game.difficultyKey]);
    const isDefender = ddayManager.role === 'defender';
    player.resetForDday(ddayManager.spawnPos, isDefender ? Math.PI : 0);
    weapons.resetForRound(game.classId);
    weapons.state.grenades = 3;
    if (isDefender) {
      // Extra 100-round MG-42 belts stocked in Bunker WN-62 to repel all 50 American attackers!
      weapons.state.reserve.hmg = 900;
    }
    game.phase = 'countdown';
    game.phaseTimer = isDefender ? 2.0 : 1.6;
    game.whistleCooldown = 0;
    game.smokingTimer = 0;

    hud.showRoundBanner(
      'JUNE 6, 1944 • NORMANDY',
      isDefender ? 'DEFEND ATLANTIC WALL' : 'OMAHA BEACH LANDING',
      isDefender
        ? 'Man the Bunker MG-42 [E] and repel 50 American attackers — watch out for BUNKER BUSTERS!'
        : 'Brace for ramp drop! Use your [3] M1A1 BAZOOKA & [E] Bangalores to shatter Bunkers WN-62!',
      'neutral'
    );
  } else {
    campaignManager.stop();
    ddayManager.stop();
    effects.setCustomFloorFn(null);
    world.worldGroup.visible = true;
    allySoldier.root.visible = true;
    applyAtmosphereForMode('combat');
    world.setDefenseMode(game.scenario === 'defense');

    if (game.scenario === 'defense') {
      // Hide the 2v2 duel enemies and spawn the Wave Defense attacker pool!
      enemy1.root.visible = false;
      enemy2.root.visible = false;
      enemy1.alive = false;
      enemy2.alive = false;
      enemy1.setHitboxesEnabled(false);
      enemy2.setHitboxesEnabled(false);
      defenseManager.setAllyMgNest(world.getMgNestById('mg_ally'));
      defenseManager.setupForFaction(getPlayerFaction(), allySoldier);
      startDefenseWave(0, true);
    } else {
      player.dismountMg(false);
      defenseManager.disposePool();
      enemy1.root.visible = true;
      enemy2.root.visible = true;
      startRound();
    }
  }

  game.mode = 'playing';
  hud.setScreen('playing');
  requestPointerLockSafe();
}

function startDefenseWave(waveIdx, isFirstWave = false) {
  effects.clearRoundObjects();
  world.resetMines();
  player.freeRoam = false;
  if (isFirstWave) {
    world.resetDestructibles();
    player.resetForRound(0.0);
    weapons.resetForRound(game.classId, 'hmg');
    const centerNest = world.getMgNestById('mg_center');
    if (centerNest) player.mountMg(centerNest);
    game.cigsLeft = 3;
  } else {
    player.heal(35);
    weapons.resupplyForWave();
    const centerNest = world.getMgNestById('mg_center');
    if (centerNest) {
      player.mountMg(centerNest);
      weapons.switchWeapon('hmg');
    }
  }

  game.waveIndex = waveIdx;
  game.phase = 'countdown';
  game.phaseTimer = isFirstWave ? 2.6 : 4.2;
  game.smokingTimer = 0;
  defenseManager.startWave(waveIdx, DIFFICULTIES[game.difficultyKey], player.position.x);

  const cfg = DEFENSE_WAVES[waveIdx];
  hud.showRoundBanner(
    `WAVE ${cfg.wave} OF ${DEFENSE_WAVES.length}`,
    cfg.title,
    `${cfg.count} hostiles rushing Over The Top — man your ${getPlayerFaction().hmgName}!`,
    'neutral'
  );
}

function startRound() {
  effects.clearRoundObjects();
  world.resetDestructibles();
  world.resetMines();
  const spawnX = game.roundNumber % 2 === 1 ? 3.2 : -3.2;
  player.resetForRound(spawnX);
  weapons.resetForRound(game.classId);
  aiManager.resetForRound(DIFFICULTIES[game.difficultyKey], spawnX);

  game.phase = 'countdown';
  game.phaseTimer = MATCH.ROUND_START_DELAY;
  game.whistleCooldown = 0;
  game.cigsLeft = 3;
  game.smokeCooldown = 0;
  game.smokingTimer = 0;
  game.smokeWispTimer = 0;
  game.smokeDragTimer = 0;

  hud.showRoundBanner(
    `ROUND ${game.roundNumber}`,
    'MAN THE PARAPET',
    'Press [3] for Shovel to expand trench • [E] to throw enemy grenades out or smoke Lucky Strikes',
    'neutral'
  );
}

function isEndSplashActive() {
  return game.mode === 'playing' && (game.phase === 'round_end' || game.phase === 'postgame');
}

function clearEndSplash() {
  game.splashPrimaryAction = null;
  game.splashSecondaryAction = null;
  game.splashSecondaryKey = 'KeyF';
  game.lastRoundWinner = null;
  hud.hideRoundBanner();
}

function buildCombatStatsHtml(allyLabel = 'ALLY') {
  const acc =
    game.stats.shotsFired > 0
      ? Math.round((game.stats.shotsHit / game.stats.shotsFired) * 100)
      : 0;
  return (
    `<span>KILLS <b>${game.stats.playerKills}</b></span>` +
    `<span>HEADSHOTS <b>${game.stats.headshots}</b></span>` +
    `<span>ACCURACY <b>${acc}%</b></span>` +
    `<span>${allyLabel} KILLS <b>${game.stats.allyKills}</b></span>`
  );
}

function enterFreeWalkSplash({
  kicker,
  title,
  subtitle,
  tone = 'neutral',
  statsHtml = '',
  primaryLabel = 'RETRY [ENTER]',
  onPrimary = null,
  secondaryLabel = '',
  secondaryKey = 'KeyF',
  onSecondary = null,
  isPostgame = false,
}) {
  game.phase = isPostgame ? 'postgame' : 'round_end';
  game.phaseTimer = 0;
  game.holdingInteract = false;
  game.smokingTimer = 0;
  isMouseDown = false;
  weapons.setAds(false);
  const canWalk = Boolean(player.alive);
  if (canWalk) {
    player.enableFreeRoam();
  }
  game.splashPrimaryAction = onPrimary;
  game.splashSecondaryAction = onSecondary;
  game.splashSecondaryKey = secondaryKey;
  exitPointerLockSafe();
  hud.showEndSplash({
    kicker,
    title,
    subtitle,
    tone,
    statsHtml,
    primaryLabel,
    secondaryLabel,
    showMenu: true,
    canWalk,
  });
}

function checkRoundOutcome() {
  if (game.phase !== 'live') return;
  const faction = getPlayerFaction();

  if (game.scenario === 'dday') {
    if (!player.alive) {
      sound.playRoundHorn(false);
      enterFreeWalkSplash({
        kicker: 'OMAHA BEACH • JUNE 6, 1944',
        title: 'FALLEN ON THE BEACH',
        subtitle:
          ddayManager.role === 'attacker'
            ? 'Pinned down under Atlantic Wall fire — retry the landing or return to menu'
            : 'Bunker WN-62 overrun — retry defense or return to menu',
        tone: 'defeat',
        statsHtml: buildCombatStatsHtml('SQUAD'),
        primaryLabel: 'RETRY LANDING [ENTER]',
        onPrimary: () => startMatch(),
        isPostgame: true,
      });
      return;
    }
    const obj = ddayManager.getObjectiveState(player.position);
    if (obj.hostilesLeft === 0) {
      sound.playRoundHorn(true);
      enterFreeWalkSplash({
        kicker: 'JUNE 6, 1944 • SECTOR SECURED',
        title: ddayManager.role === 'attacker' ? 'OMAHA BEACH CAPTURED!' : 'BEACHHEAD REPELLED!',
        subtitle:
          ddayManager.role === 'attacker'
            ? 'Both Atlantic Wall Concrete Bunkers WN-62 cleared — walk Omaha Beach freely!'
            : 'Allied landing assault broken on the Normandy shingle!',
        tone: 'victory',
        statsHtml: buildCombatStatsHtml('SQUAD'),
        primaryLabel: 'PLAY AGAIN [ENTER]',
        onPrimary: () => startMatch(),
        isPostgame: true,
      });
    }
    return;
  }

  if (game.scenario === 'defense') {
    if (!player.alive) {
      sound.playRoundHorn(false);
      const failedWave = game.waveIndex;
      enterFreeWalkSplash({
        kicker: `WAVE ${failedWave + 1} / ${DEFENSE_WAVES.length} • LINE BREACHED`,
        title: 'TRENCH OVERRUN',
        subtitle: 'You fell defending the line — retry this wave or restart from Wave 1',
        tone: 'defeat',
        statsHtml: buildCombatStatsHtml(faction.allyProfile.shortName.toUpperCase()),
        primaryLabel: `RETRY WAVE ${failedWave + 1} [ENTER]`,
        onPrimary: () => {
          clearEndSplash();
          startDefenseWave(failedWave, true);
          requestPointerLockSafe();
        },
        secondaryLabel: 'RESTART WAVE 1 [F]',
        secondaryKey: 'KeyF',
        onSecondary: () => startMatch(),
        isPostgame: true,
      });
      return;
    }
    if (defenseManager.isWaveCleared()) {
      sound.playRoundHorn(true);
      const curWave = game.waveIndex;
      const isFinal = curWave >= DEFENSE_WAVES.length - 1;
      if (isFinal) {
        enterFreeWalkSplash({
          kicker: `ALL ${DEFENSE_WAVES.length} WAVES REPELLED`,
          title: `${faction.shortLabel} LINE HELD!`,
          subtitle: 'All 5 enemy waves broken across No Man\'s Land — explore the battlefield freely!',
          tone: 'victory',
          statsHtml: buildCombatStatsHtml(faction.allyProfile.shortName.toUpperCase()),
          primaryLabel: 'PLAY AGAIN [ENTER]',
          onPrimary: () => startMatch(),
          isPostgame: true,
        });
      } else {
        enterFreeWalkSplash({
          kicker: `WAVE ${curWave + 1} OF ${DEFENSE_WAVES.length} REPELLED`,
          title: 'WAVE CLEARED!',
          subtitle: 'Walk around freely, or launch the next wave with fresh 100rd belts & +35 HP!',
          tone: 'victory',
          primaryLabel: `NEXT WAVE (${curWave + 2}/${DEFENSE_WAVES.length}) [ENTER]`,
          onPrimary: () => {
            clearEndSplash();
            startDefenseWave(curWave + 1, false);
            requestPointerLockSafe();
          },
          secondaryLabel: `RETRY WAVE ${curWave + 1} [F]`,
          secondaryKey: 'KeyF',
          onSecondary: () => {
            clearEndSplash();
            startDefenseWave(curWave, true);
            requestPointerLockSafe();
          },
          isPostgame: false,
        });
      }
    }
    return;
  }

  const friendlyAlive = (player.alive ? 1 : 0) + (allySoldier.alive ? 1 : 0);
  const hostileAlive = (enemy1.alive ? 1 : 0) + (enemy2.alive ? 1 : 0);
  const playerIsUs = game.factionId === 'us';

  if (hostileAlive === 0 || friendlyAlive === 0) {
    const playerWonRound = hostileAlive === 0;
    if (playerWonRound) {
      if (playerIsUs) {
        game.alliesScore += 1;
        game.lastRoundWinner = 'allies';
      } else {
        game.centralScore += 1;
        game.lastRoundWinner = 'central';
      }
    } else {
      if (playerIsUs) {
        game.centralScore += 1;
        game.lastRoundWinner = 'central';
      } else {
        game.alliesScore += 1;
        game.lastRoundWinner = 'allies';
      }
    }

    sound.playRoundHorn(playerWonRound);

    const matchOver =
      game.alliesScore >= MATCH.ROUNDS_TO_WIN || game.centralScore >= MATCH.ROUNDS_TO_WIN;
    const scoreText = `Score: U.S. ${game.alliesScore} — ${game.centralScore} German`;

    if (matchOver) {
      const winnerLabel =
        (playerWonRound && playerIsUs) || (!playerWonRound && !playerIsUs)
          ? 'U.S. FORCES VICTORY'
          : 'GERMAN EMPIRE VICTORY';
      enterFreeWalkSplash({
        kicker: playerWonRound ? 'MATCH COMPLETE • SECTOR SECURED' : 'MATCH COMPLETE • SECTOR LOST',
        title: winnerLabel,
        subtitle: player.alive
          ? `${scoreText} — Walk across No Man's Land & trenches freely!`
          : `${scoreText} — Fight again or return to main menu`,
        tone: playerWonRound ? 'victory' : 'defeat',
        statsHtml: buildCombatStatsHtml(faction.allyProfile.shortName.toUpperCase()),
        primaryLabel: 'PLAY AGAIN [ENTER]',
        onPrimary: () => startMatch(),
        isPostgame: true,
      });
    } else if (playerWonRound) {
      enterFreeWalkSplash({
        kicker: `ROUND ${game.roundNumber} WON`,
        title: playerIsUs ? 'U.S. ROUND VICTORY' : 'GERMAN ROUND VICTORY',
        subtitle: `${scoreText} — Stroll the battlefield or advance to Round ${game.roundNumber + 1}!`,
        tone: 'victory',
        primaryLabel: `NEXT ROUND (${game.roundNumber + 1}) [ENTER]`,
        onPrimary: () => {
          clearEndSplash();
          game.roundNumber += 1;
          startRound();
          requestPointerLockSafe();
        },
        secondaryLabel: 'RETRY ROUND [F]',
        secondaryKey: 'KeyF',
        onSecondary: () => {
          if (game.lastRoundWinner === 'allies') game.alliesScore = Math.max(0, game.alliesScore - 1);
          else if (game.lastRoundWinner === 'central') game.centralScore = Math.max(0, game.centralScore - 1);
          clearEndSplash();
          startRound();
          requestPointerLockSafe();
        },
        isPostgame: false,
      });
    } else {
      enterFreeWalkSplash({
        kicker: `ROUND ${game.roundNumber} LOST`,
        title: playerIsUs ? 'GERMAN ROUND VICTORY' : 'U.S. ROUND VICTORY',
        subtitle: `${scoreText} — Retry Round ${game.roundNumber} or continue to Round ${game.roundNumber + 1}`,
        tone: 'defeat',
        primaryLabel: `RETRY ROUND ${game.roundNumber} [ENTER]`,
        onPrimary: () => {
          if (game.lastRoundWinner === 'allies') game.alliesScore = Math.max(0, game.alliesScore - 1);
          else if (game.lastRoundWinner === 'central') game.centralScore = Math.max(0, game.centralScore - 1);
          clearEndSplash();
          startRound();
          requestPointerLockSafe();
        },
        secondaryLabel: `NEXT ROUND (${game.roundNumber + 1}) [N]`,
        secondaryKey: 'KeyN',
        onSecondary: () => {
          clearEndSplash();
          game.roundNumber += 1;
          startRound();
          requestPointerLockSafe();
        },
        isPostgame: false,
      });
    }
  }
}

// =========================================================
// PLAYER SHOOTING, DIGGING, GRENADE THROW/RE-THROW, & RATIONS
// =========================================================
function firePlayerWeapon() {
  if (game.mode !== 'playing' || !player.alive) return;
  if (game.smokingTimer > 0) return; // Finish your 10-second cigarette first!
  // Allow digging with the shovel even during the brief pre-round countdown!
  if (game.phase !== 'live' && weapons.state.current !== 'shovel') return;

  if (weapons.state.current === 'hmg' && !player.mountedMg) {
    return;
  }

  const fired = weapons.tryFire(player.mountedMg);
  if (!fired) return;

  // Handle Entrenching Shovel dig swing!
  if (fired.isShovel) {
    if (game.scenario === 'dday') {
      const sp = player.position.clone().add(new THREE.Vector3(0, 0.25, 0));
      effects.spawnImpact(sp, new THREE.Vector3(0, 1, 0), 'dirt');
      return;
    }
    const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const res = world.performShovelDig(player.position, lookDir, effects);
    player.addExplosionShake(0.14);

    if (res.type === 'tunnel_advanced') {
      if (res.breakthrough) {
        hud.showCallout(
          'FORWARD SAP COMPLETE! Step onto the mid-field foxhole firing step (or jump out with Space)!'
        );
      } else {
        hud.showCallout(
          `Forward sap dug further (${res.pct}% to mid-No Man's Land • ${world.getExpansionMeters()}m dug)`
        );
      }
    } else if (res.type === 'expanded') {
      if (res.unlockedBay) {
        hud.showCallout('Trench widened! New flanking firing embrasure unlocked!');
      } else if (res.zone.startsWith('alcove')) {
        hud.showCallout('Rear foxhole dug deeper for blast shelter!');
      } else {
        hud.showCallout(`Trench expanded! (+${world.getExpansionMeters()}m total)`);
      }
    } else if (res.type === 'berm_built') {
      hud.showCallout('Piled fresh earth berm onto your parapet!');
    } else if (res.type === 'berm_raised') {
      hud.showCallout('Reinforced earth cover higher!');
    }
    return;
  }

  // Handle WW2 M1A1 Bazooka Rocket Launch on D-Day Omaha Beach!
  if (fired.isRocket) {
    const { spec, muzzleWorld, spread } = fired;
    game.stats.shotsFired += 1;
    player.addRecoil(spec.recoilPitch, spec.recoilYaw, 0.24);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    if (spread > 0) {
      dir.x += (Math.random() - 0.5) * 2 * spread;
      dir.y += (Math.random() - 0.5) * 2 * spread;
      dir.z += (Math.random() - 0.5) * 2 * spread;
      dir.normalize();
    }
    ddayManager.launchPlayerRocket(muzzleWorld, dir);
    return;
  }

  const { spec, muzzleWorld, spread } = fired;
  game.stats.shotsFired += 1;
  // Prone stance gives steadier recoil & tighter aim; tripod-mounted HMG uses light crisp shake!
  const proneMult = THREE.MathUtils.lerp(1.0, 0.66, player.proneAmount);
  const effectiveSpread = spread * proneMult;
  const shakeAmt = spec.id === 'hmg' ? 0.032 : 0.14;
  player.addRecoil(spec.recoilPitch * proneMult, spec.recoilYaw * proneMult, shakeAmt);

  // Build ray straight from camera center + spread
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  if (effectiveSpread > 0) {
    dir.x += (Math.random() - 0.5) * 2 * effectiveSpread;
    dir.y += (Math.random() - 0.5) * 2 * effectiveSpread;
    dir.z += (Math.random() - 0.5) * 2 * effectiveSpread;
    dir.normalize();
  }

  const origin = camera.position.clone();
  raycaster.set(origin, dir);
  raycaster.far = 90;

  // 1. Check solid world geometry first so bullets never pass through sandbags, hedgehogs, or concrete bunkers
  const worldHits = raycaster.intersectObjects(getActiveSolidColliders(), false);
  let closestDist = worldHits.length > 0 ? worldHits[0].distance : 90;
  let worldHit = worldHits.length > 0 ? worldHits[0] : null;

  // 2. Check active enemy hitboxes (works for BOTH 2v2 Duel and MG Wave Defense!)
  const enemyHitboxes = [];
  for (const e of getActiveEnemyList()) {
    if (e.alive) enemyHitboxes.push(...e.hitboxes);
  }
  const enemyHits = raycaster.intersectObjects(enemyHitboxes, false);

  let hitEnemy = null;
  for (const h of enemyHits) {
    if (h.object.userData.active && h.distance < closestDist) {
      hitEnemy = h;
      closestDist = h.distance;
      break;
    }
  }

  const impactPoint = origin.clone().addScaledVector(dir, closestDist);
  effects.spawnTracer(muzzleWorld, impactPoint, false);

  if (hitEnemy) {
    const victim = hitEnemy.object.userData.soldier;
    const part = hitEnemy.object.userData.part;
    const isHead = part === 'head';
    const dmg = isHead ? spec.headDamage : spec.bodyDamage;

    game.stats.shotsHit += 1;
    const res = victim.takeDamage(dmg, part, effects);
    effects.spawnImpact(hitEnemy.point, dir.clone().negate(), 'blood');
    hud.showHitmarker(isHead);

    if (isHead) {
      sound.playHeadshotPing();
      game.stats.headshots += 1;
    } else {
      sound.playBodyHit();
    }

    if (res.killed) {
      game.stats.playerKills += 1;
      hud.addKillFeed('You', getPlayerTeam(), victim.shortName, victim.team, isHead ? 'HEADSHOT' : '');
      checkRoundOutcome();
    } else {
      aiManager.notifySuppression(hitEnemy.point, getPlayerTeam());
    }
  } else if (worldHit) {
    const surface = worldHit.object.userData.surface || 'sandbag';
    effects.spawnImpact(worldHit.point, worldHit.face?.normal, surface);
    if (worldHit.distance < 12) {
      sound.playImpactThud(surface);
    }
    if (worldHit.object.userData.mine && worldHit.object.userData.mine.armed) {
      hud.showHitmarker(false);
      detonateMine(worldHit.object.userData.mine, 'player');
      hud.showCallout('Line mine detonated in No Man\'s Land!');
    }
    if (worldHit.object.userData.destructible) {
      const structDmg = spec.id === 'hmg' ? 45 : spec.id === 'rifle' ? 38 : spec.id === 'smg' ? 14 : 22;
      const destroyed = world.damageDestructible(
        worldHit.object.userData.destructible,
        structDmg,
        worldHit.point,
        effects,
        sound
      );
      if (destroyed) {
        hud.showCallout(`${worldHit.object.userData.destructible.label} destroyed!`);
      }
    }
    aiManager.notifySuppression(worldHit.point, getPlayerTeam());
  }
}

// [E] or [F]: Priority 1 = Throw live grenade out of trench! Priority 2 = Smoke ration cigarette!
function handleInteract() {
  if (game.mode !== 'playing' || !player.alive) return;

  const nearThrow = effects.getThrowableGrenadeNear(player.position, GRENADE.RETHROW_REACH);
  if (nearThrow) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    const dir = forward.clone();
    if (dir.z > 0.25) {
      dir.set(dir.x * 0.5, 0.35, -0.9).normalize();
    }
    const velocity = dir.multiplyScalar(GRENADE.THROW_SPEED * 1.05);
    velocity.y = Math.max(velocity.y + GRENADE.THROW_SPEED * 0.34, 9.2);

    const origin = camera.position.clone().addScaledVector(forward, 0.5);
    effects.rethrowGrenade(nearThrow.grenade, origin, velocity, 'player', getPlayerTeam());
    game.smokingTimer = 0; // Drop cigarette to hurl live grenade out!
    weapons.triggerThrowAnim();
    sound.playGrenadeThrow();
    hud.showCallout('Tossed the live grenade back out across the wire!');
    return;
  }

  // 1A. On D-Day Omaha Beach: [E] dismounts/mans Bunker MG-42 OR plants Bangalore Torpedo on seawall wire!
  if (game.scenario === 'dday') {
    if (player.mountedMg) {
      player.dismountMg(false);
      weapons.switchWeapon(weapons.state.primaryId);
      return;
    }
    const nearWire = ddayManager.getNearbyBreachWire(player.position);
    if (nearWire) {
      ddayManager.breachWire(nearWire, true);
      player.addExplosionShake(0.85);
      return;
    }
    const nearNest = ddayManager.getNearbyMgNest(player.position, 2.75);
    if (nearNest) {
      player.mountMg(nearNest);
      weapons.switchWeapon('hmg');
      sound.playImpactThud('metal');
      return;
    }
    return;
  }

  // 1B. In MG Wave Defense: dismount currently manned MG, OR hop onto a nearby mounted MG gun platform!
  if (game.scenario === 'defense') {
    if (player.mountedMg) {
      player.dismountMg(false);
      weapons.switchWeapon('revolver');
      return;
    }
    const nearNest = world.getNearbyMgNest(player.position, 2.55);
    if (nearNest) {
      game.smokingTimer = 0;
      player.mountMg(nearNest);
      weapons.switchWeapon('hmg');
      sound.playImpactThud('metal');
      return;
    }
  }

  // 2. Light a 1917 Lucky Strike (U.S.) or Eckstein No. 5 (German) cigarette ration (10-second smoke!)
  if (
    world.isNearAlliedCigarettes(player.position) &&
    game.cigsLeft > 0 &&
    game.smokingTimer <= 0 &&
    game.smokeCooldown <= 0
  ) {
    game.cigsLeft -= 1;
    game.smokingTimer = game.smokingDuration;
    game.smokeWispTimer = 0.25;
    game.smokeDragTimer = 3.2;
    weapons.setAds(false);
    weapons.state.reloading = false;
    sound.playSmokeCigarette();
    const cigName = getPlayerFaction().cigName;
    if (allySoldier.alive) {
      hud.showCallout(`Lit a ${cigName} (10s smoke) • ${allySoldier.shortName}: "Save me one!"`);
    } else {
      hud.showCallout(`Lit a ${cigName} ration — taking 10s to steady nerves...`);
    }
  }
}

function throwPlayerGrenade() {
  if (game.mode !== 'playing' || game.phase !== 'live' || !player.alive) return;
  if (!weapons.tryThrowGrenade()) return;

  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  const velocity = forward.clone().multiplyScalar(GRENADE.THROW_SPEED);
  velocity.y += GRENADE.THROW_SPEED * GRENADE.THROW_UP_BIAS;

  const origin = camera.position.clone().addScaledVector(forward, 0.55);
  effects.spawnGrenade({
    origin,
    velocity,
    ownerId: 'player',
    team: getPlayerFaction().grenadeModelTeam,
    onExplode: handleGrenadeExplosion,
  });
}

function blowTrenchWhistle() {
  if (game.mode !== 'playing' || game.phase !== 'live' || !player.alive) return;
  if (game.scenario === 'defense') return; // In Defense mode, trenchmate holds the flank parapet!
  if (game.whistleCooldown > 0) return;

  game.whistleCooldown = 9.0;
  sound.playTrenchWhistle();
  if (game.scenario === 'dday') {
    ddayManager.rallySquad();
    return;
  }
  const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const lookX = THREE.MathUtils.clamp(player.position.x + lookDir.x * 26, -7.5, 7.5);
  aiManager.triggerAllyWhistle(lookX);
}

// =========================================================
// INPUT & POINTER LOCK CONTROLS
// =========================================================
function requestPointerLockSafe() {
  if (canvas.requestPointerLock) {
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // ignore sandbox/browser rejection
    }
  }
}

function exitPointerLockSafe() {
  if (document.pointerLockElement && document.exitPointerLock) {
    document.exitPointerLock();
  }
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (
    !locked &&
    game.mode === 'playing' &&
    !game.chatOpen &&
    !game.satchelOpen &&
    !game.coopOpen &&
    !isEndSplashActive()
  ) {
    game.mode = 'paused';
    game.holdingInteract = false;
    isMouseDown = false;
    weapons.setAds(false);
    hud.setScreen('paused');
  }
});

canvas.addEventListener('mousedown', (e) => {
  if (game.mode !== 'playing' || game.chatOpen || game.satchelOpen || game.coopOpen) return;
  if (isEndSplashActive() && !player.alive) return; // Keep cursor free when KIA so Retry/Menu clicks are effortless
  sound.ensureContext();
  if (document.pointerLockElement !== canvas) {
    requestPointerLockSafe();
    return;
  }
  if (isEndSplashActive()) return; // Free-walk look mode: don't fire guns while exploring post-round!
  if (e.button === 0) {
    isMouseDown = true;
    if (game.scenario !== 'campaign' || weapons.state.current !== 'sapper') {
      firePlayerWeapon();
    }
  } else if (e.button === 2) {
    if (game.smokingTimer <= 0) weapons.setAds(true);
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    isMouseDown = false;
  } else if (e.button === 2) {
    weapons.setAds(false);
  }
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (game.mode !== 'playing') return;
  if (document.pointerLockElement !== canvas) return;
  player.onMouseMove(e.movementX, e.movementY, weapons.state.adsAmount);
});

window.addEventListener('wheel', (e) => {
  if (game.mode !== 'playing' || !player.alive) return;
  if (Math.abs(e.deltaY) > 6) {
    if (game.scenario === 'defense') {
      if (player.mountedMg) {
        player.dismountMg(false);
        weapons.switchWeapon(e.deltaY > 0 ? 'revolver' : 'shovel');
      } else {
        weapons.switchWeapon(weapons.state.current === 'revolver' ? 'shovel' : 'revolver');
      }
      return;
    }
    if (player.mountedMg) {
      player.dismountMg(false);
      weapons.switchWeapon(weapons.state.primaryId);
      return;
    }
    const thirdSlot = game.scenario === 'dday' && game.factionId === 'us' ? 'bazooka' : 'shovel';
    weapons.toggleWeapon(e.deltaY > 0 ? 1 : -1, thirdSlot);
  }
});

window.addEventListener('keydown', (e) => {
  const code = e.code;

  // Handle open Proximity Chat input box cleanly without moving the player!
  if (game.chatOpen) {
    if (code === 'Enter') {
      e.preventDefault();
      const text = hud.el.proxChatInput.value;
      closeProximityChat(true);
      campaignManager.sendPlayerProximityChat(text, player.position);
      if (text && text.trim()) multiplayer.broadcastChat(text.trim());
    } else if (code === 'Escape') {
      e.preventDefault();
      closeProximityChat(true);
    }
    return;
  }

  if (game.coopOpen) {
    if (code === 'Escape') {
      e.preventDefault();
      toggleCoopModal();
    }
    return;
  }

  if (game.satchelOpen) {
    if (code === 'KeyJ' || code === 'Tab' || code === 'Escape') {
      e.preventDefault();
      toggleSatchel();
    }
    return;
  }

  if (code === 'KeyW' || code === 'ArrowUp') player.keys.forward = true;
  if (code === 'KeyS' || code === 'ArrowDown') player.keys.backward = true;
  if (code === 'KeyA' || code === 'ArrowLeft') player.keys.left = true;
  if (code === 'KeyD' || code === 'ArrowRight') player.keys.right = true;
  if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'ControlLeft') {
    player.keys.crouchHold = true;
  }

  if (game.mode !== 'playing') return;

  // End-of-round & post-game splash shortcuts (only alive players can walk/jump/crouch freely!)
  if (isEndSplashActive()) {
    if (code === 'Enter' && game.splashPrimaryAction) {
      e.preventDefault();
      game.splashPrimaryAction();
      return;
    }
    if (code === game.splashSecondaryKey && game.splashSecondaryAction) {
      e.preventDefault();
      game.splashSecondaryAction();
      return;
    }
    if (player.alive) {
      if (code === 'Space') {
        e.preventDefault();
        player.jump(sound);
        return;
      }
      if (code === 'KeyC') {
        player.toggleCrouch();
        return;
      }
      if (code === 'KeyZ' || code === 'KeyX') {
        player.toggleProne();
        return;
      }
    }
    return;
  }

  // Main Campaign specific Big Walk controls (Proximity Chat, Voice Hail, Call Over, Satchel, Hold E to Defuse!)
  if (game.scenario === 'campaign') {
    if (code === 'KeyT') {
      e.preventDefault();
      openProximityChat();
      return;
    }
    if (code === 'KeyJ' || code === 'Tab') {
      e.preventDefault();
      toggleSatchel();
      return;
    }
    if (code === 'KeyP') {
      e.preventDefault();
      toggleCoopModal();
      return;
    }
    if (code === 'KeyM') {
      e.preventDefault();
      multiplayer.toggleMicrophone().then((live) => {
        hud.showCallout(live ? '3D Spatial Microphone LIVE — friends nearby hear your voice!' : 'Microphone muted.');
      });
      return;
    }
    if (code === 'KeyV' && player.alive) {
      campaignManager.triggerVoiceHail(player.position, camera);
      return;
    }
    if (code === 'KeyH' && player.alive) {
      campaignManager.triggerCallOver(player.position);
      return;
    }
    if (code === 'KeyE' || code === 'KeyF') {
      game.holdingInteract = true;
      if (!e.repeat && player.alive) {
        const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const res = campaignManager.tryTapInteract(player.position, lookDir);
        if (res && res.type === 'extract') {
          const counts = campaignManager.getTrinketCategoryCounts();
          const allDone =
            campaignManager.minesDefused >= campaignManager.mines.length &&
            campaignManager.collectedIds.size >= campaignManager.trinkets.length;
          const statsHtml =
            `<span>MINES <b>${campaignManager.minesDefused}/${campaignManager.mines.length}</b></span>` +
            `<span>WATCHES <b>${counts.watch}/4</b></span>` +
            `<span>CIGARS <b>${counts.cigar}/4</b></span>` +
            `<span>GOLD <b>${counts.gold}/4</b></span>` +
            `<span>HAUL <b>${campaignManager.totalGoldValue} ₣</b></span>`;
          enterFreeWalkSplash({
            kicker: allDone ? 'SECTOR 100% CLEARED' : 'WALKING PATROL TALLY',
            title: `${getPlayerFaction().shortLabel} PATROL COMPLETE`,
            subtitle: 'Keep strolling the quiet valley, start a fresh patrol, or return to menu',
            tone: 'victory',
            statsHtml,
            primaryLabel: 'PLAY AGAIN [ENTER]',
            onPrimary: () => startMatch(),
            secondaryLabel: 'KEEP WALKING [F]',
            secondaryKey: 'KeyF',
            onSecondary: () => {
              clearEndSplash();
              game.phase = 'live';
              player.freeRoam = false;
              requestPointerLockSafe();
            },
            isPostgame: true,
          });
        }
      }
      return;
    }
    if (code === 'Digit1' && player.alive) {
      weapons.switchWeapon('sapper');
      return;
    }
  }

  if (code === 'KeyC') {
    if (player.mountedMg) {
      player.dismountMg(true);
      weapons.switchWeapon(game.scenario === 'dday' ? weapons.state.primaryId : 'revolver');
    } else {
      player.toggleCrouch();
    }
  } else if (code === 'KeyZ' || code === 'KeyX') {
    if (player.mountedMg) {
      player.dismountMg(true);
      weapons.switchWeapon(game.scenario === 'dday' ? weapons.state.primaryId : 'revolver');
    }
    player.toggleProne();
  } else if (code === 'KeyR' && player.alive) {
    weapons.startReload();
  } else if (code === 'Digit1' && player.alive) {
    if (game.scenario === 'defense') {
      if (!player.mountedMg) {
        const nearNest = world.getNearbyMgNest(player.position, 2.75);
        if (nearNest) {
          game.smokingTimer = 0;
          player.mountMg(nearNest);
          weapons.switchWeapon('hmg');
          sound.playImpactThud('metal');
        } else {
          hud.showCallout('Step up to a mounted MG gun platform on the parapet and press [E]!');
        }
      }
    } else {
      if (player.mountedMg) player.dismountMg(false);
      weapons.switchPrimary();
    }
  } else if (code === 'Digit2' && player.alive) {
    if (player.mountedMg) player.dismountMg(false);
    weapons.switchWeapon('revolver');
  } else if (code === 'Digit3' && player.alive) {
    if (player.mountedMg) player.dismountMg(false);
    if (game.scenario === 'dday' && game.factionId === 'us') {
      weapons.switchWeapon('bazooka');
    } else {
      weapons.switchWeapon('shovel');
    }
  } else if (code === 'Digit4' && player.alive) {
    if (game.scenario === 'dday' && game.factionId === 'us') {
      if (player.mountedMg) player.dismountMg(false);
      weapons.switchWeapon('bazooka');
    }
  } else if (code === 'KeyQ' && player.alive) {
    if (game.scenario === 'defense') {
      if (player.mountedMg) {
        player.dismountMg(false);
        weapons.switchWeapon('revolver');
      } else {
        weapons.switchWeapon(weapons.state.current === 'revolver' ? 'shovel' : 'revolver');
      }
    } else {
      if (player.mountedMg) player.dismountMg(false);
      weapons.switchWeapon(weapons.state.current === weapons.state.primaryId ? 'revolver' : weapons.state.primaryId);
    }
  } else if (code === 'KeyG' && player.alive) {
    throwPlayerGrenade();
  } else if ((code === 'KeyE' || code === 'KeyF') && player.alive) {
    handleInteract();
  } else if (code === 'KeyV' && player.alive) {
    blowTrenchWhistle();
  } else if (code === 'Space') {
    e.preventDefault();
    if (player.alive) {
      if (player.mountedMg) {
        player.dismountMg(false);
        weapons.switchWeapon(game.scenario === 'dday' ? weapons.state.primaryId : 'revolver');
      } else {
        player.jump(sound);
      }
    }
  }
});

window.addEventListener('keyup', (e) => {
  const code = e.code;
  if (code === 'KeyW' || code === 'ArrowUp') player.keys.forward = false;
  if (code === 'KeyS' || code === 'ArrowDown') player.keys.backward = false;
  if (code === 'KeyA' || code === 'ArrowLeft') player.keys.left = false;
  if (code === 'KeyD' || code === 'ArrowRight') player.keys.right = false;
  if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'ControlLeft') {
    player.keys.crouchHold = false;
  }
  if (code === 'KeyE' || code === 'KeyF') {
    game.holdingInteract = false;
  }
});

document.getElementById('btn-close-satchel').addEventListener('click', () => {
  if (game.satchelOpen) toggleSatchel();
});

// WebRTC Co-Op Proximity Room Modal Wiring
const coopNameInput = document.getElementById('coop-name-input');
const coopCodeInput = document.getElementById('coop-code-input');
document.getElementById('btn-coop-host').addEventListener('click', () => {
  sound.ensureContext();
  multiplayer.hostRoom(coopNameInput.value, game.factionId);
});
document.getElementById('btn-coop-join').addEventListener('click', () => {
  sound.ensureContext();
  multiplayer.joinRoom(coopCodeInput.value, coopNameInput.value, game.factionId);
});
document.getElementById('btn-coop-mic').addEventListener('click', () => {
  sound.ensureContext();
  multiplayer.toggleMicrophone();
});
document.getElementById('btn-coop-copy').addEventListener('click', () => {
  const url = multiplayer.getShareUrl();
  if (url && navigator.clipboard) {
    navigator.clipboard.writeText(url).catch(() => {});
    hud.showCallout(`Copied invite link! (${url})`);
  }
});
document.getElementById('btn-coop-leave').addEventListener('click', () => {
  multiplayer.disconnect();
});
document.getElementById('btn-close-coop').addEventListener('click', () => {
  if (game.coopOpen) toggleCoopModal();
});

// If opened with ?room=XXXX invite link, automatically pre-select Main Campaign & fill room code!
{
  const params = new URLSearchParams(window.location.search);
  const inviteRoom = params.get('room');
  if (inviteRoom) {
    coopCodeInput.value = inviteRoom.toUpperCase().slice(0, 6);
    setTimeout(() => {
      selectScenario('campaign');
      hud.showCallout(`Co-Op invite room ${coopCodeInput.value} detected! Start Patrol & press [P] to join!`);
    }, 100);
  }
}

// =========================================================
// MENU BUTTONS & SETTINGS WIRING
// =========================================================
document.querySelectorAll('.diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.diff-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    game.difficultyKey = btn.dataset.diff;
  });
});

function selectScenario(mode) {
  game.scenario =
    mode === 'defense'
      ? 'defense'
      : mode === 'campaign'
        ? 'campaign'
        : mode === 'dday'
          ? 'dday'
          : 'duel';
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === game.scenario);
  });
  const classGrp = document.getElementById('menu-class-group');
  if (classGrp) classGrp.classList.toggle('hidden', game.scenario !== 'duel' && game.scenario !== 'dday');
  const startBtn = document.getElementById('btn-start');
  if (startBtn) {
    startBtn.textContent =
      game.scenario === 'campaign'
        ? 'BEGIN WALKING PATROL'
        : game.scenario === 'defense'
          ? 'MAN THE HEAVY MG'
          : game.scenario === 'dday'
            ? game.factionId === 'german'
              ? 'DEFEND ATLANTIC WALL'
              : 'STORM OMAHA BEACH'
            : 'ENTER THE TRENCH';
  }
  const hint = document.getElementById('menu-mode-hint');
  if (hint) {
    hint.textContent =
      game.scenario === 'campaign'
        ? 'Big Walk–inspired exploration • Spatial proximity chat, slow mine defusal & WW1 trinkets!'
        : game.scenario === 'defense'
          ? `Hold your trench with a mounted ${getPlayerFaction().hmgName} against 5 enemy assault waves!`
          : game.scenario === 'dday'
            ? 'WW2 Normandy Beach Landing • Higgins LCVP boats, Czech Hedgehogs, Bangalore seawall breach & Concrete Bunkers!'
            : '2v2 Best-of-5 trench skirmish • Rifles, SMG, Dual Sap Tunnels & Over The Top';
  }
  const briefHead = document.getElementById('dod-brief-head');
  const briefCopy = document.getElementById('dod-brief-copy');
  if (briefHead && briefCopy) {
    if (game.scenario === 'campaign') {
      briefHead.textContent = 'MAIN CAMPAIGN • THE QUIET SECTOR (1917)';
      briefCopy.innerHTML =
        'Stroll across a misty Flanders valley alongside wandering companions in <b>spatial proximity chat</b> (<b>V</b> hail, <b>H</b> call over, <b>T</b> speak). Tread carefully around 10 unexploded mines — crouch (<b>C</b>) and <b>hold E</b> to slowly unscrew their fuses — while hunting hidden <b>rare watches</b>, <b>fine cigars</b>, and <b>Euro gold</b> across ruined chapels, bunkers, and windmills.';
    } else if (game.scenario === 'defense') {
      briefHead.textContent = 'MG WAVE DEFENSE • HOLD THE LINE';
      briefCopy.innerHTML =
        `Man elevated tripod-mounted <b>${getPlayerFaction().hmgName}</b> emplacements across 5 escalating Over-The-Top waves. Manage water-jacket heat, use <b>E</b> to toss incoming grenades back out or dismount when breachers vault your sandbags, and hold the line with your trenchmate.`;
    } else if (game.scenario === 'dday') {
      briefHead.textContent = 'JUNE 6, 1944 • OMAHA BEACH (DOG GREEN)';
      briefCopy.innerHTML =
        game.factionId === 'german'
          ? 'Man the usable <b>Bunker MG-42 [E]</b> inside Concrete Bunker <b>WN-62 East</b> and repel an invasion of <b>50 American attackers</b> pouring off Higgins crafts! Watch for shoulder-fired <b>U.S. Bunker Busters</b> that can blast your concrete bunker wide open!'
          : 'Drop off a <b>Higgins LCVP landing craft</b> into the Normandy surf alongside 3 Allied squadmates. Dash between <b>Czech Hedgehogs</b>, whip out your shoulder-fired <b>WW2 M1A1 Bazooka [3]</b> to shatter both <b>Concrete Bunkers WN-62</b>, blow seawall wire with <b>Bangalores [E]</b>, and storm the bluffs!';
    } else {
      briefHead.textContent = 'SECTOR 4B • 2v2 TRENCH WARFARE';
      briefCopy.innerHTML =
        'Hold your forward trench alongside <b>Cpl. Davies</b> against two entrenched marksmen across 26 meters of shell craters, barbed wire, and <b>line mines</b>. <b>Both sides</b> can excavate flat <b>Forward Sap tunnels</b> emerging just a few feet apart in No Man\'s Land — dig yours with <b>[3]</b>, rally Over The Top (<b>V</b>), or toss grenades out (<b>E</b>).';
    }
  }
}

document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectScenario(btn.dataset.mode));
});

function selectFaction(factionId) {
  if (!FACTIONS[factionId]) return;
  game.factionId = factionId;
  document.querySelectorAll('.faction-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.faction === factionId);
  });
  spawnSquadForFaction(factionId);
  aiManager.setSoldiers({ ally: allySoldier, enemies });
  aiManager.resetForRound(DIFFICULTIES[game.difficultyKey], 3.2);
  selectScenario(game.scenario);
}

document.querySelectorAll('.faction-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectFaction(btn.dataset.faction));
});

function selectClass(classId) {
  if (!CLASSES[classId]) return;
  game.classId = classId;
  document.querySelectorAll('.class-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.class === classId);
  });
  const hint = document.getElementById('menu-class-hint');
  if (hint) hint.textContent = CLASSES[classId].desc;
  if (game.scenario !== 'defense') {
    weapons.setClass(classId, game.mode === 'paused' || game.mode === 'playing');
  }
}

document.querySelectorAll('.class-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectClass(btn.dataset.class));
});

document.getElementById('btn-start').addEventListener('click', startMatch);
document.getElementById('btn-play-again').addEventListener('click', startMatch);

document.getElementById('btn-resume').addEventListener('click', () => {
  if (document.activeElement && document.activeElement.blur) {
    document.activeElement.blur();
  }
  game.mode = 'playing';
  hud.setScreen('playing');
  requestPointerLockSafe();
});

document.getElementById('btn-restart').addEventListener('click', startMatch);

function returnToMainMenu() {
  game.mode = 'menu';
  closeCampaignModals();
  multiplayer.disconnect();
  game.holdingInteract = false;
  player.dismountMg(false);
  campaignManager.stop();
  ddayManager.stop();
  effects.setCustomFloorFn(null);
  world.worldGroup.visible = true;
  world.setDefenseMode(false);
  applyAtmosphereForMode('combat');
  defenseManager.disposePool();
  allySoldier.root.visible = true;
  enemy1.root.visible = true;
  enemy2.root.visible = true;
  aiManager.resetForRound(DIFFICULTIES[game.difficultyKey], 3.2);
  hud.hideRoundBanner();
  hud.setScreen('menu');
  exitPointerLockSafe();
}

document.getElementById('btn-mainmenu').addEventListener('click', returnToMainMenu);
document.getElementById('btn-end-menu').addEventListener('click', returnToMainMenu);

// Interactive Free-Walk Splash Screen Buttons (Retry / Next Round / Next Wave / Main Menu)
document.getElementById('btn-splash-primary').addEventListener('click', (e) => {
  e.stopPropagation();
  e.currentTarget.blur();
  if (game.splashPrimaryAction) game.splashPrimaryAction();
});
document.getElementById('btn-splash-secondary').addEventListener('click', (e) => {
  e.stopPropagation();
  e.currentTarget.blur();
  if (game.splashSecondaryAction) game.splashSecondaryAction();
});
document.getElementById('btn-splash-menu').addEventListener('click', (e) => {
  e.stopPropagation();
  e.currentTarget.blur();
  clearEndSplash();
  returnToMainMenu();
});

document.getElementById('opt-sens').addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  player.sensitivity = 0.0021 * val;
  const menuSens = document.getElementById('menu-opt-sens');
  if (menuSens) menuSens.value = e.target.value;
});

document.getElementById('opt-vol').addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  sound.setVolume(val);
  const menuVol = document.getElementById('menu-opt-vol');
  if (menuVol) menuVol.value = e.target.value;
});

// Start-screen Field Manual & Options panel toggles (Source-style menu navigation)
const panelBrief = document.getElementById('dod-panel-brief');
const panelManual = document.getElementById('dod-panel-manual');
const panelOptions = document.getElementById('dod-panel-options');
const btnManual = document.getElementById('btn-toggle-manual');
const btnOptions = document.getElementById('btn-toggle-options');
let activeMenuTab = 'brief';

function setMenuPanel(tab) {
  activeMenuTab = activeMenuTab === tab ? 'brief' : tab;
  panelBrief.classList.toggle('hidden', activeMenuTab !== 'brief');
  panelManual.classList.toggle('hidden', activeMenuTab !== 'manual');
  panelOptions.classList.toggle('hidden', activeMenuTab !== 'options');
  btnManual.classList.toggle('active-tab', activeMenuTab === 'manual');
  btnOptions.classList.toggle('active-tab', activeMenuTab === 'options');
}

btnManual.addEventListener('click', () => setMenuPanel('manual'));
btnOptions.addEventListener('click', () => setMenuPanel('options'));

document.getElementById('menu-opt-sens').addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  player.sensitivity = 0.0021 * val;
  document.getElementById('opt-sens').value = e.target.value;
});

document.getElementById('menu-opt-vol').addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  sound.setVolume(val);
  document.getElementById('opt-vol').value = e.target.value;
});

// Position soldiers cleanly for the animated title screen backdrop!
aiManager.resetForRound(DIFFICULTIES.veteran, 3.2);
hud.setScreen('menu');

// =========================================================
// MAIN ANIMATION LOOP
// =========================================================
let lastTime = performance.now();
let elapsed = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;

  // Ambient world updates (only in WW1 combat modes or title screen)
  if ((game.scenario !== 'campaign' && game.scenario !== 'dday') || game.mode === 'menu' || game.mode === 'ended') {
    world.update(dt, elapsed, () => {
      if (game.mode === 'playing' && game.scenario !== 'campaign' && game.scenario !== 'dday') {
        sound.playDistantArtillery();
      }
    });
  }

  if (game.mode === 'menu' || game.mode === 'ended') {
    // Atmospheric cinematic orbit camera panning over No Man's Land between the two trenches!
    weapons.root.visible = false;
    const sweep = Math.sin(elapsed * 0.22);
    camera.position.set(sweep * 10.5, 2.8 + Math.sin(elapsed * 0.4) * 0.35, 11.2);
    camera.lookAt(sweep * -3.5, 0.2, -11.5);
    camera.fov = 58;
    camera.updateProjectionMatrix();
    aiManager.update(dt, player, false);
    effects.update(dt);
    renderScene();
    return;
  }

  if (game.mode === 'paused') {
    renderScene();
    return;
  }

  // =========================================================
  // MAIN CAMPAIGN LOOP (BIG WALK EXPLORATION + PROX CHAT + MINES + TRINKETS)
  // =========================================================
  if (game.scenario === 'campaign') {
    if (game.campaignBannerTimer > 0) {
      game.campaignBannerTimer -= dt;
      if (game.campaignBannerTimer <= 0) hud.hideRoundBanner();
    }
    const moveFactor = player.update(dt, weapons, null, elapsed, null, campaignManager);
    const campaignInfo = campaignManager.update(
      dt,
      elapsed,
      player,
      camera,
      game.holdingInteract && !game.chatOpen && !game.satchelOpen && !game.coopOpen
    );
    const mpFrame = multiplayer.update(dt, player, camera);
    if (campaignInfo && mpFrame) {
      if (mpFrame.remoteBubbles.length > 0) {
        campaignInfo.bubbles = [...campaignInfo.bubbles, ...mpFrame.remoteBubbles];
      }
      if (mpFrame.remoteEarshot.length > 0) {
        campaignInfo.inEarshot = [...mpFrame.remoteEarshot, ...campaignInfo.inEarshot];
      }
    }
    weapons.update(dt, moveFactor, player.alive, player.proneAmount, null, null, {
      playerYaw: player.yaw,
      isDefusing: campaignInfo ? campaignInfo.isDefusing : false,
      nearestTrinketDist: campaignInfo ? campaignInfo.nearestTrinketDist : 99,
    });
    effects.update(dt);

    hud.update(dt, {
      player,
      weapons,
      ally: allySoldier,
      enemies,
      allyStatus: 'PATROLLING VALLEY',
      alliesScore: 0,
      centralScore: 0,
      roundNumber: 1,
      grenadeDanger: false,
      throwableGrenade: null,
      interactPrompt: campaignInfo ? campaignInfo.prompt : null,
      whistleCooldown: 0,
      allyOverTheTop: false,
      trenchExpandedM: 0,
      faction: getPlayerFaction(),
      smokingTimer: 0,
      smokingDuration: 10,
      scenario: 'campaign',
      defenseInfo: null,
      campaignInfo,
    });

    renderScene();
    return;
  }

  // =========================================================
  // WW2 D-DAY BEACH LANDING LOOP (OMAHA BEACH, JUNE 6, 1944!)
  // =========================================================
  if (game.scenario === 'dday') {
    if (game.whistleCooldown > 0) game.whistleCooldown = Math.max(0, game.whistleCooldown - dt);

    if (game.phase === 'countdown') {
      game.phaseTimer -= dt;
      if (game.phaseTimer <= 0) {
        game.phase = 'live';
        hud.hideRoundBanner();
      }
    }

    const isLive = game.phase === 'live';
    if (isLive && isMouseDown && player.alive && weapons.getSpec().automatic) {
      firePlayerWeapon();
    }

    // Tick beach Teller mines (only trip while round is live so post-game free walk is safe!)
    for (const m of ddayManager.landmines) {
      if (!m.armed) continue;
      if (isLive && player.alive && m.triggeredTimer < 0) {
        const mDist = Math.hypot(player.position.x - m.pos.x, player.position.z - m.pos.z);
        if (mDist < MINES.TRIGGER_RADIUS && Math.abs(player.feetY - m.pos.y) < 0.75) {
          sound.playMineClick();
          m.triggeredTimer = 0.34;
          m.triggerOwner = 'mine';
          hud.showCallout('CLICK! Beach Teller mine tripped — MOVE!');
        }
      }
      if (m.triggeredTimer >= 0) {
        m.triggeredTimer -= dt;
        if (m.triggeredTimer <= 0) detonateMine(m, m.triggerOwner || 'mine');
      }
    }

    const moveFactor = player.update(dt, weapons, null, elapsed, null, null, ddayManager);
    if (weapons.state.current === 'hmg' && !player.mountedMg) {
      weapons.switchWeapon(weapons.state.primaryId);
    }
    weapons.update(dt, moveFactor, player.alive, player.proneAmount, null, player.mountedMg);
    ddayManager.update(dt, elapsed, player, isLive);
    effects.update(dt);

    const nearWire = ddayManager.getNearbyBreachWire(player.position);
    const nearMg = !player.mountedMg ? ddayManager.getNearbyMgNest(player.position, 2.75) : null;
    const interactPrompt =
      player.alive && !isEndSplashActive()
        ? nearWire
          ? { text: '[E] PLANT & DETONATE BANGALORE TORPEDO (BREACH SEAWALL WIRE!)', style: 'urgent' }
          : nearMg
            ? { text: `[E] MAN BUNKER MG-42 (${nearMg.label})`, style: 'shovel' }
            : null
        : null;
    const objState = ddayManager.getObjectiveState(player.position);

    hud.update(dt, {
      player,
      weapons,
      ally: allySoldier,
      enemies,
      allyStatus: 'ASSAULTING OMAHA',
      alliesScore: 0,
      centralScore: 0,
      roundNumber: 1,
      grenadeDanger: false,
      throwableGrenade: null,
      interactPrompt,
      whistleCooldown: game.whistleCooldown,
      allyOverTheTop: false,
      trenchExpandedM: 0,
      faction: getPlayerFaction(),
      smokingTimer: 0,
      smokingDuration: 10,
      scenario: 'dday',
      defenseInfo: null,
      campaignInfo: null,
      ddayInfo: {
        ...objState,
        kills: game.stats.playerKills + game.stats.allyKills,
        rampOpen: ddayManager.rampState === 'open',
      },
    });

    renderScene();
    return;
  }

  // Playing state: round phase progression
  if (game.whistleCooldown > 0) {
    game.whistleCooldown = Math.max(0, game.whistleCooldown - dt);
  }
  if (game.smokeCooldown > 0) {
    game.smokeCooldown = Math.max(0, game.smokeCooldown - dt);
  }

  // Tick active 10-second cigarette smoking break (gradual healing, ember smoke wisps & drags!)
  if (game.smokingTimer > 0) {
    if (!player.alive) {
      game.smokingTimer = 0;
    } else {
      game.smokingTimer = Math.max(0, game.smokingTimer - dt);
      player.heal(2.5 * dt); // +25 HP smoothly over the full 10 seconds + clears suppression

      game.smokeWispTimer -= dt;
      if (game.smokeWispTimer <= 0) {
        game.smokeWispTimer = 0.85;
        const emberPos = weapons.getCigEmberWorldPos();
        effects.spawnSmokePuff(emberPos, 0.24, 0xd4dade, 1.35);
      }

      game.smokeDragTimer -= dt;
      if (game.smokeDragTimer <= 0 && game.smokingTimer > 1.2) {
        game.smokeDragTimer = 3.2;
        sound.playSmokeExhale();
        const exhalePos = camera.position
          .clone()
          .addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), 0.35);
        effects.spawnSmokePuff(exhalePos, 0.42, 0xd8dfe2, 1.7);
      }

      if (game.smokingTimer <= 0) {
        game.smokeCooldown = 1.0;
        const cigName = getPlayerFaction().cigName;
        hud.showCallout(`Finished your ${cigName} — nerves steadied!`);
      }
    }
  }

  if (game.phase === 'countdown') {
    game.phaseTimer -= dt;
    if (game.phaseTimer <= 0) {
      game.phase = 'live';
      hud.hideRoundBanner();
      sound.playTrenchWhistle();
      if (game.scenario === 'defense') {
        hud.showCallout(
          `${allySoldier.shortName}: "Enemy whistle! Wave ${game.waveIndex + 1} coming Over The Top — open fire!"`
        );
      } else {
        hud.showCallout(`${allySoldier.shortName}: "Whistle's up! Eyes on the enemy parapet!"`);
      }
    }
  }

  const isLive = game.phase === 'live';

  // Full-auto hold-to-fire support for the MP 18 Trench SMG!
  if (isLive && isMouseDown && player.alive && weapons.getSpec().automatic) {
    firePlayerWeapon();
  }

  // Tick triggered landmine fuse delays + check if player stepped onto an armed mine while live!
  for (const m of world.landmines) {
    if (!m.armed) continue;
    if (isLive && player.alive && player.inNoMansLand && m.triggeredTimer < 0) {
      const mDist = Math.hypot(player.position.x - m.pos.x, player.position.z - m.pos.z);
      if (mDist < MINES.TRIGGER_RADIUS && Math.abs(player.feetY - m.pos.y) < 0.7) {
        sound.playMineClick();
        m.triggeredTimer = 0.32; // split-second click warning to dive/sprint!
        m.triggerOwner = 'mine';
        hud.showCallout('CLICK! You stepped on a line mine — MOVE!');
      }
    }
    if (m.triggeredTimer >= 0) {
      m.triggeredTimer -= dt;
      if (m.triggeredTimer <= 0) {
        detonateMine(m, m.triggerOwner || 'mine');
      }
    }
  }

  const moveFactor = player.update(dt, weapons, allySoldier, elapsed, world);
  const smokeState =
    game.smokingTimer > 0
      ? {
          active: true,
          elapsed: game.smokingDuration - game.smokingTimer,
          progress: 1 - game.smokingTimer / game.smokingDuration,
        }
      : null;
  weapons.update(dt, moveFactor, player.alive, player.proneAmount, smokeState, player.mountedMg);
  if (game.scenario === 'defense') {
    defenseManager.update(dt, player, isLive);
  } else {
    aiManager.update(dt, player, isLive);
  }
  effects.update(dt);

  // Check for nearby grenades (warning + throw-back prompt), cigarette ration, or shovel dig targets!
  const nearGren = effects.getActiveEnemyGrenadesNear(player.position);
  const grenadeDanger = Boolean(nearGren && nearGren.dist < 6.5 && nearGren.grenade.team !== getPlayerTeam());
  const throwableGrenade = effects.getThrowableGrenadeNear(player.position, GRENADE.RETHROW_REACH);

  let interactPrompt = null;
  if (player.alive) {
    if (throwableGrenade) {
      interactPrompt = {
        text: `[E] THROW GRENADE BACK OUT! (${throwableGrenade.grenade.fuse.toFixed(1)}s)`,
        style: 'urgent',
      };
    } else if (game.scenario === 'defense' && !player.mountedMg) {
      const nearNest = world.getNearbyMgNest(player.position, 2.55);
      if (nearNest) {
        interactPrompt = {
          text: `[E] MAN MOUNTED ${getPlayerFaction().hmgName.toUpperCase()}`,
          style: 'shovel',
        };
      }
    }
    if (!interactPrompt &&
      !player.mountedMg &&
      world.isNearAlliedCigarettes(player.position) &&
      game.cigsLeft > 0 &&
      game.smokingTimer <= 0 &&
      game.smokeCooldown <= 0
    ) {
      interactPrompt = {
        text: `[E] SMOKE ${getPlayerFaction().cigName.toUpperCase()} (10s • ${game.cigsLeft} left)`,
        style: 'ration',
      };
    } else if (!interactPrompt && weapons.state.current === 'shovel') {
      const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const digTarget = world.getDigTarget(player.position, lookDir);
      if (digTarget) {
        interactPrompt = {
          text: `[LMB] DIG ${digTarget.label} (${digTarget.scoopsLeft} ${digTarget.scoopsLeft === 1 ? 'scoop' : 'scoops'})`,
          style: 'shovel',
        };
      } else if (player.position.z < TRENCH.ALLIED_STEP_BACK_Z + 0.8 && !player.inTunnel && !player.inEnemyTrench) {
        interactPrompt = {
          text: '[LMB] PILE EARTH COVER (or walk to SAP TUNNEL ▲ / flank dirt walls)',
          style: 'shovel',
        };
      } else if (!player.inEnemyTrench && !player.inNoMansLand) {
        interactPrompt = {
          text: 'WALK TO "FORWARD SAP ▲" TO TUNNEL TO MID-FIELD (OR FLANK WALLS)',
          style: 'shovel',
        };
      }
    }
  }

  hud.update(dt, {
    player,
    weapons,
    ally: allySoldier,
    enemies,
    allyStatus:
      game.scenario === 'defense'
        ? defenseManager.getAllyStatusLabel()
        : aiManager.getAllyStatusLabel(),
    alliesScore: game.alliesScore,
    centralScore: game.centralScore,
    roundNumber: game.roundNumber,
    grenadeDanger,
    throwableGrenade,
    interactPrompt,
    whistleCooldown: game.whistleCooldown,
    allyOverTheTop: game.scenario === 'duel' && aiManager.isAllyOverTheTop(),
    trenchExpandedM: world.getExpansionMeters(),
    faction: getPlayerFaction(),
    smokingTimer: game.smokingTimer,
    smokingDuration: game.smokingDuration,
    scenario: game.scenario,
    defenseInfo:
      game.scenario === 'defense'
        ? {
            wave: game.waveIndex + 1,
            totalWaves: DEFENSE_WAVES.length,
            title: DEFENSE_WAVES[game.waveIndex].title,
            remaining: defenseManager.getRemainingCount(),
            kills: game.stats.playerKills + game.stats.allyKills,
          }
        : null,
  });

  renderScene();
}

requestAnimationFrame(animate);
