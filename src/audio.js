// Procedural Web Audio sound engine for WW1 trench combat

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.volume = 0.72;
    this.ambientStarted = false;
    this.ambientGain = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Generate reusable 2.5s white noise buffer
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 2.5);
      this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  startAmbient() {
    const ctx = this.ensureContext();
    if (!ctx || this.ambientStarted) return;
    this.ambientStarted = true;

    // Continuous cold wind across No Man's Land
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 260;
    filter.Q.value = 1.6;

    // Slow wind swell LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 95;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0.055;

    src.connect(filter);
    filter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    src.start();
  }

  // Punchy SMLE .303 bolt-action rifle report
  playRifleShot(distanceFactor = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.12, Math.min(1, distanceFactor));

    // 1. Sharp crack transient
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(1600 * (0.65 + 0.35 * vol), now);
    crackFilter.Q.value = 0.8;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.85 * vol, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    crack.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.16);

    // 2. Low-end punch thump
    const thump = ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(155, now);
    thump.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.75 * vol, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.18);

    // 3. Open battlefield echo tail
    const tail = ctx.createBufferSource();
    tail.buffer = this.noiseBuffer;
    const tailFilter = ctx.createBiquadFilter();
    tailFilter.type = 'lowpass';
    tailFilter.frequency.setValueAtTime(950, now);
    tailFilter.frequency.exponentialRampToValueAtTime(180, now + 0.72);
    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(0.32 * vol, now + 0.03);
    tailGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    tail.connect(tailFilter);
    tailFilter.connect(tailGain);
    tailGain.connect(this.masterGain);
    tail.start(now + 0.02);
    tail.stop(now + 0.8);
  }

  // Tighter Webley .455 revolver bark
  playRevolverShot() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, now);
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.65, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.15);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(0.55, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // Snappy rattling 9mm MP 18 submachine gun pop (full-auto friendly!)
  playSmgShot() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1450 + Math.random() * 240, now);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.46, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.095);

    // Mechanical open-bolt clack & light 9mm thump
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.065);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.36, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  // Thunderous booming high-caliber WW1 heavy machine gun report (Vickers / Browning / MG 08)
  playHmgShot() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Deep heavy cannon-like chest punch
    const sub = ctx.createOscillator();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(132 + Math.random() * 14, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    const subLp = ctx.createBiquadFilter();
    subLp.type = 'lowpass';
    subLp.frequency.value = 340;
    const subG = ctx.createGain();
    subG.gain.setValueAtTime(0.76, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    sub.connect(subLp);
    subLp.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.16);

    // 2. Heavy metallic bolt-slam & supersonic crack
    const crack = ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1120 + Math.random() * 180, now);
    bp.Q.value = 0.85;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.72, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    crack.connect(bp);
    bp.connect(cg);
    cg.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.16);

    // 3. Short battlefield reverb roar
    const tail = ctx.createBufferSource();
    tail.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.36);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.24, now + 0.02);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    tail.connect(lp);
    lp.connect(tg);
    tg.connect(this.masterGain);
    tail.start(now + 0.02);
    tail.stop(now + 0.4);
  }

  // Boiling water-cooling jacket steam vent when the heavy machine gun overheats!
  playSteamHiss() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2800, now);
    hp.frequency.exponentialRampToValueAtTime(1100, now + 1.5);
    hp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.7);
  }

  // Metallic mine pressure-horn trip click just before detonation
  playMineClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1750, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.045);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // Authentic mechanical bolt-action cycle (lift-pull-push-lock)
  playBoltCycle() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const clicks = [
      { t: 0.0, freq: 1950, dur: 0.045, gain: 0.14 },
      { t: 0.11, freq: 1380, dur: 0.06, gain: 0.18 },
      { t: 0.28, freq: 1620, dur: 0.055, gain: 0.17 },
      { t: 0.39, freq: 2300, dur: 0.04, gain: 0.15 },
    ];
    for (const c of clicks) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = c.freq;
      bp.Q.value = 5.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(c.gain, now + c.t);
      g.gain.exponentialRampToValueAtTime(0.001, now + c.t + c.dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now + c.t);
      src.stop(now + c.t + c.dur + 0.01);
    }

    // Subtle brass shell clink on wooden duckboards
    const clink = ctx.createOscillator();
    clink.type = 'sine';
    clink.frequency.setValueAtTime(4200, now + 0.44);
    clink.frequency.exponentialRampToValueAtTime(3400, now + 0.5);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.055, now + 0.44);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    clink.connect(cg);
    cg.connect(this.masterGain);
    clink.start(now + 0.44);
    clink.stop(now + 0.53);
  }

  playReload(isRifle = true) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const times = isRifle ? [0.05, 0.42, 0.72, 1.05, 1.55, 1.85] : [0.08, 0.5, 0.95, 1.38];
    times.forEach((t, idx) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150 + idx * 240;
      bp.Q.value = 4.2;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now + t);
      g.gain.exponentialRampToValueAtTime(0.001, now + t + 0.065);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now + t);
      src.stop(now + t + 0.08);
    });
  }

  playEmptyClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.025);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  // Iconic metallic steel helmet PING on headshot!
  playHeadshotPing() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = [1840, 2790, 4120];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + 0.38);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.26 / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.42 - i * 0.07);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  }

  playBodyHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  // Supersonic bullet crack/whiz near the player's head
  playBulletWhiz() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400, now);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.14);
    bp.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  // Earthy thud when bullets chew into sandbags/dirt
  playImpactThud(surface = 'sandbag') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (surface === 'metal') {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(2600 + Math.random() * 800, now);
      osc.frequency.exponentialRampToValueAtTime(900, now + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = surface === 'wood' ? 780 : 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  // Deep muddy grenade explosion
  playExplosion(distanceFactor = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.2, Math.min(1, distanceFactor));

    // Sub-bass shockwave
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(105, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.95 * vol, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.7);

    // Roaring dirt & shrapnel blast
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(140, now + 1.15);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.9 * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    noise.connect(lp);
    lp.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 1.3);
  }

  // Authentic WW1 brass pea trench whistle (V key)
  playTrenchWhistle() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dur = 0.68;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(2720, now);
    osc2.frequency.setValueAtTime(2980, now);

    // Pea warble LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 34;
    lfoGain.gain.value = 115;
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);
    lfo.start(now);
    lfo.stop(now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.05);
    g.gain.setValueAtTime(0.18, now + dur - 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    osc1.connect(g);
    osc2.connect(g);
    g.connect(this.masterGain);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
  }

  playGrenadeThrow() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(500, now);
    bp.frequency.linearRampToValueAtTime(1100, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  playPlayerHurt() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.2);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playDistantArtillery() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(185, now);
    lp.frequency.exponentialRampToValueAtTime(55, now + 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 1.6);
  }

  playRoundHorn(victory = true) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = victory ? [330, 440, 554.37] : [293.66, 261.63, 220];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = ctx.createGain();
      const t = now + idx * 0.16;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.48);
    });
  }

  // Shovel scraping & scooping heavy trench mud
  playShovelDig() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Metallic spade bite
    const scrape = ctx.createBufferSource();
    scrape.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    bp.Q.value = 2.8;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.28, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    scrape.connect(bp);
    bp.connect(sg);
    sg.connect(this.masterGain);
    scrape.start(now);
    scrape.stop(now + 0.22);

    // Earthy dirt clod dump thud
    const dump = ctx.createBufferSource();
    dump.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now + 0.12);
    lp.frequency.exponentialRampToValueAtTime(130, now + 0.36);
    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.32, now + 0.12);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    dump.connect(lp);
    lp.connect(dg);
    dg.connect(this.masterGain);
    dump.start(now + 0.12);
    dump.stop(now + 0.4);
  }

  // Timber / sandbag defense collapsing or splintering apart
  playDefenseBreak(material = 'sandbag') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = material === 'wood' ? 'bandpass' : 'lowpass';
    filt.frequency.setValueAtTime(material === 'wood' ? 1100 : 540, now);
    filt.frequency.exponentialRampToValueAtTime(120, now + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.48);

    if (material === 'metal') {
      const clang = ctx.createOscillator();
      clang.type = 'sawtooth';
      clang.frequency.setValueAtTime(860, now);
      clang.frequency.exponentialRampToValueAtTime(320, now + 0.35);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.22, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      clang.connect(cg);
      cg.connect(this.masterGain);
      clang.start(now);
      clang.stop(now + 0.38);
    }
  }

  // Match strike + relaxing exhale when smoking a Lucky Strike ration
  playSmokeCigarette() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Match strike zip
    const strike = ctx.createBufferSource();
    strike.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const stg = ctx.createGain();
    stg.gain.setValueAtTime(0.18, now);
    stg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    strike.connect(hp);
    hp.connect(stg);
    stg.connect(this.masterGain);
    strike.start(now);
    strike.stop(now + 0.15);

    // Gentle smoke inhale/exhale hiss
    const exhale = ctx.createBufferSource();
    exhale.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now + 0.25);
    bp.frequency.linearRampToValueAtTime(520, now + 1.05);
    bp.Q.value = 1.4;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.001, now + 0.25);
    eg.gain.linearRampToValueAtTime(0.12, now + 0.45);
    eg.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    exhale.connect(bp);
    bp.connect(eg);
    eg.connect(this.masterGain);
    exhale.start(now + 0.25);
    exhale.stop(now + 1.2);
  }

  // Soft mid-cigarette exhale drag (used during the 10-second smoke)
  playSmokeExhale() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const exhale = ctx.createBufferSource();
    exhale.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(840, now);
    bp.frequency.linearRampToValueAtTime(460, now + 0.85);
    bp.Q.value = 1.5;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.001, now);
    eg.gain.linearRampToValueAtTime(0.09, now + 0.22);
    eg.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    exhale.connect(bp);
    bp.connect(eg);
    eg.connect(this.masterGain);
    exhale.start(now);
    exhale.stop(now + 0.96);
  }

  // Big Walk-inspired spatial stereo proximity voice cadence (volume, pan & muffling scale with distance!)
  playProximityVoice(pan = 0, distanceFactor = 1.0, basePitch = 210, syllables = 5) {
    const ctx = this.ensureContext();
    if (!ctx || distanceFactor <= 0.03) return;
    const now = ctx.currentTime;
    const vol = Math.min(1, Math.max(0.04, distanceFactor));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 580 + vol * 2800;

    let outNode = lp;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.92, Math.min(0.92, pan));
      lp.connect(panner);
      outNode = panner;
    }
    outNode.connect(this.masterGain);

    for (let i = 0; i < syllables; i++) {
      const t = now + i * 0.088 + Math.random() * 0.018;
      const dur = 0.068 + Math.random() * 0.032;
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      const pitchJitter = basePitch * (0.88 + Math.random() * 0.28);
      osc.frequency.setValueAtTime(pitchJitter, t);
      osc.frequency.exponentialRampToValueAtTime(pitchJitter * (0.94 + Math.random() * 0.14), t + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14 * vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(g);
      g.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    }
  }

  // Friendly warm halloo call when player hails companions across the misty valley
  playPlayerHail() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [310, 415];
    notes.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * (idx === 0 ? 1.08 : 0.96), t + 0.17);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  // Slow tense metallic ratchet click while unscrewing a WW1 mine's brass fuse horns
  playDefuseTick(progress = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freq = 980 + progress * 920;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + 0.042);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.048);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // Satisfying spring release + warm chime when a mine is safely disarmed
  playDefuseComplete() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Mechanical safety pin release clunk
    const clunk = ctx.createOscillator();
    clunk.type = 'sine';
    clunk.frequency.setValueAtTime(320, now);
    clunk.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.24, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    clunk.connect(cg);
    cg.connect(this.masterGain);
    clunk.start(now);
    clunk.stop(now + 0.12);

    // Warm relief triad
    [440, 554.37, 659.25].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const t = now + 0.07 + idx * 0.075;
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  // Gleaming collectible chime when discovering a WW1 Watch, Cigar Box, or Euro Gold!
  playTrinketPickup(category = 'gold') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord =
      category === 'gold'
        ? [880, 1174.66, 1396.91, 1760]
        : category === 'watch'
          ? [1046.5, 1318.5, 1567.98]
          : [523.25, 659.25, 783.99];

    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = category === 'gold' ? 'sine' : 'triangle';
      const t = now + i * 0.065;
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.15, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }

  // Heavy Higgins LCVP landing craft steel bow ramp slamming down into Normandy surf!
  playRampDrop() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Chain winch rattle + metallic slam
    const slam = ctx.createOscillator();
    slam.type = 'sawtooth';
    slam.frequency.setValueAtTime(165, now);
    slam.frequency.exponentialRampToValueAtTime(42, now + 0.34);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.68, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    slam.connect(sg);
    sg.connect(this.masterGain);
    slam.start(now);
    slam.stop(now + 0.4);

    // Metallic hull ring
    const ring = ctx.createOscillator();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(420, now);
    ring.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.28, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    ring.connect(rg);
    rg.connect(this.masterGain);
    ring.start(now);
    ring.stop(now + 0.32);

    // Ocean surf splash
    const splash = ctx.createBufferSource();
    splash.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(340, now + 0.95);
    bp.Q.value = 0.8;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now + 0.1);
    nGain.gain.linearRampToValueAtTime(0.55, now + 0.18);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
    splash.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.masterGain);
    splash.start(now + 0.1);
    splash.stop(now + 1.05);
  }

  // Iconic WW2 MG-42 high-cadence ripping crack from the Normandy concrete bunkers!
  playMg42Shot(gainScale = 0.65) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const v = Math.max(0.12, Math.min(1, gainScale));

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1850 + Math.random() * 250, now);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42 * v, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    noise.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.075);

    const punch = ctx.createOscillator();
    punch.type = 'square';
    punch.frequency.setValueAtTime(190, now);
    punch.frequency.exponentialRampToValueAtTime(65, now + 0.045);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.24 * v, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.052);
    punch.connect(pg);
    pg.connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.06);
  }

  // Shoulder-fired Bunker Buster / M1A1 Bazooka ignition thump & rocket propellant whoosh!
  playRocketLaunch(gainScale = 0.85) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const v = Math.max(0.18, Math.min(1, gainScale));

    // Ignition thump
    const thump = ctx.createOscillator();
    thump.type = 'sawtooth';
    thump.frequency.setValueAtTime(145, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.22);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.58 * v, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.26);

    // Sweeping rocket exhaust whoosh
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.frequency.exponentialRampToValueAtTime(1950, now + 0.28);
    bp.frequency.exponentialRampToValueAtTime(680, now + 0.72);
    bp.Q.value = 1.4;
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.01, now);
    wg.gain.linearRampToValueAtTime(0.46 * v, now + 0.08);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    whoosh.connect(bp);
    bp.connect(wg);
    wg.connect(this.masterGain);
    whoosh.start(now);
    whoosh.stop(now + 0.78);
  }
}
