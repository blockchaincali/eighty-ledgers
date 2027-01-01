// Everything that talks to Stellar testnet. The player is a throwaway key made in this browser and
// funded by Friendbot, so there is no wallet to install and nothing of value to lose.
import { Account, Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, type xdr } from "@stellar/stellar-sdk";
import deployment from "../../deployments/testnet.json";
import { CITIES, assetCode } from "./rules";
import { GameError, LATE, SLIPPED, STORMY, type Engine, type Entry, type Passport, type Receipt, type Run } from "./engine";

export const CONTRACT: string = deployment.contract;
export const ISSUER: string = deployment.issuer;
export const EXPLORER = "https://stellar.expert/explorer/testnet";
const server = new rpc.Server(deployment.rpc);
const contract = CONTRACT ? new Contract(CONTRACT) : null;
const KEY = "eighty-ledgers.testnet-key", TRUST = "eighty-ledgers.trusts";
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
// Well above the minimum, so a busy testnet doesn't cost a player ledgers. It is test money.
const FEE = String(Number(BASE_FEE) * 100);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BUSY = /queue full|retry later|try again|too many requests|rate limit|\b(429|502|503|504)\b|timeout|timed out|network error|failed to fetch/i;
async function retry<T>(fn: () => Promise<T>, tries = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= tries - 1 || !BUSY.test(String((e as Error)?.message))) throw e;
      await sleep(350 * 2 ** i + Math.random() * 200);
    }
  }
}

const num = (v: unknown) => Number(v as bigint);
const toRun = (r: Record<string, unknown>): Run => ({ name: String(r.name), day: num(r.day), start: num(r.start), arrives: num(r.arrives), purse: BigInt(r.purse as bigint), path: (r.path as unknown[]).map(num), finished: Boolean(r.finished) });

async function view<T>(method: string, ...args: xdr.ScVal[]): Promise<T> {
  if (!contract) throw new GameError("network", "The contract isn't deployed yet.");
  const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(contract.call(method, ...args)).setTimeout(30).build();
  const sim = await retry(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim)) throw new GameError("other", sim.error);
  return scValToNative(sim.result!.retval) as T;
}

export async function board(day: number): Promise<Entry[]> {
  const rows = await view<Record<string, unknown>[]>("board", nativeToScVal(BigInt(day), { type: "u64" }));
  return rows.map((e) => ({ player: String(e.player), name: String(e.name), purse: BigInt(e.purse as bigint), ledgers: num(e.ledgers), path: (e.path as unknown[]).map(num) }));
}
export async function passport(player: string): Promise<Passport> {
  const p = await view<Record<string, unknown>>("passport", new Address(player).toScVal());
  return { departures: num(p.departures), circuits: num(p.circuits), best: BigInt(p.best as bigint), stamps: num(p.stamps), streak: num(p.streak), last_day: num(p.last_day) };
}
export const latestLedger = async () => (await retry(() => server.getLatestLedger(), 3)).sequence;

let memoryKey: string | null = null;
function savedKey(): string | null {
  try { return localStorage.getItem(KEY) ?? memoryKey; } catch { return memoryKey; }
}
/** Passepartout signs with a key of his own, so his trips never touch the player's passport. */
function guideKeypair(): Keypair {
  const slot = `${KEY}.passepartout`;
  try { const saved = localStorage.getItem(slot); if (saved) return Keypair.fromSecret(saved); } catch { /* make another */ }
  const kp = Keypair.random();
  try { localStorage.setItem(slot, kp.secret()); } catch { /* it lasts for this visit */ }
  return kp;
}
function keypair(): Keypair {
  const saved = savedKey();
  if (saved) { try { return Keypair.fromSecret(saved); } catch { /* damaged: make another */ } }
  const kp = Keypair.random();
  memoryKey = kp.secret();
  try { localStorage.setItem(KEY, memoryKey); } catch { /* private window: keep it in memory */ }
  return kp;
}
export const savedPlayer = () => { const s = savedKey(); try { return s ? Keypair.fromSecret(s).publicKey() : null; } catch { return null; } };

