/* Assistente de IA (OpenCode + MCP) do Pre-processador eProject. */

import { $ } from "../../core/dom.js";
import { S, acharPoste } from "./estado.js";
import { toast } from "../../ui/toast.js";
import { descricaoFinal } from "./catalogo.js";
import { revalidarEstruturas, resumo, projetoParaJson, projetoDeJson, analisar } from "./analise.js";
import { escreverDxf, lerDxf, auditarTextoDxf } from "./dxf.js";
import * as editor from "./editor.js";
import { ESTRUTURAS } from "./estruturas-catalogo.js";
import { sincronizarAncoragensBT } from "./ancoragem.js";
import {
  PROVEDORES_IA, provedorInfo, normalizarBaseUrl, urlChatProvedor, urlModelosProvedor,
  cabecalhosProvedorIA, modeloSuportaImagem, modelosFallback, parsearListaModelos,
  montarCorpoChatIA, interpretarRespostaChatIA, resumirErroHttpIA,
} from "./ia-provedores.js";
import {
  corrigirTranscricaoTecnica, iniciarCapturaVoz, bufferParaBase64,
  montarMultipartWhisper, GLOSSARIO_VOZ,
} from "./voz.js";
import { buscarEntidadesProjeto } from "./ia-consulta.js";
import {
  definirCamada, renomearCamada, moverParaCamada, definirEstiloTexto,
  inserirBlocoProjeto, listarBlocosIA,
} from "./ia-cad.js";
import { listarBlocosDoProjeto, instanciarBlocoDoProjeto } from "./blocos-projeto.js";
import BLOCOS_CADSUITE from "./blocos-template.js";
import { revisarProjeto } from "./revisor.js";
import { AGENTES_IA, infoAgenteIA, detectarAgenteIA, filtrarFerramentasAgente } from "./ia-agentes.js";
import { buscarConhecimento, documentosDoProjeto } from "./ia-conhecimento.js";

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
  "Para consultas por proximidade, área, camada ou características use buscar_entidades; para destacar o resultado use selecionar_por_criterio. " +
  "Quando houver uma captura da tela atual, use os metadados da viewport para relacionar a imagem com as coordenadas do projeto. " +
  "As alterações de uma resposta são agrupadas em um único undo e auditadas ao final; se a auditoria falhar, são revertidas automaticamente. " +
  "Se o modo de prévia/dry-run estiver ativo, as ferramentas rodam em uma cópia do projeto: apresente o resultado como prévia e aguarde a aprovação do usuário antes de dizer que foi aplicado. " +
  "Depois de executar, diga em uma frase objetiva o que foi feito.";
const MCP_PROTO = "2025-03-26";
const WS_KEY_IA = "eproject:ia_config";
const FERRAMENTAS_MUTANTES = new Set([
  "criar_poste", "remover_postes", "mover_postes", "criar_cabo", "remover_cabos",
  "criar_texto", "atualizar_texto", "remover_textos", "criar_entidade", "remover_entidades_desenho",
  "remover_selecao", "aplicar_estruturas_sugeridas", "atualizar_poste", "atualizar_postes",
  "atualizar_cabo", "padronizar_projeto", "organizar_anotacoes",
  "definir_camada", "renomear_camada", "mover_para_camada", "definir_estilo_texto", "inserir_bloco",
]);
const FERRAMENTAS_SELECAO_IA = new Set(["selecionar_postes", "selecionar_cabos", "selecionar_por_criterio", "limpar_selecao"]);
const PLAYBOOKS_IA = [
  { id: "revisao_autonoma", nome: "Revisão autônoma do projeto", prompt: "Execute a revisão autônoma do projeto usando a ferramenta revisar_projeto. Analise os achados, explique os críticos e avisos e proponha correções objetivas. Não aplique alterações sem minha confirmação; as correções deverão passar pela prévia." },
  { id: "revisao", nome: "Revisar pendências do projeto", prompt: "Faça uma revisão completa do projeto: resumo, pendências, postes, cabos e possíveis inconsistências espaciais. Não altere nada nesta etapa. Ao final, liste as prioridades." },
  { id: "padronizar", nome: "Padronizar projeto", prompt: "Padronize o projeto (cabos, estruturas, anotações e blocos) usando o perfil global. Mostre o que será alterado antes de aplicar." },
  { id: "anotacoes", nome: "Conferir e organizar anotações", prompt: "Conferir sobreposições e organização das anotações de postes e cabos. Proponha e organize as anotações necessárias." },
  { id: "relatorio", nome: "Relatório de postes e cabos", prompt: "Gere um relatório objetivo dos postes e cabos do projeto, agrupando por operação, tipo e rede, e destaque os pontos de atenção." },
  { id: "exportacao", nome: "Verificar exportação DXF", prompt: "Verifique a exportação DXF do projeto com a ferramenta verificar_exportacao, confira a auditoria e mostre a prévia visual, se disponível." },
  { id: "camadas", nome: "Revisar camadas e blocos", prompt: "Liste as camadas e os blocos do projeto, aponte inconsistências e proponha ajustes de camadas, estilos e blocos sem alterar nada ainda." },
  { id: "conhecimento", nome: "Consultar base de conhecimento", prompt: "Use buscar_conhecimento para responder com base nos documentos, projetos anteriores, catálogo, blocos e correções aprovadas. Cite as fontes dos trechos usados." },
];

function editarIA(desc, fn) {
  // A primeira edicao de uma resposta abre um lote: todas as ferramentas
  // entram em um unico passo de undo/redo e podem ser auditadas/revertidas.
  if (S.ia.enviando && !S.ia.simulando && ctx.iniciarLoteIA && !S.ia.loteAberto) {
    S.ia.loteAberto = !!ctx.iniciarLoteIA();
    S.ia.auditoriaAntes = null;
    if (S.ia.loteAberto && ctx.auditarIA) {
      try { S.ia.auditoriaAntes = ctx.auditarIA(); } catch (e) { S.ia.auditoriaAntes = null; }
    }
  }
  if (ctx.executarEdicao) return ctx.executarEdicao(desc, fn);
  const r = fn();
  if (S.projeto) revalidarEstruturas(S.projeto);
  ctx.renderTudo(); ctx.draw();
  return r;
}
/* Previa (dry-run): executa as ferramentas em uma copia do projeto e depois
   restaura o projeto real. As acoes simuladas ficam num plano para aprovar. */
