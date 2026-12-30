/* Base capturada do mapa operacional: snapshot local (metros, y para cima)
   que pode ser movido/girado/escalado no desenho do NeoCAD. O alinhamento por
   pares de postes resolve uma semelhanca (translacao + rotacao + escala). */

import { latLonParaUtm } from "./mapa.js";
import { geoConfig } from "./geo.js";

const RAD = Math.PI / 180;

export function classificarEquipamento(tipo) {
  const up = String(tipo || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
  if (/^CHAVE FUSIVEL RELIGADORA/.test(up)) return "rel";
  if (/^TRAFO/.test(up)) return "trafo";
  if (/^CHAVE/.test(up)) return "chave";
  return "pt";
}

/* Campos que podem virar rótulo na base de fundo (operacional ou capturada). */
export const BASE_ROTULOS_PADRAO = Object.freeze({
  postes: Object.freeze(["id", "barramento"]),
  inst: Object.freeze(["tipo", "placa"]),
});
export const BASE_ROTULOS_CAMPOS = Object.freeze({
  postes: Object.freeze([
    { id: "id", rotulo: "Nº do poste" },
    { id: "barramento", rotulo: "Barramento" },
    { id: "tipo", rotulo: "Tipo" },
    { id: "material", rotulo: "Material" },
    { id: "altura", rotulo: "Altura (m)" },
    { id: "esforco", rotulo: "Esforço (daN)" },
    { id: "angulo", rotulo: "Ângulo" },
  ]),
  inst: Object.freeze([
    { id: "tipo", rotulo: "Tipo / sigla" },
    { id: "id", rotulo: "Nº do equipamento" },
    { id: "placa", rotulo: "Placa" },
    { id: "barramento", rotulo: "Barramento" },
    { id: "kva", rotulo: "Potência (kVA)" },
    { id: "posteId", rotulo: "Poste vinculado" },
    { id: "angulo", rotulo: "Ângulo" },
  ]),
});

export function normalizarRotulosBase(cfg) {
  const padrao = () => ({ postes: BASE_ROTULOS_PADRAO.postes.slice(), inst: BASE_ROTULOS_PADRAO.inst.slice() });
  if (!cfg || typeof cfg !== "object") return padrao();
  const norm = (lista, campos, fallback) => {
    if (!Array.isArray(lista)) return fallback.slice();
    const set = new Set(lista.map((x) => String(x || "")));
    return campos.map((c) => c.id).filter((id) => set.has(id));
  };
  return {
    postes: norm(cfg.postes, BASE_ROTULOS_CAMPOS.postes, BASE_ROTULOS_PADRAO.postes),
    inst: norm(cfg.inst, BASE_ROTULOS_CAMPOS.inst, BASE_ROTULOS_PADRAO.inst),
  };
}

const textoBase = (v) => String(v == null ? "" : v).trim();
function baseComUnidade(v, sufixo) {
  const s = textoBase(v);
  if (!s) return "";
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? `${s}${sufixo}` : s;
}
function baseValorCampo(item, campo) {
  const o = item || {};
  switch (campo) {
    case "id": return textoBase(o.id);
    case "barramento": return textoBase(o.barramento);
    case "tipo": return textoBase(o.tipo);
    case "material": return textoBase(o.material);
    case "altura": return baseComUnidade(o.altura, " m");
    case "esforco": return baseComUnidade(o.esforco, " daN");
    case "angulo": return baseComUnidade(o.angulo, "°");
    case "placa": return textoBase(o.placa);
    case "kva": return baseComUnidade(o.kva, " kVA");
    case "posteId": return textoBase(o.posteId);
    case "sigla": return textoBase(o.sigla);
    default: return "";
  }
}

export function linhasRotuloPosteBase(poste, cfg) {
  const c = cfg || normalizarRotulosBase(null);
  const lista = Array.isArray(c.postes) ? c.postes : BASE_ROTULOS_PADRAO.postes;
  if (!lista.length) return [];
  const linhas = [], vistos = new Set();
  const add = (v) => {
    const t = textoBase(v);
    if (!t) return;
    const ch = t.toUpperCase();
    if (vistos.has(ch)) return;
    vistos.add(ch);
    linhas.push(t);
  };
  for (const campo of lista) add(baseValorCampo(poste, campo));
  if (!linhas.length && (lista.includes("id") || lista.includes("barramento")) && poste && poste.tipo) {
    add(poste.tipo);
  }
  return linhas.slice(0, 8);
}

export function linhasRotuloInstBase(equip, cfg) {
  const c = cfg || normalizarRotulosBase(null);
  const lista = Array.isArray(c.inst) ? c.inst : BASE_ROTULOS_PADRAO.inst;
  if (!lista.length) return [];
  const e = equip || {};
  const linhas = [], vistos = new Set();
  const add = (v) => {
    const t = textoBase(v);
    if (!t) return;
    const ch = t.toUpperCase();
    if (vistos.has(ch)) return;
    vistos.add(ch);
    linhas.push(t);
  };
  for (const campo of lista) {
    if (campo === "tipo") { add(e.sigla || e.tipo); continue; }
    if (campo === "placa") { add(e.placa || e.id); continue; }
    add(baseValorCampo(e, campo));
  }
  if (!linhas.length && e.id) add(e.id);
  return linhas.slice(0, 8);
}

export function transformBase(t) {
  const o = t && typeof t === "object" ? t : {};
  const escala = Number(o.escala);
  return {
    dx: Number(o.dx) || 0,
    dy: Number(o.dy) || 0,
    rot: Number(o.rot) || 0,
    escala: Number.isFinite(escala) && escala > 1e-6 ? escala : 1,
  };
}

export function pontoBaseParaMundo(t, lx, ly) {
  const tf = transformBase(t);
  const rad = tf.rot * RAD;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [
    tf.dx + tf.escala * (lx * c - ly * s),
    tf.dy + tf.escala * (lx * s + ly * c),
  ];
}

function centroDoPayload(payload, postes, inst, linhas) {
  let lat0 = Number(payload && payload.lat0);
  let lon0 = Number(payload && payload.lon0);
  if (Number.isFinite(lat0) && Number.isFinite(lon0)) return [lat0, lon0];
  const b = payload && payload.bounds;
  if (b && Number.isFinite(Number(b.south)) && Number.isFinite(Number(b.north))
    && Number.isFinite(Number(b.west)) && Number.isFinite(Number(b.east))) {
    return [(Number(b.south) + Number(b.north)) / 2, (Number(b.west) + Number(b.east)) / 2];
  }
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  const add = (lat, lon) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
  };
  for (const p of postes) add(Number(p.lat), Number(p.lon));
  for (const e of inst) add(Number(e.lat), Number(e.lon));
  for (const ring of linhas) for (const q of ring || []) add(Number(q[0]), Number(q[1]));
  if (Number.isFinite(minLat)) return [(minLat + maxLat) / 2, (minLon + maxLon) / 2];
  return [0, 0];
}

