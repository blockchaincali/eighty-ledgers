// The globe is the clock: 80 ticks around the rim, one per ledger, filling as the trip goes on.
// The same component draws the flat atlas and the postcard.
import { geoDistance, geoGraticule10, geoInterpolate, geoNaturalEarth1, geoOrthographic, geoPath, type GeoPermissibleObjects, type GeoProjection } from "d3-geo";
import { feature } from "topojson-client";
import landTopo from "world-atlas/land-110m.json";
import { CITIES, LIMIT, ROUTES, SPELL, STORM, percent } from "./rules";

const topo = landTopo as any;
const land = feature(topo, topo.objects.land) as unknown as GeoPermissibleObjects;
const graticule = geoGraticule10();
const at = (c: number): [number, number] => [CITIES[c].lon, CITIES[c].lat];

export const INK = "#0d2138", SEA = "#17707a", LAND = "#f5e3b5", RED = "#e23d28", SUN = "#f8c537", PAPER = "#fff8e4";

export interface Scene {
  path: number[];
  /** 0 to 1 along the last leg of `path`; 1 once arrived. */
  progress: number;
  /** Ledgers used so far, or null to leave the rim empty. */
  elapsed: number | null;
  /** The ledger of the trip at which the traveller lands, drawn as a marker on the rim. */
  arrives?: number;
  /** Routes on offer, with their premium. */
  offers?: { ix: number; bps: number }[];
  focus?: number | null;
  flat?: boolean;
  /** For the flat map: how far in to look, and how closely to follow the traveller (1) or the whole map (0). */
  camera?: { zoom: number; follow: number; pad: [number, number] };
  labels?: boolean;
  /** Extra turn in degrees, for idling. */
  spin?: number;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class Globe {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 0; private h = 0;
  rimColor = INK;
  private look: [number, number] = [0, 20];
  private hit: { city: number; x: number; y: number }[] = [];
  /** Turned by hand, in degrees; eases back to zero. */
  drag: [number, number] = [0, 0];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
  }

