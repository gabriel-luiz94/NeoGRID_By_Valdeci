/* Cerca CadSuite (CercaService): desenho, conversao e padrao de cerca
   (TR transversal, PL paralela, POR porteira) na camada 06- CERCADO,
   linetype CERCA escala 2.5, com blocos SECC_CERCA / ATR_I e anotacoes
   ATR-CERCA-<tipo> <fios> <FF|FL>. Funcoes puras (sem DOM) para canvas,
   editor, DXF e testes. */

import { larguraTexto } from "./anotacao.js";

export const CERCA = {
  camada: "06- CERCADO",
  linetype: "CERCA",
  aci: 252,
  escala: 2.5,
  sobra: 3.0,
  primeiroParalela: 5.0,
  larguraPorteira: 2.0,
  espacamentoPadrao: 300.0,
  alturaTexto: 1.3,
  bolhaMargemH: 1.0,
  bolhaMargemV: 0.6,
  bolhaRaio: 0.5,
  tipos: ["TR", "PL", "POR"],
  fiosTipos: ["FF", "FL"],
  tiposNome: { TR: "Transversal", PL: "Paralela", POR: "Porteira" },
  fiosNome: { FF: "Farpado", FL: "Liso" },
};

export const CERCA_CFG_PADRAO = {
  tipo: "TR",
  fios: 10,
  fio: "FF",
  fios2: 10,
  fio2: "FF",
  espacamento: 300,
  noInicio: true,
};

