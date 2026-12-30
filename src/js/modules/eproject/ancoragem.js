/* Ancoragem dos cabos nos postes:
   - MT e BT ligam sempre no ponto do meio (centro/insercao) do bloco do poste;
     em Substituir cada ponta segue o bloco da funcao do cabo (instalando ou
     removendo), entao a ancora tambem acompanha o bloco livre;
   - pontas ajustadas manualmente (aparar/estender/offset) sao preservadas. */

import { resolverBlocoPoste } from "./blocos-usuario.js";

const r4 = (v) => Math.round(v * 1e4) / 1e4;
function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function copiarPonto(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))
    ? [Number(p[0]), Number(p[1])] : null;
}

export function blocoEfetivoPoste(p, projeto, operacao) {
  if (!p) return null;
  const op = operacao || p.operacao;
  const resolvido = resolverBlocoPoste(p, op);
  if (resolvido && resolvido.prims && resolvido.prims.length) return resolvido;
  if (projeto && projeto.blocosCadsuite) {
    let nome = "";
    try { nome = operacao ? (typeof p.blocoRemovidoCadsuite === "string" ? p.blocoRemovidoCadsuite : "") : (p.blocoCadsuite || ""); } catch (e) { nome = ""; }
    if (!nome && operacao) {
      const tipo = p.tipo === "Circular" ? "R" : p.tipo === "Fibra" ? "FV" : "DT";
      nome = `POSTE_${tipo}_${String(operacao).toUpperCase().startsWith("REMOV") ? "R" : "E"}`;
    }
    const b = projeto.blocosCadsuite[nome];
    if (b && b.prims && b.prims.length) return b;
  }
  return resolvido || null;
}

/* Em poste Substituir, um dos blocos (instalando ou removendo) ocupa o ponto
   de coordenada (p.x, p.y, ponto preto no centro); o outro fica livre.
   Normalmente o instalando e o poste da coordenada; "Trocar poste da
   coordenada" alterna essa funcao e troca as posicoes dos dois blocos. */
export function coordenadaPosteRemovida(p) {
  return !!(p && p.extras && typeof p.extras === "object" && p.extras.postoCoordenada === "removido");
}
function deslocamentoPadraoBlocoLivre(p) {
  const ang = (((Number(p && p.rotacao) || 0) + 90) * Math.PI) / 180;
  return [(Number(p && p.x) || 0) + 1.2 * Math.cos(ang), (Number(p && p.y) || 0) + 1.2 * Math.sin(ang)];
}
function pontoValido(pos) {
  return Array.isArray(pos) && pos.length >= 2
    && Number.isFinite(Number(pos[0])) && Number.isFinite(Number(pos[1]));
}
/* Posicao do bloco instalando (quando e o bloco livre fica em extras). */
export function posicaoPosteInstalado(p) {
  if (!p) return null;
  if (!coordenadaPosteRemovida(p)) return [num(p.x, 0), num(p.y, 0)];
  const pos = p.extras && p.extras.blocoInstaladoPos;
  if (pontoValido(pos)) return [Number(pos[0]), Number(pos[1])];
  return deslocamentoPadraoBlocoLivre(p);
}
/* Posicao do bloco removendo (quando e o bloco livre fica em blocoRemovidoPos;
   quando e o poste da coordenada fica sobre p.x, p.y). */
export function posicaoPosteRemovido(p) {
  if (!p) return null;
  if (coordenadaPosteRemovida(p)) return [num(p.x, 0), num(p.y, 0)];
  const pos = p.blocoRemovidoPos;
  if (pontoValido(pos)) return [Number(pos[0]), Number(pos[1])];
  return deslocamentoPadraoBlocoLivre(p);
}
/* Move somente o bloco que nao esta no ponto de coordenada. */
export function definirPosicaoBlocoLivre(p, papel, x, y) {
  if (!p || p.operacao !== "Substituir") return false;
  const nx = Number(x), ny = Number(y);
  if (!Number.isFinite(nx) || !Number.isFinite(ny)) return false;
  const px = Math.round(nx * 100) / 100, py = Math.round(ny * 100) / 100;
  const coordRem = coordenadaPosteRemovida(p);
  if (papel === "removido") {
    if (coordRem) return false;
    p.blocoRemovidoPos = [px, py];
    return true;
  }
  if (papel === "instalado") {
    if (!coordRem) return false;
    if (!p.extras || typeof p.extras !== "object") p.extras = {};
    p.extras.blocoInstaladoPos = [px, py];
    return true;
  }
  return false;
}
/* Troca qual bloco ocupa o ponto de coordenada. As posicoes atuais dos dois
   blocos sao trocadas: o que estava na coordenada vai para o lugar do livre e
   vice-versa. */
