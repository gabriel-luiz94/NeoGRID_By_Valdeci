/* Arruamento automatico a partir do OpenStreetMap (equivalente ao
   ArruamentoService do CadSuite): baixa as vias da area do projeto, projeta para
   UTM, gera o contorno (polyline fechada) de cada via e os nomes. O resultado
   fica em projeto.arruamento e sai no DXF na camada ARRUAMENTO. */

import { S } from "./estado.js";
import { utmParaLatLon, latLonParaUtm } from "./mapa.js";
import { geoConfig, utmDeDesenho, desenhoDeUtm } from "./geo.js";

const TIPOS = {
  todas: "motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|residential|living_street|service|unclassified|road|footway|cycleway|path|track",
  rodovias: "motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link",
  local: "residential|living_street|service|unclassified",
};

function larguraVia(tipo) {
  const t = String(tipo || "").toLowerCase();
  if (t.startsWith("motorway") || t.startsWith("trunk")) return 14;
  if (t.startsWith("primary")) return 12;
  if (t.startsWith("secondary")) return 10;
  if (t.startsWith("tertiary")) return 9;
  if (t.includes("_link")) return 8;
  if (t === "residential" || t === "living_street") return 7;
  if (t === "service" || t === "unclassified" || t === "road") return 6;
  if (t === "track") return 4;
  if (t === "footway" || t === "cycleway" || t === "path") return 3;
  return 6;
}

function boundsProjeto(projeto) {
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const add = (x, y) => { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; };
  for (const p of projeto.postes || []) add(p.x, p.y);
  for (const t of projeto.trechos || []) {
    const pts = t.inicio && t.fim ? [t.inicio, t.fim] : null;
    if (pts) { add(pts[0][0], pts[0][1]); add(pts[1][0], pts[1][1]); }
    else {
      const a = (projeto.postes || []).find((p) => p.numero === t.origem);
      const b = (projeto.postes || []).find((p) => p.numero === t.destino);
      if (a) add(a.x, a.y); if (b) add(b.x, b.y);
    }
  }
  if (!Number.isFinite(minx)) return null;
  return { minx, miny, maxx, maxy };
}

async function baixarOsm(url) {
  if (window.desktop?.fetchText) {
    const r = await window.desktop.fetchText({ url, timeoutMs: 90000 });
    if (r && r.ok && r.text) return r.text;
    if (r && r.error) throw new Error("OSM: " + r.error);
    throw new Error("OSM: falha ao consultar (" + (r ? r.status : "?") + ")");
  }
  const resp = await fetch(url);
  if (!resp.ok) throw new Error("OSM: HTTP " + resp.status);
  return await resp.text();
}

function parseOsmXml(xml, regexTipos) {
  const nodes = new Map();
  const ways = [];
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("OSM: resposta invalida.");
  for (const n of doc.querySelectorAll("node")) {
    const id = n.getAttribute("id");
    const lat = Number(n.getAttribute("lat")), lon = Number(n.getAttribute("lon"));
    if (id && Number.isFinite(lat) && Number.isFinite(lon)) nodes.set(id, [lat, lon]);
  }
  for (const w of doc.querySelectorAll("way")) {
    let highway = "", nome = "";
    for (const tag of w.querySelectorAll("tag")) {
      const k = tag.getAttribute("k"), v = tag.getAttribute("v") || "";
      if (k === "highway") highway = v;
      else if (k === "name") nome = v;
    }
    if (!highway || !new RegExp("^(?:" + regexTipos + ")$", "i").test(highway)) continue;
    const coords = [];
    for (const nd of w.querySelectorAll("nd")) {
      const ref = nd.getAttribute("ref");
      const c = nodes.get(ref);
      if (c) coords.push(c);
    }
    if (coords.length < 2) continue;
    ways.push({ id: w.getAttribute("id") || "", highway, nome, coords });
  }
  return ways;
}

