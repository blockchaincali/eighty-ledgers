// One interface, two referees. ChainEngine plays on Stellar testnet through the contract.
// RehearsalEngine applies the same rules in this browser with a five-second clock, for practice
// or for when the network can't be reached. Rehearsals never reach the leaderboard.
import { HOME, LIMIT, ROUTES, STAKE, STORM, convert, spellAt, weather } from "./rules";

export interface Run { name: string; day: number; start: number; arrives: number; purse: bigint; path: number[]; finished: boolean }
export interface Entry { player: string; name: string; purse: bigint; ledgers: number; path: number[] }
export interface Passport { departures: number; circuits: number; best: bigint; stamps: number; streak: number; last_day: number }
/** One move that happened: a transaction on testnet, or nothing but memory in a rehearsal. */
export interface Receipt { run: Run; hash?: string; fee: bigint }

export type Problem = "storm" | "slippage" | "transit" | "late" | "network" | "funds" | "other";
export class GameError extends Error {
  kind: Problem;
  constructor(kind: Problem, message: string) { super(message); this.kind = kind; }
}

export interface Engine {
  readonly live: boolean;
  readonly address: string | null;
  /** The newest ledger that has closed. */
  ledger(): Promise<number>;
  start(name: string, step: (s: string) => void): Promise<Receipt>;
  hop(to: number, minOut: bigint): Promise<Receipt>;
  /** A trip already under way, for someone who reloads the page. */
  resume(): Promise<Run | null>;
}

export const today = () => Math.floor(Date.now() / 86_400_000);

export class RehearsalEngine implements Engine {
  readonly live = false;
  readonly address = null;
  private run: Run | null = null;
  private zero = Date.now();
  private msPerLedger: number;
  constructor(msPerLedger = 5000) { this.msPerLedger = msPerLedger; }
  private now() { return 1_000 + Math.floor((Date.now() - this.zero) / this.msPerLedger); }
  async ledger() { return this.now(); }
  async start(name: string) {
    const at = this.now() + 1;
    this.run = { name, day: today(), start: at, arrives: at, purse: STAKE, path: [HOME], finished: false };
    return { run: this.run, fee: 0n };
  }
  async hop(to: number, minOut: bigint) {
    const run = this.run;
    if (!run || run.finished) throw new GameError("other", "Start a trip first.");
    await new Promise((r) => setTimeout(r, 700));
    const now = this.now() + 1, from = run.path.at(-1)!;
    const route = ROUTES.find((r) => r.from === from && r.to === to);
    if (!route) throw new GameError("other", "There is no route between these cities.");
    if (now < run.arrives) throw new GameError("transit", "You're still travelling.");
    const arrives = now + route.ledgers;
    if (to === HOME && arrives > run.start + LIMIT) throw new GameError("late", LATE);
    const bps = weather(run.day, spellAt(now - run.start))[route.ix];
    if (bps === STORM) throw new GameError("storm", STORMY);
    const purse = convert(run.purse, from, to, bps);
    if (purse < minOut) throw new GameError("slippage", SLIPPED);
    this.run = { ...run, purse, arrives, path: [...run.path, to], finished: to === HOME };
    return { run: this.run, fee: 0n };
  }
  async resume() { return null; }
}

export const LATE = "That leg would reach London after ledger 80.";
export const STORMY = "A storm closed that route before your transaction landed. Nothing was swapped.";
export const SLIPPED = "The rate moved before your transaction landed, so the swap was called off. Your money hasn't moved.";
