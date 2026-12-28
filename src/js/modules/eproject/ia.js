/* Assistente de IA (OpenCode + MCP) do Pre-processador eProject. */

import { $ } from "../../core/dom.js";
import { S } from "./estado.js";
import { toast } from "../../ui/toast.js";
import { descricaoFinal } from "./catalogo.js";
import { revalidarEstruturas, resumo } from "./analise.js";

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

export function criarIA(ctx) {
/* ---------------------------------------------------------------- IA ------ */
const PROMPT_IA = "Você é o assistente do NeoCAD do NeoGrid (eProject -> CadSuite). " +
  "Responda em português do Brasil, curto e prático. Use as ferramentas para analisar o projeto, listar postes/cabos/pendências, " +
  "editar cabos e postes, trocar estruturas de postes (inclusive em lote, pelos ids ou pela seleção atual), aplicar estruturas sugeridas pela angulação, " +
  "exportar DXF/JSON e usar servidores MCP configurados pelo usuário quando existirem. " +
  "Ao trocar estruturas: para poste Instalar/Substituir use estruturas_instalar; Manter usa estruturas_manter; Remover usa estruturas_remover; " +
  "o campo 'estruturas' substitui a lista principal conforme a operação atual. " +
  "Regra do projeto: condutor sem equivalência exata no catálogo mantém a anotação original do eProject; não invente aproximações. " +
  "Depois de executar uma ação, diga em uma frase o que foi feito.";
const MCP_PROTO = "2025-03-26";

function editarIA(desc, fn) {
  if (ctx.executarEdicao) return ctx.executarEdicao(desc, fn);
  const r = fn();
  if (S.projeto) revalidarEstruturas(S.projeto);
  ctx.renderTudo(); ctx.draw();
  return r;
}
function resumoPosteIA(p) {
  return {
    id: p.id, numero: p.numero, operacao: p.operacao, tipo: p.tipo, altura: p.altura, esforco: p.esforcoTxt,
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
  return "Olá! Posso analisar o DXF/XLSX do eProject, listar pendências e postes/cabos, trocar estruturas de qualquer poste (ou de vários de uma vez), aplicar sugestões por angulação, usar servidores MCP configurados e gerar DXF/JSON.\n\nExemplos: \"Liste os postes Instalar com estrutura N3\", \"Troque as estruturas dos postes P41, P42 e P50 para N3, N4\", \"Aplique as estruturas sugeridas\", \"Use o MCP para ...\". Use o microfone para ditar.";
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

function salvarConfigIA(silencioso) {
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
  if ($("#epIaModelBadge")) $("#epIaModelBadge").textContent = S.ia.cfg.model ? "· " + S.ia.cfg.model : "";
  renderStatusMcp();
  if (!silencioso) {
    const n = (S.ia.cfg.mcp || []).length;
    toast.success("Configuração da IA salva", n ? `${n} servidor(es) MCP configurado(s)` : "Sem servidores MCP");
  }
  return true;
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
  const r = await postJsonIA(url, {
    "Content-Type": "application/json; charset=utf-8",
    Accept: "application/json",
    Authorization: "Bearer " + S.ia.cfg.apiKey,
  }, JSON.stringify(corpoObj), 120000);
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
  if (!salvarConfigIA(true)) return;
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
function atualizarBotaoMic() {
  const b = $("#epIaMic");
  if (!b) return;
  b.classList.toggle("rec", !!S.ia.ouvindo);
  const t = S.ia.ouvindo ? "Parar gravação de voz" : "Falar com o assistente (microfone)";
  b.title = t; b.setAttribute("aria-label", t);
  b.setAttribute("aria-pressed", S.ia.ouvindo ? "true" : "false");
}
function pararMicrofoneIA() {
  const rec = S.ia.micRec;
  S.ia.ouvindo = false;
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
  let rec;
  try { rec = new SR(); } catch (e) { toast.error("Microfone", e.message || String(e)); return; }
  rec.lang = "pt-BR";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  S.ia.micRec = rec;
  S.ia.ouvindo = true;
  const base = ta.value ? (ta.value.replace(/\s+$/, "") + " ") : "";
  S.ia.micBase = base;
  let finalAcum = base;
  atualizarBotaoMic();
  rec.onresult = (ev) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const res = ev.results[i];
      if (!res || !res[0]) continue;
      if (res.isFinal) finalAcum += String(res[0].transcript || "").trim() + " ";
      else interim += String(res[0].transcript || "");
    }
    S.ia.micBase = finalAcum;
    ta.value = (finalAcum + interim).replace(/^\s+/, "");
    ta.scrollTop = ta.scrollHeight;
  };
  rec.onerror = (ev) => {
    const err = ev && ev.error ? ev.error : "erro";
    if (err !== "aborted") {
      const msgs = {
        "not-allowed": "Permissão de microfone negada.",
        "service-not-allowed": "Serviço de fala não permitido neste ambiente.",
        "no-speech": "Nenhuma fala detectada.",
        "audio-capture": "Microfone não encontrado.",
        "network": "Serviço de reconhecimento de voz sem conexão.",
      };
      toast.warning("Microfone", msgs[err] || ("Falha no reconhecimento de voz (" + err + ")."));
    }
    if (S.ia.micRec === rec) { S.ia.ouvindo = false; S.ia.micRec = null; atualizarBotaoMic(); }
  };
  rec.onend = () => {
    if (S.ia.micRec === rec) { S.ia.ouvindo = false; S.ia.micRec = null; atualizarBotaoMic(); }
  };
  try {
    rec.start();
    toast.info("Microfone", "Fale agora — clique no microfone novamente para parar.");
  } catch (e) {
    S.ia.ouvindo = false; S.ia.micRec = null; atualizarBotaoMic();
    toast.error("Microfone", e.message || String(e));
  }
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
    for (let passo = 0; passo < 12; passo++) {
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
        msgIA("tool", "⚙ " + nome + ": " + String(resultado).slice(0, 600));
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
  const cfg = S.ia.cfg || {};
  if ($("#epIaKey")) $("#epIaKey").value = cfg.apiKey || "";
  if ($("#epIaModel")) $("#epIaModel").value = cfg.model || "deepseek-v4.1-flash";
  if ($("#epIaBase")) $("#epIaBase").value = cfg.baseUrl || "https://opencode.ai/inference/openai/v1";
  if ($("#epIaMcp")) {
    const lista = Array.isArray(cfg.mcp) ? cfg.mcp : [];
    $("#epIaMcp").value = lista.length ? JSON.stringify(lista, null, 2) : "";
  }
  if ($("#epIaModelBadge")) $("#epIaModelBadge").textContent = cfg.model ? "· " + cfg.model : "";
  renderChatIA();
  renderStatusMcp();
  atualizarBotaoMic();
  $("#epIaSave")?.addEventListener("click", () => salvarConfigIA());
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

return { iniciarIA, renderChatIA, enviarIA };
}
