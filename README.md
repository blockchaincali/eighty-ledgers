# Eighty Ledgers

**Around the world in 80 Stellar ledgers.** Leave London with £20,000, swap your way east through the world's currencies, and be home before the network closes 80 more ledgers. That's about seven minutes.

**Play it: https://eighty-ledgers.vercel.app** Free test money on Stellar testnet. No wallet, no sign-up.

![Passepartout, the AI companion, partway through a real trip](docs/trip.png)

Built for Stellar Hacks: Full Orbit, 1 January 2027.

## How a trip works

A first trip opens with a four-step lesson, before the clock starts. "How to play" brings it back at any time.

<img src="docs/lesson.png" alt="The lesson: each stop swaps your money" width="480">

1. Type a name and leave London. The page makes a throwaway testnet account, Friendbot funds it, and it agrees to hold the game's 17 currencies.
2. Each route out of a city shows its rate, the forecast after that, and how many ledgers it takes. Pick one and your whole purse is swapped into that city's currency, in one transaction. The money is a Stellar asset in your own account, and the trip screen links to it on the explorer.
3. Choose the next stop while you travel. You leave the moment you land.
4. Rates change every 8 ledgers and storms close about one route in nine.
5. Reach London by ledger 80 and your trip goes on the day's board. Everybody gets the same rates and storms until midnight UTC.

