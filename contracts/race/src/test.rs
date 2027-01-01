extern crate std;
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use std::vec::Vec as StdVec;

const TODAY: u64 = 20_819; // 1 January 2027

struct World {
    env: Env,
    race: RaceClient<'static>,
}

fn world() -> World {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.timestamp = TODAY * DAY_SECONDS + 60;
        l.max_entry_ttl = 3_110_400;
    });
    // One asset per currency: New York and San Francisco share the dollar.
    let mut tokens: StdVec<Address> = (0..CITIES).map(|_| env.register_stellar_asset_contract_v2(Address::generate(&env)).address()).collect();
    tokens[15] = tokens[13].clone();
    let id = env.register(Race, (Vec::from_slice(&env, &tokens),));
    for t in &tokens {
        StellarAssetClient::new(&env, t).set_admin(&id);
    }
    let race = RaceClient::new(&env, &id);
    World { env, race }
}

impl World {
    fn player(&self, name: &str) -> Address {
        let p = Address::generate(&self.env);
        self.race.start(&p, &String::from_str(&self.env, name));
        p
    }
    fn held(&self, p: &Address, city: u32) -> i128 {
        TokenClient::new(&self.env, &self.race.tokens().get_unchecked(city)).balance(p)
    }
    fn set(&self, sequence: u32) {
        self.env.ledger().with_mut(|l| l.sequence_number = sequence);
    }
    /// Travel a path, waiting out transit and storms. Returns the finished run.
    fn travel(&self, p: &Address, path: &[u32]) -> Run {
        let mut run = self.race.run(p).unwrap();
        for &to in path {
            let mut at = run.arrives.max(self.env.ledger().sequence());
            loop {
                self.set(at);
                match self.race.try_hop(p, &to, &0) {
                    Ok(r) => {
                        run = r.unwrap();
                        break;
                    }
                    Err(e) => assert_eq!(e.unwrap(), Error::Storm.into(), "leg to {to}"),
                }
                at += 1;
            }
        }
        run
    }
}

// London, Istanbul, Mumbai, Hong Kong, Tokyo, San Francisco, New York, London
const FAST: [u32; 7] = [3, 7, 9, 11, 13, 15, 0];

#[test]
fn a_trip_starts_in_london_with_the_stake() {
    let w = world();
    let p = w.player("Phileas");
    let run = w.race.run(&p).unwrap();
    assert_eq!((run.purse, run.start, run.arrives, run.day), (STAKE, 1_000, 1_000, TODAY));
    assert_eq!(run.path, Vec::from_array(&w.env, [0]));
    assert!(!run.finished);
}

#[test]
fn a_full_circuit_is_scored_and_put_on_the_board() {
    let w = world();
    let p = w.player("Phileas");
    let run = w.travel(&p, &FAST);
    assert!(run.finished);
    let board = w.race.board(&TODAY);
    assert_eq!(board.len(), 1);
    let e = board.get_unchecked(0);
    assert_eq!((e.player, e.purse, e.path.len()), (p.clone(), run.purse, 8));
    assert!(e.ledgers >= 41 && e.ledgers <= LIMIT);
    let pass = w.race.passport(&p);
    assert_eq!((pass.departures, pass.circuits, pass.best, pass.streak), (1, 1, run.purse, 1));
    assert_eq!(pass.stamps.count_ones(), 7);
}

#[test]
fn money_is_conserved_apart_from_the_quoted_premium() {
    let w = world();
    let p = w.player("Auditor");
    let bps = w.race.weather(&TODAY, &0).get_unchecked(2); // London to Istanbul
    let run = w.race.hop(&p, &3, &0);
    let fair = STAKE * RATES[3] / RATES[0];
    let expect = fair * (BPS + bps as i128) / BPS;
    assert!((run.purse - expect).abs() <= 2, "{} vs {expect}", run.purse);
}

#[test]
fn the_purse_is_a_real_asset_in_the_players_account() {
    let w = world();
    let p = w.player("Holder");
    assert_eq!(w.held(&p, 0), STAKE);
    let run = w.race.hop(&p, &3, &0);
    assert_eq!((w.held(&p, 0), w.held(&p, 3)), (0, run.purse));
    let run = w.travel(&p, &FAST[1..]);
    assert_eq!(w.held(&p, 0), run.purse);
    assert!((1..CITIES).all(|c| w.held(&p, c) == 0));
}

