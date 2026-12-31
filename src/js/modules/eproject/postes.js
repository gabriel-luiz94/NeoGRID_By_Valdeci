/* Quantidade de postes e postes adicionais de um mesmo ponto.
   - Um ponto do projeto pode representar mais de um poste fisico (ex.:
     estrutura HTE com 2 postes). Todos compartilham a mesma anotacao, que
     exibe a quantidade antes do codigo (ex.: "2 12600D").
   - p.x/p.y e o PONTO DE COORDENADA (ancora dos cabos, da anotacao e do ponto
     preto). O poste principal fica em p.x/p.y + offsetPrincipal; os adicionais
     ficam em p.postesExtras[] com rotacao propria (absoluta, graus) e
     deslocamento (dx/dy em metros) em relacao ao ponto de coordenada.
   - Assim os postes podem ser distribuidos em volta do ponto (ex.: o ponto no
     meio de dois postes alinhados na vertical ou na horizontal). */

export const MAX_POSTES_POR_PONTO = 20;
export const PASSO_POSTE_EXTRA = 3.6; // m (afastamento padrao do primeiro adicional)

const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const normRot = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return r3(((n % 360) + 360) % 360);
};

export function normalizarQuantidadePostes(valor) {
  const n = parseInt(String(valor == null ? "" : valor).replace(",", "."), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_POSTES_POR_PONTO, n);
}

export function quantidadePostesDe(p) {
  return p ? normalizarQuantidadePostes(p.quantidadePostes) : 1;
}

export function postesExtrasDe(p) {
  return p && Array.isArray(p.postesExtras) ? p.postesExtras : [];
}

/* Deslocamento do poste principal em relacao ao ponto de coordenada. */
export function offsetPrincipalDe(p) {
  const o = p && p.offsetPrincipal && typeof p.offsetPrincipal === "object" ? p.offsetPrincipal : null;
  const dx = o && Number.isFinite(Number(o.dx)) ? r3(o.dx) : 0;
  const dy = o && Number.isFinite(Number(o.dy)) ? r3(o.dy) : 0;
  return { dx, dy };
}

export function definirOffsetPrincipalPoste(p, dx, dy) {
  if (!p) return { dx: 0, dy: 0 };
  const nx = Number.isFinite(Number(dx)) ? r3(dx) : 0;
  const ny = Number.isFinite(Number(dy)) ? r3(dy) : 0;
  if (Math.abs(nx) < 1e-9 && Math.abs(ny) < 1e-9) delete p.offsetPrincipal;
  else p.offsetPrincipal = { dx: nx, dy: ny };
  return { dx: nx, dy: ny };
}

/* Posicao/rotacao no lado de cada poste: principal (indice 0) + adicionais.
   x/y sao absolutos no desenho; dx/dy sao relativos ao ponto de coordenada. */
export function posicoesPostes(p) {
  if (!p) return [];
  const baseX = Number(p.x) || 0, baseY = Number(p.y) || 0;
  const rotP = Number.isFinite(Number(p.rotacao)) ? Number(p.rotacao) : 0;
  const qtd = quantidadePostesDe(p);
  const off = offsetPrincipalDe(p);
  const out = [{ x: r3(baseX + off.dx), y: r3(baseY + off.dy), rot: rotP, dx: off.dx, dy: off.dy, principal: true, indice: 0 }];
  const extras = postesExtrasDe(p);
  for (let i = 1; i < qtd; i++) {
    const e = extras[i - 1] && typeof extras[i - 1] === "object" ? extras[i - 1] : {};
    const dx = Number.isFinite(Number(e.dx)) ? r3(e.dx) : 0;
    const dy = Number.isFinite(Number(e.dy)) ? r3(e.dy) : 0;
    const rot = e.rot != null && Number.isFinite(Number(e.rot)) ? Number(e.rot) : rotP;
    out.push({
      x: r3(baseX + dx), y: r3(baseY + dy), rot, dx, dy,
      principal: false, indice: i,
    });
  }
  return out;
}

/* Posicao padrao de um poste adicional: lado a lado, perpendicular a rotacao
   do poste principal (eixo Y local). O usuario pode ajustar X/Y e rotacao. */
export function extraPostePadrao(p, indice) {
  const rotP = Number(p && p.rotacao) || 0;
  const rad = (rotP * Math.PI) / 180;
  const passo = PASSO_POSTE_EXTRA * Math.max(1, Number(indice) || 1);
  return {
    rot: normRot(rotP),
    dx: r3(-Math.sin(rad) * passo),
    dy: r3(Math.cos(rad) * passo),
  };
}

/* Garante p.postesExtras com quantidade-1 itens (sem perder os existentes).
   Com 1 poste o principal fica no ponto de coordenada (sem offset). */
