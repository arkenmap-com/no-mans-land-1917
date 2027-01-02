// Shared spatial layout, weapon stats, and game rules for NO MAN'S LAND: 1917

export const TRENCH = {
  // Initial small trench X bounds (digging expands left/right out to ±12.2!)
  HALF_WIDTH: 8.6,
  EXPANDED_HALF_WIDTH: 12.4,
  PLAYER_MIN_X: -8.0,
  PLAYER_MAX_X: 8.0,

  // Z coordinates: Allied trench is South (+Z), Enemy trench is North (-Z)
  ALLIED_PARAPET_Z: 13.0,      // Inner face of allied front trench wall
  ALLIED_STEP_BACK_Z: 14.15,   // Back edge of firing step
  ALLIED_REAR_Z: 16.1,         // Inner face of rear trench wall (parados)
  ALLIED_ALCOVE_REAR_Z: 17.75, // Dug-out rear shelter alcove depth

  ENEMY_PARAPET_Z: -13.0,      // Inner face of enemy front trench wall
  ENEMY_STEP_BACK_Z: -14.15,   // Back edge of enemy firing step
  ENEMY_REAR_Z: -16.1,         // Inner face of enemy rear trench wall

  // Vertical heights (Y = 0 is No Man's Land baseline)
  FLOOR_Y: -1.65,              // Duckboard walkway floor
  STEP_Y: -1.05,               // Raised firing step (+0.60m above floor)
  SILL_Y: 0.34,                // Sandbag height at firing embrasure sills
  MERLON_Y: 0.94,              // Tall sandbag stack height between embrasures
  PARADOS_Y: 0.58,             // Rear trench earthwork lip

  // 5 base firing embrasures + 2 hidden flank embrasures unlocked by digging (±10.4)
  SLOTS_X: [-6.4, -3.2, 0.0, 3.2, 6.4],
  EXPANDED_SLOTS_X: [-10.4, -6.4, -3.2, 0.0, 3.2, 6.4, 10.4],
  SLOT_WIDTH: 1.55,
};

export const TUNNEL = {
  X: 1.6,
  HALF_W: 0.78,                // Spacious braced sap entrance between slot 0.0 & +3.2 on BOTH trenches
  FLOOR_Y: -1.65,              // 100% FLAT at exact trench floor height (zero ramps!)
  CEILING_Y: 0.16,             // Clean 1.81m flat timber headroom under mounded earth ridge
  START_Z: 13.0,               // Home trench sap mouth (+13.0); Enemy trench sap mouth (-13.0)
  END_Z: 1.35,                 // Home sap opens at +1.35, Enemy sap opens at -1.35 (~6.5 ft apart!)
  ROOF_END_Z: 3.35,            // Covered underground roof stops at ±3.35 -> open-sky mid-field sap foxholes
  SEGMENTS: 5,                 // 5 segments × 2.33m = 11.65m to forward mid-field sap foxhole
  SCOOPS_PER_SEGMENT: 3,       // 15 steady shovel scoops to break out into mid-No Man's Land
};

export const PLAYER = {
  STAND_EYE_HEIGHT: 1.62,      // On step (-1.05): eye = +0.57 (clear over +0.34 sill)
  CROUCH_EYE_HEIGHT: 0.94,     // On step (-1.05): eye = -0.11 (safe under +0.34 sill)
  PRONE_EYE_HEIGHT: 0.36,      // Belly-flat in trench mud or shell craters!
  WALK_SPEED: 3.7,
  CROUCH_SPEED: 2.1,
  PRONE_SPEED: 1.28,
  ADS_SPEED_MULT: 0.58,
  RADIUS: 0.36,
  MAX_HP: 100,
  HIP_FOV: 68,
  ADS_FOV_RIFLE: 35.8,
  ADS_FOV_REVOLVER: 52,
};

