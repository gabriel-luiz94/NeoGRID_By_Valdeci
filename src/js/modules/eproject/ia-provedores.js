/* Provedores, adaptadores e capacidades dos modelos de IA.
   Mantido sem DOM para permitir testes unitarios e reutilizacao pela UI. */

export const PROVEDORES_IA = {
  opencode: {
    id: "opencode", nome: "OpenCode Go", tipo: "openai",
    baseUrl: "https://opencode.ai/inference/openai/v1",
    modelos: [{ id: "deepseek-v4.1-flash", multimodal: false }],
    dica: "Use a chave do OpenCode Go. A URL e preenchida automaticamente.",
  },
  anthropic: {
    id: "anthropic", nome: "Claude (Anthropic)", tipo: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    modelos: [
      { id: "claude-sonnet-4-5", multimodal: true },
      { id: "claude-haiku-4-5", multimodal: true },
      { id: "claude-opus-4-1", multimodal: true },
      { id: "claude-sonnet-4-0", multimodal: true },
    ],
    dica: "Use uma chave da API Anthropic (console.anthropic.com).",
  },
  openai: {
    id: "openai", nome: "ChatGPT (OpenAI)", tipo: "openai",
    baseUrl: "https://api.openai.com/v1",
    modelos: [
      { id: "gpt-4.1", multimodal: true },
      { id: "gpt-4.1-mini", multimodal: true },
      { id: "gpt-4o", multimodal: true },
      { id: "gpt-4o-mini", multimodal: true },
      { id: "o4-mini", multimodal: true },
    ],
    dica: "Use uma chave da API OpenAI (platform.openai.com).",
  },
  custom: {
    id: "custom", nome: "Personalizado (OpenAI-compativel)", tipo: "openai",
    baseUrl: "",
    modelos: [],
    dica: "Informe a URL base e o modelo do seu servidor compativel com OpenAI.",
  },
};

export function provedorInfo(provider) {
  return PROVEDORES_IA[String(provider || "").trim().toLowerCase()] || PROVEDORES_IA.opencode;
}

export function normalizarBaseUrl(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

export function urlChatProvedor(provider, baseUrl) {
  const info = provedorInfo(provider);
  const base = normalizarBaseUrl(baseUrl || info.baseUrl);
  if (!base) return "";
  return base + (info.tipo === "anthropic" ? "/messages" : "/chat/completions");
}

export function urlModelosProvedor(provider, baseUrl) {
  const info = provedorInfo(provider);
  const base = normalizarBaseUrl(baseUrl || info.baseUrl);
  return base ? base + "/models" : "";
}

export function cabecalhosProvedorIA(provider, baseUrl, apiKey, sessionId) {
  const info = provedorInfo(provider);
  const chave = String(apiKey || "").trim();
  if (info.tipo === "anthropic") {
    return {
      "Content-Type": "application/json; charset=utf-8",
      "Accept": "application/json",
      "x-api-key": chave,
      "anthropic-version": "2023-06-01",
    };
  }
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Accept": "application/json",
    "Authorization": "Bearer " + chave,
  };
  try {
    const host = new URL(String(baseUrl || info.baseUrl || "")).hostname.toLowerCase();
    if (host === "opencode.ai" || host.endsWith(".opencode.ai")) {
      headers["x-opencode-session"] = String(sessionId || "neogrid-session");
    }
  } catch (e) { /* URL invalida: sem cabecalho extra */ }
  return headers;
}

/* Retorna true/false quando o modelo e reconhecidamente multimodal ou so texto;
   null quando nao ha informacao suficiente (a UI permite tentar com aviso). */
export function modeloSuportaImagem(id) {
  const s = String(id || "").toLowerCase();
  if (!s) return false;
  if (/(embedding|embed|whisper|transcribe|tts|dall-e|moderation|audio|realtime|rerank|davinci|babbage)/.test(s)) return false;
  if (/claude/.test(s)) return true;
  if (/(gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|o3\b|o4\b|gemini|vision|llava|pixtral|qwen.*vl|internvl|minicpm.*v|glm.*v)/.test(s)) return true;
  if (/(deepseek|text-|coder|math|embed)/.test(s)) return false;
  return null;
}

