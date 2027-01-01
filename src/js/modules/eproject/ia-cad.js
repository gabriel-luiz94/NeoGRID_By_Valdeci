/* Operacoes estruturais de CAD usadas pelas ferramentas da IA:
   camadas, estilos de texto e insercao de blocos do projeto. */
import { normalizarPrimsBloco, normalizarEscalaBloco } from "./blocos-usuario.js";

function nomeLimpo(v) {
  return String(v == null ? "" : v).trim();
}
function acharChave(obj, nome) {
  const up = nomeLimpo(nome).toUpperCase();
  if (!obj || !up) return "";
  return Object.keys(obj).find((k) => String(k).trim().toUpperCase() === up) || "";
}

export function definirCamada(projeto, args = {}) {
  if (!projeto) return { ok: false, erro: "Sem projeto." };
  const nome = nomeLimpo(args.nome || args.camada);
  if (!nome) return { ok: false, erro: "Informe o nome da camada." };
  if (/[<>\/\\":;?*|,=]/.test(nome)) return { ok: false, erro: "Nome de camada inválido." };
  projeto.camadasOrigem = projeto.camadasOrigem || {};
  const chave = acharChave(projeto.camadasOrigem, nome) || nome;
  const anterior = projeto.camadasOrigem[chave] || {};
  const info = Object.assign({}, anterior);
  if (args.cor != null) {
    const c = Math.abs(parseInt(args.cor, 10));
    if (!Number.isFinite(c) || c < 1 || c > 255) return { ok: false, erro: "Cor ACI deve estar entre 1 e 255." };
    info.cor = c;
  } else if (info.cor == null) info.cor = 7;
  if (args.lt != null || args.linetype != null) info.lt = nomeLimpo(args.lt || args.linetype).toUpperCase() || "CONTINUOUS";
  if (info.lt == null) info.lt = "CONTINUOUS";
  if (args.lw != null || args.lineweight != null) {
    const lw = Math.round(Number(args.lw != null ? args.lw : args.lineweight));
    if (Number.isFinite(lw)) info.lw = lw;
  }
  if (args.plot != null) info.plot = !!args.plot;
  if (args.oculta != null) info.on = !args.oculta;
  else if (args.on != null) info.on = !!args.on;
  if (args.flags != null) { const f = parseInt(args.flags, 10); if (Number.isFinite(f)) info.flags = f; }
  if (args.trueColor != null) {
    const tc = parseInt(args.trueColor, 10);
    if (Number.isFinite(tc) && tc >= 0 && tc <= 0xFFFFFF) info.trueColor = tc;
  }
  if (args.locked != null) info.flags = args.locked ? (Number(info.flags) || 0) | 4 : (Number(info.flags) || 0) & ~4;
  if (info.on == null) info.on = true;
  projeto.camadasOrigem[chave] = info;
  return { ok: true, nome: chave, camada: Object.assign({ nome: chave }, info), criada: !anterior.cor && chave === nome && Object.keys(anterior).length === 0 };
}

export function renomearCamada(projeto, antigo, novo, layersOcultas) {
  if (!projeto) return { ok: false, erro: "Sem projeto." };
  const de = nomeLimpo(antigo), para = nomeLimpo(novo);
  if (!de || !para) return { ok: false, erro: "Informe a camada antiga e a nova." };
  if (de.toUpperCase() === para.toUpperCase()) return { ok: false, erro: "Os nomes são iguais." };
  if (acharChave(projeto.camadasOrigem || {}, para)) return { ok: false, erro: "Já existe uma camada com o novo nome." };
  const mudar = (lista) => {
    let n = 0;
    for (const ent of lista || []) {
      if (!ent) continue;
      if (String(ent.camada || ent.layer || "").toUpperCase() === de.toUpperCase()) {
        if (ent.camada != null) ent.camada = para;
        if (ent.layer != null) ent.layer = para;
        n++;
      }
      for (const pr of ent.prims || []) {
        if (pr && pr.layer != null && String(pr.layer).toUpperCase() === de.toUpperCase()) pr.layer = para;
      }
    }
    return n;
  };
  let alterados = mudar(projeto.desenho);
  for (const lay of projeto.layouts || []) alterados += mudar(lay && lay.desenho);
  for (const tx of projeto.textos || []) {
    if (tx && String(tx.layer || tx.camada || "").toUpperCase() === de.toUpperCase()) {
      if (tx.layer != null) tx.layer = para;
      if (tx.camada != null) tx.camada = para;
      alterados++;
    }
  }
  for (const def of Object.values(projeto.blocosDesenho || {})) {
    for (const pr of (def && def.prims) || []) {
      if (pr && pr.layer != null && String(pr.layer).toUpperCase() === de.toUpperCase()) pr.layer = para;
    }
  }
  const cam = projeto.camadasOrigem || {};
  const chave = acharChave(cam, de);
  if (chave) {
    const info = cam[chave];
    delete cam[chave];
    cam[para] = info;
  } else {
    projeto.camadasOrigem = cam;
    cam[para] = { cor: 7, lt: "CONTINUOUS", on: true };
  }
  if (layersOcultas) {
    for (const n of Array.from(layersOcultas)) if (String(n).toUpperCase() === de.toUpperCase()) {
      layersOcultas.delete(n); layersOcultas.add(para);
    }
  }
  return { ok: true, de, para, entidades: alterados };
}

export function moverParaCamada(projeto, args = {}) {
  if (!projeto) return { ok: false, erro: "Sem projeto." };
  const de = nomeLimpo(args.de || args.origem);
  const para = nomeLimpo(args.para || args.destino);
  if (!para) return { ok: false, erro: "Informe a camada de destino." };
  const querDe = de && de.toUpperCase() !== "*";
  const incluirTextos = args.incluir_textos !== false;
  const incluirDesenho = args.incluir_desenho !== false;
  const incluirBlocos = args.incluir_blocos === true;
  let n = 0;
  const mudarLista = (lista) => {
    for (const ent of lista || []) {
      if (!ent) continue;
      const atual = String(ent.camada || ent.layer || "");
      if (querDe && atual.toUpperCase() !== de.toUpperCase()) continue;
      if (!querDe && !atual) continue;
      if (ent.camada != null) ent.camada = para;
      if (ent.layer != null) ent.layer = para;
      n++;
    }
  };
  if (incluirDesenho) {
    mudarLista(projeto.desenho);
    for (const lay of projeto.layouts || []) mudarLista(lay && lay.desenho);
  }
  if (incluirTextos) {
    for (const tx of projeto.textos || []) {
      if (!tx) continue;
      const atual = String(tx.layer || tx.camada || "");
      if (querDe && atual.toUpperCase() !== de.toUpperCase()) continue;
      tx.layer = para;
      if (tx.camada != null) tx.camada = para;
      n++;
    }
  }
  if (incluirBlocos) {
    for (const def of Object.values(projeto.blocosDesenho || {})) {
      for (const pr of (def && def.prims) || []) {
        if (!pr || pr.layer == null) continue;
        if (!querDe || String(pr.layer).toUpperCase() === de.toUpperCase()) { pr.layer = para; n++; }
      }
    }
  }
  projeto.camadasOrigem = projeto.camadasOrigem || {};
  if (!acharChave(projeto.camadasOrigem, para)) {
    projeto.camadasOrigem[para] = { cor: 7, lt: "CONTINUOUS", on: true };
  }
  return { ok: true, de: de || "*", para, alterados: n };
}

export function definirEstiloTexto(projeto, args = {}) {
  if (!projeto) return { ok: false, erro: "Sem projeto." };
  const nome = nomeLimpo(args.nome || args.estilo || "CADSUITE") || "CADSUITE";
  projeto.estilosOrigem = projeto.estilosOrigem || {};
  const chave = acharChave(projeto.estilosOrigem, nome) || nome;
  const info = Object.assign({}, projeto.estilosOrigem[chave] || {});
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
  if (args.font != null || args.fonte != null) info.font = nomeLimpo(args.font || args.fonte) || info.font || "arial.ttf";
  if (info.font == null) info.font = "arial.ttf";
  if (args.bigFont != null || args.bigfont != null) info.bigFont = nomeLimpo(args.bigFont || args.bigfont);
  if (args.height != null || args.altura != null) { const h = num(args.height != null ? args.height : args.altura); if (h != null && h >= 0) info.height = h; }
  if (args.widthFactor != null || args.largura != null) { const w = num(args.widthFactor != null ? args.widthFactor : args.largura); if (w != null && w > 0) info.widthFactor = w; }
  if (args.oblique != null || args.obliquo != null) { const o = num(args.oblique != null ? args.oblique : args.obliquo); if (o != null) info.oblique = o; }
  if (args.flags != null) { const f = parseInt(args.flags, 10); if (Number.isFinite(f)) info.flags = f; }
  projeto.estilosOrigem[chave] = info;
  return { ok: true, nome: chave, estilo: Object.assign({ nome: chave }, info) };
}

function rotacionarPonto(x, y, cx, cy, rad) {
  const dx = x - cx, dy = y - cy;
  const c = Math.cos(rad), s = Math.sin(rad);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}
function rotacionarPrims(prims, cx, cy, graus) {
  const rad = (Number(graus) || 0) * Math.PI / 180;
  if (!Number.isFinite(rad) || Math.abs(rad) < 1e-12) return;
  for (const pr of prims || []) {
    if (!pr) continue;
    if (pr.t === "poly") pr.pts = (pr.pts || []).map((q) => rotacionarPonto(Number(q[0]), Number(q[1]), cx, cy, rad));
    else if (pr.t === "circle" || pr.t === "point" || pr.t === "text") {
      const p = pr.t === "circle" ? pr.c : pr.p;
      if (p) {
        const q = rotacionarPonto(Number(p[0]), Number(p[1]), cx, cy, rad);
        if (pr.t === "circle") pr.c = q; else pr.p = q;
      }
      if (pr.t === "text") pr.rot = (Number(pr.rot) || 0) + graus;
    } else if (pr.t === "hatch") {
      pr.loops = (pr.loops || []).map((lp) => (lp || []).map((q) => rotacionarPonto(Number(q[0]), Number(q[1]), cx, cy, rad)));
      for (const pl of pr.lines || []) {
        if (pl && Array.isArray(pl.base)) pl.base = rotacionarPonto(Number(pl.base[0]), Number(pl.base[1]), cx, cy, rad);
        if (pl && Array.isArray(pl.offset)) pl.offset = rotacionarPonto(Number(pl.offset[0]), Number(pl.offset[1]), cx, cy, rad);
        if (pl) pl.angle = (Number(pl.angle) || 0) + graus;
      }
    }
  }
}

export function inserirBlocoProjeto(projeto, args = {}, instanciarFn) {
  if (!projeto) return { ok: false, erro: "Sem projeto." };
  const nome = nomeLimpo(args.bloco || args.nome);
  if (!nome) return { ok: false, erro: "Informe o nome do bloco." };
  const defs = projeto.blocosDesenho || {};
  const chave = acharChave(defs, nome);
  let bloco = null;
  if (chave) {
    const def = defs[chave];
    bloco = { nome: chave, prims: normalizarPrimsBloco(def && def.prims ? def.prims : []) };
  } else {
    const achado = (args._blocos || []).find((b) => String(b.nome || "").toUpperCase() === nome.toUpperCase());
    bloco = achado || null;
  }
  if (!bloco || !bloco.prims || !bloco.prims.length) {
    return { ok: false, erro: `Bloco não encontrado ou sem geometria: ${nome}.` };
  }
  const x = Number(args.x), y = Number(args.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, erro: "Informe x e y da inserção." };
  const escala = normalizarEscalaBloco(args.escala != null ? args.escala : 1);
  const ent = instanciarFn(bloco, x, y, escala);
  if (!ent) return { ok: false, erro: "Falha ao instanciar o bloco." };
  const rot = Number(args.rotacao) || 0;
  if (rot) {
    rotacionarPrims(ent.prims, x, y, rot);
    ent.rotacao = rot;
  }
  ent.camada = nomeLimpo(args.camada) || "DESENHO";
  ent.nomeIA = "Bloco " + bloco.nome;
  projeto.desenho = projeto.desenho || [];
  projeto.desenho.push(ent);
  // Garante a definicao no projeto para a exportacao DXF/DWG.
  if (!chave) {
    projeto.blocosDesenho = projeto.blocosDesenho || {};
    projeto.blocosDesenho[bloco.nome] = {
      prims: normalizarPrimsBloco(bloco.prims), base: [0, 0], description: "", flags: 0,
      units: 0, explodable: true, scaleUniformly: false,
    };
  }
  return { ok: true, bloco: bloco.nome, indice: projeto.desenho.length - 1, insercao: [x, y], escala, rotacao: rot, camada: ent.camada };
}

export function listarBlocosIA(projeto, listarFn) {
  const lista = listarFn ? listarFn(projeto) : [];
  return lista.map((b) => ({ nome: b.nome, usos: b.usos || 0, origem: b.origem || "", bbox: b.bbox || null }));
}
