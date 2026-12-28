/* Display list compartilhada do desenho DXF/NeoCAD.
   Separa uma unica vez, por revisao/filtros, as entidades visiveis em:
   - fundo: entidades nao vinculadas (desenho base + desenho livre);
   - overlay: entidades vinculadas a postes/cabos (anotacoes originais);
   - ancoras: INSERTs sem vinculo com ponto de insercao valido.
   O canvas usa as mesmas listas no Model, nos viewports de layout e no overlay,
   sem varrer todo o desenho a cada frame. */
const CACHE = new WeakMap();

function listaVazia(chave) {
  return { chave, fundo: [], overlay: [], ancoras: [], todos: [] };
}

export function obterDisplayListDxf(lista, chave, visivel) {
  if (!Array.isArray(lista) || !lista.length) return listaVazia(chave);
  const atual = CACHE.get(lista);
  if (atual && atual.chave === chave) return atual;
  const fundo = [], overlay = [], ancoras = [], todos = [];
  for (let i = 0; i < lista.length; i++) {
    const ent = lista[i];
    if (!ent) continue;
    if (visivel && !visivel(ent)) continue;
    todos.push(i);
    if (ent.vinculoProjeto) {
      overlay.push(i);
      continue;
    }
    fundo.push(i);
    if (ent.tipo === "INSERT" && Array.isArray(ent.insercao) && Number.isFinite(ent.insercao[0])) {
      ancoras.push(i);
    }
  }
  const dl = { chave, fundo, overlay, ancoras, todos };
  CACHE.set(lista, dl);
  return dl;
}

export function invalidarDisplayListDxf(lista) {
  if (lista) CACHE.delete(lista);
}
