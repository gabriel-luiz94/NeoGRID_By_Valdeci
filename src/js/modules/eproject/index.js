/* Modulo Pre-processador eProject -> CadSuite (NeoGrid).
   Nova entrada da sidebar: importa DXF+XLSX do eProject, resolve blocos,
   cabos e estruturas, visualiza no canvas (com mapa e blocos CAD reais),
   permite editar e exporta o DXF final pronto para o CAD. */

import { $, $$ } from "../../core/dom.js";
import { bus } from "../../core/bus.js";
import { toast } from "../../ui/toast.js";
import { lerDxf, escreverDxf, corAciAdaptativa } from "./dxf.js";
import { lerXlsx } from "./xlsx.js";
import { analisar, revalidarEstruturas, resumo, projetoParaJson } from "./analise.js";
import { desenharMapa, CacheTiles } from "./mapa.js";
import {
  S, LS, escapeHtml, baseName, mostrarLoading, ocultarLoading, b64ParaBuffer,
  acharPoste, acharTrecho, carregarPreferencias, salvarOpcoes, sincronizarPreferenciasUI,
} from "./estado.js";
import { criarModais } from "./modais.js";
import { criarIA } from "./ia.js";
import { carregarBaseFundo } from "./base.js";
import { linhasAnotacaoPoste, anotacaoPoste, ANOT, bboxAnotacao, anotacaoCabo, contextoAnotacoesCabos, ANOT_CABO } from "./anotacao.js";
import { extrairArruamento } from "./arruamento.js";
import { carregarAtalhos, acaoDoEvento, ACOES_ATALHO } from "./atalhos.js";
import { iniciarCommandLine } from "./cmdline.js";
import * as editor from "./editor.js";

let modaisApi = null;
let iaApi = null;
let cmdlineApi = null;

/* Contexto passado ao editor.js para atualizar a UI depois de cada operacao. */
const editorCtx = {
  after: () => afterEditor(),
  toast: (titulo, msg) => toast.info(titulo, msg),
};
function afterEditor() {
  if (!S.projeto) return;
  const ed = S.editor;
  const validos = new Set();
  for (const k of ed.selecionados) {
    if (k.startsWith("poste:")) { if (acharPoste(Number(k.slice(6)))) validos.add(k); }
    else if (k.startsWith("trecho:")) { if (acharTrecho(Number(k.slice(7)))) validos.add(k); }
  }
  ed.selecionados = validos;
  if (ed.dxfSel && !((S.projeto.desenho || [])[ed.dxfSel.entIdx])) ed.dxfSel = null;
  if (S.selecionado) {
    if (S.selecionado.tipo === "poste" && !acharPoste(S.selecionado.numero)) S.selecionado = null;
    else if (S.selecionado.tipo === "trecho" && !acharTrecho(S.selecionado.idx)) S.selecionado = null;
  }
  if (ed.selecionados.size) {
    const k = Array.from(ed.selecionados)[ed.selecionados.size - 1];
    if (!S.selecionado) {
      if (k.startsWith("poste:")) S.selecionado = { tipo: "poste", numero: Number(k.slice(6)) };
      else S.selecionado = { tipo: "trecho", idx: Number(k.slice(7)) };
    }
  } else S.selecionado = null;
  atualizarSelecaoListas();
  renderTudo();
  atualizarToolbarEditor();
  draw();
}
function chaveItem(item) {
  return item.tipo === "poste" ? editor.chavePoste(item.numero) : editor.chaveTrecho(item.idx);
}
function estaSelecionadoPoste(numero) { return S.editor.selecionados.has(editor.chavePoste(numero)); }
function estaSelecionadoTrecho(idx) { return S.editor.selecionados.has(editor.chaveTrecho(idx)); }
function itensSelecionados() {
  const out = [];
  for (const k of S.editor.selecionados) {
    if (k.startsWith("poste:")) {
      const n = Number(k.slice(6));
      if (acharPoste(n)) out.push({ tipo: "poste", numero: n });
    } else if (k.startsWith("trecho:")) {
      const idx = Number(k.slice(7));
      if (acharTrecho(idx)) out.push({ tipo: "trecho", idx });
    }
  }
  return out;
}
function definirSelecao(itens, primario) {
  S.editor.textoSelecionado = null;
  S.editor.dxfSel = null;
  const uniq = new Map();
  for (const it of itens || []) if (it) uniq.set(chaveItem(it), it);
  S.editor.selecionados = new Set(uniq.keys());
  S.selecionado = primario || (uniq.size ? Array.from(uniq.values())[uniq.size - 1] : null);
  atualizarSelecaoListas();
  renderSelectionBar();
  atualizarToolbarEditor();
  draw();
}
function atualizarToolbarEditor() {
  const ed = S.editor;
  $$("#epEditBar [data-ep-tool]").forEach((b) => b.classList.toggle("active", b.dataset.epTool === ed.ferramenta));
  $("#epTglSnap")?.classList.toggle("active", !!ed.snapOn);
  $("#epTglGrade")?.classList.toggle("active", !!ed.gridOn);
  $("#epTglOrto")?.classList.toggle("active", !!ed.orto);
  const bu = $("#epBtnUndo"); if (bu) bu.disabled = ed.histIdx <= 0;
  const br = $("#epBtnRedo"); if (br) br.disabled = ed.histIdx >= ed.historico.length - 1;
  const ec = $("#epEditCount"); if (ec) ec.textContent = String(ed.alteracoes.length);
  const bc = $("#epBtnAlteracoes"); if (bc) bc.title = `Relatório de alterações (${ed.alteracoes.length})`;
  const bp = $("#epBtnPonte"); if (bp) bp.classList.toggle("active", !!ed.ponte.ativo);
  const pg = $("#epBtnPonte");
  if (pg) pg.title = ed.ponte.ativo ? `Ponte ativa: ${ed.ponte.caminho}` : "Ponte nanoCAD (monitorar DXF salvo)";
}

const FONT_UI = '"Inter Variable", "Inter", "Segoe UI", system-ui, sans-serif';
/* ---------------------------------------------------------- arquivos ------ */
async function abrirArquivo(tipo) {
  const ehFundo = tipo === "fundo";
  const ehDxf = tipo === "dxf" || ehFundo;
  try {
    let nome = "", caminho = "", buffer = null;
    if (window.desktop?.eprojectOpenFile) {
      const r = await window.desktop.eprojectOpenFile(ehFundo ? "dxf" : tipo);
      if (!r || r.canceled) return;
      if (r.error) throw new Error(r.error);
      nome = r.name || baseName(r.path || "");
      caminho = r.path || "";
      buffer = b64ParaBuffer(r.base64 || "");
    } else {
      // fallback (modo web/dev sem Tauri)
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = ehDxf ? ".dxf,.dwg" : ".xlsx";
      inp.style.display = "none";
      document.body.appendChild(inp);
      const escolhido = await new Promise((resolve) => {
        inp.onchange = () => resolve(inp.files && inp.files[0]);
        inp.click();
      });
      inp.remove();
      if (!escolhido) return;
      nome = escolhido.name;
      buffer = await escolhido.arrayBuffer();
    }
    if (ehFundo) {
      const texto = new TextDecoder("utf-8").decode(buffer);
      const res = lerDxf(texto, { toleranciaPoste: S.opcoes.toleranciaPoste });
      S.editor.desenhoExtra.push({ nome, caminho, desenho: res.desenho || [] });
      toast.success("Fundo DXF importado", `${nome} · ${(res.desenho || []).length} entidade(s)`);
      draw();
      return;
    }
    if (ehDxf && /\.dwg$/i.test(nome)) {
      if (!window.desktop?.eprojectConvertDwg) {
        throw new Error("Importar DWG requer o app desktop com ODA File Converter (ou dwg2dxf) instalado, ou salve como DXF no nanoCAD.");
      }
      mostrarLoading("Convertendo DWG para DXF…");
      const conv = await window.desktop.eprojectConvertDwg(caminho || nome);
      if (!conv || !conv.ok) throw new Error((conv && conv.error) || "Falha ao converter DWG.");
      buffer = b64ParaBuffer(conv.base64);
      nome = conv.name || nome.replace(/\.dwg$/i, ".dxf");
      toast.info("DWG convertido", nome + " · via " + baseName(conv.conversor || "conversor"));
    }
    if (ehDxf) {
      const texto = new TextDecoder("utf-8").decode(buffer);
      S.dxf = { name: nome, path: caminho, text: texto };
      S.xlsRes = S.xlsRes;
      toast.success("DXF carregado", nome);
    } else {
      mostrarLoading("Lendo XLSX…");
      const res = await lerXlsx(buffer);
      S.xlsx = { name: nome, path: caminho, buffer };
      S.xlsRes = res;
      toast.success("XLSX carregado", `${nome} · ${res.abas.length} abas`);
    }
    atualizarArquivosUI();
  } catch (e) {
    toast.error("Falha ao abrir arquivo", e.message || String(e));
  } finally {
    ocultarLoading();
  }
}

function atualizarArquivosUI() {
  const pd = $("#epPathDxf"), px = $("#epPathXlsx");
  if (pd) {
    pd.textContent = S.dxf ? S.dxf.name : "Nenhum DXF";
    pd.title = S.dxf ? (S.dxf.path || S.dxf.name) : "";
    pd.classList.toggle("ok", !!S.dxf);
  }
  if (px) {
    px.textContent = S.xlsx ? S.xlsx.name : "Nenhum XLSX";
    px.title = S.xlsx ? (S.xlsx.path || S.xlsx.name) : "";
    px.classList.toggle("ok", !!S.xlsx);
  }
}

/* ------------------------------------------------------------ analise ----- */
async function analisarProjeto() {
  if (!S.dxf && !S.xlsx) {
    toast.warning("Arquivos", "Escolha o DXF e/ou o XLSX do eProject.");
    return;
  }
  salvarOpcoes();
  mostrarLoading("Pré-processando o projeto…");
  try {
    await new Promise((r) => setTimeout(r, 20));
    const dxfRes = S.dxf ? lerDxf(S.dxf.text, { toleranciaPoste: S.opcoes.toleranciaPoste }) : null;
    if (dxfRes) dxfRes.caminho = S.dxf.path || S.dxf.name;
    if (S.xlsx && !S.xlsRes) S.xlsRes = await lerXlsx(S.xlsx.buffer);
    const xlsRes = S.xlsRes ? { ...S.xlsRes, caminho: (S.xlsx && (S.xlsx.path || S.xlsx.name)) || "" } : null;
    S.projeto = analisar({ dxf: dxfRes, xlsx: xlsRes, opcoes: S.opcoes });
    S._projToken = (S._projToken || 0) + 1;
    S._bgKey = null;
    editor.resetarEditor();
    S.selecionado = null;
    S.view.fitted = false;
    S.hover = null;
    S.selecaoCabos = new Set();
    S.filtroCaboTexto = "";
    S.base = null;
    S.baseRevisao = null;
    if ($("#epBuscaCabos")) $("#epBuscaCabos").value = "";
    fitView();
    renderTudo();
    atualizarToolbarEditor();
    if (S.mapa.baseOn) {
      try { await carregarBaseFundo(true); } catch (e) { S.mapa.baseOn = false; if ($("#epBaseOn")) $("#epBaseOn").checked = false; toast.warning("Base de fundo", e.message || String(e)); }
    }
    draw();
    const r = resumo(S.projeto);
    toast.success("Pré-processamento concluído",
      `${r.postes} postes · ${r.trechos} trechos (${r.trechosMt} MT, ${r.trechosBt} BT) · ${r.convertidos} convertidos · ${r.originais} anotação original · ${r.erros} erro(s)`);
  } catch (e) {
    console.error(e);
    toast.error("Falha ao analisar", e.message || String(e));
  } finally {
    ocultarLoading();
  }
}

