/* Leitura DXF assincrona. Arquivos pequenos continuam sincronos; os grandes
   usam Web Worker quando disponivel (WebView2/navegador), com fallback seguro. */
import { lerDxf } from "./dxf.js";

const WORKER_MIN = 512 * 1024;

export async function lerDxfAsync(texto, opcoes = {}) {
  const forcarWorker = !!opcoes.forcarWorker;
  if (!forcarWorker && String(texto || "").length < WORKER_MIN) return lerDxf(texto, opcoes);
  if (typeof Worker === "undefined" || typeof URL === "undefined") return lerDxf(texto, opcoes);
  const op = Object.assign({}, opcoes);
  delete op.forcarWorker;
  return new Promise((resolve, reject) => {
    let worker = null;
    try {
      worker = new Worker(new URL("./dxf-worker.js", import.meta.url), { type: "module" });
    } catch (e) {
      resolve(lerDxf(texto, opcoes));
      return;
    }
    const id = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    const encerrar = () => { try { worker && worker.terminate(); } catch (e) { /* */ } };
    worker.onmessage = (ev) => {
      const d = ev.data || {};
      if (d.id !== id) return;
      encerrar();
      if (d.ok) resolve(d.res);
      else reject(new Error(d.error || "Falha ao ler o DXF no worker."));
    };
    worker.onerror = (ev) => {
      try { if (ev && ev.preventDefault) ev.preventDefault(); } catch (e) { /* */ }
      encerrar();
      // Fallback compativel: se o worker nao puder ser carregado neste host,
      // mantem a leitura funcionando (a UI pode ficar ocupada nesse caso).
      resolve(lerDxf(texto, opcoes));
    };
    worker.postMessage({ id, texto, opcoes: op });
  });
}
