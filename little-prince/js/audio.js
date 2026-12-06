// Procedural, gentle music-box score and sound effects (WebAudio, no files).
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);

export class Audio {
  constructor() {
    this.ctx = null; this.muted = false; this.mood = 'home';
    this.nextBeat = 0; this.step = 0;
  }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);
    // simple feedback delay as "reverb"
    this.delay = ctx.createDelay(1.5); this.delay.delayTime.value = 0.38;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.delay.connect(lp); lp.connect(fb); fb.connect(this.delay);
    lp.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.9;
    this.musicBus.connect(this.master); this.musicBus.connect(this.delay);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 1;
    this.sfxBus.connect(this.master); this.sfxBus.connect(this.delay);
    this.nextBeat = ctx.currentTime + 0.2;
    setInterval(() => this.schedule(), 60);
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, this.ctx.currentTime, 0.1);
    return this.muted;
  }
  setMood(m) { this.mood = m; this.step = 0; }

  moods = {
    // root notes of chord progression, scale for melody, tempo (s per step)
    home:   { chords: [[60,64,67],[57,60,64],[53,57,60],[55,59,62]], scale:[72,74,76,79,81,84], tempo:0.42 },
    king:   { chords: [[62,66,69],[55,59,62],[57,61,64],[62,66,69]], scale:[74,76,78,81,83,86], tempo:0.36 },
    lamp:   { chords: [[57,60,64],[53,57,60],[60,64,67],[55,59,62]], scale:[69,72,74,76,79,81], tempo:0.30 },
    biz:    { chords: [[58,62,65],[55,58,62],[51,55,58],[53,57,60]], scale:[70,72,74,77,79,82], tempo:0.40 },
    earth:  { chords: [[57,60,64],[52,55,59],[53,57,60],[52,56,59]], scale:[69,71,72,76,77,81], tempo:0.46 },
    space:  { chords: [[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,65]], scale:[72,76,79,83,84,88], tempo:0.24 },
    night:  { chords: [[60,63,67],[56,60,63],[58,62,65],[55,58,62]], scale:[72,75,77,79,82,84], tempo:0.5 },
  };

  schedule() {
    const ctx = this.ctx; if (!ctx) return;
    const m = this.moods[this.mood] || this.moods.home;
    while (this.nextBeat < ctx.currentTime + 0.25) {
      const t = this.nextBeat;
      const bar = Math.floor(this.step / 8) % m.chords.length;
      const chord = m.chords[bar];
      if (this.step % 8 === 0) chord.forEach(n => this.pad(NOTE(n - 12), t, m.tempo * 8));
      // music box: arpeggio with occasional melodic notes
      const s = this.step % 8;
      if (s % 2 === 0) this.bell(NOTE(chord[(s / 2) % chord.length] + 12), t, 0.10);
      if (Math.random() < 0.38) this.bell(NOTE(m.scale[Math.floor(Math.random() * m.scale.length)]), t + m.tempo * 0.5, 0.08);
      this.nextBeat += m.tempo; this.step++;
    }
  }
  pad(freq, t, dur) {
    const ctx = this.ctx, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq * 1.003;
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + dur * 0.35); g.gain.linearRampToValueAtTime(0, t + dur * 1.05);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.musicBus);
    o.start(t); o2.start(t); o.stop(t + dur * 1.1); o2.stop(t + dur * 1.1);
  }
  bell(freq, t, vol = 0.1, bus) {
    const ctx = this.ctx, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o2.type = 'sine'; o.frequency.value = freq; o2.frequency.value = freq * 2.76;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.4);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(bus || this.musicBus);
    o.start(t); o2.start(t); o.stop(t + 1.5); o2.stop(t + 1.5);
  }
  sfx(name) {
    const ctx = this.ctx; if (!ctx) return; const t = ctx.currentTime;
    const B = this.sfxBus;
    switch (name) {
      case 'chime': [84, 88, 91].forEach((n, i) => this.bell(NOTE(n), t + i * 0.07, 0.16, B)); break;
      case 'star': [88, 95].forEach((n, i) => this.bell(NOTE(n), t + i * 0.05, 0.13, B)); break;
      case 'done': [72, 76, 79, 84, 88].forEach((n, i) => this.bell(NOTE(n), t + i * 0.09, 0.15, B)); break;
      case 'blip': this.bell(NOTE(79 + Math.floor(Math.random() * 5)), t, 0.025, B); break;
      case 'pop': {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(880, t + 0.12);
        g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        o.connect(g); g.connect(B); o.start(t); o.stop(t + 0.25); break;
      }
      case 'whoosh': case 'swish': {
        const len = name === 'whoosh' ? 1.2 : 0.35;
        const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / d.length);
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = buf; f.type = 'bandpass'; f.frequency.setValueAtTime(400, t); f.frequency.linearRampToValueAtTime(1800, t + len);
        g.gain.value = name === 'whoosh' ? 0.25 : 0.18; s.connect(f); f.connect(g); g.connect(B); s.start(t); break;
      }
      case 'click': {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 1200;
        g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        o.connect(g); g.connect(B); o.start(t); o.stop(t + 0.06); break;
      }
      case 'bad': {
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle';
        o.frequency.setValueAtTime(300, t); o.frequency.linearRampToValueAtTime(180, t + 0.25);
        g.gain.setValueAtTime(0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.connect(g); g.connect(B); o.start(t); o.stop(t + 0.32); break;
      }
      case 'laugh': for (let i = 0; i < 14; i++) this.bell(NOTE(84 + [0, 4, 7, 12, 16][i % 5]), t + i * 0.11 + Math.random() * 0.05, 0.08, B); break;
    }
  }
}
