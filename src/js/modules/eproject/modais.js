/* Modais de edicao de poste e cabo do Pre-processador. */

import { $ } from "../../core/dom.js";
import { S, escapeHtml, acharPoste, acharTrecho } from "./estado.js";
import { toast } from "../../ui/toast.js";
import { revalidarEstruturas } from "./analise.js";
import { descricaoFinal, CABOS_MT, CABOS_BT, numeroFases } from "./catalogo.js";
import { candidatosBarramento, aplicarBarramento, obterPostesBase } from "./base.js";
import { listaLayers, deslocarParalelo, adicionarTextoEditor, atualizarTextoEditor, removerTextoEditor, configCaboPadrao, normalizarConfigCabo } from "./editor.js";
import { buscarEstruturas, ESTRUTURAS } from "./estruturas-catalogo.js";
import { ACOES_ATALHO, atalhoDe, definirAtalho, restaurarAtalhosPadrao, comboDoEvento } from "./atalhos.js";
import {
  ACOES_BARRA, barraAcoesIds, salvarBarraAcoes, restaurarBarraAcoesPadrao,
  BARRA_POSICOES, posicaoBarraAtual, salvarPosicaoBarra,
} from "./barra-acoes.js";
import { diagnosticarCompatibilidade } from "./diagnostico.js";
import { ESTILOS_TEXTO, normalizarEstilo, normalizarHalign, normalizarValign } from "./texto.js";
import { abrirColorPicker, atualizarBotaoCor, htmlBotaoCor, normalizarCor } from "./cores.js";
import { definirGeo, detectarGeo, geoConfig, bboxDesenho } from "./geo.js";
import { latLonParaUtm, utmParaLatLon } from "./mapa.js";
import { CERCA, CERCA_CFG_PADRAO, normalizarOpcoesCerca } from "./cerca.js";
import { lerBlocosDxf, escreverDxfBlocos } from "./dxf.js";
import {
  derivarCodigoVariante, normalizarEscalaBloco, formatarEscalaBloco, formatarFatorEscala,
  criarBlocoUsuario, adicionarBlocosUsuario, atualizarBlocoUsuario, removerBlocoUsuario, removerBlocoBiblioteca,
  listarBibliotecaBlocos, listarBlocosOcultos,
  exportarJsonBlocos, importarJsonBlocos, estadoBibliotecaBlocos, carregarBlocosUsuario, codigosEstruturasUsuario,
  registrarOuvinteBlocos, bboxPrimsBloco, descreverUsoBloco, OPERACOES_BLOCO, CONTEXTOS_BLOCO,
  limparBlocosUsuario, testarRegraEstrutura,
} from "./blocos-usuario.js";
import { listarBlocosDoProjeto } from "./blocos-projeto.js";
import { preverPadronizacao, OPCOES_PADRONIZACAO_PADRAO } from "./padronizacao.js";
import {
  perfilAtivo, perfilEmbutido, perfisEmbutidos, atualizarPerfil, restaurarPerfilEmbutido,
  exportarPerfilJson, exportarCodigoPerfil, perfilTemRascunho,
} from "./perfil.js";
import { anotacaoPoste, anotacaoCabo, adicionarRamalPoste, removerRamalPoste } from "./anotacao.js";
import { htmlRamaisControles, ligarControlesRamais } from "./ramais-ui.js";
import {
  quantidadePostesDe, posicoesPostes, normalizarPostesExtras,
  normalizarQuantidadePostes, MAX_POSTES_POR_PONTO,
} from "./postes.js";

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

function abrirModalRenumerarPoste(numero) {
  const p = acharPoste(numero);
  if (!p) return;
  const html = `
    <h2>Editar número do ponto</h2>
    <div class="ep-modal-sub">Altera o número do poste <b>${escapeHtml(p.id)}</b> e atualiza os cabos ligados a ele.</div>
    <div class="ep-form-grid">
      <label class="ep-field full"><span>Novo número do poste</span>
        <input type="number" id="epRenNumPoste" min="1" step="1" value="${p.numero}" autofocus></label>
    </div>
    <div class="ep-info-box" id="epRenPosteAviso">O número deve ser único no projeto. Ex.: 12 para P12.</div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epRenPosteSalvar" type="button">Salvar número</button>
    </div>`;
  abrirModal(html, (bg) => {
    const inp = bg.querySelector("#epRenNumPoste");
    const aviso = bg.querySelector("#epRenPosteAviso");
    const salvar = () => {
      const novo = parseInt(String((inp && inp.value) || "").trim(), 10);
      if (!Number.isInteger(novo) || novo <= 0) {
        if (aviso) aviso.textContent = "Informe um número inteiro maior que zero.";
        if (inp) inp.focus();
        return;
      }
      if (novo === p.numero) { fecharModal(); return; }
      if (S.projeto && S.projeto.postes.some((q) => q !== p && q.numero === novo)) {
        if (aviso) aviso.textContent = `Já existe o poste P${novo}. Escolha outro número.`;
        if (inp) inp.focus();
        return;
      }
      const antigo = p.numero;
      fecharModal();
      const ok = ctx.executarEdicao(`Renumerar poste P${antigo} → P${novo}`, () => {
        p.numero = novo;
        if (S.projeto) {
          for (const t of S.projeto.trechos || []) {
            if (t.origem === antigo) t.origem = novo;
            if (t.destino === antigo) t.destino = novo;
          }
          S.projeto.postes.sort((a, b) => a.numero - b.numero);
          if (Array.isArray(S.projeto.desenho)) S.projeto._desenhoRev = (S.projeto._desenhoRev || 0) + 1;
        }
        if (S.selecionado && S.selecionado.tipo === "poste" && S.selecionado.numero === antigo) S.selecionado.numero = novo;
        if (S.editor && S.editor.selecionados && typeof S.editor.selecionados.delete === "function") {
          if (S.editor.selecionados.has("poste:" + antigo)) {
            S.editor.selecionados.delete("poste:" + antigo);
            S.editor.selecionados.add("poste:" + novo);
          }
        }
        if (S.calculo) {
          if (S.calculo.selecionado && String(S.calculo.selecionado).toUpperCase() === "P" + antigo) S.calculo.selecionado = "P" + novo;
          if (S.calculo.offsets && typeof S.calculo.offsets === "object") {
            const novos = {};
            for (const [k, v] of Object.entries(S.calculo.offsets)) {
              const nk = k.replace(new RegExp("^poste:P" + antigo + ":"), "poste:P" + novo + ":")
                .replace(new RegExp("^dir:P" + antigo + ":"), "dir:P" + novo + ":")
                .replace(new RegExp("^ang:P" + antigo + "$"), "ang:P" + novo);
              novos[nk] = v;
            }
            S.calculo.offsets = novos;
          }
          if (S.calculo.resultado) S.calculo.desatualizado = true;
        }
        revalidarEstruturas(S.projeto);
        return true;
      });
      if (ok && ctx.renderTudo) ctx.renderTudo();
      if (ctx.draw) ctx.draw();
      if (ok) toast.success("Ponto renumerado", `P${antigo} agora é P${novo}.`);
    };
    bg.querySelector("#epRenPosteSalvar")?.addEventListener("click", salvar);
    inp?.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); salvar(); } });
  });
}

function abrirModalEscolhaAmarracao(numero, opcoes, aoEscolher) {
  const lista = Array.isArray(opcoes) ? opcoes.filter((o) => o && o.valor != null) : [];
  const html = `
    <h2>Vão regulador · P${escapeHtml(numero)}</h2>
    <div class="ep-modal-sub">O poste <b>P${escapeHtml(numero)}</b> tem cabos <b>MT</b> e <b>BT</b>. Informe para qual vão regulador é esta marcação:</div>
    <div class="ep-modal-actions" style="justify-content:flex-start; flex-wrap:wrap">
      ${lista.map((o) => `<button type="button" class="ep-btn small${o.primario ? " primary" : ""}" data-amarracao-op="${escapeHtml(o.valor)}">${escapeHtml(o.label || o.valor)}</button>`).join("")}
    </div>
    <div class="ep-modal-actions">
      <button type="button" class="ep-btn" data-fechar>Cancelar</button>
    </div>`;
  abrirModal(html, (bg) => {
    bg.querySelectorAll("[data-amarracao-op]").forEach((b) => {
      b.addEventListener("click", () => {
        const v = String(b.dataset.amarracaoOp || "");
        fecharModal();
        if (typeof aoEscolher === "function") aoEscolher(v);
      });
    });
  });
}

