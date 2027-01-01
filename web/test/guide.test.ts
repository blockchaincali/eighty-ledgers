import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CITIES, HOME, decide, options } from "../src/rules";
import { POST, read, valid, type Ask } from "../../api/guide";

const day = Math.floor(Date.now() / 86_400_000);
const at: Ask = { mode: "fly", day, at: 1, city: HOME, worth: 20_000, path: [HOME] };
const send = (a: unknown) => POST(new Request("http://x/api/guide", { method: "POST", headers: { "x-forwarded-for": String(Math.random()) }, body: JSON.stringify(a) }));
const model = (content: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ choices: [{ message: { content } }] }, { status })));

beforeEach(() => vi.stubEnv("ORBIO_API_KEY", "test"));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Passepartout", () => {
  test("flies the open route the model picks", async () => {
    const to = options(day, HOME, 1)[0].to;
    model(`{"reply":"Off we go.","pick":"${CITIES[to].id}"}`);
    expect(await (await send(at)).json()).toEqual({ reply: "Off we go.", pick: to, by: "ai" });
  });
  test("a made-up route, a broken answer or a dead gateway falls back to the house rule", async () => {
    const want = decide(day, HOME, 1)!.to;
    for (const [text, status] of [['{"reply":"Tokyo!","pick":"TYO"}', 200], ["no idea", 200], ["", 500]] as const) {
      model(text, status);
      expect(await (await send(at)).json()).toMatchObject({ pick: want, by: "rules" });
    }
  });
  test("advice never recommends a route that isn't open", async () => {
    model('{"reply":"Try Tokyo.","pick":"TYO"}');
    expect((await (await send({ ...at, mode: "ask", question: "Where?" })).json()).pick).toBeNull();
  });
  test("refuses anything that isn't a position in today's game", async () => {
    model("{}");
    for (const bad of [null, {}, { ...at, city: 99 }, { ...at, day: day - 9 }, { ...at, path: ["x"] }, { ...at, question: "x".repeat(201) }]) expect((await send(bad)).status).toBe(400);
    expect(valid(at)).toBe(true);
  });
  test("is off without a key", async () => { vi.stubEnv("ORBIO_API_KEY", ""); expect((await send(at)).status).toBe(503); });
  test("reads JSON wrapped in prose", () => expect(read('Sure: {"reply":"Hi","pick":null}')).toEqual({ reply: "Hi", pick: null }));
  test("reads a list of parts, and JSON with line breaks inside", () => expect(read([{ type: "text", text: '{"reply":"Go\neast","pick":"ist"}' }])).toEqual({ reply: "Go east", pick: "IST" }));
  test("an answer cut off halfway is not shown", () => expect(read('{"reply":"Go ea')).toBeNull());
});
