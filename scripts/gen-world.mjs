// shared/world.json is the single source for cities, currencies and routes.
// This writes it out as Rust constants for the contract. Run: npm run gen:world
import fs from "node:fs";
const w = JSON.parse(fs.readFileSync(new URL("../shared/world.json", import.meta.url), "utf8"));
const ix = Object.fromEntries(w.cities.map((c, i) => [c.id, i]));
const rs = `// Generated from shared/world.json by scripts/gen-world.mjs. Do not edit by hand.

/// Units of each city's currency per US dollar, scaled by 1e7.
pub const RATES: [i128; ${w.cities.length}] = [
${w.cities.map((c) => `    ${Math.round(c.rate * 1e7)}, // ${ix[c.id]} ${c.name}, ${c.ccy}`).join("\n")}
];

/// Every route: (from, to, ledgers in transit). Routes only run east.
pub const ROUTES: [(u32, u32, u32); ${w.routes.length}] = [
${w.routes.map(([a, b, d]) => `    (${ix[a]}, ${ix[b]}, ${d}), // ${a} to ${b}`).join("\n")}
];
`;
fs.writeFileSync(new URL("../contracts/race/src/world.rs", import.meta.url), rs);
console.log(`world.rs: ${w.cities.length} cities, ${w.routes.length} routes`);
