// The rules of the race, exactly as the contract applies them (contracts/race/src/lib.rs).
// The website uses this to draw rates and forecasts without a request per route, and to run
// rehearsals offline. The contract alone decides what really happens. The weather function is
// checked against values the contract itself produced: shared/weather-vectors.json.
import { sha256 } from "@noble/hashes/sha2.js";
import world from "../../shared/world.json" with { type: "json" };

export const LIMIT = 80;
export const SPELL = 8;
export const ONE = 10_000_000n;
export const STAKE = 20_000n * ONE;
export const STORM = -2147483648;
export const HOME = 0;
const BPS = 10_000n;

export interface City { id: string; name: string; ccy: string; sym: string; rate: number; lon: number; lat: number }
export interface Route { ix: number; from: number; to: number; ledgers: number }

export const CITIES: City[] = world.cities;
/** Every currency is its own testnet asset. The 80 keeps them from being mistaken for real ones. */
export const assetCode = (c: City) => `${c.ccy}80`;
const index = new Map(CITIES.map((c, i) => [c.id, i]));
export const ROUTES: Route[] = (world.routes as [string, string, number][]).map(([a, b, ledgers], ix) => ({ ix, from: index.get(a)!, to: index.get(b)!, ledgers }));
export const RATES: bigint[] = CITIES.map((c) => BigInt(Math.round(c.rate * 1e7)));
export const routesFrom = (city: number) => ROUTES.filter((r) => r.from === city);

const cache = new Map<string, number[]>();
/** Premium or discount on every route in hundredths of a percent, or STORM, for one spell. */
export function weather(day: number, spell: number): number[] {
  const key = `${day}:${spell}`;
  let out = cache.get(key);
  if (out) return out;
  out = [];
  for (let page = 0; page * 16 < ROUTES.length; page++) {
    const seed = new Uint8Array(3 + 8 + 4 + 4);
    seed.set([0x38, 0x30, 0x4c]); // "80L"
    const v = new DataView(seed.buffer);
    v.setBigUint64(3, BigInt(day));
    v.setUint32(11, spell);
    v.setUint32(15, page);
    const hash = sha256(seed);
    for (let i = 0; i < 16 && page * 16 + i < ROUTES.length; i++) {
      const roll = (hash[i * 2] << 8) | hash[i * 2 + 1];
      out.push(spell > 0 && roll % 100 < 11 ? STORM : (Math.floor(roll / 100) % 121) * 10 - 400);
    }
  }
  cache.set(key, out);
  return out;
}

export const spellAt = (elapsed: number) => Math.floor(elapsed / SPELL);

export function convert(amount: bigint, from: number, to: number, bps: number): bigint {
  return (amount * RATES[to] * (BPS + BigInt(bps))) / (RATES[from] * BPS);
}

/** What a purse is worth in pounds at the base rates, before any route's premium. */
export const inPounds = (amount: bigint, city: number) => (amount * RATES[HOME]) / RATES[city];

/** Fewest ledgers in transit from each city back to London, ignoring storms. */
export const LEDGERS_HOME: number[] = (() => {
  const d = CITIES.map(() => Infinity);
  for (const r of [...ROUTES].reverse()) d[r.from] = Math.min(d[r.from], r.ledgers + (r.to === HOME ? 0 : d[r.to]));
  return d;
})();

export interface Option { to: number; bps: number; next: number; ledgers: number; lands: number; spare: number; onward: { to: number; bps: number } | null }
/** Open routes that can still reach London in time, with what is known one forecast ahead. */
export function options(day: number, city: number, at: number): Option[] {
  const now = weather(day, spellAt(at)), next = weather(day, spellAt(at) + 1);
  return routesFrom(city).filter((r) => now[r.ix] !== STORM).map((r) => {
    const lands = at + r.ledgers, leaves = spellAt(lands + 1), then = r.to !== HOME && leaves <= spellAt(at) + 1 ? weather(day, leaves) : null;
    const onward = then ? routesFrom(r.to).filter((x) => then[x.ix] !== STORM).map((x) => ({ to: x.to, bps: then[x.ix] })).sort((a, b) => b.bps - a.bps)[0] ?? null : null;
    return { to: r.to, bps: now[r.ix], next: next[r.ix], ledgers: r.ledgers, lands, spare: LIMIT - lands - (r.to === HOME ? 0 : LEDGERS_HOME[r.to]), onward };
  }).filter((o) => o.spare >= 0);
}

/** The house bot's rule of thumb: the best rate two legs ahead, with ledgers kept back to get home. */
export function decide(day: number, city: number, at: number): { to: number; bps: number; ledgers: number } | null {
  const now = spellAt(at), score = (o: Option) => o.bps + (o.to !== HOME && spellAt(o.lands + 1) <= now + 1 ? Math.max(-400, o.onward?.bps ?? -400) : 0) * 0.6 - (o.ledgers - 5) * 25;
  return options(day, city, at).filter((o) => o.to === HOME || o.spare >= 8).sort((a, b) => score(b) - score(a))[0] ?? null;
}

/** The richest possible trip on a day for someone who knew every forecast in advance, leaving at
 *  ledger 1. Used only to show, after a trip, how close it came. */
export function perfectTrip(day: number): { purse: number; path: number[] } {
  type Node = { gain: number; next?: { to: number; at: number } };
  const memo = new Map<number, Node>();
  const best = (city: number, t: number): Node => {
    const key = city * 100 + t;
    const hit = memo.get(key);
    if (hit) return hit;
    let out: Node = { gain: 0 };
    if (t < LIMIT) {
      out = best(city, t + 1); // wait a ledger
      const w = weather(day, spellAt(t));
      for (const r of routesFrom(city)) {
        const at = t + r.ledgers;
        if (w[r.ix] === STORM || at > LIMIT) continue;
        const rest = r.to === HOME ? 1 : best(r.to, at).gain;
        const gain = (1 + w[r.ix] / 10_000) * rest;
        if (gain > out.gain) out = { gain, next: { to: r.to, at } };
      }
    }
    memo.set(key, out);
    return out;
  };
  const path = [HOME];
  let n = best(HOME, 1);
  const purse = 20_000 * n.gain;
  while (n.next) { path.push(n.next.to); if (n.next.to === HOME) break; n = best(n.next.to, n.next.at); }
  return { purse, path };
}

const plain = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
/** "£20,000.00", or without pence for large sums. */
export function money(amount: bigint, city: number, short = false): string {
  const n = Number(amount) / 1e7;
  const s = CITIES[city].sym;
  return `${s}${/[A-Za-z]{3}$/.test(s) ? " " : ""}${short || n >= 1e6 ? whole.format(n) : plain.format(n)}`;
}
export const percent = (bps: number) => `${bps > 0 ? "+" : bps < 0 ? "−" : ""}${Math.abs(bps / 100).toFixed(1)}%`;

export const validName = (s: string) => /^[A-Za-z0-9_-]([A-Za-z0-9 _-]{0,14}[A-Za-z0-9_-])$/.test(s);
