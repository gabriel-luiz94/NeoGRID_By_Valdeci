/* Modais de edicao de poste e cabo do Pre-processador. */

import { $ } from "../../core/dom.js";
import { S, escapeHtml, acharPoste, acharTrecho } from "./estado.js";
import { toast } from "../../ui/toast.js";
import { revalidarEstruturas } from "./analise.js";
import { descricaoFinal, CABOS_MT, CABOS_BT } from "./catalogo.js";
import { candidatosBarramento, aplicarBarramento, obterPostesBase } from "./base.js";
import { listaLayers, deslocarParalelo, adicionarTextoEditor, atualizarTextoEditor, removerTextoEditor } from "./editor.js";
import { buscarEstruturas, ESTRUTURAS } from "./estruturas-catalogo.js";
import { ACOES_ATALHO, atalhoDe, definirAtalho, restaurarAtalhosPadrao, comboDoEvento } from "./atalhos.js";
import { diagnosticarCompatibilidade } from "./diagnostico.js";
import { ESTILOS_TEXTO, normalizarEstilo, normalizarHalign, normalizarValign } from "./texto.js";
import { abrirColorPicker, atualizarBotaoCor, htmlBotaoCor, normalizarCor } from "./cores.js";
import { definirGeo, detectarGeo, geoConfig, bboxDesenho } from "./geo.js";
import { CERCA, CERCA_CFG_PADRAO, normalizarOpcoesCerca } from "./cerca.js";
import { lerBlocosDxf, escreverDxfBlocos } from "./dxf.js";
import {
  derivarCodigoVariante, normalizarEscalaBloco, formatarEscalaBloco,
  criarBlocoUsuario, adicionarBlocosUsuario, atualizarBlocoUsuario, removerBlocoUsuario, listarBibliotecaBlocos,
  exportarJsonBlocos, estadoBibliotecaBlocos, carregarBlocosUsuario, codigosEstruturasUsuario,
  registrarOuvinteBlocos, bboxPrimsBloco, descreverUsoBloco, OPERACOES_BLOCO, CONTEXTOS_BLOCO,
} from "./blocos-usuario.js";
import { preverPadronizacao, OPCOES_PADRONIZACAO_PADRAO } from "./padronizacao.js";

export function criarModais(ctx) {
/* ------------------------------------------------------------- modais ----- */
function fecharModal() {
  if (S._modalCleanup) { try { S._modalCleanup(); } catch (e) { /* */ } S._modalCleanup = null; }
  if (S.modal && S.modal.parentNode) S.modal.parentNode.removeChild(S.modal);
  S.modal = null;
}
function abrirModal(html, aoMontar) {
  fecharModal();
  const bg = document.createElement("div");
  bg.className = "ep-modal-backdrop";
  bg.innerHTML = `<div class="ep-modal">${html}</div>`;
  bg.addEventListener("mousedown", (ev) => { if (ev.target === bg) fecharModal(); });
  $("#epModalRoot").appendChild(bg);
  S.modal = bg;
  bg.querySelectorAll("[data-fechar]").forEach((b) => b.addEventListener("click", fecharModal));
  if (aoMontar) aoMontar(bg);
  const primeiro = bg.querySelector("input:not([type=checkbox]), select, textarea");
  if (primeiro) setTimeout(() => { try { primeiro.focus(); } catch (e) { /* */ } }, 40);
}

const editar = (desc, fn) => (ctx.executarEdicao
  ? ctx.executarEdicao(desc, fn)
  : (() => { const r = fn(); revalidarEstruturas(S.projeto); ctx.renderTudo(); ctx.draw(); return r; })());

function ligarAutocompleteEstruturas(bg, inputId, listId) {
  const inp = bg.querySelector("#" + inputId);
  const box = bg.querySelector("#" + listId);
  if (!inp || !box) return;
  let itens = [], ativo = -1;
  const prefixo = () => {
    const v = inp.value;
    const i = v.lastIndexOf(",");
    return i >= 0 ? v.slice(0, i).trim() : "";
  };
  const termoAtual = () => {
    const v = inp.value;
    const i = v.lastIndexOf(",");
    return v.slice(i + 1).trim();
  };
  const fechar = () => { box.classList.remove("open"); ativo = -1; itens = []; };
  const aplicar = (codigo) => {
    const pre = prefixo();
    inp.value = (pre ? pre + ", " : "") + codigo;
    inp.focus();
    fechar();
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const normalizar = (s) => String(s || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  const render = () => {
    const termo = termoAtual();
    const q = normalizar(termo);
    const vistos = new Set();
    itens = [];
    if (q) {
      for (const it of codigosEstruturasUsuario()) {
        const cod = normalizar(it[0]), nom = normalizar(it[1]);
        if (!cod.startsWith(q) && !cod.includes(q) && !nom.includes(q) && !normalizar(it[2]).includes(q)) continue;
        if (vistos.has(it[0])) continue;
        vistos.add(it[0]);
        itens.push(it);
        if (itens.length >= 10) break;
      }
    }
    for (const it of buscarEstruturas(termo, 10)) {
      if (vistos.has(it[0])) continue;
      vistos.add(it[0]);
      itens.push(it);
      if (itens.length >= 10) break;
    }
    ativo = -1;
    if (!termo || !itens.length) { fechar(); return; }
    box.innerHTML = "";
    itens.forEach(([codigo, nome, familia], idx) => {
      const row = document.createElement("div");
      row.className = "ep-sugg-item" + (idx === 0 ? " active" : "");
      row.innerHTML = `<span class="cod">${escapeHtml(codigo)}</span><span class="nom">${escapeHtml(nome)}</span><span class="fam">${escapeHtml(familia || "")}</span>`;
      row.addEventListener("mousedown", (ev) => { ev.preventDefault(); aplicar(codigo); });
      box.appendChild(row);
    });
    box.classList.add("open");
  };
  const marcarAtivo = () => {
    Array.from(box.children).forEach((el, i) => el.classList.toggle("active", i === ativo));
    if (box.children[ativo]) box.children[ativo].scrollIntoView({ block: "nearest" });
  };
  inp.addEventListener("focus", render);
  inp.addEventListener("input", render);
  inp.addEventListener("blur", () => setTimeout(fechar, 140));
  inp.addEventListener("keydown", (ev) => {
    if (!box.classList.contains("open")) return;
    if (ev.key === "ArrowDown") { ev.preventDefault(); ativo = Math.min(itens.length - 1, ativo + 1); marcarAtivo(); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); ativo = Math.max(0, ativo - 1); marcarAtivo(); }
    else if (ev.key === "Enter" && ativo >= 0) { ev.preventDefault(); aplicar(itens[ativo][0]); }
    else if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); fechar(); }
  });
}

