/* Ancoragem dos cabos nos blocos dos postes, seguindo o CadSuite
   (PosteCadService.PontosDeAncoragem / AncoragemMaisProxima e CaboCadService):
   - MT liga no centro do poste;
   - BT liga no ponto de ancoragem do bloco (POINTs do anel externo, quando
     existirem; senao no meio das pontas do lado mais longo do bloco),
     escolhido conforme o clique, o centro do outro poste ou a ponta antiga. */

import { resolverBlocoPoste, normalizarEscalaBloco } from "./blocos-usuario.js";

const EPS = 1e-6;
const TOL_CENTRO = 0.05;
const TOL_SIMBOLO = 0.35;

const r4 = (v) => Math.round(v * 1e4) / 1e4;
function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function copiarPonto(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))
    ? [Number(p[0]), Number(p[1])] : null;
}

export function blocoEfetivoPoste(p, projeto) {
  if (!p) return null;
  const resolvido = resolverBlocoPoste(p, p.operacao);
  if (resolvido && resolvido.prims && resolvido.prims.length) return resolvido;
  if (projeto && projeto.blocosCadsuite) {
    let nome = "";
    try { nome = p.blocoCadsuite || ""; } catch (e) { nome = ""; }
    const b = projeto.blocosCadsuite[nome];
    if (b && b.prims && b.prims.length) return b;
  }
  return resolvido || null;
}

function acumularPonto(box, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x < box[0]) box[0] = x;
  if (y < box[1]) box[1] = y;
  if (x > box[2]) box[2] = x;
  if (y > box[3]) box[3] = y;
}
function caixaPrim(pr) {
  if (!pr) return null;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  if (pr.t === "poly") {
    for (const q of pr.pts || []) if (q) acumularPonto(box, Number(q[0]), Number(q[1]));
  } else if (pr.t === "circle") {
    const cx = num(pr.c && pr.c[0], NaN), cy = num(pr.c && pr.c[1], NaN), r = Math.abs(num(pr.r, NaN));
    if (Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(r)) {
      acumularPonto(box, cx - r, cy - r); acumularPonto(box, cx + r, cy + r);
    }
  } else if (pr.t === "hatch") {
    for (const lp of pr.loops || []) for (const q of lp || []) if (q) acumularPonto(box, Number(q[0]), Number(q[1]));
    for (const seg of pr.lines || []) {
      if (seg && Array.isArray(seg.base)) acumularPonto(box, Number(seg.base[0]), Number(seg.base[1]));
    }
  } else if (pr.t === "text") {
    const x = num(pr.p && pr.p[0], NaN), y = num(pr.p && pr.p[1], NaN);
    const h = Math.abs(num(pr.h, 0.5));
    const txt = String(pr.txt || "");
    if (Number.isFinite(x) && Number.isFinite(y)) {
      const w = Math.max(h, h * 0.55 * txt.length);
      const rot = (num(pr.rot, 0) * Math.PI) / 180;
      const c = Math.cos(rot), s = Math.sin(rot);
      const cantos = [[0, 0], [w, 0], [w, h], [0, h]];
      for (const [lx, ly] of cantos) acumularPonto(box, x + lx * c - ly * s, y + lx * s + ly * c);
    }
  } else if (pr.t === "viewport") {
    const x = num(pr.x, NaN), y = num(pr.y, NaN), w = num(pr.w, NaN), h = num(pr.h, NaN);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      acumularPonto(box, x, y);
      if (Number.isFinite(w) && Number.isFinite(h)) acumularPonto(box, x + w, y + h);
    }
  }
  return Number.isFinite(box[0]) ? box : null;
}
function unirCaixa(dest, box) {
  if (!box) return dest;
  if (!dest) return box.slice();
  if (box[0] < dest[0]) dest[0] = box[0];
  if (box[1] < dest[1]) dest[1] = box[1];
  if (box[2] > dest[2]) dest[2] = box[2];
  if (box[3] > dest[3]) dest[3] = box[3];
  return dest;
}
function polyDiagonal(pr) {
  if (!pr || pr.t !== "poly" || pr.closed) return false;
  const pts = pr.pts || [];
  if (pts.length !== 2 || !pts[0] || !pts[1]) return false;
  return Math.abs(Number(pts[1][0]) - Number(pts[0][0])) > EPS
    && Math.abs(Number(pts[1][1]) - Number(pts[0][1])) > EPS;
}

