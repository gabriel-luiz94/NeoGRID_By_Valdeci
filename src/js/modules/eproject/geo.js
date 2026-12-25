/* Georreferenciamento do desenho: converte coordenadas do desenho (DWG/DXF)
   para UTM (usado por mapa, arruamento e base de fundo) e vice-versa. */

export function geoConfig(projeto) {
  if (!projeto) return null;
  const g = projeto.geo;
  if (g && Number(g.zona) > 0) {
    return {
      zona: Number(g.zona),
      hemisferio: String(g.hemisferio || projeto.hemisferio || "S").toUpperCase() === "N" ? "N" : "S",
      escala: Number(g.escala) > 0 ? Number(g.escala) : 1,
      rotacao: Number(g.rotacao) || 0,
      baseLocalX: Number(g.baseLocalX) || 0,
      baseLocalY: Number(g.baseLocalY) || 0,
      baseUtmX: Number(g.baseUtmX) || 0,
      baseUtmY: Number(g.baseUtmY) || 0,
    };
  }
  if (Number(projeto.utmZona) > 0) {
    return {
      zona: Number(projeto.utmZona),
      hemisferio: String(projeto.hemisferio || "S").toUpperCase() === "N" ? "N" : "S",
      escala: 1, rotacao: 0, baseLocalX: 0, baseLocalY: 0, baseUtmX: 0, baseUtmY: 0,
    };
  }
  return null;
}

export function temGeo(projeto) { return !!geoConfig(projeto); }

export function utmDeDesenho(projeto, x, y) {
  const g = geoConfig(projeto);
  if (!g) return [Number(x) || 0, Number(y) || 0];
  const esc = Number(g.escala) || 1;
  const dx = ((Number(x) || 0) - g.baseLocalX) * esc;
  const dy = ((Number(y) || 0) - g.baseLocalY) * esc;
  const r = ((Number(g.rotacao) || 0) * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  return [g.baseUtmX + dx * c - dy * s, g.baseUtmY + dx * s + dy * c];
}

export function desenhoDeUtm(projeto, easting, northing) {
  const g = geoConfig(projeto);
  if (!g) return [Number(easting) || 0, Number(northing) || 0];
  const esc = Number(g.escala) || 1;
  const r = ((Number(g.rotacao) || 0) * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const dx = (Number(easting) || 0) - g.baseUtmX;
  const dy = (Number(northing) || 0) - g.baseUtmY;
  const lx = (dx * c + dy * s) / esc;
  const ly = (-dx * s + dy * c) / esc;
  return [lx + g.baseLocalX, ly + g.baseLocalY];
}

export function definirGeo(projeto, cfg) {
  if (!projeto) return null;
  const zona = Math.max(1, Math.min(60, Math.round(Number(cfg.zona) || projeto.utmZona || 24)));
  const hemisferio = String(cfg.hemisferio || projeto.hemisferio || "S").toUpperCase() === "N" ? "N" : "S";
  const escala = Number(cfg.escala) > 0 ? Number(cfg.escala) : 1;
  projeto.geo = {
    zona, hemisferio, escala,
    rotacao: Number(cfg.rotacao) || 0,
    baseLocalX: Number(cfg.baseLocalX) || 0,
    baseLocalY: Number(cfg.baseLocalY) || 0,
    baseUtmX: Number(cfg.baseUtmX) || 0,
    baseUtmY: Number(cfg.baseUtmY) || 0,
  };
  projeto.utmZona = zona;
  projeto.hemisferio = hemisferio;
  return projeto.geo;
}

export function bboxDesenho(projeto) {
  if (!projeto) return null;
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  };
  for (const p of projeto.postes || []) add(p.x, p.y);
  for (const t of projeto.trechos || []) {
    for (const q of [t.inicio, t.fim]) if (Array.isArray(q)) add(q[0], q[1]);
  }
  for (const e of projeto.desenho || []) {
    for (const pr of e.prims || []) {
      if (pr.t === "poly") for (const q of pr.pts || []) add(q[0], q[1]);
      else if (pr.t === "circle") { add(pr.c[0] - pr.r, pr.c[1] - pr.r); add(pr.c[0] + pr.r, pr.c[1] + pr.r); }
      else if (pr.t === "point" || pr.t === "text") add(pr.p[0], pr.p[1]);
      else if (pr.t === "hatch") for (const loop of pr.loops || []) for (const q of loop) add(q[0], q[1]);
    }
    if (Array.isArray(e.insercao)) add(e.insercao[0], e.insercao[1]);
  }
  if (!Number.isFinite(minx)) return null;
  return { minx, maxx, miny, maxy };
}

/* Detecta se as coordenadas do desenho ja parecem estar em UTM (metros) e
   sugere zona/hemisferio para a caixa de georreferenciamento. */
export function detectarGeo(projeto) {
  const b = bboxDesenho(projeto);
  if (!b) return { utm: false, bbox: null, centro: null, sugestao: { zona: 24, hemisferio: "S" } };
  const cx = (b.minx + b.maxx) / 2, cy = (b.miny + b.maxy) / 2;
  const utmLike = b.minx > 100000 && b.maxx < 900000 && b.miny > 100000 && b.maxy < 10000000;
  const hemisferio = cy > 5000000 ? "S" : "S";
  return {
    utm: utmLike,
    bbox: b,
    centro: [cx, cy],
    sugestao: { zona: 24, hemisferio, baseLocalX: 0, baseLocalY: 0, baseUtmX: 0, baseUtmY: 0, escala: 1, rotacao: 0 },
  };
}
