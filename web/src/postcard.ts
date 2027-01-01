// The postcard a player takes home: their own route on the flat map, drawn at 1200 by 630.
import type { Run } from "./engine";
import { Globe, INK, PAPER, RED, SUN } from "./globe";
import { CITIES, HOME, money } from "./rules";

export function postcard(target: HTMLCanvasElement, run: Run, live: boolean) {
  const W = 1200, H = 630, ctx = target.getContext("2d")!;
  target.width = W; target.height = H;
  const map = document.createElement("canvas");
  map.style.cssText = "position:fixed;left:-9999px;width:800px;height:412px";
  document.body.append(map);
  new Globe(map).draw({ path: run.path, progress: 1, elapsed: null, flat: true });
  ctx.fillStyle = SUN; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = INK; ctx.fillRect(0, 478, W, 152);
  ctx.drawImage(map, 384, 34, 800, 412);
  map.remove();

  const ledgers = run.arrives - run.start;
  ctx.textBaseline = "alphabetic"; ctx.fillStyle = INK;
  ctx.font = '400 50px "Alfa Slab One"'; ["Around", "the world", "in"].forEach((l, i) => ctx.fillText(l, 44, 92 + i * 54));
  ctx.fillStyle = RED; ctx.font = '400 168px "Alfa Slab One"'; ctx.fillText(String(ledgers), 36, 352);
  ctx.fillStyle = INK; ctx.font = '400 50px "Alfa Slab One"'; ctx.fillText("ledgers", 44, 414);

  ctx.fillStyle = SUN; ctx.font = '400 64px "Alfa Slab One"';
  ctx.fillText(money(run.purse, HOME, true), 44, 562);
  const after = 44 + ctx.measureText(money(run.purse, HOME, true)).width + 28;
  ctx.fillStyle = PAPER; ctx.font = '700 25px "Archivo Variable"';
  ctx.fillText(`${run.name} left London with £20,000`, after, 534);
  ctx.font = '500 21px "Spline Sans Mono"';
  ctx.fillText(run.path.map((c) => CITIES[c].id).join(" "), after, 568, W - after - 40);
  ctx.font = '500 20px "Archivo Variable"'; ctx.fillStyle = "#a9b6c4";
  ctx.fillText(live ? "Settled on Stellar testnet · blockchaincali.github.io/eighty-ledgers" : "A rehearsal · blockchaincali.github.io/eighty-ledgers", 44, 604);
}
