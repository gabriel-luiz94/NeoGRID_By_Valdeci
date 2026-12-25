/* Anotacao do poste no padrao CadSuite (mesma geometria para canvas e DXF):
   - Instalar/Substituir: bolha de cantos arredondados (raio 0,5) + linha guia
     do canto inferior da bolha ate o centro do poste;
   - Manter/Remover: texto solto, sem bolha (com sublinhado no existente e X
     vermelho no removido);
   - Texto/bolha/guia na cor 7 (adaptativa: branco no escuro, preto no claro);
   - Rotulo "Px" na cor 5 (azul), acima da bolha;
   - Altura padrao de texto = 1,3 para tudo. */

export const ANOT = {
  alturaTexto: 1.3,
  fatorEntrelinha: 1.35,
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

/* Ramais no formato do CadSuite: "RT 03 AA" -> "RT - 03 AA". */
export function linhasRamaisPoste(p) {
  const out = [];
  for (const raw of String(p.ramais || "").split(/\r?\n/)) {
    const limpa = raw.trim();
    if (!limpa) continue;
    const partes = limpa.split(/[\s\t-]+/).filter(Boolean);
    if (partes.length >= 3) {
      const qtd = parseInt(partes[1], 10);
      if (Number.isFinite(qtd) && qtd > 0) {
        out.push(partes[0].toUpperCase() + " - " + String(qtd).padStart(2, "0") + " " + partes[partes.length - 1].toUpperCase());
        continue;
      }
    }
    out.push(limpa);
  }
  return out;
}

function linhasComCorPoste(p) {
  const out = [{ texto: p.codigoDescricao, cor: 7, grupo: "codigo" }];
  for (const l of dividir(estruturasDaAnotacao(p), 3)) out.push({ texto: l, cor: 7, grupo: "estrutura" });
  const bar = String(p.baterramento || "").trim();
  if (bar) out.push({ texto: bar, cor: 7, grupo: "barramento" });
  for (const r of linhasRamaisPoste(p)) out.push({ texto: r, cor: 3, grupo: "ramal" });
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
  return Math.max(h * 0.35, s.length * h * ANOT.fatorLargura);
}

/* Monta a geometria completa da anotacao em coordenadas de mundo.
   ctx: { x, y, rotacao, bloco? , semiLargura?, semiAltura? } */
export function anotacaoPoste(p, ctx = {}) {
  const x = Number(ctx.x ?? p.x) || 0;
  const y = Number(ctx.y ?? p.y) || 0;
  const rotDeg = Number(ctx.rotacao ?? p.rotacao) || 0;
  const rot = (rotDeg * Math.PI) / 180;
  const h = ANOT.alturaTexto;
  const passo = h * ANOT.fatorEntrelinha;
  const comBolha = p.operacao === "Instalar" || p.operacao === "Substituir";

  /* Secoes da anotacao:
     - "bolha": texto principal (codigo/estruturas/barramento/ramais) e, apos o
       divisor, as estruturas realocadas (REALOCAR/ESTRUTURAS_REALOCA);
     - "removida": estruturas retiradas (Substituir) e realocadas retiradas
       (REALOCAR_REMOVER), desenhadas riscadas com X abaixo da bolha;
     - "texto": Manter/Remover (sem bolha), tudo empilhado. */
  const linhas = [];
  const add = (texto, cor, secao, opts = {}) => {
    const t = String(texto == null ? "" : texto).trim();
    if (!t) return;
    linhas.push({ texto: t, cor, secao, riscado: !!opts.riscado, realoca: !!opts.realoca });
  };
  if (!comBolha) {
    add(p.id, ANOT.corRotulo, "texto");
    for (const item of linhasComCorPoste(p)) {
      add(item.texto, item.cor, "texto", { riscado: p.operacao === "Remover" && item.grupo === "estrutura" });
    }
  } else {
    for (const item of linhasComCorPoste(p)) add(item.texto, item.cor, "bolha");
  }
  for (const t of linhasRealocaPoste(p)) {
    add(t, ANOT.corTexto, comBolha ? "bolha" : "texto", { realoca: true });
  }
  if (comBolha && p.operacao === "Substituir") {
    for (const t of linhasRemoverPoste(p)) add(t, ANOT.corTexto, "removida", { riscado: true });
  }
  for (const t of linhasRealocarRemoverPoste(p)) {
    add(t, ANOT.corTexto, comBolha ? "removida" : "texto", { riscado: true });
  }

  const bolhaLinhas = linhas.filter((l) => l.secao === "bolha");
  const removidas = linhas.filter((l) => l.secao === "removida");
  const textW = Math.max(h * 0.5, ...linhas.map((l) => larguraTexto(l.texto, h)));
  const semiLargura = Number(ctx.semiLargura) || 2.0;
  const semiAltura = Number(ctx.semiAltura) || 2.0;
  const margemX = comBolha ? ANOT.margemX : 0.15;
  const margemY = comBolha ? ANOT.margemY : 0.15;
  const separacaoRemovidas = 0.35;

  let boxW = textW + 2 * margemX;
  let boxH, totalH;
  if (comBolha) {
    const nb = Math.max(1, bolhaLinhas.length);
    const totalHb = (nb - 1) * passo + h;
    boxH = totalHb + 2 * margemY;
    const nr = removidas.length;
    const totalHr = nr ? (nr - 1) * passo + h : 0;
    totalH = boxH + (nr ? separacaoRemovidas + totalHr : 0);
  } else {
    const n = linhas.length;
    boxH = Math.max(1, n - 1) * passo + h + 2 * margemY;
    totalH = boxH;
  }

  const projPoste = Math.abs(Math.cos(rot)) * semiLargura + Math.abs(Math.sin(rot)) * semiAltura;
  const projBolha = Math.abs(Math.cos(rot)) * (boxW / 2) + Math.abs(Math.sin(rot)) * (totalH / 2);
  const dist = projPoste + ANOT.afastamento + projBolha;
  const posManual = Array.isArray(ctx.pos) && Number.isFinite(Number(ctx.pos[0])) && Number.isFinite(Number(ctx.pos[1]));
  const cx = posManual ? Number(ctx.pos[0]) : x + Math.cos(rot) * dist;
  const cy = posManual ? Number(ctx.pos[1]) : y + Math.sin(rot) * dist;
  const left = cx - textW / 2;

  const saida = {
    tipo: comBolha ? "bolha" : "solta",
    poste: { x, y },
    centro: [cx, cy],
    linhas: [],
    bolha: null,
    rotulo: null,
    divisor: null,
    guia: null,
    sublinhado: null,
    riscos: [],
  };

  const pushLinha = (l, ly) => {
    const item = {
      texto: l.texto, cor: l.cor, riscado: l.riscado, x: left, y: ly, h,
      largura: larguraTexto(l.texto, h), realoca: !!l.realoca,
    };
    saida.linhas.push(item);
    if (item.riscado) {
      saida.riscos.push({
        x1: item.x - 0.15, y1: item.y - h / 2 + 0.05,
        x2: item.x + item.largura + 0.15, y2: item.y + h / 2 + 0.25,
      });
      saida.riscos.push({
        x1: item.x - 0.15, y1: item.y + h / 2 + 0.25,
        x2: item.x + item.largura + 0.15, y2: item.y - h / 2 + 0.05,
      });
    }
  };

  if (comBolha) {
    const bTop = cy + totalH / 2;
    const bBase = bTop - boxH;
    const bLeft = cx - boxW / 2, bRight = cx + boxW / 2;
    const raio = Math.max(0, Math.min(ANOT.raioFilete, Math.min(boxW, boxH) / 2 - 0.001));
    saida.bolha = { esquerda: bLeft, direita: bRight, base: bBase, topo: bTop, raio, largura: boxW, altura: boxH };
    saida.rotulo = { texto: p.id, cor: ANOT.corRotulo, x: bLeft, y: bTop + ANOT.folgaRotulo, h, alinhamento: "bl" };

    const primeiroRealoca = bolhaLinhas.findIndex((l) => l.realoca);
    let ly = bTop - margemY - h / 2;
    for (const l of bolhaLinhas) { pushLinha(l, ly); ly -= passo; }
    if (primeiroRealoca > 0) {
      const yAntes = bTop - margemY - h / 2 - (primeiroRealoca - 1) * passo;
      const yDepois = bTop - margemY - h / 2 - primeiroRealoca * passo;
      const yDiv = (yAntes + yDepois) / 2;
      saida.divisor = { x1: bLeft, y1: yDiv, x2: bRight, y2: yDiv };
    }
    let yRem = bBase - separacaoRemovidas - h / 2;
    for (const l of removidas) { pushLinha(l, yRem); yRem -= passo; }

    const esquerdo = Math.hypot(x - bLeft, y - bBase) <= Math.hypot(x - bRight, y - bBase);
    const recuo = raio * (1 - Math.SQRT1_2);
    saida.guia = {
      x1: (esquerdo ? bLeft : bRight) + (esquerdo ? recuo : -recuo),
      y1: bBase + recuo,
      x2: x, y2: y,
    };
  } else {
    let ly = cy + totalH / 2 - margemY - h / 2;
    for (const l of linhas) { pushLinha(l, ly); ly -= passo; }
    if (p.operacao === "Manter") {
      const first = saida.linhas[0];
      saida.sublinhado = { x1: first.x, y1: first.y - h / 2 - 0.1, x2: first.x + first.largura, y2: first.y - h / 2 - 0.1 };
    }
    // Sem bolha, o primeiro texto ja e o rotulo P (cor 5): nao duplicar.
    saida.rotulo = null;
  }
  return saida;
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
  const mostrarMetragem = opts.mostrarMetragem !== false;
  const ang = normalizarAnguloLegivel(dx, dy);
  const normalAng = ang + (mt ? Math.PI / 2 : -Math.PI / 2);
  const nx = Math.cos(normalAng), ny = Math.sin(normalAng);
  const meio = [(ini[0] + fim[0]) / 2, (ini[1] + fim[1]) / 2];
  const H = ANOT_CABO.alturaTexto;
  const alturaLinha = H * 1.2;
  const passo = alturaLinha + 0.55;
  const afastExtra = (totalMt > 0 && totalBt > 0) ? 1.5 : 0;
  const lado = mt ? 1 : -1;
  const extraY = idx * (2 * alturaLinha + 1.0) * lado;
  const extraYSubst = idx * (3 * alturaLinha + 1.5) * lado;
  const baseDist = ANOT_CABO.afastamento + afastExtra + 1.5 * alturaLinha;
  const op = t.operacao;
  const instalando = op === "Instalando";
  const substituindo = op === "Substituindo";
  const removendo = op === "Removendo";
  const existente = op === "Existente";
  const cor = 7;
  const desc = String(t.descricao || t.condutor || "").trim() || "SEM CONDUTOR";
  const metros = `${Number(t.metragem) || 0} m`;
  const medir = (txt) => Math.max(H * 0.35, String(txt).length * H * 0.62);
  const saida = {
    tipo: "cabo", descricao: desc, metragem: metros,
    elementos: [], bolha: null, riscos: [], guia: null,
    angulo: (ang * 180) / Math.PI, alturaTexto: H, alturaLinha,
  };
  const addTexto = (texto, ponto, elemento) => {
    if (!texto) return;
    saida.elementos.push({ texto, x: ponto[0], y: ponto[1], h: H, cor, rot: 0, elemento: elemento || "" });
  };
  const criarX = (texto, centro) => {
    const meiaW = medir(texto) / 2 + ANOT_CABO.folgaRisco;
    const meiaH = alturaLinha / 2;
    const box = { x1: centro[0] - meiaW, y1: centro[1] - meiaH, x2: centro[0] + meiaW, y2: centro[1] + meiaH };
    saida.riscos.push({ x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2, cor: 1 });
    saida.riscos.push({ x1: box.x1, y1: box.y2, x2: box.x2, y2: box.y1, cor: 1 });
    return box;
  };
  const criarBolha = (texto, centro) => {
    const meiaW = medir(texto) / 2 + ANOT_CABO.folgaBolha;
    const meiaH = alturaLinha / 2 + ANOT_CABO.folgaBolhaVertical;
    const box = { x1: centro[0] - meiaW, y1: centro[1] - meiaH, x2: centro[0] + meiaW, y2: centro[1] + meiaH };
    box.raio = Math.max(0, Math.min(0.5, Math.min(box.x2 - box.x1, box.y2 - box.y1) / 2 - 0.001));
    return box;
  };

  if (substituindo) {
    const pontoRem = [meio[0] + baseDist * nx, meio[1] + baseDist * ny + extraYSubst];
    const pontoInst = [pontoRem[0], pontoRem[1] + alturaLinha + 0.5];
    const descRem = String(t.descricaoRemover || t.condutorRemover || "").trim();
    let boxBolha = null;
    if (descRem) {
      addTexto(descRem, pontoRem, "");
      criarX(descRem, pontoRem);
      if (mostrarMetragem) addTexto(metros, [pontoRem[0], pontoRem[1] - passo], "METRAGEM");
    }
    addTexto(desc, pontoInst, "");
    boxBolha = criarBolha(desc, pontoInst);
    saida.bolha = boxBolha;
    if (!descRem && mostrarMetragem) addTexto(metros, [pontoInst[0], pontoInst[1] - passo], "METRAGEM");
    const pg = pontoMaisProximoNaCaixa(boxBolha, meio, boxBolha.raio);
    saida.guia = { x1: pg[0], y1: pg[1], x2: meio[0], y2: meio[1] };
    saida.ancora = [pontoInst[0], pontoInst[1]];
    return aplicarPosCabo(saida, opts.pos);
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
    const meiaW = medir(desc) / 2 + ANOT_CABO.folgaRisco;
    const meiaH = alturaLinha / 2;
    box = { x1: ponto[0] - meiaW, y1: ponto[1] - meiaH, x2: ponto[0] + meiaW, y2: ponto[1] + meiaH };
  }
  if (mostrarMetragem) addTexto(metros, [ponto[0], ponto[1] - passo], "METRAGEM");
  const raio = saida.bolha ? saida.bolha.raio : 0;
  const pg = pontoMaisProximoNaCaixa(box, meio, raio);
  saida.guia = { x1: pg[0], y1: pg[1], x2: meio[0], y2: meio[1] };
  saida.ancora = [ponto[0], ponto[1]];
  return aplicarPosCabo(saida, opts.pos);
}

/* Translada toda a anotacao do cabo para que a descricao fique em opts.pos. */
function aplicarPosCabo(saida, pos) {
  if (!saida) return saida;
  if (!Array.isArray(pos) || !Number.isFinite(Number(pos[0])) || !Number.isFinite(Number(pos[1]))) return saida;
  const dx = Number(pos[0]) - (saida.ancora ? saida.ancora[0] : 0);
  const dy = Number(pos[1]) - (saida.ancora ? saida.ancora[1] : 0);
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return saida;
  for (const el of saida.elementos || []) { el.x += dx; el.y += dy; }
  if (saida.bolha) { saida.bolha.x1 += dx; saida.bolha.x2 += dx; saida.bolha.y1 += dy; saida.bolha.y2 += dy; }
  for (const rk of saida.riscos || []) { rk.x1 += dx; rk.x2 += dx; rk.y1 += dy; rk.y2 += dy; }
  if (saida.guia) { saida.guia.x1 += dx; saida.guia.x2 += dx; saida.guia.y1 += dy; saida.guia.y2 += dy; }
  saida.ancora = [Number(pos[0]), Number(pos[1])];
  return saida;
}
