// Passepartout, the AI travelling companion. The browser sends where a traveller is; this function
// works out the routes from the game's own rules, asks a model on Orbio's gateway to choose and
// explain, and checks the answer before sending it back. It holds no Stellar key and can't move
// anything: the browser signs, and the contract decides.
//
// ORBIO_API_KEY turns it on. Optional: ORBIO_BASE_URL, ORBIO_MODEL, GUIDE_DAILY.
import { CITIES, HOME, LEDGERS_HOME, LIMIT, STORM, decide, options, percent, routesFrom, spellAt, weather, type Option } from "../web/src/rules.js";

const env = process.env;
const base = (env.ORBIO_BASE_URL || "https://api.orbio.so/api/v1").replace(/\/$/, ""), model = env.ORBIO_MODEL || "anthropic/claude-haiku-5.5";
const COPY = "https://blockchaincali.github.io"; // the GitHub Pages copy of the site may ask too

const headers = (req: Request): Record<string, string> => ({ "cache-control": "no-store", vary: "origin", ...(req.headers.get("origin") === COPY ? { "access-control-allow-origin": COPY, "access-control-allow-headers": "content-type" } : {}) });
const say = (req: Request, body: unknown, status = 200) => Response.json(body, { status, headers: headers(req) });

// A brake on spending. Each running copy of this function counts for itself, so the real ceiling
// is the spending limit on the key.
const hits = new Map<string, number[]>();
let day = 0, used = 0;
function busy(ip: string): boolean {
  const now = Date.now(), d = Math.floor(now / 86_400_000);
  if (d !== day) { day = d; used = 0; hits.clear(); }
  const mine = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (mine.length >= 15 || used >= Number(env.GUIDE_DAILY || 1500)) return true;
  hits.set(ip, [...mine, now]); used++;
  return false;
}

export interface Ask { mode: "ask" | "fly"; day: number; at: number; city: number; worth: number; path: number[]; question?: string }
const whole = (n: unknown, lo: number, hi: number): n is number => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
export function valid(a: Ask): boolean {
  const today = Math.floor(Date.now() / 86_400_000);
  return !!a && (a.mode === "ask" || a.mode === "fly") && whole(a.day, today - 1, today + 1) && whole(a.at, 0, 200) && whole(a.city, 0, CITIES.length - 1)
    && typeof a.worth === "number" && a.worth > 0 && a.worth < 1e7 && Array.isArray(a.path) && a.path.length <= CITIES.length + 1 && a.path.every((c) => whole(c, 0, CITIES.length - 1))
    && (a.question === undefined || (typeof a.question === "string" && a.question.length <= 200));
}

