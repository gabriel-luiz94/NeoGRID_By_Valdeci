/* Leitura/escrita DXF do Pre-processador eProject -> CadSuite (porte de
   core/dxf_reader.py, core/blocos.py e core/dxf_writer.py). Sem dependencias. */

import BLOCOS_DXF from "./blocos-template-dxf.js";
import { anotacaoPoste, ANOT, anotacaoCabo, contextoAnotacoesCabos, ANOT_CABO } from "./anotacao.js";
import BLOCOS_CADSUITE from "./blocos-template.js";
import { normalizarEstilo, normalizarHalign, normalizarValign } from "./texto.js";
import { normalizarCor, trueColorParaHex } from "./cores.js";

const ACI = {
  1: "#ff6b6b", 2: "#ffd166", 3: "#4ade80", 4: "#22d3ee", 5: "#60a5fa",
  6: "#e879f9", 7: "#e6edf5", 8: "#8b9cb0", 9: "#cbd5e1", 10: "#ef4444",
  11: "#f97316", 12: "#f59e0b", 13: "#84cc16", 14: "#10b981", 15: "#06b6d4",
  16: "#3b82f6", 17: "#8b5cf6", 18: "#ec4899", 19: "#a3a3a3",
  250: "#4b5563", 251: "#6b7280", 252: "#9ca3af", 253: "#d1d5db", 254: "#e5e7eb", 255: "#f9fafb",
};
function corAci(aci) {
  if (ACI[aci]) return ACI[aci];
  return `hsl(${(aci * 47) % 360} 70% 68%)`;
}
/* Cor 7 do AutoCAD: branca no fundo escuro, preta no fundo claro. */
export function corAciAdaptativa(aci, fundoClaro) {
  const c = Number(aci) || 7;
  if (c === 7) return fundoClaro ? "#0b0d12" : "#f8fafc";
  return corAci(c);
}
const r4 = (v) => Math.round(v * 10000) / 10000;
const r2 = (v) => Math.round(v * 100) / 100;

/* --------------------------------------------------------------- pares ---- */
export function paresDxf(texto) {
  const linhas = String(texto || "").split(/\r?\n/);
  const out = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    const code = parseInt(linhas[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    out.push([code, linhas[i + 1].trim()]);
  }
  return out;
}

function lerSecoes(pares) {
  const secs = {};
  let cur = null, i = 0;
  while (i < pares.length) {
    const [c, v] = pares[i];
    if (c === 0 && v === "SECTION") {
      cur = pares[i + 1] ? pares[i + 1][1] : null;
      if (cur && !secs[cur]) secs[cur] = [];
      i += 2; continue;
    }
    if (c === 0 && v === "ENDSEC") { cur = null; i++; continue; }
    if (!cur) { i++; continue; }
    if (c === 0) {
      const rec = { type: v, g: [] };
      i++;
      while (i < pares.length && pares[i][0] !== 0) { rec.g.push(pares[i]); i++; }
      secs[cur].push(rec);
      continue;
    }
    i++;
  }
  return secs;
}

const g1 = (rec, code, def = "") => {
  const hit = rec.g.find((p) => p[0] === code);
  return hit ? hit[1] : def;
};
const gAll = (rec, code) => rec.g.filter((p) => p[0] === code).map((p) => p[1]);
const gn = (rec, code, def = 0) => {
  const v = parseFloat(g1(rec, code, ""));
  return Number.isFinite(v) ? v : def;
};

function xdataCadsuite(rec) {
  const out = {};
  let dentro = false;
  const vals = [];
  for (const [c, v] of rec.g) {
    if (c === 1001) {
      dentro = v.toUpperCase() === "CADSUITE";
      if (dentro) vals.length = 0;
      continue;
    }
    if (dentro && c === 1000) vals.push(v);
    else if (dentro && c !== 1000) dentro = false;
  }
  for (let i = 0; i + 1 < vals.length; i += 2) out[vals[i].toUpperCase()] = vals[i + 1];
  return out;
}

/* ------------------------------------------------------------- cores ------ */
function aciDe(rec, layers, herdadaAci) {
  let c = parseInt(g1(rec, 62, "256"), 10);
  if (!Number.isFinite(c)) c = 256;
  if (c === 0) c = herdadaAci && herdadaAci > 0 && herdadaAci < 256 ? herdadaAci : 7;
  else if (c === 256) {
    const lay = g1(rec, 8, "0");
    const lc = layers.get(lay);
    c = lc && lc !== 0 && lc !== 256 ? lc : 7;
  }
  if (c < 0) c = 7;
  if (c <= 0 || c === 256) c = 7;
  return c;
}
function corDe(rec, layers, herdadaAci) {
  return corAci(aciDe(rec, layers, herdadaAci));
}
function ltDe(rec, layersLt, herdadaLt) {
  let lt = String(g1(rec, 6, "") || "").trim();
  const up = lt.toUpperCase();
  if (!lt || up === "BYLAYER") {
    const lay = g1(rec, 8, "0");
    lt = (layersLt && layersLt.get(lay)) || "CONTINUOUS";
  } else if (up === "BYBLOCK") {
    lt = herdadaLt || "CONTINUOUS";
  }
  return String(lt || "CONTINUOUS").toUpperCase();
}

/* --------------------------------------------------- blocos -> primitivas -- */
function transformarPrim(pr, fn) {
  if (pr.t === "poly") {
    pr.pts = pr.pts.map(([x, y]) => {
      const r = fn(x, y);
      return Array.isArray(r) ? r : r.p;
    });
  } else if (pr.t === "hatch") {
    let drot = 0, esc = 1;
    pr.loops = (pr.loops || []).map((loop) => loop.map(([x, y]) => {
      const r = fn(x, y);
      if (r && !Array.isArray(r)) { drot = r.drot || 0; esc = r.s || 1; }
      return Array.isArray(r) ? r : r.p;
    }));
    for (const pl of pr.lines || []) {
      const rb = fn(pl.base[0], pl.base[1]);
      pl.base = Array.isArray(rb) ? rb : rb.p;
      if (rb && !Array.isArray(rb)) { drot = rb.drot || drot; esc = rb.s || esc; }
      pl.angle = (Number(pl.angle) || 0);
      if (drot) pl.angle += drot;
      const ca = Math.cos((drot * Math.PI) / 180), sa = Math.sin((drot * Math.PI) / 180);
      const ox = (Number(pl.offset[0]) || 0) * esc, oy = (Number(pl.offset[1]) || 0) * esc;
      pl.offset = [ox * ca - oy * sa, ox * sa + oy * ca];
    }
  } else if (pr.t === "circle") {
    const c = fn(pr.c[0], pr.c[1]);
    pr.c = c.p; pr.r = c.r != null ? c.r : pr.r;
  } else if (pr.t === "point") {
    const c = fn(pr.p[0], pr.p[1]);
    pr.p = c.p;
  } else if (pr.t === "text") {
    const p = fn(pr.p[0], pr.p[1]);
    pr.p = p.p; pr.rot = (pr.rot || 0) + (p.drot || 0); pr.h = pr.h * (p.s || 1);
  }
  return pr;
}

function arcPontos(cx, cy, r, a0, a1) {
  let ini = a0, fim = a1;
  while (fim < ini) fim += 360;
  const span = fim - ini;
  const passos = Math.max(4, Math.ceil(span / 12));
  const pts = [];
  for (let i = 0; i <= passos; i++) {
    const a = ((ini + (span * i) / passos) * Math.PI) / 180;
    pts.push([r4(cx + Math.cos(a) * r), r4(cy + Math.sin(a) * r)]);
  }
  return pts;
}

function bulgePontos(p1, p2, b) {
  if (!b) return [p2];
  const theta = 4 * Math.atan(b);
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
  const c = Math.hypot(dx, dy);
  if (c < 1e-12) return [p2];
  const h = c / (2 * Math.tan(theta / 2));
  const mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
  const cx = mx + (-dy / c) * h, cy = my + (dx / c) * h;
  const r = Math.hypot(p1[0] - cx, p1[1] - cy);
  const a0 = Math.atan2(p1[1] - cy, p1[0] - cx);
  const passos = Math.max(4, Math.ceil(Math.abs(theta) / (Math.PI / 12)));
  const pts = [];
  for (let i = 1; i <= passos; i++) {
    const a = a0 + (theta * i) / passos;
    pts.push([r4(cx + Math.cos(a) * r), r4(cy + Math.sin(a) * r)]);
  }
  return pts;
}

function pontosDePolilinha(verts, fechada, comBulge) {
  const poly = [];
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    poly.push([r4(a.x), r4(a.y)]);
    const b = verts[(i + 1) % verts.length];
    if (i === verts.length - 1 && !fechada) break;
    if (comBulge && a.b) {
      for (const q of bulgePontos([a.x, a.y], [b.x, b.y], a.b)) poly.push([r4(q[0]), r4(q[1])]);
    }
  }
  if (fechada && poly.length > 1 && poly[0][0] === poly[poly.length - 1][0] && poly[0][1] === poly[poly.length - 1][1]) poly.pop();
  return poly;
}

