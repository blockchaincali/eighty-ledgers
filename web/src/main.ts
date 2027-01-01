import "@fontsource/alfa-slab-one/latin-400.css";
import "@fontsource-variable/archivo/index.css";
import "@fontsource/spline-sans-mono/latin-400.css";
import "@fontsource/spline-sans-mono/latin-500.css";
import "@fontsource/spline-sans-mono/latin-600.css";
import "./style.css";
import { GameError, RehearsalEngine, STORMY, today, type Engine, type Entry, type Receipt, type Run } from "./engine";
import { Globe, INK, PAPER, RED, SUN, type Scene } from "./globe";
import { learned, lesson } from "./lesson";
import { postcard } from "./postcard";
import { CITIES, HOME, assetCode, LEDGERS_HOME, LIMIT, ROUTES, SPELL, STORM, convert, decide, inPounds, money, percent, perfectTrip, routesFrom, spellAt, validName, weather } from "./rules";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const still = matchMedia("(prefers-reduced-motion: reduce)"), dark = matchMedia("(prefers-color-scheme: dark)");
/** Ledgers as time a person can feel. */
const about = (n: number) => (n * 5 < 55 ? `${n * 5} seconds` : `${Math.round((n * 5) / 60)} ${Math.round((n * 5) / 60) === 1 ? "minute" : "minutes"}`);
const flight = (n: number) => `${n} ledger${n === 1 ? "" : "s"}, about ${about(n)}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
// The Stellar SDK is large, so the page draws first and loads it alongside.
const chain = import("./chain");

// ------------------------------------------------------------------ typed lines
const typing = new WeakMap<HTMLElement, number>();
function type(node: HTMLElement, text: string) {
  clearInterval(typing.get(node));
  if (still.matches) { node.textContent = text; return; }
  let i = 0; node.textContent = "";
  typing.set(node, window.setInterval(() => { node.textContent = text.slice(0, (i += 2)); if (i >= text.length) clearInterval(typing.get(node)); }, 22));
}

// ------------------------------------------------------------------ home
const heroGlobe = new Globe($("hero-globe")), atlas = new Globe($("atlas"));
const tour = perfectTrip(today()).path;
let chosen: Entry | null = null;

// ------------------------------------------------------------------ Passepartout, the AI companion
const PILOT = "Passepartout";
const isPilot = (name: string) => name.trim().toLowerCase() === PILOT.toLowerCase();
// Only the Vercel site runs the function behind him. The GitHub Pages copy calls across to it.
const GUIDE = `${location.hostname.endsWith("github.io") ? "https://eighty-ledgers.vercel.app" : ""}/api/guide`;
interface Advice { reply: string; pick: number | null; by?: string }
async function guide(body: { mode: "ask" | "fly"; day: number; at: number; city: number; worth: number; path: number[]; question?: string }): Promise<Advice> {
  const r = await fetch(GUIDE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(18_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || typeof j.reply !== "string") throw new Error(`${j.error || "The line to Passepartout is down. Try again in a moment."}${j.why ? ` (${j.why})` : ""}`);
  return j;
}
const troubled = (e: unknown) => ((e as Error).name === "Error" ? (e as Error).message : "The line to Passepartout is down. Try again in a moment.");
void fetch(GUIDE).then((r) => r.json()).then((j) => { if (j.on) document.querySelectorAll<HTMLElement>("[data-guide]").forEach((e) => { e.hidden = false; }); if (j.on && location.hash === "#/guide") $("guide").scrollIntoView(); }).catch(() => { /* the game works without him */ });

// ------------------------------------------------------------------ the scrolling map
// Scrolling flies a real trip from the board: close on London at first, a little further out with
// every leg, until the whole route is in view.
const journey = $("journey");
const followed = () => chosen?.path ?? tour;
let at = 0, chapter = "";
function journeyScene(dt: number): Scene {
  const path = followed(), legs = path.length - 1, box = journey.getBoundingClientRect(), room = box.height - innerHeight;
  const target = still.matches || room < 40 ? 1 : Math.max(0, Math.min(1, -box.top / room));
  at = still.matches || Math.abs(target - at) < 0.0004 ? target : at + (target - at) * (1 - Math.exp(-dt / 110));
  // The first stretch rests on London, the last on the finished map.
  const fly = Math.max(0, Math.min(1, (at - 0.05) / 0.77)), pos = Math.min(legs - 1e-6, fly * legs), leg = Math.floor(pos);
  // The route leaves one edge of the map and returns on the other. Be fully zoomed out before that.
  const wrap = path.findIndex((c, i) => i < legs && CITIES[c].lon < -30 && CITIES[path[i + 1]].lon > -30);
  const out = Math.max(0, Math.min(1, (pos - (wrap < 0 ? legs - 1 : wrap) + 0.5) / 0.65));
  const progress = Math.min(1, (pos - leg) / 0.8), smooth = out * out * (3 - 2 * out);
  const zoom = 1 + (5.2 * (1 - fly) ** 1.25 + 0.75) * (1 - smooth);
  const done = fly >= 1, here = at < 0.05 ? 0 : progress > 0.55 || done ? path[leg + 1] : path[leg];
  chapterText(path, at < 0.05 ? -1 : done ? legs : leg, here);
  const small = innerWidth < 700;
  return { path: at < 0.05 ? [HOME] : path.slice(0, leg + 2), progress: at < 0.05 ? 1 : progress, elapsed: null, flat: true, labels: innerWidth > 620 || zoom > 1.8, camera: { zoom, follow: 1 - smooth, pad: small ? [70, 300] : [56, 190] } };
}
function chapterText(path: number[], leg: number, here: number) {
  const key = `${path}:${leg}:${here}`;
  if (key === chapter) return;
  chapter = key;
  const legs = path.length - 1, done = leg >= legs, who = chosen ? `${chosen.name}'s` : "today's perfect";
  $("j-city").textContent = done && chosen ? `Home with ${money(chosen.purse, HOME, true)}` : done ? "Home again" : CITIES[here].name;
  $("j-go").hidden = !done;
  $("j-city").closest(".journey-words")!.classList.toggle("done", done);
  const a = CITIES[path[Math.max(0, leg)]], b = CITIES[path[Math.min(legs, leg + 1)]], ride = ROUTES.find((r) => r.from === path[leg] && r.to === path[leg + 1]);
  type($("j-line"), leg < 0 ? `Keep scrolling to fly ${who} trip.`
    : done ? (chosen ? `${plural(chosen.ledgers, "ledger")}, ${legs} swaps, every one a transaction on Stellar. Can you beat it?` : `${legs} swaps for a trip that knew every forecast. How close can you get?`)
    : a.ccy === b.ccy ? `Both cities use ${b.ccy}, so the money stays the same. The flight takes ${flight(ride!.ledgers)}.`
    : `One transaction swaps ${a.ccy} for ${b.ccy}. The flight takes ${flight(ride!.ledgers)}.`);
  const now = leg < 0 ? 0 : done ? legs : path[leg + 1] === here ? leg + 1 : leg;
  $("j-codes").replaceChildren(...path.map((c, i) => el("span", i <= now ? "on" : "", CITIES[c].id)));
}