export function criarBaseCapturada(payload, opts = {}) {
  const dados = payload || {};
  const postes = Array.isArray(dados.postes) ? dados.postes : [];
  const inst = Array.isArray(dados.inst) ? dados.inst : [];
  const bt = Array.isArray(dados.bt) ? dados.bt : [];
  const mt = Array.isArray(dados.mt) ? dados.mt : [];
  const [lat0, lon0] = centroDoPayload(dados, postes, inst, [...bt, ...mt]);
  const zonaInformada = Number(dados.zona);
  const zona = Number.isFinite(zonaInformada) && zonaInformada >= 1 && zonaInformada <= 60
    ? Math.round(zonaInformada)
    : Math.max(1, Math.min(60, Math.floor((lon0 + 180) / 6) + 1));
  const sul = dados.hemisferio ? String(dados.hemisferio).toUpperCase() !== "N" : lat0 < 0;
  const [e0, n0] = latLonParaUtm(lat0, lon0, zona, sul);
  const conv = (lat, lon) => {
    const la = Number(lat), lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    const [e, n] = latLonParaUtm(la, lo, zona, sul);
    if (!Number.isFinite(e) || !Number.isFinite(n)) return null;
    return [e - e0, n - n0];
  };

  const postesLoc = [];
  for (const p of postes) {
    const xy = conv(p.lat, p.lon);
    if (!xy) continue;
    postesLoc.push({
      x: xy[0], y: xy[1], lat: Number(p.lat), lon: Number(p.lon),
      id: String(p.id || "").trim(),
      barramento: String(p.barramento || "").trim(),
      tipo: String(p.tipo || "").trim(),
      altura: String(p.altura || "").trim(),
      esforco: String(p.esforco || "").trim(),
      material: String(p.material || "").trim(),
      angulo: Number(p.angulo) || 0,
    });
  }
  const instLoc = [];
  for (const e of inst) {
    const xy = conv(e.lat, e.lon);
    if (!xy) continue;
    const tipo = String(e.tipo || "").trim();
    const sigla = String(e.sigla || "").trim();
    instLoc.push({
      x: xy[0], y: xy[1], lat: Number(e.lat), lon: Number(e.lon),
      id: String(e.id || "").trim(),
      placa: String(e.placa || "").trim(),
      tipo, sigla,
      kva: String(e.kva || "").trim(),
      kind: e.kind || classificarEquipamento(tipo || sigla),
      posteId: String(e.posteId || "").trim(),
      angulo: Number(e.angulo) || 0,
      barramento: "",
    });
  }
  const postePorId = new Map();
  for (const p of postesLoc) {
    const chave = p.id.toUpperCase();
    if (chave) postePorId.set(chave, p);
  }
  for (const e of instLoc) {
    const p = e.posteId ? postePorId.get(e.posteId.toUpperCase()) : null;
    if (p) {
      e.barramento = p.barramento || "";
      if (!e.angulo && p.angulo) e.angulo = p.angulo;
    }
  }
  const linhasLoc = (lista) => {
    const out = [];
    for (const ring of lista) {
      if (!Array.isArray(ring)) continue;
      const pts = [];
      for (const q of ring) {
        if (!Array.isArray(q) || q.length < 2) continue;
        const xy = conv(q[0], q[1]);
        if (xy) pts.push(xy);
      }
      if (pts.length >= 2) out.push(pts);
    }
    return out;
  };
  const btLoc = linhasLoc(bt);
  const mtLoc = linhasLoc(mt);
  const resumo = {
    postes: postesLoc.length,
    inst: instLoc.length,
    bt: btLoc.length,
    mt: mtLoc.length,
    elementos: postesLoc.length + instLoc.length + btLoc.length + mtLoc.length,
  };
  return {
    id: String(dados.id || ("base" + Date.now())),
    origem: "mapa-operacional",
    nome: String(dados.nome || "Base do mapa"),
    capturadoEm: dados.capturadoEm || new Date().toISOString(),
    zona,
    hemisferio: sul ? "S" : "N",
    lat0, lon0,
    utmX: e0, utmY: n0,
    bounds: dados.bounds || null,
    transform: transformBase(opts.transform),
    pares: [],
    resumo,
    rev: 1,
    dados: { postes: postesLoc, inst: instLoc, bt: btLoc, mt: mtLoc },
  };
}

