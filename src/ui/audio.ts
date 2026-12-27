// The game's sound. Every sound has a name (src/audio/bank.ts); a recording assigned to that name in
// public/sfx/bank.json — or, on this browser only, in the admin page — is played with its trim, gain and fades.
// A few names fall back to a synthesised sound when nothing is assigned; the others, and all music, stay silent.
import { Bank, Channel, Entry, Local, SOUND, SYNTH, localAll, phoneCopies, publishedBank } from '../audio/bank';

export type SfxName = 'roar' | 'thunder' | 'cannon' | 'splash' | 'hit' | 'clang' | 'sink' | 'coin' | 'glass' | 'click' | 'bell' | 'creak' | 'gull' | 'treasure' | 'plunge'
  | 'whistle' | 'explosion' | 'mast' | 'steam' | 'tick' | 'bottleThrow' | 'bottleSplash' | 'slam' | 'cardHover' | 'cardPlay' | 'cardDeal' | 'denied' | 'seal' | 'hourglass' | 'paper'
  | 'strike' | 'salvo' | 'greatblast' | 'fuse' | 'cataclysm' | 'gulp' | 'deep' | 'geyser' | 'hush' | 'crush' | 'grasp' | 'rend' | 'maw';
export type MusicName = 'musicHome' | 'musicBattle' | 'musicTense';
export type Volumes = Record<'master' | Channel, number>;
const VOL0: Volumes = { master: 0.8, music: 0.6, sfx: 0.9, ambience: 0.8, ui: 0.8 };

type Voice = { src: AudioBufferSourceNode; g: GainNode };

export class Sfx {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private ch = {} as Record<Channel, GainNode>;
  private duck!: GainNode;
  private noiseBuf!: AudioBuffer;
  muted = false;
  vol: Volumes = { ...VOL0 };
  private bank: Bank = {};
  private silent = new Set<string>();
  private buf: Record<string, AudioBuffer> = {};
  private loops: Record<string, { v: Voice | null; want: number }> = {};
  private thunderVoice: GainNode | null = null;
  private music: { id: string; v: Voice } | null = null;
  private musicWanted: string | null = null;

