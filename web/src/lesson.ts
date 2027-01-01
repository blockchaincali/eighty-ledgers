// How to play, in four short steps with something to try. It opens before a first trip, while the
// test account is being set up, so nobody spends ledgers reading. The numbers here are practice.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const pounds = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const SEEN = "eighty-ledgers.learned";
export const learned = () => { try { return localStorage.getItem(SEEN) === "1"; } catch { return false; } };

interface Step { title: string; text: string; draw: (stage: HTMLElement, say: (t: string) => void) => void }
let timer = 0;

function routes(stage: HTMLElement, rows: { city: string; rate: number; info: string; then?: string; said: string }[], say: (t: string) => void, purse?: HTMLElement) {
  const list = el("div", "ls-rows");
  for (const r of rows) {
    const b = el("button") as HTMLButtonElement; b.type = "button";
    b.append(el("span", "city", r.city), el("span", `rate ${r.rate < 0 ? "poor" : "good"}`, `${r.rate < 0 ? "−" : "+"}${Math.abs(r.rate).toFixed(1)}%`), el("small", "", r.info), el("small", "", r.then ?? ""));
    b.onclick = () => { list.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); if (purse) purse.textContent = pounds(20_000 * (1 + r.rate / 100)); say(r.said); };
    list.append(b);
  }
  stage.append(list);
}

const STEPS: Step[] = [
  {
    title: "Ledgers are your clock",
    text: "Stellar gathers everyone's transactions into a batch about every five seconds. Each batch is a ledger. You have 80, around seven minutes, to go round the world and come back with as much money as you can.",
    draw(stage, say) {
      const tape = el("div", "ls-tape"); tape.append(...Array.from({ length: 80 }, () => el("i"))); stage.append(tape);
      let n = 0;
      const tick = () => { tape.children[n]?.classList.add("on"); n++; say(`${n} ${n === 1 ? "ledger" : "ledgers"} gone, ${80 - n} left`); if (n >= 12) clearInterval(timer); };
      tick(); timer = window.setInterval(tick, 450);
    },
  },
  {
    title: "Each stop swaps your money",
    text: "All your money changes into that city's currency, and you fly there. Plus means you gain on the swap. Minus means you lose. Try one.",
    draw(stage, say) {
      const purse = el("p", "ls-purse", "£20,000"); stage.append(purse);
      routes(stage, [
        { city: "Istanbul", rate: 7.7, info: "5 ledgers to fly, about 25 seconds", said: "You gained £1,540. Good swaps build on each other, so aim for several." },
        { city: "Paris", rate: -3.3, info: "2 ledgers to fly, about 10 seconds", said: "You lost £660. Sometimes that's worth it to reach a better road." },
      ], say, purse);
    },
  },
  {
    title: "Go now, or wait?",
    text: "Rates change every eight ledgers. \"Next\" shows what the rate will become. Waiting uses up ledgers, but never money. Which would you take now?",
    draw(stage, say) {
      routes(stage, [
        { city: "Cairo", rate: 3.9, info: "2 ledgers to fly", then: "next: closed", said: "Good call. A storm is about to close this road, so take it while it's open." },
        { city: "Dubai", rate: -3.8, info: "4 ledgers to fly", then: "next: +2.7%", said: "Worth waiting for. In a few ledgers this loss turns into a gain." },
      ], say);
    },
  },
  {
    title: "Be home by ledger 80",
    text: "Every road leads east, so keep going until you reach London again. Land late and the trip doesn't count.",
    draw(stage, say) {
      const list = el("ul", "ls-tips");
      for (const t of ["Choose your next city while you're flying. You'll leave the moment you land.", "Turn for home at around ledger 50.", "A route that can't get you home in time is switched off for you."]) list.append(el("li", "", t));
      stage.append(list); say("The clock starts when you press the button.");
    },
  },
];

/** Show the lesson. `done` runs when the player finishes or skips it, not when they close it. */
export function lesson(last: string, done: () => void) {
  const box = $<HTMLDialogElement>("lesson"), next = $("ls-next"), skip = $("ls-skip");
  let i = 0;
  const finish = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* they'll see it again */ } box.close(); done(); };
  const show = () => {
    clearInterval(timer);
    const s = STEPS[i], stage = $("ls-stage");
    $("ls-count").textContent = `How to play, ${i + 1} of ${STEPS.length}`; $("ls-title").textContent = s.title; $("ls-text").textContent = s.text; $("ls-said").textContent = "";
    stage.replaceChildren(); s.draw(stage, (t) => { $("ls-said").textContent = t; });
    next.textContent = i === STEPS.length - 1 ? last : "Next"; skip.textContent = i ? "Back" : "Skip";
  };
  next.onclick = () => { if (++i >= STEPS.length) finish(); else show(); };
  skip.onclick = () => { if (i) { i--; show(); } else finish(); };
  box.onclose = () => clearInterval(timer);
  show(); box.showModal(); next.focus();
}
