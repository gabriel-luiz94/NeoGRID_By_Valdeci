/* Parser DXF em Web Worker: mantem a leitura grande fora da thread da UI.
   O resultado e estruturado (cloneable), igual ao lerDxf sincrono. */
import { lerDxf } from "./dxf.js";

self.onmessage = (ev) => {
  const { id, texto, opcoes } = ev.data || {};
  try {
    const res = lerDxf(texto, opcoes || {});
    self.postMessage({ id, ok: true, res });
  } catch (e) {
    self.postMessage({ id, ok: false, error: String((e && e.message) || e) });
  }
};