  private fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    }
    this.w = w; this.h = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  traveller(s: Scene): [number, number] {
    const n = s.path.length;
    if (n < 2 || s.progress >= 1) return at(s.path[n - 1]);
    return geoInterpolate(at(s.path[n - 2]), at(s.path[n - 1]))(ease(Math.max(0, s.progress)));
  }

  cityAt(x: number, y: number): number | null {
    let best: number | null = null, d = 26;
    for (const h of this.hit) { const e = Math.hypot(h.x - x, h.y - y); if (e < d) { d = e; best = h.city; } }
    return best;
  }

  /** Jump straight to the traveller instead of easing there. */
  snap(s: Scene) { this.look = this.traveller(s); }

  draw(s: Scene, dt = 16) {
    this.fit();
    const { ctx, w, h } = this;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const t = this.traveller(s);
    // Look a little east of the traveller, where the choices are.
    const wantLon = t[0] + (s.flat ? 0 : 20), wantLat = Math.max(-28, Math.min(38, t[1] * 0.7));
    const k = 1 - Math.exp(-dt / 420);
    const dLon = ((wantLon - this.look[0] + 540) % 360) - 180;
    this.look = [this.look[0] + dLon * k, this.look[1] + (wantLat - this.look[1]) * k];
    if (s.flat) this.flat(s, t); else this.round(s, t);
  }

  private round(s: Scene, t: [number, number]) {
    const { ctx, w, h } = this;
    const R = Math.min(w, h) / 2 - 4, r = R * 0.865, cx = w / 2, cy = h / 2;
    const p = geoOrthographic().translate([cx, cy]).scale(r).clipAngle(90).precision(0.4)
      .rotate([-(this.look[0] + (s.spin ?? 0) + this.drag[0]), -(this.look[1] + this.drag[1])]);
    this.rim(s, cx, cy, R, r);
    const path = geoPath(p, ctx);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = SEA; ctx.fill();
    ctx.beginPath(); path(graticule); ctx.strokeStyle = "rgba(255,248,228,.13)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); path(land); ctx.fillStyle = LAND; ctx.fill();
    // A flat poster shadow on the night side.
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
    ctx.beginPath(); ctx.rect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.moveTo(cx + r * 1.18, cy - r * 0.13); ctx.arc(cx + r * 0.16, cy - r * 0.13, r * 1.02, 0, 7);
    ctx.fillStyle = "rgba(13,33,56,.2)"; ctx.fill("evenodd"); ctx.restore();
    const centre = p.invert!([cx, cy])!;
    this.marks(s, t, p, (pt) => geoDistance(pt, centre) < 1.5, Math.max(0.8, Math.min(1.25, r / 250)));
  }

  private rim(s: Scene, cx: number, cy: number, R: number, r: number) {
    const { ctx } = this;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = this.rimColor; ctx.fill();
    const mid = (R + r) / 2, len = (R - r) * 0.44;
    for (let i = 0; i < LIMIT; i++) {
      const a = (i / LIMIT) * 2 * Math.PI - Math.PI / 2 + Math.PI / LIMIT;
      const used = s.elapsed != null && i < s.elapsed, turn = i % SPELL === 0;
      const l = turn ? len * 1.35 : len;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (mid - l / 2), cy + Math.sin(a) * (mid - l / 2));
      ctx.lineTo(cx + Math.cos(a) * (mid + l / 2), cy + Math.sin(a) * (mid + l / 2));
      ctx.lineWidth = Math.max(2, R * 0.0165);
      ctx.strokeStyle = used ? (i >= LIMIT - 12 ? RED : SUN) : "rgba(255,248,228,.26)";
      ctx.stroke();
    }
    if (s.arrives != null && s.elapsed != null && s.arrives > s.elapsed) {
      const a = (Math.min(s.arrives, LIMIT) / LIMIT) * 2 * Math.PI - Math.PI / 2;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * mid, cy + Math.sin(a) * mid, (R - r) * 0.2, 0, 7);
      ctx.fillStyle = PAPER; ctx.fill();
    }
  }

  private flat(s: Scene, t: [number, number]) {
    const { ctx, w, h } = this;
    // Cut the map down the mid-Atlantic, so a circuit from London reads left to right.
    const cam = s.camera ?? { zoom: 1, follow: 0, pad: [8, 8] as [number, number] };
    const p = geoNaturalEarth1().rotate([-150, 0]).fitExtent([[8, cam.pad[0]], [w - 8, h - cam.pad[1]]], { type: "Sphere" }).precision(0.4);
    if (cam.zoom !== 1) {
      const middle: [number, number] = [w / 2, (cam.pad[0] + h - cam.pad[1]) / 2], b = p(t)!, [tx, ty] = p.translate();
      const look = [0, 1].map((i) => middle[i] + (b[i] - middle[i]) * cam.follow);
      // Don't drift far past the map's edge: that would fill the screen with nothing.
      const half = w / 2 / cam.zoom, left = p([-29.99, 0])![0] + half * 0.55, right = p([-30.01, 0])![0] - half * 0.55;
      look[0] = left > right ? middle[0] : Math.max(left, Math.min(right, look[0]));
      p.scale(p.scale() * cam.zoom).translate([middle[0] + (tx - look[0]) * cam.zoom, middle[1] + (ty - look[1]) * cam.zoom]).clipExtent([[-40, -40], [w + 40, h + 40]]);
    }
    const path = geoPath(p, ctx);
    ctx.beginPath(); path({ type: "Sphere" }); ctx.fillStyle = SEA; ctx.fill();
    ctx.beginPath(); path(graticule); ctx.strokeStyle = "rgba(255,248,228,.1)"; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); path(land); ctx.fillStyle = LAND; ctx.fill();
    this.marks(s, t, p, (pt) => { const q = p(pt); return !!q && q[0] > -30 && q[0] < w + 30 && q[1] > -30 && q[1] < h + 60; }, Math.max(0.72, Math.min(1.1, w / 900)) * (1 + Math.log2(cam.zoom) * 0.2));
  }

  private leg(p: GeoProjection, a: number, b: number, color: string, width: number, dash: number[] = [], upTo = 1) {
    const { ctx } = this;
    const mid = geoInterpolate(at(a), at(b));
    const coordinates = Array.from({ length: 33 }, (_, i) => mid((i / 32) * upTo));
    ctx.beginPath(); geoPath(p, ctx)({ type: "LineString", coordinates });
    ctx.setLineDash(dash); ctx.lineCap = dash.length ? "butt" : "round"; ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke(); ctx.setLineDash([]);
  }

  private marks(s: Scene, t: [number, number], p: GeoProjection, seen: (pt: [number, number]) => boolean, k: number) {
    const { ctx } = this;
    for (const o of s.offers ?? []) {
      const r = ROUTES[o.ix], on = s.focus === r.to, storm = o.bps === STORM;
      this.leg(p, r.from, r.to, storm ? "rgba(13,33,56,.5)" : INK, (on ? 4.5 : 2.2) * k, on ? [] : [6 * k, 5 * k]);
    }
    const n = s.path.length;
    for (let i = 1; i < n; i++) {
      const upTo = i === n - 1 && s.progress < 1 ? ease(Math.max(0, s.progress)) : 1;
      if (i === n - 1 && s.progress < 1) this.leg(p, s.path[i - 1], s.path[i], "rgba(226,61,40,.35)", 3 * k, [3 * k, 4 * k]);
      this.leg(p, s.path[i - 1], s.path[i], RED, 4 * k, [], upTo);
    }
    this.hit = [];
    const offered = new Map((s.offers ?? []).map((o) => [ROUTES[o.ix].to, o.bps]));
    const been = new Set(s.path);
    const taken: [number, number, number, number][] = [];
    const draw = (i: number) => {
      const c = at(i); if (!seen(c)) return;
      const xy = p(c); if (!xy) return;
      const [x, y] = xy, offer = offered.get(i), on = s.focus === i;
      this.hit.push({ city: i, x, y });
      const size = (offer != null ? (on ? 8.5 : 6.5) : been.has(i) ? 5 : 3.4) * k;
      ctx.beginPath(); ctx.arc(x, y, size, 0, 7);
      ctx.fillStyle = been.has(i) && offer == null ? RED : offer != null ? (offer === STORM ? "#7d8a94" : SUN) : PAPER; ctx.fill();
      ctx.lineWidth = 2 * k; ctx.strokeStyle = INK; ctx.stroke();
      if (offer != null || (s.labels && (s.offers == null || been.has(i)))) {
        const text = CITIES[i].name, extra = offer == null ? "" : offer === STORM ? " closed" : ` ${percent(offer)}`;
        ctx.font = `700 ${Math.round(12.5 * k)}px Archivo Variable, sans-serif`;
        const bw = ctx.measureText(text + extra).width + 12 * k, bh = 21 * k;
        // Right of the dot if there's room, otherwise left, below or above.
        const spots: [number, number][] = [[x + size + 5, y], [x - size - 5 - bw, y], [x + size + 2, y + bh], [x + size + 2, y - bh], [x - size - 2 - bw, y + bh], [x - size - 2 - bw, y - bh], [x - bw / 2, y + 2 * bh], [x - bw * 0.8, y + 2 * bh], [x - bw * 0.8, y - 2 * bh], [x - bw * 0.8, y + 3 * bh]];
        const free = ([l, m]: [number, number]) => l > 2 && l + bw < this.w - 2 && taken.every(([a, b, c2, d]) => l > c2 || l + bw < a || m - bh / 2 > d || m + bh / 2 < b);
        const spot = spots.find(free);
        if (!spot && offer == null) return;
        const [bx, by] = spot ?? spots.find(([l]) => l > 2 && l + bw < this.w - 2) ?? spots[1];
        taken.push([bx - 2, by - bh / 2 - 1, bx + bw + 2, by + bh / 2 + 1]);
        ctx.fillStyle = on ? RED : INK; ctx.beginPath(); ctx.roundRect(bx, by - bh / 2, bw, bh, 4); ctx.fill();
        ctx.fillStyle = on ? "#fff" : offer != null && offer !== STORM ? SUN : PAPER; ctx.textBaseline = "middle"; ctx.textAlign = "left";
        ctx.fillText(text + extra, bx + 6 * k, by + 0.5);
      }
    };
    offered.forEach((_, i) => draw(i)); // first, so their labels get the best places
    CITIES.forEach((_, i) => { if (!offered.has(i)) draw(i); });
    if (seen(t)) { const xy = p(t); if (xy) this.balloon(xy[0], xy[1], k * 1.15); }
  }

  /** The traveller: a striped balloon whose basket hangs over the exact spot. */
  private balloon(x: number, y: number, k: number) {
    const { ctx } = this;
    ctx.save(); ctx.translate(x, y - 6 * k); ctx.scale(k, k);
    ctx.lineWidth = 1.6; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.moveTo(-5, -15); ctx.lineTo(-3.4, -5); ctx.moveTo(5, -15); ctx.lineTo(3.4, -5); ctx.stroke();
    ctx.fillStyle = "#8a4b22"; ctx.beginPath(); ctx.roundRect(-4.5, -6, 9, 7, 1.5); ctx.fill(); ctx.stroke();
    const skin = new Path2D("M0-46C-12-46-18-37-18-29C-18-21-9-17-6-13H6C9-17 18-21 18-29C18-37 12-46 0-46Z");
    ctx.fillStyle = RED; ctx.fill(skin);
    ctx.save(); ctx.clip(skin); ctx.fillStyle = PAPER;
    ctx.beginPath(); ctx.ellipse(0, -28, 11.5, 21, 0, 0, 7); ctx.fill();
    ctx.fillStyle = RED; ctx.beginPath(); ctx.ellipse(0, -28, 4.5, 21, 0, 0, 7); ctx.fill();
    ctx.restore(); ctx.lineWidth = 2; ctx.stroke(skin); ctx.restore();
  }
}