/* Contorno (buffer simples) de uma linha em UTM: retorna o anel fechado [x,y]. */
export function bufferLinha(pts, meiaLargura) {
  if (!pts || pts.length < 2) return [];
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0], dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) { dx = 1; dy = 0; } else { dx /= len; dy /= len; }
    const nx = -dy, ny = dx;
    left.push([p[0] + nx * meiaLargura, p[1] + ny * meiaLargura]);
    right.push([p[0] - nx * meiaLargura, p[1] - ny * meiaLargura]);
  }
  const anel = left.concat(right.reverse());
  const r4 = (v) => Math.round(v * 10000) / 10000;
  return anel.map(([x, y]) => [r4(x), r4(y)]);
}

export async function extrairArruamento(opcoes = {}) {
  const projeto = S.projeto;
  if (!projeto) throw new Error("Analise o projeto antes de gerar o arruamento.");
  const cfg = geoConfig(projeto);
  if (!cfg) throw new Error("Projeto sem georreferenciamento: use Georreferenciar (zona UTM e ponto de referencia).");
  const zona = cfg.zona;
  const sul = String(cfg.hemisferio || "S").toUpperCase() !== "N";
  const escalaGeo = Number(cfg.escala) > 0 ? Number(cfg.escala) : 1;
  const b = boundsProjeto(projeto);
  if (!b) throw new Error("Projeto sem coordenadas.");
  const cantos = [[b.minx, b.miny], [b.maxx, b.miny], [b.maxx, b.maxy], [b.minx, b.maxy]]
    .map(([x, y]) => utmDeDesenho(projeto, x, y));
  const minE = Math.min(...cantos.map((c) => c[0])), maxE = Math.max(...cantos.map((c) => c[0]));
  const minN = Math.min(...cantos.map((c) => c[1])), maxN = Math.max(...cantos.map((c) => c[1]));
  const margem = Number(opcoes.margem) || 120;
  const ll1 = utmParaLatLon(minE - margem, minN - margem, zona, sul);
  const ll2 = utmParaLatLon(maxE + margem, maxN + margem, zona, sul);
  const minLat = Math.min(ll1[0], ll2[0]), maxLat = Math.max(ll1[0], ll2[0]);
  const minLon = Math.min(ll1[1], ll2[1]), maxLon = Math.max(ll1[1], ll2[1]);
  if ((maxLon - minLon) * (maxLat - minLat) > 0.25) {
    throw new Error("Area muito grande para a API do OSM; reduza o projeto/margem.");
  }
  const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${minLon.toFixed(7)},${minLat.toFixed(7)},${maxLon.toFixed(7)},${maxLat.toFixed(7)}`;
  const xml = await baixarOsm(url);
  const tipo = TIPOS[opcoes.tipo] || TIPOS.todas;
  const ways = parseOsmXml(xml, tipo);
  if (!ways.length) throw new Error("Nenhuma via encontrada no OpenStreetMap nessa area.");
  const rotular = opcoes.rotular !== false;
  const polylinesBrutas = [];
  const nomes = [];
  let extensao = 0;
  for (const w of ways) {
    const pts = [];
    for (const [lat, lon] of w.coords) {
      const [x, y] = latLonParaUtm(lat, lon, zona, sul);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push(desenhoDeUtm(projeto, x, y));
    }
    if (pts.length < 2) continue;
    for (let i = 1; i < pts.length; i++) extensao += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * escalaGeo;
    const anel = bufferLinha(pts, (larguraVia(w.highway) / 2) / escalaGeo);
    if (anel.length >= 4) polylinesBrutas.push(anel);
    if (rotular && w.nome) {
      // maior segmento recebe o rotulo
      let best = 0, bestLen = -1;
      for (let i = 1; i < pts.length; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (l > bestLen) { bestLen = l; best = i; }
      }
      const a = pts[best - 1], c = pts[best];
      let ang = (Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI;
      if (ang > 90 || ang < -90) ang += 180;
      nomes.push({
        texto: w.nome,
        x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2,
        rot: Math.round(ang * 100) / 100, h: 2.5,
      });
    }
  }
  if (!polylinesBrutas.length) throw new Error("Nenhuma via desenhavel encontrada.");
  // Dissolve os corredores das vias em contornos externos continuos (sem
  // arestas internas nos cruzamentos/continuacoes).
  const polylines = unirPoligonos(polylinesBrutas);
  const arruamento = {
    fonte: "OpenStreetMap",
    tipo: opcoes.tipo || "todas",
    vias: ways.length,
    contornos: polylines.length,
    nomesCount: nomes.length,
    extensaoKm: Math.round((extensao / 1000) * 100) / 100,
    polylines,
    nomes,
    atualizado: new Date().toISOString().slice(0, 19),
  };
  projeto.arruamento = arruamento;
  return arruamento;
}

/* ------------------------------------------------------ uniao de poligonos --
   OSM entrega ruas como ways separadas; cada via vira um retangulo/corredor.
   Para nao aparecerem linhas internas nos cruzamentos/continuacoes, calculamos
   o contorno externo da uniao (dissolvida) dos corredores:
   1) quebra todas as arestas nos cruzamentos entre poligonos;
   2) descarta trechos internos a outro poligono e arestas duplicadas;
   3) costura os trechos restantes em aneis fechados. */

function bboxAnel(poly) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of poly) { if (p[0] < x1) x1 = p[0]; if (p[0] > x2) x2 = p[0]; if (p[1] < y1) y1 = p[1]; if (p[1] > y2) y2 = p[1]; }
  return { x1, y1, x2, y2 };
}
function areaAnel(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]);
  return a / 2;
}
function limparAnel(poly) {
  const out = [];
  const q = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
  for (const p of poly || []) {
    if (!p) continue;
    const pt = [q(p[0]), q(p[1])];
    const ult = out[out.length - 1];
    if (ult && Math.abs(ult[0] - pt[0]) < 1e-7 && Math.abs(ult[1] - pt[1]) < 1e-7) continue;
    out.push(pt);
  }
  if (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7) out.pop();
  }
  return out;
}
function pontoNaBordaAnel(x, y, poly, eps) {
  const e = eps || 1e-4;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], ay = poly[j][1], bx = poly[i][0], by = poly[i][1];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-18) continue;
    let t = ((x - ax) * dx + (y - ay) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, py = ay + dy * t;
    if (Math.hypot(x - px, y - py) <= e) return true;
  }
  return false;
}
function pontoDentroAnel(x, y, poly) {
  let dentro = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi)) dentro = !dentro;
  }
  return dentro;
}
function chavePonto(x, y, q) {
  const f = q || 10000;
  return Math.round(x * f) + "," + Math.round(y * f);
}
function segChave(aKey, bKey) { return aKey <= bKey ? aKey + "|" + bKey : bKey + "|" + aKey; }
function simplificarAnel(poly) {
  const out = poly.slice();
  let mudou = true;
  while (mudou && out.length > 3) {
    mudou = false;
    const prox = [];
    const n = out.length;
    for (let i = 0; i < n; i++) {
      const a = out[(i + n - 1) % n], b = out[i], c = out[(i + 1) % n];
      const abx = b[0] - a[0], aby = b[1] - a[1];
      const bcx = c[0] - b[0], bcy = c[1] - b[1];
      const lab = Math.hypot(abx, aby), lbc = Math.hypot(bcx, bcy);
      if (lab < 1e-9 || lbc < 1e-9) { mudou = true; continue; }
      const cruz = abx * bcy - aby * bcx;
      const dot = abx * bcx + aby * bcy;
      // Remove ponto intermediario se esta praticamente na mesma reta e sentido.
      if (dot > 0 && Math.abs(cruz) <= 1e-7 * lab * lbc) { mudou = true; continue; }
      prox.push(b);
    }
    if (prox.length < 3) break;
    out.length = 0;
    for (const q of prox) out.push(q);
  }
  return out;
}

export function unirPoligonos(polylines) {
  const aneis = [];
  for (const raw of polylines || []) {
    let p = limparAnel(raw);
    if (p.length < 3) continue;
    const ar = areaAnel(p);
    if (Math.abs(ar) < 1e-6) continue;
    if (ar < 0) p = p.reverse();
    aneis.push(p);
  }
  if (aneis.length <= 1) return aneis;
  const bboxes = aneis.map(bboxAnel);
  const segs = [];
  for (let pi = 0; pi < aneis.length; pi++) {
    const p = aneis[pi];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) continue;
      segs.push({
        ax: a[0], ay: a[1], bx: b[0], by: b[1], pi,
        minx: Math.min(a[0], b[0]), maxx: Math.max(a[0], b[0]),
        miny: Math.min(a[1], b[1]), maxy: Math.max(a[1], b[1]),
        ts: [0, 1],
      });
    }
  }
  const EPS = 1e-7;
  const addT = (s, t) => { if (t > EPS && t < 1 - EPS) s.ts.push(Math.max(0, Math.min(1, t))); };
  // Cruzamentos entre arestas de poligonos diferentes (varredura por X).
  const ordem = segs.map((s, i) => i).sort((i, j) => segs[i].minx - segs[j].minx);
  for (let ii = 0; ii < ordem.length; ii++) {
    const s1 = segs[ordem[ii]];
    for (let jj = ii + 1; jj < ordem.length; jj++) {
      const s2 = segs[ordem[jj]];
      if (s2.minx > s1.maxx + EPS) break;
      if (s2.pi === s1.pi) continue;
      if (s2.maxy < s1.miny - EPS || s2.miny > s1.maxy + EPS) continue;
      const r1x = s1.bx - s1.ax, r1y = s1.by - s1.ay;
      const r2x = s2.bx - s2.ax, r2y = s2.by - s2.ay;
      const den = r1x * r2y - r1y * r2x;
      const qx = s2.ax - s1.ax, qy = s2.ay - s1.ay;
      if (Math.abs(den) > 1e-10) {
        const t = (qx * r2y - qy * r2x) / den;
        const u = (qx * r1y - qy * r1x) / den;
        if (t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS) { addT(s1, t); addT(s2, u); }
      } else if (Math.abs(qx * r1y - qy * r1x) < 1e-8) {
        // Colineares: quebra uma na projecao dos extremos da outra.
        const l1 = r1x * r1x + r1y * r1y;
        const l2 = r2x * r2x + r2y * r2y;
        if (l1 < 1e-18 || l2 < 1e-18) continue;
        for (const pt of [[s2.ax, s2.ay], [s2.bx, s2.by]]) {
          const t = ((pt[0] - s1.ax) * r1x + (pt[1] - s1.ay) * r1y) / l1;
          addT(s1, t);
        }
        for (const pt of [[s1.ax, s1.ay], [s1.bx, s1.by]]) {
          const u = ((pt[0] - s2.ax) * r2x + (pt[1] - s2.ay) * r2y) / l2;
          addT(s2, u);
        }
      }
    }
  }
  const sub = [];
  for (const s of segs) {
    const ts = s.ts.map((t) => Math.max(0, Math.min(1, t))).sort((a, b) => a - b);
    const uniq = [];
    for (const t of ts) if (!uniq.length || t - uniq[uniq.length - 1] > 1e-7) uniq.push(t);
    for (let i = 0; i + 1 < uniq.length; i++) {
      const t0 = uniq[i], t1 = uniq[i + 1];
      if (t1 - t0 < 1e-7) continue;
      const ax = s.ax + (s.bx - s.ax) * t0, ay = s.ay + (s.by - s.ay) * t0;
      const bx = s.ax + (s.bx - s.ax) * t1, by = s.ay + (s.by - s.ay) * t1;
      if (Math.hypot(bx - ax, by - ay) < 1e-5) continue;
      sub.push({ ax, ay, bx, by, pi: s.pi, aKey: chavePonto(ax, ay), bKey: chavePonto(bx, by), minx: Math.min(ax, bx), maxx: Math.max(ax, bx), miny: Math.min(ay, by), maxy: Math.max(ay, by) });
    }
  }
  // Remove trechos no interior de outro poligono (a fronteira da uniao e o que sobra).
  const mantidos = [];
  for (const sgm of sub) {
    const mx = (sgm.ax + sgm.bx) / 2, my = (sgm.ay + sgm.by) / 2;
    let interno = false;
    for (let pi = 0; pi < aneis.length; pi++) {
      if (pi === sgm.pi) continue;
      const bb = bboxes[pi];
      if (mx < bb.x1 - 1e-4 || mx > bb.x2 + 1e-4 || my < bb.y1 - 1e-4 || my > bb.y2 + 1e-4) continue;
      if (!pontoDentroAnel(mx, my, aneis[pi])) continue;
      if (pontoNaBordaAnel(mx, my, aneis[pi], 2e-4)) continue; // coincidente: deduplicado abaixo
      interno = true; break;
    }
    if (!interno) mantidos.push(sgm);
  }
  // Remove arestas coincidentes entre poligonos (ex.: vias continuas no mesmo eixo).
  const porChave = new Map();
  for (const sgm of mantidos) {
    const k = segChave(sgm.aKey, sgm.bKey);
    if (!porChave.has(k)) porChave.set(k, []);
    porChave.get(k).push(sgm);
  }
  const finais = [];
  for (const grupo of porChave.values()) {
    const polis = new Set(grupo.map((x) => x.pi));
    if (polis.size > 1) continue;
    finais.push(grupo[0]);
  }
  // Costura os segmentos restantes em aneis fechados.
  const saida = new Map();
  const coords = new Map();
  finais.forEach((s, idx) => {
    s.id = idx;
    if (!saida.has(s.aKey)) saida.set(s.aKey, []);
    saida.get(s.aKey).push(s);
    coords.set(s.aKey, [s.ax, s.ay]);
    coords.set(s.bKey, [s.bx, s.by]);
  });
  const usados = new Set();
  const aneisFinais = [];
  const escolherProx = (atual, candidatos) => {
    if (candidatos.length === 1) return candidatos[0];
    const twinAng = Math.atan2(atual.ay - atual.by, atual.ax - atual.bx);
    let melhor = candidatos[0], melhorDiff = Infinity;
    for (const c of candidatos) {
      const ang = Math.atan2(c.by - c.ay, c.bx - c.ax);
      let diff = twinAng - ang;
      while (diff < 0) diff += Math.PI * 2;
      while (diff >= Math.PI * 2) diff -= Math.PI * 2;
      if (diff > 1e-9 && diff < melhorDiff) { melhorDiff = diff; melhor = c; }
    }
    return melhor;
  };
  for (const ini of finais) {
    if (usados.has(ini.id)) continue;
    const loop = [];
    let atual = ini;
    const startKey = ini.aKey;
    let fechou = false;
    for (let guard = 0; guard < finais.length + 5 && atual && !usados.has(atual.id); guard++) {
      usados.add(atual.id);
      loop.push(coords.get(atual.aKey));
      if (atual.bKey === startKey) { fechou = true; break; }
      const cand = (saida.get(atual.bKey) || []).filter((e) => !usados.has(e.id));
      if (!cand.length) break;
      atual = escolherProx(atual, cand);
    }
    if (!fechou || loop.length < 3) continue;
    let limpo = simplificarAnel(loop);
    if (limpo.length < 3) limpo = loop;
    const area = areaAnel(limpo);
    if (Math.abs(area) < 1e-5) continue;
    aneisFinais.push(area < 0 ? limpo.reverse() : limpo);
  }
  if (!aneisFinais.length) return aneis;
  // Ordena contornos maiores primeiro (desenho/preenchimento estavel).
  aneisFinais.sort((a, b) => Math.abs(areaAnel(b)) - Math.abs(areaAnel(a)));
  return aneisFinais;
}