/** Turn a contract or network failure into something a player can act on. */
function explain(e: unknown): GameError {
  if (e instanceof GameError) return e;
  const msg = String((e as Error)?.message ?? e);
  const code = msg.match(/Error\(Contract, #(\d+)\)/)?.[1];
  if (code === "4") return new GameError("transit", "You're still travelling.");
  if (code === "6") return new GameError("storm", STORMY);
  if (code === "7") return new GameError("slippage", SLIPPED);
  if (code === "8") return new GameError("late", LATE);
  if (code === "10" || code === "13") return new GameError("other", "The money for this trip isn't in your account any more. Start a new one.");
  if (code === "1") return new GameError("other", "Names are 2 to 16 letters, numbers, spaces, - or _.");
  if (code) return new GameError("other", "This trip is over. Start a new one.");
  if (BUSY.test(msg)) return new GameError("network", "Stellar testnet is busy. Nothing was sent, so try again.");
  return new GameError("other", "That didn't go through. Try again.");
}

export class ChainEngine implements Engine {
  readonly live = true;
  readonly guide: boolean;
  private kp: Keypair;
  constructor(guide = false) { this.guide = guide; this.kp = guide ? guideKeypair() : keypair(); }
  private account: Account | null = null;
  private funding: Promise<void> | null = null;
  get address() { return this.kp.publicKey(); }
  ledger() { return latestLedger(); }

  /** Make sure the player's account exists. Safe to call early, while they type a name. */
  prepare(): Promise<void> {
    return (this.funding ??= (async () => {
      const load = () => retry(() => server.getAccount(this.address));
      try { this.account = await load(); await this.trust(); return; } catch (e) { if (this.account) throw explain(e); /* not funded yet, or testnet was reset */ }
      for (let i = 0; i < 3; i++) {
        const r = await fetch(`https://friendbot.stellar.org/?addr=${this.address}`).catch(() => null);
        if (r?.ok) break;
        await sleep(900 * (i + 1));
      }
      for (let i = 0; i < 12; i++) {
        try { this.account = await load(); break; } catch { await sleep(700); }
      }
      if (this.account) { await this.trust(true); return; }
      throw new GameError("funds", "Friendbot, which hands out free test money, isn't answering. Try again, or rehearse meanwhile.");
    })().catch((e) => { this.funding = null; throw e; }));
  }

  /** A Stellar account says which assets it will hold. Agree to the game's 17 currencies, once. */
  private async trust(fresh = false) {
    const mark = `${this.address}:${deployment.issuer}`;
    try { if (!fresh && localStorage.getItem(TRUST + (this.guide ? ".passepartout" : "")) === mark) return; } catch { /* private window: agreeing again is harmless */ }
    const b = new TransactionBuilder(this.account!, { fee: FEE, networkPassphrase: Networks.TESTNET }).setTimeout(60);
    for (const code of new Set(CITIES.map(assetCode))) b.addOperation(Operation.changeTrust({ asset: new Asset(code, deployment.issuer) }));
    const tx = b.build(); tx.sign(this.kp);
    try { await this.land(tx); } catch (e) { this.account = null; throw e; }
    try { localStorage.setItem(TRUST + (this.guide ? ".passepartout" : ""), mark); } catch { /* fine */ }
  }

  /** Send a signed transaction and wait until a ledger includes it. */
  private async land(tx: Parameters<typeof server.sendTransaction>[0]) {
    let sent = await retry(() => server.sendTransaction(tx));
    for (let i = 0; sent.status === "TRY_AGAIN_LATER" && i < 5; i++) { await sleep(500 * (i + 1)); sent = await server.sendTransaction(tx); }
    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      this.account = null; this.funding = null; // the sequence number may be stale
      throw new GameError("network", "Stellar testnet didn't accept that. Nothing moved, so try again.");
    }
    for (let i = 0; i < 60; i++) {
      const got = await retry(() => server.getTransaction(sent.hash));
      if (got.status === "SUCCESS") return { hash: sent.hash, got };
      // It passed the dry run a moment earlier, so the only thing that can have changed is the weather.
      if (got.status === "FAILED") throw new GameError("slippage", SLIPPED);
      await sleep(600);
    }
    this.account = null; this.funding = null;
    throw new GameError("network", "No answer from testnet yet. Reload the page to see where you are.");
  }

  private async invoke(method: string, args: xdr.ScVal[]): Promise<Receipt> {
    try {
      await this.prepare();
      const build = () => new TransactionBuilder(this.account!, { fee: FEE, networkPassphrase: Networks.TESTNET }).addOperation(contract!.call(method, ...args)).setTimeout(60).build();
      // Building a transaction uses up a sequence number, so put it back if nothing is sent.
      const sequence = this.account!.sequenceNumber();
      const rewind = () => { this.account = new Account(this.address, sequence); };
      const draft = build();
      let sim;
      try { sim = await retry(() => server.simulateTransaction(draft)); } catch (e) { rewind(); throw e; }
      if (rpc.Api.isSimulationError(sim)) { rewind(); throw new Error(sim.error); }
      const tx = rpc.assembleTransaction(draft, sim).build();
      tx.sign(this.kp);
      const { hash, got } = await this.land(tx);
      return { run: toRun(scValToNative(got.returnValue!)), hash, fee: BigInt(got.resultXdr.feeCharged as unknown as bigint) };
    } catch (e) { throw explain(e); }
  }

  async start(name: string, step: (s: string) => void) {
    step("Opening a test account for 17 currencies");
    await this.prepare();
    step("Waiting for the next ledger");
    return this.invoke("start", [new Address(this.address).toScVal(), nativeToScVal(name, { type: "string" })]);
  }
  async hop(to: number, minOut: bigint) {
    const args = [new Address(this.address).toScVal(), nativeToScVal(to, { type: "u32" }), nativeToScVal(minOut, { type: "i128" })];
    for (let i = 0; ; i++) {
      try { return await this.invoke("hop", args); } catch (e) {
        // A node that is a ledger behind says we haven't landed yet. Ask again shortly.
        if ((e as GameError).kind !== "transit" || i >= 8) throw e;
        await sleep(900);
      }
    }
  }
  async resume() {
    const r = await view<Record<string, unknown> | undefined>("run", new Address(this.address).toScVal());
    return r ? toRun(r) : null;
  }
}