**Passepartout**, the AI companion, can advise you along the way, or fly a whole trip while you watch. [More below](#passepartout-the-ai-companion).

**Rehearse** plays the same rules in the browser with no network, and is never recorded.

![One leg: burn one currency, check, mint the next](docs/one-leg.png)

## Why it needs Stellar

- **The ledger is the clock.** A five-second ledger is what makes a real-time race possible when every move is a transaction. The contract counts ledgers, so nobody can pause, hurry or claim a time they didn't make.
- **The money is made of Stellar assets.** Each currency (GBP80, JPY80, BRL80 and so on) is its own issued asset with trustlines and a Stellar Asset Contract. A leg burns one and mints the next in the player's account, in the same transaction that checks the clock and the weather.
- **Swaps behave like path payments.** `hop` takes `min_out`, the least the player will accept. If the rate changes between the quote and the ledger, the swap fails and the money stays put. That is the lesson most people never see when they send money abroad.
- **Fees are small enough to play with.** A trip is about ten transactions. The result screen adds up what they cost: the nine-swap trip below paid 0.0207 test XLM in all.
- The home page shows **live quotes from Stellar's main network** for the same idea with real assets: USDC to EURC, ARS and BRL.

## Who it's for

People meeting Stellar for the first time. In seven minutes a player makes about ten cross-currency payments, watches each one settle and sees why a minimum payout matters when rates move. Wallets, anchors and teachers can use it as a first lesson. Sponsored cities and private boards for classes and events are ideas for later; neither exists yet.

## See it on Stellar

| What | Testnet |
| --- | --- |
| The contract | [`CBXDZ6J5…J4FL`](https://stellar.expert/explorer/testnet/contract/CBXDZ6J5Y4U5RAZS473SQSU7WJCJSBZW4LUWQCUSQFLAY4UCZ2ZJJ4FL) |
| The issuer of all 17 currencies, locked | [`GC7XHWRF…2INN`](https://stellar.expert/explorer/testnet/account/GC7XHWRFG7QP4R3ARSS7KIGRO726UOU3FVSKM5D6HNJCYX4H6KRC2INN) |
| The transaction that locked it | [`31d499e3…e27a`](https://stellar.expert/explorer/testnet/tx/31d499e37cdf375622b308df678f4954987f0942bec3c6b6200bb2dfd696e27a) |
| Passepartout, the AI, flying a whole trip: 11 swaps, home on ledger 70 with £31,266 | [`GA7YEHRT…IYAUT`](https://stellar.expert/explorer/testnet/account/GA7YEHRTBDNYABT572IMLFQSY7HCAIORK45MI76PUZLE7V7Z3YFIYAUT) |
| A whole trip from the live site: 9 swaps, home on ledger 54 with £29,433 | [`GBGVWAQQ…NNI3`](https://stellar.expert/explorer/testnet/account/GBGVWAQQEFJNIVGIQBFL7ONTNTZGBOZ6A7HDB5WKW6KOQ7NX454ZNNI3) |
| The house bot leaving London, then Istanbul, and coming home on ledger 70 with £31,388 | [`d36f5251…b970`](https://stellar.expert/explorer/testnet/tx/d36f52515bc5714e450e80ff68ef5fb224f0d12768fd02c92c76dfe6ff16b970) · [`adc44a0f…1234`](https://stellar.expert/explorer/testnet/tx/adc44a0fdbc7399ffa83dbb9f053733829bf1694ca2d00c6d2320d3f7c431234) · [`0fccd567…c3c0`](https://stellar.expert/explorer/testnet/tx/0fccd567e588c7c2d136e0fc1a9c47151ea5de590a82ae17c958713d6896c3c0) |

## The contract

[`contracts/race/src/lib.rs`](contracts/race/src/lib.rs), Rust and soroban-sdk 30. The current address is in [`deployments/testnet.json`](deployments/testnet.json).

| Function | What it does |
| --- | --- |
| `start(player, name)` | Leave London with a fresh 20,000 GBP80 |
| `hop(player, to, min_out)` | Burn one currency, mint the next, and travel. Reaching London ends the trip and records it |
| `run`, `passport`, `board` | A player's trip, their record over time, a day's top 25 |
| `weather(day, spell)`, `rates`, `routes`, `tokens` | The whole world, readable by anyone |

- **No owner.** There is no admin function and no upgrade path. [`scripts/deploy.mjs`](scripts/deploy.mjs) makes the contract the only issuer of every currency, then locks the issuing account by giving its key no weight, so it can never sign again. The lock is `lockTx` in the deployment file.
- **Money can't buy a score.** The contract follows the trip's own purse. Money sent in from elsewhere is ignored, and money sent away stops the trip. Starting again takes back what was left.
- **Routes only run east**, so any path back to London is a full circuit and needs no extra check.
- **Weather is a hash** of the day, the spell and the route, so it can't be tuned for anyone.
- The assets are test assets. They are worth nothing and nobody redeems them.

## Passepartout, the AI companion

- **Ask him.** During a trip, press "Where next?" or type a question. He answers from the rates, storms and ledgers you have left, and marks the route he'd take.
- **Watch him.** "Watch him fly" starts a real trip that the model plays by itself. He has his own testnet key, kept apart from yours, and signs every swap. His trips appear on the board tagged AI.
- **He can't cheat or move your money.** The model only names a city. [`api/guide.ts`](api/guide.ts) works out the open routes from the game's rules and rejects anything else, the browser signs, and the contract decides. The function holds no Stellar key.
- **The trip survives an outage.** If the model can't be reached, the house bot's rule picks the next leg and the page says so.

The model runs on [Orbio](https://orbio.so)'s gateway (`anthropic/claude-haiku-5.5` by default), called from a Vercel function.

| Variable | For |
| --- | --- |
| `ORBIO_API_KEY` | Turns him on. Without it he is hidden and the game works as before |
| `ORBIO_BASE_URL`, `ORBIO_MODEL` | Optional: another gateway or model |
| `GUIDE_DAILY` | Optional: questions a day for each running copy of the function (1,500) |

## Run it

Needs Node.js 22.18 or newer.

```bash
git clone https://github.com/blockchaincali/eighty-ledgers && cd eighty-ledgers
npm install
npm start        # http://localhost:5180, playing on the deployed testnet contract
```

```bash
npm test                 # 20 tests: the rules, the contract's own weather values, and the AI's limits
npm run test:contract    # 22 contract tests (needs Rust)
npm run bot              # plays a whole trip on testnet from the command line
npm run bot -- --dry     # the same strategy without the network
```

To deploy your own: run `stellar contract build` in `contracts/`, then `npm run deploy:contract`. It takes a few minutes, because it issues 17 assets.

| Path | What |
| --- | --- |
| `contracts/race` | The contract and its tests |
| `shared/world.json` | Cities, currencies, routes: the one source for both the contract and the site |
| `web/src/rules.ts` | The same rules in TypeScript, for forecasts and rehearsals |
| `web/src/chain.ts` | Everything that talks to Stellar |
| `api/guide.ts` | The AI companion, a Vercel function |
| `web/src/globe.ts` | The globe, the flat map and the balloon |
| `scripts/bot.mjs` | The house bot |
| `.github/workflows/ship.yml` | Tests, deploys the contract if it changed, publishes the site, then plays a real trip to check it |

## Honest limits

- **The weather can be worked out in advance.** It is a public function, so a program can find the day's perfect trip. The site shows a player only the next forecast, and shows the perfect total after the trip. Boards are for fun and carry no prize.
- **"House bot" is ours.** It plays once a day, and after each new contract, so the board has a score to beat. It uses today's rates and one forecast ahead. "House test" and "0xgeneral" are also ours, from trying the live site.
- **Passepartout sees a little more than the trip screen shows:** the best known rate one city further on, still within one forecast. The house bot uses the same.
- **Names aren't unique.** Each line on the board belongs to an address; anyone can choose any name.
- **Base exchange rates are a snapshot** from 1 January 2027 ([source](https://open.er-api.com/v6/latest/USD)), fixed in the contract. Premiums and storms are invented.
- **Testnet resets** from time to time, which clears boards and passports until the contract is deployed again.
- The player key lives in this browser's storage. Clear it and that passport is gone.
- The contract hasn't been audited. It issues nothing of value.

## Licence

MIT. Map data from [Natural Earth](https://www.naturalearthdata.com/), via world-atlas. Fonts: Alfa Slab One, Archivo and Spline Sans Mono, under the SIL Open Font License.