function iniciarSimulacaoPreviaIA() {
  if (S.ia.simulando || !S.projeto) return false;
  let clone = null;
  try { clone = projetoDeJson(JSON.stringify(projetoParaJson(S.projeto))); }
  catch (e) { try { clone = JSON.parse(JSON.stringify(S.projeto)); } catch (x) { clone = null; } }
  if (!clone) return false;
  const ed = S.editor || {};
  S.ia.simulacao = {
    projeto: S.projeto,
    selecionado: S.selecionado,
    editor: Object.assign({}, ed),
    selecionados: new Set(ed.selecionados || []),
    layersOcultas: new Set(ed.layersOcultas || []),
    cercaSel: Array.isArray(ed.cercaSel) ? ed.cercaSel.slice() : ed.cercaSel,
    calculo: S.calculo,
    acoes: [],
  };
  S.projeto = clone;
  S.editor.historico = [];
  S.editor.histIdx = -1;
  S.editor.transacao = null;
  S.editor.selecionados = new Set();
  S.editor.cercaSel = [];
  S.editor.dxfSel = null;
  S.editor.textoSelecionado = null;
  S.ia.simulando = true;
  return true;
}
function restaurarSimulacaoPreviaIA() {
  if (!S.ia.simulando || !S.ia.simulacao) return;
  const b = S.ia.simulacao;
  S.projeto = b.projeto;
  S.selecionado = b.selecionado;
  if (b.editor) Object.assign(S.editor, b.editor);
  S.editor.selecionados = b.selecionados;
  S.editor.layersOcultas = b.layersOcultas;
  S.editor.cercaSel = b.cercaSel;
  if (b.calculo !== undefined) S.calculo = b.calculo;
  S.ia.simulando = false;
  try { if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw(); } catch (e) { /* */ }
}
function esconderPlanoIA() {
  const bar = $("#epIaPlano");
  if (bar) bar.style.display = "none";
}
function mostrarPlanoIA(desc, acoes) {
  const bar = $("#epIaPlano");
  if (!bar) return;
  const txt = $("#epIaPlanoTexto");
  if (txt) {
    const nomes = {};
    for (const a of acoes) nomes[a.nome] = (nomes[a.nome] || 0) + 1;
    const resumo = Object.entries(nomes).map(([n, q]) => q > 1 ? `${n}×${q}` : n).join(", ");
    txt.textContent = `Prévia: ${acoes.length} ação(ões) simuladas (${resumo}). Nenhuma alteração foi aplicada ainda.`;
  }
  bar.style.display = "flex";
  bar.title = desc || "";
}
function fecharPlanoPendenteIA(descricaoLog) {
  S.ia.planoPendente = null;
  esconderPlanoIA();
  if (descricaoLog) { try { msgIA("tool", descricaoLog); } catch (e) { /* */ } }
}
function cancelarPlanoIA() {
  if (!S.ia.planoPendente) { esconderPlanoIA(); return; }
  fecharPlanoPendenteIA("Prévia cancelada. Nenhuma alteração foi aplicada.");
  toast.info("Prévia", "Plano cancelado; nenhuma alteração foi aplicada.");
}
async function aplicarPlanoIA() {
  const plano = S.ia.planoPendente;
  if (!plano || S.ia.enviando) return;
  S.ia.planoPendente = null;
  esconderPlanoIA();
  if ($("#epIaPlanoAplicar")) $("#epIaPlanoAplicar").disabled = true;
  if ($("#epIaPlanoCancelar")) $("#epIaPlanoCancelar").disabled = true;
  S.ia.enviando = true;
  S.ia.loteAberto = false;
  if ($("#epIaSend")) $("#epIaSend").disabled = true;
  try {
    let antesAudit = null;
    try { antesAudit = ctx.auditarIA ? ctx.auditarIA() : null; } catch (e) { antesAudit = null; }
    S.ia.loteAberto = !!(ctx.iniciarLoteIA && ctx.iniciarLoteIA());
    for (const acao of plano.acoes || []) {
      let res = "";
      try { res = await iaExecutarFerramenta(acao.nome, acao.args || {}); }
      catch (e) { res = respIA({ ok: false, erro: e.message || String(e) }); }
      msgIA("tool", "⚙ " + acao.nome + ": " + String(res).slice(0, 1000));
    }
    if (S.ia.loteAberto) {
      S.ia.loteAberto = false;
      const alterou = !!(ctx.finalizarLoteIA && ctx.finalizarLoteIA(plano.desc || "IA: plano aprovado"));
      if (alterou) {
        let auditoria = null;
        try { auditoria = ctx.auditarIA ? ctx.auditarIA() : null; } catch (e) { auditoria = null; }
        const errosAntes = new Set((antesAudit && Array.isArray(antesAudit.erros)) ? antesAudit.erros : []);
        const errosNovos = (auditoria && Array.isArray(auditoria.erros) ? auditoria.erros : []).filter((e) => !errosAntes.has(e));
        if (auditoria && auditoria.ok === false && errosNovos.length) {
          const erros = errosNovos.slice(0, 5).join("; ") || "erro desconhecido";
          try { if (ctx.desfazer) ctx.desfazer(); } catch (e) { /* */ }
          msgIA("error", "Plano revertido pela auditoria pós-edição: " + erros);
          toast.error("Auditoria da IA", "O plano foi revertido: " + erros);
        } else {
          msgIA("tool", "Plano aplicado: " + (plano.acoes || []).length + " ação(ões).");
          registrarCorrecaoAprovadaIA(plano.desc || "Plano da IA", plano.acoes || []);
          mostrarRevisaoIA(plano.desc || "Plano da IA", auditoria);
        }
      }
    }
  } catch (e) {
    if (S.ia.loteAberto) { S.ia.loteAberto = false; try { ctx.cancelarLoteIA && ctx.cancelarLoteIA(); } catch (x) { /* */ } }
    msgIA("error", "Erro ao aplicar plano: " + (e.message || String(e)));
    toast.error("Plano da IA", e.message || String(e));
  } finally {
    if (S.ia.loteAberto) { S.ia.loteAberto = false; try { ctx.cancelarLoteIA && ctx.cancelarLoteIA(); } catch (x) { /* */ } }
    S.ia.enviando = false;
    if ($("#epIaSend")) $("#epIaSend").disabled = false;
    if ($("#epIaPlanoAplicar")) $("#epIaPlanoAplicar").disabled = false;
    if ($("#epIaPlanoCancelar")) $("#epIaPlanoCancelar").disabled = false;
    renderChatIA();
  }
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
    fn("listar_camadas", "Lista camadas/layers disponíveis do desenho, com definições e contagem de uso."),
    fn("definir_camada", "Cria ou atualiza uma camada: cor ACI, linetype, lineweight, plot, oculta, bloqueada e TrueColor. Use antes de mover elementos para a camada.",
      { nome: { type: "string" }, cor: { type: "integer", description: "ACI 1-255" }, lt: { type: "string", description: "Linetype, ex.: CONTINUOUS, DASHED, CERTA" }, lw: { type: "integer", description: "Lineweight DXF (ex.: 25, 50)" }, plot: { type: "boolean" }, oculta: { type: "boolean" }, locked: { type: "boolean" }, trueColor: { type: "integer" }, flags: { type: "integer" } }, ["nome"]),
    fn("renomear_camada", "Renomeia uma camada em todo o projeto, incluindo entidades, textos e blocos.",
      { antiga: { type: "string" }, nova: { type: "string" } }, ["antiga", "nova"]),
    fn("mover_para_camada", "Move entidades, textos e/ou desenho de uma camada para outra; deixe 'de' vazio ou '*' para mover por filtro complementar.",
      { de: { type: "string" }, para: { type: "string" }, incluir_textos: { type: "boolean" }, incluir_desenho: { type: "boolean" }, incluir_blocos: { type: "boolean" } }, ["para"]),
    fn("definir_estilo_texto", "Cria ou atualiza um estilo de texto (fonte, bigfont, altura, largura, obliquidade, flags).",
      { nome: { type: "string" }, font: { type: "string" }, bigFont: { type: "string" }, height: { type: "number" }, widthFactor: { type: "number" }, oblique: { type: "number" }, flags: { type: "integer" } }, ["nome"]),
    fn("listar_blocos", "Lista os blocos existentes no projeto (definições e INSERTs), com contagem de uso."),
    fn("inserir_bloco", "Insere um bloco existente do projeto como INSERT no desenho na posição x,y, com escala, rotação e camada.",
      { bloco: { type: "string" }, x: { type: "number" }, y: { type: "number" }, escala: { type: "number" }, rotacao: { type: "number" }, camada: { type: "string" } }, ["bloco", "x", "y"]),
    fn("revisar_projeto", "Executa o agente revisor autônomo: retorna problemas críticos, avisos e sugestões com IDs e sugestões de correção. Não altera o projeto.",
      { limite: { type: "integer", description: "Máximo de itens (padrão 150, máx 500)" } }),
    fn("buscar_conhecimento", "Busca local (RAG) em documentos adicionados à base de conhecimento, no projeto atual, no catálogo de estruturas, nos blocos e nas correções aprovadas. Retorna trechos com fonte para responder com citações.",
      { consulta: { type: "string", description: "Pergunta ou termos de busca" }, limite: { type: "integer", description: "Máximo de trechos (padrão 6, máx 30)" } }, ["consulta"]),
    fn("listar_correcoes_aprovadas", "Lista as correções/planos aprovados anteriormente pela IA neste projeto.", { limite: { type: "integer" } }),
    fn("buscar_entidades", "Consulta espacial: lista postes, cabos, textos e entidades do desenho dentro de uma região (retângulo minx/miny/maxx/maxy ou círculo centro+raio) e/ou por filtros de operação, rede, estrutura, camada, bloco, tipo ou texto. Use para achar elementos por proximidade, área, camada ou características.",
      {
        tipo: { type: "string", enum: ["todos", "postes", "cabos", "textos", "desenho"] },
        regiao: { type: "object", description: "Retângulo {minx,miny,maxx,maxy} ou círculo {x,y,raio} em coordenadas do mundo", properties: { minx: { type: "number" }, miny: { type: "number" }, maxx: { type: "number" }, maxy: { type: "number" }, x: { type: "number" }, y: { type: "number" }, raio: { type: "number" } } },
        centro: { type: "array", items: { type: "number" }, description: "[x,y] do centro para busca circular" },
        raio: { type: "number", description: "Raio em metros (com centro)" },
        operacao: { type: "string" }, rede: { type: "string", enum: ["MT", "BT"] },
        estrutura: { type: "string" }, camada: { type: "string" }, bloco: { type: "string" },
        tipo_entidade: { type: "string", description: "Para desenho: LINE, LWPOLYLINE, INSERT, MTEXT etc." },
        tipo_poste: { type: "string", description: "Para postes: DT, Circular, Fibra etc." },
        texto: { type: "string", description: "Busca textual em id, descrição, condutor, estruturas ou texto" },
        limite: { type: "integer", description: "Máximo de itens por categoria (padrão 40, máx 200)" },
      }),
    fn("selecionar_por_criterio", "Seleciona no desenho os postes ou cabos que atendem aos mesmos filtros de buscar_entidades. Ex.: todos os postes Instalar com estrutura N3 dentro de uma região.",
      {
        tipo: { type: "string", enum: ["postes", "cabos"] },
        regiao: { type: "object", properties: { minx: { type: "number" }, miny: { type: "number" }, maxx: { type: "number" }, maxy: { type: "number" }, x: { type: "number" }, y: { type: "number" }, raio: { type: "number" } } },
        centro: { type: "array", items: { type: "number" } }, raio: { type: "number" },
        operacao: { type: "string" }, rede: { type: "string", enum: ["MT", "BT"] },
        estrutura: { type: "string" }, camada: { type: "string" }, tipo_poste: { type: "string" },
        texto: { type: "string" }, limite: { type: "integer" },
      }),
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
    fn("verificar_exportacao", "Gera o DXF em memória, audita, reimporta e compara as contagens com o projeto; se o CadCraft local estiver disponível gera também uma prévia PNG. Não salva o arquivo final."),
    fn("exportar_dxf", "Gera o DXF final pronto para o CAD.", { caminho: { type: "string" } }),
    fn("salvar_json", "Salva o projeto normalizado em JSON.", { caminho: { type: "string" } }),
  ];
}

