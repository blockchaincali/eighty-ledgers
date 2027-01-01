#![no_std]
//! Eighty Ledgers: around the world in 80 Stellar ledgers.
//!
//! A player leaves London with £20,000 and has 80 ledgers (about seven minutes) to circle the
//! globe and get home with as much money as possible. Each leg is one transaction that swaps the
//! whole purse into the next city's currency. The contract is the referee: the ledger number is
//! the clock, and no player, server or website can change a rate, a storm or a score.
//!
//! - Routes only run east, so any path back to London is a full circuit.
//! - Each route takes some ledgers. The next leg can't start before the traveller arrives.
//! - Rates and storms are a function of the day, the route and how far into the trip you are, so
//!   everybody who plays on the same day gets the same world and scores are comparable.
//! - `hop` takes a minimum amount out, like a Stellar path payment: if the rate moves between the
//!   quote and the ledger, the swap fails instead of filling at a worse price.
//!
//! - The money is real in the Stellar sense: each currency is its own testnet asset (GBP80, JPY80,
//!   ...), and a leg burns one and mints the next in the player's own account. This contract is the
//!   only thing that can issue them. They are play money and worth nothing.

use soroban_sdk::{
    token::{StellarAssetClient, TokenClient},
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address, Bytes, BytesN, Env,
    String, Vec,
};

mod world;
use world::{RATES, ROUTES};

/// Ledgers allowed, counted from the ledger the trip starts in.
pub const LIMIT: u32 = 80;
/// Rates and storms change every this many ledgers of the trip.
pub const SPELL: u32 = 8;
/// £20,000, with 7 decimals.
pub const STAKE: i128 = 20_000 * ONE;
/// Cities in the world. City 0 is London.
pub const CITIES: u32 = RATES.len() as u32;
/// What `weather` reports for a route closed by a storm.
pub const STORM: i32 = i32::MIN;

const HOME: u32 = 0;
const ONE: i128 = 10_000_000;
const BPS: i128 = 10_000;
const DAY_SECONDS: u64 = 86_400;
const BOARD_SIZE: u32 = 25;
const NAME_MIN: u32 = 2;
const NAME_MAX: u32 = 16;
const RUN_TTL: u32 = 17_280; // about a day
const KEEP_THRESHOLD: u32 = 17_280;
const KEEP_TTL: u32 = 1_036_800; // about 60 days

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// Names are 2 to 16 letters, digits, spaces, - or _.
    BadName = 1,
    /// Start a trip first.
    NoRun = 2,
    /// This trip is already over. Start a new one.
    RunOver = 3,
    /// Still travelling: the next leg can't start before you arrive.
    InTransit = 4,
    /// There is no route between these cities.
    NoRoute = 5,
    /// A storm has closed this route for now.
    Storm = 6,
    /// The swap would pay less than the minimum asked for.
    Slippage = 7,
    /// That leg would reach London after ledger 80.
    TooLate = 8,
    /// The constructor needs one asset per city.
    BadTokens = 9,
}

/// A trip in progress, or the player's last finished one.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Run {
    pub name: String,
    /// The day (UTC, days since 1970) whose world this trip plays in.
    pub day: u64,
    /// Ledger the trip started in.
    pub start: u32,
    /// The ledger the traveller arrives in the last city of `path`.
    pub arrives: u32,
    /// Money held, in the currency of the last city of `path`, 7 decimals.
    pub purse: i128,
    /// Every city visited, in order, starting with London.
    pub path: Vec<u32>,
    pub finished: bool,
}

/// One line of a day's leaderboard.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Entry {
    pub player: Address,
    pub name: String,
    /// Pounds brought home, 7 decimals.
    pub purse: i128,
    /// Ledgers the trip took.
    pub ledgers: u32,
    pub path: Vec<u32>,
}

/// What a player has done across all their trips.
#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Passport {
    pub departures: u32,
    pub circuits: u32,
    pub best: i128,
    /// Bit n is set once city n has been visited.
    pub stamps: u32,
    /// Days in a row with a completed circuit, up to `last_day`.
    pub streak: u32,
    pub last_day: u64,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    /// The asset contract for each city's currency, in city order.
    Tokens,
    Run(Address),
    Passport(Address),
    Board(u64),
}

#[contractevent]
pub struct Departed {
    #[topic]
    pub player: Address,
    pub day: u64,
    pub name: String,
}

#[contractevent]
pub struct Hopped {
    #[topic]
    pub player: Address,
    pub from: u32,
    pub to: u32,
    pub amount_in: i128,
    pub amount_out: i128,
    pub arrives: u32,
}

#[contractevent]
pub struct Returned {
    #[topic]
    pub player: Address,
    #[topic]
    pub day: u64,
    pub purse: i128,
    pub ledgers: u32,
}

#[contract]
pub struct Race;

