interface Bucket {
  count: number
  resetAt: number
}

/** Պահվող բանալիների առավելագույն քանակը, որ հիշողությունը չաճի անսահման։ */
const DEFAULT_MAX_KEYS = 10_000

/** Պարզ in-memory սահմանափակիչ (օր.՝ գաղտնաբառի կոպիտ ընտրության դեմ)։ */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>()
  private readonly limit: number
  private readonly windowMs: number
  private readonly maxKeys: number

  constructor(limit: number, windowMs: number, maxKeys = DEFAULT_MAX_KEYS) {
    this.limit = limit
    this.windowMs = windowMs
    this.maxKeys = maxKeys
  }

  /** Պահված բանալիների քանակը (թեստերի և դիտարկման համար)։ */
  get size(): number {
    return this.buckets.size
  }

  /** Վերադարձնում է false, եթե սահմանաչափը գերազանցված է։ */
  consume(key: string): boolean {
    const now = Date.now()
    const bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs })
      this.cleanup(now)
      return true
    }
    bucket.count++
    return bucket.count <= this.limit
  }

  /** Արդեն սպառվա՞ծ է սահմանը՝ առանց նոր փորձ հաշվելու։ */
  isLimited(key: string): boolean {
    const bucket = this.buckets.get(key)
    return Boolean(bucket && bucket.resetAt > Date.now() && bucket.count >= this.limit)
  }

  reset(key: string): void {
    this.buckets.delete(key)
  }

  private cleanup(now: number) {
    if (this.buckets.size < Math.min(1000, this.maxKeys)) return
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key)
    }
    // Հարձակման դեպքում (հազարավոր տարբեր բանալիներ մեկ պատուհանում) ամենահները
    // դուրս են մղվում. Map-ը պահում է ավելացման հերթականությունը
    for (const key of this.buckets.keys()) {
      if (this.buckets.size <= this.maxKeys) break
      this.buckets.delete(key)
    }
  }
}