/* ------------------------------------------------------------- export ----- */
async function salvarTexto({ titulo, nomePadrao, filtros, conteudo, caminhoDireto }) {
  if (window.desktop?.eprojectSaveText && caminhoDireto) {
    const r = await window.desktop.eprojectSaveText(caminhoDireto, conteudo);
    if (r && r.ok) return { salvo: true, caminho: r.path || caminhoDireto };
    if (r && r.error) throw new Error(r.error);
  }
  if (window.desktop?.saveFile) {
    const r = await window.desktop.saveFile({
      title: titulo, defaultName: nomePadrao, filters: filtros, content: conteudo,
    });
    if (r && r.saved) return { salvo: true, caminho: r.path };
    return { salvo: false };
  }
  // fallback navegador
  const blob = new Blob([conteudo], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nomePadrao;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { salvo: true, caminho: nomePadrao };
}

function nomeBaseSaida() {
  const base = (S.dxf && S.dxf.path) || (S.xlsx && S.xlsx.path) || "";
  if (base) return base.replace(/\.(dxf|xlsx)$/i, "");
  const nome = (S.dxf && S.dxf.name) || (S.xlsx && S.xlsx.name) || "projeto";
  return nome.replace(/\.(dxf|xlsx)$/i, "");
}

async function exportarDxf(caminhoDireto) {
  if (!S.projeto) { toast.warning("Exportar", "Analise o projeto antes de gerar o DXF."); return { ok: false }; }
  try {
    mostrarLoading("Gerando DXF no padrão CadSuite…");
    await new Promise((r) => setTimeout(r, 20));
    const conteudo = escreverDxf(S.projeto);
    const base = nomeBaseSaida();
    const r = await salvarTexto({
      titulo: "Salvar DXF final (padrão CadSuite)",
      nomePadrao: baseName(base) + "_PRONTO.dxf",
      filtros: [{ name: "Desenho DXF", extensions: ["dxf"] }],
      conteudo, caminhoDireto: caminhoDireto || null,
    });
    if (r.salvo) {
      toast.success("DXF final gerado", r.caminho || "", {
        actionLabel: "Revelar",
        action: () => window.desktop?.revealFile?.(r.caminho),
      });
      return { ok: true, caminho: r.caminho };
    }
    return { ok: false, cancelado: true };
  } catch (e) {
    toast.error("Falha ao gerar DXF", e.message || String(e));
    return { ok: false, erro: e.message };
  } finally {
    ocultarLoading();
  }
}

async function salvarJson(caminhoDireto) {
  if (!S.projeto) { toast.warning("Exportar", "Analise o projeto antes de salvar o JSON."); return { ok: false }; }
  try {
    const conteudo = JSON.stringify(projetoParaJson(S.projeto), null, 2);
    const base = nomeBaseSaida();
    const r = await salvarTexto({
      titulo: "Salvar projeto normalizado (JSON)",
      nomePadrao: baseName(base) + "_normalizado.json",
      filtros: [{ name: "JSON", extensions: ["json"] }],
      conteudo, caminhoDireto: caminhoDireto || null,
    });
    if (r.salvo) {
      toast.success("JSON salvo", r.caminho || "");
      return { ok: true, caminho: r.caminho };
    }
    return { ok: false };
  } catch (e) {
    toast.error("Falha ao salvar JSON", e.message || String(e));
    return { ok: false, erro: e.message };
  }
}

/* ------------------------------------------------------ render lateral ---- */
function renderTudo() {
  $("#epEmptyState")?.classList.toggle("hidden", !!S.projeto);
  renderBadges();
  renderResumo();
  renderProblemas();
  renderPostes();
  renderCabos();
  renderSelectionBar();
}

function renderBadges() {
  const p = S.projeto;
  if ($("#epBadgeProb")) $("#epBadgeProb").textContent = p ? p.problemas.length : 0;
  if ($("#epBadgePos")) $("#epBadgePos").textContent = p ? p.postes.length : 0;
  if ($("#epBadgeCab")) $("#epBadgeCab").textContent = p ? p.trechos.length : 0;
  const erros = p ? p.problemas.filter((q) => q.severidade === "erro").length : 0;
  $("#epBadgeProb")?.classList.toggle("alert", erros > 0);
}

function renderResumo() {
  const box = $("#epSummary");
  if (!box) return;
  if (!S.projeto) {
    box.innerHTML = '<div class="ep-summary-empty">Sem análise ainda. Escolha os arquivos e clique em <b>Analisar</b>.</div>';
    return;
  }
  const r = resumo(S.projeto);
  box.innerHTML = `
    <div class="ep-stat-grid">
      <div class="ep-stat"><div class="num">${r.postes}</div><div class="lbl">Postes</div></div>
      <div class="ep-stat info"><div class="num">${r.trechos}</div><div class="lbl">Trechos</div></div>
      <div class="ep-stat ${r.erros ? "err" : "ok"}"><div class="num">${r.erros}</div><div class="lbl">Erros</div></div>
      <div class="ep-stat ${r.avisos ? "warn" : ""}"><div class="num">${r.avisos}</div><div class="lbl">Avisos</div></div>
    </div>
    <div class="ep-summary-line">MT <b>${r.trechosMt}</b> · BT <b>${r.trechosBt}</b> · convertidos <b>${r.convertidos}</b> ·
      anotação original <b>${r.originais}</b> · postes no DXF <b>${r.postesNoDxf}/${r.postes}</b></div>
    ${S.projeto.avisos?.length ? `<div class="ep-summary-line">${S.projeto.avisos.slice(0, 2).map((a) => "• " + escapeHtml(a)).join("<br>")}</div>` : ""}`;
}

function renderProblemas() {
  const box = $("#epListProb");
  if (!box) return;
  if (!S.projeto) { box.innerHTML = '<div class="ep-empty-list">Nenhuma análise ainda.</div>'; return; }
  const itens = S.projeto.problemas.filter((p) => S.filtroProb === "todos" || p.severidade === S.filtroProb);
  if (!itens.length) {
    box.innerHTML = '<div class="ep-empty-list">' + (S.filtroProb === "erro" ? "Nenhum erro encontrado. 🎉" : "Nenhuma pendência neste filtro.") + "</div>";
    return;
  }
  box.innerHTML = "";
  for (const p of itens) {
    const row = document.createElement("div");
    row.className = "ep-row ep-row-prob";
    row.innerHTML = `<span class="ep-sev-dot ${p.severidade}"></span>
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(p.mensagem)}</div>
      <div class="ep-col-sub ep-prob-cat">${escapeHtml(p.categoria)}</div></div>
      <div class="ep-col-side ep-mono">${escapeHtml(p.referencia || "")}</div>`;
    row.addEventListener("click", () => focarProblema(p));
    box.appendChild(row);
  }
}

function focarProblema(p) {
  const txt = (p.referencia || "") + " " + (p.mensagem || "");
  const mt = txt.match(/\b(MT|BT):P(\d+)-P(\d+)\b/i);
  if (mt) {
    const alvo = `${mt[1]}:P${mt[2]}-P${mt[3]}`.toUpperCase();
    const idx = S.projeto.trechos.findIndex((t) => t.id.toUpperCase() === alvo);
    if (idx >= 0) { selecionarTrecho(idx, true); return; }
  }
  const tref = String(p.referencia || "").match(/^P(\d+)$/i);
  if (tref && acharPoste(parseInt(tref[1], 10))) { selecionarPoste(parseInt(tref[1], 10), true); return; }
  const m2 = txt.match(/\bP(\d+)\b/i);
  if (m2 && acharPoste(parseInt(m2[1], 10))) { selecionarPoste(parseInt(m2[1], 10), true); }
}

function renderPostes() {
  const box = $("#epListPostes");
  if (!box) return;
  if (!S.projeto) { box.innerHTML = '<div class="ep-empty-list">Sem postes.</div>'; return; }
  box.innerHTML = "";
  for (const p of S.projeto.postes) {
    const row = document.createElement("div");
    const sel = S.selecionado && S.selecionado.tipo === "poste" && S.selecionado.numero === p.numero;
    row.className = "ep-row ep-row-poste" + (sel ? " selected" : "");
    row.dataset.poste = String(p.numero);
    const sub = [`Estruturas: ${p.resumoEstruturas() || "—"}`];
    if (p.baterramento) sub.push(`Barramento: ${p.baterramento}`);
    if (p.estruturaSugerida) {
      const ang = p.anguloExterno != null ? ` · ${p.anguloExterno.toFixed(1)}° ${p.situacaoEstrutura || ""}` : "";
      sub.push(`Sugestão: ${p.estruturaSugerida}${ang}`);
    }
    row.innerHTML = `<div class="ep-post-id${p.semDados ? " warn" : ""}">${escapeHtml(p.id)}</div>
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(`${p.operacao} · ${p.codigoDescricao} · ${p.tipo} ${p.altura} m`)}</div>
      <div class="ep-col-sub">${escapeHtml(sub.join("  |  "))}</div></div>
      <div class="ep-col-side ep-mono" title="Bloco CadSuite: ${escapeHtml(p.blocoCadsuite)}">${escapeHtml(p.encontradoNoDxf ? (p.blocoDxf || "bloco") : "fora do DXF")}</div>`;
    row.addEventListener("click", (ev) => selecionarPoste(p.numero, false, ev));
    row.addEventListener("dblclick", () => modaisApi?.abrirModalPoste(p.numero));
    box.appendChild(row);
  }
}

function caboNoFiltro(t) {
  if (!t) return false;
  if (S.filtroCabo === "MT" && t.rede !== "MT") return false;
  if (S.filtroCabo === "BT" && t.rede !== "BT") return false;
  if (S.filtroCabo === "pendentes" && t.mapeamento === "exato") return false;
  const termo = String(S.filtroCaboTexto || "").trim().toUpperCase();
  if (termo) {
    const alvo = `${t.id} P${t.origem}-P${t.destino} ${t.rede} ${t.operacao} ${t.condutor} ${t.fases} ${t.descricao} ${t.descricaoRemover} ${t.fonte}`.toUpperCase();
    if (!alvo.includes(termo)) return false;
  }
  return true;
}

function cabosFiltrados() {
  if (!S.projeto) return [];
  return S.projeto.trechos.map((t, idx) => ({ t, idx })).filter(({ t }) => caboNoFiltro(t));
}

function atualizarBotoesLoteCabos() {
  const totalFiltro = S.projeto ? S.projeto.trechos.filter(caboNoFiltro).length : 0;
  const marcados = S.selecaoCabos ? S.selecaoCabos.size : 0;
  const b1 = $("#epBtnCabosLoteSel");
  const b2 = $("#epBtnCabosLoteFiltro");
  const hint = $("#epHintCabos");
  const q1 = $("#epLoteSelQtd"), q2 = $("#epLoteFiltroQtd");
  if (q1) q1.textContent = String(marcados);
  if (q2) q2.textContent = String(totalFiltro);
  if (b1) b1.title = `Editar cabos marcados (${marcados})`;
  if (b2) b2.title = `Editar todos os cabos do filtro (${totalFiltro})`;
  if (hint) hint.textContent = totalFiltro
    ? `${totalFiltro} cabo(s) no filtro · ${marcados} marcado(s)`
    : "Nenhum cabo neste filtro.";
}

function renderCabos() {
  const box = $("#epListCabos");
  if (!box) return;
  if (!S.projeto) { box.innerHTML = '<div class="ep-empty-list">Sem cabos.</div>'; atualizarBotoesLoteCabos(); return; }
  const itens = cabosFiltrados();
  atualizarBotoesLoteCabos();
  if (!itens.length) { box.innerHTML = '<div class="ep-empty-list">Nenhum cabo neste filtro.</div>'; return; }
  box.innerHTML = "";
  for (const { t, idx } of itens) {
    const row = document.createElement("div");
    const sel = S.selecionado && S.selecionado.tipo === "trecho" && S.selecionado.idx === idx;
    const marcado = S.selecaoCabos.has(idx);
    row.className = "ep-row ep-row-cabo" + (sel ? " selected" : "");
    row.dataset.trecho = String(idx);
    let lado = "";
    if (t.mapeamento === "original") lado = '<span class="ep-pill orig">anotação original</span>';
    else if (t.mapeamento === "manual") lado = '<span class="ep-pill manual">manual</span>';
    else if (t.mapeamento === "exato") lado = '<span class="ep-pill exato">catálogo</span>';
    const sub = [
      `<span class="ep-pill ${t.rede.toLowerCase()}">${escapeHtml(t.rede)}</span>`,
      `<span class="ep-pill op ${String(t.operacao).toLowerCase()}">${escapeHtml(t.operacao)}</span>`,
      `condutor ${escapeHtml(t.condutor || "—")}`, `${t.metragem || "—"} m`,
    ];
    if (t.descricaoRemover) sub.push(`retira ${escapeHtml(t.descricaoRemover)}`);
    row.innerHTML = `<input class="ep-chk" type="checkbox"${marcado ? " checked" : ""} title="Marcar para edição em lote">
      <div class="ep-col-main"><div class="ep-col-title">${escapeHtml(`P${t.origem}–P${t.destino}  ${t.descricao || t.condutor || "sem condutor"}`)}</div>
      <div class="ep-col-sub">${sub.join(" ")}</div></div><div class="ep-col-side">${lado}</div>`;
    const chk = row.querySelector(".ep-chk");
    chk.addEventListener("click", (ev) => ev.stopPropagation());
    chk.addEventListener("change", () => {
      if (chk.checked) S.selecaoCabos.add(idx); else S.selecaoCabos.delete(idx);
      atualizarBotoesLoteCabos();
    });
    row.addEventListener("click", (ev) => selecionarTrecho(idx, false, ev));
    row.addEventListener("dblclick", () => modaisApi?.abrirModalCabo(idx));
    box.appendChild(row);
  }
}

function renderSelectionBar() {
  const bar = $("#epSelectionBar");
  if (!bar) return;
  const sel = S.selecionado;
  const f = S.editor.ferramenta;
  const dicas = {
    select: "Selecione: clique ou arraste uma caixa no vazio (Ctrl+clique adiciona) · arraste um poste para mover · botão do meio/espaço arrasta o mapa · roda do mouse = zoom · duplo clique edita · Ctrl+E gira poste",
    mover: "Mover: arraste qualquer poste selecionado (snap/orto ativos) · Esc cancela",
    poste: "Criar poste: clique no desenho (snap/grade) · Esc volta a selecionar",
    "cabo-mt": "Criar cabo MT: clique no poste de origem e depois no destino · Esc cancela",
    "cabo-bt": "Criar cabo BT: clique no poste de origem e depois no destino · Esc cancela",
    dividir: "Dividir: clique em um cabo para inserir um poste no ponto",
    aparar: "Aparar: clique perto da ponta do cabo para cortar até a interseção mais próxima",
    estender: "Estender: clique perto da ponta do cabo para estender até o próximo poste/cabo",
    anotacao: "Mover anotação: arraste a bolha/texto do poste no desenho (só a posição visual; não é o Realocar estrutura do CadSuite) · Esc volta a selecionar · no Selecionar, arraste a anotação diretamente",
    texto: "Texto (MTEXT): clique no desenho para criar · duplo clique em um texto existente edita (texto, altura, cor e rotação)",
  };
  if (f && f !== "select" && dicas[f]) {
    bar.textContent = dicas[f];
    if ($("#epHud")) $("#epHud").textContent = dicas[f];
    return;
  }
  if (S.editor.textoSelecionado != null && S.projeto && S.projeto.textos && S.projeto.textos[S.editor.textoSelecionado]) {
    const tx = S.projeto.textos[S.editor.textoSelecionado];
    bar.innerHTML = `<span class="ep-tag">MTEXT</span><strong>${escapeHtml(String(tx.texto || "").slice(0, 60))}</strong> · altura ${escapeHtml(tx.h)} · cor ${escapeHtml(tx.cor)} · rotação ${escapeHtml(tx.rot)}° · arraste para mover · duplo clique edita · Del exclui — Ctrl+E gira`;    return;
  }
  if (S.editor.dxfSel && S.projeto) {
    const ent = (S.projeto.desenho || [])[S.editor.dxfSel.entIdx];
    if (ent) {
      const ehBloco = ent.tipo === "INSERT" && ent.bloco;
      const temTxt = (ent.prims || []).some((p) => p.t === "text");
      const qtd = (ent.prims || []).length;
      const titulo = ehBloco ? ("BLOCO " + ent.bloco) : (ent.tipo || "DXF");
      const detalhe = ehBloco
        ? `camada ${escapeHtml(ent.camada || "0")} — arraste para mover — Ctrl+E gira — Del exclui`
        : `camada ${escapeHtml(ent.camada || "0")} — ${qtd} primitiva(s)${temTxt ? " — contém texto" : ""} — clique nos pontos (grips) para editar — arraste para mover — Ctrl+E gira${temTxt ? " — duplo clique edita o texto" : ""} — Del exclui`;
      bar.innerHTML = `<span class="ep-tag">${escapeHtml(titulo)}</span><strong>${detalhe}</strong>`;
      return;
    }
  }
  if (!sel || !S.projeto) {
    bar.textContent = dicas.select;
    if ($("#epHud")) $("#epHud").textContent = S.projeto ? "Prévia do projeto" : "Abra o DXF/XLSX e clique em Analisar";
    return;
  }
  if (S.editor.selecionados.size > 1) {
    bar.innerHTML = `<strong>${S.editor.selecionados.size} itens selecionados</strong> · arraste um poste para mover o grupo · Del exclui · Ctrl+C/Ctrl+V · Esc limpa`;
    return;
  }
  if (sel.tipo === "poste") {
    const p = acharPoste(sel.numero);
    if (!p) return;
    const extra = p.estruturaSugerida
      ? ` · sugestão ${p.estruturaSugerida}` + (p.anguloExterno != null ? ` (${p.anguloExterno.toFixed(1)}° ${p.situacaoEstrutura})` : "")
      : "";
    bar.innerHTML = `<span class="ep-tag">${escapeHtml(p.id)}</span><strong>${escapeHtml(p.operacao + " " + p.codigoDescricao)}</strong> · ${escapeHtml(`${p.tipo} ${p.altura} m · ${p.esforcoTxt} daN`)} ·
      anotação: ${escapeHtml(linhasAnotacaoPoste(p).join(" / "))} ·
      rotação: <b>${Math.round((Number(p.rotacao) || 0) * 10) / 10}°</b> · estruturas: ${escapeHtml(p.resumoEstruturas() || "—")}${escapeHtml(extra)} · Ctrl+E girar · duplo clique para editar`;
  } else {
    const t = acharTrecho(sel.idx);
    if (!t) return;
    bar.innerHTML = `<span class="ep-tag">${escapeHtml(t.id)}</span><strong>${escapeHtml(t.descricao || t.condutor || "sem condutor")}</strong> · ${escapeHtml(t.operacao)} · ${t.metragem || "—"} m ·
      condutor ${escapeHtml(t.condutor || "—")} · ${escapeHtml(t.mapeamento || "")}${t.textoOriginal ? " · original: " + escapeHtml(t.textoOriginal) : ""} · duplo clique para editar`;
  }
}

/* ------------------------------------------------------------- selecao ---- */
function atualizarSelecaoListas() {
  $$("#epListPostes .ep-row").forEach((el) => el.classList.toggle("selected",
    estaSelecionadoPoste(Number(el.dataset.poste))));
  $$("#epListCabos .ep-row").forEach((el) => el.classList.toggle("selected",
    estaSelecionadoTrecho(Number(el.dataset.trecho))));
  const sel = document.querySelector(".ep-row.selected");
  if (sel) { try { sel.scrollIntoView({ block: "nearest" }); } catch (e) { /* */ } }
}
function focarNoItem(tipo, key) {
  const c = S.canvas;
  if (!c.w) return;
  let x, y;
  if (tipo === "poste") { const p = acharPoste(key); if (!p) return; x = p.x; y = p.y; }
  else { const t = acharTrecho(key); if (!t) return; const pts = pontosTrecho(t); if (!pts) return; x = (pts[0][0] + pts[1][0]) / 2; y = (pts[0][1] + pts[1][1]) / 2; }
  S.view.ox = c.w / 2 - x * S.view.scale;
  S.view.oy = c.h / 2 + y * S.view.scale;
  if (S.view.scale < 0.05) {
    S.view.scale = 0.35;
    S.view.ox = c.w / 2 - x * S.view.scale;
    S.view.oy = c.h / 2 + y * S.view.scale;
  }
}
function selecionarPoste(numero, focar, ev) {
  const aditivo = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey));
  S.editor.dxfSel = null;
  const key = editor.chavePoste(numero);
  if (aditivo) {
    if (S.editor.selecionados.has(key)) S.editor.selecionados.delete(key);
    else S.editor.selecionados.add(key);
    S.selecionado = { tipo: "poste", numero };
  } else {
    S.editor.selecionados = new Set([key]);
    S.selecionado = { tipo: "poste", numero };
  }
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  if (focar) focarNoItem("poste", numero);
  draw();
  if ($("#epHud")) $("#epHud").textContent = "Poste P" + numero;
}
function selecionarTrecho(idx, focar, ev) {
  const aditivo = !!(ev && (ev.ctrlKey || ev.metaKey || ev.shiftKey));
  S.editor.dxfSel = null;
  const key = editor.chaveTrecho(idx);
  if (aditivo) {
    if (S.editor.selecionados.has(key)) S.editor.selecionados.delete(key);
    else S.editor.selecionados.add(key);
    S.selecionado = { tipo: "trecho", idx };
  } else {
    S.editor.selecionados = new Set([key]);
    S.selecionado = { tipo: "trecho", idx };
  }
  atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
  if (focar) focarNoItem("trecho", idx);
  draw();
  const t = acharTrecho(idx);
  if (t && $("#epHud")) $("#epHud").textContent = "Cabo " + t.id;
}

/* ------------------------------------------------------------- canvas ----- */
function pontosTrecho(t) {
  const a = acharPoste(t.origem), b = acharPoste(t.destino);
  const ini = t.inicio || (a ? [a.x, a.y] : null);
  const fim = t.fim || (b ? [b.x, b.y] : null);
  return ini && fim ? [ini, fim] : null;
}
function w2s(x, y) { return [S.view.ox + x * S.view.scale, S.view.oy - y * S.view.scale]; }
function s2w(sx, sy) { return [(sx - S.view.ox) / S.view.scale, (S.view.oy - sy) / S.view.scale]; }

function resizeCanvas() {
  const wrap = $("#epCanvasWrap");
  const cv = $("#epCanvas");
  if (!wrap || !cv) return;
  const w = wrap.clientWidth, h = wrap.clientHeight;
  if (w < 10 || h < 10) return;
  const dpr = window.devicePixelRatio || 1;
  S.canvas = { w, h, dpr };
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(h * dpr);
  cv.style.width = w + "px";
  cv.style.height = h + "px";
  if (S.projeto && !S.view.fitted) fitView();
  draw();
}

function boundsProjeto() {
  if (!S.projeto) return null;
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const add = (x, y) => {
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  };
  for (const p of S.projeto.postes) add(p.x, p.y);
  for (const t of S.projeto.trechos) {
    const pts = pontosTrecho(t);
    if (pts) { add(pts[0][0], pts[0][1]); add(pts[1][0], pts[1][1]); }
  }
  if (!Number.isFinite(minx)) return null;
  return { minx, maxx, miny, maxy };
}

function fitView() {
  const b = boundsProjeto();
  const c = S.canvas;
  if (!b || !c.w) { S.view = { scale: 1, ox: (c.w || 10) / 2, oy: (c.h || 10) / 2, fitted: true }; return; }
  const pad = 70;
  const larg = Math.max(1e-6, b.maxx - b.minx);
  const alt = Math.max(1e-6, b.maxy - b.miny);
  let sc = Math.min((c.w - pad * 2) / larg, (c.h - pad * 2) / alt);
  if (!Number.isFinite(sc) || sc <= 0) sc = 1;
  sc = Math.max(sc, 1e-4);
  const cx = (b.minx + b.maxx) / 2, cy = (b.miny + b.maxy) / 2;
  S.view = { scale: sc, ox: c.w / 2 - cx * sc, oy: c.h / 2 + cy * sc, fitted: true };
}

function zoomEm(fator, mx, my) {
  if (!S.canvas.w) return;
  const w = s2w(mx, my);
  const sc = Math.max(1e-5, Math.min(200, S.view.scale * fator));
  S.view.scale = sc;
  S.view.ox = mx - w[0] * sc;
  S.view.oy = my + w[1] * sc;
  agendarDraw();
}

function niceStep(bruto) {
  const pow = Math.pow(10, Math.floor(Math.log10(Math.max(bruto, 1e-9))));
  const f = bruto / pow;
  if (f < 1.5) return pow;
  if (f < 3.5) return 2 * pow;
  if (f < 7.5) return 5 * pow;
  return 10 * pow;
}

function fundoClaro() { return !!S.mapa.fundoClaro; }
function corAdaptativa(aci) { return corAciAdaptativa(aci, fundoClaro()); }
function corPrim(pr, corHl) {
  if (corHl) return corHl;
  if (pr && pr.aci != null && pr.aci !== 256) return corAdaptativa(pr.aci);
  const hex = String((pr && pr.color) || "").toLowerCase();
  if (!hex || hex === "#e6edf5" || hex === "#ffffff") return corAdaptativa(7);
  return hex;
}
function dashDeLt(lt) {
  const u = String(lt || "").toUpperCase();
  if (u.includes("DASHDOT") || u.includes("CENTER")) return [10, 4, 2, 4];
  if (u.includes("DASH") || u.includes("HIDDEN") || u.includes("DOT")) return [8, 5];
  return [];
}

function geometriaBlocoPoste(p) {
  if (!S.projeto) return null;
  const nome = p.blocoCadsuite || "";
  return (S.projeto.blocosCadsuite || {})[nome] || null;
}
function fatorKBloco(bloco, sx, sy, minSize) {
  const bb = bloco && bloco.bbox;
  if (!bb) return 1;
  const bw = Math.max(0.01, Math.abs(bb[2] - bb[0]));
  const bh = Math.max(0.01, Math.abs(bb[3] - bb[1]));
  const disp = Math.max(bw * S.view.scale * Math.abs(sx || 1), bh * S.view.scale * Math.abs(sy || 1));
  if (disp <= 0) return 1;
  return disp < minSize ? Math.min(35, minSize / disp) : 1;
}

