export interface Delay {
  count: number
  median: number
  p95: number
  max: number
}

/** Round-trip times in milliseconds. Keeps the last ones only, so that a bad minute doesn't stay forever. */
export class Delays {
  private times: number[] = []
  constructor(private readonly most = 120) {}

  add(ms: number) {
    this.times.push(ms)
    if (this.times.length > this.most) this.times.shift()
  }

  summary(): Delay | null {
    const sorted = this.times.toSorted((a, b) => a - b)
    const at = (part: number) => round(sorted[Math.ceil(sorted.length * part) - 1] ?? 0)
    return sorted.length ? { count: sorted.length, median: at(0.5), p95: at(0.95), max: at(1) } : null
  }
}

const round = (ms: number) => Math.round(ms * 10) / 10
