/* Assistente de IA (OpenCode + MCP) do Pre-processador eProject. */

import { $ } from "../../core/dom.js";
import { S, acharPoste } from "./estado.js";
import { toast } from "../../ui/toast.js";
import { descricaoFinal } from "./catalogo.js";
import { revalidarEstruturas, resumo } from "./analise.js";
import * as editor from "./editor.js";
import { ESTRUTURAS } from "./estruturas-catalogo.js";
import { sincronizarAncoragensBT } from "./ancoragem.js";

/* --------------------------------------------------- utilidades MCP (puras) */
function separarLinhaComando(s) {
  const out = [];
  let cur = "", q = "";
  for (const ch of String(s || "")) {
    if (q) { if (ch === q) q = ""; else cur += ch; }
    else if (ch === '"' || ch === "'") q = ch;
    else if (/\s/.test(ch)) { if (cur) { out.push(cur); cur = ""; } }
    else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function normalizarServidorMcp(nome, v) {
  if (!v || typeof v !== "object") return null;
  const ativo = v.enabled !== false && v.ativo !== false && v.disabled !== true;
  const headers = {};
  const hd = v.headers || v.header || null;
  if (hd && typeof hd === "object") {
    for (const [k, val] of Object.entries(hd)) if (k && val != null) headers[String(k)] = String(val);
  }
  const url = String(v.url || v.endpoint || "").trim();
  if (url && /^https?:\/\//i.test(url)) {
    return { nome: String(nome || v.nome || v.name || "mcp"), tipo: "http", url, headers, ativo };
  }
  let command = v.command;
  let args = Array.isArray(v.args) ? v.args.slice() : (typeof v.args === "string" ? separarLinhaComando(v.args) : null);
  if (Array.isArray(command)) {
    args = command.slice(1);
    command = command[0];
  } else if (typeof command === "string") {
    const partes = separarLinhaComando(command);
    if (partes.length > 1 && (!args || !args.length)) { command = partes[0]; args = partes.slice(1); }
    else command = partes[0] || "";
  }
  if (!command) return null;
  const env = {};
  const envRaw = v.env || v.environment || null;
  if (envRaw && typeof envRaw === "object") {
    for (const [k, val] of Object.entries(envRaw)) if (k && val != null) env[String(k)] = String(val);
  }
  return {
    nome: String(nome || v.nome || v.name || command),
    tipo: "stdio", command: String(command),
    args: Array.isArray(args) ? args.map(String) : [], env, ativo,
  };
}
function dedupeServidores(lista) {
  const vistos = new Set();
  const out = [];
  for (const s of lista) {
    if (!s) continue;
    const k = String(s.nome || "").toLowerCase();
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    out.push(s);
  }
  return out;
}
export function normalizarConfigMcp(obj) {
  if (!obj) return [];
  if (Array.isArray(obj)) {
    return dedupeServidores(obj.map((item) => (item && typeof item === "object")
      ? normalizarServidorMcp(item.nome || item.name || item.id || "servidor", item) : null));
  }
  if (typeof obj !== "object") return [];
  if (typeof obj.url === "string" || typeof obj.command === "string" || Array.isArray(obj.command)) {
    const s = normalizarServidorMcp(obj.nome || obj.name || "mcp", obj);
    return s ? [s] : [];
  }
  let fonte = obj;
  if (obj.mcp && typeof obj.mcp === "object") {
    fonte = obj.mcp.servers && typeof obj.mcp.servers === "object" ? obj.mcp.servers : obj.mcp;
  } else if (obj.servers && typeof obj.servers === "object") {
    fonte = obj.servers;
  }
  if (Array.isArray(fonte)) return normalizarConfigMcp(fonte);
  const out = [];
  for (const [nome, v] of Object.entries(fonte || {})) {
    if (nome === "$schema" || nome === "mcp" || nome === "servers") continue;
    out.push(normalizarServidorMcp(nome, v));
  }
  return dedupeServidores(out);
}
export function interpretarConfigMcp(texto) {
  const raw = String(texto == null ? "" : texto).trim();
  if (!raw) return [];
  let obj;
  try { obj = JSON.parse(raw); } catch (e) { throw new Error("MCP: JSON inválido (" + e.message + ")."); }
  return normalizarConfigMcp(obj);
}
export function parseRespostaMcp(r) {
  const text = String(r && r.text != null ? r.text : "");
  if (!text.trim()) return null;
  const ct = String((r && r.headers && r.headers["content-type"]) || "").toLowerCase();
  if (ct.includes("text/event-stream") || /^\s*(?:event:|data:)/m.test(text)) {
    const itens = [];
    for (const linha of text.split(/\r?\n/)) {
      const m = /^data:\s?(.*)$/.exec(linha);
      if (!m) continue;
      const payload = m[1].trim();
      if (!payload || payload === "[DONE]") continue;
      try {
        const o = JSON.parse(payload);
        if (o && typeof o === "object") itens.push(o);
      } catch (e) { /* ignora comentario/evento invalido */ }
    }
    if (!itens.length) return null;
    const comResultado = itens.slice().reverse().find((o) => o.result !== undefined || o.error !== undefined);
    return comResultado || itens[itens.length - 1];
  }
  try { return JSON.parse(text); } catch (e) { throw new Error("MCP: resposta inválida (" + text.slice(0, 200) + ")"); }
}
export function resumoResultadoMcp(res) {
  if (!res) return { ok: false, erro: "sem resultado" };
  const textos = [];
  for (const c of Array.isArray(res.content) ? res.content : []) {
    if (!c) continue;
    if (c.type === "text" && c.text != null) textos.push(String(c.text));
    else if (c.type === "image") textos.push("[imagem " + (c.mimeType || "") + "]");
    else textos.push(JSON.stringify(c).slice(0, 400));
  }
  const out = { ok: !res.isError, texto: textos.join("\n").slice(0, 12000) };
  if (res.structuredContent) out.dados = res.structuredContent;
  return out;
}

function gerarSessionIdIA() {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch (e) { /* */ }
  return "neogrid-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}
function sessionIdIA() {
  try {
    const st = typeof localStorage !== "undefined" ? localStorage : null;
    let id = st ? st.getItem("neogrid_ia_session_id") : "";
    if (!id) { id = gerarSessionIdIA(); if (st) st.setItem("neogrid_ia_session_id", id); }
    return id;
  } catch (e) {
    if (S.ia && !S.ia.sessionId) S.ia.sessionId = gerarSessionIdIA();
    return S.ia && S.ia.sessionId ? S.ia.sessionId : "neogrid-session";
  }
}
/* Cabecalhos da API de chat. OpenCode Go exige x-opencode-session estavel
   para roteamento/cache; outros provedores nao recebem o cabecalho. */
export function cabecalhosChatIA(baseUrl, apiKey, sessionId) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    Accept: "application/json",
    Authorization: "Bearer " + apiKey,
  };
  try {
    const host = new URL(String(baseUrl || "")).hostname.toLowerCase();
    if (host === "opencode.ai" || host.endsWith(".opencode.ai")) {
      headers["x-opencode-session"] = String(sessionId || sessionIdIA());
    }
  } catch (e) { /* URL relativa/invalida: sem cabecalho extra */ }
  return headers;
}

export function criarIA(ctx) {
/* ---------------------------------------------------------------- IA ------ */
const PROMPT_IA = "Você é um AGENTE AUTÔNOMO do NeoCAD do NeoGrid (eProject -> CadSuite). " +
  "Responda em português do Brasil, curto e prático. Você pode CRIAR, ALTERAR e REMOVER o que o usuário pedir no projeto: " +
  "postes, cabos, textos, geometria livre (linha, polilinha, retângulo, círculo, arco), estruturas, seleção, cálculos de esforço, " +
  "padronização, organização de anotações, ferramentas/visualização, além de analisar o projeto, listar postes/cabos/pendências, " +
  "exportar DXF/JSON e usar servidores MCP configurados. " +
  "Use as ferramentas sem pedir permissão: encadeie várias chamadas quando precisar. Para 'centro da tela', use posicao='centro_tela' " +
  "nas ferramentas de criação ou consulte obter_contexto_tela. Para criar um poste no centro da tela chame criar_poste com posicao='centro_tela'. " +
  "Nunca diga que não possui ferramenta para criar/alterar/remover algo que está na lista de ferramentas: execute a ferramenta adequada. " +
  "Ao trocar estruturas: para poste Instalar/Substituir use estruturas_instalar; Manter usa estruturas_manter; Remover usa estruturas_remover; " +
  "o campo 'estruturas' substitui a lista principal conforme a operação atual. " +
  "Regra do projeto: condutor sem equivalência exata no catálogo mantém a anotação original do eProject; não invente aproximações. " +
  "Depois de executar, diga em uma frase objetiva o que foi feito.";
const MCP_PROTO = "2025-03-26";
const WS_KEY_IA = "eproject:ia_config";

function editarIA(desc, fn) {
  if (ctx.executarEdicao) return ctx.executarEdicao(desc, fn);
  const r = fn();
  if (S.projeto) revalidarEstruturas(S.projeto);
  ctx.renderTudo(); ctx.draw();
  return r;
}
function resumoPosteIA(p) {
  return {
    id: p.id, numero: p.numero, x: p.x, y: p.y, operacao: p.operacao, tipo: p.tipo, altura: p.altura, esforco: p.esforcoTxt,
    codigo: p.codigoDescricao, estruturas: p.resumoEstruturas(),
    estruturas_manter: (p.estruturasManter || []).slice(), estruturas_instalar: (p.estruturasInstalar || []).slice(),
    estruturas_remover: (p.estruturasRemover || []).slice(), estruturas_realoca: (p.estruturasRealoca || []).slice(),
    estruturas_realocar_remover: (p.estruturasRealocarRemover || []).slice(),
    realocar: !!p.realocar, realocar_remover: !!p.realocarRemover,
    baterramento: p.baterramento || "", ramais: p.ramais || "",
    sugerida: p.estruturaSugerida || "", situacao: p.situacaoEstrutura || "",
    rotacao: p.rotacao, anguloExterno: p.anguloExterno, localizadoDxf: !!p.encontradoNoDxf,
  };
}
const CAMPOS_ESTRUTURA_IA = [
  ["estruturas_manter", "estruturasManter"], ["estruturas_instalar", "estruturasInstalar"],
  ["estruturas_remover", "estruturasRemover"], ["estruturas_realoca", "estruturasRealoca"],
  ["estruturas_realocar_remover", "estruturasRealocarRemover"],
];
function temArgsEstruturaIA(args) {
  if (Array.isArray(args.estruturas)) return true;
  return CAMPOS_ESTRUTURA_IA.some(([k]) => Array.isArray(args[k]));
}
function aplicarPropsPosteIA(p, args) {
  let mudou = false;
  const opAntiga = p.operacao;
  const opNova = ["Instalar", "Manter", "Remover", "Substituir"].includes(args.operacao) ? args.operacao : opAntiga;
  if (opNova !== opAntiga) {
    if (!temArgsEstruturaIA(args)) {
      const principal = (op) => op === "Manter" ? (p.estruturasManter || []) : op === "Remover" ? (p.estruturasRemover || []) : (p.estruturasInstalar || []);
      const arr = principal(opAntiga).slice();
      p.estruturasManter = []; p.estruturasInstalar = []; p.estruturasRemover = [];
      if (opNova === "Manter") p.estruturasManter = arr;
      else if (opNova === "Remover") p.estruturasRemover = arr;
      else p.estruturasInstalar = arr;
    }
    p.operacao = opNova;
    mudou = true;
  }
  if (["DT", "Circular", "Fibra"].includes(args.tipo) && p.tipo !== args.tipo) { p.tipo = args.tipo; mudou = true; }
  if (args.altura != null) { const a = Number(args.altura); if (Number.isFinite(a) && a > 0 && a !== p.altura) { p.altura = a; mudou = true; } }
  if (args.esforco !== undefined && args.esforco !== null) {
    const e = String(args.esforco).trim() || p.esforco;
    if (e !== p.esforco) { p.esforco = e; mudou = true; }
  }
  if (args.rotacao !== undefined && args.rotacao !== null) {
    const r = Number(args.rotacao);
    if (Number.isFinite(r)) { const rr = ((r % 360) + 360) % 360; if (rr !== (Number(p.rotacao) || 0)) { p.rotacao = rr; mudou = true; } }
  }
  const appLista = (k, campo) => {
    if (!Array.isArray(args[k])) return;
    const arr = args[k].map((x) => String(x).trim().toUpperCase()).filter(Boolean);
    if (JSON.stringify(arr) !== JSON.stringify(p[campo] || [])) { p[campo] = arr; mudou = true; }
  };
  for (const [k, campo] of CAMPOS_ESTRUTURA_IA) appLista(k, campo);
  if (Array.isArray(args.estruturas)) {
    const arr = args.estruturas.map((x) => String(x).trim().toUpperCase()).filter(Boolean);
    const campo = p.operacao === "Manter" ? "estruturasManter" : p.operacao === "Remover" ? "estruturasRemover" : "estruturasInstalar";
    if (JSON.stringify(arr) !== JSON.stringify(p[campo] || [])) { p[campo] = arr; mudou = true; }
  }
  if (args.realocar !== undefined) {
    const v = !!args.realocar;
    if (v !== !!p.realocar) { p.realocar = v; mudou = true; }
    if (!v && (p.estruturasRealoca || []).length) { p.estruturasRealoca = []; mudou = true; }
  }
  if ((p.estruturasRealoca || []).length && !p.realocar) { p.realocar = true; mudou = true; }
  if (args.realocar_remover !== undefined) {
    const v = !!args.realocar_remover;
    if (v !== !!p.realocarRemover) { p.realocarRemover = v; mudou = true; }
    if (!v && (p.estruturasRealocarRemover || []).length) { p.estruturasRealocarRemover = []; mudou = true; }
  }
  if ((p.estruturasRealocarRemover || []).length && !p.realocarRemover) { p.realocarRemover = true; mudou = true; }
  if (args.baterramento !== undefined && args.baterramento !== null) {
    const b = String(args.baterramento).trim();
    if (p.operacao === "Instalar") { if (p.baterramento) { p.baterramento = ""; mudou = true; } }
    else if (b !== String(p.baterramento || "")) { p.baterramento = b; mudou = true; }
  }
  if (args.ramais !== undefined && args.ramais !== null) {
    const r = String(args.ramais).replace(/\r/g, "").trim();
    if (p.operacao === "Instalar") { if (p.ramais) { p.ramais = ""; mudou = true; } }
    else if (r !== String(p.ramais || "")) { p.ramais = r; mudou = true; }
  }
  if (p.operacao === "Instalar" && (String(p.baterramento || "").trim() || String(p.ramais || "").trim())) {
    p.baterramento = ""; p.ramais = ""; mudou = true;
  }
  if (mudou) { p.semDados = false; p.anotacaoOriginal = false; }
  return mudou;
}
function normalizarIdPosteIA(v) {
  const s = String(v == null ? "" : v).trim().toUpperCase();
  const m = s.match(/^P?(\d+)$/);
  return m ? parseInt(m[1], 10) : NaN;
}

function centroTelaIA() {
  const c = S.canvas || {};
  const v = S.view || {};
  const scale = Number(v.scale) > 0 ? Number(v.scale) : 1;
  const w = Number(c.w) || 0, h = Number(c.h) || 0;
  return [
    Math.round(((w / 2 - (Number(v.ox) || 0)) / scale) * 10000) / 10000,
    Math.round((((Number(v.oy) || 0) - h / 2) / scale) * 10000) / 10000,
  ];
}
function pontoArrayIA(v) {
  if (!Array.isArray(v) || v.length < 2) return null;
  const x = Number(v[0]), y = Number(v[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}
/* Resolve posição de criação: x/y, ponto, posicao="centro_tela", ou relativo_a + dx/dy. */
function resolverPontoIA(args) {
  const a = args || {};
  let p = pontoArrayIA(a.ponto) || pontoArrayIA(a.coordenada) || pontoArrayIA(a.pos);
  if (p) return p;
  if (Array.isArray(a.centro)) p = pontoArrayIA(a.centro);
  if (p) return p;
  if (a.x != null && a.y != null) {
    const x = Number(a.x), y = Number(a.y);
    if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
  }
  const rel = a.relativo_a != null ? a.relativo_a : (a.relativo_poste != null ? a.relativo_poste : a.relativo);
  if (rel != null) {
    const pRef = acharPoste(normalizarIdPosteIA(rel));
    if (pRef) return [pRef.x + (Number(a.dx) || 0), pRef.y + (Number(a.dy) || 0)];
  }
  if (a.dx_centro != null || a.dy_centro != null) {
    const c = centroTelaIA();
    return [c[0] + (Number(a.dx_centro) || 0), c[1] + (Number(a.dy_centro) || 0)];
  }
  const pos = String(a.posicao || a.position || a.local || "").toLowerCase();
  if (pos && !/centro|meio|tela|origem|zero/.test(pos)) {
    const m = pos.match(/^\s*(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)\s*$/);
    if (m) return [Number(m[1].replace(",", ".")), Number(m[2].replace(",", "."))];
  }
  return centroTelaIA();
}
function idsPostesIA(args) {
  const a = args || {};
  let ids = [];
  if (Array.isArray(a.ids)) ids = a.ids.slice();
  else if (Array.isArray(a.postes)) ids = a.postes.slice();
  else if (a.id != null) ids = [a.id];
  else if (a.poste != null) ids = [a.poste];
  if (!ids.length && a.selecionados && ctx.postesSelecionados) ids = ctx.postesSelecionados();
  const nums = [], invalidos = [];
  for (const raw of ids) {
    const n = normalizarIdPosteIA(raw);
    if (Number.isInteger(n)) { if (!nums.includes(n)) nums.push(n); } else invalidos.push(String(raw));
  }
  return { nums, invalidos };
}
function resumoTrechoIA(t) {
  return {
    id: t.id, rede: t.rede, origem: t.origem, destino: t.destino, operacao: t.operacao,
    condutor: t.condutor, fases: t.fases, descricao: t.descricao, descricaoRemover: t.descricaoRemover || "",
    metragem: t.metragem, mapeamento: t.mapeamento,
  };
}
function resumoTextoIA(t, idx) {
  return {
    index: idx, id: t.id || "", texto: t.texto || "", x: t.x, y: t.y, h: t.h, rot: t.rot || 0,
    cor: t.cor, estilo: t.estilo, halign: t.halign, valign: t.valign, largura: t.largura || 0,
  };
}
function aplicarPropsCaboIA(t, args) {
  let mudou = false;
  const a = args || {};
  if (a.operacao && ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"].includes(a.operacao) && t.operacao !== a.operacao) {
    t.operacao = a.operacao; mudou = true;
  }
  if (a.condutor !== undefined && a.condutor !== null) {
    const c = String(a.condutor).trim();
    if (t.condutor !== c) {
      t.condutor = c;
      if (a.descricao === undefined) {
        const auto = descricaoFinal(t.condutor, t.rede, t.fases);
        t.descricao = auto.descricao; t.mapeamento = auto.mapeamento; t.avisoCondutor = auto.aviso || "";
      }
      mudou = true;
    }
  }
  if (a.fases !== undefined && a.fases !== null) {
    const f = String(a.fases).trim();
    if (t.fases !== f) { t.fases = f; mudou = true; }
  }
  if (a.descricao !== undefined && a.descricao !== null) {
    const d = String(a.descricao).trim();
    if (t.descricao !== d) {
      t.descricao = d;
      const auto = descricaoFinal(t.condutor, t.rede, t.fases);
      if (auto.descricao === t.descricao && auto.mapeamento === "exato") t.mapeamento = "exato";
      else if (t.descricao === String(t.condutor || "").trim()) t.mapeamento = "original";
      else t.mapeamento = "manual";
      mudou = true;
    }
  }
  const dr = a.descricao_remover !== undefined ? a.descricao_remover : a.descricaoRemover;
  if (dr !== undefined && dr !== null) {
    const d = String(dr).trim();
    if (t.descricaoRemover !== d) { t.descricaoRemover = d; mudou = true; }
  }
  if (a.metragem !== undefined && a.metragem !== null) {
    const m = Number(a.metragem);
    if (Number.isFinite(m) && t.metragem !== m) { t.metragem = m; mudou = true; }
  }
  if (mudou) t.anotacaoOriginal = false;
  return mudou;
}
function blocoPropsPosteIA() {
  const arr = { type: "array", items: { type: "string" } };
  return {
    operacao: { type: "string", enum: ["Instalar", "Manter", "Remover", "Substituir"] },
    tipo: { type: "string", enum: ["DT", "Circular", "Fibra"] },
    altura: { type: "integer", description: "Altura em metros" },
    esforco: { type: "string", description: "Esforço nominal em daN (ex.: 600)" },
    rotacao: { type: "number", description: "Rotação do bloco em graus" },
    estruturas: Object.assign({}, arr, { description: "Substitui a lista PRINCIPAL de estruturas conforme a operação do poste (Instalar/Substituir -> instalar; Manter -> manter; Remover -> remover)." }),
    estruturas_manter: Object.assign({}, arr, { description: "Estruturas existentes que permanecem (operacao Manter)" }),
    estruturas_instalar: Object.assign({}, arr, { description: "Estruturas a instalar (operacao Instalar/Substituir)" }),
    estruturas_remover: Object.assign({}, arr, { description: "Estruturas a remover (operacao Remover/Substituir)" }),
    estruturas_realoca: Object.assign({}, arr, { description: "Estruturas realocadas para este poste" }),
    estruturas_realocar_remover: Object.assign({}, arr, { description: "Estruturas realocadas retiradas deste poste" }),
    realocar: { type: "boolean" },
    realocar_remover: { type: "boolean" },
    baterramento: { type: "string" },
    ramais: { type: "string", description: "Ramais, um por linha (ex.: RT 03 AA)" },
  };
}
function ferramentasIA() {
  const fn = (name, description, props = {}, required = []) => ({
    type: "function",
    function: { name, description, parameters: { type: "object", properties: props, required } },
  });
  return [
    fn("analisar_projeto", "Lê e analisa o DXF/XLSX já abertos na tela do NeoCAD."),
    fn("resumo_projeto", "Resumo do projeto analisado (postes, trechos, problemas)."),
    fn("listar_pendencias", "Lista problemas/pendências, opcionalmente por severidade.",
      { severidade: { type: "string", enum: ["erro", "aviso", "info"] }, limite: { type: "integer" } }),
    fn("listar_postes", "Lista postes com operação, tipo, código, estruturas (manter/instalar/remover/realocar), sugestão e ângulo. Permite filtrar para depois alterar em lote.",
      { operacao: { type: "string", enum: ["Instalar", "Manter", "Remover", "Substituir"] }, tipo: { type: "string", enum: ["DT", "Circular", "Fibra"] }, estrutura: { type: "string", description: "Código de estrutura contido em qualquer lista do poste (ex.: N3)" }, busca: { type: "string", description: "Texto em id, código, operação, barramento ou estruturas" }, somente_sugeridos: { type: "boolean" }, selecionados: { type: "boolean", description: "Somente postes selecionados na tela" }, limite: { type: "integer" } }),
    fn("obter_selecao", "Retorna os postes e cabos selecionados na tela no momento."),
    fn("selecionar_postes", "Seleciona e destaca postes no desenho pelos ids (ex.: [\"P12\",\"P15\"]).",
      { ids: { type: "array", items: { type: "string" } } }, ["ids"]),
    fn("atualizar_poste", "Altera um poste pelo id (ex.: 'P12'), inclusive operação, tipo, altura, esforço, rotação, estruturas (manter/instalar/remover/realocar), barramento e ramais.",
      Object.assign({ id: { type: "string" } }, blocoPropsPosteIA()), ["id"]),
    fn("atualizar_postes", "Altera VÁRIOS postes em lote pelos ids (ex.: ['P1','P2','P5']) ou pelos selecionados (selecionados=true). Use para trocar estruturas de vários postes de uma vez.",
      Object.assign({ ids: { type: "array", items: { type: "string" } }, selecionados: { type: "boolean" } }, blocoPropsPosteIA())),
    fn("aplicar_estruturas_sugeridas", "Aplica a estrutura sugerida pela angulação nos postes (todos ou apenas os ids informados).",
      { ids: { type: "array", items: { type: "string" } } }),
    fn("listar_cabos", "Lista trechos com rede, operação, condutor, descrição, metragem e mapeamento.",
      { rede: { type: "string", enum: ["MT", "BT"] }, pendentes: { type: "boolean" }, limite: { type: "integer" } }),
    fn("atualizar_cabo", "Altera um cabo pelo id (ex.: 'MT:P2-P1'). Campos opcionais: descricao, operacao, condutor, fases, descricao_remover, metragem.",
      { id: { type: "string" }, descricao: { type: "string" }, operacao: { type: "string", enum: ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"] }, condutor: { type: "string" }, fases: { type: "string" }, descricao_remover: { type: "string" }, metragem: { type: "integer" } }, ["id"]),
    fn("obter_contexto_tela", "Retorna o centro da tela em coordenadas do mundo (x,y), escala do zoom, espaço ativo (modelo/layout), seleção atual e contagens do projeto. Use antes de posicionar algo em relação à tela."),
    fn("criar_poste", "CRIA um novo poste no projeto. Sem x/y (ou com posicao='centro_tela') cria no centro da tela; aceita ponto [x,y], posicao='centro_tela', relativo_a='P1' com dx/dy, e propriedades operacao, tipo, altura, esforco, rotacao, estruturas, baterramento, ramais.",
      {
        x: { type: "number" }, y: { type: "number" },
        ponto: { type: "array", items: { type: "number" }, description: "[x,y] em metros no mundo" },
        posicao: { type: "string", description: "'centro_tela' para usar o centro da tela" },
        relativo_a: { type: "string", description: "Id de um poste existente (ex.: 'P1')" },
        dx: { type: "number", description: "Deslocamento X em metros em relação a relativo_a ou ao centro" },
        dy: { type: "number", description: "Deslocamento Y em metros em relação a relativo_a ou ao centro" },
        operacao: { type: "string", enum: ["Instalar", "Manter", "Remover", "Substituir"] },
        tipo: { type: "string", enum: ["DT", "Circular", "Fibra"] },
        altura: { type: "integer" }, esforco: { type: "string" }, rotacao: { type: "number" },
        estruturas: { type: "array", items: { type: "string" } },
        estruturas_manter: { type: "array", items: { type: "string" } },
        estruturas_instalar: { type: "array", items: { type: "string" } },
        estruturas_remover: { type: "array", items: { type: "string" } },
        baterramento: { type: "string" }, ramais: { type: "string" },
      }),
    fn("remover_postes", "REMOVE postes do projeto pelos ids (ex.: ['P10','P11']) ou selecionados=true. Também remove os cabos ligados a eles.",
      { ids: { type: "array", items: { type: "string" } }, selecionados: { type: "boolean" } }),
    fn("mover_postes", "Move postes pelos ids usando deslocamento dx/dy (metros), ou destino x/y para um único poste, ou posicao='centro_tela' para mover o conjunto para o centro. Atualiza cabos e anotações ligados.",
      {
        ids: { type: "array", items: { type: "string" } }, selecionados: { type: "boolean" },
        dx: { type: "number" }, dy: { type: "number" }, x: { type: "number" }, y: { type: "number" },
        posicao: { type: "string" },
      }),
    fn("criar_cabo", "CRIA um cabo entre dois postes. rede MT ou BT; origem e destino aceitam 'P1'/'1'. Campos opcionais: operacao, condutor, fases, descricao, descricao_remover, metragem.",
      {
        rede: { type: "string", enum: ["MT", "BT"] },
        origem: { type: "string" }, destino: { type: "string" },
        operacao: { type: "string", enum: ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"] },
        condutor: { type: "string" }, fases: { type: "string" }, descricao: { type: "string" },
        descricao_remover: { type: "string" }, metragem: { type: "number" },
      }, ["origem", "destino"]),
    fn("remover_cabos", "REMOVE cabos pelos ids (ex.: ['MT:P1-P2']) ou selecionados=true.",
      { ids: { type: "array", items: { type: "string" } }, selecionados: { type: "boolean" } }),
    fn("criar_texto", "CRIA um texto MTEXT no desenho. Sem x/y cria no centro da tela. Opcionais: h (altura), rot (graus), cor (ACI), estilo, halign, valign, largura (caixa m).",
      {
        texto: { type: "string" }, x: { type: "number" }, y: { type: "number" },
        ponto: { type: "array", items: { type: "number" } }, posicao: { type: "string" },
        h: { type: "number" }, rot: { type: "number" }, cor: { type: "number" }, estilo: { type: "string" },
        halign: { type: "string", enum: ["left", "center", "right"] },
        valign: { type: "string", enum: ["top", "middle", "bottom"] }, largura: { type: "number" },
      }, ["texto"]),
    fn("listar_textos", "Lista os textos livres (MTEXT) do projeto com índice, posição e conteúdo.",
      { limite: { type: "integer" } }),
    fn("atualizar_texto", "ALTERA um texto livre pelo index (número retornado por listar_textos/criar_texto): texto, x, y, h, rot, cor, estilo, halign, valign, largura.",
      {
        index: { type: "integer" }, idx: { type: "integer" }, texto: { type: "string" },
        x: { type: "number" }, y: { type: "number" }, h: { type: "number" }, rot: { type: "number" },
        cor: { type: "number" }, estilo: { type: "string" }, halign: { type: "string" }, valign: { type: "string" }, largura: { type: "number" },
      }),
    fn("remover_textos", "REMOVE textos livres pelos índices (ex.: [0,2]) ou selecionado=true.",
      { indices: { type: "array", items: { type: "integer" } }, selecionado: { type: "boolean" } }),
    fn("listar_desenho", "Lista entidades do desenho (DXF importado e criadas) com índice, tipo, camada, bloco e quantidade de primitivas.",
      { limite: { type: "integer" } }),
    fn("criar_entidade", "CRIA geometria livre no desenho: tipo linha (a,b ou pontos [p1,p2]), polilinha (pontos), retangulo (a,b ou pontos), circulo (centro e raio), arco (centro, raio, a0, a1). Sem coordenadas usa centro da tela.",
      {
        tipo: { type: "string", enum: ["linha", "polilinha", "retangulo", "circulo", "arco"] },
        pontos: { type: "array", items: { type: "array", items: { type: "number" } }, description: "Lista de pontos [x,y]" },
        a: { type: "array", items: { type: "number" } }, b: { type: "array", items: { type: "number" } },
        centro: { type: "array", items: { type: "number" } }, x: { type: "number" }, y: { type: "number" },
        raio: { type: "number" }, r: { type: "number" }, a0: { type: "number" }, a1: { type: "number" },
        fechada: { type: "boolean" }, cor: { type: "number" }, largura: { type: "number" }, altura: { type: "number" },
      }, ["tipo"]),
    fn("remover_entidades_desenho", "REMOVE entidades do desenho pelos índices retornados por listar_desenho, ou selecionadas=true (entidade selecionada no canvas).",
      { indices: { type: "array", items: { type: "integer" } }, selecionadas: { type: "boolean" } }),
    fn("selecionar_cabos", "Seleciona e destaca cabos pelos ids (ex.: ['MT:P1-P2']) ou índices.",
      { ids: { type: "array", items: { type: "string" } }, indices: { type: "array", items: { type: "integer" } } }),
    fn("limpar_selecao", "Limpa a seleção atual do desenho."),
    fn("remover_selecao", "REMOVE os elementos atualmente selecionados no desenho (postes, cabos)."),
    fn("listar_estruturas", "Lista os códigos de estruturas disponíveis no catálogo (com nome e contexto) para usar em estruturas/estruturas_instalar/etc.",
      { busca: { type: "string" }, limite: { type: "integer" } }),
    fn("listar_camadas", "Lista camadas/layers disponíveis do desenho."),
    fn("calcular_esforco", "Executa o cálculo de esforço no motor Rust. modo='auto' (padrão) calcula o poste selecionado/informado pelo vão dos vizinhos; modo='rede' calcula a rede toda.",
      { modo: { type: "string", enum: ["auto", "rede"] }, poste: { type: "string" } }),
    fn("limpar_calculo", "Limpa o resultado e a camada temporária do cálculo de esforço."),
    fn("padronizar_projeto", "Padroniza o projeto (cabos, estruturas, anotações e/ou blocos) pelo perfil global.",
      { cabos: { type: "boolean" }, estruturas: { type: "boolean" }, anotacoes: { type: "boolean" }, blocos: { type: "boolean" } }),
    fn("organizar_anotacoes", "Reorganiza automaticamente as anotações para evitar sobreposição."),
    fn("enquadrar_desenho", "Enquadra o desenho na tela (zoom fit)."),
    fn("definir_ferramenta", "Ativa uma ferramenta do editor: select, mover, poste, cabo-mt, cabo-bt, texto, linha, polilinha, retangulo, circulo, arco, dividir, aparar, estender, viewport.",
      { nome: { type: "string" } }, ["nome"]),
    fn("desfazer", "Desfaz a última alteração do histórico."),
    fn("refazer", "Refaz a última alteração desfeita."),
    fn("exportar_dxf", "Gera o DXF final pronto para o CAD.", { caminho: { type: "string" } }),
    fn("salvar_json", "Salva o projeto normalizado em JSON.", { caminho: { type: "string" } }),
  ];
}

function msgIA(role, text) {
  S.ia.msgs.push({ role, text });
  renderChatIA();
}
function renderChatIA() {
  const box = $("#epIaChat");
  if (!box) return;
  box.innerHTML = "";
  for (const m of S.ia.msgs) {
    const el = document.createElement("div");
    el.className = "ep-msg " + (m.role === "tool" ? "tool" : m.role === "error" ? "error" : m.role);
    el.textContent = m.text;
    box.appendChild(el);
  }
  if (S.ia.enviando) {
    const el = document.createElement("div");
    el.className = "ep-msg tool";
    el.textContent = S.ia.ouvindo ? "IA pensando… (microfone ligado)" : "IA pensando…";
    box.appendChild(el);
  }
  box.scrollTop = box.scrollHeight;
}
function boasVindasIA() {
  return "Olá! Sou um agente do NeoCAD: posso analisar o DXF/XLSX do eProject, criar/alterar/remover postes, cabos, textos e geometria livre, trocar estruturas de qualquer poste (ou em lote), calcular esforço, padronizar, organizar anotações, selecionar/mover elementos, usar servidores MCP configurados e gerar DXF/JSON.\n\nExemplos: \"Crie um poste no centro da tela\", \"Crie um cabo MT entre P1 e P2\", \"Remova o poste P10\", \"Desenhe um círculo de raio 5 no centro\", \"Troque as estruturas dos postes P41, P42 e P50 para N3, N4\", \"Calcule o esforço do poste P2\". Use o microfone para ditar.";
}

function renderStatusMcp(extra) {
  const el = $("#epIaMcpStatus");
  if (!el) return;
  if (typeof extra === "string") { el.textContent = extra; el.className = "ep-ia-mcp-status"; return; }
  const st = S.ia.mcpStatus;
  if (Array.isArray(st) && st.length) {
    el.textContent = st.map((x) => (x.ok ? "✓ " : "✗ ") + x.texto).join(" · ");
    el.className = "ep-ia-mcp-status " + (st.every((x) => x.ok) ? "ok" : (st.some((x) => x.ok) ? "" : "err"));
    return;
  }
  const ativos = servidoresMcpAtivos();
  if (ativos.length) {
    el.textContent = ativos.length + " servidor(es) MCP configurado(s) — clique Atualizar MCP ou envie uma mensagem.";
    el.className = "ep-ia-mcp-status";
  } else {
    el.textContent = "Nenhum servidor MCP conectado.";
    el.className = "ep-ia-mcp-status";
  }
}
function servidoresMcpAtivos() {
  const lista = Array.isArray(S.ia.cfg.mcp) ? S.ia.cfg.mcp : [];
  return lista.filter((s) => {
    if (!s || s.ativo === false) return false;
    if (s.tipo === "stdio" || (!s.url && s.command)) return !!s.command;
    return !!s.url;
  });
}

function ponteDesktopIA() {
  try {
    if (typeof window !== "undefined" && window.desktop) return window.desktop;
    if (typeof globalThis !== "undefined" && globalThis.desktop) return globalThis.desktop;
  } catch (e) { /* */ }
  return null;
}
function preencherCamposConfigIA() {
  const cfg = S.ia.cfg || {};
  if ($("#epIaKey")) $("#epIaKey").value = cfg.apiKey || "";
  if ($("#epIaModel")) $("#epIaModel").value = cfg.model || "deepseek-v4.1-flash";
  if ($("#epIaBase")) $("#epIaBase").value = cfg.baseUrl || "https://opencode.ai/inference/openai/v1";
  const mcpEl = $("#epIaMcp");
  if (mcpEl && (typeof document === "undefined" || document.activeElement !== mcpEl)) {
    const lista = Array.isArray(cfg.mcp) ? cfg.mcp : [];
    mcpEl.value = lista.length ? JSON.stringify(lista, null, 2) : "";
  }
  if ($("#epIaModelBadge")) $("#epIaModelBadge").textContent = cfg.model ? "· " + cfg.model : "";
}
async function persistirConfigIA(cfg) {
  const dados = JSON.stringify(cfg || {});
  const desktop = ponteDesktopIA();
  if (desktop && typeof desktop.wsPut === "function") {
    try {
      const r = await desktop.wsPut(WS_KEY_IA, dados);
      return r !== false;
    } catch (e) { /* tenta fallback abaixo */ }
  }
  try {
    localStorage.setItem(WS_KEY_IA, dados);
    return true;
  } catch (e) {
    return false;
  }
}
async function carregarConfigIADisco() {
  const desktop = ponteDesktopIA();
  let salvo = "";
  try {
    if (desktop && typeof desktop.wsGet === "function") salvo = (await desktop.wsGet(WS_KEY_IA)) || "";
    else salvo = localStorage.getItem(WS_KEY_IA) || "";
  } catch (e) { salvo = ""; }
  if (!salvo) {
    // Migra uma configuracao que so existia no localStorage da sessao atual.
    const atual = S.ia.cfg || {};
    if (atual.apiKey || atual.baseUrl || (Array.isArray(atual.mcp) && atual.mcp.length)) {
      await persistirConfigIA(atual);
    }
    return false;
  }
  let cfg = null;
  try { cfg = JSON.parse(salvo); } catch (e) { cfg = null; }
  if (!cfg || typeof cfg !== "object") return false;
  S.ia.cfg = Object.assign({}, S.ia.cfg, {
    apiKey: typeof cfg.apiKey === "string" ? cfg.apiKey : "",
    model: typeof cfg.model === "string" && cfg.model.trim() ? cfg.model.trim() : (S.ia.cfg.model || "deepseek-v4.1-flash"),
    baseUrl: typeof cfg.baseUrl === "string" && cfg.baseUrl.trim() ? cfg.baseUrl.trim() : (S.ia.cfg.baseUrl || "https://opencode.ai/inference/openai/v1"),
    mcp: Array.isArray(cfg.mcp) ? normalizarConfigMcp(cfg.mcp) : [],
  });
  S.ia.mcpDirty = true;
  try { localStorage.setItem(LS.ia, JSON.stringify(S.ia.cfg)); } catch (e) { /* */ }
  preencherCamposConfigIA();
  renderStatusMcp();
  return true;
}

async function salvarConfigIA(silencioso) {
  if ($("#epIaKey")) S.ia.cfg.apiKey = ($("#epIaKey").value || "").trim();
  if ($("#epIaModel")) S.ia.cfg.model = ($("#epIaModel").value || "deepseek-v4.1-flash").trim();
  if ($("#epIaBase")) S.ia.cfg.baseUrl = ($("#epIaBase").value || "https://opencode.ai/inference/openai/v1").trim();
  try {
    S.ia.cfg.mcp = interpretarConfigMcp($("#epIaMcp") ? $("#epIaMcp").value : "");
  } catch (e) {
    toast.error("MCP", e.message || String(e));
    return false;
  }
  S.ia.mcpDirty = true;
  try { localStorage.setItem(LS.ia, JSON.stringify(S.ia.cfg)); } catch (e) { /* */ }
  const salvoDisco = await persistirConfigIA(S.ia.cfg);
  if ($("#epIaModelBadge")) $("#epIaModelBadge").textContent = S.ia.cfg.model ? "· " + S.ia.cfg.model : "";
  renderStatusMcp();
  if (!silencioso) {
    const n = (S.ia.cfg.mcp || []).length;
    if (salvoDisco) {
      toast.success("Configuração da IA salva", (n ? `${n} servidor(es) MCP configurado(s)` : "Sem servidores MCP") + " · salva na máquina do usuário");
    } else {
      toast.warning("Configuração da IA", "Não foi possível gravar no disco do usuário; ela vale só nesta sessão.");
    }
  }
  return salvoDisco;
}

async function postJsonIA(url, headers, body, timeoutMs) {
  if (window.desktop?.eprojectHttpPost) {
    const r = await window.desktop.eprojectHttpPost(url, headers, body, timeoutMs || 120000);
    if (!r) throw new Error("Sem resposta HTTP.");
    if (r.error && !r.status) throw new Error(r.error);
    return { ok: !!r.ok, status: r.status || 0, text: r.text || "", headers: r.headers || {} };
  }
  const resp = await fetch(url, { method: "POST", headers, body });
  const text = await resp.text();
  const hd = {};
  try { resp.headers.forEach((v, k) => { hd[k.toLowerCase()] = v; }); } catch (e) { /* */ }
  return { ok: resp.ok, status: resp.status, text, headers: hd };
}

async function chamarIA(mensagens, ferramentas) {
  const corpoObj = { model: S.ia.cfg.model, messages: mensagens, temperature: 0.1 };
  if (Array.isArray(ferramentas) && ferramentas.length) {
    corpoObj.tools = ferramentas;
    corpoObj.tool_choice = "auto";
  }
  const url = S.ia.cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions";
  const r = await postJsonIA(url, cabecalhosChatIA(S.ia.cfg.baseUrl, S.ia.cfg.apiKey), JSON.stringify(corpoObj), 120000);
  if (!r.ok) throw new Error(r.status >= 400 ? `HTTP ${r.status}: ${String(r.text || "").slice(0, 300)}` : "falha na API");
  let json;
  try { json = JSON.parse(r.text); } catch (e) { throw new Error("Resposta inválida da API: " + String(r.text).slice(0, 300)); }
  if (json.error) throw new Error(json.error.message || String(json.error));
  const escolha = (json.choices || [])[0];
  if (!escolha) throw new Error("A API não retornou escolhas.");
  return escolha.message || {};
}

/* ------------------------------------------------------------- MCP -------- */
function cabecalhosMcp(server, sessao) {
  const h = Object.assign({ "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, server.headers || {});
  if (sessao && sessao.id) h["Mcp-Session-Id"] = sessao.id;
  if (sessao && sessao.protocolo) h["MCP-Protocol-Version"] = sessao.protocolo;
  return h;
}
async function postMcpHttps(server, payload, sessao) {
  const r = await postJsonIA(server.url, cabecalhosMcp(server, sessao), JSON.stringify(payload), 120000);
  if (r.headers && r.headers["mcp-session-id"] && sessao) sessao.id = r.headers["mcp-session-id"];
  return r;
}
async function mcpHttpInicializar(server) {
  const sessao = server._sessao || (server._sessao = { id: "", protocolo: "", ok: false });
  sessao.id = ""; sessao.ok = false; sessao.protocolo = "";
  const r = await postMcpHttps(server, {
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: MCP_PROTO, capabilities: {}, clientInfo: { name: "NeoGrid NeoCAD", version: "3.3.0" } },
  }, sessao);
  if (!r.ok) throw new Error("MCP HTTP " + r.status + ": " + String(r.text || "").slice(0, 200));
  const resp = parseRespostaMcp(r);
  if (!resp) throw new Error("MCP initialize: resposta vazia");
  if (resp.error) throw new Error("MCP initialize: " + (resp.error.message || JSON.stringify(resp.error)));
  sessao.protocolo = String((resp.result && resp.result.protocolVersion) || MCP_PROTO);
  try {
    await postMcpHttps(server, { jsonrpc: "2.0", method: "notifications/initialized", params: {} }, sessao);
  } catch (e) { /* alguns servidores nao respondem a notificacao */ }
  sessao.ok = true;
  return resp.result || {};
}
async function mcpHttpChamar(server, method, params) {
  const sessao = server._sessao || (server._sessao = { id: "", protocolo: "", ok: false });
  const tinhaSessao = !!sessao.ok;
  if (!sessao.ok) await mcpHttpInicializar(server);
  const executar = async () => {
    const r = await postMcpHttps(server, { jsonrpc: "2.0", id: 2, method, params: params || {} }, sessao);
    if (!r.ok) throw new Error("MCP HTTP " + r.status + ": " + String(r.text || "").slice(0, 240));
    const resp = parseRespostaMcp(r);
    if (!resp) throw new Error("MCP " + method + ": resposta vazia");
    if (resp.error) throw new Error("MCP " + method + ": " + (resp.error.message || JSON.stringify(resp.error)));
    return resp.result;
  };
  try {
    return await executar();
  } catch (e) {
    if (!tinhaSessao) throw e;
    sessao.ok = false; sessao.id = "";
    await mcpHttpInicializar(server);
    return await executar();
  }
}
async function mcpStdioChamar(server, method, params) {
  if (!window.desktop?.eprojectMcpStdio) {
    throw new Error("MCP local (stdio) requer o app desktop. Use um servidor MCP remoto (URL) ou rode no app instalado.");
  }
  const mensagens = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: MCP_PROTO, capabilities: {}, clientInfo: { name: "NeoGrid NeoCAD", version: "3.3.0" } } },
    { jsonrpc: "2.0", method: "notifications/initialized", params: {} },
    { jsonrpc: "2.0", id: 2, method, params: params || {} },
  ].map((m) => JSON.stringify(m)).join("\n");
  const r = await window.desktop.eprojectMcpStdio(server.command, server.args || [], server.env || {}, mensagens, 120000);
  if (!r || !r.ok) throw new Error("MCP stdio: " + ((r && r.error) || ("falha ao executar " + server.command)));
  const respostas = [];
  for (const l of Array.isArray(r.lines) ? r.lines : []) {
    try { const o = JSON.parse(l); if (o && typeof o === "object") respostas.push(o); } catch (e) { /* ignora log */ }
  }
  const erroInit = respostas.find((o) => o.id === 1 && o.error);
  if (erroInit) throw new Error("MCP initialize: " + (erroInit.error.message || JSON.stringify(erroInit.error)));
  const resp = respostas.find((o) => o.id === 2);
  if (!resp) {
    const stderr = String(r.stderr || "").trim().slice(0, 300);
    throw new Error("MCP stdio: sem resposta para " + method + (r.timedOut ? " (timeout)" : "") + (stderr ? " — " + stderr : ""));
  }
  if (resp.error) throw new Error("MCP " + method + ": " + (resp.error.message || JSON.stringify(resp.error)));
  return resp.result;
}
async function mcpChamar(server, method, params) {
  if (server.tipo === "stdio" || (!server.url && server.command)) return mcpStdioChamar(server, method, params);
  return mcpHttpChamar(server, method, params);
}
async function descobrirMcp(opcoes = {}) {
  const servidores = servidoresMcpAtivos();
  const ferramentas = [];
  const mapa = {};
  const status = [];
  for (const server of servidores) {
    try {
      const res = await mcpChamar(server, "tools/list", {});
      const tools = Array.isArray(res && res.tools) ? res.tools : [];
      const slugSrv = String(server.nome || "mcp").toLowerCase().replace(/[^a-z0-9_-]+/g, "_").slice(0, 18) || "mcp";
      let n = 0;
      for (const t of tools) {
        if (!t || !t.name) continue;
        const slugTool = String(t.name).replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 38) || "tool";
        let nomeComp = ("mcp__" + slugSrv + "__" + slugTool).slice(0, 64);
        let sufixo = 2;
        while (mapa[nomeComp]) nomeComp = (nomeComp.slice(0, 59) + "_" + (sufixo++)).slice(0, 64);
        mapa[nomeComp] = { servidor: server, ferramenta: t.name };
        const schema = t.inputSchema && typeof t.inputSchema === "object" ? Object.assign({}, t.inputSchema) : {};
        schema.type = "object";
        if (!schema.properties || typeof schema.properties !== "object") schema.properties = {};
        ferramentas.push({
          type: "function",
          function: {
            name: nomeComp,
            description: ("[MCP " + server.nome + "] " + (t.description || t.name)).slice(0, 900),
            parameters: schema,
          },
        });
        n++;
      }
      status.push({ nome: server.nome, ok: true, texto: server.nome + ": " + n + " ferramenta(s)" });
    } catch (e) {
      const msg = (e && e.message) || String(e);
      status.push({ nome: server.nome, ok: false, texto: server.nome + ": " + msg.slice(0, 180) });
      if (!opcoes.silencioso) toast.warning("MCP " + server.nome, msg);
    }
  }
  S.ia.mcpFerramentas = ferramentas;
  S.ia.mcpMapa = mapa;
  S.ia.mcpStatus = status;
  S.ia.mcpDirty = false;
  renderStatusMcp();
  return { ferramentas, mapa, status };
}
async function executarFerramentaMcp(nomeComp, args) {
  const info = (S.ia.mcpMapa || {})[nomeComp];
  if (!info) return respIA({ ok: false, erro: "Ferramenta MCP desconhecida: " + nomeComp });
  try {
    const res = await mcpChamar(info.servidor, "tools/call", { name: info.ferramenta, arguments: args || {} });
    const resumo = resumoResultadoMcp(res);
    return respIA(Object.assign({ mcp: info.servidor.nome, ferramenta: info.ferramenta }, resumo));
  } catch (e) {
    return respIA({ ok: false, mcp: info.servidor.nome, ferramenta: info.ferramenta, erro: e.message || String(e) });
  }
}
async function atualizarMcpIA() {
  if (!(await salvarConfigIA(true))) return;
  S.ia.mcpStatus = null;
  if (!servidoresMcpAtivos().length) {
    S.ia.mcpFerramentas = []; S.ia.mcpMapa = {}; S.ia.mcpDirty = false;
    renderStatusMcp();
    toast.info("MCP", "Nenhum servidor MCP configurado.");
    return;
  }
  renderStatusMcp("Conectando aos servidores MCP…");
  const r = await descobrirMcp({ silencioso: true });
  const ok = (r.status || []).filter((x) => x.ok).length;
  if (ok) toast.success("MCP", `${ok} servidor(es) conectado(s) · ${r.ferramentas.length} ferramenta(s)`);
  else toast.warning("MCP", "Nenhum servidor MCP respondeu — veja o status na configuração.");
}

function respIA(dados) { return JSON.stringify(dados); }

async function iaExecutarFerramenta(nome, args) {
  if (nome === "analisar_projeto") {
    if (!S.dxf && !S.xlsx) return respIA({ ok: false, erro: "Nenhum arquivo aberto." });
    await ctx.analisarProjeto();
    return respIA({ ok: true, resumo: resumo(S.projeto), texto: JSON.stringify(resumo(S.projeto)) });
  }
  if (!S.projeto) return respIA({ ok: false, erro: "Nenhum projeto analisado ainda." });
  const proj = S.projeto;
  if (nome === "resumo_projeto") return respIA({ ok: true, resumo: resumo(proj), avisos: proj.avisos });
  if (nome === "listar_pendencias") {
    const sev = String(args.severidade || "").trim().toLowerCase();
    const limite = Number(args.limite) || 60;
    const itens = proj.problemas.filter((q) => !sev || q.severidade === sev);
    return respIA({ ok: true, total: itens.length, itens: itens.slice(0, limite) });
  }
  if (nome === "listar_postes") {
    const limite = Math.max(1, Math.min(500, Number(args.limite) || 100));
    const sel = new Set(ctx.postesSelecionados ? ctx.postesSelecionados() : []);
    const qEstrutura = String(args.estrutura || "").trim().toUpperCase();
    const qBusca = String(args.busca || "").trim().toUpperCase();
    let lista = proj.postes.slice();
    if (args.operacao) lista = lista.filter((p) => p.operacao === args.operacao);
    if (args.tipo) lista = lista.filter((p) => p.tipo === args.tipo);
    if (args.somente_sugeridos) lista = lista.filter((p) => !!p.estruturaSugerida);
    if (args.selecionados) lista = lista.filter((p) => sel.has(p.numero));
    if (qEstrutura) {
      lista = lista.filter((p) => {
        const todas = [].concat(p.estruturasManter || [], p.estruturasInstalar || [], p.estruturasRemover || [], p.estruturasRealoca || [], p.estruturasRealocarRemover || []);
        return todas.some((x) => String(x || "").toUpperCase().includes(qEstrutura)) || String(p.codigoDescricao || "").toUpperCase().includes(qEstrutura);
      });
    }
    if (qBusca) {
      lista = lista.filter((p) => {
        const todas = [].concat(p.estruturasManter || [], p.estruturasInstalar || [], p.estruturasRemover || [], p.estruturasRealoca || [], p.estruturasRealocarRemover || []).join(" ");
        return [p.id, p.codigoDescricao, p.operacao, p.tipo, p.baterramento, p.ramais, todas].join(" ").toUpperCase().includes(qBusca);
      });
    }
    return respIA({ ok: true, total: lista.length, itens: lista.slice(0, limite).map(resumoPosteIA) });
  }
  if (nome === "obter_selecao") {
    const nums = ctx.postesSelecionados ? ctx.postesSelecionados() : [];
    const postes = nums.map((n) => proj.postes.find((p) => p.numero === n)).filter(Boolean).map(resumoPosteIA);
    const idxs = ctx.trechosSelecionados ? ctx.trechosSelecionados() : [];
    const cabos = idxs.map((i) => proj.trechos[i]).filter(Boolean).map((t) => ({ id: t.id, rede: t.rede, operacao: t.operacao, descricao: t.descricao, metragem: t.metragem }));
    return respIA({ ok: true, postes, cabos });
  }
  if (nome === "selecionar_postes") {
    const nums = (Array.isArray(args.ids) ? args.ids : []).map(normalizarIdPosteIA).filter((n) => Number.isInteger(n));
    if (!nums.length) return respIA({ ok: false, erro: "Informe ids de postes (ex.: ['P1','P2'])." });
    if (!ctx.selecionarPostes) return respIA({ ok: false, erro: "Seleção indisponível." });
    ctx.selecionarPostes(nums);
    return respIA({ ok: true, selecionados: nums.map((n) => "P" + n) });
  }
  if (nome === "obter_contexto_tela") {
    const c = centroTelaIA();
    const espaco = (S.editor && S.editor.espacoAtivo) || "modelo";
    const selPostes = ctx.postesSelecionados ? ctx.postesSelecionados() : [];
    const selCabos = ctx.trechosSelecionados ? ctx.trechosSelecionados() : [];
    return respIA({
      ok: true,
      centro_tela: { x: c[0], y: c[1] },
      espaco, layout: espaco !== "modelo" ? espaco : null,
      view: { scale: S.view && S.view.scale, ox: S.view && S.view.ox, oy: S.view && S.view.oy },
      canvas: { w: S.canvas && S.canvas.w, h: S.canvas && S.canvas.h },
      selecao: {
        postes: selPostes, cabos: selCabos,
        texto: S.editor && S.editor.textoSelecionado != null ? S.editor.textoSelecionado : null,
        entidade: S.editor && S.editor.dxfSel ? S.editor.dxfSel.entIdx : null,
      },
      contagens: { postes: proj.postes.length, trechos: proj.trechos.length, textos: (proj.textos || []).length, desenho: (proj.desenho || []).length },
      ferramenta: S.editor && S.editor.ferramenta,
    });
  }
  if (nome === "listar_estruturas") {
    const q = String(args.busca || "").trim().toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    const limite = Math.max(1, Math.min(500, Number(args.limite) || 200));
    const normalizar = (e) => Array.isArray(e) ? { codigo: String(e[0] || ""), nome: String(e[1] || ""), contexto: String(e[2] || "") } : { codigo: String(e.codigo || e.id || ""), nome: String(e.nome || ""), contexto: String(e.contexto || e.descricao || "") };
    let itens = (ESTRUTURAS || []).map(normalizar);
    if (q) itens = itens.filter((e) => (e.codigo + " " + e.nome + " " + e.contexto).toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").includes(q));
    return respIA({ ok: true, total: itens.length, itens: itens.slice(0, limite) });
  }
  if (nome === "listar_camadas") {
    let camadas = [];
    try { camadas = editor.listaLayers ? editor.listaLayers() : []; } catch (e) { camadas = []; }
    return respIA({ ok: true, camadas: camadas });
  }
  if (nome === "criar_poste") {
    if (ctx.irParaModelo) ctx.irParaModelo();
    const pos = resolverPontoIA(args || {});
    let novo = null;
    editarIA("IA: criar poste", () => {
      novo = editor.criarPosteEditor(pos[0], pos[1], {});
      if (novo) {
        aplicarPropsPosteIA(novo, args || {});
        revalidarEstruturas(proj);
      }
    });
    if (!novo) return respIA({ ok: false, erro: "Não foi possível criar o poste." });
    S.selecionado = { tipo: "poste", numero: novo.numero };
    S.editor.selecionados = new Set([editor.chavePoste(novo.numero)]);
    if (ctx.selecionarPostes) ctx.selecionarPostes([novo.numero]);
    else {
      if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
    }
    return respIA({ ok: true, poste: resumoPosteIA(novo), posicao: { x: novo.x, y: novo.y } });
  }
  if (nome === "remover_postes") {
    const { nums, invalidos } = idsPostesIA(args || {});
    if (!nums.length) return respIA({ ok: false, erro: "Informe os ids dos postes a remover (ex.: ['P10']) ou selecionados=true." });
    const set = new Set(nums);
    const existentes = proj.postes.filter((p) => set.has(p.numero)).map((p) => "P" + p.numero);
    if (!existentes.length) return respIA({ ok: false, erro: "Nenhum poste encontrado: " + nums.map((n) => "P" + n).join(", ") });
    let removidos = 0, cabosRemovidos = 0;
    editarIA("IA: remover postes " + existentes.slice(0, 8).join(", "), () => {
      const antesT = proj.trechos.length;
      proj.trechos = proj.trechos.filter((t) => !set.has(t.origem) && !set.has(t.destino));
      cabosRemovidos = antesT - proj.trechos.length;
      const antesP = proj.postes.length;
      proj.postes = proj.postes.filter((p) => !set.has(p.numero));
      removidos = antesP - proj.postes.length;
      revalidarEstruturas(proj);
    });
    return respIA({ ok: true, removidos, ids: existentes, cabos_removidos: cabosRemovidos, nao_encontrados: invalidos });
  }
  if (nome === "mover_postes") {
    const { nums, invalidos } = idsPostesIA(args || {});
    if (!nums.length) return respIA({ ok: false, erro: "Informe os ids dos postes a mover." });
    const alvos = proj.postes.filter((p) => nums.includes(p.numero));
    if (!alvos.length) return respIA({ ok: false, erro: "Nenhum poste encontrado: " + nums.map((n) => "P" + n).join(", ") });
    let dx, dy;
    if (args.dx != null || args.dy != null) { dx = Number(args.dx) || 0; dy = Number(args.dy) || 0; }
    else if (args.x != null || args.y != null) {
      const cx = alvos.reduce((s, p) => s + p.x, 0) / alvos.length;
      const cy = alvos.reduce((s, p) => s + p.y, 0) / alvos.length;
      dx = (args.x != null ? Number(args.x) : cx) - cx;
      dy = (args.y != null ? Number(args.y) : cy) - cy;
    } else if (args.posicao && /centro|meio|tela/i.test(String(args.posicao))) {
      const c = centroTelaIA();
      const cx = alvos.reduce((s, p) => s + p.x, 0) / alvos.length;
      const cy = alvos.reduce((s, p) => s + p.y, 0) / alvos.length;
      dx = c[0] - cx; dy = c[1] - cy;
    } else return respIA({ ok: false, erro: "Informe dx/dy, x/y ou posicao='centro_tela'." });
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return respIA({ ok: false, erro: "Deslocamento inválido." });
    const set = new Set(nums);
    editarIA("IA: mover postes " + alvos.map((p) => p.id).slice(0, 8).join(", "), () => {
      for (const p of alvos) {
        p.x += dx; p.y += dy;
        if (Array.isArray(p.anotacaoPos)) p.anotacaoPos = [p.anotacaoPos[0] + dx, p.anotacaoPos[1] + dy];
        if (Array.isArray(p.anotacaoOffset)) p.anotacaoOffset = [p.anotacaoOffset[0] + dx, p.anotacaoOffset[1] + dy];
      }
      for (const t of proj.trechos) {
        const toca = set.has(t.origem) || set.has(t.destino);
        if (!toca) continue;
        if (set.has(t.origem)) {
          if (Array.isArray(t.inicio)) t.inicio = [t.inicio[0] + dx, t.inicio[1] + dy];
          else { const a = acharPoste(t.origem); if (a) t.inicio = [a.x, a.y]; }
        }
        if (set.has(t.destino)) {
          if (Array.isArray(t.fim)) t.fim = [t.fim[0] + dx, t.fim[1] + dy];
          else { const b = acharPoste(t.destino); if (b) t.fim = [b.x, b.y]; }
        }
        if (Array.isArray(t.anotacaoPos)) t.anotacaoPos = [t.anotacaoPos[0] + dx, t.anotacaoPos[1] + dy];
        if (Array.isArray(t.anotacaoOffset)) t.anotacaoOffset = [t.anotacaoOffset[0] + dx, t.anotacaoOffset[1] + dy];
      }
      sincronizarAncoragensBT(proj);
      for (const t of proj.trechos) {
        const toca = set.has(t.origem) || set.has(t.destino);
        if (toca) editor.recalcularMetragem(t);
      }
      revalidarEstruturas(proj);
    });
    return respIA({ ok: true, movidos: alvos.length, delta: { dx, dy }, postes: alvos.map((p) => ({ id: p.id, x: p.x, y: p.y })), nao_encontrados: invalidos });
  }
  if (nome === "criar_cabo") {
    const rede = String(args.rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
    let aNum = normalizarIdPosteIA(args.origem), bNum = normalizarIdPosteIA(args.destino);
    if ((!Number.isInteger(aNum) || !Number.isInteger(bNum)) && ctx.postesSelecionados) {
      const sel = ctx.postesSelecionados();
      if (sel.length === 2) { aNum = sel[0]; bNum = sel[1]; }
    }
    if (!Number.isInteger(aNum) || !Number.isInteger(bNum)) return respIA({ ok: false, erro: "Informe origem e destino (ex.: 'P1' e 'P2')." });
    if (aNum === bNum) return respIA({ ok: false, erro: "Origem e destino precisam ser postes diferentes." });
    const pA = acharPoste(aNum), pB = acharPoste(bNum);
    if (!pA || !pB) return respIA({ ok: false, erro: "Poste não encontrado: " + [!pA ? "P" + aNum : "", !pB ? "P" + bNum : ""].filter(Boolean).join(", ") });
    let novo = null;
    editarIA("IA: criar cabo " + rede + " P" + aNum + "-P" + bNum, () => {
      novo = editor.criarCaboEditor(rede, aNum, bNum);
      if (novo) {
        aplicarPropsCaboIA(novo, args || {});
        revalidarEstruturas(proj);
      }
    });
    if (!novo) return respIA({ ok: false, erro: "Não foi possível criar o cabo." });
    return respIA({ ok: true, cabo: resumoTrechoIA(novo) });
  }
  if (nome === "remover_cabos") {
    const alvos = new Set();
    const ids = Array.isArray(args.ids) ? args.ids : (args.id != null ? [args.id] : []);
    for (const id of ids) {
      const t = proj.trechoPorId ? proj.trechoPorId(String(id)) : proj.trechos.find((x) => x.id === String(id));
      if (t) alvos.add(t);
    }
    if (args.selecionados && ctx.trechosSelecionados) {
      for (const idx of ctx.trechosSelecionados()) if (proj.trechos[idx]) alvos.add(proj.trechos[idx]);
    }
    if (!alvos.size) return respIA({ ok: false, erro: "Nenhum cabo encontrado para remover." });
    const idsRem = Array.from(alvos).map((t) => t.id);
    editarIA("IA: remover cabos " + idsRem.slice(0, 6).join(", "), () => {
      proj.trechos = proj.trechos.filter((t) => !alvos.has(t));
      revalidarEstruturas(proj);
    });
    return respIA({ ok: true, removidos: idsRem.length, ids: idsRem });
  }
  if (nome === "criar_texto") {
    const texto = String(args.texto == null ? "" : args.texto);
    if (!texto.trim()) return respIA({ ok: false, erro: "Informe o texto a criar." });
    const pos = resolverPontoIA(args || {});
    let novo = null;
    editarIA("IA: criar texto MTEXT", () => {
      novo = editor.adicionarTextoEditor({
        texto, x: pos[0], y: pos[1], h: args.h, rot: args.rot, cor: args.cor,
        estilo: args.estilo, halign: args.halign, valign: args.valign, largura: args.largura,
      });
      if (novo) {
        S.editor.selecionados = new Set();
        S.selecionado = null;
        S.editor.dxfSel = null;
        S.editor.textoSelecionado = proj.textos.length - 1;
      }
    });
    if (!novo) return respIA({ ok: false, erro: "Não foi possível criar o texto." });
    if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
    return respIA({ ok: true, texto: resumoTextoIA(novo, proj.textos.length - 1) });
  }
  if (nome === "listar_textos") {
    const limite = Math.max(1, Math.min(500, Number(args.limite) || 200));
    const lista = (proj.textos || []).map((t, i) => resumoTextoIA(t, i));
    return respIA({ ok: true, total: lista.length, itens: lista.slice(0, limite) });
  }
  if (nome === "atualizar_texto") {
    const idx = Number(args.index != null ? args.index : args.idx);
    if (!Number.isInteger(idx) || !(proj.textos || [])[idx]) return respIA({ ok: false, erro: "Informe o index válido de um texto (use listar_textos)." });
    let atualizado = null;
    editarIA("IA: atualizar texto " + idx, () => {
      const dados = {};
      for (const k of ["texto", "x", "y", "h", "rot", "cor", "estilo", "halign", "valign", "largura"]) if (args[k] !== undefined) dados[k] = args[k];
      atualizado = editor.atualizarTextoEditor(idx, dados);
    });
    return respIA({ ok: !!atualizado, texto: atualizado ? resumoTextoIA(atualizado, idx) : null });
  }
  if (nome === "remover_textos") {
    const idxs = new Set();
    if (Array.isArray(args.indices)) for (const v of args.indices) { const n = Number(v); if (Number.isInteger(n)) idxs.add(n); }
    if (args.selecionado && S.editor && S.editor.textoSelecionado != null) idxs.add(Number(S.editor.textoSelecionado));
    const validos = Array.from(idxs).filter((n) => n >= 0 && n < (proj.textos || []).length).sort((a, b) => b - a);
    if (!validos.length) return respIA({ ok: false, erro: "Informe os índices dos textos (use listar_textos) ou selecionado=true." });
    editarIA("IA: remover textos", () => {
      for (const n of validos) editor.removerTextoEditor(n);
      if (S.editor && S.editor.textoSelecionado != null && idxs.has(S.editor.textoSelecionado)) S.editor.textoSelecionado = null;
    });
    return respIA({ ok: true, removidos: validos.length, indices: validos });
  }
  if (nome === "listar_desenho") {
    const limite = Math.max(1, Math.min(500, Number(args.limite) || 200));
    const lista = (proj.desenho || []).map((ent, idx) => ({
      index: idx, tipo: ent.tipo || "", camada: ent.camada || "0", bloco: ent.bloco || "",
      usuario: !!ent.usuario, prims: (ent.prims || []).length, vinculoProjeto: !!ent.vinculoProjeto,
      temTexto: (ent.prims || []).some((p) => p && p.t === "text"),
    }));
    return respIA({ ok: true, total: lista.length, itens: lista.slice(0, limite) });
  }
  if (nome === "criar_entidade") {
    const tipo = String(args.tipo || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
    const cor = Number(args.cor) > 0 ? Number(args.cor) : 7;
    const centro = centroTelaIA();
    const pts = Array.isArray(args.pontos) ? args.pontos.map(pontoArrayIA).filter(Boolean) : [];
    const pA = pontoArrayIA(args.a) || pts[0] || null;
    const pB = pontoArrayIA(args.b) || pts[1] || null;
    let ent = null;
    editarIA("IA: criar " + (tipo || "entidade"), () => {
      if (tipo === "linha" || tipo === "line") {
        const a = pA || centro;
        const b = pB || [a[0] + 10, a[1]];
        ent = editor.criarEntidadeLinha(a, b, cor);
      } else if (tipo === "polilinha" || tipo === "polilinha_fechada" || tipo === "polyline") {
        if (pts.length >= 2) ent = editor.criarEntidadePolilinha(pts, !!args.fechada, cor);
      } else if (tipo === "retangulo" || tipo === "retângulo" || tipo === "rect") {
        const a = pA || centro;
        const b = pB || [a[0] + (Number(args.largura) || 10), a[1] + (Number(args.altura) || 6)];
        ent = editor.criarEntidadeRetangulo(a, b, cor);
      } else if (tipo === "circulo" || tipo === "círculo" || tipo === "circle") {
        const c = pontoArrayIA(args.centro) || pA || (args.x != null && args.y != null ? [Number(args.x), Number(args.y)] : centro);
        const r = Number(args.raio != null ? args.raio : args.r) || 2;
        ent = editor.criarEntidadeCirculo(c, r, cor);
      } else if (tipo === "arco" || tipo === "arc") {
        const c = pontoArrayIA(args.centro) || pA || (args.x != null && args.y != null ? [Number(args.x), Number(args.y)] : centro);
        const r = Number(args.raio != null ? args.raio : args.r) || 2;
        ent = editor.criarEntidadeArco(c, r, Number(args.a0) || 0, args.a1 != null ? Number(args.a1) : 90, cor);
      }
      if (ent) {
        editor.adicionarEntidadeDesenho(ent);
        S.editor.selecionados = new Set();
        S.selecionado = null;
        S.editor.textoSelecionado = null;
      }
    });
    if (!ent) return respIA({ ok: false, erro: "Entidade inválida ou pontos insuficientes para o tipo '" + tipo + "'." });
    return respIA({ ok: true, entidade: { index: proj.desenho.length - 1, tipo: ent.tipo, camada: ent.camada, prims: (ent.prims || []).length } });
  }
  if (nome === "remover_entidades_desenho") {
    const idxs = new Set();
    if (Array.isArray(args.indices)) for (const v of args.indices) { const n = Number(v); if (Number.isInteger(n)) idxs.add(n); }
    if (args.selecionadas && S.editor && S.editor.dxfSel && S.editor.dxfSel.entIdx != null) idxs.add(Number(S.editor.dxfSel.entIdx));
    const validos = Array.from(idxs).filter((n) => n >= 0 && n < (proj.desenho || []).length).sort((a, b) => b - a);
    if (!validos.length) return respIA({ ok: false, erro: "Informe os índices das entidades (use listar_desenho) ou selecionadas=true." });
    editarIA("IA: remover entidades do desenho", () => {
      const remover = new Set(validos);
      proj.desenho = proj.desenho.filter((_, i) => !remover.has(i));
      proj._desenhoRev = (proj._desenhoRev || 0) + 1;
      if (S.editor && S.editor.dxfSel && remover.has(S.editor.dxfSel.entIdx)) S.editor.dxfSel = null;
    });
    return respIA({ ok: true, removidos: validos.length, indices: validos });
  }
  if (nome === "selecionar_cabos") {
    const alvos = new Set();
    for (const idxRaw of (Array.isArray(args.indices) ? args.indices : [])) {
      const n = Number(idxRaw); if (Number.isInteger(n) && proj.trechos[n]) alvos.add(n);
    }
    for (const id of (Array.isArray(args.ids) ? args.ids : [])) {
      const t = proj.trechoPorId ? proj.trechoPorId(String(id)) : null;
      const idx = t ? proj.trechos.indexOf(t) : -1;
      if (idx >= 0) alvos.add(idx);
    }
    if (!alvos.size) return respIA({ ok: false, erro: "Nenhum cabo encontrado." });
    S.editor.selecionados = new Set(Array.from(alvos).map((i) => editor.chaveTrecho(i)));
    S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
    const primeiro = Array.from(alvos)[0];
    S.selecionado = { tipo: "trecho", idx: primeiro };
    if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
    return respIA({ ok: true, selecionados: Array.from(alvos).map((i) => proj.trechos[i].id) });
  }
  if (nome === "limpar_selecao") {
    S.editor.selecionados = new Set();
    S.editor.dxfSel = null; S.editor.textoSelecionado = null; S.editor.cercaSel = [];
    S.selecionado = null;
    if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
    return respIA({ ok: true });
  }
  if (nome === "remover_selecao") {
    const r = editarIA("IA: remover seleção", () => editor.removerSelecionados());
    return respIA({ ok: true, removidos: r || { postes: 0, trechos: 0 } });
  }
  if (nome === "calcular_esforco") {
    if (!ctx.calcularIA) return respIA({ ok: false, erro: "Cálculo indisponível neste ambiente." });
    const r = await ctx.calcularIA({ modo: args.modo === "rede" ? "rede" : "auto", poste: args.poste });
    return respIA(r);
  }
  if (nome === "limpar_calculo") {
    if (ctx.limparCalculoIA) ctx.limparCalculoIA();
    else if (S.calculo) { S.calculo.resultado = null; S.calculo.erro = null; S.calculo.selecionado = null; if (ctx.draw) ctx.draw(); }
    return respIA({ ok: true });
  }
  if (nome === "padronizar_projeto") {
    if (!ctx.aplicarPadronizacao) return respIA({ ok: false, erro: "Padronização indisponível." });
    const opt = {
      cabos: args.cabos !== false, estruturas: args.estruturas !== false,
      anotacoes: args.anotacoes !== false, blocos: args.blocos !== false,
    };
    const r = ctx.aplicarPadronizacao(opt);
    return respIA({ ok: !!r, resultado: r || null });
  }
  if (nome === "organizar_anotacoes") {
    const n = editarIA("IA: organizar anotações", () => editor.organizarAnotacoes());
    return respIA({ ok: true, organizadas: n || 0 });
  }
  if (nome === "enquadrar_desenho") {
    if (ctx.enquadrar) ctx.enquadrar();
    return respIA({ ok: true });
  }
  if (nome === "definir_ferramenta") {
    const nomeF = String(args.nome || "").trim().toLowerCase();
    const permitidas = ["select", "mover", "poste", "cabo-mt", "cabo-bt", "texto", "linha", "polilinha", "retangulo", "circulo", "arco", "dividir", "aparar", "estender", "viewport", "cerca", "trim", "dan"];
    if (!permitidas.includes(nomeF)) return respIA({ ok: false, erro: "Ferramenta inválida. Use: " + permitidas.join(", ") });
    if (ctx.mudarFerramenta) ctx.mudarFerramenta(nomeF);
    return respIA({ ok: true, ferramenta: nomeF });
  }
  if (nome === "desfazer") {
    if (ctx.desfazer) ctx.desfazer();
    else if (editor.desfazer && ctx.editorCtx) editor.desfazer(ctx.editorCtx);
    return respIA({ ok: true });
  }
  if (nome === "refazer") {
    if (ctx.refazer) ctx.refazer();
    else if (editor.refazer && ctx.editorCtx) editor.refazer(ctx.editorCtx);
    return respIA({ ok: true });
  }
  if (nome === "atualizar_poste" || nome === "atualizar_postes") {
    let ids = [];
    if (Array.isArray(args.ids)) ids = args.ids;
    else if (args.id != null) ids = [args.id];
    if (nome === "atualizar_postes" && !ids.length && args.selecionados && ctx.postesSelecionados) ids = ctx.postesSelecionados();
    if (!ids.length) return respIA({ ok: false, erro: "Informe os ids dos postes (ex.: ['P1','P2']) ou use selecionados=true com postes selecionados." });
    const numeros = [];
    const invalidos = [];
    for (const raw of ids) { const n = normalizarIdPosteIA(raw); if (Number.isInteger(n)) { if (!numeros.includes(n)) numeros.push(n); } else invalidos.push(String(raw)); }
    const encontrados = [];
    const naoEncontrados = [];
    for (const n of numeros) {
      const p = proj.postes.find((q) => q.numero === n);
      if (p) encontrados.push(p); else naoEncontrados.push("P" + n);
    }
    if (invalidos.length) naoEncontrados.push.apply(naoEncontrados, invalidos);
    if (!encontrados.length) return respIA({ ok: false, erro: "Nenhum poste encontrado: " + naoEncontrados.join(", ") });
    let alterados = 0;
    editarIA((nome === "atualizar_postes" ? "IA: atualizar postes " : "IA: atualizar poste ") + encontrados.map((p) => p.id).slice(0, 8).join(", "), () => {
      for (const p of encontrados) if (aplicarPropsPosteIA(p, args || {})) alterados++;
      revalidarEstruturas(proj);
    });
    return respIA({
      ok: true, alterados, nao_encontrados: naoEncontrados,
      postes: encontrados.slice(0, 40).map(resumoPosteIA),
    });
  }
  if (nome === "aplicar_estruturas_sugeridas") {
    let alvos = proj.postes.filter((p) => p.estruturaSugerida);
    if (Array.isArray(args.ids) && args.ids.length) {
      const nums = new Set(args.ids.map(normalizarIdPosteIA).filter((n) => Number.isInteger(n)));
      alvos = alvos.filter((p) => nums.has(p.numero));
    }
    editarIA("IA: aplicar estruturas sugeridas", () => {
      for (const p of alvos) {
        const sug = p.estruturaSugerida;
        p.estruturasManter = []; p.estruturasInstalar = []; p.estruturasRemover = [];
        p.anotacaoOriginal = false;
        if (p.operacao === "Instalar" || p.operacao === "Substituir") p.estruturasInstalar = [sug];
        else if (p.operacao === "Manter") p.estruturasManter = [sug];
        else p.estruturasRemover = [sug];
      }
      revalidarEstruturas(proj);
    });
    return respIA({ ok: true, aplicados: alvos.length, postes: alvos.slice(0, 40).map((p) => ({ id: p.id, operacao: p.operacao, sugerida: p.estruturaSugerida })) });
  }
  if (nome === "listar_cabos") {
    const rede = String(args.rede || "").trim().toUpperCase();
    const pend = !!args.pendentes;
    const limite = Number(args.limite) || 80;
    const filtrados = proj.trechos.filter((t) => {
      if (rede && t.rede !== rede) return false;
      if (pend && t.mapeamento === "exato") return false;
      return true;
    });
    return respIA({ ok: true, total: filtrados.length, itens: filtrados.slice(0, limite).map((t) => ({
      id: t.id, rede: t.rede, operacao: t.operacao, condutor: t.condutor, fases: t.fases,
      descricao: t.descricao, descricaoRemover: t.descricaoRemover, metragem: t.metragem,
      mapeamento: t.mapeamento, textoOriginal: t.textoOriginal, fonte: t.fonte,
    })) });
  }
  if (nome === "atualizar_cabo") {
    const t = proj.trechoPorId(args.id);
    if (!t) return respIA({ ok: false, erro: "Trecho não encontrado: " + args.id });
    editarIA("IA: atualizar cabo " + t.id, () => {
      if (args.operacao && ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"].includes(args.operacao)) t.operacao = args.operacao;
      if (args.condutor !== undefined && args.condutor !== null) {
        t.condutor = String(args.condutor).trim();
        if (args.descricao === undefined) {
          const auto = descricaoFinal(t.condutor, t.rede, t.fases);
          t.descricao = auto.descricao; t.mapeamento = auto.mapeamento; t.avisoCondutor = auto.aviso || "";
        }
      }
      if (args.fases !== undefined && args.fases !== null) t.fases = String(args.fases).trim();
      if (args.descricao !== undefined && args.descricao !== null) {
        t.descricao = String(args.descricao).trim();
        const auto = descricaoFinal(t.condutor, t.rede, t.fases);
        if (auto.descricao === t.descricao && auto.mapeamento === "exato") t.mapeamento = "exato";
        else if (t.descricao === String(t.condutor || "").trim()) t.mapeamento = "original";
        else t.mapeamento = "manual";
      }
      if (args.descricao_remover !== undefined && args.descricao_remover !== null) t.descricaoRemover = String(args.descricao_remover).trim();
      if (args.metragem !== undefined && args.metragem !== null) {
        const m = Number(args.metragem); if (Number.isFinite(m)) t.metragem = m;
      }
      t.anotacaoOriginal = false;
    });
    return respIA({ ok: true, cabo: { id: t.id, rede: t.rede, operacao: t.operacao, condutor: t.condutor, descricao: t.descricao, metragem: t.metragem, mapeamento: t.mapeamento } });
  }
  if (nome === "exportar_dxf") {
    const alvo = args.caminho ? String(args.caminho).trim()
      : ((S.dxf && S.dxf.path) ? ctx.nomeBaseSaida() + "_PRONTO.dxf" : null);
    return respIA(await ctx.exportarDxf(alvo));
  }
  if (nome === "salvar_json") {
    const alvo = args.caminho ? String(args.caminho).trim()
      : ((S.dxf && S.dxf.path) ? ctx.nomeBaseSaida() + "_normalizado.json" : null);
    return respIA(await ctx.salvarJson(alvo));
  }
  return respIA({ ok: false, erro: "Ferramenta desconhecida: " + nome });
}

/* --------------------------------------------------------- microfone ------ */
function melhorAlternativaFala(resultado) {
  if (!resultado) return null;
  let melhor = resultado[0] || null;
  for (let k = 1; k < (resultado.length || 0); k++) {
    const alt = resultado[k];
    if (!alt) continue;
    const cAtual = Number(melhor && melhor.confidence) || 0;
    const cAlt = Number(alt.confidence) || 0;
    if (!melhor || cAlt > cAtual || (cAlt === cAtual && cAtual === 0)) melhor = alt;
  }
  return melhor;
}
function montarTextoFala(base, finalAcum, interim) {
  const b = String(base || "").replace(/\s+$/, "");
  const f = String(finalAcum || "").trim();
  const i = String(interim || "").trim();
  const partes = [];
  if (b) partes.push(b);
  if (f) partes.push(f);
  if (i) partes.push(i);
  return partes.join(" ");
}
function atualizarBotaoMic() {
  const b = $("#epIaMic");
  if (!b) return;
  b.classList.toggle("rec", !!S.ia.ouvindo);
  const t = S.ia.ouvindo ? "Parar gravação de voz" : "Falar com o assistente (microfone)";
  b.title = t; b.setAttribute("aria-label", t);
  b.setAttribute("aria-pressed", S.ia.ouvindo ? "true" : "false");
}
function pararMicrofoneIA() {
  S.ia.ouvindo = false;
  if (S.ia.micTimer) { clearTimeout(S.ia.micTimer); S.ia.micTimer = null; }
  const rec = S.ia.micRec;
  S.ia.micRec = null;
  try { if (rec) rec.stop(); } catch (e) { /* */ }
  atualizarBotaoMic();
}
function alternarMicrofoneIA() {
  if (S.ia.enviando) return;
  if (S.ia.ouvindo) { pararMicrofoneIA(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast.warning("Microfone", "Reconhecimento de voz não disponível neste ambiente. Continue digitando no campo de texto.");
    return;
  }
  const ta = $("#epIaInput");
  if (!ta) return;
  const base = ta.value || "";
  let finalAcum = "";
  const errosFatais = new Set(["not-allowed", "service-not-allowed", "audio-capture"]);
  const errosSilenciosos = new Set(["aborted", "no-speech"]);
  let erroAvisado = {}; // evita repetir o mesmo aviso em cada reinicio automatico
  let tentativas = 0;
  S.ia.ouvindo = true;
  atualizarBotaoMic();
  const agendarReinicio = (atraso) => {
    if (S.ia.micTimer) clearTimeout(S.ia.micTimer);
    S.ia.micTimer = setTimeout(() => { S.ia.micTimer = null; if (S.ia.ouvindo) iniciarRec(); }, atraso || 350);
  };
  const iniciarRec = () => {
    if (!S.ia.ouvindo) return;
    let rec;
    try { rec = new SR(); } catch (e) {
      S.ia.ouvindo = false; S.ia.micRec = null; atualizarBotaoMic();
      toast.error("Microfone", e.message || String(e));
      return;
    }
    S.ia.micRec = rec;
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onstart = () => { tentativas = 0; };
    rec.onresult = (ev) => {
      if (S.ia.micRec !== rec) return;
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (!res) continue;
        const alt = melhorAlternativaFala(res);
        if (!alt) continue;
        const txt = String(alt.transcript || "").trim();
        if (!txt) continue;
        if (res.isFinal) {
          if (!finalAcum.toUpperCase().endsWith(txt.toUpperCase())) finalAcum = (finalAcum ? finalAcum + " " : "") + txt;
        } else if (!interim.toUpperCase().endsWith(txt.toUpperCase())) {
          interim = (interim ? interim + " " : "") + txt;
        }
      }
      S.ia.micBase = finalAcum;
      ta.value = montarTextoFala(base, finalAcum, interim);
      ta.scrollTop = ta.scrollHeight;
    };
    rec.onerror = (ev) => {
      if (S.ia.micRec !== rec) return;
      const err = ev && ev.error ? ev.error : "erro";
      if (errosFatais.has(err)) {
        const msgs = {
          "not-allowed": "Permissão de microfone negada. Habilite o microfone para o NeoGrid nas configurações do Windows.",
          "service-not-allowed": "Serviço de reconhecimento de voz não permitido neste ambiente.",
          "audio-capture": "Microfone não encontrado. Conecte/selecione um microfone padrão no Windows.",
        };
        toast.warning("Microfone", msgs[err] || ("Falha no reconhecimento de voz (" + err + ")."));
        pararMicrofoneIA();
        return;
      }
      if (errosSilenciosos.has(err)) return; // onend agenda o reinicio automatico
      if (!erroAvisado[err]) {
        erroAvisado[err] = true;
        const msgs = {
          "network": "Serviço de reconhecimento de voz sem conexão — tentando novamente.",
          "language-not-supported": "Idioma pt-BR não suportado pelo reconhecedor de voz.",
        };
        toast.warning("Microfone", msgs[err] || ("Falha no reconhecimento de voz (" + err + ")."));
      }
      if (err === "language-not-supported") pararMicrofoneIA();
    };
    rec.onend = () => {
      if (S.ia.micRec === rec) S.ia.micRec = null;
      if (!S.ia.ouvindo) { atualizarBotaoMic(); return; }
      tentativas++;
      agendarReinicio(Math.min(1500, 250 + tentativas * 150));
    };
    try {
      rec.start();
    } catch (e) {
      S.ia.micRec = null;
      if (e && (e.name === "InvalidStateError" || /already started/i.test(String(e.message || "")))) {
        agendarReinicio(300);
      } else {
        S.ia.ouvindo = false; atualizarBotaoMic();
        toast.error("Microfone", e.message || String(e));
      }
    }
  };
  iniciarRec();
  toast.info("Microfone", "Fale agora — a escuta continua ativa mesmo com pausas; clique no microfone novamente para parar.");
}

async function enviarIA() {
  const ta = $("#epIaInput");
  const texto = (ta.value || "").trim();
  if (!texto || S.ia.enviando) return;
  if (S.ia.ouvindo) pararMicrofoneIA();
  if (!S.ia.cfg.apiKey) {
    if ($("#epIaConfig")) $("#epIaConfig").open = true;
    toast.warning("Assistente IA", "Informe a API key do OpenCode em Configurar OpenCode.");
    return;
  }
  ta.value = "";
  msgIA("user", texto);
  S.ia.enviando = true;
  if ($("#epIaSend")) $("#epIaSend").disabled = true;
  renderChatIA();
  try {
    if (servidoresMcpAtivos().length && (S.ia.mcpDirty || !S.ia.mcpMapa)) {
      await descobrirMcp({ silencioso: true });
    }
    const historico = [{ role: "system", content: PROMPT_IA }];
    for (const m of S.ia.msgs.slice(-24)) {
      if (m.role === "user" || m.role === "assistant") historico.push({ role: m.role, content: m.text });
    }
    const ferramentas = ferramentasIA().concat(Array.isArray(S.ia.mcpFerramentas) ? S.ia.mcpFerramentas : []);
    for (let passo = 0; passo < 24; passo++) {
      const msg = await chamarIA(historico, ferramentas);
      const toolCalls = msg.tool_calls || [];
      let conteudo = msg.content;
      if (Array.isArray(conteudo)) conteudo = conteudo.map((x) => (x && x.text) || "").join("\n");
      const assistente = { role: "assistant", content: conteudo || "" };
      if (toolCalls.length) assistente.tool_calls = toolCalls;
      historico.push(assistente);
      if (!toolCalls.length) {
        if (conteudo) msgIA("assistant", String(conteudo).trim());
        break;
      }
      for (const tc of toolCalls) {
        const fn = tc.function || {};
        const nome = fn.name || "";
        let args = {};
        try { args = JSON.parse(fn.arguments || "{}"); } catch (e) { args = {}; }
        let resultado;
        try {
          resultado = String(nome).startsWith("mcp__")
            ? await executarFerramentaMcp(nome, args || {})
            : await iaExecutarFerramenta(nome, args || {});
        } catch (e) {
          resultado = respIA({ ok: false, erro: e.message || String(e) });
        }
        msgIA("tool", "⚙ " + nome + ": " + String(resultado).slice(0, 1000));
        historico.push({ role: "tool", tool_call_id: tc.id || "", name: nome, content: String(resultado) });
      }
    }
  } catch (e) {
    msgIA("error", "Erro: " + (e.message || String(e)));
    toast.error("Assistente IA", e.message || String(e));
  } finally {
    S.ia.enviando = false;
    if ($("#epIaSend")) $("#epIaSend").disabled = false;
    renderChatIA();
  }
}

function iniciarIA() {
  S.ia.msgs = [{ role: "assistant", text: boasVindasIA() }];
  S.ia.ouvindo = false;
  S.ia.micRec = null;
  S.ia.mcpFerramentas = S.ia.mcpFerramentas || [];
  S.ia.mcpMapa = S.ia.mcpMapa || {};
  S.ia.mcpStatus = S.ia.mcpStatus || null;
  if (!S.ia.mcpDirty) S.ia.mcpDirty = true;
  preencherCamposConfigIA();
  renderChatIA();
  renderStatusMcp();
  atualizarBotaoMic();
  // A URL do frontend usa porta efemera a cada abertura; por isso a config
  // da IA tambem vai para o armazenamento persistente do app (wsPut/wsGet).
  Promise.resolve(carregarConfigIADisco()).catch(() => {});
  $("#epIaSave")?.addEventListener("click", () => { void salvarConfigIA(); });
  $("#epIaMcpAtualizar")?.addEventListener("click", () => { atualizarMcpIA(); });
  $("#epIaSend")?.addEventListener("click", enviarIA);
  $("#epIaMic")?.addEventListener("click", alternarMicrofoneIA);
  $("#epIaInput")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); enviarIA(); }
  });
  $("#epIaLimpar")?.addEventListener("click", () => {
    S.ia.msgs = [];
    msgIA("assistant", boasVindasIA());
  });
}

return { iniciarIA, renderChatIA, enviarIA, executarFerramenta: iaExecutarFerramenta };
}
