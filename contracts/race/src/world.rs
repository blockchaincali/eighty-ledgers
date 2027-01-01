// Generated from shared/world.json by scripts/gen-world.mjs. Do not edit by hand.

/// Units of each city's currency per US dollar, scaled by 1e7.
pub const RATES: [i128; 18] = [
    7877270, // 0 London, GBP
    9458850, // 1 Paris, EUR
    13889401840, // 2 Lagos, NGN
    518533030, // 3 Istanbul, TRY
    533624080, // 4 Cairo, EGP
    1300761090, // 5 Nairobi, KES
    36725000, // 6 Dubai, AED
    936270830, // 7 Mumbai, INR
    13032200, // 8 Singapore, SGD
    78428330, // 9 Hong Kong, HKD
    643263390, // 10 Manila, PHP
    1627384570, // 11 Tokyo, JPY
    15433390, // 12 Sydney, AUD
    10000000, // 13 San Francisco, USD
    200213120, // 14 Mexico City, MXN
    10000000, // 15 New York, USD
    16288050000, // 16 Buenos Aires, ARS
    57172400, // 17 São Paulo, BRL
];

/// Every route: (from, to, ledgers in transit). Routes only run east.
pub const ROUTES: [(u32, u32, u32); 47] = [
    (0, 1, 2), // LON to PAR
    (0, 2, 6), // LON to LOS
    (0, 3, 5), // LON to IST
    (1, 2, 5), // PAR to LOS
    (1, 3, 4), // PAR to IST
    (1, 4, 5), // PAR to CAI
    (2, 4, 5), // LOS to CAI
    (2, 5, 5), // LOS to NBO
    (3, 4, 2), // IST to CAI
    (3, 6, 4), // IST to DXB
    (3, 7, 6), // IST to BOM
    (4, 5, 4), // CAI to NBO
    (4, 6, 3), // CAI to DXB
    (4, 7, 5), // CAI to BOM
    (5, 6, 4), // NBO to DXB
    (5, 7, 5), // NBO to BOM
    (5, 8, 8), // NBO to SIN
    (6, 7, 3), // DXB to BOM
    (6, 8, 6), // DXB to SIN
    (6, 9, 7), // DXB to HKG
    (7, 8, 4), // BOM to SIN
    (7, 9, 5), // BOM to HKG
    (8, 9, 3), // SIN to HKG
    (8, 10, 3), // SIN to MNL
    (8, 12, 7), // SIN to SYD
    (9, 10, 2), // HKG to MNL
    (9, 11, 4), // HKG to TYO
    (10, 11, 4), // MNL to TYO
    (10, 12, 6), // MNL to SYD
    (10, 13, 11), // MNL to SFO
    (11, 12, 8), // TYO to SYD
    (11, 13, 9), // TYO to SFO
    (11, 14, 12), // TYO to MEX
    (12, 13, 12), // SYD to SFO
    (12, 14, 13), // SYD to MEX
    (12, 16, 12), // SYD to BUE
    (13, 14, 3), // SFO to MEX
    (13, 15, 5), // SFO to NYC
    (14, 15, 4), // MEX to NYC
    (14, 16, 8), // MEX to BUE
    (14, 17, 8), // MEX to GRU
    (15, 16, 8), // NYC to BUE
    (15, 17, 8), // NYC to GRU
    (15, 0, 7), // NYC to LON
    (16, 17, 3), // BUE to GRU
    (16, 0, 12), // BUE to LON
    (17, 0, 11), // GRU to LON
];