#[contractimpl]
impl Race {
    /// `tokens` is the Stellar asset contract for each city's currency, in city order. The deployer
    /// makes this contract their admin, then locks the issuing account for good.
    pub fn __constructor(env: Env, tokens: Vec<Address>) {
        if tokens.len() != CITIES {
            panic_with_error!(&env, Error::BadTokens);
        }
        env.storage().instance().set(&DataKey::Tokens, &tokens);
    }

    /// Leave London with a fresh £20,000. Replaces any trip already under way and takes back its money.
    pub fn start(env: Env, player: Address, name: String) -> Run {
        player.require_auth();
        check_name(&env, &name);
        if let Some(old) = Self::run(env.clone(), player.clone()).filter(|r| !r.finished) {
            take_back(&env, &player, &old);
        }
        let now = env.ledger().sequence();
        let run = Run {
            name: name.clone(),
            day: env.ledger().timestamp() / DAY_SECONDS,
            start: now,
            arrives: now,
            purse: STAKE,
            path: Vec::from_array(&env, [HOME]),
            finished: false,
        };
        save_run(&env, &player, &run);
        StellarAssetClient::new(&env, &token(&env, HOME)).mint(&player, &STAKE);

        let mut passport = Self::passport(env.clone(), player.clone());
        passport.departures += 1;
        passport.stamps |= 1 << HOME;
        save_passport(&env, &player, &passport);

        Departed { player, day: run.day, name }.publish(&env);
        run
    }

    /// Travel to city `to`, swapping the whole purse into its currency for at least `min_out`.
    /// Reaching London ends the trip and records the score.
    pub fn hop(env: Env, player: Address, to: u32, min_out: i128) -> Run {
        player.require_auth();
        let Some(mut run) = Self::run(env.clone(), player.clone()) else {
            panic_with_error!(&env, Error::NoRun);
        };
        if run.finished {
            panic_with_error!(&env, Error::RunOver);
        }
        let now = env.ledger().sequence();
        if now < run.arrives {
            panic_with_error!(&env, Error::InTransit);
        }
        let from = run.path.last_unchecked();
        let Some(route) = ROUTES.iter().position(|r| r.0 == from && r.1 == to) else {
            panic_with_error!(&env, Error::NoRoute);
        };
        let arrives = now + ROUTES[route].2;
        if to == HOME && arrives > run.start + LIMIT {
            panic_with_error!(&env, Error::TooLate);
        }
        let bps = route_weather(&env, run.day, (now - run.start) / SPELL, route as u32);
        if bps == STORM {
            panic_with_error!(&env, Error::Storm);
        }
        let amount_in = run.purse;
        let amount_out = convert(amount_in, from, to, bps);
        if amount_out < min_out {
            panic_with_error!(&env, Error::Slippage);
        }

        run.purse = amount_out;
        run.arrives = arrives;
        run.path.push_back(to);
        run.finished = to == HOME;
        save_run(&env, &player, &run);
        // The swap itself. Burning fails if the player has sent the money elsewhere.
        TokenClient::new(&env, &token(&env, from)).burn(&player, &amount_in);
        StellarAssetClient::new(&env, &token(&env, to)).mint(&player, &amount_out);

        let mut passport = Self::passport(env.clone(), player.clone());
        passport.stamps |= 1 << to;
        if run.finished {
            passport.circuits += 1;
            passport.best = passport.best.max(run.purse);
            if passport.last_day != run.day {
                passport.streak = if passport.last_day + 1 == run.day { passport.streak + 1 } else { 1 };
                passport.last_day = run.day;
            }
        }
        save_passport(&env, &player, &passport);

        Hopped { player: player.clone(), from, to, amount_in, amount_out, arrives }.publish(&env);
        if run.finished {
            let ledgers = arrives - run.start;
            record(&env, &player, &run, ledgers);
            Returned { player, day: run.day, purse: run.purse, ledgers }.publish(&env);
        }
        run
    }

    /// The player's current or last trip, if it is from the past day or so.
    pub fn run(env: Env, player: Address) -> Option<Run> {
        env.storage().temporary().get(&DataKey::Run(player))
    }

    pub fn passport(env: Env, player: Address) -> Passport {
        env.storage().persistent().get(&DataKey::Passport(player)).unwrap_or_default()
    }

    /// A day's best trips, one per player, richest first and quickest first on a tie.
    pub fn board(env: Env, day: u64) -> Vec<Entry> {
        env.storage().persistent().get(&DataKey::Board(day)).unwrap_or(Vec::new(&env))
    }

    /// The premium or discount on every route, in hundredths of a percent, during the given spell
    /// of a trip that started on `day`. `STORM` means the route is closed.
    pub fn weather(env: Env, day: u64, spell: u32) -> Vec<i32> {
        let mut out = Vec::new(&env);
        for route in 0..ROUTES.len() as u32 {
            out.push_back(route_weather(&env, day, spell, route));
        }
        out
    }