function abrirModalPoste(numero) {
  const p = acharPoste(numero);
  if (!p) return;
  const ops = ["Instalar", "Manter", "Remover", "Substituir"];
  const opIni = ops.includes(p.operacao) ? p.operacao : "Instalar";
  const optsOp = ops.map((o) => `<option value="${o}"${opIni === o ? " selected" : ""}>${o}</option>`).join("");
  const optsTipo = ["DT", "Circular", "Fibra"].map((t) =>
    `<option value="${t}"${p.tipo === t ? " selected" : ""}>${t}</option>`).join("");
  const lista = (v) => (Array.isArray(v) ? v : []).join(", ");
  const sug = p.estruturaSugerida ? `
    <div class="ep-sug-card" style="margin-top:10px">
      <div class="ep-sug-head">Sugestão pela angulação</div>
      <div class="ep-sug-main"><span class="ep-sug-code">${escapeHtml(p.estruturaSugerida)}</span>${p.situacaoEstrutura ? `<span class="ep-sug-desc">${escapeHtml(p.situacaoEstrutura)}</span>` : ""}${p.anguloExterno != null ? `<span class="ep-sug-desc">deflexão ${p.anguloExterno.toFixed(1)}°</span>` : ""}</div>
      <div class="ep-sug-actions"><button type="button" class="ep-btn small" id="epSugUsar">Usar sugestão</button></div>
    </div>` : "";
  const principalIni = opIni === "Remover" ? lista(p.estruturasRemover) : opIni === "Manter" ? lista(p.estruturasManter) : lista(p.estruturasInstalar);
  const html = `
    <h2>Poste ${escapeHtml(p.id)}</h2>
    <div class="ep-modal-sub">Código <b>${escapeHtml(p.codigoDescricao)}</b>${p.semDados ? ' · <span style="color:#fcd34d">sem dados no eProject</span>' : ""} · ${p.encontradoNoDxf ? "localizado no DXF" : "fora do DXF"}</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Operação</span><select id="epFPostOp">${optsOp}</select></label>
      <label class="ep-field"><span>Tipo</span><select id="epFPostTipo">${optsTipo}</select></label>
      <label class="ep-field"><span>Altura (m)</span><input type="number" id="epFPostAlt" min="4" max="30" step="1" value="${p.altura}"></label>
      <label class="ep-field"><span>Esforço (daN)</span><input type="text" id="epFPostEsf" value="${escapeHtml(p.esforcoTxt)}"></label>
      <label class="ep-field full"><span>Rotação do bloco (°)</span>
        <div class="ep-rot-control">
          <button type="button" class="ep-btn small" id="epRotM90">−90°</button>
          <button type="button" class="ep-btn small" id="epRotM15">−15°</button>
          <input type="number" id="epFPostRot" step="1" value="${Math.round((Number(p.rotacao) || 0) * 100) / 100}">
          <button type="button" class="ep-btn small" id="epRotP15">+15°</button>
          <button type="button" class="ep-btn small" id="epRotP90">+90°</button>
        </div></label>
      <div class="ep-field full" id="epFPostEstruturasWrap"><span id="epFPostEstruturasLbl">Estruturas</span>
        <div class="ep-sugg-wrap"><input type="text" id="epFPostEstruturas" autocomplete="off" value="${escapeHtml(principalIni)}" placeholder="Digite e use as sugestões do CadSuite"><div class="ep-sugg-list" id="epSugEstruturasList"></div></div></div>
      <div class="ep-field full" id="epFPostInstalarWrap"><span>Instalar</span>
        <span class="ep-check-line"><input type="checkbox" id="epFPostInstalarFlag" ${(p.estruturasInstalar || []).length ? "checked" : ""}> Instalar nova estrutura neste poste existente</span>
        <div class="ep-sugg-wrap" id="epFPostInstalarRow"><input type="text" id="epFPostInstalar" autocomplete="off" value="${escapeHtml(lista(p.estruturasInstalar))}" placeholder="Ex.: N3, N4"><div class="ep-sugg-list" id="epSugInstalarList"></div></div></div>
      <div class="ep-field full" id="epFPostRemoverWrap"><span id="epFPostRemoverLbl">Remover</span>
        <span class="ep-check-line" id="epFPostRemoverFlagLine"><input type="checkbox" id="epFPostRemoverFlag" ${(p.estruturasRemover || []).length ? "checked" : ""}> Remover estrutura deste poste</span>
        <div class="ep-sugg-wrap" id="epFPostRemoverRow"><input type="text" id="epFPostRemover" autocomplete="off" value="${escapeHtml(lista(p.estruturasRemover))}" placeholder="Ex.: B1"><div class="ep-sugg-list" id="epSugRemoverList"></div></div></div>
      <div class="ep-field full" id="epFPostRealocaWrap"><span>Realocar</span>
        <span class="ep-check-line"><input type="checkbox" id="epFPostRealocaFlag" ${p.realocar || (p.estruturasRealoca || []).length ? "checked" : ""}> Realocar estrutura neste poste</span>
        <div class="ep-sugg-wrap" id="epFPostRealocaRow"><input type="text" id="epFPostRealoca" autocomplete="off" value="${escapeHtml(lista(p.estruturasRealoca))}" placeholder="Ex.: LD"><div class="ep-sugg-list" id="epSugRealocaList"></div></div></div>
      <div class="ep-field full" id="epFPostRealocaRemWrap"><span>Realocar a retirar</span>
        <span class="ep-check-line"><input type="checkbox" id="epFPostRealocaRemFlag" ${p.realocarRemover || (p.estruturasRealocarRemover || []).length ? "checked" : ""}> Realocar a retirar neste poste</span>
        <div class="ep-sugg-wrap" id="epFPostRealocaRemRow"><input type="text" id="epFPostRealocaRem" autocomplete="off" value="${escapeHtml(lista(p.estruturasRealocarRemover))}" placeholder="Ex.: LD"><div class="ep-sugg-list" id="epSugRealocaRemList"></div></div></div>
      <label class="ep-field"><span>Escala da anotação</span><input type="number" id="epFPostEscala" min="0.25" max="4" step="0.05" value="${Math.max(0.25, Math.min(4, Number(p.escalaAnotacao) || 1))}"></label>
      <label class="ep-field full" id="epFPostBarrWrap"><span>Barramento</span><input type="text" id="epFPostBarr" value="${escapeHtml(p.baterramento || "")}" placeholder="Digite ou use Vincular barramento"></label>
      <label class="ep-field full" id="epFPostRamaisWrap"><span>Ramais <small>um por linha · ex.: RT 03 AA</small></span><textarea id="epFPostRamais" rows="2" placeholder="RT 03 AA&#10;RM 02 BC">${escapeHtml(p.ramais || "")}</textarea></label>
    </div>${sug}
    <div class="ep-modal-actions">
      <div class="left">
        ${p.anotacaoPos ? '<button class="ep-btn small" id="epBtnResetAnot" type="button" title="Voltar a anotação para a posição automática">Anotação automática</button>' : ""}
      </div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epBtnSalvarPoste" type="button">Salvar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const selOp = q("epFPostOp");
    const main = q("epFPostEstruturas");
    const inst = q("epFPostInstalar");
    const rem = q("epFPostRemover");
    const estado = {
      principal: { Instalar: lista(p.estruturasInstalar), Manter: lista(p.estruturasManter), Remover: lista(p.estruturasRemover) },
      instalar: lista(p.estruturasInstalar), remover: lista(p.estruturasRemover),
    };
    const capturar = (op) => {
      if (op === "Instalar") estado.principal.Instalar = main.value;
      else if (op === "Manter") { estado.principal.Manter = main.value; estado.instalar = inst.value; estado.remover = rem.value; }
      else if (op === "Remover") estado.principal.Remover = main.value;
      else if (op === "Substituir") { estado.principal.Instalar = main.value; estado.remover = rem.value; }
    };
    const carregar = (op) => {
      main.value = op === "Manter" ? estado.principal.Manter : op === "Remover" ? estado.principal.Remover : estado.principal.Instalar;
      if (op === "Manter") { inst.value = estado.instalar; rem.value = estado.remover; }
      else if (op === "Substituir") { rem.value = estado.remover; }
    };
    const mostrar = (el, on) => { if (el) el.style.display = on ? "" : "none"; };
    const atualizarCampos = () => {
      const op = selOp.value;
      const existente = op === "Manter";
      q("epFPostEstruturasLbl").textContent = op === "Substituir" ? "Instalar" : "Estruturas";
      mostrar(q("epFPostInstalarWrap"), existente);
      mostrar(q("epFPostRemoverWrap"), existente || op === "Substituir");
      q("epFPostRemoverLbl").textContent = op === "Substituir" ? "Remover" : "Remover estrutura";
      mostrar(q("epFPostRemoverFlagLine"), existente);
      const instOn = q("epFPostInstalarFlag").checked;
      const remOn = q("epFPostRemoverFlag").checked;
      mostrar(q("epFPostInstalarRow"), instOn);
      mostrar(q("epFPostRemoverRow"), op === "Substituir" || remOn);
      mostrar(q("epFPostRealocaWrap"), !existente || instOn);
      mostrar(q("epFPostRealocaRow"), q("epFPostRealocaFlag").checked);
      mostrar(q("epFPostRealocaRemWrap"), op === "Substituir" || (existente && remOn));
      mostrar(q("epFPostRealocaRemRow"), q("epFPostRealocaRemFlag").checked);
      const temCadastro = op !== "Instalar";
      mostrar(q("epFPostBarrWrap"), temCadastro);
      mostrar(q("epFPostRamaisWrap"), temCadastro);
    };
    ligarAutocompleteEstruturas(bg, "epFPostEstruturas", "epSugEstruturasList");
    ligarAutocompleteEstruturas(bg, "epFPostInstalar", "epSugInstalarList");
    ligarAutocompleteEstruturas(bg, "epFPostRemover", "epSugRemoverList");
    ligarAutocompleteEstruturas(bg, "epFPostRealoca", "epSugRealocaList");
    ligarAutocompleteEstruturas(bg, "epFPostRealocaRem", "epSugRealocaRemList");
    for (const [inpId, flagId] of [["epFPostRealoca", "epFPostRealocaFlag"], ["epFPostRealocaRem", "epFPostRealocaRemFlag"]]) {
      const inp = q(inpId), fl = q(flagId);
      if (inp && fl) inp.addEventListener("input", () => { if (inp.value.trim() && !fl.checked) { fl.checked = true; atualizarCampos(); } });
      if (fl) fl.addEventListener("change", atualizarCampos);
    }
    q("epFPostInstalarFlag")?.addEventListener("change", atualizarCampos);
    q("epFPostRemoverFlag")?.addEventListener("change", atualizarCampos);
    selOp.dataset.opAnterior = opIni;
    selOp.addEventListener("change", () => {
      const anterior = selOp.dataset.opAnterior || opIni;
      capturar(anterior);
      const chaveAnt = anterior === "Manter" ? "Manter" : anterior === "Remover" ? "Remover" : "Instalar";
      const nova = selOp.value;
      const chaveNova = nova === "Manter" ? "Manter" : nova === "Remover" ? "Remover" : "Instalar";
      const anteriorMain = estado.principal[chaveAnt] || "";
      if (!String(estado.principal[chaveNova] || "").trim() && String(anteriorMain).trim()) estado.principal[chaveNova] = anteriorMain;
      carregar(nova);
      selOp.dataset.opAnterior = nova;
      atualizarCampos();
    });
    bg.querySelector("#epBtnResetAnot")?.addEventListener("click", () => {
      fecharModal();
      if (ctx.redefinirAnotacao) ctx.redefinirAnotacao(p.numero);
      else { p.anotacaoPos = null; ctx.renderTudo(); ctx.draw(); }
    });
    const rotInput = q("epFPostRot");
    const ajustar = (delta) => {
      const atual = parseFloat(String(rotInput.value || "0").replace(",", ".")) || 0;
      let nova = (atual + delta) % 360;
      if (nova < 0) nova += 360;
      rotInput.value = Math.round(nova * 100) / 100;
    };
    q("epRotM90").addEventListener("click", () => ajustar(-90));
    q("epRotM15").addEventListener("click", () => ajustar(-15));
    q("epRotP15").addEventListener("click", () => ajustar(15));
    q("epRotP90").addEventListener("click", () => ajustar(90));
    if (p.estruturaSugerida) {
      q("epSugUsar")?.addEventListener("click", () => {
        const atual = String(main.value || "").split(",").map((x) => x.trim()).filter(Boolean);
        const cod = String(p.estruturaSugerida || "").trim();
        if (cod && !atual.some((x) => x.toUpperCase() === cod.toUpperCase())) atual.push(cod);
        main.value = atual.join(", ");
        main.focus();
      });
    }
    atualizarCampos();
    q("epBtnSalvarPoste").addEventListener("click", () => {
      const split = (v) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean);
      capturar(selOp.value);
      const op = selOp.value;
      const existente = op === "Manter";
      const estruturasRealoca = q("epFPostRealocaWrap").style.display === "none" ? [] : split(q("epFPostRealoca").value);
      const realocar = estruturasRealoca.length > 0 || (q("epFPostRealocaWrap").style.display !== "none" && q("epFPostRealocaFlag").checked);
      const estruturasRealocarRemover = q("epFPostRealocaRemWrap").style.display === "none" ? [] : split(q("epFPostRealocaRem").value);
      const realocarRemover = estruturasRealocarRemover.length > 0 || (q("epFPostRealocaRemWrap").style.display !== "none" && q("epFPostRealocaRemFlag").checked);
      let estruturasManter = [], estruturasInstalar = [], estruturasRemover = [];
      if (op === "Instalar") estruturasInstalar = split(main.value);
      else if (existente) {
        estruturasManter = split(main.value);
        estruturasInstalar = q("epFPostInstalarFlag").checked ? split(inst.value) : [];
        estruturasRemover = q("epFPostRemoverFlag").checked ? split(rem.value) : [];
      } else if (op === "Remover") estruturasRemover = split(main.value);
      else if (op === "Substituir") { estruturasInstalar = split(main.value); estruturasRemover = split(rem.value); }
      const valores = {
        operacao: op,
        tipo: q("epFPostTipo").value,
        altura: Number(q("epFPostAlt").value || p.altura),
        esforco: String(q("epFPostEsf").value || "").trim() || "600",
        rotacao: parseFloat(String(rotInput.value || "0").replace(",", ".")),
        estruturasManter, estruturasInstalar, estruturasRemover,
        realocar, estruturasRealoca, realocarRemover, estruturasRealocarRemover,
        baterramento: op === "Instalar" ? "" : String(q("epFPostBarr").value || "").trim(),
        ramais: op === "Instalar" ? "" : String(q("epFPostRamais").value || "").replace(/\r/g, "").trim(),
        escalaAnotacao: Math.max(0.25, Math.min(4, parseFloat(String(q("epFPostEscala").value || "1").replace(",", ".")) || 1)),
      };
      fecharModal();
      const novaAltura = valores.altura > 0 ? valores.altura : 12;
      const novaRot = Number.isFinite(valores.rotacao) ? ((valores.rotacao % 360) + 360) % 360 : (Number(p.rotacao) || 0);
      const mudou = valores.operacao !== p.operacao || valores.tipo !== p.tipo
        || novaAltura !== p.altura || valores.esforco !== String(p.esforcoTxt || "")
        || Math.abs(novaRot - (Number(p.rotacao) || 0)) > 1e-6
        || JSON.stringify(valores.estruturasManter) !== JSON.stringify(p.estruturasManter || [])
        || JSON.stringify(valores.estruturasInstalar) !== JSON.stringify(p.estruturasInstalar || [])
        || JSON.stringify(valores.estruturasRemover) !== JSON.stringify(p.estruturasRemover || [])
        || !!valores.realocar !== !!p.realocar
        || JSON.stringify(valores.estruturasRealoca) !== JSON.stringify(p.estruturasRealoca || [])
        || !!valores.realocarRemover !== !!p.realocarRemover
        || JSON.stringify(valores.estruturasRealocarRemover) !== JSON.stringify(p.estruturasRealocarRemover || [])
        || valores.baterramento !== String(p.baterramento || "").trim()
        || valores.ramais !== String(p.ramais || "").trim();
      editar("Editar poste " + p.id, () => {
        p.operacao = valores.operacao;
        p.tipo = valores.tipo;
        p.altura = novaAltura;
        p.esforco = valores.esforco;
        p.rotacao = novaRot;
        p.estruturasManter = valores.estruturasManter;
        p.estruturasInstalar = valores.estruturasInstalar;
        p.estruturasRemover = valores.estruturasRemover;
        p.realocar = valores.realocar;
        p.estruturasRealoca = valores.estruturasRealoca;
        p.realocarRemover = valores.realocarRemover;
        p.estruturasRealocarRemover = valores.estruturasRealocarRemover;
        p.baterramento = valores.baterramento;
        p.ramais = valores.ramais;
        p.escalaAnotacao = valores.escalaAnotacao;
        p.semDados = false;
        if (mudou) p.anotacaoOriginal = false;
        revalidarEstruturas(S.projeto);
      });
      toast.success("Poste atualizado", p.id);
    });
  });
}

function abrirModalCabo(idx) {
  const t = acharTrecho(idx);
  if (!t) return;
  const opsCabo = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];
  const optsOp = opsCabo.map((o) =>
    `<option value="${escapeHtml(o)}"${t.operacao === o ? " selected" : ""}>${escapeHtml(o)}</option>`).join("");
  const lista = t.rede === "MT" ? CABOS_MT : CABOS_BT;
  const optsCat = lista.map((x) => `<option value="${escapeHtml(x)}"></option>`).join("");
  const posA = acharPoste(t.origem), posB = acharPoste(t.destino);
  const ini = t.inicio || (posA ? [posA.x, posA.y] : null);
  const fim = t.fim || (posB ? [posB.x, posB.y] : null);
  const dist = ini && fim ? Math.hypot(fim[0] - ini[0], fim[1] - ini[1]) : 0;
  const distArred = dist > 0 ? Math.max(1, Math.round(dist)) : null;
  const opIni = opsCabo.includes(t.operacao) ? t.operacao : "Instalando";
  const retiraIni = opIni === "Realocando" || opIni === "Substituindo";
  let info = "";
  if (t.textoOriginal) info += `Anotação original do eProject: <span class="ep-mono">${escapeHtml(t.textoOriginal)}</span><br>`;
  info += `Mapeamento automático: <b>${escapeHtml(t.mapeamento || "—")}</b>`;
  if (t.avisoCondutor) info += "<br>" + escapeHtml(t.avisoCondutor);
  const html = `
    <h2>Editar cabo ${escapeHtml(t.id)}</h2>
    <div class="ep-modal-sub">Rede <b>${escapeHtml(t.rede)}</b> · P${t.origem} → P${t.destino}${distArred ? " · distância entre postes " + distArred + " m" : ""}</div>
    <div class="ep-cabo-grid">
      <div class="ep-field"><span>Rede</span><div class="ep-cabo-rede"><span class="tag">${escapeHtml(t.rede)}</span>${escapeHtml(t.rede === "MT" ? "Média tensão" : "Baixa tensão")}</div></div>
      <label class="ep-field"><span>Operação</span><select id="epFCaboOp">${optsOp}</select></label>
      <label class="ep-field full"><span>Cabo</span><input type="text" id="epFCaboDesc" list="epFCaboList" autocomplete="off" value="${escapeHtml(t.descricao || "")}" placeholder="Escolha ou digite o cabo (ex.: 3xS04-13,8kV)"><datalist id="epFCaboList">${optsCat}</datalist></label>
      <label class="ep-field" id="epFCaboDescRemWrap"${retiraIni ? "" : ' style="display:none"'}><span>Remover</span><input type="text" id="epFCaboDescRem" list="epFCaboList" autocomplete="off" value="${escapeHtml(t.descricaoRemover || "")}" placeholder="Cabo a retirar"></label>
      <label class="ep-field"><span>Metragem (m)</span><input type="number" id="epFCaboMet" min="0" step="1" value="${t.metragem ?? ""}" placeholder="${distArred != null ? distArred : ""}"></label>
      <label class="ep-field"><span>Escala da anotação</span><input type="number" id="epFCaboEscala" min="0.25" max="4" step="0.05" value="${Math.max(0.25, Math.min(4, Number(t.escalaAnotacao) || 1))}"></label>
    </div>
    <details class="ep-cabo-detalhes">
      <summary>Detalhes do eProject</summary>
      <div class="ep-cabo-grid">
        <label class="ep-field"><span>Condutor (eProject)</span><input type="text" id="epFCaboCond" value="${escapeHtml(t.condutor || "")}"></label>
        <label class="ep-field"><span>Fases</span><input type="text" id="epFCaboFases" value="${escapeHtml(t.fases || "")}"></label>
      </div>
      ${info ? `<div class="ep-cabo-meta">${info}</div>` : ""}
    </details>
    <div class="ep-modal-actions">
      <div class="left">
        <button class="ep-btn small" id="epBtnUsarDist" type="button"${distArred ? "" : " disabled"}>Usar distância${distArred ? ` (${distArred} m)` : ""}</button>
        <button class="ep-btn small" id="epBtnRestaurar" type="button">Usar condutor original</button>
      </div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epBtnSalvarCabo" type="button">Salvar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const opSel = bg.querySelector("#epFCaboOp");
    const remWrap = bg.querySelector("#epFCaboDescRemWrap");
    opSel.addEventListener("change", () => {
      const op = opSel.value;
      if (remWrap) remWrap.style.display = (op === "Realocando" || op === "Substituindo") ? "" : "none";
    });
    bg.querySelector("#epBtnUsarDist").addEventListener("click", () => {
      if (distArred) bg.querySelector("#epFCaboMet").value = String(distArred);
    });
    bg.querySelector("#epBtnRestaurar").addEventListener("click", () => {
      bg.querySelector("#epFCaboDesc").value = bg.querySelector("#epFCaboCond").value.trim();
    });
    bg.querySelector("#epBtnSalvarCabo").addEventListener("click", () => {
      const metRaw = bg.querySelector("#epFCaboMet").value;
      const opVal = bg.querySelector("#epFCaboOp").value;
      const remVis = remWrap && remWrap.style.display !== "none";
      const valores = {
        operacao: opVal,
        condutor: bg.querySelector("#epFCaboCond").value.trim(),
        fases: bg.querySelector("#epFCaboFases").value.trim(),
        descricao: bg.querySelector("#epFCaboDesc").value.trim(),
        descRem: remVis && bg.querySelector("#epFCaboDescRem") ? bg.querySelector("#epFCaboDescRem").value.trim() : "",
        escalaAnotacao: Math.max(0.25, Math.min(4, parseFloat(String(bg.querySelector("#epFCaboEscala").value || "1").replace(",", ".")) || 1)),
        metRaw,
      };
      fecharModal();
      const novaDesc = valores.descricao || valores.condutor;
      const novaMet = valores.metRaw === "" ? null : Number(valores.metRaw);
      const mudou = valores.operacao !== t.operacao || valores.condutor !== String(t.condutor || "").trim()
        || valores.fases !== String(t.fases || "").trim()
        || novaDesc !== String(t.descricao || "").trim()
        || (valores.descRem || "") !== String(t.descricaoRemover || "").trim()
        || novaMet !== (t.metragem == null ? null : Number(t.metragem));
      editar("Editar cabo " + t.id, () => {
        t.operacao = valores.operacao;
        t.condutor = valores.condutor;
        t.fases = valores.fases;
        t.descricao = novaDesc;
        if (mudou) t.anotacaoOriginal = false;
        if (valores.descRem) t.descricaoRemover = valores.descRem;
        t.metragem = novaMet;
        t.escalaAnotacao = valores.escalaAnotacao;
        const auto = descricaoFinal(t.condutor, t.rede, t.fases);
        if (auto.descricao === t.descricao && auto.mapeamento === "exato") t.mapeamento = "exato";
        else if (t.descricao === String(t.condutor || "").trim() && auto.mapeamento === "original") t.mapeamento = "original";
        else t.mapeamento = "manual";
      });
      toast.success("Cabo atualizado", t.id);
    });
  });
}


