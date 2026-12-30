/* Deslocamento de postes por direcoes (N/S/L/O, angulo ou azimute):
   calcula o caminho sequencial, setas e textos de metragem em MTEXT vermelho. */

const DIRECOES = new Map([
  ["N", { angulo: 90, rotulo: "N (norte)" }],
  ["NORTE", { angulo: 90, rotulo: "N (norte)" }],
  ["S", { angulo: 270, rotulo: "S (sul)" }],
  ["SUL", { angulo: 270, rotulo: "S (sul)" }],
  ["L", { angulo: 0, rotulo: "L (leste)" }],
  ["LESTE", { angulo: 0, rotulo: "L (leste)" }],
  ["E", { angulo: 0, rotulo: "L (leste)" }],
  ["EAST", { angulo: 0, rotulo: "L (leste)" }],
  ["O", { angulo: 180, rotulo: "O (oeste)" }],
  ["OESTE", { angulo: 180, rotulo: "O (oeste)" }],
  ["W", { angulo: 180, rotulo: "O (oeste)" }],
  ["WEST", { angulo: 180, rotulo: "O (oeste)" }],
  ["NE", { angulo: 45, rotulo: "NE (nordeste)" }],
  ["NORDESTE", { angulo: 45, rotulo: "NE (nordeste)" }],
  ["NO", { angulo: 135, rotulo: "NO (noroeste)" }],
  ["NOROESTE", { angulo: 135, rotulo: "NO (noroeste)" }],
  ["NW", { angulo: 135, rotulo: "NO (noroeste)" }],
  ["SE", { angulo: 315, rotulo: "SE (sudeste)" }],
  ["SUDESTE", { angulo: 315, rotulo: "SE (sudeste)" }],
  ["SO", { angulo: 225, rotulo: "SO (sudoeste)" }],
  ["SUDOESTE", { angulo: 225, rotulo: "SO (sudoeste)" }],
  ["SW", { angulo: 225, rotulo: "SO (sudoeste)" }],
]);

const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
const normAngulo = (a) => ((Number(a) || 0) % 360 + 360) % 360;
const norm180 = (a) => {
  let r = ((Number(a) || 0) + 180) % 360;
  if (r < 0) r += 360;
  return r - 180;
};
const fmtGraus = (a) => {
  const n = Math.round(normAngulo(a) * 100) / 100;
  return String(n).replace(".", ",");
};

export function interpretarDirecaoDeslocamento(entrada) {
  const bruto = String(entrada == null ? "" : entrada).trim();
  if (!bruto) return { ok: false, erro: "Informe a direção." };
  const semAcento = bruto.toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const compacto = semAcento.replace(/\s+/g, "");
  if (DIRECOES.has(compacto)) {
    const d = DIRECOES.get(compacto);
    return { ok: true, angulo: d.angulo, rotulo: d.rotulo, tipo: "direcao" };
  }
  // Azimute: A0 = norte, A90 = leste (sentido horario).
  let m = compacto.match(/^A(?:Z(?:IMUTE)?)?([+-]?\d+(?:[.,]\d+)?)$/);
  if (m) {
    const az = parseFloat(m[1].replace(",", "."));
    if (Number.isFinite(az)) {
      const azN = normAngulo(az);
      return {
        ok: true, angulo: normAngulo(90 - azN), azimute: azN,
        rotulo: `A${fmtGraus(azN)}`, tipo: "azimute",
      };
    }
  }
  // Angulo CAD em graus: 0 = leste (+X), 90 = norte (+Y), anti-horario.
  const cru = bruto.toUpperCase().replace(/\s+/g, "");
  m = cru.match(/^([+-]?\d+(?:[.,]\d+)?)(?:°|º|G|GR|GRAUS)?$/);
  if (m) {
    const ang = parseFloat(m[1].replace(",", "."));
    if (Number.isFinite(ang)) {
      const an = normAngulo(ang);
      return { ok: true, angulo: an, rotulo: `${fmtGraus(an)}°`, tipo: "angulo" };
    }
  }
  return {
    ok: false,
    erro: "Direção inválida. Use N, S, L, O, NE, NO, SE, SO, um ângulo em graus (ex.: 45°) ou azimute A<graus> (ex.: A90).",
  };
}

export function parseDistanciaDeslocamento(entrada) {
  const cru = String(entrada == null ? "" : entrada).trim().replace(/\s+/g, "");
  const m = cru.match(/^([+-]?\d+(?:[.,]\d+)?)(?:m|mt|mts|metros?)?$/i);
  if (!m) return { ok: false, erro: "Distância inválida. Informe em metros (ex.: 10 ou 12,5)." };
  const valor = parseFloat(m[1].replace(",", "."));
  if (!Number.isFinite(valor)) return { ok: false, erro: "Distância inválida." };
  if (!(valor > 0)) return { ok: false, erro: "A distância deve ser maior que zero." };
  return { ok: true, valor };
}

export function formatarMetragemDeslocamento(distancia) {
  const d = Number(distancia);
  if (!Number.isFinite(d)) return "0 m";
  const r = Math.round(Math.abs(d) * 100) / 100;
  const s = r.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
  return `${s || "0"} m`;
}