/** Everything the model is told about the trip. */
export function brief(a: Ask, list: Option[]): string {
  const c = CITIES[a.city], now = weather(a.day, spellAt(a.at));
  const shut = routesFrom(a.city).filter((r) => now[r.ix] === STORM).map((r) => CITIES[r.to].name);
  return [
    `Traveller is in ${c.name}, holding ${c.ccy} worth £${Math.round(a.worth).toLocaleString("en-GB")} (everyone starts with £20,000). Route so far: ${a.path.map((p) => CITIES[p].name).join(", ") || "London"}.`,
    `They can next leave on ledger ${a.at} of ${LIMIT}. Rates change at ledger ${(spellAt(a.at) + 1) * 8}. Quickest way home from here takes ${LEDGERS_HOME[a.city]} ledgers plus one or two per stop.`,
    list.length ? "Routes open now that can still get home:" : "No route out can be taken right now.",
    ...list.map((o) => `- ${CITIES[o.to].id} ${CITIES[o.to].name}: rate now ${percent(o.bps)}, after the next change ${o.next === STORM ? "closed by storm" : percent(o.next)}, ${o.ledgers} ledgers, lands on ${o.lands}, ${o.to === HOME ? "ends the trip" : `${o.spare} ledgers spare after the quickest way home${o.onward ? `, best known rate onward ${percent(o.onward.bps)} to ${CITIES[o.onward.to].name}` : ""}`}`),
    shut.length ? `Closed by storm now: ${shut.join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}

const SYSTEM = `You are Passepartout, the resourceful travelling companion in Eighty Ledgers, a game on Stellar testnet. Travellers leave London with £20,000 of pretend money, swap it into each city's currency as they fly east, and must be back in London by ledger 80 with as much as possible. A ledger closes about every five seconds.
How it works: each leg is one Stellar transaction that burns one test asset and mints the next, at the route's rate. The traveller sets the least they'll accept, so if the rate slips the swap is called off and nothing moves. Rates change every 8 ledgers; storms close some routes. Legs compound, so several good legs beat one. Going home early wastes ledgers; getting stranded loses everything. Under 8 spare ledgers is risky.
Voice: warm, quick, a little dry. Plain words. No emoji, no markdown, no exclamation marks.
Use only the facts given. Never invent a rate, a city or a forecast. If asked about something else, say briefly that you only know this journey. This is a game, so give no advice about real money.
Reply with ONLY this JSON: {"reply":"<what you say>","pick":"<three-letter code of an open route, or null>"}`;

export function read(content: unknown): { reply: string; pick: string | null } | null {
  // Some gateways send a list of parts instead of one string.
  const text = (Array.isArray(content) ? content.map((p) => p?.text ?? "").join("") : String(content ?? "")).trim();
  const m = text.match(/\{[\s\S]*\}/);
  if (m) try {
    const j = JSON.parse(m[0].replace(/[\n\r\t]+/g, " "));
    if (typeof j.reply === "string" && j.reply.trim()) return { reply: j.reply.trim().slice(0, 420), pick: typeof j.pick === "string" ? j.pick.toUpperCase() : null };
  } catch { /* fall through */ }
  // A plain sentence is still an answer, just without a route to mark.
  return text && !/[{}]/.test(text) ? { reply: text.slice(0, 420), pick: null } : null;
}

export function GET(req: Request) { return say(req, { on: Boolean(env.ORBIO_API_KEY) }); }
export function OPTIONS(req: Request) { return new Response(null, { status: 204, headers: headers(req) }); }
export async function POST(req: Request) {
  if (!env.ORBIO_API_KEY) return say(req, { error: "Passepartout is off duty on this copy of the site." }, 503);
  const text = await req.text();
  let a: Ask;
  try { a = text.length > 2000 ? null : JSON.parse(text); } catch { return say(req, { error: "That wasn't a question I could read." }, 400); }
  if (!valid(a)) return say(req, { error: "That wasn't a question I could read." }, 400);

  const all = options(a.day, a.city, a.at), safe = all.filter((o) => o.to === HOME || o.spare >= 8), list = a.mode === "fly" && safe.length ? safe : all;
  if (a.mode === "fly" && !list.length) return say(req, { reply: "Every road out is closed. We wait.", pick: null, by: "rules" });
  if (busy((req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim())) return say(req, { error: "Passepartout needs a moment to catch his breath. Ask again in a minute." }, 429);

  const ask = a.mode === "fly"
    ? "You are flying this one yourself. Choose the next city and say why in one or two short sentences, at most 30 words. pick is required."
    : `The traveller asks: ${JSON.stringify(a.question?.trim() || "Where should I go next, and why?")}\nAnswer in at most 45 words. Set pick only if you're recommending a route.`;
  try {
    const r = await fetch(`${base}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(14_000),
      headers: { authorization: `Bearer ${env.ORBIO_API_KEY.trim()}`, "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 2000, reasoning_effort: "low", messages: [{ role: "system", content: SYSTEM }, { role: "user", content: `${brief(a, list)}\n\n${ask}` }] }),
    });
    if (!r.ok) { console.error("gateway:", r.status, (await r.text()).slice(0, 300)); throw new Error(`gateway ${r.status}`); }
    const choice = (await r.json()).choices?.[0], said = read(choice?.message?.content);
    if (!said) throw new Error(`unreadable answer, ${choice?.finish_reason ?? "no choices"}`);
    const to = list.find((o) => CITIES[o.to].id === said.pick)?.to ?? null;
    if (a.mode === "fly" && to === null) throw new Error("picked a route that isn't open");
    return say(req, { reply: said.reply, pick: to, by: "ai" });
  } catch (e) {
    // A short reason, never the gateway's own words or anything about the key.
    const m = (e as Error).message, why = /^(gateway \d+|unreadable answer|picked a route)/.test(m) ? m : (e as Error).name;
    console.error("guide:", m);
    if (a.mode === "ask") return say(req, { error: "The line to Passepartout is down. Try again in a moment.", why }, 502);
    const p = decide(a.day, a.city, a.at);
    return say(req, { reply: p ? `The line is poor, so I'm going by the timetable: ${CITIES[p.to].name}.` : "I'll wait for a better hour.", pick: p?.to ?? null, by: "rules", why });
  }
}
