/* Anotacao do poste no padrao CadSuite (AnotacaoAtomica/Postes), mesma
   geometria para canvas e DXF:
   - Instalar: bolha apenas com estruturas (+ realocadas abaixo do divisor);
     Px azul acima da bolha; barramento e ramais nao entram na bolha.
   - Substituir: Px/barramento acima da bolha de instalar; removidas com X
     unico fora da bolha; ramais verdes fora da bolha.
   - Manter: texto solto (sem bolha principal); mini-bolha no instalar (+
     realocacao) e X unico nas removidas; sublinhado + diagonal.
   - Remover: texto solto com X unico nas estruturas/realocadas; ramais fora.
   - Guia: reta unica da lateral/base da bolha (ou base do X) ate o centro. */

import { perfilAtivo } from "./perfil.js";
import { codigoAnotacaoPoste } from "./postes.js";

function cfgAnotPoste() {
  const p = perfilAtivo();
  return (p && p.anotacoes && p.anotacoes.poste) || {};
}
function cfgAnotCabo() {
  const p = perfilAtivo();
  return (p && p.anotacoes && p.anotacoes.cabo) || {};
}

export const ANOT = {
  alturaTexto: 1.3,
  fatorEntrelinha: 1.35,
  /* O MTEXT do CadSuite (nanoCAD) tem caixa de texto ~4/3 da altura nominal:
     altura 1.3 -> caixa real 1.7333, usada nas folgas da bolha. */
  fatorCaixaTexto: 4 / 3,
  raioFilete: 0.5,
  margemX: 0.5,
  margemY: 0.4,
  folgaRotulo: 0.25,
  afastamento: 4.0,
  fatorLargura: 0.62,
  corTexto: 7,
  corRotulo: 5,
  corRisco: 1,
};

/* Larguras dos caracteres da Arial/Helvetica em milesimos de "em".
   O CadSuite mede o MTEXT pela fonte real (calibracao 1.08) e o texto
   armazenado tem caixa/em = 4/3 da altura nominal. Esta tabela reproduz
   as larguras reais observadas no DWG (ex.: "120D" -> 4.043, "12600D, N3, N1" -> 12.48). */
