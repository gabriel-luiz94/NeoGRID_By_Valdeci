/* Componente de ramais do poste (mesmo fluxo do CadSuite): informa a
   quantidade e clica no tipo (RT/RM + AA/AM/AC) para adicionar. */

import { escapeHtml } from "./estado.js";
import { RAMAL_OPCOES, listarRamaisPoste } from "./anotacao.js";

export function normalizarQuantidadeRamal(valor) {
  let n = parseInt(String(valor == null ? "" : valor).replace(",", "."), 10);
  if (!Number.isFinite(n) || n < 1) n = 1;
  if (n > 99) n = 99;
  return n;
}

export function htmlRamaisLista(ramais) {
  const itens = listarRamaisPoste(ramais);
  if (!itens.length) return '<div class="ep-ramal-vazio">Nenhum ramal adicionado.</div>';
  return `<div class="ep-struct-chips ep-ramal-chips">${itens.map((item, i) =>
    `<span class="ep-struct-chip ep-ramal-chip" title="${escapeHtml(item.texto)}">` +
      `<span class="ep-struct-cod">${escapeHtml(item.texto)}</span>` +
      `<button type="button" class="ep-struct-x" data-ramal-remove="${i}" aria-label="Remover ${escapeHtml(item.texto)}" title="Remover ${escapeHtml(item.texto)}">×</button>` +
    `</span>`).join("")}</div>`;
}

export function htmlRamaisControles(ramais, idPrefix, quantidade) {
  const q = normalizarQuantidadeRamal(quantidade);
  return `<div class="ep-ramal-topo">
    <div class="ep-ramal-qtd-wrap">
      <span class="ep-ramal-qtd-lbl">Quantidade</span>
      <div class="ep-rot-control ep-ramal-qtd">
        <button type="button" class="ep-btn small" data-ramal-qtd="-1" title="Diminuir quantidade" aria-label="Diminuir quantidade">−</button>
        <input id="${idPrefix}Qtd" type="number" min="1" max="99" step="1" value="${q}" inputmode="numeric" aria-label="Quantidade de ramais">
        <button type="button" class="ep-btn small" data-ramal-qtd="1" title="Aumentar quantidade" aria-label="Aumentar quantidade">+</button>
      </div>
    </div>
    <span class="ep-ramal-dica-qtd">clique no tipo para adicionar</span>
  </div>
  <div class="ep-ramal-grid" role="group" aria-label="Opções de ramal">
    ${RAMAL_OPCOES.map((o) =>
      `<button type="button" class="ep-ramal-opt" data-ramal-add="${o.tipo}:${o.fase}" title="Adicionar ${o.tipo} ${o.fase}">${o.tipo} ${o.fase}</button>`).join("")}
  </div>
  <div class="ep-ramal-lista" id="${idPrefix}Lista">${htmlRamaisLista(ramais)}</div>
  <div class="ep-ramal-dica">RT = trifásico · RM = monofásico · AA / AM / AC = tipo</div>`;
}

export function ligarControlesRamais(root, idPrefix, opts) {
  const input = root.querySelector("#" + idPrefix + "Qtd");
  const lista = root.querySelector("#" + idPrefix + "Lista");
  if (!input || !lista) return null;

  const lerQtd = () => normalizarQuantidadeRamal(input.value);
  const avisarQtd = () => {
    if (opts && opts.aoAlterarQtd) opts.aoAlterarQtd(lerQtd());
  };

  root.querySelectorAll("[data-ramal-qtd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected) return;
      const delta = Number(btn.dataset.ramalQtd) || 0;
      input.value = String(normalizarQuantidadeRamal(lerQtd() + delta));
      avisarQtd();
    });
  });

  input.addEventListener("input", avisarQtd);
  input.addEventListener("change", () => {
    input.value = String(normalizarQuantidadeRamal(input.value));
    avisarQtd();
  });

  root.querySelectorAll("[data-ramal-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!btn.isConnected) return;
      const partes = String(btn.dataset.ramalAdd || "").split(":");
      if (partes.length < 2) return;
      const qtd = lerQtd();
      input.value = String(qtd);
      avisarQtd();
      if (opts && opts.aoAdicionar) opts.aoAdicionar(partes[0], qtd, partes[1]);
    });
  });

  lista.addEventListener("click", (ev) => {
    const alvo = ev.target && ev.target.closest ? ev.target.closest("[data-ramal-remove]") : null;
    if (!alvo || !lista.contains(alvo)) return;
    ev.preventDefault();
    const idx = Number(alvo.dataset.ramalRemove);
    if (!Number.isInteger(idx)) return;
    if (opts && opts.aoRemover) opts.aoRemover(idx);
  });

  return {
    input,
    lista,
    lerQtd,
    atualizarLista: (ramais) => { lista.innerHTML = htmlRamaisLista(ramais); },
  };
}
