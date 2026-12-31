/* Deteccao das amarracoes (postes onde termina o vao regulador) por rede.
   - O vao regulador de um poste e delimitado pelas amarracoes/fins de cada
     lado, tanto na rede MT quanto na BT (quando existirem).
   - Um poste e limite do vao quando tem estrutura de amarracao/fim da rede
     (N3/N4/CE... no MT; FLAB/FLB/SDB... no BT) ou quando a rede termina ou
     se ramifica nele (grau diferente de 2).
   - O resultado alimenta o calculo por poste no backend (Rust), que monta os
     caminhos do poste alvo ate cada amarracao e calcula o VR5 por rede. */

const ESTRUTURA_MT_LIMITE = /^(?:N3|N4|B3|B4|CE2|CE3|CE4|CEJ2)/i;
const ESTRUTURA_BT_LIMITE = /^(?:FLAB|FLB|SDB|SDA|SPB|SAB|CAB|IBI|LCM|IT|IM)/i;

function redeCanonica(rede) {
  return String(rede || "").trim().toUpperCase() === "BT" ? "BT" : "MT";
}

function trechoAtivo(t) {
  if (!t || typeof t !== "object") return false;
  const op = String(t.operacao || "").trim().toUpperCase();
  if (op.includes("REMOV")) return false;
  const a = Number(t.origem), b = Number(t.destino);
  return Number.isInteger(a) && Number.isInteger(b) && a > 0 && b > 0 && a !== b;
}

function redeDoTrecho(t) {
  const r = String(t && t.rede || "").trim().toUpperCase();
  return r === "BT" ? "BT" : (r === "MT" ? "MT" : "");
}

export function mapaPostes(projeto) {
  const mapa = new Map();
  for (const p of (projeto && projeto.postes) || []) {
    const n = Number(p && p.numero);
    if (Number.isInteger(n) && n > 0) mapa.set(n, p);
  }
  return mapa;
}

export function grafoDaRede(projeto, rede) {
  const alvo = redeCanonica(rede);
  const adj = new Map();
  for (const t of (projeto && projeto.trechos) || []) {
    if (!trechoAtivo(t) || redeDoTrecho(t) !== alvo) continue;
    const a = Number(t.origem), b = Number(t.destino);
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a).add(b);
    adj.get(b).add(a);
  }
  return adj;
}

export function redesDoPoste(projeto, numero) {
  const n = Number(numero);
  return {
    mt: grafoDaRede(projeto, "MT").has(n),
    bt: grafoDaRede(projeto, "BT").has(n),
  };
}

export function estruturasDoPoste(p) {
  const out = [];
  for (const campo of ["estruturasManter", "estruturasInstalar", "estruturasRemover"]) {
    for (const item of (p && Array.isArray(p[campo]) ? p[campo] : [])) {
      const t = String(item || "").trim();
      if (t) out.push(t);
    }
  }
  return out;
}

export function ehEstruturaAmarracao(p, rede) {
  const re = redeCanonica(rede) === "BT" ? ESTRUTURA_BT_LIMITE : ESTRUTURA_MT_LIMITE;
  return estruturasDoPoste(p).some((c) => re.test(c));
}

function ehLimiteRede(p, numero, adj, rede) {
  if (!adj.has(numero)) return false;
  const grau = (adj.get(numero) || new Set()).size;
  if (grau !== 2) return true;
  return ehEstruturaAmarracao(p, rede);
}

/* Amarracoes que delimitam o vao do poste alvo na rede informada.
   Segue cada ramo a partir do alvo ate o primeiro poste de amarracao/fim. */
export function detectarAmarracoesRede(projeto, alvo, rede) {
  const alvoN = Number(alvo);
  const redeC = redeCanonica(rede);
  const adj = grafoDaRede(projeto, redeC);
  if (!adj.has(alvoN)) return [];
  const postes = mapaPostes(projeto);
  const limites = new Set();
  const visitados = new Set();
  for (const primeiro of Array.from(adj.get(alvoN) || [])) {
    let anterior = alvoN;
    let atual = primeiro;
    let guard = 0;
    while (atual != null && !visitados.has(atual) && guard++ < 10000) {
      const chave = anterior + ":" + atual;
      if (visitados.has(chave)) break;
      visitados.add(chave);
      visitados.add(atual);
      const p = postes.get(atual);
      if (ehLimiteRede(p, atual, adj, redeC)) {
        if (atual !== alvoN) limites.add(atual);
        break;
      }
      const vizinhos = Array.from(adj.get(atual) || []).filter((x) => x !== anterior);
      if (!vizinhos.length) {
        if (atual !== alvoN) limites.add(atual);
        break;
      }
      // Em um caminho de grau 2 ha um unico proximo; se houver mais de um,
      // o poste tambem e limite (derivacao) e a busca para nele.
      if (vizinhos.length > 1) {
        if (atual !== alvoN) limites.add(atual);
        break;
      }
      anterior = atual;
      atual = vizinhos[0];
    }
  }
  return Array.from(limites).sort((a, b) => a - b);
}

export function detectarAmarracoesPoste(projeto, alvo) {
  return {
    mt: detectarAmarracoesRede(projeto, alvo, "MT"),
    bt: detectarAmarracoesRede(projeto, alvo, "BT"),
  };
}