function desenharBloco(ctx, bloco, px, py, rotDeg, sx, sy, opts = {}) {
  if (!bloco || !bloco.prims || !bloco.prims.length) return;
  const s = S.view.scale;
  const k = opts.k || 1;
  const [cx, cy] = w2s(px, py);
  const rot = ((rotDeg || 0) * Math.PI) / 180;
  const corHl = opts.highlight || null;
  const escala = Math.max(1e-9, s * k * Math.max(Math.abs(sx || 1), Math.abs(sy || 1)));
  const largura = 1.35 / escala;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, -s);
  ctx.rotate(rot);
  ctx.scale((sx || 1) * k, (sy || 1) * k);
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  if (opts.shadow) { ctx.shadowColor = opts.shadowColor || "#ffe066"; ctx.shadowBlur = opts.shadowBlur || 12; }
  const textos = [];
  for (const pr of bloco.prims) {
    const cor = corPrim(pr, corHl);
    if (pr.t === "circle") {
      ctx.beginPath();
      ctx.arc(pr.c[0], pr.c[1], Math.max(0.001, pr.r || 0.1), 0, Math.PI * 2);
      if (pr.fill) { ctx.globalAlpha = 0.85; ctx.fillStyle = cor; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.stroke();
    } else if (pr.t === "poly") {
      const pts = pr.pts || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      if (pr.closed) ctx.closePath();
      if (pr.fill) { ctx.globalAlpha = 0.85; ctx.fillStyle = cor; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.stroke();
    } else if (pr.t === "text") {
      textos.push(pr);
    }
  }
  ctx.restore();
  for (const tx of textos) {
    const lx = tx.p[0] * (sx || 1) * k, ly = tx.p[1] * (sy || 1) * k;
    const wx = lx * Math.cos(rot) - ly * Math.sin(rot);
    const wy = lx * Math.sin(rot) + ly * Math.cos(rot);
    const pxS = cx + wx * s, pyS = cy - wy * s;
    const altPx = Math.max(5, (tx.h || 0.5) * s * k * Math.abs(sy || 1));
    if (altPx < 5 || altPx > 400) continue;
    ctx.save();
    ctx.translate(pxS, pyS);
    ctx.rotate(-(rot + ((tx.rot || 0) * Math.PI) / 180));
    ctx.font = "600 " + altPx.toFixed(1) + "px " + FONT_UI;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = corPrim(tx, corHl);
    ctx.fillText(tx.txt || "", 0, 0);
    ctx.restore();
  }
}

function desenharPoste(ctx, p) {
  const [sx, sy] = w2s(p.x, p.y);
  const sel = estaSelecionadoPoste(p.numero);
  const hov = S.hover && S.hover.tipo === "poste" && S.hover.numero === p.numero;
  const escX = Number(p.escalaX) || 1, escY = Number(p.escalaY) || 1;
  // Sempre o bloco oficial CadSuite (POSTE_*), com a cor original (7 adaptativa + X vermelho).
  const bloco = geometriaBlocoPoste(p);
  const bb = (bloco && bloco.bbox) || [-2, -1.75, 2, 1.75];
  const temBloco = !!(bloco && bloco.prims && bloco.prims.length);
  let k = 1;
  if (temBloco) {
    k = fatorKBloco(bloco, escX, escY, 11);
    desenharBloco(ctx, bloco, p.x, p.y, p.rotacao || 0, escX, escY, {
      k, highlight: sel ? "#ffe066" : (hov ? "#cfe9ff" : null),
      shadow: sel || hov, shadowColor: sel ? "#ffe066" : "#8fd3ff", shadowBlur: sel ? 14 : 8,
    });
  }
  if (temBloco) {
    const dotR = Math.max(1.1, 0.3346 * S.view.scale * k * Math.max(Math.abs(escX), Math.abs(escY)));
    ctx.save();
    ctx.fillStyle = sel ? "#ffe066" : corAdaptativa(7);
    ctx.beginPath();
    ctx.arc(sx, sy, Math.min(6, dotR), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (p.operacao === "Substituir" && p.blocoRemovidoCadsuite) {
    const br = (S.projeto.blocosCadsuite || {})[p.blocoRemovidoCadsuite];
    if (br && br.prims && br.prims.length) {
      const ang = ((p.rotacao || 0) + 90) * Math.PI / 180;
      const remPos = Array.isArray(p.blocoRemovidoPos) && p.blocoRemovidoPos.length === 2
        ? p.blocoRemovidoPos
        : [p.x + 1.2 * Math.cos(ang), p.y + 1.2 * Math.sin(ang)];
      const selRem = (S.editor.arrastandoRemovido && S.editor.arrastandoRemovido.numero === p.numero)
        || (S.hover && S.hover.tipo === "posteRemovido" && S.hover.numero === p.numero);
      const kRem = fatorKBloco(br, escX, escY, 11);
      desenharBloco(ctx, br, remPos[0], remPos[1], p.rotacao || 0, escX, escY, {
        k: kRem, highlight: selRem ? "#ffe066" : null, shadow: selRem, shadowColor: "#ffe066", shadowBlur: 12,
      });
      const [sxRem, syRem] = w2s(remPos[0], remPos[1]);
      const rb = (br.bbox || [-2, -1.75, 2, 1.75]);
      const rRem = Math.max(5, Math.max(Math.abs(rb[0]), Math.abs(rb[1]), Math.abs(rb[2]), Math.abs(rb[3]))
        * S.view.scale * kRem * Math.max(Math.abs(escX), Math.abs(escY)));
      if (S.picks && S.picks.removidos) S.picks.removidos.push({
        numero: p.numero, x: sxRem, y: syRem, r: Math.min(22, Math.max(10, rRem + 3)),
      });
    }
  }
  if (!temBloco) {
    const r = sel ? 7 : 5;
    ctx.save();
    if (sel || hov) { ctx.shadowColor = sel ? "#ffe066" : "#8fd3ff"; ctx.shadowBlur = 12; }
    ctx.strokeStyle = sel ? "#ffe066" : corAdaptativa(7);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([2.5, 2]);
    ctx.beginPath(); ctx.arc(sx, sy, r + 2.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (p.semDados) {
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = "rgba(255, 179, 71, 0.9)";
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.arc(sx, sy, 10.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  const raioPx = Math.max(5, Math.max(Math.abs(bb[0]), Math.abs(bb[1]), Math.abs(bb[2]), Math.abs(bb[3]))
    * S.view.scale * k * Math.max(Math.abs(escX), Math.abs(escY)));
  S.picks.postes.push({ numero: p.numero, x: sx, y: sy, r: Math.min(22, Math.max(10, raioPx + 3)) });
  if (!p.anotacaoOriginal) desenharAnotacaoPostePadrao(ctx, p, bloco, sel, hov);
}

function desenharBaseFundo(ctx) {
  if (!S.mapa.baseOn || !S.base) return;
  const c = S.canvas;
  const alpha = Math.max(0, Math.min(1, (S.mapa.baseOpacidade ?? 55) / 100));
  const drawRede = (linhas, cor) => {
    if (!linhas || !linhas.length) return;
    ctx.strokeStyle = cor;
    ctx.lineWidth = 1.4;
    for (const pts of linhas) {
      if (!pts || pts.length < 2) continue;
      ctx.beginPath();
      let started = false;
      for (const [x, y] of pts) {
        const sp = w2s(x, y);
        if (!started) { ctx.moveTo(sp[0], sp[1]); started = true; }
        else ctx.lineTo(sp[0], sp[1]);
      }
      ctx.stroke();
    }
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";
  drawRede(S.base.mt, "#fb7185");
  drawRede(S.base.bt, "#2dd4bf");
  for (const b of S.base.postes || []) {
    const [sx, sy] = w2s(b.x, b.y);
    if (sx < -12 || sx > c.w + 12 || sy < -12 || sy > c.h + 12) continue;
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    if ((b.barramento || b.id) && S.view.scale >= 1.4) {
      ctx.font = "600 9px " + FONT_UI;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillStyle = "#ffe9a8";
      ctx.fillText(b.barramento || b.id, sx + 4, sy - 4);
    }
  }
  ctx.restore();
}

function caminhoArredondado(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function desenharTextoMundo(ctx, txt, x, y, h, cor, opts = {}) {
  const altPx = Math.abs(h) * S.view.scale;
  if (altPx < 3.5 || altPx > 500) return;
  const linhas = String(txt == null ? "" : txt).split(/\r?\n/);
  if (!linhas.length || (linhas.length === 1 && !linhas[0])) return;
  const [sx, sy] = w2s(x, y);
  const lh = altPx * 1.35;
  const n = linhas.length;
  ctx.save();
  ctx.translate(sx, sy);
  const rot = ((opts.rot || 0) * Math.PI) / 180;
  if (rot) ctx.rotate(-rot);
  ctx.font = (opts.bold ? "700 " : "600 ") + altPx.toFixed(1) + "px " + FONT_UI;
  ctx.textAlign = opts.halign || "left";
  const va = String(opts.valign || "alphabetic").toLowerCase();
  ctx.textBaseline = va === "baseline" || va === "alphabetic" ? "alphabetic" : va;
  ctx.fillStyle = cor;
  let y0 = 0;
  if (va === "top") y0 = 0;
  else if (va === "middle") y0 = -((n - 1) * lh) / 2;
  else if (va === "bottom") y0 = -(n - 1) * lh;
  for (let i = 0; i < n; i++) {
    if (linhas[i] === "") continue;
    ctx.fillText(linhas[i], 0, y0 + i * lh);
  }
  ctx.restore();
}

/* Visualizador fiel: desenha todas as entidades do DXF (arvores, cercas,
   ruas, trafos, textos do mapa, etc.) com a cor/linetype originais. */
function atualizarVinculos() {
  const postesPorGuid = new Map(), postesPorNumero = new Map(), trechosPorGuid = new Map();
  if (S.projeto) {
    for (const p of S.projeto.postes) {
      postesPorNumero.set(p.numero, p);
      if (p.guid) postesPorGuid.set(p.guid, p);
    }
    for (let i = 0; i < S.projeto.trechos.length; i++) {
      const t = S.projeto.trechos[i];
      if (t.guid) trechosPorGuid.set(t.guid, { idx: i, t });
    }
  }
  S._vinculos = { postesPorGuid, postesPorNumero, trechosPorGuid };
}
function donoDoVinculo(v) {
  const m = S._vinculos;
  if (!v || !m) return null;
  if (v.tipo === "poste") {
    const p = (v.numero != null ? m.postesPorNumero.get(v.numero) : null) || (v.guid ? m.postesPorGuid.get(v.guid) : null);
    return p ? { tipo: "poste", obj: p } : null;
  }
  if (v.tipo === "cabo") {
    let r = v.guid ? m.trechosPorGuid.get(v.guid) : null;
    if (!r && v.origem && v.destino && S.projeto) {
      for (let i = 0; i < S.projeto.trechos.length; i++) {
        const t = S.projeto.trechos[i];
        if (t.origem === v.origem && t.destino === v.destino && (!v.rede || t.rede === v.rede)) { r = { idx: i, t }; break; }
      }
    }
    return r ? { tipo: "trecho", idx: r.idx, obj: r.t } : null;
  }
  return null;
}
function alvoDoDono(d) {
  return d.tipo === "poste" ? { tipo: "poste", numero: d.obj.numero } : { tipo: "trecho", idx: d.idx };
}
function bboxTextoScreen(pr, offX, offY) {
  const ox = Number(offX) || 0, oy = Number(offY) || 0;
  const linhas = String(pr.txt || "").split(/\r?\n/);
  const maxLen = Math.max(1, ...linhas.map((l) => l.length));
  const w = Math.max(0.5, maxLen * (pr.h || 0.5) * 0.62);
  const hTxt = Math.max(0.3, pr.h || 0.5);
  const hTotal = (linhas.length - 1) * hTxt * 1.35 + hTxt;
  const ha = String(pr.halign || "left").toLowerCase();
  const va = String(pr.valign || "baseline").toLowerCase();
  let x0 = 0, x1w = w;
  if (ha === "center" || ha === "middle") { x0 = -w / 2; x1w = w / 2; }
  else if (ha === "right") { x0 = -w; x1w = 0; }
  let y0 = 0, y1w = hTotal;
  if (va === "middle") { y0 = -hTotal / 2; y1w = hTotal / 2; }
  else if (va === "top") { y0 = -hTotal; y1w = 0; }
  else if (va === "bottom") { y0 = 0; y1w = hTotal; }
  else if (va === "baseline" || va === "alphabetic") { y0 = -hTxt * 0.2; y1w = hTotal - hTxt * 0.2; }
  const rot = ((pr.rot || 0) * Math.PI) / 180;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  let sx1 = Infinity, sy1 = Infinity, sx2 = -Infinity, sy2 = -Infinity;
  for (const [lx, ly] of [[x0, y0], [x1w, y0], [x1w, y1w], [x0, y1w]]) {
    const wx = pr.p[0] + ox + lx * cos - ly * sin, wy = pr.p[1] + oy + lx * sin + ly * cos;
    const sp = w2s(wx, wy);
    if (sp[0] < sx1) sx1 = sp[0]; if (sp[0] > sx2) sx2 = sp[0];
    if (sp[1] < sy1) sy1 = sp[1]; if (sp[1] > sy2) sy2 = sp[1];
  }
  return { x1: sx1 - 5, y1: sy1 - 5, x2: sx2 + 5, y2: sy2 + 5 };
}
function ancoraDoDono(dono) {
  if (!dono || !dono.obj) return null;
  if (dono.tipo === "poste") return [Number(dono.obj.x) || 0, Number(dono.obj.y) || 0];
  if (dono.tipo === "trecho") {
    const t = dono.obj;
    const pts = pontosTrecho(t);
    if (pts) return [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    if (Array.isArray(t.inicio) && Array.isArray(t.fim)) {
      return [(t.inicio[0] + t.fim[0]) / 2, (t.inicio[1] + t.fim[1]) / 2];
    }
  }
  return null;
}
function pontoAncoradoGuia(px, py, dono) {
  const a = ancoraDoDono(dono);
  if (!a) return null;
  return Math.hypot(px - a[0], py - a[1]) <= 0.75 ? a : null;
}
function rotacionarPonto(x, y, pivot, graus) {
  const r = (graus * Math.PI) / 180;
  const c = Math.cos(r), sn = Math.sin(r);
  const dx = x - pivot[0], dy = y - pivot[1];
  return [Math.round((pivot[0] + dx * c - dy * sn) * 10000) / 10000,
          Math.round((pivot[1] + dx * sn + dy * c) * 10000) / 10000];
}
function rotacionarEntidade(ent, pivot, graus) {
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") pr.pts = (pr.pts || []).map(([x, y]) => rotacionarPonto(x, y, pivot, graus));
    else if (pr.t === "circle") pr.c = rotacionarPonto(pr.c[0], pr.c[1], pivot, graus);
    else if (pr.t === "point") pr.p = rotacionarPonto(pr.p[0], pr.p[1], pivot, graus);
    else if (pr.t === "text") {
      pr.p = rotacionarPonto(pr.p[0], pr.p[1], pivot, graus);
      let r = ((Number(pr.rot) || 0) + graus) % 360;
      if (r < 0) r += 360;
      pr.rot = Math.round(r * 100) / 100;
    }
  }
  if (Array.isArray(ent.insercao)) ent.insercao = rotacionarPonto(ent.insercao[0], ent.insercao[1], pivot, graus);
  return ent;
}
const BBOX_ENT = new WeakMap();
function bboxEntidadeMundo(ent) {
  if (!ent) return null;
  let b = BBOX_ENT.get(ent);
  if (b) return b;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x, y) => { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; };
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") for (const q of pr.pts || []) add(q[0], q[1]);
    else if (pr.t === "circle") { add(pr.c[0] - pr.r, pr.c[1] - pr.r); add(pr.c[0] + pr.r, pr.c[1] + pr.r); }
    else if (pr.t === "point") add(pr.p[0], pr.p[1]);
    else if (pr.t === "text") {
      const w = Math.max(0.5, String(pr.txt || "").length * (pr.h || 0.5) * 0.62);
      add(pr.p[0], pr.p[1]); add(pr.p[0] + w, pr.p[1] + (pr.h || 0.5));
    }
  }
  if (!Number.isFinite(x1)) return null;
  b = { x1, y1, x2, y2 };
  BBOX_ENT.set(ent, b);
  return b;
}
function centroEntidadeMundo(ent) {
  const b = bboxEntidadeMundo(ent);
  return b ? [(b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2] : null;
}
function pontoPivoEntidade(ent) {
  if (!ent) return [0, 0];
  if (ent.tipo === "INSERT" && Array.isArray(ent.insercao)) return [Number(ent.insercao[0]) || 0, Number(ent.insercao[1]) || 0];
  const prims = ent.prims || [];
  const txt = prims.find((pr) => pr.t === "text");
  if (txt) return [txt.p[0], txt.p[1]];
  if (prims.length === 1 && prims[0].t === "circle") return [prims[0].c[0], prims[0].c[1]];
  return centroEntidadeMundo(ent) || [0, 0];
}

function desenharEntidadesDxf(ctx, entidades, editavel, modo = "all") {
  const cl = fundoClaro();
  ctx.save();
  ctx.lineJoin = "round"; ctx.lineCap = "round";
  const lista = entidades || [];
  for (let ei = 0; ei < lista.length; ei++) {
    const ent = lista[ei];
    if (!editor.entidadeVisivel(ent)) continue;
    const vinc = ent.vinculoProjeto || null;
    if (modo === "fundo" && vinc) continue;
    if (modo === "overlay" && !vinc) continue;
    const dono = vinc ? donoDoVinculo(vinc) : null;
    if (vinc && !dono) continue;
    if (vinc && dono && dono.obj.anotacaoOriginal === false) continue;
    if (!vinc) {
      const wb = bboxEntidadeMundo(ent);
      if (wb) {
        const pa = w2s(wb.x1, wb.y1), pb = w2s(wb.x2, wb.y2);
        const minx = Math.min(pa[0], pb[0]), maxx = Math.max(pa[0], pb[0]);
        const miny = Math.min(pa[1], pb[1]), maxy = Math.max(pa[1], pb[1]);
        if (maxx < 0 || minx > S.canvas.w || maxy < 0 || miny > S.canvas.h) continue;
      }
    }
    const selEnt = !!(editavel && S.editor.dxfSel && S.editor.dxfSel.escopo === "desenho" && S.editor.dxfSel.entIdx === ei);
    const donoSel = !!(vinc && dono && (
      (dono.tipo === "poste" && estaSelecionadoPoste(dono.obj.numero)) ||
      (dono.tipo === "trecho" && estaSelecionadoTrecho(dono.idx))
    ));
    const usaOff = !!(vinc && dono && dono.obj.anotacaoOriginal !== false && Array.isArray(dono.obj.anotacaoOffset));
    const offX = usaOff ? (Number(dono.obj.anotacaoOffset[0]) || 0) : 0;
    const offY = usaOff ? (Number(dono.obj.anotacaoOffset[1]) || 0) : 0;
    const papelAnot = String(ent.papel || "").toUpperCase();
    const elemAnot = String(ent.elemento || "").toUpperCase();
    const ehGuiaAnot = !!(vinc && dono && usaOff && (papelAnot === "GUIA" || papelAnot === "LINHA" || papelAnot === "GUIA_ANOT" || elemAnot === "GUIA_ANOT"));
    const ehBlocoEnt = ent.tipo === "INSERT";
    const destacarPrims = selEnt && !ehBlocoEnt;
    let totalPtsEnt = 0;
    if (selEnt) for (const pr0 of ent.prims || []) if (pr0.t === "poly") totalPtsEnt += (pr0.pts || []).length;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    const expand = (x, y) => {
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
    };
    for (let pi = 0; pi < (ent.prims || []).length; pi++) {
      const pr = ent.prims[pi];
      const cor = destacarPrims ? "#ffe066" : corAciAdaptativa(pr.aci != null ? pr.aci : 7, cl);
      const lw = destacarPrims ? 2.4 : (donoSel ? 1.9 : 1.15);
      if (pr.t === "poly") {
        const pts = pr.pts || [];
        if (pts.length < 2) continue;
        ctx.beginPath();
        let px1 = null, py1 = null, sx0 = 0, sy0 = 0, sxl = 0, syl = 0;
        for (let k = 0; k < pts.length; k++) {
          let oxp = offX, oyp = offY;
          if (ehGuiaAnot) {
            const anc = pontoAncoradoGuia(pts[k][0], pts[k][1], dono);
            if (anc) { oxp = anc[0] - pts[k][0]; oyp = anc[1] - pts[k][1]; }
            else { oxp = offX; oyp = offY; }
          }
          const sp = w2s(pts[k][0] + oxp, pts[k][1] + oyp);
          expand(sp[0], sp[1]);
          if (k === 0) { ctx.moveTo(sp[0], sp[1]); sx0 = sp[0]; sy0 = sp[1]; }
          else {
            ctx.lineTo(sp[0], sp[1]);
            if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "seg", x1: px1, y1: py1, x2: sp[0], y2: sp[1] });
          }
          px1 = sp[0]; py1 = sp[1]; sxl = sp[0]; syl = sp[1];
        }
        if (pr.closed) {
          ctx.closePath();
          if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "seg", x1: sxl, y1: syl, x2: sx0, y2: sy0 });
        }
        if (pr.fill) {
          ctx.fillStyle = cor;
          ctx.globalAlpha = 0.9;
          ctx.fill();
          ctx.globalAlpha = 1;
        } else {
          ctx.strokeStyle = cor;
          ctx.lineWidth = lw;
          ctx.setLineDash(dashDeLt(pr.lt));
          if (destacarPrims || donoSel) { ctx.save(); ctx.shadowColor = "#ffe066"; ctx.shadowBlur = destacarPrims ? 12 : 8; }
          ctx.stroke();
          if (destacarPrims || donoSel) ctx.restore();
          ctx.setLineDash([]);
        }
      } else if (pr.t === "circle") {
        const [cx, cy] = w2s(pr.c[0] + offX, pr.c[1] + offY);
        const rp = Math.max(0.3, pr.r * S.view.scale);
        ctx.beginPath();
        ctx.arc(cx, cy, rp, 0, Math.PI * 2);
        expand(cx - rp, cy - rp); expand(cx + rp, cy + rp);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "circle", cx, cy, r: Math.max(5, rp), fill: !!pr.fill });
        if (pr.fill) { ctx.fillStyle = cor; ctx.fill(); }
        ctx.strokeStyle = cor;
        ctx.lineWidth = lw;
        ctx.setLineDash(dashDeLt(pr.lt));
        if (destacarPrims || donoSel) { ctx.save(); ctx.shadowColor = "#ffe066"; ctx.shadowBlur = destacarPrims ? 12 : 8; }
        ctx.stroke();
        if (destacarPrims || donoSel) ctx.restore();
        ctx.setLineDash([]);
      } else if (pr.t === "point") {
        const [cx, cy] = w2s(pr.p[0] + offX, pr.p[1] + offY);
        expand(cx, cy);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: cx - 7, y1: cy - 7, x2: cx + 7, y2: cy + 7 });
        ctx.fillStyle = cor;
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
      } else if (pr.t === "text") {
        const box = bboxTextoScreen(pr, offX, offY);
        expand(box.x1, box.y1); expand(box.x2, box.y2);
        if (vinc) S.picks.anotDxf.push({ dono: alvoDoDono(dono), tipo: "rect", x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2 });
        desenharTextoMundo(ctx, pr.txt, pr.p[0] + offX, pr.p[1] + offY, pr.h, cor, {
          rot: pr.rot, halign: pr.halign, valign: pr.valign,
        });
      }
    }
    if (editavel && !vinc && Number.isFinite(minx)) {
      S.picks.entidades.push({ escopo: "desenho", entIdx: ei, x1: minx - 5, y1: miny - 5, x2: maxx + 5, y2: maxy + 5 });
    }
    if (selEnt && ehBlocoEnt && Number.isFinite(minx)) {
      ctx.save();
      ctx.strokeStyle = "#ffe066";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(minx - 4, miny - 4, (maxx - minx) + 8, (maxy - miny) + 8);
      ctx.restore();
    }
    if (selEnt) {
      const gripUnico = ehBlocoEnt || totalPtsEnt > 80;
      if (gripUnico) {
        const gp = (ehBlocoEnt && Array.isArray(ent.insercao))
          ? [ent.insercao[0], ent.insercao[1]]
          : (centroEntidadeMundo(ent) || [0, 0]);
        const sp = w2s(gp[0], gp[1]);
        S.picks.grips.push({
          escopo: "desenho", entIdx: ei, primIdx: -1, ptIdx: -1,
          kind: ehBlocoEnt ? "block" : "mid", x: sp[0], y: sp[1], wx: gp[0], wy: gp[1],
        });
      } else {
        for (let pi = 0; pi < (ent.prims || []).length; pi++) {
          const pr = ent.prims[pi];
          if (pr.t === "poly") {
            const pts = pr.pts || [];
            const idxs = pts.length <= 30 ? pts.map((_, k) => k) : [0, Math.floor(pts.length / 2), pts.length - 1];
            for (const k of idxs) {
              const sp = w2s(pts[k][0], pts[k][1]);
              S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: k, kind: "vert", x: sp[0], y: sp[1], wx: pts[k][0], wy: pts[k][1] });
            }
            if (pts.length === 2) {
              const mxw = (pts[0][0] + pts[1][0]) / 2, myw = (pts[0][1] + pts[1][1]) / 2;
              const sp = w2s(mxw, myw);
              S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "mid", x: sp[0], y: sp[1], wx: mxw, wy: myw });
            }
          } else if (pr.t === "circle") {
            const sp = w2s(pr.c[0], pr.c[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "center", x: sp[0], y: sp[1], wx: pr.c[0], wy: pr.c[1] });
            const sp2 = w2s(pr.c[0] + pr.r, pr.c[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "radius", x: sp2[0], y: sp2[1], wx: pr.c[0] + pr.r, wy: pr.c[1] });
          } else if (pr.t === "point") {
            const sp = w2s(pr.p[0], pr.p[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "point", x: sp[0], y: sp[1], wx: pr.p[0], wy: pr.p[1] });
          } else if (pr.t === "text") {
            const sp = w2s(pr.p[0], pr.p[1]);
            S.picks.grips.push({ escopo: "desenho", entIdx: ei, primIdx: pi, ptIdx: -1, kind: "text", x: sp[0], y: sp[1], wx: pr.p[0], wy: pr.p[1] });
          }
        }
      }
    }
  }
  ctx.restore();
}

