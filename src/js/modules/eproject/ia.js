/* Assistente de IA (OpenCode) do Pre-processador eProject. */

import { $ } from "../../core/dom.js";
import { S } from "./estado.js";
import { toast } from "../../ui/toast.js";
import { descricaoFinal } from "./catalogo.js";
import { revalidarEstruturas, resumo } from "./analise.js";

export function criarIA(ctx) {
/* ---------------------------------------------------------------- IA ------ */
const PROMPT_IA = "Você é o assistente do Pré-processador eProject do NeoGrid (eProject -> CadSuite). " +
  "Responda em português do Brasil, curto e prático. Use as ferramentas para analisar o projeto, listar postes/cabos/pendências, " +
  "editar cabos e postes, aplicar estruturas sugeridas pela angulação, exportar DXF/JSON. " +
  "Regra do projeto: condutor sem equivalência exata no catálogo mantém a anotação original do eProject; não invente aproximações. " +
  "Depois de executar uma ação, diga em uma frase o que foi feito.";

function ferramentasIA() {
  const fn = (name, description, props = {}, required = []) => ({
    type: "function",
    function: { name, description, parameters: { type: "object", properties: props, required } },
  });
  return [
    fn("analisar_projeto", "Lê e pré-processa o DXF/XLSX já abertos na tela do Pré-processador."),
    fn("resumo_projeto", "Resumo do projeto analisado (postes, trechos, problemas)."),
    fn("listar_pendencias", "Lista problemas/pendências, opcionalmente por severidade.",
      { severidade: { type: "string", enum: ["erro", "aviso", "info"] }, limite: { type: "integer" } }),
    fn("listar_postes", "Lista postes com operação, tipo, código, estruturas, sugestão e ângulo.",
      { limite: { type: "integer" } }),
    fn("listar_cabos", "Lista trechos com rede, operação, condutor, descrição, metragem e mapeamento.",
      { rede: { type: "string", enum: ["MT", "BT"] }, pendentes: { type: "boolean" }, limite: { type: "integer" } }),
    fn("atualizar_cabo", "Altera um cabo pelo id (ex.: 'MT:P2-P1'). Campos opcionais: descricao, operacao, condutor, fases, descricao_remover, metragem.",
      { id: { type: "string" }, descricao: { type: "string" }, operacao: { type: "string", enum: ["Instalando", "Removendo", "Existente", "Substituindo"] }, condutor: { type: "string" }, fases: { type: "string" }, descricao_remover: { type: "string" }, metragem: { type: "integer" } }, ["id"]),
    fn("atualizar_poste", "Altera um poste pelo id (ex.: 'P12'). Campos opcionais: operacao, tipo, altura, esforco, rotacao (graus), estruturas_manter, estruturas_instalar, estruturas_remover.",
      { id: { type: "string" }, operacao: { type: "string", enum: ["Instalar", "Manter", "Remover", "Substituir"] }, tipo: { type: "string", enum: ["DT", "Circular", "Fibra"] }, altura: { type: "integer" }, esforco: { type: "string" }, rotacao: { type: "number" }, estruturas_manter: { type: "array", items: { type: "string" } }, estruturas_instalar: { type: "array", items: { type: "string" } }, estruturas_remover: { type: "array", items: { type: "string" } } }, ["id"]),
    fn("aplicar_estruturas_sugeridas", "Aplica a estrutura sugerida pela angulação em todos os postes que tiverem sugestão."),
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
    el.textContent = "IA pensando…";
    box.appendChild(el);
  }
  box.scrollTop = box.scrollHeight;
}
function boasVindasIA() {
  return "Olá! Posso analisar o DXF/XLSX do eProject, listar pendências e cabos, alterar descrições/estruturas, aplicar sugestões por angulação, gerar o DXF final e salvar JSON.\n\nExemplos: \"Liste as pendências\", \"Liste os cabos sem equivalência\", \"Mude a descrição do cabo MT:P2-P1 para 3xS1/0-13,8kV\", \"Aplique as estruturas sugeridas\".";
}

function salvarConfigIA() {
  S.ia.cfg.apiKey = ($("#epIaKey").value || "").trim();
  S.ia.cfg.model = ($("#epIaModel").value || "deepseek-v4.1-flash").trim();
  S.ia.cfg.baseUrl = ($("#epIaBase").value || "https://opencode.ai/inference/openai/v1").trim();
  try { localStorage.setItem(LS.ia, JSON.stringify(S.ia.cfg)); } catch (e) { /* */ }
  $("#epIaModelBadge").textContent = S.ia.cfg.model ? "· " + S.ia.cfg.model : "";
  toast.success("Configuração da IA salva");
}

async function chamarIA(mensagens, ferramentas) {
  const corpo = JSON.stringify({
    model: S.ia.cfg.model, messages: mensagens, temperature: 0.1,
    tools: ferramentas, tool_choice: "auto",
  });
  const url = S.ia.cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions";
  let texto;
  if (window.desktop?.eprojectHttpPost) {
    const r = await window.desktop.eprojectHttpPost(url, {
      "Content-Type": "application/json; charset=utf-8",
      Accept: "application/json",
      Authorization: "Bearer " + S.ia.cfg.apiKey,
    }, corpo, 120000);
    if (!r || !r.ok) throw new Error((r && (r.error || (r.status && r.status >= 400 ? `HTTP ${r.status}: ${String(r.text || "").slice(0, 300)}` : ""))) || "falha na API");
    texto = r.text;
  } else {
    const r = await fetch(url, { method: "POST", headers: {
      "Content-Type": "application/json", Accept: "application/json",
      Authorization: "Bearer " + S.ia.cfg.apiKey,
    }, body: corpo });
    texto = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${texto.slice(0, 300)}`);
  }
  let json;
  try { json = JSON.parse(texto); } catch (e) { throw new Error("Resposta inválida da API: " + String(texto).slice(0, 300)); }
  if (json.error) throw new Error(json.error.message || String(json.error));
  const escolha = (json.choices || [])[0];
  if (!escolha) throw new Error("A API não retornou escolhas.");
  return escolha.message || {};
}

function respIA(dados) { return JSON.stringify(dados); }

function iaExecutarFerramenta(nome, args) {
  if (nome === "analisar_projeto") {
    if (!S.dxf && !S.xlsx) return respIA({ ok: false, erro: "Nenhum arquivo aberto." });
    return ctx.analisarProjeto().then(() => respIA({
      ok: true, resumo: resumo(S.projeto), texto: JSON.stringify(resumo(S.projeto)),
    }));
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
    const limite = Number(args.limite) || 80;
    return respIA({ ok: true, total: proj.postes.length, itens: proj.postes.slice(0, limite).map((p) => ({
      id: p.id, operacao: p.operacao, tipo: p.tipo, altura: p.altura, esforco: p.esforcoTxt,
      codigo: p.codigoDescricao, estruturas: p.resumoEstruturas(), sugerida: p.estruturaSugerida,
      rotacao: p.rotacao, anguloExterno: p.anguloExterno, situacao: p.situacaoEstrutura,
      localizadoDxf: p.encontradoNoDxf,
    })) });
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
    if (args.operacao && ["Instalando", "Removendo", "Existente", "Substituindo"].includes(args.operacao)) t.operacao = args.operacao;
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
    ctx.renderTudo(); ctx.draw();
    return respIA({ ok: true, cabo: { id: t.id, rede: t.rede, operacao: t.operacao, condutor: t.condutor, descricao: t.descricao, metragem: t.metragem, mapeamento: t.mapeamento } });
  }
  if (nome === "atualizar_poste") {
    const pid = String(args.id || "").trim().toUpperCase();
    const p = proj.poste(parseInt(pid.replace(/^P/, ""), 10));
    if (!p) return respIA({ ok: false, erro: "Poste não encontrado: " + args.id });
    if (["Instalar", "Manter", "Remover", "Substituir"].includes(args.operacao)) p.operacao = args.operacao;
    if (["DT", "Circular", "Fibra"].includes(args.tipo)) p.tipo = args.tipo;
    if (args.altura) { const a = Number(args.altura); if (a > 0) p.altura = a; }
    if (args.esforco !== undefined && args.esforco !== null) p.esforco = String(args.esforco).trim() || p.esforco;
    if (args.rotacao !== undefined && args.rotacao !== null) {
      const r = Number(args.rotacao);
      if (Number.isFinite(r)) p.rotacao = ((r % 360) + 360) % 360;
    }
    for (const [k, campo] of [["estruturas_manter", "estruturasManter"], ["estruturas_instalar", "estruturasInstalar"], ["estruturas_remover", "estruturasRemover"], ["estruturas_realoca", "estruturasRealoca"], ["estruturas_realocar_remover", "estruturasRealocarRemover"]]) {
      if (Array.isArray(args[k])) {
        p[campo] = args[k].map((x) => String(x).trim()).filter(Boolean);
        if (campo === "estruturasRealoca") p.realocar = p.estruturasRealoca.length > 0;
        if (campo === "estruturasRealocarRemover") p.realocarRemover = p.estruturasRealocarRemover.length > 0;
      }
    }
    p.semDados = false;
    p.anotacaoOriginal = false;
    revalidarEstruturas(proj);
    ctx.renderTudo(); ctx.draw();
    return respIA({ ok: true, poste: { id: p.id, operacao: p.operacao, tipo: p.tipo, altura: p.altura, esforco: p.esforcoTxt, codigo: p.codigoDescricao, rotacao: p.rotacao, estruturas: p.resumoEstruturas(), sugerida: p.estruturaSugerida } });
  }
  if (nome === "aplicar_estruturas_sugeridas") {
    const alvos = proj.postes.filter((p) => p.estruturaSugerida);
    for (const p of alvos) {
      const sug = p.estruturaSugerida;
      p.estruturasManter = []; p.estruturasInstalar = []; p.estruturasRemover = [];
      p.anotacaoOriginal = false;
      if (p.operacao === "Instalar" || p.operacao === "Substituir") p.estruturasInstalar = [sug];
      else if (p.operacao === "Manter") p.estruturasManter = [sug];
      else p.estruturasRemover = [sug];
    }
    revalidarEstruturas(proj);
    ctx.renderTudo(); ctx.draw();
    return respIA({ ok: true, aplicados: alvos.length });
  }
  if (nome === "exportar_dxf") {
    const alvo = args.caminho ? String(args.caminho).trim()
      : ((S.dxf && S.dxf.path) ? ctx.nomeBaseSaida() + "_PRONTO.dxf" : null);
    return ctx.exportarDxf(alvo).then((r) => respIA(r));
  }
  if (nome === "salvar_json") {
    const alvo = args.caminho ? String(args.caminho).trim()
      : ((S.dxf && S.dxf.path) ? ctx.nomeBaseSaida() + "_normalizado.json" : null);
    return ctx.salvarJson(alvo).then((r) => respIA(r));
  }
  return respIA({ ok: false, erro: "Ferramenta desconhecida: " + nome });
}

async function enviarIA() {
  const ta = $("#epIaInput");
  const texto = (ta.value || "").trim();
  if (!texto || S.ia.enviando) return;
  if (!S.ia.cfg.apiKey) {
    $("#epIaConfig").open = true;
    toast.warning("Assistente IA", "Informe a API key do OpenCode em Configurar OpenCode.");
    return;
  }
  ta.value = "";
  msgIA("user", texto);
  S.ia.enviando = true;
  if ($("#epIaSend")) $("#epIaSend").disabled = true;
  renderChatIA();
  try {
    const historico = [{ role: "system", content: PROMPT_IA }];
    // mantém as últimas mensagens relevantes (sem tool call antigo)
    for (const m of S.ia.msgs.slice(-20)) {
      if (m.role === "user" || m.role === "assistant") historico.push({ role: m.role, content: m.text });
    }
    const ferramentas = ferramentasIA();
    for (let passo = 0; passo < 10; passo++) {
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
        try { resultado = await Promise.resolve(iaExecutarFerramenta(nome, args || {})); }
        catch (e) { resultado = respIA({ ok: false, erro: e.message || String(e) }); }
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
  renderChatIA();
  $("#epIaSave")?.addEventListener("click", salvarConfigIA);
  $("#epIaSend")?.addEventListener("click", enviarIA);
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