function polysHatch(rec, aci, lt, cor) {
  const g = rec.g;
  const loops = [];
  let i = 0;
  while (i < g.length && g[i][0] !== 91) i++;
  if (i >= g.length) return [];
  const npaths = parseInt(g[i][1], 10) || 0;
  i++;
  for (let pth = 0; pth < npaths && i < g.length; pth++) {
    while (i < g.length && g[i][0] !== 92) i++;
    if (i >= g.length) break;
    const flags = parseInt(g[i][1], 10) || 0;
    i++;
    let pts = [];
    if ((flags & 2) !== 0) {
      let k = i, bu = 0, fechada = 1;
      while (k < g.length && g[k][0] !== 93) {
        if (g[k][0] === 72) bu = parseInt(g[k][1], 10) || 0;
        else if (g[k][0] === 73) fechada = parseInt(g[k][1], 10) || 0;
        k++;
      }
      if (k >= g.length) break;
      const n = parseInt(g[k][1], 10) || 0;
      k++;
      // Vertices da polilinha da fronteira: cada vertice comeca em 10 (x) e
      // pode trazer 20 (y) e 42 (bulge). Para exatamente no enesimo vertice
      // para nao capturar os pontos de amostragem (98/10/20) do padrao.
      const verts = [];
      while (k < g.length && verts.length < n) {
        const [c, v] = g[k];
        if (c === 10) {
          const vert = { x: parseFloat(v) || 0, y: 0, b: 0 };
          k++;
          while (k < g.length) {
            const c2 = g[k][0];
            if (c2 === 20) { vert.y = parseFloat(g[k][1]) || 0; k++; }
            else if (c2 === 42) { vert.b = parseFloat(g[k][1]) || 0; k++; }
            else break;
          }
          verts.push(vert);
        } else if (c === 0) {
          break;
        } else {
          k++;
        }
      }
      i = k;
      if (verts.length >= 3) pts = pontosDePolilinha(verts, !!fechada, !!bu);
    } else {
      let k = i;
      while (k < g.length && g[k][0] !== 93) k++;
      if (k >= g.length) break;
      const ne = parseInt(g[k][1], 10) || 0;
      k++;
      let edges = 0;
      while (k < g.length && edges < ne) {
        if (g[k][0] !== 72) { k++; continue; }
        const et = parseInt(g[k][1], 10);
        k++;
        if (et === 1) {
          let x1 = 0, y1 = 0, x2 = 0, y2 = 0;
          while (k < g.length && g[k][0] !== 72 && g[k][0] !== 97 && g[k][0] !== 92) {
            const [c, v] = g[k];
            if (c === 10) x1 = parseFloat(v);
            else if (c === 20) y1 = parseFloat(v);
            else if (c === 11) x2 = parseFloat(v);
            else if (c === 21) y2 = parseFloat(v);
            k++;
          }
          if (!pts.length) pts.push([r4(x1), r4(y1)]);
          pts.push([r4(x2), r4(y2)]);
          edges++;
        } else if (et === 2) {
          let cx = 0, cy = 0, rr = 0, a0 = 0, a1 = 0, ccw = 1;
          const k0 = k;
          while (k < g.length && g[k][0] !== 72 && g[k][0] !== 97 && g[k][0] !== 92) {
            const [c, v] = g[k];
            if (c === 10) cx = parseFloat(v);
            else if (c === 20) cy = parseFloat(v);
            else if (c === 40) rr = parseFloat(v);
            else if (c === 50) a0 = parseFloat(v);
            else if (c === 51) a1 = parseFloat(v);
            else if (c === 73) ccw = parseInt(v, 10);
            k++;
          }
          if (rr > 0) {
            let ap = ccw === 0 ? arcPontos(cx, cy, rr, a1, a0).reverse() : arcPontos(cx, cy, rr, a0, a1);
            if (pts.length && ap.length > 1) {
              const last = pts[pts.length - 1];
              if (Math.abs(last[0] - ap[0][0]) < 1e-4 && Math.abs(last[1] - ap[0][1]) < 1e-4) ap = ap.slice(1);
            }
            for (const q of ap) pts.push(q);
          }
          edges++;
          if (k === k0) k++;
        } else {
          while (k < g.length && g[k][0] !== 72 && g[k][0] !== 97 && g[k][0] !== 92) k++;
          edges++;
        }
      }
      i = k;
    }
    if (pts.length >= 3) loops.push(pts);
  }
  if (!loops.length) return [];
  const patName = String(g1(rec, 2, "")).trim().toUpperCase();
  const solid = (parseInt(g1(rec, 70, "0"), 10) & 1) !== 0 || patName === "SOLID";
  let angleBase = parseFloat(g1(rec, 52, "0")) || 0;
  const patScale = parseFloat(g1(rec, 41, "1")) || 1;
  let pi = -1;
  for (let k = g.length - 1; k >= 0; k--) if (g[k][0] === 78) { pi = k; break; }
  const lines = [];
  if (pi >= 0) {
    const starts = [];
    for (let k = pi + 1; k < g.length; k++) if (g[k][0] === 53) starts.push(k);
    for (let si = 0; si < starts.length; si++) {
      const a = starts[si], b = si + 1 < starts.length ? starts[si + 1] : g.length;
      const pl = { angle: 0, base: [0, 0], offset: [0, 0], dashes: [] };
      for (let k = a; k < b; k++) {
        const c = g[k][0], v = g[k][1];
        if (c === 53) pl.angle = parseFloat(v) || 0;
        else if (c === 43) pl.base[0] = parseFloat(v) || 0;
        else if (c === 44) pl.base[1] = parseFloat(v) || 0;
        else if (c === 45) pl.offset[0] = parseFloat(v) || 0;
        else if (c === 46) pl.offset[1] = parseFloat(v) || 0;
        else if (c === 49) pl.dashes.push(parseFloat(v) || 0);
        else if (c === 1001) break;
      }
      lines.push(pl);
    }
  }
  return [{
    t: "hatch", loops, solid, patternName: patName, angle: angleBase, scale: patScale,
    lines, fill: solid, aci, color: cor, lt,
  }];
}

function alinhamentoTexto(rec) {
  if (rec.type === "MTEXT") {
    const att = parseInt(g1(rec, 71, "1"), 10) || 1;
    const col = (att - 1) % 3;
    const row = Math.floor((att - 1) / 3);
    return {
      halign: col === 1 ? "center" : col === 2 ? "right" : "left",
      valign: row === 0 ? "top" : row === 1 ? "middle" : "bottom",
    };
  }
  const ha = parseInt(g1(rec, 72, "0"), 10) || 0;
  const va = parseInt(g1(rec, 73, "0"), 10) || 0;
  return {
    halign: (ha === 1 || ha === 4) ? "center" : ha === 2 ? "right" : "left",
    valign: (va === 1 || va === 2) ? "bottom" : va === 3 ? "middle" : (ha !== 0 ? "middle" : "alphabetic"),
  };
}

