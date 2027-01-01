/* Consultas espaciais e filtros usados pelas ferramentas da IA.
   Sem DOM: recebe o projeto e devolve listas resumidas. */
import { pontosTrechoProjeto } from "./ancoragem.js";
import { bboxTextoPrim } from "./texto.js";

function normalizarBusca(s) {
  return String(s == null ? "" : s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
function contem(needle, hay) {
  if (!needle) return true;
  return normalizarBusca(hay).includes(normalizarBusca(needle));
}
function numero(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function regiaoDe(filtro = {}) {
  const r = filtro.regiao || filtro.area || null;
  if (r && typeof r === "object") {
    const minx = numero(r.minx ?? r.x1 ?? (Array.isArray(r.min) ? r.min[0] : null));
    const miny = numero(r.miny ?? r.y1 ?? (Array.isArray(r.min) ? r.min[1] : null));
    const maxx = numero(r.maxx ?? r.x2 ?? (Array.isArray(r.max) ? r.max[0] : null));
    const maxy = numero(r.maxy ?? r.y2 ?? (Array.isArray(r.max) ? r.max[1] : null));
    if ([minx, miny, maxx, maxy].every((x) => x != null)) {
      return { tipo: "rect", minx: Math.min(minx, maxx), miny: Math.min(miny, maxy), maxx: Math.max(minx, maxx), maxy: Math.max(miny, maxy) };
    }
    const cx = numero(r.x ?? r.cx);
    const cy = numero(r.y ?? r.cy);
    const raio = numero(r.raio ?? r.r);
    if (cx != null && cy != null && raio != null && raio > 0) return { tipo: "circle", x: cx, y: cy, raio };
  }
  const c = Array.isArray(filtro.centro) ? filtro.centro : null;
  const raio = numero(filtro.raio);
  if (c && c.length >= 2 && raio != null && raio > 0) {
    return { tipo: "circle", x: Number(c[0]), y: Number(c[1]), raio };
  }
  return null;
}
function pontoDentro(x, y, reg) {
  if (!reg) return true;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (reg.tipo === "rect") return x >= reg.minx && x <= reg.maxx && y >= reg.miny && y <= reg.maxy;
  return Math.hypot(x - reg.x, y - reg.y) <= reg.raio;
}
function distanciaPontoSegmento(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 <= 1e-18) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function segmentoDentro(x1, y1, x2, y2, reg) {
  if (!reg) return true;
  if (reg.tipo === "circle") {
    return distanciaPontoSegmento(reg.x, reg.y, x1, y1, x2, y2) <= reg.raio;
  }
  if (pontoDentro(x1, y1, reg) || pontoDentro(x2, y2, reg)) return true;
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dy = y2 - y1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-18) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, x1 - reg.minx) && clip(dx, reg.maxx - x1) && clip(-dy, y1 - reg.miny) && clip(dy, reg.maxy - y1);
}
function bboxPrims(prims) {
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  };
  for (const p of prims || []) {
    if (!p) continue;
    if (p.t === "poly") { for (const q of p.pts || []) add(Number(q[0]), Number(q[1])); }
    else if (p.t === "circle") { const r = Math.abs(Number(p.r) || 0); add(p.c[0] - r, p.c[1] - r); add(p.c[0] + r, p.c[1] + r); }
    else if (p.t === "point") add(Number(p.p[0]), Number(p.p[1]));
    else if (p.t === "hatch") { for (const lp of p.loops || []) for (const q of lp || []) add(Number(q[0]), Number(q[1])); }
    else if (p.t === "text") {
      try {
        const bb = bboxTextoPrim(p);
        add(bb.x1, bb.y1); add(bb.x2, bb.y2);
      } catch (e) { if (p.p) add(Number(p.p[0]), Number(p.p[1])); }
    }
  }
  return Number.isFinite(minx) ? { minx, miny, maxx, maxy } : null;
}
function bboxDentro(bb, reg) {
  if (!reg) return true;
  if (!bb) return false;
  if (reg.tipo === "circle") {
    // Aproxima pela caixa: se algum canto ou o centro estiver dentro da area.
    return bboxIntersecciona({ minx: reg.x - reg.raio, miny: reg.y - reg.raio, maxx: reg.x + reg.raio, maxy: reg.y + reg.raio }, bb);
  }
  return bboxIntersecciona(reg, bb);
}
function bboxIntersecciona(a, b) {
  return a.minx <= b.maxx && a.maxx >= b.minx && a.miny <= b.maxy && a.maxy >= b.miny;
}
function estruturasPoste(p) {
  return [].concat(
    p.estruturasManter || [], p.estruturasInstalar || [], p.estruturasRemover || [],
    p.estruturasRealoca || [], p.estruturasRealocarRemover || [],
  ).map((x) => String(x == null ? "" : x).trim()).filter(Boolean);
}
function filtrarLista(lista, filtro, mapa, regiao, limite) {
  const out = [];
  let total = 0;
  for (let i = 0; i < lista.length; i++) {
    const item = lista[i];
    if (!item) continue;
    const m = mapa(item, i);
    if (!m) continue;
    if (filtro.operacao && String(item.operacao || "").toLowerCase() !== String(filtro.operacao).toLowerCase()) continue;
    if (filtro.rede && String(item.rede || "").toUpperCase() !== String(filtro.rede).toUpperCase()) continue;
    if (filtro.camada && String(item.camada || item.layer || "").toUpperCase() !== String(filtro.camada).toUpperCase()) continue;
    if (filtro.tipo_entidade && String(item.tipo || item.t || "").toUpperCase() !== String(filtro.tipo_entidade).toUpperCase()) continue;
    if (filtro.tipo_poste && String(item.tipo || "").toUpperCase() !== String(filtro.tipo_poste).toUpperCase()) continue;
    if (filtro.bloco && String(item.bloco || "").toUpperCase() !== String(filtro.bloco).toUpperCase()) continue;
    if (filtro.estrutura) {
      const alvo = String(filtro.estrutura).trim().toUpperCase();
      if (!(m.estruturas || []).some((e) => String(e).trim().toUpperCase() === alvo)) continue;
    }
    if (filtro.texto && !contem(filtro.texto, m.busca || "")) continue;
    if (regiao && !m.dentro) continue;
    total++;
    if (out.length < limite) out.push(m.resumo);
  }
  return { total, itens: out };
}