function desenharArruamento(ctx) {
  const arr = S.projeto && S.projeto.arruamento;
  if (!arr || (S.editor.filtros && S.editor.filtros.arruamento)) return;
  const cl = fundoClaro();
  const cor = corAciAdaptativa(7, cl);
  const corNome = corAciAdaptativa(8, cl);
  ctx.save();
  ctx.strokeStyle = cor;
  ctx.lineWidth = 1.15;
  for (const pts of arr.polylines || []) {
    if (!pts || pts.length < 2) continue;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const sp = w2s(pts[i][0], pts[i][1]);
      if (i === 0) ctx.moveTo(sp[0], sp[1]); else ctx.lineTo(sp[0], sp[1]);
    }
    ctx.closePath();
    ctx.stroke();
  }
  for (const nm of arr.nomes || []) {
    desenharTextoMundo(ctx, nm.texto, nm.x, nm.y, nm.h || 2.5, corNome, { rot: nm.rot || 0, halign: "center", valign: "middle" });
  }
  ctx.restore();
}

function desenharDesenhoDxf(ctx) {
  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(ctx, S.projeto ? S.projeto.desenho : [], true);
  }
  for (const bg of S.editor.desenhoExtra || []) desenharEntidadesDxf(ctx, bg.desenho || [], false);
  desenharArruamento(ctx);
}

function desenharAnotacaoPostePadrao(ctx, p, bloco, sel, hov) {
  if (p.anotacaoOriginal) return;
  const bb = (bloco && bloco.bbox) || [-2, -1.75, 2, 1.75];
  const an = anotacaoPoste(p, {
    x: p.x, y: p.y, rotacao: p.rotacao || 0,
    semiLargura: (bb[2] - bb[0]) / 2, semiAltura: (bb[3] - bb[1]) / 2,
    pos: p.anotacaoPos || null,
  });
  const box = bboxAnotacao(an);
  if (box && S.picks && S.picks.anotacoes) {
    const s1 = w2s(box.x1, box.y2), s2 = w2s(box.x2, box.y1);
    const c = w2s((an.centro ? an.centro[0] : p.x), (an.centro ? an.centro[1] : p.y));
    S.picks.anotacoes.push({
      numero: p.numero, cx: c[0], cy: c[1],
      x1: Math.min(s1[0], s2[0]) - 3, y1: Math.min(s1[1], s2[1]) - 3,
      x2: Math.max(s1[0], s2[0]) + 3, y2: Math.max(s1[1], s2[1]) + 3,
    });
  }
  const arrastandoEsta = !!(S.editor.arrastandoAnot && S.editor.arrastandoAnot.numero === p.numero);
  const fontPx = ANOT.alturaTexto * S.view.scale;
  if (!sel && !hov && !arrastandoEsta && fontPx < 4.2) return;
  const cl = fundoClaro();
  const cor7 = corAciAdaptativa(7, cl);
  const cor5 = corAciAdaptativa(5, cl);
  const cor1 = corAciAdaptativa(1, cl);
  const altPx = Math.min(60, Math.max(fontPx, (sel || hov || arrastandoEsta) ? 8 : 0));
  if (an.bolha) {
    const bl = an.bolha;
    const [sl, st] = w2s(bl.esquerda, bl.topo);
    const [sr, sb] = w2s(bl.direita, bl.base);
    caminhoArredondado(ctx, sl, st, sr - sl, sb - st, Math.max(1, bl.raio * S.view.scale));
    ctx.save();
    ctx.strokeStyle = cor7;
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.restore();
  }
  const linha = (x1, y1, x2, y2, cor, lw) => {
    const a = w2s(x1, y1), b = w2s(x2, y2);
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.restore();
  };
  if (an.guia) linha(an.guia.x1, an.guia.y1, an.guia.x2, an.guia.y2, cor7, 1.25);
  if (an.divisor) linha(an.divisor.x1, an.divisor.y1, an.divisor.x2, an.divisor.y2, cor7, 1.25);
  if (an.sublinhado) linha(an.sublinhado.x1, an.sublinhado.y1, an.sublinhado.x2, an.sublinhado.y2, cor7, 1.1);
  for (const rk of an.riscos) linha(rk.x1, rk.y1, rk.x2, rk.y2, cor1, 1.3);
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const ln of an.linhas) {
    const [sx, sy] = w2s(ln.x, ln.y);
    ctx.font = (ln.riscado ? "600 " : "600 ") + altPx.toFixed(1) + "px " + FONT_UI;
    ctx.fillStyle = ln.cor === 5 ? cor5 : (ln.cor === 3 ? corAciAdaptativa(3, cl) : cor7);
    ctx.fillText(ln.texto, sx, sy);
  }
  if (an.rotulo) {
    const [sx, sy] = w2s(an.rotulo.x, an.rotulo.y);
    ctx.font = "700 " + altPx.toFixed(1) + "px " + FONT_UI;
    ctx.textBaseline = "bottom";
    ctx.fillStyle = an.rotulo.cor === 5 ? cor5 : cor7;
    ctx.fillText(an.rotulo.texto, sx, sy);
  }
  ctx.restore();
}

function desenharAnotacaoCabo(ctx, t, ini, fim, sel, hov, info, idxTrecho) {
  const an = anotacaoCabo(t, Object.assign({ ini, fim }, info || {}, { pos: t.anotacaoPos || null }));
  if (!an) return;
  const idx = idxTrecho != null ? idxTrecho : S.projeto.trechos.indexOf(t);
  if (S.picks && S.picks.anotCabo) {
    for (const el of an.elementos || []) {
      const sp = w2s(el.x, el.y);
      const hpx = Math.max(8, (el.h || ANOT_CABO.alturaTexto) * S.view.scale);
      const wpx = Math.max(8, String(el.texto || "").length * (el.h || ANOT_CABO.alturaTexto) * 0.62 * S.view.scale);
      S.picks.anotCabo.push({ idx, x1: sp[0] - wpx / 2 - 4, y1: sp[1] - hpx / 2 - 4, x2: sp[0] + wpx / 2 + 4, y2: sp[1] + hpx / 2 + 4 });
    }
    if (an.bolha) {
      const p1 = w2s(an.bolha.x1, an.bolha.y2), p2 = w2s(an.bolha.x2, an.bolha.y1);
      S.picks.anotCabo.push({ idx, x1: Math.min(p1[0], p2[0]) - 4, y1: Math.min(p1[1], p2[1]) - 4, x2: Math.max(p1[0], p2[0]) + 4, y2: Math.max(p1[1], p2[1]) + 4 });
    }
  }
  const fontPx = ANOT_CABO.alturaTexto * S.view.scale;
  if (!sel && !hov && fontPx < 4.2) return;
  const altPx = Math.min(60, Math.max(fontPx, sel || hov ? 8 : 0));
  const cl = fundoClaro();
  const cor7 = corAciAdaptativa(7, cl);
  const cor1 = corAciAdaptativa(1, cl);
  const destaque = sel ? (cl ? "#9a6700" : "#fff3b0") : hov ? (cl ? "#075985" : "#cfe9ff") : null;
  const linha = (x1, y1, x2, y2, cor, lw) => {
    const a = w2s(x1, y1), b = w2s(x2, y2);
    ctx.save();
    ctx.strokeStyle = cor;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.restore();
  };
  if (an.guia) linha(an.guia.x1, an.guia.y1, an.guia.x2, an.guia.y2, cor7, 1.1);
  if (an.bolha) {
    const bl = an.bolha;
    const [sl, st] = w2s(bl.x1, bl.y2);
    const [sr, sb] = w2s(bl.x2, bl.y1);
    caminhoArredondado(ctx, sl, st, sr - sl, sb - st, Math.max(1, bl.raio * S.view.scale));
    ctx.save();
    ctx.strokeStyle = destaque || cor7;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }
  for (const rk of an.riscos || []) linha(rk.x1, rk.y1, rk.x2, rk.y2, cor1, 1.35);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = (sel ? "700 " : "600 ") + altPx.toFixed(1) + "px " + FONT_UI;
  ctx.fillStyle = destaque || cor7;
  for (const el of an.elementos) {
    const sp = w2s(el.x, el.y);
    ctx.fillText(el.texto, sp[0], sp[1]);
  }
  ctx.restore();
}