function r4(v) {
  const n = Math.round((Number(v) || 0) * 10000) / 10000;
  return Number.isFinite(n) ? n : 0;
}
let seqCerca = 0;
function uidCerca() {
  seqCerca += 1;
  return "C" + Date.now().toString(36) + "-" + seqCerca.toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

export const CERCA_BLOCOS = {
  SECC_CERCA: {
    nome: "SECC_CERCA",
    prims: [
      { t: "circle", c: [0, 0], r: 1.489859431839318 },
      { t: "poly", pts: [[-1.172265, -0.161119], [1.122676, -0.161119]], closed: false },
      { t: "poly", pts: [[-1.17788, 0.161842], [1.117061, 0.161842]], closed: false },
    ],
  },
  ATR_I: {
    nome: "ATR_I",
    prims: [
      { t: "poly", pts: [[7, 0], [0, 0]], closed: false },
      { t: "poly", pts: [[8.5435, 0.300125], [8.5435, -0.300125]], closed: false },
      { t: "poly", pts: [[8.029, 0.60025], [8.029, -0.60025]], closed: false },
      { t: "poly", pts: [[7.5145, 0.900375], [7.5145, -0.900375]], closed: false },
      { t: "poly", pts: [[7, 1.2005], [7, -1.2005]], closed: false },
      { t: "circle", c: [7.494339, -0.018134], r: 1.604229163518223 },
    ],
  },
};

function limparPontos(pontos) {
  const out = [];
  for (const p of pontos || []) {
    const x = Number(Array.isArray(p) ? p[0] : p && p.x);
    const y = Number(Array.isArray(p) ? p[1] : p && p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const ult = out[out.length - 1];
    if (ult && Math.abs(ult[0] - x) < 1e-6 && Math.abs(ult[1] - y) < 1e-6) continue;
    out.push([r4(x), r4(y)]);
  }
  return out;
}

export function limparPontosCerca(pontos) { return limparPontos(pontos); }

function normalizarTipo(tipo) {
  const up = String(tipo || "TR").trim().toUpperCase();
  if (up === "TRANSVERSAL" || up === "T") return "TR";
  if (up === "PARALELA" || up === "P") return "PL";
  if (up === "PORTEIRA" || up === "PORT") return "POR";
  return up;
}
function normalizarFio(fio) {
  const up = String(fio || "").trim().toUpperCase();
  if (up === "FARPADO") return "FF";
  if (up === "LISO") return "FL";
  return up;
}

/* Regras do CercaService: DesenharPadrao valida fios/fio/tipo e devolve erro;
   ConverterEmCerca tolera fios/fio invalidos (10/FF) e exige tipo valido. */
export function normalizarOpcoesCerca(opcoes = {}, converter = false) {
  const o = Object.assign({}, CERCA_CFG_PADRAO, opcoes || {});
  const tipo = normalizarTipo(o.tipo);
  if (!CERCA.tipos.includes(tipo)) {
    return { erro: "Tipo de cerca invalido: use TR (transversal), PL (paralela) ou POR (porteira)." };
  }
  let fios = Number(o.fios);
  if (!Number.isFinite(fios)) fios = converter ? 10 : NaN;
  if (!converter && (!Number.isFinite(fios) || fios < 1 || fios > 99)) {
    return { erro: "A quantidade de fios deve estar entre 1 e 99." };
  }
  if (converter && (!Number.isFinite(fios) || fios < 1 || fios > 99)) fios = 10;
  fios = Math.trunc(fios);

  let fio = normalizarFio(o.fio);
  if (!CERCA.fiosTipos.includes(fio)) {
    if (!converter) return { erro: "Tipo de fio invalido: use FF (fio farpado) ou FL (fio liso)." };
    fio = "FF";
  }

  let fios2 = Number(o.fios2);
  if (!Number.isFinite(fios2) || fios2 < 1 || fios2 > 99) fios2 = fios;
  fios2 = Math.trunc(fios2);
  let fio2 = normalizarFio(o.fio2);
  if (!CERCA.fiosTipos.includes(fio2)) fio2 = fio;

  let espacamento = Number(o.espacamento);
  if (!Number.isFinite(espacamento) || espacamento <= 0) espacamento = CERCA.espacamentoPadrao;
  const noInicio = o.noInicio !== false;

  return { erro: null, tipo, fios, fio, fios2, fio2, espacamento, noInicio };
}

/* --------------------------------------------------------- geometria ------ */
export function comprimentoCaminho(pontos) {
  let total = 0;
  for (let i = 1; i < (pontos || []).length; i++) {
    total += Math.hypot(pontos[i][0] - pontos[i - 1][0], pontos[i][1] - pontos[i - 1][1]);
  }
  return total;
}

/* Ponto a "distancia" do inicio do caminho, com o angulo do segmento. */
export function pontoEmCaminho(pontos, distancia) {
  if (!pontos || !pontos.length) return { x: 0, y: 0, ang: 0 };
  if (pontos.length === 1) return { x: pontos[0][0], y: pontos[0][1], ang: 0 };
  let acc = 0;
  for (let i = 1; i < pontos.length; i++) {
    const dx = pontos[i][0] - pontos[i - 1][0];
    const dy = pontos[i][1] - pontos[i - 1][1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) continue;
    const ang = Math.atan2(dy, dx);
    if (acc + len >= distancia) {
      let k = len > 0 ? (distancia - acc) / len : 0;
      k = Math.max(0, Math.min(1, k));
      return { x: pontos[i - 1][0] + dx * k, y: pontos[i - 1][1] + dy * k, ang };
    }
    acc += len;
  }
  const n = pontos.length - 1;
  const dx = pontos[n][0] - pontos[n - 1][0];
  const dy = pontos[n][1] - pontos[n - 1][1];
  return { x: pontos[n][0], y: pontos[n][1], ang: Math.atan2(dy, dx) };
}

export function subCaminhoCerca(pontos, d0, d1) {
  const out = [];
  if (d1 - d0 < 0.01) return out;
  const ini = pontoEmCaminho(pontos, d0);
  out.push([r4(ini.x), r4(ini.y)]);
  let acc = 0;
  for (let i = 1; i < pontos.length; i++) {
    acc += Math.hypot(pontos[i][0] - pontos[i - 1][0], pontos[i][1] - pontos[i - 1][1]);
    if (acc > d0 + 0.001 && acc < d1 - 0.001) out.push([r4(pontos[i][0]), r4(pontos[i][1])]);
  }
  const fim = pontoEmCaminho(pontos, d1);
  out.push([r4(fim.x), r4(fim.y)]);
  return out;
}

/* --------------------------------------------- selecao / juncao ---------- */
export function entidadeCercaConvertevel(ent) {
  if (!ent || !Array.isArray(ent.prims)) return false;
  const tipo = String(ent.tipo || "").toUpperCase();
  if (!["LINE", "LWPOLYLINE", "POLYLINE", "ARC"].includes(tipo)) return false;
  for (const pr of ent.prims) {
    if (pr && pr.t === "poly" && Array.isArray(pr.pts) && pr.pts.length >= 2) return true;
  }
  return false;
}

export function coletarSegmentosCerca(ent) {
  if (!entidadeCercaConvertevel(ent)) return null;
  const segs = [];
  for (const pr of ent.prims || []) {
    if (!pr || pr.t !== "poly") continue;
    const pts = pr.pts || [];
    if (pts.length < 2) continue;
    for (let i = 1; i < pts.length; i++) {
      segs.push([[r4(pts[i - 1][0]), r4(pts[i - 1][1])], [r4(pts[i][0]), r4(pts[i][1])]]);
    }
    if (pr.closed && pts.length > 2) {
      segs.push([[r4(pts[pts.length - 1][0]), r4(pts[pts.length - 1][1])], [r4(pts[0][0]), r4(pts[0][1])]]);
    }
  }
  return segs;
}

export function juntarSegmentosCerca(segmentos) {
  const nos = [];
  const noDe = (p) => {
    for (let i = 0; i < nos.length; i++) {
      if (Math.abs(nos[i][0] - p[0]) <= 0.001 && Math.abs(nos[i][1] - p[1]) <= 0.001) return i;
    }
    nos.push([r4(p[0]), r4(p[1])]);
    return nos.length - 1;
  };
  const segA = [], segB = [];
  for (const seg of segmentos || []) {
    if (!seg || seg.length < 2) continue;
    const a = noDe(seg[0]);
    const b = noDe(seg[1]);
    if (a !== b) { segA.push(a); segB.push(b); }
  }
  if (!segA.length) return { ok: false, pontos: [], fechado: false, aviso: "A selecao nao tem trechos validos." };
  const adj = nos.map(() => []);
  for (let k = 0; k < segA.length; k++) {
    adj[segA[k]].push(k);
    adj[segB[k]].push(k);
  }
  let start = -1;
  for (let l = 0; l < adj.length; l++) {
    if (adj[l].length > 2) {
      return { ok: false, pontos: [], fechado: false, aviso: "As linhas se ramificam (uma ponta com mais de duas ligacoes). Selecione um caminho unico." };
    }
    if (adj[l].length === 1 && start < 0) start = l;
  }
  let flag = false;
  if (start < 0) {
    for (let m = 0; m < adj.length; m++) {
      if (adj[m].length === 2) { start = m; flag = true; break; }
    }
  }
  if (start < 0) return { ok: false, pontos: [], fechado: false, aviso: "A selecao nao forma um caminho continuo." };
  const usado = new Array(segA.length).fill(false);
  let cur = start;
  let usados = 0;
  let fechado = false;
  const pontos = [nos[cur].slice()];
  while (true) {
    let edge = -1;
    for (const cand of adj[cur]) {
      if (!usado[cand]) { edge = cand; break; }
    }
    if (edge < 0) break;
    usado[edge] = true;
    usados++;
    const next = segA[edge] === cur ? segB[edge] : segA[edge];
    cur = next;
    if (flag && cur === start && usados === segA.length) {
      fechado = true;
      break;
    }
    pontos.push(nos[cur].slice());
  }
  if (usados < segA.length) {
    return { ok: false, pontos: [], fechado: false, aviso: "A selecao tem trechos desconectados. Ligue as linhas e tente de novo." };
  }
  if (pontos.length < 2) return { ok: false, pontos: [], fechado: false, aviso: "A selecao nao forma um caminho." };
  return { ok: true, pontos, fechado, aviso: null };
}

/* ---------------------------------------------------------- entidades ----- */
function primCerca(pr, extra) {
  return Object.assign({}, pr, {
    fill: false,
    aci: CERCA.aci,
    lt: CERCA.linetype,
    ltS: CERCA.escala,
  }, extra || {});
}

export function criarEntidadeCercaPolilinha(pontos, fechada, opts = {}) {
  const pts = (pontos || []).map((p) => [r4(Array.isArray(p) ? p[0] : p.x), r4(Array.isArray(p) ? p[1] : p.y)]);
  const lt = opts.linetype || CERCA.linetype;
  const ltS = opts.ltS != null ? opts.ltS : (lt === CERCA.linetype ? CERCA.escala : 1);
  return {
    tipo: "LWPOLYLINE", camada: CERCA.camada, bloco: "", insercao: null,
    usuario: true, origemUsuario: "cerca", uid: uidCerca(),
    prims: [{
      t: "poly", pts, closed: !!fechada, fill: false,
      aci: CERCA.aci, lt, ltS,
    }],
  };
}

export function criarEntidadeCercaTexto(txt, x, y, h, opts = {}) {
  return {
    tipo: "MTEXT", camada: CERCA.camada, bloco: "", insercao: null,
    usuario: true, origemUsuario: "cerca", uid: uidCerca(),
    prims: [{
      t: "text", p: [r4(x), r4(y)], h: h || CERCA.alturaTexto, txt: String(txt || ""),
      rot: 0, halign: opts.halign || "center", valign: opts.valign || "middle",
      style: opts.style || "CADSUITE", aci: CERCA.aci, lt: "CONTINUOUS", ltS: 1,
      mtext: true, boxW: 0, lf: opts.lf != null ? opts.lf : 0.81, dir: 1,
    }],
  };
}

export function criarEntidadeCercaSimples(tipo, pts, fechada, opts = {}) {
  const lt = opts.linetype || (opts.continua ? "CONTINUOUS" : CERCA.linetype);
  return {
    tipo, camada: CERCA.camada, bloco: "", insercao: null,
    usuario: true, origemUsuario: "cerca", uid: uidCerca(),
    prims: [{
      t: "poly", pts: (pts || []).map((p) => [r4(p[0]), r4(p[1])]), closed: !!fechada, fill: false,
      aci: CERCA.aci, lt, ltS: lt === CERCA.linetype ? CERCA.escala : 1,
    }],
  };
}

function transformarPrimsBloco(prims, px, py, rotRad) {
  const cos = Math.cos(rotRad), sin = Math.sin(rotRad);
  const tx = (x, y) => [r4(px + x * cos - y * sin), r4(py + x * sin + y * cos)];
  return (prims || []).map((pr) => {
    if (pr.t === "circle") {
      const c = tx(pr.c[0], pr.c[1]);
      return { t: "circle", c, r: r4(pr.r), fill: false, aci: CERCA.aci, lt: "CONTINUOUS", ltS: 1 };
    }
    return {
      t: "poly", pts: (pr.pts || []).map((p) => tx(p[0], p[1])), closed: !!pr.closed, fill: false,
      aci: CERCA.aci, lt: "CONTINUOUS", ltS: 1,
    };
  });
}

/* Bloco SECC_CERCA (centro no alvo) ou ATR_I (origem no alvo), com a mesma
   geometria do CercaService. Prims ja transformadas para o espaco corrente. */
export function criarEntidadeBlocoCerca(nome, alvo, rotRad) {
  const def = CERCA_BLOCOS[nome];
  if (!def) return null;
  const ax = Number(alvo[0]) || 0, ay = Number(alvo[1]) || 0;
  const cos = Math.cos(rotRad), sin = Math.sin(rotRad);
  // SECC_CERCA tem o circulo centrado em (0,0): o centro do bbox e a origem.
  const cx = 0, cy = 0;
  const ix = ax - (cx * cos - cy * sin);
  const iy = ay - (cx * sin + cy * cos);
  return {
    tipo: "INSERT", camada: CERCA.camada, bloco: nome,
    insercao: [r4(ix), r4(iy)], rotacao: r4((rotRad * 180) / Math.PI),
    usuario: true, origemUsuario: "cerca", uid: uidCerca(), cercaBloco: true,
    prims: transformarPrimsBloco(def.prims, ix, iy, rotRad),
  };
}

function poligonoRetanguloArredondado(x1, y1, x2, y2, raio, passosPorCanto = 5) {
  const r = Math.max(0, Math.min(raio, Math.abs(x2 - x1) / 2 - 0.001, Math.abs(y2 - y1) / 2 - 0.001));
  if (!(r > 1e-6)) return [[x1, y1], [x2, y1], [x2, y2], [x1, y2]];
  const pts = [];
  const cantos = [
    { cx: x2 - r, cy: y1 + r, a0: -Math.PI / 2, a1: 0 },
    { cx: x2 - r, cy: y2 - r, a0: 0, a1: Math.PI / 2 },
    { cx: x1 + r, cy: y2 - r, a0: Math.PI / 2, a1: Math.PI },
    { cx: x1 + r, cy: y1 + r, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  for (const c of cantos) {
    for (let i = 0; i <= passosPorCanto; i++) {
      const a = c.a0 + (c.a1 - c.a0) * (i / passosPorCanto);
      pts.push([r4(c.cx + Math.cos(a) * r), r4(c.cy + Math.sin(a) * r)]);
    }
  }
  return pts;
}

/* Bolha + texto unico de duas linhas (MTEXT) + linha guia ate o ponto, como
   CriarAnotacao (sem a biblioteca AnotacaoAtomica): camada 06- CERCADO,
   Continuous, ByLayer. */
export function criarAnotacaoCerca(ponto, tipo, fios, fio, esquerda) {
  const px = Number(ponto[0]) || 0, py = Number(ponto[1]) || 0;
  const text = "ATR-CERCA-" + tipo;
  const text2 = Math.trunc(Number(fios) || 10) + " " + fio;
  const alt = CERCA.alturaTexto;
  const entreLinha = alt * 1.35;
  const w1 = larguraTexto(text, alt) * 1.03;
  const w2 = larguraTexto(text2, alt) * 1.03;
  const wTexto = Math.max(w1, w2);
  const hCaixa = entreLinha + alt;
  const distCentro = wTexto / 2 + 4.0;
  const cx = px + (esquerda ? -distCentro : distCentro);
  const baseTexto = py + 8.5;
  const centroY = baseTexto + hCaixa / 2;
  const topoTexto = baseTexto + hCaixa;
  const esq = cx - wTexto / 2 - CERCA.bolhaMargemH;
  const dir = cx + wTexto / 2 + CERCA.bolhaMargemH;
  const base = baseTexto - CERCA.bolhaMargemV;
  const topo = topoTexto + CERCA.bolhaMargemV;
  const raio = Math.min(CERCA.bolhaRaio, Math.min(dir - esq, topo - base) / 2 - 0.001);
  const bolhaPts = poligonoRetanguloArredondado(esq, base, dir, topo, raio);
  const grupo = uidCerca();
  const meta = (papel) => ({
    grupo, papel, ancora: [r4(px), r4(py)], esquerda: !!esquerda,
    caixa: { esquerda: esq, base, direita: dir, topo, textoX: cx, centroY },
  });
  const entBolha = {
    tipo: "LWPOLYLINE", camada: CERCA.camada, bloco: "", insercao: null,
    usuario: true, origemUsuario: "cerca", uid: uidCerca(),
    prims: [{ t: "poly", pts: bolhaPts, closed: true, fill: false, aci: CERCA.aci, lt: "CONTINUOUS", ltS: 1 }],
    cercaAnot: meta("bolha"),
  };
  const xLinha = esquerda ? dir : esq;
  const entLinha = criarEntidadeCercaSimples("LINE", [[xLinha, base], [px, py]], false, { continua: true });
  entLinha.cercaAnot = meta("guia");
  // Uma unica entidade MTEXT de duas linhas (ATR-CERCA-... + fios/fio) com
  // entrelinha padrao CadSuite (0.81 -> 1.35*h); mesmo centro vertical das
  // duas linhas que antes eram textos separados.
  const entTexto = criarEntidadeCercaTexto(text + "\n" + text2, cx, centroY, alt, { lf: 0.81 });
  entTexto.cercaAnot = meta("texto");
  return {
    entidades: [entBolha, entLinha, entTexto],
    texto: text + " " + text2,
    caixa: { esquerda: esq, base, direita: dir, topo, textoX: cx, centroY },
    grupo,
  };
}

/* Indices das entidades da mesma anotacao de cerca (bolha + guia + textos). */
export function grupoAnotacaoCerca(lista, entIdx) {
  const arr = lista || [];
  const ent = arr[entIdx];
  const grupo = ent && ent.cercaAnot && ent.cercaAnot.grupo;
  if (!grupo) return [];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const e = arr[i];
    if (e && e.cercaAnot && e.cercaAnot.grupo === grupo) out.push(i);
  }
  return out;
}

function transladarPrimsCerca(ent, dx, dy) {
  for (const pr of ent.prims || []) {
    if (!pr) continue;
    if (pr.t === "poly") for (const q of pr.pts || []) { q[0] = r4(q[0] + dx); q[1] = r4(q[1] + dy); }
    else if (pr.t === "circle") { pr.c[0] = r4(pr.c[0] + dx); pr.c[1] = r4(pr.c[1] + dy); }
    else if (pr.t === "text" || pr.t === "point") { pr.p[0] = r4(pr.p[0] + dx); pr.p[1] = r4(pr.p[1] + dy); }
  }
  if (Array.isArray(ent.insercao)) { ent.insercao[0] = r4(ent.insercao[0] + dx); ent.insercao[1] = r4(ent.insercao[1] + dy); }
}

/* Move a anotacao completa (bolha + textos) pelo delta e recalcula a linha
   guia ligando a borda da bolha a ancora fixa da cerca. Devolve clones novos
   na mesma ordem, sem mutar as entidades originais (preserva undo/redo). */
export function moverAnotacaoCerca(entidades, dx, dy) {
  const out = (entidades || []).map((ent) => {
    let clone;
    try { clone = JSON.parse(JSON.stringify(ent)); } catch (e) { clone = Object.assign({}, ent); }
    if (clone.cercaAnot && clone.cercaAnot.papel === "guia") return clone;
    transladarPrimsCerca(clone, Number(dx) || 0, Number(dy) || 0);
    return clone;
  });
  const bolha = out.find((e) => e.cercaAnot && e.cercaAnot.papel === "bolha");
  const guia = out.find((e) => e.cercaAnot && e.cercaAnot.papel === "guia");
  if (!bolha || !guia) return out;
  const ancora = guia.cercaAnot.ancora || (bolha.cercaAnot && bolha.cercaAnot.ancora);
  if (!Array.isArray(ancora) || ancora.length < 2) return out;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const pr of bolha.prims || []) {
    if (pr.t === "poly") {
      for (const q of pr.pts || []) {
        if (q[0] < x1) x1 = q[0]; if (q[0] > x2) x2 = q[0];
        if (q[1] < y1) y1 = q[1]; if (q[1] > y2) y2 = q[1];
      }
    } else if (pr.t === "circle") {
      x1 = Math.min(x1, pr.c[0] - pr.r); x2 = Math.max(x2, pr.c[0] + pr.r);
      y1 = Math.min(y1, pr.c[1] - pr.r); y2 = Math.max(y2, pr.c[1] + pr.r);
    }
  }
  if (!Number.isFinite(x1)) return out;
  const cx = (x1 + x2) / 2;
  const ax = Number(ancora[0]) || 0, ay = Number(ancora[1]) || 0;
  const xLinha = cx >= ax ? x1 : x2;
  const yLinha = y1;
  for (const pr of guia.prims || []) {
    if (pr.t === "poly") { pr.pts = [[r4(xLinha), r4(yLinha)], [r4(ax), r4(ay)]]; break; }
  }
  return out;
}

function desenharPorteiraCerca(entidades, p0, p1) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  const nx = (-dy / len) * (CERCA.larguraPorteira / 2);
  const ny = (dx / len) * (CERCA.larguraPorteira / 2);
  const c1 = [r4(p0[0] - nx), r4(p0[1] - ny)];
  const c2 = [r4(p1[0] - nx), r4(p1[1] - ny)];
  const c3 = [r4(p1[0] + nx), r4(p1[1] + ny)];
  const c4 = [r4(p0[0] + nx), r4(p0[1] + ny)];
  entidades.push(criarEntidadeCercaSimples("LWPOLYLINE", [c1, c2, c3, c4], true, { continua: true }));
  entidades.push(criarEntidadeCercaSimples("LINE", [c1, c3], false, { continua: true }));
}

/* ------------------------------------------------ padrao de cerca --------- */
function aplicarPadrao(pontos, fechado, cfg, resultado) {
  const entidades = [];
  const { tipo, fios, fio, fios2, fio2, espacamento, noInicio } = cfg;
  const q90 = Math.PI / 2, q135 = Math.PI * 3 / 4, q45 = Math.PI / 4;
  const comp = comprimentoCaminho(pontos);
  let sobra = 0;
  if (!fechado && tipo !== "PL") sobra = comp > 2 * CERCA.sobra + 0.5 ? CERCA.sobra : comp / 4;
  const p0r = pontoEmCaminho(pontos, sobra);
  const p1r = pontoEmCaminho(pontos, comp - sobra);
  const p0 = [p0r.x, p0r.y], a0 = p0r.ang;
  const p1 = [p1r.x, p1r.y], a1 = p1r.ang;

  const anotar = (alvo, fiosA, fioA, esquerda) => {
    const an = criarAnotacaoCerca(alvo, tipo, fiosA, fioA, esquerda);
    entidades.push(...an.entidades);
    return an.texto;
  };

  if (tipo === "POR") {
    if (sobra > 0) {
      const sub1 = subCaminhoCerca(pontos, 0, sobra);
      const sub2 = subCaminhoCerca(pontos, comp - sobra, comp);
      if (sub1.length >= 2) entidades.push(criarEntidadeCercaPolilinha(sub1, false));
      if (sub2.length >= 2) entidades.push(criarEntidadeCercaPolilinha(sub2, false));
    }
    let rot = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 1e-6) rot = a0;
    desenharPorteiraCerca(entidades, p0, p1);
    const b0 = criarEntidadeBlocoCerca("SECC_CERCA", p0, rot + q90);
    const b1 = criarEntidadeBlocoCerca("SECC_CERCA", p1, rot + q90);
    if (b0) { entidades.push(b0); resultado.seccionamentos++; }
    if (b1) { entidades.push(b1); resultado.seccionamentos++; }
    const t0 = criarEntidadeBlocoCerca("ATR_I", p0, rot + q135);
    const t1 = criarEntidadeBlocoCerca("ATR_I", p1, rot + q45);
    if (t0) { entidades.push(t0); resultado.aterramentos++; }
    if (t1) { entidades.push(t1); resultado.aterramentos++; }
    resultado.anotacao = anotar(p0, fios, fio, true);
    anotar(p1, fios2, fio2, false);
    resultado.anotacoes += 2;
    return entidades;
  }

  entidades.push(criarEntidadeCercaPolilinha(pontos, fechado));

  if (tipo === "TR") {
    const b0 = criarEntidadeBlocoCerca("SECC_CERCA", p0, a0 + q90);
    const b1 = criarEntidadeBlocoCerca("SECC_CERCA", p1, a1 + q90);
    if (b0) { entidades.push(b0); resultado.seccionamentos++; }
    if (b1) { entidades.push(b1); resultado.seccionamentos++; }
    const meio = pontoEmCaminho(pontos, comp / 2);
    const alvoMeio = [meio.x, meio.y];
    const t0 = criarEntidadeBlocoCerca("ATR_I", p0, a0 + q135);
    const t1 = criarEntidadeBlocoCerca("ATR_I", p1, a1 + q45);
    const tm = criarEntidadeBlocoCerca("ATR_I", alvoMeio, meio.ang + q135);
    if (t0) { entidades.push(t0); resultado.aterramentos++; }
    if (t1) { entidades.push(t1); resultado.aterramentos++; }
    if (tm) { entidades.push(tm); resultado.aterramentos++; }
    resultado.anotacao = anotar(alvoMeio, fios, fio, true);
    resultado.anotacoes += 1;
    return entidades;
  }

  // PL (cerca paralela): seccionamento + aterramento + nota a cada intervalo.
  const primeiro = noInicio
    ? (comp >= CERCA.primeiroParalela ? CERCA.primeiroParalela : comp / 2)
    : espacamento;
  const posicoes = [];
  const passo = Math.max(1e-6, espacamento);
  for (let d = primeiro, guard = 0; d <= comp + 1e-6 && guard < 100000; d += passo, guard++) posicoes.push(d);
  if (!posicoes.length) {
    resultado.avisos.push("A cerca e mais curta que o intervalo: nenhum seccionamento posicionado (marque 'Posicionar no comeco').");
  }
  for (const d of posicoes) {
    const alvoR = pontoEmCaminho(pontos, d);
    const alvo = [alvoR.x, alvoR.y];
    const b = criarEntidadeBlocoCerca("SECC_CERCA", alvo, alvoR.ang + q90);
    if (b) { entidades.push(b); resultado.seccionamentos++; }
    const t = criarEntidadeBlocoCerca("ATR_I", alvo, alvoR.ang + q135);
    if (t) { entidades.push(t); resultado.aterramentos++; }
    resultado.anotacao = anotar(alvo, fios, fio, true);
    resultado.anotacoes++;
  }
  return entidades;
}

