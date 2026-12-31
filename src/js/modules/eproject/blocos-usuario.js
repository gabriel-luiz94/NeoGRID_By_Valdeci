/* Biblioteca de blocos do NeoGrid (padrao CadSuite + usuario).
   - Blocos importados de DXF ficam embutidos (prims no canvas) e persistem
     em JSON na pasta do app (%LOCALAPPDATA%\NeoGrid\blocos no desktop; no
     navegador/preview usa localStorage).
   - Codigo de familia + sufixo por operacao, igual ao CadSuite:
     ATR/PR -> _I (Instalando/Substituindo/Realocando), _E (Existente/Manter),
     _R (Removendo). Simbolos soltos (generico) atendem qualquer operacao.
   - Precedencia: bloco do usuario prevalece sobre o padrao CadSuite.
   - Blocos ja vindos do DXF/DWG importado do projeto continuam dinamicos em
     S.projeto.blocosOriginais e nao sao alterados por esta biblioteca. */

import BLOCOS_CADSUITE from "./blocos-template.js";
import BLOCOS_ACESSORIOS_CADSUITE from "./blocos-acessorios-template.js";
import { bboxTextoPrim } from "./texto.js";
import { resolverRegraChamada, perfilAtivo } from "./perfil.js";

export const VERSAO_BLOCOS = 1;
export const CHAVE_STORAGE_BLOCOS = "neogrid_eproject_blocos_usuario";
export const SUFIXOS_OPERACAO = ["I", "E", "R", "S"];
export const NOMES_SUFIXO = {
  I: "Instalando",
  E: "Existente/Manter",
  R: "Removendo",
  S: "Substituindo",
};
/* Onde o bloco pode aparecer. Vazio = qualquer operacao/contexto. */
export const OPERACOES_BLOCO = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];
export const CONTEXTOS_BLOCO = [
  ["poste", "Poste"],
  ["estrutura", "Estrutura"],
  ["cabo", "Cabo"],
  ["cerca", "Cerca"],
  ["desenho", "Desenho livre"],
];

const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;
const upper = (v) => String(v == null ? "" : v).trim().toUpperCase();

/* --------------------------------------------------------------- estado --- */
const estado = {
  blocos: [],
  ocultos: new Set(),
  carregado: false,
  carregando: null,
  caminho: "",
  persistencia: "memoria",
  erro: "",
  rev: 0,
};
const ouvintes = new Set();

function notificar(detalhe) {
  estado.rev++;
  _cache = null;
  for (const fn of Array.from(ouvintes)) {
    try { fn(detalhe || { blocos: estado.blocos.length }); } catch (e) { /* ouvinte isolado */ }
  }
}

