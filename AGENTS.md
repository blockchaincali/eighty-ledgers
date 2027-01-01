# AGENTS.md

Eighty Ledgers: a seven-minute currency race on Stellar testnet. The [README](README.md) has the full story.

- Live: https://eighty-ledgers.vercel.app (copy: https://blockchaincali.github.io/eighty-ledgers/) · contract address: `deployments/testnet.json`
- Run: `npm install && npm start` (Node.js 22.18+), http://localhost:5180. No keys needed; `ORBIO_API_KEY` turns on the AI companion (`api/guide.ts`, a Vercel function).
- Test: `npm test`, `npm run test:contract` (Rust), `npm run bot` (plays a real trip on testnet, 5 to 7 minutes)
- Change cities or routes only in `shared/world.json`, then `npm run gen:world` and redeploy.
- `web/src/rules.ts` must match `contracts/race/src/lib.rs`. `UPDATE_VECTORS=1 cargo test` rewrites the shared check file.
- Nothing is mocked in live play. "Rehearse" is a local simulation and says so.