function resultadoVazio() {
  return { seccionamentos: 0, aterramentos: 0, anotacoes: 0, anotacao: "", avisos: [] };
}

export function desenharPadraoCerca(pontos, fechado, opcoes = {}, converter = false) {
  const cfg = normalizarOpcoesCerca(opcoes, converter);
  if (cfg.erro) return { erro: cfg.erro, entidades: [], resultado: resultadoVazio() };
  const pts = limparPontos(pontos);
  if (pts.length < 2) {
    return { erro: "Informe pelo menos dois pontos para a cerca.", entidades: [], resultado: resultadoVazio() };
  }
  const resultado = resultadoVazio();
  const entidades = aplicarPadrao(pts, !!fechado, cfg, resultado);
  return { erro: null, entidades, resultado, cfg };
}

export function converterSelecaoEmCercaPadrao(entidadesSelecionadas, opcoes = {}) {
  const cfg = normalizarOpcoesCerca(opcoes, true);
  if (cfg.erro) return { erro: cfg.erro, entidades: [], resultado: resultadoVazio(), ignoradas: 0, pontos: [], fechado: false };
  const segs = [];
  let ignoradas = 0;
  for (const ent of entidadesSelecionadas || []) {
    const s = coletarSegmentosCerca(ent);
    if (!s || !s.length) { ignoradas++; continue; }
    segs.push(...s);
  }
  if (!segs.length) {
    return { erro: "Nenhuma linha/arco valido na selecao.", entidades: [], resultado: resultadoVazio(), ignoradas, pontos: [], fechado: false };
  }
  const juntado = juntarSegmentosCerca(segs);
  if (!juntado.ok) {
    return { erro: juntado.aviso, entidades: [], resultado: resultadoVazio(), ignoradas, pontos: [], fechado: false };
  }
  if (juntado.pontos.length < 2) {
    return { erro: "A selecao nao forma um caminho.", entidades: [], resultado: resultadoVazio(), ignoradas, pontos: [], fechado: false };
  }
  const resultado = resultadoVazio();
  const novas = aplicarPadrao(juntado.pontos, juntado.fechado, cfg, resultado);
  if (ignoradas > 0) resultado.avisos.push(ignoradas + " entidade(s) ignorada(s) na juncao.");
  return {
    erro: null, entidades: novas, resultado, ignoradas,
    pontos: juntado.pontos, fechado: juntado.fechado, cfg,
  };
}

