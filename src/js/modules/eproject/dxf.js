/* Leitura/escrita DXF do Pre-processador eProject -> CadSuite (porte de
   core/dxf_reader.py, core/blocos.py e core/dxf_writer.py). Sem dependencias. */

import BLOCOS_DXF from "./blocos-template-dxf.js";
import { anotacaoPoste, ANOT, anotacaoCabo, contextoAnotacoesCabos, ANOT_CABO } from "./anotacao.js";
import BLOCOS_CADSUITE from "./blocos-template.js";
import { normalizarEstilo, normalizarHalign, normalizarValign, parseMtextDxf, repararTextoCorrompido, layoutTextoMundo, bboxTextoPrim } from "./texto.js";
import { normalizarCor, trueColorParaHex } from "./cores.js";
import { sincronizarAncoragensBT, pontosTrechoProjeto, posicaoPosteRemovido, posicaoPosteInstalado } from "./ancoragem.js";
import { CERCA_BLOCOS, blocosCercaParaDxf } from "./cerca.js";
import {
  listarBlocosUsuarioInternos, resolverBlocoPoste, blocosEstruturaPoste,
  normalizarEscalaBloco, blocoCadSuitePorNome, transformEstruturaMundo,
} from "./blocos-usuario.js";
import {
  quantidadePostesDe, posicoesPostes, serializarPostesExtrasXdata,
  parsePostesExtrasXdata, offsetPrincipalDe, serializarOffsetPrincipalXdata,
  parseOffsetPrincipalXdata, MAX_POSTES_POR_PONTO,
} from "./postes.js";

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
/* DXF R2007+ (AC1021) usa UTF-8: acentos e demais caracteres sao gravados
   literais. O escape legado \U+XXXX continua sendo aceito na leitura de
   arquivos antigos (AC1015 ou anteriores). */
function escaparUnicodeDxf(s) {
  return repararTextoCorrompido(String(s == null ? "" : s))
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD")
    .replace(/\u0000/g, "");
}
function decodificarUnicodeDxf(s) {
  const dec = String(s == null ? "" : s).replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  return repararTextoCorrompido(dec);
}