export function modelosFallback(provider) {
  const info = provedorInfo(provider);
  return (info.modelos || []).map((m) => ({
    id: m.id,
    multimodal: m.multimodal != null ? m.multimodal : modeloSuportaImagem(m.id),
  }));
}

export function parsearListaModelos(provider, json) {
  const arr = Array.isArray(json) ? json
    : (json && Array.isArray(json.data) ? json.data : (json && Array.isArray(json.models) ? json.models : []));
  const vistos = new Set();
  const out = [];
  for (const it of arr) {
    const id = String(typeof it === "string" ? it : (it && (it.id || it.name || it.model)) || "").trim();
    if (!id || vistos.has(id)) continue;
    if (/(embedding|embed|whisper|tts|dall-e|moderation|audio|realtime|transcribe|-image)/i.test(id)) continue;
    vistos.add(id);
    out.push({ id, multimodal: modeloSuportaImagem(id) });
  }
  out.sort((a, b) => a.id.localeCompare(b.id));
  return out.slice(0, 120);
}

function converterConteudoOpenAI(content) {
  if (!Array.isArray(content)) return String(content == null ? "" : content);
  return content.map((p) => {
    if (!p) return null;
    if (p.type === "text") return { type: "text", text: String(p.text == null ? "" : p.text) };
    if (p.type === "image") {
      const mime = p.mime || p.mimeType || "image/png";
      return { type: "image_url", image_url: { url: `data:${mime};base64,${p.data || ""}` } };
    }
    if (p.type === "image_url") return p;
    return null;
  }).filter(Boolean);
}

export function mensagensOpenAI(mensagens) {
  return (mensagens || []).map((m) => {
    const out = { role: m.role };
    if (m.role === "tool") {
      out.tool_call_id = m.tool_call_id || "";
      if (m.name) out.name = m.name;
      out.content = String(m.content == null ? "" : m.content);
      return out;
    }
    if (m.role === "assistant") {
      out.content = typeof m.content === "string" ? m.content : converterConteudoOpenAI(m.content);
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) out.tool_calls = m.tool_calls;
      return out;
    }
    out.content = converterConteudoOpenAI(m.content);
    return out;
  });
}

function blocosAnthropic(content) {
  if (Array.isArray(content)) {
    const blocos = [];
    for (const p of content) {
      if (!p) continue;
      if (p.type === "text") blocos.push({ type: "text", text: String(p.text == null ? "" : p.text) });
      else if (p.type === "image") {
        blocos.push({
          type: "image",
          source: { type: "base64", media_type: p.mime || p.mimeType || "image/png", data: p.data || "" },
        });
      } else if (p.type === "tool_result") blocos.push(p);
    }
    return blocos;
  }
  return [{ type: "text", text: String(content == null ? "" : content) }];
}

function empurrarMensagemAnthropic(lista, role, content) {
  const blocos = Array.isArray(content) ? content : [{ type: "text", text: String(content == null ? "" : content) }];
  const ultima = lista[lista.length - 1];
  if (ultima && ultima.role === role && Array.isArray(ultima.content) && Array.isArray(blocos)) {
    ultima.content = ultima.content.concat(blocos);
    return;
  }
  let final = blocos;
  if (blocos.length === 1 && blocos[0].type === "text") final = blocos[0].text;
  else if (blocos.length === 1 && blocos[0].type === "tool_result") final = blocos;
  lista.push({ role, content: final });
}

export function mensagensAnthropic(mensagens) {
  const sistemas = [];
  const saida = [];
  for (const m of mensagens || []) {
    if (!m) continue;
    if (m.role === "system") {
      const txt = String(m.content == null ? "" : m.content).trim();
      if (txt) sistemas.push(txt);
      continue;
    }
    if (m.role === "tool") {
      empurrarMensagemAnthropic(saida, "user", [{
        type: "tool_result",
        tool_use_id: m.tool_call_id || "",
        content: String(m.content == null ? "" : m.content),
      }]);
      continue;
    }
    if (m.role === "assistant") {
      const blocos = [];
      const txt = typeof m.content === "string" ? m.content : "";
      if (txt) blocos.push({ type: "text", text: txt });
      for (const tc of (Array.isArray(m.tool_calls) ? m.tool_calls : [])) {
        const fn = tc.function || {};
        let input = {};
        try {
          const p = JSON.parse(fn.arguments || "{}");
          if (p && typeof p === "object" && !Array.isArray(p)) input = p;
          else input = { valor: p };
        } catch (e) { input = { argumentos: String(fn.arguments || "") }; }
        blocos.push({ type: "tool_use", id: tc.id || ("toolu_" + Math.random().toString(36).slice(2, 12)), name: fn.name || "", input });
      }
      empurrarMensagemAnthropic(saida, "assistant", blocos.length ? blocos : "");
      continue;
    }
    empurrarMensagemAnthropic(saida, "user", blocosAnthropic(m.content));
  }
  return { system: sistemas.join("\n\n"), messages: saida };
}