#[test]
fn money_sent_away_cannot_be_travelled_on() {
    let w = world();
    let (p, friend) = (w.player("Generous"), Address::generate(&w.env));
    TokenClient::new(&w.env, &w.race.tokens().get_unchecked(0)).transfer(&p, &friend, &1);
    let before = w.race.run(&p);
    assert!(w.race.try_hop(&p, &1, &0).is_err());
    assert_eq!(w.race.run(&p), before);
    // Starting again still works, and takes back what was left.
    w.race.start(&p, &String::from_str(&w.env, "Generous"));
    assert_eq!(w.held(&p, 0), STAKE);
}

#[test]
fn money_from_elsewhere_does_not_raise_a_score() {
    let w = world();
    let (p, q) = (w.player("Richer"), w.player("Donor"));
    TokenClient::new(&w.env, &w.race.tokens().get_unchecked(0)).transfer(&q, &p, &STAKE);
    let run = w.race.hop(&p, &3, &0);
    assert_eq!((w.held(&p, 0), w.held(&p, 3)), (STAKE, run.purse));
}

#[test]
fn restarting_cannot_pile_up_money() {
    let w = world();
    let p = w.player("Again");
    for _ in 0..3 {
        w.race.start(&p, &String::from_str(&w.env, "Again"));
    }
    assert_eq!(w.held(&p, 0), STAKE);
    w.race.hop(&p, &3, &0);
    w.race.start(&p, &String::from_str(&w.env, "Again"));
    assert_eq!((w.held(&p, 0), w.held(&p, 3)), (STAKE, 0));
}

#[test]
fn nobody_else_can_issue_the_currencies() {
    let w = world();
    let p = w.player("Forger");
    w.env.set_auths(&[]);
    assert!(StellarAssetClient::new(&w.env, &w.race.tokens().get_unchecked(0)).try_mint(&p, &1).is_err());
}

#[test]
fn the_next_leg_waits_for_arrival() {
    let w = world();
    let p = w.player("Hasty");
    w.race.hop(&p, &3, &0);
    w.set(1_004);
    assert_eq!(w.race.try_hop(&p, &4, &0), Err(Ok(Error::InTransit.into())));
}

#[test]
fn there_is_no_going_west_and_no_teleporting() {
    let w = world();
    let p = w.player("Lost");
    assert_eq!(w.race.try_hop(&p, &11, &0), Err(Ok(Error::NoRoute.into())));
    assert_eq!(w.race.try_hop(&p, &0, &0), Err(Ok(Error::NoRoute.into())));
    assert_eq!(w.race.try_hop(&p, &99, &0), Err(Ok(Error::NoRoute.into())));
}

#[test]
fn a_swap_below_the_minimum_fails_and_moves_nothing() {
    let w = world();
    let p = w.player("Careful");
    let before = w.race.run(&p);
    assert_eq!(w.race.try_hop(&p, &1, &i128::MAX), Err(Ok(Error::Slippage.into())));
    assert_eq!(w.race.run(&p), before);
}

#[test]
fn storms_close_routes() {
    let w = world();
    // Find a storm on a route out of London in some spell, then walk into it.
    let (spell, route) = (1..10)
        .flat_map(|s| (0..3).map(move |r| (s, r)))
        .find(|(s, r)| w.race.weather(&TODAY, s).get_unchecked(*r) == STORM)
        .expect("a storm out of London today");
    let p = w.player("Unlucky");
    w.set(1_000 + spell * SPELL);
    assert_eq!(w.race.try_hop(&p, &ROUTES[route as usize].1, &0), Err(Ok(Error::Storm.into())));
}

#[test]
fn london_after_ledger_80_does_not_count() {
    let w = world();
    let p = w.player("Late");
    w.travel(&p, &FAST[..6]); // as far as New York, 7 ledgers from home
    let weather = |now: u32| w.race.weather(&TODAY, &((now - 1_000) / SPELL)).get_unchecked(43);
    assert_eq!(ROUTES[43], (15, 0, 7));
    w.set(1_074);
    assert_eq!(w.race.try_hop(&p, &0, &0), Err(Ok(Error::TooLate.into())));
    w.set(1_073);
    let res = w.race.try_hop(&p, &0, &0);
    if weather(1_073) == STORM {
        assert_eq!(res, Err(Ok(Error::Storm.into())));
    } else {
        assert!(res.unwrap().unwrap().finished);
        assert_eq!(w.race.board(&TODAY).get_unchecked(0).ledgers, LIMIT);
    }
}

#[test]
fn a_finished_trip_cannot_continue() {
    let w = world();
    let p = w.player("Done");
    w.travel(&p, &FAST);
    assert_eq!(w.race.try_hop(&p, &1, &0), Err(Ok(Error::RunOver.into())));
}