function abrirModalVincularBarramento(numero) {
  const p = acharPoste(numero);
  if (!p) return;
  const html = `
    <h2>Vincular barramento · ${escapeHtml(p.id)}</h2>
    <div class="ep-modal-sub">Poste do desenho: <b>${escapeHtml(p.id)} ${escapeHtml(p.codigoDescricao)}</b>
      · barramento atual: <b>${escapeHtml(p.baterramento || "—")}</b>.<br>
      Busque pelo texto do barramento/ID na base aberta no NeoGrid ou escolha pelo poste mais próximo (raio em metros).</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Buscar barramento ou ID</span><input type="text" id="epVincBusca" placeholder="Ex.: H044357 ou 44357" autocomplete="off"></label>
      <label class="ep-field"><span>Raio (m) quando sem busca</span><input type="number" id="epVincRaio" min="1" max="2000" step="5" value="50"></label>
    </div>
    <div class="ep-cand-list" id="epVincLista"><div class="ep-empty-list">Carregando base…</div></div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epVincRemover" type="button">Remover barramento</button></div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const lista = bg.querySelector("#epVincLista");
    const busca = bg.querySelector("#epVincBusca");
    const raio = bg.querySelector("#epVincRaio");
    let timer = 0;
    const carregar = async () => {
      try {
        const candidatos = await candidatosBarramento(p, { texto: busca.value, raio: Number(raio.value) || 50 });
        if (!bg.isConnected) return;
        if (!candidatos.length) {
          lista.innerHTML = '<div class="ep-empty-list">Nenhum poste da base encontrado para esse filtro/raio.</div>';
          return;
        }
        lista.innerHTML = "";
        for (const c of candidatos.slice(0, 120)) {
          const row = document.createElement("div");
          row.className = "ep-cand-row";
          row.innerHTML = `<div><div class="bar">${escapeHtml(c.barramento || c.id || "—")}</div>
            <div class="meta">${escapeHtml(c.id || "")}${c.altura ? " · " + escapeHtml(c.altura) + " m" : ""}${c.esforco ? " · " + escapeHtml(c.esforco) + " daN" : ""}${c.tipo ? " · " + escapeHtml(c.tipo) : ""}</div></div>
            <div class="meta">${c.dist.toFixed(1)} m</div>`;
          row.addEventListener("click", () => {
            fecharModal();
            const ok = editar("Vincular barramento " + p.id, () => {
              if (!aplicarBarramento(p, c)) return false;
              return true;
            });
            if (!ok) { toast.warning("Barramento", "O poste da base escolhido não tem barramento."); return; }
            toast.success("Barramento vinculado", `${p.id} → ${p.baterramento}`);
          });
          lista.appendChild(row);
        }
      } catch (e) {
        lista.innerHTML = `<div class="ep-empty-list">${escapeHtml(e.message || String(e))}</div>`;
      }
    };
    busca.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(carregar, 160); });
    raio.addEventListener("change", carregar);
    bg.querySelector("#epVincRemover").addEventListener("click", () => {
      fecharModal();
      editar("Remover barramento " + p.id, () => { p.baterramento = ""; p.baseVinculo = null; p.anotacaoOriginal = false; });
      toast.info("Barramento removido", p.id);
    });
    carregar();
  });
}

function abrirModalVincularTodos() {
  if (!S.projeto) return;
  const html = `
    <h2>Vincular barramentos em massa</h2>
    <div class="ep-modal-sub">Para cada poste do desenho, associa o barramento do poste mais próximo da base aberta no NeoGrid dentro do raio.</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Raio máximo (m)</span><input type="number" id="epVincTodosRaio" min="1" max="2000" step="5" value="50"></label>
      <label class="ep-field" style="justify-content:flex-end"><span>&nbsp;</span>
        <span class="ep-check-line"><input type="checkbox" id="epVincTodosSoVazios" checked> Só postes sem barramento</span></label>
    </div>
    <div class="ep-info-box" id="epVincTodosInfo">Os vínculos ficam no campo <b>Barramento</b> de cada poste e saem no DXF final (XDATA BARRAMENTO).</div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epVincTodosAplicar" type="button">Vincular</button>
    </div>`;
  abrirModal(html, (bg) => {
    const btn = bg.querySelector("#epVincTodosAplicar");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const base = await obterPostesBase();
        if (!base.length) { toast.warning("Vincular todos", "Nenhum poste carregado da base aberta no NeoGrid."); btn.disabled = false; return; }
        const raio = Number(bg.querySelector("#epVincTodosRaio").value) || 50;
        const soVazios = bg.querySelector("#epVincTodosSoVazios").checked;
        fecharModal();
        const res = editar("Vincular barramentos em massa", () => {
          let vinculados = 0, semPar = 0, ignorados = 0;
          for (const p of S.projeto.postes) {
            if (soVazios && String(p.baterramento || "").trim()) { ignorados++; continue; }
            let melhor = null, melhorD = raio;
            for (const b of base) {
              const d = Math.hypot(b.x - p.x, b.y - p.y);
              if (d < melhorD && (String(b.barramento || "").trim() || String(b.id || "").trim())) {
                melhorD = d; melhor = b;
              }
            }
            if (melhor && aplicarBarramento(p, { ...melhor, dist: melhorD })) vinculados++;
            else semPar++;
          }
          return { vinculados, semPar, ignorados };
        }) || { vinculados: 0, semPar: 0, ignorados: 0 };
        toast.success("Vínculo em massa concluído", `${res.vinculados} vinculado(s) · ${res.semPar} sem par no raio · ${res.ignorados} já tinham barramento`);
      } catch (e) {
        toast.error("Falha ao vincular", e.message || String(e));
        btn.disabled = false;
      }
    });
  });
}

function abrirModalCabosLote(indices) {
  const ids = Array.from(new Set(indices || [])).filter((i) => Number.isInteger(i) && S.projeto && S.projeto.trechos[i]);
  if (!ids.length) { toast.warning("Editar em lote", "Nenhum cabo selecionado."); return; }
  const html = `
    <h2>Editar ${ids.length} cabo(s) em lote</h2>
    <div class="ep-modal-sub">Deixe um campo vazio para <b>não alterar</b> aquele atributo nos cabos selecionados.</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Operação</span><select id="epLoteOp">
        <option value="">— não alterar —</option>
        <option value="Instalando">Instalando</option>
        <option value="Removendo">Removendo</option>
        <option value="Existente">Existente</option>
        <option value="Realocando">Realocando</option>
        <option value="Substituindo">Substituindo</option>
      </select></label>
      <label class="ep-field"><span>Metragem (m)</span><input type="number" id="epLoteMet" min="0" step="1" placeholder="não alterar"></label>
      <label class="ep-field"><span>Condutor (eProject)</span><input type="text" id="epLoteCond" placeholder="não alterar"></label>
      <label class="ep-field"><span>Fases</span><input type="text" id="epLoteFases" placeholder="não alterar"></label>
      <label class="ep-field full"><span>Descrição final no desenho</span><input type="text" id="epLoteDesc" placeholder="vazio = recalcular pelo condutor/catálogo"></label>
      <label class="ep-field full"><span>Descrição a retirar (substituição)</span><input type="text" id="epLoteDescRem" placeholder="não alterar"></label>
    </div>
    <div class="ep-info-box">Para descrição final: se preencher, vale esse texto; se deixar vazio e mudar o condutor, o catálogo decide (equivalência exata ou anotação original).</div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epLoteAplicar" type="button">Aplicar a ${ids.length}</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelector("#epLoteAplicar").addEventListener("click", () => {
      const op = bg.querySelector("#epLoteOp").value;
      const metRaw = bg.querySelector("#epLoteMet").value;
      const cond = bg.querySelector("#epLoteCond").value.trim();
      const fases = bg.querySelector("#epLoteFases").value.trim();
      const desc = bg.querySelector("#epLoteDesc").value.trim();
      const descRem = bg.querySelector("#epLoteDescRem").value.trim();
      if (!op && metRaw === "" && !cond && !fases && !desc && !descRem) {
        toast.warning("Editar em lote", "Preencha ao menos um campo para alterar.");
        return;
      }
      fecharModal();
      editar("Editar cabos em lote (" + ids.length + ")", () => {
        for (const i of ids) {
          const t = S.projeto.trechos[i];
          if (!t) continue;
          if (op) t.operacao = op;
          if (metRaw !== "") { const m = Number(metRaw); if (Number.isFinite(m)) t.metragem = m; }
          if (fases) t.fases = fases;
          if (cond) t.condutor = cond;
          if (cond || fases) {
            if (!desc) {
              const auto = descricaoFinal(t.condutor, t.rede, t.fases);
              t.descricao = auto.descricao;
              t.mapeamento = auto.mapeamento;
              t.avisoCondutor = auto.aviso || "";
            }
          }
          if (desc) {
            t.descricao = desc;
            const auto = descricaoFinal(t.condutor, t.rede, t.fases);
            if (auto.descricao === t.descricao && auto.mapeamento === "exato") t.mapeamento = "exato";
            else if (t.descricao === String(t.condutor || "").trim()) t.mapeamento = "original";
            else t.mapeamento = "manual";
          }
          if (descRem) t.descricaoRemover = descRem;
          t.anotacaoOriginal = false;
        }
      });
      S.selecaoCabos.clear();
      toast.success("Cabos atualizados", `${ids.length} trecho(s) alterado(s) em lote.`);
    });
  });
}

function abrirModalOffset() {
  if (!S.projeto) return;
  const temCabos = Array.from(S.editor.selecionados).some((k) => k.startsWith("trecho:"));
  const html = `
    <h2>Offset (deslocar paralelo)</h2>
    <div class="ep-modal-sub">Duplica os cabos selecionados deslocados paralelamente.${temCabos ? "" : "<br><b>Nenhum cabo selecionado</b> — selecione cabos no desenho/lista."}</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Distância (m)</span><input type="number" id="epOffDist" step="0.5" min="0.1" value="2"></label>
      <label class="ep-field"><span>Lado</span><select id="epOffLado">
        <option value="1">Direita / acima (anti-horário)</option>
        <option value="-1">Esquerda / abaixo (horário)</option>
      </select></label>
    </div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epOffAplicar" type="button">Aplicar offset</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelector("#epOffAplicar").addEventListener("click", () => {
      const dist = Number(bg.querySelector("#epOffDist").value || 0);
      const lado = Number(bg.querySelector("#epOffLado").value) || 1;
      if (!(dist > 0)) { toast.warning("Offset", "Informe uma distância maior que zero."); return; }
      fecharModal();
      const n = editar("Offset de cabos", () => deslocarParalelo(dist, lado));
      toast.success("Offset aplicado", `${n || 0} cabo(s) duplicado(s)`);
    });
  });
}

function abrirModalCamadas() {
  if (!S.projeto) return;
  const layers = listaLayers();
  const f = S.editor.filtros || {};
  const flt = (id, chave, rotulo) => `<label class="ep-check-line" style="display:flex;margin:2px 0"><input type="checkbox" id="${id}" ${f[chave] ? "checked" : ""}> ${rotulo}</label>`;
  const html = `
    <h2>Camadas e filtros do desenho</h2>
    <div class="ep-modal-sub">Filtra o DXF de fundo do visualizador. Postes e cabos editáveis continuam sempre visíveis.</div>
    <label class="ep-check-line" style="margin-bottom:8px"><input type="checkbox" id="epMostrarFundo" ${S.editor.mostrarDesenho !== false ? "checked" : ""}> Mostrar desenho de fundo do DXF</label>
    <div class="ep-modal-sub" style="margin-bottom:4px"><b>Ocultar do desenho de fundo</b></div>
    <div class="ep-filtros" style="margin-bottom:8px">
      ${flt("epFltAnot0", "anotacoes0", "Anotações/linhas da camada 0 (eProject)")}
      ${flt("epFltPontoFoto", "pontoFoto", "Rótulos PONTO FOTO (P1, P2...)")}
      ${flt("epFltRedeUm", "redeUm", "Rede U.M / uso mútuo (ignorada pelo conversor)")}
      ${flt("epFltTextosMapa", "textosMapa", "Textos do mapa (TEXTOS MAPA)")}
      ${flt("epFltCercas", "cercas", "Cercas (CERCA)")}
      ${flt("epFltSimbolos", "simbolos", "Árvores / símbolos (SIMBOLOS)")}
      ${flt("epFltTrafos", "trafos", "Trafos / equipamentos (TRAFO)")}
      ${flt("epFltArruamento", "arruamento", "Arruamento OSM (ARRUAMENTO)")}
    </div>
    <div class="ep-modal-sub" style="margin-bottom:4px"><b>Camadas do DXF</b></div>
    <div class="ep-cand-list" id="epLayerList"></div>
    <div class="ep-modal-actions"><button class="ep-btn" data-fechar type="button">Fechar</button></div>`;
  abrirModal(html, (bg) => {
    const ligarFlt = (id, chave) => {
      bg.querySelector("#" + id)?.addEventListener("change", (ev) => {
        S.editor.filtros = S.editor.filtros || {};
        S.editor.filtros[chave] = ev.target.checked;
        ctx.draw();
      });
    };
    ligarFlt("epFltAnot0", "anotacoes0");
    ligarFlt("epFltPontoFoto", "pontoFoto");
    ligarFlt("epFltRedeUm", "redeUm");
    ligarFlt("epFltTextosMapa", "textosMapa");
    ligarFlt("epFltCercas", "cercas");
    ligarFlt("epFltSimbolos", "simbolos");
    ligarFlt("epFltTrafos", "trafos");
    ligarFlt("epFltArruamento", "arruamento");
    const box = bg.querySelector("#epLayerList");
    if (!layers.length) box.innerHTML = '<div class="ep-empty-list">Nenhuma camada de fundo no DXF.</div>';
    for (const l of layers) {
      const row = document.createElement("label");
      row.className = "ep-cand-row";
      row.innerHTML = `<span class="ep-check-line"><input type="checkbox" ${l.oculta ? "" : "checked"}> ${escapeHtml(l.nome)}</span><span class="meta">${l.total} entidade(s)</span>`;
      const chk = row.querySelector("input");
      chk.addEventListener("change", () => {
        if (chk.checked) S.editor.layersOcultas.delete(l.nome);
        else S.editor.layersOcultas.add(l.nome);
        ctx.draw();
      });
      box.appendChild(row);
    }
    bg.querySelector("#epMostrarFundo").addEventListener("change", (ev) => {
      S.editor.mostrarDesenho = ev.target.checked;
      ctx.draw();
    });
  });
}

function abrirModalAlteracoes() {
  const lista = S.editor.alteracoes || [];
  const html = `
    <h2>Relatório de alterações</h2>
    <div class="ep-modal-sub">${lista.length} alteração(ões) nesta sessão.</div>
    <div class="ep-cand-list" id="epAlteracoesList">${lista.length
      ? lista.map((a) => `<div class="ep-cand-row"><span>${escapeHtml(a.desc)}</span><span class="meta">${escapeHtml(a.hora)}</span></div>`).join("")
      : '<div class="ep-empty-list">Nenhuma alteração ainda.</div>'}</div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epBtnSalvarRelatorio" type="button">Salvar .txt</button></div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelector("#epBtnSalvarRelatorio").addEventListener("click", async () => {
      const txt = lista.length
        ? lista.map((a) => `${a.hora}\t${a.desc}`).join("\r\n") + "\r\n"
        : "(sem alterações)\r\n";
      if (ctx.salvarTexto) {
        await ctx.salvarTexto({
          titulo: "Salvar relatório de alterações",
          nomePadrao: "neogrid_alteracoes.txt",
          filtros: [{ name: "Texto", extensions: ["txt"] }],
          conteudo: txt,
        });
      }
    });
  });
}

