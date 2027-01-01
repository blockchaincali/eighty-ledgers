// The house bot. It plays one whole trip on testnet, through the same contract and with the same
// information a player sees: the current rates and one forecast ahead. It signs the board as
// "House bot". CI runs it after each deployment, so a trip that works end to end is also the test.
//
// Usage: npm run bot            play a trip
//        npm run bot -- --dry   simulate the same strategy without touching the network
import fs from "node:fs";
import { Account, Address, BASE_FEE, Contract, Keypair, Networks, TransactionBuilder, nativeToScVal, scValToNative } from "@stellar/stellar-sdk";
import { CITIES, HOME, LIMIT, decide, money, percent } from "../web/src/rules.ts";
import { connect, fund, retry, sleep, submit, trustAll } from "./stellar.mjs";

const LAG = 2; // ledgers that usually pass between landing and the next transaction closing

async function live() {
  const d = JSON.parse(fs.readFileSync(new URL("../deployments/testnet.json", import.meta.url), "utf8"));
  const server = connect(d.rpc), contract = new Contract(d.contract), me = Keypair.random(), who = new Address(me.publicKey()).toScVal();
  await fund(me.publicKey());
  await submit(server, me, trustAll(d.issuer), { classic: true });
  const call = async (method, ...args) => {
    const r = await submit(server, me, contract.call(method, ...args));
    return { hash: r.hash, run: scValToNative(r.value) };
  };
  let { run, hash } = await call("start", who, nativeToScVal("House bot", { type: "string" }));
  console.log(`Left London in ledger ${run.start}  ${hash}`);
  while (!run.finished) {
    const ledger = (await retry(() => server.getLatestLedger())).sequence, at = ledger + 1 - run.start, city = run.path.at(-1);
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
  const board = scValToNative((await retry(() => server.simulateTransaction(view))).result.retval);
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