const LARGURAS_ARIAL = {
  " ": 278, "!": 278, '"': 355, "#": 556, "$": 556, "%": 889, "&": 667, "'": 191,
  "(": 333, ")": 333, "*": 389, "+": 584, ",": 278, "-": 333, ".": 278, "/": 278,
  "0": 556, "1": 556, "2": 556, "3": 556, "4": 556, "5": 556, "6": 556, "7": 556,
  "8": 556, "9": 556, ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556,
  "@": 1015, "A": 667, "B": 667, "C": 722, "D": 722, "E": 667, "F": 611, "G": 778,
  "H": 722, "I": 278, "J": 500, "K": 667, "L": 556, "M": 833, "N": 722, "O": 778,
  "P": 667, "Q": 778, "R": 722, "S": 667, "T": 611, "U": 722, "V": 667, "W": 944,
  "X": 667, "Y": 667, "Z": 611, "[": 278, "\\": 278, "]": 278, "^": 469, "_": 556,
  "`": 333, "a": 556, "b": 556, "c": 500, "d": 556, "e": 556, "f": 278, "g": 556,
  "h": 556, "i": 222, "j": 222, "k": 500, "l": 222, "m": 833, "n": 556, "o": 556,
  "p": 556, "q": 556, "r": 333, "s": 500, "t": 278, "u": 556, "v": 500, "w": 722,
  "x": 500, "y": 500, "z": 500, "{": 334, "|": 260, "}": 334, "~": 584,
};
export function larguraCaractereArial(ch) {
  const w = LARGURAS_ARIAL[ch];
  if (w != null) return w;
  // Acentos: usa a largura da letra base; demais simbolos caem na media.
  const base = String(ch || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const wb = LARGURAS_ARIAL[base];
  if (wb != null) return wb;
  return /[a-z]/.test(base) ? 556 : 667;
}

function juntarLista(lista) {
  const vistos = [];
  for (const item of lista || []) {
    const t = String(item || "").trim();
    if (t && !vistos.includes(t)) vistos.push(t);
  }
  return vistos;
}

export function estruturasDaAnotacao(p) {
  if (p.operacao === "Manter") return juntarLista(p.estruturasManter);
  if (p.operacao === "Substituir") return juntarLista(p.estruturasInstalar);
  if (p.operacao === "Remover") return juntarLista(p.estruturasRemover);
  return juntarLista((p.estruturasManter || []).concat(p.estruturasInstalar || []));
}

/* Estruturas existentes realocadas para o poste (REALOCAR / ESTRUTURAS_REALOCA)
   e realocadas retiradas dele (REALOCAR_REMOVER / ESTRUTURAS_REALOCAR_REMOVER). */
export function estruturasRealocaDaAnotacao(p) {
  return juntarLista(p.estruturasRealoca);
}
export function estruturasRealocarRemoverDaAnotacao(p) {
  return juntarLista(p.estruturasRealocarRemover);
}

function dividir(lista, porLinha = 3) {
  const out = [];
  for (let i = 0; i < lista.length; i += porLinha) out.push(lista.slice(i, i + porLinha).join(", "));
  return out;
}

/* Opcoes de ramal do CadSuite: RT/RM (trifasico/monofasico) x AA/AM/AC (tipo). */
export const RAMAL_OPCOES = [
  { tipo: "RT", fase: "AA" },
  { tipo: "RT", fase: "AM" },
  { tipo: "RT", fase: "AC" },
  { tipo: "RM", fase: "AA" },
  { tipo: "RM", fase: "AM" },
  { tipo: "RM", fase: "AC" },
];

export function formatarLinhaRamal(tipo, quantidade, fase) {
  const t = String(tipo || "").trim().toUpperCase();
  const f = String(fase || "").trim().toUpperCase();
  let q = parseInt(String(quantidade == null ? "" : quantidade), 10);
  if (!Number.isFinite(q) || q < 1) q = 1;
  return `${t} - ${String(q).padStart(2, "0")} ${f}`.trim();
}

export function parseRamalLinha(linha) {
  const bruta = String(linha == null ? "" : linha).trim();
  if (!bruta) return null;
  const partes = bruta.split(/[\s\t-]+/).filter(Boolean);
  if (partes.length >= 3) {
    const qtd = parseInt(partes[1], 10);
    if (Number.isFinite(qtd) && qtd > 0) {
      const tipo = partes[0].toUpperCase();
      const fase = partes[partes.length - 1].toUpperCase();
      return {
        bruta,
        tipo,
        fase,
        quantidade: qtd,
        reconhecido: RAMAL_OPCOES.some((o) => o.tipo === tipo && o.fase === fase),
        texto: formatarLinhaRamal(tipo, qtd, fase),
      };
    }
  }
  return { bruta, tipo: "", fase: "", quantidade: 0, reconhecido: false, texto: bruta };
}

function linhasRamaisBrutas(ramais) {
  const out = [];
  for (const raw of String(ramais || "").split(/\r?\n/)) {
    const limpa = raw.trim();
    if (limpa) out.push(limpa);
  }
  return out;
}

export function listarRamaisPoste(ramais) {
  return linhasRamaisBrutas(ramais).map((linha) => parseRamalLinha(linha)).filter(Boolean);
}

/* Adiciona/atualiza o ramal pela combinacao tipo+fase (ex.: RT AA = "RT - 03 AA"). */
export function adicionarRamalPoste(ramais, tipo, quantidade, fase) {
  const linha = formatarLinhaRamal(tipo, quantidade, fase);
  const novo = parseRamalLinha(linha);
  if (!novo || !novo.tipo || !novo.fase) return linhasRamaisBrutas(ramais).join("\n");
  const saida = [];
  let atualizado = false;
  for (const bruta of linhasRamaisBrutas(ramais)) {
    const atual = parseRamalLinha(bruta);
    if (atual && atual.tipo && atual.tipo === novo.tipo && atual.fase === novo.fase) {
      if (!atualizado) {
        saida.push(linha);
        atualizado = true;
      }
      continue;
    }
    saida.push(bruta);
  }
  if (!atualizado) saida.push(linha);
  return saida.join("\n");
}

export function removerRamalPoste(ramais, indice) {
  const linhas = linhasRamaisBrutas(ramais);
  const idx = Number(indice);
  if (Number.isInteger(idx) && idx >= 0 && idx < linhas.length) linhas.splice(idx, 1);
  return linhas.join("\n");
}

/* Ramais no formato do CadSuite: "RT 03 AA" -> "RT - 03 AA". */
export function linhasRamaisPoste(p) {
  return listarRamaisPoste(p && p.ramais).map((item) => item.texto);
}

function linhasComCorPoste(p) {
  const cfg = cfgAnotPoste();
  const out = [];
  const codigo = cfg.mostrarCodigo === false ? "" : String(codigoAnotacaoPoste(p) || "").trim();
  const secao = cfg.mostrarEstruturas === false ? [] : estruturasDaAnotacao(p).filter((s) => String(s || "").trim().toUpperCase() !== codigo.toUpperCase());
  // No CadSuite a descricao/estruturas e um unico texto ("12600D, N3, N1")
  // quebrado em linhas de ate 3 itens (codigo incluido). Mantem o rotulo
  // separado apenas quando o codigo nao parece codigo de poste (ex.: "P12").
  const pareceCodigo = /^(?:\d+\s+)?\d+(?:FV|D|R)$/i.test(codigo);
  if (pareceCodigo) {
    const itens = [codigo].concat(secao).filter(Boolean);
    for (const l of dividir(itens, 3)) out.push({ texto: l, cor: 7, grupo: "codigo" });
  } else {
    if (codigo) out.push({ texto: codigo, cor: 7, grupo: "codigo" });
    for (const l of dividir(secao, 3)) out.push({ texto: l, cor: 7, grupo: "estrutura" });
  }
  const bar = cfg.mostrarBarramento === false ? "" : String(p.baterramento || "").trim();
  if (bar) out.push({ texto: bar, cor: 7, grupo: "barramento" });
  if (cfg.mostrarRamais !== false) for (const r of linhasRamaisPoste(p)) out.push({ texto: r, cor: 3, grupo: "ramal" });
  return out;
}

export function linhasRealocaPoste(p) {
  return dividir(estruturasRealocaDaAnotacao(p), 3);
}

export function linhasRealocarRemoverPoste(p) {
  return dividir(estruturasRealocarRemoverDaAnotacao(p), 3);
}

export function linhasAnotacaoPoste(p) {
  const out = linhasComCorPoste(p).map((l) => l.texto);
  for (const t of linhasRealocaPoste(p)) out.push(t);
  return out;
}

export function linhasRemoverPoste(p) {
  if (p.operacao !== "Substituir") return [];
  return dividir(estruturasDaAnotacao({ ...p, operacao: "Remover" }), 3);
}

export function textoAnotacaoPosteDxf(p) {
  return linhasAnotacaoPoste(p).join("\\P");
}

export function larguraTexto(txt, h = ANOT.alturaTexto) {
  const s = String(txt || "");
  if (!s) return Math.max(h * 0.35, 0.1);
  let soma = 0;
  for (let i = 0; i < s.length; i++) soma += larguraCaractereArial(s[i]);
  const em = h * ANOT.fatorCaixaTexto;
  // 1.02 calibra a tabela Arial contra o ActualWidth medio do nanoCAD/CadSuite.
  return Math.max(h * 0.35, (soma / 1000) * em * 1.02);
}
export function escalaAnotacaoValida(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(0.25, Math.min(4, n));
}

/* Linhas do campo principal "Estruturas" (codigo + estruturas, 3 por linha),
   igual ao texto unico que o CadSuite guarda em PosteInput.Estruturas. */
function linhasEstruturaBase(p) {
  const cfg = cfgAnotPoste();
  const codigo = cfg.mostrarCodigo === false ? "" : String(codigoAnotacaoPoste(p) || "").trim();
  const secao = cfg.mostrarEstruturas === false ? [] : estruturasDaAnotacao(p).filter((s) => String(s || "").trim().toUpperCase() !== codigo.toUpperCase());
  const out = [];
  const pareceCodigo = /^(?:\d+\s+)?\d+(?:FV|D|R)$/i.test(codigo);
  if (pareceCodigo) {
    const itens = [codigo].concat(secao).filter(Boolean);
    for (const l of dividir(itens, 3)) if (String(l || "").trim()) out.push(l);
  } else {
    if (codigo) out.push(codigo);
    for (const l of dividir(secao, 3)) if (String(l || "").trim()) out.push(l);
  }
  return out;
}

function linhasDeLista(lista, porLinha = 3) {
  const arr = (lista || []).map((x) => String(x == null ? "" : x).trim()).filter(Boolean);
  return dividir(arr, porLinha).map((x) => String(x || "").trim()).filter(Boolean);
}

function caixaBolhaAnot(esqTexto, baseTexto, dirTexto, topoTexto, margemH, margemV) {
  let esq = Math.min(esqTexto, dirTexto), dir = Math.max(esqTexto, dirTexto);
  let base = Math.min(baseTexto, topoTexto), topo = Math.max(baseTexto, topoTexto);
  esq -= margemH; dir += margemH; base -= margemV; topo += margemV;
  const raio = Math.max(0, Math.min(ANOT.raioFilete, Math.min(dir - esq, topo - base) / 2 - 0.001));
  return { esquerda: esq, direita: dir, base, topo, raio, largura: dir - esq, altura: topo - base };
}

/* Interseccao de um segmento com uma caixa AABB (inclui a borda). */
export function segmentoAcertaCaixa(x1, y1, x2, y2, box) {
  if (!box) return false;
  const dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  const testar = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return testar(-dx, x1 - box.x1)
    && testar(dx, box.x2 - x1)
    && testar(-dy, y1 - box.y1)
    && testar(dy, box.y2 - y1)
    && t0 <= t1;
}
function caixaTextoAnotacao(ln, folga = 0) {
  const meia = ((Number(ln.h) || ANOT.alturaTexto) * ANOT.fatorCaixaTexto) / 2 + folga;
  return {
    x1: ln.x - folga, y1: ln.y - meia,
    x2: ln.x + (Number(ln.largura) || 0) + folga, y2: ln.y + meia,
  };
}
function segmentoAcertaCaixas(seg, caixas, trim = 0) {
  if (!seg) return false;
  const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return false;
  const t = Math.min(Math.max(0, trim), len * 0.45);
  const ux = dx / len, uy = dy / len;
  const x1 = seg.x1 + ux * t, y1 = seg.y1 + uy * t;
  const x2 = seg.x2 - ux * t, y2 = seg.y2 - uy * t;
  for (const box of caixas) if (segmentoAcertaCaixa(x1, y1, x2, y2, box)) return true;
  return false;
}
function caminhoAnotacaoLivre(pontos, caixas, trim = 0) {
  for (let i = 0; i + 1 < pontos.length; i++) {
    const a = pontos[i], b = pontos[i + 1];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
    if (segmentoAcertaCaixas({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] }, caixas, trim)) return false;
  }
  return true;
}

/* Porte fiel do AnotacaoAtomica do CadSuite (Postes): bolha so com as
   estruturas instaladas (+ realocadas com divisor), ramais/barramento fora
   da bolha, mini-bolha no poste existente, X unico no removido e linha guia
   saindo da lateral/base da bolha ate o centro do poste. */
