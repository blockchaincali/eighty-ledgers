// Shared by the deploy script and the house bot: talking to testnet, and the game's currencies.
import { Asset, BASE_FEE, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { CITIES, assetCode } from "../web/src/rules.ts";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUSY = /queue full|retry later|try again|too many requests|\b(429|502|503|504)\b|timeout|timed out|ECONNRESET|socket hang up|fetch failed/i;
export async function retry(fn, tries = 6) {
  for (let i = 0; ; i++) {
    try { return await fn(); } catch (e) {
      if (i >= tries - 1 || !BUSY.test(String(e?.message))) throw e;
      await sleep(600 * 2 ** i);
    }
  }
}
export async function fund(address) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`https://friendbot.stellar.org/?addr=${address}`).catch(() => null);
    if (r?.ok) return;
    await sleep(2000 * (i + 1));
  }
  throw new Error("Friendbot isn't answering");
}
/** Sign and submit one transaction, and wait for it. Contract calls are prepared first. */
export async function submit(server, key, ops, { classic = false } = {}) {
  const account = await retry(() => server.getAccount(key.publicKey()));
  const builder = new TransactionBuilder(account, { fee: String(Number(BASE_FEE) * 100), networkPassphrase: Networks.TESTNET }).setTimeout(120);
  for (const op of [ops].flat()) builder.addOperation(op);
  let tx = builder.build();
  if (!classic) tx = await retry(() => server.prepareTransaction(tx));
  tx.sign(key);
  let sent = await retry(() => server.sendTransaction(tx));
  for (let i = 0; sent.status === "TRY_AGAIN_LATER" && i < 6; i++) { await sleep(800 * (i + 1)); sent = await server.sendTransaction(tx); }
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") throw new Error(`Rejected: ${sent.status} ${JSON.stringify(sent.errorResult ?? "")}`);
  const done = await retry(() => server.pollTransaction(sent.hash, { attempts: 60, sleepStrategy: () => 700 }));
  if (done.status !== "SUCCESS") throw new Error(`${sent.hash} ended ${done.status}`);
  return { hash: sent.hash, value: done.returnValue };
}
/** The 17 currencies as Stellar assets. New York and San Francisco share the dollar. */
export const currencies = (issuer) => [...new Set(CITIES.map((c) => assetCode(c)))].map((code) => new Asset(code, issuer));
export const trustAll = (issuer) => currencies(issuer).map((asset) => Operation.changeTrust({ asset }));
export const connect = (url) => new rpc.Server(url);