#[test]
fn hopping_without_a_trip_fails() {
    let w = world();
    let p = Address::generate(&w.env);
    assert_eq!(w.race.try_hop(&p, &1, &0), Err(Ok(Error::NoRun.into())));
}

#[test]
fn only_the_player_can_move_their_purse() {
    let w = world();
    let p = w.player("Owner");
    w.env.set_auths(&[]);
    assert!(w.race.try_hop(&p, &1, &0).is_err());
    assert!(w.race.try_start(&p, &String::from_str(&w.env, "Thief")).is_err());
}

#[test]
fn names_are_checked() {
    let w = world();
    let p = Address::generate(&w.env);
    for bad in ["", "x", "seventeen letters", "<b>hi</b>", " pad", "pad ", "caf\u{e9}"] {
        assert_eq!(w.race.try_start(&p, &String::from_str(&w.env, bad)), Err(Ok(Error::BadName.into())), "{bad:?}");
    }
    w.race.start(&p, &String::from_str(&w.env, "Aouda_80 x-y"));
}

#[test]
fn the_board_keeps_each_players_best_and_is_sorted() {
    let w = world();
    let p = w.player("Twice");
    let first = w.travel(&p, &FAST).purse;
    w.set(1_000);
    w.race.start(&p, &String::from_str(&w.env, "Twice"));
    // A longer way round: Paris, Cairo, Dubai, Mumbai, Singapore, Hong Kong, Tokyo, SF, NY
    let second = w.travel(&p, &[1, 4, 6, 7, 8, 9, 11, 13, 15, 0]).purse;
    assert_ne!(first, second);
    w.set(1_000);
    let q = w.player("Other");
    w.travel(&q, &[1, 3, 7, 9, 11, 13, 15, 0]);
    let board = w.race.board(&TODAY);
    assert_eq!(board.len(), 2);
    assert!(board.get_unchecked(0).purse >= board.get_unchecked(1).purse);
    let mine = board.iter().find(|e| e.player == p).unwrap();
    assert_eq!(mine.purse, first.max(second));
    assert_eq!(w.race.passport(&p).circuits, 2);
}

#[test]
fn the_board_holds_twenty_five() {
    let w = world();
    w.env.cost_estimate().budget().reset_unlimited();
    for i in 0..27 {
        w.set(1_000);
        let p = w.player(&std::format!("Player {i}"));
        w.travel(&p, if i % 2 == 0 { &FAST } else { &[1, 3, 7, 9, 11, 13, 15, 0] });
    }
    let board = w.race.board(&TODAY);
    assert_eq!(board.len(), BOARD_SIZE);
    let purses: StdVec<i128> = board.iter().map(|e| e.purse).collect();
    assert!(purses.windows(2).all(|p| p[0] >= p[1]));
}

#[test]
fn a_streak_counts_days_in_a_row() {
    let w = world();
    let p = w.player("Daily");
    for (day, want) in [(0u64, 1), (1, 2), (1, 2), (3, 1)] {
        w.env.ledger().with_mut(|l| {
            l.timestamp = (TODAY + day) * DAY_SECONDS + 60;
            l.sequence_number = 2_000 + day as u32 * 1_000;
        });
        w.race.start(&p, &String::from_str(&w.env, "Daily"));
        w.travel(&p, &FAST);
        assert_eq!(w.race.passport(&p).streak, want, "day {day}");
    }
}

#[test]
fn every_route_runs_east_and_every_city_leads_home() {
    for c in 0..CITIES {
        assert!(ROUTES.iter().any(|r| r.0 == c), "city {c} has no way out");
        assert!(ROUTES.iter().any(|r| r.1 == c), "city {c} has no way in");
    }
    // The cities are listed west to east, so a route east goes to a later one, or home.
    assert!(ROUTES.iter().all(|r| r.1 > r.0 || r.1 == HOME));
}

#[test]
fn the_website_computes_the_same_weather() {
    // web/src/rules.ts repeats this function so the map can draw forecasts without a request.
    // Its tests read the same file.
    let w = world();
    let mut out = std::string::String::from("{\n");
    for (i, (day, spell)) in [(TODAY, 0), (TODAY, 1), (TODAY, 9), (20_900, 4)].iter().enumerate() {
        let row: StdVec<i32> = w.race.weather(day, spell).iter().collect();
        out += &std::format!("{}  \"{day}:{spell}\": {row:?}", if i > 0 { ",\n" } else { "" });
    }
    out += "\n}\n";
    let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../shared/weather-vectors.json");
    if std::env::var("UPDATE_VECTORS").is_ok() {
        std::fs::write(&file, &out).unwrap();
    }
    assert_eq!(std::fs::read_to_string(file).unwrap(), out);
}