/* Semelhanca inicial para encaixar a base no desenho: usa o georreferenciamento
   do projeto quando existe; sem geo, centraliza no ponto informado. */
export function transformInicialParaProjeto(base, projeto, centroDesenho = [0, 0]) {
  const cfg = geoConfig(projeto);
  if (cfg && base) {
    const esc = Number(cfg.escala) > 0 ? Number(cfg.escala) : 1;
    const rad = (Number(cfg.rotacao) || 0) * RAD;
    const c = Math.cos(rad), s = Math.sin(rad);
    const dE0 = (Number(base.utmX) || 0) - (Number(cfg.baseUtmX) || 0);
    const dN0 = (Number(base.utmY) || 0) - (Number(cfg.baseUtmY) || 0);
    return transformBase({
      dx: (dE0 * c + dN0 * s) / esc + (Number(cfg.baseLocalX) || 0),
      dy: (-dE0 * s + dN0 * c) / esc + (Number(cfg.baseLocalY) || 0),
      rot: -(Number(cfg.rotacao) || 0),
      escala: 1 / esc,
    });
  }
  return transformBase({ dx: centroDesenho[0], dy: centroDesenho[1], rot: 0, escala: 1 });
}

/* Resolve a semelhanca que leva os pontos locais da base (lx,ly) aos pontos
   do desenho (wx,wy) usando todos os pares atribuidos. */