function abrirModalPonte() {
  const st = ctx.ponteStatus ? ctx.ponteStatus() : { ativo: S.editor.ponte.ativo, caminho: S.editor.ponte.caminho };
  const html = `
    <h2>Ponte nanoCAD</h2>
    <div class="ep-modal-sub">O NeoGrid monitora um DXF salvo pelo nanoCAD e reanalisa o projeto automaticamente quando o arquivo mudar.</div>
    <div class="ep-form-grid">
      <label class="ep-field full"><span>Caminho do DXF salvo pelo nanoCAD</span>
        <input type="text" id="epPontePath" value="${escapeHtml(st.caminho || "")}" placeholder="C:\\caminho\\desenho_salvo.dxf"></label>
    </div>
    <div class="ep-info-box">No nanoCAD/CadSuite salve o DXF nesse mesmo caminho (ou use "Exportar DXF"). A cada alteração do arquivo o NeoGrid recarrega e reanalisa.</div>
    <div class="ep-modal-actions">
      <div class="left">${st.ativo ? '<button class="ep-btn small" id="epPonteParar" type="button">Parar monitoramento</button>' : ""}</div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
      <button class="ep-btn primary" id="epPonteIniciar" type="button">${st.ativo ? "Atualizar" : "Iniciar monitoramento"}</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelector("#epPonteIniciar").addEventListener("click", () => {
      const p = bg.querySelector("#epPontePath").value.trim();
      if (!p) { toast.warning("Ponte nanoCAD", "Informe o caminho do DXF."); return; }
      fecharModal();
      ctx.ponteIniciar?.(p);
    });
    bg.querySelector("#epPonteParar")?.addEventListener("click", () => {
      fecharModal();
      ctx.ponteParar?.();
    });
  });
}

function abrirModalFind() {
  if (!S.projeto) { toast.warning("Localizar", "Analise o projeto antes."); return; }
  const html = `
    <h2>Localizar e substituir</h2>
    <div class="ep-modal-sub">Procura e substitui textos em postes (barramento, observação, estruturas) e cabos (descrição, condutor, fases, anotação original).</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Localizar</span><input type="text" id="epFindBusca" placeholder="Ex.: CA4, N3, H044..." autocomplete="off"></label>
      <label class="ep-field"><span>Substituir por</span><input type="text" id="epFindNovo" placeholder="Deixe vazio para apagar" autocomplete="off"></label>
      <label class="ep-field full"><span>&nbsp;</span>
        <span class="ep-check-line"><input type="checkbox" id="epFindCase"> Diferenciar maiúsculas/minúsculas</span></label>
    </div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epFindBuscar" type="button">Localizar</button></div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
      <button class="ep-btn primary" id="epFindSubstituir" type="button">Substituir tudo</button>
    </div>
    <div class="ep-find-list ep-cand-list" id="epFindLista"><div class="ep-empty-list">Digite um texto e clique em Localizar.</div></div>`;
  abrirModal(html, (bg) => {
    const busca = bg.querySelector("#epFindBusca");
    const novo = bg.querySelector("#epFindNovo");
    const caseBox = bg.querySelector("#epFindCase");
    const lista = bg.querySelector("#epFindLista");
    const coletar = () => {
      const termo = busca.value;
      if (!termo) return [];
      const cs = caseBox.checked;
      const contem = (txt) => {
        const t = String(txt == null ? "" : txt);
        return cs ? t.includes(termo) : t.toUpperCase().includes(termo.toUpperCase());
      };
      const out = [];
      const camposPoste = [["Barramento", (p) => p.baterramento], ["Observação", (p) => p.observacao]];
      for (const p of S.projeto.postes) {
        for (const [campo, get] of camposPoste) {
          if (contem(get(p))) out.push({ tipo: "poste", numero: p.numero, campo, valor: String(get(p)) });
        }
        for (const [campo, key] of [["Estruturas manter", "estruturasManter"], ["Estruturas instalar", "estruturasInstalar"], ["Estruturas remover", "estruturasRemover"]]) {
          for (const item of p[key] || []) if (contem(item)) out.push({ tipo: "poste", numero: p.numero, campo, valor: String(item) });
        }
      }
      const camposCabo = [["Descrição", "descricao"], ["Condutor", "condutor"], ["Fases", "fases"], ["Descrição a retirar", "descricaoRemover"], ["Condutor a retirar", "condutorRemover"], ["Anotação original", "textoOriginal"]];
      for (let i = 0; i < S.projeto.trechos.length; i++) {
        const t = S.projeto.trechos[i];
        for (const [campo, key] of camposCabo) {
          if (contem(t[key])) out.push({ tipo: "trecho", idx: i, campo, valor: String(t[key]) });
        }
      }
      return out;
    };
    const mostrar = () => {
      const achados = coletar();
      lista.innerHTML = "";
      if (!busca.value) { lista.innerHTML = '<div class="ep-empty-list">Digite um texto e clique em Localizar.</div>'; return; }
      if (!achados.length) { lista.innerHTML = '<div class="ep-empty-list">Nenhuma ocorrência encontrada.</div>'; return; }
      for (const m of achados.slice(0, 300)) {
        const row = document.createElement("div");
        row.className = "ep-cand-row";
        const ref = m.tipo === "poste" ? ("P" + m.numero) : (acharTrecho(m.idx) ? acharTrecho(m.idx).id : "Cabo");
        row.innerHTML = `<div><div class="bar">${escapeHtml(m.campo)} · ${escapeHtml(ref)}</div><div class="meta">${escapeHtml(m.valor)}</div></div><div class="meta">ir</div>`;
        row.addEventListener("click", () => {
          fecharModal();
          if (ctx.focarResultado) ctx.focarResultado(m.tipo === "poste" ? { tipo: "poste", numero: m.numero } : { tipo: "trecho", idx: m.idx });
        });
        lista.appendChild(row);
      }
      if (achados.length > 300) {
        const more = document.createElement("div");
        more.className = "ep-empty-list";
        more.textContent = `+ ${achados.length - 300} ocorrência(s)...`;
        lista.appendChild(more);
      }
    };
    const substituirTudo = () => {
      const termo = busca.value;
      if (!termo) { toast.warning("Substituir", "Informe o texto a localizar."); return; }
      const cs = caseBox.checked;
      const re = new RegExp(termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), cs ? "g" : "gi");
      const troca = (txt) => {
        if (txt == null) return txt;
        const s = String(txt);
        const r = s.replace(re, novo.value);
        return r;
      };
      let mudou = 0;
      const aplicar = () => {
        for (const p of S.projeto.postes) {
          let alterou = false;
          if (p.baterramento) { const r = troca(p.baterramento); if (r !== p.baterramento) { p.baterramento = r; mudou++; alterou = true; } }
          if (p.observacao) { const r = troca(p.observacao); if (r !== p.observacao) { p.observacao = r; mudou++; alterou = true; } }
          for (const key of ["estruturasManter", "estruturasInstalar", "estruturasRemover"]) {
            p[key] = (p[key] || []).map((item) => { const r = troca(item); if (r !== item) { mudou++; alterou = true; } return r; }).filter(Boolean);
          }
          if (alterou) p.anotacaoOriginal = false;
        }
        for (const t of S.projeto.trechos) {
          let alterou = false;
          for (const key of ["descricao", "condutor", "fases", "descricaoRemover", "condutorRemover", "textoOriginal"]) {
            if (t[key] == null) continue;
            const r = troca(t[key]);
            if (r !== t[key]) { t[key] = r; mudou++; alterou = true; }
          }
          if (alterou) t.anotacaoOriginal = false;
        }
        revalidarEstruturas(S.projeto);
      };
      fecharModal();
      const desc = `Localizar/substituir: "${termo}" → "${novo.value}"`;
      let n = 0;
      if (ctx.executarEdicao) n = ctx.executarEdicao(desc, () => { mudou = 0; aplicar(); return mudou; });
      else { aplicar(); revalidarEstruturas(S.projeto); ctx.renderTudo(); ctx.draw(); n = mudou; }
      if (n > 0) toast.success("Substituição concluída", `${n} ocorrência(s) substituída(s).`);
      else toast.info("Substituir", "Nenhuma ocorrência para substituir.");
    };
    bg.querySelector("#epFindBuscar").addEventListener("click", mostrar);
    busca.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); mostrar(); } });
    bg.querySelector("#epFindSubstituir").addEventListener("click", substituirTudo);
    setTimeout(() => { try { busca.focus(); } catch (e) { /* */ } }, 40);
  });
}

function abrirModalArruamento() {
  if (!S.projeto) { toast.warning("Arruamento", "Analise o projeto antes."); return; }
  const arr = S.projeto.arruamento;
  const html = `
    <h2>Arruamento pelo OpenStreetMap</h2>
    <div class="ep-modal-sub">Baixa as ruas da área do projeto (UTM do XLSX), desenha o contorno de cada via em <b>polylines</b> na camada <b>ARRUAMENTO</b> (cor 8) e os nomes das ruas — igual ao CadSuite. Depois de gerar, as ruas ficam como elementos editáveis no desenho (selecione, arraste, edite vértices/alças, apague ou copie).</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Tipo de via</span><select id="epArrTipo">
        <option value="todas">Todas (rodovias, ruas locais, caminhos)</option>
        <option value="rodovias">Rodovias</option>
        <option value="local">Ruas locais</option>
      </select></label>
      <label class="ep-field" style="justify-content:flex-end"><span>&nbsp;</span>
        <span class="ep-check-line"><input type="checkbox" id="epArrRotular" checked> Rotular nomes das ruas</span></label>
    </div>
    <div class="ep-info-box">${arr
      ? `Arruamento atual: <b>${arr.vias}</b> via(s) · <b>${arr.extensaoKm}</b> km · ${arr.nomesCount} nome(s) (${escapeHtml(arr.fonte || "OSM")}, ${escapeHtml(arr.atualizado || "")}).`
      : "Nenhum arruamento gerado ainda. Requer internet e zona UTM no XLSX do eProject."}</div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epArrGerar" type="button">Gerar arruamento</button>
    </div>`;
  abrirModal(html, (bg) => {
    const btn = bg.querySelector("#epArrGerar");
    btn.addEventListener("click", async () => {
      const tipo = bg.querySelector("#epArrTipo").value;
      const rotular = bg.querySelector("#epArrRotular").checked;
      btn.disabled = true; btn.textContent = "Baixando ruas...";
      const r = await ctx.gerarArruamento({ tipo, rotular, margem: 120 });
      if (r) fecharModal();
      else { btn.disabled = false; btn.textContent = "Gerar arruamento"; }
    });
  });
}

const CORES_MTEXT = [
  [1, "Vermelho"], [2, "Amarelo"], [3, "Verde"], [4, "Ciano"], [5, "Azul"],
  [6, "Magenta"], [7, "Branco/Preto (adaptativo)"], [8, "Cinza"], [9, "Cinza claro"],
  [30, "Laranja"], [250, "Cinza escuro"], [251, "Cinza"], [252, "Cinza medio"],
  [253, "Cinza claro"], [254, "Cinza muito claro"], [255, "Branco"],
];

function abrirModalTexto(idx, pos) {
  if (!S.projeto) return;
  const existente = idx != null && Array.isArray(S.projeto.textos) ? S.projeto.textos[idx] : null;
  const t = existente || { x: (pos && pos[0]) || 0, y: (pos && pos[1]) || 0, rot: 0, h: 2.5, cor: 7, texto: "", estilo: "CADSUITE", halign: "center", valign: "middle", largura: 0 };
  const optsCor = CORES_MTEXT.map(([c, nome]) => {
    const sel = Number(t.cor) === c ? " selected" : "";
    return `<option value="${c}"${sel}>${c} - ${nome}</option>`;
  }).join("");
  const estAtual = normalizarEstilo(t.estilo);
  const optsEstilo = ESTILOS_TEXTO.map((e) =>
    `<option value="${e.id}"${estAtual === e.id ? " selected" : ""}>${escapeHtml(e.nome)}</option>`).join("");
  const ha = normalizarHalign(t.halign), va = normalizarValign(t.valign);
  const optsAl = (val, itens) => itens.map(([v, n]) =>
    `<option value="${v}"${val === v ? " selected" : ""}>${n}</option>`).join("");
  const html = `
    <h2>${existente ? "Editar texto (MTEXT)" : "Inserir texto (MTEXT)"}</h2>
    <div class="ep-modal-sub">${existente ? `Texto em X ${Number(t.x).toFixed(2)} · Y ${Number(t.y).toFixed(2)}` : `Novo texto em X ${Number(t.x).toFixed(2)} · Y ${Number(t.y).toFixed(2)}`} — quebras de linha viram parágrafos no MTEXT.</div>
    <div class="ep-form-grid">
      <label class="ep-field full"><span>Texto</span><textarea id="epTxtConteudo" rows="4" placeholder="Digite o texto...">${escapeHtml(t.texto || "")}</textarea></label>
      <label class="ep-field"><span>Altura da fonte (m)</span><input type="number" id="epTxtAltura" step="0.1" min="0.1" value="${Number(t.h) || 2.5}"></label>
      <label class="ep-field"><span>Rotação (graus)</span><input type="number" id="epTxtRot" step="1" value="${Number(t.rot) || 0}"></label>
      <div class="ep-field"><span>Cor (ACI / RGB / True Color)</span>
        <input type="hidden" id="epTxtCor" value="${Number(t.cor) || 7}">
        <input type="hidden" id="epTxtRgb" value="${t.rgb || ""}">
        <input type="hidden" id="epTxtTc" value="${t.trueColor != null ? t.trueColor : ""}">
        ${htmlBotaoCor({ id: "epTxtCorBtn", cor: { aci: t.cor, rgb: t.rgb, trueColor: t.trueColor } })}
      </div>
      <label class="ep-field"><span>Estilo de fonte</span><select id="epTxtEstilo">${optsEstilo}</select></label>
      <label class="ep-field"><span>Alinhamento horizontal</span><select id="epTxtHalign">${optsAl(ha, [["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"]])}</select></label>
      <label class="ep-field"><span>Alinhamento vertical</span><select id="epTxtValign">${optsAl(va, [["top", "Topo"], ["middle", "Meio"], ["bottom", "Base"]])}</select></label>
      <label class="ep-field"><span>Largura da caixa (m, 0 = auto)</span><input type="number" id="epTxtLargura" step="0.1" min="0" value="${Number(t.largura) > 0 ? Number(t.largura) : 0}"></label>
      <label class="ep-field"><span>Camada</span><input type="text" value="TEXTOS" disabled></label>
    </div>
    <div class="ep-modal-actions">
      <div class="left">${existente ? '<button class="ep-btn small" id="epTxtExcluir" type="button">Excluir texto</button>' : ""}</div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epTxtSalvar" type="button">${existente ? "Salvar" : "Inserir"}</button>
    </div>`;
  abrirModal(html, (bg) => {
    const corAci = Number(bg.querySelector("#epTxtCor").value) || 7;
    const rgb = bg.querySelector("#epTxtRgb").value || null;
    const tcRaw = bg.querySelector("#epTxtTc").value;
    const trueColor = tcRaw !== "" ? Number(tcRaw) : null;
    const btnCor = bg.querySelector("#epTxtCorBtn");
    atualizarBotaoCor(btnCor, { aci: corAci, rgb, trueColor });
    btnCor?.addEventListener("click", () => {
      const aciAt = Number(bg.querySelector("#epTxtCor").value) || 7;
      const rgbAt = bg.querySelector("#epTxtRgb").value || null;
      const tcV = bg.querySelector("#epTxtTc").value;
      const tcAt = tcV !== "" ? Number(tcV) : null;
      abrirColorPicker(btnCor, { aci: aciAt, rgb: rgbAt, trueColor: tcAt }, (corSel) => {
        const c = normalizarCor(corSel);
        bg.querySelector("#epTxtCor").value = String(c.aci);
        bg.querySelector("#epTxtRgb").value = c.rgb || "";
        bg.querySelector("#epTxtTc").value = c.trueColor != null ? String(c.trueColor) : "";
        atualizarBotaoCor(btnCor, c);
      });
    });
    const ler = () => ({
      texto: bg.querySelector("#epTxtConteudo").value.replace(/\r/g, ""),
      h: Number(bg.querySelector("#epTxtAltura").value) || 2.5,
      rot: Number(bg.querySelector("#epTxtRot").value) || 0,
      cor: Number(bg.querySelector("#epTxtCor").value) || 7,
      rgb: bg.querySelector("#epTxtRgb").value || null,
      trueColor: (() => { const v = bg.querySelector("#epTxtTc").value; return v !== "" ? Number(v) : null; })(),
      estilo: normalizarEstilo(bg.querySelector("#epTxtEstilo").value),
      halign: normalizarHalign(bg.querySelector("#epTxtHalign").value),
      valign: normalizarValign(bg.querySelector("#epTxtValign").value),
      largura: Math.max(0, Number(bg.querySelector("#epTxtLargura").value) || 0),
    });
    bg.querySelector("#epTxtSalvar").addEventListener("click", () => {
      const dados = ler();
      if (!String(dados.texto || "").trim()) { toast.warning("Texto", "Digite o texto."); return; }
      fecharModal();
      if (existente) {
        editar("Editar texto MTEXT", () => { atualizarTextoEditor(idx, dados); });
        toast.success("Texto atualizado", "");
      } else {
        editar("Inserir texto MTEXT", () => {
          const novo = adicionarTextoEditor({ ...dados, x: t.x, y: t.y });
          if (novo && Array.isArray(S.projeto.textos)) S.editor.textoSelecionado = S.projeto.textos.length - 1;
        });
        if (ctx.mudarFerramenta) ctx.mudarFerramenta("select");
        else { S.editor.ferramenta = "select"; ctx.renderTudo(); ctx.draw(); }
        toast.success("Texto inserido", "");
      }
      if (ctx.abrirPropriedades) ctx.abrirPropriedades();
    });
    bg.querySelector("#epTxtExcluir")?.addEventListener("click", () => {
      fecharModal();
      editar("Excluir texto MTEXT", () => { removerTextoEditor(idx); });
      if (S.editor.textoSelecionado === idx) S.editor.textoSelecionado = null;
      ctx.renderTudo(); ctx.draw();
      toast.success("Texto excluído", "");
    });
  });
}

function abrirModalAtalhos() {
  const html = `
    <h2>Atalhos de teclado</h2>
    <div class="ep-modal-sub">Clique em um atalho e pressione a nova combinação (Ctrl/Alt/Shift + tecla, ou F1–F12). Esc cancela a captura. Reservados: Esc, Enter, Espaço.</div>
    <div class="ep-cand-list" id="epAtalhosLista"></div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epAtalhosReset" type="button">Restaurar padrão</button></div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
    </div>`;
  abrirModal(html, (bg) => {
    let capturando = null;
    const lista = bg.querySelector("#epAtalhosLista");
    const render = () => {
      lista.innerHTML = "";
      for (const a of ACOES_ATALHO) {
        const row = document.createElement("div");
        row.className = "ep-cand-row";
        row.innerHTML = `<span>${escapeHtml(a.label)}</span><button class="ep-btn small ep-atalho-btn" type="button">${capturando === a.id ? "Pressione..." : escapeHtml(atalhoDe(a.id) || "—")}</button>`;
        row.querySelector("button").addEventListener("click", () => {
          capturando = a.id;
          render();
        });
        lista.appendChild(row);
      }
    };
    const onKey = (ev) => {
      if (!capturando) return;
      if (ev.key === "Escape") {
        ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
        capturando = null; render(); return;
      }
      const combo = comboDoEvento(ev);
      if (!combo) return;
      ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
      if (combo === "Space" || ev.code === "Space") return;
      const id = capturando;
      capturando = null;
      const res = definirAtalho(id, combo);
      if (!res.ok) toast.warning("Atalho", res.erro || "Atalho não aplicado.");
      else toast.success("Atalho atualizado", `${ACOES_ATALHO.find((x) => x.id === id)?.label || id}: ${combo}`);
      render();
    };
    window.addEventListener("keydown", onKey, true);
    S._modalCleanup = () => window.removeEventListener("keydown", onKey, true);
    bg.querySelector("#epAtalhosReset").addEventListener("click", () => {
      restaurarAtalhosPadrao();
      capturando = null;
      render();
      toast.info("Atalhos", "Atalhos restaurados ao padrão.");
    });
    render();
  });
}

function abrirModalAjuda() {
  const at = (id) => escapeHtml(atalhoDe(id) || "");
  const html = `
    <h2>Guia rápido</h2>
    <div class="ep-modal-sub">Do arquivo do eProject ao DXF pronto para o CadSuite, com editor 2D no estilo CAD.</div>
    <div class="ep-help-grid">
      <section class="ep-help-card">
        <h4>1 · Abrir e analisar</h4>
        <p>Clique em <b>+</b> ou em <b>Abrir projeto</b>, escolha o <b>DXF/DWG</b> e o <b>XLSX</b> (opcional) e clique em <b>Finalizar</b>:
        o projeto já abre analisado em uma aba no topo. Você pode manter <b>vários projetos abertos</b> ao mesmo tempo e alternar entre eles.
        Para começar do zero, use <b>Novo desenho</b>. O DWG é convertido internamente (acadrust), sem instalar CAD.</p>
        <h4>2 · Editar a rede</h4>
        <p>Use <b>Selecionar</b> para arrastar postes, cabos, bolhas e textos. Use as ferramentas <b>Poste</b>, <b>Cabo MT</b>, <b>Cabo BT</b>,
        <b>Dividir</b>, <b>Aparar</b> e <b>Estender</b> para alterar a rede. Postes e cabos abrem edição com duplo clique.</p>
        <h4>3 · Desenhar no programa</h4>
        <p>As ferramentas <b>Linha</b>, <b>Polilinha</b>, <b>Retângulo</b>, <b>Círculo</b> e <b>Arco</b> criam geometria livre na camada
        <b>DESENHO</b>. Selecione e arraste para mover, use os grips para editar vértices, <b>Ctrl+E</b> para girar,
        <b>Ctrl+C</b>/<b>Ctrl+V</b> para duplicar e <b>Del</b> para excluir.
        Ao selecionar um MTEXT (livre ou importado), use a caixa flutuante/card (cor, tamanho, estilo, alinhamento) e arraste a <b>régua</b> acima da caixa para aumentar/diminuir a largura do texto (as alças nas pontas mudam a largura; no MTEXT importado altera a largura da caixa 41).
        Clique em um poste ou cabo para ver e editar os detalhes na aba lateral <b>Detalhes</b>.
        Use <b>DAN</b> para ver a angulação, <b>Georreferenciar</b> para ativar mapa/arruamento/base e <b>Layout</b> para inserir layouts de outro DWG/DXF e copiar blocos. No layout, os <b>VIEWPORT</b> existentes mostram o Model recortado; use o comando <b>VIEWPORT</b> ou a ferramenta <b>Viewport</b> (aba Visualizar) para criar uma janela, ajuste a escala/posição nas Propriedades e arraste as alças para redimensionar. Dê <b>duplo clique</b> dentro de um viewport para ativá-lo: arraste para mover a vista do Model, a <b>roda do mouse</b> dá zoom no viewport e duplo clique/Esc sai. Selecione vários postes, cabos, textos, blocos ou elementos do desenho (caixa ou Ctrl+clique) e arraste qualquer um para mover <b>todos juntos</b>.<br>Em <b>Blocos</b> (aba Projeto), importe um DXF, veja o preview de cada bloco, escolha a escala (padrão <b>1:1</b>) e embuta no usuário (salvo em JSON na pasta do app). Códigos de família ganham sufixo por operação (<b>PR_I</b>/<b>PR_E</b>/<b>PR_R</b>) ou funcionam como símbolo solto; use <b>Onde usar</b> para escolher as operações e contextos em que cada bloco aparece (ex.: <b>ATR_I</b> somente em Instalando/Cerca). Selecione um bloco e use <b>Explodir</b> (card/botão da aba Editar ou comando <b>EXPLODIR</b>) para convertê-lo em elementos independentes; os <b>atributos ATTRIB</b> do bloco aparecem editáveis no card. Use <b>Padronizar...</b> (aba Projeto ou comando <b>PADRONIZAR</b>) para normalizar cabos, estruturas e anotações vindas do eProject pelo catálogo/padrão CadSuite.<br>Na aba <b>Cerca</b>, desenhe cercas (<b>Desenhar cerca</b>), converta linhas (<b>Converter linhas</b>) ou abra <b>Padrão...</b> para cercas TR/PL/POR com seccionamentos, aterramentos, porteira e anotação (comandos <b>CERCA</b>, <b>CERCAPADRAO</b> e <b>CERCASELECAO</b>). Arraste qualquer parte da anotação (bolha, textos ou guia) para movê-la: a linha guia acompanha a bolha e mantém a ponta fixa no ponto da cerca.<br>O painel lateral aparece quando um elemento é selecionado (e pode ser aberto pelo botão do canto direito). No card do <b>poste</b> fica o <b>Cálculo de esforço</b> (Rust): use <b>Calcular esforço</b> para a rede ou <b>Vão regulador por poste</b> — clique no poste alvo e depois nos postes do vão regulador; o VR/VR5 é calculado a cada clique e <b>Enter</b> conclui / <b>Esc</b> cancela. Use a <b>busca</b> no topo para localizar poste (P12), barramento, cabo ou estrutura e dar zoom ao clicar na recomendação. O comando <b>LAYOUT</b> lista os layouts do projeto/arquivo para abrir em aba ou escolher um DXF/DWG externo (<b>LAYOUT nome</b> troca de aba).<br>Use <b>TRIM</b> para cortar linhas dentro de um contorno fechado e <b>DAN</b> para selecionar duas linhas e ver o arco com o ângulo. O <b>arruamento</b> gerado fica editável na camada ARRUAMENTO. Arraste anotações, textos e elementos com <b>Selecionar</b> ou <b>Mover (Ctrl+D)</b>.<br>Na aba <b>IA</b>, configure a API do OpenCode e servidores <b>MCP</b> (remoto por URL ou local por comando no app desktop) e use o <b>microfone</b> para ditar mensagens.</p>
      </section>
      <section class="ep-help-card">
        <h4>Atalhos essenciais</h4>
        <div class="ep-help-keys">
          <span><kbd>${at("selecionar")}</kbd> Selecionar</span>
          <span><kbd>${at("mover")}</kbd> Mover</span>
          <span><kbd>${at("poste")}</kbd> Poste</span>
          <span><kbd>${at("cabo-mt")}</kbd> Cabo MT</span>
          <span><kbd>${at("cabo-bt")}</kbd> Cabo BT</span>
          <span><kbd>${at("texto")}</kbd> Texto</span>
          <span><kbd>${at("linha")}</kbd> Linha</span>
          <span><kbd>${at("polilinha")}</kbd> Polilinha</span>
          <span><kbd>${at("retangulo")}</kbd> Retângulo</span>
          <span><kbd>${at("circulo")}</kbd> Círculo</span>
          <span><kbd>${at("arco")}</kbd> Arco</span>
          <span><kbd>${at("enquadrar")}</kbd> Enquadrar</span>
          <span><kbd>${at("snap")}</kbd> Snap</span>
          <span><kbd>${at("grade")}</kbd> Grade</span>
          <span><kbd>${at("orto")}</kbd> Orto</span>
          <span><kbd>${at("desfazer")}</kbd> Desfazer</span>
          <span><kbd>${at("comando")}</kbd> Comando</span>
          <span><kbd>${at("ajuda")}</kbd> Guia rápido</span>
        </div>
        <h4>Navegação</h4>
        <p>Roda do mouse = zoom · botão do meio (ou Espaço + arrastar) = mover a vista · duplo clique = editar ·
        <b>Esc</b> cancela a ferramenta atual · <b>Enter</b> conclui a polilinha.</p>
        <p>Na linha de comando funcionam <b>LINHA</b>, <b>PL</b>, <b>REC</b>, <b>CI</b>, <b>ARCO</b>, <b>POSTE</b>, <b>CABOMT</b>,
        <b>DAN</b>, <b>GEO</b>, <b>LAYOUT</b>, <b>DIAGNOSTICO</b> e <b>AJUDA</b>. Digite <b>AJUDA</b> na linha para abrir este guia.</p>
      </section>
    </div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epAjudaAtalhos" type="button">Configurar atalhos</button></div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelector("#epAjudaAtalhos")?.addEventListener("click", () => abrirModalAtalhos());
  });
}