/* ------------------------------------------------- conversao simples ----- */
export function converterEntidadeParaCerca(ent) {
  if (!entidadeCercaConvertevel(ent)) return false;
  let ok = false;
  for (const pr of ent.prims || []) {
    if (!pr || pr.t !== "poly") continue;
    pr.aci = CERCA.aci;
    delete pr.rgb;
    delete pr.trueColor;
    delete pr.color;
    pr.lt = CERCA.linetype;
    pr.ltS = CERCA.escala;
    ok = true;
  }
  if (!ok) return false;
  ent.camada = CERCA.camada;
  ent.usuario = true;
  ent.origemUsuario = "cerca";
  if (!ent.uid) ent.uid = uidCerca();
  return true;
}

export function converterEntidadesSimplesParaCerca(lista, indices) {
  const set = new Set(indices || []);
  let convertidas = 0, ignoradas = 0;
  const out = (lista || []).map((ent, i) => {
    if (!set.has(i)) return ent;
    let clone;
    try { clone = JSON.parse(JSON.stringify(ent)); } catch (e) { clone = null; }
    if (clone && converterEntidadeParaCerca(clone)) { convertidas++; return clone; }
    ignoradas++;
    return ent;
  });
  return { entidades: out, convertidas, ignoradas };
}

/* Blocos SECC_CERCA/ATR_I no formato de escrita do DXF (LINE/CIRCLE/PLINE). */
export function blocosCercaParaDxf(nome) {
  const def = CERCA_BLOCOS[nome];
  if (!def) return [];
  const out = [];
  for (const pr of def.prims || []) {
    if (pr.t === "circle") {
      out.push({ t: "CIRCLE", p: [pr.c[0], pr.c[1]], r: pr.r });
    } else if (pr.t === "poly") {
      const pts = pr.pts || [];
      if (pts.length === 2 && !pr.closed) out.push({ t: "LINE", a: pts[0], b: pts[1] });
      else out.push({ t: "PLINE", pts: pts.map((p) => [p[0], p[1]]), closed: !!pr.closed });
    }
  }
  return out;
}