export function registrarOuvinteBlocos(fn) {
  if (typeof fn !== "function") return () => {};
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

export function estadoBibliotecaBlocos() {
  return {
    carregado: estado.carregado,
    total: estado.blocos.length,
    caminho: estado.caminho || "",
    persistencia: estado.persistencia,
    erro: estado.erro || "",
  };
}

/* -------------------------------------------------------- normalizacao ---- */
export function normalizarEscalaBloco(valor) {
  if (typeof valor === "number") return Number.isFinite(valor) && valor > 0 ? valor : 1;
  const s = String(valor == null ? "" : valor).trim().replace(",", ".");
  if (!s) return 1;
  if (s.includes(":")) {
    const partes = s.split(":");
    const a = Number(String(partes[0]).trim().replace(",", "."));
    const b = Number(String(partes[1] || "").trim().replace(",", "."));
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) return a / b;
    return 1;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function formatarEscalaBloco(valor) {
  const n = normalizarEscalaBloco(valor);
  if (Math.abs(n - 1) < 1e-9) return "1:1";
  if (n < 1) {
    const inv = 1 / n;
    const arred = Math.round(inv * 1000) / 1000;
    return "1:" + String(arred);
  }
  const arred = Math.round(n * 1000) / 1000;
  return String(arred);
}

/* Fator numérico amigável (ex.: 0,7) para exibir/editar escala de bloco. */
export function formatarFatorEscala(valor) {
  const n = normalizarEscalaBloco(valor);
  const r = Math.round(n * 10000) / 10000;
  return String(r).replace(".", ",");
}

export function derivarCodigoVariante(nome) {
  const base = String(nome || "").trim();
  const m = /^(.*?)[_\-\s]+(I|E|R|S)$/i.exec(base);
  if (m && m[1].trim()) {
    return { codigo: m[1].trim().toUpperCase(), variante: m[2].toUpperCase(), generico: false };
  }
  return { codigo: base.toUpperCase(), variante: "", generico: true };
}

export function sufixoOperacao(operacao) {
  const t = upper(operacao);
  if (!t) return "";
  if (SUFIXOS_OPERACAO.includes(t)) return t;
  if (t.includes("SUBSTITU")) return "S";
  if (t.includes("REMOV")) return "R";
  if (t.includes("MANTER") || t.includes("EXIST")) return "E";
  if (t.includes("REALOC")) return "I";
  if (t.includes("INSTAL")) return "I";
  return "";
}

export function operacaoCanonica(operacao) {
  const t = upper(operacao);
  if (!t) return "";
  if (OPERACOES_BLOCO.includes(t)) return t;
  if (t.includes("REALOC")) return "Realocando";
  if (t.includes("SUBSTITU")) return "Substituindo";
  if (t.includes("REMOV")) return "Removendo";
  if (t.includes("MANTER") || t.includes("EXIST")) return "Existente";
  if (t.includes("INSTAL")) return "Instalando";
  if (t === "I") return "Instalando";
  if (t === "E") return "Existente";
  if (t === "R") return "Removendo";
  if (t === "S") return "Substituindo";
  return "";
}

export function operacoesPadraoDaVariante(variante, generico) {
  if (generico || !variante) return [];
  if (variante === "I") return ["Instalando"];
  if (variante === "E") return ["Existente"];
  if (variante === "R") return ["Removendo"];
  if (variante === "S") return ["Substituindo"];
  return [];
}

export function contextosPadraoDoNome(nome) {
  const n = upper(nome);
  if (n.startsWith("POSTE_")) return ["poste"];
  if (n.startsWith("ATR_") || n.startsWith("SECC_")) return ["cerca"];
  if (n.startsWith("CABO_")) return ["cabo"];
  return [];
}

export function normalizarOperacoesBloco(lista) {
  const out = [];
  for (const item of Array.isArray(lista) ? lista : []) {
    const c = operacaoCanonica(item);
    if (c && OPERACOES_BLOCO.includes(c) && !out.includes(c)) out.push(c);
  }
  return out;
}

export function normalizarContextosBloco(lista) {
  const validos = new Map(CONTEXTOS_BLOCO.map((x) => [String(x[0]).toUpperCase(), x[0]]));
  const out = [];
  for (const item of Array.isArray(lista) ? lista : []) {
    const c = validos.get(upper(item));
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

export function blocoPermitidoNaOperacao(b, operacao) {
  if (!b) return false;
  const ops = Array.isArray(b.operacoes) ? b.operacoes : [];
  if (!ops.length) return true;
  const c = operacaoCanonica(operacao);
  if (!c) return true;
  return ops.includes(c);
}

export function descreverUsoBloco(b) {
  if (!b) return "";
  const ops = Array.isArray(b.operacoes) && b.operacoes.length ? b.operacoes.join(", ") : "Qualquer operação";
  const ctxs = Array.isArray(b.contextos) && b.contextos.length
    ? b.contextos.map((c) => (CONTEXTOS_BLOCO.find((x) => x[0] === c) || [c, c])[1]).join(", ")
    : "Qualquer contexto";
  return ops + " · " + ctxs;
}

export function normalizarPrimsBloco(prims) {
  const out = [];
  for (const pr of Array.isArray(prims) ? prims : []) {
    if (!pr || !pr.t) continue;
    if (pr.t === "poly") {
      const pts = [];
      for (const q of pr.pts || []) {
        const x = Number(q && q[0]), y = Number(q && q[1]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        pts.push([r4(x), r4(y)]);
      }
      if (pts.length < 2) continue;
      const np = Object.assign({}, pr, {
        t: "poly", pts, closed: !!pr.closed, fill: !!pr.fill,
      });
      delete np.runs;
      out.push(np);
    } else if (pr.t === "circle") {
      const cx = Number(pr.c && pr.c[0]), cy = Number(pr.c && pr.c[1]), r = Number(pr.r);
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(r) || r <= 0) continue;
      out.push(Object.assign({}, pr, { t: "circle", c: [r4(cx), r4(cy)], r: r4(r), fill: !!pr.fill }));
    } else if (pr.t === "point") {
      const x = Number(pr.p && pr.p[0]), y = Number(pr.p && pr.p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      out.push(Object.assign({}, pr, { t: "point", p: [r4(x), r4(y)] }));
    } else if (pr.t === "text") {
      const x = Number(pr.p && pr.p[0]), y = Number(pr.p && pr.p[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const txt = String(pr.txt == null ? "" : pr.txt);
      if (!txt) continue;
      const np = Object.assign({}, pr, {
        t: "text", p: [r4(x), r4(y)], h: Number(pr.h) > 0 ? r4(pr.h) : 0.5,
        rot: Number.isFinite(Number(pr.rot)) ? r4(Number(pr.rot)) : 0,
        txt, halign: pr.halign || "left", valign: pr.valign || "baseline",
        style: String(pr.style || "STANDARD").trim() || "STANDARD",
      });
      out.push(np);
    } else if (pr.t === "hatch") {
      const loops = [];
      for (const lp of pr.loops || []) {
        const pts = [];
        for (const q of lp || []) {
          const x = Number(q && q[0]), y = Number(q && q[1]);
          if (Number.isFinite(x) && Number.isFinite(y)) pts.push([r4(x), r4(y)]);
        }
        if (pts.length >= 3) loops.push(pts);
      }
      if (!loops.length) continue;
      const lines = (Array.isArray(pr.lines) ? pr.lines : []).map((ln) => ({
        angle: Number(ln && ln.angle) || 0,
        base: [r4(ln && ln.base && ln.base[0]), r4(ln && ln.base && ln.base[1])],
        offset: [r4(ln && ln.offset && ln.offset[0]), r4(ln && ln.offset && ln.offset[1])],
        dashes: Array.isArray(ln && ln.dashes) ? ln.dashes.map((d) => Number(d) || 0) : [],
      }));
      out.push(Object.assign({}, pr, {
        t: "hatch", loops, solid: !!pr.solid,
        angle: Number(pr.angle) || 0,
        scale: Number(pr.scale) > 0 ? Number(pr.scale) : 1,
        lines,
      }));
    }
    // viewport e outros tipos nao fazem parte da geometria do bloco.
  }
  return out;
}

export function bboxPrimsBloco(prims) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < x1) x1 = x; if (x > x2) x2 = x;
    if (y < y1) y1 = y; if (y > y2) y2 = y;
  };
  for (const pr of prims || []) {
    if (!pr) continue;
    if (pr.t === "poly") for (const q of pr.pts || []) add(q[0], q[1]);
    else if (pr.t === "circle") {
      add(pr.c[0] - pr.r, pr.c[1] - pr.r); add(pr.c[0] + pr.r, pr.c[1] + pr.r);
    } else if (pr.t === "point") add(pr.p[0], pr.p[1]);
    else if (pr.t === "text") {
      try {
        const bb = bboxTextoPrim(pr);
        add(bb.x1, bb.y1); add(bb.x2, bb.y2);
      } catch (e) { add(pr.p[0], pr.p[1]); }
    } else if (pr.t === "hatch") {
      for (const lp of pr.loops || []) for (const q of lp || []) add(q[0], q[1]);
    }
  }
  if (!Number.isFinite(x1)) return null;
  return [r4(x1), r4(y1), r4(x2), r4(y2)];
}

let seqId = 0;
function gerarIdBloco(nome) {
  seqId++;
  return "blk_" + Date.now().toString(36) + "_" + seqId.toString(36) + "_" + upper(nome).replace(/[^A-Z0-9]+/g, "").slice(0, 12);
}

/* Cria um bloco normalizado a partir de dados do DXF ou de edicao na UI. */
export function criarBlocoUsuario(dados) {
  const d = dados || {};
  const nome = String(d.nome || "").trim();
  if (!nome) return null;
  const derivado = derivarCodigoVariante(nome);
  let codigo = upper(d.codigo != null && String(d.codigo).trim() ? d.codigo : derivado.codigo);
  let variante = upper(d.variante || "");
  let generico;
  if (d.generico != null) generico = !!d.generico;
  else if (d.variante != null || d.codigo != null) generico = !variante;
  else generico = derivado.generico;
  if (generico) {
    variante = "";
  } else if (!SUFIXOS_OPERACAO.includes(variante)) {
    const dv = derivarCodigoVariante(codigo);
    if (dv.variante) { codigo = dv.codigo; variante = dv.variante; }
    else if (derivado.variante) { variante = derivado.variante; if (!codigo) codigo = derivado.codigo; }
    else generico = true;
  }
  if (!codigo) codigo = upper(nome);
  const prims = normalizarPrimsBloco(d.prims);
  const bbox = bboxPrimsBloco(prims);
  const agora = new Date().toISOString();
  const operacoes = d.operacoes != null
    ? normalizarOperacoesBloco(d.operacoes)
    : operacoesPadraoDaVariante(variante, generico);
  const contextos = d.contextos != null
    ? normalizarContextosBloco(d.contextos)
    : contextosPadraoDoNome(nome);
  return {
    id: String(d.id || gerarIdBloco(nome)),
    nome,
    codigo,
    familia: upper(d.familia || codigo) || codigo,
    variante,
    generico: !!generico,
    operacoes,
    contextos,
    escalaPadrao: normalizarEscalaBloco(d.escalaPadrao != null ? d.escalaPadrao : 1),
    camada: String(d.camada || "").trim(),
    linetype: upper(d.linetype || "CONTINUOUS") || "CONTINUOUS",
    bbox,
    origem: String(d.origem || "dxf"),
    arquivoOrigem: String(d.arquivoOrigem || ""),
    criadoEm: String(d.criadoEm || agora),
    atualizadoEm: agora,
    prims,
  };
}

function clonarBloco(b) {
  if (!b) return null;
  try { return JSON.parse(JSON.stringify(b)); } catch (e) { return Object.assign({}, b); }
}

/* ------------------------------------------------------- padrao CadSuite --- */
/* Blocos de acessorios ATR_* e PR_* (padrao CadSuite NeoEnergia): a variante
   sai da operacao do poste/campo, igual ao PosteCadService.BlocosAcessorios:
   _I (Instalando/Substituindo/Realocando), _E (Existente/Manter), _R
   (Removendo/retiradas). O CadSuite nao possui variantes _S. */
const BLOCOS_ESTRUTURA_CADSUITE = BLOCOS_ACESSORIOS_CADSUITE;
for (const [nome, def] of Object.entries(BLOCOS_ESTRUTURA_CADSUITE)) {
  if (!def.bbox) def.bbox = bboxPrimsBloco(normalizarPrimsBloco(def.prims));
}
const TODOS_BLOCOS_CADSUITE = Object.assign({}, BLOCOS_CADSUITE, BLOCOS_ESTRUTURA_CADSUITE);
const CADSUITE_BLOCOS = Object.entries(TODOS_BLOCOS_CADSUITE).map(([nome, def]) => {
  const dv = derivarCodigoVariante(nome);
  const prims = normalizarPrimsBloco((def && def.prims) || []);
  return {
    id: "cadsuite:" + nome,
    nome,
    codigo: dv.codigo,
    familia: dv.codigo,
    variante: dv.variante,
    generico: dv.generico,
    operacoes: (() => {
      const ops = operacoesPadraoDaVariante(dv.variante, dv.generico);
      // Realocando usa a mesma variante _I (Instalando): realocar = instalar em outro ponto.
      if (dv.variante === "I" && !ops.includes("Realocando")) return ops.concat(["Realocando"]);
      return ops;
    })(),
    contextos: contextosPadraoDoNome(nome),
    escalaPadrao: 1,
    camada: "0",
    linetype: "CONTINUOUS",
    bbox: (def && def.bbox) || bboxPrimsBloco(prims),
    origem: "cadSuite",
    arquivoOrigem: "MODELO-CADSUITE",
    criadoEm: "",
    atualizadoEm: "",
    prims,
  };
});
const CADSUITE_POR_NOME = new Map(CADSUITE_BLOCOS.map((b) => [upper(b.nome), b]));

export function listarBlocosCadSuite() {
  return CADSUITE_BLOCOS.map(clonarBloco);
}
export function blocoCadSuitePorNome(nome) {
  return CADSUITE_POR_NOME.get(upper(nome)) || null;
}

/* Mapa { nome: { prims, bbox, ... } } dos blocos CadSuite com os do usuario
   por cima (usado em S.projeto.blocosCadsuite para compatibilidade). */
export function mapaBlocosEfetivo() {
  const out = {};
  for (const [nome, def] of Object.entries(TODOS_BLOCOS_CADSUITE)) out[nome] = def;
  for (const b of estado.blocos) {
    out[b.nome] = {
      prims: b.prims, bbox: b.bbox, escalaPadrao: b.escalaPadrao,
      origem: b.origem, codigo: b.codigo, variante: b.variante, generico: b.generico,
    };
  }
  return out;
}

/* ------------------------------------------------------ indice efetivo ---- */
let _cache = null;
function indiceEfetivo() {
  if (_cache) return _cache;
  const porNome = new Map();
  const cadPorNome = new Map(CADSUITE_POR_NOME);
  const porCodigo = new Map();
  const porCodigoVariante = new Map();
  const porCodigoGenerico = new Map();
  const addIdx = (b, usuario) => {
    const nome = upper(b.nome);
    if (!nome) return;
    porNome.set(nome, b);
    if (b.generico) {
      if (usuario || !porCodigoGenerico.has(b.codigo)) porCodigoGenerico.set(b.codigo, b);
    } else if (b.variante) {
      const chave = b.codigo + "|" + b.variante;
      if (usuario || !porCodigoVariante.has(chave)) porCodigoVariante.set(chave, b);
    }
    if (!porCodigo.has(b.codigo)) porCodigo.set(b.codigo, []);
    porCodigo.get(b.codigo).push(b);
  };
  // Primeiro CadSuite, depois usuario (usuario sobrescreve nome/familia).
  for (const b of CADSUITE_BLOCOS) addIdx(b, false);
  for (const b of estado.blocos) addIdx(b, true);
  _cache = { porNome, cadPorNome, porCodigo, porCodigoVariante, porCodigoGenerico };
  return _cache;
}

function resolverEmIdx(idx, codigo, operacao, permitirCadSuite) {
  const bruto = upper(codigo);
  if (!bruto) return null;
  const op = sufixoOperacao(operacao);
  const opCanon = operacaoCanonica(operacao);
  const dv = derivarCodigoVariante(bruto);
  const ehUsuario = (b) => !!(b && b.origem !== "cadSuite");
  const permitido = (b) => !!b && blocoPermitidoNaOperacao(b, opCanon);
  // 1) Nome exato (usuario prevalece; CadSuite se permitido)
  const direto = idx.porNome.get(bruto);
  if (direto && (ehUsuario(direto) || permitirCadSuite) && permitido(direto)) return direto;
  // Se o codigo informado ja tem sufixo (ex.: PR_I), tenta a variante explicita.
  if (dv.variante) {
    const exato = idx.porCodigoVariante.get(dv.codigo + "|" + dv.variante);
    if (exato && (ehUsuario(exato) || permitirCadSuite) && permitido(exato)) return exato;
  }
  const base = dv.variante ? dv.codigo : bruto;
  // 2) Familia por variante da operacao (usuario) e depois generico/solto (usuario)
  const opsTentar = [];
  if (op) opsTentar.push(op);
  // Sem operacao explicita: se o codigo base tem uma unica variante, usa-a.
  if (!op) {
    const list = idx.porCodigo.get(base) || [];
    const vars = list.filter((b) => !b.generico && b.variante && permitido(b));
    if (vars.length) return vars[0];
  }
  for (const o of opsTentar) {
    const u = idx.porCodigoVariante.get(base + "|" + o);
    if (u && ehUsuario(u) && permitido(u)) return u;
  }
  const gen = idx.porCodigoGenerico.get(base);
  if (gen && ehUsuario(gen) && permitido(gen)) return gen;
  // 3) CadSuite pela convencao base + sufixo
  if (permitirCadSuite) {
    for (const o of opsTentar) {
      const cs = CADSUITE_POR_NOME.get(base + "_" + o);
      if (cs && permitido(cs)) return cs;
    }
    const csBase = CADSUITE_POR_NOME.get(base);
    if (csBase && permitido(csBase)) return csBase;
  }
  // 4) Sem variante para a operacao pedida: nao reutiliza outra operacao.
  // Variante CadSuite explicita pelo codigo+variante derivado (ex.: POSTE_DT_I).
  if (dv.variante && permitirCadSuite) {
    const cs = CADSUITE_POR_NOME.get(dv.codigo + "_" + dv.variante);
    if (cs && permitido(cs)) return cs;
  }
  return null;
}

/* Resolve bloco do usuario por codigo/familia + operacao (sem CadSuite). */
export function resolverBlocoUsuario(codigo, operacao) {
  return resolverEmIdx(indiceEfetivo(), codigo, operacao, false);
}

/* Resolve bloco efetivo: usuario prevalece, CadSuite e fallback. */
export function resolverBloco(codigo, operacao) {
  return resolverEmIdx(indiceEfetivo(), codigo, operacao, true);
}

export function resolverBlocoPorNome(nome) {
  const idx = indiceEfetivo();
  const b = idx.porNome.get(upper(nome));
  if (!b) return null;
  return b;
}

/* Regra de acessorio do CadSuite (PosteCadService.BlocosAcessorios):
   - qualquer estrutura comeca com ATR -> familia ATR;
   - PR exato, comeca com "PR-"/"PR " ou termina com " PR" -> familia PR. */
export function familiaAcessorioCadSuite(codigoEstrutura) {
  const t = upper(codigoEstrutura);
  if (!t) return "";
  if (t.startsWith("ATR")) return "ATR";
  if (t === "PR" || t.startsWith("PR-") || t.startsWith("PR ") || t.endsWith(" PR")) return "PR";
  return "";
}

function rotulosOperacaoBloco(operacao) {
  const suf = sufixoOperacao(operacao) || "I";
  if (suf === "S") return ["Substituindo", "Instalando"];
  if (suf === "E") return ["Existente"];
  if (suf === "R") return ["Removendo"];
  return ["Instalando"];
}

/* Resolve bloco de ESTRUTURA pelo nome/codigo da estrutura, usando as regras
   de chamada do perfil global (ex.: ATRINT-EQ contem ATRINT -> familia ATR;
   a variante I/E/R sai da operacao) ou o mapeamento de acessorios ATR/PR do
   CadSuite. Sem regra, cai na resolucao legada. */
export function resolverBlocoEstrutura(codigoEstrutura, operacao) {
  const regra = resolverRegraChamada(codigoEstrutura, operacao);
  if (regra && regra.familia) {
    for (const label of rotulosOperacaoBloco(operacao)) {
      const bl = resolverBloco(regra.familia, label);
      if (bl) return bl;
    }
  }
  const familiaAcessorio = familiaAcessorioCadSuite(codigoEstrutura);
  if (familiaAcessorio) {
    for (const label of rotulosOperacaoBloco(operacao)) {
      const bl = resolverBloco(familiaAcessorio, label);
      if (bl) return bl;
    }
  }
  return resolverBloco(codigoEstrutura, operacao);
}

/* Teste usado no editor de perfil e nos testes unitarios. */
export function testarRegraEstrutura(codigoEstrutura, operacao) {
  const regra = resolverRegraChamada(codigoEstrutura, operacao);
  const bl = resolverBlocoEstrutura(codigoEstrutura, operacao);
  return { regra, bloco: bl ? bl.nome : null, familia: regra ? regra.familia : null };
}

export function blocoPostePadraoNome(p, operacao) {
  const op = operacao || (p && p.operacao) || "Instalar";
  const tipo = p && p.tipo === "Circular" ? "R" : p && p.tipo === "Fibra" ? "FV" : "DT";
  const suf = op === "Manter" ? "E" : op === "Remover" ? "R" : "I";
  return "POSTE_" + tipo + "_" + suf;
}

/* Bloco do poste (usuario > CadSuite); devolve o objeto do bloco. */
export function resolverBlocoPoste(p, operacao) {
  const op = operacao || (p && p.operacao) || "Instalar";
  const base = blocoPostePadraoNome(p, op);
  const dv = derivarCodigoVariante(base);
  const bl = resolverBloco(dv.codigo, dv.variante || sufixoOperacao(op));
  return bl;
}

export function nomeBlocoPoste(p, operacao) {
  const bl = resolverBlocoPoste(p, operacao);
  return bl ? bl.nome : blocoPostePadraoNome(p, operacao);
}

/* ------------------------------------------------------------- postes ---- */
/* Estruturas do poste resolvidas para blocos (codigo + operacao). */
export function blocosEstruturaPoste(p) {
  if (!p) return [];
  const out = [];
  const vistos = new Set();
  const add = (lista, op) => {
    for (const item of Array.isArray(lista) ? lista : []) {
      const codigo = String(item || "").trim();
      if (!codigo) continue;
      const bl = resolverBlocoEstrutura(codigo, op);
      if (!bl) continue;
      const chaveBloco = upper(bl.nome);
      if (vistos.has(chaveBloco)) continue;
      vistos.add(chaveBloco);
      out.push({ codigo, operacao: op, bloco: bl, chave: upper(codigo) });
    }
  };
  // Mesma ordem do CadSuite: estruturas principais do poste primeiro (sufixo
  // pela operacao), depois instaladas/realocadas (_I) e retiradas (_R).
  const opPoste = upper(p.operacao);
  if (opPoste === "MANTER") {
    add(p.estruturasManter, "E");
    add(p.estruturasInstalar, "I");
    add(p.estruturasRealoca, "I");
    add(p.estruturasRemover, "R");
    add(p.estruturasRealocarRemover, "R");
  } else if (opPoste === "REMOVER") {
    add(p.estruturasRemover, "R");
    add(p.estruturasManter, "E");
    add(p.estruturasInstalar, "I");
    add(p.estruturasRealoca, "I");
    add(p.estruturasRealocarRemover, "R");
  } else {
    add(p.estruturasInstalar, "I");
    add(p.estruturasManter, "E");
    add(p.estruturasRealoca, "I");
    add(p.estruturasRemover, "R");
    add(p.estruturasRealocarRemover, "R");
  }
  return out;
}

/* Transformacao propria de uma estrutura do poste (rot em graus, dx/dy no
   referencial local do poste). Fica em p.extras.estruturas para sobreviver a
   snapshot/undo, JSON e XDATA. */
export function chaveEstrutura(item) {
  if (!item) return "";
  if (typeof item === "string") return upper(item);
  return upper(item.codigo || item.chave || (item.bloco && item.bloco.nome) || "");
}

export function transformEstruturaPoste(p, itemOuChave) {
  const k = chaveEstrutura(itemOuChave);
  const ex = p && p.extras && typeof p.extras === "object" ? p.extras : null;
  const map = ex && ex.estruturas && typeof ex.estruturas === "object" ? ex.estruturas : null;
  const t = k && map ? map[k] : null;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  return { rot: num(t && t.rot), dx: num(t && t.dx), dy: num(t && t.dy) };
}

/* Posicao/rotacao efetivas da estrutura no desenho (mundo): o offset local
   acompanha a rotacao do poste e a rotacao total = poste + rotacao propria. */
export function transformEstruturaMundo(p, itemOuChave) {
  const tr = transformEstruturaPoste(p, itemOuChave);
  const rotP = ((Number(p && p.rotacao) || 0) * Math.PI) / 180;
  const c = Math.cos(rotP), s = Math.sin(rotP);
  return {
    x: (Number(p && p.x) || 0) + tr.dx * c - tr.dy * s,
    y: (Number(p && p.y) || 0) + tr.dx * s + tr.dy * c,
    rot: (Number(p && p.rotacao) || 0) + tr.rot,
    rotLocal: tr.rot, dx: tr.dx, dy: tr.dy,
  };
}

export function definirTransformEstruturaPoste(p, itemOuChave, patch = {}) {
  if (!p) return null;
  const k = chaveEstrutura(itemOuChave);
  if (!k) return null;
  const atual = transformEstruturaPoste(p, k);
  const normRot = (v) => {
    let r = Number(v);
    if (!Number.isFinite(r)) r = 0;
    r = ((r % 360) + 360) % 360;
    return Math.round(r * 10000) / 10000;
  };
  const round = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;
  };
  const rot = patch.rot !== undefined ? normRot(patch.rot) : atual.rot;
  const dx = patch.dx !== undefined ? round(patch.dx) : atual.dx;
  const dy = patch.dy !== undefined ? round(patch.dy) : atual.dy;
  if (!p.extras || typeof p.extras !== "object") p.extras = {};
  if (!p.extras.estruturas || typeof p.extras.estruturas !== "object") p.extras.estruturas = {};
  if (Math.abs(rot) < 1e-4 && Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) {
    delete p.extras.estruturas[k];
    if (!Object.keys(p.extras.estruturas).length) delete p.extras.estruturas;
  } else {
    p.extras.estruturas[k] = { rot, dx, dy };
  }
  return { rot, dx, dy };
}

/* ------------------------------------------------------- biblioteca ------- */
export function listarBlocosUsuario() {
  return estado.blocos.map(clonarBloco);
}

export function listarBlocosUsuarioInternos() {
  return estado.blocos;
}

export function listarFamilias(blocos) {
  const mapa = new Map();
  for (const b of blocos || []) {
    if (!b) continue;
    const key = b.codigo || upper(b.nome);
    if (!mapa.has(key)) {
      mapa.set(key, { codigo: key, familia: b.familia || key, variantes: {}, generico: "", blocos: [] });
    }
    const fam = mapa.get(key);
    fam.blocos.push(b.nome);
    if (b.generico) { if (!fam.generico) fam.generico = b.nome; }
    else if (b.variante) fam.variantes[b.variante] = b.nome;
  }
  return Array.from(mapa.values());
}

export function listarFamiliasUsuario() {
  return listarFamilias(estado.blocos);
}

/* Biblioteca efetiva (usuario + CadSuite), com precedencia do usuario.
   Por padrao, oculta os blocos CadSuite substituidos por um bloco do usuario. */
export function listarBibliotecaBlocos(opcoes = {}) {
  const incluirSubstituidos = !!opcoes.incluirSubstituidos;
  const idx = indiceEfetivo();
  const out = [];
  const overrides = new Set();
  // Acha CadSuite cobertos por familia/variante ou nome do usuario.
  for (const b of estado.blocos) {
    overrides.add(upper(b.nome));
    if (b.generico) {
      for (const cs of CADSUITE_BLOCOS) if (cs.codigo === b.codigo) overrides.add(upper(cs.nome));
    } else if (b.variante) {
      for (const cs of CADSUITE_BLOCOS) if (cs.codigo === b.codigo && cs.variante === b.variante) overrides.add(upper(cs.nome));
    }
  }
  for (const b of estado.blocos) {
    const copia = clonarBloco(b);
    copia.substituiCadSuite = false;
    out.push(copia);
  }
  for (const cs of CADSUITE_BLOCOS) {
    if (estado.ocultos.has(upper(cs.nome)) && !opcoes.incluirOcultos) continue;
    const substituido = overrides.has(upper(cs.nome));
    if (substituido && !incluirSubstituidos) continue;
    const copia = clonarBloco(cs);
    copia.substituido = substituido;
    copia.oculto = estado.ocultos.has(upper(cs.nome));
    out.push(copia);
  }
  void idx;
  return out;
}

/* Codigos sugeridos para o autocomplete de estruturas (familias do usuario). */
export function codigosEstruturasUsuario() {
  const out = [];
  for (const fam of listarFamiliasUsuario()) {
    const variantes = Object.keys(fam.variantes || {});
    const desc = fam.generico
      ? "Simbolo solto (qualquer operacao)"
      : variantes.length ? variantes.map((s) => NOMES_SUFIXO[s] || s).join(" / ") : "Familia";
    out.push([fam.codigo, desc, "Usuario"]);
    for (const s of variantes) {
      out.push([fam.codigo + "_" + s, NOMES_SUFIXO[s] || s, "Usuario"]);
    }
  }
  return out;
}

/* ----------------------------------------------------- persistencia ------- */
function ponteDesktop() {
  if (typeof window !== "undefined" && window.desktop) return window.desktop;
  if (typeof globalThis !== "undefined" && globalThis.desktop) return globalThis.desktop;
  return null;
}
function storageLocal() {
  try {
    if (typeof localStorage !== "undefined" && localStorage) return localStorage;
  } catch (e) { /* acesso bloqueado */ }
  return null;
}

function extrairListaBlocosDeJson(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.blocos)) return data.blocos;
  if (data.usuario && Array.isArray(data.usuario.blocos)) return data.usuario.blocos;
  if (data.usuario && Array.isArray(data.usuario)) return data.usuario;
  return [];
}

function extrairOcultosDeJson(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return [];
  if (Array.isArray(data.ocultos)) return data.ocultos.map(upper).filter(Boolean);
  if (data.usuario && Array.isArray(data.usuario.ocultos)) return data.usuario.ocultos.map(upper).filter(Boolean);
  return [];
}

function normalizarListaBlocos(lista) {
  const mapa = new Map();
  for (const item of lista || []) {
    if (!item || typeof item !== "object") continue;
    if (item.origem === "cadSuite") continue;
    const b = criarBlocoUsuario(item);
    if (b) mapa.set(upper(b.nome), b);
  }
  return Array.from(mapa.values());
}

export function substituirBlocosUsuario(lista, opcoes = {}) {
  estado.blocos = normalizarListaBlocos(lista);
  _cache = null;
  if (opcoes.notificar !== false) notificar({ motivo: "substituir", blocos: estado.blocos.length });
  return estado.blocos.length;
}

export async function carregarBlocosUsuario(opcoes = {}) {
  if (estado.carregando) return estado.carregando;
  estado.carregando = (async () => {
    let lista = [];
    let ocultos = [];
    let caminho = "";
    let persistencia = "memoria";
    let erro = "";
    if (Array.isArray(opcoes.iniciais)) {
      lista = opcoes.iniciais;
      persistencia = "memoria";
    } else {
      const desktop = ponteDesktop();
      if (!opcoes.local && desktop && typeof desktop.eprojectBlocksLoad === "function") {
        try {
          const r = await desktop.eprojectBlocksLoad();
          if (r && r.ok) {
            caminho = r.path || "";
            lista = extrairListaBlocosDeJson(r.data);
            ocultos = extrairOcultosDeJson(r.data);
            persistencia = "arquivo";
            if (r.aviso) erro = String(r.aviso);
          } else {
            erro = (r && r.error) || "falha ao carregar blocos";
          }
        } catch (e) { erro = e && e.message ? e.message : String(e); }
      }
      if (persistencia !== "arquivo") {
        const st = storageLocal();
        if (st) {
          try {
            const bruto = st.getItem(CHAVE_STORAGE_BLOCOS);
            if (bruto) {
              const data = JSON.parse(bruto);
              lista = extrairListaBlocosDeJson(data);
              ocultos = extrairOcultosDeJson(data);
              persistencia = "localStorage";
            }
          } catch (e) { if (!erro) erro = "storage: " + (e && e.message ? e.message : String(e)); }
        }
      }
    }
    estado.blocos = normalizarListaBlocos(lista);
    estado.ocultos = new Set(ocultos || []);
    estado.caminho = caminho;
    estado.persistencia = persistencia;
    estado.erro = erro;
    estado.carregado = true;
    _cache = null;
    notificar({ motivo: "carregar", blocos: estado.blocos.length });
    return {
      ok: true, blocos: estado.blocos.length, caminho,
      persistencia, erro,
    };
  })();
  try {
    return await estado.carregando;
  } finally {
    estado.carregando = null;
  }
}

export function payloadBlocosUsuario() {
  return {
    versao: VERSAO_BLOCOS,
    atualizadoEm: new Date().toISOString(),
    ocultos: Array.from(estado.ocultos || []),
    blocos: listarBlocosUsuario(),
  };
}

export async function salvarBlocosUsuario() {
  const payload = payloadBlocosUsuario();
  const json = JSON.stringify(payload, null, 2);
  let erro = "";
  const desktop = ponteDesktop();
  if (desktop && typeof desktop.eprojectBlocksSave === "function") {
    try {
      const r = await desktop.eprojectBlocksSave(json);
      if (r && r.ok) {
        estado.caminho = r.path || estado.caminho;
        estado.persistencia = "arquivo";
        estado.erro = "";
        return { ok: true, caminho: estado.caminho, persistencia: "arquivo" };
      }
      erro = (r && r.error) || "falha ao salvar blocos";
    } catch (e) { erro = e && e.message ? e.message : String(e); }
  }
  const st = storageLocal();
  if (st) {
    try {
      st.setItem(CHAVE_STORAGE_BLOCOS, JSON.stringify(payload));
      estado.persistencia = "localStorage";
      estado.erro = erro;
      return { ok: true, caminho: estado.caminho || "localStorage", persistencia: "localStorage", aviso: erro || undefined };
    } catch (e) {
      erro = erro || ("storage: " + (e && e.message ? e.message : String(e)));
    }
  }
  estado.erro = erro || "sem persistencia disponivel";
  return { ok: false, error: estado.erro };
}

export async function adicionarBlocosUsuario(lista, opcoes = {}) {
  const itens = (Array.isArray(lista) ? lista : [lista]).map((d) => criarBlocoUsuario(d)).filter(Boolean);
  if (!itens.length) return { ok: false, error: "Nenhum bloco valido para cadastrar." };
  const mapa = new Map(estado.blocos.map((b) => [upper(b.nome), b]));
  for (const b of itens) {
    // Mantem id/criadoEm de bloco existente com mesmo nome.
    const antigo = mapa.get(upper(b.nome));
    if (antigo) { b.id = antigo.id; b.criadoEm = antigo.criadoEm; }
    mapa.set(upper(b.nome), b);
  }
  estado.blocos = Array.from(mapa.values());
  notificar({ motivo: "adicionar", blocos: estado.blocos.length });
  let salvo = { ok: true, persistencia: estado.persistencia };
  if (opcoes.salvar !== false) salvo = await salvarBlocosUsuario();
  return { ok: true, adicionados: itens.length, salvo, total: estado.blocos.length };
}

export async function atualizarBlocoUsuario(idOuNome, dados, opcoes = {}) {
  const alvo = upper(idOuNome);
  const idx = estado.blocos.findIndex((b) => String(b.id) === String(idOuNome) || upper(b.nome) === alvo);
  if (idx < 0) return { ok: false, error: "Bloco nao encontrado." };
  const antigo = estado.blocos[idx];
  const novo = criarBlocoUsuario(Object.assign({}, antigo, dados || {}, {
    id: antigo.id, criadoEm: antigo.criadoEm, prims: antigo.prims,
  }));
  if (!novo) return { ok: false, error: "Dados invalidos." };
  estado.blocos[idx] = novo;
  notificar({ motivo: "atualizar", blocos: estado.blocos.length });
  let salvo = { ok: true, persistencia: estado.persistencia };
  if (opcoes.salvar !== false) salvo = await salvarBlocosUsuario();
  return { ok: true, bloco: clonarBloco(novo), salvo };
}

/* Blocos efetivos permitidos para a operacao/contexto informados (usado em
   listas e sugestoes da interface). */
export function blocosParaUso(operacao, contexto, opcoes = {}) {
  const ctx = normalizarContextosBloco([contexto])[0] || "";
  return listarBibliotecaBlocos(opcoes).filter((b) => {
    if (!blocoPermitidoNaOperacao(b, operacao)) return false;
    if (ctx && Array.isArray(b.contextos) && b.contextos.length && !b.contextos.includes(ctx)) return false;
    return true;
  });
}

export async function removerBlocoUsuario(idOuNome, opcoes = {}) {
  const alvo = upper(idOuNome);
  const antes = estado.blocos.length;
  estado.blocos = estado.blocos.filter((b) => upper(b.nome) !== alvo && String(b.id) !== String(idOuNome));
  if (estado.blocos.length === antes) return { ok: false, error: "Bloco nao encontrado." };
  notificar({ motivo: "remover", blocos: estado.blocos.length });
  let salvo = { ok: true, persistencia: estado.persistencia };
  if (opcoes.salvar !== false) salvo = await salvarBlocosUsuario();
  return { ok: true, total: estado.blocos.length, salvo };
}

/* Remove um bloco da biblioteca: do usuario apaga de vez; se for um padrao
   CadSuite, oculta-o da biblioteca (pode ser restaurado depois). */
export async function removerBlocoBiblioteca(idOuNome, opcoes = {}) {
  const bruto = String(idOuNome || "");
  const alvo = upper(bruto.replace(/^cadsuite:/i, ""));
  const ehUsuario = estado.blocos.some((b) => String(b.id) === String(idOuNome) || upper(b.nome) === alvo || upper(b.nome) === upper(bruto));
  if (ehUsuario) return removerBlocoUsuario(idOuNome, opcoes);
  const cs = CADSUITE_BLOCOS.find((b) => upper(b.nome) === alvo);
  if (!cs) return { ok: false, error: "Bloco nao encontrado." };
  estado.ocultos.add(upper(cs.nome));
  notificar({ motivo: "ocultar", blocos: estado.blocos.length });
  let salvo = { ok: true, persistencia: estado.persistencia };
  if (opcoes.salvar !== false) salvo = await salvarBlocosUsuario();
  return { ok: true, padrao: true, total: estado.blocos.length, salvo };
}

export function listarBlocosOcultos() {
  return Array.from(estado.ocultos || []);
}

export async function limparBlocosUsuario(opcoes = {}) {
  estado.blocos = [];
  estado.ocultos = new Set();
  notificar({ motivo: "limpar", blocos: 0 });
  if (opcoes.salvar === false) return { ok: true };
  return salvarBlocosUsuario();
}

/* Reset apenas em memoria (testes). */
export function _resetarBibliotecaBlocos() {
  estado.blocos = [];
  estado.ocultos = new Set();
  estado.carregado = false;
  estado.carregando = null;
  estado.caminho = "";
  estado.persistencia = "memoria";
  estado.erro = "";
  estado.rev++;
  _cache = null;
  ouvintes.clear();
}

/* ------------------------------------------------------- exportacao ------- */
function extrairBlocosParaImportar(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.usuario)) return data.usuario;
  if (data.usuario && Array.isArray(data.usuario.blocos)) return data.usuario.blocos;
  if (Array.isArray(data.blocos)) {
    return data.blocos.filter((b) => b && typeof b === "object" && b.origem !== "cadSuite");
  }
  return [];
}

