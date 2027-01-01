// Put the game on Stellar testnet and write its addresses to deployments/testnet.json.
// Usage: node scripts/deploy.mjs <path to eighty_race.wasm>
//
// 1. A new account deploys the contract and issues the 17 currencies as Stellar assets.
// 2. The contract becomes the admin of every currency, so only a trip can create money.
// 3. The issuing account is locked: its key is given no weight, so it can never sign again. Nobody,
//    whoever ran this script included, can issue money or change anything afterwards.
import fs from "node:fs";
import crypto from "node:crypto";
import { Address, Asset, Contract, Keypair, Networks, Operation, nativeToScVal } from "@stellar/stellar-sdk";
import { CITIES, assetCode } from "../web/src/rules.ts";
import { connect, currencies, fund, submit } from "./stellar.mjs";

const file = new URL("../deployments/testnet.json", import.meta.url);
const was = JSON.parse(fs.readFileSync(file, "utf8"));
const wasm = fs.readFileSync(process.argv[2] ?? new URL("../contracts/target/wasm32v1-none/release/eighty_race.wasm", import.meta.url));
const wasmHash = crypto.createHash("sha256").update(wasm).digest("hex");
if (was.contract && was.wasmHash === wasmHash && !process.env.FORCE) {
  console.log(`Already deployed: ${was.contract} runs this exact build (${wasmHash}).`);
  process.exit(0);
}

const server = connect(was.rpc), issuer = Keypair.random(), me = issuer.publicKey();
await fund(me);
const sign = (ops, how) => submit(server, issuer, ops, how);

const upload = await sign(Operation.uploadContractWasm({ wasm }));
console.log(`Uploaded the code   ${upload.hash}`);

const assets = currencies(me);
for (const asset of assets) {
  await sign(Operation.createStellarAssetContract({ asset }));
  console.log(`Issued ${asset.code}`);
}

const tokens = CITIES.map((c) => new Address(new Asset(assetCode(c), me).contractId(Networks.TESTNET)).toScVal());
const create = await sign(Operation.createCustomContract({ address: new Address(me), wasmHash: Buffer.from(wasmHash, "hex"), salt: crypto.randomBytes(32), constructorArgs: [nativeToScVal(tokens)] }));
const contract = Address.fromScVal(create.value).toString();
console.log(`Created the contract ${contract}`);

for (const asset of assets) {
  await sign(new Contract(asset.contractId(Networks.TESTNET)).call("set_admin", new Address(contract).toScVal()));
  console.log(`${asset.code} is now issued only by the contract`);
}
const lock = await sign(Operation.setOptions({ masterWeight: 0 }), { classic: true });
console.log(`Locked the issuer   ${lock.hash}`);

fs.writeFileSync(file, JSON.stringify({ network: "testnet", rpc: was.rpc, contract, issuer: me, wasmHash, uploadTx: upload.hash, createTx: create.hash, lockTx: lock.hash, deployedAt: new Date().toISOString() }, null, 2) + "\n");
console.log(`https://stellar.expert/explorer/testnet/contract/${contract}`);