function abrirModalDiagnostico() {
  const d = diagnosticarCompatibilidade({
    dxfTexto: S.dxf && S.dxf.text,
    dxfRes: S.dxfRes || null,
    xls: S.xlsRes || null,
    projeto: S.projeto || null,
    dwgInfo: S.dwgInfo || (S.dxf && S.dxf.dwgInfo) || null,
  });
  const badge = (ok, txt) => `<span class="ep-diag-badge ${ok ? "ok" : "warn"}">${escapeHtml(txt)}</span>`;
  const sec = (titulo, corpo, estado) => `
    <section class="ep-diag-sec">
      <div class="ep-diag-head"><h4>${escapeHtml(titulo)}</h4>${estado || ""}</div>
      ${corpo}
    </section>`;
  let html = `
    <h2>Diagnóstico de compatibilidade</h2>
    <div class="ep-modal-sub">Confere o que o NeoCAD reconhece no DWG/DXF/XLSX e valida o DXF gerado (round-trip).</div>`;
  if (!d.dwg && !d.dxf && !d.xlsx) {
    html += `<div class="ep-info-box">Nenhum arquivo carregado. Abra o DXF/DWG e o XLSX e rode a análise para ver o diagnóstico completo.</div>`;
  }
  // DWG
  if (d.dwg) {
    html += sec("DWG", `<p><b>${escapeHtml(d.dwg.nome)}</b> convertido para DXF via <b>${escapeHtml(d.dwg.conversor)}</b>.
      A conversão nativa usa <code>acadrust</code> (não exige CAD instalado). Se a leitura falhar, o programa tenta ODA File Converter / Teigha / dwg2dxf.</p>`,
      badge(true, "convertido"));
  } else {
    html += sec("DWG", `<p class="ep-diag-muted">Nenhum DWG carregado nesta sessão. Formatos DWG são abertos pela conversão nativa <code>acadrust</code> (R12 a 2018) com fallback para conversores externos instalados.</p>`, badge(false, "não usado"));
  }
  // DXF
  if (d.dxf) {
    const chips = (d.dxf.tipos || []).map(([t, n]) =>
      `<span class="ep-diag-chip ${ENTIDADES_OK.has(t) ? "" : "warn"}">${escapeHtml(t)} <b>${n}</b></span>`).join("");
    const lim = (d.dxf.naoSuportadas || []).length
      ? `<div class="ep-diag-list">${d.dxf.naoSuportadas.map((x) =>
        `<div><b>${escapeHtml(x.tipo)} (${x.qtd})</b> — ${escapeHtml(x.nota)}</div>`).join("")}</div>`
      : `<p class="ep-diag-ok">Todos os tipos de entidade encontrados são reconhecidos pelo visualizador.</p>`;
    html += sec("DXF",
      `<p>Versão <b>${escapeHtml(d.dxf.versao || "?")}</b> · <b>${d.dxf.total}</b> entidade(s) na seção ENTITIES` +
      (d.dxf.blocos || d.dxf.cabos ? ` · <b>${d.dxf.blocos}</b> poste(s) e <b>${d.dxf.cabos}</b> cabo(s) reconhecidos` : "") +
      ` · XDATA CadSuite: <b>${d.dxf.xdataCadsuite ? "sim" : "não"}</b> · linetypes: <b>${d.dxf.ltDefs || 0}</b></p>
       <div class="ep-diag-chips">${chips || '<span class="ep-diag-muted">Sem entidades em ENTITIES.</span>'}</div>
       ${lim}`,
      badge((d.dxf.naoSuportadas || []).length === 0, (d.dxf.naoSuportadas || []).length ? `${d.dxf.naoSuportadas.length} tipo(s) limitado(s)` : "compatível"));
  } else {
    html += sec("DXF", `<p class="ep-diag-muted">Nenhum DXF carregado.</p>`, "");
  }
  // XLSX
  if (d.xlsx) {
    html += sec("XLSX",
      `<p><b>${d.xlsx.abas}</b> abas · <b>${d.xlsx.postes}</b> postes · <b>${d.xlsx.redes}</b> linhas de rede
       (<b>${d.xlsx.redesSemDados}</b> sem condutor/operação) · <b>${d.xlsx.estruturas}</b> estruturas · <b>${d.xlsx.equipamentos}</b> equipamentos
       · UTM zona <b>${escapeHtml(d.xlsx.utmZona != null ? String(d.xlsx.utmZona) : "—")}</b></p>` +
      ((d.xlsx.faltando || []).length
        ? `<p class="ep-diag-warn">Abas opcionais ausentes: ${escapeHtml(d.xlsx.faltando.join(", "))}</p>`
        : `<p class="ep-diag-ok">Todas as abas esperadas foram encontradas.</p>`),
      badge((d.xlsx.faltando || []).length === 0, "lido"));
  } else {
    html += sec("XLSX", `<p class="ep-diag-muted">Nenhum XLSX carregado (opcional quando o DXF já contém os dados).</p>`, "");
  }
  // Saída
  if (d.saida) {
    if (d.saida.erro) {
      html += sec("Saída gerada", `<p class="ep-diag-warn">Falha ao gerar/validar o DXF: ${escapeHtml(d.saida.erro)}</p>`, badge(false, "erro"));
    } else {
      const chipsOut = (d.saida.tipos || []).slice(0, 14).map(([t, n]) =>
        `<span class="ep-diag-chip">${escapeHtml(t)} <b>${n}</b></span>`).join("");
      html += sec("Saída gerada (DXF CadSuite)",
        `<p>DXF AC1015 · <b>${(d.saida.bytes / 1024).toFixed(0)} KB</b> · <b>${d.saida.entidades}</b> entidade(s) ·
         XDATA CadSuite: <b>${d.saida.xdataCadsuite ? "sim" : "não"}</b></p>
         <p>Esperado: <b>${d.saida.postes}</b> postes, <b>${d.saida.trechos}</b> cabos, <b>${d.saida.textos}</b> textos livres,
         <b>${d.saida.desenhoUsuario}</b> desenho(s) do editor.<br>
         Relido do DXF gerado: <b>${d.saida.postesRelidos}</b> postes, <b>${d.saida.cabosRelidos}</b> cabos.</p>
         <div class="ep-diag-chips">${chipsOut}</div>
         ${d.saida.roundTripOk
           ? `<p class="ep-diag-ok">Round-trip conferido: o DXF gerado relê a mesma quantidade de postes e cabos.</p>`
           : `<p class="ep-diag-warn">Divergência no round-trip: confira postes/cabos relidos acima.</p>`}`,
        badge(d.saida.roundTripOk, d.saida.roundTripOk ? "round-trip OK" : "revisar"));
    }
  } else {
    html += sec("Saída gerada (DXF CadSuite)", `<p class="ep-diag-muted">Clique em <b>Analisar</b> para gerar e validar a saída.</p>`, "");
  }
  html += `<div class="ep-modal-actions"><div class="left"></div><button class="ep-btn" data-fechar type="button">Fechar</button></div>`;
  abrirModal(html);
}