export function anotacaoPoste(p, ctx = {}) {
  const posteX = Number(ctx.x ?? p.x) || 0;
  const posteY = Number(ctx.y ?? p.y) || 0;
  const cfgP = cfgAnotPoste();
  const esc = escalaAnotacaoValida(ctx.escala != null ? ctx.escala : p.escalaAnotacao) * (Number(cfgP.escalaTexto) > 0 ? Number(cfgP.escalaTexto) : 1);
  const h = (Number(cfgP.alturaTexto) > 0 ? Number(cfgP.alturaTexto) : ANOT.alturaTexto) * esc;
  const hCaixa = h * ANOT.fatorCaixaTexto;
  const passo = h * ANOT.fatorEntrelinha;
  const margemX = ANOT.margemX * esc;
  const margemY = ANOT.margemY * esc;
  const gapSecoes = 0.6 * esc;
  const gapRemovendo = 0.8 * esc;
  const margemInstalar = 0.30 * esc;
  const margemInstalarY = 0.15 * esc;
  const afastamento = ANOT.afastamento;
  const medir = (txt) => larguraTexto(txt, h);
  const idPoste = String(p.id != null ? p.id : ("P" + (p.numero != null ? p.numero : ""))).trim() || "P?";
  const barramento = cfgP.mostrarBarramento === false ? "" : String(p.baterramento || "").trim();
  const ramais = cfgP.mostrarRamais === false ? [] : linhasRamaisPoste(p);
  const op = p.operacao === "Manter" ? "Manter" : p.operacao === "Remover" ? "Remover" : p.operacao === "Substituir" ? "Substituir" : "Instalar";
  const camadaBase = op === "Instalar" ? "POSTE_INSTALANDO" : op === "Manter" ? "POSTE_EXISTENTE" : op === "Remover" ? "POSTE_REMOVENDO" : "POSTE_INSTALANDO";
  const semiLargura = Number(ctx.semiLargura) || 2.0;
  // A rotacao do bloco do poste gira somente o simbolo/estruturas: a
  // anotacao permanece na mesma posicao (afastamento pela meia-largura).
  const projPoste = semiLargura;
  const manual = Array.isArray(ctx.pos) && Number.isFinite(Number(ctx.pos[0])) && Number.isFinite(Number(ctx.pos[1]));

  const linhasL = [];
  const riscosL = [];
  const extrasL = [];
  let bolhaL = null;
  let divisorL = null;
  let rotuloL = null;
  let cx = 0, cy = 0;
  let guiaDef = null;
  let prepararGuia = null;

  const addLinha = (texto, xL, yL, opts = {}) => {
    const t = String(texto == null ? "" : texto).trim();
    if (!t) return null;
    const item = {
      texto: t, cor: opts.cor != null ? opts.cor : 7,
      riscado: !!opts.riscado, realoca: !!opts.realoca,
      x: xL, y: yL, h, largura: medir(t),
      camada: opts.camada || camadaBase,
    };
    if (opts.grupo != null) item.grupo = opts.grupo;
    linhasL.push(item);
    return item;
  };

  if (op === "Instalar") {
    const estruturas = linhasEstruturaBase(p);
    const instalar = estruturas.length ? estruturas : [String(codigoAnotacaoPoste(p) || "").trim() || idPoste];
    const realocar = linhasRealocaPoste(p);
    const nI = instalar.length, nR = realocar.length;
    const bloco = (nI - 1) * passo + h + (nR ? gapSecoes + (nR - 1) * passo + h : 0);
    const topoBloco = bloco / 2;
    const baseInstala = topoBloco - ((nI - 1) * passo + h);
    const divisorY = nR ? baseInstala - gapSecoes / 2 : null;
    const centersI = [], centersR = [];
    for (let i = 0; i < nI; i++) centersI.push(topoBloco - h / 2 - i * passo);
    for (let j = 0; j < nR; j++) centersR.push(baseInstala - gapSecoes - h / 2 - j * passo);
    const todos = centersI.concat(centersR);
    const maxW = Math.max(h, ...instalar.map(medir), ...realocar.map(medir));
    const left = -maxW / 2;
    const topTexto = Math.max(...todos) + hCaixa / 2;
    const baseTexto = Math.min(...todos) - hCaixa / 2;
    bolhaL = caixaBolhaAnot(left, baseTexto, left + maxW, topTexto, margemX, margemY);
    bolhaL.camada = camadaBase;
    if (nR) divisorL = { x1: bolhaL.esquerda, y1: divisorY, x2: bolhaL.direita, y2: divisorY, camada: camadaBase };
    centersI.forEach((yL, i) => addLinha(instalar[i], left, yL, { cor: 7, camada: camadaBase, grupo: 0 }));
    centersR.forEach((yL, j) => addLinha(realocar[j], left, yL, { cor: 7, realoca: true, camada: "POSTE_REALOCANDO", grupo: 1 }));
    rotuloL = {
      texto: idPoste, cor: ANOT.corRotulo, x: bolhaL.esquerda,
      y: bolhaL.topo + ANOT.folgaRotulo * esc, h, largura: medir(idPoste),
      alinhamento: "bl", camada: camadaBase,
    };
    if (manual) { cx = Number(ctx.pos[0]); cy = Number(ctx.pos[1]); }
    else {
      cx = posteX + projPoste + afastamento + bolhaL.largura / 2;
      cy = posteY;
    }
    guiaDef = { esqL: bolhaL.esquerda, dirL: bolhaL.direita, baseYL: bolhaL.base, raio: bolhaL.raio, camada: camadaBase };
  } else if (op === "Substituir") {
    const campos = [];
    campos.push({ linhas: [idPoste], cor: 5, tipo: 0, grupo: 0, camada: "POSTE_EXISTENTE" });
    if (barramento) campos.push({ linhas: [barramento], cor: 7, tipo: 0, grupo: 0, camada: "POSTE_EXISTENTE" });
    let instalar = linhasEstruturaBase(p);
    if (!instalar.length) instalar = [String(codigoAnotacaoPoste(p) || "").trim() || idPoste];
    campos.push({ linhas: instalar, cor: 7, tipo: 1, grupo: 1, camada: camadaBase });
    const realocar = linhasRealocaPoste(p);
    if (realocar.length) campos.push({ linhas: realocar, cor: 7, tipo: 4, grupo: 2, camada: "POSTE_REALOCANDO" });
    const remover = linhasRemoverPoste(p);
    if (remover.length) campos.push({ linhas: remover, cor: 7, tipo: 2, grupo: 3, riscado: true, camada: "POSTE_REMOVENDO" });
    const realRem = linhasRealocarRemoverPoste(p);
    if (realRem.length) campos.push({ linhas: realRem, cor: 7, tipo: 5, grupo: 4, riscado: true, camada: "POSTE_REALOCANDO" });
    if (ramais.length) campos.push({ linhas: ramais, cor: 3, tipo: 3, grupo: 5, camada: camadaBase });

    let y = 0;
    for (let i = 0; i < campos.length; i++) {
      const f = campos[i];
      if (i > 0 && f.grupo !== campos[i - 1].grupo && (f.grupo === 1 || f.grupo === 3 || f.grupo === 5)) y -= gapSecoes;
      f._ys = [];
      for (let j = 0; j < f.linhas.length; j++) { f._ys.push(y); y -= passo; }
    }
    const todasLinhas = [];
    for (const f of campos) for (let j = 0; j < f.linhas.length; j++) todasLinhas.push({ f, txt: f.linhas[j], y: f._ys[j] });
    const maxW = Math.max(h, ...todasLinhas.map((e) => medir(e.txt)));
    const left = -maxW / 2;
    const bubble = todasLinhas.filter((e) => e.f.grupo === 1 || e.f.grupo === 2);
    const topoBub = bubble[0].y + hCaixa / 2;
    const baseBub = bubble[bubble.length - 1].y - hCaixa / 2;
    const centroBub = (topoBub + baseBub) / 2;
    for (const e of todasLinhas) e.y -= centroBub;
    const meiaAltBolha = (topoBub - baseBub) / 2;
    const largBolha = Math.max(h, ...bubble.map((e) => medir(e.txt)));
    bolhaL = caixaBolhaAnot(left, -meiaAltBolha, left + largBolha, meiaAltBolha, margemX, margemY);
    bolhaL.camada = camadaBase;
    const instE = todasLinhas.filter((e) => e.f.grupo === 1);
    const realE = todasLinhas.filter((e) => e.f.grupo === 2);
    let yDiv = null;
    if (instE.length && realE.length) {
      const ultInst = instE[instE.length - 1], primReal = realE[0];
      yDiv = ((ultInst.y - hCaixa / 2) + (primReal.y + hCaixa / 2)) / 2;
      divisorL = { x1: bolhaL.esquerda, y1: yDiv, x2: bolhaL.direita, y2: yDiv, camada: camadaBase };
    }
    for (const e of todasLinhas) {
      addLinha(e.txt, left, e.y, {
        cor: e.f.cor, riscado: !!e.f.riscado, camada: e.f.camada,
        realoca: e.f.grupo === 2, grupo: e.f.grupo,
      });
    }
    const riscados = todasLinhas.filter((e) => e.f.riscado);
    if (riscados.length) {
      const yTopo = riscados[0].y + hCaixa / 2;
      const yBase = riscados[riscados.length - 1].y - hCaixa / 2;
      riscosL.push({ x1: left, y1: yBase, x2: left + maxW, y2: yTopo, camada: "POSTE_REMOVENDO" });
      riscosL.push({ x1: left, y1: yTopo, x2: left + maxW, y2: yBase, camada: "POSTE_REMOVENDO" });
    }
    if (manual) { cx = Number(ctx.pos[0]); cy = Number(ctx.pos[1]); }
    else {
      const dist = projPoste + afastamento - bolhaL.esquerda;
      cx = posteX + dist;
      cy = posteY;
    }
    // A guia sai da lateral da bolha; se houver textos mais largos que a
    // bolha (ex.: ramais/removidas), estende a horizontal ate a borda do
    // maior elemento para a diagonal nao atravessar nenhum texto.
    const dirConteudo = left + maxW + 0.05 * esc;
    const estenderDir = bolhaL.direita < dirConteudo - 1e-9;
    const yConexaoDir = yDiv !== null ? yDiv : bolhaL.base + bolhaL.raio;
    guiaDef = {
      esqL: bolhaL.esquerda,
      dirL: estenderDir ? dirConteudo : bolhaL.direita,
      baseYL: yDiv !== null ? yDiv : bolhaL.base,
      raio: yDiv !== null ? 0 : bolhaL.raio, camada: camadaBase,
      conexaoDir: estenderDir
        ? { x1L: bolhaL.direita, yL: yConexaoDir }
        : null,
    };
  } else if (op === "Manter") {
    const campos = [];
    campos.push({ linhas: [idPoste], cor: 5, tipo: 0, grupo: 0, camada: "POSTE_EXISTENTE" });
    if (barramento) campos.push({ linhas: [barramento], cor: 7, tipo: 0, grupo: 1, camada: "POSTE_EXISTENTE" });
    const baseEst = linhasEstruturaBase(p);
    if (baseEst.length) campos.push({ linhas: baseEst, cor: 7, tipo: 0, grupo: 2, camada: "POSTE_EXISTENTE" });
    const instAdd = linhasDeLista(p.estruturasInstalar, 3);
    if (instAdd.length) campos.push({ linhas: instAdd, cor: 7, tipo: 1, grupo: 3, camada: "POSTE_EXISTENTE" });
    const realAdd = linhasRealocaPoste(p);
    if (realAdd.length) campos.push({ linhas: realAdd, cor: 7, tipo: 4, grupo: 3, camada: "POSTE_REALOCANDO" });
    const remAdd = linhasDeLista(p.estruturasRemover, 3);
    if (remAdd.length) campos.push({ linhas: remAdd, cor: 7, tipo: 2, grupo: 4, riscado: true, camada: "POSTE_REMOVENDO" });
    const realRemAdd = linhasRealocarRemoverPoste(p);
    if (realRemAdd.length) campos.push({ linhas: realRemAdd, cor: 7, tipo: 5, grupo: 4, riscado: true, camada: "POSTE_REALOCANDO" });
    if (ramais.length) campos.push({ linhas: ramais, cor: 3, tipo: 3, grupo: 5, camada: "POSTE_EXISTENTE" });

    let y = 0;
    for (let i = 0; i < campos.length; i++) {
      const f = campos[i], prev = i > 0 ? campos[i - 1] : null;
      if (prev && f.tipo === 4 && prev.tipo === 1) y -= gapSecoes;
      if (prev && f.tipo === 2 && (prev.tipo === 1 || prev.tipo === 4)) y -= gapRemovendo;
      f._ys = [];
      for (let j = 0; j < f.linhas.length; j++) { f._ys.push(y); y -= passo; }
    }
    let yMin = Infinity, yMax = -Infinity;
    for (const f of campos) for (const yy of f._ys) { if (yy < yMin) yMin = yy; if (yy > yMax) yMax = yy; }
    const centroY = (yMin + yMax) / 2;
    for (const f of campos) for (let j = 0; j < f._ys.length; j++) f._ys[j] -= centroY;
    const todosTextos = [];
    for (const f of campos) for (const txt of f.linhas) todosTextos.push(txt);
    const maxW = Math.max(h, ...todosTextos.map(medir));
    const left = -maxW / 2;
    for (const f of campos) {
      f.linhas.forEach((txt, j) => addLinha(txt, left, f._ys[j], {
        cor: f.cor, riscado: !!f.riscado, camada: f.camada, grupo: f.grupo,
        realoca: f.tipo === 4 || f.tipo === 5,
      }));
    }
    // mini-bolha do "instalar" (e realoca logo abaixo, separados por divisor)
    for (let i = 0; i < campos.length; i++) {
      const f = campos[i];
      if (f.tipo !== 1) continue;
      const next = campos[i + 1];
      const temReal = !!(next && next.tipo === 4);
      const linhasMini = f.linhas.concat(temReal ? next.linhas : []);
      const ysMini = f._ys.concat(temReal ? next._ys : []);
      const largBolha = Math.max(h, ...linhasMini.map(medir));
      const topoTexto = ysMini[0] + hCaixa / 2;
      const baseTexto = ysMini[ysMini.length - 1] - hCaixa / 2;
      const mini = caixaBolhaAnot(left, baseTexto, left + largBolha, topoTexto, margemInstalar, margemInstalarY);
      mini.camada = "POSTE_EXISTENTE";
      if (temReal) {
        const yDiv = (f._ys[f._ys.length - 1] - hCaixa / 2 + next._ys[0] + hCaixa / 2) / 2;
        mini.divisor = { x1: mini.esquerda, y1: yDiv, x2: mini.direita, y2: yDiv, camada: "POSTE_EXISTENTE" };
      }
      extrasL.push(mini);
    }
    // X unico sobre remover + realoca removido
    const boundsRisco = { tem: false, esq: left, dir: left };
    const linhasRisc = [];
    for (const f of campos) if (f.riscado) f.linhas.forEach((txt, j) => linhasRisc.push({ txt, y: f._ys[j] }));
    if (linhasRisc.length) {
      const maxRiscW = Math.max(...linhasRisc.map((e) => medir(e.txt)));
      boundsRisco.tem = true;
      boundsRisco.esq = left; boundsRisco.dir = left + maxRiscW;
      const yTopo = linhasRisc[0].y + hCaixa / 2;
      const yBase = linhasRisc[linhasRisc.length - 1].y - hCaixa / 2;
      riscosL.push({ x1: boundsRisco.esq, y1: yBase, x2: boundsRisco.dir, y2: yTopo, camada: "POSTE_REMOVENDO" });
      riscosL.push({ x1: boundsRisco.esq, y1: yTopo, x2: boundsRisco.dir, y2: yBase, camada: "POSTE_REMOVENDO" });
    }
    if (manual) { cx = Number(ctx.pos[0]); cy = Number(ctx.pos[1]); }
    else {
      cx = posteX - (projPoste + afastamento + maxW / 2);
      cy = posteY;
    }
    prepararGuia = () => {
      const campoEst = campos.find((f) => f.grupo === 2 && f.linhas.length);
      if (!campoEst) return null;
      let esqGuia = cx + left;
      let dirGuia = cx + left + medir(campoEst.linhas[0]);
      let yGuia = cy + campoEst._ys[0] - hCaixa / 2;
      if (extrasL.length) {
        const topoMax = Math.max(...extrasL.map((b) => cy + b.topo));
        if (yGuia < topoMax + 0.05 * esc) yGuia = topoMax + 0.05 * esc;
      }
      // O sublinhado/guia precisa cobrir a largura de TODAS as linhas da
      // anotacao (inclusive ramais e removidas): com codigo curto e ramais
      // largos a diagonal sairia por dentro dos ramais e passaria sobre eles.
      for (const f of campos) {
        const wF = Math.max(0, ...f.linhas.map(medir));
        dirGuia = Math.max(dirGuia, cx + left + wF);
      }
      let temBolha = extrasL.length > 0;
      let bolhaEsqW = Infinity, bolhaDirW = -Infinity;
      if (temBolha) {
        bolhaEsqW = Math.min(...extrasL.map((b) => cx + b.esquerda));
        bolhaDirW = Math.max(...extrasL.map((b) => cx + b.direita));
      }
      const ladoEsq = Math.abs(posteX - esqGuia) <= Math.abs(posteX - dirGuia);
      if (ladoEsq) {
        if (temBolha) esqGuia = Math.min(esqGuia, bolhaEsqW - 0.10 * esc);
        if (boundsRisco.tem) esqGuia = Math.min(esqGuia, cx + boundsRisco.esq - 0.10 * esc);
      } else {
        if (temBolha) dirGuia = Math.max(dirGuia, bolhaDirW + 0.10 * esc);
        if (boundsRisco.tem) dirGuia = Math.max(dirGuia, cx + boundsRisco.dir + 0.10 * esc);
      }
      const sub = { x1: esqGuia, y1: yGuia, x2: dirGuia, y2: yGuia, camada: "POSTE_EXISTENTE" };
      const xPonta = ladoEsq ? esqGuia : dirGuia;
      const guia = Math.hypot(xPonta - posteX, yGuia - posteY) > 1e-6
        ? { x1: xPonta, y1: yGuia, x2: posteX, y2: posteY, camada: "POSTE_EXISTENTE" } : null;
      return { sublinhado: sub, guia };
    };
  } else {
    // Remover: texto solto (sem bolha) com X unico sobre estruturas/realocadas
    const campos = [];
    campos.push({ linhas: [idPoste], cor: 5, tipo: 0, grupo: 0, camada: "POSTE_REMOVENDO" });
    if (barramento) campos.push({ linhas: [barramento], cor: 7, tipo: 0, grupo: 1, camada: "POSTE_REMOVENDO" });
    const est = linhasEstruturaBase(p);
    if (est.length) campos.push({ linhas: est, cor: 7, tipo: 0, grupo: 2, riscado: true, camada: "POSTE_REMOVENDO" });
    const real = linhasRealocaPoste(p);
    if (real.length) campos.push({ linhas: real, cor: 7, tipo: 0, grupo: 3, riscado: true, camada: "POSTE_REALOCANDO" });
    const realRem = linhasRealocarRemoverPoste(p);
    if (realRem.length) campos.push({ linhas: realRem, cor: 7, tipo: 0, grupo: 4, riscado: true, camada: "POSTE_REALOCANDO" });
    if (ramais.length) campos.push({ linhas: ramais, cor: 3, tipo: 3, grupo: 5, camada: "POSTE_REMOVENDO" });

    const todas = [];
    for (const f of campos) for (const txt of f.linhas) todas.push({ f, txt });
    const total = todas.length;
    const yTop = (total - 1) * passo / 2;
    todas.forEach((e, i) => { e.y = yTop - i * passo; });
    const maxW = Math.max(h, ...todas.map((e) => medir(e.txt)));
    const left = -maxW / 2;
    for (const e of todas) addLinha(e.txt, left, e.y, { cor: e.f.cor, riscado: !!e.f.riscado, camada: e.f.camada, grupo: e.f.grupo });

    const riscadas = todas.filter((e) => e.f.riscado);
    if (riscadas.length) {
      const yTopo = riscadas[0].y + hCaixa / 2;
      const yBase = riscadas[riscadas.length - 1].y - hCaixa / 2;
      riscosL.push({ x1: left, y1: yBase, x2: left + maxW, y2: yTopo, camada: "POSTE_REMOVENDO" });
      riscosL.push({ x1: left, y1: yTopo, x2: left + maxW, y2: yBase, camada: "POSTE_REMOVENDO" });
    }
    if (manual) { cx = Number(ctx.pos[0]); cy = Number(ctx.pos[1]); }
    else {
      cx = posteX - (projPoste + afastamento + maxW / 2);
      cy = posteY;
    }
    if (riscadas.length) {
      guiaDef = {
        esqL: left, dirL: left + maxW,
        baseYL: riscadas[riscadas.length - 1].y - hCaixa / 2, raio: 0, camada: "POSTE_REMOVENDO",
      };
    } else {
      const naoRamais = campos.filter((f) => f.tipo !== 3 && f.linhas.length);
      if (naoRamais.length) {
        const ultCampo = naoRamais[naoRamais.length - 1];
        const linhasDoCampo = todas.filter((e) => e.f === ultCampo);
        guiaDef = {
          // Largura total: inclui ramais para a diagonal nao cruzar o texto.
          esqL: left, dirL: left + maxW,
          baseYL: linhasDoCampo[linhasDoCampo.length - 1].y - hCaixa / 2, raio: 0, camada: "POSTE_REMOVENDO",
        };
      }
    }
  }

  function moverBolha(b, temDivisor) {
    if (!b) return null;
    const out = Object.assign({}, b);
    out.esquerda = b.esquerda + cx; out.direita = b.direita + cx;
    out.base = b.base + cy; out.topo = b.topo + cy;
    out.largura = out.direita - out.esquerda; out.altura = out.topo - out.base;
    if (b.divisor) out.divisor = moverSeg(b.divisor);
    else if (temDivisor) out.divisor = null;
    return out;
  }
  function moverSeg(s) {
    if (!s) return null;
    return { x1: s.x1 + cx, y1: s.y1 + cy, x2: s.x2 + cx, y2: s.y2 + cy, camada: s.camada };
  }

  let linhas = linhasL.map((l) => Object.assign({}, l, { x: l.x + cx, y: l.y + cy }));
  if (cfgP.mostrarRealoca === false) linhas = linhas.filter((l) => !l.realoca);
  let bolha = moverBolha(bolhaL);
  let bolhasExtras = extrasL.map((b) => moverBolha(b));
  let divisor = moverSeg(divisorL);
  let rotulo = rotuloL ? Object.assign({}, rotuloL, { x: rotuloL.x + cx, y: rotuloL.y + cy }) : null;
  let riscos = riscosL.map((r) => ({ x1: r.x1 + cx, y1: r.y1 + cy, x2: r.x2 + cx, y2: r.y2 + cy, cor: 1, camada: r.camada }));
  if (cfgP.mostrarBolha === false) { bolha = null; bolhasExtras = []; divisor = null; }
  if (cfgP.mostrarRotulo === false) rotulo = null;
  if (cfgP.mostrarRiscos === false) riscos = [];
  if (cfgP.mostrarRealoca === false) divisor = null;
  let guia = null, sublinhado = null;
  const conexoes = [];
  if (guiaDef) {
    const esquerda = cx + guiaDef.esqL, direita = cx + guiaDef.dirL;
    const baseY = cy + guiaDef.baseYL;
    if (direita - esquerda >= 1e-6) {
      const esquerdo = Math.abs(posteX - esquerda) <= Math.abs(posteX - direita);
      let xp = esquerdo ? esquerda : direita;
      let yp = baseY;
      if (!esquerdo && guiaDef.conexaoDir) {
        yp = cy + guiaDef.conexaoDir.yL;
        const xFrom = cx + guiaDef.conexaoDir.x1L;
        if (Math.abs(xp - xFrom) > 1e-6) {
          conexoes.push({ x1: xFrom, y1: yp, x2: xp, y2: yp, camada: guiaDef.camada });
        }
      } else if (guiaDef.raio > 1e-9) {
        const recuo = guiaDef.raio * (1 - Math.SQRT1_2);
        xp += esquerdo ? recuo : -recuo;
        yp += recuo;
      }
      if (Math.hypot(xp - posteX, yp - posteY) > 1e-6) guia = { x1: xp, y1: yp, x2: posteX, y2: posteY, camada: guiaDef.camada };
    }
  }
  if (prepararGuia) {
    const gd = prepararGuia();
    if (gd) { sublinhado = gd.sublinhado || null; guia = gd.guia || null; }
  }
  if (cfgP.mostrarGuia === false) guia = null;

  // Garantia final: a linha guia nunca pode atravessar os textos da propria
  // anotacao (ramais, removidas, etc.). Se ainda cruzar algum, procura um
  // caminho livre pela borda externa dos textos e liga o ponto seguro ao poste.
  if (guia) {
    const caixasTexto = linhas.map((ln) => caixaTextoAnotacao(ln, 0.005 * esc));
    if (rotulo) {
      const rw = larguraTexto(rotulo.texto, rotulo.h || h);
      const rh = rotulo.h || h;
      caixasTexto.push({
        x1: rotulo.x - 0.005 * esc, y1: rotulo.y - 0.005 * esc,
        x2: rotulo.x + rw + 0.005 * esc, y2: rotulo.y + rh + 0.005 * esc,
      });
    }
    if (caixasTexto.length && segmentoAcertaCaixas(guia, caixasTexto, 0.02 * esc)) {
      let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
      for (const b of caixasTexto) {
        if (b.x1 < xMin) xMin = b.x1; if (b.y1 < yMin) yMin = b.y1;
        if (b.x2 > xMax) xMax = b.x2; if (b.y2 > yMax) yMax = b.y2;
      }
      const folga = 0.08 * esc;
      const L = xMin - folga, R = xMax + folga, B = yMin - folga, T = yMax + folga;
      const alvo = [guia.x2, guia.y2];
      const fora = alvo[0] < L || alvo[0] > R || alvo[1] < B || alvo[1] > T;
      if (fora) {
        const ccx = (L + R) / 2, ccy = (B + T) / 2;
        const dx = alvo[0] - ccx, dy = alvo[1] - ccy;
        let tHit = Infinity;
        if (dx > 1e-9) tHit = Math.min(tHit, (R - ccx) / dx);
        else if (dx < -1e-9) tHit = Math.min(tHit, (L - ccx) / dx);
        if (dy > 1e-9) tHit = Math.min(tHit, (T - ccy) / dy);
        else if (dy < -1e-9) tHit = Math.min(tHit, (B - ccy) / dy);
        if (Number.isFinite(tHit) && tHit > 0) {
          const P = [ccx + dx * tHit, ccy + dy * tHit];
          const A = [guia.x1, guia.y1];
          const limpar = (pts) => {
            const out = [];
            for (const p of pts) {
              const last = out[out.length - 1];
              if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) out.push([p[0], p[1]]);
            }
            return out;
          };
          const tentativas = [
            [A, P],
            [A, [L, A[1]], [L, P[1]], P],
            [A, [R, A[1]], [R, P[1]], P],
            [A, [A[0], B], [P[0], B], P],
            [A, [A[0], T], [P[0], T], P],
          ].map(limpar);
          let melhor = null, melhorLen = Infinity;
          for (const pts of tentativas) {
            if (pts.length < 2 || !caminhoAnotacaoLivre(pts, caixasTexto, 0.02 * esc)) continue;
            let len = 0;
            for (let i = 0; i + 1 < pts.length; i++) len += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
            if (len < melhorLen) { melhorLen = len; melhor = pts; }
          }
          if (melhor) {
            for (let i = 0; i + 1 < melhor.length; i++) {
              const a = melhor[i], b = melhor[i + 1];
              conexoes.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], camada: guia.camada });
            }
            guia = { x1: P[0], y1: P[1], x2: guia.x2, y2: guia.y2, camada: guia.camada };
          }
        }
      }
    }
  }

  return {
    tipo: op === "Instalar" || op === "Substituir" ? "bolha" : "solta",
    poste: { x: posteX, y: posteY },
    centro: [cx, cy],
    linhas, bolha, bolhasExtras, rotulo, divisor, guia, sublinhado, riscos,
    guiaConexoes: conexoes,
  };
}

