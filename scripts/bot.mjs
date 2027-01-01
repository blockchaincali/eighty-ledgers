// The house bot. It plays one whole trip on testnet, through the same contract and with the same
// information a player sees: the current rates and one forecast ahead. It signs the board as
// "House bot". CI runs it after each deployment, so a trip that works end to end is also the test.
//
// Usage: npm run bot            play a trip
//        npm run bot -- --dry   simulate the same strategy without touching the network
import fs from "node:fs";
import { Account, Address, BASE_FEE, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { CITIES, HOME, LEDGERS_HOME, LIMIT, STORM, money, routesFrom, spellAt, percent, weather } from "../web/src/rules.ts";

const LAG = 2; // ledgers that usually pass between landing and the next transaction closing

/** Best next city, looking two legs ahead, leaving enough ledgers to get home. */
export function decide(day, city, at) {
  const now = weather(day, spellAt(at));
  let pick = null;
  for (const r of routesFrom(city)) {
    if (now[r.ix] === STORM) continue;
    const lands = at + r.ledgers, spare = LIMIT - lands - (r.to === HOME ? 0 : LEDGERS_HOME[r.to] + LAG * 4);
    if (spare < 0 && !(r.to === HOME && lands <= LIMIT)) continue;
    let next = 0;
    if (r.to !== HOME && spellAt(lands + 1) <= spellAt(at) + 1) {
      const then = weather(day, spellAt(lands + 1));
      next = Math.max(-400, ...routesFrom(r.to).map((x) => (then[x.ix] === STORM ? -400 : then[x.ix])));
    }
    const score = now[r.ix] + next * 0.6 - (r.ledgers - 5) * 25;
    if (!pick || score > pick.score) pick = { to: r.to, bps: now[r.ix], ledgers: r.ledgers, score };
  }
  return pick;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function live() {
  const d = JSON.parse(fs.readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"));
  const server = new rpc.Server(d.rpc), contract = new Contract(d.contract), me = Keypair.random(), who = new Address(me.publicKey()).toScVal();
  const funded = await fetch(`https://friendbot.stellar.org/?addr=${me.publicKey()}`);
  if (!funded.ok) throw new Error(`Friendbot answered ${funded.status}`);
  const call = async (method, ...args) => {
    const account = await server.getAccount(me.publicKey());
    const tx = await server.prepareTransaction(new TransactionBuilder(account, { fee: String(Number(BASE_FEE) * 100), networkPassphrase: Networks.TESTNET }).addOperation(contract.call(method, ...args)).setTimeout(60).build());
    tx.sign(me);
    const sent = await server.sendTransaction(tx);
    const done = await server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 700 });
    if (done.status !== "SUCCESS") throw new Error(`${method} ${sent.hash} ended ${done.status}`);
    return { hash: sent.hash, run: scValToNative(done.returnValue) };
  };
  let { run, hash } = await call("start", who, nativeToScVal("House bot", { type: "string" }));
  console.log(`Left London in ledger ${run.start}  ${hash}`);
  while (!run.finished) {
    const ledger = (await server.getLatestLedger()).sequence, at = ledger + 1 - run.start, city = run.path.at(-1);
    if (ledger + 1 < run.arrives) { await sleep(1200); continue; }
    if (at > LIMIT) throw new Error(`Stranded in ${CITIES[city].name}`);
    const pick = decide(Number(run.day), city, at);
    if (!pick) { await sleep(1500); continue; }
    try {
      ({ run, hash } = await call("hop", who, nativeToScVal(pick.to, { type: "u32" }), nativeToScVal(0n, { type: "i128" })));
      console.log(`${String(at).padStart(2)}  ${CITIES[city].name} to ${CITIES[pick.to].name}  ${percent(pick.bps)}  ${money(run.purse, pick.to)}  ${hash}`);
    } catch (e) {
      if (!/#4|#6|FAILED/.test(String(e.message))) throw e; // still in the air, or the weather turned
      await sleep(1200);
    }
  }
  console.log(`Home on ledger ${run.arrives - run.start} with ${money(run.purse, HOME)}`);
  const view = new TransactionBuilder(new Account(me.publicKey(), "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET }).addOperation(contract.call("board", nativeToScVal(run.day, { type: "u64" }))).setTimeout(30).build();
  const board = scValToNative((await server.simulateTransaction(view)).result.retval);
  board.forEach((e, i) => console.log(`${i + 1}. ${e.name}  ${money(e.purse, HOME)}  ${e.ledgers} ledgers`));
  if (board.length < 25 && !board.some((e) => e.player === me.publicKey())) throw new Error("The finished trip isn't on the board");
}

function dry() {
  const day = Math.floor(Date.now() / 86_400_000);
  let city = HOME, t = LAG, gain = 1;
  for (;;) {
    const p = decide(day, city, t);
    if (!p) { if (++t > LIMIT) return console.log("Stranded"); continue; }
    gain *= 1 + p.bps / 10_000;
    console.log(`${String(t).padStart(2)}  ${CITIES[city].name} to ${CITIES[p.to].name}  ${percent(p.bps)}`);
    t += p.ledgers;
    if (p.to === HOME) return console.log(`Home on ledger ${t} with about £${Math.round(20_000 * gain).toLocaleString("en-GB")}`);
    city = p.to; t += LAG;
  }
}

if (process.argv.includes("--dry")) dry(); else await live();