function drawTape() {
  const c = $<HTMLCanvasElement>("tape"), dpr = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight, x = c.getContext("2d")!;
  if (!w) return;
  c.width = w * dpr; c.height = h * dpr; x.scale(dpr, dpr);
  for (let i = 0; i < LIMIT; i++) {
    const turn = i % SPELL === 0, at = (i + 0.5) * (w / LIMIT);
    x.fillStyle = turn ? SUN : "rgba(255,248,228,.55)";
    x.fillRect(at - Math.min(3, w / 300), turn ? 0 : 16, Math.min(6, w / 150), turn ? 48 : 32);
    if (turn && (w > 600 || i % 16 === 0)) { x.font = '500 14px "Spline Sans Mono"'; x.textAlign = i ? "center" : "left"; x.fillStyle = PAPER; x.fillText(String(i), i ? at : 0, 68); }
  }
}

function wires(): string[] {
  const day = today(), w = weather(day, 1), by = ROUTES.map((r) => ({ r, bps: w[r.ix] }));
  const open = by.filter((x) => x.bps !== STORM).sort((a, b) => b.bps - a.bps), shut = by.filter((x) => x.bps === STORM);
  const leg = (r: typeof ROUTES[number]) => `${CITIES[r.from].name} to ${CITIES[r.to].name}`;
  return [
    `From ledger 8, ${leg(open[0].r)} pays ${percent(open[0].bps)}.`,
    shut.length ? `Storm warning: ${leg(shut[0].r)} closes at ledger 8.` : "Clear skies at ledger 8.",
    `Avoid ${leg(open.at(-1)!.r)} at ledger 8: ${percent(open.at(-1)!.bps)}.`,
  ];
}

async function loadBoard() {
  const list = $("rows"), say = (t: string) => { const li = el("li", "empty", t); list.replaceChildren(li); };
  if (!list.children.length) say("Fetching the board from Stellar…");
  try {
    const c = await chain, rows = await c.board(today()), me = c.savedPlayer();
    if (!rows.length) { say("Nobody is home yet today. The top of the board is yours for the taking."); return; }
    list.replaceChildren(...rows.slice(0, 10).map((e, i) => {
      const li = el("li", e.player === me ? "me" : ""), b = el("button") as HTMLButtonElement;
      b.type = "button"; b.setAttribute("aria-pressed", String(i === 0));
      const who = el("span", "who", e.name); if (isPilot(e.name)) who.append(el("small", "ai", "AI"));
      b.append(el("span", "rank", String(i + 1)), who, el("span", "via", e.path.map((p) => CITIES[p].id).join(" ")), el("span", "took", plural(e.ledgers, "ledger")), el("span", "won", money(e.purse, HOME, true)));
      b.title = `Fly ${e.name}'s trip on the map`;
      b.onclick = () => { chosen = e; journey.scrollIntoView(); list.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); };
      li.append(b); return li;
    }));
    chosen ??= rows[0];
  } catch { say("The board couldn't be loaded from Stellar testnet. Reload to try again."); }
}

