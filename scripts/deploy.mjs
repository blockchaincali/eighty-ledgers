// Put the contract on Stellar testnet and write its address to deployments/testnet.json.
// Usage: node scripts/deploy.mjs <path to eighty_race.wasm>
//
// The contract has no owner and no admin functions, so the deploying key has no power over it
// afterwards. A new key is made for each deployment and thrown away.
import fs from "node:fs";
import crypto from "node:crypto";
import { Address, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";

const file = new URL("../deployments/testnet.json", import.meta.url);
const was = JSON.parse(fs.readFileSync(file, "utf8"));
const wasm = fs.readFileSync(process.argv[2] ?? new URL("../contracts/target/wasm32v1-none/release/eighty_race.wasm", import.meta.url));
const wasmHash = crypto.createHash("sha256").update(wasm).digest("hex");
if (was.contract && was.wasmHash === wasmHash && !process.env.FORCE) {
  console.log(`Already deployed: ${was.contract} runs this exact build (${wasmHash}).`);
  process.exit(0);
}

const server = new rpc.Server(was.rpc), deployer = Keypair.random();
const funded = await fetch(`https://friendbot.stellar.org/?addr=${deployer.publicKey()}`);
if (!funded.ok) throw new Error(`Friendbot answered ${funded.status}`);

async function submit(op) {
  const account = await server.getAccount(deployer.publicKey());
  const tx = await server.prepareTransaction(new TransactionBuilder(account, { fee: String(Number(BASE_FEE) * 100), networkPassphrase: Networks.TESTNET }).addOperation(op).setTimeout(120).build());
  tx.sign(deployer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`Rejected: ${JSON.stringify(sent.errorResult)}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 60 });
  if (done.status !== "SUCCESS") throw new Error(`${sent.hash} ended ${done.status}`);
  return { hash: sent.hash, value: done.returnValue };
}

const upload = await submit(Operation.uploadContractWasm({ wasm }));
const create = await submit(Operation.createCustomContract({ address: new Address(deployer.publicKey()), wasmHash: Buffer.from(wasmHash, "hex"), salt: crypto.randomBytes(32) }));
const contract = Address.fromScVal(create.value).toString();
fs.writeFileSync(file, JSON.stringify({ network: "testnet", rpc: was.rpc, contract, wasmHash, uploadTx: upload.hash, createTx: create.hash, deployedAt: new Date().toISOString() }, null, 2) + "\n");
console.log(`Deployed ${contract}\nhttps://stellar.expert/explorer/testnet/contract/${contract}`);
