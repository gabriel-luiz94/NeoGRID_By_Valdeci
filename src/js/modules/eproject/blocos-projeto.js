/* Blocos existentes no projeto (definicoes do DXF/DWG e INSERTs do desenho e
   dos layouts) usados na paleta "Blocos do projeto" para insercao avulsa. */

import { normalizarPrimsBloco, bboxPrimsBloco, normalizarEscalaBloco } from "./blocos-usuario.js";

function clone(v) {
  if (v == null || typeof v !== "object") return v;
  try { return JSON.parse(JSON.stringify(v)); } catch (e) { return Array.isArray(v) ? v.slice() : Object.assign({}, v); }
}
const chave = (nome) => String(nome || "").trim().toUpperCase();

function transladarPrim(pr, dx, dy) {
  if (!pr) return pr;
  if (pr.t === "poly") {
    pr.pts = (pr.pts || []).map((q) => [Number(q[0]) + dx, Number(q[1]) + dy]);
  } else if (pr.t === "circle") {
    pr.c = [Number(pr.c[0]) + dx, Number(pr.c[1]) + dy];
  } else if (pr.t === "point" || pr.t === "text") {
    pr.p = [Number(pr.p[0]) + dx, Number(pr.p[1]) + dy];
  } else if (pr.t === "hatch") {
    pr.loops = (pr.loops || []).map((lp) => (lp || []).map((q) => [Number(q[0]) + dx, Number(q[1]) + dy]));
    for (const pl of pr.lines || []) if (pl && Array.isArray(pl.base)) pl.base = [Number(pl.base[0]) + dx, Number(pl.base[1]) + dy];
  } else if (pr.t === "viewport") {
    pr.x = (Number(pr.x) || 0) + dx;
    pr.y = (Number(pr.y) || 0) + dy;
  }
  return pr;
}

function primsRelativosDaEntidade(ent) {
  const prims = clone(ent && ent.prims || []);
  const ins = Array.isArray(ent && ent.insercao) ? ent.insercao : null;
  if (ins) {
    const dx = -(Number(ins[0]) || 0);
    const dy = -(Number(ins[1]) || 0);
    if (dx || dy) for (const pr of prims) transladarPrim(pr, dx, dy);
  }
  return normalizarPrimsBloco(prims);
}

export function listarBlocosDoProjeto(projeto) {
  const out = [];
  const porNome = new Map();
  const add = (nome, prims, origem) => {
    const n = String(nome || "").trim();
    const k = chave(n);
    if (!n || !k || porNome.has(k)) return;
    const norm = normalizarPrimsBloco(prims || []);
    if (!norm.length) return;
    const b = {
      nome: n,
      prims: norm,
      bbox: bboxPrimsBloco(norm),
      origem: origem || "projeto",
      usos: 0,
    };
    porNome.set(k, b);
    out.push(b);
  };
  if (!projeto) return out;

  for (const [nome, def] of Object.entries(projeto.blocosDesenho || {})) {
    const prims = def && def.prims ? def.prims : [];
    if (prims.length) add(nome, prims, "definição");
  }

  const usos = new Map();
  const contar = (lista) => {
    for (const ent of lista || []) {
      if (!ent || ent.tipo !== "INSERT" || !ent.bloco) continue;
      const k = chave(ent.bloco);
      usos.set(k, (usos.get(k) || 0) + 1);
      if (!porNome.has(k) && Array.isArray(ent.prims) && ent.prims.length) {
        const prims = primsRelativosDaEntidade(ent);
        if (prims.length) add(ent.bloco, prims, "desenho");
      }
    }
  };
  contar(projeto.desenho);
  for (const lay of projeto.layouts || []) contar(lay && lay.desenho);

  for (const b of out) b.usos = usos.get(chave(b.nome)) || 0;
  out.sort((a, b) => a.nome.localeCompare(b.nome, undefined, { numeric: true, sensitivity: "base" }));
  return out;
}

export function escalarPrimsBloco(prims, escala) {
  const s = normalizarEscalaBloco(escala);
  const out = clone(prims || []);
  for (const pr of out) {
    if (!pr) continue;
    if (pr.t === "poly") {
      pr.pts = (pr.pts || []).map((q) => [Number(q[0]) * s, Number(q[1]) * s]);
    } else if (pr.t === "circle") {
      pr.c = [Number(pr.c[0]) * s, Number(pr.c[1]) * s];
      pr.r = Math.max(0.001, (Number(pr.r) || 0) * s);
    } else if (pr.t === "point") {
      pr.p = [Number(pr.p[0]) * s, Number(pr.p[1]) * s];
    } else if (pr.t === "text") {
      pr.p = [Number(pr.p[0]) * s, Number(pr.p[1]) * s];
      if (Number(pr.h) > 0) pr.h *= s;
      if (Number(pr.boxW) > 0) pr.boxW *= s;
    } else if (pr.t === "hatch") {
      pr.loops = (pr.loops || []).map((lp) => (lp || []).map((q) => [Number(q[0]) * s, Number(q[1]) * s]));
      for (const pl of pr.lines || []) {
        if (pl && Array.isArray(pl.base)) pl.base = [Number(pl.base[0]) * s, Number(pl.base[1]) * s];
        if (pl && Array.isArray(pl.offset)) pl.offset = [Number(pl.offset[0]) * s, Number(pl.offset[1]) * s];
      }
      if (Number(pr.scale) > 0) pr.scale *= s;
    } else if (pr.t === "viewport") {
      pr.x = (Number(pr.x) || 0) * s;
      pr.y = (Number(pr.y) || 0) * s;
      pr.w = (Number(pr.w) || 0) * s;
      pr.h = (Number(pr.h) || 0) * s;
    }
  }
  return out;
}

/* Cria a entidade INSERT (bloco avulso no desenho ativo) com escala aplicada. */
export function instanciarBlocoDoProjeto(bloco, x, y, escala) {
  if (!bloco) return null;
  const s = normalizarEscalaBloco(escala);
  const px = Number(x) || 0, py = Number(y) || 0;
  const prims = escalarPrimsBloco(bloco.prims || [], s);
  for (const pr of prims) transladarPrim(pr, px, py);
  return {
    tipo: "INSERT",
    camada: "DESENHO",
    bloco: String(bloco.nome || "BLOCO"),
    insercao: [px, py],
    rotacao: 0,
    escalaX: s,
    escalaY: s,
    papel: "", elemento: "", guid: "", idXdata: "",
    usuario: true,
    origemUsuario: "blocoProjeto",
    prims,
  };
}
