export type SoundName = 'move' | 'capture' | 'check' | 'end';

/** Sonidos sintetizados con Web Audio: no hacen falta archivos. */
export class Sounds {
  enabled = true;
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Los navegadores solo permiten sonido tras una acción de la persona. */
  unlock(): void {
    if (!this.enabled) return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
  }

  play(name: SoundName, delay = 0): void {
    const context = this.context;
    if (!this.enabled || !context || context.state !== 'running') return;
    const at = context.currentTime + delay;
    if (name === 'move') this.knock(at, 190, 0.5);
    if (name === 'capture') {
      this.knock(at, 260, 0.6);
      this.knock(at + 0.07, 150, 0.7);
    }
    if (name === 'check') {
      this.tone(at, 660, 0.16, 0.16);
      this.tone(at + 0.12, 880, 0.25, 0.16);
    }
    if (name === 'end') {
      [392, 494, 587, 784].forEach((f, i) => this.tone(at + i * 0.13, f, 0.55, 0.13));
    }
  }

  /** Golpe seco de madera: ruido filtrado más un tono grave que decae rápido. */
  private knock(at: number, frequency: number, volume: number): void {
    const context = this.context!;
    if (!this.noise) {
      this.noise = context.createBuffer(1, context.sampleRate * 0.1, context.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = context.createBufferSource();
    source.buffer = this.noise;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency * 6;
    source.connect(filter).connect(this.envelope(at, volume * 0.6, 0.05));
    source.start(at);
    this.tone(at, frequency, 0.1, volume);
  }

  private tone(at: number, frequency: number, duration: number, volume: number): void {
    const oscillator = this.context!.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.value = frequency;
    oscillator.connect(this.envelope(at, volume, duration));
    oscillator.start(at);
    oscillator.stop(at + duration + 0.05);
  }

  private envelope(at: number, volume: number, duration: number): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(0, 0);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, at + duration);
    gain.connect(this.context!.destination);
    return gain;
  }
}