export const WEAPONS = {
  rifle: {
    id: 'rifle',
    name: 'SMLE No.1 Mk III',
    shortName: 'SMLE .303',
    magSize: 5,
    reserveAmmo: 30,
    fireRate: 1.05,            // Seconds between shots (includes bolt cycle)
    reloadTime: 2.15,
    bodyDamage: 56,
    headDamage: 120,
    hipSpread: 0.028,
    adsSpread: 0.0018,
    recoilPitch: 0.048,
    recoilYaw: 0.011,
    adsFov: PLAYER.ADS_FOV_RIFLE,
    boltAction: true,
  },
  revolver: {
    id: 'revolver',
    name: 'Webley Mk VI',
    shortName: 'WEBLEY .455',
    magSize: 6,
    reserveAmmo: 24,
    fireRate: 0.34,
    reloadTime: 1.75,
    bodyDamage: 36,
    headDamage: 88,
    hipSpread: 0.036,
    adsSpread: 0.011,
    recoilPitch: 0.034,
    recoilYaw: 0.014,
    adsFov: PLAYER.ADS_FOV_REVOLVER,
    boltAction: false,
    automatic: false,
  },
  smg: {
    id: 'smg',
    name: 'MP 18 Trench SMG',
    shortName: 'MP 18 9MM',
    magSize: 32,
    reserveAmmo: 128,
    fireRate: 0.108,           // ~555 RPM full-auto WW1 chug!
    reloadTime: 2.35,
    bodyDamage: 24,
    headDamage: 54,
    hipSpread: 0.072,          // Intentionally wild & inaccurate!
    adsSpread: 0.044,
    bloomPerShot: 0.011,       // Rapid bloom during sustained full-auto bursts
    maxBloom: 0.062,
    recoilPitch: 0.025,
    recoilYaw: 0.028,          // Strong side-to-side muzzle jump
    adsFov: 54,
    boltAction: false,
    automatic: true,
  },
  hmg: {
    id: 'hmg',
    name: 'Browning M1917 HMG',
    shortName: 'HEAVY MG',
    magSize: 100,              // Heavy 100-round cloth/brass belt!
    reserveAmmo: 400,
    fireRate: 0.128,           // ~470 RPM heavy booming water-cooled cadence
    reloadTime: 3.1,
    bodyDamage: 66,            // High-caliber heavy stopping power!
    headDamage: 140,
    hipSpread: 0.017,          // Tight mounted-tripod grouping (no sighting needed)
    adsSpread: 0.017,
    bloomPerShot: 0.0018,
    maxBloom: 0.016,
    recoilPitch: 0.0055,       // Low tripod-mounted recoil!
    recoilYaw: 0.0045,
    adsFov: PLAYER.HIP_FOV,    // Mounted HMG cannot be sighted / zoomed
    canAds: false,
    boltAction: false,
    automatic: true,
    heatPerShot: 0.044,        // ~23 sustained rounds to overheat — encourages disciplined bursts!
    coolRate: 0.24,
    overheatCoolRate: 0.36,
  },
  bazooka: {
    id: 'bazooka',
    name: 'M1A1 Bazooka 2.36"',
    shortName: 'M1A1 BAZOOKA',
    magSize: 1,                // Single-shot M6A1 HEAT rocket launcher
    reserveAmmo: 5,            // 6 rockets total (1 loaded + 5 reserve!)
    fireRate: 0.72,
    reloadTime: 2.25,
    bodyDamage: 165,
    headDamage: 200,
    hipSpread: 0.008,
    adsSpread: 0.0018,
    recoilPitch: 0.055,        // Recoilless rocket tube — steady shoulder kick!
    recoilYaw: 0.012,
    adsFov: 56,
    boltAction: false,
    automatic: false,
    isLauncher: true,
  },
  shovel: {
    id: 'shovel',
    name: 'Entrenching Shovel',
    shortName: 'SHOVEL',
    magSize: 0,
    reserveAmmo: 0,
    fireRate: 0.52,
    reloadTime: 0,
    bodyDamage: 0,
    headDamage: 0,
    hipSpread: 0,
    adsSpread: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    adsFov: PLAYER.HIP_FOV,
    canAds: false,
    boltAction: false,
    isTool: true,
  },
  sapper: {
    id: 'sapper',
    name: 'Compass & Mine Wrench',
    shortName: 'SAPPER KIT',
    magSize: 0,
    reserveAmmo: 0,
    fireRate: 0.4,
    reloadTime: 0,
    bodyDamage: 0,
    headDamage: 0,
    hipSpread: 0,
    adsSpread: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    adsFov: PLAYER.HIP_FOV,
    canAds: false,
    boltAction: false,
    isTool: true,
  },
};

export const CLASSES = {
  rifleman: {
    id: 'rifleman',
    label: 'RIFLEMAN',
    primary: 'rifle',
    grenades: 2,
    desc: 'SMLE .303 Bolt-Action • High precision & one-shot headshots',
  },
  assault: {
    id: 'assault',
    label: 'SMG ASSAULT',
    primary: 'smg',
    grenades: 3,
    desc: 'MP 18 9mm Full-Auto • Wild spread, heavy suppression & 3× grenades',
  },
};

export const MINES = {
  TRIGGER_RADIUS: 1.05,
  BLAST_RADIUS: 4.5,
  CHAIN_RADIUS: 4.2,
  MAX_DAMAGE: 115,
};

export const GRENADE = {
  START_COUNT: 2,
  FUSE_TIME: 4.8,
  MIN_RETHROW_FUSE: 1.65,
  RETHROW_REACH: 4.2,
  EXPLOSION_RADIUS: 5.0,
  MAX_DAMAGE: 135,
  THROW_SPEED: 21.8,
  THROW_UP_BIAS: 0.36,
  GRAVITY: 17.5,
};

export const MATCH = {
  ROUNDS_TO_WIN: 3,            // Best of 5 (first to 3)
  ROUND_START_DELAY: 2.4,
  ROUND_END_DELAY: 3.8,
};