/* Pontos de ancoragem no sistema local do bloco. */
export function ancorasLocaisBloco(bloco) {
  if (!bloco || !Array.isArray(bloco.prims)) return [];

  const marcas = [];
  for (const pr of bloco.prims) {
    if (pr && pr.t === "point" && pr.p) {
      const x = Number(pr.p[0]), y = Number(pr.p[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) marcas.push([x, y]);
    }
  }
  if (marcas.length >= 2) {
    let cx = 0, cy = 0;
    for (const q of marcas) { cx += q[0]; cy += q[1]; }
    cx /= marcas.length; cy /= marcas.length;
    let raio = 0;
    for (const q of marcas) raio = Math.max(raio, Math.hypot(q[0] - cx, q[1] - cy));
    if (raio > EPS) {
      // Tolerancia proporcional: os POINTs do template vem arredondados a 4
      // casas (ex.: 1.4142,1.4142 = 1.99998 de raio para um anel de raio 2).
      const tol = Math.max(1e-6, raio * 1e-3);
      const externos = marcas.filter((q) => Math.hypot(q[0] - cx, q[1] - cy) >= raio - tol);
      if (externos.length >= 2) return externos;
    }
  }

  // Limites locais: ignora linhas diagonais (ex.: X de remocao) quando ha
  // entidades alinhadas aos eixos, como o LimitesLocaisDoBloco do CadSuite.
  let caixaEixos = null, caixaTudo = null;
  for (const pr of bloco.prims) {
    if (!pr || pr.t === "point") continue;
    const box = caixaPrim(pr);
    if (!box) continue;
    caixaTudo = unirCaixa(caixaTudo, box);
    if (!polyDiagonal(pr)) caixaEixos = unirCaixa(caixaEixos, box);
  }
  const box = caixaEixos || caixaTudo;
  if (!box) return [];
  const largura = box[2] - box[0], altura = box[3] - box[1];
  if (largura >= altura) {
    const y = (box[1] + box[3]) / 2;
    return [[box[0], y], [box[2], y]];
  }
  const x = (box[0] + box[2]) / 2;
  return [[x, box[1]], [x, box[3]]];
}

/* Ancora(s) do poste no sistema do desenho (posicao, rotacao, escala). */
export function ancorasMundoPoste(p, bloco) {
  if (!p) return [];
  const locais = ancorasLocaisBloco(bloco);
  const cx = num(p.x, 0), cy = num(p.y, 0);
  if (!locais.length) return [[cx, cy]];
  const escBloco = bloco && bloco.escalaPadrao ? normalizarEscalaBloco(bloco.escalaPadrao) : 1;
  const sx = num(p.escalaX, 1) * escBloco;
  const sy = num(p.escalaY, 1) * escBloco;
  const rot = (num(p.rotacao, 0) * Math.PI) / 180;
  const c = Math.cos(rot), s = Math.sin(rot);
  return locais.map(([lx, ly]) => {
    const ax = lx * sx, ay = ly * sy;
    return [cx + ax * c - ay * s, cy + ax * s + ay * c];
  });
}

export function ancoraMaisProxima(ancoras, ref) {
  if (!ancoras || !ancoras.length) return null;
  let melhor = ancoras[0], melhorD = Infinity;
  for (const a of ancoras) {
    const d = Math.hypot(a[0] - ref[0], a[1] - ref[1]);
    if (d < melhorD - 1e-9) { melhorD = d; melhor = a; }
  }
  return [r4(melhor[0]), r4(melhor[1])];
}

export function pontosAncoragemPoste(p, projeto) {
  if (!p) return [];
  return ancorasMundoPoste(p, blocoEfetivoPoste(p, projeto));
}

/* Pontas de um cabo novo: MT no centro; BT nas ancoras mais proximas das
   referencias (clique) ou do centro do outro poste. */
export function pontosCaboNovo(rede, pa, pb, projeto, refs = {}) {
  if (!pa || !pb) return null;
  if (String(rede || "MT").toUpperCase() !== "BT") return [[num(pa.x, 0), num(pa.y, 0)], [num(pb.x, 0), num(pb.y, 0)]];
  const aa = ancorasMundoPoste(pa, blocoEfetivoPoste(pa, projeto));
  const ab = ancorasMundoPoste(pb, blocoEfetivoPoste(pb, projeto));
  const refIni = copiarPonto(refs.inicioRef) || [num(pb.x, 0), num(pb.y, 0)];
  const refFim = copiarPonto(refs.fimRef) || [num(pa.x, 0), num(pa.y, 0)];
  return [
    ancoraMaisProxima(aa, refIni) || [num(pa.x, 0), num(pa.y, 0)],
    ancoraMaisProxima(ab, refFim) || [num(pb.x, 0), num(pb.y, 0)],
  ];
}

export function pontaManual(t, lado) {
  const ex = t && t.extras && typeof t.extras === "object" ? t.extras : null;
  if (!ex) return false;
  return lado === "inicio" ? !!ex.btInicioManual : !!ex.btFimManual;
}
export function marcarPontaManual(t, lado) {
  if (!t) return;
  if (!t.extras || typeof t.extras !== "object") t.extras = {};
  if (lado === "inicio" || lado === "ambas") t.extras.btInicioManual = true;
  if (lado === "fim" || lado === "ambas") t.extras.btFimManual = true;
}

function resolverPontaBT(t, lado, p, outro, projeto) {
  const pto = copiarPonto(lado === "inicio" ? t.inicio : t.fim);
  if (pto && pontaManual(t, lado)) return pto;
  const cx = num(p.x, 0), cy = num(p.y, 0);
  const centro = [cx, cy];
  const ancoras = ancorasMundoPoste(p, blocoEfetivoPoste(p, projeto));
  if (!ancoras.length) return pto || centro;
  const refOutro = [num(outro.x, 0), num(outro.y, 0)];
  if (!pto) return ancoraMaisProxima(ancoras, refOutro) || centro;
  const dCentro = Math.hypot(pto[0] - cx, pto[1] - cy);
  if (dCentro <= TOL_CENTRO) return ancoraMaisProxima(ancoras, refOutro) || centro;
  let raio = 0;
  for (const a of ancoras) raio = Math.max(raio, Math.hypot(a[0] - cx, a[1] - cy));
  if (dCentro <= raio + TOL_SIMBOLO) return ancoraMaisProxima(ancoras, pto) || pto;
  return pto;
}

/* Pontas efetivas de um trecho. Para MT (e trechos sem poste) mantem o
   comportamento anterior (ponta gravada ou centro). Para BT aplica as ancoras. */
export function pontosTrechoProjeto(t, projeto) {
  if (!t) return null;
  if (!projeto || !Array.isArray(projeto.postes)) {
    const a = copiarPonto(t.inicio), b = copiarPonto(t.fim);
    return a && b ? [a, b] : null;
  }
  // Busca simples (evita cache preso em projetos clonados/restaurados).
  const achar = (numPoste) => projeto.postes.find((p) => p && p.numero === numPoste) || null;
  const a = achar(t.origem), b = achar(t.destino);
  if (String(t.rede || "MT").toUpperCase() !== "BT" || !a || !b) {
    const ini = copiarPonto(t.inicio) || (a ? [num(a.x, 0), num(a.y, 0)] : null);
    const fim = copiarPonto(t.fim) || (b ? [num(b.x, 0), num(b.y, 0)] : null);
    return ini && fim ? [ini, fim] : null;
  }
  return [resolverPontaBT(t, "inicio", a, b, projeto), resolverPontaBT(t, "fim", b, a, projeto)];
}

/* Recalcula e grava as pontas BT do projeto (idempotente). Devolve quantas
   pontas mudaram. */
export function sincronizarAncoragensBT(projeto) {
  if (!projeto || !Array.isArray(projeto.trechos)) return 0;
  let mudou = 0;
  for (const t of projeto.trechos) {
    if (!t || String(t.rede || "").toUpperCase() !== "BT") continue;
    const pts = pontosTrechoProjeto(t, projeto);
    if (!pts) continue;
    const iniAtual = copiarPonto(t.inicio), fimAtual = copiarPonto(t.fim);
    if (!iniAtual || Math.abs(iniAtual[0] - pts[0][0]) > 1e-4 || Math.abs(iniAtual[1] - pts[0][1]) > 1e-4) {
      t.inicio = pts[0].slice(); mudou++;
    }
    if (!fimAtual || Math.abs(fimAtual[0] - pts[1][0]) > 1e-4 || Math.abs(fimAtual[1] - pts[1][1]) > 1e-4) {
      t.fim = pts[1].slice(); mudou++;
    }
  }
  return mudou;
}