function desenharGrips(ctx) {
  const grips = (S.picks && S.picks.grips) || [];
  if (!grips.length) return;
  ctx.save();
  ctx.lineWidth = 1.2;
  for (const g of grips) {
    ctx.fillStyle = g.kind === "mid" ? "#38bdf8" : (g.kind === "radius" || g.kind === "center" ? "#4ade80" : "#ffe066");
    ctx.strokeStyle = "#0b1220";
    ctx.beginPath();
    ctx.rect(g.x - 4.5, g.y - 4.5, 9, 9);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function desenharTextosLivres(ctx) {
  const textos = (S.projeto && S.projeto.textos) || [];
  const cl = fundoClaro();
  for (let i = 0; i < textos.length; i++) {
    const t = textos[i];
    const h = Math.max(0.01, Number(t.h) || 2.5);
    const altPx = h * S.view.scale;
    const [sx, sy] = w2s(t.x, t.y);
    const linhas = String(t.texto || "").split(/\r?\n/);
    const rotDeg = Number(t.rot) || 0;
    let maxW = 0;
    const lh = Math.max(3, altPx) * 1.25;
    if (altPx >= 3 || S.editor.textoSelecionado === i) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(-(rotDeg * Math.PI) / 180);
      ctx.font = "600 " + Math.max(3, altPx).toFixed(1) + "px " + FONT_UI;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = corAciAdaptativa(Number(t.cor) || 7, cl);
      for (let k = 0; k < linhas.length; k++) {
        const ln = linhas[k];
        const w = ctx.measureText(ln).width;
        if (w > maxW) maxW = w;
        ctx.fillText(ln, 0, (k - (linhas.length - 1) / 2) * lh);
      }
      if (S.editor.textoSelecionado === i) {
        ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
        ctx.strokeRect(-maxW / 2 - 4, -(linhas.length * lh) / 2 - 4, maxW + 8, linhas.length * lh + 8);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
    // caixa aproximada para selecao mesmo com zoom distante (medida em px na escala atual)
    const wPx = Math.max(8, String(t.texto || " ").length * h * 0.62 * S.view.scale);
    const hPx = Math.max(8, linhas.length * h * 1.25 * S.view.scale);
    if (S.picks && S.picks.textos) S.picks.textos.push({
      idx: i, x: sx, y: sy, halfW: wPx / 2 + 3, halfH: hPx / 2 + 3, rot: (rotDeg * Math.PI) / 180,
    });
  }
}

function assinaturaFundo() {
  const e = S.editor;
  const sel = e.dxfSel ? (e.dxfSel.escopo + ":" + e.dxfSel.entIdx) : "";
  const layers = Array.from(e.layersOcultas || []).sort().join("|");
  const filtros = JSON.stringify(e.filtros || {});
  return [
    S.view.scale, S.view.ox, S.view.oy, fundoClaro(),
    S.mapa.on, S.mapa.fonte, S.mapa.opacidade,
    S.mapa.baseOn, S.mapa.baseOpacidade, S.mapa.baseRevisao || "",
    e.mostrarDesenho, layers, filtros, sel,
    e.desenhoExtra ? e.desenhoExtra.length : 0,
    S._projToken || 0, S.projeto ? (S.projeto._desenhoRev || 0) : 0,
    S.tiles ? (S.tiles.rev || 0) : 0,
  ].join("\u0001");
}

function desenharFundo(bctx, cl) {
  const c = S.canvas;
  bctx.fillStyle = cl ? "#f3f4f2" : "#080d14";
  bctx.fillRect(0, 0, c.w, c.h);
  if (S.projeto) desenharMapa(bctx, S.projeto, S.view, c.w, c.h, S.mapa, S.tiles);
  desenharBaseFundo(bctx);

  const w0 = s2w(0, c.h), w1 = s2w(c.w, 0);
  const passo = niceStep(110 / S.view.scale);
  bctx.lineWidth = 1;
  bctx.strokeStyle = S.mapa.on
    ? (cl ? "rgba(15,23,42,0.05)" : "rgba(148,163,184,0.03)")
    : (cl ? "rgba(15,23,42,0.07)" : "rgba(148,163,184,0.055)");
  bctx.beginPath();
  const startX = Math.floor(Math.min(w0[0], w1[0]) / passo) * passo;
  const endX = Math.max(w0[0], w1[0]);
  const startY = Math.floor(Math.min(w0[1], w1[1]) / passo) * passo;
  const endY = Math.max(w0[1], w1[1]);
  let guard = 0;
  for (let x = startX; x <= endX && guard < 400; x += passo, guard++) {
    const sx = w2s(x, 0)[0];
    bctx.moveTo(Math.round(sx) + 0.5, 0); bctx.lineTo(Math.round(sx) + 0.5, c.h);
  }
  guard = 0;
  for (let y = startY; y <= endY && guard < 400; y += passo, guard++) {
    const sy = w2s(0, y)[1];
    bctx.moveTo(0, Math.round(sy) + 0.5); bctx.lineTo(c.w, Math.round(sy) + 0.5);
  }
  bctx.stroke();

  if (!S.projeto) return;
  S.picks.entidades = [];
  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(bctx, S.projeto.desenho, true, "fundo");
  }
  for (const bg of S.editor.desenhoExtra || []) {
    desenharEntidadesDxf(bctx, bg.desenho || [], false, "fundo");
  }
  desenharArruamento(bctx);
}

function desenharOverlay(ctx, cl) {
  if (!S.projeto) return;
  S.picks.postes = [];
  S.picks.removidos = [];
  S.picks.cabos = [];
  S.picks.anotacoes = [];
  S.picks.anotCabo = [];
  S.picks.anotDxf = [];
  S.picks.grips = [];
  S.picks.textos = [];
  atualizarVinculos();

  if (S.editor.mostrarDesenho !== false) {
    desenharEntidadesDxf(ctx, S.projeto.desenho, true, "overlay");
  }

  const infoCabos = contextoAnotacoesCabos(S.projeto.trechos);
  for (let ti = 0; ti < S.projeto.trechos.length; ti++) {
    const t = S.projeto.trechos[ti];
    const pts = pontosTrecho(t);
    if (!pts) continue;
    const infoCabo = infoCabos.get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
    const dxw = pts[1][0] - pts[0][0], dyw = pts[1][1] - pts[0][1];
    const compw = Math.hypot(dxw, dyw) || 1;
    const idxLinha = Number(infoCabo.indice) || 0;
    const desloc = idxLinha * 0.35;
    const nxw = t.rede === "MT" ? -dyw / compw : dyw / compw;
    const nyw = t.rede === "MT" ? dxw / compw : -dxw / compw;
    const wA = [pts[0][0] + nxw * desloc, pts[0][1] + nyw * desloc];
    const wB = [pts[1][0] + nxw * desloc, pts[1][1] + nyw * desloc];
    const a = w2s(wA[0], wA[1]), b = w2s(wB[0], wB[1]);
    const sel = estaSelecionadoTrecho(ti);
    const hov = S.hover && S.hover.tipo === "trecho" && S.hover.idx === ti;
    let cor = t.rede === "MT" ? corAciAdaptativa(1, cl) : corAciAdaptativa(3, cl);
    if (sel) cor = "#ffe066";
    const instalando = t.operacao === "Instalando" || t.operacao === "Substituindo";
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = cor;
    ctx.lineWidth = sel ? 4.4 : (hov ? 3.2 : 2.2);
    if (sel || hov) { ctx.shadowColor = cor; ctx.shadowBlur = sel ? 16 : 8; }
    ctx.setLineDash(instalando ? [7, 5] : []);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.restore();
    S.picks.cabos.push({ idx: ti, x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
    if (!t.anotacaoOriginal) {
      desenharAnotacaoCabo(ctx, t, pts[0], pts[1], sel, hov, infoCabo, ti);
    }
  }

  for (const p of S.projeto.postes) {
    if (!estaSelecionadoPoste(p.numero)) desenharPoste(ctx, p);
  }
  for (const p of S.projeto.postes) {
    if (estaSelecionadoPoste(p.numero)) desenharPoste(ctx, p);
  }

  desenharTextosLivres(ctx);

  const pend = S.editor.pendenteCabo;
  if (pend && S.editor.mouseMundo) {
    const p0 = acharPoste(pend.numero);
    const pp = p0 ? w2s(p0.x, p0.y) : null;
    const pm = w2s(S.editor.mouseMundo[0], S.editor.mouseMundo[1]);
    if (pp) {
      ctx.save();
      ctx.strokeStyle = pend.rede === "MT" ? "#ff6b6b" : "#4ade80";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pp[0], pp[1]);
      if (S.editor.orto) {
        if (Math.abs(pm[0] - pp[0]) >= Math.abs(pm[1] - pp[1])) ctx.lineTo(pm[0], pp[1]);
        else ctx.lineTo(pp[0], pm[1]);
      } else ctx.lineTo(pm[0], pm[1]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffe066";
      ctx.beginPath(); ctx.arc(pp[0], pp[1], 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  desenharGrips(ctx);

  const mq = S.editor.marquee;
  if (mq) {
    const x = Math.min(mq.x1, mq.x2), y = Math.min(mq.y1, mq.y2);
    const w = Math.abs(mq.x2 - mq.x1), h = Math.abs(mq.y2 - mq.y1);
    ctx.save();
    ctx.fillStyle = mq.x2 >= mq.x1 ? "rgba(56,189,248,0.12)" : "rgba(74,222,128,0.12)";
    ctx.strokeStyle = mq.x2 >= mq.x1 ? "#38bdf8" : "#4ade80";
    ctx.lineWidth = 1;
    ctx.setLineDash(mq.x2 >= mq.x1 ? [] : [5, 4]);
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    ctx.restore();
  }
}

function draw() {
  const cv = $("#epCanvas");
  const c = S.canvas;
  if (!cv || !c.w || !c.h) return;
  const ctx = cv.getContext("2d");
  const cl = fundoClaro();

  const key = assinaturaFundo();
  const bw = Math.round(c.w * c.dpr), bh = Math.round(c.h * c.dpr);
  if (!S.bgCanvas || S._bgKey !== key || S.bgCanvas.width !== bw || S.bgCanvas.height !== bh) {
    if (!S.bgCanvas) S.bgCanvas = document.createElement("canvas");
    S.bgCanvas.width = bw;
    S.bgCanvas.height = bh;
    const bctx = S.bgCanvas.getContext("2d");
    bctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
    bctx.clearRect(0, 0, c.w, c.h);
    desenharFundo(bctx, cl);
    S._bgKey = key;
  }

  ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);
  ctx.clearRect(0, 0, c.w, c.h);
  ctx.drawImage(S.bgCanvas, 0, 0, c.w, c.h);
  desenharOverlay(ctx, cl);
}

/* ------------------------------------------------------------- interacao -- */
function distPontoSegmento(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function pickTextoAt(sx, sy) {
  const lista = (S.picks && S.picks.textos) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const t = lista[i];
    const dx = sx - t.x, dy = sy - t.y;
    const th = -t.rot;
    const lx = dx * Math.cos(th) - dy * Math.sin(th);
    const ly = dx * Math.sin(th) + dy * Math.cos(th);
    if (Math.abs(lx) <= t.halfW && Math.abs(ly) <= t.halfH) return { idx: t.idx };
  }
  return null;
}
function pickAnotacaoDireta(sx, sy) {
  const lista = (S.picks && S.picks.anotacoes) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const a = lista[i];
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return a;
  }
  return null;
}
function pickBlocoPosteAt(sx, sy) {
  let melhor = null, melhorD = Infinity;
  for (const p of S.picks.postes || []) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d <= (p.r || 11) && d < melhorD) { melhorD = d; melhor = p; }
  }
  return melhor;
}
function pickAnotacaoDxfAt(sx, sy) {
  const lista = (S.picks && S.picks.anotDxf) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const h = lista[i];
    if (h.tipo === "rect") {
      if (sx >= h.x1 && sx <= h.x2 && sy >= h.y1 && sy <= h.y2) return h.dono;
    } else if (h.tipo === "seg") {
      if (distPontoSegmento(sx, sy, h.x1, h.y1, h.x2, h.y2) <= 5) return h.dono;
    } else if (h.tipo === "circle") {
      const d = Math.hypot(sx - h.cx, sy - h.cy);
      if (d <= h.r + 4 && (h.fill || Math.abs(d - h.r) <= 5)) return h.dono;
    }
  }
  return null;
}
function pickAnotCaboAt(sx, sy) {
  const lista = (S.picks && S.picks.anotCabo) || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const r = lista[i];
    if (sx >= r.x1 && sx <= r.x2 && sy >= r.y1 && sy <= r.y2) return { tipo: "trecho", idx: r.idx };
  }
  return null;
}
function pickGripAt(sx, sy) {
  const lista = (S.picks && S.picks.grips) || [];
  let melhor = null, melhorD = 9;
  for (const g of lista) {
    const d = Math.hypot(g.x - sx, g.y - sy);
    if (d <= melhorD) { melhorD = d; melhor = g; }
  }
  return melhor;
}
function primAcertaPonto(pr, sx, sy, tol) {
  if (pr.t === "poly") {
    const pts = pr.pts || [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = w2s(pts[i][0], pts[i][1]), b = w2s(pts[i + 1][0], pts[i + 1][1]);
      if (distPontoSegmento(sx, sy, a[0], a[1], b[0], b[1]) <= tol) return true;
    }
    if (pr.closed && pts.length > 2) {
      const a = w2s(pts[pts.length - 1][0], pts[pts.length - 1][1]), b = w2s(pts[0][0], pts[0][1]);
      if (distPontoSegmento(sx, sy, a[0], a[1], b[0], b[1]) <= tol) return true;
    }
    if (pr.fill) {
      let dentro = false;
      const scr = pts.map((q) => w2s(q[0], q[1]));
      for (let i = 0, j = scr.length - 1; i < scr.length; j = i++) {
        if (((scr[i][1] > sy) !== (scr[j][1] > sy)) &&
          (sx < ((scr[j][0] - scr[i][0]) * (sy - scr[i][1])) / (scr[j][1] - scr[i][1] || 1e-9) + scr[i][0])) dentro = !dentro;
      }
      if (dentro) return true;
    }
    return false;
  }
  if (pr.t === "circle") {
    const c = w2s(pr.c[0], pr.c[1]);
    const r = pr.r * S.view.scale;
    const d = Math.hypot(sx - c[0], sy - c[1]);
    if (pr.fill && d <= r) return true;
    return Math.abs(d - r) <= tol;
  }
  if (pr.t === "point") {
    const p = w2s(pr.p[0], pr.p[1]);
    return Math.hypot(sx - p[0], sy - p[1]) <= tol + 2;
  }
  if (pr.t === "text") {
    const box = bboxTextoScreen(pr);
    return sx >= box.x1 && sx <= box.x2 && sy >= box.y1 && sy <= box.y2;
  }
  return false;
}
function pickEntidadeDxfAt(sx, sy) {
  if (!S.projeto || S.editor.mostrarDesenho === false) return null;
  const lista = (S.picks && S.picks.entidades) || [];
  const arr = S.projeto.desenho || [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = lista.length - 1; i >= 0; i--) {
      const r = lista[i];
      if (sx < r.x1 || sx > r.x2 || sy < r.y1 || sy > r.y2) continue;
      const ent = arr[r.entIdx];
      if (!ent || ent.vinculoProjeto) continue;
      const temTexto = (ent.prims || []).some((pr) => pr.t === "text");
      if ((pass === 0) !== temTexto) continue;
      for (const pr of ent.prims || []) {
        if (pass === 0 && pr.t !== "text") continue;
        if (primAcertaPonto(pr, sx, sy, 6)) return { tipo: "dxf", escopo: "desenho", entIdx: r.entIdx };
      }
    }
  }
  return null;
}
function clonarEntidade(ent) { return typeof structuredClone === "function" ? structuredClone(ent) : JSON.parse(JSON.stringify(ent)); }
function transladarEntidade(ent, dx, dy) {
  for (const pr of ent.prims || []) {
    if (pr.t === "poly") for (const q of pr.pts || []) { q[0] += dx; q[1] += dy; }
    else if (pr.t === "circle") { pr.c[0] += dx; pr.c[1] += dy; }
    else if (pr.t === "point" || pr.t === "text") { pr.p[0] += dx; pr.p[1] += dy; }
  }
  if (Array.isArray(ent.insercao)) { ent.insercao[0] += dx; ent.insercao[1] += dy; }
  return ent;
}
function substituirEntidadeDxf(escopo, entIdx, novo) {
  if (escopo !== "desenho" || !S.projeto) return false;
  if (!S.projeto.desenho || entIdx < 0 || entIdx >= S.projeto.desenho.length) return false;
  S.projeto.desenho[entIdx] = novo;
  S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
  return true;
}
function aplicarGripEntidade(orig, grip, alvo) {
  const novo = clonarEntidade(orig);
  const pr = (novo.prims || [])[grip.primIdx];
  if (!pr) return transladarEntidade(novo, alvo[0] - grip.wx, alvo[1] - grip.wy);
  if (grip.kind === "vert" && pr.t === "poly" && pr.pts && pr.pts[grip.ptIdx]) {
    pr.pts[grip.ptIdx] = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else if (grip.kind === "center" && pr.t === "circle") {
    pr.c = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else if (grip.kind === "radius" && pr.t === "circle") {
    pr.r = Math.max(0.01, Math.round(Math.hypot(alvo[0] - pr.c[0], alvo[1] - pr.c[1]) * 100) / 100);
  } else if ((grip.kind === "text" || grip.kind === "point") && (pr.t === "text" || pr.t === "point")) {
    pr.p = [Math.round(alvo[0] * 100) / 100, Math.round(alvo[1] * 100) / 100];
  } else {
    return transladarEntidade(novo, alvo[0] - grip.wx, alvo[1] - grip.wy);
  }
  return novo;
}

function pick(sx, sy) {
  const txt = pickTextoAt(sx, sy);
  if (txt) return { tipo: "texto", idx: txt.idx };
  const anDxf = pickAnotacaoDxfAt(sx, sy);
  if (anDxf) return anDxf;
  let melhor = null, melhorD = Infinity;
  for (const p of S.picks.postes) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    const lim = p.r || 11;
    if (d <= lim && d < melhorD) { melhorD = d; melhor = { tipo: "poste", numero: p.numero }; }
  }
  for (const r of S.picks.removidos || []) {
    const d = Math.hypot(r.x - sx, r.y - sy);
    if (d <= (r.r || 11) && d < melhorD) { melhorD = d; melhor = { tipo: "posteRemovido", numero: r.numero }; }
  }
  if (melhor) return melhor;
  for (const a of S.picks.anotacoes || []) {
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return { tipo: "poste", numero: a.numero };
  }
  const anCabo = pickAnotCaboAt(sx, sy);
  if (anCabo) return anCabo;
  melhorD = 7.5;
  for (const c of S.picks.cabos) {
    const d = distPontoSegmento(sx, sy, c.x1, c.y1, c.x2, c.y2);
    if (d < melhorD) { melhorD = d; melhor = { tipo: "trecho", idx: c.idx }; }
  }
  if (melhor) return melhor;
  return pickEntidadeDxfAt(sx, sy);
}
function pickAnotacao(sx, sy) {
  const lista = S.picks.anotacoes || [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const a = lista[i];
    if (sx >= a.x1 && sx <= a.x2 && sy >= a.y1 && sy <= a.y2) return a;
  }
  let melhor = null, melhorD = 30;
  for (const p of S.picks.postes || []) {
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < melhorD) { melhorD = d; melhor = p; }
  }
  return melhor ? { numero: melhor.numero, cx: melhor.x, cy: melhor.y, fallback: true } : null;
}
function posMouse(ev) {
  const rect = $("#epCanvas").getBoundingClientRect();
  return [ev.clientX - rect.left, ev.clientY - rect.top];
}
function agendarDraw() {
  if (S.raf) return;
  S.raf = requestAnimationFrame(() => { S.raf = null; draw(); });
}