export function bolhaPontos(bolha) {
  if (!bolha) return [];
  const { esquerda: l, direita: r, base: b, topo: t, raio } = bolha;
  const raioE = Math.max(0, Math.min(raio, (r - l) / 2, (t - b) / 2));
  const pts = [];
  const quarter = (cx, cy, a0) => {
    for (let i = 1; i <= 4; i++) {
      const a = a0 + (Math.PI / 2) * (i / 4);
      pts.push([cx + Math.cos(a) * raioE, cy + Math.sin(a) * raioE]);
    }
  };
  if (raioE <= 1e-6) {
    return [[l, b], [r, b], [r, t], [l, t]];
  }
  pts.push([l + raioE, b]);
  pts.push([r - raioE, b]);
  quarter(r - raioE, b + raioE, -Math.PI / 2);
  pts.push([r, t - raioE]);
  quarter(r - raioE, t - raioE, 0);
  pts.push([l + raioE, t]);
  quarter(l + raioE, t - raioE, Math.PI / 2);
  pts.push([l, b + raioE]);
  quarter(l + raioE, b + raioE, Math.PI);
  return pts;
}


/* Caixa (AABB) da anotacao em coordenadas de mundo. */
export function bboxAnotacao(an) {
  if (!an) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (a, b, c, d) => {
    if (a < x1) x1 = a; if (b < y1) y1 = b;
    if (c > x2) x2 = c; if (d > y2) y2 = d;
  };
  for (const ln of an.linhas || []) {
    add(ln.x, ln.y - ln.h / 2, ln.x + ln.largura, ln.y + ln.h / 2);
  }
  if (an.bolha) add(an.bolha.esquerda, an.bolha.base, an.bolha.direita, an.bolha.topo);
  for (const bl of an.bolhasExtras || []) add(bl.esquerda, bl.base, bl.direita, bl.topo);
  for (const rk of an.riscos || []) add(Math.min(rk.x1, rk.x2), Math.min(rk.y1, rk.y2), Math.max(rk.x1, rk.x2), Math.max(rk.y1, rk.y2));
  if (an.rotulo) {
    const w = larguraTexto(an.rotulo.texto, an.rotulo.h || ANOT.alturaTexto);
    add(an.rotulo.x, an.rotulo.y, an.rotulo.x + w, an.rotulo.y + (an.rotulo.h || ANOT.alturaTexto));
  }
  if (!Number.isFinite(x1)) return null;
  return { x1, y1, x2, y2 };
}