function stamp(i: number, got: boolean): SVGElement {
  const c = CITIES[i], turn = ((i * 47) % 23) - 11, color = got ? [RED, "#17707a", dark.matches ? SUN : INK][i % 3] : "currentColor";
  const shapes = ['<circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="38"/>', '<rect x="6" y="18" width="88" height="64" rx="5"/><rect x="12" y="24" width="76" height="52" rx="2"/>', '<path d="M50 4 96 50 50 96 4 50Z"/><path d="M50 14 86 50 50 86 14 50Z"/>'];
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(${turn} 50 50)" fill="none" stroke="${color}" stroke-width="${got ? 3.4 : 1.6}" ${got ? "" : 'stroke-dasharray="4 4"'}>${shapes[i % 3]}<text x="50" y="57" text-anchor="middle" fill="${color}" stroke="none" font-family="Alfa Slab One" font-size="21">${c.id}</text></g></svg>`;
  return t.content.firstElementChild as SVGElement;
}
async function loadPassport() {
  const show = (stamps: number) => $("stamps").replaceChildren(...CITIES.map((c, i) => { const got = Boolean(stamps >> i & 1), li = el("li", got ? "" : "no"); li.append(stamp(i, got), el("span", "", c.name)); li.title = got ? `${c.name}: visited` : `${c.name}: not yet`; return li; }));
  show(0);
  try {
    const c = await chain, me = c.savedPlayer(); if (!me) return;
    const p = await c.passport(me); if (!p.departures) return;
    show(p.stamps);
    const n = p.stamps.toString(2).replaceAll("0", "").length;
    $("pass-sub").textContent = `${n} of ${CITIES.length} cities stamped. ${p.circuits ? `${plural(p.circuits, "circuit")} completed, best ${money(p.best, HOME, true)}${p.streak > 1 ? `, ${p.streak} days in a row` : ""}.` : "No completed circuit yet."}`;
  } catch { /* the blank passport stays */ }
}

