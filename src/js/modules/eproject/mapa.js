/* Mapa de fundo alinhado pela coordenada UTM dos pontos (satelite Esri / OSM).
   Mesma projecao do pre-processador Python (UTM -> WGS84 -> Web Mercator). */

import { geoConfig, utmDeDesenho } from "./geo.js";

export function utmParaLatLon(easting, northing, zona, sul) {
  const a = 6378137.0, f = 1 / 298.257223563;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996;
  const x = easting - 500000.0;
  const y = northing - (sul ? 10000000.0 : 0.0);
  const M = y / k0;
  const mu = M / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu
    + ((3 * e1) / 2 - (27 * e1 * e1 * e1) / 32) * Math.sin(2 * mu)
    + ((21 * e1 * e1) / 16 - (55 * e1 * e1 * e1 * e1) / 32) * Math.sin(4 * mu)
    + ((151 * e1 * e1 * e1) / 96) * Math.sin(6 * mu)
    + ((1097 * e1 * e1 * e1 * e1) / 512) * Math.sin(8 * mu);
  const C1 = ep2 * Math.cos(phi1) * Math.cos(phi1);
  const T1 = Math.tan(phi1) * Math.tan(phi1);
  const sin1 = Math.sin(phi1);
  const N1 = a / Math.sqrt(1 - e2 * sin1 * sin1);
  const R1 = (a * (1 - e2)) / Math.pow(1 - e2 * sin1 * sin1, 1.5);
  const D = x / (N1 * k0);
  const lat = phi1 - ((N1 * Math.tan(phi1)) / R1) * (D * D / 2
    - ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2) * Math.pow(D, 4)) / 24
    + ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1) * Math.pow(D, 6)) / 720);
  const lonRad = (D - ((1 + 2 * T1 + C1) * Math.pow(D, 3)) / 6
    + ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1) * Math.pow(D, 5)) / 120) / Math.cos(phi1);
  const lon0 = (((zona - 1) * 6 - 180 + 3) * Math.PI) / 180;
  return [(lat * 180) / Math.PI, ((lon0 + lonRad) * 180) / Math.PI];
}

export function latLonParaUtm(lat, lon, zona, sul) {
  const a = 6378137.0, f = 1 / 298.257223563;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996;
  const phi = (lat * Math.PI) / 180, lam = (lon * Math.PI) / 180;
  const lam0 = (((zona - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const sin = Math.sin(phi), cos = Math.cos(phi), tan = Math.tan(phi);
  const N = a / Math.sqrt(1 - e2 * sin * sin);
  const T = tan * tan;
  const C = ep2 * cos * cos;
  const A = cos * (lam - lam0);
  const M = a * ((1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256) * phi
    - ((3 * e2) / 8 + (3 * e2 * e2) / 32 + (45 * e2 * e2 * e2) / 1024) * Math.sin(2 * phi)
    + ((15 * e2 * e2) / 256 + (45 * e2 * e2 * e2) / 1024) * Math.sin(4 * phi)
    - ((35 * e2 * e2 * e2) / 3072) * Math.sin(6 * phi));
  const easting = 500000 + k0 * N * (A + ((1 - T + C) * Math.pow(A, 3)) / 6
    + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 5)) / 120);
  let northing = k0 * (M + N * tan * (A * A / 2 + ((5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4)) / 24
    + ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(A, 6)) / 720));
  if (sul) northing += 10000000;
  return [easting, northing];
}