export function calcularTransformDePares(pares) {
  const ps = (Array.isArray(pares) ? pares : [])
    .map((p) => ({
      lx: Number(p && p.lx), ly: Number(p && p.ly),
      wx: Number(p && p.wx), wy: Number(p && p.wy),
    }))
    .filter((p) => Number.isFinite(p.lx) && Number.isFinite(p.ly) && Number.isFinite(p.wx) && Number.isFinite(p.wy));
  if (!ps.length) return null;
  if (ps.length === 1) {
    return transformBase({ dx: ps[0].wx - ps[0].lx, dy: ps[0].wy - ps[0].ly, rot: 0, escala: 1 });
  }
  let lcx = 0, lcy = 0, wcx = 0, wcy = 0;
  for (const p of ps) { lcx += p.lx; lcy += p.ly; wcx += p.wx; wcy += p.wy; }
  const n = ps.length;
  lcx /= n; lcy /= n; wcx /= n; wcy /= n;
  let A = 0, B = 0, D = 0;
  for (const p of ps) {
    const px = p.lx - lcx, py = p.ly - lcy;
    const qx = p.wx - wcx, qy = p.wy - wcy;
    A += px * qx + py * qy;
    B += px * qy - py * qx;
    D += px * px + py * py;
  }
  if (!(D > 1e-9)) {
    return transformBase({ dx: ps[0].wx - ps[0].lx, dy: ps[0].wy - ps[0].ly, rot: 0, escala: 1 });
  }
  const escala = Math.hypot(A, B) / D;
  if (!(escala > 1e-6)) {
    return transformBase({ dx: ps[0].wx - ps[0].lx, dy: ps[0].wy - ps[0].ly, rot: 0, escala: 1 });
  }
  const rotRad = Math.atan2(B, A);
  const c = Math.cos(rotRad), s = Math.sin(rotRad);
  const dx = wcx - escala * (lcx * c - lcy * s);
  const dy = wcy - escala * (lcx * s + lcy * c);
  return transformBase({ dx, dy, rot: rotRad / RAD, escala });
}

export function aplicarTransformBase(base, transform) {
  if (!base) return;
  base.transform = transformBase(transform);
  base.rev = (Number(base.rev) || 0) + 1;
}

/* Vista em coordenadas do desenho, reaproveitada enquanto base.rev nao muda. */
const VISTAS = new WeakMap();
export function vistaMundoBaseCapturada(base) {
  if (!base || !base.dados) return null;
  const tf = transformBase(base.transform);
  const assinatura = [Number(base.rev) || 0, tf.dx, tf.dy, tf.rot, tf.escala].join("|");
  const cache = VISTAS.get(base);
  if (cache && cache.assinatura === assinatura) return cache.vista;
  const conv = (x, y) => pontoBaseParaMundo(tf, Number(x) || 0, Number(y) || 0);
  const postes = (base.dados.postes || []).map((p, i) => {
    const [x, y] = conv(p.x, p.y);
    return { item: p, x, y, angulo: (Number(p.angulo) || 0) + tf.rot, indice: i, origem: "capturada" };
  });
  const inst = (base.dados.inst || []).map((e, i) => {
    const [x, y] = conv(e.x, e.y);
    return { item: e, x, y, angulo: (Number(e.angulo) || 0) + tf.rot, indice: i, origem: "capturada" };
  });
  const linhas = (lista) => (lista || []).map((ring) => (ring || []).map(([x, y]) => conv(x, y)));
  const vista = {
    transform: tf,
    postes, inst,
    bt: linhas(base.dados.bt),
    mt: linhas(base.dados.mt),
  };
  VISTAS.set(base, { assinatura, vista });
  return vista;
}

