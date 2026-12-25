/* Camada de fundo com a base operacional do NeoGrid (postes e redes BT/MT)
   e vinculo de barramentos aos postes do desenho do eProject. */

import { S } from "./estado.js";
import { utmParaLatLon, latLonParaUtm } from "./mapa.js";
import { geoConfig, utmDeDesenho, desenhoDeUtm } from "./geo.js";

let carregando = null;

function boundsMundo() {
  const p = S.projeto;
  if (!p) return null;
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  const add = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minx) minx = x; if (x > maxx) maxx = x;
    if (y < miny) miny = y; if (y > maxy) maxy = y;
  };
  for (const poste of p.postes) add(poste.x, poste.y);
  for (const t of p.trechos) {
    const a = t.inicio, b = t.fim;
    if (a) add(a[0], a[1]);
    if (b) add(b[0], b[1]);
  }
  if (!Number.isFinite(minx)) return null;
  return { minx, maxx, miny, maxy };
}

function boundsGeo(projeto) {
  const b = boundsMundo();
  const cfg = geoConfig(projeto);
  if (!b || !cfg) return null;
  const zona = cfg.zona;
  const sul = String(cfg.hemisferio || "S").toUpperCase() !== "N";
  const cantos = [[b.minx, b.miny], [b.maxx, b.miny], [b.maxx, b.maxy], [b.minx, b.maxy]]
    .map(([x, y]) => utmDeDesenho(projeto, x, y));
  const minE = Math.min(...cantos.map((c) => c[0])) - 150;
  const maxE = Math.max(...cantos.map((c) => c[0])) + 150;
  const minN = Math.min(...cantos.map((c) => c[1])) - 150;
  const maxN = Math.max(...cantos.map((c) => c[1])) + 150;
  const ll1 = utmParaLatLon(minE, minN, zona, sul);
  const ll2 = utmParaLatLon(maxE, maxN, zona, sul);
  return {
    south: Math.min(ll1[0], ll2[0]), north: Math.max(ll1[0], ll2[0]),
    west: Math.min(ll1[1], ll2[1]), east: Math.max(ll1[1], ll2[1]),
  };
}

function pontoUtm(lat, lon, zona, sul) {
  const [x, y] = latLonParaUtm(lat, lon, zona, sul);
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

export async function carregarBaseFundo(force = false) {
  const projeto = S.projeto;
  if (!projeto) throw new Error("Analise o projeto antes de usar a base de fundo.");
  const cfg = geoConfig(projeto);
  if (!cfg) throw new Error("Projeto sem georreferenciamento: use Georreferenciar (zona UTM e ponto de referencia).");
  if (S.base && !force && S.base.projetoRevisao === S.baseRevisao) return S.base;
  if (carregando && !force) return carregando;
  const { library } = await import("../../data/library.js");
  if (!library.hasData()) throw new Error("Nenhuma base operacional aberta no NeoGrid.");
  const geo = boundsGeo(projeto);
  if (!geo) throw new Error("Não foi possível calcular a área do projeto.");
  const zona = cfg.zona;
  const sul = String(cfg.hemisferio || "S").toUpperCase() !== "N";

  carregando = (async () => {
    const resultado = { postes: [], bt: [], mt: [], total: 0, projetoRevisao: 0 };
    for (const type of ["poste", "bt", "mt"]) {
      const store = library.get(type);
      if (!store || !store.stats?.count) continue;
      let indices = [];
      try {
        if (library.isDatabase()) indices = await library.collectInBoundsAsync(type, geo, 20000);
        else indices = store.collectInBounds(geo);
      } catch (e) {
        console.warn("[eproject] base", type, e);
        continue;
      }
      for (const index of indices) {
        const row = store.rows?.[index];
        if (!row) continue;
        if (type === "poste") {
          const pt = store.getPoint?.(index);
          if (!pt) continue;
          const xy = pontoUtm(pt[0], pt[1], zona, sul);
          if (!xy) continue;
          const dl = desenhoDeUtm(projeto, xy[0], xy[1]);
          const barramento = String(store.field(row, ["DE_BARRAMENTO", "DE_BARRAMEN", "BARRAMENTO"]) || "").trim();
          const id = String(store.field(row, ["NU_PG_ID", "NU_POSTE", "ID"]) || "").trim();
          resultado.postes.push({
            x: dl[0], y: dl[1], lat: pt[0], lon: pt[1], utmX: xy[0], utmY: xy[1],
            id, barramento,
            altura: String(store.field(row, ["NU_ALTURA"]) || "").trim(),
            esforco: String(store.field(row, ["NU_ESFORCO"]) || "").trim(),
            tipo: String(store.field(row, ["TIPO_PG", "CD_TIPO_PG_DESC"]) || "").trim(),
          });
        } else {
          const rings = store.getGeometry?.(index) || [];
          const linhas = [];
          for (const ring of rings) {
            const pts = [];
            for (const [lat, lon] of ring) {
              if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
              const xy = pontoUtm(lat, lon, zona, sul);
              if (xy) pts.push(desenhoDeUtm(projeto, xy[0], xy[1]));
            }
            if (pts.length >= 2) linhas.push(pts);
          }
          if (linhas.length) resultado[type].push(...linhas);
        }
      }
    }
    resultado.total = resultado.postes.length + resultado.bt.length + resultado.mt.length;
    return resultado;
  })();

  try {
    const r = await carregando;
    r.projetoRevisao = S.projeto ? S.projeto : r.projetoRevisao;
    S.base = r;
    S.baseRevisao = r.projetoRevisao;
    return r;
  } finally {
    carregando = null;
  }
}

export function distancia(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export async function obterPostesBase() {
  const base = await carregarBaseFundo(false);
  return base.postes || [];
}

export async function candidatosBarramento(poste, { texto = "", raio = 50 } = {}) {
  const base = await carregarBaseFundo(false);
  const termo = String(texto || "").trim().toUpperCase();
  const r = Number(raio);
  const lista = [];
  for (const b of base.postes || []) {
    const dist = distancia(poste, b);
    const bar = String(b.barramento || "").trim();
    const id = String(b.id || "").trim();
    if (termo) {
      const alvo = (bar + " " + id).toUpperCase();
      if (!alvo.includes(termo)) continue;
    } else if (Number.isFinite(r) && r > 0 && dist > r) {
      continue;
    }
    lista.push({ ...b, dist });
  }
  lista.sort((a, b) => a.dist - b.dist);
  return lista;
}

export function aplicarBarramento(poste, candidato) {
  if (!poste || !candidato) return false;
  const valor = String(candidato.barramento || candidato.id || "").trim();
  if (!valor) return false;
  poste.baterramento = valor;
  poste.baseVinculo = { id: candidato.id || "", barramento: candidato.barramento || "", dist: candidato.dist };
  poste.anotacaoOriginal = false;
  return true;
}