export function latLonParaMerc(lat, lon) {
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: (lon + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
}

export function calcularGeom(projeto, view, w, h) {
  const cfg = geoConfig(projeto);
  if (!cfg) return null;
  const zona = cfg.zona;
  const sul = String(cfg.hemisferio || "S").toUpperCase() !== "N";
  const cx = (w / 2 - view.ox) / view.scale;
  const cy = (view.oy - h / 2) / view.scale;
  const ll0 = utmParaLatLon(...utmDeDesenho(projeto, cx, cy), zona, sul);
  const m0 = latLonParaMerc(ll0[0], ll0[1]);
  const llE = utmParaLatLon(...utmDeDesenho(projeto, cx + 1000, cy), zona, sul);
  const mE = latLonParaMerc(llE[0], llE[1]);
  const llN = utmParaLatLon(...utmDeDesenho(projeto, cx, cy + 1000), zona, sul);
  const mN = latLonParaMerc(llN[0], llN[1]);
  const sxM = (mE.x - m0.x) / 1000;
  const syM = (mN.y - m0.y) / 1000;
  if (!Number.isFinite(sxM) || !Number.isFinite(syM) || Math.abs(sxM) < 1e-14 || Math.abs(syM) < 1e-14) return null;
  let z = Math.round(Math.log2(Math.max(1e-9, view.scale / (Math.abs(sxM) * 256))));
  z = Math.max(2, Math.min(19, z));
  return { z, cx, cy, m0, sxM, syM, lat0: ll0[0] };
}

export function urlTile(fonte, z, x, y) {
  if (fonte === "osm") return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

export function desenharMapa(ctx, projeto, view, w, h, cfg, cache) {
  if (!cfg.on) return;
  const g = calcularGeom(projeto, view, w, h);
  if (!g) return;
  const n = Math.pow(2, g.z);
  const s2w = (sx, sy) => [(sx - view.ox) / view.scale, (view.oy - sy) / view.scale];
  const w2s = (x, y) => [view.ox + x * view.scale, view.oy - y * view.scale];
  const cantos = [s2w(0, 0), s2w(w, 0), s2w(0, h), s2w(w, h)];
  let minTx = Infinity, maxTx = -Infinity, minTy = Infinity, maxTy = -Infinity;
  for (const p of cantos) {
    const mx = g.m0.x + (p[0] - g.cx) * g.sxM;
    const my = g.m0.y + (p[1] - g.cy) * g.syM;
    const fx = mx * n, fy = my * n;
    minTx = Math.min(minTx, Math.floor(fx)); maxTx = Math.max(maxTx, Math.floor(fx));
    minTy = Math.min(minTy, Math.floor(fy)); maxTy = Math.max(maxTy, Math.floor(fy));
  }
  minTx = Math.max(0, minTx); maxTx = Math.min(n - 1, maxTx);
  minTy = Math.max(0, minTy); maxTy = Math.min(n - 1, maxTy);
  if (!Number.isFinite(minTx) || !Number.isFinite(minTy)) return;
  if ((maxTx - minTx + 1) * (maxTy - minTy + 1) > 140) return;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = Math.max(0, Math.min(1, cfg.opacidade / 100));
  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      const mx0 = tx / n, mx1 = (tx + 1) / n;
      const my0 = ty / n, my1 = (ty + 1) / n;
      const wx0 = g.cx + (mx0 - g.m0.x) / g.sxM;
      const wx1 = g.cx + (mx1 - g.m0.x) / g.sxM;
      const wyTop = g.cy + (my0 - g.m0.y) / g.syM;
      const wyBot = g.cy + (my1 - g.m0.y) / g.syM;
      const p0 = w2s(wx0, wyTop), p1 = w2s(wx1, wyBot);
      const img = cache.obter(cfg.fonte, g.z, tx, ty);
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]);
      }
    }
  }
  ctx.restore();
}

export class CacheTiles {
  constructor(aoCarregar) {
    this.tiles = new Map();
    this.falhos = new Set();
    this.rev = 0;
    this.aoCarregar = aoCarregar;
  }
  obter(fonte, z, x, y) {
    const key = `${fonte}/${z}/${x}/${y}`;
    if (this.falhos.has(key)) return null;
    if (this.tiles.has(key)) return this.tiles.get(key);
    const img = new Image();
    img.onload = () => { this.rev++; try { this.aoCarregar(); } catch (e) { /* */ } };
    img.onerror = () => { this.rev++; this.falhos.add(key); };
    img.src = urlTile(fonte, z, x, y);
    this.tiles.set(key, img);
    if (this.tiles.size > 600) {
      let i = 0;
      for (const k of this.tiles.keys()) { if (i++ >= 150) break; this.tiles.delete(k); }
    }
    return img;
  }
}