/* ---------------------------------------------- anotacao de cabo CadSuite */
export const ANOT_CABO = {
  alturaTexto: 1.3,
  afastamento: 2.0,
  folgaBolha: 0.5,
  folgaBolhaVertical: 0.4,
  folgaRisco: 0.15,
  passoMetragem: 1.3 * 1.2 + 0.55,
  alturaLinha: 1.3 * 1.2,
  separacao: 0.35,
};

export function contextoAnotacoesCabos(trechos) {
  const grupos = new Map();
  for (const t of trechos || []) {
    const key = `${Math.min(t.origem, t.destino)}:${Math.max(t.origem, t.destino)}`;
    if (!grupos.has(key)) grupos.set(key, []);
    grupos.get(key).push(t);
  }
  const ctx = new Map();
  for (const lista of grupos.values()) {
    lista.sort((a, b) => (a.rede + a.operacao + a.origem + a.destino).localeCompare(b.rede + b.operacao + b.origem + b.destino));
    const totalMt = lista.filter((t) => t.rede === "MT").length;
    const totalBt = lista.filter((t) => t.rede === "BT").length;
    let idxMt = 0, idxBt = 0;
    for (const t of lista) {
      const mt = t.rede === "MT";
      const indice = mt ? idxMt++ : idxBt++;
      ctx.set(t, { indice, totalMt, totalBt, mostrarMetragem: indice === 0 });
    }
  }
  return ctx;
}