function abrirModalPoste(numero) {
  const p = acharPoste(numero);
  if (!p) return;
  const ramaisInicial = String(p.ramais || "").replace(/\r/g, "").trim();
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
  const qtdPostesIni = quantidadePostesDe(p);
  const html = `
    <h2>Poste ${escapeHtml(p.id)}</h2>
    <div class="ep-modal-sub">Código <b>${escapeHtml(p.codigoDescricao)}</b>${p.semDados ? ' · <span style="color:#fcd34d">sem dados no eProject</span>' : ""} · ${p.encontradoNoDxf ? "localizado no DXF" : "fora do DXF"}</div>
    <div class="ep-form-grid">
      <label class="ep-field full" id="epFPostBarrWrap"><span>Barramento</span><input type="text" id="epFPostBarr" value="${escapeHtml(p.baterramento || "")}" placeholder="Ex.: H044357"></label>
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
      <label class="ep-field"><span>Quantidade de postes <small>mesma anotação</small></span>
        <input type="number" id="epFPostQtd" min="1" max="${MAX_POSTES_POR_PONTO}" step="1" value="${qtdPostesIni}" title="Quantidade de postes deste ponto (ex.: 2 para estrutura HTE). Todos compartilham a mesma anotação."></label>
      <div class="ep-field full" id="epFPostExtrasWrap" style="display:none">
        <span>Postes adicionais <small>rotação e posição independentes</small></span>
        <div class="ep-postes-extras-list" id="epFPostExtrasList"></div>
      </div>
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
      <div class="ep-field full" id="epFPostRamaisWrap"><span>Ramais <small>quantidade e tipo</small></span>${htmlRamaisControles(ramaisInicial, "epFPostRamal", 1)}</div>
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
    let ramaisAtual = ramaisInicial;
    let uiRamais = null;
    uiRamais = ligarControlesRamais(bg, "epFPostRamal", {
      aoAdicionar: (tipo, qtd, fase) => {
        ramaisAtual = adicionarRamalPoste(ramaisAtual, tipo, qtd, fase);
        if (uiRamais) uiRamais.atualizarLista(ramaisAtual);
      },
      aoRemover: (indice) => {
        ramaisAtual = removerRamalPoste(ramaisAtual, indice);
        if (uiRamais) uiRamais.atualizarLista(ramaisAtual);
      },
    });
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
    const qtdInput = q("epFPostQtd");
    const extrasWrap = q("epFPostExtrasWrap");
    const extrasList = q("epFPostExtrasList");
    let extrasAtuais = posicoesPostes(p).slice(1).map((e) => ({ rot: e.rot, dx: e.dx, dy: e.dy }));
    const rotPrincipalInput = () => {
      const v = parseFloat(String(rotInput.value || "0").replace(",", "."));
      return Number.isFinite(v) ? ((v % 360) + 360) % 360 : (Number(p.rotacao) || 0);
    };
    const salvarExtrasDoForm = () => {
      if (!extrasList) return;
      extrasList.querySelectorAll("[data-extra-idx]").forEach((el) => {
        const i = Number(el.dataset.extraIdx);
        const campo = el.dataset.extraCampo;
        if (!Number.isInteger(i) || i < 0 || !campo) return;
        const v = parseFloat(String(el.value || "").replace(",", "."));
        if (!Number.isFinite(v)) return;
        if (!extrasAtuais[i]) extrasAtuais[i] = { rot: rotPrincipalInput(), dx: 0, dy: 0 };
        extrasAtuais[i][campo] = v;
      });
    };
    const coletarPostesForm = () => {
      salvarExtrasDoForm();
      const qtd = normalizarQuantidadePostes(qtdInput ? qtdInput.value : 1);
      const temp = { rotacao: rotPrincipalInput(), quantidadePostes: qtd, postesExtras: extrasAtuais.slice() };
      const extras = normalizarPostesExtras(temp, qtd);
      extrasAtuais = extras.map((e) => ({ rot: e.rot, dx: e.dx, dy: e.dy }));
      return { quantidadePostes: qtd, postesExtras: extrasAtuais.map((e) => Object.assign({}, e)) };
    };
    const renderExtrasModal = () => {
      if (!extrasWrap || !extrasList) return;
      salvarExtrasDoForm();
      const qtd = normalizarQuantidadePostes(qtdInput ? qtdInput.value : 1);
      const temp = { rotacao: rotPrincipalInput(), quantidadePostes: qtd, postesExtras: extrasAtuais.slice() };
      const extras = normalizarPostesExtras(temp, qtd);
      extrasAtuais = extras.map((e) => ({ rot: e.rot, dx: e.dx, dy: e.dy }));
      extrasWrap.style.display = qtd > 1 ? "" : "none";
      extrasList.innerHTML = "";
      extrasAtuais.forEach((ex, idx) => {
        const row = document.createElement("div");
        row.className = "ep-post-extra-row";
        row.innerHTML = `<div class="ep-post-extra-head"><b>Poste ${idx + 2}</b><span>rotação própria</span></div>
          <div class="ep-rot-control ep-rot-compact">
            <button type="button" class="ep-btn small" data-extra-modal-rot="-15" data-idx="${idx}" title="Girar 15° no sentido horário">−15°</button>
            <input type="number" step="1" data-extra-idx="${idx}" data-extra-campo="rot" value="${Math.round((Number(ex.rot) || 0) * 100) / 100}" aria-label="Rotação do poste ${idx + 2}">
            <button type="button" class="ep-btn small" data-extra-modal-rot="15" data-idx="${idx}" title="Girar 15° no sentido anti-horário">+15°</button>
          </div>
          <div class="ep-post-extra-pos">
            <label class="ep-field"><span>X (m)</span><input type="number" step="0.1" data-extra-idx="${idx}" data-extra-campo="dx" value="${Math.round((Number(ex.dx) || 0) * 1000) / 1000}"></label>
            <label class="ep-field"><span>Y (m)</span><input type="number" step="0.1" data-extra-idx="${idx}" data-extra-campo="dy" value="${Math.round((Number(ex.dy) || 0) * 1000) / 1000}"></label>
          </div>`;
        extrasList.appendChild(row);
      });
      extrasList.querySelectorAll("[data-extra-modal-rot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.idx);
          const inp = extrasList.querySelector(`[data-extra-idx="${idx}"][data-extra-campo="rot"]`);
          if (!inp) return;
          const atual = parseFloat(String(inp.value || "0").replace(",", ".")) || 0;
          const delta = Number(btn.dataset.extraModalRot) || 0;
          inp.value = String(Math.round(((((atual + delta) % 360) + 360) % 360) * 100) / 100);
        });
      });
    };
    qtdInput?.addEventListener("input", () => {
      if (String(qtdInput.value || "").trim() === "") return;
      renderExtrasModal();
    });
    qtdInput?.addEventListener("change", () => {
      qtdInput.value = String(normalizarQuantidadePostes(qtdInput.value));
      renderExtrasModal();
    });
    renderExtrasModal();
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
      const postesConfig = coletarPostesForm();
      const valores = {
        operacao: op,
        tipo: q("epFPostTipo").value,
        altura: Number(q("epFPostAlt").value || p.altura),
        esforco: String(q("epFPostEsf").value || "").trim() || "600",
        rotacao: parseFloat(String(rotInput.value || "0").replace(",", ".")),
        estruturasManter, estruturasInstalar, estruturasRemover,
        realocar, estruturasRealoca, realocarRemover, estruturasRealocarRemover,
        baterramento: op === "Instalar" ? "" : String(q("epFPostBarr").value || "").trim(),
        ramais: op === "Instalar" ? "" : String(ramaisAtual || "").replace(/\r/g, "").trim(),
        escalaAnotacao: Math.max(0.25, Math.min(4, parseFloat(String(q("epFPostEscala").value || "1").replace(",", ".")) || 1)),
        quantidadePostes: postesConfig.quantidadePostes,
        postesExtras: postesConfig.postesExtras,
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
        || valores.ramais !== String(p.ramais || "").trim()
        || valores.quantidadePostes !== quantidadePostesDe(p)
        || JSON.stringify(valores.postesExtras) !== JSON.stringify(posicoesPostes(p).slice(1).map((e) => ({ rot: e.rot, dx: e.dx, dy: e.dy })));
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
        p.quantidadePostes = valores.quantidadePostes;
        p.postesExtras = valores.postesExtras.map((e) => Object.assign({}, e));
        normalizarPostesExtras(p, valores.quantidadePostes);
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
  const dist = posA && posB
    ? Math.hypot(posB.x - posA.x, posB.y - posA.y)
    : (ini && fim ? Math.hypot(fim[0] - ini[0], fim[1] - ini[1]) : 0);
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


function normalizarBuscaCabo(txt) {
  return String(txt || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}
function tagsCaboCatalogo(nome) {
  const s = String(nome || "");
  const tags = [];
  const mf = s.match(/(?:^|[\s(])([123])x/i) || s.match(/([123])x1x/i);
  if (mf) tags.push(mf[1] + "F");
  const mv = s.match(/(\d+(?:,\d+)?)\s*kV/i);
  if (mv) tags.push(mv[1] + " kV");
  return tags;
}

function abrirModalNovoCabo(rede) {
  const r = String(rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
  const opsCabo = ["Instalando", "Removendo", "Existente", "Realocando", "Substituindo"];
  const prefs = S.editor && S.editor.cabosCfg ? S.editor.cabosCfg[r] : null;
  const cfg = normalizarConfigCabo(r, prefs || configCaboPadrao(r));
  const opIni = cfg.operacao;
  const retiraIni = opIni === "Realocando" || opIni === "Substituindo";
  const optsOp = opsCabo.map((o) =>
    `<option value="${escapeHtml(o)}"${o === opIni ? " selected" : ""}>${escapeHtml(o)}</option>`).join("");
  const lista = r === "MT" ? CABOS_MT : CABOS_BT;
  const opcoes = lista.map((x) => ({ valor: x, busca: normalizarBuscaCabo(x), tags: tagsCaboCatalogo(x) }));
  let selecionados = [];
  {
    const porChave = new Map();
    for (const d of cfg.descricoes) {
      const nome = String(d || "").trim();
      if (!nome) continue;
      const k = normalizarBuscaCabo(nome);
      if (porChave.has(k)) porChave.get(k).qtd++;
      else { const item = { nome, qtd: 1 }; porChave.set(k, item); selecionados.push(item); }
    }
  }
  const totalSelecionados = () => selecionados.reduce((s, it) => s + it.qtd, 0);
  const html = `
    <h2>Criar cabo ${escapeHtml(r)}</h2>
    <div class="ep-modal-sub">Monte a lista de cabos <b>antes de desenhar</b>. Selecione um ou mais cabos do catálogo (ou adicione um personalizado): ao confirmar, clique no poste de origem e depois no destino — todos os cabos selecionados serão lançados no mesmo vão e a ferramenta continuará ativa.</div>
    <div class="ep-cabo-grid">
      <div class="ep-field"><span>Rede</span><div class="ep-cabo-rede"><span class="tag">${escapeHtml(r)}</span>${escapeHtml(r === "MT" ? "Média tensão" : "Baixa tensão")}</div></div>
      <label class="ep-field"><span>Operação</span><select id="epNovoCaboOp">${optsOp}</select></label>
      <label class="ep-field" id="epNovoCaboRemWrap"${retiraIni ? "" : ' style="display:none"'}><span>Remover</span><input type="text" id="epNovoCaboRem" autocomplete="off" value="${escapeHtml(cfg.descricaoRemover || "")}" placeholder="Cabo a retirar"></label>
      <label class="ep-field"><span>Escala da anotação</span><input type="number" id="epNovoCaboEscala" min="0.25" max="4" step="0.05" value="${cfg.escalaAnotacao}"></label>
    </div>
    <div class="ep-cabo-picker-sec">
      <div class="ep-cabo-picker-head">
        <div class="ep-cabo-picker-title"><span>Cabos para instalar</span><span class="ep-cabo-picker-count" id="epNovoCaboCount"></span></div>
        <div class="ep-cabo-picker-tools">
          <input type="search" class="ep-input" id="epNovoCaboBusca" placeholder="Buscar cabo no catálogo (ex.: 3xS04, 70, RAMA)..." autocomplete="off">
          <button type="button" class="ep-btn small" id="epNovoCaboLimpar">Limpar</button>
        </div>
      </div>
      <div class="ep-cabo-chips" id="epNovoCaboSelecionados"></div>
      <div class="ep-cabo-opts" id="epNovoCaboLista" role="listbox" aria-multiselectable="true"></div>
    </div>
    <div class="ep-info-box" id="epNovoCaboAviso">Dica: clique de novo em <b>Cabo ${escapeHtml(r)}</b> (ou no atalho) para trocar a lista antes de desenhar. <b>Esc</b> cancela.</div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epBtnIniciarCabo" type="button">Desenhar cabo</button>
    </div>`;
  abrirModal(html, (bg) => {
    const opSel = bg.querySelector("#epNovoCaboOp");
    const remWrap = bg.querySelector("#epNovoCaboRemWrap");
    const buscaInp = bg.querySelector("#epNovoCaboBusca");
    const listaBox = bg.querySelector("#epNovoCaboLista");
    const chipsBox = bg.querySelector("#epNovoCaboSelecionados");
    const countEl = bg.querySelector("#epNovoCaboCount");
    const aviso = bg.querySelector("#epNovoCaboAviso");
    const btnDraw = bg.querySelector("#epBtnIniciarCabo");
    const estadoOriginalAviso = aviso ? aviso.innerHTML : "";

    const renderSelecionados = () => {
      const total = totalSelecionados();
      if (chipsBox) {
        chipsBox.innerHTML = selecionados.length
          ? selecionados.map((it, i) => `<span class="ep-cabo-chip" title="${escapeHtml(it.nome)}"><span>${escapeHtml(it.nome)}</span><span class="ep-cabo-chip-ctl"><button type="button" data-cabo-menos="${i}" aria-label="Diminuir ${escapeHtml(it.nome)}" title="Diminuir quantidade">−</button><b>${it.qtd}</b><button type="button" data-cabo-mais="${i}" aria-label="Aumentar ${escapeHtml(it.nome)}" title="Aumentar quantidade (outra rede igual)">+</button></span></span>`).join("")
          : '<span class="ep-cabo-chips-vazio">Nenhum cabo selecionado ainda — marque um ou mais cabos na lista abaixo.</span>';
      }
      if (countEl) countEl.textContent = total ? `${total} cabo(s) selecionado(s)` : "nenhum selecionado";
      if (btnDraw) btnDraw.textContent = total > 1 ? `Desenhar ${total} cabos` : "Desenhar cabo";
    };
    const renderLista = () => {
      if (!listaBox) return;
      const scroll = listaBox.scrollTop;
      const q = normalizarBuscaCabo(buscaInp ? buscaInp.value : "");
      const filtrados = opcoes.filter((o) => !q || o.busca.includes(q));
      let html = filtrados.map((o) => {
        const itemSel = selecionados.find((it) => normalizarBuscaCabo(it.nome) === o.busca);
        const sel = !!itemSel;
        const tags = (itemSel && itemSel.qtd > 1 ? `<span class="ep-cabo-opt-tag ep-cabo-opt-qtd">${itemSel.qtd}×</span>` : "")
          + o.tags.map((t) => `<span class="ep-cabo-opt-tag">${escapeHtml(t)}</span>`).join("");
        return `<button type="button" class="ep-cabo-opt${sel ? " selected" : ""}" data-cabo-opt="${escapeHtml(o.valor)}" role="option" aria-selected="${sel ? "true" : "false"}">
          <span class="ep-cabo-opt-chk" aria-hidden="true">${sel ? "✓" : ""}</span>
          <span class="ep-cabo-opt-nome">${escapeHtml(o.valor)}</span>
          <span class="ep-cabo-opt-tags">${tags}</span>
        </button>`;
      }).join("");
      const texto = String(buscaInp ? buscaInp.value : "").trim();
      const qTexto = normalizarBuscaCabo(texto);
      const jaExiste = qTexto && (selecionados.some((it) => normalizarBuscaCabo(it.nome) === qTexto) || opcoes.some((o) => o.busca === qTexto));
      if (texto && !jaExiste) {
        html += `<button type="button" class="ep-cabo-opt ep-cabo-opt-custom" data-cabo-custom="${escapeHtml(texto)}">
          <span class="ep-cabo-opt-chk" aria-hidden="true">+</span>
          <span class="ep-cabo-opt-nome">Adicionar personalizado: ${escapeHtml(texto)}</span>
        </button>`;
      }
      if (!html) html = '<div class="ep-cabo-opts-vazio">Nenhum cabo do catálogo encontrado. Digite acima para adicionar um cabo personalizado.</div>';
      listaBox.innerHTML = html;
      listaBox.scrollTop = scroll;
    };
    const renderPicker = () => { renderSelecionados(); renderLista(); };
    const limparAviso = () => {
      if (!aviso) return;
      aviso.classList.remove("warn");
      aviso.innerHTML = estadoOriginalAviso;
    };

    opSel?.addEventListener("change", () => {
      const op = opSel.value;
      if (remWrap) remWrap.style.display = (op === "Realocando" || op === "Substituindo") ? "" : "none";
    });
    buscaInp?.addEventListener("input", () => { limparAviso(); renderLista(); });
    bg.querySelector("#epNovoCaboLimpar")?.addEventListener("click", () => {
      selecionados = [];
      if (buscaInp) buscaInp.value = "";
      limparAviso();
      renderPicker();
      buscaInp?.focus();
    });
    chipsBox?.addEventListener("click", (ev) => {
      const alvo = ev.target;
      if (!alvo || !alvo.closest) return;
      const mais = alvo.closest("[data-cabo-mais]");
      const menos = alvo.closest("[data-cabo-menos]");
      if (mais) {
        const i = Number(mais.dataset.caboMais);
        if (Number.isInteger(i) && selecionados[i]) {
          selecionados[i].qtd++;
          limparAviso();
          renderPicker();
        }
        return;
      }
      if (menos) {
        const i = Number(menos.dataset.caboMenos);
        if (Number.isInteger(i) && selecionados[i]) {
          selecionados[i].qtd--;
          if (selecionados[i].qtd <= 0) selecionados.splice(i, 1);
          limparAviso();
          renderPicker();
        }
      }
    });
    listaBox?.addEventListener("click", (ev) => {
      const alvo = ev.target;
      if (!alvo || !alvo.closest) return;
      const custom = alvo.closest("[data-cabo-custom]");
      if (custom) {
        const nome = String(custom.dataset.caboCustom || "").trim();
        const kc = normalizarBuscaCabo(nome);
        if (nome && !selecionados.some((it) => normalizarBuscaCabo(it.nome) === kc)) selecionados.push({ nome, qtd: 1 });
        if (buscaInp) { buscaInp.value = ""; buscaInp.focus(); }
        limparAviso();
        renderPicker();
        return;
      }
      const opt = alvo.closest("[data-cabo-opt]");
      if (!opt) return;
      const nome = String(opt.dataset.caboOpt || "");
      const k = normalizarBuscaCabo(nome);
      const pos = selecionados.findIndex((it) => normalizarBuscaCabo(it.nome) === k);
      if (pos >= 0) selecionados.splice(pos, 1); else selecionados.push({ nome, qtd: 1 });
      limparAviso();
      renderPicker();
    });

    const confirmar = () => {
      const opVal = opSel ? opSel.value : "Instalando";
      const remVis = remWrap && remWrap.style.display !== "none";
      const descricoes = [];
      for (const it of selecionados) for (let k = 0; k < it.qtd; k++) descricoes.push(it.nome);
      const config = normalizarConfigCabo(r, {
        operacao: opVal,
        descricoes,
        descricaoRemover: remVis && bg.querySelector("#epNovoCaboRem")
          ? String(bg.querySelector("#epNovoCaboRem").value || "").trim() : "",
        escalaAnotacao: parseFloat(String(bg.querySelector("#epNovoCaboEscala")?.value || "1").replace(",", ".")),
      });
      if (!config.descricoes.length) {
        if (aviso) {
          aviso.classList.add("warn");
          aviso.textContent = "Selecione pelo menos um cabo na lista (ou adicione um personalizado) antes de desenhar.";
        }
        buscaInp?.focus();
        return;
      }
      fecharModal();
      if (ctx.iniciarCaboComConfig) ctx.iniciarCaboComConfig(r, config);
      else {
        S.editor.cabosCfg = S.editor.cabosCfg || { MT: null, BT: null };
        S.editor.cabosCfg[r] = config;
        ctx.mudarFerramenta(r === "MT" ? "cabo-mt" : "cabo-bt");
        S.editor.caboConfig = config;
      }
    };
    btnDraw?.addEventListener("click", confirmar);
    renderPicker();
    if (buscaInp) setTimeout(() => { try { buscaInp.focus(); } catch (e) { /* */ } }, 80);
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

function abrirModalBarraAcoes() {
  const html = `
    <h2>Barra lateral de ações</h2>
    <div class="ep-modal-sub">Escolha quais ações aparecem na barra lateral do desenho (somente ícones), a ordem e em qual lado ela fica.
      O tooltip de cada botão mostra o título e o atalho configurado.</div>
    <div class="ep-perfil-section-title">Posição da barra no desenho</div>
    <div class="ep-barra-pos-group" id="epBarraPos">
      ${BARRA_POSICOES.map((p) => `<button type="button" class="ep-btn small" data-barra-pos="${p.id}">${escapeHtml(p.titulo)}</button>`).join("")}
    </div>
    <div class="ep-barra-config-grid">
      <div>
        <div class="ep-perfil-section-title">Ações na barra (ordem)</div>
        <div class="ep-barra-config-list" id="epBarraAtivas"></div>
      </div>
      <div>
        <div class="ep-perfil-section-title">Ações disponíveis</div>
        <div class="ep-barra-config-list" id="epBarraDisponiveis"></div>
      </div>
    </div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epBarraReset" type="button">Restaurar padrão</button></div>
      <button class="ep-btn" data-fechar type="button">Fechar</button>
    </div>`;
  abrirModal(html, (bg) => {
    let ids = barraAcoesIds();
    let pos = posicaoBarraAtual();
    const ativasEl = bg.querySelector("#epBarraAtivas");
    const dispEl = bg.querySelector("#epBarraDisponiveis");
    const posBtns = Array.from(bg.querySelectorAll("[data-barra-pos]"));
    const renderPos = () => posBtns.forEach((b) => {
      const on = b.dataset.barraPos === pos;
      b.classList.toggle("primary", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    posBtns.forEach((b) => b.addEventListener("click", () => {
      pos = salvarPosicaoBarra(b.dataset.barraPos);
      renderPos();
      if (typeof ctx.renderBarraAcoes === "function") ctx.renderBarraAcoes();
    }));
    renderPos();
    const aplicar = () => {
      ids = salvarBarraAcoes(ids);
      if (typeof ctx.renderBarraAcoes === "function") ctx.renderBarraAcoes();
    };
    const tituloDe = (a) => {
      const at = a.atalhoId ? atalhoDe(a.atalhoId) : "";
      return a.titulo + (at ? ` (${at})` : "");
    };
    const render = () => {
      ativasEl.innerHTML = ids.map((id, i) => {
        const a = ACOES_BARRA.find((x) => x.id === id);
        if (!a) return "";
        return `<div class="ep-barra-config-row" data-barra-row="${i}">
          <svg class="icon icon-sm"><use href="#${a.icone}"/></svg>
          <span class="ep-barra-config-nome">${escapeHtml(tituloDe(a))}</span>
          <button type="button" class="ep-btn small" data-barra-subir="${i}" title="Mover para cima" ${i === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="ep-btn small" data-barra-descer="${i}" title="Mover para baixo" ${i === ids.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" class="ep-btn small" data-barra-remover="${i}" title="Remover da barra">×</button>
        </div>`;
      }).join("") || '<div class="ep-empty-list">Nenhuma ação na barra.</div>';
      dispEl.innerHTML = ACOES_BARRA.filter((a) => !ids.includes(a.id)).map((a) =>
        `<div class="ep-barra-config-row">
          <svg class="icon icon-sm"><use href="#${a.icone}"/></svg>
          <span class="ep-barra-config-nome">${escapeHtml(tituloDe(a))}</span>
          <button type="button" class="ep-btn small" data-barra-add="${escapeHtml(a.id)}" title="Adicionar à barra">+</button>
        </div>`).join("") || '<div class="ep-empty-list">Todas as ações já estão na barra.</div>';
      ativasEl.querySelectorAll("[data-barra-subir]").forEach((b) => b.addEventListener("click", () => {
        const i = Number(b.dataset.barraSubir);
        if (i > 0) { const [x] = ids.splice(i, 1); ids.splice(i - 1, 0, x); aplicar(); render(); }
      }));
      ativasEl.querySelectorAll("[data-barra-descer]").forEach((b) => b.addEventListener("click", () => {
        const i = Number(b.dataset.barraDescer);
        if (i < ids.length - 1) { const [x] = ids.splice(i, 1); ids.splice(i + 1, 0, x); aplicar(); render(); }
      }));
      ativasEl.querySelectorAll("[data-barra-remover]").forEach((b) => b.addEventListener("click", () => {
        ids.splice(Number(b.dataset.barraRemover), 1); aplicar(); render();
      }));
      dispEl.querySelectorAll("[data-barra-add]").forEach((b) => b.addEventListener("click", () => {
        const id = b.dataset.barraAdd;
        if (id && !ids.includes(id)) { ids.push(id); aplicar(); render(); }
      }));
    };
    bg.querySelector("#epBarraReset")?.addEventListener("click", () => {
      ids = restaurarBarraAcoesPadrao();
      if (typeof ctx.renderBarraAcoes === "function") ctx.renderBarraAcoes();
      render();
    });
    render();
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
        <b>Dividir</b>, <b>Aparar</b> e <b>Estender</b> para alterar a rede. Ao escolher <b>Cabo MT</b> ou <b>Cabo BT</b>, defina a <b>operação</b> e um ou mais <b>cabos</b> no modal <b>antes de desenhar</b> (busque no catálogo, marque vários ou adicione um personalizado); depois clique no poste de origem e no destino e todos os cabos selecionados são lançados no mesmo vão. A ferramenta continua ativa para novos vãos com a mesma lista. Postes e cabos abrem edição com duplo clique. No card do poste, o campo <b>Quantidade de postes</b> cria mais postes no mesmo ponto (ex.: <b>2</b> para a estrutura HTE): eles compartilham a mesma anotação (ex.: <b>2 12600D</b>) e cada poste gira e se posiciona de forma independente em <b>Posição e rotação dos postes</b>. Use <b>Centrar → Horizontal/Vertical</b> para deixar o ponto de coordenada no meio dos postes, ou ajuste os campos <b>X/Y</b> de cada poste em relação ao ponto.<br>
        No <b>botão direito</b> sobre um <b>poste</b> ou <b>cabo</b> há <b>Desancorar rede</b>: no poste escolha a ponta do cabo; no cabo escolha de qual poste (P1/P2) soltar a ponta. O próximo clique em outro poste reancora a ponta no ponto do meio do poste (MT/BT); passar o mouse na opção destaca o cabo correspondente. A rede BT ancora sempre no ponto do meio do poste. Em poste com operação <b>Substituir</b>, o menu também traz <b>Trocar poste da coordenada</b>: o ponto de coordenada é sempre o ponto preto no centro do poste; a opção troca o bloco instalando e o removendo de lugar, deixando o que não está na coordenada livre para arrastar. Os cabos <b>Instalando</b>, <b>Realocando</b>, <b>Existente</b> e <b>Substituindo</b> seguem o bloco instalando; somente o cabo <b>Removendo</b> conecta no bloco removendo.<br>
        As <b>estruturas</b> desenhadas no poste (ex.: <b>ATRINT-EQ</b>, CFU) agora são selecionáveis separadamente: clique no símbolo para selecionar, <b>arraste</b> para deslocar, use <b>Ctrl+E</b> para girar no mouse/roda ou o <b>botão direito</b> para ±15° e restaurar. A rotação própria soma-se à rotação do poste; girar o poste continua girando todas as estruturas juntas.</p>
        <h4>3 · Desenhar no programa</h4>
        <p>As ferramentas <b>Linha</b>, <b>Polilinha</b>, <b>Retângulo</b>, <b>Círculo</b> e <b>Arco</b> criam geometria livre na camada
        <b>DESENHO</b>. Selecione e arraste para mover, use os grips para editar vértices, <b>Ctrl+E</b> para girar,
        <b>Ctrl+C</b>/<b>Ctrl+V</b> para duplicar e <b>Del</b> para excluir.
        Ao selecionar um MTEXT (livre ou importado), use a caixa flutuante/card (cor, tamanho, estilo, alinhamento) e arraste a <b>régua</b> acima da caixa para aumentar/diminuir a largura do texto (as alças nas pontas mudam a largura; no MTEXT importado altera a largura da caixa 41).
        Clique em um poste ou cabo para ver e editar os detalhes na aba lateral <b>Detalhes</b>.
        Use <b>DAN</b> para ver a angulação, <b>Georreferenciar</b> para ativar mapa/arruamento/base e <b>Layout</b> para inserir layouts de outro DWG/DXF e copiar blocos. No layout, os <b>VIEWPORT</b> existentes mostram o Model recortado; use o comando <b>VIEWPORT</b> ou a ferramenta <b>Viewport</b> (aba Visualizar) para criar uma janela, ajuste a escala/posição nas Propriedades e arraste as alças para redimensionar. Dê <b>duplo clique</b> dentro de um viewport para ativá-lo: arraste para mover a vista do Model, a <b>roda do mouse</b> dá zoom no viewport e duplo clique/Esc sai. Selecione vários postes, cabos, textos, blocos ou elementos do desenho (caixa ou Ctrl+clique) e arraste qualquer um para mover <b>todos juntos</b>.<br>Em <b>Blocos</b> (aba Projeto), importe um DXF, veja o preview de cada bloco, escolha a escala (padrão <b>1:1</b>) e embuta no usuário (salvo em JSON na pasta do app). Códigos de família ganham sufixo por operação (<b>PR_I</b>/<b>PR_E</b>/<b>PR_R</b>) ou funcionam como símbolo solto; use <b>Onde usar</b> para escolher as operações e contextos em que cada bloco aparece (ex.: <b>ATR_I</b> somente em Instalando/Cerca). Selecione um bloco e use <b>Explodir</b> (card/botão da aba Editar ou comando <b>EXPLODIR</b>) para convertê-lo em elementos independentes; os <b>atributos ATTRIB</b> do bloco aparecem editáveis no card. Use <b>Padronizar...</b> (aba Projeto ou comando <b>PADRONIZAR</b>) para normalizar cabos, estruturas e anotações vindas do eProject pelo catálogo/padrão CadSuite.<br>Na aba <b>Cerca</b>, desenhe cercas (<b>Desenhar cerca</b>), converta linhas (<b>Converter linhas</b>) ou abra <b>Padrão...</b> para cercas TR/PL/POR com seccionamentos, aterramentos, porteira e anotação (comandos <b>CERCA</b>, <b>CERCAPADRAO</b> e <b>CERCASELECAO</b>). Arraste qualquer parte da anotação (bolha, textos ou guia) para movê-la: a linha guia acompanha a bolha e mantém a ponta fixa no ponto da cerca.<br>O painel lateral aparece quando um elemento é selecionado (e pode ser aberto pelo botão do canto direito). No card do <b>poste</b> fica o <b>Cálculo de esforço</b> (Rust): use <b>Calcular esforço do poste</b> para indicar os postes onde acaba o vão regulador (amarrações) de <b>MT</b> e <b>BT</b> — se o poste tiver as duas redes, o programa pergunta para qual vão é a marcação — e <b>Enter</b> calcula / <b>Esc</b> cancela. Use <b>Automático</b> para detectar as amarrações e calcular sem cliques. Em <b>Opções avançadas</b> ficam <b>Calcular rede toda</b>, JSON e Limpar. Use a <b>busca</b> no topo para localizar poste (P12), barramento, cabo ou estrutura e dar zoom ao clicar na recomendação. O comando <b>LAYOUT</b> lista os layouts do projeto/arquivo para abrir em aba ou escolher um DXF/DWG externo (<b>LAYOUT nome</b> troca de aba).<br>Use <b>TRIM</b> para cortar linhas dentro de um contorno fechado e <b>DAN</b> para selecionar duas linhas e ver o arco com o ângulo. O <b>arruamento</b> gerado fica editável na camada ARRUAMENTO. Arraste anotações, textos e elementos com <b>Selecionar</b> ou <b>Mover (Ctrl+D)</b>.<br>Na aba <b>IA</b>, configure a API do OpenCode e servidores <b>MCP</b> (remoto por URL ou local por comando no app desktop) e use o <b>microfone</b> para ditar mensagens.</p>
        <p><b>Base do mapa operacional:</b> no Mapa, marque a área (Projeto → Retângulo/Polígono) e clique em <b>Enviar para o NeoCAD</b>; a área entra como fundo capturado. No desenho, use <b>Mover base</b> (arraste; Enter/Esc encerra) e <b>Atribuir poste</b> (clique em um poste da base e no poste do desenho correspondente: 1 par desloca; 2 ou mais giram e escalam a base). Comandos: <b>MOVERBASE</b>, <b>ATRIBUIRPOSTE</b> e <b>REMOVERBASE</b>.</p>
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
  if (!S.importPendente) S.importPendente = { dxf: null, xlsx: null, json: null };
  const pend = S.importPendente;
  const html = `
    <h2>Novo projeto</h2>
    <div class="ep-modal-sub">Escolha o <b>DXF/DWG</b> e/ou o <b>XLSX</b> para analisar, ou um <b>JSON</b> normalizado para reconstruir somente o desenho do projeto (Model, sem layouts/viewports) em uma nova aba.</div>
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
      <button class="ep-import-card wide" id="epImpJson" type="button">
        <span class="ep-import-tag json">JSON</span>
        <span class="ep-import-name" id="epImpJsonNome">${pend.json ? escapeHtml(pend.json.name) : "Escolher JSON normalizado do projeto..."}</span>
        <span class="ep-import-hint">Reconstrói postes, cabos, estruturas, anotações e desenho do usuário a partir do JSON</span>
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
      <button class="ep-btn primary" id="epImpFinalizar" type="button" ${pend.dxf || pend.xlsx || pend.json ? "" : "disabled"}>Finalizar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const atualizar = () => {
      const p = S.importPendente || { dxf: null, xlsx: null, json: null };
      const nd = bg.querySelector("#epImpDxfNome"), nx = bg.querySelector("#epImpXlsxNome"), nj = bg.querySelector("#epImpJsonNome");
      if (nd) nd.textContent = p.dxf ? p.dxf.name : "Escolher DXF ou DWG...";
      if (nx) nx.textContent = p.xlsx ? p.xlsx.name : "Escolher XLSX do eProject...";
      if (nj) nj.textContent = p.json ? p.json.name : "Escolher JSON normalizado do projeto...";
      bg.querySelector("#epImpDxf")?.classList.toggle("ok", !!p.dxf);
      bg.querySelector("#epImpXlsx")?.classList.toggle("ok", !!p.xlsx);
      bg.querySelector("#epImpJson")?.classList.toggle("ok", !!p.json);
      const bf = bg.querySelector("#epImpFinalizar");
      if (bf) bf.disabled = !(p.dxf || p.xlsx || p.json);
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
    bg.querySelector("#epImpJson")?.addEventListener("click", async () => {
      lerOpcoes();
      const r = await ctx.escolherArquivoProjeto("json");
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

function abrirModalGeo(opcoes = {}) {
  if (!S.projeto) { toast.warning("Georreferenciamento", "Abra ou crie um projeto primeiro."); return; }
  const cfg = geoConfig(S.projeto);
  const det = detectarGeo(S.projeto);
  const b = det.bbox;
  const posteSel = opcoes && opcoes.poste != null ? acharPoste(Number(opcoes.poste)) : null;
  const zonaAtual = cfg ? cfg.zona : (det.sugestao ? det.sugestao.zona : 24);
  const hemAtual = cfg ? cfg.hemisferio : (det.sugestao ? det.sugestao.hemisferio : "S");
  const cx = posteSel ? posteSel.x : (b ? (b.minx + b.maxx) / 2 : 0);
  const cy = posteSel ? posteSel.y : (b ? (b.miny + b.maxy) / 2 : 0);
  const bboxTxt = b ? `X ${b.minx.toFixed(2)} a ${b.maxx.toFixed(2)} · Y ${b.miny.toFixed(2)} a ${b.maxy.toFixed(2)}` : "Sem geometria";
  const ref = posteSel ? posteSel.x : ((cfg && cfg.baseLocalX) || det.sugestao.baseLocalX || 0);
  const refY = posteSel ? posteSel.y : ((cfg && cfg.baseLocalY) || det.sugestao.baseLocalY || 0);
  const utmX0 = (cfg && cfg.baseUtmX) || det.sugestao.baseUtmX || 0;
  const utmY0 = (cfg && cfg.baseUtmY) || det.sugestao.baseUtmY || 0;
  let lat0 = "", lon0 = "";
  if (utmX0 || utmY0) {
    try {
      const ll = utmParaLatLon(utmX0, utmY0, zonaAtual, hemAtual === "S");
      lat0 = Number(ll[0]).toFixed(6); lon0 = Number(ll[1]).toFixed(6);
    } catch (e) { /* */ }
  }
  const ancoraTxt = posteSel ? `Poste P${posteSel.numero} selecionado como âncora geodésica` : "Nenhum poste escolhido como âncora (use o botão abaixo ou clique em um poste no desenho)";
  const html = `
    <h2>Georreferenciar desenho</h2>
    <div class="ep-modal-sub">Define como as coordenadas do DXF/DWG correspondem ao UTM, para ativar mapa, arruamento e base de fundo.
      Coordenadas atuais do desenho: <span class="ep-mono">${escapeHtml(bboxTxt)}</span></div>
    <div class="ep-geo-posto ${posteSel ? "ok" : ""}" id="epGeoPosteInfo"><b>${escapeHtml(ancoraTxt)}</b>${posteSel ? ` — X local ${Number(posteSel.x || 0).toFixed(2).replace(".", ",")}, Y local ${Number(posteSel.y || 0).toFixed(2).replace(".", ",")}` : ""}</div>
    <div class="ep-form-grid">
      <div class="ep-field full"><span>Modo de coordenada de referência</span>
        <div class="ep-seg" id="epGeoModo" role="group">
          <button type="button" class="ep-seg-btn active" data-geo-modo="utm">UTM (E/N)</button>
          <button type="button" class="ep-seg-btn" data-geo-modo="decimal">Graus decimais (latitude/longitude)</button>
        </div>
      </div>
      <label class="ep-field"><span>Zona UTM</span><input type="number" id="epGeoZona" min="1" max="60" step="1" value="${zonaAtual}"></label>
      <label class="ep-field"><span>Hemisfério</span><select id="epGeoHem">
        <option value="S"${hemAtual === "S" ? " selected" : ""}>Sul</option>
        <option value="N"${hemAtual === "N" ? " selected" : ""}>Norte</option></select></label>
      <label class="ep-field"><span>Ponto local X (no desenho)</span><input type="number" id="epGeoLocalX" step="0.01" value="${ref}"></label>
      <label class="ep-field"><span>Ponto local Y (no desenho)</span><input type="number" id="epGeoLocalY" step="0.01" value="${refY}"></label>
      <label class="ep-field" id="epGeoWrapUtmX"><span>UTM Leste (E) desse ponto</span><input type="number" id="epGeoUtmX" step="0.01" value="${utmX0}"></label>
      <label class="ep-field" id="epGeoWrapUtmY"><span>UTM Norte (N) desse ponto</span><input type="number" id="epGeoUtmY" step="0.01" value="${utmY0}"></label>
      <label class="ep-field" id="epGeoWrapLat" style="display:none"><span>Latitude (graus decimais)</span><input type="number" id="epGeoLat" step="0.000001" value="${lat0}" placeholder="Ex.: -8,123456"></label>
      <label class="ep-field" id="epGeoLonWrap" style="display:none"><span>Longitude (graus decimais)</span><input type="number" id="epGeoLon" step="0.000001" value="${lon0}" placeholder="Ex.: -34,567890"></label>
      <label class="ep-field"><span>Escala (metros por unidade do desenho)</span><input type="number" id="epGeoEscala" step="0.0001" min="0.000001" value="${cfg ? cfg.escala : 1}"></label>
      <label class="ep-field"><span>Rotação (graus, anti-horário)</span><input type="number" id="epGeoRot" step="0.1" value="${cfg ? cfg.rotacao : 0}"></label>
    </div>
    <div class="ep-info-box" id="epGeoPreview"></div>
    <div class="ep-modal-actions">
      <div class="left">
        <button class="ep-btn small" id="epGeoEscolherPoste" type="button">Escolher poste no desenho</button>
        <button class="ep-btn small" id="epGeoCentro" type="button" title="Preencher ponto local com o centro do desenho">Usar centro</button>
      </div>
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epGeoSalvar" type="button">Aplicar</button>
    </div>`;
  abrirModal(html, (bg) => {
    const v = (id) => Number(bg.querySelector(id)?.value || 0);
    let modo = "utm";
    let sincronizando = false;
    const setModo = (m) => {
      modo = m === "decimal" ? "decimal" : "utm";
      bg.querySelectorAll("[data-geo-modo]").forEach((b) => b.classList.toggle("active", b.dataset.geoModo === modo));
      const utmShow = modo === "utm" ? "" : "none";
      const decShow = modo === "decimal" ? "" : "none";
      ["#epGeoWrapUtmX", "#epGeoWrapUtmY"].forEach((id) => { const el = bg.querySelector(id); if (el) el.style.display = utmShow; });
      ["#epGeoWrapLat", "#epGeoLonWrap"].forEach((id) => { const el = bg.querySelector(id); if (el) el.style.display = decShow; });
      if (modo === "decimal") {
        const ux = v("#epGeoUtmX"), uy = v("#epGeoUtmY");
        if ((ux || uy) && !v("#epGeoLat") && !v("#epGeoLon")) {
          try { const ll = utmParaLatLon(ux, uy, Math.round(v("#epGeoZona")) || 24, bg.querySelector("#epGeoHem").value === "S"); bg.querySelector("#epGeoLat").value = Number(ll[0]).toFixed(6); bg.querySelector("#epGeoLon").value = Number(ll[1]).toFixed(6); } catch (e) { /* */ }
        }
      }
      preview();
    };
    const decimalParaUtm = () => {
      const lat = v("#epGeoLat"), lon = v("#epGeoLon");
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
      const zonaAuto = Math.max(1, Math.min(60, Math.floor((lon + 180) / 6) + 1));
      sincronizando = true;
      const zi = bg.querySelector("#epGeoZona"); if (zi) zi.value = String(zonaAuto);
      const hi = bg.querySelector("#epGeoHem"); if (hi) hi.value = lat >= 0 ? "N" : "S";
      try {
        const en = latLonParaUtm(lat, lon, zonaAuto, lat < 0);
        const ux = bg.querySelector("#epGeoUtmX"), uy = bg.querySelector("#epGeoUtmY");
        if (ux) ux.value = Number(en[0]).toFixed(2);
        if (uy) uy.value = Number(en[1]).toFixed(2);
      } catch (e) { /* */ }
      sincronizando = false;
      preview();
    };
    const utmParaDecimal = () => {
      if (sincronizando) return;
      const ux = v("#epGeoUtmX"), uy = v("#epGeoUtmY");
      if (!ux && !uy) return;
      try {
        const ll = utmParaLatLon(ux, uy, Math.round(v("#epGeoZona")) || 24, bg.querySelector("#epGeoHem").value === "S");
        const la = bg.querySelector("#epGeoLat"), lo = bg.querySelector("#epGeoLon");
        if (la) la.value = Number(ll[0]).toFixed(6);
        if (lo) lo.value = Number(ll[1]).toFixed(6);
      } catch (e) { /* */ }
    };
    const preview = () => {
      const p = bg.querySelector("#epGeoPreview");
      if (!p) return;
      const zona = Math.round(v("#epGeoZona")) || 24;
      const hem = bg.querySelector("#epGeoHem").value;
      const lx = v("#epGeoLocalX"), ly = v("#epGeoLocalY"), ux = v("#epGeoUtmX"), uy = v("#epGeoUtmY");
      const esc = v("#epGeoEscala") || 1;
      const lat = v("#epGeoLat"), lon = v("#epGeoLon");
      const decTxt = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? ` · ${lat.toFixed(6)}°, ${lon.toFixed(6)}°` : "";
      p.innerHTML = `Ponto de referência (${lx.toFixed(2)}, ${ly.toFixed(2)}) → UTM ` +
        `<b>${(ux + (cx - lx) * esc).toFixed(2)} E, ${(uy + (cy - ly) * esc).toFixed(2)} N</b> · zona ${zona}${hem}${decTxt}`;
    };
    bg.querySelectorAll("[data-geo-modo]").forEach((b) => b.addEventListener("click", () => setModo(b.dataset.geoModo)));
    bg.querySelector("#epGeoEscolherPoste")?.addEventListener("click", () => {
      fecharModal();
      if (ctx.iniciarGeoPorPoste) ctx.iniciarGeoPorPoste();
    });
    bg.querySelector("#epGeoCentro")?.addEventListener("click", () => {
      bg.querySelector("#epGeoLocalX").value = cx.toFixed(2);
      bg.querySelector("#epGeoLocalY").value = cy.toFixed(2);
      preview();
    });
    ["#epGeoZona", "#epGeoHem", "#epGeoLocalX", "#epGeoLocalY", "#epGeoEscala", "#epGeoRot"].forEach((id) => bg.querySelector(id)?.addEventListener("input", () => { if (modo === "decimal") decimalParaUtm(); else utmParaDecimal(); preview(); }));
    ["#epGeoUtmX", "#epGeoUtmY"].forEach((id) => bg.querySelector(id)?.addEventListener("input", () => { utmParaDecimal(); preview(); }));
    ["#epGeoLat", "#epGeoLon"].forEach((id) => bg.querySelector(id)?.addEventListener("input", decimalParaUtm));
    bg.querySelector("#epGeoSalvar")?.addEventListener("click", () => {
      const zona = Math.round(v("#epGeoZona")) || 24;
      const hem = bg.querySelector("#epGeoHem").value;
      let ux = v("#epGeoUtmX"), uy = v("#epGeoUtmY");
      const lat = v("#epGeoLat"), lon = v("#epGeoLon");
      if (modo === "decimal" && (lat || lon)) {
        try { const en = latLonParaUtm(lat, lon, zona, lat < 0); ux = en[0]; uy = en[1]; } catch (e) { /* */ }
      } else if (!ux && !uy && (lat || lon)) {
        try { const en = latLonParaUtm(lat, lon, zona, lat < 0); ux = en[0]; uy = en[1]; } catch (e) { /* */ }
      }
      const cfgNova = {
        zona, hemisferio: hem,
        baseLocalX: v("#epGeoLocalX"), baseLocalY: v("#epGeoLocalY"),
        baseUtmX: ux, baseUtmY: uy,
        escala: v("#epGeoEscala") || 1, rotacao: v("#epGeoRot"),
      };
      const g = definirGeo(S.projeto, cfgNova);
      if (g) {
        g.origemPoste = posteSel ? posteSel.numero : null;
        g.lat = (Number.isFinite(lat) && (lat || lon)) ? lat : null;
        g.lon = (Number.isFinite(lon) && (lat || lon)) ? lon : null;
        g.modoCoordenada = modo;
      }
      S.base = null; S.baseRevisao = null;
      S._projToken = (S._projToken || 0) + 1;
      S._bgKey = null;
      fecharModal();
      ctx.renderTudo();
      ctx.draw();
      toast.success("Georreferenciamento aplicado", `UTM zona ${S.projeto.utmZona}${S.projeto.hemisferio} — mapa, arruamento e base habilitados.`);
    });
    setModo(cfg && cfg.modoCoordenada ? cfg.modoCoordenada : "utm");
    if (utmX0 || utmY0) utmParaDecimal();
    preview();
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
      <label class="ep-check-line"><input type="checkbox" id="epPadCabos" checked> <b>Cabos</b> — descrições pelo catálogo do perfil, padronização do usuário, operação e metragem mínima</label>
      <label class="ep-check-line"><input type="checkbox" id="epPadEstruturas" checked> <b>Estruturas</b> — códigos canônicos, B1..B4 → B1-MT..B4-MT, sem duplicatas</label>
      <label class="ep-check-line"><input type="checkbox" id="epPadAnotacoes" checked> <b>Anotações</b> — template do perfil (automáticas, escala 1, posição reorganizada)</label>
      <label class="ep-check-line"><input type="checkbox" id="epPadBlocos" checked> <b>Blocos</b> — aplica aliases/mapeamentos explícitos do perfil; blocos desconhecidos ficam intactos</label>
    </div>
    <div class="ep-perfil-actions" style="margin:8px 0">
      <button class="ep-btn small" id="epPadPersonalizada" type="button">Criar padronização a partir dos cabos do DXF/XLSX...</button>
      <span class="ep-perfil-hint" id="epPadCustomInfo"></span>
    </div>
    <div class="ep-padron-preview" id="epPadPreview"></div>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epPadAplicar" type="button">Aplicar padronização</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const regrasCustom = (perfilAtivo().cabos && perfilAtivo().cabos.padronizacaoUsuario) || [];
    if (q("epPadCustomInfo")) q("epPadCustomInfo").textContent = regrasCustom.length ? `${regrasCustom.length} regra(s) personalizada(s) no perfil` : "Nenhuma regra personalizada ainda";
    const lerOp = () => ({
      cabos: !!q("epPadCabos").checked,
      estruturas: !!q("epPadEstruturas").checked,
      anotacoes: !!q("epPadAnotacoes").checked,
      blocos: !!q("epPadBlocos").checked,
    });
    const renderPreview = () => {
      const prev = preverPadronizacao(S.projeto, lerOp());
      const box = q("epPadPreview");
      if (!box) return;
      const linhas = [];
      if (lerOp().cabos) linhas.push(`<li><b>Cabos:</b> ${prev.cabos} trecho(s) — ${prev.cabosDescricao} descrição(ões), ${prev.cabosOperacao} operação(ões), ${prev.cabosMetragem} metragem(ns)</li>`);
      if (lerOp().estruturas) linhas.push(`<li><b>Estruturas:</b> ${prev.estruturas} poste(s) — ${prev.estruturasCampos} lista(s) de códigos normalizada(s)</li>`);
      if (lerOp().anotacoes) linhas.push(`<li><b>Anotações:</b> ${prev.anotacoes} anotação(ões) — ${prev.anotacoesPostes} poste(s), ${prev.anotacoesCabos} cabo(s)</li>`);
      if (lerOp().blocos) linhas.push(`<li><b>Blocos:</b> ${prev.blocosAlterados || 0} padronizado(s) por alias · ${prev.blocosIgnorados || 0} mantido(s) sem mapeamento (${prev.blocosAnalisados || 0} INSERT(s) analisado(s))</li>`);
      box.innerHTML = linhas.length ? `<b>Prévia das alterações</b><ul>${linhas.join("")}</ul>` : "Selecione ao menos uma padronização.";
    };
    ["epPadCabos", "epPadEstruturas", "epPadAnotacoes", "epPadBlocos"].forEach((id) => q(id)?.addEventListener("change", renderPreview));
    q("epPadPersonalizada")?.addEventListener("click", () => {
      fecharModal();
      if (ctx.abrirPadronizacaoPersonalizada) ctx.abrirPadronizacaoPersonalizada();
      else toast.warning("Padronização", "Recurso indisponível.");
    });
    q("epPadAplicar")?.addEventListener("click", () => {
      const opt = lerOp();
      if (!opt.cabos && !opt.estruturas && !opt.anotacoes && !opt.blocos) { toast.warning("Padronizar", "Selecione ao menos uma opção."); return; }
      fecharModal();
      if (ctx.aplicarPadronizacao) ctx.aplicarPadronizacao(opt);
    });
    renderPreview();
  });
}

/* ------------------------------------------------------- padronizacao auto -- */
function listaCatalogoCabo(rede) {
  return String(rede || "").toUpperCase() === "BT" ? CABOS_BT : CABOS_MT;
}
function faseCompativelCabo(nome, nf) {
  if (!nf) return false;
  const s = String(nome || "").trim();
  const m = /^(\d+)x/i.exec(s);
  if (m) return Number(m[1]) === nf;
  const m2 = /^C\s+(\d+)x/i.exec(s);
  if (m2) return Number(m2[1]) === nf;
  return false;
}
function opcoesSelectCabo(rede, fases, valorAtual) {
  const lista = listaCatalogoCabo(rede);
  const atual = String(valorAtual || "").trim();
  const nf = numeroFases(fases);
  const comp = nf ? lista.filter((x) => faseCompativelCabo(x, nf)) : [];
  const outros = comp.length && comp.length < lista.length ? lista.filter((x) => !comp.includes(x)) : lista;
  const opt = (x) => `<option value="${escapeHtml(x)}"${x === atual ? " selected" : ""}>${escapeHtml(x)}</option>`;
  let html = `<option value=""${atual ? "" : " selected"}>Selecione o cabo...</option>`;
  if (comp.length && comp.length < lista.length) {
    html += `<optgroup label="Compatíveis com ${nf}F">${comp.map(opt).join("")}</optgroup>`;
    html += `<optgroup label="Outros cabos ${String(rede || "MT").toUpperCase()}">${outros.map(opt).join("")}</optgroup>`;
  } else {
    html += lista.map(opt).join("");
  }
  return html;
}
function catalogoIncluiCabo(rede, valor) {
  const v = String(valor || "").trim();
  return !!v && listaCatalogoCabo(rede).includes(v);
}
function sugestaoCatalogoCabo(rede, condutor, fases, atual, custom) {
  if (custom && catalogoIncluiCabo(rede, custom)) return String(custom).trim();
  const cond = String(condutor || "").trim();
  if (cond) {
    const auto = descricaoFinal(cond, rede, fases);
    if (auto && catalogoIncluiCabo(rede, auto.descricao)) return auto.descricao;
  }
  if (catalogoIncluiCabo(rede, atual)) return String(atual).trim();
  return "";
}

function abrirModalPadronizacaoPersonalizada() {
  if (!S.projeto) { toast.warning("Minha padronização", "Abra ou analise um projeto antes."); return; }
  const perfil = perfilAtivo();
  const atuais = (perfil.cabos && perfil.cabos.padronizacaoUsuario) || [];
  const grupos = new Map();
  for (const t of S.projeto.trechos || []) {
    if (!t) continue;
    const cond = String(t.condutor || "").trim();
    if (!cond) continue;
    const rede = String(t.rede || "").toUpperCase();
    const fases = String(t.fases || "").trim();
    const key = rede + "|" + cond.toUpperCase() + "|" + fases.toUpperCase();
    if (!grupos.has(key)) grupos.set(key, { rede, condutor: cond, fases, atual: String(t.descricao || "").trim(), fontes: new Set(), qtd: 0 });
    const g = grupos.get(key);
    g.qtd++;
    if (t.fonte) g.fontes.add(String(t.fonte));
    if (!g.atual && t.descricao) g.atual = String(t.descricao).trim();
  }
  const itens = Array.from(grupos.values());
  if (!itens.length) { toast.info("Minha padronização", "Nenhum cabo com condutor foi encontrado no projeto importado."); return; }
  const sugestao = (g) => {
    const custom = atuais.find((r) => String(r.rede || "").toUpperCase() === g.rede && String(r.condutor || "").trim().toUpperCase() === g.condutor.toUpperCase() && String(r.fases || "").trim().toUpperCase() === g.fases.toUpperCase());
    return sugestaoCatalogoCabo(g.rede, g.condutor, g.fases, g.atual, custom && custom.descricao);
  };
  const html = `
    <h2>Minha padronização de cabos</h2>
    <div class="ep-modal-sub">O NeoGrid lê os cabos presentes no DXF/XLSX importado, agrupa por rede + condutor + fases e sugere a descrição padronizada.
      Escolha o cabo equivalente no catálogo da rede; ao salvar, as regras ficam no perfil global e são aplicadas nas próximas importações e no botão Padronizar.</div>
    <div class="ep-perfil-actions" style="margin:6px 0 8px">
      <button class="ep-btn small" id="epPadPersAuto" type="button">Sugerir automaticamente</button>
      <span class="ep-perfil-hint">${itens.length} grupo(s) de cabos encontrado(s) no projeto</span>
    </div>
    <div class="ep-perfil-table ep-pad-person-table" id="epPadPersTable">
      <div class="ep-perfil-tr ep-perfil-th ep-perfil-pad-row"><span>Usar</span><span>Rede</span><span>Condutor</span><span>Fases</span><span>Descrição atual</span><span>Cabo do catálogo</span></div>
      ${itens.map((g, i) => `<div class="ep-perfil-tr ep-perfil-pad-row" data-pad-row="${i}">
        <input type="checkbox" data-pad-usar checked>
        <span class="ep-mono">${escapeHtml(g.rede)}</span>
        <input type="text" data-pad-cond value="${escapeHtml(g.condutor)}" readonly>
        <input type="text" data-pad-fases value="${escapeHtml(g.fases)}">
        <span title="${escapeHtml(g.atual)}">${escapeHtml(g.atual || "—")}</span>
        <select data-pad-desc aria-label="Cabo do catálogo para ${escapeHtml(g.rede)}">${opcoesSelectCabo(g.rede, g.fases, sugestao(g))}</select>
      </div>`).join("")}
    </div>
    <label class="ep-check-line" style="margin-top:8px"><input type="checkbox" id="epPadPersAplicar" checked> Aplicar no projeto atual agora</label>
    <div class="ep-modal-actions">
      <button class="ep-btn" data-fechar type="button">Cancelar</button>
      <button class="ep-btn primary" id="epPadPersSalvar" type="button">Salvar padronização</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const preencherSugestoes = () => {
      bg.querySelectorAll("[data-pad-row]").forEach((row) => {
        const g = itens[Number(row.dataset.padRow)];
        const sel = row.querySelector("[data-pad-desc]");
        if (!g || !sel) return;
        const fases = row.querySelector("[data-pad-fases]")?.value;
        sel.innerHTML = opcoesSelectCabo(g.rede, fases, sugestao(Object.assign({}, g, { fases: String(fases || "").trim() })));
      });
    };
    bg.querySelectorAll("[data-pad-row]").forEach((row) => {
      const g = itens[Number(row.dataset.padRow)];
      row.querySelector("[data-pad-fases]")?.addEventListener("change", (ev) => {
        if (!g) return;
        const fases = String(ev.target.value || "").trim();
        g.fases = fases;
        const sel = row.querySelector("[data-pad-desc]");
        const anterior = sel ? sel.value : "";
        if (sel) sel.innerHTML = opcoesSelectCabo(g.rede, fases, sugestao(Object.assign({}, g, { fases })) || (catalogoIncluiCabo(g.rede, anterior) ? anterior : ""));
      });
    });
    q("epPadPersAuto")?.addEventListener("click", () => { preencherSugestoes(); toast.info("Sugestão automática", "Cabos equivalentes sugeridos a partir do catálogo; ajuste se necessário."); });
    q("epPadPersSalvar")?.addEventListener("click", () => {
      const novas = [];
      let faltando = 0;
      bg.querySelectorAll("[data-pad-row]").forEach((row) => {
        if (!row.querySelector("[data-pad-usar]")?.checked) return;
        const g = itens[Number(row.dataset.padRow)];
        const desc = String(row.querySelector("[data-pad-desc]")?.value || "").trim();
        if (!g) return;
        if (!desc || !catalogoIncluiCabo(g.rede, desc)) { faltando++; return; }
        novas.push({ rede: g.rede, condutor: g.condutor, fases: String(row.querySelector("[data-pad-fases]")?.value || "").trim(), descricao: desc });
      });
      if (faltando) { toast.warning("Minha padronização", `Escolha o cabo do catálogo em ${faltando} linha(s) marcada(s).`); return; }
      if (!novas.length) { toast.warning("Minha padronização", "Selecione ao menos um cabo do catálogo."); return; }
      atualizarPerfil((p) => {
        const lista = Array.isArray(p.cabos.padronizacaoUsuario) ? p.cabos.padronizacaoUsuario.slice() : [];
        for (const nova of novas) {
          const key = String(nova.rede).toUpperCase() + "|" + String(nova.condutor).trim().toUpperCase() + "|" + String(nova.fases || "").trim().toUpperCase();
          const idx = lista.findIndex((x) => String(x.rede || "").toUpperCase() + "|" + String(x.condutor || "").trim().toUpperCase() + "|" + String(x.fases || "").trim().toUpperCase() === key);
          if (idx >= 0) lista[idx] = nova; else lista.push(nova);
        }
        p.cabos.padronizacaoUsuario = lista;
      }, { motivo: "padronizacao-usuario" });
      const aplicarAgora = !!q("epPadPersAplicar") && q("epPadPersAplicar").checked;
      fecharModal();
      toast.success("Padronização salva", `${novas.length} regra(s) de cabo salva(s) no perfil.`);
      if (aplicarAgora && ctx.aplicarPadronizacao) ctx.aplicarPadronizacao({ cabos: true, estruturas: false, anotacoes: false, blocos: false });
      else if (ctx.renderTudo) ctx.renderTudo();
    });
  });
}

/* ------------------------------------------- substituir cabos em lote ---- */
function opcoesCatalogoAmbosCabo() {
  const g = (rede, lista) => `<optgroup label="${rede}">${lista.map((x) => `<option value="${rede}|${escapeHtml(x)}">${escapeHtml(x)}</option>`).join("")}</optgroup>`;
  return `<option value="">Escolha o cabo...</option>${g("MT", CABOS_MT)}${g("BT", CABOS_BT)}`;
}

function abrirModalSubstituirCabosEmLote() {
  if (!S.projeto) { toast.warning("Substituir cabos em lote", "Abra ou analise um projeto antes."); return; }
  const trechos = S.projeto.trechos || [];
  if (!trechos.length) { toast.info("Substituir cabos em lote", "Nenhum cabo encontrado no desenho."); return; }
  const itens = trechos.map((t, idx) => {
    const rede = String(t.rede || "MT").toUpperCase() === "BT" ? "BT" : "MT";
    const fases = String(t.fases || "").trim();
    const condutor = String(t.condutor || "").trim();
    const atual = String(t.descricao || "").trim();
    return {
      idx, id: t.id || `${rede}:P${t.origem}-P${t.destino}`, rede, operacao: String(t.operacao || ""),
      condutor, fases, atual, sugestao: sugestaoCatalogoCabo(rede, condutor, fases, atual, null),
    };
  });
  const unicos = (arr) => Array.from(new Set(arr.filter(Boolean)));
  const redes = unicos(itens.map((i) => i.rede)).sort();
  const ops = unicos(itens.map((i) => i.operacao)).sort();
  const fasesDisponiveis = unicos(itens.map((i) => i.fases)).sort((a, b) => a.localeCompare(b));
  const html = `
    <h2>Substituir cabos em lote</h2>
    <div class="ep-modal-sub">Filtre os cabos existentes no desenho. O <b>faseamento vindo do DXF</b> aparece em cada linha
      (e pode ser ajustado) porque o cabo equivalente do catálogo muda conforme as fases. Marque os cabos e escolha o novo cabo do catálogo.</div>
    <div class="ep-sub-filters">
      <label class="ep-field"><span>Rede</span><select id="epSubRede"><option value="">Todas</option>${redes.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join("")}</select></label>
      <label class="ep-field"><span>Operação</span><select id="epSubOp"><option value="">Todas</option>${ops.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("")}</select></label>
      <label class="ep-field"><span>Faseamento</span><select id="epSubFases"><option value="">Todos</option>${fasesDisponiveis.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join("")}<option value="__sem__">Sem fase</option></select></label>
      <label class="ep-field"><span>Buscar</span><input id="epSubBusca" type="search" placeholder="ID, condutor, descrição..."></label>
    </div>
    <div class="ep-sub-acoes">
      <button type="button" class="ep-btn small" id="epSubSelTodos">Marcar filtrados</button>
      <button type="button" class="ep-btn small" id="epSubSelNenhum">Desmarcar</button>
      <button type="button" class="ep-btn small" id="epSubAuto">Sugerir equivalentes</button>
      <span class="ep-perfil-hint" id="epSubContador"></span>
    </div>
    <div class="ep-sub-lote">
      <label class="ep-field"><span>Novo cabo para todos os marcados</span><select id="epSubLoteCabo">${opcoesCatalogoAmbosCabo()}</select></label>
      <button type="button" class="ep-btn small" id="epSubAplicarLote" title="Aplica o cabo escolhido somente aos marcados da mesma rede">Aplicar aos marcados</button>
    </div>
    <div class="ep-sub-table-wrap">
      <div class="ep-perfil-table ep-sub-table" id="epSubTable">
        <div class="ep-perfil-tr ep-perfil-th ep-sub-row">
          <span>Usar</span><span>Cabo</span><span>Rede</span><span>Operação</span><span>Condutor (DXF)</span><span>Fases (DXF)</span><span>Descrição atual</span><span>Novo cabo (catálogo)</span>
        </div>
        ${itens.map((it, i) => `<div class="ep-perfil-tr ep-sub-row" data-sub-row="${i}" data-rede="${escapeHtml(it.rede)}" data-op="${escapeHtml(it.operacao)}" data-fases="${escapeHtml(it.fases)}">
          <input type="checkbox" data-sub-usar title="Marcar para substituir" aria-label="Marcar ${escapeHtml(it.id)}">
          <span class="ep-mono" title="${escapeHtml(it.id)}">${escapeHtml(it.id)}</span>
          <span class="ep-sub-badge ep-sub-badge-${it.rede.toLowerCase()}">${escapeHtml(it.rede)}</span>
          <span class="ep-sub-op">${escapeHtml(it.operacao || "—")}</span>
          <span class="ep-mono" title="${escapeHtml(it.condutor)}">${escapeHtml(it.condutor || "—")}</span>
          <input type="text" data-sub-fases value="${escapeHtml(it.fases)}" placeholder="—" title="Faseamento vindo do DXF (pode ajustar)" aria-label="Faseamento de ${escapeHtml(it.id)}">
          <span class="ep-sub-desc" title="${escapeHtml(it.atual)}">${escapeHtml(it.atual || "—")}</span>
          <select data-sub-desc aria-label="Novo cabo do catálogo para ${escapeHtml(it.id)}">${opcoesSelectCabo(it.rede, it.fases, it.sugestao)}</select>
        </div>`).join("")}
      </div>
    </div>
    <div class="ep-modal-actions">
      <button type="button" class="ep-btn" data-fechar>Cancelar</button>
      <button type="button" class="ep-btn primary" id="epSubAplicar">Substituir selecionados</button>
    </div>`;
  abrirModal(html, (bg) => {
    const q = (id) => bg.querySelector("#" + id);
    const rows = Array.from(bg.querySelectorAll("[data-sub-row]"));
    const norm = (s) => String(s || "").toUpperCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
    const aplicarFiltro = () => {
      const rede = q("epSubRede")?.value || "";
      const op = q("epSubOp")?.value || "";
      const fase = q("epSubFases")?.value || "";
      const busca = norm(q("epSubBusca")?.value || "");
      let vis = 0;
      for (const row of rows) {
        const it = itens[Number(row.dataset.subRow)];
        if (!it) continue;
        const ft = String(row.querySelector("[data-sub-fases]")?.value || "").trim();
        const okRede = !rede || it.rede === rede;
        const okOp = !op || it.operacao === op;
        const okFase = !fase || (fase === "__sem__" ? !ft : ft.toUpperCase() === fase.toUpperCase());
        const texto = norm([it.id, it.rede, it.operacao, it.condutor, ft, it.atual, String(row.querySelector("[data-sub-desc]")?.value || "")].join(" "));
        const okBusca = !busca || texto.includes(busca);
        const ok = okRede && okOp && okFase && okBusca;
        row.style.display = ok ? "" : "none";
        if (ok) vis++;
      }
      if (q("epSubContador")) q("epSubContador").textContent = `${vis} de ${itens.length} cabo(s)`;
    };
    ["epSubRede", "epSubOp", "epSubFases", "epSubBusca"].forEach((id) => q(id)?.addEventListener("input", aplicarFiltro));
    q("epSubFases")?.addEventListener("change", aplicarFiltro);
    q("epSubRede")?.addEventListener("change", aplicarFiltro);
    q("epSubOp")?.addEventListener("change", aplicarFiltro);
    rows.forEach((row) => {
      const it = itens[Number(row.dataset.subRow)];
      row.querySelector("[data-sub-usar]")?.addEventListener("change", () => {});
      row.querySelector("[data-sub-desc]")?.addEventListener("change", () => {
        const chk = row.querySelector("[data-sub-usar]");
        if (chk) chk.checked = true;
      });
      row.querySelector("[data-sub-fases]")?.addEventListener("change", (ev) => {
        const fases = String(ev.target.value || "").trim();
        row.dataset.fases = fases;
        if (!it) return;
        it.fases = fases;
        const sel = row.querySelector("[data-sub-desc]");
        const anterior = sel ? sel.value : "";
        const sug = sugestaoCatalogoCabo(it.rede, it.condutor, fases, it.atual, null);
        if (sel) sel.innerHTML = opcoesSelectCabo(it.rede, fases, sug || (catalogoIncluiCabo(it.rede, anterior) ? anterior : ""));
        aplicarFiltro();
      });
      const btn = row.querySelector("[data-sub-fases]");
      btn?.addEventListener("input", aplicarFiltro);
    });
    q("epSubSelTodos")?.addEventListener("click", () => {
      rows.forEach((row) => { if (row.style.display !== "none") row.querySelector("[data-sub-usar]").checked = true; });
    });
    q("epSubSelNenhum")?.addEventListener("click", () => {
      rows.forEach((row) => { row.querySelector("[data-sub-usar]").checked = false; });
    });
    q("epSubAuto")?.addEventListener("click", () => {
      let preench = 0;
      rows.forEach((row) => {
        const it = itens[Number(row.dataset.subRow)];
        const sel = row.querySelector("[data-sub-desc]");
        const fases = String(row.querySelector("[data-sub-fases]")?.value || "").trim();
        if (!it || !sel) return;
        const sug = sugestaoCatalogoCabo(it.rede, it.condutor, fases, it.atual, null);
        sel.innerHTML = opcoesSelectCabo(it.rede, fases, sug);
        if (sug) { preench++; sel.value = sug; }
      });
      aplicarFiltro();
      toast.info("Sugerir equivalentes", preench ? `${preench} cabo(s) preenchido(s) pelo catálogo.` : "Nenhum equivalente automático encontrado; selecione manualmente.");
    });
    q("epSubAplicarLote")?.addEventListener("click", () => {
      const raw = q("epSubLoteCabo")?.value || "";
      const sep = raw.indexOf("|");
      if (sep <= 0) { toast.warning("Substituir cabos em lote", "Escolha o novo cabo na lista."); return; }
      const rede = raw.slice(0, sep);
      const cabo = raw.slice(sep + 1);
      let qtd = 0, outraRede = 0;
      rows.forEach((row) => {
        if (!row.querySelector("[data-sub-usar]")?.checked) return;
        const it = itens[Number(row.dataset.subRow)];
        if (!it) return;
        if (it.rede !== rede) { outraRede++; return; }
        const sel = row.querySelector("[data-sub-desc]");
        if (sel) { sel.value = cabo; if (sel.value === cabo) qtd++; }
      });
      if (!qtd) { toast.warning("Substituir cabos em lote", outraRede ? `Nenhum marcado da rede ${rede}; há ${outraRede} de outra rede.` : `Marque ao menos um cabo da rede ${rede}.`); return; }
      toast.info("Substituir cabos em lote", `${qtd} cabo(s) ${rede} marcado(s) com ${cabo}${outraRede ? ` (${outraRede} de outra rede ignorado(s))` : ""}.`);
      aplicarFiltro();
    });
    q("epSubAplicar")?.addEventListener("click", () => {
      const updates = [];
      let faltando = 0;
      rows.forEach((row) => {
        if (!row.querySelector("[data-sub-usar]")?.checked) return;
        const it = itens[Number(row.dataset.subRow)];
        if (!it) return;
        const novo = String(row.querySelector("[data-sub-desc]")?.value || "").trim();
        const fases = String(row.querySelector("[data-sub-fases]")?.value || "").trim();
        if (!novo || !catalogoIncluiCabo(it.rede, novo)) { faltando++; return; }
        updates.push({ idx: it.idx, novo, fases, id: it.id });
      });
      if (faltando) { toast.warning("Substituir cabos em lote", `Escolha o novo cabo do catálogo em ${faltando} cabo(s) marcado(s).`); return; }
      if (!updates.length) { toast.warning("Substituir cabos em lote", "Marque ao menos um cabo da lista para substituir."); return; }
      fecharModal();
      const aplicar = () => {
        let n = 0;
        for (const u of updates) {
          const t = S.projeto && S.projeto.trechos[u.idx];
          if (!t) continue;
          if (u.fases !== String(t.fases || "").trim()) t.fases = u.fases;
          t.descricao = u.novo;
          t.mapeamento = "manual";
          t.avisoCondutor = "";
          t.anotacaoOriginal = false;
          n++;
        }
        if (S.projeto) revalidarEstruturas(S.projeto);
        if (S.calculo) S.calculo.desatualizado = true;
        return n;
      };
      const qtd = ctx.executarEdicao ? ctx.executarEdicao("Substituir cabos em lote", aplicar) : aplicar();
      toast.success("Cabos substituídos", `${qtd || updates.length} cabo(s) substituído(s) pelo catálogo.`);
      if (ctx.renderTudo) ctx.renderTudo();
      if (ctx.draw) ctx.draw();
    });
    aplicarFiltro();
  });
}

/* ---------------------------------------------------------- perfil global -- */
function desenharPreviewPerfil(canvas, tipo) {
  if (!canvas) return;
  const W = 360, H = 220;
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  const g = canvas.getContext && canvas.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#f3f4f2"; g.fillRect(0, 0, W, H);
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const add = (x, y) => { if (x < x1) x1 = x; if (y < y1) y1 = y; if (x > x2) x2 = x; if (y > y2) y2 = y; };
  let an = null, p = null, ini = null, fim = null;
  if (tipo === "cabo") {
    ini = [0, 0]; fim = [34, 6];
    const t = { rede: "MT", operacao: "Instalando", descricao: "3xS04-13,8kV", metragem: 34, inicio: ini, fim: fim };
    an = anotacaoCabo(t, { ini, fim, indice: 0, totalMt: 1, totalBt: 0, mostrarMetragem: true, escala: 1 });
  } else {
    p = { numero: 1, id: "P1", x: 0, y: 0, operacao: "Instalar", codigoDescricao: "12600D", estruturasInstalar: ["N3"], estruturasManter: [], estruturasRemover: [], baterramento: "H044357", ramais: "RT 03 AA" };
    an = anotacaoPoste(p, { x: 0, y: 0, rotacao: 0, semiLargura: 2.2, semiAltura: 2.2, escala: 1 });
  }
  if (!an) return;
  add(0, 0); if (ini) add(ini[0], ini[1]); if (fim) add(fim[0], fim[1]);
  for (const l of an.linhas || []) { add(l.x, l.y - l.h / 2); add(l.x + (l.largura || 1), l.y + l.h / 2); }
  for (const el of an.elementos || []) { add(el.x - (el.largura || 1) / 2, el.y - el.h / 2); add(el.x + (el.largura || 1) / 2, el.y + el.h / 2); }
  for (const b of [an.bolha, ...(an.bolhasExtras || [])].filter(Boolean)) { add(b.esquerda != null ? b.esquerda : b.x1, b.base != null ? b.base : b.y1); add(b.direita != null ? b.direita : b.x2, b.topo != null ? b.topo : b.y2); }
  if (an.rotulo) { add(an.rotulo.x, an.rotulo.y); add(an.rotulo.x + an.rotulo.largura, an.rotulo.y + an.rotulo.h); }
  for (const seg of [an.guia, an.guiaH, an.sublinhado, an.divisor].filter(Boolean)) { add(seg.x1, seg.y1); add(seg.x2, seg.y2); }
  for (const rk of an.riscos || []) { add(rk.x1, rk.y1); add(rk.x2, rk.y2); }
  if (!Number.isFinite(x1)) { x1 = -5; y1 = -5; x2 = 20; y2 = 10; }
  const bw = Math.max(1, x2 - x1), bh = Math.max(1, y2 - y1);
  const k = Math.min((W - 28) / bw, (H - 28) / bh, 30);
  const ox = W / 2 - ((x1 + x2) / 2) * k, oy = H / 2 + ((y1 + y2) / 2) * k;
  const pt = (x, y) => [ox + x * k, oy - y * k];
  g.lineWidth = 1.2; g.lineCap = "round";
  if (tipo === "cabo" && ini && fim) {
    const a = pt(ini[0], ini[1]), b = pt(fim[0], fim[1]);
    g.strokeStyle = "#b91c1c"; g.setLineDash([7, 4]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.setLineDash([]);
  } else {
    const a = pt(0, 0);
    g.strokeStyle = "#111827"; g.lineWidth = 2.4; g.beginPath(); g.moveTo(a[0], a[1] - 22); g.lineTo(a[0], a[1] + 22); g.stroke();
    g.lineWidth = 1.4; g.beginPath(); g.moveTo(a[0] - 12, a[1] - 14); g.lineTo(a[0] + 12, a[1] - 14); g.stroke();
  }
  g.lineWidth = 1.2;
  const desenharBolha = (b) => {
    const l = b.esquerda != null ? b.esquerda : b.x1, r = b.direita != null ? b.direita : b.x2;
    const base = b.base != null ? b.base : b.y1, topo = b.topo != null ? b.topo : b.y2;
    const a = pt(l, topo), c = pt(r, base);
    const x = Math.min(a[0], c[0]), y = Math.min(a[1], c[1]), w = Math.abs(c[0] - a[0]), h = Math.abs(c[1] - a[1]);
    const raio = Math.max(1, Math.min((b.raio || 0.4) * k, w / 2, h / 2));
    g.strokeStyle = "#111827"; g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, raio); else g.rect(x, y, w, h);
    g.stroke();
  };
  if (an.bolha) desenharBolha(an.bolha);
  for (const b of an.bolhasExtras || []) desenharBolha(b);
  const seg = (s, cor) => { if (!s) return; const a = pt(s.x1, s.y1), b = pt(s.x2, s.y2); g.strokeStyle = cor || "#111827"; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
  seg(an.guia, "#111827"); seg(an.guiaH, "#111827"); seg(an.sublinhado, "#111827"); seg(an.divisor, "#111827");
  g.strokeStyle = "#dc2626";
  for (const rk of an.riscos || []) seg(rk, "#dc2626");
  g.fillStyle = "#111827"; g.textAlign = "left"; g.textBaseline = "middle";
  for (const l of an.linhas || []) {
    const p2 = pt(l.x, l.y);
    g.font = Math.max(8, Math.min(18, (l.h || 1.3) * k * 1.35)) + "px Arial, sans-serif";
    g.fillText(String(l.texto || ""), p2[0], p2[1]);
  }
  for (const el of an.elementos || []) {
    const p2 = pt(el.x, el.y);
    g.font = Math.max(8, Math.min(18, (el.h || 1.3) * k * 1.35)) + "px Arial, sans-serif";
    g.textAlign = "center";
    g.fillText(String(el.texto || ""), p2[0], p2[1]);
  }
  if (an.rotulo) { const p2 = pt(an.rotulo.x, an.rotulo.y); g.fillStyle = "#2563eb"; g.font = "700 11px Arial, sans-serif"; g.textAlign = "left"; g.fillText(String(an.rotulo.texto || ""), p2[0], p2[1] - 8); }
}

function abrirModalPerfil() {
  const p0 = perfilAtivo();
  let tab = "geral";
  let confirmandoRestauracao = false;
  const html = `
    <h2>Perfil global do NeoCAD: <span id="epPerfilNomeTopo">${escapeHtml(p0.nome)}</span></h2>
    <div class="ep-modal-sub">O perfil ativo é uma configuração <b>global</b> do NeoCAD: blocos, regras de chamada,
      anotações, cabos, padronização e cards. Todos os perfis oficiais são <b>embutidos no código</b>; edite visualmente,
      teste e exporte o código para embutir no próximo build.</div>
    <div class="ep-perfil-tabs" id="epPerfilTabs">
      <button type="button" class="ep-perfil-tab active" data-perfil-tab="geral">Geral</button>
      <button type="button" class="ep-perfil-tab" data-perfil-tab="blocos">Blocos e regras</button>
      <button type="button" class="ep-perfil-tab" data-perfil-tab="anotacoes">Anotações</button>
      <button type="button" class="ep-perfil-tab" data-perfil-tab="cabos">Cabos</button>
      <button type="button" class="ep-perfil-tab" data-perfil-tab="cards">Cards e ações</button>
      <button type="button" class="ep-perfil-tab" data-perfil-tab="exportar">Exportar</button>
    </div>
    <div class="ep-perfil-body" id="epPerfilBody"></div>
    <div class="ep-modal-actions">
      <div class="left"><button class="ep-btn small" id="epPerfilFechar" type="button">Fechar</button></div>
      <span class="ep-perfil-draft" id="epPerfilDraftInfo"></span>
    </div>`;
  abrirModal(html, (bg) => {
    const body = bg.querySelector("#epPerfilBody");
    const updTop = () => {
      const p = perfilAtivo();
      const n = bg.querySelector("#epPerfilNomeTopo"); if (n) n.textContent = p.nome;
      const d = bg.querySelector("#epPerfilDraftInfo");
      if (d) d.textContent = perfilTemRascunho() ? "Rascunho local (não embutido)" : "Perfil embutido original";
    };
    const aposMudar = () => { updTop(); renderBody(); };
    const renderBody = () => {
      const p = perfilAtivo();
      bg.querySelectorAll(".ep-perfil-tab").forEach((b) => b.classList.toggle("active", b.dataset.perfilTab === tab));
      updTop();
      if (tab === "geral") {
        body.innerHTML = `
          <div class="ep-form-grid">
            <label class="ep-field"><span>Nome do perfil</span><input type="text" id="epPerfilNome" value="${escapeHtml(p.nome || "")}"></label>
            <label class="ep-field"><span>Empresa</span><input type="text" id="epPerfilEmpresa" value="${escapeHtml(p.empresa || "")}"></label>
            <label class="ep-field"><span>Versão</span><input type="text" id="epPerfilVersao" value="${escapeHtml(p.versao || "")}"></label>
            <div class="ep-field"><span>ID / origem</span><div class="ep-prop-val">${escapeHtml(p.id)} · ${p.embutido ? "embutido" : "externo"}</div></div>
            <label class="ep-field full"><span>Descrição</span><textarea id="epPerfilDesc" rows="3">${escapeHtml(p.descricao || "")}</textarea></label>
          </div>
          <div class="ep-info-box">Perfis embutidos disponíveis: <b>${perfisEmbutidos().map((x) => escapeHtml(x.nome)).join(", ")}</b>. Para adicionar outro (ex.: Energisa Paraíba), edite/duplique a configuração pelo editor, exporte o código e embuta o módulo em <span class="ep-mono">PERFIS_EMBUTIDOS</span>.</div>
          <div class="ep-perfil-actions">
            <button class="ep-btn small" id="epPerfilRestaurar" type="button">${confirmandoRestauracao ? "Confirmar restaurar padrão embutido?" : "Restaurar padrão embutido"}</button>
            <button class="ep-btn small" id="epPerfilSalvar" type="button">Salvar rascunho local</button>
          </div>`;
        bg.querySelector("#epPerfilNome")?.addEventListener("change", (ev) => { atualizarPerfil((q) => { q.nome = String(ev.target.value || "").trim() || q.nome; }); aposMudar(); });
        bg.querySelector("#epPerfilEmpresa")?.addEventListener("change", (ev) => { atualizarPerfil((q) => { q.empresa = String(ev.target.value || ""); }); aposMudar(); });
        bg.querySelector("#epPerfilVersao")?.addEventListener("change", (ev) => { atualizarPerfil((q) => { q.versao = String(ev.target.value || ""); }); aposMudar(); });
        bg.querySelector("#epPerfilDesc")?.addEventListener("change", (ev) => { atualizarPerfil((q) => { q.descricao = String(ev.target.value || ""); }); aposMudar(); });
        bg.querySelector("#epPerfilRestaurar")?.addEventListener("click", () => {
          if (!confirmandoRestauracao) { confirmandoRestauracao = true; renderBody(); return; }
          confirmandoRestauracao = false;
          restaurarPerfilEmbutido();
          toast.success("Perfil restaurado", "Configuração embutida original recarregada.");
          aposMudar();
          if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
        });
        bg.querySelector("#epPerfilSalvar")?.addEventListener("click", () => {
          atualizarPerfil(() => {}, { salvar: true });
          toast.success("Rascunho salvo", "As alterações estão salvas como rascunho local desta instalação.");
          updTop();
        });
        return;
      }
      if (tab === "blocos") {
        const regras = p.blocos.regrasChamada || [];
        const aliases = p.blocos.aliasesPadronizacao || [];
        body.innerHTML = `
          <div class="ep-perfil-section-title">Regras de chamada por nome da estrutura</div>
          <div class="ep-perfil-hint">A chamada usa o nome/código da estrutura, não o nome do bloco. Ex.: <b>ATRINT-EQ</b> contém <b>ATRINT</b> → família <b>ATR</b>; <b>PR</b> → família <b>PR</b>; a operação escolhe <b>_I</b> (Instalando/Substituindo), <b>_E</b> (Existente) ou <b>_R</b> (Removendo), como no CadSuite.</div>
          <div class="ep-perfil-table" id="epPerfilRegras">
            <div class="ep-perfil-tr ep-perfil-th"><span>Padrão da estrutura</span><span>Modo</span><span>Família/código do bloco</span><span>Operações (vazio = todas)</span><span>Descrição</span><span></span></div>
            ${regras.map((r, i) => `<div class="ep-perfil-tr" data-regra-row="${i}">
              <input type="text" data-regra-campo="padrao" value="${escapeHtml(r.padrao || "")}" placeholder="ATRINT">
              <select data-regra-campo="modo">${["contem", "igual", "prefixo", "curinga", "regex"].map((m) => `<option value="${m}"${String(r.modo || "contem") === m ? " selected" : ""}>${m}</option>`).join("")}</select>
              <input type="text" data-regra-campo="familia" value="${escapeHtml(r.familia || "")}" placeholder="ATR">
              <input type="text" data-regra-campo="operacoes" value="${escapeHtml((r.operacoes || []).join(", "))}" placeholder="todas">
              <input type="text" data-regra-campo="descricao" value="${escapeHtml(r.descricao || "")}" placeholder="descrição">
              <button type="button" class="ep-btn small" data-regra-remove="${i}">×</button>
            </div>`).join("") || '<div class="ep-empty-list">Nenhuma regra configurada.</div>'}
          </div>
          <div class="ep-perfil-actions"><button type="button" class="ep-btn small" id="epPerfilAddRegra">+ Nova regra</button></div>
          <div class="ep-perfil-test">
            <b>Testar chamada:</b>
            <input type="text" id="epPerfilTesteCod" placeholder="Ex.: ATRINT-EQ" value="ATRINT-EQ">
            <select id="epPerfilTesteOp">${OPERACOES_BLOCO.map((o) => `<option value="${o}">${o}</option>`).join("")}</select>
            <button type="button" class="ep-btn small" id="epPerfilTestar">Testar</button>
            <span id="epPerfilTesteRes"></span>
          </div>
          <div class="ep-perfil-section-title">Padronização de blocos importados (aliases)</div>
          <div class="ep-perfil-hint">Somente blocos com alias/mapeamento explícito são alterados; desconhecidos ficam intactos.</div>
          <div class="ep-perfil-table" id="epPerfilAliases">
            <div class="ep-perfil-tr ep-perfil-th ep-perfil-alias"><span>Nome do bloco importado</span><span>Bloco/família do perfil</span><span></span></div>
            ${aliases.map((a, i) => `<div class="ep-perfil-tr ep-perfil-alias" data-alias-row="${i}">
              <input type="text" data-alias-campo="origem" value="${escapeHtml(a.origem || "")}" placeholder="BLOCO_ANTIGO">
              <input type="text" data-alias-campo="destino" value="${escapeHtml(a.destino || "")}" placeholder="ATR_I / POSTE_DT_I">
              <button type="button" class="ep-btn small" data-alias-remove="${i}">×</button>
            </div>`).join("") || '<div class="ep-empty-list">Nenhum alias configurado.</div>'}
          </div>
          <div class="ep-perfil-actions"><button type="button" class="ep-btn small" id="epPerfilAddAlias">+ Novo alias de bloco</button></div>`;
        body.querySelectorAll("[data-regra-row]").forEach((row) => {
          const i = Number(row.dataset.regraRow);
          row.querySelectorAll("[data-regra-campo]").forEach((el) => el.addEventListener("change", () => {
            atualizarPerfil((q) => {
              const r = q.blocos.regrasChamada[i]; if (!r) return;
              if (el.dataset.regraCampo === "operacoes") r.operacoes = String(el.value || "").split(/[,;\s]+/).filter(Boolean);
              else r[el.dataset.regraCampo] = String(el.value || "").trim();
            });
            toast.info("Perfil", "Regra atualizada (rascunho).");
          }));
        });
        body.querySelectorAll("[data-regra-remove]").forEach((btn) => btn.addEventListener("click", () => {
          atualizarPerfil((q) => { q.blocos.regrasChamada.splice(Number(btn.dataset.regraRemove), 1); });
          renderBody();
        }));
        bg.querySelector("#epPerfilAddRegra")?.addEventListener("click", () => {
          atualizarPerfil((q) => { q.blocos.regrasChamada.push({ id: "r" + Date.now().toString(36), padrao: "", modo: "contem", familia: "", operacoes: [], descricao: "" }); });
          renderBody();
        });
        bg.querySelector("#epPerfilTestar")?.addEventListener("click", () => {
          const cod = body.querySelector("#epPerfilTesteCod")?.value || "";
          const op = body.querySelector("#epPerfilTesteOp")?.value || "Instalando";
          const r = testarRegraEstrutura(cod, op);
          const el = body.querySelector("#epPerfilTesteRes");
          if (el) el.textContent = r.bloco ? `→ ${r.bloco} (família ${r.familia || "—"})` : "→ nenhum bloco encontrado (regra/fallback)";
        });
        body.querySelectorAll("[data-alias-row]").forEach((row) => {
          const i = Number(row.dataset.aliasRow);
          row.querySelectorAll("[data-alias-campo]").forEach((el) => el.addEventListener("change", () => {
            atualizarPerfil((q) => { const a = q.blocos.aliasesPadronizacao[i]; if (a) a[el.dataset.aliasCampo] = String(el.value || "").trim().toUpperCase(); });
          }));
        });
        body.querySelectorAll("[data-alias-remove]").forEach((btn) => btn.addEventListener("click", () => {
          atualizarPerfil((q) => { q.blocos.aliasesPadronizacao.splice(Number(btn.dataset.aliasRemove), 1); });
          renderBody();
        }));
        bg.querySelector("#epPerfilAddAlias")?.addEventListener("click", () => {
          atualizarPerfil((q) => { q.blocos.aliasesPadronizacao.push({ origem: "", destino: "" }); });
          renderBody();
        });
        return;
      }
      if (tab === "anotacoes") {
        const aP = p.anotacoes.poste, aC = p.anotacoes.cabo;
        const chk = (grupo, campo, label) => `<label class="ep-check-line"><input type="checkbox" data-anot-grupo="${grupo}" data-anot-campo="${campo}" ${grupo === "poste" ? (aP[campo] !== false ? "checked" : "") : (aC[campo] !== false ? "checked" : "")}> ${escapeHtml(label)}</label>`;
        const num = (grupo, campo, label, step) => `<label class="ep-field"><span>${escapeHtml(label)}</span><input type="number" step="${step || "0.1"}" data-anot-grupo="${grupo}" data-anot-num="${campo}" value="${Number(grupo === "poste" ? aP[campo] : aC[campo]) || 0}"></label>`;
        body.innerHTML = `
          <div class="ep-perfil-anot-grid">
            <div>
              <div class="ep-perfil-section-title">Anotação de poste</div>
              <div class="ep-perfil-checks">
                ${chk("poste", "mostrarGuia", "Linha-guia")}
                ${chk("poste", "mostrarBolha", "Bolha")}
                ${chk("poste", "mostrarRotulo", "Rótulo do poste (Px)")}
                ${chk("poste", "mostrarCodigo", "Código do poste (12600D)")}
                ${chk("poste", "mostrarEstruturas", "Estruturas")}
                ${chk("poste", "mostrarBarramento", "Barramento")}
                ${chk("poste", "mostrarRamais", "Ramais")}
                ${chk("poste", "mostrarRealoca", "Realocação")}
                ${chk("poste", "mostrarRiscos", "Riscos/X de remoção")}
              </div>
              <div class="ep-form-grid">
                ${num("poste", "escalaTexto", "Escala do texto")}
                ${num("poste", "alturaTexto", "Altura do texto (m)")}
                ${num("poste", "afastamentoGuia", "Afastamento (m)")}
              </div>
              <canvas class="ep-perfil-preview" id="epPerfilPreviewPoste"></canvas>
            </div>
            <div>
              <div class="ep-perfil-section-title">Anotação de cabo</div>
              <div class="ep-perfil-checks">
                ${chk("cabo", "mostrarGuia", "Linha-guia")}
                ${chk("cabo", "mostrarGuiaAntiga", "Guia antiga (Existente)")}
                ${chk("cabo", "mostrarBolha", "Bolha de instalação")}
                ${chk("cabo", "mostrarMetragem", "Metragem")}
              </div>
              <div class="ep-form-grid">
                ${num("cabo", "escalaTexto", "Escala do texto")}
                ${num("cabo", "alturaTexto", "Altura do texto (m)")}
              </div>
              <canvas class="ep-perfil-preview" id="epPerfilPreviewCabo"></canvas>
            </div>
          </div>`;
        body.querySelectorAll("[data-anot-grupo]").forEach((el) => el.addEventListener("change", () => {
          const grupo = el.dataset.anotGrupo;
          atualizarPerfil((q) => {
            if (el.dataset.anotCampo) q.anotacoes[grupo][el.dataset.anotCampo] = !!el.checked;
            else if (el.dataset.anotNum) { const v = Number(el.value); if (Number.isFinite(v)) q.anotacoes[grupo][el.dataset.anotNum] = v; }
          });
          desenharPreviewPerfil(body.querySelector("#epPerfilPreviewPoste"), "poste");
          desenharPreviewPerfil(body.querySelector("#epPerfilPreviewCabo"), "cabo");
          if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
        }));
        desenharPreviewPerfil(body.querySelector("#epPerfilPreviewPoste"), "poste");
        desenharPreviewPerfil(body.querySelector("#epPerfilPreviewCabo"), "cabo");
        return;
      }
      if (tab === "cabos") {
        const regras = p.cabos.padronizacaoUsuario || [];
        body.innerHTML = `
          <div class="ep-perfil-section-title">Padronização de cabos do perfil</div>
          <div class="ep-perfil-hint">Regras criadas em <b>Padronizar → Minha padronização</b> (a partir dos cabos importados do DXF/XLSX) ficam salvas neste perfil e valem também para próximas importações.</div>
          <div class="ep-perfil-table" id="epPerfilCabosRegras">
            <div class="ep-perfil-tr ep-perfil-th ep-perfil-cabo-row"><span>Rede</span><span>Condutor</span><span>Fases</span><span>Descrição padronizada</span><span></span></div>
            ${regras.map((r, i) => `<div class="ep-perfil-tr ep-perfil-cabo-row" data-cabo-row="${i}">
              <input type="text" data-cabo-campo="rede" value="${escapeHtml(r.rede || "")}" placeholder="MT/BT">
              <input type="text" data-cabo-campo="condutor" value="${escapeHtml(r.condutor || "")}">
              <input type="text" data-cabo-campo="fases" value="${escapeHtml(r.fases || "")}">
              <input type="text" data-cabo-campo="descricao" value="${escapeHtml(r.descricao || "")}">
              <button type="button" class="ep-btn small" data-cabo-remove="${i}">×</button>
            </div>`).join("") || '<div class="ep-empty-list">Nenhuma padronização personalizada cadastrada.</div>'}
          </div>
          <div class="ep-perfil-actions"><button type="button" class="ep-btn small" id="epPerfilGerarCabos">Criar padronização a partir dos cabos do projeto...</button></div>`;
        body.querySelectorAll("[data-cabo-row]").forEach((row) => {
          const i = Number(row.dataset.caboRow);
          row.querySelectorAll("[data-cabo-campo]").forEach((el) => el.addEventListener("change", () => {
            atualizarPerfil((q) => { const r = q.cabos.padronizacaoUsuario[i]; if (r) r[el.dataset.caboCampo] = String(el.value || "").trim(); });
          }));
        });
        body.querySelectorAll("[data-cabo-remove]").forEach((btn) => btn.addEventListener("click", () => {
          atualizarPerfil((q) => { q.cabos.padronizacaoUsuario.splice(Number(btn.dataset.caboRemove), 1); });
          renderBody();
        }));
        bg.querySelector("#epPerfilGerarCabos")?.addEventListener("click", () => {
          fecharModal();
          if (typeof ctx.abrirPadronizacaoPersonalizada === "function") ctx.abrirPadronizacaoPersonalizada();
          else ctx.abrirModalPadronizar && ctx.abrirModalPadronizar();
        });
        return;
      }
      if (tab === "cards") {
        const blocoCards = (alvo) => {
          const c = p.cards[alvo] || { minimalista: true, campos: [], acoes: [], ocultarCampos: [] };
          return `
            <div class="ep-perfil-section-title">Card do ${alvo}</div>
            <label class="ep-check-line"><input type="checkbox" data-card-min="${alvo}" ${c.minimalista !== false ? "checked" : ""}> Visual minimalista</label>
            <label class="ep-field"><span>Campos nativos a ocultar (separados por vírgula)</span><input type="text" data-card-ocultar="${alvo}" value="${escapeHtml((c.ocultarCampos || []).join(", "))}" placeholder="ex.: ramais, baterramento"></label>
            <div class="ep-perfil-subsec">Campos adicionais</div>
            <div class="ep-perfil-table">
              <div class="ep-perfil-tr ep-perfil-th ep-perfil-card-row"><span>Chave</span><span>Rótulo</span><span>Tipo</span><span>Opções / padrão</span><span>Operações</span><span></span></div>
              ${(c.campos || []).map((f, i) => `<div class="ep-perfil-tr ep-perfil-card-row" data-card-campo="${i}" data-card-alvo="${alvo}">
                <input type="text" data-cc="chave" value="${escapeHtml(f.chave || "")}" placeholder="chave">
                <input type="text" data-cc="rotulo" value="${escapeHtml(f.rotulo || "")}" placeholder="Rótulo">
                <select data-cc="tipo">${["texto", "numero", "select", "checkbox"].map((t) => `<option value="${t}"${(f.tipo || "texto") === t ? " selected" : ""}>${t}</option>`).join("")}</select>
                <input type="text" data-cc="opcoes" value="${escapeHtml((f.opcoes || []).join(", "))}" placeholder="opções / padrão">
                <input type="text" data-cc="operacoes" value="${escapeHtml((f.operacoes || []).join(", "))}" placeholder="todas">
                <button type="button" class="ep-btn small" data-card-campo-remove="${i}" data-alvo="${alvo}">×</button>
              </div>`).join("") || '<div class="ep-empty-list">Nenhum campo adicional.</div>'}
            </div>
            <div class="ep-perfil-actions"><button type="button" class="ep-btn small" data-card-add-campo="${alvo}">+ Campo adicional</button></div>
            <div class="ep-perfil-subsec">Botões / ações adicionais</div>
            <div class="ep-perfil-table">
              <div class="ep-perfil-tr ep-perfil-th ep-perfil-acao-row"><span>Rótulo</span><span>Ação</span><span>Confirma?</span><span>Operações</span><span></span></div>
              ${(c.acoes || []).map((a, i) => `<div class="ep-perfil-tr ep-perfil-acao-row" data-card-acao="${i}" data-card-alvo="${alvo}">
                <input type="text" data-ca="rotulo" value="${escapeHtml(a.rotulo || "")}" placeholder="Ex.: Calcular automático">
                <select data-ca="acao">${[["calcAuto", "Calcular automático"], ["calcManual", "Vão regulador manual"], ["centrar", "Centralizar"], ["aplicarSugestao", "Aplicar estrutura sugerida"], ["georreferenciar", "Georreferenciar"], ["padronizarPoste", "Padronizar este poste"], ["gerarAnotacao", "Regerar anotação"], ...(p.funcoes || []).map((fn) => ["fn:" + fn.id, "Função: " + (fn.nome || fn.id)])].map(([v, l]) => `<option value="${v}"${(a.acao || "") === v ? " selected" : ""}>${escapeHtml(l)}</option>`).join("")}</select>
                <input type="checkbox" data-ca="confirmar" ${a.confirmar ? "checked" : ""}>
                <input type="text" data-ca="operacoes" value="${escapeHtml((a.operacoes || []).join(", "))}" placeholder="todas">
                <button type="button" class="ep-btn small" data-card-acao-remove="${i}" data-alvo="${alvo}">×</button>
              </div>`).join("") || '<div class="ep-empty-list">Nenhum botão adicional.</div>'}
            </div>
            <div class="ep-perfil-actions"><button type="button" class="ep-btn small" data-card-add-acao="${alvo}">+ Botão adicional</button></div>`;
        };
        body.innerHTML = `<div class="ep-perfil-cards-grid"><div>${blocoCards("poste")}</div><div>${blocoCards("cabo")}</div></div>
          <div class="ep-perfil-subsec">Funções personalizadas do perfil</div>
          <div class="ep-perfil-hint">Código JavaScript executado em ambiente local do app (recebe <span class="ep-mono">(ctx, alvo)</span>, onde alvo é o poste ou trecho). Use com cuidado; o código é exportado junto com o perfil.</div>
          <div class="ep-perfil-table" id="epPerfilFuncoes">
            <div class="ep-perfil-tr ep-perfil-th ep-perfil-fn-row"><span>ID</span><span>Nome</span><span>Código</span><span></span></div>
            ${(p.funcoes || []).map((f, i) => `<div class="ep-perfil-tr ep-perfil-fn-row" data-fn-row="${i}">
              <input type="text" data-fn="id" value="${escapeHtml(f.id || "")}" placeholder="minhaFuncao">
              <input type="text" data-fn="nome" value="${escapeHtml(f.nome || "")}" placeholder="Minha função">
              <textarea data-fn="codigo" rows="2" spellcheck="false">${escapeHtml(f.codigo || "")}</textarea>
              <button type="button" class="ep-btn small" data-fn-remove="${i}">×</button>
            </div>`).join("") || '<div class="ep-empty-list">Nenhuma função personalizada.</div>'}
          </div>
          <div class="ep-perfil-actions"><button type="button" class="ep-btn small" id="epPerfilAddFn">+ Função personalizada</button></div>`;
        body.querySelectorAll("[data-card-min]").forEach((el) => el.addEventListener("change", () => {
          atualizarPerfil((q) => { q.cards[el.dataset.cardMin].minimalista = !!el.checked; });
          if (ctx.renderTudo) ctx.renderTudo(); if (ctx.draw) ctx.draw();
        }));
        body.querySelectorAll("[data-card-ocultar]").forEach((el) => el.addEventListener("change", () => {
          atualizarPerfil((q) => { q.cards[el.dataset.cardOcultar].ocultarCampos = String(el.value || "").split(/[,;\s]+/).filter(Boolean); });
          if (ctx.renderTudo) ctx.renderTudo();
        }));
        body.querySelectorAll("[data-card-campo]").forEach((row) => {
          const alvo = row.dataset.cardAlvo, i = Number(row.dataset.cardCampo);
          row.querySelectorAll("[data-cc]").forEach((el) => el.addEventListener("change", () => {
            atualizarPerfil((q) => {
              const f = q.cards[alvo].campos[i]; if (!f) return;
              const k = el.dataset.cc;
              if (k === "opcoes") f.opcoes = String(el.value || "").split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
              else if (k === "operacoes") f.operacoes = String(el.value || "").split(/[,;\s]+/).filter(Boolean);
              else f[k] = String(el.value || "").trim();
            });
          }));
        });
        body.querySelectorAll("[data-card-campo-remove]").forEach((btn) => btn.addEventListener("click", () => {
          atualizarPerfil((q) => { q.cards[btn.dataset.alvo].campos.splice(Number(btn.dataset.cardCampoRemove), 1); });
          renderBody();
        }));
        body.querySelectorAll("[data-card-add-campo]").forEach((btn) => btn.addEventListener("click", () => {
          const alvo = btn.dataset.cardAddCampo;
          atualizarPerfil((q) => { q.cards[alvo].campos.push({ chave: "campo" + (q.cards[alvo].campos.length + 1), rotulo: "Novo campo", tipo: "texto", opcoes: [], operacoes: [], padrao: "" }); });
          renderBody();
        }));
        body.querySelectorAll("[data-card-acao]").forEach((row) => {
          const alvo = row.dataset.cardAlvo, i = Number(row.dataset.cardAcao);
          row.querySelectorAll("[data-ca]").forEach((el) => el.addEventListener("change", () => {
            atualizarPerfil((q) => {
              const a = q.cards[alvo].acoes[i]; if (!a) return;
              const k = el.dataset.ca;
              if (k === "confirmar") a.confirmar = !!el.checked;
              else if (k === "operacoes") a.operacoes = String(el.value || "").split(/[,;\s]+/).filter(Boolean);
              else a[k] = String(el.value || "").trim();
            });
          }));
        });
        body.querySelectorAll("[data-card-acao-remove]").forEach((btn) => btn.addEventListener("click", () => {
          atualizarPerfil((q) => { q.cards[btn.dataset.alvo].acoes.splice(Number(btn.dataset.cardAcaoRemove), 1); });
          renderBody();
        }));
        body.querySelectorAll("[data-card-add-acao]").forEach((btn) => btn.addEventListener("click", () => {
          const alvo = btn.dataset.cardAddAcao;
          atualizarPerfil((q) => { q.cards[alvo].acoes.push({ id: "a" + Date.now().toString(36), rotulo: "Nova ação", acao: "calcAuto", confirmar: false, operacoes: [] }); });
          renderBody();
        }));
        body.querySelectorAll("[data-fn-row]").forEach((row) => {
          const i = Number(row.dataset.fnRow);
          row.querySelectorAll("[data-fn]").forEach((el) => el.addEventListener("change", () => {
            atualizarPerfil((q) => { const f = q.funcoes[i]; if (f) f[el.dataset.fn] = String(el.value || ""); });
          }));
        });
        body.querySelectorAll("[data-fn-remove]").forEach((btn) => btn.addEventListener("click", () => {
          atualizarPerfil((q) => { q.funcoes.splice(Number(btn.dataset.fnRemove), 1); });
          renderBody();
        }));
        bg.querySelector("#epPerfilAddFn")?.addEventListener("click", () => {
          atualizarPerfil((q) => { q.funcoes.push({ id: "funcao" + (q.funcoes.length + 1), nome: "Nova função", codigo: "return null;" }); });
          renderBody();
        });
        return;
      }
      if (tab === "exportar") {
        const cod = exportarCodigoPerfil();
        body.innerHTML = `
          <div class="ep-perfil-section-title">Exportar perfil para embutir no NeoGrid</div>
          <div class="ep-perfil-hint">O perfil oficial é sempre embutido no código. Exporte o módulo abaixo e adicione-o em
            <span class="ep-mono">PERFIS_EMBUTIDOS</span> em <span class="ep-mono">src/js/modules/eproject/perfil.js</span> para distribuí-lo em outros projetos/builds.</div>
          <div class="ep-perfil-actions">
            <button class="ep-btn small" id="epPerfilExportarJson" type="button">Exportar JSON</button>
            <button class="ep-btn small primary" id="epPerfilExportarCodigo" type="button">Exportar código (${escapeHtml(cod.nomeArquivo)})</button>
            <button class="ep-btn small" id="epPerfilCopiarCodigo" type="button">Copiar código</button>
          </div>
          <textarea class="ep-perfil-code" id="epPerfilCodigoPreview" rows="16" readonly spellcheck="false">${escapeHtml(cod.conteudo)}</textarea>`;
        const salvar = async (titulo, nomePadrao, conteudo) => {
          if (typeof ctx.salvarTexto !== "function") { toast.warning("Exportar perfil", "Salvar arquivo indisponível neste ambiente."); return; }
          try {
            const r = await ctx.salvarTexto({ titulo, nomePadrao, filtros: [{ name: "Perfil", extensions: [nomePadrao.split(".").pop()] }], conteudo });
            if (r && r.salvo) toast.success("Perfil exportado", r.caminho || nomePadrao);
          } catch (e) { toast.error("Exportar perfil", e.message || String(e)); }
        };
        bg.querySelector("#epPerfilExportarJson")?.addEventListener("click", () => salvar("Exportar perfil (JSON)", "perfil-" + perfilAtivo().id + ".json", exportarPerfilJson()));
        bg.querySelector("#epPerfilExportarCodigo")?.addEventListener("click", () => { const c = exportarCodigoPerfil(); salvar("Exportar perfil (código JS)", c.nomeArquivo, c.conteudo); });
        bg.querySelector("#epPerfilCopiarCodigo")?.addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(cod.conteudo); toast.success("Código copiado", cod.nomeArquivo); }
          catch (e) { const ta = bg.querySelector("#epPerfilCodigoPreview"); if (ta) { ta.select(); try { document.execCommand("copy"); toast.success("Código copiado", cod.nomeArquivo); } catch (e2) { /* */ } } }
        });
      }
    };
    bg.querySelectorAll(".ep-perfil-tab").forEach((btn) => btn.addEventListener("click", () => { tab = btn.dataset.perfilTab; renderBody(); }));
    bg.querySelector("#epPerfilFechar")?.addEventListener("click", () => fecharModal());
    renderBody();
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
    <div class="ep-modal-sub">Importe um <b>DXF</b>, edite propriedades e escala de qualquer bloco, exclua blocos específicos ou use a paleta de <b>Blocos do projeto</b> para inserir símbolos avulsos no desenho.
      A escala padrão aceita fator numérico (ex.: <b>0.7</b>) ou razão (<b>1:50</b>). Códigos de família ganham sufixo por operação
      (<b>PR_I</b> Instalando/Substituindo, <b>PR_E</b> Existente/Manter, <b>PR_R</b> Removendo) ou podem ser símbolos soltos.
      Blocos do usuário prevalecem sobre os padrões CadSuite; ao personalizar um padrão, é criada uma cópia do usuário.</div>
    <div class="ep-blocos-toolbar">
      <button class="ep-btn small primary" id="epBlocosEscolher" type="button">Escolher DXF</button>
      <button class="ep-btn small" id="epBlocosImportJson" type="button" title="Importar biblioteca de blocos de um arquivo JSON exportado">Importar JSON</button>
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
    <div class="ep-blocos-section" id="epBlocosProjetoWrap">
      <div class="ep-blocos-head"><span>Blocos do projeto</span> <span class="ep-blocos-meta" id="epBlocosProjetoQtd"></span></div>
      <div class="ep-blocos-hint">Todos os blocos encontrados nas definições do DXF/DWG e no desenho/layouts do projeto ativo. Use <b>Inserir no desenho</b> para posicionar um bloco avulso no NeoCAD ou <b>+ Biblioteca</b> para transformá-lo em bloco padronizado reutilizável.</div>
      <div class="ep-blocos-grid ep-blocos-proj-grid" id="epBlocosProjetoLista"></div>
    </div>
    <div class="ep-blocos-section">
      <div class="ep-blocos-head"><span>Biblioteca ativa (usuário + CadSuite)</span> <span class="ep-blocos-meta" id="epBlocosTotal"></span></div>
      <div class="ep-info-box">Em <b>Editar</b> ajuste nome, código/família, escala padrão, camada e linetype de qualquer bloco (padrões CadSuite viram personalização do usuário). Em <b>Onde usar</b> escolha operações e contextos — ex.: <b>ATR_I</b> somente em <b>Instalando</b> / <b>Cerca</b>. Vazio = qualquer operação/contexto.</div>
      <div class="ep-blocos-grid" id="epBlocosLista"></div>
    </div>
    <div class="ep-info-box" id="epBlocosStatus"></div>
    <div class="ep-blocos-confirm hidden" id="epBlocosConfirm">
      <b>Restaurar padrão da biblioteca?</b>
      <span>Todos os blocos adicionados pelo usuário serão apagados. Os blocos padrão do perfil/CadSuite serão mantidos.</span>
      <div class="ep-blocos-confirm-actions">
        <button class="ep-btn small" id="epBlocosConfirmCancel" type="button">Cancelar</button>
        <button class="ep-btn small primary" id="epBlocosConfirmOk" type="button">Sim, restaurar padrão</button>
      </div>
    </div>
    <div class="ep-modal-actions">
      <div class="left">
        <button class="ep-btn small" id="epBlocosRecarregar" type="button">Recarregar JSON salvo</button>
        <button class="ep-btn small" id="epBlocosRestaurar" type="button" title="Apagar blocos do usuário e restaurar a biblioteca padrão">Restaurar padrão</button>
      </div>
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
      const ocultos = listarBlocosOcultos().length;
      el.innerHTML = `<b>${st.total}</b> bloco(s) do usuário · persistência: ${escapeHtml(onde)}` +
        (ocultos ? ` · ${ocultos} padrão(ões) excluído(s) da biblioteca` : "") +
        (st.erro ? ` · <span class="ep-blocos-warn">${escapeHtml(st.erro)}</span>` : "");
    };

    let blocoCfgAberto = null;
    let blocoEditAberto = null;
    const renderBiblioteca = () => {
      const grid = q("epBlocosLista");
      if (!grid) return;
      const lista = listarBibliotecaBlocos();
      const usr = lista.filter((b) => b.origem !== "cadSuite").length;
      if (q("epBlocosTotal")) q("epBlocosTotal").textContent = `${usr} usuário · ${lista.length - usr} CadSuite`;
      const btnRest = q("epBlocosRestaurar"); if (btnRest) btnRest.disabled = usr === 0 && listarBlocosOcultos().length === 0;
      grid.innerHTML = lista.length ? lista.map((b, i) => {
        const ehUsr = b.origem !== "cadSuite";
        const badge = ehUsr ? "Usuário" : "CadSuite";
        const fam = b.generico ? `${b.codigo} (solto)` : `${b.codigo}_${b.variante}`;
        const esc = formatarEscalaBloco(b.escalaPadrao);
        const escFator = formatarFatorEscala(b.escalaPadrao);
        const bb = b.bbox ? `${b.bbox[0].toFixed(2)}, ${b.bbox[1].toFixed(2)} → ${b.bbox[2].toFixed(2)}, ${b.bbox[3].toFixed(2)}` : "sem geometria";
        const cfgAberto = ehUsr && blocoCfgAberto === b.id;
        const editAberto = blocoEditAberto === b.id;
        const ops = Array.isArray(b.operacoes) ? b.operacoes : [];
        const ctxs = Array.isArray(b.contextos) ? b.contextos : [];
        let cfgHtml = "";
        let editHtml = "";
        if (editAberto) {
          const variantes = [["", "Automático / solto"], ["I", "I · Instalando/Substituindo"], ["E", "E · Existente/Manter"], ["R", "R · Removendo"], ["S", "S · Substituindo"]];
          const varAtual = b.generico ? "" : (b.variante || "");
          editHtml = `<div class="ep-bloc-edicao" data-edit-box>
            <div class="ep-bloc-uso-title">Editar bloco${ehUsr ? "" : " — salvar cria uma personalização do usuário"}</div>
            <div class="ep-bloc-edit-grid">
              <label>Nome <input type="text" data-edit-nome value="${escapeHtml(b.nome)}" autocomplete="off"></label>
              <label>Código/família <input type="text" data-edit-codigo value="${escapeHtml(b.codigo || "")}" autocomplete="off"></label>
              <label>Variante <select data-edit-variante>${variantes.map(([v, n]) => `<option value="${v}"${varAtual === v ? " selected" : ""}>${escapeHtml(n)}</option>`).join("")}</select></label>
              <label>Escala padrão <input type="text" data-edit-escala value="${escapeHtml(escFator)}" title="Fator numérico (ex.: 0.7) ou razão (ex.: 1:2 / 1:50)"></label>
              <label>Camada <input type="text" data-edit-camada value="${escapeHtml(b.camada || "")}" placeholder="(automática)" autocomplete="off"></label>
              <label>Linetype <input type="text" data-edit-linetype value="${escapeHtml(b.linetype || "CONTINUOUS")}" autocomplete="off"></label>
              <label class="ep-bloc-chk"><input type="checkbox" data-edit-generico${b.generico ? " checked" : ""}> Símbolo solto (qualquer operação)</label>
            </div>
            ${ehUsr ? "" : `<div class="ep-bloc-uso-hint">Bloco padrão CadSuite: mantenha o nome para substituí-lo pelo seu ajuste (ex.: escala 0.7). Você poderá excluir ou restaurar o padrão depois.</div>`}
            <div class="ep-bloc-card-actions">
              <button type="button" class="ep-btn small primary ep-bloc-edit-save" data-id="${escapeHtml(b.id)}" data-cadsuite="${ehUsr ? "0" : "1"}">Salvar alterações</button>
              <button type="button" class="ep-btn small ep-bloc-edit-cancel">Cancelar</button>
            </div>
          </div>`;
        }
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
        const acoes = `<button type="button" class="ep-btn small ep-bloc-inserir" data-id="${escapeHtml(b.id)}" title="Inserir este bloco avulso no desenho (com a escala padrão)">Inserir</button>` +
          `<button type="button" class="ep-btn small ep-bloc-edit" data-id="${escapeHtml(b.id)}" title="Editar nome, código/família, escala padrão, camada e linetype">Editar</button>` +
          (ehUsr
            ? `<button type="button" class="ep-btn small ep-bloc-cfg" data-id="${escapeHtml(b.id)}" title="Configurar operações e contextos em que o bloco aparece">Onde usar</button>` +
              `<button type="button" class="ep-btn small ep-bloc-remove" data-id="${escapeHtml(b.id)}" data-nome="${escapeHtml(b.nome)}" title="Remover bloco do usuário">Remover</button>`
            : `<button type="button" class="ep-btn small ep-bloc-remove" data-id="${escapeHtml(b.id)}" data-nome="${escapeHtml(b.nome)}" title="Excluir este bloco padrão da biblioteca (pode restaurar depois)">Excluir</button>`);
        return `<div class="ep-bloc-card${ehUsr ? " usuario" : ""}${cfgAberto || editAberto ? " cfg-open" : ""}">
          <canvas class="ep-bloc-canvas" data-preview="${i}"></canvas>
          <div class="ep-bloc-info">
            <div class="ep-bloc-name" title="${escapeHtml(b.nome)}">${escapeHtml(b.nome)}</div>
            <div class="ep-bloc-tags"><span class="ep-bloc-badge ${ehUsr ? "user" : "cs"}">${badge}</span>
              <span class="ep-bloc-meta" title="Escala padrão: ${escapeHtml(esc)}">${escapeHtml(fam)} · escala ${escapeHtml(escFator)}x</span></div>
            <div class="ep-bloc-meta">${escapeHtml(bb)} · ${(b.prims || []).length} prim.</div>
            <div class="ep-bloc-meta ep-bloc-uso-resumo" title="${escapeHtml(descreverUsoBloco(b))}">Onde usar: ${escapeHtml(descreverUsoBloco(b))}</div>
            <div class="ep-bloc-card-actions">${acoes}</div>
          </div>
          ${editHtml}
          ${cfgHtml}
        </div>`;
      }).join("") : '<div class="ep-empty-list">Nenhum bloco na biblioteca.</div>';
      grid.querySelectorAll("[data-preview]").forEach((cv) => {
        const b = lista[Number(cv.dataset.preview)];
        desenharPreviewBloco(cv, b);
      });
      grid.querySelectorAll(".ep-bloc-inserir").forEach((btn) => {
        btn.addEventListener("click", () => {
          const card = btn.closest(".ep-bloc-card");
          const b = lista[Number(card?.querySelector("[data-preview]")?.dataset.preview || -1)];
          if (!b) return;
          const ok = typeof ctx.inserirBlocoProjeto === "function"
            && ctx.inserirBlocoProjeto({ nome: b.nome, prims: b.prims, bbox: b.bbox, origem: b.origem }, normalizarEscalaBloco(b.escalaPadrao));
          if (ok) fecharModal();
          else toast.warning("Inserir bloco", "Não foi possível iniciar a inserção.");
        });
      });
      grid.querySelectorAll(".ep-bloc-edit").forEach((btn) => {
        btn.addEventListener("click", () => {
          blocoEditAberto = blocoEditAberto === btn.dataset.id ? null : btn.dataset.id;
          blocoCfgAberto = null;
          renderBiblioteca();
        });
      });
      grid.querySelectorAll(".ep-bloc-edit-cancel").forEach((btn) => {
        btn.addEventListener("click", () => { blocoEditAberto = null; renderBiblioteca(); });
      });
      grid.querySelectorAll(".ep-bloc-edit-save").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const card = btn.closest(".ep-bloc-card");
          const box = card?.querySelector("[data-edit-box]");
          if (!box) return;
          const b = lista[Number((card.querySelector("[data-preview]")?.dataset.preview) || -1)];
          if (!b) return;
          const val = (sel) => box.querySelector(sel)?.value;
          const generico = !!box.querySelector("[data-edit-generico]")?.checked;
          const variante = generico ? "" : String(val("[data-edit-variante]") || "");
          const codigo = String(val("[data-edit-codigo]") || "").trim().toUpperCase() || b.codigo;
          const nome = String(val("[data-edit-nome]") || "").trim() || b.nome;
          const escala = normalizarEscalaBloco(val("[data-edit-escala]") || "1");
          const camada = String(val("[data-edit-camada]") || "").trim();
          const linetype = String(val("[data-edit-linetype]") || "CONTINUOUS").trim().toUpperCase() || "CONTINUOUS";
          const dados = { nome, codigo, familia: codigo, variante, generico, escalaPadrao: escala, camada, linetype };
          let r;
          if (btn.dataset.cadsuite === "1") {
            const novo = criarBlocoUsuario(Object.assign({}, dados, {
              origem: "edicao",
              arquivoOrigem: b.arquivoOrigem || "",
              operacoes: Array.isArray(b.operacoes) ? b.operacoes : [],
              contextos: Array.isArray(b.contextos) ? b.contextos : [],
              prims: b.prims,
              bbox: b.bbox,
            }));
            if (!novo) { toast.warning("Blocos", "Dados inválidos para o bloco."); return; }
            r = await adicionarBlocosUsuario([novo]);
          } else {
            r = await atualizarBlocoUsuario(b.id, dados);
          }
          if (r && r.ok) {
            toast.success("Bloco atualizado", `${nome} · escala ${formatarFatorEscala(escala)}x`);
            blocoEditAberto = null;
            renderBiblioteca();
          } else toast.warning("Blocos", (r && r.error) || "falha ao salvar alterações");
        });
      });
      grid.querySelectorAll(".ep-bloc-cfg").forEach((btn) => {
        btn.addEventListener("click", () => {
          blocoCfgAberto = blocoCfgAberto === btn.dataset.id ? null : btn.dataset.id;
          blocoEditAberto = null;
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
          const r = await removerBlocoBiblioteca(btn.dataset.id || btn.dataset.nome);
          if (r && r.ok) {
            toast.success(r.padrao ? "Bloco padrão excluído da biblioteca" : "Bloco removido", btn.dataset.nome);
            if (blocoEditAberto === btn.dataset.id) blocoEditAberto = null;
            renderBiblioteca();
            renderStatus();
          } else toast.warning("Blocos", (r && r.error) || "falha ao remover");
        });
      });
      renderStatus();
    };

    let blocosProjeto = [];
    const renderProjeto = () => {
      const grid = q("epBlocosProjetoLista");
      if (!grid) return;
      blocosProjeto = (typeof ctx.listarBlocosProjeto === "function")
        ? ctx.listarBlocosProjeto() : listarBlocosDoProjeto(S.projeto);
      if (q("epBlocosProjetoQtd")) q("epBlocosProjetoQtd").textContent = S.projeto ? `(${blocosProjeto.length})` : "";
      if (!S.projeto) { grid.innerHTML = '<div class="ep-empty-list">Abra um projeto para listar os blocos do desenho.</div>'; return; }
      if (!blocosProjeto.length) { grid.innerHTML = '<div class="ep-empty-list">Nenhum bloco (INSERT/definição) encontrado no projeto ativo.</div>'; return; }
      grid.innerHTML = blocosProjeto.map((b, i) => `<div class="ep-bloc-card ep-bloc-proj-card" data-proj-idx="${i}">
        <canvas class="ep-bloc-canvas" data-preview-proj="${i}"></canvas>
        <div class="ep-bloc-info">
          <div class="ep-bloc-name" title="${escapeHtml(b.nome)}">${escapeHtml(b.nome)}</div>
          <div class="ep-bloc-tags"><span class="ep-bloc-badge proj">Projeto</span>
            <span class="ep-bloc-meta">${(b.prims || []).length} prim. · ${b.usos || 0} uso(s) · ${escapeHtml(b.origem || "projeto")}</span></div>
          <div class="ep-bloc-proj-scale">
            <label>Escala <input type="text" class="ep-bloc-proj-esc" value="1" title="Fator numérico (ex.: 0.7) ou razão (ex.: 1:2 / 1:50)"></label>
          </div>
          <div class="ep-bloc-card-actions">
            <button type="button" class="ep-btn small primary ep-bloc-proj-inserir" data-idx="${i}" title="Clique e depois clique no desenho para posicionar o bloco">Inserir no desenho</button>
            <button type="button" class="ep-btn small ep-bloc-proj-bib" data-idx="${i}" title="Adicionar este bloco à biblioteca do usuário">+ Biblioteca</button>
          </div>
        </div>
      </div>`).join("");
      grid.querySelectorAll("[data-preview-proj]").forEach((cv) => {
        const b = blocosProjeto[Number(cv.dataset.previewProj)];
        desenharPreviewBloco(cv, b);
      });
      grid.querySelectorAll(".ep-bloc-proj-inserir").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.idx);
          const b = blocosProjeto[idx];
          if (!b) return;
          const row = btn.closest(".ep-bloc-proj-card");
          const escala = normalizarEscalaBloco(row?.querySelector(".ep-bloc-proj-esc")?.value || "1");
          const ok = typeof ctx.inserirBlocoProjeto === "function" && ctx.inserirBlocoProjeto(b, escala);
          if (ok) fecharModal();
          else toast.warning("Inserir bloco", "Não foi possível iniciar a inserção.");
        });
      });
      grid.querySelectorAll(".ep-bloc-proj-bib").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const idx = Number(btn.dataset.idx);
          const b = blocosProjeto[idx];
          if (!b) return;
          const row = btn.closest(".ep-bloc-proj-card");
          const escala = normalizarEscalaBloco(row?.querySelector(".ep-bloc-proj-esc")?.value || "1");
          const dv = derivarCodigoVariante(b.nome);
          const novo = criarBlocoUsuario({
            nome: b.nome,
            codigo: dv.codigo,
            familia: dv.codigo,
            variante: dv.variante,
            generico: dv.generico,
            escalaPadrao: escala,
            origem: "projeto",
            arquivoOrigem: (S.projeto && (S.projeto.origemDxf || "")) || "",
            contextos: ["desenho"],
            prims: b.prims,
            bbox: b.bbox,
          });
          if (!novo) { toast.warning("Blocos", "Bloco inválido para a biblioteca."); return; }
          const r = await adicionarBlocosUsuario([novo]);
          if (r && r.ok) {
            toast.success("Bloco adicionado à biblioteca", `${b.nome} · escala ${formatarFatorEscala(escala)}x`);
            renderBiblioteca();
          } else toast.warning("Blocos", (r && r.error) || "falha ao adicionar à biblioteca");
        });
      });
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

    const lerJsonFallback = () => new Promise((resolve) => {
      const inp = document.createElement("input");
      inp.type = "file"; inp.accept = ".json,application/json"; inp.style.display = "none";
      document.body.appendChild(inp);
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        inp.remove();
        if (!f) { resolve({ canceled: true }); return; }
        try { resolve({ ok: true, name: f.name, text: await f.text() }); }
        catch (e) { resolve({ error: e.message || String(e) }); }
      };
      inp.click();
    });
    q("epBlocosImportJson")?.addEventListener("click", async () => {
      try {
        const r = typeof ctx.lerArquivoBlocosJson === "function" ? await ctx.lerArquivoBlocosJson() : await lerJsonFallback();
        if (!r || r.canceled) return;
        if (r.error) throw new Error(r.error);
        const res = await importarJsonBlocos(r.text || r.conteudo || "");
        if (!res || !res.ok) { toast.warning("Importar JSON", (res && res.error) || "Falha ao importar biblioteca."); return; }
        let msg = `${res.importados} bloco(s) importado(s) · ${res.total} no total`;
        if (res.ignorados) msg += ` · ${res.ignorados} ignorado(s)`;
        if (res.salvo && !res.salvo.ok) msg += " · aviso: JSON não gravado (" + (res.salvo.error || "sem persistência") + ")";
        else if (res.salvo && res.salvo.persistencia) msg += " · " + res.salvo.persistencia;
        toast.success("Biblioteca importada", msg);
        blocoEditAberto = null;
        renderBiblioteca();
        renderStatus();
      } catch (e) { toast.error("Importar JSON", e.message || String(e)); }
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
    q("epBlocosRestaurar")?.addEventListener("click", () => {
      const st = estadoBibliotecaBlocos();
      if (!st.total) { toast.info("Blocos", "Não há blocos do usuário para restaurar."); return; }
      q("epBlocosConfirm")?.classList.remove("hidden");
    });
    q("epBlocosConfirmCancel")?.addEventListener("click", () => q("epBlocosConfirm")?.classList.add("hidden"));
    q("epBlocosConfirmOk")?.addEventListener("click", async () => {
      const r = await limparBlocosUsuario();
      q("epBlocosConfirm")?.classList.add("hidden");
      if (r && r.ok === false) toast.warning("Blocos", r.error || "Não foi possível salvar a biblioteca restaurada.");
      else toast.success("Biblioteca restaurada", "Blocos do usuário removidos; padrões mantidos.");
      renderBiblioteca();
      renderStatus();
    });

    const pararOuvinte = registrarOuvinteBlocos(() => { renderBiblioteca(); });
    S._modalCleanup = () => { try { pararOuvinte(); } catch (e) { /* */ } };
    renderBiblioteca();
    renderProjeto();
    renderImportacao();
  });
}

return {
  abrirModalEscolhaAmarracao,
  abrirModalPoste, abrirModalCabo, abrirModalNovoCabo, fecharModal,
  abrirModalVincularBarramento, abrirModalVincularTodos, abrirModalCabosLote,
  abrirModalOffset, abrirModalCamadas, abrirModalAlteracoes, abrirModalPonte,
  abrirModalFind, abrirModalArruamento, abrirModalTexto, abrirModalAtalhos, abrirModalBarraAcoes,
  abrirModalAjuda, abrirModalDiagnostico, abrirModalNovoProjeto, abrirModalLayouts, abrirModalGeo,
  abrirModalCerca, abrirModalBlocos, abrirModalPadronizar,
  abrirModalPerfil, abrirModalPadronizacaoPersonalizada, abrirModalRenumerarPoste, abrirModalSubstituirCabosEmLote,
};
}