/* --------------------------------------------------------------- pares ---- */
export function paresDxf(texto) {
  const linhas = String(texto || "").split(/\r?\n/);
  const out = [];
  for (let i = 0; i + 1 < linhas.length; i += 2) {
    const code = parseInt(linhas[i].trim(), 10);
    if (!Number.isFinite(code)) continue;
    // Grupos 1/3 sao conteudo de texto: nao aparar (espaco na fronteira entre
    // grupos 3 e 1 do MTEXT e parte do texto).
    out.push([code, (code === 1 || code === 3) ? linhas[i + 1] : linhas[i + 1].trim()]);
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
export function transformarPrim(pr, fn) {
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
    const s = p.s || 1;
    pr.p = p.p; pr.rot = (pr.rot || 0) + (p.drot || 0); pr.h = pr.h * s;
    if (pr.boxW) pr.boxW = pr.boxW * Math.abs(s);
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
  const push = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const last = poly[poly.length - 1];
    if (last && last[0] === x && last[1] === y) return;
    poly.push([x, y]);
  };
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    push(r4(a.x), r4(a.y));
    const b = verts[(i + 1) % verts.length];
    if (i === verts.length - 1 && !fechada) break;
    if (comBulge && a.b) {
      for (const q of bulgePontos([a.x, a.y], [b.x, b.y], a.b)) push(r4(q[0]), r4(q[1]));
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
      // 2 vertices com bulge formam um circulo/arco fechado (ex.: HATCH SOLID
      // de contorno circular em blocos de equipamento).
      if (verts.length >= 2 && (verts.length >= 3 || !!bu)) {
        pts = pontosDePolilinha(verts, !!fechada, !!bu);
      }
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
    valign: va === 1 ? "bottom" : va === 2 ? "middle" : va === 3 ? "top" : "alphabetic",
  };
}

function decodificarTextoTxt(s) {
  return String(s || "")
    .replace(/%%d/gi, "°").replace(/%%p/gi, "±")
    .replace(/%%c/gi, "Ø").replace(/%%%/g, "%");
}

const PRIMS_MAX_POR_ENTIDADE = 50000;

function primsDeRecs(recs, defs, layers, layersLt, depth = 0, herdadaAci = null, herdadaLt = null, out = [], stats = null) {
  if (depth > 5) {
    if (stats) stats.profundidade += 1;
    return out;
  }
  if (out.length > PRIMS_MAX_POR_ENTIDADE) {
    if (stats) stats.truncadas += 1;
    return out;
  }
  for (let idx = 0; idx < recs.length; idx++) {
    const rec = recs[idx];
    const t = rec.type;
    if (t === "ENDBLK" || t === "SEQEND" || t === "ATTDEF") continue;
    const aci = aciDe(rec, layers, herdadaAci);
    const lt = ltDe(rec, layersLt, herdadaLt);
    const ltS = gn(rec, 48, 1) || 1;
    const cor = corAci(aci);
    const tcRaw = parseInt(g1(rec, 420, ""), 10);
    const extraCor = Number.isFinite(tcRaw) ? { trueColor: tcRaw, rgb: trueColorParaHex(tcRaw) } : {};
    // Propriedades originais do objeto: camada, modo da cor (ByLayer/ByBlock/ACI),
    // modo do linetype (ByLayer/ByBlock/explicito) e lineweight. Mantidas no JSON
    // e reaplicadas no DXF (principalmente nas definicoes de bloco).
    const camadaRec = g1(rec, 8, "0") || "0";
    const cRawTxt = g1(rec, 62, "");
    const cRawNum = parseInt(cRawTxt === "" ? "256" : cRawTxt, 10);
    const corModo = !Number.isFinite(cRawNum) || cRawNum === 256 ? "bylayer" : (cRawNum === 0 ? "byblock" : "aci");
    const ltRawTxt = String(g1(rec, 6, "") || "").trim().toUpperCase();
    const ltModo = !ltRawTxt || ltRawTxt === "BYLAYER" ? "bylayer" : (ltRawTxt === "BYBLOCK" ? "byblock" : "aci");
    const lwTxt = g1(rec, 370, "");
    const lwNum = lwTxt === "" ? null : parseInt(lwTxt, 10);
    const estiloPrim = { layer: camadaRec, corModo, ltModo };
    if (Number.isFinite(lwNum)) estiloPrim.lw = lwNum;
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
      const sub = primsDeRecs(filhos, defs, layers, layersLt, depth + 1, aci, lt, [], stats);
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
        closed: false, fill: false, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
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
      out.push({ t: "poly", pts: pontosDePolilinha(pts, fechada, true), closed: fechada, fill: false, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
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
        out.push({ t: "poly", pts: pontosDePolilinha(vs, fechada, true), closed: fechada, fill: false, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
      }
    } else if (t === "CIRCLE") {
      out.push({ t: "circle", c: [r4(gn(rec, 10)), r4(gn(rec, 20))], r: r4(gn(rec, 40)),
        fill: false, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
    } else if (t === "ARC") {
      const pts = arcPontos(gn(rec, 10), gn(rec, 20), gn(rec, 40), gn(rec, 50), gn(rec, 51));
      out.push({ t: "poly", pts, closed: false, fill: false, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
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
      out.push({ t: "poly", pts, closed: true, fill: false, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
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
      if (pts.length >= 3) out.push({ t: "poly", pts, closed: true, fill: true, aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
    } else if (t === "POINT") {
      out.push({ t: "point", p: [r4(gn(rec, 10)), r4(gn(rec, 20))], aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim });
    } else if (t === "VIEWPORT") {
      // Viewport de papel (layout): recorte retangular do espaco Modelo.
      const w = gn(rec, 40, 0), h = gn(rec, 41, 0);
      const statusTxt = g1(rec, 68, "1");
      const statusNum = statusTxt === "" ? 1 : parseInt(statusTxt, 10);
      if (w > 1e-6 && h > 1e-6 && statusNum !== 0) {
        let vh = gn(rec, 45, 0);
        if (!(vh > 1e-9)) vh = h;
        out.push({
          t: "viewport", x: r4(gn(rec, 10)), y: r4(gn(rec, 20)), w: r4(w), h: r4(h),
          cx: r4(gn(rec, 12)), cy: r4(gn(rec, 22)), alturaModelo: r4(vh),
          vpId: parseInt(g1(rec, 69, "0"), 10) || 0, ligado: true,
          aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim,
        });
      }
    } else if (t === "HATCH") {
      for (const hp of polysHatch(rec, aci, lt, cor)) { hp.ltS = ltS; Object.assign(hp, estiloPrim, extraCor); out.push(hp); }
    } else if (t === "TEXT" || t === "MTEXT" || t === "ATTRIB") {
      const ehMtext = t === "MTEXT";
      const converterTexto = t === "TEXT"; // TEXT vira MTEXT (boxW 0/auto)
      let txt = "", runs = null;
      if (ehMtext) {
        // DXF MTEXT: os grupos 3 trazem os pedacos anteriores ao grupo 1.
        const bruto = gAll(rec, 3).join("") + g1(rec, 1, "");
        const parsed = parseMtextDxf(bruto);
        txt = parsed.texto; runs = parsed.runs;
      } else {
        txt = decodificarUnicodeDxf(decodificarTextoTxt(g1(rec, 1, ""))).trim();
      }
      if (txt) {
        const h = gn(rec, 40, 0.5) || 0.5;
        const al = alinhamentoTexto(rec);
        let px = gn(rec, 10), py = gn(rec, 20);
        if (!ehMtext) {
          const ha = parseInt(g1(rec, 72, "0"), 10) || 0;
          const va = parseInt(g1(rec, 73, "0"), 10) || 0;
          if ((ha !== 0 || va !== 0) && g1(rec, 11, "") !== "") { px = gn(rec, 11); py = gn(rec, 21); }
        }
        let rot = gn(rec, 50);
        if (ehMtext && g1(rec, 50, "") === "" && (gn(rec, 11, 0) || gn(rec, 21, 0))) {
          rot = (Math.atan2(gn(rec, 21), gn(rec, 11)) * 180) / Math.PI;
        }
        const prim = { t: "text", p: [r4(px), r4(py)], h: r4(h), rot: r2(rot), txt,
          aci, lt, ltS, color: cor, ...extraCor, ...estiloPrim, halign: al.halign, valign: al.valign,
          style: g1(rec, 7, "STANDARD") || "STANDARD" };
        if (ehMtext || converterTexto) {
          prim.mtext = true;
          prim.boxW = ehMtext ? r4(gn(rec, 41, 0)) : 0;
          prim.lf = ehMtext ? gn(rec, 44, 0) : 0;
          prim.dir = ehMtext ? (parseInt(g1(rec, 72, "1"), 10) || 1) : 1;
          if (converterTexto) {
            prim.valign = al.valign === "alphabetic" ? "bottom" : al.valign;
            prim.halign = al.halign || "left";
          }
          if (ehMtext) {
            prim.attach = parseInt(g1(rec, 71, "1"), 10) || 1;
          } else {
            // TEXT convertido para MTEXT: o alinhamento original define o
            // ponto de ancoragem (attach) para o texto nao deslocar.
            const col = prim.halign === "center" || prim.halign === "middle" ? 1 : prim.halign === "right" ? 2 : 0;
            const row = prim.valign === "top" ? 0 : prim.valign === "middle" ? 1 : 2;
            prim.attach = row * 3 + col + 1;
          }
          if (runs && runs.some((r) => r.aci != null)) prim.runs = runs;
          // Direcao de leitura vertical (2 = topo->base, 4 = base->topo).
          if (ehMtext && prim.dir === 2) prim.rot = r2(prim.rot - 90);
          else if (ehMtext && prim.dir === 4) prim.rot = r2(prim.rot + 90);
        }
        out.push(prim);
      }
    }
  }
  return out;
}

function textoDeRec(rec) {
  if (rec.type === "MTEXT") {
    // Mantem as quebras de linha do MTEXT (\P) para o canvas e o DXF desenharem
    // cada paragrafo na sua linha (bolha/ramais com mais de uma linha).
    const bruto = gAll(rec, 3).join("") + g1(rec, 1, "");
    return parseMtextDxf(bruto).texto;
  }
  return decodificarUnicodeDxf(decodificarTextoTxt(g1(rec, 1, ""))).trim();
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
      const bb = bboxTextoPrim(p);
      minx = Math.min(minx, bb.x1); maxx = Math.max(maxx, bb.x2);
      miny = Math.min(miny, bb.y1); maxy = Math.max(maxy, bb.y2);
    }
  }
  if (!Number.isFinite(minx)) return null;
  return [r4(minx), r4(miny), r4(maxx), r4(maxy)];
}

function extrairBlocosGeometria(defs, nomes, layers, layersLt, stats = null) {
  const out = {};
  for (const nome of nomes) {
    const recs = defs.get(nome);
    if (!recs) { out[nome] = { prims: [], bbox: null }; continue; }
    const prims = primsDeRecs(recs, defs, layers, layersLt, 0, null, null, [], stats);
    out[nome] = { prims, bbox: bboxPrims(prims) };
  }
  return out;
}

function nomeBlocoSistemaDesenho(nome) {
  const up = String(nome || "").trim().toUpperCase();
  return !up || up.startsWith("POSTE_") || up.startsWith("CS_") || up.startsWith("FLY_") || up.startsWith("*");
}

/* Definicoes dos blocos importados referenciados no Model (symbols, cercas,
   equipamentos etc.), em coordenadas locais do bloco. Permite ao JSON e ao
   DXF preservarem os INSERTs/blocos em vez de explodir tudo em primitivas. */
function extrairBlocosDesenho(entidades, defs, layers, layersLt, stats = null, propsBlocos = null) {
  const out = {};
  const vistos = new Set();
  for (const ent of entidades || []) {
    if (!ent || ent.tipo !== "INSERT" || !ent.bloco) continue;
    const nome = String(ent.bloco).trim();
    if (nomeBlocoSistemaDesenho(nome)) continue;
    const chave = nome.toUpperCase();
    if (vistos.has(chave)) continue;
    const recs = defs.get(nome);
    if (!recs) continue;
    vistos.add(chave);
    const base = Array.isArray(recs._base) ? recs._base : [0, 0];
    let prims = primsDeRecs(recs, defs, layers, layersLt, 0, null, null, [], stats);
    if (base[0] || base[1]) prims = transladarPrimsDxf(prims, -base[0], -base[1]);
    const props = propsBlocos ? (propsBlocos.get(nome) || propsBlocos.get(chave) || null) : null;
    out[nome] = {
      base: [Number(base[0]) || 0, Number(base[1]) || 0],
      description: String(recs._description || ""),
      flags: Number(recs._flags) || 0,
      ...(props ? {
        units: Number(props.units) || 0,
        explodable: props.explodable !== false,
        scaleUniformly: !!props.scaleUniformly,
      } : {}),
      prims,
      bbox: bboxPrims(prims),
    };
  }
  return out;
}

function transladarPrimsDxf(prims, dx, dy) {
  const ox = Number(dx) || 0, oy = Number(dy) || 0;
  const out = [];
  for (const pr of prims || []) {
    if (!pr) continue;
    let c;
    try { c = JSON.parse(JSON.stringify(pr)); } catch (e) { c = Object.assign({}, pr); }
    if (c.t === "poly") {
      c.pts = (c.pts || []).map((q) => [r4(q[0] + ox), r4(q[1] + oy)]);
    } else if (c.t === "circle") {
      c.c = [r4(c.c[0] + ox), r4(c.c[1] + oy)];
    } else if (c.t === "point" || c.t === "text") {
      c.p = [r4(c.p[0] + ox), r4(c.p[1] + oy)];
    } else if (c.t === "hatch") {
      c.loops = (c.loops || []).map((lp) => (lp || []).map((q) => [r4(q[0] + ox), r4(q[1] + oy)]));
      for (const pl of c.lines || []) {
        if (pl && Array.isArray(pl.base)) pl.base = [r4(pl.base[0] + ox), r4(pl.base[1] + oy)];
      }
    } else if (c.t === "viewport") {
      c.x = r4((Number(c.x) || 0) + ox); c.y = r4((Number(c.y) || 0) + oy);
    }
    out.push(c);
  }
  return out;
}

/* Converte prims do canvas para entidades DXF simples (usadas na definicao
   de bloco do usuario no escritor). */
export function primsParaDxfEnts(prims) {
  const out = [];
  const estilo = (pr) => {
    const o = {};
    if (pr.layer) o.layer = pr.layer;
    if (pr.corModo) o.corModo = pr.corModo;
    if (pr.aci != null) o.aci = pr.aci;
    if (pr.rgb != null) o.rgb = pr.rgb;
    if (pr.trueColor != null) o.trueColor = pr.trueColor;
    if (pr.lt != null) o.lt = pr.lt;
    if (pr.ltModo) o.ltModo = pr.ltModo;
    if (pr.ltS != null) o.ltS = pr.ltS;
    if (pr.lw != null) o.lw = pr.lw;
    return o;
  };
  for (const pr of prims || []) {
    if (!pr) continue;
    const st = estilo(pr);
    if (pr.t === "poly") {
      const pts = (pr.pts || []).map((q) => [Number(q[0]) || 0, Number(q[1]) || 0]);
      if (pts.length < 2) continue;
      if (pr.fill && pr.closed && pts.length >= 3) {
        out.push(Object.assign({ t: "HATCH", solid: true, loops: [pts], angle: 0, scale: 1, lines: [] }, st));
      } else if (pts.length === 2 && !pr.closed) {
        out.push(Object.assign({ t: "LINE", a: pts[0], b: pts[1] }, st));
      } else {
        out.push(Object.assign({ t: "PLINE", pts, closed: !!pr.closed }, st));
      }
    } else if (pr.t === "circle") {
      if (Number(pr.r) > 0) out.push(Object.assign({ t: "CIRCLE", p: [Number(pr.c[0]) || 0, Number(pr.c[1]) || 0], r: Number(pr.r) }, st));
    } else if (pr.t === "point") {
      out.push(Object.assign({ t: "POINT", p: [Number(pr.p[0]) || 0, Number(pr.p[1]) || 0] }, st));
    } else if (pr.t === "text") {
      const temAttach = pr.attach != null && Number.isFinite(parseInt(pr.attach, 10));
      out.push(Object.assign({
        t: "MTEXT", p: [Number(pr.p[0]) || 0, Number(pr.p[1]) || 0],
        h: Number(pr.h) || 0.5, rot: Number(pr.rot) || 0,
        txt: String(pr.txt == null ? "" : pr.txt), runs: pr.runs || null,
        style: String(pr.style || "STANDARD"),
        mtext: true,
        halign: pr.halign != null ? pr.halign : (temAttach ? undefined : "center"),
        valign: pr.valign != null ? pr.valign : (temAttach ? undefined : "middle"),
        attach: temAttach ? parseInt(pr.attach, 10) : undefined,
        dir: pr.dir != null ? pr.dir : 1,
        boxW: Number(pr.boxW) > 0 ? Number(pr.boxW) : 0,
        lf: Number(pr.lf) > 0 ? Number(pr.lf) : 0,
      }, st));
    } else if (pr.t === "hatch" || pr.t === "HATCH") {
      out.push(Object.assign({}, pr, { t: "HATCH" }));
    }
  }
  return out;
}

/* Desfaz a transformacao do INSERT (escala, rotacao e translacao) sobre as
   primitivas expandidas da entidade, devolvendo a geometria local do bloco.
   Permite preservar blocos do usuario/copiados como INSERT + definicao. */
export function primsLocaisDoInsert(ent) {
  const prims = Array.isArray(ent && ent.prims) ? ent.prims : [];
  const out = [];
  for (const pr of prims) {
    if (!pr) continue;
    let c;
    try { c = JSON.parse(JSON.stringify(pr)); } catch (e) { c = Object.assign({}, pr); }
    out.push(c);
  }
  if (!out.length) return out;
  const ix = Array.isArray(ent.insercao) ? (Number(ent.insercao[0]) || 0) : 0;
  const iy = Array.isArray(ent.insercao) ? (Number(ent.insercao[1]) || 0) : 0;
  const rotDeg = Number(ent.rotacao) || 0;
  let sx = Number(ent.escalaX); if (!Number.isFinite(sx) || Math.abs(sx) < 1e-12) sx = 1;
  let sy = Number(ent.escalaY); if (!Number.isFinite(sy) || Math.abs(sy) < 1e-12) sy = 1;
  const avg = (Math.abs(sx) + Math.abs(sy)) / 2 || 1;
  const rad = (rotDeg * Math.PI) / 180;
  const ca = Math.cos(rad), sa = Math.sin(rad);
  const inv = (x, y) => {
    const dx = (Number(x) || 0) - ix, dy = (Number(y) || 0) - iy;
    const ux = dx * ca + dy * sa;
    const uy = -dx * sa + dy * ca;
    return [r4(ux / sx), r4(uy / sy)];
  };
  for (const c of out) {
    if (c.t === "poly") {
      c.pts = (c.pts || []).map((q) => inv(q[0], q[1]));
    } else if (c.t === "circle") {
      c.c = inv(c.c[0], c.c[1]);
      c.r = r4(Math.abs(Number(c.r) || 0) / avg);
    } else if (c.t === "point") {
      c.p = inv(c.p[0], c.p[1]);
    } else if (c.t === "text") {
      c.p = inv(c.p[0], c.p[1]);
      c.rot = r4((Number(c.rot) || 0) - rotDeg);
      c.h = r4((Number(c.h) || 0) / avg);
      if (Number(c.boxW) > 0) c.boxW = r4(Number(c.boxW) / avg);
    } else if (c.t === "hatch") {
      c.loops = (c.loops || []).map((lp) => (lp || []).map((q) => inv(q[0], q[1])));
      for (const pl of c.lines || []) {
        if (!pl) continue;
        if (Array.isArray(pl.base) && pl.base.length >= 2) pl.base = inv(pl.base[0], pl.base[1]);
        pl.angle = r4((Number(pl.angle) || 0) - rotDeg);
        const ox = Number(pl.offset && pl.offset[0]) || 0, oy = Number(pl.offset && pl.offset[1]) || 0;
        const rx = ox * ca + oy * sa, ry = -ox * sa + oy * ca;
        pl.offset = [r4(rx / avg), r4(ry / avg)];
      }
    } else if (c.t === "viewport") {
      c.x = r4((Number(c.x) || 0) - ix);
      c.y = r4((Number(c.y) || 0) - iy);
      c.w = r4((Number(c.w) || 0) / Math.abs(sx));
      c.h = r4((Number(c.h) || 0) / Math.abs(sy));
    }
  }
  return out;
}
/* Le todas as definicoes de bloco (nao-system) do DXF com a geometria ja
   relativa ao ponto de insercao (origem do bloco = base do INSERT). Usado
   pela biblioteca de blocos para importar/embutir blocos a partir de um DXF. */
export function lerBlocosDxf(texto, opcoes = {}) {
  const pares = paresDxf(texto);
  const secs = lerSecoes(pares);
  const layers = new Map();
  const layersLt = new Map();
  for (const rec of secs.TABLES || []) {
    if (rec.type === "LAYER") {
      const nome = g1(rec, 2, "");
      const cor = Math.abs(parseInt(g1(rec, 62, "7"), 10)) || 7;
      if (nome) {
        layers.set(nome, cor);
        layersLt.set(nome, g1(rec, 6, "CONTINUOUS") || "CONTINUOUS");
      }
    }
  }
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
  const stats = { truncadas: 0, profundidade: 0 };
  const blocos = [];
  const ignorados = [];
  for (const [nome, recs] of defs) {
    if (!nome) continue;
    if (nome.startsWith("*")) { ignorados.push(nome); continue; }
    const base = Array.isArray(recs._base) ? recs._base : [0, 0];
    let prims = primsDeRecs(recs, defs, layers, layersLt, 0, null, null, [], stats);
    if (base[0] || base[1]) prims = transladarPrimsDxf(prims, -base[0], -base[1]);
    const bbox = bboxPrims(prims);
    blocos.push({
      nome,
      base: [Number(base[0]) || 0, Number(base[1]) || 0],
      prims,
      bbox,
      vazia: !prims.length,
      totalPrims: prims.length,
    });
  }
  blocos.sort((a, b) => a.nome.localeCompare(b.nome));
  const avisos = [];
  if (stats.truncadas) avisos.push(`Limite de ${PRIMS_MAX_POR_ENTIDADE} primitivas excedido em ${stats.truncadas} bloco(s).`);
  if (stats.profundidade) avisos.push(`Blocos aninhados acima de 5 niveis limitados em ${stats.profundidade} ocorrencia(s).`);
  void opcoes;
  return {
    ok: true, blocos, ignorados,
    temBlocos: blocos.length > 0,
    avisos,
  };
}

function extrairDesenho(entities, defs, layers, layersLt, stats = null) {
  const out = [];
  for (let ei = 0; ei < entities.length; ei++) {
    const rec = entities[ei];
    if (!rec || rec.type === "SEQEND" || rec.type === "ATTRIB") continue;
    const camada = g1(rec, 8, "0");
    const prims = [];
    primsDeRecs([rec], defs, layers, layersLt, 0, null, null, prims, stats);
    if (!prims.length) {
      // INSERT sem bloco definido ainda pode ter atributos: avanca o SEQEND.
      if (rec.type === "INSERT") {
        let j = ei + 1;
        while (j < entities.length && entities[j] && entities[j].type === "ATTRIB") j++;
        if (j < entities.length && entities[j] && entities[j].type === "SEQEND") ei = j;
      }
      continue;
    }
    const xd = xdataCadsuite(rec);
    const corCam = layers.get(camada) || layers.get(camada.trim()) || null;
    const ltCam = layersLt.get(camada) || layersLt.get(camada.trim()) || null;
    const cEntTxt = g1(rec, 62, "");
    const cEntNum = parseInt(cEntTxt === "" ? "256" : cEntTxt, 10);
    const corModoEnt = !Number.isFinite(cEntNum) || cEntNum === 256 ? "bylayer" : (cEntNum === 0 ? "byblock" : "aci");
    const ltEntTxt = String(g1(rec, 6, "") || "").trim().toUpperCase();
    const ltModoEnt = !ltEntTxt || ltEntTxt === "BYLAYER" ? "bylayer" : (ltEntTxt === "BYBLOCK" ? "byblock" : "aci");
    const ltSEnt = gn(rec, 48, 1) || 1;
    const lwEntTxt = g1(rec, 370, "");
    const lwEnt = lwEntTxt === "" ? null : parseInt(lwEntTxt, 10);
    const tcEnt = parseInt(g1(rec, 420, ""), 10);
    const ent = {
      tipo: rec.type,
      camada,
      camadaCor: corCam,
      camadaLt: ltCam ? String(ltCam).toUpperCase() : null,
      aci: aciDe(rec, layers, null),
      lt: ltDe(rec, layersLt, null),
      corModo: corModoEnt,
      ltModo: ltModoEnt,
      ltS: ltSEnt,
      ...(Number.isFinite(lwEnt) ? { lw: lwEnt } : {}),
      ...(Number.isFinite(tcEnt) ? { trueColor: tcEnt, rgb: trueColorParaHex(tcEnt) } : {}),
      bloco: rec.type === "INSERT" ? g1(rec, 2, "") : "",
      insercao: rec.type === "INSERT" ? [r4(gn(rec, 10)), r4(gn(rec, 20))] : null,
      rotacao: rec.type === "INSERT" ? r2(gn(rec, 50)) : 0,
      escalaX: rec.type === "INSERT" ? (gn(rec, 41, 1) || 1) : 1,
      escalaY: rec.type === "INSERT" ? (gn(rec, 42, 1) || 1) : 1,
      papel: String(xd.PAPEL || "").toUpperCase(),
      elemento: String(xd.ELEMENTO || "").toUpperCase(),
      guid: String(xd.GUID || ""),
      idXdata: String(xd.ID || ""),
      prims,
    };
    // Atributos (ATTRIB) que seguem um INSERT ate o SEQEND: viram prims de
    // texto editaveis e metadados em ent.atributos (tag/valor).
    if (rec.type === "INSERT") {
      const atributos = [];
      let j = ei + 1;
      while (j < entities.length && entities[j] && entities[j].type === "ATTRIB") {
        const ar = entities[j];
        const tag = String(g1(ar, 2, "") || "").trim();
        const antes = prims.length;
        const invisivel = (parseInt(g1(ar, 70, "0"), 10) & 1) !== 0;
        primsDeRecs([ar], defs, layers, layersLt, 0, null, null, prims, stats);
        let pr = prims.length > antes && prims[antes] && prims[antes].t === "text" ? prims[antes] : null;
        if (!pr) {
          // ATTRIB com valor vazio continua editavel no card.
          const h = gn(ar, 40, 0.5) || 0.5;
          const al = alinhamentoTexto(ar);
          const px = g1(ar, 11, "") !== "" && (parseInt(g1(ar, 72, "0"), 10) || parseInt(g1(ar, 73, "0"), 10)) ? gn(ar, 11) : gn(ar, 10);
          const py = g1(ar, 21, "") !== "" && (parseInt(g1(ar, 72, "0"), 10) || parseInt(g1(ar, 73, "0"), 10)) ? gn(ar, 21) : gn(ar, 20);
          pr = {
            t: "text", p: [r4(px), r4(py)], h: r4(h), rot: r2(gn(ar, 50)), txt: "",
            aci: aciDe(ar, layers, null), lt: ltDe(ar, layersLt, null), ltS: gn(ar, 48, 1) || 1,
            color: corAci(aciDe(ar, layers, null)), halign: al.halign, valign: al.valign,
            style: g1(ar, 7, "STANDARD") || "STANDARD",
          };
          prims.push(pr);
        }
        const idxPrim = prims.indexOf(pr);
        pr.atributoTag = tag;
        if (invisivel) pr.atributoInvisivel = true;
        pr.aciAtributo = true;
        atributos.push({ tag: tag || ("ATTR" + (atributos.length + 1)), valor: pr.txt || "", primIdx: idxPrim, invisivel });
        j++;
      }
      if (atributos.length) ent.atributos = atributos;
      if (j < entities.length && entities[j] && entities[j].type === "SEQEND") ei = j;
    }
    out.push(ent);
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
    } else if (pr.t === "viewport") {
      minx = Math.min(minx, pr.x - pr.w / 2); maxx = Math.max(maxx, pr.x + pr.w / 2);
      miny = Math.min(miny, pr.y - pr.h / 2); maxy = Math.max(maxy, pr.y + pr.h / 2);
    } else if (pr.t === "hatch") {
      for (const loop of pr.loops || []) for (const q of loop) {
        if (q[0] < minx) minx = q[0]; if (q[0] > maxx) maxx = q[0];
        if (q[1] < miny) miny = q[1]; if (q[1] > maxy) maxy = q[1];
      }
    } else if (pr.t === "text") {
      const bb = bboxTextoPrim(pr);
      minx = Math.min(minx, bb.x1); maxx = Math.max(maxx, bb.x2);
      miny = Math.min(miny, bb.y1); maxy = Math.max(maxy, bb.y2);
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
  if (n.includes("REALOC")) return "Realocando";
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
function parseTransformEstruturasXdata(txt) {
  const out = {};
  for (const parte of String(txt || "").split(";")) {
    const i = parte.indexOf("=");
    if (i <= 0) continue;
    const chave = parte.slice(0, i).trim().toUpperCase();
    const nums = parte.slice(i + 1).split(",").map((x) => Number(String(x).trim()));
    if (!chave || nums.length < 3 || !nums.every((n) => Number.isFinite(n))) continue;
    const rot = ((nums[0] % 360) + 360) % 360;
    const dx = Math.round(nums[1] * 1e4) / 1e4;
    const dy = Math.round(nums[2] * 1e4) / 1e4;
    if (Math.abs(rot) < 1e-4 && Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) continue;
    out[chave] = { rot: Math.round(rot * 1e4) / 1e4, dx, dy };
  }
  return out;
}
function serializeTransformEstruturas(p) {
  const ex = p && p.extras && p.extras.estruturas;
  if (!ex || typeof ex !== "object") return "";
  const partes = [];
  for (const [k, v] of Object.entries(ex)) {
    if (!k || !v) continue;
    const rot = Number(v.rot) || 0, dx = Number(v.dx) || 0, dy = Number(v.dy) || 0;
    if (Math.abs(rot) < 1e-4 && Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) continue;
    partes.push(`${String(k).toUpperCase()}=${rot.toFixed(4)},${dx.toFixed(4)},${dy.toFixed(4)}`);
  }
  return partes.join(";");
}
function separarQuantidadeCodigo(txt) {
  const s = String(txt || "").trim();
  const m = /^(\d{1,3})\s+(.+)$/.exec(s);
  if (m) {
    const q = parseInt(m[1], 10);
    if (q >= 1 && q <= MAX_POSTES_POR_PONTO) return { quantidade: q, codigo: m[2].trim() };
  }
  return { quantidade: 1, codigo: s };
}
function dadosXdataPoste(xd) {
  const operacao = operacaoXdataPoste(xd.OPERACAO || "", xd.BLOCO || "");
  const estruturasTransform = parseTransformEstruturasXdata(xd.ESTRUTURAS_TRANSFORM);
  const itens = separarItensXdata(xd.ESTRUTURAS);
  let quantidadePostes = Math.max(1, Math.min(MAX_POSTES_POR_PONTO, parseInt(xd.QUANTIDADE_POSTES, 10) || 1));
  let codigo = null;
  for (let i = 0; i < Math.min(itens.length, 3); i++) {
    const sep = separarQuantidadeCodigo(itens[i]);
    const c = lerCodigoPosteXdata(sep.codigo);
    if (c) {
      codigo = c;
      if (sep.quantidade > 1) quantidadePostes = Math.min(MAX_POSTES_POR_PONTO, sep.quantidade);
      itens.splice(i, 1); break;
    }
  }
  const postesExtras = quantidadePostes > 1
    ? parsePostesExtrasXdata(xd.POSTES_EXTRAS).slice(0, quantidadePostes - 1) : [];
  const offsetPrincipal = parseOffsetPrincipalXdata(xd.OFFSET_PRINCIPAL);
  const pontoX = String(xd.PONTO_X == null ? "" : xd.PONTO_X).trim();
  const pontoY = String(xd.PONTO_Y == null ? "" : xd.PONTO_Y).trim();
  const px = Number(pontoX), py = Number(pontoY);
  const ponto = pontoX !== "" && pontoY !== "" && Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
  const extraPostes = { quantidadePostes, postesExtras, offsetPrincipal, ponto };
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
      operacao, tipo, altura, esforco, barramento, ramais, ...extraRealoca, ...extraPostes, estruturasTransform,
      estruturasManter: [], estruturasInstalar: unicosXdata(itens.concat(instalar)), estruturasRemover: remover,
    };
  }
  if (operacao === "Remover") {
    return {
      operacao, tipo, altura, esforco, barramento, ramais, ...extraRealoca, ...extraPostes, estruturasTransform,
      estruturasManter: [], estruturasInstalar: instalar,
      estruturasRemover: unicosXdata(remover.concat(itens)),
    };
  }
  const instSet = new Set(instalar.map((s) => s.toUpperCase()));
  const remSet = new Set(remover.map((s) => s.toUpperCase()));
  const manter = unicosXdata(itens.filter((s) => !instSet.has(s.toUpperCase()) && !remSet.has(s.toUpperCase())));
  return {
    operacao, tipo, altura, esforco, barramento, ramais, ...extraRealoca, ...extraPostes, estruturasTransform,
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
    pontosSemTipo: [], avisos: [], estilosOrigem: {},
  };

  // camadas (cor ACI + linetype), estilos, definicoes de bloco e linetypes
  const stats = { truncadas: 0, profundidade: 0 };
  const layers = new Map();
  const layersLt = new Map();
  const camadasInfo = new Map();
  const estilosOrigem = {};
  const blocosProps = new Map();
  const ltDefs = { CERCA: { pattern: [1.20, -0.13, 0, -0.13], complex: true, marker: "X", markerScale: 0.25 } };
  for (const rec of secs.TABLES || []) {
    if (rec.type === "LAYER") {
      const nome = g1(rec, 2, "");
      const aciRawTxt = g1(rec, 62, "7");
      const aciRaw = parseInt(aciRawTxt, 10);
      const cor = Math.abs(Number.isFinite(aciRaw) ? aciRaw : 7) || 7;
      const lt = String(g1(rec, 6, "CONTINUOUS") || "CONTINUOUS").trim().toUpperCase() || "CONTINUOUS";
      if (nome) {
        layers.set(nome, cor);
        layersLt.set(nome, lt);
        const info = { cor, lt };
        if (Number.isFinite(aciRaw) && aciRaw < 0) info.on = false;
        const f70Txt = g1(rec, 70, "");
        const f70 = parseInt(f70Txt, 10);
        if (f70Txt !== "" && Number.isFinite(f70) && f70) info.flags = f70;
        const lwTxt = g1(rec, 370, "");
        const lw = parseInt(lwTxt, 10);
        if (lwTxt !== "" && Number.isFinite(lw)) info.lw = lw;
        const tcTxt = g1(rec, 420, "");
        const tc = parseInt(tcTxt, 10);
        if (tcTxt !== "" && Number.isFinite(tc)) info.trueColor = tc;
        const plotTxt = g1(rec, 290, "");
        if (plotTxt !== "") info.plot = plotTxt !== "0";
        camadasInfo.set(nome, info);
      }
    } else if (rec.type === "STYLE") {
      const nome = String(g1(rec, 2, "")).trim();
      if (!nome) continue;
      const num = (code, def) => { const v = parseFloat(g1(rec, code, "")); return Number.isFinite(v) ? v : def; };
      estilosOrigem[nome] = {
        font: String(g1(rec, 3, "") || "").trim(),
        bigFont: String(g1(rec, 4, "") || "").trim(),
        height: num(40, 0),
        widthFactor: num(41, 1) || 1,
        oblique: num(50, 0),
        lastHeight: num(42, 0),
        styleFlags: parseInt(g1(rec, 70, "0"), 10) || 0,
        flags: parseInt(g1(rec, 71, "0"), 10) || 0,
      };
    } else if (rec.type === "BLOCK_RECORD") {
      const nome = String(g1(rec, 2, "") || "").trim();
      if (!nome) continue;
      const unitsTxt = g1(rec, 70, "");
      const units = parseInt(unitsTxt, 10);
      const exTxt = g1(rec, 280, "");
      const suTxt = g1(rec, 281, "");
      blocosProps.set(nome, {
        units: Number.isFinite(units) ? units : 0,
        explodable: exTxt === "" ? true : exTxt !== "0",
        scaleUniformly: suTxt === "" ? false : suTxt !== "0",
      });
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
  res.estilosOrigem = estilosOrigem;
  res.camadasOrigem = {};
  for (const [nome, cor] of layers) {
    const info = camadasInfo.get(nome) || { cor, lt: String(layersLt.get(nome) || "CONTINUOUS").trim().toUpperCase() || "CONTINUOUS" };
    res.camadasOrigem[nome] = info;
  }
  // definicoes de bloco (com ponto de base 10/20, descricao e flags do BLOCK)
  const defs = new Map();
  let atual = null;
  for (const rec of secs.BLOCKS || []) {
    if (rec.type === "BLOCK") {
      atual = {
        nome: g1(rec, 2, ""), recs: [], base: [gn(rec, 10, 0), gn(rec, 20, 0)],
        description: g1(rec, 4, ""), flags: parseInt(g1(rec, 70, "0"), 10) || 0,
      };
      if (atual.nome) {
        atual.recs._base = atual.base;
        atual.recs._description = atual.description;
        atual.recs._flags = atual.flags;
        defs.set(atual.nome, atual.recs);
      }
      continue;
    }
    if (rec.type === "ENDBLK") { atual = null; continue; }
    if (atual) atual.recs.push(rec);
  }
  const entities = secs.ENTITIES || [];
  // Desenho completo (entidades do Model; entidades do espaco de papel com 67=1
  // vao para os layouts/blocos de papel, nao para o Model).
  const entitiesModelo = entities.filter((rec) => parseInt(g1(rec, 67, "0"), 10) !== 1);
  res.desenho = extrairDesenho(entitiesModelo, defs, layers, layersLt, stats);
  res.blocosDesenho = extrairBlocosDesenho(res.desenho, defs, layers, layersLt, stats, blocosProps);

  // Layouts (Model + papeis) para importar blocos de outro DWG/DXF.
  // Em muitos DXF/DWG as entidades do espaco de papel ficam na secao
  // ENTITIES com group 67=1 e owner (330) apontando para o BLOCK_RECORD
  // *Paper_Space*, em vez de ficarem dentro da definicao BLOCKS. Agrupamos
  // os dois lugares para nao perder layout nenhum.
  try {
    const layouts = [{ nome: "Model", bloco: "*Model_Space", desenho: res.desenho, ordem: -1 }];
    const blockRecPorHandle = new Map();
    for (const rec of secs.TABLES || []) {
      if (rec.type === "BLOCK_RECORD") {
        const h = String(g1(rec, 5, "") || "").trim().toUpperCase();
        const n = g1(rec, 2, "");
        if (h && n) blockRecPorHandle.set(h, n);
      }
    }
    const paperEntsPorBloco = new Map();
    const ownerBlocoDaEntidade = (rec) => {
      for (const h of gAll(rec, 330)) {
        const nome = blockRecPorHandle.get(String(h || "").trim().toUpperCase());
        if (nome) return nome;
      }
      return "";
    };
    for (const rec of entities) {
      if (!rec || rec.type === "SEQEND") continue;
      const flag67 = parseInt(g1(rec, 67, "0"), 10) === 1;
      const blocoOwner = ownerBlocoDaEntidade(rec);
      const ehPaper = flag67 || /^\*Paper_Space/i.test(blocoOwner || "");
      if (!ehPaper || !blocoOwner || !/^\*Paper_Space/i.test(blocoOwner)) continue;
      if (!paperEntsPorBloco.has(blocoOwner)) paperEntsPorBloco.set(blocoOwner, []);
      paperEntsPorBloco.get(blocoOwner).push(rec);
    }
    const usados = new Set(["*Model_Space"]);
    const papeis = [];
    let seqLayout = 0;
    for (const rec of secs.OBJECTS || []) {
      if (rec.type !== "LAYOUT") continue;
      const nomes = gAll(rec, 1).map((x) => String(x || "").trim()).filter(Boolean);
      let nome = nomes.length ? nomes[nomes.length - 1] : "";
      const has = gAll(rec, 330);
      let bloco = "";
      for (let k = has.length - 1; k >= 0 && !bloco; k--) {
        bloco = blockRecPorHandle.get(String(has[k] || "").trim().toUpperCase()) || "";
      }
      if (!bloco || usados.has(bloco)) continue;
      if (!nome) nome = "Layout " + (++seqLayout);
      usados.add(bloco);
      const recsBloco = defs.get(bloco) || [];
      const recsEnt = paperEntsPorBloco.get(bloco) || [];
      const recs = recsBloco.concat(recsEnt);
      const des = recs.length ? extrairDesenho(recs, defs, layers, layersLt, stats) : [];
      const ordemNum = parseInt(g1(rec, 71, ""), 10);
      papeis.push({ nome, bloco, desenho: des, ordem: Number.isFinite(ordemNum) ? ordemNum : 9999 });
    }
    // Fallback: blocos de papel sem registro LAYOUT mapeavel (inclusive entidades 67=1).
    let i = 1;
    for (const [nomeBloco, recsBloco] of defs) {
      if (usados.has(nomeBloco) || !/^\*Paper_Space/i.test(nomeBloco)) continue;
      const recsEnt = paperEntsPorBloco.get(nomeBloco) || [];
      const recs = recsBloco.concat(recsEnt);
      const des = recs.length ? extrairDesenho(recs, defs, layers, layersLt, stats) : [];
      usados.add(nomeBloco);
      papeis.push({ nome: "Layout " + (i++), bloco: nomeBloco, desenho: des, ordem: 9999 + i });
    }
    papeis.sort((a, b) => (a.ordem - b.ordem) || String(a.nome).localeCompare(String(b.nome)));
    for (const p of papeis) layouts.push({ nome: p.nome, bloco: p.bloco, desenho: p.desenho, ordem: p.ordem });
    res.layouts = layouts;
  } catch (e) {
    res.layouts = [{ nome: "Model", bloco: "*Model_Space", desenho: res.desenho, ordem: -1 }];
  }

  if (stats.truncadas) {
    res.avisos.push(`Limite de seguranca de ${PRIMS_MAX_POR_ENTIDADE} primitivas por entidade/bloco excedido em ${stats.truncadas} ocorrencia(s); revise o arquivo antes de editar/exportar.`);
  }
  if (stats.profundidade) {
    res.avisos.push(`Blocos aninhados acima de 5 niveis foram limitados em ${stats.profundidade} ocorrencia(s).`);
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
      const offDX = info.offsetPrincipal ? Number(info.offsetPrincipal.dx) || 0 : 0;
      const offDY = info.offsetPrincipal ? Number(info.offsetPrincipal.dy) || 0 : 0;
      const pontoX = Array.isArray(info.ponto) ? info.ponto[0] : (gn(rec, 10) - offDX);
      const pontoY = Array.isArray(info.ponto) ? info.ponto[1] : (gn(rec, 20) - offDY);
      blocosCs.push({
        nome: g1(rec, 2, ""), x: pontoX, y: pontoY, rotacao: gn(rec, 50),
        numero, operacao: info.operacao, tipo: info.tipo,
        altura: info.altura, esforco: info.esforco,
        estruturasManter: info.estruturasManter, estruturasInstalar: info.estruturasInstalar,
        estruturasRemover: info.estruturasRemover,
        realocar: info.realocar, estruturasRealoca: info.estruturasRealoca,
        realocarRemover: info.realocarRemover, estruturasRealocarRemover: info.estruturasRealocarRemover,
        baterramento: info.barramento, ramais: info.ramais,
        escalaX: gn(rec, 41, 1) || 1, escalaY: gn(rec, 42, 1) || 1, daXdata: true,
        escalaAnotacao: parseFloat(xd.ESCALA_ANOTACAO || "1") || 1,
        quantidadePostes: info.quantidadePostes, postesExtras: info.postesExtras,
        offsetPrincipal: info.offsetPrincipal,
        extras: Object.keys(info.estruturasTransform || {}).length ? { estruturas: info.estruturasTransform } : null,
        guid, anotacaoOriginal: anotPosteGuids.has(guid),
      });
    } else if (papel === "CABO" && elem === "VAO" && (rec.type === "LINE" || rec.type === "LWPOLYLINE")) {
      const seg = segmentoDeRec(rec);
      if (!seg) continue;
      const redeTxt = String(xd.REDE || "MT").toUpperCase();
      const opTxt = String(xd.OPERACAO || "INSTALANDO").toUpperCase();
      const op = opTxt.includes("REALOC") ? "Realocando"
        : opTxt.includes("SUBSTIT") ? "Substituindo"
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
    res.blocosGeometria = extrairBlocosGeometria(defs, new Set(blocosCs.map((b) => b.nome)), layers, layersLt, stats);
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
  res.blocosGeometria = extrairBlocosGeometria(defs, new Set(blocos.map((b) => b.nome)), layers, layersLt, stats);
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
// Hatch/contornos precisam de mais casas: o arredondamento a 3 casas deforma
// o contorno do bloco e pode fazer o leitor descartar o preenchimento.
const f6 = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) < 1e-9) return "0";
  return (Math.round(v * 1e6) / 1e6).toFixed(6).replace(/\.?0+$/, "") || "0";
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
  return { Instalando: "INSTALANDO", Removendo: "REMOVENDO", Existente: "EXISTENTE", Realocando: "REALOCANDO", Substituindo: "SUBSTITUINDO" }[op] || "INSTALANDO";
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
  const pares = [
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
  ];
  const qtdPostes = quantidadePostesDe(p);
  const offPrinc = offsetPrincipalDe(p);
  if (qtdPostes > 1) {
    pares.push(["QUANTIDADE_POSTES", String(qtdPostes)]);
    const extrasTxt = serializarPostesExtrasXdata(p);
    if (extrasTxt) pares.push(["POSTES_EXTRAS", extrasTxt]);
  }
  if (qtdPostes > 1 || Math.abs(offPrinc.dx) > 1e-6 || Math.abs(offPrinc.dy) > 1e-6) {
    pares.push(["PONTO_X", Number(p.x || 0).toFixed(6)]);
    pares.push(["PONTO_Y", Number(p.y || 0).toFixed(6)]);
    pares.push(["OFFSET_PRINCIPAL", serializarOffsetPrincipalXdata(p)]);
  }
  const trEstr = serializeTransformEstruturas(p);
  if (trEstr) pares.push(["ESTRUTURAS_TRANSFORM", trEstr]);
  pares.push(["PROGRAMA", "CADSUITE NEOENERGIA"], ["DATA", data]);
  return xdFlat(pares);
}
function xdataCabo(t, guid, metros, metrosRem, elemento, pts) {
  const ini = (pts && pts[0]) || t.inicio || [0, 0], fim = (pts && pts[1]) || t.fim || [0, 0];
  const pares = [
    ["PAPEL", "CABO"], ["GUID", guid], ["REDE", t.rede],
    ["OPERACAO", operacaoCaboXdata(t.operacao)], ["CABO", t.descricao || ""],
  ];
  if (t.operacao === "Substituindo" || t.operacao === "Realocando" || t.descricaoRemover) pares.push(["CABO_REMOVER", t.descricaoRemover || ""]);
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
  "SOLID", "TRACE", "3DFACE", "POINT", "HATCH", "TEXT", "MTEXT", "ATTRIB", "INSERT", "VIEWPORT",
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

export function escreverDxf(projeto, opcoes = {}) {
  sincronizarAncoragensBT(projeto);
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
  // Cor preservando ByLayer/ByBlock originais (importados do DWG/DXF).
  const corDxfPreservada = (pr, fallback = 7) => {
    if (pr && (pr.trueColor != null || pr.rgb != null)) {
      return corDxf({ aci: pr.aci != null ? pr.aci : fallback, rgb: pr.rgb, trueColor: pr.trueColor }, fallback);
    }
    const modo = pr && pr.corModo ? String(pr.corModo).toLowerCase() : "";
    if (modo === "bylayer") return [62, 256];
    if (modo === "byblock") return [62, 0];
    return corDxf({ aci: pr && pr.aci != null ? pr.aci : fallback }, fallback);
  };
  const ltDxf = (pr) => {
    const nome = String(pr && pr.lt != null ? pr.lt : "").trim().toUpperCase();
    const escala = Number(pr && pr.ltS);
    const modo = pr && pr.ltModo ? String(pr.ltModo).toLowerCase() : "";
    const out = [];
    if (modo === "bylayer") {
      // ByLayer: sem grupo 6 (herda da camada/insercao)
    } else if (modo === "byblock") {
      out.push(6, "BYBLOCK");
    } else if (modo === "aci") {
      if (nome) out.push(6, nome);
    } else if (nome && nome !== "0" && nome !== "CONTINUOUS" && nome !== "BYLAYER" && nome !== "BYBLOCK") {
      out.push(6, nome);
    }
    if (Number.isFinite(escala) && escala > 0 && Math.abs(escala - 1) > 1e-9) out.push(48, f3(escala));
    return out;
  };
  const lwDxf = (pr) => {
    const n = pr ? Number(pr.lw) : NaN;
    return Number.isFinite(n) ? [370, Math.round(n)] : [];
  };

  const hatchGroup = (pr) => {
    const loops = (pr.loops || []).filter((lp) => lp && lp.length >= 3);
    if (!loops.length) return null;
    const patName = String(pr.patternName || "").trim().toUpperCase();
    const isSolid = !!pr.solid || !patName || patName === "SOLID";
    const out = [100, "AcDbHatch", 10, "0", 20, "0", 30, "0", 210, "0", 220, "0", 230, "1",
      2, isSolid ? "SOLID" : patName, 70, isSolid ? 1 : 0, 71, 0, 91, loops.length];
    for (let li = 0; li < loops.length; li++) {
      const lp = loops[li];
      // 7 = contorno externo + polilinha + derivado (mesmo flag do CadSuite);
      // contornos internos (ilhas) nao levam o bit externo.
      out.push(92, li === 0 ? 7 : 6, 72, 0, 73, 1, 93, lp.length);
      for (const q of lp) out.push(10, f6(q[0]), 20, f6(q[1]));
      out.push(97, 0);
    }
    if (isSolid) {
      out.push(75, 0, 76, 1, 98, 0);
      return out;
    }
    const lines = Array.isArray(pr.lines) && pr.lines.length ? pr.lines : [{ angle: 0, base: [0, 0], offset: [0, 0] }];
    out.push(75, 1, 76, 1,
      52, f6(Number(pr.angle) || 0),
      41, f6(Number(pr.scale) > 0 ? Number(pr.scale) : 1),
      77, 0, 78, lines.length);
    for (const pl of lines) {
      out.push(53, f6(Number(pl.angle) || 0),
        43, f6(Number(pl.base && pl.base[0]) || 0),
        44, f6(Number(pl.base && pl.base[1]) || 0),
        45, f6(Number(pl.offset && pl.offset[0]) || 0),
        46, f6(Number(pl.offset && pl.offset[1]) || 0));
      const dashes = Array.isArray(pl.dashes) ? pl.dashes : [];
      out.push(79, dashes.length);
      for (const dv of dashes) out.push(49, f6(dv));
    }
    const seed = loops[0][0];
    out.push(47, "0.008476", 98, 1, 10, f6(seed[0]), 20, f6(seed[1]));
    return out;
  };

  // MTEXT: texto com runs ACI (\C), quebras (\P) e escapes de {} e \, dividido
  // em grupos 3 (ate 250 chars) + grupo 1 final, como no DXF.
  const escaparMtext = (s) => escaparUnicodeDxf(String(s == null ? "" : s)
    .replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\P"));
  const conteudoMtextDxf = (txt, runs) => {
    const rs = Array.isArray(runs) && runs.length ? runs : null;
    if (!rs) return escaparMtext(txt);
    let out = "", aciAtual = null;
    for (const r of rs) {
      if (!r || !r.t) continue;
      const n = r.aci != null ? Number(r.aci) : null;
      const aci = Number.isFinite(n) && n >= 1 && n <= 255 ? Math.round(n) : null;
      if (aci !== aciAtual) {
        if (aci != null) { out += "\\C" + aci + ";"; aciAtual = aci; }
        else if (aciAtual != null) { out += "\\C256;"; aciAtual = null; }
      }
      out += escaparMtext(r.t);
    }
    return out;
  };
  const gruposTextoMtext = (cont) => {
    const s = String(cont || "");
    const partes = [];
    let resto = s;
    while (resto.length > 250) { partes.push(resto.slice(0, 250)); resto = resto.slice(250); }
    partes.push(resto);
    const g = [];
    for (let k = 0; k < partes.length - 1; k++) g.push(3, partes[k]);
    g.push(1, partes[partes.length - 1]);
    return g;
  };
  // Se ha halign/valign (inclusive em TEXT convertido do DXF), eles mandam:
  // o attach e derivado deles para o texto nao deslocar no CAD.
  const attachMtextDxf = (pr) => {
    const temAlinhamento = !!pr && (
      (typeof pr.halign === "string" && pr.halign.trim() !== "") ||
      (typeof pr.valign === "string" && pr.valign.trim() !== "")
    );
    if (temAlinhamento) {
      const ha = String(pr.halign || (pr.mtext ? "left" : "center")).toLowerCase();
      const va = String(pr.valign || (pr.mtext ? "top" : "middle")).toLowerCase();
      const col = ha === "center" || ha === "middle" ? 1 : ha === "right" ? 2 : 0;
      const row = va === "top" ? 0 : (va === "bottom" || va === "alphabetic" || va === "baseline") ? 2 : 1;
      return row * 3 + col + 1;
    }
    if (pr) {
      const a = parseInt(pr.attach, 10);
      if (Number.isFinite(a) && a >= 1 && a <= 9) return a;
    }
    return pr && pr.mtext ? 1 : 5;
  };
  // Monta os grupos de um MTEXT (campos comuns + texto/runs). corLt entra antes
  // de 100/AcDbMText (62/420/6/48).
  const extraMtext = (pr, corLt, opts = {}) => {
    const cont = conteudoMtextDxf(pr.txt, pr.runs);
    const attach = attachMtextDxf(pr);
    const dir = Number(pr.dir) > 0 ? Math.round(Number(pr.dir)) : (opts.dir != null ? Number(opts.dir) : 1);
    let rot = Number(pr.rot) || 0;
    if (pr.mtext) {
      // O parser converte a direcao vertical (72=2/4) em rotacao; desfaz ao
      // exportar para manter 50 e 72 originais.
      if (dir === 2) rot += 90;
      else if (dir === 4) rot -= 90;
    }
    const boxW = (pr.mtext || opts.boxW) && Number(pr.boxW) > 0 ? Number(pr.boxW) : 0;
    const out = [...(corLt || []), 100, "AcDbMText",
      10, f3(pr.p[0]), 20, f3(pr.p[1]), 30, 0,
      40, f3(pr.h || 2.5), 41, f3(boxW),
      71, attach, 72, dir];
    const lf = Number(pr.lf);
    if (Number.isFinite(lf) && lf > 0) out.push(44, f3(lf));
    out.push(...gruposTextoMtext(cont));
    const estilo = opts.style || (pr.mtext ? String(pr.style || "STANDARD").trim() || "STANDARD" : normalizarEstilo(pr.style || "CADSUITE"));
    out.push(7, estilo, 50, f3(rot));
    return out;
  };

  // Biblioteca do usuario: prevalece sobre o padrao CadSuite (mesmo nome ou
  // mesma familia/variante) e e embutida nas definicoes BLOCKS do DXF.
  const blocosUsuarioMap = new Map();
  for (const b of listarBlocosUsuarioInternos()) {
    if (b && b.nome) blocosUsuarioMap.set(String(b.nome).toUpperCase(), b);
  }
  const templatesPorUp = new Map();
  for (const [nome, ents] of Object.entries(BLOCOS_DXF)) {
    templatesPorUp.set(String(nome).toUpperCase(), { nome, ents });
  }
  const blocos = [];
  const nomesBlocos = new Set();
  const incluirBloco = (nome, ents, meta = {}) => {
    const n = String(nome || "").trim();
    if (!n) return null;
    const up = n.toUpperCase();
    if (nomesBlocos.has(up)) {
      const idx = blocos.findIndex((x) => String(x.nome || "").toUpperCase() === up);
      if (idx >= 0 && meta.substituir) {
        blocos[idx] = Object.assign(blocos[idx], meta, { nome: blocos[idx].nome, ents });
        return blocos[idx];
      }
      return idx >= 0 ? blocos[idx] : null;
    }
    nomesBlocos.add(up);
    const b = Object.assign({ nome: n, ents, base: [0, 0], description: "", flags: 0 }, meta);
    delete b.substituir;
    blocos.push(b);
    return b;
  };
  const incluirTemplate = (up) => {
    if (!templatesPorUp.has(up)) return false;
    if (nomesBlocos.has(up)) return true;
    const tpl = templatesPorUp.get(up);
    const user = blocosUsuarioMap.get(up);
    const ents = user ? primsParaDxfEnts(user.prims) : tpl.ents;
    incluirBloco(tpl.nome, ents);
    return true;
  };
  const incluirBlocoUsuario = (b) => {
    if (!b || !b.nome) return;
    const up = String(b.nome).toUpperCase();
    const ents = primsParaDxfEnts(b.prims);
    if (nomesBlocos.has(up)) {
      incluirBloco(b.nome, ents, { substituir: true, base: [0, 0], description: "", flags: 0 });
      return;
    }
    const tpl = templatesPorUp.get(up);
    incluirBloco(tpl ? tpl.nome : b.nome, ents);
  };
  // Blocos importados do DWG/DXF (simbolos, cercas, equipamentos): preserva a
  // definicao (base/descricao/flags/props) e as referencias INSERT.
  for (const [nome, def] of Object.entries(projeto.blocosDesenho || {})) {
    const n = String(nome || "").trim();
    if (!n) continue;
    const up = n.toUpperCase();
    // Blocos de sistema/template CadSuite mantem a definicao do template.
    if (templatesPorUp.has(up) || nomesBlocos.has(up)) continue;
    const primsBase = Array.isArray(def && def.prims) ? def.prims : [];
    if (!primsBase.length) continue;
    const base = Array.isArray(def.base) && def.base.length >= 2
      ? [Number(def.base[0]) || 0, Number(def.base[1]) || 0] : [0, 0];
    // Em memoria as primitivas ficam relativas ao ponto de base; no DXF a
    // definicao usa coordenadas do bloco com o ponto de base original.
    const prims = (base[0] || base[1]) ? transladarPrimsDxf(primsBase, base[0], base[1]) : primsBase;
    const props = {
      base,
      description: String(def.description || ""),
      flags: Number(def.flags) || 0,
      units: Number.isFinite(Number(def.units)) ? Number(def.units) : 0,
      explodable: def.explodable !== false,
      scaleUniformly: !!def.scaleUniformly,
    };
    incluirBloco(n, primsParaDxfEnts(prims), props);
  }
  // Blocos referenciados por INSERTs: inclui apenas os templates/CadSuite usados.
  const referenciasBloco = new Set();
  for (const ent of projeto.desenho || []) {
    if (ent && ent.tipo === "INSERT" && ent.bloco) referenciasBloco.add(String(ent.bloco).trim().toUpperCase());
  }
  for (const lay of projeto.layouts || []) {
    for (const ent of (lay && lay.desenho) || []) {
      if (ent && ent.tipo === "INSERT" && ent.bloco) referenciasBloco.add(String(ent.bloco).trim().toUpperCase());
    }
  }
  for (const up of referenciasBloco) {
    if (templatesPorUp.has(up)) incluirTemplate(up);
  }
  const blocosUsados = new Set();
  for (const p of projeto.postes || []) {
    if (!p) continue;
    const bl = resolverBlocoPoste(p, p.operacao);
    const nomeBlocoPoste = (bl && bl.nome) ? bl.nome : blocoPoste(p, p.operacao);
    if (nomeBlocoPoste) blocosUsados.add(String(nomeBlocoPoste).toUpperCase());
    if (p.operacao === "Substituir") {
      const br = resolverBlocoPoste(p, "Remover");
      const nomeRem = (br && br.nome) ? br.nome : blocoPoste(p, "Remover");
      if (nomeRem) blocosUsados.add(String(nomeRem).toUpperCase());
    }
    for (const item of blocosEstruturaPoste(p)) {
      const sb = item && item.bloco;
      if (sb && sb.nome) blocosUsados.add(String(sb.nome).toUpperCase());
    }
  }
  if (opcoes.todosBlocosUsuario || opcoes.incluirTodosBlocosUsuario) {
    for (const [up] of templatesPorUp) incluirTemplate(up);
    for (const b of listarBlocosUsuarioInternos()) if (b && b.nome) blocosUsados.add(String(b.nome).toUpperCase());
  }
  for (const b of opcoes.blocosExtras || []) {
    if (b && b.nome && !nomesBlocos.has(String(b.nome).toUpperCase())) {
      const ents = b.ents ? b.ents : primsParaDxfEnts(b.prims || []);
      const meta = {
        base: Array.isArray(b.base) ? b.base : [0, 0],
        description: String(b.description || ""),
        flags: Number(b.flags) || 0,
        units: Number.isFinite(Number(b.units)) ? Number(b.units) : 0,
        explodable: b.explodable !== false,
        scaleUniformly: !!b.scaleUniformly,
      };
      incluirBloco(b.nome, ents, meta);
    }
  }
  for (const up of blocosUsados) {
    if (nomesBlocos.has(up)) continue;
    if (templatesPorUp.has(up)) { incluirTemplate(up); continue; }
    const b = blocosUsuarioMap.get(up);
    if (b) { incluirBlocoUsuario(b); continue; }
    const cs = blocoCadSuitePorNome(up);
    if (cs && Array.isArray(cs.prims) && cs.prims.length) {
      incluirBloco(cs.nome || up, primsParaDxfEnts(cs.prims));
    }
  }
  const blocosCercaUsados = new Set();
  for (const ent of projeto.desenho || []) {
    if (!ent || !ent.usuario || ent.tipo !== "INSERT" || !ent.cercaBloco) continue;
    if (CERCA_BLOCOS[ent.bloco]) blocosCercaUsados.add(ent.bloco);
  }
  for (const nome of blocosCercaUsados) {
    if (!nomesBlocos.has(String(nome).toUpperCase())) {
      incluirBloco(nome, blocosCercaParaDxf(nome));
    }
  }
  // Blocos do usuario/copiados no desenho: preserva o INSERT e reconstroi a
  // definicao local (desfazendo escala/rotacao/translacao) em vez de explodir.
  const blocosUsuarioTentados = new Set();
  const derivarBlocoUsuario = (ent) => {
    if (!ent || !ent.usuario || ent.tipo !== "INSERT" || !ent.bloco) return;
    if (ent.cercaBloco && CERCA_BLOCOS[ent.bloco]) return;
    const nome = String(ent.bloco).trim();
    if (!nome) return;
    const up = nome.toUpperCase();
    if (nomesBlocos.has(up) || blocosUsuarioTentados.has(up)) return;
    const prims = primsLocaisDoInsert(ent);
    const ents = primsParaDxfEnts(prims);
    if (!ents.length) return;
    blocosUsuarioTentados.add(up);
    incluirBloco(nome, ents);
  };
  for (const ent of projeto.desenho || []) derivarBlocoUsuario(ent);
  for (const lay of projeto.layouts || []) for (const ent of (lay && lay.desenho) || []) derivarBlocoUsuario(ent);
  const blocosPorNome = new Set(blocos.map((b) => String(b.nome || "").toUpperCase()));
  // Layouts (espacos de papel) com suas entidades e VIEWPORTs.
  const layouts = opcoes.layouts === false ? []
    : (projeto.layouts || []).filter((l) => l && l.nome && Array.isArray(l.desenho) && l.desenho.length);
  const paperDefs = layouts.length
    ? layouts.map((lay, i) => ({
        nome: i === 0 ? "*Paper_Space" : "*Paper_Space" + (i - 1),
        brHandle: i === 0 ? H_PAPER : nh(),
        layout: lay, layHandle: nh(), vpHandle: null,
      }))
    : [{ nome: "*Paper_Space", brHandle: H_PAPER, layout: null, layHandle: null, vpHandle: null }];
  for (const pd of paperDefs) BRS.set(pd.nome, pd.brHandle);
  const camadas = [
    ["0", 7], ["EQUIPAMENTOS", 7], ["POSTE_INSTALANDO", 7], ["POSTE_EXISTENTE", 7], ["POSTE_REMOVENDO", 7],
    ["POSTE_REALOCANDO", 7], ["REDE_MT", 1], ["REDE_BT", 3],
    ["REDE_MT_REALOCANDO", 7], ["REDE_BT_REALOCANDO", 7], ["ARRUAMENTO", 7], ["TEXTOS", 7],
    ["DESENHO", 7], ["VIEWPORTS", 7], ["06- CERCADO", 252, "CERCA"],
  ];
  const acharCamada = (nome) => {
    const up = String(nome || "").trim().toUpperCase();
    return camadas.find(([n]) => String(n).toUpperCase() === up) || null;
  };
  // Camadas importadas/editadas (cor ACI + linetype + lineweight/plot/flags/TrueColor).
  // Se o nome coincidir com uma camada padrao, a definicao do projeto prevalece.
  for (const [nome, info] of Object.entries(projeto.camadasOrigem || {})) {
    const n = String(nome || "").trim();
    if (!n) continue;
    const cor = Math.abs(parseInt(info && info.cor, 10)) || 0;
    const lt = String((info && info.lt) || "").trim().toUpperCase();
    const existente = acharCamada(n);
    if (existente) {
      if (cor) existente[1] = cor;
      if (lt) existente[2] = lt;
      existente[3] = Object.assign({}, existente[3] || {}, info || {});
      continue;
    }
    camadas.push([n, cor || 7, lt || "CONTINUOUS", info || null]);
  }
  for (const ent of projeto.desenho || []) {
    if (!ent || ent.usuario || ent.vinculoProjeto) continue;
    const nomeCam = String(ent.camada || "").trim();
    if (!nomeCam || acharCamada(nomeCam)) continue;
    const cor = Math.abs(parseInt(ent.camadaCor, 10)) || 7;
    const lt = String(ent.camadaLt || "CONTINUOUS").trim().toUpperCase() || "CONTINUOUS";
    const infoOrigem = Object.entries(projeto.camadasOrigem || {})
      .find(([n]) => String(n).trim().toUpperCase() === nomeCam.toUpperCase());
    camadas.push([nomeCam, cor, lt, infoOrigem ? infoOrigem[1] : null]);
  }
  for (const ent of projeto.desenho || []) {
    if (!ent || !ent.usuario) continue;
    const nomeCam = String(ent.camada || "").trim();
    if (nomeCam && !acharCamada(nomeCam)) camadas.push([nomeCam, 7]);
  }
  for (const lay of layouts) {
    for (const ent of lay.desenho || []) {
      const nomeCam = String((ent && ent.camada) || "").trim();
      if (nomeCam && !acharCamada(nomeCam)) camadas.push([nomeCam, 7]);
    }
  }
  // Camadas usadas internamente nas definicoes de bloco (importadas e do usuario).
  for (const b of blocos) {
    for (const e of b.ents || []) {
      const nomeCam = String((e && e.layer) || "").trim();
      if (!nomeCam || acharCamada(nomeCam)) continue;
      let cor = 7;
      let lt = "CONTINUOUS";
      const infoOrigem = Object.entries(projeto.camadasOrigem || {})
        .find(([n]) => String(n).trim().toUpperCase() === nomeCam.toUpperCase());
      let info = null;
      if (infoOrigem && infoOrigem[1]) {
        info = infoOrigem[1];
        cor = Math.abs(parseInt(info.cor, 10)) || 7;
        lt = String(info.lt || "CONTINUOUS").trim().toUpperCase() || "CONTINUOUS";
      }
      camadas.push([nomeCam, cor, lt, info]);
    }
  }

  function wEnt2(o, e) {
    const temEstilo = e.aci != null || e.rgb != null || e.trueColor != null || e.corModo;
    const cor = temEstilo ? corDxfPreservada(e, 7) : [62, 0];
    const corLt = [...cor, ...ltDxf(e), ...lwDxf(e)];
    switch (e.t) {
      case "LINE":
        ent2(o, "LINE", e.layer || "0", [...corLt, 100, "AcDbLine", 10, f3(e.a[0]), 20, f3(e.a[1]), 30, 0, 11, f3(e.b[0]), 21, f3(e.b[1]), 31, 0]);
        break;
      case "CIRCLE":
        ent2(o, "CIRCLE", e.layer || "0", [...corLt, 100, "AcDbCircle", 10, f3(e.p[0]), 20, f3(e.p[1]), 30, 0, 40, f3(e.r)]);
        break;
      case "ARC":
        ent2(o, "ARC", e.layer || "0", [...corLt, 100, "AcDbCircle", 10, f3(e.p[0]), 20, f3(e.p[1]), 30, 0, 40, f3(e.r), 100, "AcDbArc", 50, f3(e.a0), 51, f3(e.a1)]);
        break;
      case "POINT":
        ent2(o, "POINT", e.layer || "0", [...corLt, 100, "AcDbPoint", 10, f3(e.p[0]), 20, f3(e.p[1]), 30, 0]);
        break;
      case "PLINE":
        ent2(o, "LWPOLYLINE", e.layer || "0", [...corLt, 100, "AcDbPolyline", 90, e.pts.length, 70, e.closed ? 1 : 0,
          ...e.pts.flatMap((p) => [10, f3(p[0]), 20, f3(p[1])])]);
        break;
      case "HATCH": {
        const hg = hatchGroup(e);
        if (hg) ent2(o, "HATCH", e.layer || "0", [...corLt, ...hg]);
        break;
      }
      case "MTEXT": {
        const txt = String(e.txt == null ? "" : e.txt);
        if (!txt) break;
        const estilo = String(e.style || "STANDARD").trim() || "STANDARD";
        const em = extraMtext({
          mtext: true, p: e.p, h: e.h || 0.5, rot: e.rot || 0,
          txt, runs: e.runs || null, style: estilo,
          halign: e.halign, valign: e.valign, attach: e.attach,
          dir: e.dir, boxW: e.boxW, lf: e.lf,
        }, corLt, { style: estilo });
        ent2(o, "MTEXT", e.layer || "0", em);
        break;
      }
      default:
        break;
    }
  }
  const bo = [];
  function wBlock2(o, b) {
    const name = String(b && b.nome || "").trim() || "BLOCO";
    const base = Array.isArray(b && b.base) && b.base.length >= 2
      ? [Number(b.base[0]) || 0, Number(b.base[1]) || 0] : [0, 0];
    const flags = Number(b && b.flags) || 0;
    const description = String(b && b.description || "");
    const br = nh(); BRS.set(name, br);
    const prev = OWN; OWN = br;
    const head = [0, "BLOCK", 5, nh(), 330, br, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin",
      2, name, 70, flags, 10, f3(base[0]), 20, f3(base[1]), 30, 0, 3, name, 1, ""];
    if (description) head.push(4, description);
    o.push(...head);
    for (const e of (b && b.ents) || []) wEnt2(o, e);
    o.push(0, "ENDBLK", 5, nh(), 330, br, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd");
    OWN = prev;
  }
  for (const b of blocos) wBlock2(bo, b);

  const tb = (nome, n, recs) => [0, "TABLE", 2, nome, 5, H_TB[nome], 100, "AcDbSymbolTable", 70, n, ...recs, 0, "ENDTAB"];
  const rec = (tipo, nome, sub, extra, handle) => [0, tipo, 5, handle || nh(), 330, H_TB[nome], 100, "AcDbSymbolTableRecord", 100, sub, ...extra];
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
  const padraoLtDesconhecido = (up) => {
    const n = String(up || "").toUpperCase().replace(/^ZWCAD_/, "ACAD_");
    const alias = {
      "ACAD_ISO02W100": [12, -3], "ACAD_ISO03W100": [12, -3],
      "ACAD_ISO04W100": [24, -3, 0, -3], "ACAD_ISO05W100": [24, -3, 0, -3, 0, -3],
      "ACAD_ISO06W100": [24, -3, 0, -3, 0, -3, 0, -3], "ACAD_ISO07W100": [0, -3],
      "ACAD_ISO08W100": [24, -3, 0, -3], "ACAD_ISO09W100": [24, -3, 0, -3, 0, -3],
      "ACAD_ISO10W100": [12, -3, 0, -3], "ACAD_ISO11W100": [12, -3, 12, -3],
      "ACAD_ISO12W100": [12, -3, 0, -3, 0, -3], "ACAD_ISO13W100": [12, -3, 12, -3, 0, -3],
      "ACAD_ISO14W100": [12, -3, 0, -3, 0, -3, 0, -3], "ACAD_ISO15W100": [12, -3, 12, -3, 0, -3, 0, -3],
    };
    return alias[n] || [12.7, -6.35];
  };
  const adicionarLtUsado = (nome) => {
    const original = String(nome || "").trim();
    const n = original.toUpperCase();
    if (!n || n === "CONTINUOUS" || n === "BYLAYER" || n === "BYBLOCK" || n === "CERCA") return;
    if (!ltPadroes.has(n)) addLtPadrao(n, original, original, padraoLtDesconhecido(n));
  };
  // Toda camada referencia um LTYPE existente na tabela.
  for (const [, , lt] of camadas) {
    const n = String(lt || "").trim().toUpperCase();
    if (!n || n === "CONTINUOUS" || n === "BYLAYER" || n === "BYBLOCK" || n === "CERCA") continue;
    if (!ltPadroes.has(n)) addLtPadrao(n, n, n, padraoLtDesconhecido(n));
  }
  // Entidades (inclusive importadas e em layout) tambem podem usar LTYPEs
  // proprios, como ZWCAD_ISO12W100; escreve a definicao para a auditoria/CAD.
  const varrerLtEntidade = (ent) => {
    if (!ent) return;
    if (ent.lt) adicionarLtUsado(ent.lt);
    for (const pr of ent.prims || []) {
      if (pr && pr.lt) adicionarLtUsado(pr.lt);
      if (pr && pr.ltModo === "aci" && pr.lt) adicionarLtUsado(pr.lt);
    }
  };
  for (const ent of projeto.desenho || []) varrerLtEntidade(ent);
  for (const lay of layouts) for (const ent of lay.desenho || []) varrerLtEntidade(ent);
  for (const def of Object.values(projeto.blocosDesenho || {})) {
    if (!def) continue;
    for (const pr of def.prims || []) if (pr && pr.lt) adicionarLtUsado(pr.lt);
  }
  for (const b of blocos) {
    const arr = Array.isArray(b.ents) ? b.ents : [];
    for (let i = 0; i + 1 < arr.length; i++) {
      if (Number(arr[i]) === 6) adicionarLtUsado(arr[i + 1]);
    }
  }
  // Estilos de texto: base fixa, definicoes importadas (fonte/bigfont/largura/
  // obliquidade/flags) e nomes usados por textos/livres/blocos.
  const estilos = [
    { nome: "STANDARD", ttf: "arial.ttf" },
    { nome: "CADSUITE", ttf: "arial.ttf" },
    { nome: "ARIAL", ttf: "arial.ttf" },
    { nome: "ROMANS", ttf: "romans.shx" },
    { nome: "MONO", ttf: "txt.shx" },
  ];
  const estiloPorChave = new Map(estilos.map((e) => [e.nome.toUpperCase(), e]));
  const aplicarEstiloOrigem = (e, def) => {
    if (!e || !def) return;
    if (def.font) e.ttf = String(def.font);
    if (def.bigFont != null) e.bigfont = String(def.bigFont);
    const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : null; };
    const h = n(def.height); if (h != null) e.height = h;
    const w = n(def.widthFactor); if (w != null && w !== 0) e.width = w;
    const o = n(def.oblique); if (o != null) e.oblique = o;
    const lh = n(def.lastHeight); if (lh != null) e.lastHeight = lh;
    const sf = parseInt(def.styleFlags, 10); if (Number.isFinite(sf)) e.styleFlags = sf;
    const fl = parseInt(def.flags, 10); if (Number.isFinite(fl)) e.flags = fl;
  };
  for (const [nome, def] of Object.entries(projeto.estilosOrigem || {})) {
    const n = String(nome || "").trim();
    if (!n || !def) continue;
    const up = n.toUpperCase();
    let e = estiloPorChave.get(up);
    if (!e) {
      e = { nome: n, ttf: "arial.ttf" };
      estilos.push(e);
      estiloPorChave.set(up, e);
    }
    aplicarEstiloOrigem(e, def);
  }
  const adicionarEstilo = (nome) => {
    const n = String(nome || "").trim();
    if (!n) return;
    const up = n.toUpperCase();
    if (!estiloPorChave.has(up)) {
      const e = { nome: n, ttf: "arial.ttf" };
      estilos.push(e); estiloPorChave.set(up, e);
    }
  };
  const estiloDePrim = (pr, ent) => (ent && ent.usuario)
    ? normalizarEstilo((pr && pr.style) || "CADSUITE")
    : (String((pr && pr.style) || "STANDARD").trim() || "STANDARD");
  for (const ent of projeto.desenho || []) {
    if (!ent || ent.vinculoProjeto) continue;
    for (const pr of ent.prims || []) if (pr && pr.t === "text") adicionarEstilo(estiloDePrim(pr, ent));
  }
  for (const lay of layouts) {
    for (const ent of lay.desenho || []) {
      if (!ent) continue;
      for (const pr of ent.prims || []) if (pr && pr.t === "text") adicionarEstilo(estiloDePrim(pr, ent));
    }
  }
  for (const tx of projeto.textos || []) adicionarEstilo(normalizarEstilo((tx && tx.estilo) || "CADSUITE"));
  // Estilos usados dentro das definicoes de bloco (ex.: TEXTOS nas arvores).
  for (const b of blocos) {
    for (const e of b.ents || []) {
      if (e && (e.t === "MTEXT" || e.t === "TEXT") && e.style) adicionarEstilo(e.style);
    }
  }
  const H_STYLE_CERCA = nh();
  const ltCercaComplexa = () => rec("LTYPE", "LTYPE", "AcDbLinetypeTableRecord", [
    2, "CERCA", 70, 0, 3, "Cerca CadSuite ----x----x----x----x----x----x--",
    72, 65, 73, 4, 40, "1.4600",
    49, "1.2000", 74, 0,
    49, "-0.1300", 74, 0,
    49, "0.0000", 74, 2, 75, 0, 340, H_STYLE_CERCA, 46, "0.25", 50, "0.0", 44, "-0.075", 45, "-0.125", 9, "X",
    49, "-0.1300", 74, 0,
  ]);
  const ltRecs = Array.from(ltPadroes.values()).map((d) =>
    String(d.nome || "").toUpperCase() === "CERCA" ? ltCercaComplexa() : lt(d.nome, d.desc, d.pat));
  const ltR = ltRecs.flat();
  const names = ["*Model_Space", ...paperDefs.map((pd) => pd.nome), ...blocos.map((b) => b.nome)];
  const brR = [
    0, "BLOCK_RECORD", 5, H_MODEL, 330, H_TB.BLOCK_RECORD, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, "*Model_Space", 340, "0",
    ...paperDefs.flatMap((pd) => [0, "BLOCK_RECORD", 5, pd.brHandle, 330, H_TB.BLOCK_RECORD, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, pd.nome,
      340, pd.layout ? pd.layHandle : "0",
      70, 0, 280, 1, 281, 0]),
    ...blocos.flatMap((b) => [0, "BLOCK_RECORD", 5, BRS.get(b.nome), 330, H_TB.BLOCK_RECORD, 100, "AcDbSymbolTableRecord", 100, "AcDbBlockTableRecord", 2, b.nome, 340, "0",
      70, Math.max(0, Math.round(Number(b.units) || 0)),
      280, b.explodable === false ? 0 : 1,
      281, b.scaleUniformly ? 1 : 0]),
  ];
  // Extensoes do Model para HEADER/VIEW/VPORT (abre enquadrado no CAD).
  const extModelo = (() => {
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    const pt = (x, y) => {
      const nx = Number(x), ny = Number(y);
      if (!Number.isFinite(nx) || !Number.isFinite(ny) || Math.abs(nx) > 1e12 || Math.abs(ny) > 1e12) return;
      if (nx < minx) minx = nx; if (nx > maxx) maxx = nx;
      if (ny < miny) miny = ny; if (ny > maxy) maxy = ny;
    };
    const box = (b) => { if (b) { pt(b[0], b[1]); pt(b[2], b[3]); } };
    for (const ent of projeto.desenho || []) {
      if (!ent || ent.vinculoProjeto) continue;
      box(bboxPrims(ent.prims || []));
    }
    for (const tx of projeto.textos || []) {
      if (!tx || !String(tx.texto == null ? "" : tx.texto).trim()) continue;
      const pr = {
        t: "text", p: [Number(tx.x) || 0, Number(tx.y) || 0], h: Number(tx.h) || 2.5, rot: Number(tx.rot) || 0,
        txt: String(tx.texto), halign: normalizarHalign(tx.halign), valign: normalizarValign(tx.valign),
        boxW: Number(tx.largura) > 0 ? Number(tx.largura) : 0,
      };
      const bb = bboxTextoPrim(pr);
      if (bb) box([bb.x1, bb.y1, bb.x2, bb.y2]);
    }
    for (const p of projeto.postes || []) {
      if (!p) continue;
      const x = Number(p.x), y = Number(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const bl = resolverBlocoPoste(p, p.operacao);
      const esc = bl && bl.escalaPadrao ? normalizarEscalaBloco(bl.escalaPadrao) : 1;
      const bb = (bl && bl.bbox) || (BLOCOS_CADSUITE[bl && bl.nome] && BLOCOS_CADSUITE[bl.nome].bbox) || [-2, -1.75, 2, 1.75];
      const hw = Math.max(Math.abs(Number(bb[0]) || 0), Math.abs(Number(bb[2]) || 0), 2) * esc;
      const hh = Math.max(Math.abs(Number(bb[1]) || 0), Math.abs(Number(bb[3]) || 0), 2) * esc;
      pt(x - hw, y - hh); pt(x + hw, y + hh);
    }
    for (const t of projeto.trechos || []) {
      if (!t) continue;
      const pts = pontosTrechoProjeto(t, projeto);
      if (Array.isArray(pts)) for (const q of pts) if (q && q.length >= 2) pt(q[0], q[1]);
    }
    if (projeto.arruamento) {
      for (const pts of projeto.arruamento.polylines || []) for (const q of pts || []) if (q) pt(q[0], q[1]);
      for (const nm of projeto.arruamento.nomes || []) if (nm) pt(nm.x, nm.y);
    }
    if (!Number.isFinite(minx) || !Number.isFinite(miny) || !Number.isFinite(maxx) || !Number.isFinite(maxy)) return null;
    return { minx, miny, maxx, maxy };
  })();
  const temExt = !!extModelo;
  const extMinX = temExt ? extModelo.minx : 0, extMinY = temExt ? extModelo.miny : 0;
  const extMaxX = temExt ? extModelo.maxx : 0, extMaxY = temExt ? extModelo.maxy : 0;
  const viewAspect = 1.6;
  const viewCx = (extMinX + extMaxX) / 2, viewCy = (extMinY + extMaxY) / 2;
  const viewH = temExt ? Math.max(1e-6, Math.max(extMaxY - extMinY, (extMaxX - extMinX) / viewAspect) * 1.1) : 100;
  const tabelas = [0, "SECTION", 2, "TABLES",
    ...tb("VPORT", 1, rec("VPORT", "VPORT", "AcDbViewportTableRecord", [2, "*Active", 70, 0, 10, 0, 20, 0, 11, 1, 21, 1,
      12, f3(viewCx), 22, f3(viewCy), 13, 0, 23, 0, 14, 10, 24, 10, 15, 0, 25, 0, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0,
      40, f3(viewH), 41, f3(viewAspect), 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0])),
    ...tb("LTYPE", ltRecs.length, ltR),
    ...tb("LAYER", camadas.length, camadas.flatMap(([n, c, lt, info]) => {
      const aci = info && info.on === false ? -Math.abs(c) : Math.abs(c);
      const flags = info && Number.isFinite(Number(info.flags)) ? Number(info.flags) : 0;
      const extra = [2, n, 70, flags, 62, aci, 6, String((info && info.lt) || lt || "CONTINUOUS").toUpperCase()];
      if (info && Number.isFinite(Number(info.lw))) extra.push(370, Math.round(Number(info.lw)));
      if (info && info.plot === false) extra.push(290, 0);
      else if (info && info.plot === true) extra.push(290, 1);
      if (info && Number.isFinite(Number(info.trueColor))) extra.push(420, Math.round(Number(info.trueColor)));
      return rec("LAYER", "LAYER", "AcDbLayerTableRecord", extra);
    })),
    ...tb("STYLE", estilos.length,
      estilos.flatMap((e, i) => rec("STYLE", "STYLE", "AcDbTextStyleTableRecord",
        [2, e.nome, 70, Number.isFinite(Number(e.styleFlags)) ? Number(e.styleFlags) : 0,
          40, f3(Number(e.height) || 0),
          41, f3(Number.isFinite(Number(e.width)) && Number(e.width) > 0 ? Number(e.width) : 1),
          50, f3(Number(e.oblique) || 0),
          71, Number.isFinite(Number(e.flags)) ? Number(e.flags) : 0,
          42, f3(Number(e.lastHeight) || 0),
          3, e.ttf || "arial.ttf", 4, e.bigfont || ""],
        i === 1 ? H_STYLE_CERCA : undefined))),
    ...tb("VIEW", 0, []), ...tb("UCS", 0, []),
    ...tb("APPID", 2,
      [...rec("APPID", "APPID", "AcDbRegAppTableRecord", [2, "ACAD", 70, 0]),
       ...rec("APPID", "APPID", "AcDbRegAppTableRecord", [2, "CADSUITE", 70, 0])]),
    ...tb("DIMSTYLE", 1, rec("DIMSTYLE", "DIMSTYLE", "AcDbDimStyleTableRecord", [2, "Standard", 70, 0])),
    ...tb("BLOCK_RECORD", names.length, brR),
    0, "ENDSEC",
  ];
  function wEntLayout(o, ent, pd) {
    if (!ent || !Array.isArray(ent.prims)) return;
    const dono = pd.brHandle;
    const base = (tipo, camada, extra, handle) => o.push(0, tipo, 5, handle || nh(), 330, dono, 100, "AcDbEntity", 67, 1, 8, camada || "0", ...extra);
    const camada = ent.camada || "0";
    for (const pr of ent.prims) {
      const corPr = corDxf({ aci: pr.aci != null ? pr.aci : 7, rgb: pr.rgb, trueColor: pr.trueColor }, 7);
      const corLt = [...corPr, ...ltDxf(pr)];
      if (pr.t === "viewport") {
        const h = nh();
        if (!pd.vpHandle) pd.vpHandle = h;
        base("VIEWPORT", camada, [48, "100.0", 100, "AcDbViewport",
          10, f3(pr.x), 20, f3(pr.y), 30, 0,
          40, f3(pr.w), 41, f3(pr.h), 68, 1, 69, Number(pr.vpId) || 1,
          12, f3(pr.cx), 22, f3(pr.cy), 13, 0, 23, 0,
          14, 10, 24, 10, 15, 10, 25, 10,
          16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0,
          42, 50, 43, 0, 44, 0, 45, f3(pr.alturaModelo > 0 ? pr.alturaModelo : pr.h),
          50, 0, 51, 0, 72, 100, 90, 557168, 1, "", 281, 0, 71, 1, 74, 0,
          110, 0, 120, 0, 130, 0, 111, 1, 121, 0, 131, 0, 112, 0, 122, 1, 132, 0,
          79, 0, 146, 0, 170, 0, 61, 5, 348, 0, 292, 1, 282, 1, 141, 0, 142, 1, 143, 1], h);
      } else if (pr.t === "poly") {
        const pts = pr.pts || [];
        if (pts.length < 2) continue;
        const extra = [...corLt, 100, "AcDbPolyline", 90, pts.length, 70, pr.closed ? 1 : 0];
        for (const q of pts) extra.push(10, f3(q[0]), 20, f3(q[1]));
        base("LWPOLYLINE", camada, extra);
      } else if (pr.t === "circle") {
        base("CIRCLE", camada, [...corLt, 100, "AcDbCircle", 10, f3(pr.c[0]), 20, f3(pr.c[1]), 30, 0, 40, f3(pr.r)]);
      } else if (pr.t === "point") {
        base("POINT", camada, [...corLt, 100, "AcDbPoint", 10, f3(pr.p[0]), 20, f3(pr.p[1]), 30, 0]);
      } else if (pr.t === "text") {
        base("MTEXT", camada, extraMtext(pr, corLt, { style: estiloDePrim(pr, ent) }));
      } else if (pr.t === "hatch") {
        const hg = hatchGroup(pr);
        if (hg) base("HATCH", camada, [...corLt, ...hg]);
      }
    }
  }

  const blk = [0, "SECTION", 2, "BLOCKS",
    0, "BLOCK", 5, nh(), 330, H_MODEL, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockBegin", 2, "*Model_Space", 70, 0, 10, 0, 20, 0, 30, 0, 3, "*Model_Space", 1, "",
    0, "ENDBLK", 5, nh(), 330, H_MODEL, 100, "AcDbEntity", 8, "0", 100, "AcDbBlockEnd",
    ...paperDefs.flatMap((pd) => {
      const out = [0, "BLOCK", 5, nh(), 330, pd.brHandle, 100, "AcDbEntity", 67, 1, 8, "0",
        100, "AcDbBlockBegin", 2, pd.nome, 70, 0, 10, 0, 20, 0, 30, 0, 3, pd.nome, 1, ""];
      if (pd.layout) for (const ent of pd.layout.desenho || []) wEntLayout(out, ent, pd);
      out.push(0, "ENDBLK", 5, nh(), 330, pd.brHandle, 100, "AcDbEntity", 67, 1, 8, "0", 100, "AcDbBlockEnd");
      return out;
    }),
    ...bo, 0, "ENDSEC"];
  const layoutMeta = paperDefs.filter((pd) => pd.layout);
  const LAYOUT_DICT = "2F";
  const layoutDictEntries = layoutMeta.flatMap((pd) => [3, String(pd.layout.nome || "Layout"), 350, pd.layHandle]);
  const layoutObjs = layoutMeta.flatMap((pd) => [
    0, "LAYOUT", 5, pd.layHandle,
    102, "{ACAD_REACTORS", 330, LAYOUT_DICT, 102, "}",
    330, LAYOUT_DICT,
    100, "AcDbPlotSettings",
    1, "", 2, "none_device", 4, "ISO_A4_(210.00_x_297.00_MM)", 6, "",
    40, "7.5", 41, "20.0", 42, "7.5", 43, "20.0", 44, "210.0", 45, "297.0",
    46, "0.0", 47, "0.0", 48, "0.0", 49, "0.0",
    140, "0.0", 141, "0.0", 142, "1.0", 143, "1.0",
    70, 688, 72, 1, 73, 0, 74, 5, 7, "", 75, 16, 76, 0, 77, 2, 78, 300,
    147, "1.0", 148, "0.0", 149, "0.0",
    100, "AcDbLayout",
    1, String(pd.layout.nome || "Layout"), 70, 1, 71, 0,
    10, "0.0", 20, "0.0", 11, "0.0", 21, "0.0",
    12, "0.0", 22, "0.0", 32, "0.0",
    14, "0.0", 24, "0.0", 34, "0.0",
    15, "0.0", 25, "0.0", 35, "0.0",
    146, "0.0", 13, "0.0", 23, "0.0", 33, "0.0",
    16, "1.0", 26, "0.0", 36, "0.0",
    17, "0.0", 27, "1.0", 37, "0.0",
    76, 0, 330, pd.brHandle,
    ...(pd.vpHandle ? [331, pd.vpHandle] : []),
  ]);
  const objs = [0, "SECTION", 2, "OBJECTS",
    0, "DICTIONARY", 5, "C", 330, "0", 100, "AcDbDictionary", 281, 1,
    3, "ACAD_GROUP", 350, "D",
    ...(layoutMeta.length ? [3, "ACAD_LAYOUT", 350, LAYOUT_DICT] : []),
    0, "DICTIONARY", 5, "D", 330, "C", 100, "AcDbDictionary", 281, 1,
    ...(layoutMeta.length ? [0, "DICTIONARY", 5, LAYOUT_DICT, 330, "C", 100, "AcDbDictionary", 281, 1, ...layoutDictEntries] : []),
    ...layoutObjs,
    0, "ENDSEC"];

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
    for (const [px, py] of pts) flat.push(10, f6(px), 20, f6(py));
    ent2(o, "HATCH", camada, [62, 7, 100, "AcDbHatch",
      10, "0", 20, "0", 30, "0", 210, "0", 220, "0", 230, "1",
      2, "SOLID", 70, 1, 71, 0, 91, 1, 92, 7, 72, 0, 73, 1, 93, pts.length,
      ...flat, 97, 0, 75, 0, 76, 1, 98, 0], xd);
  }
  const postesPorNum = new Map(projeto.postes.map((p) => [p.numero, p]));
  // Evita duplicar simbolos de estrutura (ex.: ATR_E) que ja vieram desenhados
  // no DWG base vinculados ao mesmo poste (mesmo GUID/ID da XDATA).
  const baseTemBlocoDoPoste = (p, nomeBloco) => (projeto.desenho || []).some((e) => {
    if (!e || e.tipo !== "INSERT" || String(e.bloco || "").toUpperCase() !== String(nomeBloco || "").toUpperCase()) return false;
    if (e.guid && p && p.guid && String(e.guid).toLowerCase() === String(p.guid).toLowerCase()) return true;
    if (e.idXdata && p && p.id && String(e.idXdata).toUpperCase() === String(p.id).toUpperCase()) return true;
    return false;
  });
  const guid = () => {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  };

  // --------------------------- POSTES --------------------------------------
  for (const p of projeto.postes) {
    const blocoPadrao = blocoPoste(p, p.operacao);
    const blocoObj = resolverBlocoPoste(p, p.operacao);
    const bloco = blocoObj && blocoObj.nome ? blocoObj.nome : blocoPadrao;
    const escPoste = blocoObj && blocoObj.escalaPadrao ? normalizarEscalaBloco(blocoObj.escalaPadrao) : 1;
    const camada = camadaPoste(p.operacao);
    const g = guid();
    const x = p.x, y = p.y, rot = p.rotacao || 0;
    const posInst = posicaoPosteInstalado(p) || [x, y];
    const deltaLivre = [posInst[0] - x, posInst[1] - y];
    // Postes do mesmo ponto (ex.: estrutura HTE com 2 postes): o principal
    // pode estar deslocado do ponto de coordenada (offsetPrincipal) e os
    // adicionais tem rotacao/posicao proprias; todos dividem a anotacao.
    const posPostes = posicoesPostes(p);
    const posPrinc = [posPostes[0].x + deltaLivre[0], posPostes[0].y + deltaLivre[1]];
    ent2(body, "INSERT", camada, [62, 7, 100, "AcDbBlockReference", 2, bloco, 10, f3(posPrinc[0]), 20, f3(posPrinc[1]), 30, 0,
      41, f3(escPoste), 42, f3(escPoste), 43, f3(escPoste), 50, f3(rot)],
      xdataPoste(p, g, "POSTE", bloco, camada, data));
    for (let pi = 1; pi < posPostes.length; pi++) {
      const pe = posPostes[pi];
      ent2(body, "INSERT", camada, [62, 7, 100, "AcDbBlockReference", 2, bloco,
        10, f3(pe.x + deltaLivre[0]), 20, f3(pe.y + deltaLivre[1]), 30, 0,
        41, f3(escPoste), 42, f3(escPoste), 43, f3(escPoste), 50, f3(pe.rot)]);
    }
    // Automacao por codigo de estrutura: insere o bloco resolvido (I/E/R).
    for (const item of blocosEstruturaPoste(p)) {
      const sb = item && item.bloco;
      if (!sb || !sb.nome) continue;
      if (baseTemBlocoDoPoste(p, sb.nome)) continue;
      const esc = normalizarEscalaBloco(sb.escalaPadrao);
      // No CadSuite o acessorio fica na camada do bloco do poste alvo:
      // Manter -> POSTE_EXISTENTE; Instalar -> POSTE_INSTALANDO; Remover ->
      // POSTE_REMOVENDO; Substituir: instaladas na camada do poste instalado e
      // retiradas na do bloco removido (POSTE_REMOVENDO).
      const camStr = item.operacao === "R"
        ? (p.operacao === "Remover" || p.operacao === "Substituir" ? "POSTE_REMOVENDO" : camada)
        : camada;
      const tm = transformEstruturaMundo(p, item);
      ent2(body, "INSERT", camStr, [62, 7, 100, "AcDbBlockReference", 2, sb.nome,
        10, f3(tm.x), 20, f3(tm.y), 30, 0, 41, f3(esc), 42, f3(esc), 43, f3(esc), 50, f3(tm.rot)]);
    }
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
      const blocoRObj = resolverBlocoPoste(p, "Remover");
      const blocoR = blocoRObj && blocoRObj.nome ? blocoRObj.nome : blocoPoste(p, "Remover");
      const escRem = blocoRObj && blocoRObj.escalaPadrao ? normalizarEscalaBloco(blocoRObj.escalaPadrao) : 1;
      const remPos = posicaoPosteRemovido(p) || [x, y];
      const ox = remPos[0], oy = remPos[1];
      ent2(body, "INSERT", "POSTE_REMOVENDO", [62, 7, 100, "AcDbBlockReference", 2, blocoR, 10, f3(ox), 20, f3(oy), 30, 0,
        41, f3(escRem), 42, f3(escRem), 43, f3(escRem), 50, f3(rot)],
        xdataPoste(p, g, "POSTE_REMOVIDO", blocoR, "POSTE_REMOVENDO", data));
    }
    const bb = (blocoObj && blocoObj.bbox)
      || (BLOCOS_CADSUITE[bloco] && BLOCOS_CADSUITE[bloco].bbox)
      || (BLOCOS_CADSUITE[blocoPadrao] && BLOCOS_CADSUITE[blocoPadrao].bbox)
      || [-2, -1.75, 2, 1.75];
    const an = anotacaoPoste(p, {
      x, y, rotacao: rot,
      semiLargura: ((bb[2] - bb[0]) / 2) * escPoste,
      semiAltura: ((bb[3] - bb[1]) / 2) * escPoste,
      pos: p.anotacaoPos || null,
      escala: p.escalaAnotacao || 1,
    });
    const escreverBolhaAnot = (bl) => {
      if (!bl) return;
      const cam = bl.camada || camada;
      const box = { x1: bl.esquerda, y1: bl.base, x2: bl.direita, y2: bl.topo, raio: bl.raio };
      wPoligono(body, "LWPOLYLINE", cam, verticesBolhaBox(box), [62, 7],
        xdataPoste(p, g, "ANOTACAO", bloco, cam, data));
    };
    const escreverSegmentoAnot = (dv) => {
      if (!dv) return;
      const cam = dv.camada || camada;
      wPoligono(body, "LWPOLYLINE", cam, [[dv.x1, dv.y1, 0], [dv.x2, dv.y2, 0]], [62, 7],
        xdataPoste(p, g, "ANOTACAO", bloco, cam, data));
    };
    escreverBolhaAnot(an.bolha);
    for (const bl of an.bolhasExtras || []) {
      escreverBolhaAnot(bl);
      if (bl.divisor) escreverSegmentoAnot(bl.divisor);
    }
    escreverSegmentoAnot(an.divisor);
    // Linhas do mesmo campo/operacao viram um unico MTEXT com quebras \P.
    // Mantem o alinhamento e a entrelinha equivalentes as linhas individuais
    // (passo 1.35h -> fator 44 = 0.81 no CADSUITE).
    const gruposMtext = [];
    for (const ln of an.linhas) {
      const chave = [ln.grupo == null ? "" : ln.grupo, ln.camada || camada, ln.cor,
        ln.riscado ? 1 : 0, ln.realoca ? 1 : 0, ln.h || ANOT.alturaTexto, Math.round(Number(ln.x) * 1000)].join("|");
      let gr = gruposMtext[gruposMtext.length - 1];
      if (!gr || gr.chave !== chave) {
        gr = { chave, itens: [] };
        gruposMtext.push(gr);
      }
      gr.itens.push(ln);
    }
    for (const gr of gruposMtext) {
      const itens = gr.itens;
      const ln0 = itens[0];
      const cam = ln0.camada || camada;
      const h = Number(ln0.h) || ANOT.alturaTexto;
      const texto = itens.map((l) => l.texto).join("\n");
      if (itens.length === 1) {
        ent2(body, "MTEXT", cam, [62, ln0.cor, 100, "AcDbMText", 10, f3(ln0.x), 20, f3(ln0.y), 30, 0,
          40, String(h), 41, "0", 71, 4, 72, 5, 1, escaparMtext(texto), 7, "CADSUITE", 50, "0"],
          xdataPoste(p, g, "ANOTACAO", bloco, cam, data));
      } else {
        ent2(body, "MTEXT", cam, [62, ln0.cor, 100, "AcDbMText", 10, f3(ln0.x), 20, f3(ln0.y + h / 2), 30, 0,
          40, String(h), 41, "0", 44, "0.81", 71, 1, 72, 5, 1, escaparMtext(texto), 7, "CADSUITE", 50, "0"],
          xdataPoste(p, g, "ANOTACAO", bloco, cam, data));
      }
    }
    if (an.rotulo) {
      const cam = an.rotulo.camada || camada;
      ent2(body, "MTEXT", cam, [62, an.rotulo.cor, 100, "AcDbMText", 10, f3(an.rotulo.x), 20, f3(an.rotulo.y), 30, 0,
        40, String(an.rotulo.h), 41, "0", 71, 7, 72, 5, 1, escaparMtext(an.rotulo.texto), 7, "CADSUITE", 50, "0"],
        xdataPoste(p, g, "ANOTACAO", bloco, cam, data));
    }
    if (an.guia) {
      const cam = an.guia.camada || camada;
      ent2(body, "LINE", cam, [62, 7, 100, "AcDbLine",
        10, f3(an.guia.x1), 20, f3(an.guia.y1), 30, 0, 11, f3(an.guia.x2), 21, f3(an.guia.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, cam, data));
    }
    for (const seg of an.guiaConexoes || []) {
      const cam = seg.camada || camada;
      ent2(body, "LINE", cam, [62, 7, 100, "AcDbLine",
        10, f3(seg.x1), 20, f3(seg.y1), 30, 0, 11, f3(seg.x2), 21, f3(seg.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, cam, data));
    }
    if (an.sublinhado) {
      const sl = an.sublinhado;
      const cam = sl.camada || camada;
      ent2(body, "LINE", cam, [62, 7, 100, "AcDbLine",
        10, f3(sl.x1), 20, f3(sl.y1), 30, 0, 11, f3(sl.x2), 21, f3(sl.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, cam, data));
    }
    for (const rk of an.riscos) {
      const cam = rk.camada || "POSTE_REMOVENDO";
      ent2(body, "LINE", cam, [62, 1, 100, "AcDbLine",
        10, f3(rk.x1), 20, f3(rk.y1), 30, 0, 11, f3(rk.x2), 21, f3(rk.y2), 31, 0],
        xdataPoste(p, g, "LINHA", bloco, cam, data));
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
      const ptsCabo = pontosTrechoProjeto(t, projeto) || [[a.x, a.y], [b.x, b.y]];
      const ini = ptsCabo[0];
      const fim = ptsCabo[1];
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
      const xdCabo = (elemento) => xdataCabo(t, g, metros, metrosRem, elemento, ptsCabo);
      const camada = ehMt ? "REDE_MT" : "REDE_BT";
      const camadaRealoc = camada + "_REALOCANDO";
      const cor = ehMt ? 1 : 3;
      const estiloInstalando = t.operacao === "Instalando" || t.operacao === "Substituindo" || t.operacao === "Realocando";
      const linetype = estiloInstalando ? "DASHED" : "Continuous";
      const g = guid();
      const metros = parseInt(t.metragem, 10) || Math.max(1, Math.floor(comp + 0.5));
      let metrosRem = parseInt(t.metragemRemover, 10) || 0;
      if ((t.operacao === "Substituindo" || t.operacao === "Realocando") && metrosRem <= 0) metrosRem = metros;
      ent2(body, "LINE", camada, [62, cor, 6, linetype, 48, "0.1", 100, "AcDbLine",
        10, f3(p1[0]), 20, f3(p1[1]), 30, 0, 11, f3(p2[0]), 21, f3(p2[1]), 31, 0],
        xdCabo("VAO"));
      const info = ctxCabos.get(t) || { indice, totalMt, totalBt, mostrarMetragem: indice === 0 };
      const an = anotacaoCabo(t, { ini: p1, fim: p2, indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt, mostrarMetragem: info.mostrarMetragem, pos: t.anotacaoPos || null, escala: t.escalaAnotacao || 1 });
      if (!an) continue;
      if (an.guiaH) {
        ent2(body, "LINE", camada, [62, 7, 6, "Continuous", 48, "0.1", 100, "AcDbLine",
          10, f3(an.guiaH.x1), 20, f3(an.guiaH.y1), 30, 0, 11, f3(an.guiaH.x2), 21, f3(an.guiaH.y2), 31, 0],
          xdCabo("GUIA_ANOT"));
      }
      if (an.guia) {
        ent2(body, "LINE", camada, [62, 7, 6, "Continuous", 48, "0.1", 100, "AcDbLine",
          10, f3(an.guia.x1), 20, f3(an.guia.y1), 30, 0, 11, f3(an.guia.x2), 21, f3(an.guia.y2), 31, 0],
          xdCabo("GUIA_ANOT"));
      }
      if (an.bolha) {
        const bl = an.bolha;
        const camadaBolha = an.divisor ? camadaRealoc : camada;
        wPoligono(body, "LWPOLYLINE", camadaBolha, verticesBolhaBox(bl), [62, 7], xdCabo(""));
      }
      if (an.divisor) {
        ent2(body, "LINE", camadaRealoc, [62, 7, 6, "Continuous", 48, "0.1", 100, "AcDbLine",
          10, f3(an.divisor.x1), 20, f3(an.divisor.y1), 30, 0, 11, f3(an.divisor.x2), 21, f3(an.divisor.y2), 31, 0],
          xdCabo(""));
      }
      for (const rk of an.riscos || []) {
        ent2(body, "LINE", camada, [62, rk.cor || 1, 6, "Continuous", 48, "0.1", 100, "AcDbLine",
          10, f3(rk.x1), 20, f3(rk.y1), 30, 0, 11, f3(rk.x2), 21, f3(rk.y2), 31, 0],
          xdCabo(""));
      }
      for (const el of an.elementos || []) {
        const camadaEl = el.realocando ? camadaRealoc : camada;
        ent2(body, "MTEXT", camadaEl, [62, el.cor || 7, 100, "AcDbMText", 10, f3(el.x), 20, f3(el.y), 30, 0,
          40, f3(el.h || ANOT_CABO.alturaTexto), 41, "0", 71, 5, 72, 5, 1, escaparMtext(el.texto), 7, "CADSUITE", 50, "0"],
          xdCabo(el.elemento || ""));
      }
    }
  }

  // --------------------------- TEXTOS LIVRES (MTEXT) ------------------------
  for (const tx of projeto.textos || []) {
    if (!tx || !String(tx.texto || "").trim()) continue;
    const prTx = {
      mtext: true, p: [tx.x, tx.y], h: tx.h || 2.5, rot: tx.rot || 0,
      boxW: Number(tx.largura) > 0 ? Number(tx.largura) : 0,
      txt: tx.texto, runs: tx.runs, dir: 5,
      halign: normalizarHalign(tx.halign), valign: normalizarValign(tx.valign),
      style: normalizarEstilo(tx.estilo || "CADSUITE"), lf: 0,
    };
    ent2(body, "MTEXT", tx.layer || "TEXTOS",
      extraMtext(prTx, corDxf({ aci: tx.cor, rgb: tx.rgb, trueColor: tx.trueColor })));
  }

  // --------------------------- DESENHO (usuario + importado) ---------------
  // Projetos antigos salvaram a anotacao da cerca como duas entidades de
  // texto ("ATR-CERCA-.." e "6 FF") no mesmo grupo. Para o DXF sai um unico
  // MTEXT de duas linhas, centralizado na mesma caixa.
  const textosCercaPorGrupo = new Map();
  const desenhoLista = projeto.desenho || [];
  for (let i = 0; i < desenhoLista.length; i++) {
    const ent = desenhoLista[i];
    if (!ent || !ent.usuario || ent.origemUsuario !== "cerca" || !ent.cercaAnot || ent.cercaAnot.papel !== "texto") continue;
    const pr = (ent.prims || []).find((p) => p && p.t === "text");
    if (!pr) continue;
    const chave = String(ent.cercaAnot.grupo || "");
    if (!chave) continue;
    if (!textosCercaPorGrupo.has(chave)) textosCercaPorGrupo.set(chave, []);
    textosCercaPorGrupo.get(chave).push({ idx: i, ent, pr });
  }
  const cercaTextoAjustado = new Map();
  for (const lista of textosCercaPorGrupo.values()) {
    if (lista.length <= 1) continue;
    lista.sort((a, b) => (Number(b.pr.p && b.pr.p[1]) || 0) - (Number(a.pr.p && a.pr.p[1]) || 0));
    const base = lista[0].pr;
    const ys = lista.map((x) => Number(x.pr.p && x.pr.p[1]) || 0);
    const xCentro = Number(base.p && base.p[0]) || 0;
    // Centro vertical real entre as linhas (o metadata da caixa pode estar
    // defasado depois de mover a anotacao no editor).
    const yCentro = (ys[0] + ys[ys.length - 1]) / 2;
    const merged = Object.assign({}, base, {
      txt: lista.map((x) => String(x.pr.txt == null ? "" : x.pr.txt)).join("\n"),
      p: [xCentro, yCentro],
      mtext: true,
      dir: base.dir != null ? base.dir : 1,
      lf: Number(base.lf) > 0 ? Number(base.lf) : 0.81,
      boxW: Number(base.boxW) > 0 ? Number(base.boxW) : 0,
      halign: base.halign || "center",
      valign: base.valign || "middle",
    });
    cercaTextoAjustado.set(lista[0].idx, merged);
    for (let k = 1; k < lista.length; k++) cercaTextoAjustado.set(lista[k].idx, false);
  }
  for (let entIdx = 0; entIdx < desenhoLista.length; entIdx++) {
    const ent = desenhoLista[entIdx];
    if (!ent) continue;
    // Entidades originais vinculadas a postes/cabos do projeto sao regeneradas
    // pelo writer (evita duplicar anotacoes/rede).
    if (ent.vinculoProjeto) continue;
    const cercaAjustado = cercaTextoAjustado.get(entIdx);
    if (cercaAjustado === false) continue;
    const ehUsuario = !!ent.usuario;
    const camada = ent.camada || (ehUsuario ? "DESENHO" : "0");
    if (ehUsuario && ent.tipo === "INSERT" && ent.cercaBloco && ent.bloco && CERCA_BLOCOS[ent.bloco]) {
      const ins = Array.isArray(ent.insercao) ? ent.insercao : [0, 0];
      ent2(body, "INSERT", camada, [62, 256, 6, "CONTINUOUS", 100, "AcDbBlockReference",
        2, ent.bloco, 10, f3(ins[0]), 20, f3(ins[1]), 30, 0,
        41, "1", 42, "1", 43, "1", 50, f3(Number(ent.rotacao) || 0)]);
      continue;
    }
    // INSERTs criados/copiados no editor: mantem o vinculo ao bloco (definicao
    // escrita em BLOCKS) e as propriedades de insercao.
    if (ehUsuario && ent.tipo === "INSERT" && ent.bloco) {
      const up = String(ent.bloco).trim().toUpperCase();
      const def = up ? blocos.find((b) => String(b.nome || "").toUpperCase() === up) : null;
      if (def) {
        const ins = Array.isArray(ent.insercao) ? ent.insercao : [0, 0];
        const rot = Number(ent.rotacao) || 0;
        const sx = Number(ent.escalaX) || 1;
        const sy = Number(ent.escalaY) || 1;
        const corIns = (ent.corModo || ent.aci != null || ent.trueColor != null)
          ? corDxfPreservada(ent, 7)
          : [62, 256];
        ent2(body, "INSERT", camada, [...corIns, ...ltDxf(ent), ...lwDxf(ent),
          100, "AcDbBlockReference", 2, def.nome,
          10, f3(Number(ins[0]) || 0), 20, f3(Number(ins[1]) || 0), 30, 0,
          41, f3(sx), 42, f3(sy), 43, f3(sx), 50, f3(rot)]);
        continue;
      }
    }
    const ehCerca = ehUsuario && ent.origemUsuario === "cerca";
    // Blocos importados do DWG/DXF: mantem a referencia INSERT (com a definicao
    // escrita em BLOCKS) para preservar a estrutura original do desenho.
    if (!ehUsuario && ent.tipo === "INSERT" && ent.bloco &&
        blocosPorNome.has(String(ent.bloco).toUpperCase())) {
      const ins = Array.isArray(ent.insercao) ? ent.insercao : [0, 0];
      const rot = Number(ent.rotacao) || 0;
      const sx = Number(ent.escalaX) || 1;
      const sy = Number(ent.escalaY) || 1;
      const atributos = [];
      const vistosAttr = new Set();
      if (Array.isArray(ent.atributos)) {
        for (const a of ent.atributos) {
          if (!a) continue;
          const pr = Array.isArray(ent.prims) && a.primIdx != null ? ent.prims[a.primIdx] : null;
          const chave = String(a.tag || "").toUpperCase();
          if (vistosAttr.has(chave)) continue;
          vistosAttr.add(chave);
          atributos.push({ tag: a.tag || "", valor: pr && pr.txt != null ? pr.txt : (a.valor || ""), pr, invisivel: !!a.invisivel });
        }
      }
      for (const pr of ent.prims || []) {
        if (!pr || !pr.atributoTag) continue;
        const chave = String(pr.atributoTag).toUpperCase();
        if (vistosAttr.has(chave)) continue;
        vistosAttr.add(chave);
        atributos.push({ tag: pr.atributoTag, valor: pr.txt || "", pr, invisivel: !!pr.atributoInvisivel });
      }
      const corIns = (ent.corModo || ent.aci != null || ent.trueColor != null)
        ? corDxfPreservada(ent, 7)
        : [62, 256];
      const ltIns = ltDxf(ent);
      const lwIns = lwDxf(ent);
      ent2(body, "INSERT", camada, [...corIns, ...ltIns, ...lwIns, ...(atributos.length ? [66, 1] : []),
        100, "AcDbBlockReference", 2, ent.bloco,
        10, f3(Number(ins[0]) || 0), 20, f3(Number(ins[1]) || 0), 30, 0,
        41, f3(sx), 42, f3(sy), 43, f3(sx), 50, f3(rot)]);
      for (const a of atributos) {
        const pr = a.pr || {};
        const p = Array.isArray(pr.p) ? pr.p : [Number(ins[0]) || 0, Number(ins[1]) || 0];
        const ha = String(pr.halign || "left").toLowerCase();
        const va = String(pr.valign || "alphabetic").toLowerCase();
        const hCode = ha === "center" || ha === "middle" ? 1 : ha === "right" ? 2 : 0;
        const vCode = va === "top" ? 3 : va === "middle" ? 2 : va === "bottom" || va === "alphabetic" || va === "baseline" ? 0 : 0;
        const corAttr = (pr.corModo || pr.aci != null || pr.trueColor != null)
          ? corDxfPreservada(pr, 7)
          : [62, 256];
        ent2(body, "ATTRIB", pr.layer || camada, [...corAttr, ...ltDxf(pr), ...lwDxf(pr), 100, "AcDbText",
          10, f3(Number(p[0]) || 0), 20, f3(Number(p[1]) || 0), 30, 0,
          40, f3(Number(pr.h) || 1),
          1, escaparUnicodeDxf(String(a.valor == null ? "" : a.valor)),
          50, f3(Number(pr.rot) || 0), 41, "1.0", 51, "0.0",
          7, String(pr.style || "STANDARD"),
          71, 0, 72, hCode,
          11, f3(Number(p[0]) || 0), 21, f3(Number(p[1]) || 0), 31, 0,
          210, "0.0", 220, "0.0", 230, "1.0",
          100, "AcDbAttribute", 280, 0, 2, String(a.tag || ""),
          70, a.invisivel ? 1 : 0, 73, vCode, 74, 0, 280, 1]);
      }
      if (atributos.length) body.push(0, "SEQEND", 5, nh(), 330, OWN, 100, "AcDbEntity", 8, camada);
      continue;
    }
    const estiloEnt = (pr) => estiloDePrim(pr, ent);
    for (const pr of (cercaAjustado ? [cercaAjustado] : (ent.prims || []))) {
      if (!pr) continue;
      const cor = Number(pr.aci) || 7;
      const corPr = ehCerca ? [62, 256] : corDxfPreservada(pr, cor);
      const ltPr = ehCerca
        ? [6, String(pr.lt || "CONTINUOUS").toUpperCase(),
           ...(Number(pr.ltS) > 0 && Math.abs(Number(pr.ltS) - 1) > 1e-9 ? [48, f3(pr.ltS)] : [])]
        : ltDxf(pr);
      const corLtPr = [...corPr, ...ltPr, ...lwDxf(pr)];
      if (pr.t === "circle") {
        ent2(body, "CIRCLE", camada, [...corLtPr, 100, "AcDbCircle",
          10, f3(pr.c[0]), 20, f3(pr.c[1]), 30, 0, 40, f3(pr.r)]);
      } else if (pr.t === "poly") {
        const pts = pr.pts || [];
        if (pts.length < 2) continue;
        if (pr.fill && pr.closed && pts.length >= 3) {
          const hg = hatchGroup({ solid: true, loops: [pts] });
          if (hg) ent2(body, "HATCH", camada, [...corLtPr, ...hg]);
          continue;
        }
        if (pr.fill && pts.length >= 3) {
          const hg = hatchGroup({ solid: true, loops: [pts] });
          if (hg) ent2(body, "HATCH", camada, [...corLtPr, ...hg]);
          continue;
        }
        const extra = [...corLtPr, 100, "AcDbPolyline", 90, pts.length, 70, pr.closed ? 1 : 0];
        for (const q of pts) extra.push(10, f3(q[0]), 20, f3(q[1]));
        ent2(body, "LWPOLYLINE", camada, extra);
      } else if (pr.t === "text") {
        ent2(body, "MTEXT", camada, extraMtext(pr, corLtPr, { style: estiloEnt(pr) }));
      } else if (pr.t === "hatch") {
        const hg = hatchGroup(pr);
        if (hg) ent2(body, "HATCH", camada, [...corLtPr, ...hg]);
      } else if (pr.t === "point") {
        ent2(body, "POINT", camada, [...corLtPr, 100, "AcDbPoint", 10, f3(pr.p[0]), 20, f3(pr.p[1]), 30, 0]);
      }
    }
  }

  // --------------------------- ARRUAMENTO (OSM) ----------------------------
  // Quando o arruamento foi materializado em entidades editaveis (camada
  // ARRUAMENTO), o writer de desenho acima ja o exportou; evita duplicar.
  const arruamentoEmEntidades = (projeto.desenho || []).some((e) => e && e.origemUsuario === "arruamento");
  if (projeto.arruamento && !arruamentoEmEntidades) {
    for (const pts of projeto.arruamento.polylines || []) {
      if (!pts || pts.length < 3) continue;
      const extra = [62, 7, 100, "AcDbPolyline", 90, pts.length, 70, 1];
      for (const [ax, ay] of pts) extra.push(10, f3(ax), 20, f3(ay));
      ent2(body, "LWPOLYLINE", "ARRUAMENTO", extra);
    }
    for (const nm of projeto.arruamento.nomes || []) {
      if (!nm || !nm.texto) continue;
      ent2(body, "MTEXT", "ARRUAMENTO", [62, 8, 100, "AcDbMText", 10, f3(nm.x), 20, f3(nm.y), 30, 0,
        40, f3(nm.h || 2.5), 41, "0", 71, 5, 72, 5, 1, escaparMtext(nm.texto), 7, "CADSUITE", 50, f3(nm.rot || 0)]);
    }
  }

  const header = [
    0, "SECTION", 2, "HEADER",
    9, "$ACADVER", 1, "AC1021",
    9, "$DWGCODEPAGE", 3, "UTF-8",
    9, "$INSBASE", 10, "0", 20, "0", 30, "0",
    9, "$EXTMIN", 10, f3(extMinX), 20, f3(extMinY), 30, "0",
    9, "$EXTMAX", 10, f3(extMaxX), 20, f3(extMaxY), 30, "0",
    9, "$LIMMIN", 10, f3(extMinX), 20, f3(extMinY),
    9, "$LIMMAX", 10, f3(extMaxX), 20, f3(extMaxY),
    9, "$TILEMODE", 70, 1,
    9, "$INSUNITS", 70, 6,
    9, "$MEASUREMENT", 70, 1,
    9, "$LTSCALE", 40, "1",
    9, "$CLAYER", 8, "0",
    9, "$TEXTSTYLE", 7, "STANDARD",
    9, "$DIMSTYLE", 2, "Standard",
    9, "$DIMSCALE", 40, "1",
    9, "$LUNITS", 70, 2,
    9, "$LUPREC", 70, 4,
    9, "$TEXTSIZE", 40, "2.5",
    9, "$CECOLOR", 62, 256,
    9, "$CELTYPE", 6, "BYLAYER",
    9, "$PSTYLEMODE", 290, 1,
    9, "$VIEWCTR", 10, f3(viewCx), 20, f3(viewCy),
    9, "$VIEWSIZE", 40, f3(viewH),
    9, "$HANDSEED", 5, hx(HN + 16),
    0, "ENDSEC"
  ];
  return [...header, ...tabelas, ...blk, 0, "SECTION", 2, "ENTITIES", ...body, 0, "ENDSEC", ...objs, 0, "EOF"].join("\n") + "\n";
}

/* Auditoria de preflight do DXF gerado: valida estrutura, handles, $HANDSEED,
   referencias de blocos, estilos, camadas e linetypes. */
export function auditarTextoDxf(texto) {
  const pares = paresDxf(texto);
  const erros = [];
  const avisos = [];
  const handles = new Map();
  let maxHandle = 0;
  let handseed = null;
  let acadver = "";
  let section = "";
  let curType = null;
  let cur = [];
  const blocks = new Set();
  const styles = new Set();
  const layers = new Set();
  const ltypes = new Set();
  const usedStyles = [];
  const usedLayers = [];
  const usedLtypes = [];
  const inserts = [];
  const handleDe = (h) => {
    const s = String(h || "").trim().toUpperCase();
    if (!/^[0-9A-F]+$/.test(s)) return null;
    const n = parseInt(s, 16);
    return Number.isFinite(n) ? n : null;
  };
  const flush = () => {
    if (!curType) { cur = []; return; }
    const get = (code, def = "") => { for (const [c, v] of cur) if (c === code) return v; return def; };
    const type = String(curType).toUpperCase();
    if (section === "TABLES") {
      if (type === "LAYER") {
        const n = String(get(2, "")).trim();
        if (n) {
          layers.add(n.toUpperCase());
          const lt = String(get(6, "")).trim();
          if (lt) usedLtypes.push(lt);
        }
      } else if (type === "STYLE") {
        const n = String(get(2, "")).trim();
        if (n) styles.add(n.toUpperCase());
      } else if (type === "LTYPE") {
        const n = String(get(2, "")).trim();
        if (n) ltypes.add(n.toUpperCase());
      }
    }
    if (section === "BLOCKS" && type === "BLOCK") {
      const n = String(get(2, "")).trim();
      if (!n) avisos.push("BLOCK sem nome (grupo 2 vazio).");
      else {
        const up = n.toUpperCase();
        if (blocks.has(up)) erros.push(`Bloco duplicado: ${n}.`);
        blocks.add(up);
      }
    }
    if (section === "ENTITIES" || section === "BLOCKS") {
      if (type === "INSERT") {
        const b = String(get(2, "")).trim();
        if (!b) erros.push("INSERT sem nome de bloco (grupo 2).");
        else inserts.push(b);
      }
      if (type === "MTEXT" || type === "TEXT" || type === "ATTRIB") {
        const s = String(get(7, "STANDARD")).trim() || "STANDARD";
        usedStyles.push(s);
      }
      if (type !== "BLOCK" && type !== "ENDBLK") {
        const l = String(get(8, "0")).trim() || "0";
        usedLayers.push(l);
        const lt = String(get(6, "")).trim();
        if (lt) usedLtypes.push(lt);
      }
    }
    const nh = handleDe(get(5, ""));
    if (nh != null) {
      if (handles.has(nh)) erros.push(`Handle DXF duplicado: ${String(get(5, "")).toUpperCase()} (${handles.get(nh)} e ${curType}).`);
      else handles.set(nh, type);
      if (nh > maxHandle) maxHandle = nh;
    }
    curType = null;
    cur = [];
  };
  for (let i = 0; i < pares.length; i++) {
    const [c, v] = pares[i];
    if (c === 0 && v === "SECTION") {
      flush();
      section = pares[i + 1] && pares[i + 1][0] === 2 ? String(pares[i + 1][1]).trim() : "";
      if (pares[i + 1] && pares[i + 1][0] === 2) i++;
      continue;
    }
    if (c === 0 && v === "ENDSEC") { flush(); section = ""; continue; }
    if (c === 0 && v === "EOF") { flush(); break; }
    if (c === 0) { flush(); curType = v; continue; }
    if (section === "HEADER") {
      if (c === 9 && v === "$HANDSEED") {
        const nx = pares[i + 1];
        if (nx && nx[0] === 5) { const h = handleDe(nx[1]); if (h != null) handseed = h; }
      } else if (c === 9 && v === "$ACADVER") {
        const nx = pares[i + 1];
        if (nx && nx[0] === 1) acadver = String(nx[1]).trim();
      }
      continue;
    }
    if (curType) cur.push([c, v]);
  }
  flush();
  for (const [c, v] of pares) {
    if ((c === 1 || c === 3) && /\uFFFD/.test(String(v))) {
      avisos.push(`Texto preservado com caractere de substituicao (U+FFFD): ${String(v).slice(0, 60)}`);
    }
  }
  if (!acadver) avisos.push("HEADER sem $ACADVER.");
  if (handseed == null) erros.push("HEADER sem $HANDSEED.");
  else if (handseed <= maxHandle) erros.push(`$HANDSEED (${handseed.toString(16).toUpperCase()}) nao e maior que o maior handle (${maxHandle.toString(16).toUpperCase()}).`);
  for (const b of inserts) {
    if (!blocks.has(b.toUpperCase())) erros.push(`INSERT referencia bloco inexistente: ${b}.`);
  }
  for (const s of usedStyles) {
    if (!styles.has(s.toUpperCase())) erros.push(`Texto usa estilo inexistente: ${s}.`);
  }
  for (const l of usedLayers) {
    if (!layers.has(l.toUpperCase())) erros.push(`Entidade usa camada inexistente: ${l}.`);
  }
  for (const lt of usedLtypes) {
    const up = lt.trim().toUpperCase();
    if (!up || up === "BYLAYER" || up === "BYBLOCK" || up === "CONTINUOUS") continue;
    if (!ltypes.has(up)) avisos.push(`Linetype nao declarada na tabela (sera tratada como tracejada): ${lt}.`);
  }
  const uniq = (arr) => Array.from(new Set(arr));
  const erros2 = uniq(erros), avisos2 = uniq(avisos);
  return {
    ok: erros2.length === 0,
    erros: erros2,
    avisos: avisos2,
    resumo: { blocos: blocks.size, estilos: styles.size, camadas: layers.size, linetypes: ltypes.size, handles: handles.size, maxHandle, handseed, acadver },
  };
}

/* Preflight do projeto: dados finitos, escalas validas, nomes de bloco e
   validacao completa do DXF resultante. */
export function auditarProjetoDxf(projeto, opcoes = {}) {
  const erros = [];
  const avisos = [];
  const finito = (v) => v != null && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));
  const nomeBlocoValido = (n) => {
    const s = String(n || "").trim();
    if (!s) return false;
    if (s.length > 255) return false;
    if (/[\u0000-\u001f<>\/\\":;?*|,=]/.test(s)) return false;
    return true;
  };
  const checarPrims = (prims, ref) => {
    let ruim = false;
    for (const pr of prims || []) {
      if (!pr) continue;
      if (pr.t === "poly") { for (const q of pr.pts || []) if (!finito(q && q[0]) || !finito(q && q[1])) ruim = true; }
      else if (pr.t === "circle") { if (!finito(pr.c && pr.c[0]) || !finito(pr.c && pr.c[1]) || !finito(pr.r)) ruim = true; }
      else if (pr.t === "point" || pr.t === "text") {
        if (!finito(pr.p && pr.p[0]) || !finito(pr.p && pr.p[1])) ruim = true;
        if (pr.t === "text" && !finito(pr.h)) ruim = true;
      } else if (pr.t === "hatch") {
        for (const lp of pr.loops || []) for (const q of lp || []) if (!finito(q && q[0]) || !finito(q && q[1])) ruim = true;
        for (const pl of pr.lines || []) if (pl && !finito(pl.base && pl.base[0])) ruim = true;
      } else if (pr.t === "viewport") {
        if (!finito(pr.x) || !finito(pr.y) || !finito(pr.w) || !finito(pr.h)) ruim = true;
      }
      if (ruim) break;
    }
    if (ruim) erros.push(`Coordenada/valor invalido (NaN/Infinity) em ${ref}.`);
  };
  for (const [nome, def] of Object.entries(projeto.blocosDesenho || {})) {
    if (!nomeBlocoValido(nome)) avisos.push(`Nome de bloco fora do padrao DXF: ${nome}.`);
    if (def && Array.isArray(def.prims) && !def.prims.length) avisos.push(`Bloco sem geometria: ${nome}.`);
    if (def) checarPrims(def.prims, `bloco ${nome}`);
  }
  for (const [i, ent] of (projeto.desenho || []).entries()) {
    if (!ent) continue;
    const ref = `entidade ${i}${ent.bloco ? " (" + ent.bloco + ")" : ""}`;
    checarPrims(ent.prims, ref);
    if (ent.tipo === "INSERT") {
      if (!nomeBlocoValido(ent.bloco) && !(ent.cercaBloco && String(ent.bloco).toUpperCase() === "ATR_I")) {
        avisos.push(`Nome de bloco invalido no INSERT: ${ent.bloco}.`);
      }
      const sx = Number(ent.escalaX), sy = Number(ent.escalaY);
      if (Number.isFinite(sx) && Math.abs(sx) < 1e-9 || Number.isFinite(sy) && Math.abs(sy) < 1e-9) {
        erros.push(`INSERT com escala zero em ${ref}.`);
      }
    }
  }
  for (const [i, tx] of (projeto.textos || []).entries()) {
    if (!tx) continue;
    if (!finito(tx.x) || !finito(tx.y) || !finito(tx.h ?? 2.5)) erros.push(`Texto ${i} com coordenada/altura invalida.`);
  }
  for (const p of projeto.postes || []) {
    if (p && (!finito(p.x) || !finito(p.y))) erros.push(`Poste ${p.numero ?? "?"} com coordenada invalida.`);
  }
  let auditoriaTexto = null;
  try {
    const texto = escreverDxf(projeto, opcoes);
    auditoriaTexto = auditarTextoDxf(texto);
  } catch (e) {
    erros.push(`Falha ao gerar DXF: ${e && e.message ? e.message : e}`);
  }
  if (auditoriaTexto) {
    erros.push(...auditoriaTexto.erros);
    avisos.push(...auditoriaTexto.avisos);
  }
  const uniq = (arr) => Array.from(new Set(arr));
  return { ok: erros.length === 0, erros: uniq(erros), avisos: uniq(avisos), auditoriaTexto };
}

/* Exporta um DXF apenas com a biblioteca de blocos (padroes CadSuite +
   blocos do usuario) para download/uso no CAD. */
export function escreverDxfBlocos() {
  return escreverDxf(
    { postes: [], trechos: [], textos: [], desenho: [], layouts: [] },
    { todosBlocosUsuario: true },
  );
}

export { blocoPoste };
