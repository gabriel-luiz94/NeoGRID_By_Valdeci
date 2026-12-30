/* Perfis embutidos do NeoCAD.
   O perfil ativo e uma configuracao GLOBAL do aplicativo (nao por projeto):
   define blocos, regras de chamada, anotacoes, cabos, cards e padronizacao.
   Os perfis oficiais sao embutidos no codigo; o editor visual gera rascunho
   local e codigo para ser embutido em um novo build. */

const LS_ATIVO = "neogrid_perfil_ativo_global";
const LS_DRAFT = "neogrid_perfil_rascunho_v1";

function copiar(v) {
  try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
}

export const PERFIL_NEOENERGIA = {
  schemaVersao: 1,
  id: "neoenergia",
  nome: "Neoenergia",
  empresa: "Neoenergia Pernambuco",
  versao: "1.0.0",
  embutido: true,
  descricao: "Padrão Neoenergia / CadSuite: blocos POSTE_*, estruturas por sufixo I/E/R/S, anotações com bolha e linha-guia, catálogo de cabos CadSuite.",
  blocos: {
    regrasChamada: [
      { id: "atrint", padrao: "ATRINT", modo: "prefixo", familia: "ATR", descricao: "ATRINT* (ex.: ATRINT-EQ, ATRINT-BT) → família ATR" },
      { id: "atrext", padrao: "ATREXT", modo: "prefixo", familia: "ATR", descricao: "ATREXT* → família ATR" },
      { id: "atr", padrao: "ATR", modo: "prefixo", familia: "ATR", descricao: "ATR* → família ATR (acessório, igual CadSuite)" },
      { id: "pr", padrao: "PR", modo: "igual", familia: "PR", descricao: "PR → família PR (para-raios)" },
      { id: "pr-prefixo", padrao: "PR-", modo: "prefixo", familia: "PR", descricao: "PR-* → família PR" },
      { id: "pr-espaco", padrao: "^PR\\s", modo: "regex", familia: "PR", descricao: "PR ... → família PR" },
      { id: "pr-sufixo", padrao: "* PR", modo: "curinga", familia: "PR", descricao: "* PR (ex.: CE2 PR) → família PR" },
    ],
    aliasesPadronizacao: [],
  },
  anotacoes: {
    poste: {
      mostrarGuia: true, mostrarBolha: true, mostrarRotulo: true, mostrarCodigo: true, mostrarEstruturas: true,
      mostrarBarramento: true, mostrarRamais: true, mostrarRealoca: true, mostrarRiscos: true,
      mostrarSubdivisor: true, escalaTexto: 1, alturaTexto: 1.3, corGuia: 7, corTexto: 7,
      corRamais: 3, corRotulo: 5, corRisco: 1, afastamentoGuia: 4,
    },
    cabo: {
      mostrarGuia: true, mostrarGuiaAntiga: true, mostrarBolha: true, mostrarMetragem: true,
      escalaTexto: 1, alturaTexto: 1.3, afastamentoGuia: 4,
    },
    cerca: { mostrarGuia: false, mostrarBolha: true },
  },
  cabos: {
    padronizacaoUsuario: [],
    cabosExtras: [],
  },
  estruturas: {
    aliases: {},
  },
  cards: {
    poste: { minimalista: true, campos: [], acoes: [], ocultarCampos: [] },
    cabo: { minimalista: true, campos: [], acoes: [], ocultarCampos: [] },
  },
  padronizacao: {
    cabos: true, estruturas: true, anotacoes: true, blocos: true,
    blocosNaoMapeados: "manter",
  },
  funcoes: [],
};

export const PERFIS_EMBUTIDOS = [PERFIL_NEOENERGIA];

function storage() {
  try { if (typeof localStorage !== "undefined" && localStorage) return localStorage; } catch (e) { /* */ }
  return null;
}

function embutidoPorId(id) {
  return PERFIS_EMBUTIDOS.find((p) => p.id === id) || null;
}

function carregarAtivo() {
  const st = storage();
  let ativoId = PERFIL_NEOENERGIA.id;
  try {
    const salvoId = st ? st.getItem(LS_ATIVO) : "";
    if (salvoId && embutidoPorId(salvoId)) ativoId = salvoId;
  } catch (e) { /* */ }
  const base = copiar(embutidoPorId(ativoId) || PERFIL_NEOENERGIA);
  try {
    const bruto = st ? st.getItem(LS_DRAFT) : "";
    if (bruto) {
      const draft = JSON.parse(bruto);
      if (draft && draft.id === ativoId && draft.perfil && typeof draft.perfil === "object") {
        return normalizarPerfil(Object.assign({}, base, draft.perfil));
      }
    }
  } catch (e) { /* */ }
  return normalizarPerfil(base);
}