function cursorFerramenta() {
  const f = S.editor.ferramenta;
  if (f === "poste" || f === "cabo-mt" || f === "cabo-bt" || f === "dividir" || f === "aparar" || f === "estender") return "crosshair";
  if (f === "texto") return "text";
  if (f === "mover" || f === "anotacao") return "move";
  return "grab";
}
function pontoEmRect(x, y, r) {
  return x >= Math.min(r.x1, r.x2) && x <= Math.max(r.x1, r.x2) && y >= Math.min(r.y1, r.y2) && y <= Math.max(r.y1, r.y2);
}
function segInterceptaRect(x1, y1, x2, y2, r) {
  if (pontoEmRect(x1, y1, r) || pontoEmRect(x2, y2, r)) return true;
  const X1 = Math.min(r.x1, r.x2), X2 = Math.max(r.x1, r.x2);
  const Y1 = Math.min(r.y1, r.y2), Y2 = Math.max(r.y1, r.y2);
  const segs = [[X1, Y1, X2, Y1], [X2, Y1, X2, Y2], [X2, Y2, X1, Y2], [X1, Y2, X1, Y1]];
  for (const [sx1, sy1, sx2, sy2] of segs) {
    if (segInterceptaSeg(x1, y1, x2, y2, sx1, sy1, sx2, sy2)) return true;
  }
  return false;
}
function segInterceptaSeg(x1, y1, x2, y2, x3, y3, x4, y4) {
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
function selecionarPorArea(m) {
  if (!S.projeto) return;
  const contencao = m.x2 >= m.x1;
  const itens = m.aditivo ? new Map(itensSelecionados().map((it) => [chaveItem(it), it])) : new Map();
  for (const p of S.projeto.postes) {
    const sp = w2s(p.x, p.y);
    if (pontoEmRect(sp[0], sp[1], m)) itens.set(editor.chavePoste(p.numero), { tipo: "poste", numero: p.numero });
  }
  for (let i = 0; i < S.projeto.trechos.length; i++) {
    const pts = pontosTrecho(S.projeto.trechos[i]);
    if (!pts) continue;
    const a = w2s(pts[0][0], pts[0][1]), b = w2s(pts[1][0], pts[1][1]);
    const dentro = pontoEmRect(a[0], a[1], m) && pontoEmRect(b[0], b[1], m);
    const pega = contencao ? dentro : segInterceptaRect(a[0], a[1], b[0], b[1], m);
    if (pega) itens.set(editor.chaveTrecho(i), { tipo: "trecho", idx: i });
  }
  definirSelecao(Array.from(itens.values()), null);
}

function iniciarArrastoAnotacaoPoste(pp, mundo) {
  if (!pp) return;
  const ed = S.editor;
  editor.iniciarTransacao();
  let centro = null, offset0 = null;
  if (pp.anotacaoOriginal) {
    // Preserva o desenho original da anotacao: apenas translada por anotacaoOffset.
    if (!Array.isArray(pp.anotacaoPos) || pp.anotacaoPos.length !== 2) {
      if (!Array.isArray(pp.anotacaoPos) || !Number.isFinite(Number(pp.anotacaoPos[0]))) pp.anotacaoPos = [pp.x, pp.y];
    }
    if (!Array.isArray(pp.anotacaoOffset) || pp.anotacaoOffset.length !== 2) pp.anotacaoOffset = [0, 0];
    centro = [Number(pp.anotacaoPos[0]), Number(pp.anotacaoPos[1])];
    offset0 = [Number(pp.anotacaoOffset[0]) || 0, Number(pp.anotacaoOffset[1]) || 0];
  } else {
    const bl = geometriaBlocoPoste(pp);
    const bb = (bl && bl.bbox) || [-2, -1.75, 2, 1.75];
    const an = anotacaoPoste(pp, {
      x: pp.x, y: pp.y, rotacao: pp.rotacao || 0,
      semiLargura: (bb[2] - bb[0]) / 2, semiAltura: (bb[3] - bb[1]) / 2,
      pos: pp.anotacaoPos || null,
    });
    centro = an.centro || pp.anotacaoPos || [pp.x, pp.y];
  }
  ed.arrastandoAnot = {
    numero: pp.numero, snapBase: ed.transacao.antes,
    centro0: [centro[0], centro[1]], offset0, inicioMundo: mundo, moveu: false,
  };
  ed.selecionados = new Set([editor.chavePoste(pp.numero)]);
  ed.dxfSel = null;
  S.selecionado = { tipo: "poste", numero: pp.numero };
  atualizarSelecaoListas(); renderSelectionBar();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "move";
  draw();
}
function iniciarArrastoAnotacaoCabo(idx, mundo) {
  const t = acharTrecho(idx);
  if (!t) return;
  const ed = S.editor;
  editor.iniciarTransacao();
  let ancora = Array.isArray(t.anotacaoPos) && Number.isFinite(Number(t.anotacaoPos[0]))
    ? [Number(t.anotacaoPos[0]), Number(t.anotacaoPos[1])] : null;
  let offset0 = null;
  if (t.anotacaoOriginal) {
    if (!ancora) {
      const pts = pontosTrecho(t);
      const info = contextoAnotacoesCabos(S.projeto.trechos).get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
      const an = pts ? anotacaoCabo(t, { ini: pts[0], fim: pts[1], indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt, mostrarMetragem: info.mostrarMetragem }) : null;
      if (an && an.ancora) ancora = [an.ancora[0], an.ancora[1]];
      else if (pts) ancora = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    }
    if (!Array.isArray(t.anotacaoOffset) || t.anotacaoOffset.length !== 2) t.anotacaoOffset = [0, 0];
    offset0 = [Number(t.anotacaoOffset[0]) || 0, Number(t.anotacaoOffset[1]) || 0];
  } else if (!ancora) {
    const pts = pontosTrecho(t);
    const info = contextoAnotacoesCabos(S.projeto.trechos).get(t) || { indice: 0, totalMt: 0, totalBt: 0, mostrarMetragem: true };
    const an = pts ? anotacaoCabo(t, { ini: pts[0], fim: pts[1], indice: info.indice, totalMt: info.totalMt, totalBt: info.totalBt, mostrarMetragem: info.mostrarMetragem }) : null;
    if (an && an.ancora) ancora = [an.ancora[0], an.ancora[1]];
    else if (pts) ancora = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
  }
  if (ancora) t.anotacaoPos = ancora;
  ed.arrastandoAnotCabo = {
    idx, snapBase: ed.transacao.antes, ancora0: ancora ? [ancora[0], ancora[1]] : [0, 0],
    offset0, inicioMundo: mundo, moveu: false,
  };
  ed.selecionados = new Set([editor.chaveTrecho(idx)]);
  ed.dxfSel = null;
  S.selecionado = { tipo: "trecho", idx };
  atualizarSelecaoListas(); renderSelectionBar();
  const cv = $("#epCanvas"); if (cv) cv.style.cursor = "move";
  draw();
}

function ligarCanvas() {
  const cv = $("#epCanvas");
  cv.addEventListener("mousedown", (ev) => {
    const [mx, my] = posMouse(ev);
    if (ev.button === 1 || (ev.button === 0 && S.editor.espaco)) {
      ev.preventDefault();
      S.editor.arrastandoView = { mx, my, ox: S.view.ox, oy: S.view.oy, moved: false };
      cv.classList.add("grabbing");
      return;
    }
    if (ev.button !== 0) return;
    if (S.rot.ativo) { ev.preventDefault(); confirmarRotacao(); return; }
    if (!S.projeto) return;
    const ed = S.editor;
    const mundo = s2w(mx, my);
    if (ed.dxfSel) {
      const grip = pickGripAt(mx, my);
      if (grip) {
        const ent = (S.projeto.desenho || [])[grip.entIdx];
        if (ent) {
          editor.iniciarTransacao();
          ed.arrastandoDxf = { escopo: grip.escopo, entIdx: grip.entIdx, orig: clonarEntidade(ent), inicioMundo: mundo, grip, moveu: false };
          ed.dxfSel = { escopo: grip.escopo, entIdx: grip.entIdx };
          ed.selecionados = new Set(); ed.textoSelecionado = null; S.selecionado = null;
          atualizarSelecaoListas(); renderSelectionBar();
          cv.style.cursor = "move"; draw(); return;
        }
      }
    }
    const hit = pick(mx, my);
    const f = ed.ferramenta;

    if (f === "texto") {
      const sp = editor.snapMundo(mundo);
      modaisApi?.abrirModalTexto(null, [sp.x, sp.y]);
      return;
    }
    if ((f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey) {
      const txtHit = pickTextoAt(mx, my);
      if (txtHit) {
        const tx = S.projeto.textos[txtHit.idx];
        if (tx) {
          ed.dxfSel = null;
          ed.selecionados = new Set();
          S.selecionado = null;
          ed.textoSelecionado = txtHit.idx;
          editor.iniciarTransacao();
          ed.textoDrag = { idx: txtHit.idx, snapBase: ed.transacao.antes, x0: tx.x, y0: tx.y, inicioMundo: mundo, moveu: false };
          atualizarSelecaoListas(); renderSelectionBar();
          draw();
          return;
        }
      }
    }
    const dxfAn = pickAnotacaoDxfAt(mx, my);
    const blocoHit = (dxfAn && dxfAn.tipo === "trecho") ? null : pickBlocoPosteAt(mx, my);
    const anDirectHit = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && pickAnotacaoDireta(mx, my) && !blocoHit;
    const anDxfHit = (f === "select" || f === "mover") && !ev.ctrlKey && !ev.metaKey && dxfAn && !blocoHit;
    if (f === "anotacao" || ((f === "select" || f === "mover") && ev.altKey && dxfAn) || anDxfHit || anDirectHit) {
      if (dxfAn && (f === "anotacao" || ev.altKey || anDxfHit)) {
        if (dxfAn.tipo === "trecho") { iniciarArrastoAnotacaoCabo(dxfAn.idx, mundo); return; }
        if (dxfAn.tipo === "poste") { iniciarArrastoAnotacaoPoste(acharPoste(dxfAn.numero), mundo); return; }
      }
      const hitAn = f === "anotacao" ? pickAnotacao(mx, my) : (anDirectHit || pickAnotacao(mx, my));
      if (!hitAn) { toast.info("Anotação", "Clique na bolha/texto ou perto do poste para mover a anotação."); return; }
      iniciarArrastoAnotacaoPoste(acharPoste(hitAn.numero), mundo);
      return;
    }
    if (f === "poste") {
      const sp = editor.snapMundo(mundo);
      editor.executar("Criar poste", () => {
        const p = editor.criarPosteEditor(sp.x, sp.y);
        if (p) { ed.selecionados = new Set([editor.chavePoste(p.numero)]); S.selecionado = { tipo: "poste", numero: p.numero }; }
      }, editorCtx);
      toast.success("Poste criado", "P" + (S.selecionado ? S.selecionado.numero : "?" ) + " · duplo clique para editar");
      return;
    }
    if (f === "cabo-mt" || f === "cabo-bt") {
      if (!hit || hit.tipo !== "poste") { toast.info("Cabo", "Clique em um poste para iniciar."); return; }
      const rede = f === "cabo-mt" ? "MT" : "BT";
      if (!ed.pendenteCabo) {
        ed.pendenteCabo = { rede, numero: hit.numero };
        if ($("#epHud")) $("#epHud").textContent = `Cabo ${rede}: P${hit.numero} → clique no poste de destino (Esc cancela)`;
        draw();
        return;
      }
      const prim = ed.pendenteCabo.numero;
      ed.pendenteCabo = null;
      if (prim === hit.numero) { toast.info("Cabo", "Escolha outro poste."); draw(); return; }
      editor.executar(`Criar cabo ${rede} P${prim}-P${hit.numero}`, () => {
        const t = editor.criarCaboEditor(rede, prim, hit.numero);
        if (t) {
          const idx = S.projeto.trechos.length - 1;
          ed.selecionados = new Set([editor.chaveTrecho(idx)]);
          S.selecionado = { tipo: "trecho", idx };
        }
      }, editorCtx);
      if (S.selecionado && S.selecionado.tipo === "trecho") modaisApi?.abrirModalCabo(S.selecionado.idx);
      return;
    }
    if (f === "dividir") {
      if (!hit || hit.tipo !== "trecho") { toast.info("Dividir", "Clique em um cabo."); return; }
      const idx = hit.idx;
      const idAntes = acharTrecho(idx)?.id || "";
      const r = editor.executar("Dividir cabo " + idAntes, () => editor.dividirTrecho(idx, mundo), editorCtx);
      if (r && r.poste) { ed.selecionados = new Set([editor.chavePoste(r.poste.numero)]); S.selecionado = { tipo: "poste", numero: r.poste.numero }; afterEditor(); toast.success("Cabo dividido", "Novo poste " + r.poste.id); }
      return;
    }
    if (f === "aparar" || f === "estender") {
      if (!hit || hit.tipo !== "trecho") { toast.info(f === "aparar" ? "Aparar" : "Estender", "Clique em um cabo."); return; }
      const idx = hit.idx;
      const id = acharTrecho(idx)?.id || "";
      const ok = editor.executar((f === "aparar" ? "Aparar cabo " : "Estender cabo ") + id, () => (
        f === "aparar" ? editor.apararTrecho(idx, mundo) : editor.estenderTrecho(idx, mundo)
      ), editorCtx);
      if (ok) toast.success(f === "aparar" ? "Cabo aparado" : "Cabo estendido", id);
      else toast.warning(f === "aparar" ? "Aparar" : "Estender", "Não encontrei interseção ou poste à frente desse cabo.");
      return;
    }

    // ferramenta selecionar / mover
    if (hit && hit.tipo === "posteRemovido" && !(ev.ctrlKey || ev.metaKey)) {
      const pp = acharPoste(hit.numero);
      if (!pp) return;
      const ang = ((pp.rotacao || 0) + 90) * Math.PI / 180;
      const pos0 = Array.isArray(pp.blocoRemovidoPos) ? [pp.blocoRemovidoPos[0], pp.blocoRemovidoPos[1]]
        : [pp.x + 1.2 * Math.cos(ang), pp.y + 1.2 * Math.sin(ang)];
      editor.iniciarTransacao();
      ed.arrastandoRemovido = { numero: pp.numero, snapBase: ed.transacao.antes, pos0, inicioMundo: mundo, moveu: false };
      ed.textoSelecionado = null;
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (hit && hit.tipo === "poste" && !(ev.ctrlKey || ev.metaKey)) {
      const key = editor.chavePoste(hit.numero);
      if (!ed.selecionados.has(key) || ed.selecionados.size === 0) {
        ed.selecionados = new Set([key]);
      }
      S.selecionado = { tipo: "poste", numero: hit.numero };
      atualizarSelecaoListas(); renderSelectionBar();
      const numeros = [];
      for (const k of ed.selecionados) if (k.startsWith("poste:")) numeros.push(Number(k.slice(6)));
      if (!numeros.includes(hit.numero)) numeros.push(hit.numero);
      editor.iniciarTransacao();
      S.selecionado = { tipo: "poste", numero: hit.numero };
      ed.arrastando = {
        numeros, snapBase: ed.transacao.antes, pos0: [0, 0], inicioMundo: mundo, moveu: false,
      };
      const prim = acharPoste(hit.numero);
      if (prim) ed.arrastando.pos0 = [prim.x, prim.y];
      cv.style.cursor = "move";
      draw();
      return;
    }
    if (ev.ctrlKey || ev.metaKey) {
      if (hit && hit.tipo === "poste") selecionarPoste(hit.numero, false, ev);
      else if (hit && hit.tipo === "trecho") selecionarTrecho(hit.idx, false, ev);
      return;
    }
    if (hit && hit.tipo === "dxf") {
      const ent = (S.projeto.desenho || [])[hit.entIdx];
      if (!ent) return;
      ed.selecionados = new Set(); ed.textoSelecionado = null; ed.marquee = null;
      ed.dxfSel = { escopo: "desenho", entIdx: hit.entIdx };
      S.selecionado = null; S.hover = null;
      atualizarSelecaoListas(); renderSelectionBar(); atualizarToolbarEditor();
      editor.iniciarTransacao();
      ed.arrastandoDxf = { escopo: "desenho", entIdx: hit.entIdx, orig: clonarEntidade(ent), inicioMundo: mundo, grip: null, moveu: false };
      draw();
      return;
    }
    if (hit && hit.tipo === "trecho") {
      selecionarTrecho(hit.idx, false, ev);
      return;
    }
    // area vazia: caixa de selecao
    ed.dxfSel = null;
    ed.marquee = { x1: mx, y1: my, x2: mx, y2: my, aditivo: ev.ctrlKey || ev.metaKey || ev.shiftKey, moveu: false };
  });

  cv.addEventListener("mousemove", (ev) => {
    const [mx, my] = posMouse(ev);
    const mundo = s2w(mx, my);
    S.editor.mouseMundo = [mundo[0], mundo[1]];
    S.editor.mouseScreen = [mx, my];
    if (S.editor.arrastandoView) {
      const d = S.editor.arrastandoView;
      const dx = mx - d.mx, dy = my - d.my;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      S.view.ox = d.ox + dx; S.view.oy = d.oy + dy;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoDxf) {
      const a = S.editor.arrastandoDxf;
      const sp = ev.altKey ? { x: mundo[0], y: mundo[1] } : editor.snapMundo(mundo);
      const dx = sp.x - a.inicioMundo[0], dy = sp.y - a.inicioMundo[1];
      let novo;
      if (a.grip) novo = aplicarGripEntidade(a.orig, a.grip, [a.grip.wx + dx, a.grip.wy + dy]);
      else novo = transladarEntidade(clonarEntidade(a.orig), dx, dy);
      substituirEntidadeDxf(a.escopo, a.entIdx, novo);
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `${a.grip ? "Editar" : "Mover"} ${novo.tipo || "elemento"} (${novo.camada || "0"}) — Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.rot.ativo) {
      if (S.rot.modo === "poste") {
        const p = acharPoste(S.rot.numero);
        if (p) {
          const dx = mundo[0] - p.x, dy = mundo[1] - p.y;
          if (Math.hypot(dx, dy) > 1e-6) {
            const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (S.rot.offset === null) S.rot.offset = S.rot.original - ang;
            definirRotacaoPoste(ang + S.rot.offset);
          }
        }
      } else if (S.rot.pivot) {
        const dx = mundo[0] - S.rot.pivot[0], dy = mundo[1] - S.rot.pivot[1];
        if (Math.hypot(dx, dy) > 1e-6) {
          const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (S.rot.ang0 == null) S.rot.ang0 = ang;
          S.rot.deltaMouse = ang - S.rot.ang0;
          aplicarDeltaRotacao(S.rot.deltaMouse + (S.rot.ajuste || 0));
        }
      }
      return;
    }
    if (S.editor.textoDrag) {
      const a = S.editor.textoDrag;
      const tx = (S.projeto.textos || [])[a.idx];
      if (!tx) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      tx.x = Math.round((a.x0 + dx) * 100) / 100;
      tx.y = Math.round((a.y0 + dy) * 100) / 100;
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover texto · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoRemovido) {
      const a = S.editor.arrastandoRemovido;
      const pp = acharPoste(a.numero);
      if (!pp) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      pp.blocoRemovidoPos = [Math.round((a.pos0[0] + dx) * 100) / 100, Math.round((a.pos0[1] + dy) * 100) / 100];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover bloco removido P${a.numero} · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoAnotCabo) {
      const a = S.editor.arrastandoAnotCabo;
      const t = acharTrecho(a.idx);
      if (!t) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      t.anotacaoPos = [Math.round((a.ancora0[0] + dx) * 100) / 100, Math.round((a.ancora0[1] + dy) * 100) / 100];
      if (a.offset0) t.anotacaoOffset = [Math.round((a.offset0[0] + dx) * 100) / 100, Math.round((a.offset0[1] + dy) * 100) / 100];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover anotação do cabo ${t.id} — Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastandoAnot) {
      const a = S.editor.arrastandoAnot;
      const pp = acharPoste(a.numero);
      if (!pp) return;
      const dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      pp.anotacaoPos = [Math.round((a.centro0[0] + dx) * 100) / 100, Math.round((a.centro0[1] + dy) * 100) / 100];
      if (a.offset0) pp.anotacaoOffset = [Math.round((a.offset0[0] + dx) * 100) / 100, Math.round((a.offset0[1] + dy) * 100) / 100];
      if (Math.hypot(dx, dy) > 1e-6) a.moveu = true;
      if ($("#epHud")) $("#epHud").textContent = `Mover anotação P${a.numero} · Δ ${dx.toFixed(2)}, ${dy.toFixed(2)} m`;
      agendarDraw();
      return;
    }
    if (S.editor.arrastando) {
      const a = S.editor.arrastando;
      let dx = mundo[0] - a.inicioMundo[0], dy = mundo[1] - a.inicioMundo[1];
      if (S.editor.orto) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
      }
      const alvo = [a.pos0[0] + dx, a.pos0[1] + dy];
      const sp = editor.snapMundo(alvo, {
        excluirPostes: new Set(a.numeros), semSnap: ev.altKey, usarGrade: !ev.altKey,
      });
      const fdx = sp.x - a.pos0[0], fdy = sp.y - a.pos0[1];
      if (Math.hypot(fdx, fdy) > 1e-6) a.moveu = true;
      editor.moverPostesComBase(a.snapBase, a.numeros, fdx, fdy);
      a.delta = [fdx, fdy];
      if ($("#epHud")) {
        $("#epHud").textContent = `Mover ${a.numeros.length} poste(s) · Δ ${fdx.toFixed(2)}, ${fdy.toFixed(2)} m` + (sp.tipo ? ` · snap ${sp.tipo}` : "");
      }
      agendarDraw();
      return;
    }
    if (S.editor.marquee) {
      const m = S.editor.marquee;
      m.x2 = mx; m.y2 = my;
      if (Math.hypot(m.x2 - m.x1, m.y2 - m.y1) > 3) m.moveu = true;
      agendarDraw();
      return;
    }
    if (!S.projeto) return;
    const h = pick(mx, my);
    const mudou = (h && (!S.hover || h.tipo !== S.hover.tipo || h.numero !== S.hover.numero || h.idx !== S.hover.idx)) || (!h && S.hover);
    // hover em texto livre
    const txtHover = !h ? pickTextoAt(mx, my) : null;
    if (txtHover) {
      S.hover = null;
      cv.style.cursor = "move";
      if ($("#epHud")) {
        const tx = S.projeto.textos[txtHover.idx];
        if (tx) $("#epHud").textContent = `Texto: ${String(tx.texto || "").slice(0, 40)} · arraste para mover · duplo clique edita`;
      }
      if (mudou || true) agendarDraw();
      return;
    }
    S.hover = h;
    if (h) {
      if (h.tipo === "posteRemovido") {
        if ($("#epHud")) $("#epHud").textContent = `Bloco removido P${h.numero} (substituição) · arraste para mover separadamente`;
        cv.style.cursor = "move";
      } else if (h.tipo === "poste") {
        const p = acharPoste(h.numero);
        if (p && $("#epHud")) {
          $("#epHud").textContent = `${p.id} · bloco CadSuite: ${p.blocoCadsuite || "—"} · ${p.operacao} ${p.codigoDescricao}`;
        }
      } else if (h.tipo === "dxf") {
        const ent = (S.projeto.desenho || [])[h.entIdx];
        if (ent && $("#epHud")) {
          const ehB = ent.tipo === "INSERT" && ent.bloco;
          $("#epHud").textContent = ehB
            ? `Bloco ${ent.bloco} — camada ${ent.camada || "0"} — arraste para mover — Ctrl+E gira`
            : `${ent.tipo || "DXF"} — camada ${ent.camada || "0"} — arraste para mover — grips editam — Ctrl+E gira — duplo clique edita texto`;
        }
      } else {
        const t = acharTrecho(h.idx);
        if (t && $("#epHud")) $("#epHud").textContent = `${t.id} · ${t.rede} ${t.operacao} · ${t.descricao || t.condutor || "sem condutor"}`;
      }
    } else if ($("#epHud")) {
      $("#epHud").textContent = S.projeto ? "Prévia do projeto" : "Abra o DXF/XLSX e clique em Analisar";
    }
    cv.style.cursor = S.editor.ferramenta === "select" ? (h ? (h.tipo === "dxf" ? "move" : "pointer") : cursorFerramenta()) : cursorFerramenta();
    if (mudou || S.editor.pendenteCabo) agendarDraw();
  });

  cv.addEventListener("mouseup", (ev) => {
    cv.classList.remove("grabbing");
    if (S.editor.arrastandoView) {
      S.editor.arrastandoView = null;
      cv.style.cursor = cursorFerramenta();
      return;
    }
    if (S.editor.arrastandoDxf) {
      const a = S.editor.arrastandoDxf;
      S.editor.arrastandoDxf = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(a.grip ? "Editar elemento do desenho" : "Mover elemento do desenho", editorCtx);
        toast.success("Elemento atualizado", a.grip ? "Vértice/ponto editado" : "Posição alterada");
      } else {
        editor.cancelarTransacao(editorCtx);
        draw();
      }
      return;
    }
    if (S.rot.ativo) return;
    if (S.editor.textoDrag) {
      const a = S.editor.textoDrag;
      S.editor.textoDrag = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao("Mover texto", editorCtx);
      } else {
        editor.cancelarTransacao(editorCtx);
        S.editor.textoSelecionado = a.idx;
        draw();
      }
      return;
    }
    if (S.editor.arrastandoRemovido) {
      const a = S.editor.arrastandoRemovido;
      S.editor.arrastandoRemovido = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover bloco removido P${a.numero}`, editorCtx);
        toast.success("Bloco removido movido", `P${a.numero}`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.arrastandoAnotCabo) {
      const a = S.editor.arrastandoAnotCabo;
      S.editor.arrastandoAnotCabo = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao("Mover anotação do cabo", editorCtx);
        toast.success("Anotação do cabo movida", "");
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.arrastandoAnot) {
      const a = S.editor.arrastandoAnot;
      S.editor.arrastandoAnot = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover anotação P${a.numero}`, editorCtx);
        toast.success("Anotação movida", `P${a.numero}`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.arrastando) {
      const a = S.editor.arrastando;
      S.editor.arrastando = null;
      cv.style.cursor = cursorFerramenta();
      if (a.moveu) {
        editor.finalizarTransacao(`Mover ${a.numeros.length} poste(s)`, editorCtx);
        toast.success("Postes movidos", `${a.numeros.length} poste(s) · Δ ${(a.delta ? a.delta[0] : 0).toFixed(2)}, ${(a.delta ? a.delta[1] : 0).toFixed(2)} m`);
      } else {
        editor.cancelarTransacao(editorCtx);
      }
      return;
    }
    if (S.editor.marquee) {
      const m = S.editor.marquee;
      S.editor.marquee = null;
      if (m.moveu) {
        selecionarPorArea(m);
        toast.info("Seleção", `${S.editor.selecionados.size} item(ns)`);
      } else if (!m.aditivo) {
        definirSelecao([], null);
      } else {
        draw();
      }
      return;
    }
  });

  cv.addEventListener("mouseleave", () => {
    if (S.editor.arrastandoView) S.editor.arrastandoView = null;
    if (S.editor.arrastando) {
      S.editor.arrastando = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoAnot) {
      S.editor.arrastandoAnot = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoAnotCabo) {
      S.editor.arrastandoAnotCabo = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoDxf) {
      S.editor.arrastandoDxf = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.arrastandoRemovido) {
      S.editor.arrastandoRemovido = null;
      editor.cancelarTransacao(editorCtx);
    }
    if (S.editor.textoDrag) {
      S.editor.textoDrag = null;
      editor.cancelarTransacao(editorCtx);
    }
    S.editor.marquee = null;
    if (!S.rot.ativo) cv.style.cursor = cursorFerramenta();
    S.hover = null;
    draw();
  });

  cv.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    if (S.rot.ativo) {
      const passo = ev.shiftKey ? 1 : 5;
      const inc = ev.deltaY > 0 ? -passo : passo;
      if (S.rot.modo === "poste") {
        const p = acharPoste(S.rot.numero);
        if (p) definirRotacaoPoste((Number(p.rotacao) || 0) + inc);
      } else if (S.rot.modo === "dxf" || S.rot.modo === "texto") {
        S.rot.ajuste = (Number(S.rot.ajuste) || 0) + inc;
        aplicarDeltaRotacao((Number(S.rot.deltaMouse) || 0) + S.rot.ajuste);
      }
      return;
    }
    const [mx, my] = posMouse(ev);
    zoomEm(Math.exp(-ev.deltaY * 0.0014), mx, my);
  }, { passive: false });

  cv.addEventListener("dblclick", (ev) => {
    if (S.rot.ativo || !S.projeto) return;
    const [mx, my] = posMouse(ev);
    if (S.editor.ferramenta === "texto") return;
    const txtHit = pickTextoAt(mx, my);
    if (txtHit) { S.editor.textoSelecionado = txtHit.idx; draw(); modaisApi?.abrirModalTexto(txtHit.idx); return; }
    const item = pick(mx, my);
    if (!item) return;
    if (item.tipo === "poste") { selecionarPoste(item.numero, false); modaisApi?.abrirModalPoste(item.numero); }
    else if (item.tipo === "trecho") { selecionarTrecho(item.idx, false); modaisApi?.abrirModalCabo(item.idx); }
    else if (item.tipo === "dxf") {
      const ent = (S.projeto.desenho || [])[item.entIdx];
      if (!ent) return;
      if (!(ent.prims || []).some((p) => p.t === "text")) { toast.info("Elemento", "Este elemento não possui texto editável."); return; }
      modaisApi?.abrirModalTextoDxf(ent, (novoTexto) => {
        const atual = (S.projeto.desenho || [])[item.entIdx];
        if (!atual) return;
        const novo = clonarEntidade(atual);
        let primeiro = true;
        novo.prims = (novo.prims || []).map((pr) => {
          if (pr.t !== "text") return pr;
          if (primeiro) { primeiro = false; return { ...pr, txt: novoTexto }; }
          return null;
        }).filter(Boolean);
        editor.executar("Editar texto do desenho", () => { substituirEntidadeDxf("desenho", item.entIdx, novo); }, editorCtx);
        toast.success("Texto atualizado", "");
      });
    }
  });
}

/* ------------------------------------------------------------ rotacao ----- */
function limparEstadoRotacao() {
  S.rot = { ativo: false, modo: null, numero: null, original: 0, offset: null,
    escopo: null, entIdx: null, idx: null, origem: null, pivot: null, delta: 0, deltaMouse: 0, ajuste: 0, ang0: null };
}
function alvoParaRotacao() {
  const ed = S.editor;
  if (ed.dxfSel) {
    const ent = (S.projeto.desenho || [])[ed.dxfSel.entIdx];
    if (ent) return { modo: "dxf", escopo: ed.dxfSel.escopo || "desenho", entIdx: ed.dxfSel.entIdx, obj: ent };
  }
  if (ed.textoSelecionado != null && S.projeto.textos && S.projeto.textos[ed.textoSelecionado]) {
    return { modo: "texto", idx: ed.textoSelecionado, obj: S.projeto.textos[ed.textoSelecionado] };
  }
  if (S.selecionado && S.selecionado.tipo === "poste") {
    const p = acharPoste(S.selecionado.numero);
    if (p) return { modo: "poste", numero: p.numero, obj: p };
  }
  return null;
}
function aplicarDeltaRotacao(delta) {
  if (!S.rot.ativo) return;
  const d = Number(delta) || 0;
  if (S.rot.modo === "dxf") {
    const novo = rotacionarEntidade(clonarEntidade(S.rot.origem), S.rot.pivot, d);
    substituirEntidadeDxf(S.rot.escopo || "desenho", S.rot.entIdx, novo);
    S.rot.delta = d;
  } else if (S.rot.modo === "texto") {
    const tx = (S.projeto.textos || [])[S.rot.idx];
    if (tx) {
      let r = ((S.rot.original || 0) + d) % 360;
      if (r < 0) r += 360;
      tx.rot = Math.round(r * 100) / 100;
    }
    S.rot.delta = d;
  }
  atualizarHudRotacao();
  renderSelectionBar();
  agendarDraw();
}
function iniciarRotacao() {
  if (!S.projeto) { toast.warning("Girar", "Analise o projeto antes de girar elementos."); return; }
  if (S.rot.ativo) return;
  const alvo = alvoParaRotacao();
  if (!alvo) {
    toast.warning("Girar", "Selecione um poste, um elemento do desenho ou um texto e pressione Ctrl+E.");
    return;
  }
  editor.iniciarTransacao();
  if (alvo.modo === "poste") {
    S.rot = { ativo: true, modo: "poste", numero: alvo.numero, original: Number(alvo.obj.rotacao) || 0, offset: null,
      delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, pivot: null, origem: null, escopo: null, entIdx: null, idx: null };
  } else if (alvo.modo === "dxf") {
    S.rot = { ativo: true, modo: "dxf", escopo: alvo.escopo, entIdx: alvo.entIdx, origem: clonarEntidade(alvo.obj),
      pivot: pontoPivoEntidade(alvo.obj), delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, numero: null, idx: null };
  } else {
    S.rot = { ativo: true, modo: "texto", idx: alvo.idx, original: Number(alvo.obj.rot) || 0,
      pivot: [Number(alvo.obj.x) || 0, Number(alvo.obj.y) || 0], delta: 0, deltaMouse: 0, ajuste: 0, ang0: null, numero: null, escopo: null, entIdx: null, origem: null };
  }
  $("#epRotateHud")?.classList.remove("hidden");
  $("#epCanvas").style.cursor = "crosshair";
  atualizarHudRotacao();
  draw();
}
function atualizarHudRotacao() {
  if (!S.rot.ativo) return;
  let nome = "", ang = 0;
  if (S.rot.modo === "poste") {
    const p = acharPoste(S.rot.numero);
    if (!p) return;
    nome = p.id; ang = Number(p.rotacao) || 0;
  } else if (S.rot.modo === "dxf") {
    const ent = (S.projeto.desenho || [])[S.rot.entIdx];
    nome = ent && ent.tipo === "INSERT" && ent.bloco ? ("bloco " + ent.bloco) : ((ent && ent.tipo) || "elemento");
    ang = Number(S.rot.delta) || 0;
  } else if (S.rot.modo === "texto") {
    const tx = (S.projeto.textos || [])[S.rot.idx];
    nome = "texto"; ang = tx ? (Number(tx.rot) || 0) : 0;
  }
  if ($("#epRotateTitle")) $("#epRotateTitle").textContent = `Girando ${nome} — ${Math.round(ang * 10) / 10}°`;
  if ($("#epRotateText")) $("#epRotateText").textContent = "Mova o mouse para girar — roda do mouse ±5° (Shift ±1°) — Enter confirmar — Esc cancelar";
}
function definirRotacaoPoste(graus) {
  if (!S.rot.ativo) return;
  const p = acharPoste(S.rot.numero);
  if (!p) return;
  let r = graus % 360;
  if (r < 0) r += 360;
  p.rotacao = Math.round(r * 100) / 100;
  atualizarHudRotacao();
  renderSelectionBar();
  agendarDraw();
}
function cancelarRotacao() {
  if (!S.rot.ativo) return;
  if (S.rot.modo === "poste") {
    const p = acharPoste(S.rot.numero);
    if (p) p.rotacao = S.rot.original;
  }
  limparEstadoRotacao();
  $("#epRotateHud")?.classList.add("hidden");
  $("#epCanvas").style.cursor = cursorFerramenta();
  editor.cancelarTransacao(editorCtx);
}
function confirmarRotacao() {
  if (!S.rot.ativo) return;
  const info = Object.assign({}, S.rot);
  limparEstadoRotacao();
  $("#epRotateHud")?.classList.add("hidden");
  $("#epCanvas").style.cursor = cursorFerramenta();
  if (info.modo === "poste") {
    const p = acharPoste(info.numero);
    const rot = p ? Number(p.rotacao) || 0 : 0;
    revalidarEstruturas(S.projeto);
    editor.finalizarTransacao(`Girar poste P${info.numero}`, editorCtx);
    toast.success("Poste girado", `P${info.numero} — ${Math.round(rot * 10) / 10}°`);
  } else if (info.modo === "dxf") {
    if (Math.abs(Number(info.delta) || 0) < 0.001) { editor.cancelarTransacao(editorCtx); return; }
    const ent = (S.projeto.desenho || [])[info.entIdx];
    const nome = ent && ent.tipo === "INSERT" && ent.bloco ? ("bloco " + ent.bloco) : ((ent && ent.tipo) || "elemento");
    editor.finalizarTransacao(`Girar ${nome}`, editorCtx);
    toast.success("Elemento girado", `${nome} — ${Math.round((Number(info.delta) || 0) * 10) / 10}°`);
  } else {
    if (Math.abs(Number(info.delta) || 0) < 0.001) { editor.cancelarTransacao(editorCtx); return; }
    const tx = (S.projeto.textos || [])[info.idx];
    editor.finalizarTransacao("Girar texto", editorCtx);
    toast.success("Texto girado", tx ? `${Math.round((Number(tx.rot) || 0) * 10) / 10}°` : "");
  }
}

/* ------------------------------------------------------------- editor ---- */
function mudarFerramenta(f) {
  const ed = S.editor;
  if (ed.arrastando) { ed.arrastando = null; editor.cancelarTransacao(editorCtx); }
  ed.ferramenta = f;
  ed.pendenteCabo = null;
  ed.marquee = null;
  const cv = $("#epCanvas");
  if (cv) cv.style.cursor = cursorFerramenta();
  atualizarToolbarEditor();
  renderSelectionBar();
  draw();
}
function excluirSelecao() {
  if (!S.projeto) return;
  const ed = S.editor;
  if (ed.dxfSel && !ed.selecionados.size && ed.textoSelecionado == null) {
    const alvo = ed.dxfSel;
    const ent = (S.projeto.desenho || [])[alvo.entIdx];
    if (!ent) { ed.dxfSel = null; draw(); return; }
    editor.executar("Excluir elemento do desenho", () => {
      ed.dxfSel = null;
      S.projeto.desenho.splice(alvo.entIdx, 1);
      S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
    }, editorCtx);
    toast.success("Elemento excluído", `${ent.tipo || "DXF"} (${ent.camada || "0"})`);
    return;
  }
  if (!ed.selecionados.size) {
    toast.info("Excluir", "Selecione postes/cabos/elementos no desenho ou nas listas.");
    return;
  }
  const qtd = ed.selecionados.size;
  S.modal && modaisApi?.fecharModal();
  editor.executar("Excluir seleção", () => editor.removerSelecionados(), editorCtx);
  definirSelecao([], null);
  toast.success("Itens excluídos", `${qtd} item(ns) removido(s).`);
}
function copiarSelecaoUI() {
  const n = editor.copiarSelecao();
  if (!n) { toast.info("Copiar", "Selecione ao menos um poste (cabos entre os postes copiados vão junto)."); return; }
  toast.success("Copiado", `${n} poste(s) na área de transferência.`);
}
function colarSelecaoUI() {
  if (!S.projeto) return;
  if (!S.editor.clipboard) { toast.info("Colar", "Nada copiado ainda."); return; }
  const c = S.canvas;
  let mundo = S.editor.mouseMundo;
  if (!mundo && c.w) mundo = s2w(c.w / 2, c.h / 2);
  if (!mundo) mundo = [0, 0];
  const sp = editor.snapMundo(mundo);
  let res = null;
  editor.executar("Colar", () => {
    res = editor.colarNaPosicao([sp.x, sp.y]);
    if (res) {
      S.editor.selecionados = new Set(res.postes.map((p) => editor.chavePoste(p.numero)));
      for (const t of res.trechos) {
        const idx = S.projeto.trechos.indexOf(t);
        if (idx >= 0) S.editor.selecionados.add(editor.chaveTrecho(idx));
      }
      S.selecionado = res.postes.length ? { tipo: "poste", numero: res.postes[res.postes.length - 1].numero } : null;
    }
  }, editorCtx);
  if (res) toast.success("Colado", `${res.postes.length} poste(s), ${res.trechos.length} cabo(s).`);
}
function selecionarTudo() {
  if (!S.projeto) return;
  const itens = [];
  for (const p of S.projeto.postes) itens.push({ tipo: "poste", numero: p.numero });
  for (let i = 0; i < S.projeto.trechos.length; i++) itens.push({ tipo: "trecho", idx: i });
  definirSelecao(itens, null);
}
async function executarComando(res, api) {
  const log = api.log;
  const args = res.args || [];
  const numPoste = (tok) => { const n = Number(String(tok || "").replace(/^P/i, "")); return Number.isInteger(n) && n > 0 ? n : 0; };
  const agirCabo = (rede, nums) => {
    if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
    if (nums.length < 2) {
      mudarFerramenta(rede === "MT" ? "cabo-mt" : "cabo-bt");
      log(`Criar cabo ${rede}: clique no poste de origem e depois no destino.`, "info");
      return;
    }
    const a = numPoste(nums[0]), b = numPoste(nums[1]);
    if (!a || !b) { log("Informe numeros de poste validos (ex.: CABOMT 1 2 ou CABOMT P1 P2).", "err"); return; }
    const t = editor.executar(`Criar cabo ${rede} P${a}-P${b}`, () => editor.criarCaboEditor(rede, a, b), editorCtx);
    if (t) log(`Cabo ${rede} P${a}-P${b} criado (${t.metragem} m).`, "ok");
    else log("Nao foi possivel criar o cabo (postes invalidos ou iguais).", "err");
  };
  const toggle = (key, nome) => {
    S.editor[key] = !S.editor[key];
    atualizarToolbarEditor();
    log(`${nome}: ${S.editor[key] ? "ligado" : "desligado"}`, "ok");
  };
  switch (res.acao) {
    case "poste": {
      if (!args.length) { mudarFerramenta("poste"); log("Criar poste: clique no desenho.", "info"); return; }
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const c = cmdlineApi.parseCoordenada(args.join(" "));
      if (!c) { log("Coordenada invalida. Use POSTE x,y (ex.: POSTE 770123.4,9005678.9).", "err"); return; }
      editor.executar("Criar poste", () => {
        const p = editor.criarPosteEditor(c[0], c[1]);
        if (p) { S.editor.selecionados = new Set([editor.chavePoste(p.numero)]); S.selecionado = { tipo: "poste", numero: p.numero }; }
      }, editorCtx);
      log(`Poste P${S.selecionado ? S.selecionado.numero : "?"} criado em ${c[0].toFixed(2)}, ${c[1].toFixed(2)}.`, "ok");
      return;
    }
    case "cabo-mt": agirCabo("MT", args); return;
    case "cabo-bt": agirCabo("BT", args); return;
    case "cabo": {
      if (!args.length) { mudarFerramenta("cabo-mt"); log("CABO: use CABO MT P1 P2 ou CABO BT P1 P2.", "info"); return; }
      const rede = String(args[0]).toUpperCase().includes("BT") ? "BT" : "MT";
      agirCabo(rede, args.slice(1)); return;
    }
    case "selecionar": {
      const sub = String(args[0] || "").toUpperCase();
      if (sub === "TUDO" || sub === "ALL") { selecionarTudo(); log(`${S.editor.selecionados.size} item(ns) selecionado(s).`, "ok"); return; }
      if (sub === "NENHUM" || sub === "NONE") { definirSelecao([], null); log("Selecao limpa.", "ok"); return; }
      mudarFerramenta("select"); log("Selecionar: clique ou arraste uma caixa.", "info"); return;
    }
    case "mover": mudarFerramenta("mover"); log("Mover: arraste um poste selecionado.", "info"); return;
    case "dividir": mudarFerramenta("dividir"); log("Dividir: clique no cabo.", "info"); return;
    case "aparar": mudarFerramenta("aparar"); log("Aparar: clique perto da ponta do cabo.", "info"); return;
    case "estender": mudarFerramenta("estender"); log("Estender: clique perto da ponta do cabo.", "info"); return;
    case "anotacao": mudarFerramenta("anotacao"); log("Mover anotacao: arraste a bolha/texto do poste.", "info"); return;
    case "texto": {
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const texto = res.resto || "";
      if (!texto) { mudarFerramenta("texto"); log("TEXTO: clique no ponto de insercao (ou digite TEXTO <texto livre>).", "info"); return; }
      const c = S.editor.mouseMundo || s2w((S.canvas.w || 0) / 2, (S.canvas.h || 0) / 2);
      editor.executar("Inserir texto MTEXT", () => {
        editor.adicionarTextoEditor({ x: c[0], y: c[1], rot: 0, h: 2.5, cor: 7, texto });
        if (Array.isArray(S.projeto.textos)) S.editor.textoSelecionado = S.projeto.textos.length - 1;
      }, editorCtx);
      log("Texto MTEXT inserido.", "ok");
      return;
    }
    case "desfazer": if (editor.desfazer(editorCtx)) log("Desfeito.", "ok"); else log("Nada para desfazer.", "err"); return;
    case "refazer": if (editor.refazer(editorCtx)) log("Refeito.", "ok"); else log("Nada para refazer.", "err"); return;
    case "copiar": { const n = editor.copiarSelecao(); log(n ? `${n} poste(s) copiado(s).` : "Selecione ao menos um poste.", n ? "ok" : "err"); return; }
    case "colar": colarSelecaoUI(); log("Colar executado.", "ok"); return;
    case "excluir":
      if (S.editor.textoSelecionado != null) {
        const idx = S.editor.textoSelecionado; S.editor.textoSelecionado = null;
        editor.executar("Excluir texto", () => editor.removerTextoEditor(idx), editorCtx);
        log("Texto excluido.", "ok");
      } else { excluirSelecao(); log("Exclusao executada.", "ok"); }
      return;
    case "organizar": {
      if (!S.projeto) { log("Analise o projeto antes.", "err"); return; }
      const n = editor.executar("Organizar anotações", () => editor.organizarAnotacoes(), editorCtx);
      log(`${n || 0} anotacao(oes) reposicionada(s).`, "ok");
      return;
    }
    case "offset": modaisApi?.abrirModalOffset(); log("Offset: defina a distancia no modal.", "info"); return;
    case "find": modaisApi?.abrirModalFind(); log("Localizar e substituir aberto.", "info"); return;
    case "camadas": modaisApi?.abrirModalCamadas(); log("Camadas e filtros abertos.", "info"); return;
    case "alteracoes": modaisApi?.abrirModalAlteracoes(); log("Relatorio de alteracoes aberto.", "info"); return;
    case "atalhos": modaisApi?.abrirModalAtalhos(); log("Atalhos de teclado abertos.", "info"); return;
    case "arruamento": modaisApi?.abrirModalArruamento(); log("Arruamento OSM aberto.", "info"); return;
    case "ponte": modaisApi?.abrirModalPonte(); log("Ponte nanoCAD aberta.", "info"); return;
    case "fundo": await abrirArquivo("fundo"); log("Importacao de fundo DXF concluida (se escolhido).", "ok"); return;
    case "analisar": await analisarProjeto(); return;
    case "dxf": { const r = await exportarDxf(null); log(r && r.ok ? "DXF final gerado." : "DXF nao gerado.", r && r.ok ? "ok" : "info"); return; }
    case "json": { const r = await salvarJson(null); log(r && r.ok ? "JSON salvo." : "JSON nao salvo.", r && r.ok ? "ok" : "info"); return; }
    case "enquadrar": if (S.projeto) { fitView(); draw(); log("Desenho enquadrado.", "ok"); } else log("Analise o projeto antes.", "err"); return;
    case "snap": toggle("snapOn", "Snap"); return;
    case "grade": toggle("gridOn", "Grade"); return;
    case "orto": toggle("orto", "Orto"); return;
    default: log("Comando sem acao.", "err");
  }
}

async function gerarArruamento(opcoes) {
  if (!S.projeto) { toast.warning("Arruamento", "Analise o projeto primeiro."); return null; }
  try {
    mostrarLoading("Baixando ruas do OpenStreetMap…");
    const r = await extrairArruamento(opcoes || {});
    toast.success("Arruamento gerado", `${r.vias} via(s) · ${r.extensaoKm} km · ${r.nomesCount} nome(s)`);
    draw();
    return r;
  } catch (e) {
    toast.error("Arruamento", e.message || String(e));
    return null;
  } finally {
    ocultarLoading();
  }
}
function focarResultado(item) {
  if (!item) return;
  if (item.tipo === "poste") {
    S.editor.selecionados = new Set([editor.chavePoste(item.numero)]);
    S.selecionado = { tipo: "poste", numero: item.numero };
    atualizarSelecaoListas(); renderSelectionBar();
    focarNoItem("poste", item.numero);
  } else {
    S.editor.selecionados = new Set([editor.chaveTrecho(item.idx)]);
    S.selecionado = { tipo: "trecho", idx: item.idx };
    atualizarSelecaoListas(); renderSelectionBar();
    focarNoItem("trecho", item.idx);
  }
  draw();
}
function ponteStatus() {
  return { ativo: !!S.editor.ponte.ativo, caminho: S.editor.ponte.caminho || "" };
}
function ponteParar(silencioso) {
  const st = S.editor.ponte;
  if (st.timer) { clearTimeout(st.timer); st.timer = 0; }
  st.ativo = false;
  atualizarToolbarEditor();
  if (!silencioso) toast.info("Ponte nanoCAD", "Monitoramento parado.");
}
function ponteIniciar(caminho) {
  if (!window.desktop?.eprojectReadPath) {
    toast.warning("Ponte nanoCAD", "Disponível apenas no app desktop (Tauri).");
    return;
  }
  ponteParar(true);
  const st = S.editor.ponte;
  st.ativo = true; st.caminho = caminho; st.ultimoMtime = 0; st.ultimoTexto = "";
  atualizarToolbarEditor();
  toast.info("Ponte nanoCAD", "Monitorando " + caminho);
  const tick = async () => {
    if (!st.ativo) return;
    try {
      const r = await window.desktop.eprojectReadPath(caminho);
      if (r && r.ok) {
        if (r.mtime && r.mtime !== st.ultimoMtime) {
          const texto = new TextDecoder("utf-8").decode(b64ParaBuffer(r.base64 || ""));
          if (st.ultimoMtime !== 0 && texto !== st.ultimoTexto) {
            st.ultimoMtime = r.mtime; st.ultimoTexto = texto;
            S.dxf = { name: baseName(caminho), path: caminho, text: texto };
            atualizarArquivosUI();
            await analisarProjeto();
            toast.success("Ponte nanoCAD", "Desenho atualizado e reanalisado.");
          } else {
            st.ultimoMtime = r.mtime; st.ultimoTexto = texto;
          }
        }
      }
    } catch (e) { /* tenta de novo no proximo ciclo */ }
    if (st.ativo) st.timer = setTimeout(tick, 1500);
  };
  tick();
}

/* --------------------------------------------------------------- eventos -- */
function ligarEventos() {
  $("#epBtnDxf")?.addEventListener("click", () => abrirArquivo("dxf"));
  $("#epBtnXlsx")?.addEventListener("click", () => abrirArquivo("xlsx"));
  $("#epCardDxf")?.addEventListener("click", (ev) => { if (!ev.target.closest("button")) abrirArquivo("dxf"); });
  $("#epCardXlsx")?.addEventListener("click", (ev) => { if (!ev.target.closest("button")) abrirArquivo("xlsx"); });
  $("#epBtnAnalisar")?.addEventListener("click", analisarProjeto);
  $("#epBtnGerar")?.addEventListener("click", () => exportarDxf(null));
  $("#epBtnJson")?.addEventListener("click", () => salvarJson(null));
  ["epOptReconciliar", "epOptEstruturas", "epOptOriginal", "epOptTolerancia"].forEach((id) => {
    $(id)?.addEventListener("change", salvarOpcoes);
  });
  $("#epBtnOpcoes")?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    $(".ep-options")?.classList.toggle("open");
  });
  document.addEventListener("click", (ev) => {
    if (!ev.target.closest("#epBtnOpcoes") && !ev.target.closest(".ep-options")) {
      $(".ep-options")?.classList.remove("open");
    }
  });

  // ---- barra do editor de rede ----
  $$("#epEditBar [data-ep-tool]").forEach((btn) => {
    btn.addEventListener("click", () => mudarFerramenta(btn.dataset.epTool));
  });
  $("#epTglSnap")?.addEventListener("click", () => {
    S.editor.snapOn = !S.editor.snapOn; atualizarToolbarEditor();
    toast.info("Snap", S.editor.snapOn ? "Ligado (postes/cabos)" : "Desligado");
  });
  $("#epTglGrade")?.addEventListener("click", () => {
    S.editor.gridOn = !S.editor.gridOn; atualizarToolbarEditor();
    toast.info("Grade", S.editor.gridOn ? `Snap na grade (${S.editor.gridPasso} m)` : "Desligado");
  });
  $("#epTglOrto")?.addEventListener("click", () => {
    S.editor.orto = !S.editor.orto; atualizarToolbarEditor();
    toast.info("Orto", S.editor.orto ? "Ligado (horizontal/vertical)" : "Desligado");
  });
  $("#epBtnOffset")?.addEventListener("click", () => modaisApi?.abrirModalOffset());
  $("#epBtnUndo")?.addEventListener("click", () => editor.desfazer(editorCtx));
  $("#epBtnRedo")?.addEventListener("click", () => editor.refazer(editorCtx));
  $("#epBtnCopiar")?.addEventListener("click", copiarSelecaoUI);
  $("#epBtnColar")?.addEventListener("click", colarSelecaoUI);
  $("#epBtnExcluir")?.addEventListener("click", excluirSelecao);
  $("#epBtnCamadas")?.addEventListener("click", () => modaisApi?.abrirModalCamadas());
  $("#epBtnAlteracoes")?.addEventListener("click", () => modaisApi?.abrirModalAlteracoes());
  $("#epBtnFundoDxf")?.addEventListener("click", () => abrirArquivo("fundo"));
  $("#epBtnPonte")?.addEventListener("click", () => modaisApi?.abrirModalPonte());
  $("#epBtnOrganizar")?.addEventListener("click", () => {
    if (!S.projeto) return;
    const n = editor.executar("Organizar anotações", () => editor.organizarAnotacoes(), editorCtx);
    toast.success("Anotações organizadas", `${n || 0} anotação(ões) reposicionada(s).`);
  });
  $("#epBtnFind")?.addEventListener("click", () => modaisApi?.abrirModalFind());
  $("#epBtnAtalhos")?.addEventListener("click", () => modaisApi?.abrirModalAtalhos());
  $("#epBtnCmdline")?.addEventListener("click", () => cmdlineApi?.focar());
  $("#epBtnArruamento")?.addEventListener("click", () => modaisApi?.abrirModalArruamento());

  $$("#epTabs .ep-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      S.tab = btn.dataset.epTab;
      $$("#epTabs .ep-tab").forEach((b) => b.classList.toggle("active", b === btn));
      $$(".ep-panel").forEach((p) => p.classList.toggle("active", p.id === "epPanel" + S.tab[0].toUpperCase() + S.tab.slice(1)));
    });
  });
  $$("#epChipsProb .ep-chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      S.filtroProb = ch.dataset.sev;
      $$("#epChipsProb .ep-chip").forEach((c) => c.classList.toggle("active", c === ch));
      renderProblemas();
    });
  });
  $$("#epChipsCabos .ep-chip").forEach((ch) => {
    ch.addEventListener("click", () => {
      S.filtroCabo = ch.dataset.fcabo;
      $$("#epChipsCabos .ep-chip").forEach((c) => c.classList.toggle("active", c === ch));
      renderCabos();
    });
  });
  $("#epBtnPostEditar")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "poste") { toast.warning("Postes", "Selecione um poste na lista ou no desenho."); return; }
    modaisApi?.abrirModalPoste(S.selecionado.numero);
  });
  $("#epBtnPostAplicar")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "poste") { toast.warning("Estruturas", "Selecione um poste para aplicar a sugestão."); return; }
    aplicarEstruturas([S.selecionado.numero]);
  });
  $("#epBtnPostTodos")?.addEventListener("click", () => aplicarEstruturas(null));
  $("#epBtnPostBarramento")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "poste") { toast.warning("Barramento", "Selecione um poste na lista ou no desenho."); return; }
    modaisApi?.abrirModalVincularBarramento(S.selecionado.numero);
  });
  $("#epBtnPostVincularTodos")?.addEventListener("click", () => {
    if (!S.projeto) { toast.warning("Barramento", "Analise o projeto antes de vincular."); return; }
    modaisApi?.abrirModalVincularTodos();
  });
  $("#epBtnCaboEditar")?.addEventListener("click", () => {
    if (!S.selecionado || S.selecionado.tipo !== "trecho") { toast.warning("Cabos", "Selecione um cabo na lista ou no desenho."); return; }
    modaisApi?.abrirModalCabo(S.selecionado.idx);
  });
  $("#epBtnCabosLoteSel")?.addEventListener("click", () => {
    const ids = S.selecaoCabos ? Array.from(S.selecaoCabos) : [];
    if (!ids.length) { toast.warning("Editar em lote", "Marque ao menos um cabo na lista (caixa à esquerda)."); return; }
    modaisApi?.abrirModalCabosLote(ids);
  });
  $("#epBtnCabosLoteFiltro")?.addEventListener("click", () => {
    const ids = cabosFiltrados().map((x) => x.idx);
    if (!ids.length) { toast.warning("Editar em lote", "Nenhum cabo no filtro atual."); return; }
    modaisApi?.abrirModalCabosLote(ids);
  });

  $("#epMapOn")?.addEventListener("change", () => {
    const marcar = $("#epMapOn").checked;
    if (marcar && (!S.projeto || !S.projeto.utmZona)) {
      toast.warning("Mapa", "Mapa indisponível: use o XLSX do eProject com a coluna UTM Zona (e Latitude) para posicionar o mapa.");
      $("#epMapOn").checked = false;
      S.mapa.on = false;
      return;
    }
    S.mapa.on = marcar;
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epMapSource")?.addEventListener("change", () => {
    S.mapa.fonte = $("#epMapSource").value === "osm" ? "osm" : "esri";
    S.mapa.fundoClaro = S.mapa.fonte === "osm";
    sincronizarPreferenciasUI();
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epBtnFundo")?.addEventListener("click", () => {
    S.mapa.fundoClaro = !S.mapa.fundoClaro;
    sincronizarPreferenciasUI();
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epMapOpacity")?.addEventListener("input", () => {
    S.mapa.opacidade = Math.max(0, Math.min(100, Number($("#epMapOpacity").value) || 0));
    $("#epMapOpacityVal").textContent = Math.round(S.mapa.opacidade) + "%";
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });

  $("#epBaseOn")?.addEventListener("change", async () => {
    const marcar = $("#epBaseOn").checked;
    if (marcar && !S.projeto) {
      toast.warning("Base de fundo", "Analise o projeto antes de ligar a base operacional.");
      $("#epBaseOn").checked = false; S.mapa.baseOn = false; return;
    }
    S.mapa.baseOn = marcar;
    if (marcar) {
      try {
        mostrarLoading("Carregando base operacional (postes e redes)…");
        await carregarBaseFundo(false);
      } catch (e) {
        S.mapa.baseOn = false; $("#epBaseOn").checked = false;
        toast.warning("Base de fundo", e.message || String(e));
      } finally { ocultarLoading(); }
    }
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });
  $("#epBaseOpacity")?.addEventListener("input", () => {
    S.mapa.baseOpacidade = Math.max(0, Math.min(100, Number($("#epBaseOpacity").value) || 0));
    $("#epBaseOpacityVal").textContent = Math.round(S.mapa.baseOpacidade) + "%";
    try { localStorage.setItem(LS.mapa, JSON.stringify(S.mapa)); } catch (e) { /* */ }
    draw();
  });

  let timerBuscaCabos = 0;
  $("#epBuscaCabos")?.addEventListener("input", () => {
    S.filtroCaboTexto = String($("#epBuscaCabos").value || "");
    clearTimeout(timerBuscaCabos);
    timerBuscaCabos = setTimeout(renderCabos, 80);
  });

  $("#epBtnFit")?.addEventListener("click", () => { fitView(); draw(); });
  $("#epBtnZoomIn")?.addEventListener("click", () => zoomEm(1.25, S.canvas.w / 2, S.canvas.h / 2));
  $("#epBtnZoomOut")?.addEventListener("click", () => zoomEm(0.8, S.canvas.w / 2, S.canvas.h / 2));

  document.addEventListener("keydown", (ev) => {
    if (S.rot.ativo) {
      if (ev.key === "Enter") { ev.preventDefault(); confirmarRotacao(); return; }
      if (ev.key === "Escape") { ev.preventDefault(); cancelarRotacao(); return; }
    }
    if (S.modal) {
      if (ev.key === "Escape") { ev.preventDefault(); modaisApi?.fecharModal(); }
      return;
    }
    if (document.querySelector('.view[data-view="eproject"]')?.classList.contains("is-active") !== true) return;
    const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    const k = ev.key;
    if (k === " " || ev.code === "Space") { ev.preventDefault(); S.editor.espaco = true; return; }
    if (k === "Escape") {
      ev.preventDefault();
      const ed = S.editor;
      if (ed.arrastando) { ed.arrastando = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoAnot) { ed.arrastandoAnot = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoRemovido) { ed.arrastandoRemovido = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.textoDrag) { ed.textoDrag = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoAnotCabo) { ed.arrastandoAnotCabo = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.arrastandoDxf) { ed.arrastandoDxf = null; editor.cancelarTransacao(editorCtx); return; }
      if (ed.pendenteCabo) { ed.pendenteCabo = null; draw(); return; }
      if (ed.ferramenta !== "select") { mudarFerramenta("select"); return; }
      ed.textoSelecionado = null;
      definirSelecao([], null);
      return;
    }
    const acao = acaoDoEvento(ev);
    if (!acao) return;
    ev.preventDefault();
    switch (acao) {
      case "selecionar": mudarFerramenta("select"); break;
      case "mover": mudarFerramenta("mover"); break;
      case "poste": mudarFerramenta("poste"); break;
      case "cabo-mt": mudarFerramenta("cabo-mt"); break;
      case "cabo-bt": mudarFerramenta("cabo-bt"); break;
      case "dividir": mudarFerramenta("dividir"); break;
      case "aparar": mudarFerramenta("aparar"); break;
      case "estender": mudarFerramenta("estender"); break;
      case "anotacao": mudarFerramenta("anotacao"); break;
      case "texto": mudarFerramenta("texto"); break;
      case "desfazer": editor.desfazer(editorCtx); break;
      case "refazer": editor.refazer(editorCtx); break;
      case "copiar": copiarSelecaoUI(); break;
      case "colar": colarSelecaoUI(); break;
      case "selecionarTudo": selecionarTudo(); break;
      case "excluir":
        if (S.editor.textoSelecionado != null) {
          const idx = S.editor.textoSelecionado;
          S.editor.textoSelecionado = null;
          editor.executar("Excluir texto", () => editor.removerTextoEditor(idx), editorCtx);
          toast.success("Texto excluído", "");
        } else excluirSelecao();
        break;
      case "rotacionar": if (!S.modal) iniciarRotacao(); break;
      case "localizar": modaisApi?.abrirModalFind(); break;
      case "comando": cmdlineApi?.focar(); break;
      case "enquadrar": if (S.projeto) { fitView(); draw(); } break;
      case "snap":
        S.editor.snapOn = !S.editor.snapOn; atualizarToolbarEditor();
        toast.info("Snap", S.editor.snapOn ? "Ligado" : "Desligado");
        break;
      case "grade":
        S.editor.gridOn = !S.editor.gridOn; atualizarToolbarEditor();
        toast.info("Grade", S.editor.gridOn ? "Ligado" : "Desligado");
        break;
      case "orto":
        S.editor.orto = !S.editor.orto; atualizarToolbarEditor();
        toast.info("Orto", S.editor.orto ? "Ligado" : "Desligado");
        break;
    }
  });
  document.addEventListener("keyup", (ev) => {
    if (ev.key === " " || ev.code === "Space") S.editor.espaco = false;
  });
  window.addEventListener("resize", () => { if (isVisible()) resizeCanvas(); });
  if (window.ResizeObserver) {
    try { new ResizeObserver(() => { if (isVisible()) resizeCanvas(); }).observe($("#epCanvasWrap")); } catch (e) { /* */ }
  }
}

function isVisible() {
  const view = document.querySelector('.view[data-view="eproject"]');
  return !!(view && view.classList.contains("is-active"));
}

function aplicarEstruturas(numeros) {
  if (!S.projeto) return;
  let alvos;
  if (numeros === null) alvos = S.projeto.postes.filter((p) => p.estruturaSugerida);
  else {
    const filtro = new Set(numeros);
    alvos = S.projeto.postes.filter((p) => filtro.has(p.numero) && p.estruturaSugerida);
  }
  if (!alvos.length) { toast.info("Estruturas", "Nenhum poste com sugestão de estrutura."); return; }
  editor.executar(numeros === null ? "Aplicar sugestão em todos os postes" : "Aplicar sugestão de estrutura", () => {
    for (const p of alvos) {
      const sug = p.estruturaSugerida;
      p.anotacaoOriginal = false;
      p.estruturasManter = []; p.estruturasInstalar = []; p.estruturasRemover = [];
      if (p.operacao === "Instalar" || p.operacao === "Substituir") p.estruturasInstalar = [sug];
      else if (p.operacao === "Manter") p.estruturasManter = [sug];
      else p.estruturasRemover = [sug];
    }
    revalidarEstruturas(S.projeto);
  }, editorCtx);
  toast.success("Estruturas aplicadas", `${alvos.length} poste(s) com a sugestão da angulação.`);
}

/* --------------------------------------------------------------- init ----- */
export function initEProject() {
  if (S.iniciado) return;
  if (!$("#epCanvas")) return;
  S.iniciado = true;
  S.tiles = new CacheTiles(agendarDraw);
  modaisApi = criarModais({
    renderTudo, draw: () => draw(), salvarTexto,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    ponteIniciar, ponteParar, ponteStatus,
    gerarArruamento, focarResultado,
    redefinirAnotacao: (numero) => {
      const p = acharPoste(numero);
      if (!p) return;
      editor.executar("Redefinir anotação " + p.id, () => { p.anotacaoPos = null; p.anotacaoOriginal = false; }, editorCtx);
      toast.success("Anotação", "Posição automática restaurada para " + p.id);
    },
    realocarAnotacao: (numero) => {
      const p = acharPoste(numero);
      if (!p) return;
      mudarFerramenta("anotacao");
      S.editor.selecionados = new Set([editor.chavePoste(numero)]);
      S.selecionado = { tipo: "poste", numero };
      atualizarSelecaoListas(); renderSelectionBar(); draw();
      toast.info("Mover anotação", "Arraste a bolha/texto de " + p.id + " no desenho. Para o campo Realocar estrutura, use o diálogo do poste.");
    },
  });
  iaApi = criarIA({
    analisarProjeto, exportarDxf, salvarJson, renderTudo,
    draw: () => draw(), nomeBaseSaida,
  });
  carregarPreferencias();
  carregarAtalhos();
  editor.resetarEditor();
  cmdlineApi = iniciarCommandLine(executarComando);
  ligarEventos();
  ligarCanvas();
  iaApi.iniciarIA();
  atualizarArquivosUI();
  renderTudo();
  atualizarToolbarEditor();
  bus.on("ui:view", (view) => {
    if (view === "eproject") {
      requestAnimationFrame(() => { resizeCanvas(); if (S.projeto && !S.view.fitted) { fitView(); draw(); } });
    }
  });
  bus.on("data:changed", () => {
    S.base = null;
    if (S.mapa.baseOn && S.projeto) {
      carregarBaseFundo(true).then(() => draw()).catch(() => {});
    }
  });
  requestAnimationFrame(() => { if (isVisible()) resizeCanvas(); });
  // gancho util para testes/E2E (nao interfere no uso normal)
  window.__eproject = {
    state: S,
    carregarDxf(nome, texto) { S.dxf = { name: nome, path: "", text: texto }; atualizarArquivosUI(); },
    async carregarXlsx(nome, buffer) { S.xlsx = { name: nome, path: "", buffer }; S.xlsRes = await lerXlsx(buffer); atualizarArquivosUI(); },
    analisar: analisarProjeto,
    exportarTexto: () => (S.projeto ? escreverDxf(S.projeto) : ""),
    editor,
    executarEdicao: (desc, fn) => editor.executar(desc, fn, editorCtx),
    cmdline: cmdlineApi,
    desfazer: () => editor.desfazer(editorCtx),
    refazer: () => editor.refazer(editorCtx),
    mudarFerramenta,
  };
}