  /** On a phone: smaller copies, only the music being played kept in memory, and silence when the game is put away. */
  constructor(private phone = false) {
    try {
      this.muted = localStorage.getItem('tsc:mute') === '1';
      Object.assign(this.vol, JSON.parse(localStorage.getItem('tsc:vol') || '{}'));
    } catch { /* ignore */ }
    // Browsers only allow sound after the player has interacted with the page.
    const wake = () => { this.init(); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); };
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
    if (phone) {
      // Phones only let sound out once the finger lifts, and may take it back (a call, another app).
      const again = () => { if (this.ctx && this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {}); };
      for (const ev of ['pointerup', 'click', 'touchend'] as const) addEventListener(ev, again, { passive: true });
      document.addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend().catch(() => {}); else again(); });
    }
    // The admin page, open in another tab, says when it changes a sound: take it up at once.
    try { new BroadcastChannel('tsc-sounds').onmessage = () => { if (this.ctx) void this.load(); }; } catch { /* old browser */ }
  }

  private init() {
    if (this.ctx) return;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain();
    this.out.connect(c.destination);
    this.duck = c.createGain(); this.duck.connect(this.out);
    for (const k of ['sfx', 'ambience', 'music', 'ui'] as Channel[]) { this.ch[k] = c.createGain(); this.ch[k].connect(k === 'music' ? this.duck : this.out); }
    this.applyVolumes();
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    void this.load();
  }

  /** Read the published bank and this browser's own assignments, and decode every recording. */
  private async load() {
    const c = this.ctx!;
    const [pub, local, copies] = await Promise.all([publishedBank(), localAll(), this.phone ? phoneCopies() : {}]);
    this.copies = copies;
    const bank: Bank = { ...pub }, blobs: Record<string, Local> = {};
    this.silent.clear();
    for (const [id, l] of Object.entries(local)) {
      if (l.silent) { this.silent.add(id); delete bank[id]; continue; }
      bank[id] = { ...l, file: l.blob ? `local:${id}` : l.file };
      if (l.blob) blobs[id] = l;
    }
    this.bank = bank;
    const next: Record<string, AudioBuffer> = {};
    await Promise.all(Object.entries(bank).map(async ([id, e]) => {
      if (!e.file) return;
      try {
        // A long piece of music is large once decoded: on a phone it is fetched as it is called for (setMusic).
        if (this.phone && id.startsWith('music') && !blobs[id]?.blob) return;
        const data = blobs[id]?.blob ? await blobs[id].blob!.arrayBuffer() : await this.recording(e.file);
        next[id] = await c.decodeAudioData(data);
      } catch { /* keep the stand-in */ }
    }));
    this.buf = next;
    // Loops and music already running restart with their new recordings.
    for (const [id, l] of Object.entries(this.loops)) { if (l.v) { this.stopVoice(l.v, 0.3); l.v = null; } this.setLoop(id, l.want); }
    if (this.music) { this.stopVoice(this.music.v, 0.5); this.music = null; }
    this.setMusic(this.musicWanted as MusicName | null);
  }

  private copies: Record<string, { file: string }> = {};
  private async recording(file: string) { return (await fetch(`/sfx/${this.copies[file]?.file ?? file}`)).arrayBuffer(); }
  /** The phone's music, one piece at a time: the last one is let go once it has faded out. */
  private async fetchMusic(id: string) {
    const e = this.bank[id];
    if (!e?.file || this.coming === id || this.muted) return;
    this.coming = id;
    try {
      const b = await this.ctx!.decodeAudioData(await this.recording(e.file));
      for (const k of Object.keys(this.buf)) if (k.startsWith('music')) delete this.buf[k];
      this.buf[id] = b;
    } catch { this.coming = ''; return; } // no music, then: the next change of scene tries again
    this.coming = '';
    this.setMusic(this.musicWanted as MusicName | null);
  }
  private coming = '';

  /* ---------- volumes ---------- */
  setVolume(k: keyof Volumes, v: number) {
    this.vol[k] = Math.max(0, Math.min(1, v));
    try { localStorage.setItem('tsc:vol', JSON.stringify(this.vol)); } catch { /* ignore */ }
    this.applyVolumes();
  }
  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(this.muted ? 0 : this.vol.master * 0.6, t, 0.03);
    for (const k of Object.keys(this.ch) as Channel[]) this.ch[k].gain.setTargetAtTime(this.vol[k], t, 0.03);
  }
  /** Returns true when sound is now off. */
  toggle(): boolean {
    this.muted = !this.muted;
    try { localStorage.setItem('tsc:mute', this.muted ? '1' : '0'); } catch { /* ignore */ }
    this.applyVolumes();
    if (this.phone && !this.muted && !this.music) this.setMusic(this.musicWanted as MusicName | null);
    return this.muted;
  }

  /* ---------- recordings ---------- */
  private has(id: string) { return !!this.buf[id] && !this.silent.has(id); }
  /** Start a recording through its channel with its trim, gain and fades. */
  private voice(id: string, opts: { gain?: number; rate?: number; loop?: boolean; fadeIn?: number } = {}): Voice | null {
    const c = this.ctx!, b = this.buf[id], e: Entry | undefined = this.bank[id];
    if (!b || !e || this.silent.has(id)) return null;
    const src = c.createBufferSource(), g = c.createGain(), t = c.currentTime;
    const start = Math.min(e.start || 0, b.duration - 0.01), end = Math.min(e.end ?? b.duration, b.duration), len = Math.max(0.01, end - start);
    const rate = opts.rate ?? 1, peak = (e.gain ?? 1) * (opts.gain ?? 1), fi = opts.fadeIn ?? e.fadeIn ?? 0, fo = e.fadeOut ?? 0;
    src.buffer = b; src.playbackRate.value = rate;
    g.gain.setValueAtTime(fi > 0 ? 0 : peak, t);
    if (fi > 0) g.gain.linearRampToValueAtTime(peak, t + fi);
    src.connect(g).connect(this.ch[SOUND[id]?.channel ?? 'sfx']);
    if (opts.loop ?? e.loop) {
      src.loop = true; src.loopStart = start; src.loopEnd = end;
      src.start(t, start);
    } else {
      src.start(t, start, len);
      const dur = len / rate;
      if (fo > 0) { g.gain.setValueAtTime(peak, t + Math.max(fi, dur - fo)); g.gain.linearRampToValueAtTime(0, t + dur); }
    }
    return { src, g };
  }
  private stopVoice(v: Voice, fade: number) {
    const t = this.ctx!.currentTime;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.linearRampToValueAtTime(0, t + fade);
    try { v.src.stop(t + fade + 0.05); } catch { /* already stopped */ }
  }

  /** A looping sound at a level (0 stops it, fading out); used for the deck, the rain and the wind. */
  setLoop(id: string, level: number) {
    const l = this.loops[id] ??= { v: null, want: 0 };
    l.want = level;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (level > 0 && !l.v) {
      l.v = this.voice(id, { loop: true, gain: level, fadeIn: 3 });
    } else if (level > 0 && l.v) {
      const peak = (this.bank[id]?.gain ?? 1) * level;
      l.v.g.gain.cancelScheduledValues(t); l.v.g.gain.setValueAtTime(l.v.g.gain.value, t); l.v.g.gain.linearRampToValueAtTime(peak, t + 1.5);
    } else if (level <= 0 && l.v) { this.stopVoice(l.v, 2.5); l.v = null; }
  }
  setAmbience(on: boolean) { this.setLoop('deck', on ? 0.5 : 0); }
  setRain(on: boolean) { this.setLoop('rain', on ? 0.5 : 0); }
  /** Wind strength 0..1 (0 in a flat calm). */
  setWind(s: number) { this.setLoop('wind', s > 0 ? 0.25 + 0.75 * s : 0); }

  /** The piece of music for this moment, cross-faded; null for none. Nothing assigned: silence. */
  setMusic(id: MusicName | null) {
    this.musicWanted = id;
    if (!this.ctx) return;
    // No recording for the tense stretch: the battle's own music plays on instead of falling silent.
    if (id === 'musicTense' && !this.buf[id] && !this.silent.has(id) && !(this.phone && this.bank[id]?.file)) id = 'musicBattle';
    if (this.music?.id === id) return;
    if (this.music) { this.stopVoice(this.music.v, 2.5); this.music = null; }
    if (id && this.phone && !this.buf[id] && this.bank[id]?.file && !this.silent.has(id)) { void this.fetchMusic(id); return; }
    if (!id || !this.has(id)) return;
    const v = this.voice(id, { loop: true, fadeIn: 2.5 });
    if (v) this.music = { id, v };
  }
  /** A short piece played once over everything (victory, defeat); the music stops under it. */
  sting(id: 'stingWin' | 'stingLose') {
    this.setMusic(null);
    if (this.ctx && !this.muted) this.voice(id);
  }
  /** Music steps back for a moment under something loud. */
  private ducking(amount: number, hold: number) {
    const t = this.ctx!.currentTime, g = this.duck.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(amount, t + 0.1);
    g.setValueAtTime(amount, t + hold); g.linearRampToValueAtTime(1, t + hold + 1.2);
  }

  /* ---------- synthesised stand-ins ---------- */
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  private noise(dest: AudioNode, t: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1: number, q = 1) {
    const c = this.ctx!, src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noiseBuf; src.loop = true;
    flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t); flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, peak, 0.005, dur);
    src.connect(flt).connect(g).connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  private tone(dest: AudioNode, t: number, f0: number, f1: number, dur: number, peak: number, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(g, t, peak, 0.004, dur);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  /* ---------- the great blasts, built up from several recordings at once ---------- */
  private hall: AudioBuffer | null = null;
  /** Where a great blast is mixed: many layers pressed together softly, which keeps them loud without
   *  breaking up and gives the deep ones overtones a laptop's small speakers can play, and a wide echo off the water. Let go of once it has died away. */
  private stage(wet: number, secs: number): GainNode {
    const c = this.ctx!, bus = c.createGain(), lim = c.createWaveShaper(), up = c.createGain();
    // (The curve covers inputs of ±1: the drive before it brings the loudest moments, about ±4, into that range.)
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / 1024) - 1) * 4 * 1.15);
    lim.curve = curve; lim.oversample = '2x'; bus.gain.value = 0.25;
    up.gain.value = 1.75;
    bus.connect(lim).connect(up).connect(this.ch.sfx);
    if (wet > 0) {
      if (!this.hall) {
        const n = Math.round(c.sampleRate * 3.2);
        this.hall = c.createBuffer(2, n, c.sampleRate);
        for (let s = 0; s < 2; s++) { const d = this.hall.getChannelData(s); let low = 0; for (let i = 0; i < n; i++) { const u = i / n; low += (Math.random() * 2 - 1 - low) * (0.5 - 0.44 * u); d[i] = low * (1 - u) ** 3; } }
      }
      const echo = c.createConvolver(), g = c.createGain();
      echo.buffer = this.hall; g.gain.value = wet;
      bus.connect(echo).connect(g).connect(lim);
    }
    setTimeout(() => { bus.disconnect(); up.disconnect(); }, secs * 1000);
    return bus;
  }
  /** One recording as a layer: `at` seconds from now, slower is deeper; `len` cuts it short with a fade. */
  private layer(dest: AudioNode, id: string, at: number, gain: number, rate = 1, len?: number) {
    const b = this.buf[id];
    if (!b || this.silent.has(id)) return;
    const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), g = c.createGain(), dur = Math.min(len ?? 99, b.duration / rate);
    s.buffer = b; s.playbackRate.value = rate;
    g.gain.setValueAtTime(gain, t); g.gain.setValueAtTime(gain, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
    s.connect(g).connect(dest); s.start(t); s.stop(t + dur + 0.05);
  }
  private great(name: SfxName): boolean {
    const t = this.ctx!.currentTime, R = (a: number, b: number) => a + Math.random() * (b - a);
    switch (name) {
      // The ball going through her side: short and dry, so what follows is the bigger sound.
      case 'strike': { const b = this.stage(0, 2); this.layer(b, 'cannon', 0, 0.45, 1.5, 0.4); this.layer(b, 'mast', 0, 0.5, 1.1, 0.7); return true; }
      case 'salvo': { const b = this.stage(0.08, 5), r = R(0.95, 1.3); this.layer(b, 'cannon', 0, 0.32, r, 1); this.layer(b, 'plunge', 0, 0.2, r * 1.1, 0.7); this.noise(b, t, 0.12, 0.3, 'highpass', 2500, 5000); return true; }
      case 'greatblast': {
        const b = this.stage(0.22, 11);
        this.ducking(0.15, 2.6);
        this.noise(b, t, 0.16, 0.9, 'highpass', 1600, 5200); this.noise(b, t, 1.1, 0.7, 'lowpass', 5200, 220);
        this.layer(b, 'cannon', 0, 1, 0.72); this.layer(b, 'plunge', 0, 0.9, 0.7); this.layer(b, 'hit', 0.03, 0.8, 0.8);
        this.tone(b, t, 78, 25, 2.6, 0.9); this.layer(b, 'thunder', 0.25, 0.6, 0.8, 5.5);
        this.layer(b, 'mast', 0.42, 0.5, 0.9); this.layer(b, 'mast', 0.95, 0.35, 0.75);
        for (let i = 0; i < 12; i++) this.noise(b, t + R(0.5, 2.6), 0.05, R(0.05, 0.16), 'bandpass', 2600, 1300, 4);
        return true;
      }
      // The breath before it: everything else falls away and a rush of air swells up, cut off dead.
      case 'fuse': {
        const c = this.ctx!, b = this.stage(0, 2.5), len = 0.88, src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
        this.ducking(0.04, 4.2);
        src.buffer = this.noiseBuf; src.loop = true; flt.type = 'bandpass'; flt.Q.value = 1.1;
        flt.frequency.setValueAtTime(180, t); flt.frequency.exponentialRampToValueAtTime(2600, t + len);
        g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.75, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.03);
        src.connect(flt).connect(g).connect(b); src.start(t); src.stop(t + len + 0.05);
        const o = c.createOscillator(), og = c.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(38, t); o.frequency.exponentialRampToValueAtTime(150, t + len);
        og.gain.setValueAtTime(0.001, t); og.gain.exponentialRampToValueAtTime(0.22, t + len); og.gain.linearRampToValueAtTime(0, t + len + 0.03);
        o.connect(og).connect(b); o.start(t); o.stop(t + len + 0.05);
        this.layer(b, 'creak', 0.05, 0.9, 0.7, 0.8);
        return true;
      }
      case 'cataclysm': {
        const b = this.stage(0.3, 14);
        this.noise(b, t, 0.2, 1, 'highpass', 1400, 6000); this.noise(b, t, 1.8, 0.9, 'lowpass', 6500, 160);
        this.layer(b, 'cannon', 0, 1, 0.6); this.layer(b, 'plunge', 0, 1, 0.55); this.layer(b, 'hit', 0.02, 0.9, 0.65);
        this.tone(b, t, 92, 20, 3.8, 1); this.tone(b, t + 0.45, 60, 22, 2.8, 0.4);
        // The second shock, as the pressure wave comes home, then thunder rolling away over the sea.
        this.layer(b, 'cannon', 0.45, 0.6, 0.5); this.layer(b, 'hit', 0.5, 0.35, 0.5);
        this.layer(b, 'thunder', 0.3, 0.6, 0.65, 8);
        for (const [at, r] of [[0.35, 0.8], [0.8, 0.65], [1.5, 0.85]]) this.layer(b, 'mast', at, 0.55, r);
        for (let i = 0; i < 22; i++) this.noise(b, t + R(0.6, 3.8), 0.05, R(0.05, 0.16), 'bandpass', 2600, 1300, 4);
        return true;
      }
      // The Kraken. An arm across her deck: a wet weight, and timber under it.
      case 'crush': {
        const b = this.stage(0.12, 5);
        this.layer(b, 'plunge', 0, 0.8, 0.75); this.layer(b, 'mast', 0, 0.9, 0.8); this.layer(b, 'cannon', 0, 0.45, 0.5, 0.9); this.tone(b, t, 74, 30, 0.7, 0.7);
        return true;
      }
      // The arms close: a groan from below, hide sliding on wood, and her whole frame complaining. It stops short.
      case 'grasp': {
        const c = this.ctx!, b = this.stage(0.1, 4), len = 1.6;
        this.ducking(0.04, 4.4);
        for (const [f0, f1, a, type] of [[38, 66, 0.75, 'sine'], [57, 99, 0.2, 'sawtooth']] as const) {
          const o = c.createOscillator(), g = c.createGain(), wob = c.createOscillator(), wg = c.createGain();
          o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
          wob.frequency.value = 7; wg.gain.value = 5; wob.connect(wg).connect(o.frequency); wob.start(t); wob.stop(t + len + 0.05);
          g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(a, t + len * 0.8); g.gain.linearRampToValueAtTime(0, t + len);
          o.connect(g).connect(b); o.start(t); o.stop(t + len + 0.05);
        }
        for (const [at, r, a] of [[0.1, 0.8, 0.8], [0.5, 0.62, 1], [0.85, 0.72, 1.1], [1.15, 0.9, 1.2]]) this.layer(b, 'creak', at, a, r, len - at);
        for (const at of [0.7, 1.05, 1.3]) this.layer(b, 'mast', at, 0.4, R(1, 1.3), Math.min(0.35, len - at));
        this.noise(b, t + 0.1, 1.3, 0.16, 'bandpass', 260, 900, 1.5);
        return true;
      }
      // She breaks: a tree felled a hundred times over, and the beast's own voice under it.
      case 'rend': {
        const b = this.stage(0.28, 9);
        this.noise(b, t, 0.14, 1, 'highpass', 1500, 5200);
        this.layer(b, 'mast', 0, 1.3, 0.68); this.layer(b, 'mast', 0.05, 1, 0.95); this.layer(b, 'mast', 0.24, 0.8, 0.55); this.layer(b, 'mast', 0.5, 0.5, 0.8);
        this.layer(b, 'cannon', 0, 0.75, 0.55, 1.6); this.layer(b, 'plunge', 0, 0.7, 0.6); this.tone(b, t, 88, 26, 1.5, 0.9);
        this.tone(b, t + 0.12, 74, 39, 2.3, 0.5, 'sawtooth'); this.tone(b, t + 0.12, 111, 57, 2, 0.22, 'square'); this.noise(b, t + 0.12, 2.1, 0.4, 'lowpass', 620, 110);
        return true;
      }
      // And the sea shuts over the place.
      case 'maw': {
        const b = this.stage(0.32, 11);
        this.layer(b, 'plunge', 0, 1.3, 0.5); this.layer(b, 'plunge', 0.04, 0.9, 0.85); this.layer(b, 'cannon', 0, 0.8, 0.45); this.layer(b, 'plunge', 0.4, 0.6, 0.6);
        this.tone(b, t, 82, 20, 3, 1); this.noise(b, t, 1.9, 0.8, 'lowpass', 3400, 150); this.noise(b, t + 0.35, 2.4, 0.35, 'bandpass', 2600, 600, 0.5);
        for (let i = 0; i < 18; i++) { const f = R(120, 330); this.tone(b, t + R(0.9, 3), f, f * 1.8, 0.08, R(0.05, 0.16)); }
        return true;
      }
      // The music falls away and nothing takes its place.
      case 'hush': this.ducking(0.04, 4.6); return true;
      // Something huge coming up from below: a groan that climbs, and water beginning to boil.
      case 'deep': {
        const c = this.ctx!, b = this.stage(0, 2.5), len = 0.92;
        this.ducking(0.04, 4.6);
        for (const [f0, f1, a, type] of [[30, 84, 0.9, 'sine'], [45, 128, 0.35, 'sawtooth']] as const) {
          const o = c.createOscillator(), g = c.createGain();
          o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
          g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(a, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.03);
          o.connect(g).connect(b); o.start(t); o.stop(t + len + 0.05);
        }
        for (let i = 0; i < 16; i++) { const at = len * Math.sqrt((i + 1) / 17), f = R(160, 420); this.tone(b, t + at, f, f * 1.9, 0.07, 0.1 + 0.25 * i / 16); }
        this.layer(b, 'creak', 0.1, 0.9, 0.55, 0.8);
        return true;
      }
      // The sea bursting open: a blow from underneath, then a roar of falling water.
      case 'geyser': {
        const b = this.stage(0.25, 9);
        this.layer(b, 'plunge', 0, 1.2, 0.6); this.layer(b, 'plunge', 0.05, 0.8, 0.95); this.layer(b, 'cannon', 0, 0.8, 0.5);
        this.tone(b, t, 100, 26, 1.6, 1); this.noise(b, t, 1.5, 0.9, 'bandpass', 700, 3400, 0.5); this.noise(b, t + 0.5, 2.6, 0.5, 'bandpass', 3000, 700, 0.5);
        this.layer(b, 'mast', 0.1, 0.5, 0.7);
        return true;
      }
      case 'gulp': { const b = this.stage(0.2, 7); this.layer(b, 'plunge', 0, 0.75, 0.5); this.noise(b, t, 1.8, 0.3, 'lowpass', 1400, 150); return true; }
    }
    return false;
  }

  play(name: SfxName) {
    if (!this.ctx || this.muted || this.silent.has(name)) return;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const t = this.ctx.currentTime, jitter = (a: number) => 1 - a + Math.random() * 2 * a;
    if (this.great(name)) return;
    if (name === 'explosion' || name === 'roar') this.ducking(0.35, 1.5);
    // Recorded sounds first.
    if (name === 'thunder' && this.has('thunder')) {
      // A new clap cuts the long rumble of the last one short, so storms never pile up into a roar.
      const prev = this.thunderVoice;
      if (prev) { prev.gain.cancelScheduledValues(t); prev.gain.setValueAtTime(prev.gain.value, t); prev.gain.linearRampToValueAtTime(0, t + 0.8); }
      this.thunderVoice = this.voice('thunder')?.g ?? null;
      return;
    }
    const rate = { cannon: jitter(0.06), gull: jitter(0.1), plunge: jitter(0.08), hit: jitter(0.05), cardHover: jitter(0.05), click: jitter(0.03), slam: jitter(0.06) } as Record<string, number>;
    if (name === 'splash' && this.has('plunge')) name = 'plunge';
    // Until the bottle has its own splash, a lighter take of the ball's plunge stands in.
    if (name === 'bottleSplash' && !this.has('bottleSplash') && this.has('plunge')) { this.voice('plunge', { gain: 0.5, rate: 1.25 }); return; }
    if (this.has(name)) {
      this.voice(name, { rate: rate[name] });
      // A hit booms under its crackle when the boom itself is not recorded.
      if (name === 'hit') this.tone(this.ch.sfx, t, 110, 42, 0.4, 0.45, 'triangle');
      return;
    }
    if (!SYNTH.has(name)) return;
    const sfx = this.ch.sfx, ui = this.ch.ui;
    if (name === 'treasure') name = 'coin';
    switch (name) {
      case 'cannon': this.tone(sfx, t, 150, 38, 0.5, 0.9); this.noise(sfx, t, 0.45, 0.6, 'lowpass', 2400, 180); break;
      case 'splash': case 'plunge': this.noise(sfx, t, 0.6, 0.35, 'bandpass', 2600, 500, 0.8); break;
      case 'hit': this.noise(sfx, t, 0.55, 0.8, 'lowpass', 3800, 240); this.tone(sfx, t, 110, 42, 0.4, 0.6, 'triangle'); this.noise(sfx, t + 0.05, 0.25, 0.3, 'highpass', 2400, 5200); break;
      case 'clang': for (const f of [620, 933, 1410, 2190]) this.tone(sfx, t, f, f * 0.995, 0.9, 0.16, 'triangle'); this.noise(sfx, t, 0.08, 0.4, 'highpass', 3000, 6000); break;
      case 'sink': this.tone(sfx, t, 90, 30, 1.8, 0.4, 'sawtooth'); this.noise(sfx, t, 2, 0.25, 'lowpass', 900, 120); break;
      case 'coin': this.tone(ui, t, 1760, 1760, 0.18, 0.2); this.tone(ui, t + 0.07, 2637, 2637, 0.3, 0.18); break;
      case 'glass': this.tone(sfx, t, 520, 1040, 0.5, 0.12); break;
      case 'click': this.noise(ui, t, 0.04, 0.3, 'bandpass', 1800, 900, 3); this.tone(ui, t, 320, 180, 0.06, 0.2, 'square'); break;
      case 'bell': for (const [f, a] of [[660, 0.3], [1320, 0.14], [1985, 0.08]]) this.tone(ui, t, f, f, 1.6, a); break;
      case 'roar': this.tone(sfx, t, 70, 38, 2.2, 0.55, 'sawtooth'); this.tone(sfx, t, 104, 55, 2.0, 0.3, 'square'); this.noise(sfx, t, 2.4, 0.4, 'lowpass', 500, 90); break;
      case 'thunder': this.noise(this.ch.ambience, t, 1.8, 0.5, 'lowpass', 900, 70); this.tone(this.ch.ambience, t, 60, 32, 1.2, 0.35); break;
      // The magazine: a deep thump with a long rolling tail, and the crackle of timber thrown into the air.
      case 'explosion':
        this.tone(sfx, t, 58, 24, 2.6, 0.95); this.tone(sfx, t, 90, 35, 0.9, 0.6, 'triangle');
        this.noise(sfx, t, 3.2, 0.9, 'lowpass', 2600, 70); this.noise(sfx, t + 0.02, 0.5, 0.5, 'highpass', 1800, 4200);
        for (let i = 0; i < 7; i++) this.noise(sfx, t + 0.25 + Math.random() * 1.4, 0.05, 0.25, 'bandpass', 2400, 1400, 4);
        break;
      case 'bottleThrow': this.noise(sfx, t, 0.35, 0.22, 'bandpass', 600, 2400, 1.5); this.noise(sfx, t + 0.12, 0.3, 0.12, 'bandpass', 900, 3000, 2); break;
      case 'bottleSplash': this.noise(sfx, t, 0.45, 0.3, 'bandpass', 2200, 600, 0.9); this.tone(sfx, t, 520, 180, 0.12, 0.12); break;
      case 'tick': this.tone(ui, t, 1900, 1700, 0.04, 0.12, 'square'); this.noise(ui, t, 0.02, 0.15, 'bandpass', 3000, 2500, 4); break;
      case 'steam': this.noise(sfx, t, 2.4, 0.35, 'highpass', 3200, 1800, 0.7); this.noise(sfx, t + 0.1, 1.8, 0.2, 'bandpass', 900, 300, 1); break;
      case 'mast': this.noise(sfx, t, 0.35, 0.4, 'bandpass', 2600, 500, 2); this.tone(sfx, t, 160, 60, 0.5, 0.3, 'triangle'); this.noise(sfx, t + 0.05, 0.7, 0.3, 'bandpass', 2600, 500, 0.8); break;
      case 'creak': this.tone(sfx, t, 180, 240, 0.35, 0.07, 'sawtooth'); this.noise(sfx, t, 0.5, 0.12, 'bandpass', 700, 1500, 2); break;
    }
  }
}