function msgIA(role, text, extras) {
  const msg = Object.assign({ role, text }, extras && typeof extras === "object" ? extras : null);
  S.ia.msgs.push(msg);
  renderChatIA();
}
function renderChatIA() {
  const box = $("#epIaChat");
  if (!box) return;
  box.innerHTML = "";
  for (const m of S.ia.msgs) {
    const el = document.createElement("div");
    el.className = "ep-msg " + (m.role === "tool" ? "tool" : m.role === "error" ? "error" : m.role);
    if (m.text) {
      const txt = document.createElement("div");
      txt.textContent = m.text;
      el.appendChild(txt);
    }
    if (Array.isArray(m.imagens) && m.imagens.length) {
      const wrap = document.createElement("div");
      wrap.className = "ep-msg-imgs";
      for (const img of m.imagens) {
        if (!img || !img.data) continue;
        const im = document.createElement("img");
        im.src = `data:${img.mime || "image/png"};base64,${img.data}`;
        im.alt = img.name || "Imagem anexada";
        im.title = img.name || "Imagem anexada";
        wrap.appendChild(im);
      }
      el.appendChild(wrap);
    }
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

const MAX_IMAGENS_IA = 4;
const MAX_IMAGEM_BYTES = 5 * 1024 * 1024;
function lerArquivoComoDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ""));
    fr.onerror = () => reject(fr.error || new Error("falha ao ler imagem"));
    fr.readAsDataURL(file);
  });
}
function renderAnexosIA() {
  const box = $("#epIaAnexos");
  if (!box) return;
  const lista = Array.isArray(S.ia.anexos) ? S.ia.anexos : [];
  box.innerHTML = "";
  box.style.display = lista.length ? "flex" : "none";
  for (const a of lista) {
    const card = document.createElement("div");
    card.className = "ep-ia-anexo";
    const img = document.createElement("img");
    img.src = `data:${a.mime};base64,${a.data}`;
    img.alt = a.name || "Imagem";
    const nome = document.createElement("div");
    nome.className = "ep-ia-anexo-nome";
    nome.textContent = a.name || "imagem";
    const rem = document.createElement("button");
    rem.type = "button";
    rem.title = "Remover imagem";
    rem.setAttribute("aria-label", "Remover imagem");
    rem.textContent = "×";
    rem.addEventListener("click", () => {
      S.ia.anexos = (S.ia.anexos || []).filter((x) => x.id !== a.id);
      renderAnexosIA();
    });
    card.append(img, nome, rem);
    box.appendChild(card);
  }
}
async function adicionarImagemIA(file, nome) {
  if (!file) return false;
  const tipo = String(file.type || "").toLowerCase();
  const aceitos = ["image/png", "image/jpeg", "image/webp"];
  let mime = tipo;
  if (!mime) {
    const ext = String(nome || file.name || "").toLowerCase();
    if (/\.png$/.test(ext)) mime = "image/png";
    else if (/\.jpe?g$/.test(ext)) mime = "image/jpeg";
    else if (/\.webp$/.test(ext)) mime = "image/webp";
  }
  if (!aceitos.includes(mime)) {
    toast.warning("Imagem", "Formato não suportado. Use PNG, JPEG ou WebP.");
    return false;
  }
  if (Number(file.size) > MAX_IMAGEM_BYTES) {
    toast.warning("Imagem", "Cada imagem pode ter no máximo 5 MB.");
    return false;
  }
  S.ia.anexos = Array.isArray(S.ia.anexos) ? S.ia.anexos : [];
  if (S.ia.anexos.length >= MAX_IMAGENS_IA) {
    toast.warning("Imagem", `Limite de ${MAX_IMAGENS_IA} imagens por mensagem.`);
    return false;
  }
  try {
    const dataUrl = await lerArquivoComoDataUrl(file);
    const i = dataUrl.indexOf(",");
    if (i < 0) throw new Error("imagem inválida");
    S.ia.anexos.push({
      id: "img-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      name: nome || file.name || "imagem", mime, data: dataUrl.slice(i + 1), size: Number(file.size) || 0,
    });
    renderAnexosIA();
    return true;
  } catch (e) {
    toast.error("Imagem", e.message || String(e));
    return false;
  }
}
function adicionarAnexoDataUrlIA(dataUrl, nome, extras) {
  const url = String(dataUrl || "");
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
  if (!m) { toast.warning("Imagem", "Captura inválida."); return false; }
  const mime = m[1].toLowerCase();
  if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) {
    toast.warning("Imagem", "Formato não suportado. Use PNG, JPEG ou WebP.");
    return false;
  }
  const data = m[2];
  const bytes = Math.floor(data.length * 3 / 4);
  if (bytes > MAX_IMAGEM_BYTES) {
    toast.warning("Imagem", "A imagem passou de 5 MB mesmo após a redução.");
    return false;
  }
  S.ia.anexos = Array.isArray(S.ia.anexos) ? S.ia.anexos : [];
  if (S.ia.anexos.length >= MAX_IMAGENS_IA) {
    toast.warning("Imagem", `Limite de ${MAX_IMAGENS_IA} imagens por mensagem.`);
    return false;
  }
  S.ia.anexos.push(Object.assign({
    id: "img-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
    name: nome || "imagem", mime, data, size: bytes,
  }, extras || {}));
  renderAnexosIA();
  return true;
}
function anexosDaMensagemIA() {
  return (Array.isArray(S.ia.anexos) ? S.ia.anexos : []).map((a) => {
    const out = { name: a.name, mime: a.mime, data: a.data };
    if (a.metaTela) out.metaTela = a.metaTela;
    return out;
  });
}
function mensagemUsuarioComImagensIA(texto, imagens) {
  const partes = [];
  if (texto) partes.push({ type: "text", text: texto });
  const capturas = (imagens || []).filter((i) => i && i.metaTela).map((i) => i.metaTela);
  if (capturas.length) {
    partes.push({ type: "text", text: "[Contexto da captura da tela atual — use para relacionar a imagem com o desenho] " + JSON.stringify(capturas[capturas.length - 1]) });
  }
  for (const img of imagens || []) partes.push({ type: "image", mime: img.mime, data: img.data, name: img.name });
  return partes;
}
async function capturarTelaParaIA() {
  if (!ctx.capturarTelaIA) {
    toast.warning("Analisar tela", "Captura de tela indisponível neste ambiente.");
    return;
  }
  try {
    const r = await ctx.capturarTelaIA();
    if (!r || !r.ok) {
      toast.error("Analisar tela", (r && r.erro) || "Não foi possível capturar a tela.");
      return;
    }
    const nome = "tela-atual." + (r.mime === "image/jpeg" ? "jpg" : "png");
    const ok = adicionarAnexoDataUrlIA(r.dataUrl, nome, { metaTela: r.tela });
    if (!ok) return;
    const ta = $("#epIaInput");
    if (ta && !ta.value.trim()) {
      ta.value = "Analise a tela atual do desenho. Use os metadados da viewport para relacionar a imagem com as coordenadas do projeto.";
    }
    toast.success("Tela capturada", "Imagem e metadados da viewport anexados. Edite a pergunta ou envie.");
    ta?.focus();
  } catch (e) {
    toast.error("Analisar tela", e.message || String(e));
  }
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
const WS_KEY_CONHECIMENTO = "eproject:ia_conhecimento";
function todosPlaybooksIA() {
  const custom = (S.ia.cfg && Array.isArray(S.ia.cfg.playbooksCustom)) ? S.ia.cfg.playbooksCustom : [];
  return PLAYBOOKS_IA.concat(custom.map((p, i) => ({
    id: p.id || ("custom-" + i), nome: p.nome || ("Playbook " + (i + 1)), prompt: p.prompt || "", custom: true,
  })));
}
function renderPlaybookOptionsIA() {
  const sel = $("#epIaPlaybook");
  if (!sel) return;
  sel.innerHTML = "";
  const o0 = document.createElement("option"); o0.value = ""; o0.textContent = "Escolher um playbook…";
  sel.appendChild(o0);
  for (const p of todosPlaybooksIA()) {
    const opt = document.createElement("option");
    opt.value = p.id; opt.textContent = p.nome + (p.custom ? " (personalizado)" : "");
    sel.appendChild(opt);
  }
}
function regrasTextoParaMapa(texto) {
  const out = {};
  for (const linha of String(texto || "").split(/\r?\n/)) {
    const s = linha.trim();
    if (!s || s.startsWith("#") || s.startsWith("//")) continue;
    const m = /^([^:=]+)[:=](.*)$/.exec(s);
    if (!m) continue;
    const k = m[1].trim().toLowerCase().replace(/[\s\-]+/g, "_").normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    const v = m[2].trim();
    if (k && v) out[k] = v;
  }
  return out;
}
function regrasEfetivasIA(cfg) {
  return regrasTextoParaMapa(cfg && cfg.regrasProjeto);
}
function aplicarRegrasFerramentaIA(nome, entrada) {
  const args = Object.assign({}, entrada || {});
  const r = regrasEfetivasIA(S.ia.cfg || {});
  if (nome === "criar_texto" && !args.layer && r.camada_texto) args.layer = r.camada_texto;
  if (nome === "criar_poste") {
    const op = String(args.operacao || "Instalar");
    const semEstrutura = !args.estruturas && !args.estruturas_instalar && !args.estruturas_manter && !args.estruturas_remover;
    if (semEstrutura) {
      const tipo = String(args.tipo || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
      const especifica = r["estrutura_" + op.toLowerCase() + "_" + tipo] || r["estrutura_instalar_" + tipo];
      if ((op === "Instalar" || op === "Substituir") && (especifica || r.estrutura_instalar)) args.estruturas_instalar = [especifica || r.estrutura_instalar];
      else if (op === "Manter" && r.estrutura_manter) args.estruturas_manter = [r.estrutura_manter];
      else if (op === "Remover" && r.estrutura_remover) args.estruturas_remover = [r.estrutura_remover];
    }
  }
  return args;
}
function renderPerfisIA() {
  const sel = $("#epIaPerfil");
  if (!sel) return;
  const cfg = S.ia.cfg || {};
  const perfis = (cfg.perfis && typeof cfg.perfis === "object") ? cfg.perfis : {};
  sel.innerHTML = "";
  const o0 = document.createElement("option"); o0.value = ""; o0.textContent = "Sem perfil";
  sel.appendChild(o0);
  for (const nome of Object.keys(perfis).sort((a, b) => a.localeCompare(b))) {
    const opt = document.createElement("option"); opt.value = nome; opt.textContent = nome;
    sel.appendChild(opt);
  }
  sel.value = perfis[cfg.perfilAtivo] ? cfg.perfilAtivo : "";
}
function carregarPerfilIA(nome) {
  const cfg = S.ia.cfg || {};
  const p = cfg.perfis && cfg.perfis[nome];
  if (!p) { cfg.perfilAtivo = ""; return; }
  cfg.perfilAtivo = nome;
  if ($("#epIAPreferencias")) $("#epIAPreferencias").value = p.preferencias || "";
  if ($("#epIaRegras")) $("#epIaRegras").value = p.regras || "";
  if ($("#epIaPerfilNome")) $("#epIaPerfilNome").value = nome;
}
async function salvarPerfilIA() {
  const cfg = S.ia.cfg || (S.ia.cfg = {});
  const sel = $("#epIaPerfil");
  const nome = (($("#epIaPerfilNome") && $("#epIaPerfilNome").value) || (sel && sel.value) || "").trim();
  if (!nome) { toast.warning("Perfis", "Informe o nome do perfil."); return; }
  cfg.perfis = Object.assign({}, cfg.perfis || {});
  cfg.perfis[nome] = {
    preferencias: $("#epIAPreferencias") ? String($("#epIAPreferencias").value || "") : (cfg.preferencias || ""),
    regras: $("#epIaRegras") ? String($("#epIaRegras").value || "") : (cfg.regrasProjeto || ""),
  };
  cfg.perfilAtivo = nome;
  await salvarConfigIA(true);
  cfg.perfilAtivo = nome;
  await persistirConfigIA(cfg);
  renderPerfisIA();
  toast.success("Perfil salvo", `Perfil "${nome}" salvo com preferências e regras.`);
}
async function excluirPerfilIA() {
  const cfg = S.ia.cfg || {};
  const nome = ($("#epIaPerfil") && $("#epIaPerfil").value) || cfg.perfilAtivo || "";
  if (!nome || !cfg.perfis || !cfg.perfis[nome]) { toast.info("Perfis", "Nenhum perfil selecionado para excluir."); return; }
  cfg.perfis = Object.assign({}, cfg.perfis);
  delete cfg.perfis[nome];
  if (cfg.perfilAtivo === nome) cfg.perfilAtivo = "";
  await salvarConfigIA(true);
  if (cfg.perfilAtivo === nome) cfg.perfilAtivo = "";
  await persistirConfigIA(cfg);
  renderPerfisIA();
  toast.info("Perfis", `Perfil "${nome}" excluído.`);
}
function registrarCorrecaoAprovadaIA(descricao, acoes) {
  if (!descricao) return;
  const cfg = S.ia.cfg || (S.ia.cfg = {});
  const arr = Array.isArray(cfg.correcoesAprovadas) ? cfg.correcoesAprovadas.slice() : [];
  const nomes = Array.from(new Set((acoes || []).map((a) => typeof a === "string" ? a : (a && a.nome) || "").filter(Boolean))).slice(0, 10);
  arr.unshift({ quando: new Date().toISOString(), descricao: String(descricao).slice(0, 160), acoes: nomes });
  cfg.correcoesAprovadas = arr.slice(0, 40);
  try { localStorage.setItem(LS.ia, JSON.stringify(cfg)); } catch (e) { /* */ }
  try { void persistirConfigIA(cfg); } catch (e) { /* */ }
}
function docsConhecimentoIA() {
  const docs = (Array.isArray(S.ia.conhecimento) ? S.ia.conhecimento : []).map((d) => ({
    nome: d.nome || "documento", tipo: d.tipo || "documento", texto: d.texto || "",
  }));
  if (S.projeto) {
    let blocos = [];
    try { blocos = listarBlocosIA(S.projeto, listarBlocosDoProjeto); } catch (e) { blocos = []; }
    try { blocos = blocos.concat(Object.keys(BLOCOS_CADSUITE || {}).map((nome) => ({ nome, origem: "biblioteca CadSuite", usos: 0 }))); } catch (e) { /* */ }
    docs.push(...documentosDoProjeto(S.projeto, ESTRUTURAS, blocos));
  }
  // Outras abas abertas funcionam como historico de projetos para consulta.
  for (const tab of (Array.isArray(S.projetos) ? S.projetos : [])) {
    if (!tab || !tab.projeto || tab.projeto === S.projeto) continue;
    const nomeAba = tab.nome || tab.id || "Projeto";
    for (const d of documentosDoProjeto(tab.projeto, ESTRUTURAS, [])) {
      docs.push({ nome: "Aba " + nomeAba + " — " + d.nome, tipo: "projeto_anterior", texto: d.texto });
    }
  }
  for (const c of (S.ia.cfg && Array.isArray(S.ia.cfg.correcoesAprovadas) ? S.ia.cfg.correcoesAprovadas : [])) {
    docs.push({ nome: "Correção aprovada", tipo: "correcao", texto: `${c.descricao || ""} — ações: ${(c.acoes || []).join(", ")} (${c.quando || ""})` });
  }
  return docs;
}
function buscarConhecimentoIA(consulta, limite) {
  return buscarConhecimento(docsConhecimentoIA(), consulta, { limite: limite || 6 });
}
function persistirConhecimentoIA() {
  const dados = JSON.stringify(Array.isArray(S.ia.conhecimento) ? S.ia.conhecimento : []);
  const desktop = ponteDesktopIA();
  if (desktop && typeof desktop.wsPut === "function") {
    try { return Promise.resolve(desktop.wsPut(WS_KEY_CONHECIMENTO, dados)).then((r) => r !== false).catch(() => false); } catch (e) { /* */ }
  }
  try { localStorage.setItem(WS_KEY_CONHECIMENTO, dados); return Promise.resolve(true); } catch (e) { return Promise.resolve(false); }
}
async function carregarConhecimentoIA() {
  const desktop = ponteDesktopIA();
  let salvo = "";
  try {
    if (desktop && typeof desktop.wsGet === "function") salvo = (await desktop.wsGet(WS_KEY_CONHECIMENTO)) || "";
    else salvo = localStorage.getItem(WS_KEY_CONHECIMENTO) || "";
  } catch (e) { salvo = ""; }
  if (salvo) {
    try {
      const arr = JSON.parse(salvo);
      if (Array.isArray(arr)) S.ia.conhecimento = arr.filter((d) => d && typeof d === "object" && d.texto);
    } catch (e) { /* */ }
  }
  renderConhecimentoIA();
}
function renderConhecimentoIA() {
  const box = $("#epIaConhecimentoLista");
  if (!box) return;
  const docs = Array.isArray(S.ia.conhecimento) ? S.ia.conhecimento : [];
  if (!docs.length) { box.textContent = "Nenhum documento na base de conhecimento."; box.className = "ep-ia-mcp-status"; return; }
  box.className = "ep-ia-mcp-status";
  box.innerHTML = "";
  for (const d of docs) {
    const line = document.createElement("div");
    line.style.display = "flex"; line.style.alignItems = "center"; line.style.gap = "6px"; line.style.marginTop = "3px";
    const nome = document.createElement("span");
    nome.style.flex = "1 1 auto"; nome.style.minWidth = "0"; nome.style.overflow = "hidden"; nome.style.textOverflow = "ellipsis"; nome.style.whiteSpace = "nowrap";
    nome.textContent = `${d.nome || "documento"} (${Math.max(0, Math.round((Number(d.tamanho) || String(d.texto || "").length) / 1024))} KB)`;
    nome.title = d.nome || "";
    const rem = document.createElement("button");
    rem.type = "button"; rem.className = "ep-btn small"; rem.textContent = "Remover";
    rem.addEventListener("click", () => {
      S.ia.conhecimento = (S.ia.conhecimento || []).filter((x) => x !== d);
      void persistirConhecimentoIA(); renderConhecimentoIA();
    });
    line.append(nome, rem);
    box.appendChild(line);
  }
}
async function adicionarConhecimentoArquivo(file) {
  if (!file) return;
  if (Number(file.size) > 2 * 1024 * 1024) { toast.warning("Conhecimento", `Arquivo muito grande: ${file.name || "documento"} (máx. 2 MB).`); return; }
  try {
    const texto = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ""));
      fr.onerror = () => reject(fr.error || new Error("falha ao ler arquivo"));
      fr.readAsText(file);
    });
    if (!texto.trim()) { toast.warning("Conhecimento", `Arquivo vazio: ${file.name || "documento"}.`); return; }
    S.ia.conhecimento = Array.isArray(S.ia.conhecimento) ? S.ia.conhecimento : [];
    S.ia.conhecimento.push({
      id: "doc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7),
      nome: file.name || "documento", tipo: "documento", texto, tamanho: Number(file.size) || texto.length,
      quando: new Date().toISOString(),
    });
    await persistirConhecimentoIA();
    renderConhecimentoIA();
    toast.success("Conhecimento", `Documento adicionado: ${file.name || "documento"}.`);
  } catch (e) { toast.error("Conhecimento", e.message || String(e)); }
}