const MAIN = { USDC: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", EURC: "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2", ARS: "GCYE7C77EB5AWAA25R5XMWNI2EDOKTTFTTPZKM2SR5DI4B4WFD52DARS", BRL: "GDVKY2GU2DRXWTBEYJJWSFXIGBZV6AZNBVVSUHEPZI54LIS6BA7DVVSP" };
let quoteTimer = 0, quoteRound = 0;
function quotes() {
  const amount = $<HTMLInputElement>("usd").value; $("usd-out").textContent = amount;
  clearTimeout(quoteTimer);
  quoteTimer = window.setTimeout(async () => {
    const round = ++quoteRound;
    const to = (["EURC", "ARS", "BRL"] as const).map((c) => `${c}:${MAIN[c]}`).join(",");
    try {
      const r = await fetch(`https://horizon.stellar.org/paths/strict-send?source_asset_type=credit_alphanum4&source_asset_code=USDC&source_asset_issuer=${MAIN.USDC}&source_amount=${amount}&destination_assets=${encodeURIComponent(to)}`);
      if (!r.ok) throw new Error(String(r.status));
      const found = new Map<string, number>();
      for (const p of (await r.json())._embedded.records) found.set(p.destination_asset_code, Math.max(found.get(p.destination_asset_code) ?? 0, Number(p.destination_amount)));
      if (round !== quoteRound) return;
      document.querySelectorAll<HTMLElement>("#quotes dd").forEach((d) => { const v = found.get(d.dataset.code!); d.textContent = v ? v.toLocaleString("en-GB", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : "no path"; });
      $("quote-note").textContent = `Quoted at ${new Date().toLocaleTimeString("en-GB")}. Quotes only, nothing is sent.`;
    } catch { if (round === quoteRound) $("quote-note").textContent = "Stellar's main network didn't answer. Move the slider to ask again."; }
  }, 250);
}

// ------------------------------------------------------------------ the trip
const globe = new Globe($("globe"));
let engine: Engine | null = null, run: Run | null = null, receipts: Receipt[] = [];
let ledger = 0, ledgerAt = 0, sending = false, booked: { to: number; quote: bigint } | null = null, focus: number | null = null, flat = false, landed = -1, legFrom = 0;

const elapsed = () => (run ? Math.max(0, ledger - run.start) : 0);
/** Ledgers elapsed when a transaction sent now, or on arrival, would be applied. */
const applies = () => (run ? Math.max(ledger + 1, run.arrives) - run.start : 0);
const arrived = () => Boolean(run && ledger + 1 >= run.arrives);
const here = () => run!.path.at(-1)!;

function offers() {
  const at = applies(), now = weather(run!.day, spellAt(at)), next = weather(run!.day, spellAt(at) + 1);
  return routesFrom(here()).map((r) => {
    const bps = now[r.ix], lands = at + r.ledgers, need = r.to === HOME ? 0 : LEDGERS_HOME[r.to];
    return { r, bps, next: next[r.ix], lands, doomed: lands + need > LIMIT, tight: lands + need > LIMIT - 8, out: bps === STORM ? 0n : convert(run!.purse, r.from, r.to, bps) };
  });
}

let telegram = "", stranded = false, holdUntil = 0, warned = false;
/** Say something in the box on the desk. An answer from Passepartout is held long enough to read. */
function tell(text: string, bad = false, hold = 0) {
  if (text === telegram || (!bad && !hold && performance.now() < holdUntil)) return;
  telegram = text; holdUntil = hold ? performance.now() + hold : 0;
  $("wire-box").classList.toggle("bad", bad); type($("telegram"), text);
}

let auto = false, thinking = false, thoughtAt = 0, tip: { leg: number; to: number } | null = null;
const position = () => ({ day: run!.day, at: applies(), city: here(), worth: Math.round(Number(inPounds(run!.purse, here())) / 1e7), path: run!.path });
async function askOnDesk(question: string) {
  if (!run || run.finished || thinking) return;
  const trip = run; thinking = true; $<HTMLButtonElement>("ask").querySelector("button")!.disabled = true;
  tell("One moment, I'm reading the timetable.", false, 20_000);
  try {
    const a = await guide({ mode: "ask", ...position(), question });
    if (run?.start === trip.start && !run.finished) { tip = a.pick != null && run.path.length === trip.path.length ? { leg: run.path.length, to: a.pick } : null; tell(a.reply, false, 12_000); }
  } catch (e) { tell(troubled(e), true); }
  thinking = false; $<HTMLButtonElement>("ask").querySelector("button")!.disabled = false; render();
}
/** One decision of a trip Passepartout flies himself. If he can't be reached, the house rule decides. */
async function pilot() {
  if (!run || run.finished || thinking || sending || booked || performance.now() - thoughtAt < 2500) return;
  const trip = run, where = position(); thinking = true; thoughtAt = performance.now();
  let a: Advice;
  try { a = await guide({ mode: "fly", ...where }); }
  catch { const p = decide(where.day, where.city, where.at); a = { reply: p ? `I can't reach the office, so I'm going by the timetable: ${CITIES[p.to].name}.` : "Every road out is closed. We wait.", pick: p?.to ?? null }; }
  thinking = false;
  if (!auto || run !== trip) return;
  tell(a.reply, false, 9000);
  if (a.pick != null) { tip = a.by === "ai" ? { leg: trip.path.length, to: a.pick } : null; choose(a.pick, true); }
}

function render() {
  if (!run || run.finished) return;
  const t = elapsed(), at = applies(), city = here(), go = arrived();
  const moving = !go && run.path.length > 1;
  $("purse").textContent = money(run.purse, city);
  const worth = inPounds(run.purse, city), gain = Number(worth - 200_000_000_000n) / 2_000_000_000;
  $("worth").textContent = city === HOME ? engine?.live ? `GBP80, a Stellar test asset in ${auto ? "his" : "your"} own account` : "Your whole fortune, in pounds" : `Worth ${money(worth, HOME, true)} at base rates, ${gain >= 0 ? "up" : "down"} ${Math.abs(gain).toFixed(1)}%`;
  const held = $<HTMLAnchorElement>("held"); held.hidden = !engine?.live;
  held.textContent = `See ${auto ? "his" : "your"} ${assetCode(CITIES[city])} on Stellar`;
  const left = LIMIT - t, turn = SPELL - (at % SPELL);
  $("left").textContent = `${plural(Math.max(0, left), "ledger")} left, about ${about(Math.max(0, left))}. ${moving ? `Landing in ${CITIES[city].name} in ${plural(Math.max(1, run.arrives - ledger), "ledger")}.` : `Rates change in ${plural(turn, "ledger")}.`}`;
  $("dep-title").textContent = moving ? `Next from ${CITIES[city].name}: pick now, leave on landing` : `Departures from ${CITIES[city].name}`;
  $("trail").textContent = run.path.map((c) => CITIES[c].id).join(" ");

  const list = offers(), box = $("dep");
  // The same buttons stay in place while their numbers change, so a click is never lost to an update.
  const ids = `${run.path.length}:${list.map((o) => o.r.to)}`;
  if (box.dataset.ids !== ids) {
    box.dataset.ids = ids;
    box.replaceChildren(...list.map(({ r }) => {
      const li = el("li"), b = el("button") as HTMLButtonElement;
      b.type = "button"; b.append(el("span", "city", CITIES[r.to].name), el("span"), el("small"), el("small"));
      b.onclick = () => choose(r.to);
      b.onmouseenter = b.onfocus = () => { focus = r.to; }; b.onmouseleave = b.onblur = () => { focus = null; };
      li.append(b); return li;
    }));
  }
  const put = (e: Element, cls: string, text: string) => { if (e.className !== cls) e.className = cls; if (e.textContent !== text) e.textContent = text; };
  box.querySelectorAll("button").forEach((b, i) => {
    const o = list[i], storm = o.bps === STORM, [, rate, info, note] = b.children;
    const tipped = tip?.leg === run!.path.length && tip.to === o.r.to;
    b.className = booked?.to === o.r.to ? "booked" : tipped ? "tipped" : "";
    b.disabled = auto || sending || o.doomed || (storm && !moving);
    put(rate, `rate ${storm || o.bps < 0 ? "poor" : "good"}`, storm ? "Closed" : percent(o.bps));
    put(info, "", `${tipped ? "AI pick · " : ""}${plural(o.r.ledgers, "ledger")} (${o.r.ledgers * 5} sec)${storm ? "" : ` · you'd have ${money(inPounds(o.out, o.r.to), HOME, true)}`}`);
    if (o.doomed) put(note, "warn", "No way home in time");
    else put(note, o.tight ? "warn" : "", o.r.to === HOME ? "Ends your trip" : `${o.tight ? "Tight, " : ""}next: ${o.next === STORM ? "closed" : percent(o.next)}`);
  });

  if (!sending) {
    // One nudge, while there is still a comfortable way back.
    const spare = LIMIT - at - LEDGERS_HOME[city];
    if (!warned && !auto && run.path.length > 1 && spare <= 16 && spare >= 4) { warned = true; tell(`Time to think about home. The quickest way back from ${CITIES[city].name} takes ${plural(LEDGERS_HOME[city], "ledger")}, and you have ${Math.max(0, left)} left.`, false, 9000); }
    if (t + (go ? 1 : 0) + LEDGERS_HOME[city] > LIMIT || (list.length > 0 && list.every((o) => o.doomed))) { stranded = true; tell(auto ? `I've run out of ledgers. No road from ${CITIES[city].name} reaches London by 80. Press Stop watching and show me how it's done.` : `Stranded. Even the quickest way home from ${CITIES[city].name} lands after ledger 80. Start again and head for home sooner.`, true); }
    else if (landed !== run.path.length && go) {
      landed = run.path.length;
      if (run.path.length === 1) tell(auto ? "One moment, I'm reading the board." : "Pick a city. Your money swaps into its currency and you fly there. The clock is running.");
      else if (!booked) { const best = list.filter((o) => o.bps !== STORM && !o.doomed).sort((a, b) => b.bps - a.bps)[0]; tell(`Landed in ${CITIES[city].name}. ${best ? `The best rate out right now is ${CITIES[best.r.to].name} at ${percent(best.bps)}.` : "Every route out is closed. Wait for the weather to change."}`); }
    }
  }
}

function choose(to: number, byPilot = false) {
  if (!run || sending || (auto && !byPilot)) return;
  if (!byPilot) holdUntil = 0;
  const o = offers().find((x) => x.r.to === to); if (!o || o.doomed) return;
  if (arrived()) { if (o.bps !== STORM) void hop(to, o.out); return; }
  if (booked?.to === to) { booked = null; tell("Booking cancelled. Pick another route."); }
  else { booked = { to, quote: o.out }; tell(o.bps === STORM ? `Booked for ${CITIES[to].name}. It's stormy there now, so you'll leave if it clears.` : spellAt(applies()) !== spellAt(applies() + 1) ? `Booked for ${CITIES[to].name}, but it will be close: rates change just as you land.` : `Booked for ${CITIES[to].name}. You'll leave the moment you land, unless the rate gets worse.`); }
  render();
}

async function hop(to: number, minOut: bigint) {
  if (!engine || !run) return;
  const before = inPounds(run.purse, here()), from = here();
  sending = true; booked = null; render();
  tell(engine.live ? `Sending your money to ${CITIES[to].name}. It settles in the next ledger.` : `Leaving for ${CITIES[to].name}.`);
  try {
    const r = await engine.hop(to, minOut);
    receipts.push(r); legFrom = Math.max(ledger + 1, r.run.arrives - ROUTES.find((x) => x.from === from && x.to === to)!.ledgers); run = r.run;
    const up = inPounds(run.purse, to) >= before, p = $("purse"); p.classList.remove("up", "down"); void p.offsetWidth; p.classList.add(up ? "up" : "down");
    sending = false;
    if (run.finished) { void finish(); return; }
    tell(`Off to ${CITIES[to].name} with ${money(run.purse, to)}. Pick your next city now and you'll leave the moment you land.`);
  } catch (e) {
    sending = false; landed = run.path.length; thoughtAt = performance.now() + 1500; // leave the reason up for a moment
    await tickLedger();
    const now = offers().find((o) => o.r.to === to);
    if (auto) tell(now?.bps === STORM ? `A storm closed the road to ${CITIES[to].name} before my swap settled. Nothing was lost. I'll choose again.` : "That swap didn't settle, so my money hasn't moved. I'll choose again.", true);
    else tell(e instanceof GameError && e.kind === "slippage" && now?.bps === STORM ? STORMY : e instanceof GameError ? e.message : "That didn't go through. Try again.", true);
  }
  render();
}

/** Catch up with the newest ledger before describing what went wrong. */
async function tickLedger() { try { const n = await engine!.ledger(); if (n > ledger) { ledger = n; ledgerAt = performance.now(); } } catch { /* the clock will catch up */ } }

async function begin(live: boolean, name: string, watch = false) {
  const note = $("note"), buttons = document.querySelectorAll<HTMLButtonElement>(".go, #rehearse, #watch-hero");
  const say = (t: string, bad = false) => { note.textContent = t; note.classList.toggle("bad", bad); };
  buttons.forEach((b) => { b.disabled = true; });
  try {
    if (live) { const c = await chain; if (!c.CONTRACT) throw new GameError("network", "The testnet contract isn't up yet. You can rehearse meanwhile."); if (!(engine instanceof c.ChainEngine) || engine.guide !== watch) engine = new c.ChainEngine(watch); }
    else engine = new RehearsalEngine();
    const r = await engine!.start(name, (s) => say(`${s}…`));
    if (!watch) try { localStorage.setItem("eighty-ledgers.name", name); } catch { /* fine */ }
    auto = watch; receipts = [r]; enter(r.run); ledger = Math.max(ledger * Number(live), r.run.start); ledgerAt = performance.now();
    say("No wallet, no sign-up. You play with free test money.");
  } catch (e) {
    say(e instanceof GameError ? e.message : "Couldn't reach Stellar testnet. Try again, or rehearse meanwhile.", true); note.scrollIntoView({ block: "center" });
  } finally { buttons.forEach((b) => { b.disabled = false; }); }
}

function enter(r: Run) {
  run = r; landed = -1; delete $("dep").dataset.ids; telegram = ""; stranded = false; holdUntil = 0; warned = false; tip = null; thoughtAt = 0; booked = null; focus = null; legFrom = r.start;
  $("flyer").hidden = !auto; $("play").classList.toggle("watching", auto); $("quit").textContent = auto ? "Stop watching" : "Give up and start again";
  $("mode").textContent = engine!.live ? "Live on Stellar testnet" : "Rehearsal, not recorded";
  void chain.then((c) => { if (engine?.address) $<HTMLAnchorElement>("held").href = `${c.EXPLORER}/account/${engine.address}`; });
  if (location.hash !== "#/play") location.hash = "#/play"; else show();
  requestAnimationFrame(() => globe.snap(scene()));
}

async function finish() {
  const r = run!, ledgers = r.arrives - r.start, live = engine!.live;
  $("dep").replaceChildren(); delete $("dep").dataset.ids; $("dep-title").textContent = "Homeward bound"; $("purse").textContent = money(r.purse, HOME); $("worth").textContent = "All back in pounds"; $("left").textContent = `London on ledger ${ledgers}.`; $("trail").textContent = r.path.map((c) => CITIES[c].id).join(" ");
  holdUntil = 0; tell(auto ? "London, and in good time. The contract has my result." : live ? "London sighted. The contract has recorded your time and your fortune." : "London sighted. Just in time for tea.");
  homeward = performance.now();
  await new Promise((d) => setTimeout(d, still.matches ? 300 : 3200));
  if (run !== r) return;
  await document.fonts.ready;
  postcard($("postcard"), r, live);
  const won = Number(r.purse) / 1e7, best = perfectTrip(r.day).purse, fees = receipts.reduce((s, x) => s + x.fee, 0n), swaps = r.path.length - 1;
  const watched = auto;
  $("res-title").textContent = watched ? `Passepartout is home with ${money(r.purse, HOME, true)}` : won >= 20_000 ? `Home with ${money(r.purse, HOME, true)}` : `Home, but lighter: ${money(r.purse, HOME, true)}`;
  const line = $("res-line"); line.textContent = live ? "Checking the board…" : "This was a rehearsal, so it isn't on the board. Ready to do it for real?";
  const facts: [string, string][] = [["Ledgers used", `${ledgers} of 80`], ["Currency swaps", String(swaps)], ["Today's perfect trip", `£${Math.round(best).toLocaleString("en-GB")}`]];
  if (live && receipts.length === swaps + 1) facts.push(["Network fees, all in", `${(Number(fees) / 1e7).toFixed(4)} XLM`]);
  $("res-facts").replaceChildren(...facts.map(([k, v]) => { const d = el("div"); d.append(el("dt", "", k), el("dd", "", v)); return d; }));
  $("res-again").textContent = watched ? "Beat him" : live ? "Go again" : "Play it for real"; $("res-share").hidden = watched;
  const hashes = receipts.filter((x) => x.hash), det = $("res-tx").parentElement as HTMLDetailsElement; det.hidden = !hashes.length; det.open = false;
  $("res-tx-title").textContent = `See all ${hashes.length} transactions on Stellar`;
  const { EXPLORER } = await chain;
  $("res-tx").replaceChildren(...receipts.map((x, i) => { const li = el("li"), a = el("a", "", i ? `${CITIES[x.run.path[i - 1] ?? 0].name} to ${CITIES[x.run.path[i] ?? 0].name}` : "Left London") as HTMLAnchorElement; a.href = `${EXPLORER}/tx/${x.hash}`; a.target = "_blank"; a.rel = "noopener"; li.append(a); return li; }));
  $<HTMLAnchorElement>("res-share").href = `https://x.com/intent/post?text=${encodeURIComponent(`I went around the world in ${ledgers} @StellarOrg ledgers and came home with ${money(r.purse, HOME, true)}. Beat that before midnight UTC.`)}&url=${encodeURIComponent(location.origin + location.pathname)}`;
  $<HTMLDialogElement>("result").showModal();
  if (live) {
    try {
      const c = await chain, rows = await c.board(r.day), i = rows.findIndex((e) => e.player === engine!.address);
      const mine = rows[i];
      line.textContent = i < 0 ? "Not quite enough for today's board. The top 25 stay on it." : mine.purse === r.purse ? `That puts ${watched ? "him" : "you"} number ${i + 1} on today's board${rows.length > 1 ? ` of ${rows.length}` : ""}.` : `${watched ? "His" : "Your"} best today is still ${money(mine.purse, HOME, true)}, number ${i + 1} on the board.`;
    } catch { line.textContent = "Recorded on Stellar. The board couldn't be loaded just now."; }
  }
}

// ------------------------------------------------------------------ drawing
let homeward = 0;
function scene(): Scene {
  if (!run) return { path: [HOME], progress: 1, elapsed: null };
  const between = engine?.live ? Math.min(0.95, (performance.now() - ledgerAt) / 5200) : Math.min(0.99, (performance.now() - ledgerAt) / 5000);
  const now = ledger + between, span = Math.max(1, run.arrives - legFrom);
  const progress = run.finished ? Math.min(1, (performance.now() - homeward) / 3000) : arrived() && !sending && ledger >= run.arrives - 1 ? 1 : Math.max(0, Math.min(1, (now - legFrom) / span));
  const used = run.finished ? (run.arrives - run.start) * progress + Math.min(elapsed(), run.arrives - run.start) * (1 - progress) : elapsed() + between;
  return { path: run.path, progress, elapsed: used, arrives: run.arrives - run.start, offers: run.finished || sending ? [] : offers().map((o) => ({ ix: o.r.ix, bps: o.bps })), focus: focus ?? booked?.to ?? null, flat };
}

let last = performance.now();
const seen = new Set<Element>();
const io = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)))); io.observe(heroGlobe.canvas); io.observe(atlas.canvas); io.observe($("live-bars"));
function frame(t: number) {
  const dt = Math.min(100, t - last); last = t;
  const rim = dark.matches ? "#1b3a5c" : INK; heroGlobe.rimColor = globe.rimColor = rim;
  if (!dragging) globe.drag = [globe.drag[0] * 0.94, globe.drag[1] * 0.94];
  if (!$("play").hidden) globe.draw(scene(), dt);
  else {
    if (seen.has(heroGlobe.canvas)) {
      const legs = tour.length - 1, cycle = still.matches ? 0.35 : (t / 2600 / legs) % 1.06, pos = Math.min(legs - 0.001, cycle * legs), i = Math.floor(pos);
      heroGlobe.draw({ path: tour.slice(0, i + 2), progress: pos - i, elapsed: Math.min(LIMIT, cycle * LIMIT), labels: true }, dt);
    }
    if (seen.has(atlas.canvas)) atlas.draw(journeyScene(dt), dt);
  }
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ live ledgers
/** The newest ledgers on testnet, with how many transactions each one carried. */
async function ledgersLive() {
  if (!document.hidden && seen.has($("live-bars")) && !$("home").hidden) try {
    const r = await fetch("https://horizon-testnet.stellar.org/ledgers?order=desc&limit=24");
    if (!r.ok) throw new Error(String(r.status));
    const rows = ((await r.json())._embedded.records as { sequence: number; successful_transaction_count: number; failed_transaction_count: number; closed_at: string }[]).map((x) => ({ n: x.sequence, tx: x.successful_transaction_count + x.failed_transaction_count, at: Date.parse(x.closed_at) })).reverse();
    const top = Math.max(1, ...rows.map((x) => x.tx)), last = rows.at(-1)!, gap = Math.round((last.at - rows.at(-2)!.at) / 1000);
    $("live-count").textContent = String(last.tx);
    $("live-line").textContent = `in ledger ${last.n.toLocaleString("en-GB")}, ${gap} seconds after the one before.`;
    $("live-bars").replaceChildren(...rows.map((x) => { const b = el("i"); b.style.height = `${Math.max(6, (x.tx / top) * 100)}%`; b.title = `Ledger ${x.n}: ${x.tx} transactions`; return b; }));
  } catch { if (!$("live-bars").children.length) $("live-line").textContent = "Stellar testnet didn't answer. Trying again."; }
  setTimeout(ledgersLive, 5000);
}

// ------------------------------------------------------------------ the clock
/** Eighty marks across the footer. One lights with each ledger, then the count starts again. */
function footTape(n: number) {
  const box = $("foot-tape"), lit = n % LIMIT;
  if (!box.children.length) box.append(...Array.from({ length: LIMIT }, () => el("i")));
  [...box.children].forEach((m, i) => m.classList.toggle("on", i <= lit));
  $("foot-clock").textContent = `Ledger ${n.toLocaleString("en-GB")} just closed`;
}
async function tick() {
  try {
    const src = run && !$("play").hidden && engine ? engine.ledger() : (await chain).latestLedger();
    const n = await src;
    if (n > ledger || (run && n < run.start - 1)) {
      ledger = n; ledgerAt = performance.now();
      const c = document.querySelector(".clock")!; c.classList.remove("tick"); void (c as HTMLElement).offsetWidth; c.classList.add("tick");
    }
    footTape(n);
    $("clock").textContent = engine && !engine.live && !$("play").hidden ? "Rehearsal clock" : `Ledger ${n.toLocaleString("en-GB")}`;
  } catch { $("clock").textContent = "Testnet offline"; }
  if (run && !run.finished && !$("play").hidden) {
    if (booked && arrived() && !sending) {
      const o = offers().find((x) => x.r.to === booked!.to)!, was = booked.quote;
      if (o.bps === STORM) { booked = null; landed = run.path.length; tell(`${CITIES[o.r.to].name} is closed by a storm, so your booking was dropped. Pick again.`, true); }
      else if (o.out < was) { booked = null; landed = run.path.length; tell(`The rate to ${CITIES[o.r.to].name} got worse while you travelled, so your booking was dropped. It's now ${percent(o.bps)}.`, true); }
      else void hop(o.r.to, o.out);
    }
    render();
    if (auto && !stranded) void pilot();
  }
  setTimeout(tick, $("play").hidden ? 4000 : engine?.live ? 1100 : 250);
}

// ------------------------------------------------------------------ moving between views
function show() {
  const playing = location.hash === "#/play" && run != null;
  if (location.hash === "#/play" && !run) { history.replaceState(null, "", "#/"); }
  $("play").hidden = !playing; $("home").hidden = playing; document.body.classList.toggle("playing", playing);
  if (playing) { scrollTo(0, 0); render(); return; }
  const dlg = $<HTMLDialogElement>("result"); if (dlg.open) dlg.close();
  drawTape(); void loadBoard(); void loadPassport();
  const part = location.hash.slice(2); if (part) document.getElementById(part)?.scrollIntoView(); else scrollTo(0, 0);
}

const nameBox = $<HTMLInputElement>("name");
try { nameBox.value = localStorage.getItem("eighty-ledgers.name") ?? ""; } catch { /* fine */ }
const nameOr = () => nameBox.value.trim() || "Traveller";
function tryLeave(live: boolean) {
  const name = nameOr();
  if (isPilot(name)) { $("note").textContent = "That name belongs to the AI. Pick another."; $("note").classList.add("bad"); nameBox.focus(); return; }
  if (!validName(name)) { $("note").textContent = "Use 2 to 16 letters, numbers, spaces, - or _."; $("note").classList.add("bad"); nameBox.focus(); return; }
  if (learned()) { void begin(live, name); return; }
  // Open the test account while they read, so the trip starts as soon as they're ready.
  if (live) void warmUp();
  lesson("Start the clock", () => void begin(live, name));
}
async function warmUp() { try { const c = await chain; if (c.CONTRACT && !engine) { const e = new c.ChainEngine(); engine = e; await e.prepare(); } } catch { /* leaving will try again, and explain */ } }
$("leave").onsubmit = (e) => { e.preventDefault(); tryLeave(true); };
// Fund the test account while they type, so leaving is quick.
nameBox.addEventListener("focus", () => void warmUp(), { once: true });
$("learn").onclick = () => lesson("Leave London", () => tryLeave(true));
$("learn-desk").onclick = () => lesson("Back to the trip", () => { /* still under way */ });
$("rehearse").onclick = () => tryLeave(false);
$("again").onclick = $("j-go").onclick = () => tryLeave(true);
$("watch").onclick = $("watch-hero").onclick = () => void begin(true, PILOT, true);
$("ask").onsubmit = (e) => { e.preventDefault(); const box = $("ask").querySelector("input")!; void askOnDesk(box.value.trim()); box.value = ""; box.blur(); };
$("ask").querySelector("input")!.oninput = (e) => { $("ask").querySelector("button")!.textContent = (e.target as HTMLInputElement).value.trim() ? "Ask" : "Where next?"; };
let asking = false;
async function askAtHome(question: string) {
  if (!question || asking) return;
  asking = true; type($("home-said"), "One moment, I'm reading the timetable.");
  try { type($("home-said"), (await guide({ mode: "ask", day: today(), at: 1, city: HOME, worth: 20_000, path: [HOME], question })).reply); } catch (e) { type($("home-said"), troubled(e)); }
  asking = false;
}
$("home-chips").querySelectorAll("button").forEach((b) => { b.onclick = () => void askAtHome(b.textContent!); });
$("home-ask").onsubmit = (e) => { e.preventDefault(); const box = $("home-ask").querySelector("input")!; void askAtHome(box.value.trim()); box.value = ""; };
// A link to the part already in the address bar should still go there.
document.addEventListener("click", (e) => { const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#/"]'); if (a && a.getAttribute("href") === (location.hash || "#/")) { e.preventDefault(); show(); } });
$("quit").onclick = () => { const live = engine!.live; run = null; auto = false; location.hash = "#/"; if (live) engine = null; $("note").textContent = "Back in London. Ready when you are."; };
$("flat").onclick = () => { flat = !flat; $("flat").textContent = flat ? "Globe" : "Flat map"; };
$("res-again").onclick = () => { $<HTMLDialogElement>("result").close(); tryLeave(true); };
$("res-board").onclick = () => { $<HTMLDialogElement>("result").close(); run = null; auto = false; location.hash = "#/board"; };
$("res-save").onclick = () => $<HTMLCanvasElement>("postcard").toBlob((b) => { if (!b) return; const a = el("a") as HTMLAnchorElement; a.href = URL.createObjectURL(b); a.download = "eighty-ledgers.png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
$("usd").oninput = quotes;

let dragging: { x: number; y: number; from: [number, number]; moved: boolean } | null = null;
globe.canvas.onpointerdown = (e) => { dragging = { x: e.clientX, y: e.clientY, from: globe.drag, moved: false }; globe.canvas.setPointerCapture(e.pointerId); };
globe.canvas.onpointermove = (e) => {
  if (dragging) { const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y; if (Math.hypot(dx, dy) > 5) dragging.moved = true; if (dragging.moved && !flat) globe.drag = [dragging.from[0] - dx * 0.35, Math.max(-50, Math.min(50, dragging.from[1] + dy * 0.35))]; return; }
  const r = globe.canvas.getBoundingClientRect(), c = globe.cityAt(e.clientX - r.left, e.clientY - r.top);
  focus = c != null && run && !run.finished && offers().some((o) => o.r.to === c) ? c : null; globe.canvas.style.cursor = focus != null ? "pointer" : "";
};
globe.canvas.onpointerup = (e) => { const d = dragging; dragging = null; if (d && !d.moved) { const r = globe.canvas.getBoundingClientRect(), c = globe.cityAt(e.clientX - r.left, e.clientY - r.top); if (c != null) choose(c); } };
globe.canvas.onpointercancel = () => { dragging = null; };

addEventListener("hashchange", show); addEventListener("resize", drawTape);
document.fonts.ready.then(drawTape);
footTape(-1); $("foot-clock").textContent = "Stellar testnet"; show(); quotes(); setTimeout(ledgersLive, 800); requestAnimationFrame(frame); void tick();
const lines = wires(); let line = 0; type($("wire"), lines[0]); setInterval(() => { if (!$("home").hidden) type($("wire"), lines[++line % lines.length]); }, 6500);

// Pick up a trip that was under way when the page was closed.
void chain.then(async (c) => {
  $<HTMLAnchorElement>("contract-link").href = `${c.EXPLORER}/contract/${c.CONTRACT}`; $<HTMLAnchorElement>("issuer-link").href = `${c.EXPLORER}/account/${c.ISSUER}`;
  if (!c.CONTRACT || !c.savedPlayer()) return;
  const e = new c.ChainEngine(), [r, now] = await Promise.all([e.resume(), e.ledger()]);
  if (!r || r.finished || run || now - r.start + LEDGERS_HOME[r.path.at(-1)!] > LIMIT) return;
  engine = e; ledger = now; ledgerAt = performance.now(); receipts = []; enter(r);
}).catch(() => {});