function normalizarPerfil(p) {
  const base = copiar(PERFIL_NEOENERGIA);
  const out = Object.assign({}, base, p || {});
  out.blocos = Object.assign({}, base.blocos, out.blocos || {});
  if (!Array.isArray(out.blocos.regrasChamada)) out.blocos.regrasChamada = [];
  if (!Array.isArray(out.blocos.aliasesPadronizacao)) out.blocos.aliasesPadronizacao = [];
  out.anotacoes = Object.assign({}, base.anotacoes, out.anotacoes || {});
  out.anotacoes.poste = Object.assign({}, base.anotacoes.poste, out.anotacoes.poste || {});
  out.anotacoes.cabo = Object.assign({}, base.anotacoes.cabo, out.anotacoes.cabo || {});
  out.anotacoes.cerca = Object.assign({}, base.anotacoes.cerca, out.anotacoes.cerca || {});
  out.cabos = Object.assign({}, base.cabos, out.cabos || {});
  if (!Array.isArray(out.cabos.padronizacaoUsuario)) out.cabos.padronizacaoUsuario = [];
  if (!Array.isArray(out.cabos.cabosExtras)) out.cabos.cabosExtras = [];
  out.estruturas = Object.assign({}, base.estruturas, out.estruturas || {});
  out.estruturas.aliases = Object.assign({}, base.estruturas.aliases, out.estruturas.aliases || {});
  out.cards = Object.assign({}, base.cards, out.cards || {});
  for (const k of ["poste", "cabo"]) {
    out.cards[k] = Object.assign({ minimalista: true, campos: [], acoes: [], ocultarCampos: [] }, base.cards[k], out.cards[k] || {});
    if (!Array.isArray(out.cards[k].campos)) out.cards[k].campos = [];
    if (!Array.isArray(out.cards[k].acoes)) out.cards[k].acoes = [];
    if (!Array.isArray(out.cards[k].ocultarCampos)) out.cards[k].ocultarCampos = [];
  }
  out.padronizacao = Object.assign({}, base.padronizacao, out.padronizacao || {});
  if (!Array.isArray(out.funcoes)) out.funcoes = [];
  return out;
}

let _ativo = carregarAtivo();
const _ouvintes = new Set();

function notificar(motivo) {
  const p = _ativo;
  for (const fn of Array.from(_ouvintes)) {
    try { fn(p, motivo || ""); } catch (e) { /* */ }
  }
}

export function registrarOuvintePerfil(fn) {
  if (typeof fn !== "function") return () => {};
  _ouvintes.add(fn);
  return () => _ouvintes.delete(fn);
}

export function perfilAtivo() { return _ativo; }
export function perfisEmbutidos() { return PERFIS_EMBUTIDOS.map((p) => copiar(p)); }
export function perfilEmbutido(id) { return copiar(embutidoPorId(id || _ativo.id) || PERFIL_NEOENERGIA); }

export function definirPerfilAtivo(id) {
  const emb = embutidoPorId(id);
  if (!emb) return false;
  const st = storage();
  try { if (st) st.setItem(LS_ATIVO, id); } catch (e) { /* */ }
  try { if (st) st.removeItem(LS_DRAFT); } catch (e) { /* */ }
  _ativo = normalizarPerfil(copiar(emb));
  notificar("trocar");
  return true;
}

export function perfilTemRascunho() {
  try {
    const st = storage();
    const bruto = st ? st.getItem(LS_DRAFT) : "";
    if (!bruto) return false;
    const d = JSON.parse(bruto);
    return !!(d && d.id === _ativo.id && d.perfil);
  } catch (e) { return false; }
}

export function salvarRascunhoPerfil() {
  const st = storage();
  try {
    if (st) st.setItem(LS_DRAFT, JSON.stringify({ id: _ativo.id, salvoEm: new Date().toISOString(), perfil: _ativo }));
  } catch (e) { /* */ }
}

export function atualizarPerfil(fn, opts = {}) {
  if (typeof fn !== "function") return;
  fn(_ativo);
  _ativo = normalizarPerfil(_ativo);
  if (opts.salvar !== false) salvarRascunhoPerfil();
  notificar(opts.motivo || "editar");
}

export function substituirPerfil(dados) {
  _ativo = normalizarPerfil(Object.assign({}, _ativo, dados || {}, { id: _ativo.id, embutido: true }));
  salvarRascunhoPerfil();
  notificar("substituir");
}

export function restaurarPerfilEmbutido() {
  const emb = embutidoPorId(_ativo.id) || PERFIL_NEOENERGIA;
  _ativo = normalizarPerfil(copiar(emb));
  try { const st = storage(); if (st) st.removeItem(LS_DRAFT); } catch (e) { /* */ }
  notificar("restaurar");
  return _ativo;
}

/* ------------------------------------------------------ blocos / regras --- */
export function normalizarTextoRegra(v) {
  return String(v == null ? "" : v).toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}