function provedorAtualIA(cfg = S.ia.cfg) {
  const p = String((cfg && cfg.provider) || "opencode").trim().toLowerCase();
  return PROVEDORES_IA[p] ? p : "opencode";
}
function chaveDoProvedorIA(cfg, provider) {
  const p = provider || provedorAtualIA(cfg);
  const c = cfg || {};
  if (c.chaves && typeof c.chaves === "object" && typeof c.chaves[p] === "string" && c.chaves[p].trim()) return c.chaves[p].trim();
  if (p === provedorAtualIA(c) && typeof c.apiKey === "string") return c.apiKey.trim();
  return "";
}
function chaveSttIA(cfg) {
  const c = cfg || S.ia.cfg || {};
  if (typeof c.sttApiKey === "string" && c.sttApiKey.trim()) return c.sttApiKey.trim();
  const p = provedorAtualIA(c);
  const doProvedor = chaveDoProvedorIA(c, p);
  if ((p === "openai" || p === "custom") && normalizarBaseUrl(c.baseUrl) === normalizarBaseUrl("https://api.openai.com/v1")) return doProvedor;
  return "";
}
function modelosDoProvedor(provider) {
  if (S.ia.modelosProvider === provider && Array.isArray(S.ia.modelos) && S.ia.modelos.length) return S.ia.modelos;
  return modelosFallback(provider);
}
function statusConfigIA(texto, tipo) {
  const el = $("#epIaCfgStatus");
  if (!el) return;
  el.textContent = texto || "";
  el.className = "ep-ia-cfg-status" + (tipo ? " " + tipo : "");
}
function atualizarBadgeModeloIA() {
  const cfg = S.ia.cfg || {};
  const p = provedorAtualIA(cfg);
  const info = provedorInfo(p);
  if ($("#epIaModelBadge")) $("#epIaModelBadge").textContent = cfg.model ? "· " + info.nome + " · " + cfg.model : "· " + info.nome;
}
function preencherSelectModeloIA(provider, atual) {
  const sel = $("#epIaModel");
  if (!sel) return;
  const modelos = modelosDoProvedor(provider);
  const lista = modelos.slice();
  if (atual && !lista.some((m) => m.id === atual)) lista.unshift({ id: atual, multimodal: modeloSuportaImagem(atual) });
  sel.innerHTML = "";
  for (const m of lista) {
    const opt = document.createElement("option");
    opt.value = m.id;
    const marca = m.multimodal === true ? " · imagem" : m.multimodal === false ? " · texto" : "";
    opt.textContent = m.id + marca;
    sel.appendChild(opt);
  }
  if (atual && lista.some((m) => m.id === atual)) sel.value = atual;
  else if (lista.length) sel.value = lista[0].id;
}
function preencherCamposConfigIA() {
  const cfg = S.ia.cfg || {};
  const p = provedorAtualIA(cfg);
  const info = provedorInfo(p);
  const chave = chaveDoProvedorIA(cfg, p);
  if ($("#epIaProvider")) $("#epIaProvider").value = p;
  if ($("#epIaKey")) {
    $("#epIaKey").value = chave;
    $("#epIaKey").placeholder = "Cole a chave do " + info.nome;
  }
  if ($("#epIaBase")) {
    const custom = p === "custom";
    $("#epIaBase").value = cfg.baseUrl || (custom ? "" : info.baseUrl);
    $("#epIaBase").readOnly = !custom;
  }
  if ($("#epIaProviderHint")) $("#epIaProviderHint").textContent = info.dica || "";
  if ($("#epIaModelCustomWrap")) $("#epIaModelCustomWrap").style.display = p === "custom" ? "" : "none";
  if ($("#epIaModelCustom")) $("#epIaModelCustom").value = cfg.model || "";
  if ($("#epIaModel")) {
    preencherSelectModeloIA(p, cfg.model || "");
    const mostraSelect = p !== "custom";
    $("#epIaModel").style.display = mostraSelect ? "" : "none";
    if (mostraSelect && $("#epIaModel").value) cfg.model = $("#epIaModel").value;
  }
  const sttMode = cfg.sttMode === "whisper" ? "whisper" : "auto";
  if ($("#epIaSttMode")) $("#epIaSttMode").value = sttMode;
  if ($("#epIaSttFields")) $("#epIaSttFields").style.display = sttMode === "whisper" ? "flex" : "none";
  if ($("#epIaSttBase")) $("#epIaSttBase").value = cfg.sttBaseUrl || "https://api.openai.com/v1";
  if ($("#epIaSttModel")) $("#epIaSttModel").value = cfg.sttModel || "gpt-4o-mini-transcribe";
  if ($("#epIaSttKey")) $("#epIaSttKey").value = cfg.sttApiKey || "";
  if ($("#epIaPrevia")) $("#epIaPrevia").checked = cfg.previa !== false;
  if ($("#epIAPreferencias")) $("#epIAPreferencias").value = cfg.preferencias || "";
  if ($("#epIaAgente")) $("#epIaAgente").value = cfg.agente || "auto";
  if ($("#epIaRegras")) $("#epIaRegras").value = cfg.regrasProjeto || "";
  renderPerfisIA();
  if ($("#epIaPerfilNome")) $("#epIaPerfilNome").value = cfg.perfilAtivo || "";
  renderPlaybookOptionsIA();
  renderConhecimentoIA();
  const mcpEl = $("#epIaMcp");
  if (mcpEl && (typeof document === "undefined" || document.activeElement !== mcpEl)) {
    const lista = Array.isArray(cfg.mcp) ? cfg.mcp : [];
    mcpEl.value = lista.length ? JSON.stringify(lista, null, 2) : "";
  }
  atualizarBadgeModeloIA();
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
  const provider = cfg.provider && PROVEDORES_IA[cfg.provider] ? cfg.provider : "opencode";
  const info = provedorInfo(provider);
  const chaves = Object.assign({}, (cfg.chaves && typeof cfg.chaves === "object") ? cfg.chaves : {});
  if (typeof cfg.apiKey === "string" && cfg.apiKey.trim() && !chaves[provider]) chaves[provider] = cfg.apiKey.trim();
  const baseUrl = provider === "custom"
    ? (typeof cfg.baseUrl === "string" ? cfg.baseUrl.trim() : "")
    : ((typeof cfg.baseUrl === "string" && cfg.baseUrl.trim() && !cfg.provider) ? cfg.baseUrl.trim() : info.baseUrl);
  S.ia.cfg = Object.assign({}, S.ia.cfg, {
    provider,
    chaves,
    apiKey: typeof cfg.apiKey === "string" ? cfg.apiKey.trim() : "",
    model: typeof cfg.model === "string" && cfg.model.trim() ? cfg.model.trim() : (modelosFallback(provider)[0] || {}).id || "",
    baseUrl,
    sttMode: cfg.sttMode === "whisper" ? "whisper" : "auto",
    sttBaseUrl: typeof cfg.sttBaseUrl === "string" && cfg.sttBaseUrl.trim() ? cfg.sttBaseUrl.trim() : "https://api.openai.com/v1",
    sttModel: typeof cfg.sttModel === "string" && cfg.sttModel.trim() ? cfg.sttModel.trim() : "gpt-4o-mini-transcribe",
    sttApiKey: typeof cfg.sttApiKey === "string" ? cfg.sttApiKey : "",
    previa: cfg.previa !== false,
    preferencias: typeof cfg.preferencias === "string" ? cfg.preferencias : "",
    agente: typeof cfg.agente === "string" && cfg.agente ? cfg.agente : "auto",
    regrasProjeto: typeof cfg.regrasProjeto === "string" ? cfg.regrasProjeto : "",
    perfis: (cfg.perfis && typeof cfg.perfis === "object" && !Array.isArray(cfg.perfis)) ? cfg.perfis : {},
    perfilAtivo: typeof cfg.perfilAtivo === "string" ? cfg.perfilAtivo : "",
    playbooksCustom: Array.isArray(cfg.playbooksCustom) ? cfg.playbooksCustom.filter((p) => p && p.nome && p.prompt) : [],
    correcoesAprovadas: Array.isArray(cfg.correcoesAprovadas) ? cfg.correcoesAprovadas.slice(-40) : [],
    mcp: Array.isArray(cfg.mcp) ? normalizarConfigMcp(cfg.mcp) : [],
  });
  S.ia.cfg.apiKey = chaveDoProvedorIA(S.ia.cfg, provider);
  S.ia.modelos = modelosFallback(provider);
  S.ia.modelosProvider = provider;
  S.ia.mcpDirty = true;
  try { localStorage.setItem(LS.ia, JSON.stringify(S.ia.cfg)); } catch (e) { /* */ }
  preencherCamposConfigIA();
  renderStatusMcp();
  if (S.ia.cfg.apiKey) { atualizarModelosIA(true).catch(() => {}); }
  return true;
}
function coletarConfigIA() {
  const cfg = S.ia.cfg || (S.ia.cfg = {});
  const provider = $("#epIaProvider") ? $("#epIaProvider").value : provedorAtualIA(cfg);
  const info = provedorInfo(provider);
  const chave = $("#epIaKey") ? ($("#epIaKey").value || "").trim() : chaveDoProvedorIA(cfg, provider);
  cfg.provider = provider;
  cfg.chaves = Object.assign({}, cfg.chaves || {});
  cfg.chaves[provider] = chave;
  cfg.apiKey = chave;
  const custom = provider === "custom";
  const baseInformada = $("#epIaBase") ? ($("#epIaBase").value || "").trim() : "";
  cfg.baseUrl = custom ? normalizarBaseUrl(baseInformada) : info.baseUrl;
  const modeloSelect = $("#epIaModel") ? ($("#epIaModel").value || "").trim() : "";
  const modeloCustom = $("#epIaModelCustom") ? ($("#epIaModelCustom").value || "").trim() : "";
  cfg.model = custom ? modeloCustom : (modeloSelect || cfg.model || "");
  cfg.sttMode = $("#epIaSttMode") && $("#epIaSttMode").value === "whisper" ? "whisper" : "auto";
  cfg.sttBaseUrl = normalizarBaseUrl($("#epIaSttBase") ? $("#epIaSttBase").value : (cfg.sttBaseUrl || "https://api.openai.com/v1")) || "https://api.openai.com/v1";
  cfg.sttModel = ($("#epIaSttModel") ? $("#epIaSttModel").value : (cfg.sttModel || "gpt-4o-mini-transcribe")).trim() || "gpt-4o-mini-transcribe";
  cfg.sttApiKey = ($("#epIaSttKey") ? $("#epIaSttKey").value : (cfg.sttApiKey || "")).trim();
  cfg.previa = $("#epIaPrevia") ? !!$("#epIaPrevia").checked : (cfg.previa !== false);
  cfg.preferencias = $("#epIAPreferencias") ? String($("#epIAPreferencias").value || "") : String(cfg.preferencias || "");
  cfg.agente = $("#epIaAgente") ? ($("#epIaAgente").value || "auto") : (cfg.agente || "auto");
  cfg.regrasProjeto = $("#epIaRegras") ? String($("#epIaRegras").value || "") : String(cfg.regrasProjeto || "");
  cfg.perfilAtivo = $("#epIaPerfil") ? String($("#epIaPerfil").value || "") : String(cfg.perfilAtivo || "");
  return cfg;
}
async function salvarConfigIA(silencioso) {
  const cfg = coletarConfigIA();
  try {
    cfg.mcp = interpretarConfigMcp($("#epIaMcp") ? $("#epIaMcp").value : "");
  } catch (e) {
    toast.error("MCP", e.message || String(e));
    return false;
  }
  S.ia.mcpDirty = true;
  try { localStorage.setItem(LS.ia, JSON.stringify(cfg)); } catch (e) { /* */ }
  const salvoDisco = await persistirConfigIA(cfg);
  atualizarBadgeModeloIA();
  renderStatusMcp();
  if (!silencioso) {
    const n = (cfg.mcp || []).length;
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
async function getHttpIA(url, headers, timeoutMs) {
  if (window.desktop?.eprojectHttpGet) {
    const r = await window.desktop.eprojectHttpGet(url, headers, timeoutMs || 60000);
    if (!r) throw new Error("Sem resposta HTTP.");
    if (r.error && !r.status) throw new Error(r.error);
    return { ok: !!r.ok, status: r.status || 0, text: r.text || "", headers: r.headers || {} };
  }
  const resp = await fetch(url, { method: "GET", headers });
  const text = await resp.text();
  const hd = {};
  try { resp.headers.forEach((v, k) => { hd[k.toLowerCase()] = v; }); } catch (e) { /* */ }
  return { ok: resp.ok, status: resp.status, text, headers: hd };
}
async function postRawIA(url, headers, bodyBytes, timeoutMs) {
  if (window.desktop?.eprojectHttpPostRaw) {
    const r = await window.desktop.eprojectHttpPostRaw(url, headers, bufferParaBase64(bodyBytes), timeoutMs || 120000);
    if (!r) throw new Error("Sem resposta HTTP.");
    if (r.error && !r.status) throw new Error(r.error);
    return { ok: !!r.ok, status: r.status || 0, text: r.text || "", headers: r.headers || {} };
  }
  const resp = await fetch(url, { method: "POST", headers, body: bodyBytes });
  const text = await resp.text();
  const hd = {};
  try { resp.headers.forEach((v, k) => { hd[k.toLowerCase()] = v; }); } catch (e) { /* */ }
  return { ok: resp.ok, status: resp.status, text, headers: hd };
}

async function atualizarModelosIA(silencioso) {
  const cfg = S.ia.cfg || {};
  const provider = provedorAtualIA(cfg);
  const info = provedorInfo(provider);
  const chave = $("#epIaKey") && document.activeElement === $("#epIaKey")
    ? ($("#epIaKey").value || "").trim() : chaveDoProvedorIA(cfg, provider);
  if (!chave) {
    S.ia.modelos = modelosFallback(provider);
    S.ia.modelosProvider = provider;
    preencherCamposConfigIA();
    statusConfigIA("Informe a API key para listar os modelos.", "err");
    if (!silencioso) toast.warning("Modelos", "Informe a API key do provedor para buscar os modelos.");
    return false;
  }
  const baseAtual = provider === "custom" && $("#epIaBase") ? normalizarBaseUrl($("#epIaBase").value) : info.baseUrl;
  const url = urlModelosProvedor(provider, baseAtual);
  if (!url) { statusConfigIA("Informe a Base URL.", "err"); return false; }
  statusConfigIA("Buscando modelos...", "");
  try {
    const headers = cabecalhosProvedorIA(provider, baseAtual, chave, sessionIdIA());
    delete headers["Content-Type"];
    const r = await getHttpIA(url, headers, 30000);
    if (!r.ok) {
      const msg = resumirErroHttpIA(r.status, r.text);
      statusConfigIA(msg, "err");
      if (!silencioso) toast.error("Lista de modelos", msg);
      return false;
    }
    let json = null;
    try { json = JSON.parse(r.text); } catch (e) { json = null; }
    let modelos = parsearListaModelos(provider, json);
    if (!modelos.length) modelos = modelosFallback(provider);
    S.ia.modelos = modelos;
    S.ia.modelosProvider = provider;
    const atual = cfg.model;
    if (!atual || !modelos.some((m) => m.id === atual)) cfg.model = modelos[0].id;
    preencherCamposConfigIA();
    statusConfigIA(`${modelos.length} modelo(s) disponível(is).`, "ok");
    if (!silencioso) toast.success("Modelos atualizados", `${info.nome}: ${modelos.length} modelo(s).`);
    return true;
  } catch (e) {
    const msg = e.message || String(e);
    statusConfigIA(msg, "err");
    if (!silencioso) toast.error("Lista de modelos", msg);
    return false;
  }
}

function aoTrocarProvedorIA() {
  const cfg = S.ia.cfg || (S.ia.cfg = {});
  const antigo = provedorAtualIA(cfg);
  const selecionado = $("#epIaProvider") ? $("#epIaProvider").value : antigo;
  if ($("#epIaKey")) {
    cfg.chaves = Object.assign({}, cfg.chaves || {});
    cfg.chaves[antigo] = ($("#epIaKey").value || "").trim();
  }
  const info = provedorInfo(selecionado);
  cfg.provider = selecionado;
  cfg.baseUrl = selecionado === "custom" ? "" : info.baseUrl;
  const modelos = modelosFallback(selecionado);
  S.ia.modelos = modelos;
  S.ia.modelosProvider = selecionado;
  cfg.model = selecionado === "custom" ? "" : ((modelos[0] && modelos[0].id) || "");
  cfg.apiKey = chaveDoProvedorIA(cfg, selecionado);
  preencherCamposConfigIA();
  statusConfigIA("", "");
  if (cfg.apiKey) { atualizarModelosIA(true).catch(() => {}); }
}

async function chamarIA(mensagens, ferramentas) {
  const cfg = S.ia.cfg || {};
  const provider = provedorAtualIA(cfg);
  const corpo = montarCorpoChatIA(provider, cfg, mensagens, ferramentas);
  const url = urlChatProvedor(provider, cfg.baseUrl);
  const headers = cabecalhosProvedorIA(provider, cfg.baseUrl, chaveDoProvedorIA(cfg, provider), sessionIdIA());
  const r = await postJsonIA(url, headers, JSON.stringify(corpo), 120000);
  if (!r.ok) throw new Error(resumirErroHttpIA(r.status, r.text));
  let json;
  try { json = JSON.parse(r.text); } catch (e) { throw new Error("Resposta inválida da API: " + String(r.text).slice(0, 300)); }
  return interpretarRespostaChatIA(provider, json);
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
  args = aplicarRegrasFerramentaIA(nome, args);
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
    const defs = Object.entries(proj.camadasOrigem || {}).map(([nome, info]) => Object.assign({ nome }, info || {}));
    return respIA({ ok: true, camadas: camadas, definicoes: defs });
  }
  if (nome === "definir_camada") {
    let res = null;
    editarIA("IA: definir camada", () => {
      res = definirCamada(proj, args || {});
      if (res && res.ok && S.editor && S.editor.layersOcultas) {
        const set = S.editor.layersOcultas;
        const alvo = String(res.nome || "").toUpperCase();
        for (const n of Array.from(set)) if (String(n).toUpperCase() === alvo) set.delete(n);
        const oculta = (args && (args.oculta != null ? !!args.oculta : args.on != null ? !args.on : res.camada && res.camada.on === false));
        if (oculta) set.add(res.nome);
      }
    });
    return respIA(res || { ok: false, erro: "Falha ao definir camada." });
  }
  if (nome === "renomear_camada") {
    let res = null;
    editarIA("IA: renomear camada", () => {
      res = renomearCamada(proj, args && (args.antiga || args.de), args && (args.nova || args.para), S.editor && S.editor.layersOcultas);
    });
    return respIA(res || { ok: false, erro: "Falha ao renomear camada." });
  }
  if (nome === "mover_para_camada") {
    let res = null;
    editarIA("IA: mover para camada", () => { res = moverParaCamada(proj, args || {}); });
    return respIA(res || { ok: false, erro: "Falha ao mover para camada." });
  }
  if (nome === "definir_estilo_texto") {
    let res = null;
    editarIA("IA: definir estilo de texto", () => { res = definirEstiloTexto(proj, args || {}); });
    return respIA(res || { ok: false, erro: "Falha ao definir estilo de texto." });
  }
  if (nome === "listar_blocos") {
    return respIA({ ok: true, blocos: listarBlocosIA(proj, listarBlocosDoProjeto) });
  }
  if (nome === "inserir_bloco") {
    let res = null;
    editarIA("IA: inserir bloco", () => {
      const blocos = listarBlocosDoProjeto(proj);
      res = inserirBlocoProjeto(proj, Object.assign({ _blocos: blocos }, args || {}), instanciarBlocoDoProjeto);
    });
    return respIA(res || { ok: false, erro: "Falha ao inserir bloco." });
  }
  if (nome === "revisar_projeto") {
    return respIA(revisarProjeto(proj, args || {}));
  }
  if (nome === "buscar_conhecimento") {
    return respIA(buscarConhecimentoIA(args && args.consulta, args && args.limite));
  }
  if (nome === "listar_correcoes_aprovadas") {
    const lista = (S.ia.cfg && Array.isArray(S.ia.cfg.correcoesAprovadas)) ? S.ia.cfg.correcoesAprovadas : [];
    const lim = Math.max(1, Math.min(50, Number(args && args.limite) || 20));
    return respIA({ ok: true, total: lista.length, itens: lista.slice(0, lim) });
  }
  if (nome === "buscar_entidades") {
    return respIA(buscarEntidadesProjeto(proj, args || {}));
  }
  if (nome === "selecionar_por_criterio") {
    const alvo = String((args && args.tipo) || "postes").toLowerCase();
    const filtro = Object.assign({}, args || {}, { limite: 200 });
    if (alvo === "postes" || alvo === "poste") {
      const r = buscarEntidadesProjeto(proj, Object.assign({}, filtro, { tipo: "postes" }));
      const nums = r.resultados.postes.itens.map((x) => Number(x.numero)).filter((n) => Number.isInteger(n) && n > 0);
      if (!nums.length) return respIA({ ok: false, erro: "Nenhum poste encontrado com os critérios informados.", total: 0 });
      if (!ctx.selecionarPostes) return respIA({ ok: false, erro: "Seleção de postes indisponível." });
      ctx.selecionarPostes(nums);
      return respIA({ ok: true, tipo: "postes", selecionados: nums.length, ids: nums.slice(0, 80).map((n) => "P" + n), total: r.resultados.postes.total });
    }
    if (alvo === "cabos" || alvo === "cabo" || alvo === "trechos") {
      const r = buscarEntidadesProjeto(proj, Object.assign({}, filtro, { tipo: "cabos" }));
      const idxs = r.resultados.cabos.itens.map((x) => Number(x.idx)).filter((n) => Number.isInteger(n) && n >= 0);
      if (!idxs.length) return respIA({ ok: false, erro: "Nenhum cabo encontrado com os critérios informados.", total: 0 });
      if (!ctx.selecionarCabos) return respIA({ ok: false, erro: "Seleção de cabos indisponível." });
      ctx.selecionarCabos(idxs);
      return respIA({ ok: true, tipo: "cabos", selecionados: idxs.length, indices: idxs.slice(0, 80), total: r.resultados.cabos.total });
    }
    return respIA({ ok: false, erro: "Use tipo='postes' ou tipo='cabos'. Para consultar textos/desenho use buscar_entidades." });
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
        if (args.layer) novo.layer = String(args.layer);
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
  if (nome === "verificar_exportacao") {
    const dxf = escreverDxf(proj);
    const aud = auditarTextoDxf(dxf);
    const relido = lerDxf(dxf, {});
    const reanalisado = analisar({ dxf: relido, xlsx: null, opcoes: {} });
    const cont = (p) => ({
      postes: (p.postes || []).length, trechos: (p.trechos || []).length,
      textos: (p.textos || []).length, desenho: (p.desenho || []).length,
    });
    let extra = null;
    if (typeof window !== "undefined" && window.desktop?.eprojectVerificarExport) {
      try { extra = await window.desktop.eprojectVerificarExport(dxf); }
      catch (e) { extra = { ok: false, error: e.message || String(e) }; }
    }
    if (extra && extra.ok && extra.pngBase64) {
      msgIA("tool", "Prévia visual da exportação (" + (extra.via || "visual") + "):", {
        imagens: [{ name: "exportacao-preview.png", mime: extra.pngMime || "image/png", data: extra.pngBase64 }],
      });
    }
    return respIA({
      ok: aud.ok,
      formato: "dxf",
      auditoria: { ok: aud.ok, erros: aud.erros, avisos: aud.avisos },
      contagens: { origem: cont(proj), reimportado: cont(reanalisado) },
      preview: extra && extra.ok
        ? { via: extra.via || "neogrid-cad", temImagem: !!extra.pngBase64, resumo: extra.resumo || null }
        : { ok: false, erro: (extra && extra.error) || "App desktop indisponível para a prévia visual." },
    });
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
function statusVozPadraoIA() {
  return "Ferramentas locais + MCP configurados · voz pt-BR";
}
function definirStatusVozIA(texto) {
  const el = $("#epIaVozStatus");
  if (el) el.textContent = texto || statusVozPadraoIA();
}
function atualizarNivelMic(nivel) {
  const b = $("#epIaMic");
  if (!b) return;
  const n = Math.max(0, Math.min(1, Number(nivel) || 0));
  b.style.setProperty("--mic-nivel", n.toFixed(2));
  b.classList.toggle("nivel", n > 0.03);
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
  const pararCaptura = S.ia.micParar;
  S.ia.micParar = null;
  try { if (pararCaptura) pararCaptura(); } catch (e) { /* */ }
  atualizarNivelMic(0);
  atualizarBotaoMic();
  definirStatusVozIA("");
}
async function transcreverFalaWhisperIA(blob, mime, cfg) {
  const c = cfg || S.ia.cfg || {};
  const base = normalizarBaseUrl(c.sttBaseUrl || "https://api.openai.com/v1");
  const chave = chaveSttIA(c);
  const modelo = String(c.sttModel || "gpt-4o-mini-transcribe").trim();
  if (!base) throw new Error("Informe a Base URL da transcrição em Configurar IA > Voz.");
  if (!chave) throw new Error("Informe a API key da transcrição (ou use o provedor OpenAI) em Configurar IA > Voz.");
  if (!modelo) throw new Error("Informe o modelo de transcrição.");
  const mp = await montarMultipartWhisper(blob, mime, {
    model: modelo, language: "pt", prompt: GLOSSARIO_VOZ, response_format: "json",
  });
  const headers = {
    "Authorization": "Bearer " + chave,
    "Content-Type": "multipart/form-data; boundary=" + mp.boundary,
    "Accept": "application/json",
  };
  const r = await postRawIA(base + "/audio/transcriptions", headers, mp.body, 120000);
  if (!r.ok) throw new Error(resumirErroHttpIA(r.status, r.text));
  let json = null;
  try { json = JSON.parse(r.text); } catch (e) { json = null; }
  if (!json) throw new Error("Resposta inválida da transcrição: " + String(r.text || "").slice(0, 200));
  if (json.error) throw new Error(json.error.message || String(json.error));
  return String(json.text || json.transcript || "").trim();
}
async function iniciarVozWhisperIA() {
  const cfg = S.ia.cfg || {};
  const chave = chaveSttIA(cfg);
  const base = normalizarBaseUrl(cfg.sttBaseUrl || "https://api.openai.com/v1");
  if (!base || !chave) {
    if ($("#epIaConfig")) $("#epIaConfig").open = true;
    if ($("#epIaSttBox")) $("#epIaSttBox").open = true;
    toast.warning("Voz", "Configure a transcrição: escolha Whisper API e informe a chave (ou use o provedor OpenAI).");
    return;
  }
  const ta = $("#epIaInput");
  if (!ta) return;
  S.ia.ouvindo = true;
  atualizarBotaoMic();
  definirStatusVozIA("Ouvindo… fale normalmente");
  let fila = Promise.resolve();
  const processar = (blob, mime) => {
    definirStatusVozIA("Transcrevendo…");
    fila = fila.then(async () => {
      try {
        const bruto = await transcreverFalaWhisperIA(blob, mime, cfg);
        if (!bruto) return;
        const texto = corrigirTranscricaoTecnica(bruto);
        if (!texto) return;
        const atual = ta.value || "";
        ta.value = (atual.trim() ? atual.replace(/\s+$/, "") + " " : "") + texto;
        ta.scrollTop = ta.scrollHeight;
      } catch (e) {
        toast.error("Transcrição de voz", e.message || String(e));
      } finally {
        if (S.ia.ouvindo) definirStatusVozIA("Ouvindo… fale normalmente");
        else definirStatusVozIA("");
      }
    });
  };
  try {
    const parar = await iniciarCapturaVoz({
      onNivel: (n) => atualizarNivelMic(n),
      onStatus: (st) => {
        if (!S.ia.ouvindo) return;
        if (st === "fala") definirStatusVozIA("Captando fala…");
        else if (st === "ouvindo") definirStatusVozIA("Ouvindo… fale normalmente");
      },
      onFala: (blob, mime) => processar(blob, mime),
      onErro: (e) => toast.warning("Microfone", e.message || String(e)),
      silencioMs: 1100,
      maxFalaMs: 20000,
    });
    if (!S.ia.ouvindo) { try { parar(); } catch (e) { /* */ } return; }
    S.ia.micParar = parar;
  } catch (e) {
    S.ia.ouvindo = false;
    atualizarBotaoMic();
    atualizarNivelMic(0);
    definirStatusVozIA("");
    const nome = e && e.name ? e.name : "";
    if (nome === "NotAllowedError" || nome === "SecurityError") {
      toast.warning("Microfone", "Permissão de microfone negada. Habilite o microfone para o NeoGrid nas configurações do Windows.");
    } else if (nome === "NotFoundError" || nome === "DevicesNotFoundError") {
      toast.warning("Microfone", "Microfone não encontrado. Conecte/selecione um microfone padrão no Windows.");
    } else {
      toast.error("Microfone", e.message || String(e));
    }
  }
}
function iniciarVozNavegadorIA() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast.warning("Microfone", "Reconhecimento de voz do navegador indisponível neste ambiente. Em Configurar IA > Voz, escolha Whisper API para usar a captura com VAD.");
    return;
  }
  const ta = $("#epIaInput");
  if (!ta) return;
  const base = ta.value || "";
  let finalAcum = "";
  const errosFatais = new Set(["not-allowed", "service-not-allowed", "audio-capture"]);
  const errosSilenciosos = new Set(["aborted", "no-speech"]);
  const erroAvisado = {};
  let tentativas = 0;
  S.ia.ouvindo = true;
  atualizarBotaoMic();
  definirStatusVozIA("Ouvindo… fale normalmente");
  const agendarReinicio = (atraso) => {
    if (S.ia.micTimer) clearTimeout(S.ia.micTimer);
    S.ia.micTimer = setTimeout(() => { S.ia.micTimer = null; if (S.ia.ouvindo) iniciarRec(); }, atraso || 350);
  };
  const iniciarRec = () => {
    if (!S.ia.ouvindo) return;
    let rec;
    try { rec = new SR(); } catch (e) {
      S.ia.ouvindo = false; S.ia.micRec = null; atualizarBotaoMic(); definirStatusVozIA("");
      toast.error("Microfone", e.message || String(e));
      return;
    }
    S.ia.micRec = rec;
    rec.lang = "pt-BR";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 5;
    rec.onstart = () => { tentativas = 0; definirStatusVozIA("Ouvindo… fale normalmente"); };
    rec.onresult = (ev) => {
      if (S.ia.micRec !== rec) return;
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (!res) continue;
        const alt = melhorAlternativaFala(res);
        if (!alt) continue;
        const txtBruto = String(alt.transcript || "").trim();
        if (!txtBruto) continue;
        if (res.isFinal) {
          const txt = corrigirTranscricaoTecnica(txtBruto);
          if (txt && !finalAcum.toUpperCase().endsWith(txt.toUpperCase())) finalAcum = (finalAcum ? finalAcum + " " : "") + txt;
        } else {
          const txt = txtBruto;
          if (!interim.toUpperCase().endsWith(txt.toUpperCase())) interim = (interim ? interim + " " : "") + txt;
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
      if (errosSilenciosos.has(err)) return;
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
        S.ia.ouvindo = false; atualizarBotaoMic(); definirStatusVozIA("");
        toast.error("Microfone", e.message || String(e));
      }
    }
  };
  iniciarRec();
  toast.info("Microfone", "Fale agora — clique no microfone novamente para parar. Para melhor precisão, configure Whisper API em Configurar IA > Voz.");
}
function alternarMicrofoneIA() {
  if (S.ia.enviando) return;
  if (S.ia.ouvindo) { pararMicrofoneIA(); return; }
  const cfg = $("#epIaKey") ? coletarConfigIA() : (S.ia.cfg || {});
  if (cfg.sttMode === "whisper") { void iniciarVozWhisperIA(); return; }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR && chaveSttIA(cfg)) { void iniciarVozWhisperIA(); return; }
  iniciarVozNavegadorIA();
}

function mostrarRevisaoIA(desc, auditoria) {
  const bar = $("#epIaRevisao");
  if (!bar) return;
  const avisos = auditoria && Array.isArray(auditoria.avisos) ? auditoria.avisos.length : 0;
  const txt = $("#epIaRevisaoTexto");
  if (txt) {
    txt.textContent = "Alterações aplicadas em um único passo" +
      (avisos ? ` · ${avisos} aviso(s) de auditoria` : " · auditoria OK") +
      ". Revise no desenho ou desfaça tudo de uma vez.";
  }
  bar.style.display = "flex";
  bar.title = desc || "";
}
function esconderRevisaoIA() {
  const bar = $("#epIaRevisao");
  if (bar) bar.style.display = "none";
}

function revisarProjetoLocalIA() {
  if (!S.projeto) { toast.warning("Revisão", "Analise um projeto antes de revisar."); return; }
  if (S.ia.enviando) return;
  let r = null;
  try { r = revisarProjeto(S.projeto, { limite: 60 }); }
  catch (e) { toast.error("Revisão", e.message || String(e)); return; }
  const rot = { critico: "CRÍTICO", aviso: "AVISO", sugestao: "SUGESTÃO" };
  const linhas = [`Revisão automática do projeto: ${r.resumo.criticos} crítico(s), ${r.resumo.avisos} aviso(s), ${r.resumo.sugestoes} sugestão(ões).`];
  if (!r.total) linhas.push("Nenhum problema encontrado pelas regras atuais.");
  for (const it of r.itens) {
    linhas.push(`- [${rot[it.severidade] || it.severidade}] ${it.mensagem}${it.sugestao ? " → " + it.sugestao : ""}`);
  }
  if (r.total > r.itens.length) linhas.push(`... e mais ${r.total - r.itens.length} item(ns).`);
  linhas.push("");
  linhas.push("Use o playbook “Revisão autônoma do projeto” ou peça à IA para analisar e propor correções.");
  msgIA("assistant", linhas.join("\n"));
  const ta = $("#epIaInput");
  if (ta && !ta.value.trim() && r.total) {
    ta.value = "Analise os achados da revisão e proponha correções para os itens críticos e avisos, sem aplicar ainda.";
    ta.focus();
  }
}

async function enviarIA() {
  const ta = $("#epIaInput");
  const texto = (ta.value || "").trim();
  const anexos = anexosDaMensagemIA();
  if ((!texto && !anexos.length) || S.ia.enviando) return;
  if (S.ia.ouvindo) pararMicrofoneIA();
  const cfg = $("#epIaKey") ? coletarConfigIA() : (S.ia.cfg || {});
  const provider = provedorAtualIA(cfg);
  const info = provedorInfo(provider);
  const chave = chaveDoProvedorIA(cfg, provider);
  if (!chave) {
    if ($("#epIaConfig")) $("#epIaConfig").open = true;
    toast.warning("Assistente IA", `Informe a API key de ${info.nome} em Configurar IA.`);
    return;
  }
  if (!cfg.model) {
    if ($("#epIaConfig")) $("#epIaConfig").open = true;
    toast.warning("Assistente IA", "Escolha um modelo em Configurar IA.");
    return;
  }
  if (provider === "custom" && !normalizarBaseUrl(cfg.baseUrl)) {
    if ($("#epIaConfig")) $("#epIaConfig").open = true;
    toast.warning("Assistente IA", "Informe a Base URL do provedor personalizado.");
    return;
  }
  if (anexos.length) {
    const suporta = modeloSuportaImagem(cfg.model);
    if (suporta === false) {
      if ($("#epIaConfig")) $("#epIaConfig").open = true;
      toast.warning("Imagem", `O modelo ${cfg.model} não aceita imagens. Escolha um modelo multimodal.`);
      return;
    }
    if (suporta == null) toast.info("Imagem", `Não foi possível confirmar se ${cfg.model} aceita imagens; tentando enviar.`);
  }
  if (S.ia.planoPendente) {
    S.ia.planoPendente = null;
    esconderPlanoIA();
    msgIA("tool", "Prévia anterior descartada.");
  }
  ta.value = "";
  S.ia.anexos = [];
  renderAnexosIA();
  msgIA("user", texto, anexos.length ? { imagens: anexos } : null);
  S.ia.enviando = true;
  S.ia.loteAberto = false;
  S.ia.auditoriaAntes = null;
  S.ia.ultimasAcoes = [];
  if ($("#epIaSend")) $("#epIaSend").disabled = true;
  renderChatIA();
  try {
    S.ia.simulando = false;
    S.ia.simulacao = null;
    const descLote = "IA: " + (texto || "análise da tela").replace(/\s+/g, " ").slice(0, 80);
    if (servidoresMcpAtivos().length && (S.ia.mcpDirty || !S.ia.mcpMapa)) {
      await descobrirMcp({ silencioso: true });
    }
    const prefs = String((cfg && cfg.preferencias) || "").trim();
    const agenteId = (cfg.agente && cfg.agente !== "auto") ? cfg.agente : detectarAgenteIA(texto);
    const agenteInfo = infoAgenteIA(agenteId);
    const regrasTxt = String((cfg && cfg.regrasProjeto) || "").trim();
    const corrTxt = (Array.isArray(cfg.correcoesAprovadas) ? cfg.correcoesAprovadas : []).slice(0, 5)
      .map((c) => `- ${c.descricao || ""}${(c.acoes && c.acoes.length) ? " [" + c.acoes.join(", ") + "]" : ""}`).join("\n");
    let systemPrompt = PROMPT_IA;
    if (agenteInfo && agenteInfo.prompt) systemPrompt += "\n\n[Agente especializado: " + agenteInfo.nome + "]\n" + agenteInfo.prompt;
    if (prefs) systemPrompt += "\n\nPreferências do usuário para este projeto (siga quando não conflitar com o pedido explícito):\n" + prefs;
    if (regrasTxt) systemPrompt += "\n\nRegras estruturadas do projeto:\n" + regrasTxt + "\n\nAplique essas regras sempre que o pedido não disser o contrário.";
    if (corrTxt) systemPrompt += "\n\nCorreções aprovadas anteriormente (use como referência de padrão):\n" + corrTxt;
    const historico = [{ role: "system", content: systemPrompt }];
    for (const m of S.ia.msgs.slice(-24)) {
      if (m.role === "user") {
        historico.push({ role: "user", content: (m.imagens && m.imagens.length)
          ? mensagemUsuarioComImagensIA(m.text, m.imagens) : (m.text || "") });
      } else if (m.role === "assistant") {
        historico.push({ role: "assistant", content: m.text || "" });
      }
    }
    const ferramentas = filtrarFerramentasAgente(agenteId, ferramentasIA().concat(Array.isArray(S.ia.mcpFerramentas) ? S.ia.mcpFerramentas : []));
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
        const mutante = FERRAMENTAS_MUTANTES.has(nome);
        if (mutante && !S.ia.simulando && cfg.previa !== false) {
          iniciarSimulacaoPreviaIA();
        }
        let resultado;
        try {
          resultado = String(nome).startsWith("mcp__")
            ? await executarFerramentaMcp(nome, args || {})
            : await iaExecutarFerramenta(nome, args || {});
        } catch (e) {
          resultado = respIA({ ok: false, erro: e.message || String(e) });
        }
        const registravel = mutante || FERRAMENTAS_SELECAO_IA.has(nome);
        let okResultado = true;
        try { const r = JSON.parse(String(resultado)); if (r && r.ok === false) okResultado = false; } catch (e) { /* */ }
        if (S.ia.simulando && registravel && S.ia.simulacao && Array.isArray(S.ia.simulacao.acoes)) {
          if (okResultado) S.ia.simulacao.acoes.push({ nome, args: args || {} });
        } else if (mutante && okResultado) {
          if (!Array.isArray(S.ia.ultimasAcoes)) S.ia.ultimasAcoes = [];
          S.ia.ultimasAcoes.push({ nome, args: args || {} });
        }
        msgIA("tool", "⚙ " + nome + ": " + String(resultado).slice(0, 1000));
        historico.push({ role: "tool", tool_call_id: tc.id || "", name: nome, content: String(resultado) });
      }
    }
    if (S.ia.simulando) {
      const sim = S.ia.simulacao || { acoes: [] };
      const acoes = (sim.acoes || []).slice();
      restaurarSimulacaoPreviaIA();
      S.ia.simulacao = null;
      if (acoes.length) {
        S.ia.planoPendente = { desc: descLote, acoes };
        mostrarPlanoIA(descLote, acoes);
        msgIA("tool", "Prévia (dry-run): " + acoes.length + " ação(ões) simuladas. Nenhuma alteração foi aplicada; aguardando sua aprovação.");
      } else {
        msgIA("tool", "Prévia (dry-run): nenhuma alteração efetiva foi simulada.");
      }
    }
    if (S.ia.loteAberto) {
      S.ia.loteAberto = false;
      const alterou = !!(ctx.finalizarLoteIA && ctx.finalizarLoteIA(descLote));
      if (alterou) {
        let auditoria = null;
        try { auditoria = ctx.auditarIA ? ctx.auditarIA() : null; } catch (e) { auditoria = null; }
        const antes = S.ia.auditoriaAntes;
        const errosAntes = new Set((antes && Array.isArray(antes.erros)) ? antes.erros : []);
        const errosNovos = (auditoria && Array.isArray(auditoria.erros) ? auditoria.erros : []).filter((e) => !errosAntes.has(e));
        if (auditoria && auditoria.ok === false && errosNovos.length) {
          const erros = errosNovos.slice(0, 5).join("; ") || "erro desconhecido";
          try { if (ctx.desfazer) ctx.desfazer(); } catch (e) { /* */ }
          msgIA("error", "Alterações revertidas pela auditoria pós-edição: " + erros);
          toast.error("Auditoria da IA", "As alterações foram revertidas: " + erros);
        } else {
          const avisos = auditoria && Array.isArray(auditoria.avisos) ? auditoria.avisos.length : 0;
          msgIA("tool", auditoria
            ? ("Auditoria pós-edição: OK" + (avisos ? ` (${avisos} aviso(s))` : ""))
            : "Auditoria pós-edição indisponível.");
          registrarCorrecaoAprovadaIA(descLote, S.ia.ultimasAcoes || []);
          mostrarRevisaoIA(descLote, auditoria);
        }
        S.ia.auditoriaAntes = null;
      }
    }
  } catch (e) {
    if (S.ia.simulando) {
      try { restaurarSimulacaoPreviaIA(); } catch (x) { /* */ }
      S.ia.simulacao = null;
    }
    if (S.ia.loteAberto) {
      S.ia.loteAberto = false;
      try { if (ctx.cancelarLoteIA) ctx.cancelarLoteIA(); } catch (x) { /* */ }
      msgIA("tool", "As alterações parciais desta resposta foram revertidas.");
    }
    msgIA("error", "Erro: " + (e.message || String(e)));
    toast.error("Assistente IA", e.message || String(e));
  } finally {
    if (S.ia.simulando) {
      try { restaurarSimulacaoPreviaIA(); } catch (x) { /* */ }
      S.ia.simulacao = null;
    }
    if (S.ia.loteAberto) {
      S.ia.loteAberto = false;
      try { if (ctx.cancelarLoteIA) ctx.cancelarLoteIA(); } catch (x) { /* */ }
    }
    S.ia.enviando = false;
    S.ia.auditoriaAntes = null;
    if ($("#epIaSend")) $("#epIaSend").disabled = false;
    renderChatIA();
  }
}

