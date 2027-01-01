# Eighty Ledgers

**Around the world in 80 Stellar ledgers.** Leave London with £20,000, swap your way east through the world's currencies, and be home before the network closes 80 more ledgers. That's about seven minutes.

**Play it: https://blockchaincali.github.io/eighty-ledgers/** Free test money on Stellar testnet. No wallet, no sign-up.

![A trip in progress: the globe is ringed by 80 marks, one for each ledger](docs/trip.png)

Built for Stellar Hacks: Full Orbit, 1 January 2027.

## How a trip works

1. Type a name and leave London. The page makes a throwaway testnet key and Friendbot funds it.
2. Each route out of a city shows its rate, the forecast after that, and how many ledgers it takes. Pick one and your whole purse is swapped into that city's currency, in one transaction.
3. Choose the next stop while you travel. You leave the moment you land.
4. Rates change every 8 ledgers and storms close about one route in nine.
5. Reach London by ledger 80 and your trip goes on the day's board. Everybody gets the same rates and storms until midnight UTC.

**Rehearse** plays the same rules in the browser with no network, and is never recorded.

## Why it needs Stellar

- **The ledger is the clock.** A five-second ledger is what makes a real-time race possible when every move is a transaction. The contract counts ledgers, so nobody can pause, hurry or claim a time they didn't make.
- **Swaps behave like path payments.** `hop` takes `min_out`, the least the player will accept. If the rate changes between the quote and the ledger, the swap fails and the money stays put. That is the lesson most people never see when they send money abroad.
- **Fees are small enough to play with.** A trip is about ten transactions. The result screen adds up what they cost.
- The home page shows **live quotes from Stellar's main network** for the same idea with real assets: USDC to EURC, ARS and BRL.

## Who it's for

People meeting Stellar for the first time. In seven minutes a player makes about ten cross-currency payments, watches each one settle and sees why a minimum payout matters when rates move. Wallets, anchors and teachers can use it as a first lesson. Sponsored cities and private boards for classes and events are ideas for later; neither exists yet.

## The contract

[`contracts/race/src/lib.rs`](contracts/race/src/lib.rs), Rust and soroban-sdk 30. The current address is in [`deployments/testnet.json`](deployments/testnet.json).

| Function | What it does |
| --- | --- |
| `start(player, name)` | Leave London with £20,000 |
| `hop(player, to, min_out)` | Swap the purse and travel. Reaching London ends the trip and records it |
| `run`, `passport`, `board` | A player's trip, their record over time, a day's top 25 |
| `weather(day, spell)`, `rates`, `routes` | The whole world, readable by anyone |

- **No owner.** There is no admin function and no upgrade path. The key that deploys it is made for the occasion and thrown away.
- **Routes only run east**, so any path back to London is a full circuit and needs no extra check.
- **Weather is a hash** of the day, the spell and the route, so it can't be tuned for anyone.
- The money is a number in the contract's own books. It is not a token and can't be cashed in.

## Run it

Needs Node.js 22.18 or newer.

```bash
git clone https://github.com/blockchaincali/eighty-ledgers && cd eighty-ledgers
npm install
npm start        # http://localhost:5180, playing on the deployed testnet contract
```

```bash
npm test                 # 12 tests of the rules, including the contract's own weather values
npm run test:contract    # 17 contract tests (needs Rust)
npm run bot              # plays a whole trip on testnet from the command line
npm run bot -- --dry     # the same strategy without the network
```

To deploy your own: `stellar contract build` in `contracts/`, then `npm run deploy:contract`.

| Path | What |
| --- | --- |
| `contracts/race` | The contract and its tests |
| `shared/world.json` | Cities, currencies, routes: the one source for both the contract and the site |
| `web/src/rules.ts` | The same rules in TypeScript, for forecasts and rehearsals |
| `web/src/chain.ts` | Everything that talks to Stellar |
| `web/src/globe.ts` | The globe, the flat map and the balloon |
| `scripts/bot.mjs` | The house bot |
| `.github/workflows/ship.yml` | Tests, deploys the contract if it changed, publishes the site, then plays a real trip to check it |

## Honest limits

- **The weather can be worked out in advance.** It is a public function, so a program can find the day's perfect trip. The site shows a player only the next forecast, and shows the perfect total after the trip. Boards are for fun and carry no prize.
- **"House bot" is ours.** It plays once a day, and after each deployment, so the board has a score to beat. It uses only what a player can see.
- **Names aren't unique.** Each line on the board belongs to an address; anyone can choose any name.
- **Base exchange rates are a snapshot** from 1 January 2027 ([source](https://open.er-api.com/v6/latest/USD)), fixed in the contract. Premiums and storms are invented.
- **Testnet resets** from time to time, which clears boards and passports until the contract is deployed again.
- The player key lives in this browser's storage. Clear it and that passport is gone.
- The contract hasn't been audited. It holds nothing of value.

## Licence

MIT. Map data from [Natural Earth](https://www.naturalearthdata.com/), via world-atlas. Fonts: Alfa Slab One, Archivo and Spline Sans Mono, under the SIL Open Font License.