const ENTIDADES_OK = new Set([
  "LINE", "LWPOLYLINE", "POLYLINE", "VERTEX", "SEQEND", "CIRCLE", "ARC", "ELLIPSE",
  "SOLID", "TRACE", "3DFACE", "POINT", "HATCH", "TEXT", "MTEXT", "ATTRIB", "INSERT",
]);

function abrirModalNovoProjeto() {
  if (!S.importPendente) S.importPendente = { dxf: null, xlsx: null };
  const pend = S.importPendente;
  const html = `
    <h2>Novo projeto</h2>
    <div class="ep-modal-sub">Escolha o <b>DXF/DWG</b> e/ou o <b>XLSX</b> e clique em <b>Finalizar</b> para analisar e abrir o projeto em uma nova aba.</div>
    <div class="ep-import-grid">
      <button class="ep-import-card" id="epImpDxf" type="button">
        <span class="ep-import-tag dxf">DXF / DWG</span>
        <span class="ep-import-name" id="epImpDxfNome">${pend.dxf ? escapeHtml(pend.dxf.name) : "Escolher DXF ou DWG..."}</span>
        <span class="ep-import-hint">DWG é convertido automaticamente (acadrust)</span>
      </button>
      <button class="ep-import-card" id="epImpXlsx" type="button">
        <span class="ep-import-tag xlsx">XLSX</span>
        <span class="ep-import-name" id="epImpXlsxNome">${pend.xlsx ? escapeHtml(pend.xlsx.name) : "Escolher XLSX do eProject..."}</span>
        <span class="ep-import-hint">Opcional quando o DXF/DWG já tem os dados</span>
      </button>
    </div>
    <details class="ep-import-opts">
      <summary>Opções de análise</summary>
      <div class="ep-import-opts-body">
        <label><input type="checkbox" id="epImpOptReconciliar" ${S.opcoes.reconciliar ? "checked" : ""}> Reconciliar DXF + XLSX</label>
        <label><input type="checkbox" id="epImpOptEstruturas" ${S.opcoes.sugerirEstruturas ? "checked" : ""}> Sugerir estruturas pela angulação</label>
        <label><input type="checkbox" id="epImpOptOriginal" ${S.opcoes.usarAnotacaoOriginal ? "checked" : ""}> Manter sempre a anotação original</label>
        <label>Tolerância poste-cabo: <input type="number" id="epImpOptTolerancia" value="${S.opcoes.toleranciaPoste}" step="0.5" min="0.5" max="50"> m</label>
      </div>
    </details>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epImpVazio" type="button">Criar projeto vazio</button></div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epImpFinalizar" type="button" ${pend.dxf || pend.xlsx ? "" : "disabled"}>Finalizar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const atualizar = () => {
      const p = S.importPendente || { dxf: null, xlsx: null };
      const nd = bg.querySelector("#epImpDxfNome"), nx = bg.querySelector("#epImpXlsxNome");
      if (nd) nd.textContent = p.dxf ? p.dxf.name : "Escolher DXF ou DWG...";
      if (nx) nx.textContent = p.xlsx ? p.xlsx.name : "Escolher XLSX do eProject...";
      bg.querySelector("#epImpDxf")?.classList.toggle("ok", !!p.dxf);
      bg.querySelector("#epImpXlsx")?.classList.toggle("ok", !!p.xlsx);
      const bf = bg.querySelector("#epImpFinalizar");
      if (bf) bf.disabled = !(p.dxf || p.xlsx);
    };
    const lerOpcoes = () => {
      const el = (id) => bg.querySelector(id);
      S.opcoes.reconciliar = !!el("#epImpOptReconciliar")?.checked;
      S.opcoes.sugerirEstruturas = !!el("#epImpOptEstruturas")?.checked;
      S.opcoes.usarAnotacaoOriginal = !!el("#epImpOptOriginal")?.checked;
      const t = parseFloat(String(el("#epImpOptTolerancia")?.value || "5").replace(",", "."));
      S.opcoes.toleranciaPoste = Number.isFinite(t) && t > 0 ? t : 5;
      try { localStorage.setItem("neogrid_eproject_opcoes", JSON.stringify(S.opcoes)); } catch (e) { /* */ }
    };
    bg.querySelector("#epImpDxf")?.addEventListener("click", async () => {
      lerOpcoes();
      const r = await ctx.escolherArquivoProjeto("dxf");
      if (r && r.error) toast.warning("Arquivo", r.error);
      atualizar();
    });
    bg.querySelector("#epImpXlsx")?.addEventListener("click", async () => {
      lerOpcoes();
      const r = await ctx.escolherArquivoProjeto("xlsx");
      if (r && r.error) toast.warning("Arquivo", r.error);
      atualizar();
    });
    bg.querySelector("#epImpVazio")?.addEventListener("click", () => {
      lerOpcoes(); fecharModal();
      if (ctx.novoDesenhoVazio) ctx.novoDesenhoVazio(true);
    });
    bg.querySelector("#epImpFinalizar")?.addEventListener("click", async () => {
      lerOpcoes();
      const b = bg.querySelector("#epImpFinalizar");
      if (b) { b.disabled = true; b.textContent = "Processando..."; }
      try {
        await ctx.finalizarImportacao();
        fecharModal();
      } catch (e) {
        toast.error("Falha ao abrir projeto", e && e.message || String(e));
        if (b) { b.disabled = false; b.textContent = "Finalizar"; }
      }
    });
    atualizar();
  });
}

function abrirModalLayouts(layouts, arquivo, aoEscolher, aoEscolherOutro) {
  const lista = (layouts || []).map((l, i) => {
    const ents = l.desenho || [];
    const blocos = ents.filter((e) => e.tipo === "INSERT").length;
    const metaOrigem = l.origem === "aba" ? " · aba aberta" : (l.origem === "arquivo" ? " · do arquivo" : "");
    return `<button type="button" class="ep-layout-row" data-layout-idx="${i}">
      <span class="ep-layout-nome">${escapeHtml(l.nome || ("Layout " + (i + 1)))}</span>
      <span class="ep-layout-meta">${ents.length} entidade(s)${blocos ? " · " + blocos + " bloco(s)" : ""}${metaOrigem}</span>
    </button>`;
  }).join("");
  const html = `
    <h2>Abrir layout do arquivo</h2>
    <div class="ep-modal-sub">Arquivo <b>${escapeHtml(arquivo || "")}</b>. O layout escolhido abre em uma <b>aba de layout na parte inferior</b> (como Model/Layout no CAD), separado do desenho.
      Selecione um bloco ou geometria, use <b>Ctrl+C</b>, volte para a aba <b>Modelo</b> e use <b>Ctrl+V</b> para colar no seu desenho.</div>
    <div class="ep-layout-list">${lista || '<div class="ep-empty-list">Nenhum layout encontrado.</div>'}</div>
    <div class="ep-modal-actions">
      <div class="left">${typeof aoEscolherOutro === "function" ? '<button class="ep-btn small" id="epLayoutsOutro" type="button">Escolher outro DXF/DWG…</button>' : ""}</div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelectorAll("[data-layout-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const l = (layouts || [])[Number(btn.dataset.layoutIdx)];
        fecharModal();
        if (l && typeof aoEscolher === "function") aoEscolher(l);
      });
    });
    bg.querySelector("#epLayoutsOutro")?.addEventListener("click", () => {
      fecharModal();
      aoEscolherOutro();
    });
  });
}