export function trocarPosteCoordenadaPoste(p) {
  if (!p || p.operacao !== "Substituir") return false;
  if (!p.extras || typeof p.extras !== "object") p.extras = {};
  if (!coordenadaPosteRemovida(p)) {
    const rem = posicaoPosteRemovido(p);
    if (!pontoValido(rem)) return false;
    p.extras.postoCoordenada = "removido";
    p.extras.blocoInstaladoPos = [Number(rem[0]), Number(rem[1])];
    p.blocoRemovidoPos = null;
  } else {
    const inst = posicaoPosteInstalado(p);
    if (!pontoValido(inst)) return false;
    p.extras.postoCoordenada = "instalado";
    delete p.extras.blocoInstaladoPos;
    p.blocoRemovidoPos = [Number(inst[0]), Number(inst[1])];
  }
  return true;
}

/* Ponto de ancoragem no sistema local do bloco: sempre o ponto do meio. */
export function ancorasLocaisBloco(bloco) {
  return bloco ? [[0, 0]] : [];
}

/* Ponto de ancoragem do poste no sistema do desenho: sempre o centro
   (insercao). posOverride permite usar o centro do bloco livre/removendo. */
export function ancorasMundoPoste(p, bloco, posOverride) {
  if (!p) return [];
  const cx = posOverride ? num(posOverride[0], 0) : num(p.x, 0);
  const cy = posOverride ? num(posOverride[1], 0) : num(p.y, 0);
  return [[cx, cy]];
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

/* Pontas de um cabo novo: MT e BT sempre no ponto do meio (centro) dos postes. */
export function pontosCaboNovo(rede, pa, pb, projeto, refs = {}) {
  if (!pa || !pb) return null;
  return [[num(pa.x, 0), num(pa.y, 0)], [num(pb.x, 0), num(pb.y, 0)]];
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

function resolverPontaBT(t, lado, p, posP) {
  const pto = copiarPonto(lado === "inicio" ? t.inicio : t.fim);
  if (pto && pontaManual(t, lado)) return pto;
  const cx = posP ? num(posP[0], 0) : num(p.x, 0);
  const cy = posP ? num(posP[1], 0) : num(p.y, 0);
  return [cx, cy];
}

/* Cabos com operacao Removendo ligados a postes em Substituir ficam presos ao
   bloco removendo (antigo), nao ao bloco instalando. */
export function trechoUsaPosteRemovido(t, p) {
  return !!t && !!p && p.operacao === "Substituir"
    && String(t.operacao || "").toUpperCase() === "REMOVENDO";
}

/* Indica se a ponta gravada do trecho deve acompanhar o deslocamento do ponto
   de coordenada do poste. Em Substituir, cada ponta segue o bloco da sua
   funcao (Removendo -> removendo; demais -> instalando); se o bloco da funcao
   for o livre, a ponta nao acompanha o poste da coordenada. */
export function pontaTrechoAcompanhaCoordenada(t, p) {
  if (!p || p.operacao !== "Substituir") return true;
  const usaRemovido = String(t && t.operacao || "").toUpperCase() === "REMOVENDO";
  const coordRem = coordenadaPosteRemovida(p);
  return usaRemovido ? coordRem : !coordRem;
}

/* Pontas efetivas de um trecho. MT e BT ligam no ponto do meio (centro) dos
   postes; a ponta gravada so e usada se for manual (ex.: aparar/estender/
   offset) ou se faltar o poste. Em postes Substituir, cabos Removendo usam o
   centro do bloco removendo e os demais o centro do bloco instalando. */
export function pontosTrechoProjeto(t, projeto) {
  if (!t) return null;
  if (!projeto || !Array.isArray(projeto.postes)) {
    const a = copiarPonto(t.inicio), b = copiarPonto(t.fim);
    return a && b ? [a, b] : null;
  }
  // Busca simples (evita cache preso em projetos clonados/restaurados).
  const achar = (numPoste) => projeto.postes.find((p) => p && p.numero === numPoste) || null;
  const a = achar(t.origem), b = achar(t.destino);
  const removendo = String(t.operacao || "").toUpperCase() === "REMOVENDO";
  const posPonta = (p) => {
    if (!p) return null;
    if (p.operacao === "Substituir") {
      return removendo ? posicaoPosteRemovido(p) : posicaoPosteInstalado(p);
    }
    return [num(p.x, 0), num(p.y, 0)];
  };
  const posA = posPonta(a), posB = posPonta(b);
  if (String(t.rede || "MT").toUpperCase() !== "BT") {
    const iniManual = pontaManual(t, "inicio") ? copiarPonto(t.inicio) : null;
    const fimManual = pontaManual(t, "fim") ? copiarPonto(t.fim) : null;
    const ini = iniManual || posA || copiarPonto(t.inicio);
    const fim = fimManual || posB || copiarPonto(t.fim);
    return ini && fim ? [ini, fim] : null;
  }
  if (!a || !b) {
    const ini = copiarPonto(t.inicio) || posA || null;
    const fim = copiarPonto(t.fim) || posB || null;
    return ini && fim ? [ini, fim] : null;
  }
  return [
    resolverPontaBT(t, "inicio", a, posA),
    resolverPontaBT(t, "fim", b, posB),
  ];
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