    /// Currency units per US dollar for every city, 7 decimals.
    pub fn rates(env: Env) -> Vec<i128> {
        Vec::from_slice(&env, &RATES)
    }

    /// The Stellar asset contract for each city's currency.
    pub fn tokens(env: Env) -> Vec<Address> {
        env.storage().instance().get(&DataKey::Tokens).unwrap()
    }

    /// Every route as (from, to, ledgers in transit).
    pub fn routes(env: Env) -> Vec<(u32, u32, u32)> {
        Vec::from_slice(&env, &ROUTES)
    }
}

fn token(env: &Env, city: u32) -> Address {
    Race::tokens(env.clone()).get_unchecked(city)
}

/// Burn what is left of an abandoned trip's purse, so restarting can't pile up money. Never fails:
/// someone who has sent their play money away must still be able to start again.
fn take_back(env: &Env, player: &Address, run: &Run) {
    let token = TokenClient::new(env, &token(env, run.path.last_unchecked()));
    if let Ok(Ok(held)) = token.try_balance(player) {
        let amount = held.min(run.purse);
        if amount > 0 {
            token.burn(player, &amount);
        }
    }
}

/// Swap through US dollars at the fixed base rates, then apply the route's premium.
fn convert(amount: i128, from: u32, to: u32, bps: i32) -> i128 {
    amount * RATES[to as usize] * (BPS + bps as i128) / (RATES[from as usize] * BPS)
}

/// One hash covers 16 routes: sha256("80L" | day | spell | route / 16), two bytes each.
/// About one route in nine is closed. Open routes pay between -4% and +8%.
fn route_weather(env: &Env, day: u64, spell: u32, route: u32) -> i32 {
    let mut seed = Bytes::from_slice(env, b"80L");
    seed.extend_from_array(&day.to_be_bytes());
    seed.extend_from_array(&spell.to_be_bytes());
    seed.extend_from_array(&(route / 16).to_be_bytes());
    let hash: BytesN<32> = env.crypto().sha256(&seed).into();
    let at = (route % 16) * 2;
    let roll = (hash.get_unchecked(at) as i32) << 8 | hash.get_unchecked(at + 1) as i32;
    // Nobody is stormbound on the doorstep: the first spell is always clear.
    if spell > 0 && roll % 100 < 11 {
        return STORM;
    }
    (roll / 100) % 121 * 10 - 400
}

fn check_name(env: &Env, name: &String) {
    let len = name.len();
    if !(NAME_MIN..=NAME_MAX).contains(&len) {
        panic_with_error!(env, Error::BadName);
    }
    let mut buf = [0u8; NAME_MAX as usize];
    let chars = &mut buf[..len as usize];
    name.copy_into_slice(chars);
    let ok = chars.iter().all(|c| c.is_ascii_alphanumeric() || matches!(c, b' ' | b'-' | b'_'));
    if !ok || chars[0] == b' ' || chars[len as usize - 1] == b' ' {
        panic_with_error!(env, Error::BadName);
    }
}

fn record(env: &Env, player: &Address, run: &Run, ledgers: u32) {
    let key = DataKey::Board(run.day);
    let mut board: Vec<Entry> = env.storage().persistent().get(&key).unwrap_or(Vec::new(env));
    let beats = |e: &Entry| run.purse > e.purse || (run.purse == e.purse && ledgers < e.ledgers);

    if let Some(mine) = board.iter().position(|e| e.player == *player) {
        if !beats(&board.get_unchecked(mine as u32)) {
            return;
        }
        board.remove(mine as u32);
    }
    let at = board.iter().position(|e| beats(&e)).map_or(board.len(), |i| i as u32);
    if at >= BOARD_SIZE {
        return;
    }
    board.insert(at, Entry { player: player.clone(), name: run.name.clone(), purse: run.purse, ledgers, path: run.path.clone() });
    if board.len() > BOARD_SIZE {
        board.pop_back();
    }
    env.storage().persistent().set(&key, &board);
    env.storage().persistent().extend_ttl(&key, KEEP_THRESHOLD, KEEP_TTL);
}

fn save_run(env: &Env, player: &Address, run: &Run) {
    let key = DataKey::Run(player.clone());
    env.storage().temporary().set(&key, run);
    env.storage().temporary().extend_ttl(&key, RUN_TTL, RUN_TTL);
    env.storage().instance().extend_ttl(KEEP_THRESHOLD, KEEP_TTL);
}

fn save_passport(env: &Env, player: &Address, passport: &Passport) {
    let key = DataKey::Passport(player.clone());
    env.storage().persistent().set(&key, passport);
    env.storage().persistent().extend_ttl(&key, KEEP_THRESHOLD, KEEP_TTL);
}

#[cfg(test)]
mod test;