function normalizarAnguloLegivel(dx, dy) {
  let a = Math.atan2(dy, dx);
  if (a > Math.PI / 2) a -= Math.PI;
  else if (a < -Math.PI / 2) a += Math.PI;
  return a;
}

function pontoMaisProximoNaCaixa(box, alvo, raio) {
  let px = Math.max(box.x1, Math.min(alvo[0], box.x2));
  let py = Math.max(box.y1, Math.min(alvo[1], box.y2));
  if (px === alvo[0] && py === alvo[1]) {
    // alvo dentro: projeta na borda mais próxima
    const d = [alvo[0] - box.x1, box.x2 - alvo[0], alvo[1] - box.y1, box.y2 - alvo[1]];
    const m = Math.min(...d);
    if (m === d[0]) px = box.x1;
    else if (m === d[1]) px = box.x2;
    else if (m === d[2]) py = box.y1;
    else py = box.y2;
  }
  const noX = px === box.x1 || px === box.x2;
  const noY = py === box.y1 || py === box.y2;
  if (raio > 0 && noX && noY) {
    const recuo = raio * (1 - Math.SQRT1_2);
    px += (px === box.x1 ? 1 : -1) * recuo;
    py += (py === box.y1 ? 1 : -1) * recuo;
  }
  return [px, py];
}