function abrirModalGeo() {
  if (!S.projeto) { toast.warning("Georreferenciamento", "Abra ou crie um projeto primeiro."); return; }
  const cfg = geoConfig(S.projeto);
  const det = detectarGeo(S.projeto);
  const b = det.bbox;
  const zonaAtual = cfg ? cfg.zona : (det.sugestao ? det.sugestao.zona : 24);
  const hemAtual = cfg ? cfg.hemisferio : (det.sugestao ? det.sugestao.hemisferio : "S");
  const cx = b ? (b.minx + b.maxx) / 2 : 0, cy = b ? (b.miny + b.maxy) / 2 : 0;
  const bboxTxt = b ? `X ${b.minx.toFixed(2)} a ${b.maxx.toFixed(2)} · Y ${b.miny.toFixed(2)} a ${b.maxy.toFixed(2)}` : "Sem geometria";
  const ref = (cfg && cfg.baseLocalX) || det.sugestao.baseLocalX || 0;
  const refY = (cfg && cfg.baseLocalY) || det.sugestao.baseLocalY || 0;
  const utmX = (cfg && cfg.baseUtmX) || det.sugestao.baseUtmX || 0;
  const utmY = (cfg && cfg.baseUtmY) || det.sugestao.baseUtmY || 0;
  const html = `
    <h2>Georreferenciar desenho</h2>
    <div class="ep-modal-sub">Define como as coordenadas do DXF/DWG correspondem ao UTM, para ativar mapa, arruamento e base de fundo.
      Coordenadas atuais do desenho: <span class="ep-mono">${escapeHtml(bboxTxt)}</span></div>
    <div class="ep-info-box" style="margin-top:0;margin-bottom:10px">
      <b>Dica:</b> se o desenho já está em UTM (X ~100.000–900.000 e Y em milhões), informe a zona e deixe referência local/UTM em 0.
      Se estiver em coordenadas locais, informe um ponto de referência e as coordenadas UTM dele.
    </div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Zona UTM</span><input type="number" id="epGeoZona" min="1" max="60" step="1" value="${zonaAtual}"></label>
      <label class="ep-field"><span>Hemisfério</span><select id="epGeoHem">
        <option value="S"${hemAtual === "S" ? " selected" : ""}>Sul</option>
        <option value="N"${hemAtual === "N" ? " selected" : ""}>Norte</option></select></label>
      <label class="ep-field"><span>Ponto local X (no desenho)</span><input type="number" id="epGeoLocalX" step="0.01" value="${ref}"></label>
      <label class="ep-field"><span>Ponto local Y (no desenho)</span><input type="number" id="epGeoLocalY" step="0.01" value="${refY}"></label>
      <label class="ep-field"><span>UTM Leste (E) desse ponto</span><input type="number" id="epGeoUtmX" step="0.01" value="${utmX}"></label>
      <label class="ep-field"><span>UTM Norte (N) desse ponto</span><input type="number" id="epGeoUtmY" step="0.01" value="${utmY}"></label>
      <label class="ep-field"><span>Escala (metros por unidade do desenho)</span><input type="number" id="epGeoEscala" step="0.0001" min="0.000001" value="${cfg ? cfg.escala : 1}"></label>
      <label class="ep-field"><span>Rotação (graus, anti-horário)</span><input type="number" id="epGeoRot" step="0.1" value="${cfg ? cfg.rotacao : 0}"></label>
    </div>
    <div class="ep-info-box" id="epGeoPreview"></div>
    <div class="ep-modal-actions">
      <div class="left">
        <button class="ep-btn small" id="epGeoCentro" type="button" title="Preencher ponto local com o centro do desenho">Usar centro do desenho</button>
      </div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epGeoSalvar" type="button">Aplicar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const v = (id) => Number(bg.querySelector(id)?.value || 0);
    const preview = () => {
      const p = bg.querySelector("#epGeoPreview");
      if (!p) return;
      const zona = Math.round(v("#epGeoZona")) || 24;
      const hem = bg.querySelector("#epGeoHem").value;
      const lx = v("#epGeoLocalX"), ly = v("#epGeoLocalY"), ux = v("#epGeoUtmX"), uy = v("#epGeoUtmY");
      const esc = v("#epGeoEscala") || 1;
      p.innerHTML = `Centro do desenho (${cx.toFixed(2)}, ${cy.toFixed(2)}) → UTM ` +
        `<b>${(ux + (cx - lx) * esc).toFixed(2)} E, ${(uy + (cy - ly) * esc).toFixed(2)} N</b> · zona ${zona}${hem}`;
    };
    bg.querySelector("#epGeoCentro")?.addEventListener("click", () => {
      bg.querySelector("#epGeoLocalX").value = cx.toFixed(2);
      bg.querySelector("#epGeoLocalY").value = cy.toFixed(2);
      preview();
    });
    ["#epGeoZona", "#epGeoHem", "#epGeoLocalX", "#epGeoLocalY", "#epGeoUtmX", "#epGeoUtmY", "#epGeoEscala", "#epGeoRot"]
      .forEach((id) => bg.querySelector(id)?.addEventListener("input", preview));
    preview();
    bg.querySelector("#epGeoSalvar")?.addEventListener("click", () => {
      const cfgNova = {
        zona: v("#epGeoZona") || 24,
        hemisferio: bg.querySelector("#epGeoHem").value,
        baseLocalX: v("#epGeoLocalX"), baseLocalY: v("#epGeoLocalY"),
        baseUtmX: v("#epGeoUtmX"), baseUtmY: v("#epGeoUtmY"),
        escala: v("#epGeoEscala") || 1, rotacao: v("#epGeoRot"),
      };
      definirGeo(S.projeto, cfgNova);
      S.base = null; S.baseRevisao = null;
      S._projToken = (S._projToken || 0) + 1;
      S._bgKey = null;
      fecharModal();
      ctx.renderTudo();
      ctx.draw();
      toast.success("Georreferenciamento aplicado", `UTM zona ${S.projeto.utmZona}${S.projeto.hemisferio} — mapa, arruamento e base habilitados.`);
    });
  });
}

function abrirModalCerca(modoInicial = "padrao", pre = {}) {
  if (!S.projeto) { toast.warning("Cerca", "Abra ou crie um projeto antes."); return; }
  const ed = S.editor;
  const cfg = Object.assign({}, CERCA_CFG_PADRAO, ed.cercaCfg || {}, pre || {});
  const qtdSel = (ed.cercaSel || []).length;
  const optTipo = CERCA.tipos.map((t) => `<option value="${t}"${cfg.tipo === t ? " selected" : ""}>${t} — ${escapeHtml(CERCA.tiposNome[t] || t)}</option>`).join("");
  const optFio = (atual) => CERCA.fiosTipos.map((f) => `<option value="${f}"${atual === f ? " selected" : ""}>${f} — ${escapeHtml(CERCA.fiosNome[f] || f)}</option>`).join("");
  const html = `
    <h2>Cerca padrão (CadSuite)</h2>
    <div class="ep-modal-sub">Cria a cerca na camada <b>${escapeHtml(CERCA.camada)}</b> com linetype <b>${escapeHtml(CERCA.linetype)}</b> (escala ${CERCA.escala}) e os blocos <b>SECC_CERCA</b> / <b>ATR_I</b>.<br>
      ${qtdSel > 0 ? `<b>${qtdSel} linha(s) selecionada(s)</b> para converter.` : "Nenhuma linha selecionada — use Converter seleção para escolher linhas/polilinhas/arcos e pressionar Enter."}</div>
    <div class="ep-form-grid">
      <label class="ep-field"><span>Tipo de cerca</span><select id="epCercaTipo">${optTipo}</select></label>
      <label class="ep-field"><span>Quantidade de fios (1-99)</span><input type="number" id="epCercaFios" min="1" max="99" step="1" value="${escapeHtml(cfg.fios)}"></label>
      <label class="ep-field"><span>Tipo de fio</span><select id="epCercaFio">${optFio(cfg.fio)}</select></label>
      <div class="ep-field" id="epCercaWrapFios2"><span>Fios do 2º batente (porteira)</span><input type="number" id="epCercaFios2" min="1" max="99" step="1" value="${escapeHtml(cfg.fios2)}"></div>
      <div class="ep-field" id="epCercaWrapFio2"><span>Fio do 2º batente</span><select id="epCercaFio2">${optFio(cfg.fio2)}</select></div>
      <label class="ep-field" id="epCercaWrapEsp"><span>Aterramento a cada (m)</span><input type="number" id="epCercaEspacamento" min="0.1" step="10" value="${escapeHtml(cfg.espacamento)}"></label>
      <label class="ep-field ep-check-line" id="epCercaWrapInicio" style="grid-column:1/-1"><input type="checkbox" id="epCercaNoInicio" ${cfg.noInicio !== false ? "checked" : ""}> Posicionar o 1º seccionamento no começo (a 5 m)</label>
    </div>
    <div class="ep-info-box">TR: seccionamentos a 3 m das pontas (sobra) + 3 aterramentos.<br>
      PL: seccionamento + aterramento + nota a cada X m (o 1º a 5 m do início).<br>
      POR: 3 m de sobra em cada ponta + porteira (2 m de largura); nota por batente.<br>
      Converter seleção: junta as linhas/polilinhas/arcos em uma polilinha e aplica o padrão.<br>
      Anotação: ATR-CERCA-&lt;TR|PL|POR&gt; &lt;fios&gt; &lt;FF|FL&gt;.</div>
    <div class="ep-modal-actions">
      <div class="left">
        <button class="ep-btn small" id="epCercaConverter" type="button" title="Converte as linhas selecionadas (ou inicia a seleção de linhas) aplicando o padrão">Converter seleção</button>
      </div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epCercaDesenhar" type="button">Desenhar padrão</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const atualizarCampos = () => {
      const tipo = q("epCercaTipo").value;
      const por = tipo === "POR";
      const pl = tipo === "PL";
      q("epCercaWrapFios2").style.display = por ? "" : "none";
      q("epCercaWrapFio2").style.display = por ? "" : "none";
      q("epCercaWrapEsp").style.display = pl ? "" : "none";
      q("epCercaWrapInicio").style.display = pl ? "" : "none";
    };
    const lerCfg = () => ({
      tipo: q("epCercaTipo").value,
      fios: Number(q("epCercaFios").value),
      fio: q("epCercaFio").value,
      fios2: Number(q("epCercaFios2").value),
      fio2: q("epCercaFio2").value,
      espacamento: Number(q("epCercaEspacamento").value),
      noInicio: !!q("epCercaNoInicio").checked,
    });
    q("epCercaTipo").addEventListener("change", atualizarCampos);
    atualizarCampos();
    q("epCercaDesenhar").addEventListener("click", () => {
      const norm = normalizarOpcoesCerca(lerCfg(), false);
      if (norm.erro) { toast.warning("Cerca padrão", norm.erro); return; }
      delete norm.erro;
      fecharModal();
      if (ctx.iniciarCercaPadrao) ctx.iniciarCercaPadrao(norm);
    });
    q("epCercaConverter").addEventListener("click", () => {
      const norm = normalizarOpcoesCerca(lerCfg(), true);
      if (norm.erro) { toast.warning("Cerca padrão", norm.erro); return; }
      delete norm.erro;
      const atual = ctx.cercaSelecionadaQtd ? ctx.cercaSelecionadaQtd() : (S.editor.cercaSel || []).length;
      fecharModal();
      if (atual > 0) { if (ctx.converterCercaSelecao) ctx.converterCercaSelecao(norm); }
      else if (ctx.iniciarConversaoCercaPadrao) ctx.iniciarConversaoCercaPadrao(norm);
    });
  });
}