export function buscarEntidadesProjeto(projeto, filtro = {}) {
  const proj = projeto || {};
  const reg = regiaoDe(filtro || {});
  const limite = Math.max(1, Math.min(200, Number(filtro.limite) || 40));
  const tipo = String(filtro.tipo || "todos").toLowerCase();
  const res = {};

  if (tipo === "todos" || tipo === "postes" || tipo === "poste") {
    const r = filtrarLista(proj.postes || [], filtro, (p) => {
      const x = Number(p.x), y = Number(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const est = estruturasPoste(p);
      const resumo = {
        id: p.id, numero: p.numero, x, y, operacao: p.operacao, tipo: p.tipo, altura: p.altura,
        esforco: p.esforcoTxt || p.esforco, codigo: p.codigoDescricao,
        estruturas: est, sugerida: p.estruturaSugerida || "",
      };
      return {
        estruturas: est, busca: [p.id, p.codigoDescricao, p.operacao, p.tipo, p.baterramento, p.ramais, est.join(" ")].join(" "),
        dentro: pontoDentro(x, y, reg), resumo,
      };
    }, reg, limite);
    res.postes = r;
  }
  if (tipo === "todos" || tipo === "cabos" || tipo === "cabo" || tipo === "trechos") {
    const r = filtrarLista(proj.trechos || [], filtro, (t, i) => {
      const pts = pontosTrechoProjeto(t, proj);
      if (!pts || pts.length < 2) return null;
      const a = pts[0], b = pts[1];
      const id = t.id || `${t.rede || ""}:P${t.origem ?? "?"}-P${t.destino ?? "?"}`;
      const resumo = {
        idx: i, id, rede: t.rede, origem: t.origem, destino: t.destino, operacao: t.operacao,
        condutor: t.condutor, descricao: t.descricao, metragem: t.metragem,
        inicio: [a[0], a[1]], fim: [b[0], b[1]],
      };
      return {
        estruturas: [], busca: [id, t.descricao, t.condutor, t.operacao, t.rede].join(" "),
        dentro: segmentoDentro(a[0], a[1], b[0], b[1], reg), resumo,
      };
    }, reg, limite);
    res.cabos = r;
  }
  if (tipo === "todos" || tipo === "textos" || tipo === "texto") {
    const r = filtrarLista(proj.textos || [], filtro, (t, i) => {
      const x = Number(t.x), y = Number(t.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      const resumo = { idx: i, texto: t.texto || "", x, y, h: t.h || 2.5, camada: t.layer || "", rot: t.rot || 0 };
      return {
        estruturas: [], busca: t.texto || "",
        dentro: pontoDentro(x, y, reg), resumo,
      };
    }, reg, limite);
    res.textos = r;
  }
  if (tipo === "todos" || tipo === "desenho" || tipo === "entidades" || tipo === "entidade") {
    const r = filtrarLista(proj.desenho || [], filtro, (e, i) => {
      if (!e) return null;
      const bb = e.bbox ? {
        minx: Number(e.bbox[0]), miny: Number(e.bbox[1]), maxx: Number(e.bbox[2]), maxy: Number(e.bbox[3]),
      } : bboxPrims(e.prims || []);
      const resumo = {
        idx: i, tipo: e.tipo, camada: e.camada || e.layer || "", bloco: e.bloco || "",
        bounds: bb ? [bb.minx, bb.miny, bb.maxx, bb.maxy] : null,
      };
      return {
        estruturas: [], busca: [e.tipo, e.camada, e.bloco].join(" "),
        dentro: bb ? bboxDentro(bb, reg) : pontoDentro(Number(e.insercao && e.insercao[0]), Number(e.insercao && e.insercao[1]), reg),
        resumo,
      };
    }, reg, limite);
    res.desenho = r;
  }
  const totais = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.total]));
  const total = Object.values(totais).reduce((s, n) => s + n, 0);
  return { ok: true, tipo, filtro: { regiao: reg, ...filtro, limite }, total, totais: Object.assign({ postes: 0, cabos: 0, textos: 0, desenho: 0 }, totais), resultados: res };
}
