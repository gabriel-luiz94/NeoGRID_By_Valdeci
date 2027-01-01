/* Base de conhecimento local (RAG): documentos do usuario, catalogo,
   biblioteca de blocos e um retrato do projeto atual. A busca e local,
   lexical com normalizacao e expansao por sinonimos do dominio. */

function normalizar(s) {
  return String(s == null ? "" : s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
const STOP = new Set("a o e de da do das dos em no na nos nas um uma para por com sem que se ao aos as os como qual quais sobre entre mais menos muito pouco ja nao sim ou e".split(" "));
const SINONIMOS = {
  poste: ["torre", "estrutura", "cruzeta"], torre: ["poste"],
  cabo: ["condutor", "trecho", "rede"], condutor: ["cabo", "fio"],
  trecho: ["cabo", "vao", "lance"], vao: ["trecho", "lance"],
  anotacao: ["texto", "rotulo", "legenda"], texto: ["anotacao", "rotulo"],
  camada: ["layer"], layer: ["camada"], bloco: ["simbolo", "biblioteca"],
  padrao: ["norma", "regra", "perfil"], norma: ["padrao", "regra"],
  cliente: ["concessionaria", "empresa"], concessionaria: ["cliente", "distribuidora"],
  estrutura: ["cruzeta", "suporte", "poste"], esforco: ["carga", "tracao"],
  material: ["concreto", "madeira", "ferro", "fibra"], metragem: ["comprimento", "distancia"],
  aterramento: ["terra", "malha"], seccionamento: ["chave", "seccionalizador"],
  realocar: ["remover", "substituir"], remover: ["retirar"],
};
const TOKEN_RE = /[a-z0-9]+/g;

export function tokensBusca(texto) {
  const out = [];
  const base = normalizar(texto).match(TOKEN_RE) || [];
  for (const t of base) {
    if (t.length < 2 || STOP.has(t)) continue;
    if (!out.includes(t)) out.push(t);
    for (const s of (SINONIMOS[t] || [])) if (!out.includes(s)) out.push(s);
  }
  return out;
}
export function quebrarTextoEmChunks(texto, max = 900) {
  const s = String(texto == null ? "" : texto).replace(/\r\n/g, "\n").trim();
  if (!s) return [];
  const paras = s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  for (const p of paras) {
    if (p.length <= max) { chunks.push(p); continue; }
    // Divide por linhas e, se necessario, por palavras.
    let atual = "";
    for (const linha of p.split(/\n/)) {
      const parte = (atual ? atual + "\n" : "") + linha;
      if (parte.length <= max) { atual = parte; continue; }
      if (atual) { chunks.push(atual); atual = ""; }
      let resto = linha;
      while (resto.length > max) {
        let corte = resto.lastIndexOf(" ", max);
        if (corte < max * 0.5) corte = max;
        chunks.push(resto.slice(0, corte).trim());
        resto = resto.slice(corte).trim();
      }
      if (resto) atual = resto;
    }
    if (atual) chunks.push(atual);
  }
  return chunks;
}
function pontuar(tokens, texto, titulo) {
  if (!tokens.length) return 0;
  const corpo = normalizar(texto);
  const tit = normalizar(titulo || "");
  let score = 0;
  for (const t of tokens) {
    const re = new RegExp("(^|[^a-z0-9])" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^a-z0-9])", "g");
    const n = (corpo.match(re) || []).length;
    if (n) score += 1 + Math.log(1 + n) * 0.6;
    if (tit.includes(t)) score += 1.2;
  }
  // Bonus por pares de termos proximos (aproximacao de frase).
  if (tokens.length > 1) {
    const toksCorpo = corpo.match(TOKEN_RE) || [];
    const set = new Set(tokens);
    for (let i = 0; i + 1 < toksCorpo.length; i++) {
      if (set.has(toksCorpo[i]) && set.has(toksCorpo[i + 1])) score += 0.5;
    }
  }
  return score / Math.sqrt(Math.max(60, texto.length) / 300);
}
function trecho(texto, tokens, max = 420) {
  const s = String(texto || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const n = normalizar(s);
  let pos = -1;
  for (const t of tokens) { const i = n.indexOf(t); if (i >= 0 && (pos < 0 || i < pos)) pos = i; }
  if (pos < 0) return s.slice(0, max) + "…";
  const ini = Math.max(0, pos - 120);
  return (ini > 0 ? "…" : "") + s.slice(ini, ini + max) + (ini + max < s.length ? "…" : "");
}

export function buscarConhecimento(docs, consulta, opts = {}) {
  const tokens = tokensBusca(consulta);
  const limite = Math.max(1, Math.min(30, Number(opts.limite) || 6));
  if (!tokens.length) return { ok: false, erro: "Informe os termos da busca.", resultados: [] };
  const resultados = [];
  let totalChunks = 0;
  for (const doc of docs || []) {
    if (!doc || !doc.texto) continue;
    const nome = String(doc.nome || doc.id || "documento");
    const tipo = String(doc.tipo || "documento");
    const chunks = quebrarTextoEmChunks(doc.texto, Number(opts.tamanhoChunk) || 900);
    totalChunks += chunks.length;
    for (let i = 0; i < chunks.length; i++) {
      const sc = pontuar(tokens, chunks[i], nome);
      if (sc <= 0) continue;
      resultados.push({
        fonte: nome, tipo, chunk: i + 1, score: Math.round(sc * 1000) / 1000,
        trecho: trecho(chunks[i], tokens),
      });
    }
  }
  resultados.sort((a, b) => b.score - a.score || a.fonte.localeCompare(b.fonte));
  return { ok: true, consulta, termos: tokens, totalChunks, total: resultados.length, resultados: resultados.slice(0, limite) };
}

export function documentosDoProjeto(projeto, estruturas, blocos) {
  const docs = [];
  if (projeto) {
    const postes = (projeto.postes || []).map((p) => {
      const est = [].concat(p.estruturasManter || [], p.estruturasInstalar || [], p.estruturasRemover || [],
        p.estruturasRealoca || [], p.estruturasRealocarRemover || []).filter(Boolean).join(", ");
      return `${p.id || "P" + p.numero}: operação ${p.operacao || ""}, tipo ${p.tipo || ""}, altura ${p.altura || ""}, esforço ${p.esforcoTxt || p.esforco || ""}, código ${p.codigoDescricao || ""}, estruturas ${est || "nenhuma"}, barramento ${p.baterramento || "nenhum"}, ramais ${p.ramais || "nenhum"}.`;
    }).join("\n");
    if (postes) docs.push({ nome: "Projeto atual — postes", tipo: "projeto", texto: postes });
    const trechos = (projeto.trechos || []).map((t) => `${t.id || (t.rede + ":P" + t.origem + "-P" + t.destino)}: rede ${t.rede || ""}, operação ${t.operacao || ""}, condutor ${t.condutor || ""}, descrição ${t.descricao || ""}, metragem ${t.metragem ?? "sem metragem"}, origem P${t.origem ?? "?"}, destino P${t.destino ?? "?"}.`).join("\n");
    if (trechos) docs.push({ nome: "Projeto atual — cabos", tipo: "projeto", texto: trechos });
    const camadas = Object.entries(projeto.camadasOrigem || {}).map(([n, inf]) => `Camada ${n}: cor ${inf.cor ?? 7}, linetype ${inf.lt || "CONTINUOUS"}, lineweight ${inf.lw ?? "padrão"}, ${inf.on === false ? "oculta" : "visível"}.`).join("\n");
    if (camadas) docs.push({ nome: "Projeto atual — camadas", tipo: "projeto", texto: camadas });
    if (Array.isArray(projeto.imagensGeo) && projeto.imagensGeo.length) {
      docs.push({ nome: "Projeto atual — imagens georreferenciadas", tipo: "projeto", texto: projeto.imagensGeo.map((im) => `Imagem ${im.nome || im.id}: ${im.width || "?"}x${im.height || "?"} px, opacidade ${im.opacidade ?? 0.55}.`).join("\n") });
    }
  }
  const est = (Array.isArray(estruturas) ? estruturas : []).map((e) => {
    if (Array.isArray(e)) return `${e[0] || ""}: ${e[1] || ""} ${e[2] || ""}`;
    if (typeof e === "string") return e;
    return `${e.codigo || e.id || ""}: ${e.nome || ""} ${e.contexto || e.descricao || ""}`;
  }).filter(Boolean).join("\n");
  if (est) docs.push({ nome: "Catálogo de estruturas", tipo: "catalogo", texto: est });
  const bl = (Array.isArray(blocos) ? blocos : []).map((b) => typeof b === "string" ? b : `${b.nome || b.id || ""} — usos: ${b.usos ?? 0}, origem: ${b.origem || "projeto"}`).filter(Boolean).join("\n");
  if (bl) docs.push({ nome: "Blocos do projeto", tipo: "biblioteca", texto: bl });
  return docs;
}