/* -------------------------------------------------------- padronizacao ----- */
function abrirModalPadronizar() {
  if (!S.projeto) { toast.warning("Padronizar", "Abra ou analise um projeto antes."); return; }
  const opcoes = Object.assign({}, OPCOES_PADRONIZACAO_PADRAO);
  const html = `
    <h2>Padronizar projeto (eProject → CadSuite)</h2>
    <div class="ep-modal-sub">Normaliza em lote os dados vindos do eProject usando o catálogo e o padrão
      CadSuite: descrições de cabos, códigos de estruturas e anotações. Você pode conferir a prévia
      antes de aplicar; tudo entra como uma única alteração (Ctrl+Z desfaz).</div>
    <div class="ep-padron-ops">
      <label class="ep-check-line"><input type="checkbox" id="epPadCabos" checked> <b>Cabos</b> — descrições pelo catálogo CadSuite, operação e metragem mínima</label>
      <label class="ep-check-line"><input type="checkbox" id="epPadEstruturas" checked> <b>Estruturas</b> — códigos canônicos, B1..B4 → B1-MT..B4-MT, sem duplicatas</label>
      <label class="ep-check-line"><input type="checkbox" id="epPadAnotacoes" checked> <b>Anotações</b> — padrão CadSuite (automáticas, escala 1, posição reorganizada)</label>
    </div>
    <div class="ep-padron-preview" id="epPadPreview"></div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epPadAplicar" type="button">Aplicar padronização</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const lerOp = () => ({
      cabos: !!q("epPadCabos").checked,
      estruturas: !!q("epPadEstruturas").checked,
      anotacoes: !!q("epPadAnotacoes").checked,
    });
    const renderPreview = () => {
      const prev = preverPadronizacao(S.projeto, lerOp());
      const box = q("epPadPreview");
      if (!box) return;
      const linhas = [];
      if (lerOp().cabos) linhas.push(`<li><b>Cabos:</b> ${prev.cabos} trecho(s) — ${prev.cabosDescricao} descrição(ões), ${prev.cabosOperacao} operação(ões), ${prev.cabosMetragem} metragem(ns)</li>`);
      if (lerOp().estruturas) linhas.push(`<li><b>Estruturas:</b> ${prev.estruturas} poste(s) — ${prev.estruturasCampos} lista(s) de códigos normalizada(s)</li>`);
      if (lerOp().anotacoes) linhas.push(`<li><b>Anotações:</b> ${prev.anotacoes} anotação(ões) — ${prev.anotacoesPostes} poste(s), ${prev.anotacoesCabos} cabo(s)</li>`);
      box.innerHTML = linhas.length ? `<b>Prévia das alterações</b><ul>${linhas.join("")}</ul>` : "Selecione ao menos uma padronização.";
    };
    ["epPadCabos", "epPadEstruturas", "epPadAnotacoes"].forEach((id) => q(id)?.addEventListener("change", renderPreview));
    q("epPadAplicar")?.addEventListener("click", () => {
      const opt = lerOp();
      if (!opt.cabos && !opt.estruturas && !opt.anotacoes) { toast.warning("Padronizar", "Selecione ao menos uma opção."); return; }
      fecharModal();
      if (ctx.aplicarPadronizacao) ctx.aplicarPadronizacao(opt);
    });
    renderPreview();
  });
}

/* ---------------------------------------------------- biblioteca de blocos - */
function desenharPreviewBloco(canvas, bloco) {
  if (!canvas || !bloco) return;
  const W = 132, H = 88;
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  const c = canvas.getContext && canvas.getContext("2d");
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const bb = bloco.bbox || bboxPrimsBloco(bloco.prims || []);
  if (!bb) {
    c.fillStyle = "#64748b"; c.font = "10px sans-serif"; c.textAlign = "center";
    c.fillText("sem geometria", W / 2, H / 2);
    return;
  }
  const bw = Math.max(1e-6, bb[2] - bb[0]), bh = Math.max(1e-6, bb[3] - bb[1]);
  const pad = 10;
  const k = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
  const tx = (x) => W / 2 + (x - cx) * k;
  const ty = (y) => H / 2 - (y - cy) * k;
  c.lineJoin = "round"; c.lineCap = "round"; c.lineWidth = 1.15;
  for (const pr of bloco.prims || []) {
    if (!pr) continue;
    const cor = pr.color || (pr.aci === 1 ? "#ff6b6b" : pr.aci === 2 ? "#ffd166" : pr.aci === 3 ? "#4ade80" : "#cbd5e1");
    if (pr.t === "poly") {
      const pts = pr.pts || [];
      if (pts.length < 2) continue;
      c.beginPath();
      c.moveTo(tx(pts[0][0]), ty(pts[0][1]));
      for (let i = 1; i < pts.length; i++) c.lineTo(tx(pts[i][0]), ty(pts[i][1]));
      if (pr.closed) c.closePath();
      if (pr.fill) { c.fillStyle = cor; c.globalAlpha = 0.55; c.fill(); c.globalAlpha = 1; }
      c.strokeStyle = cor; c.stroke();
    } else if (pr.t === "circle") {
      const r = Math.max(0.2, (pr.r || 0) * k);
      c.beginPath(); c.arc(tx(pr.c[0]), ty(pr.c[1]), r, 0, Math.PI * 2);
      if (pr.fill) { c.fillStyle = cor; c.globalAlpha = 0.55; c.fill(); c.globalAlpha = 1; }
      c.strokeStyle = cor; c.stroke();
    } else if (pr.t === "hatch") {
      for (const lp of pr.loops || []) {
        if (!lp || lp.length < 3) continue;
        c.beginPath();
        c.moveTo(tx(lp[0][0]), ty(lp[0][1]));
        for (let i = 1; i < lp.length; i++) c.lineTo(tx(lp[i][0]), ty(lp[i][1]));
        c.closePath();
        c.strokeStyle = cor; c.globalAlpha = 0.7; c.stroke(); c.globalAlpha = 1;
      }
    } else if (pr.t === "point") {
      c.fillStyle = cor; c.beginPath(); c.arc(tx(pr.p[0]), ty(pr.p[1]), 1.6, 0, Math.PI * 2); c.fill();
    } else if (pr.t === "text") {
      c.fillStyle = cor; c.font = "8px sans-serif"; c.textAlign = "left"; c.textBaseline = "middle";
      c.fillText(String(pr.txt || "").slice(0, 12), tx(pr.p[0]), ty(pr.p[1]));
    }
  }
  // Origem do bloco (ponto de insercao)
  c.strokeStyle = "rgba(56,189,248,.55)"; c.lineWidth = 1;
  c.beginPath();
  c.moveTo(tx(0) - 4, ty(0)); c.lineTo(tx(0) + 4, ty(0));
  c.moveTo(tx(0), ty(0) - 4); c.lineTo(tx(0), ty(0) + 4);
  c.stroke();
}

function abrirModalBlocos() {
  const html = `
    <h2>Biblioteca de blocos</h2>
    <div class="ep-modal-sub">Importe um <b>DXF</b> para listar todos os blocos com preview e embuta no usuário (sem depender do DXF externo).
      A escala padrão é <b>1:1</b>. Códigos de família ganham sufixo por operação
      (<b>PR_I</b> Instalando, <b>PR_E</b> Existente/Manter, <b>PR_R</b> Removendo) ou podem ser símbolos soltos.
      Blocos do usuário prevalecem sobre os padrões CadSuite; os blocos originais de DWG/DXF do projeto continuam dinâmicos.</div>
    <div class="ep-blocos-toolbar">
      <button class="ep-btn small primary" id="epBlocosEscolher" type="button">Escolher DXF</button>
      <button class="ep-btn small" id="epBlocosExportJson" type="button">Exportar JSON</button>
      <button class="ep-btn small" id="epBlocosExportDxf" type="button">Exportar DXF</button>
      <span class="ep-blocos-arq" id="epBlocosArquivoNome">Nenhum DXF selecionado</span>
    </div>
    <div class="ep-blocos-section hidden" id="epBlocosImportWrap">
      <div class="ep-blocos-head"><span>Blocos encontrados no DXF</span> <span class="ep-blocos-meta" id="epBlocosQtd"></span></div>
      <div class="ep-blocos-import-tools">
        <label class="ep-blocos-inline">Escala padrão da importação <input type="text" id="epBlocosEscalaGlobal" value="1:1" title="Numérica com padrão 1:1; aceita 1:1, 1:50 ou 0.02"></label>
        <label class="ep-check-line"><input type="checkbox" id="epBlocosMarcarTodos" checked> Marcar todos</label>
        <button class="ep-btn small primary" id="epBlocosImportarSel" type="button">Embutir selecionados no usuário</button>
      </div>
      <div class="ep-blocos-import-list" id="epBlocosImportList"></div>
    </div>
    <div class="ep-blocos-section">
      <div class="ep-blocos-head"><span>Biblioteca ativa (usuário + CadSuite)</span> <span class="ep-blocos-meta" id="epBlocosTotal"></span></div>
      <div class="ep-info-box">Em <b>Onde usar</b> (blocos do usuário) escolha em quais operações e contextos o bloco deve aparecer — ex.: <b>ATR_I</b> somente em <b>Instalando</b> / <b>Cerca</b>. Vazio = qualquer operação/contexto.</div>
      <div class="ep-blocos-grid" id="epBlocosLista"></div>
    </div>
    <div class="ep-info-box" id="epBlocosStatus"></div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epBlocosRecarregar" type="button">Recarregar JSON salvo</button></div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const importacao = { arquivo: "", blocos: [] };

    const renderStatus = () => {
      const st = estadoBibliotecaBlocos();
      const el = q("epBlocosStatus");
      if (!el) return;
      const onde = st.persistencia === "arquivo" ? ("arquivo: " + (st.caminho || "%LOCALAPPDATA%\\NeoGrid\\blocos\\blocos-usuario.json"))
        : st.persistencia === "localStorage" ? "armazenamento local do app (modo web/preview)"
        : "memória da sessão";
      el.innerHTML = `<b>${st.total}</b> bloco(s) do usuário · persistência: ${escapeHtml(onde)}` +
        (st.erro ? ` · <span class="ep-blocos-warn">${escapeHtml(st.erro)}</span>` : "");
    };

    let blocoCfgAberto = null;
    const renderBiblioteca = () => {
      const grid = q("epBlocosLista");
      if (!grid) return;
      const lista = listarBibliotecaBlocos();
      const usr = lista.filter((b) => b.origem !== "cadSuite").length;
      if (q("epBlocosTotal")) q("epBlocosTotal").textContent = `${usr} usuário · ${lista.length - usr} CadSuite`;
      grid.innerHTML = lista.length ? lista.map((b, i) => {
        const ehUsr = b.origem !== "cadSuite";
        const badge = ehUsr ? "Usuário" : "CadSuite";
        const fam = b.generico ? `${b.codigo} (solto)` : `${b.codigo}_${b.variante}`;
        const esc = formatarEscalaBloco(b.escalaPadrao);
        const bb = b.bbox ? `${b.bbox[0].toFixed(2)}, ${b.bbox[1].toFixed(2)} → ${b.bbox[2].toFixed(2)}, ${b.bbox[3].toFixed(2)}` : "sem geometria";
        const cfgAberto = ehUsr && blocoCfgAberto === b.id;
        const ops = Array.isArray(b.operacoes) ? b.operacoes : [];
        const ctxs = Array.isArray(b.contextos) ? b.contextos : [];
        let cfgHtml = "";
        if (cfgAberto) {
          const opsHtml = OPERACOES_BLOCO.map((o) =>
            `<label class="ep-bloc-chk"><input type="checkbox" data-cfg-op value="${escapeHtml(o)}"${ops.includes(o) ? " checked" : ""}> ${escapeHtml(o)}</label>`
          ).join("");
          const ctxHtml = CONTEXTOS_BLOCO.map(([id, nome]) =>
            `<label class="ep-bloc-chk"><input type="checkbox" data-cfg-ctx value="${escapeHtml(id)}"${ctxs.includes(id) ? " checked" : ""}> ${escapeHtml(nome)}</label>`
          ).join("");
          cfgHtml = `<div class="ep-bloc-uso" data-cfg-box>
            <div class="ep-bloc-uso-title">Onde usar — operações</div>
            <div class="ep-bloc-chks">${opsHtml}</div>
            <div class="ep-bloc-uso-title">Contextos</div>
            <div class="ep-bloc-chks">${ctxHtml}</div>
            <div class="ep-bloc-uso-hint">Sem marcas = aparece em qualquer operação/contexto. Ex.: ATR_I só em Instalando.</div>
            <div class="ep-bloc-card-actions">
              <button type="button" class="ep-btn small primary ep-bloc-cfg-save" data-id="${escapeHtml(b.id)}">Salvar onde usar</button>
              <button type="button" class="ep-btn small ep-bloc-cfg-cancel">Cancelar</button>
            </div>
          </div>`;
        }
        const acoes = ehUsr
          ? `<button type="button" class="ep-btn small ep-bloc-cfg" data-id="${escapeHtml(b.id)}" title="Configurar operações e contextos em que o bloco aparece">Onde usar</button>` +
            `<button type="button" class="ep-btn small ep-bloc-remove" data-nome="${escapeHtml(b.nome)}">Remover</button>`
          : "";
        return `<div class="ep-bloc-card${ehUsr ? " usuario" : ""}${cfgAberto ? " cfg-open" : ""}">
          <canvas class="ep-bloc-canvas" data-preview="${i}"></canvas>
          <div class="ep-bloc-info">
            <div class="ep-bloc-name" title="${escapeHtml(b.nome)}">${escapeHtml(b.nome)}</div>
            <div class="ep-bloc-tags"><span class="ep-bloc-badge ${ehUsr ? "user" : "cs"}">${badge}</span>
              <span class="ep-bloc-meta">${escapeHtml(fam)} · escala ${escapeHtml(esc)}</span></div>
            <div class="ep-bloc-meta">${escapeHtml(bb)} · ${(b.prims || []).length} prim.</div>
            <div class="ep-bloc-meta ep-bloc-uso-resumo" title="${escapeHtml(descreverUsoBloco(b))}">Onde usar: ${escapeHtml(descreverUsoBloco(b))}</div>
            <div class="ep-bloc-card-actions">${acoes}</div>
            ${cfgHtml}
          </div>
        </div>`;
      }).join("") : '<div class="ep-empty-list">Nenhum bloco na biblioteca.</div>';
      grid.querySelectorAll("[data-preview]").forEach((cv) => {
        const b = lista[Number(cv.dataset.preview)];
        desenharPreviewBloco(cv, b);
      });
      grid.querySelectorAll(".ep-bloc-cfg").forEach((btn) => {
        btn.addEventListener("click", () => {
          blocoCfgAberto = blocoCfgAberto === btn.dataset.id ? null : btn.dataset.id;
          renderBiblioteca();
        });
      });
      grid.querySelectorAll(".ep-bloc-cfg-cancel").forEach((btn) => {
        btn.addEventListener("click", () => { blocoCfgAberto = null; renderBiblioteca(); });
      });
      grid.querySelectorAll(".ep-bloc-cfg-save").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const box = btn.closest(".ep-bloc-card")?.querySelector("[data-cfg-box]");
          if (!box) return;
          const operacoes = Array.from(box.querySelectorAll("[data-cfg-op]:checked")).map((el) => el.value);
          const contextos = Array.from(box.querySelectorAll("[data-cfg-ctx]:checked")).map((el) => el.value);
          const r = await atualizarBlocoUsuario(btn.dataset.id, { operacoes, contextos });
          if (r && r.ok) {
            toast.success("Onde usar atualizado", descreverUsoBloco(r.bloco));
            blocoCfgAberto = null;
            renderBiblioteca();
          } else toast.warning("Blocos", (r && r.error) || "falha ao salvar");
        });
      });
      grid.querySelectorAll(".ep-bloc-remove").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const r = await removerBlocoUsuario(btn.dataset.nome);
          if (r && r.ok) {
            toast.success("Bloco removido", btn.dataset.nome);
            renderBiblioteca();
            renderStatus();
          } else toast.warning("Blocos", (r && r.error) || "falha ao remover");
        });
      });
      renderStatus();
    };

    const renderImportacao = () => {
      const wrap = q("epBlocosImportWrap");
      const list = q("epBlocosImportList");
      if (!wrap || !list) return;
      if (!importacao.blocos.length) { wrap.classList.add("hidden"); return; }
      wrap.classList.remove("hidden");
      if (q("epBlocosQtd")) q("epBlocosQtd").textContent = `(${importacao.blocos.length})`;
      if (q("epBlocosArquivoNome")) q("epBlocosArquivoNome").textContent = importacao.arquivo || "DXF";
      const escGlobal = (q("epBlocosEscalaGlobal") && q("epBlocosEscalaGlobal").value) || "1:1";
      list.innerHTML = importacao.blocos.map((b, i) => {
        const dv = derivarCodigoVariante(b.nome);
        const opsPadrao = dv.generico || !dv.variante ? [] : [({ I: "Instalando", E: "Existente", R: "Removendo", S: "Substituindo" })[dv.variante]].filter(Boolean);
        return `<div class="ep-bloc-import-row" data-i="${i}">
          <label class="ep-check-line ep-bloc-import-chk"><input type="checkbox" class="ep-bloc-sel" ${b.vazia ? "" : "checked"}></label>
          <canvas class="ep-bloc-canvas" data-preview-imp="${i}"></canvas>
          <div class="ep-bloc-import-fields">
            <div class="ep-bloc-import-name"><b>${escapeHtml(b.nome)}</b>
              <span class="ep-bloc-meta">${(b.prims || []).length} primitiva(s)${b.vazia ? " · vazio" : ""}</span></div>
            <div class="ep-bloc-import-inputs">
              <label>Código/família <input type="text" class="ep-bloc-cod" value="${escapeHtml(dv.codigo)}" autocomplete="off"></label>
              <label>Escala <input type="text" class="ep-bloc-esc" value="${escapeHtml(escGlobal)}" title="Numérica; padrão 1:1. Ex.: 1:1, 1:50, 0.02"></label>
              <label class="ep-check-line"><input type="checkbox" class="ep-bloc-gen" ${dv.generico ? "checked" : ""}> Símbolo solto</label>
              <label class="ep-bloc-import-ops">Operações <select class="ep-bloc-operacoes" multiple title="Onde usar (Ctrl/clique para múltiplas; vazio = qualquer)">${OPERACOES_BLOCO.map((o) => `<option value="${escapeHtml(o)}"${opsPadrao.includes(o) ? " selected" : ""}>${escapeHtml(o)}</option>`).join("")}</select></label>
            </div>
          </div>
        </div>`;
      }).join("");
      list.querySelectorAll("[data-preview-imp]").forEach((cv) => {
        desenharPreviewBloco(cv, importacao.blocos[Number(cv.dataset.previewImp)]);
      });
    };

    const carregarTexto = (nome, texto) => {
      importacao.arquivo = nome || "blocos.dxf";
      const res = lerBlocosDxf(texto);
      importacao.blocos = res.blocos || [];
      renderImportacao();
      if (!importacao.blocos.length) toast.info("Blocos", "Nenhum bloco encontrado no DXF.");
      for (const av of res.avisos || []) toast.info("Blocos", av);
    };

    const lerArquivoFallback = () => new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file"; inp.accept = ".dxf,.dwg"; inp.style.display = "none";
      document.body.appendChild(inp);
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if (!f) { resolve({ canceled: true }); return; }
        try {
          if (/\.dwg$/i.test(f.name)) { resolve({ error: "DWG na importacao de blocos requer o app desktop; salve como DXF no CAD." }); return; }
          const buf = await f.arrayBuffer();
          resolve({ ok: true, name: f.name, text: new TextDecoder("utf-8").decode(buf) });
        } catch (e) { resolve({ error: e.message || String(e) }); }
      };
      inp.click();
    });

    q("epBlocosEscolher")?.addEventListener("click", async () => {
      try {
        const r = ctx.lerArquivoBlocosDxf ? await ctx.lerArquivoBlocosDxf() : await lerArquivoFallback();
        if (!r || r.canceled) return;
        if (r.error) throw new Error(r.error);
        carregarTexto(r.name, r.text);
        toast.success("DXF lido", `${importacao.blocos.length} bloco(s) encontrado(s) em ${r.name || "DXF"}`);
      } catch (e) {
        toast.error("Falha ao ler DXF", e.message || String(e));
      }
    });

    q("epBlocosEscalaGlobal")?.addEventListener("change", () => {
      const val = q("epBlocosEscalaGlobal").value || "1:1";
      const norm = normalizarEscalaBloco(val);
      q("epBlocosEscalaGlobal").value = formatarEscalaBloco(norm);
      bg.querySelectorAll(".ep-bloc-esc").forEach((inp) => { inp.value = formatarEscalaBloco(norm); });
    });
    q("epBlocosMarcarTodos")?.addEventListener("change", () => {
      const on = !!q("epBlocosMarcarTodos").checked;
      bg.querySelectorAll(".ep-bloc-sel").forEach((chk) => { chk.checked = on; });
    });

    q("epBlocosImportarSel")?.addEventListener("click", async () => {
      const rows = Array.from(bg.querySelectorAll(".ep-bloc-import-row"));
      const novos = [];
      for (const row of rows) {
        if (!row.querySelector(".ep-bloc-sel")?.checked) continue;
        const b = importacao.blocos[Number(row.dataset.i)];
        if (!b || b.vazia || !(b.prims || []).length) continue;
        const codigo = String(row.querySelector(".ep-bloc-cod")?.value || "").trim().toUpperCase();
        const dv = derivarCodigoVariante(b.nome);
        const generico = !!row.querySelector(".ep-bloc-gen")?.checked;
        const escala = row.querySelector(".ep-bloc-esc")?.value || "1:1";
        const operacoes = Array.from(row.querySelector(".ep-bloc-operacoes")?.selectedOptions || []).map((o) => o.value);
        const bloco = criarBlocoUsuario({
          nome: b.nome,
          codigo: codigo || dv.codigo,
          familia: codigo || dv.codigo,
          variante: generico ? "" : dv.variante,
          generico,
          operacoes,
          escalaPadrao: normalizarEscalaBloco(escala),
          origem: "dxf",
          arquivoOrigem: importacao.arquivo,
          prims: b.prims,
          bbox: b.bbox,
        });
        if (bloco) novos.push(bloco);
      }
      if (!novos.length) {
        toast.warning("Blocos", "Selecione ao menos um bloco com geometria para embutir.");
        return;
      }
      const r = await adicionarBlocosUsuario(novos);
      if (r && r.ok) {
        let msg = `${novos.length} bloco(s) embutido(s) no usuário`;
        if (r.salvo && !r.salvo.ok) msg += " · aviso: JSON não gravado (" + (r.salvo.error || "sem persistência") + ")";
        else if (r.salvo && r.salvo.persistencia) msg += " · " + r.salvo.persistencia;
        toast.success("Blocos cadastrados", msg);
        importacao.blocos = [];
        renderImportacao();
        renderBiblioteca();
        renderStatus();
      } else {
        toast.warning("Blocos", (r && r.error) || "não foi possível cadastrar");
      }
    });

    q("epBlocosExportJson")?.addEventListener("click", async () => {
      try {
        const conteudo = exportarJsonBlocos();
        const r = ctx.salvarTexto
          ? await ctx.salvarTexto({
              titulo: "Exportar biblioteca de blocos (JSON)",
              nomePadrao: "neogrid_blocos.json",
              filtros: [{ name: "JSON", extensions: ["json"] }],
              conteudo,
            })
          : null;
        if (r && r.salvo) toast.success("JSON de blocos exportado", r.caminho || "neogrid_blocos.json");
        else if (!ctx.salvarTexto) toast.warning("Exportar JSON", "Salvamento de arquivos indisponível neste ambiente.");
      } catch (e) { toast.error("Falha ao exportar JSON", e.message || String(e)); }
    });

    q("epBlocosExportDxf")?.addEventListener("click", async () => {
      try {
        const conteudo = escreverDxfBlocos();
        const r = ctx.salvarTexto
          ? await ctx.salvarTexto({
              titulo: "Exportar biblioteca de blocos (DXF)",
              nomePadrao: "neogrid_blocos.dxf",
              filtros: [{ name: "Desenho DXF", extensions: ["dxf"] }],
              conteudo,
            })
          : null;
        if (r && r.salvo) toast.success("DXF de blocos exportado", r.caminho || "neogrid_blocos.dxf");
        else if (!ctx.salvarTexto) toast.warning("Exportar DXF", "Salvamento de arquivos indisponível neste ambiente.");
      } catch (e) { toast.error("Falha ao exportar DXF", e.message || String(e)); }
    });

    q("epBlocosRecarregar")?.addEventListener("click", async () => {
      await carregarBlocosUsuario({ local: false });
      renderBiblioteca();
      toast.info("Blocos", "Biblioteca recarregada do JSON salvo.");
    });

    const pararOuvinte = registrarOuvinteBlocos(() => { renderBiblioteca(); });
    S._modalCleanup = () => { try { pararOuvinte(); } catch (e) { /* */ } };
    renderBiblioteca();
    renderImportacao();
  });
}

return {
  abrirModalPoste, abrirModalCabo, fecharModal,
  abrirModalVincularBarramento, abrirModalVincularTodos, abrirModalCabosLote,
  abrirModalOffset, abrirModalCamadas, abrirModalAlteracoes, abrirModalPonte,
  abrirModalFind, abrirModalArruamento, abrirModalTexto, abrirModalAtalhos,
  abrirModalAjuda, abrirModalDiagnostico, abrirModalNovoProjeto, abrirModalLayouts, abrirModalGeo,
  abrirModalCerca, abrirModalBlocos, abrirModalPadronizar,
};
}
