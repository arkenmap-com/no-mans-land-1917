import * as THREE from 'three';

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

// Deterministic pseudo-random helper so textures look consistent and rich
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTextures() {
  const textures = {};

  // 1. Mud & Earth terrain texture
  {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    const rand = mulberry32(1917);

    ctx.fillStyle = '#3d3326';
    ctx.fillRect(0, 0, 512, 512);

    // Organic mud patches
    for (let i = 0; i < 650; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 6 + rand() * 34;
      const tone = rand();
      if (tone < 0.35) ctx.fillStyle = 'rgba(38, 30, 22, 0.38)';
      else if (tone < 0.7) ctx.fillStyle = 'rgba(78, 64, 46, 0.32)';
      else ctx.fillStyle = 'rgba(54, 48, 34, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pebbles & debris grain
    for (let i = 0; i < 3500; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const s = 1 + rand() * 2.5;
      const v = Math.floor(30 + rand() * 55);
      ctx.fillStyle = `rgba(${v + 12}, ${v + 4}, ${v - 8}, 0.55)`;
      ctx.fillRect(x, y, s, s);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(9, 9);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.mud = tex;
  }

  // 2. Burlap Sandbag texture
  {
    const c = makeCanvas(256, 128);
    const ctx = c.getContext('2d');
    const rand = mulberry32(4211);

    ctx.fillStyle = '#8b7b5c';
    ctx.fillRect(0, 0, 256, 128);

    // Woven burlap crosshatch
    for (let y = 0; y < 128; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(55, 45, 30, 0.22)' : 'rgba(175, 158, 122, 0.14)';
      ctx.fillRect(0, y, 256, 1.5);
    }
    for (let x = 0; x < 256; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? 'rgba(50, 42, 28, 0.2)' : 'rgba(170, 152, 118, 0.12)';
      ctx.fillRect(x, 0, 1.5, 128);
    }

    // Mud stains and weathering along seams
    for (let i = 0; i < 160; i++) {
      const x = rand() * 256;
      const y = rand() * 128;
      const r = 4 + rand() * 16;
      ctx.fillStyle = rand() > 0.4 ? 'rgba(54, 42, 28, 0.18)' : 'rgba(110, 96, 70, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Stitched seam border
    ctx.strokeStyle = 'rgba(42, 34, 24, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 248, 120);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.sandbag = tex;
  }

  // 3. Rusted Corrugated Iron revetment texture
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(8891);

    ctx.fillStyle = '#4e4c49';
    ctx.fillRect(0, 0, 256, 256);

    // Vertical corrugation ribs
    for (let x = 0; x < 256; x += 16) {
      const grad = ctx.createLinearGradient(x, 0, x + 16, 0);
      grad.addColorStop(0.0, '#2a2826');
      grad.addColorStop(0.35, '#66635e');
      grad.addColorStop(0.65, '#484540');
      grad.addColorStop(1.0, '#2a2826');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 16, 256);
    }

    // Rust streaks & mud splashes
    for (let i = 0; i < 240; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const w = 4 + rand() * 18;
      const h = 8 + rand() * 44;
      ctx.fillStyle =
        rand() > 0.35
          ? `rgba(${98 + Math.floor(rand() * 35)}, ${46 + Math.floor(rand() * 22)}, ${24 + Math.floor(rand() * 14)}, 0.34)`
          : 'rgba(46, 36, 26, 0.35)';
      ctx.fillRect(x, y, w, h);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.corrugated = tex;
  }

  // 4. Weathered Wood / Duckboards texture
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(7733);

    ctx.fillStyle = '#5a4632';
    ctx.fillRect(0, 0, 256, 256);

    // Planks
    const plankCount = 6;
    const plankH = 256 / plankCount;
    for (let p = 0; p < plankCount; p++) {
      const py = p * plankH;
      const shade = Math.floor((rand() - 0.5) * 20);
      ctx.fillStyle = `rgb(${84 + shade}, ${66 + shade}, ${47 + shade})`;
      ctx.fillRect(0, py, 256, plankH - 2);

      // Wood grain lines
      for (let g = 0; g < 18; g++) {
        const gy = py + rand() * (plankH - 3);
        ctx.fillStyle = rand() > 0.5 ? 'rgba(35, 24, 15, 0.25)' : 'rgba(130, 105, 76, 0.15)';
        ctx.fillRect(0, gy, 256, 1.5);
      }

      // Plank seam
      ctx.fillStyle = '#241b12';
      ctx.fillRect(0, py + plankH - 2, 256, 2);

      // Nail heads
      ctx.fillStyle = '#222';
      ctx.fillRect(14, py + 8, 3, 3);
      ctx.fillRect(14, py + plankH - 12, 3, 3);
      ctx.fillRect(238, py + 8, 3, 3);
      ctx.fillRect(238, py + plankH - 12, 3, 3);
    }

    // Mud grime
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = 'rgba(42, 33, 24, 0.24)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 5 + rand() * 22, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.wood = tex;
  }

  // 5. Ammo Crate stencil texture
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#534935';
    ctx.fillRect(0, 0, 256, 256);

    // Slat lines
    ctx.fillStyle = '#383022';
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(0, y, 256, 4);
    }
    // Frame border
    ctx.strokeStyle = '#3c3324';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, 238, 238);

    // Military stencil text
    ctx.fillStyle = 'rgba(218, 206, 174, 0.72)';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('S.A.A. .303', 128, 114);
    ctx.font = 'bold 18px monospace';
    ctx.fillText('MK VII - LOT 1917', 128, 148);
    ctx.fillText('W.D. ▲', 128, 182);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.crate = tex;
  }

  // 6. Simple Starry Dawn Sky Dome texture (clean twilight indigo -> soft rose-peach dawn horizon + crisp stars!)
  {
    const c = makeCanvas(1024, 512);
    const ctx = c.getContext('2d');
    const rand = mulberry32(191806);

    // Smooth, clean dawn sky gradient (zero murky cloud blobs!)
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0.0, '#0a1022');   // Deep starry pre-dawn zenith
    grad.addColorStop(0.20, '#131e36');  // Midnight twilight navy
    grad.addColorStop(0.36, '#283654');  // Cool dawn indigo-slate
    grad.addColorStop(0.45, '#595872');  // Soft dusty violet twilight
    grad.addColorStop(0.505, '#b88368'); // Warm pale rose-amber sunrise glow
    grad.addColorStop(0.54, '#dfae82');  // Soft golden-peach horizon band
    grad.addColorStop(0.58, '#6e5e58');  // Horizon mist fade
    grad.addColorStop(1.0, '#2a272a');   // Below horizon
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    // Subtle localized sunrise warmth on the horizon (crisp pinpoint stars rendered as 3D Points in main.js!)
    const dawnGlow = ctx.createRadialGradient(512, 272, 12, 512, 272, 260);
    dawnGlow.addColorStop(0, 'rgba(255, 206, 152, 0.34)');
    dawnGlow.addColorStop(0.55, 'rgba(218, 146, 104, 0.14)');
    dawnGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = dawnGlow;
    ctx.fillRect(0, 110, 1024, 240);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.sky = tex;
  }

  // 7. 1917 Lucky Strike Cigarettes Ration Pack (Allied Trench)
  {
    const c = makeCanvas(256, 340);
    const ctx = c.getContext('2d');

    // Classic WW1 dark forest-green pack background
    ctx.fillStyle = '#1f472d';
    ctx.fillRect(0, 0, 256, 340);

    // Subtle vintage paper grain
    ctx.fillStyle = 'rgba(255, 245, 220, 0.06)';
    for (let y = 0; y < 340; y += 4) ctx.fillRect(0, y, 256, 1);

    // Gold ornamental border
    ctx.strokeStyle = '#d4af53';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, 228, 312);
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 208, 292);

    // Top tax stamp band
    ctx.fillStyle = '#c5d2c0';
    ctx.fillRect(92, 0, 72, 30);
    ctx.fillStyle = '#1d3c28';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RATION 20', 128, 19);

    // Iconic red-and-gold bullseye medallion
    ctx.beginPath();
    ctx.arc(128, 168, 76, 0, Math.PI * 2);
    ctx.fillStyle = '#d4af53';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(128, 168, 68, 0, Math.PI * 2);
    ctx.fillStyle = '#f2ead4';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(128, 168, 56, 0, Math.PI * 2);
    ctx.fillStyle = '#b9261d';
    ctx.fill();

    // Brand lettering inside bullseye
    ctx.fillStyle = '#f8f0dc';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText('LUCKY', 128, 162);
    ctx.fillText('STRIKE', 128, 190);

    // Classic slogan & bottom stamp
    ctx.fillStyle = '#e8d7a4';
    ctx.font = 'bold 16px Georgia, serif';
    ctx.fillText("IT'S TOASTED", 128, 276);
    ctx.font = 'bold 12px monospace';
    ctx.fillText('CIGARETTES • 1917', 128, 302);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.luckyStrike = tex;
  }

  // 8. 1917 Imperial German Feldpost Cigarettes Ration Pack (Enemy Trench)
  {
    const c = makeCanvas(256, 340);
    const ctx = c.getContext('2d');

    // Warm ivory / cream Imperial German ration tin
    ctx.fillStyle = '#dfd1ae';
    ctx.fillRect(0, 0, 256, 340);

    // Imperial black-white-red corner ribbon stripes
    ctx.fillStyle = '#1c1d1f';
    ctx.fillRect(0, 0, 256, 18);
    ctx.fillStyle = '#b42921';
    ctx.fillRect(0, 322, 256, 18);

    // Prussian black & tarnished gold frame
    ctx.strokeStyle = '#242320';
    ctx.lineWidth = 7;
    ctx.strokeRect(16, 28, 224, 284);
    ctx.strokeStyle = '#b88f38';
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 38, 204, 264);

    // Small German Iron Cross emblem at top
    ctx.fillStyle = '#1e1f21';
    ctx.fillRect(118, 56, 20, 44);
    ctx.fillRect(106, 68, 44, 20);
    ctx.strokeStyle = '#e5dcc5';
    ctx.lineWidth = 2;
    ctx.strokeRect(119, 57, 18, 42);

    // German brand typography
    ctx.fillStyle = '#1f1d1a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText('ECKSTEIN', 128, 142);
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillStyle = '#9e261f';
    ctx.fillText('No. 5', 128, 170);

    ctx.fillStyle = '#25221e';
    ctx.font = 'bold 17px Georgia, serif';
    ctx.fillText('ZIGARETTEN', 128, 212);

    ctx.fillStyle = '#5a4a2c';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('FELDPOST-RATION', 128, 248);
    ctx.fillText('20 STÜCK • 1917', 128, 274);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.germanCigs = tex;
  }

  // 9. Procedural WW1 Wool Uniform Tunic Textures (Allied Khaki & Central Feldgrau)
  function makeUniformTexture(baseHex, darkHex, buttonHex, trimHex) {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(baseHex.charCodeAt(2) * 997);

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    // Woven wool twill texture
    for (let y = 0; y < 256; y += 3) {
      ctx.fillStyle = y % 6 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, y, 256, 1.5);
    }
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(28,22,16,0.12)' : 'rgba(180,165,135,0.08)';
      ctx.fillRect(rand() * 256, rand() * 256, 3 + rand() * 5, 2 + rand() * 4);
    }

    // Center buttoned placket
    ctx.fillStyle = darkHex;
    ctx.fillRect(118, 0, 20, 256);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(118, 0, 20, 256);

    // Metallic uniform buttons
    for (let by = 28; by <= 216; by += 38) {
      ctx.beginPath();
      ctx.arc(128, by, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = buttonHex;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Stitched breast pockets with pointed flaps
    for (const px of [34, 158]) {
      ctx.fillStyle = darkHex;
      ctx.fillRect(px, 54, 64, 58);
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px, 54, 64, 58);
      // Pocket flap
      ctx.beginPath();
      ctx.moveTo(px - 2, 54);
      ctx.lineTo(px + 66, 54);
      ctx.lineTo(px + 32, 74);
      ctx.closePath();
      ctx.fillStyle = baseHex;
      ctx.fill();
      ctx.stroke();
      // Pocket button
      ctx.beginPath();
      ctx.arc(px + 32, 68, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = buttonHex;
      ctx.fill();
    }

    // Collar tabs & muddy trench hem splatters
    ctx.fillStyle = trimHex;
    ctx.fillRect(72, 4, 38, 16);
    ctx.fillRect(146, 4, 38, 16);

    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = 'rgba(48, 36, 24, 0.25)';
      ctx.beginPath();
      ctx.arc(rand() * 256, 205 + rand() * 52, 4 + rand() * 14, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  textures.alliedTunic = makeUniformTexture('#6e6244', '#584e35', '#c9a64f', '#4e452e');
  textures.centralTunic = makeUniformTexture('#535f56', '#414b44', '#9aa09a', '#7c2b26');

  // 10. Expressive Weathered WW1 Soldier Face Texture
  function makeFaceTexture(hasMustache = true) {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(hasMustache ? 1916 : 1918);

    // Base warm weathered skin
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#b98f6d');
    grad.addColorStop(0.45, '#cca27f');
    grad.addColorStop(1.0, '#a67b5b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Helmet brow shadow across upper forehead
    const browShadow = ctx.createLinearGradient(0, 0, 0, 96);
    browShadow.addColorStop(0, 'rgba(28, 20, 14, 0.52)');
    browShadow.addColorStop(1, 'rgba(28, 20, 14, 0)');
    ctx.fillStyle = browShadow;
    ctx.fillRect(0, 0, 256, 96);

    // Cheekbone depth & trench grime smudges
    ctx.fillStyle = 'rgba(130, 82, 62, 0.24)';
    ctx.beginPath();
    ctx.ellipse(78, 152, 26, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(178, 152, 26, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 35; i++) {
      ctx.fillStyle = 'rgba(62, 46, 32, 0.14)';
      ctx.beginPath();
      ctx.arc(40 + rand() * 176, 100 + rand() * 130, 4 + rand() * 12, 0, Math.PI * 2);
      ctx.fill();
    }

    // Furrowed eyebrows
    ctx.strokeStyle = '#38291d';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 102);
    ctx.lineTo(106, 108);
    ctx.moveTo(192, 102);
    ctx.lineTo(150, 108);
    ctx.stroke();

    // Eyes (sclera + dark iris + socket shading)
    for (const ex of [86, 170]) {
      ctx.fillStyle = 'rgba(42, 26, 18, 0.36)';
      ctx.beginPath();
      ctx.ellipse(ex, 120, 20, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e7dfd2';
      ctx.beginPath();
      ctx.ellipse(ex, 120, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#241e19';
      ctx.beginPath();
      ctx.arc(ex, 120, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Nose bridge highlight & shadow
    ctx.fillStyle = 'rgba(90, 58, 40, 0.32)';
    ctx.beginPath();
    ctx.ellipse(128, 156, 12, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stubble jaw shading
    ctx.fillStyle = 'rgba(54, 42, 32, 0.2)';
    ctx.fillRect(62, 176, 132, 62);

    // Classic WW1 soldier mustache or grim mouth
    if (hasMustache) {
      ctx.fillStyle = '#3d2c1e';
      ctx.beginPath();
      ctx.moveTo(96, 176);
      ctx.quadraticCurveTo(128, 162, 160, 176);
      ctx.quadraticCurveTo(128, 182, 96, 176);
      ctx.fill();
    }

    ctx.strokeStyle = '#6e4536';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(104, 188);
    ctx.lineTo(152, 188);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  textures.faceMustache = makeFaceTexture(true);
  textures.faceClean = makeFaceTexture(false);

  // 11. Weathered Stenciled Wooden Sap Entrance Sign
  {
    const c = makeCanvas(280, 92);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#3f2f1f';
    ctx.fillRect(0, 0, 280, 92);
    // Plank grain lines
    ctx.fillStyle = 'rgba(20, 14, 8, 0.35)';
    ctx.fillRect(0, 45, 280, 3);
    ctx.strokeStyle = '#22180e';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 274, 86);
    // Brass corner nails
    ctx.fillStyle = '#9c834d';
    for (const [nx, ny] of [[12, 12], [268, 12], [12, 80], [268, 80]]) {
      ctx.beginPath();
      ctx.arc(nx, ny, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#eee2c6';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FORWARD SAP ▲', 140, 39);
    ctx.fillStyle = '#d9b55c';
    ctx.font = 'bold 13px monospace';
    ctx.fillText('DIG TO NO MAN\'S LAND [3]', 140, 69);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.tunnelSign = tex;
  }

  // 12. High-Resolution 1917 Antique Brass Officer's Compass Rose Dial!
  {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    const cx = 256;
    const cy = 256;

    // Aged ivory/parchment dial radial patina
    const rad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 248);
    rad.addColorStop(0.0, '#fbf5e4');
    rad.addColorStop(0.76, '#eadbb8');
    rad.addColorStop(1.0, '#bda476');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 512, 512);

    // Outer brass & ink degree rings
    ctx.strokeStyle = '#3a2d1d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, 236, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 204, 0, Math.PI * 2);
    ctx.stroke();

    // 72 crisp degree tick marks around the dial
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const major = i % 9 === 0;
      const med = i % 3 === 0;
      const r0 = major ? 194 : med ? 208 : 218;
      ctx.strokeStyle = i === 54 ? '#b8241c' : '#2e2418';
      ctx.lineWidth = major ? 4.5 : med ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * 234, cy + Math.sin(a) * 234);
      ctx.stroke();
    }

    // Ornate 8-point nautical/military compass star
    const drawPoint = (ang, len, wid, darkHalf) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(wid, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = darkHalf ? '#2c2216' : '#a6823f';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(-wid, 0);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fillStyle = darkHalf ? '#755c31' : '#e0c994';
      ctx.fill();
      ctx.restore();
    };
    for (let k = 0; k < 4; k++) drawPoint((k * Math.PI) / 2 + Math.PI / 4, 112, 18, false);
    for (let k = 0; k < 4; k++) drawPoint((k * Math.PI) / 2, 148, 22, true);

    // Cardinal letters (Note: -Z is North -> top of canvas)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 46px Georgia, serif';
    ctx.fillStyle = '#b4231b';
    ctx.fillText('N', cx, 82);
    ctx.fillStyle = '#241c13';
    ctx.font = 'bold 38px Georgia, serif';
    ctx.fillText('S', cx, 430);
    ctx.fillText('E', 430, cy);
    ctx.fillText('W', 82, cy);

    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#5a472e';
    ctx.fillText('1917 • MK III', cx, 326);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.compassDial = tex;
  }

  // 13. Oiled Walnut Rifle-Stock Wood Grain Texture
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(3031917);
    ctx.fillStyle = '#5e3a20';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      const y = rand() * 256;
      const h = 1 + rand() * 4;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(34, 18, 9, 0.24)' : 'rgba(128, 84, 48, 0.16)';
      ctx.fillRect(0, y, 256, h);
    }
    for (let i = 0; i < 24; i++) {
      ctx.strokeStyle = 'rgba(28, 14, 7, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const sy = rand() * 256;
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(80, sy + (rand() - 0.5) * 28, 180, sy + (rand() - 0.5) * 28, 256, sy);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.woodGrain = tex;
  }

  // 14. Brushed Blued Gunmetal & Oil-Wear Bump/Roughness Map
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(7921917);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const v = Math.floor(90 + rand() * 90);
      ctx.fillStyle = `rgba(${v},${v},${v},0.28)`;
      ctx.fillRect(rand() * 256, rand() * 256, 12 + rand() * 44, 1 + rand() * 1.5);
    }
    for (let i = 0; i < 220; i++) {
      const v = Math.floor(40 + rand() * 140);
      ctx.fillStyle = `rgba(${v},${v},${v},0.22)`;
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 2 + rand() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    textures.gunmetalBump = tex;
  }

  // 15. Worn Pebble-Grain Leather & Woven Wool Twill Bump Maps
  {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(551917);
    ctx.fillStyle = '#7c7c7c';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2200; i++) {
      const v = Math.floor(70 + rand() * 115);
      ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 1.4 + rand() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    textures.leatherBump = tex;
  }
  {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 128, 128);
    for (let i = -128; i < 256; i += 4) {
      ctx.strokeStyle = i % 8 === 0 ? '#a8a8a8' : '#585858';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    textures.woolBump = tex;
  }

  // 16. Diamond-Checkered Walnut Grip Bump Map (Revolver / Rifle Wrist / SMG)
  {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#383838';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#d4d4d4';
    ctx.lineWidth = 2.2;
    for (let i = -128; i < 256; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 128, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + 128, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    textures.checkeredGrip = tex;
  }

  // 17. Normandy Beach Sand & Surf-Rippled Shingle Texture (D-Day Map!)
  {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    const rand = mulberry32(19440606);
    ctx.fillStyle = '#c4ae86';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle wind-swept horizontal tide ripples
    for (let y = 0; y < 512; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(155, 134, 98, 0.24)' : 'rgba(225, 206, 168, 0.18)';
      ctx.fillRect(0, y, 512, 3);
    }
    // Fine sand grains, sea-pebbles, and dark damp patches
    for (let i = 0; i < 4200; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 0.8 + rand() * 2.4;
      const pick = rand();
      ctx.fillStyle =
        pick < 0.4
          ? 'rgba(122, 104, 76, 0.32)'
          : pick < 0.8
            ? 'rgba(224, 206, 170, 0.28)'
            : 'rgba(84, 76, 66, 0.35)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 18);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.beachSand = tex;
  }

  return textures;
}