/* Geometria da anotacao do cabo no padrao do CaboCadService:
   descricao horizontal (MT acima / BT abaixo do vao), metragem abaixo,
   bolha arredondada ao instalar, X vermelho ao remover/substituir e linha
   guia do marcador ate o meio do vao. */
export function anotacaoCabo(t, opts = {}) {
  const ini = opts.ini || t.inicio;
  const fim = opts.fim || t.fim;
  if (!ini || !fim) return null;
  const dx = fim[0] - ini[0], dy = fim[1] - ini[1];
  const comp = Math.hypot(dx, dy);
  if (comp < 1e-9) return null;
  const mt = t.rede === "MT";
  const idx = Number(opts.indice) || 0;
  const totalMt = Number(opts.totalMt) || 0;
  const totalBt = Number(opts.totalBt) || 0;
  const cfgC = cfgAnotCabo();
  const mostrarMetragem = opts.mostrarMetragem !== false && cfgC.mostrarMetragem !== false;
  const ang = normalizarAnguloLegivel(dx, dy);
  const normalAng = ang + (mt ? Math.PI / 2 : -Math.PI / 2);
  const nx = Math.cos(normalAng), ny = Math.sin(normalAng);
  const meio = [(ini[0] + fim[0]) / 2, (ini[1] + fim[1]) / 2];
  const esc = escalaAnotacaoValida(opts.escala != null ? opts.escala : t.escalaAnotacao) * (Number(cfgC.escalaTexto) > 0 ? Number(cfgC.escalaTexto) : 1);
  const H = (Number(cfgC.alturaTexto) > 0 ? Number(cfgC.alturaTexto) : ANOT_CABO.alturaTexto) * esc;
  const alturaLinha = H * 1.2;
  const passo = alturaLinha + 0.55 * esc;
  const afastExtra = (totalMt > 0 && totalBt > 0) ? 1.5 * esc : 0;
  const lado = mt ? 1 : -1;
  const extraY = idx * (2 * alturaLinha + 1.0 * esc) * lado;
  const extraYSubst = idx * (3 * alturaLinha + 1.5 * esc) * lado;
  const baseDist = (ANOT_CABO.afastamento + 1.5 * alturaLinha) * esc + afastExtra;
  const op = t.operacao;
  const instalando = op === "Instalando";
  const substituindo = op === "Substituindo";
  const realocando = op === "Realocando";
  const removendo = op === "Removendo";
  const existente = op === "Existente";
  const cor = 7;
  const desc = String(t.descricao || t.condutor || "").trim() || "SEM CONDUTOR";
  const metros = `${Number(t.metragem) || 0} m`;
  const medir = (txt) => larguraTexto(txt, H);
  const saida = {
    tipo: "cabo", descricao: desc, metragem: metros,
    elementos: [], bolha: null, divisor: null, riscos: [], guia: null, guiaH: null,
    angulo: (ang * 180) / Math.PI, alturaTexto: H, alturaLinha, escala: esc,
  };
  const addTexto = (texto, ponto, elemento, extra) => {
    if (!texto) return;
    saida.elementos.push({ texto, x: ponto[0], y: ponto[1], h: H, largura: medir(texto), cor, rot: 0, elemento: elemento || "", ...(extra || {}) });
  };
  const criarX = (texto, centro) => {
    const meiaW = medir(texto) / 2 + ANOT_CABO.folgaRisco * esc;
    const meiaH = alturaLinha / 2;
    const box = { x1: centro[0] - meiaW, y1: centro[1] - meiaH, x2: centro[0] + meiaW, y2: centro[1] + meiaH };
    saida.riscos.push({ x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2, cor: 1 });
    saida.riscos.push({ x1: box.x1, y1: box.y2, x2: box.x2, y2: box.y1, cor: 1 });
    return box;
  };
  const criarBolha = (texto, centro) => {
    const meiaW = medir(texto) / 2 + ANOT_CABO.folgaBolha * esc;
    const meiaH = alturaLinha / 2 + ANOT_CABO.folgaBolhaVertical * esc;
    const box = { x1: centro[0] - meiaW, y1: centro[1] - meiaH, x2: centro[0] + meiaW, y2: centro[1] + meiaH };
    box.raio = Math.max(0, Math.min(0.5 * esc, Math.min(box.x2 - box.x1, box.y2 - box.y1) / 2 - 0.001));
    return box;
  };

  if (substituindo || realocando) {
    const pontoRem = [meio[0] + baseDist * nx, meio[1] + baseDist * ny + extraYSubst];
    const pontoInst = [pontoRem[0], pontoRem[1] + alturaLinha + 0.5 * esc];
    const descRem = String(t.descricaoRemover || t.condutorRemover || "").trim() || (realocando ? desc : "");
    let boxBolha = null;
    if (descRem) {
      addTexto(descRem, pontoRem, "");
      criarX(descRem, pontoRem);
      if (mostrarMetragem) addTexto(metros, [pontoRem[0], pontoRem[1] - passo], "METRAGEM");
    }
    if (realocando) {
      // Realocando: bolha dividida ao meio; descricao realocada na metade de
      // baixo com a metade de cima vazia (mesmo desenho do CaboCadService).
      addTexto(desc, pontoInst, "", { realocando: true });
      const meiaW = medir(desc) / 2 + ANOT_CABO.folgaBolha * esc;
      const meiaH = alturaLinha / 2 + ANOT_CABO.folgaBolhaVertical * esc;
      const y1 = pontoInst[1] - meiaH;
      const y2 = pontoInst[1] + 3 * meiaH;
      boxBolha = {
        x1: pontoInst[0] - meiaW, y1, x2: pontoInst[0] + meiaW, y2,
        raio: Math.max(0, Math.min(0.5 * esc, Math.min(meiaW * 2, y2 - y1) / 2 - 0.001)),
      };
      saida.bolha = boxBolha;
      const yDiv = pontoInst[1] + meiaH;
      saida.divisor = { x1: boxBolha.x1, y1: yDiv, x2: boxBolha.x2, y2: yDiv };
      const xLado = Math.abs(meio[0] - boxBolha.x1) <= Math.abs(meio[0] - boxBolha.x2) ? boxBolha.x1 : boxBolha.x2;
      saida.guia = { x1: xLado, y1: yDiv, x2: meio[0], y2: meio[1] };
    } else {
      addTexto(desc, pontoInst, "");
      boxBolha = criarBolha(desc, pontoInst);
      saida.bolha = boxBolha;
      if (!descRem && mostrarMetragem) addTexto(metros, [pontoInst[0], pontoInst[1] - passo], "METRAGEM");
      const pg = pontoMaisProximoNaCaixa(boxBolha, meio, boxBolha.raio);
      saida.guia = { x1: pg[0], y1: pg[1], x2: meio[0], y2: meio[1] };
    }
    saida.ancora = [pontoInst[0], pontoInst[1]];
    return concluirCaboAnot(aplicarPosCabo(saida, opts.pos));
  }

  const ponto = [meio[0] + baseDist * nx, meio[1] + baseDist * ny + extraY];
  addTexto(desc, ponto, "");
  let box = null;
  if (instalando) {
    box = criarBolha(desc, ponto);
    saida.bolha = box;
  } else if (removendo) {
    box = criarX(desc, ponto);
  } else {
    const meiaW = medir(desc) / 2 + ANOT_CABO.folgaRisco * esc;
    const meiaH = alturaLinha / 2;
    box = { x1: ponto[0] - meiaW, y1: ponto[1] - meiaH, x2: ponto[0] + meiaW, y2: ponto[1] + meiaH };
  }
  if (mostrarMetragem) addTexto(metros, [ponto[0], ponto[1] - passo], "METRAGEM");
  const raio = saida.bolha ? saida.bolha.raio : 0;
  if (!saida.bolha) saida.caixa = box;
  if (existente) {
    // Cabo existente usa a guia antiga do CadSuite (DesenharGuiaAntiga):
    // sublinhado horizontal sob a descricao (acima da metragem) + diagonal
    // saindo da ponta mais proxima ate o meio do vao.
    const larguraBloco = Math.max(medir(desc), mostrarMetragem ? medir(metros) : 0);
    const meiaLargura = Math.max(0.01, larguraBloco / 2);
    let yBase = ponto[1] - alturaLinha / 2;
    if (mostrarMetragem) {
      const topoMetragem = (ponto[1] - passo) + alturaLinha / 2;
      const minimo = topoMetragem + 0.02 * esc;
      if (yBase < minimo) yBase = minimo;
    }
    const esquerda = ponto[0] - meiaLargura;
    const direita = ponto[0] + meiaLargura;
    saida.guiaH = { x1: esquerda, y1: yBase, x2: direita, y2: yBase };
    const xPonta = Math.abs(meio[0] - esquerda) <= Math.abs(meio[0] - direita) ? esquerda : direita;
    saida.guia = Math.hypot(xPonta - meio[0], yBase - meio[1]) > 1e-6
      ? { x1: xPonta, y1: yBase, x2: meio[0], y2: meio[1] }
      : null;
  } else {
    const pg = pontoMaisProximoNaCaixa(box, meio, raio);
    saida.guia = { x1: pg[0], y1: pg[1], x2: meio[0], y2: meio[1] };
  }
  saida.guiaAlvo = [meio[0], meio[1]];
  saida.ancora = [ponto[0], ponto[1]];
  return concluirCaboAnot(aplicarPosCabo(saida, opts.pos));
}