export function regraCombina(regra, codigo) {
  if (!regra) return false;
  const alvo = normalizarTextoRegra(codigo);
  const pad = normalizarTextoRegra(regra.padrao);
  if (!alvo || !pad) return false;
  const modo = String(regra.modo || "contem").toLowerCase();
  if (modo === "igual") return alvo === pad;
  if (modo === "prefixo" || modo === "startswith") return alvo.startsWith(pad);
  if (modo === "curinga" || modo === "wildcard" || modo === "glob") {
    const rx = new RegExp("^" + pad.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
    return rx.test(alvo);
  }
  if (modo === "regex") {
    try { return new RegExp(String(regra.padrao || ""), "i").test(String(codigo || "")); } catch (e) { return false; }
  }
  return alvo.includes(pad);
}

export function regrasChamadaAtivas() {
  return Array.isArray(_ativo.blocos && _ativo.blocos.regrasChamada) ? _ativo.blocos.regrasChamada : [];
}

export function resolverRegraChamada(codigoEstrutura, operacao) {
  const op = normalizarTextoRegra(operacao);
  const regras = regrasChamadaAtivas().filter((r) => {
    if (!r || !r.familia || !r.padrao) return false;
    const ops = Array.isArray(r.operacoes) ? r.operacoes : [];
    if (!ops.length) return true;
    return ops.some((o) => normalizarTextoRegra(o) === op);
  });
  // Mais especifico primeiro: modo igual > prefixo/curinga > contem; depois padrao mais longo.
  const peso = (r) => {
    const m = String(r.modo || "contem").toLowerCase();
    return (m === "igual" ? 300 : (m === "prefixo" || m === "curinga" || m === "glob" || m === "wildcard" ? 200 : 100)) + String(r.padrao || "").length;
  };
  regras.sort((a, b) => peso(b) - peso(a));
  for (const r of regras) {
    if (regraCombina(r, codigoEstrutura)) return r;
  }
  return null;
}

/* ---------------------------------------------------- padronizacao cabos -- */
export function chavePadronizacaoCabo(rede, condutor, fases) {
  const n = normalizarTextoRegra;
  return n(rede) + "|" + n(condutor) + "|" + n(fases || "");
}

export function padronizacaoCaboUsuario(condutor, rede, fases) {
  const lista = _ativo.cabos && Array.isArray(_ativo.cabos.padronizacaoUsuario) ? _ativo.cabos.padronizacaoUsuario : [];
  const c = normalizarTextoRegra(condutor);
  if (!c) return null;
  const r = normalizarTextoRegra(rede);
  const f = normalizarTextoRegra(fases || "");
  const achou = lista.find((x) => {
    if (!x || !x.descricao) return false;
    if (normalizarTextoRegra(x.rede || "") && normalizarTextoRegra(x.rede) !== r) return false;
    if (normalizarTextoRegra(x.condutor || "") !== c) return false;
    const xf = normalizarTextoRegra(x.fases || "");
    return !xf || xf === f || !f;
  });
  return achou ? { descricao: String(achou.descricao), mapeamento: "personalizado" } : null;
}

export function salvarPadronizacaoCabo({ rede, condutor, fases, descricao }) {
  const cond = String(condutor || "").trim();
  const desc = String(descricao || "").trim();
  if (!cond || !desc) return false;
  atualizarPerfil((p) => {
    const chave = chavePadronizacaoCabo(rede, cond, fases);
    const lista = p.cabos.padronizacaoUsuario.filter((x) => chavePadronizacaoCabo(x.rede, x.condutor, x.fases) !== chave);
    lista.push({ rede: String(rede || "").toUpperCase(), condutor: cond, fases: String(fases || "").trim(), descricao: desc });
    p.cabos.padronizacaoUsuario = lista;
  }, { motivo: "padronizacao" });
  return true;
}

/* -------------------------------------------------------------- exportar -- */
export function exportarPerfilJson() {
  return JSON.stringify(_ativo, null, 2);
}

export function exportarCodigoPerfil() {
  const p = copiar(_ativo);
  p.embutido = true;
  const nomeVar = "PERFIL_" + String(p.nome || p.id).toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const nomeArq = "perfil-" + String(p.id || "custom").toLowerCase().replace(/[^a-z0-9]+/g, "-") + ".js";
  const codigo = `/* Perfil embutido gerado pelo NeoGrid — ${p.nome} v${p.versao || "1.0.0"}
   Embuta este modulo em PERFIS_EMBUTIDOS (src/js/modules/eproject/perfil.js)
   para disponibilizar o perfil globalmente no NeoCAD. */
export const ${nomeVar} = ${JSON.stringify(p, null, 2)};

export default ${nomeVar};
`;
  return { nomeArquivo: nomeArq, conteudo: codigo, nomeVariavel: nomeVar };
}

export function _resetarPerfilParaTestes() {
  _ativo = normalizarPerfil(copiar(PERFIL_NEOENERGIA));
  _ouvintes.clear();
}