export function ferramentasAnthropic(ferramentas) {
  return (Array.isArray(ferramentas) ? ferramentas : []).filter((t) => t && t.function).map((t) => ({
    name: t.function.name,
    description: t.function.description || "",
    input_schema: t.function.parameters || { type: "object", properties: {} },
  }));
}

export function montarCorpoChatIA(provider, cfg, mensagens, ferramentas) {
  const info = provedorInfo(provider);
  const tools = Array.isArray(ferramentas) ? ferramentas : [];
  if (info.tipo === "anthropic") {
    const conv = mensagensAnthropic(mensagens);
    const corpo = {
      model: String((cfg && cfg.model) || ""),
      max_tokens: Number(cfg && cfg.maxTokens) > 0 ? Number(cfg.maxTokens) : 4096,
      messages: conv.messages,
    };
    if (conv.system) corpo.system = conv.system;
    if (tools.length) corpo.tools = ferramentasAnthropic(tools);
    return corpo;
  }
  const corpo = {
    model: String((cfg && cfg.model) || ""),
    messages: mensagensOpenAI(mensagens),
  };
  if (tools.length) {
    corpo.tools = tools;
    corpo.tool_choice = "auto";
  }
  return corpo;
}

export function interpretarRespostaChatIA(provider, json) {
  const info = provedorInfo(provider);
  if (!json || typeof json !== "object") throw new Error("Resposta invalida da API.");
  if (json.error) throw new Error(typeof json.error === "string" ? json.error : (json.error.message || JSON.stringify(json.error)));
  if (info.tipo === "anthropic") {
    const blocos = Array.isArray(json.content) ? json.content : [];
    let texto = "";
    const toolCalls = [];
    for (const b of blocos) {
      if (!b) continue;
      if (b.type === "text") texto += (texto ? "\n" : "") + String(b.text || "");
      else if (b.type === "tool_use") {
        toolCalls.push({
          id: b.id || ("toolu_" + Math.random().toString(36).slice(2, 12)),
          type: "function",
          function: { name: b.name || "", arguments: JSON.stringify(b.input || {}) },
        });
      }
    }
    const out = { role: "assistant", content: texto };
    if (toolCalls.length) out.tool_calls = toolCalls;
    return out;
  }
  const escolha = (Array.isArray(json.choices) ? json.choices : [])[0];
  if (!escolha) throw new Error("A API nao retornou escolhas.");
  const msg = escolha.message || {};
  let conteudo = msg.content;
  if (Array.isArray(conteudo)) conteudo = conteudo.map((x) => (x && (x.text || x.content)) || "").join("\n");
  const out = { role: "assistant", content: conteudo == null ? "" : String(conteudo) };
  if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) out.tool_calls = msg.tool_calls;
  return out;
}

export function resumirErroHttpIA(status, text) {
  let msg = "";
  try {
    const j = JSON.parse(String(text || ""));
    msg = (j && j.error && (j.error.message || j.error.type)) || (j && (j.message || j.detail)) || "";
  } catch (e) { /* texto puro */ }
  if (!msg) msg = String(text || "").replace(/\s+/g, " ").trim().slice(0, 280);
  if (status === 401 || status === 403) return `Chave invalida ou sem permissao (HTTP ${status}). ${msg}`.trim();
  if (status === 404) return `Modelo/endpoint nao encontrado (HTTP 404). ${msg}`.trim();
  if (status === 429) return `Limite de uso/cota atingido (HTTP 429). ${msg}`.trim();
  return `HTTP ${status}: ${msg || "falha na API"}`;
}