export function normalizarPostesExtras(p, quantidade) {
  if (!p) return [];
  const q = normalizarQuantidadePostes(quantidade !== undefined ? quantidade : p.quantidadePostes);
  const antigos = postesExtrasDe(p);
  const extras = [];
  for (let i = 1; i < q; i++) {
    const e = antigos[i - 1];
    if (e && typeof e === "object") {
      const padraoRot = Number.isFinite(Number(p.rotacao)) ? Number(p.rotacao) : 0;
      const rot = e.rot != null && Number.isFinite(Number(e.rot)) ? normRot(e.rot) : normRot(padraoRot);
      const dx = Number.isFinite(Number(e.dx)) ? r3(e.dx) : 0;
      const dy = Number.isFinite(Number(e.dy)) ? r3(e.dy) : 0;
      extras.push({ rot, dx, dy });
    } else {
      extras.push(extraPostePadrao(p, i));
    }
  }
  const off = offsetPrincipalDe(p);
  if (Math.abs(off.dx) > 1e-9 || Math.abs(off.dy) > 1e-9) p.offsetPrincipal = { dx: off.dx, dy: off.dy };
  else delete p.offsetPrincipal;
  p.quantidadePostes = q;
  if (q > 1) p.postesExtras = extras;
  else delete p.postesExtras;
  return extras;
}

export function definirQuantidadePostes(p, quantidade) {
  return normalizarPostesExtras(p, quantidade);
}

/* Distribui os postes em torno do ponto de coordenada (p.x,p.y), mantendo o
   ponto no meio do conjunto. eixo: "vertical" (um acima/abaixo do outro) ou
   "horizontal" (lado a lado). Preserva as rotacoes proprias e o afastamento
   atual entre os postes (ou o passo padrao). */
export function centralizarPostesNoPonto(p, eixo = "vertical") {
  if (!p) return [];
  const q = quantidadePostesDe(p);
  if (q < 2) return posicoesPostes(p);
  const pos = posicoesPostes(p);
  const horizontal = String(eixo || "").toLowerCase().startsWith("h");
  let passo = Math.hypot(pos[q - 1].x - pos[0].x, pos[q - 1].y - pos[0].y) / (q - 1);
  if (!Number.isFinite(passo) || passo < 0.05) passo = PASSO_POSTE_EXTRA;
  const total = passo * (q - 1);
  const antigos = postesExtrasDe(p);
  const extras = [];
  for (let i = 0; i < q; i++) {
    const d = r3(i * passo - total / 2);
    const dx = horizontal ? d : 0;
    const dy = horizontal ? 0 : d;
    if (i === 0) {
      if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) delete p.offsetPrincipal;
      else p.offsetPrincipal = { dx, dy };
    } else {
      const antigo = antigos[i - 1] || {};
      const rot = antigo && antigo.rot != null && Number.isFinite(Number(antigo.rot))
        ? Number(antigo.rot) : (Number(p.rotacao) || 0);
      extras.push({ rot: normRot(rot), dx, dy });
    }
  }
  p.quantidadePostes = q;
  p.postesExtras = extras;
  normalizarPostesExtras(p, q);
  return posicoesPostes(p);
}

/* Codigo exibido na anotacao: "2 12600D" quando ha 2 postes. */
export function codigoAnotacaoPoste(p) {
  if (!p) return "";
  const q = quantidadePostesDe(p);
  const cod = String(p.codigoDescricao == null ? "" : p.codigoDescricao).trim();
  if (q <= 1 || !cod) return cod;
  if (new RegExp("^" + q + "\\s+").test(cod)) return cod;
  return q + " " + cod;
}

/* Serializacao compacta para XDATA. */
export function serializarPostesExtrasXdata(p) {
  const pos = posicoesPostes(p).slice(1);
  return pos.map((e) => `${e.rot.toFixed(4)},${e.dx.toFixed(4)},${e.dy.toFixed(4)}`).join(";");
}

export function parsePostesExtrasXdata(txt) {
  const out = [];
  for (const parte of String(txt || "").split(";")) {
    const bruto = String(parte || "").trim();
    if (!bruto) continue;
    const nums = bruto.split(",").map((x) => Number(String(x).trim()));
    if (nums.length < 3 || !nums.every((n) => Number.isFinite(n))) continue;
    out.push({ rot: normRot(nums[0]), dx: r3(nums[1]), dy: r3(nums[2]) });
  }
  return out;
}

export function serializarOffsetPrincipalXdata(p) {
  const off = offsetPrincipalDe(p);
  return `${off.dx.toFixed(4)},${off.dy.toFixed(4)}`;
}

export function parseOffsetPrincipalXdata(txt) {
  const nums = String(txt || "").split(",").map((x) => Number(String(x).trim()));
  if (nums.length < 2 || !Number.isFinite(nums[0]) || !Number.isFinite(nums[1])) return { dx: 0, dy: 0 };
  return { dx: r3(nums[0]), dy: r3(nums[1]) };
}
