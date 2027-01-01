import { describe, expect, test } from "vitest";
import vectors from "../../shared/weather-vectors.json";
import { CITIES, HOME, LEDGERS_HOME, LIMIT, ONE, RATES, ROUTES, STAKE, STORM, convert, inPounds, money, percent, perfectTrip, validName, weather } from "../src/rules";

describe("weather", () => {
  test.each(Object.entries(vectors))("matches the contract for %s", (key, want) => {
    const [day, spell] = key.split(":").map(Number);
    expect(weather(day, spell)).toEqual(want);
  });
  test("the first spell never has a storm, later ones do", () => {
    let storms = 0;
    for (let day = 20_819; day < 20_919; day++) {
      expect(weather(day, 0)).not.toContain(STORM);
      storms += weather(day, 3).filter((w) => w === STORM).length;
    }
    expect(storms / (100 * ROUTES.length)).toBeGreaterThan(0.08);
    expect(storms / (100 * ROUTES.length)).toBeLessThan(0.14);
  });
});

describe("the world", () => {
  test("routes only run east", () => {
    for (const r of ROUTES) expect(r.to > r.from || r.to === HOME).toBe(true);
  });
  test("the quickest circuit is 41 ledgers", () => expect(LEDGERS_HOME[HOME]).toBe(41));
  test("every day for a year has a winnable trip", () => {
    for (let day = 20_819; day < 20_819 + 365; day++) {
      const t = perfectTrip(day);
      expect(t.path.at(-1)).toBe(HOME);
      expect(t.purse).toBeGreaterThan(20_000);
    }
  });
});

describe("money", () => {
  test("a fair swap there and back loses at most a rounding", () => {
    for (let c = 1; c < CITIES.length; c++) {
      const back = inPounds(convert(STAKE, HOME, c, 0), c);
      expect(STAKE - back).toBeLessThanOrEqual(RATES[HOME] / RATES[c] + 2n);
    }
  });
  test("formats", () => {
    expect(money(STAKE, HOME)).toBe("£20,000.00");
    expect(money(1_234_567n * ONE, 11)).toBe("¥1,234,567");
    expect(money(5n * ONE, 6)).toBe("AED 5.00");
    expect(percent(250)).toBe("+2.5%");
    expect(percent(-80)).toBe("−0.8%");
  });
});

test("names follow the contract's rules", () => {
  for (const ok of ["Aouda", "ab", "Aouda_80 x-y", "a".repeat(16)]) expect(validName(ok)).toBe(true);
  for (const bad of ["", "x", "a".repeat(17), " pad", "pad ", "<b>", "café"]) expect(validName(bad)).toBe(false);
});
test("the limit is 80", () => expect(LIMIT).toBe(80));