function iniciarIA() {
  S.ia.msgs = [{ role: "assistant", text: boasVindasIA() }];
  S.ia.ouvindo = false;
  S.ia.micRec = null;
  S.ia.micParar = null;
  S.ia.anexos = [];
  S.ia.simulando = false;
  S.ia.simulacao = null;
  S.ia.planoPendente = null;
  S.ia.mcpFerramentas = S.ia.mcpFerramentas || [];
  S.ia.mcpMapa = S.ia.mcpMapa || {};
  S.ia.mcpStatus = S.ia.mcpStatus || null;
  const pIni = provedorAtualIA(S.ia.cfg || {});
  if (!Array.isArray(S.ia.modelos) || S.ia.modelosProvider !== pIni) {
    S.ia.modelos = modelosFallback(pIni);
    S.ia.modelosProvider = pIni;
  }
  if (!S.ia.mcpDirty) S.ia.mcpDirty = true;
  const selAgente = $("#epIaAgente");
  if (selAgente) {
    selAgente.innerHTML = "";
    const autoOpt = document.createElement("option"); autoOpt.value = "auto"; autoOpt.textContent = "Automático (coordenação por assunto)";
    selAgente.appendChild(autoOpt);
    for (const ag of Object.values(AGENTES_IA)) {
      if (ag.id === "principal") continue;
      const opt = document.createElement("option"); opt.value = ag.id; opt.textContent = ag.nome;
      selAgente.appendChild(opt);
    }
  }
  S.ia.conhecimento = Array.isArray(S.ia.conhecimento) ? S.ia.conhecimento : [];
  preencherCamposConfigIA();
  renderChatIA();
  renderAnexosIA();
  renderStatusMcp();
  atualizarBotaoMic();
  // A URL do frontend usa porta efemera a cada abertura; por isso a config
  // da IA tambem vai para o armazenamento persistente do app (wsPut/wsGet).
  Promise.resolve(carregarConfigIADisco()).catch(() => {});
  Promise.resolve(carregarConhecimentoIA()).catch(() => {});
  $("#epIaSave")?.addEventListener("click", () => { void salvarConfigIA(); });
  const selPlaybook = $("#epIaPlaybook");
  if (selPlaybook) {
    selPlaybook.addEventListener("change", () => {
      const p = todosPlaybooksIA().find((x) => x.id === selPlaybook.value);
      if (!p) return;
      const ta = $("#epIaInput");
      if (ta) { ta.value = p.prompt; ta.focus(); ta.scrollTop = ta.scrollHeight; }
      selPlaybook.value = "";
    });
  }
  $("#epIaAgente")?.addEventListener("change", () => {
    S.ia.cfg.agente = ($("#epIaAgente") && $("#epIaAgente").value) || "auto";
  });
  $("#epIaPerfil")?.addEventListener("change", () => {
    carregarPerfilIA(($("#epIaPerfil") && $("#epIaPerfil").value) || "");
  });
  $("#epIaPerfilSalvar")?.addEventListener("click", () => { void salvarPerfilIA(); });
  $("#epIaPerfilExcluir")?.addEventListener("click", () => { void excluirPerfilIA(); });
  $("#epIaPlaybookSalvar")?.addEventListener("click", async () => {
    const nome = (($("#epIaPlaybookNome") && $("#epIaPlaybookNome").value) || "").trim();
    const prompt = (($("#epIaPlaybookPrompt") && $("#epIaPlaybookPrompt").value) || "").trim();
    if (!nome || !prompt) { toast.warning("Playbook", "Informe nome e prompt do playbook."); return; }
    const cfg = S.ia.cfg || (S.ia.cfg = {});
    cfg.playbooksCustom = Array.isArray(cfg.playbooksCustom) ? cfg.playbooksCustom.slice() : [];
    const id = "custom-" + nome.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30) + "-" + Date.now().toString(36).slice(-4);
    cfg.playbooksCustom.push({ id, nome, prompt });
    await salvarConfigIA(true);
    renderPlaybookOptionsIA();
    if ($("#epIaPlaybookNome")) $("#epIaPlaybookNome").value = "";
    if ($("#epIaPlaybookPrompt")) $("#epIaPlaybookPrompt").value = "";
    toast.success("Playbook salvo", `Playbook "${nome}" disponível na lista.`);
  });
  $("#epIaConhecimentoAdd")?.addEventListener("click", () => { $("#epIaConhecimentoFile")?.click(); });
  $("#epIaConhecimentoFile")?.addEventListener("change", async (ev) => {
    const inp = ev.target;
    const arquivos = Array.from(inp.files || []);
    inp.value = "";
    for (const f of arquivos) await adicionarConhecimentoArquivo(f);
  });
  $("#epIaMcpAtualizar")?.addEventListener("click", () => { atualizarMcpIA(); });
  $("#epIaSend")?.addEventListener("click", enviarIA);
  $("#epIaMic")?.addEventListener("click", alternarMicrofoneIA);
  $("#epIaProvider")?.addEventListener("change", aoTrocarProvedorIA);
  $("#epIaModel")?.addEventListener("change", () => {
    S.ia.cfg.model = ($("#epIaModel") && $("#epIaModel").value) || "";
    atualizarBadgeModeloIA();
  });
  $("#epIaModelCustom")?.addEventListener("input", () => {
    S.ia.cfg.model = ($("#epIaModelCustom") && $("#epIaModelCustom").value || "").trim();
    atualizarBadgeModeloIA();
  });
  $("#epIaModelosAtualizar")?.addEventListener("click", () => { coletarConfigIA(); void atualizarModelosIA(false); });
  $("#epIaTestar")?.addEventListener("click", async () => {
    coletarConfigIA();
    const ok = await atualizarModelosIA(false);
    if (ok) {
      const info = provedorInfo(provedorAtualIA(S.ia.cfg));
      toast.success("Conexão OK", `${info.nome}: chave aceita e modelos listados.`);
      statusConfigIA("Conexão OK — chave aceita.", "ok");
    }
  });
  $("#epIaSttMode")?.addEventListener("change", () => {
    const modo = $("#epIaSttMode") && $("#epIaSttMode").value === "whisper" ? "whisper" : "auto";
    S.ia.cfg.sttMode = modo;
    if ($("#epIaSttFields")) $("#epIaSttFields").style.display = modo === "whisper" ? "flex" : "none";
  });
  $("#epIaTela")?.addEventListener("click", () => { void capturarTelaParaIA(); });
  $("#epIaRevisarProjeto")?.addEventListener("click", revisarProjetoLocalIA);
  $("#epIaPlanoAplicar")?.addEventListener("click", () => { void aplicarPlanoIA(); });
  $("#epIaPlanoCancelar")?.addEventListener("click", cancelarPlanoIA);
  $("#epIaRevisaoDesfazer")?.addEventListener("click", () => {
    try {
      if (ctx.desfazer) ctx.desfazer();
      esconderRevisaoIA();
      toast.info("Revisão da IA", "Alteração da IA desfeita.");
    } catch (e) { toast.error("Revisão da IA", e.message || String(e)); }
  });
  $("#epIaRevisaoFechar")?.addEventListener("click", esconderRevisaoIA);
  $("#epIaAnexar")?.addEventListener("click", () => { $("#epIaAnexoFile")?.click(); });
  $("#epIaAnexoFile")?.addEventListener("change", async (ev) => {
    const inp = ev.target;
    const arquivos = Array.from(inp.files || []);
    inp.value = "";
    for (const f of arquivos) await adicionarImagemIA(f, f.name);
  });
  $("#epIaInput")?.addEventListener("paste", async (ev) => {
    const itens = Array.from((ev.clipboardData && ev.clipboardData.items) || []);
    const imagens = itens.filter((it) => it && it.kind === "file" && /^image\//.test(it.type || ""));
    if (!imagens.length) return;
    ev.preventDefault();
    for (const it of imagens) {
      const f = it.getAsFile();
      if (f) await adicionarImagemIA(f, f.name || "imagem-colada.png");
    }
  });
  $("#epIaInput")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); enviarIA(); }
  });
  $("#epIaLimpar")?.addEventListener("click", () => {
    S.ia.msgs = [];
    S.ia.anexos = [];
    renderAnexosIA();
    esconderRevisaoIA();
    msgIA("assistant", boasVindasIA());
  });
}

return { iniciarIA, renderChatIA, enviarIA, executarFerramenta: iaExecutarFerramenta };
}
