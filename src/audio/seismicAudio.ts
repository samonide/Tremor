/**
 * Pure Web Audio API tactile sub-bass seismic synthesizer.
 * Unmuted by default; automatically resumes on the first user gesture if a browser
 * suspends autoplay AudioContext, and disconnects all nodes cleanly on mute.
 */

export class SeismicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private humNodes: AudioNode[] = [];
  private enabled = false;
  private desiredEnabled = true;

  public isEnabled(): boolean {
    return this.desiredEnabled;
  }

  public isRunning(): boolean {
    return this.enabled && this.ctx?.state === 'running';
  }

  public async setEnabled(next: boolean): Promise<boolean> {
    this.desiredEnabled = next;

    if (!next) {
      this.stopAndCleanup();
      this.enabled = false;
      return false;
    }

    if (this.enabled && this.ctx?.state === 'running') {
      return true;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return true;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }

      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          // Browser requires a user gesture before resuming; keep desiredEnabled = true
          // and unlock automatically on the first pointer/key event.
        }
      }

      if (this.ctx.state === 'running' && !this.masterGain) {
        this.startGraph();
        this.enabled = true;
      }

      return true;
    } catch {
      return true;
    }
  }

  /**
   * Called on first user gesture when audio is enabled by default to seamlessly
   * resume a browser-suspended AudioContext.
   */
  public async unlockIfNeeded(): Promise<void> {
    if (!this.desiredEnabled) return;
    if (this.enabled && this.ctx?.state === 'running') return;
    await this.setEnabled(true);
  }

  private startGraph(): void {
    if (!this.ctx) return;
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    this.masterGain.gain.exponentialRampToValueAtTime(0.55, this.ctx.currentTime + 0.35);
    this.masterGain.connect(this.ctx.destination);
    this.startMechanicalDrumHum();
  }

  private startMechanicalDrumHum(): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;

    // 1. Subtle mechanical drum motor fundamental (~54 Hz)
    const motorOsc = ctx.createOscillator();
    motorOsc.type = 'sine';
    motorOsc.frequency.setValueAtTime(54, ctx.currentTime);

    const motorGain = ctx.createGain();
    motorGain.gain.setValueAtTime(0.022, ctx.currentTime);

    motorOsc.connect(motorGain);
    motorGain.connect(this.masterGain);
    motorOsc.start();

    // 2. Soft paper-feed friction bed (bandpass-filtered brownian noise)
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.5;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(160, ctx.currentTime);
    filter.Q.setValueAtTime(0.7, ctx.currentTime);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.016, ctx.currentTime);

    noiseSource.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.masterGain);
    noiseSource.start();

    this.humNodes = [motorOsc, motorGain, noiseSource, filter, noiseGain];
  }

  /**
   * Triggers a resonant sub-bass seismic thump pitched inversely to magnitude.
   */
  public triggerQuakeTone(mag: number, depthKm: number): void {
    if (!this.desiredEnabled) return;
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      void this.unlockIfNeeded();
      return;
    }

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const clampedMag = Math.max(1.0, Math.min(8.5, mag));

    const baseFreq = Math.max(30, 118 - clampedMag * 12.2);
    const duration = Math.max(0.45, Math.min(2.6, 0.35 + clampedMag * 0.28));
    const gainPeak = Math.max(0.08, Math.min(0.48, 0.06 + clampedMag * 0.055));

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.35, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, baseFreq * 0.72), now + duration);

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(baseFreq * 0.5, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const depthDamp = Math.max(70, 260 - Math.min(180, depthKm * 0.35));
    lp.frequency.setValueAtTime(depthDamp, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(lp);
    subOsc.connect(lp);
    lp.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    subOsc.start(now);
    osc.stop(now + duration + 0.05);
    subOsc.stop(now + duration + 0.05);

    osc.onended = () => {
      try {
        osc.disconnect();
        subOsc.disconnect();
        lp.disconnect();
        env.disconnect();
      } catch {
        // Already disconnected
      }
    };
  }

  private stopAndCleanup(): void {
    const ctx = this.ctx;
    if (this.masterGain && ctx) {
      try {
        const now = ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(0.0001, now, 0.04);
      } catch {
        // Ignore
      }
    }

    const nodes = this.humNodes;
    this.humNodes = [];
    for (const node of nodes) {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore
      }
    }

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore
      }
      this.masterGain = null;
    }

    if (ctx && ctx.state === 'running') {
      void ctx.suspend().catch(() => {});
    }
  }

  public dispose(): void {
    this.stopAndCleanup();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.enabled = false;
    this.desiredEnabled = false;
  }
}
