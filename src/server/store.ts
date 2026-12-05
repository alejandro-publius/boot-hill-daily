// Minimal Redis-compatible key-value, hash, and sorted-set store port.
// Matches @devvit/web/server's `redis` client while supporting deterministic
// in-memory unit tests and the local multi-user preview harness.

export interface ZEntry {
  member: string;
  score: number;
}

export interface ZRangeOpts {
  by?: 'rank' | 'score' | 'lex';
  reverse?: boolean;
}

export interface KeyValueStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
  del(...keys: string[]): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, fieldValues: Record<string, string>): Promise<unknown>;
  hSetNX(key: string, field: string, value: string): Promise<number>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, value: number): Promise<number>;
  zAdd(key: string, ...members: ZEntry[]): Promise<unknown>;
  zRange(
    key: string,
    start: number,
    stop: number,
    options?: ZRangeOpts,
  ): Promise<ZEntry[]>;
  zCard(key: string): Promise<number>;
}

export class InMemoryStore implements KeyValueStore {
  private readonly strings = new Map<string, string>();
  private readonly hashes = new Map<string, Map<string, string>>();
  private readonly zsets = new Map<string, Map<string, number>>();
  public readonly expirations = new Map<string, number>();

  async get(key: string): Promise<string | undefined> {
    return this.strings.get(key);
  }

  async set(key: string, value: string): Promise<string> {
    this.strings.set(key, value);
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    let removed = 0;
    for (const k of keys) {
      if (this.strings.delete(k)) removed += 1;
      if (this.hashes.delete(k)) removed += 1;
      if (this.zsets.delete(k)) removed += 1;
      this.expirations.delete(k);
    }
    return removed;
  }

  async expire(key: string, seconds: number): Promise<number> {
    this.expirations.set(key, seconds);
    return 1;
  }

  async hGet(key: string, field: string): Promise<string | undefined> {
    return this.hashes.get(key)?.get(field);
  }

  async hSet(key: string, fieldValues: Record<string, string>): Promise<number> {
    let map = this.hashes.get(key);
    if (!map) {
      map = new Map();
      this.hashes.set(key, map);
    }
    let added = 0;
    for (const [f, v] of Object.entries(fieldValues)) {
      if (!map.has(f)) added += 1;
      map.set(f, v);
    }
    return added;
  }

  async hSetNX(key: string, field: string, value: string): Promise<number> {
    let map = this.hashes.get(key);
    if (!map) {
      map = new Map();
      this.hashes.set(key, map);
    }
    if (map.has(field)) return 0;
    map.set(field, value);
    return 1;
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const map = this.hashes.get(key);
    if (!map) return {};
    return Object.fromEntries(map.entries());
  }

  async hIncrBy(key: string, field: string, value: number): Promise<number> {
    let map = this.hashes.get(key);
    if (!map) {
      map = new Map();
      this.hashes.set(key, map);
    }
    const next = Number(map.get(field) ?? '0') + value;
    map.set(field, String(next));
    return next;
  }

  async zAdd(key: string, ...members: ZEntry[]): Promise<number> {
    let z = this.zsets.get(key);
    if (!z) {
      z = new Map();
      this.zsets.set(key, z);
    }
    let added = 0;
    for (const m of members) {
      if (!z.has(m.member)) added += 1;
      z.set(m.member, m.score);
    }
    return added;
  }

  async zRange(
    key: string,
    start: number,
    stop: number,
    options?: ZRangeOpts,
  ): Promise<ZEntry[]> {
    const z = this.zsets.get(key);
    if (!z) return [];
    const sorted = [...z.entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) =>
        options?.reverse
          ? b.score - a.score || a.member.localeCompare(b.member)
          : a.score - b.score || a.member.localeCompare(b.member),
      );
    const len = sorted.length;
    const s = start < 0 ? Math.max(0, len + start) : start;
    const e = stop < 0 ? len + stop : stop;
    return sorted.slice(s, e + 1);
  }

  async zCard(key: string): Promise<number> {
    return this.zsets.get(key)?.size ?? 0;
  }
}