/* Importa um JSON da biblioteca (formato do exportarJsonBlocos ou lista de
   blocos). Por padrao mescla com a biblioteca atual, substituindo blocos de
   mesmo nome; os blocos padrao CadSuite nunca sao sobrescritos pelo arquivo. */
export async function importarJsonBlocos(entrada, opcoes = {}) {
  let dados = entrada;
  if (typeof entrada === "string") {
    try { dados = JSON.parse(entrada); }
    catch (e) { return { ok: false, error: "JSON inválido: " + (e && e.message ? e.message : String(e)) }; }
  }
  if (!dados || typeof dados !== "object") return { ok: false, error: "JSON de biblioteca inválido." };
  const itens = extrairBlocosParaImportar(dados);
  if (!itens.length) return { ok: false, error: "O JSON não contém blocos do usuário para importar." };
  let ignorados = 0;
  const validos = [];
  for (const item of itens) {
    if (!item || typeof item !== "object" || item.origem === "cadSuite") { ignorados++; continue; }
    const b = criarBlocoUsuario(item);
    if (b) validos.push(b); else ignorados++;
  }
  if (!validos.length) return { ok: false, error: "Nenhum bloco válido encontrado no JSON." };
  const ocultosImportados = extrairOcultosDeJson(dados);
  if (ocultosImportados.length) {
    for (const nome of ocultosImportados) estado.ocultos.add(nome);
  }
  const r = await adicionarBlocosUsuario(validos, { salvar: opcoes.salvar });
  if (!r || !r.ok) return { ok: false, error: (r && r.error) || "Falha ao importar blocos." };
  // Se havia ocultos e adicionarBlocosUsuario salvou antes de atualizar o set,
  // nao precisa: o set foi alterado antes; garante apenas o retorno atualizado.
  return {
    ok: true,
    importados: validos.length,
    ignorados,
    total: estado.blocos.length,
    ocultos: estado.ocultos.size,
    salvo: r.salvo,
  };
}

export function exportarJsonBlocos() {
  const usuario = listarBlocosUsuario();
  const padroes = listarBlocosCadSuite();
  const efetivos = listarBibliotecaBlocos({ incluirSubstituidos: false }).map((b) => ({
    nome: b.nome,
    codigo: b.codigo,
    familia: b.familia,
    variante: b.variante,
    generico: b.generico,
    operacoes: b.operacoes || [],
    contextos: b.contextos || [],
    escalaPadrao: b.escalaPadrao,
    origem: b.origem,
    bbox: b.bbox,
    prims: b.prims,
  }));
  return JSON.stringify({
    versao: VERSAO_BLOCOS,
    aplicacao: "NeoGrid",
    exportadoEm: new Date().toISOString(),
    ocultos: Array.from(estado.ocultos || []),
    padroes: padroes.map((b) => ({
      nome: b.nome, codigo: b.codigo, familia: b.familia, variante: b.variante,
      generico: b.generico, operacoes: b.operacoes || [], contextos: b.contextos || [],
      bbox: b.bbox, origem: "cadSuite", prims: b.prims,
    })),
    usuario,
    blocos: efetivos,
  }, null, 2);
}
