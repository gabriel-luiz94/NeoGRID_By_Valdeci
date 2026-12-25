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
  const polylines = [];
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
    if (anel.length >= 4) polylines.push(anel);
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
  if (!polylines.length) throw new Error("Nenhuma via desenhavel encontrada.");
  const arruamento = {
    fonte: "OpenStreetMap",
    tipo: opcoes.tipo || "todas",
    vias: polylines.length,
    nomesCount: nomes.length,
    extensaoKm: Math.round((extensao / 1000) * 100) / 100,
    polylines,
    nomes,
    atualizado: new Date().toISOString().slice(0, 19),
  };
  projeto.arruamento = arruamento;
  return arruamento;
}