function concluirCaboAnot(saida) {
  if (!saida) return saida;
  const cfg = cfgAnotCabo();
  if (cfg.mostrarGuia === false || cfg.mostrarGuiaAntiga === false) { saida.guia = null; saida.guiaH = null; }
  if (cfg.mostrarBolha === false) saida.bolha = null;
  return saida;
}

/* Caixa (AABB) em mundo da anotacao de cabo, para organizar/selecionar. */
export function bboxAnotacaoCabo(an) {
  if (!an) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (a, b, c, d) => { if (a < x1) x1 = a; if (b < y1) y1 = b; if (c > x2) x2 = c; if (d > y2) y2 = d; };
  for (const el of an.elementos || []) {
    if (!el) continue;
    const h = Number(el.h) || ANOT_CABO.alturaTexto;
    const w = Number(el.largura) || larguraTexto(el.texto, h);
    add(el.x - w / 2, el.y - h * 0.6, el.x + w / 2, el.y + h * 0.6);
  }
  if (an.bolha) add(an.bolha.x1, an.bolha.y1, an.bolha.x2, an.bolha.y2);
  for (const rk of an.riscos || []) add(Math.min(rk.x1, rk.x2), Math.min(rk.y1, rk.y2), Math.max(rk.x1, rk.x2), Math.max(rk.y1, rk.y2));
  if (!Number.isFinite(x1)) return null;
  return { x1, y1, x2, y2 };
}

/* Translada toda a anotacao do cabo para que a descricao fique em opts.pos.
   O extremo do meio do vao (x2,y2 da guia) fica fixo; a ponta da guia e
   recalculada sobre a bolha/divisor/caixa ja transladados. */
function aplicarPosCabo(saida, pos) {
  if (!saida) return saida;
  if (!Array.isArray(pos) || !Number.isFinite(Number(pos[0])) || !Number.isFinite(Number(pos[1]))) return saida;
  const dx = Number(pos[0]) - (saida.ancora ? saida.ancora[0] : 0);
  const dy = Number(pos[1]) - (saida.ancora ? saida.ancora[1] : 0);
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return saida;
  for (const el of saida.elementos || []) { el.x += dx; el.y += dy; }
  if (saida.bolha) { saida.bolha.x1 += dx; saida.bolha.x2 += dx; saida.bolha.y1 += dy; saida.bolha.y2 += dy; }
  if (saida.caixa && saida.caixa !== saida.bolha) { saida.caixa.x1 += dx; saida.caixa.x2 += dx; saida.caixa.y1 += dy; saida.caixa.y2 += dy; }
  if (saida.divisor) { saida.divisor.x1 += dx; saida.divisor.x2 += dx; saida.divisor.y1 += dy; saida.divisor.y2 += dy; }
  for (const rk of saida.riscos || []) { rk.x1 += dx; rk.x2 += dx; rk.y1 += dy; rk.y2 += dy; }
  if (saida.guiaH) { saida.guiaH.x1 += dx; saida.guiaH.x2 += dx; saida.guiaH.y1 += dy; saida.guiaH.y2 += dy; }
  if (saida.guiaAlvo) {
    saida.guiaAlvo = [saida.guiaAlvo[0], saida.guiaAlvo[1]];
  }
  const alvo = saida.guiaAlvo || (saida.guia ? [saida.guia.x2, saida.guia.y2] : null);
  if (saida.guiaH && alvo) {
    const h = saida.guiaH;
    const xPonta = Math.abs(alvo[0] - h.x1) <= Math.abs(alvo[0] - h.x2) ? h.x1 : h.x2;
    saida.guia = Math.hypot(xPonta - alvo[0], h.y1 - alvo[1]) > 1e-6
      ? { x1: xPonta, y1: h.y1, x2: alvo[0], y2: alvo[1] }
      : null;
  } else if (saida.guia) {
    if (saida.divisor && saida.bolha) {
      const xLado = Math.abs(alvo[0] - saida.bolha.x1) <= Math.abs(alvo[0] - saida.bolha.x2) ? saida.bolha.x1 : saida.bolha.x2;
      saida.guia.x1 = xLado; saida.guia.y1 = saida.divisor.y1;
    } else {
      const box = saida.bolha || saida.caixa;
      if (box) {
        const raio = saida.bolha ? (saida.bolha.raio || 0) : 0;
        const pg = pontoMaisProximoNaCaixa(box, alvo, raio);
        saida.guia.x1 = pg[0]; saida.guia.y1 = pg[1];
      } else { saida.guia.x1 += dx; saida.guia.y1 += dy; }
    }
  }
  saida.ancora = [Number(pos[0]), Number(pos[1])];
  return saida;
}

/* Angulo entre dois segmentos (linhas/cabos) para o DAN interativo:
   interseccao das retas, angulo interno entre as direcoes que apontam para
   os segmentos (0..180) e deflexao (180 - interno). */
export function medirAnguloEntreSegmentos(s1, s2) {
  if (!s1 || !s2 || !Array.isArray(s1.a) || !Array.isArray(s1.b) || !Array.isArray(s2.a) || !Array.isArray(s2.b)) {
    return { ok: false, erro: "segmento invalido" };
  }
  const d1 = [s1.b[0] - s1.a[0], s1.b[1] - s1.a[1]];
  const d2 = [s2.b[0] - s2.a[0], s2.b[1] - s2.a[1]];
  const l1 = Math.hypot(d1[0], d1[1]), l2 = Math.hypot(d2[0], d2[1]);
  if (l1 < 1e-9 || l2 < 1e-9) return { ok: false, erro: "segmento degenerado" };
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-9 * l1 * l2) return { ok: false, paralelas: true, erro: "retas paralelas" };
  const rx = s2.a[0] - s1.a[0], ry = s2.a[1] - s1.a[1];
  const t = (rx * d2[1] - ry * d2[0]) / den;
  const p = [s1.a[0] + t * d1[0], s1.a[1] + t * d1[1]];
  const m1 = [(s1.a[0] + s1.b[0]) / 2, (s1.a[1] + s1.b[1]) / 2];
  const m2 = [(s2.a[0] + s2.b[0]) / 2, (s2.a[1] + s2.b[1]) / 2];
  let u1 = [m1[0] - p[0], m1[1] - p[1]];
  let u2 = [m2[0] - p[0], m2[1] - p[1]];
  if (Math.hypot(u1[0], u1[1]) < 1e-9) u1 = [d1[0], d1[1]];
  if (Math.hypot(u2[0], u2[1]) < 1e-9) u2 = [d2[0], d2[1]];
  const n1 = Math.hypot(u1[0], u1[1]) || 1, n2 = Math.hypot(u2[0], u2[1]) || 1;
  u1 = [u1[0] / n1, u1[1] / n1]; u2 = [u2[0] / n2, u2[1] / n2];
  const dot = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]));
  const interno = (Math.acos(dot) * 180) / Math.PI;
  const ang1 = Math.atan2(u1[1], u1[0]);
  let ang2 = Math.atan2(u2[1], u2[0]);
  let delta = ang2 - ang1;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  return {
    ok: true, x: p[0], y: p[1],
    interno, deflexao: 180 - interno,
    ang1, delta, raio: Math.min(l1, l2),
  };
}
