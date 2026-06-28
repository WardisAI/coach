/**
 * Signal smoothing for noisy pose-derived scalars (joint angles, spreads).
 * The One-Euro filter gives low lag at speed and strong smoothing at rest,
 * which is exactly what rep-counting state machines need to avoid jitter.
 * Reference: Casiez, Roussel, Vogel (2012), "1€ Filter".
 */

export class OneEuroFilter {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;

  /**
   * @param minCutoff lower = more smoothing at low speed (default 1.2 Hz)
   * @param beta      higher = less lag at high speed (default 0.02)
   * @param dCutoff   cutoff for the derivative (default 1.0 Hz)
   */
  constructor(minCutoff = 1.2, beta = 0.02, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = 0;
  }

  /** Filter value `x` observed at time `tMs` (milliseconds). */
  filter(x: number, tMs: number): number {
    if (Number.isNaN(x)) return this.xPrev ?? x;
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = tMs;
      return x;
    }
    const dt = Math.max((tMs - this.tPrev) / 1000, 1e-3); // seconds
    const dx = (x - this.xPrev) / dt;
    const edx = OneEuroFilter.lowpass(dx, this.dxPrev, OneEuroFilter.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    const xHat = OneEuroFilter.lowpass(x, this.xPrev, OneEuroFilter.alpha(cutoff, dt));
    this.xPrev = xHat;
    this.dxPrev = edx;
    this.tPrev = tMs;
    return xHat;
  }

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  private static lowpass(x: number, prev: number, a: number): number {
    return a * x + (1 - a) * prev;
  }
}

/** Simple exponential moving average for slowly-varying signals. */
export class Ema {
  private value: number | null = null;
  constructor(private alpha = 0.4) {}
  reset(): void {
    this.value = null;
  }
  push(x: number): number {
    if (Number.isNaN(x)) return this.value ?? x;
    this.value = this.value === null ? x : this.alpha * x + (1 - this.alpha) * this.value;
    return this.value;
  }
  get(): number | null {
    return this.value;
  }
}