/* Seta composta por haste + ponta em V, na cor ACI informada (padrao 1 = vermelho). */
export function criarPrimsSetaDeslocamento(inicio, fim, opts = {}) {
  const a = [Number(inicio && inicio[0]) || 0, Number(inicio && inicio[1]) || 0];
  const b = [Number(fim && fim[0]) || 0, Number(fim && fim[1]) || 0];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-9)) return [];
  const corN = Number(opts.cor);
  const cor = Number.isFinite(corN) && corN >= 1 && corN <= 255 ? Math.round(corN) : 1;
  const ux = dx / d, uy = dy / d;
  const cabeca = Math.min(d * 0.45, Math.max(0.35, Math.min(2.2, d * 0.18)));
  const ang = (28 * Math.PI) / 180;
  const bx = b[0] - ux * Math.cos(ang) * cabeca;
  const by = b[1] - uy * Math.cos(ang) * cabeca;
  const px = -uy * Math.sin(ang) * cabeca;
  const py = ux * Math.sin(ang) * cabeca;
  const pontaA = [r4(bx + px), r4(by + py)];
  const pontaB = [r4(bx - px), r4(by - py)];
  const base = { fill: false, aci: cor, lt: "CONTINUOUS", ltS: 1 };
  return [
    { t: "poly", pts: [[r4(a[0]), r4(a[1])], [r4(b[0]), r4(b[1])]], closed: false, ...base },
    { t: "poly", pts: [pontaA, [r4(b[0]), r4(b[1])], pontaB], closed: false, ...base },
  ];
}

/* MTEXT da metragem: nasce vermelho (ACI 1) e acompanha a direcao da seta. */
export function criarPrimTextoDeslocamento(passo, opts = {}) {
  if (!passo) return null;
  const corN = Number(opts.cor);
  const cor = Number.isFinite(corN) && corN >= 1 && corN <= 255 ? Math.round(corN) : 1;
  const hN = Number(opts.alturaTexto);
  const h = Number.isFinite(hN) && hN > 0 ? hN : 1.3;
  const p = Array.isArray(passo.textoPos) ? passo.textoPos : [0, 0];
  return {
    t: "text",
    txt: String(passo.texto == null ? "" : passo.texto),
    p: [r4(p[0]), r4(p[1])],
    h,
    rot: r4(passo.textoRot || 0),
    halign: "center",
    valign: "bottom",
    style: "CADSUITE",
    mtext: true,
    boxW: 0,
    lf: 0,
    ...(cor ? { aci: cor } : {}),
    lt: "CONTINUOUS",
    ltS: 1,
  };
}

/* Aplica as direcoes em sequencia a partir de posInicial. Cada item aceita
   { direcao, distancia } ou { angulo, distancia }. Retorna os passos com
   posicao inicial/final, texto e angulo de rotacao do MTEXT. */
export function calcularDeslocamentoPorDirecoes(posInicial, direcoes, opts = {}) {
  const lista = Array.isArray(direcoes) ? direcoes : [];
  if (!lista.length) return { ok: false, erro: "Informe ao menos uma direção." };
  const p0 = [Number(posInicial && posInicial[0]) || 0, Number(posInicial && posInicial[1]) || 0];
  const hN = Number(opts.alturaTexto);
  const h = Number.isFinite(hN) && hN > 0 ? hN : 1.3;
  let atual = [r4(p0[0]), r4(p0[1])];
  let totalDx = 0, totalDy = 0;
  const passos = [];
  for (let i = 0; i < lista.length; i++) {
    const item = lista[i] && typeof lista[i] === "object" ? lista[i] : {};
    let angulo;
    let rotulo = "";
    if (item.angulo != null && Number.isFinite(Number(item.angulo))) {
      angulo = normAngulo(Number(item.angulo));
      rotulo = item.direcao != null ? String(item.direcao) : `${fmtGraus(angulo)}°`;
    } else {
      const dr = interpretarDirecaoDeslocamento(item.direcao);
      if (!dr.ok) return { ok: false, erro: `Direção ${i + 1}: ${dr.erro}` };
      angulo = dr.angulo;
      rotulo = item.direcao != null ? String(item.direcao).trim() : dr.rotulo;
    }
    let dist = Number(item.distancia);
    if (!(Number.isFinite(dist) && dist > 0)) {
      const dd = parseDistanciaDeslocamento(item.distancia);
      if (!dd.ok) return { ok: false, erro: `Distância ${i + 1}: ${dd.erro}` };
      dist = dd.valor;
    }
    const rad = (angulo * Math.PI) / 180;
    const dx = Math.cos(rad) * dist;
    const dy = Math.sin(rad) * dist;
    const inicio = atual.slice();
    const fim = [r4(inicio[0] + dx), r4(inicio[1] + dy)];
    const ux = Math.cos(rad), uy = Math.sin(rad);
    const angDeg = norm180(angulo);
    let textoRot = angDeg;
    let nx = -uy, ny = ux;
    if (textoRot > 90 || textoRot <= -90) {
      textoRot = norm180(textoRot + 180);
      nx = -nx; ny = -ny;
    }
    const mid = [(inicio[0] + fim[0]) / 2, (inicio[1] + fim[1]) / 2];
    const offset = h * 0.55;
    const textoPos = [r4(mid[0] + nx * offset), r4(mid[1] + ny * offset)];
    const passo = {
      indice: i,
      direcao: rotulo,
      angulo,
      distancia: dist,
      inicio,
      fim,
      delta: [r4(dx), r4(dy)],
      texto: formatarMetragemDeslocamento(dist),
      textoPos,
      textoRot: r4(textoRot),
    };
    passos.push(passo);
    atual = fim;
    totalDx += dx;
    totalDy += dy;
  }
  return {
    ok: true,
    passos,
    delta: [r4(totalDx), r4(totalDy)],
    fim: atual.slice(),
  };
}