function primsDeRecs(recs, defs, layers, layersLt, depth = 0, herdadaAci = null, herdadaLt = null, out = []) {
  if (depth > 5 || out.length > 6000) return out;
  for (let idx = 0; idx < recs.length; idx++) {
    const rec = recs[idx];
    const t = rec.type;
    if (t === "ENDBLK" || t === "SEQEND" || t === "ATTDEF" || t === "ATTRIB") continue;
    const aci = aciDe(rec, layers, herdadaAci);
    const lt = ltDe(rec, layersLt, herdadaLt);
    const ltS = gn(rec, 48, 1) || 1;
    const cor = corAci(aci);
    const tcRaw = parseInt(g1(rec, 420, ""), 10);
    const extraCor = Number.isFinite(tcRaw) ? { trueColor: tcRaw, rgb: trueColorParaHex(tcRaw) } : {};
    if (t === "INSERT") {
      const nome = g1(rec, 2, "");
      const filhos = defs.get(nome);
      if (!filhos) continue;
      const x = gn(rec, 10), y = gn(rec, 20);
      const sx = gn(rec, 41, 1) || 1, sy = gn(rec, 42, 1) || 1;
      const rotDeg = gn(rec, 50);
      const rot = (rotDeg * Math.PI) / 180;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const base = Array.isArray(filhos._base) ? filhos._base : [0, 0];
      const baseX = base[0] || 0, baseY = base[1] || 0;
      const sub = primsDeRecs(filhos, defs, layers, layersLt, depth + 1, aci, lt, []);
      const avg = (Math.abs(sx) + Math.abs(sy)) / 2;
      for (const pr of sub) {
        out.push(transformarPrim(pr, (lx, ly) => {
          const ax = (lx - baseX) * sx, ay = (ly - baseY) * sy;
          const px = x + ax * cos - ay * sin, py = y + ax * sin + ay * cos;
          return { p: [r4(px), r4(py)], r: Math.abs((pr.r || 0) * avg), drot: rotDeg, s: avg };
        }));
      }
      continue;
    }
    if (t === "LINE") {
      out.push({ t: "poly", pts: [[r4(gn(rec, 10)), r4(gn(rec, 20))], [r4(gn(rec, 11)), r4(gn(rec, 21))]],
        closed: false, fill: false, aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "LWPOLYLINE") {
      const pts = [];
      let cur = null;
      const fechada = (parseInt(g1(rec, 70, "0"), 10) & 1) !== 0;
      for (const [c, v] of rec.g) {
        if (c === 10) { cur = { x: parseFloat(v), y: 0, b: 0 }; pts.push(cur); }
        else if (c === 20 && cur) cur.y = parseFloat(v);
        else if (c === 42 && cur) cur.b = parseFloat(v);
      }
      if (pts.length < 2) continue;
      out.push({ t: "poly", pts: pontosDePolilinha(pts, fechada, true), closed: fechada, fill: false, aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "POLYLINE") {
      const fechada = (parseInt(g1(rec, 70, "0"), 10) & 1) !== 0;
      const vs = [];
      let j = idx + 1;
      while (j < recs.length && recs[j].type === "VERTEX") {
        vs.push({ x: gn(recs[j], 10), y: gn(recs[j], 20), b: gn(recs[j], 42) });
        j++;
      }
      idx = j;
      if (vs.length >= 2) {
        out.push({ t: "poly", pts: pontosDePolilinha(vs, fechada, true), closed: fechada, fill: false, aci, lt, ltS, color: cor, ...extraCor });
      }
    } else if (t === "CIRCLE") {
      out.push({ t: "circle", c: [r4(gn(rec, 10)), r4(gn(rec, 20))], r: r4(gn(rec, 40)),
        fill: false, aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "ARC") {
      const pts = arcPontos(gn(rec, 10), gn(rec, 20), gn(rec, 40), gn(rec, 50), gn(rec, 51));
      out.push({ t: "poly", pts, closed: false, fill: false, aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "ELLIPSE") {
      const cx = gn(rec, 10), cy = gn(rec, 20);
      const mx = gn(rec, 11), my = gn(rec, 21);
      const ratio = gn(rec, 40, 1);
      const a = Math.hypot(mx, my), rot = Math.atan2(my, mx);
      const b = a * ratio;
      const pts = [];
      for (let i = 0; i < 32; i++) {
        const ang = (i / 32) * Math.PI * 2;
        const lx = Math.cos(ang) * a, ly = Math.sin(ang) * b;
        pts.push([r4(cx + lx * Math.cos(rot) - ly * Math.sin(rot)), r4(cy + lx * Math.sin(rot) + ly * Math.cos(rot))]);
      }
      out.push({ t: "poly", pts, closed: true, fill: false, aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "SOLID" || t === "TRACE" || t === "3DFACE") {
      // SOLID/TRACE usa ordem 10,11,13,12 (a Z de 10,11,12,13 formaria bowtie).
      const seq = t === "3DFACE" || g1(rec, 13, "") === ""
        ? [[10, 20], [11, 21], [12, 22], [13, 23]]
        : [[10, 20], [11, 21], [13, 23], [12, 22]];
      const pts = [];
      for (const [cx, cy] of seq) {
        const x = g1(rec, cx, "");
        if (x === "") continue;
        const p = [r4(gn(rec, cx)), r4(gn(rec, cy))];
        if (!pts.some((q) => q[0] === p[0] && q[1] === p[1])) pts.push(p);
      }
      if (pts.length >= 3) out.push({ t: "poly", pts, closed: true, fill: true, aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "POINT") {
      out.push({ t: "point", p: [r4(gn(rec, 10)), r4(gn(rec, 20))], aci, lt, ltS, color: cor, ...extraCor });
    } else if (t === "HATCH") {
      for (const hp of polysHatch(rec, aci, lt, cor)) { hp.ltS = ltS; Object.assign(hp, extraCor); out.push(hp); }
    } else if (t === "TEXT" || t === "MTEXT" || t === "ATTRIB") {
      const txt = textoDeRec(rec);
      if (txt) {
        const h = gn(rec, 40, 0.5) || 0.5;
        const al = alinhamentoTexto(rec);
        out.push({ t: "text", p: [r4(gn(rec, 10)), r4(gn(rec, 20))], h: r4(h),
          rot: r2(gn(rec, 50)), txt, aci, lt, ltS, color: cor, ...extraCor, halign: al.halign, valign: al.valign,
          style: g1(rec, 7, "STANDARD") || "STANDARD" });
      }
    }
  }
  return out;
}

function textoDeRec(rec) {
  if (rec.type === "MTEXT") {
    let s = g1(rec, 1, "") + gAll(rec, 3).join("");
    // Mantem as quebras de linha do MTEXT (\P) para o canvas e o DXF desenharem
    // cada paragrafo na sua linha (bolha/ramais com mais de uma linha).
    return s.replace(/\\P/g, "\n").replace(/\\~/g, " ")
      .replace(/\\[A-Za-z][^;]*;/g, "").replace(/[{}]/g, "")
      .replace(/[ \t]+\n/g, "\n").trim();
  }
  return String(g1(rec, 1, "") || "").trim();
}

function bboxPrims(prims) {
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const p of prims) {
    if (p.t === "poly") {
      for (const [x, y] of p.pts) {
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
      }
    } else if (p.t === "circle") {
      minx = Math.min(minx, p.c[0] - p.r); maxx = Math.max(maxx, p.c[0] + p.r);
      miny = Math.min(miny, p.c[1] - p.r); maxy = Math.max(maxy, p.c[1] + p.r);
    } else if (p.t === "point") {
      minx = Math.min(minx, p.p[0]); maxx = Math.max(maxx, p.p[0]);
      miny = Math.min(miny, p.p[1]); maxy = Math.max(maxy, p.p[1]);
    } else if (p.t === "hatch") {
      for (const loop of p.loops || []) for (const [x, y] of loop) {
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
      }
    } else if (p.t === "text") {
      minx = Math.min(minx, p.p[0]); maxx = Math.max(maxx, p.p[0] + Math.max(0.5, p.h * 0.6 * p.txt.length));
      miny = Math.min(miny, p.p[1]); maxy = Math.max(maxy, p.p[1] + p.h);
    }
  }
  if (!Number.isFinite(minx)) return null;
  return [r4(minx), r4(miny), r4(maxx), r4(maxy)];
}

function extrairBlocosGeometria(defs, nomes, layers, layersLt) {
  const out = {};
  for (const nome of nomes) {
    const recs = defs.get(nome);
    if (!recs) { out[nome] = { prims: [], bbox: null }; continue; }
    const prims = primsDeRecs(recs, defs, layers, layersLt, 0, null, null, []);
    out[nome] = { prims, bbox: bboxPrims(prims) };
  }
  return out;
}

function extrairDesenho(entities, defs, layers, layersLt) {
  const out = [];
  for (const rec of entities) {
    const camada = g1(rec, 8, "0");
    const prims = [];
    primsDeRecs([rec], defs, layers, layersLt, 0, null, null, prims);
    if (!prims.length) continue;
    const xd = xdataCadsuite(rec);
    out.push({
      tipo: rec.type,
      camada,
      bloco: rec.type === "INSERT" ? g1(rec, 2, "") : "",
      insercao: rec.type === "INSERT" ? [r4(gn(rec, 10)), r4(gn(rec, 20))] : null,
      papel: String(xd.PAPEL || "").toUpperCase(),
      elemento: String(xd.ELEMENTO || "").toUpperCase(),
      guid: String(xd.GUID || ""),
      idXdata: String(xd.ID || ""),
      prims,
    });
  }
  return out;
}

function bboxEnt(ent) {
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") {
      for (const q of pr.pts || []) {
        if (q[0] < minx) minx = q[0]; if (q[0] > maxx) maxx = q[0];
        if (q[1] < miny) miny = q[1]; if (q[1] > maxy) maxy = q[1];
      }
    } else if (pr.t === "circle") {
      minx = Math.min(minx, pr.c[0] - pr.r); maxx = Math.max(maxx, pr.c[0] + pr.r);
      miny = Math.min(miny, pr.c[1] - pr.r); maxy = Math.max(maxy, pr.c[1] + pr.r);
    } else if (pr.t === "point") {
      minx = Math.min(minx, pr.p[0]); maxx = Math.max(maxx, pr.p[0]);
      miny = Math.min(miny, pr.p[1]); maxy = Math.max(maxy, pr.p[1]);
    } else if (pr.t === "hatch") {
      for (const loop of pr.loops || []) for (const q of loop) {
        if (q[0] < minx) minx = q[0]; if (q[0] > maxx) maxx = q[0];
        if (q[1] < miny) miny = q[1]; if (q[1] > maxy) maxy = q[1];
      }
    } else if (pr.t === "text") {
      const linhas = String(pr.txt || "").split(/\r?\n/);
      const maxLen = Math.max(1, ...linhas.map((l) => l.length));
      const w = Math.max(pr.h || 0.5, maxLen * (pr.h || 0.5) * 0.62);
      const hTxt = pr.h || 0.5;
      const hBloco = (linhas.length - 1) * hTxt * 1.35 + hTxt;
      minx = Math.min(minx, pr.p[0]); maxx = Math.max(maxx, pr.p[0] + w);
      miny = Math.min(miny, pr.p[1]); maxy = Math.max(maxy, pr.p[1] + hBloco);
    }
  }
  if (!Number.isFinite(minx)) return null;
  return [r4(minx), r4(miny), r4(maxx), r4(maxy)];
}

/* ---------------------------------------------------------- leitura ------- */
function numeroPonto(txt) {
  let s = String(txt || "").trim().toUpperCase();
  if (!s) return 0;
  s = s.replace(/^(F\.?\s*P\.?|P)\s*/, "");
  const m = s.match(/^(\d+)/);
  return m && parseInt(m[1], 10) > 0 ? parseInt(m[1], 10) : 0;
}
function operacaoDaCamada(nome) {
  const n = String(nome || "").toUpperCase();
  if (n.includes("INSTAL")) return "Instalando";
  if (n.includes("SUBSTIT")) return "Substituindo";
  if (n.includes("REMOV")) return "Removendo";
  if (n.includes("MANTER") || n.includes("EXIST")) return "Existente";
  return null;
}
function redeDaCamada(nome) {
  const n = String(nome || "").toUpperCase();
  if (n.includes("U.M") || n.includes("USO MUTUO")) return "UM";
  if (n.includes("SECUND")) return "BT";
  if (n.includes("PRIM")) return "MT";
  if (n.includes("REDE_MT") || n.endsWith("_MT") || n === "REDE MT") return "MT";
  if (n.includes("REDE_BT") || n.endsWith("_BT") || n === "REDE BT") return "BT";
  return null;
}
export function ehCamadaRede(nome) {
  const n = String(nome || "").toUpperCase().trim();
  if (n.startsWith("CS_") || n.startsWith("POSTE")) return false;
  if (!n.includes("REDE")) return false;
  return operacaoDaCamada(n) !== null || redeDaCamada(n) !== null;
}
function operacaoDoBloco(nome) {
  const n = String(nome || "").toUpperCase();
  if (n.includes("RETIRAR") || n.includes("REMOV")) return "Remover";
  if (n.includes("EXISTENT")) return "Manter";
  return "Instalar";
}
function tipoDoBloco(nome) {
  const n = String(nome || "").toUpperCase();
  if (n.includes("FIBRA") || n.includes("_FV")) return "Fibra";
  if (n.includes("CIRCULAR")) return "Circular";
  return "DT";
}
function scoreBloco(nome) {
  const n = String(nome || "").toUpperCase();
  if (n.includes("PROJETAD")) return 0;
  if (n.includes("EXISTENT")) return 1;
  if (n.includes("RETIRAR") || n.includes("REMOV")) return 2;
  return 3;
}
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
function parseEtiquetaCabo(texto) {
  const t = String(texto || "").replace(/\\P/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const m = t.match(/^\s*(\d+(?:[.,]\d+)?)\s*m\b\s*(.*)$/i);
  if (!m) return null;
  const metros = Math.floor(parseFloat(m[1].replace(",", ".")) + 0.5);
  const rm = m[2].match(/^(MT|BT)\s+([A-Za-z0-9/]+)\s*#\s*(\S+)/i);
  if (!rm) return null;
  return { rede: rm[1].toUpperCase(), fases: rm[2].toUpperCase(), condutor: rm[3], metros };
}
function segmentoDeRec(rec) {
  const t = rec.type;
  if (t === "LINE") {
    return { ini: [gn(rec, 10), gn(rec, 20)], fim: [gn(rec, 11), gn(rec, 21)] };
  }
  if (t === "LWPOLYLINE") {
    const fechada = (parseInt(g1(rec, 70, "0"), 10) & 1) !== 0;
    if (fechada) return null;
    const xs = [], ys = [];
    for (const [c, v] of rec.g) {
      if (c === 10) xs.push(parseFloat(v));
      else if (c === 20) ys.push(parseFloat(v));
    }
    if (xs.length !== 2 || ys.length !== 2) return null;
    return { ini: [xs[0], ys[0]], fim: [xs[1], ys[1]] };
  }
  return null;
}

function separarItensXdata(txt) {
  return String(txt || "").replace(/\\P/gi, "\n").split(/[,;\r\n\t]+/).map((s) => s.trim()).filter(Boolean);
}
function unicosXdata(lista) {
  const out = [], vistos = new Set();
  for (const item of lista || []) {
    const t = String(item || "").trim();
    if (!t) continue;
    const k = t.toUpperCase();
    if (vistos.has(k)) continue;
    vistos.add(k); out.push(t);
  }
  return out;
}
function lerCodigoPosteXdata(txt) {
  const s = String(txt || "").trim().toUpperCase();
  if (!s) return null;
  let m = s.match(/^(\d{1,2})\s*\/\s*(\d{1,4})\s*(D|R|FV)?$/);
  if (m) {
    const h = parseInt(m[1], 10);
    if (!(h >= 5 && h <= 14)) return null;
    return { altura: h, esforco: m[2].replace(/^0+/, "") || "0", sufixo: m[3] || "" };
  }
  m = s.match(/^(\d{2,6})\s*(D|R|FV)?$/);
  if (!m) return null;
  const digitos = m[1];
  for (let len = Math.min(2, digitos.length); len >= 1; len--) {
    const h = parseInt(digitos.slice(0, len), 10);
    if (!(h >= 5 && h <= 14)) continue;
    const esf = digitos.slice(len).replace(/^0+/, "") || "0";
    return { altura: h, esforco: esf, sufixo: m[2] || "" };
  }
  return null;
}
function dadosXdataPoste(xd) {
  const operacao = operacaoXdataPoste(xd.OPERACAO || "", xd.BLOCO || "");
  const itens = separarItensXdata(xd.ESTRUTURAS);
  let codigo = null;
  for (let i = 0; i < Math.min(itens.length, 3); i++) {
    const c = lerCodigoPosteXdata(itens[i]);
    if (c) { codigo = c; itens.splice(i, 1); break; }
  }
  const altura = codigo ? codigo.altura : (parseInt(xd.ALTURA, 10) > 0 ? parseInt(xd.ALTURA, 10) : 12);
  const esforco = codigo ? codigo.esforco : (String(xd.ESFORCO || "").trim() || "600");
  const sufixoTipo = (codigo && codigo.sufixo) || String(xd.TIPO || "").trim() || "D";
  const tipo = tipoXdata(sufixoTipo);
  const instalar = unicosXdata(separarItensXdata(xd.ESTRUTURA_INSTALAR));
  const remover = unicosXdata(separarItensXdata(xd.ESTRUTURAS_REMOVER).concat(separarItensXdata(xd.ESTRUTURA_REMOVER)));
  const barramento = String(xd.BARRAMENTO || "").trim();
  const ramais = String(xd.RAMAIS || "").replace(/\\P/gi, "\n").trim();
  // Realocacao de estruturas: REALOCAR/ESTRUTURAS_REALOCA (recebe as
  // realocadas) e REALOCAR_REMOVER/ESTRUTURAS_REALOCAR_REMOVER (retira).
  const ligado = (v) => ["1", "S", "SIM", "TRUE", "VERDADEIRO"].includes(String(v || "").trim().toUpperCase());
  const estruturasRealoca = unicosXdata(separarItensXdata(xd.ESTRUTURAS_REALOCA));
  const estruturasRealocarRemover = unicosXdata(separarItensXdata(xd.ESTRUTURAS_REALOCAR_REMOVER));
  const extraRealoca = {
    realocar: ligado(xd.REALOCAR) || estruturasRealoca.length > 0,
    estruturasRealoca,
    realocarRemover: ligado(xd.REALOCAR_REMOVER) || estruturasRealocarRemover.length > 0,
    estruturasRealocarRemover,
  };
  if (operacao === "Instalar" || operacao === "Substituir") {
    return {
      operacao, tipo, altura, esforco, barramento, ramais, ...extraRealoca,
      estruturasManter: [], estruturasInstalar: unicosXdata(itens.concat(instalar)), estruturasRemover: remover,
    };
  }
  if (operacao === "Remover") {
    return {
      operacao, tipo, altura, esforco, barramento, ramais, ...extraRealoca,
      estruturasManter: [], estruturasInstalar: instalar,
      estruturasRemover: unicosXdata(remover.concat(itens)),
    };
  }
  const instSet = new Set(instalar.map((s) => s.toUpperCase()));
  const remSet = new Set(remover.map((s) => s.toUpperCase()));
  const manter = unicosXdata(itens.filter((s) => !instSet.has(s.toUpperCase()) && !remSet.has(s.toUpperCase())));
  return {
    operacao, tipo, altura, esforco, barramento, ramais, ...extraRealoca,
    estruturasManter: manter, estruturasInstalar: instalar, estruturasRemover: remover,
  };
}

export function lerDxf(texto, opcoes = {}) {
  const toleranciaPoste = opcoes.toleranciaPoste ?? 5.0;
  const pares = paresDxf(texto);
  const secs = lerSecoes(pares);
  const res = {
    blocos: [], cabos: [], blocosGeometria: {}, camadasRede: [],
    temXdataCadsuite: false, cabosDxfSemPoste: 0, cabosUmIgnorados: 0,
    pontosSemTipo: [], avisos: [],
  };

  // camadas (cor ACI + linetype) e definicoes de linetype (padroes 49/74)
  const layers = new Map();
  const layersLt = new Map();
  const ltDefs = { CERCA: { pattern: [1.20, -0.13, 0, -0.13], complex: true, marker: "X", markerScale: 0.25 } };
  for (const rec of secs.TABLES || []) {
    if (rec.type === "LAYER") {
      const nome = g1(rec, 2, "");
      const cor = Math.abs(parseInt(g1(rec, 62, "7"), 10)) || 7;
      if (nome) {
        layers.set(nome, cor);
        layersLt.set(nome, g1(rec, 6, "CONTINUOUS") || "CONTINUOUS");
      }
    } else if (rec.type === "LTYPE") {
      const nome = String(g1(rec, 2, "")).trim().toUpperCase();
      if (!nome || nome === "BYBLOCK" || nome === "BYLAYER") continue;
      if (nome === "CERCA") continue; // usa padrao CadSuite conhecido (complexo ----x----)
      const pat = [];
      let complex = false;
      for (const [c, v] of rec.g) {
        if (c === 49) pat.push(parseFloat(v) || 0);
        else if (c === 74 && parseInt(v, 10) !== 0) complex = true;
      }
      if (pat.length) ltDefs[nome] = { pattern: pat, complex };
    }
  }
  res.ltDefs = ltDefs;
  // definicoes de bloco (com ponto de base 10/20 do registro BLOCK)
  const defs = new Map();
  let atual = null;
  for (const rec of secs.BLOCKS || []) {
    if (rec.type === "BLOCK") {
      atual = { nome: g1(rec, 2, ""), recs: [], base: [gn(rec, 10, 0), gn(rec, 20, 0)] };
      if (atual.nome) {
        atual.recs._base = atual.base;
        defs.set(atual.nome, atual.recs);
      }
      continue;
    }
    if (rec.type === "ENDBLK") { atual = null; continue; }
    if (atual) atual.recs.push(rec);
  }
  const entities = secs.ENTITIES || [];
  // Desenho completo (todas as entidades do DXF) para o visualizador fiel.
  res.desenho = extrairDesenho(entities, defs, layers, layersLt);

  // Layouts (Model + papeis) para importar blocos de outro DWG/DXF.
  try {
    const layouts = [{ nome: "Model", bloco: "*Model_Space", desenho: res.desenho }];
    const blockRecPorHandle = new Map();
    for (const rec of secs.TABLES || []) {
      if (rec.type === "BLOCK_RECORD") {
        const h = String(g1(rec, 5, "") || "").trim().toUpperCase();
        const n = g1(rec, 2, "");
        if (h && n) blockRecPorHandle.set(h, n);
      }
    }
    const usados = new Set(["*Model_Space"]);
    for (const rec of secs.OBJECTS || []) {
      if (rec.type !== "LAYOUT") continue;
      const nomes = gAll(rec, 1).map((x) => String(x || "").trim()).filter(Boolean);
      const nome = nomes.length ? nomes[nomes.length - 1] : "";
      const has = gAll(rec, 330);
      const handleBloco = has.length ? String(has[has.length - 1] || "").trim().toUpperCase() : "";
      const bloco = blockRecPorHandle.get(handleBloco) || "";
      if (!nome || !bloco || usados.has(bloco)) continue;
      usados.add(bloco);
      const recs = defs.get(bloco);
      const des = recs && recs.length ? extrairDesenho(recs, defs, layers, layersLt) : [];
      layouts.push({ nome, bloco, desenho: des });
    }
    // Fallback: blocos de papel sem registro LAYOUT mapeavel.
    let i = 1;
    for (const [nomeBloco, recs] of defs) {
      if (usados.has(nomeBloco) || !/^\*Paper_Space/i.test(nomeBloco)) continue;
      const des = extrairDesenho(recs, defs, layers, layersLt);
      if (!des.length) continue;
      usados.add(nomeBloco);
      layouts.push({ nome: "Layout " + (i++), bloco: nomeBloco, desenho: des });
    }
    res.layouts = layouts;
  } catch (e) {
    res.layouts = [{ nome: "Model", bloco: "*Model_Space", desenho: res.desenho }];
  }

  // ---------- desenho ja convertido pelo CadSuite (XDATA) ----------
  const blocosCs = [], cabosCs = [];
  // Pre-scan: GUIDs de postes/cabos e quais GUIDs possuem anotacao desenhada.
  const posteGuidNum = new Map();
  const caboGuids = new Set();
  const anotPosteGuids = new Set();
  const anotCaboGuids = new Set();
  // "LINHA": guia/sublinhado/X da anotacao do poste no XDATA CadSuite.
  const PAPEIS_ANOT_POSTE = new Set(["ANOTACAO", "BOLHA", "GUIA", "LINHA", "PONTO", "DIVISOR"]);
  for (const rec of entities) {
    const xd = xdataCadsuite(rec);
    const papel = String(xd.PAPEL || "").toUpperCase();
    const guid = String(xd.GUID || "");
    const elem = String(xd.ELEMENTO || "").toUpperCase();
    if (!guid) continue;
    if (rec.type === "INSERT" && papel === "POSTE") {
      posteGuidNum.set(guid, numeroPonto(xd.ID || ""));
      continue;
    }
    if (papel === "CABO" && (rec.type === "LINE" || rec.type === "LWPOLYLINE")) {
      if (!elem || elem === "VAO") caboGuids.add(guid);
      continue;
    }
  }
  for (const rec of entities) {
    const xd = xdataCadsuite(rec);
    const papel = String(xd.PAPEL || "").toUpperCase();
    const guid = String(xd.GUID || "");
    const elem = String(xd.ELEMENTO || "").toUpperCase();
    if (!guid) continue;
    if (PAPEIS_ANOT_POSTE.has(papel) && posteGuidNum.has(guid)) { anotPosteGuids.add(guid); continue; }
    if (papel === "CABO" && caboGuids.has(guid)) {
      const ehLinhaVao = rec.type === "LINE" && elem === "VAO";
      const ehPolyVao = rec.type === "LWPOLYLINE" && elem === "VAO";
      if (!ehLinhaVao && !ehPolyVao) anotCaboGuids.add(guid);
    }
  }
  for (const rec of entities) {
    const xd = xdataCadsuite(rec);
    const papel = String(xd.PAPEL || "").toUpperCase();
    const guid = String(xd.GUID || "");
    const elem = String(xd.ELEMENTO || "").toUpperCase();
    if (rec.type === "INSERT" && papel === "POSTE") {
      const numero = numeroPonto(xd.ID || "");
      const info = dadosXdataPoste(xd);
      blocosCs.push({
        nome: g1(rec, 2, ""), x: gn(rec, 10), y: gn(rec, 20), rotacao: gn(rec, 50),
        numero, operacao: info.operacao, tipo: info.tipo,
        altura: info.altura, esforco: info.esforco,
        estruturasManter: info.estruturasManter, estruturasInstalar: info.estruturasInstalar,
        estruturasRemover: info.estruturasRemover,
        realocar: info.realocar, estruturasRealoca: info.estruturasRealoca,
        realocarRemover: info.realocarRemover, estruturasRealocarRemover: info.estruturasRealocarRemover,
        baterramento: info.barramento, ramais: info.ramais,
        escalaX: gn(rec, 41, 1) || 1, escalaY: gn(rec, 42, 1) || 1, daXdata: true,
        escalaAnotacao: parseFloat(xd.ESCALA_ANOTACAO || "1") || 1,
        guid, anotacaoOriginal: anotPosteGuids.has(guid),
      });
    } else if (papel === "CABO" && elem === "VAO" && (rec.type === "LINE" || rec.type === "LWPOLYLINE")) {
      const seg = segmentoDeRec(rec);
      if (!seg) continue;
      const redeTxt = String(xd.REDE || "MT").toUpperCase();
      const opTxt = String(xd.OPERACAO || "INSTALANDO").toUpperCase();
      const op = opTxt.includes("SUBSTIT") ? "Substituindo"
        : opTxt.includes("REMOV") ? "Removendo"
        : opTxt.includes("EXIST") ? "Existente" : "Instalando";
      cabosCs.push({
        rede: redeTxt.includes("BT") ? "BT" : "MT", operacao: op,
        inicio: seg.ini, fim: seg.fim,
        origem: numeroPonto(xd.POSTE1 || ""), destino: numeroPonto(xd.POSTE2 || ""),
        texto: xd.CABO || "", descricaoXdata: xd.CABO || "",
        condutor: xd.CABO || "", fases: "",
        condutorRemover: xd.CABO_REMOVER || "",
        metragem: parseInt(xd.METRAGEM || "0", 10) || null,
        metragemRemover: parseInt(xd.METRAGEM_REMOVER || "0", 10) || null,
        daXdata: true, orfao: false,
        escalaAnotacao: parseFloat(xd.ESCALA_ANOTACAO || "1") || 1,
        guid, anotacaoOriginal: anotCaboGuids.has(guid),
      });
    }
  }
  if (blocosCs.length || cabosCs.length) {
    res.temXdataCadsuite = true;
    res.blocos = blocosCs;
    res.cabos = cabosCs;
    res.camadasRede = Array.from(new Set(cabosCs.map((c) => c.rede))).sort();
    res.blocosGeometria = extrairBlocosGeometria(defs, new Set(blocosCs.map((b) => b.nome)), layers, layersLt);
    // Vincula as entidades cruas de anotacao ao poste/cabo correspondente (GUID)
    // e guarda a caixa/ancora originais para preservar a posicao no desenho.
    const caboInfoGuid = new Map();
    for (const c of cabosCs) if (c.guid) caboInfoGuid.set(c.guid, c);
    const bboxPorGuid = new Map();
    const ancoraPorGuid = new Map();
    for (const ent of res.desenho || []) {
      const guid = ent.guid;
      if (!guid) continue;
      if (ent.papel === "CABO" && anotCaboGuids.has(guid)) {
        // A linha do vao (VAO) e a rede em si; nunca deve ser vinculada a anotacao
        // (senao movimentar a anotacao moveria o cabo e apareceria duplicada).
        if (ent.tipo === "LINE" && String(ent.elemento || "").toUpperCase() === "VAO") continue;
        const ci = caboInfoGuid.get(guid);
        ent.vinculoProjeto = {
          tipo: "cabo", guid,
          origem: ci ? ci.origem : 0, destino: ci ? ci.destino : 0, rede: ci ? ci.rede : "",
        };
      } else if (PAPEIS_ANOT_POSTE.has(ent.papel) && anotPosteGuids.has(guid) && posteGuidNum.has(guid)) {
        ent.vinculoProjeto = { tipo: "poste", guid, numero: posteGuidNum.get(guid) };
      } else continue;
      // Guia/sublinhado/X sao vinculados para desenhar/junto mover, mas nao entram
      // na caixa da anotacao (a guia vai ate o poste e deslocaria a ancora).
      const papelEnt = String(ent.papel || "").toUpperCase();
      const bb = (papelEnt === "LINHA" || papelEnt === "GUIA") ? null : bboxEnt(ent);
      if (bb) {
        const cur = bboxPorGuid.get(guid);
        if (!cur) bboxPorGuid.set(guid, bb.slice());
        else { cur[0] = Math.min(cur[0], bb[0]); cur[1] = Math.min(cur[1], bb[1]); cur[2] = Math.max(cur[2], bb[2]); cur[3] = Math.max(cur[3], bb[3]); }
      }
      if (ent.vinculoProjeto.tipo === "cabo" && ent.papel === "CABO" && !ent.elemento) {
        for (const pr of ent.prims || []) {
          if (pr.t === "text") { ancoraPorGuid.set(guid, [r4(pr.p[0]), r4(pr.p[1])]); break; }
        }
      }
    }
    for (const b of blocosCs) {
      const bb = bboxPorGuid.get(b.guid);
      if (bb) {
        b.anotacaoBBox = bb;
        b.anotacaoPos = [r4((bb[0] + bb[2]) / 2), r4((bb[1] + bb[3]) / 2)];
      }
    }
    for (const c of cabosCs) {
      const bb = bboxPorGuid.get(c.guid);
      if (bb) c.anotacaoBBox = bb;
      const anc = ancoraPorGuid.get(c.guid);
      if (anc) c.anotacaoPos = anc;
      else if (bb) c.anotacaoPos = [r4((bb[0] + bb[2]) / 2), r4((bb[1] + bb[3]) / 2)];
    }
    return res;
  }

  // ---------- DXF do eProject ----------
  const blocos = [];
  for (const rec of entities) {
    if (rec.type !== "INSERT") continue;
    const nome = g1(rec, 2, "");
    const up = nome.toUpperCase();
    if (!up.startsWith("POSTE") || up.startsWith("POSTE_") || up.startsWith("CS_")) continue;
    blocos.push({
      nome, x: gn(rec, 10), y: gn(rec, 20), rotacao: gn(rec, 50),
      numero: 0, operacao: operacaoDoBloco(nome), tipo: tipoDoBloco(nome),
      escalaX: gn(rec, 41, 1) || 1, escalaY: gn(rec, 42, 1) || 1, daXdata: false,
    });
  }

  const fotos = [];
  for (const rec of entities) {
    if (rec.type !== "TEXT" && rec.type !== "MTEXT") continue;
    const camada = g1(rec, 8, "").toUpperCase();
    if (camada !== "PONTO FOTO") continue;
    const num = numeroPonto(textoDeRec(rec));
    if (num <= 0) continue;
    const pos = [gn(rec, 10), gn(rec, 20)];
    fotos.push([num, pos[0], pos[1]]);
    let melhor = null, melhorD = 10, melhorScore = 99;
    for (const b of blocos) {
      const d = dist([b.x, b.y], pos);
      if (d > 10) continue;
      const sc = scoreBloco(b.nome);
      if (d < melhorD - 0.5 || (Math.abs(d - melhorD) <= 0.5 && sc < melhorScore)) {
        melhor = b; melhorD = d; melhorScore = sc;
      }
    }
    if (melhor && melhor.numero === 0) melhor.numero = num;
  }

  for (const rec of entities) {
    if (rec.type !== "TEXT" && rec.type !== "MTEXT") continue;
    if (g1(rec, 8, "").trim() !== "0") continue;
    const txt = textoDeRec(rec).toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    if (!txt.includes("TIPO PG") && !txt.includes("NAO IDENTIFICADO")) continue;
    const pos = [gn(rec, 10), gn(rec, 20)];
    let melhorNum = null, melhorD = 10;
    for (const [num, x, y] of fotos) {
      const d = dist([x, y], pos);
      if (d < melhorD) { melhorD = d; melhorNum = num; }
    }
    if (melhorNum && !res.pontosSemTipo.includes(melhorNum)) res.pontosSemTipo.push(melhorNum);
  }

  // rede: anotacoes por camada + segmentos
  const anotacoes = new Map();
  const segmentos = [];
  const camadasVistas = new Set();
  for (const rec of entities) {
    const camada = g1(rec, 8, "").trim();
    if (!ehCamadaRede(camada)) continue;
    if (rec.type === "TEXT" || rec.type === "MTEXT") {
      const txt = textoDeRec(rec);
      if (txt) {
        if (!anotacoes.has(camada)) anotacoes.set(camada, []);
        anotacoes.get(camada).push({ x: gn(rec, 10), y: gn(rec, 20), texto: txt });
      }
      camadasVistas.add(camada);
      continue;
    }
    if (rec.type !== "LINE" && rec.type !== "LWPOLYLINE") continue;
    camadasVistas.add(camada);
    const rede = redeDaCamada(camada);
    const op = operacaoDaCamada(camada) || "Instalando";
    if (rede === "UM") { res.cabosUmIgnorados++; continue; }
    if (rede !== "MT" && rede !== "BT") continue;
    const seg = segmentoDeRec(rec);
    if (!seg) continue;
    if (dist(seg.ini, seg.fim) < 0.01) continue;
    segmentos.push({ camada, rede, op, ini: seg.ini, fim: seg.fim });
  }
  res.camadasRede = Array.from(camadasVistas).sort();

  for (const seg of segmentos) {
    const resolveNo = (p) => {
      let melhorNum = null, melhorD = toleranciaPoste;
      for (const b of blocos) {
        if (b.numero <= 0) continue;
        const d = dist([b.x, b.y], p);
        if (d < melhorD) { melhorD = d; melhorNum = b.numero; }
      }
      if (melhorNum != null) return melhorNum;
      melhorD = Math.max(toleranciaPoste, 12.0);
      for (const [num, x, y] of fotos) {
        const d = dist([x, y], p);
        if (d < melhorD) { melhorD = d; melhorNum = num; }
      }
      return melhorNum;
    };
    const origem = resolveNo(seg.ini);
    const destino = resolveNo(seg.fim);
    const orfao = origem == null || destino == null;
    if (orfao) res.cabosDxfSemPoste++;
    const meio = [(seg.ini[0] + seg.fim[0]) / 2, (seg.ini[1] + seg.fim[1]) / 2];
    let texto = "", melhorD = 60;
    for (const a of anotacoes.get(seg.camada) || []) {
      const d = dist([a.x, a.y], meio);
      if (d < melhorD) { melhorD = d; texto = a.texto; }
    }
    const et = texto ? parseEtiquetaCabo(texto) : null;
    res.cabos.push({
      rede: seg.rede, operacao: seg.op, inicio: seg.ini, fim: seg.fim,
      origem: origem || 0, destino: destino || 0, texto,
      condutor: et ? et.condutor : "", fases: et ? et.fases : "",
      metragem: et ? et.metros : null, condutorRemover: "", fasesRemover: "",
      descricaoXdata: "", daXdata: false, orfao,
    });
  }
  res.blocos = blocos;
  res.blocosGeometria = extrairBlocosGeometria(defs, new Set(blocos.map((b) => b.nome)), layers, layersLt);
  return res;
}

function operacaoXdataPoste(txt, bloco) {
  const t = String(txt || "").toUpperCase();
  if (t.includes("REMOV")) return "Remover";
  if (t.includes("SUBSTIT")) return "Substituir";
  if (t.includes("EXIST") || t.includes("MANTER")) return "Manter";
  if (t.includes("INSTAL")) return "Instalar";
  const b = String(bloco || "").toUpperCase();
  if (b.endsWith("_E")) return "Manter";
  if (b.endsWith("_R")) return "Remover";
  if (b.endsWith("_S")) return "Substituir";
  return "Instalar";
}
function tipoXdata(txt) {
  const t = String(txt || "").toUpperCase().trim();
  if (t === "R") return "Circular";
  if (t === "FV") return "Fibra";
  return "DT";
}

/* ------------------------------------------------------------ escrita ----- */
const f3 = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) < 1e-9) return "0";
  return (Math.round(v * 1000) / 1000).toFixed(3).replace(/\.?0+$/, "") || "0";
};

function blocoPoste(p, operacao) {
  const op = operacao || p.operacao;
  const tipo = p.tipo === "Circular" ? "R" : p.tipo === "Fibra" ? "FV" : "DT";
  const suf = op === "Manter" ? "E" : op === "Remover" ? "R" : "I";
  return `POSTE_${tipo}_${suf}`;
}
function camadaPoste(op) {
  return op === "Manter" ? "POSTE_EXISTENTE" : op === "Remover" ? "POSTE_REMOVENDO" : "POSTE_INSTALANDO";
}
function operacaoPosteXdata(op) {
  return { Instalar: "INSTALANDO", Manter: "EXISTENTE", Remover: "REMOVENDO", Substituir: "SUBSTITUINDO" }[op] || "INSTALANDO";
}
function operacaoCaboXdata(op) {
  return { Instalando: "INSTALANDO", Removendo: "REMOVENDO", Existente: "EXISTENTE", Substituindo: "SUBSTITUINDO" }[op] || "INSTALANDO";
}
function textoEstruturas(p) {
  const juntar = (lista) => {
    const vistos = [];
    for (const item of lista || []) { const t = String(item || "").trim(); if (t && !vistos.includes(t)) vistos.push(t); }
    return vistos.join(", ");
  };
  const desc = p.codigoDescricao;
  const manter = p.estruturasManter || [], instalar = p.estruturasInstalar || [], remover = p.estruturasRemover || [];
  if (p.operacao === "Manter") {
    const e = juntar(manter); return e ? `${desc}, ${e}` : desc;
  }
  if (p.operacao === "Substituir") {
    const e = juntar(instalar); return e ? `${desc}, ${e}` : desc;
  }
  if (p.operacao === "Remover") {
    const e = juntar(remover); return e ? `${desc}, ${e}` : desc;
  }
  const e = juntar(manter.concat(instalar));
  return e ? `${desc}, ${e}` : desc;
}

function xdFlat(pares) {
  const out = [1001, "CADSUITE"];
  for (const [k, v] of pares) out.push(1000, String(k), 1000, String(v ?? ""));
  return out;
}
function xdataPoste(p, guid, papel, bloco, camada, data) {
  const juntar = (lista) => (lista || []).filter(Boolean).join(", ");
  const manter = p.estruturasManter || [], instalar = p.estruturasInstalar || [], remover = p.estruturasRemover || [];
  const desc = p.codigoDescricao;
  let base = [desc], extraInst = "", extraRem = "";
  if (p.operacao === "Manter") {
    base = [desc].concat(manter);
    extraInst = juntar(instalar); extraRem = juntar(remover);
  } else if (p.operacao === "Remover") {
    base = [desc].concat(remover);
  } else if (p.operacao === "Substituir") {
    base = [desc].concat(instalar); extraRem = juntar(remover);
  } else {
    base = [desc].concat(manter.concat(instalar));
  }
  const est = base.filter(Boolean).join(", ") || desc;
  const realoca = p.estruturasRealoca || [];
  const realocaRem = p.estruturasRealocarRemover || [];
  const flagRealoca = p.realocar || realoca.length > 0;
  const flagRealocaRem = p.realocarRemover || realocaRem.length > 0;
  return xdFlat([
    ["ID", p.id], ["GUID", guid], ["PAPEL", papel], ["DESCRICAO", desc],
    ["BLOCO", bloco], ["OPERACAO", operacaoPosteXdata(p.operacao)], ["TIPO", p.tipo === "Circular" ? "R" : p.tipo === "Fibra" ? "FV" : "D"],
    ["ALTURA", p.altura], ["ESFORCO", p.esforcoTxt], ["ESTRUTURAS", est],
    ["REALOCAR", flagRealoca ? "1" : "0"], ["ESTRUTURAS_REALOCA", juntar(realoca)],
    ["ESTRUTURAS_REMOVER", extraRem],
    ["REALOCAR_REMOVER", flagRealocaRem ? "1" : "0"], ["ESTRUTURAS_REALOCAR_REMOVER", juntar(realocaRem)],
    ["BARRAMENTO", p.baterramento || ""], ["INSTALAR", extraInst ? "1" : "0"],
    ["ESTRUTURA_INSTALAR", extraInst], ["REMOVER", extraRem ? "1" : "0"],
    ["ESTRUTURA_REMOVER", extraRem], ["RAMAIS", String(p.ramais || "").replace(/\r?\n/g, "\\P")], ["CAMADA", camada],
    ["ESCALA_ANOTACAO", String(p.escalaAnotacao || 1)],
    ["PROGRAMA", "CADSUITE NEOENERGIA"], ["DATA", data],
  ]);
}
function xdataCabo(t, guid, metros, metrosRem, elemento) {
  const ini = t.inicio || [0, 0], fim = t.fim || [0, 0];
  const pares = [
    ["PAPEL", "CABO"], ["GUID", guid], ["REDE", t.rede],
    ["OPERACAO", operacaoCaboXdata(t.operacao)], ["CABO", t.descricao || ""],
  ];
  if (t.operacao === "Substituindo" || t.descricaoRemover) pares.push(["CABO_REMOVER", t.descricaoRemover || ""]);
  pares.push(
    ["METRAGEM", metros], ["METRAGEM_REMOVER", metrosRem],
    ["P1X", ini[0].toFixed(6)], ["P1Y", ini[1].toFixed(6)],
    ["P2X", fim[0].toFixed(6)], ["P2Y", fim[1].toFixed(6)],
    ["ESCALA", "1000"], ["POSTE1", "P" + t.origem], ["POSTE2", "P" + t.destino],
    ["ESCALA_ANOTACAO", String(t.escalaAnotacao || 1)],
    ["PROGRAMA", "CADSUITE NEOENERGIA"],
  );
  if (elemento) pares.push(["ELEMENTO", elemento]);
  return xdFlat(pares);
}

export const ENTIDADES_DXF_SUPORTADAS = [
  "LINE", "LWPOLYLINE", "POLYLINE", "VERTEX", "SEQEND", "CIRCLE", "ARC", "ELLIPSE",
  "SOLID", "TRACE", "3DFACE", "POINT", "HATCH", "TEXT", "MTEXT", "ATTRIB", "INSERT",
];
export const ENTIDADES_DXF_LIMITADAS = {
  DIMENSION: "Cotas: reconhecidas apenas como referencia visual (nao recotam).",
  SPLINE: "Splines: nao renderizadas; converta para polilinha no CAD.",
  XLINE: "Linhas infinitas (XLINE): ignoradas no visualizador.",
  RAY: "Raios (RAY): ignorados no visualizador.",
  LEADER: "Leader: nao renderizado.",
  MLEADER: "Multileader: nao renderizado.",
  IMAGE: "Imagem raster vinculada: nao carregada.",
  WIPEOUT: "Wipeout: ignorado.",
  OLE2FRAME: "Objeto OLE: ignorado.",
  ACAD_TABLE: "Tabela ACAD: nao renderizada.",
  REGION: "Regiao 3D: nao renderizada.",
  "3DSOLID": "Solido 3D: nao renderizado (editor 2D).",
  VIEWPORT: "Viewport de layout: ignorado.",
};

/* Contagem de entidades e versao de um DXF textual, para o diagnostico de
   compatibilidade exibido no proprio Pre-processador. */
export function diagnosticoDxf(texto) {
  const linhas = String(texto || "").split(/\r?\n/);
  const pares = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    pares.push([linhas[i].trim(), linhas[i + 1].trim()]);
  }
  const contagem = {};
  const secoes = [];
  let secao = "", versao = "";
  for (let i = 0; i < pares.length; i++) {
    const c = pares[i][0], v = pares[i][1];
    if (c === "0" && v === "SECTION") {
      if (pares[i + 1] && pares[i + 1][0] === "2") {
        secao = pares[i + 1][1];
        if (!secoes.includes(secao)) secoes.push(secao);
        i++;
      }
      continue;
    }
    if (c === "0" && v === "ENDSEC") { secao = ""; continue; }
    if (c === "9" && v === "$ACADVER") {
      if (pares[i + 1] && pares[i + 1][0] === "1") { versao = pares[i + 1][1]; i++; }
      continue;
    }
    if (secao === "ENTITIES" && c === "0" && v && v !== "EOF") {
      contagem[v] = (contagem[v] || 0) + 1;
    }
  }
  const tipos = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
  const total = tipos.reduce((s, [, n]) => s + n, 0);
  const suportadas = ENTIDADES_DXF_SUPORTADAS.slice();
  const naoSuportadas = tipos
    .filter(([t]) => !suportadas.includes(t))
    .map(([t, n]) => ({ tipo: t, qtd: n, nota: ENTIDADES_DXF_LIMITADAS[t] || "Tipo nao reconhecido pelo visualizador." }));
  return { versao, secoes, tipos, total, naoSuportadas };
}

export function escreverDxf(projeto) {
  let HN = 0x100;
  const hx = (n) => n.toString(16).toUpperCase();
  const nh = () => hx(HN++);
  const H_MODEL = "1F", H_PAPER = "1E";
  const H_TB = { BLOCK_RECORD: "1", LAYER: "2", STYLE: "3", LTYPE: "5", VIEW: "6", UCS: "7", VPORT: "8", APPID: "9", DIMSTYLE: "A" };
  let OWN = H_MODEL;
  const BRS = new Map();
  const ent2 = (o, tipo, layer, extra, xd) => o.push(0, tipo, 5, nh(), 330, OWN, 100, "AcDbEntity", 8, layer, ...(extra || []), ...(xd || []));
  const data = new Date().toISOString().slice(0, 19);
  const corDxf = (obj, aciFallback = 7) => {
    const c = normalizarCor(obj);
    const out = [62, Number(c.aci) || aciFallback];
    if (c.trueColor != null) out.push(420, Math.round(c.trueColor));
    return out;
  };
  const ltDxf = (pr) => {
    const nome = String(pr && pr.lt != null ? pr.lt : "").trim().toUpperCase();
    const escala = Number(pr && pr.ltS);
    const out = [];
    if (nome && nome !== "0" && nome !== "CONTINUOUS" && nome !== "BYLAYER" && nome !== "BYBLOCK") out.push(6, nome);
    if (Number.isFinite(escala) && escala > 0 && Math.abs(escala - 1) > 1e-9) out.push(48, f3(escala));
    return out;
  };

  const blocos = Object.entries(BLOCOS_DXF).map(([nome, ents]) => ({ nome, ents }));
  const camadas = [
    ["0", 7], ["POSTE_INSTALANDO", 7], ["POSTE_EXISTENTE", 7], ["POSTE_REMOVENDO", 7],
    ["POSTE_REALOCANDO", 7], ["REDE_MT", 1], ["REDE_BT", 3],
    ["REDE_MT_REALOCANDO", 7], ["REDE_BT_REALOCANDO", 7], ["ARRUAMENTO", 7], ["TEXTOS", 7],
    ["DESENHO", 7],
  ];
  for (const ent of projeto.desenho || []) {
    if (!ent || !ent.usuario) continue;
    const nomeCam = String(ent.camada || "").trim();
    if (nomeCam && !camadas.some(([n]) => n === nomeCam)) camadas.push([nomeCam, 7]);
  }

  function wEnt2(o, e) {
    switch (e.t) {
      case "LINE":
        ent2(o, "LINE", "0", [62, 0, 100, "AcDbLine", 10, f3(e.a[0]), 20, f3(e.a[1]), 30, 0, 11, f3(e.b[0]), 21, f3(e.b[1]), 31, 0]);
        break;
      case "CIRCLE":
        ent2(o, "CIRCLE", "0", [62, 0, 100, "AcDbCircle", 10, f3(e.p[0]), 20, f3(e.p[1]), 30, 0, 40, f3(e.r)]);
        break;
      case "ARC":
        ent2(o, "ARC", "0", [62, 0, 100, "AcDbCircle", 10, f3(e.p[0]), 20, f3(e.p[1]), 30, 0, 40, f3(e.r), 100, "AcDbArc", 50, f3(e.a0), 51, f3(e.a1)]);
        break;
      case "POINT":
        ent2(o, "POINT", "0", [62, 0, 100, "AcDbPoint", 10, f3(e.p[0]), 20, f3(e.p[1]), 30, 0]);
        break;
      case "PLINE":
        ent2(o, "LWPOLYLINE", "0", [62, 0, 100, "AcDbPolyline", 90, e.pts.length, 70, e.closed ? 1 : 0,
          ...e.pts.flatMap((p) => [10, f3(p[0]), 20, f3(p[1])])]);
        break;
      default:
        break;
    }
  }
  function wBlock2(o, name, ents) {
    const br = nh(); BRS.set(name, br);
    const prev = OWN; OWN = br;
    o.push(0, "BLOCK", 5, nh(), 330, br, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin", 2, name, 70, 0, 10, 0, 20, 0, 30, 0, 3, name, 1, "");
    for (const e of ents) wEnt2(o, e);
    o.push(0, "ENDBLK", 5, nh(), 330, br, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd");
    OWN = prev;
  }

  const bo = [];
  for (const b of blocos) wBlock2(bo, b.nome, b.ents);

  const tb = (nome, n, recs) => [0, "TABLE", 2, nome, 5, H_TB[nome], 100, "AcDbSymbolTable", 70, n, ...recs, 0, "ENDTAB"];
  const rec = (tipo, nome, sub, extra) => [0, tipo, 5, nh(), 330, H_TB[nome], 100, "AcDbSymbolTableRecord", 100, sub, ...extra];
  const lt = (n, d, pat) => rec("LTYPE", "LTYPE", "AcDbLinetypeTableRecord", [2, n, 70, 0, 3, d, 72, 65, 73, pat.length, 40, pat.reduce((s, v) => s + Math.abs(v), 0).toFixed(4), ...pat.flatMap((v) => [49, v.toFixed(4), 74, 0])]);
  const ltPadroes = new Map();
  const addLtPadrao = (chave, nome, desc, pat) => {
    ltPadroes.set(String(chave || "").trim().toUpperCase(), { nome: nome || chave, desc: desc || nome || chave, pat: (pat || []).map(Number).filter((v) => Number.isFinite(v)) });
  };
  addLtPadrao("BYBLOCK", "ByBlock", "", []);
  addLtPadrao("BYLAYER", "ByLayer", "", []);
  addLtPadrao("CONTINUOUS", "Continuous", "Solid line", []);
  addLtPadrao("DASHED", "DASHED", "Dashed", [12.7, -6.35]);
  addLtPadrao("DASHED2", "DASHED2", "Dashed (.5x)", [6.35, -3.175]);
  addLtPadrao("HIDDEN", "HIDDEN", "Hidden", [6.35, -3.175]);
  addLtPadrao("DASHDOT", "DASHDOT", "Dash dot", [12.7, -6.35, 0, -6.35]);
  addLtPadrao("CENTER", "CENTER", "Center", [31.75, -6.35, 6.35, -6.35]);
  addLtPadrao("BORDER2", "BORDER2", "Border (.5x)", [6.35, -3.175, 6.35, -3.175, 0, -3.175]);
  addLtPadrao("ACAD_ISO02W100", "ACAD_ISO02W100", "ISO dash", [12, -3]);
  addLtPadrao("ACAD_ISO10W100", "ACAD_ISO10W100", "ISO dash dot", [12, -3, 0.5, -3]);
  addLtPadrao("E-RURAL", "E-RURAL", "E-RURAL", [5, -2.5]);
  addLtPadrao("ABNT_02W018", "ABNT_02W018", "ABNT tracejada", [2.16, -0.54]);
  addLtPadrao("CERCA", "CERCA", "Cerca CadSuite", [1.2, -0.13, 0, -0.13]);
  for (const [chave, def] of Object.entries(projeto.ltDefs || {})) {
    const n = String(chave || "").trim().toUpperCase();
    if (!n || n === "BYBLOCK" || n === "BYLAYER" || n === "CONTINUOUS") continue;
    if (!def || !Array.isArray(def.pattern) || !def.pattern.length) continue;
    const pat = def.pattern.map(Number).filter((v) => Number.isFinite(v));
    if (!pat.length || !pat.some((v) => Math.abs(v) > 1e-9)) continue;
    addLtPadrao(n, n, String(def.descricao || def.desc || n), pat);
  }
  const ltRecs = Array.from(ltPadroes.values()).map((d) => lt(d.nome, d.desc, d.pat));
  const ltR = ltRecs.flat();
  const names = ["*Model_Space", "*Paper_Space", ...blocos.map((b) => b.nome)];
  const brR = [
    0, "BLOCK_RECORD", 5, H_MODEL, 330, H_TB.BLOCK_RECORD, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Model_Space", 340, "0",
    0, "BLOCK_RECORD", 5, H_PAPER, 330, H_TB.BLOCK_RECORD, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Paper_Space", 340, "0",
    ...blocos.flatMap((b) => [0, "BLOCK_RECORD", 5, BRS.get(b.nome), 330, H_TB.BLOCK_RECORD, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, b.nome, 340, "0"]),
  ];
  const tabelas = [0, "SECTION", 2, "TABLES",
    ...tb("VPORT", 1, rec("VPORT", "VPORT", "AcDbViewportTableRecord", [2, "*Active", 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, 0, 22, 0, 13, 0, 23, 0, 14, 10, 24, 10, 15, 0, 25, 0, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, 100, 41, 1.5, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0])),
    ...tb("LTYPE", ltRecs.length, ltR),
    ...tb("LAYER", camadas.length, camadas.flatMap(([n, c]) => rec("LAYER", "LAYER", "AcDbLayerTableRecord", [2, n, 70, 0, 62, c, 6, "CONTINUOUS"]))),
    ...tb("STYLE", 5,
      [...rec("STYLE", "STYLE", "AcDbTextStyleTableRecord", [2, "STANDARD", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 0, 3, "arial.ttf", 4, ""]),
       ...rec("STYLE", "STYLE", "AcDbTextStyleTableRecord", [2, "CADSUITE", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 0, 3, "arial.ttf", 4, ""]),
       ...rec("STYLE", "STYLE", "AcDbTextStyleTableRecord", [2, "ARIAL", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 0, 3, "arial.ttf", 4, ""]),
       ...rec("STYLE", "STYLE", "AcDbTextStyleTableRecord", [2, "ROMANS", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 0, 3, "romans.shx", 4, ""]),
       ...rec("STYLE", "STYLE", "AcDbTextStyleTableRecord", [2, "MONO", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 0, 3, "txt.shx", 4, ""])]),
    ...tb("VIEW", 0, []), ...tb("UCS", 0, []),
    ...tb("APPID", 2,
      [...rec("APPID", "APPID", "AcDbRegAppTableRecord", [2, "ACAD", 70, 0]),
       ...rec("APPID", "APPID", "AcDbRegAppTableRecord", [2, "CADSUITE", 70, 0])]),
    ...tb("DIMSTYLE", 0, []),
    ...tb("BLOCK_RECORD", names.length, brR),
    0, "ENDSEC",
  ];
  const blk = [0, "SECTION", 2, "BLOCKS",
    0, "BLOCK", 5, nh(), 330, H_MODEL, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin", 2, "*Model_Space", 70, 0, 10, 0, 20, 0, 30, 0, 3, "*Model_Space", 1, "",
    0, "ENDBLK", 5, nh(), 330, H_MODEL, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd",
    0, "BLOCK", 5, nh(), 330, H_PAPER, 100, "AcDbEntity", 67, 1, 8, "0", 100, "AcDbBlockBegin", 2, "*Paper_Space", 70, 0, 10, 0, 20, 0, 30, 0, 3, "*Paper_Space", 1, "",
    0, "ENDBLK", 5, nh(), 330, H_PAPER, 100, "AcDbEntity", 67, 1, 8, "0", 100, "AcDbBlockEnd",
    ...bo, 0, "ENDSEC"];
  const objs = [0, "SECTION", 2, "OBJECTS",
    0, "DICTIONARY", 5, "C", 330, "0", 100, "AcDbDictionary", 281, 1, 3, "ACAD_GROUP", 350, "D",
    0, "DICTIONARY", 5, "D", 330, "C", 100, "AcDbDictionary", 281, 1, 0, "ENDSEC"];

  const body = [];
  const bulgeQuarto = "0.4142135623730951";
  function verticesBolhaBox(box) {
    const rr = Math.max(0, Math.min(box.raio || 0.5, (box.x2 - box.x1) / 2 - 0.001, (box.y2 - box.y1) / 2 - 0.001));
    return [
      [box.x1 + rr, box.y1, 0],
      [box.x2 - rr, box.y1, rr > 0 ? bulgeQuarto : 0],
      [box.x2, box.y1 + rr, 0],
      [box.x2, box.y2 - rr, rr > 0 ? bulgeQuarto : 0],
      [box.x2 - rr, box.y2, 0],
      [box.x1 + rr, box.y2, rr > 0 ? bulgeQuarto : 0],
      [box.x1, box.y2 - rr, 0],
      [box.x1, box.y1 + rr, rr > 0 ? bulgeQuarto : 0],
    ];
  }
  function wPoligono(o, tipo, camada, verts, extra, xd) {
    const arr = [100, "AcDbPolyline", 90, verts.length, 70, 1];
    for (const [vx, vy, vb] of verts) {
      arr.push(10, f3(vx), 20, f3(vy));
      if (vb) arr.push(42, String(vb));
    }
    ent2(o, tipo, camada, [...(extra || []), ...arr], xd);
  }
  function wHatch(o, camada, pts, xd) {
    const flat = [];
    for (const [px, py] of pts) flat.push(10, f3(px), 20, f3(py));
    ent2(o, "HATCH", camada, [62, 7, 100, "AcDbHatch",
      10, "0", 20, "0", 30, "0", 210, "0", 220, "0", 230, "1",
      2, "SOLID", 70, 1, 71, 0, 91, 1, 92, 2, 72, 0, 73, 1, 93, pts.length,
      ...flat, 97, 0, 75, 0, 76, 1, 98, 0], xd);
  }
  const postesPorNum = new Map(projeto.postes.map((p) => [p.numero, p]));
  const guid = () => {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  };

  // --------------------------- POSTES --------------------------------------
  for (const p of projeto.postes) {
    const bloco = blocoPoste(p, p.operacao);
    const camada = camadaPoste(p.operacao);
    const g = guid();
    const x = p.x, y = p.y, rot = p.rotacao || 0;
    ent2(body, "INSERT", camada, [62, 7, 100, "AcDbBlockReference", 2, bloco, 10, f3(x), 20, f3(y), 30, 0, 41, "1", 42, "1", 43, "1", 50, f3(rot)],
      xdataPoste(p, g, "POSTE", bloco, camada, data));
    // bolinha do centro do poste (Circulo 0.3346 + Hatch SOLID), igual ao CadSuite
    const xdPonto = xdataPoste(p, g, "PONTO_POSTE", bloco, camada, data);
    ent2(body, "CIRCLE", camada, [62, 7, 100, "AcDbCircle", 10, f3(x), 20, f3(y), 30, 0, 40, "0.3346"], xdPonto);
    const ptsPonto = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ptsPonto.push([x + Math.cos(a) * 0.3346, y + Math.sin(a) * 0.3346]);
    }
    wHatch(body, camada, ptsPonto, xdPonto);
    if (p.operacao === "Substituir") {
      const blocoR = blocoPoste(p, "Remover");
      const ang = ((rot + 90) * Math.PI) / 180;
      const remPos = Array.isArray(p.blocoRemovidoPos) && p.blocoRemovidoPos.length === 2 ? p.blocoRemovidoPos
        : [x + 1.2 * Math.cos(ang), y + 1.2 * Math.sin(ang)];
      const ox = remPos[0], oy = remPos[1];
      ent2(body, "INSERT", "POSTE_REMOVENDO", [62, 7, 100, "AcDbBlockReference", 2, blocoR, 10, f3(ox), 20, f3(oy), 30, 0, 41, "1", 42, "1", 43, "1", 50, f3(rot)],
        xdataPoste(p, g, "POSTE_REMOVIDO", blocoR, "POSTE_REMOVENDO", data));
    }
    const bb = (BLOCOS_CADSUITE[bloco] && BLOCOS_CADSUITE[bloco].bbox) || [-2, -1.75, 2, 1.75];
    const an = anotacaoPoste(p, {
      x, y, rotacao: rot,
      semiLargura: (bb[2] - bb[0]) / 2,
      semiAltura: (bb[3] - bb[1]) / 2,
      pos: p.anotacaoPos || null,
      escala: p.escalaAnotacao || 1,
    });
    if (an.bolha) {
      const bl = an.bolha;
      const box = { x1: bl.esquerda, y1: bl.base, x2: bl.direita, y2: bl.topo, raio: bl.raio };
      wPoligono(body, "LWPOLYLINE", camada, verticesBolhaBox(box), [62, 7],
        xdataPoste(p, g, "ANOTACAO", bloco, camada, data));
    }
    if (an.divisor) {
      const dv = an.divisor;
      wPoligono(body, "LWPOLYLINE", camada, [[dv.x1, dv.y1, 0], [dv.x2, dv.y2, 0]], [62, 7],
        xdataPoste(p, g, "ANOTACAO", bloco, camada, data));
    }
    for (const ln of an.linhas) {
      ent2(body, "MTEXT", camada, [62, ln.cor, 100, "AcDbMText", 10, f3(ln.x), 20, f3(ln.y), 30, 0,
        40, String(ln.h || ANOT.alturaTexto), 41, "0", 71, 4, 72, 5, 1, ln.texto, 7, "CADSUITE", 50, "0"],
        xdataPoste(p, g, "ANOTACAO", bloco, camada, data));
    }
    if (an.rotulo) {
      ent2(body, "MTEXT", camada, [62, an.rotulo.cor, 100, "AcDbMText", 10, f3(an.rotulo.x), 20, f3(an.rotulo.y), 30, 0,
        40, String(an.rotulo.h), 41, "0", 71, 7, 72, 5, 1, an.rotulo.texto, 7, "CADSUITE", 50, "0"],
        xdataPoste(p, g, "ANOTACAO", bloco, camada, data));
    }
    if (an.guia) {
      ent2(body, "LINE", camada, [62, 7, 100, "AcDbLine",
        10, f3(an.guia.x1), 20, f3(an.guia.y1), 30, 0, 11, f3(an.guia.x2), 21, f3(an.guia.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, camada, data));
    }
    if (an.sublinhado) {
      const sl = an.sublinhado;
      ent2(body, "LINE", camada, [62, 7, 100, "AcDbLine",
        10, f3(sl.x1), 20, f3(sl.y1), 30, 0, 11, f3(sl.x2), 21, f3(sl.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, camada, data));
    }
    for (const rk of an.riscos) {
      ent2(body, "LINE", camada, [62, 1, 100, "AcDbLine",
        10, f3(rk.x1), 20, f3(rk.y1), 30, 0, 11, f3(rk.x2), 21, f3(rk.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, camada, data));
    }
  }

  // --------------------------- CABOS ---------------------------------------
  const grupos = new Map();
  for (const t of projeto.trechos) {
    const key = `${Math.min(t.origem, t.destino)}:${Math.max(t.origem, t.destino)}`;
    if (!grupos.has(key)) grupos.set(key, []);
    grupos.get(key).push(t);
  }
  const ctxCabos = contextoAnotacoesCabos(projeto.trechos);
  for (const lista of grupos.values()) {
    lista.sort((a, b) => (a.rede + a.operacao + a.origem + a.destino).localeCompare(b.rede + b.operacao + b.origem + b.destino));
    const totalMt = lista.filter((q) => q.rede === "MT").length;
    const totalBt = lista.filter((q) => q.rede === "BT").length;
    let idxMt = 0, idxBt = 0;
    for (const t of lista) {
      const a = postesPorNum.get(t.origem), b = postesPorNum.get(t.destino);
      if (!a || !b) continue;
      const ini = t.inicio || [a.x, a.y];
      const fim = t.fim || [b.x, b.y];
      const dx = fim[0] - ini[0], dy = fim[1] - ini[1];
      const comp = Math.hypot(dx, dy);
      if (comp < 1e-6) continue;
      const ehMt = t.rede === "MT";
      const indice = ehMt ? idxMt++ : idxBt++;
      const nxLinha = ehMt ? -dy / comp : dy / comp;
      const nyLinha = ehMt ? dx / comp : -dx / comp;
      const desloc = indice * 0.35;
      const p1 = [ini[0] + nxLinha * desloc, ini[1] + nyLinha * desloc];
      const p2 = [fim[0] + nxLinha * desloc, fim[1] + nyLinha * desloc];
      const camada = ehMt ? "REDE_MT" : "REDE_BT";
      const cor = ehMt ? 1 : 3;
      const estiloInstalando = t.operacao === "Instalando" || t.operacao === "Substituindo";
      const linetype = estiloInstalando ? "DASHED" : "Continuous";
      const g = guid();
      const metros = parseInt(t.metragem, 10) || Math.max(1, Math.floor(comp + 0.5));
      let metrosRem = parseInt(t.metragemRemover, 10) || 0;
      if (t.operacao === "Substituindo" && metrosRem <= 0) metrosRem = metros;
      ent2(body, "LINE", camada, [62, cor, 6, linetype, 48, "0.1", 100, "AcDbLine",
        10, f3(p1[0]), 20, f3(p1[1]), 30, 0, 11, f3(p2[0]), 21, f3(p2[1]), 31, 0],
        xdataCabo(t, g, metros, metrosRem, "VAO"));
      const info = ctxCabos.get(t) || { indice, totalMt, totalBt, mostrarMetragem: indice === 0 };
      const an = anotacaoCabo(t, { ini: p1, fim: p2, indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt, mostrarMetragem: info.mostrarMetragem, pos: t.anotacaoPos || null, escala: t.escalaAnotacao || 1 });
      if (!an) continue;
      if (an.guia) {
        ent2(body, "LINE", camada, [62, 7, 6, "Continuous", 48, "0.1", 100, "AcDbLine",
          10, f3(an.guia.x1), 20, f3(an.guia.y1), 30, 0, 11, f3(an.guia.x2), 21, f3(an.guia.y2), 31, 0],
          xdataCabo(t, g, metros, metrosRem, "GUIA_ANOT"));
      }
      if (an.bolha) {
        const bl = an.bolha;
        wPoligono(body, "LWPOLYLINE", camada, verticesBolhaBox(bl), [62, 7], xdataCabo(t, g, metros, metrosRem, ""));
      }
      for (const rk of an.riscos || []) {
        ent2(body, "LINE", camada, [62, rk.cor || 1, 6, "Continuous", 48, "0.1", 100, "AcDbLine",
          10, f3(rk.x1), 20, f3(rk.y1), 30, 0, 11, f3(rk.x2), 21, f3(rk.y2), 31, 0],
          xdataCabo(t, g, metros, metrosRem, ""));
      }
      for (const el of an.elementos || []) {
        ent2(body, "MTEXT", camada, [62, el.cor || 7, 100, "AcDbMText", 10, f3(el.x), 20, f3(el.y), 30, 0,
          40, f3(el.h || ANOT_CABO.alturaTexto), 41, "0", 71, 5, 72, 5, 1, el.texto, 7, "CADSUITE", 50, "0"],
          xdataCabo(t, g, metros, metrosRem, el.elemento || ""));
      }
    }
  }

  // --------------------------- TEXTOS LIVRES (MTEXT) ------------------------
  for (const tx of projeto.textos || []) {
    const conteudo = String(tx && tx.texto || "").replace(/\r?\n/g, "\\P");
    if (!conteudo.trim()) continue;
    const ha = normalizarHalign(tx.halign);
    const va = normalizarValign(tx.valign);
    const col = ha === "left" ? 0 : ha === "right" ? 2 : 1;
    const row = va === "top" ? 0 : va === "bottom" ? 2 : 1;
    const anexo = row * 3 + col + 1;
    const estilo = normalizarEstilo(tx.estilo || "CADSUITE");
    ent2(body, "MTEXT", tx.layer || "TEXTOS", [...corDxf({ aci: tx.cor, rgb: tx.rgb, trueColor: tx.trueColor }), 100, "AcDbMText",
      10, f3(tx.x), 20, f3(tx.y), 30, 0, 40, f3(tx.h || 2.5),
      41, f3(Number(tx.largura) > 0 ? tx.largura : 0), 71, anexo, 72, 5,
      1, conteudo, 7, estilo, 50, f3(tx.rot || 0)]);
  }

  // --------------------------- DESENHO LIVRE (editor CAD) -------------------
  for (const ent of projeto.desenho || []) {
    if (!ent || !ent.usuario) continue;
    const camada = ent.camada || "DESENHO";
    for (const pr of ent.prims || []) {
      const cor = Number(pr.aci) || 7;
      const corPr = corDxf({ aci: cor, rgb: pr.rgb, trueColor: pr.trueColor }, cor);
      const corLtPr = [...corPr, ...ltDxf(pr)];
      if (pr.t === "circle") {
        ent2(body, "CIRCLE", camada, [...corLtPr, 100, "AcDbCircle",
          10, f3(pr.c[0]), 20, f3(pr.c[1]), 30, 0, 40, f3(pr.r)]);
      } else if (pr.t === "poly") {
        const pts = pr.pts || [];
        if (pts.length < 2) continue;
        const extra = [...corLtPr, 100, "AcDbPolyline", 90, pts.length, 70, pr.closed ? 1 : 0];
        for (const q of pts) extra.push(10, f3(q[0]), 20, f3(q[1]));
        ent2(body, "LWPOLYLINE", camada, extra);
      } else if (pr.t === "text") {
        const cont = String(pr.txt || "").replace(/\r?\n/g, "\\P");
        ent2(body, "MTEXT", camada, [...corPr, 100, "AcDbMText",
          10, f3(pr.p[0]), 20, f3(pr.p[1]), 30, 0, 40, f3(pr.h || 2.5), 41, "0", 71, 5, 72, 5,
          1, cont, 7, normalizarEstilo(pr.style || "CADSUITE"), 50, f3(pr.rot || 0)]);
      }
    }
  }

  // --------------------------- ARRUAMENTO (OSM) ----------------------------
  if (projeto.arruamento) {
    for (const pts of projeto.arruamento.polylines || []) {
      if (!pts || pts.length < 3) continue;
      const extra = [62, 7, 100, "AcDbPolyline", 90, pts.length, 70, 1];
      for (const [ax, ay] of pts) extra.push(10, f3(ax), 20, f3(ay));
      ent2(body, "LWPOLYLINE", "ARRUAMENTO", extra);
    }
    for (const nm of projeto.arruamento.nomes || []) {
      if (!nm || !nm.texto) continue;
      ent2(body, "MTEXT", "ARRUAMENTO", [62, 8, 100, "AcDbMText", 10, f3(nm.x), 20, f3(nm.y), 30, 0,
        40, f3(nm.h || 2.5), 41, "0", 71, 5, 72, 5, 1, nm.texto, 7, "CADSUITE", 50, f3(nm.rot || 0)]);
    }
  }

  const header = [0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1015", 9, "$HANDSEED", 5, hx(HN + 16), 0, "ENDSEC"];
  return [...header, ...tabelas, ...blk, 0, "SECTION", 2, "ENTITIES", ...body, 0, "ENDSEC", ...objs, 0, "EOF"].join("\n") + "\n";
}

export { blocoPoste };