export const DEFENSE_WAVES = [
  { wave: 1, title: 'PROBING ASSAULT', count: 6, maxAlive: 4, speed: 3.6, spawnInterval: 2.3, grenadeChance: 0.08 },
  { wave: 2, title: 'OVER THE TOP', count: 9, maxAlive: 5, speed: 3.9, spawnInterval: 1.9, grenadeChance: 0.14 },
  { wave: 3, title: 'SHOCK TROOPS', count: 12, maxAlive: 6, speed: 4.15, spawnInterval: 1.65, grenadeChance: 0.2 },
  { wave: 4, title: 'MASS INFANTRY WAVE', count: 16, maxAlive: 6, speed: 4.4, spawnInterval: 1.35, grenadeChance: 0.24 },
  { wave: 5, title: 'FINAL BARRAGE — HOLD THE LINE!', count: 20, maxAlive: 6, speed: 4.65, spawnInterval: 1.15, grenadeChance: 0.28 },
];

export const DIFFICULTIES = {
  recruit: {
    label: 'Recruit',
    enemyAimTimeMin: 1.25,
    enemyAimTimeMax: 2.0,
    enemySpread: 0.052,
    enemyDamageScale: 0.72,
    enemyGrenadeInterval: 26,
    allySkillMult: 1.15,
  },
  veteran: {
    label: 'Veteran',
    enemyAimTimeMin: 0.85,
    enemyAimTimeMax: 1.45,
    enemySpread: 0.032,
    enemyDamageScale: 1.0,
    enemyGrenadeInterval: 18,
    allySkillMult: 1.0,
  },
  hardcore: {
    label: 'Western Front',
    enemyAimTimeMin: 0.58,
    enemyAimTimeMax: 1.08,
    enemySpread: 0.02,
    enemyDamageScale: 1.25,
    enemyGrenadeInterval: 13,
    allySkillMult: 0.92,
  },
};

export const FACTIONS = {
  us: {
    id: 'us',
    team: 'allies',
    label: 'U.S. FORCES',
    shortLabel: 'U.S.',
    sleeveColor: 0x675b42,     // U.S. olive-khaki wool
    rifleName: 'M1903 Springfield',
    revolverName: 'Colt M1917 .45',
    smgName: 'MP 18 Trench SMG',
    hmgName: 'Browning M1917 .30 HMG',
    grenadeLabel: 'MK II FRAG',
    grenadeModelTeam: 'allies',
    cigBrand: 'lucky',
    cigName: 'Lucky Strike',
    allyProfile: {
      id: 'ally_mate',
      name: 'Cpl. Davies',
      shortName: 'Cpl. Davies',
      team: 'allies',
      helmet: 'brodie',
      preferredSlots: [0, 1, 2],
    },
    enemyProfiles: [
      {
        id: 'enemy_1',
        name: 'Gefr. Weber',
        shortName: 'Gefr. Weber',
        team: 'central',
        helmet: 'stahlhelm',
        preferredSlots: [0, 1, 2],
      },
      {
        id: 'enemy_2',
        name: 'Schütze Brandt',
        shortName: 'Sch. Brandt',
        team: 'central',
        helmet: 'pickelhaube',
        preferredSlots: [2, 3, 4],
      },
    ],
  },
  german: {
    id: 'german',
    team: 'central',
    label: 'GERMAN EMPIRE',
    shortLabel: 'GERMAN',
    sleeveColor: 0x4f5a52,     // Imperial German feldgrau wool
    rifleName: 'Gewehr 98 Mauser',
    revolverName: 'Luger P08 9mm',
    smgName: 'MP 18,I Bergmann',
    hmgName: 'MG 08 Heavy 7.92mm',
    grenadeLabel: 'STIELHANDGRANATE',
    grenadeModelTeam: 'central',
    cigBrand: 'german',
    cigName: 'Eckstein No. 5',
    allyProfile: {
      id: 'ally_mate',
      name: 'Gefr. Weber',
      shortName: 'Gefr. Weber',
      team: 'central',
      helmet: 'stahlhelm',
      preferredSlots: [0, 1, 2],
    },
    enemyProfiles: [
      {
        id: 'enemy_1',
        name: 'Cpl. Davies',
        shortName: 'Cpl. Davies',
        team: 'allies',
        helmet: 'brodie',
        preferredSlots: [0, 1, 2],
      },
      {
        id: 'enemy_2',
        name: 'Pvt. Miller',
        shortName: 'Pvt. Miller',
        team: 'allies',
        helmet: 'brodie',
        preferredSlots: [2, 3, 4],
      },
    ],
  },
};

export const SQUAD_PROFILES = {
  player: {
    id: 'player',
    name: 'Pvt. Miller',
    shortName: 'You',
    team: 'allies',
    helmet: 'brodie',
  },
  ally: {
    id: 'ally_davies',
    name: 'Cpl. Davies',
    shortName: 'Cpl. Davies',
    team: 'allies',
    helmet: 'brodie',
    preferredSlots: [0, 1, 2],
  },
  enemy1: {
    id: 'enemy_weber',
    name: 'Gefr. Weber',
    shortName: 'Gefr. Weber',
    team: 'central',
    helmet: 'stahlhelm',
    preferredSlots: [0, 1, 2],
  },
  enemy2: {
    id: 'enemy_brandt',
    name: 'Schütze Brandt',
    shortName: 'Sch. Brandt',
    team: 'central',
    helmet: 'pickelhaube',
    preferredSlots: [2, 3, 4],
  },
};