export function bboxMundoBaseCapturada(base) {
  const v = vistaMundoBaseCapturada(base);
  if (!v) return null;
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  };
  for (const p of v.postes) add(p.x, p.y);
  for (const e of v.inst) add(e.x, e.y);
  for (const ring of [...v.bt, ...v.mt]) for (const q of ring) add(q[0], q[1]);
  if (!Number.isFinite(minx)) {
    const [x, y] = pontoBaseParaMundo(v.transform, 0, 0);
    return { minx: x, maxx: x, miny: y, maxy: y };
  }
  return { minx, maxx, miny, maxy };
}

export function serializarBaseCapturada(base) {
  if (!base || !base.dados) return null;
  const clonarLinhas = (lista) => (lista || []).map((ring) => ring.map(([x, y]) => [x, y]));
  return {
    id: base.id || "",
    origem: base.origem || "mapa-operacional",
    nome: base.nome || "Base do mapa",
    capturadoEm: base.capturadoEm || null,
    zona: base.zona, hemisferio: base.hemisferio,
    lat0: base.lat0, lon0: base.lon0, utmX: base.utmX, utmY: base.utmY,
    bounds: base.bounds ? { ...base.bounds } : null,
    transform: transformBase(base.transform),
    pares: (base.pares || []).map((p) => ({ ...p })),
    resumo: base.resumo ? { ...base.resumo } : null,
    dados: {
      postes: (base.dados.postes || []).map((p) => ({ ...p })),
      inst: (base.dados.inst || []).map((e) => ({ ...e })),
      bt: clonarLinhas(base.dados.bt),
      mt: clonarLinhas(base.dados.mt),
    },
  };
}

export function baseCapturadaDeJson(obj) {
  if (!obj || typeof obj !== "object" || !obj.dados) return null;
  const dados = obj.dados;
  const postes = Array.isArray(dados.postes) ? dados.postes.map((p) => ({ ...p })) : [];
  const inst = Array.isArray(dados.inst) ? dados.inst.map((e) => ({ ...e })) : [];
  const bt = Array.isArray(dados.bt) ? dados.bt.map((r) => (r || []).map((q) => [Number(q[0]), Number(q[1])])) : [];
  const mt = Array.isArray(dados.mt) ? dados.mt.map((r) => (r || []).map((q) => [Number(q[0]), Number(q[1])])) : [];
  const pares = Array.isArray(obj.pares) ? obj.pares.map((p) => ({ ...p })) : [];
  return {
    id: String(obj.id || ""),
    origem: obj.origem || "mapa-operacional",
    nome: String(obj.nome || "Base do mapa"),
    capturadoEm: obj.capturadoEm || null,
    zona: Number(obj.zona) || 24,
    hemisferio: String(obj.hemisferio || "S").toUpperCase() === "N" ? "N" : "S",
    lat0: Number(obj.lat0) || 0, lon0: Number(obj.lon0) || 0,
    utmX: Number(obj.utmX) || 0, utmY: Number(obj.utmY) || 0,
    bounds: obj.bounds ? { ...obj.bounds } : null,
    transform: transformBase(obj.transform),
    pares,
    resumo: obj.resumo ? { ...obj.resumo } : {
      postes: postes.length, inst: inst.length, bt: bt.length, mt: mt.length,
      elementos: postes.length + inst.length + bt.length + mt.length,
    },
    rev: 1,
    dados: { postes, inst, bt, mt },
  };
}
