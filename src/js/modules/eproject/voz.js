/* Captura de voz com VAD (deteccao de atividade de fala) e utilitarios de
   transcricao. A transcricao em si e injetada pela UI (Whisper API), para
   manter este modulo testavel sem rede nem DOM. */

const NUMEROS_FALA = {
  um: "1", uma: "1", dois: "2", duas: "2", tres: "3", "três": "3",
  quatro: "4", cinco: "5", seis: "6", sete: "7", oito: "8", nove: "9", dez: "10",
};

export function corrigirTranscricaoTecnica(texto) {
  let s = String(texto == null ? "" : texto).replace(/\s+/g, " ").trim();
  if (!s) return "";
  const num = Object.keys(NUMEROS_FALA).join("|");
  // "p um", "pê dois" -> P1, P2 (termos usados para postes).
  s = s.replace(new RegExp(`\\b(?:p[êe]?|poste)\\s+(${num})\\b`, "gi"), (m, n) => {
    const digito = NUMEROS_FALA[String(n).toLowerCase()];
    return /poste/i.test(m) ? "poste " + digito : "P" + digito;
  });
  s = s.replace(/\bp\s+(\d{1,3})\b/gi, "P$1");
  // Siglas de rede e termos tecnicos frequentes.
  s = s.replace(/\b(?:eme|em)\s+t[êe]\b/gi, "MT");
  s = s.replace(/\b(?:b[êe]|be)\s+t[êe]\b/gi, "BT");
  s = s.replace(/\bmedia\s+tens[ãa]o\b/gi, "média tensão");
  s = s.replace(/\bbaixa\s+tens[ãa]o\b/gi, "baixa tensão");
  s = s.replace(/\bse[çc][ãa]o\s*amento\b/gi, "seccionamento");
  s = s.replace(/\bseccionamentos?\b/gi, (m) => (m.toLowerCase().endsWith("s") ? "seccionamentos" : "seccionamento"));
  s = s.replace(/\bchave\s+fus[íi]vel\b/gi, "chave fusível");
  s = s.replace(/\baterramento\b/gi, "aterramento");
  s = s.replace(/\bramble\b/gi, "ramal");
  s = s.replace(/\bramais\b/gi, "ramais");
  return s.replace(/\s+([,.;:!?])/g, "$1").trim();
}

export const GLOSSARIO_VOZ = "NeoGrid, eProject, CadSuite, poste P1 P2 P3, cabo MT, cabo BT, média tensão, " +
  "baixa tensão, estrutura N1 N2 N3 N4, seccionamento, aterramento, chave fusível, ramal, vão, condutor, " +
  "metragem, instalar, substituir, remover, realocar, anotação, DXF, DWG.";

function escolherMimeGravacao() {
  if (typeof MediaRecorder === "undefined") return "";
  const cands = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
  for (const m of cands) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* */ }
  }
  return "";
}

function mensagemErroMidia(e) {
  const nome = e && e.name ? e.name : "";
  if (nome === "NotAllowedError" || nome === "SecurityError") {
    return "Permissão de microfone negada. Habilite o microfone para o NeoGrid nas configurações do Windows.";
  }
  if (nome === "NotFoundError" || nome === "DevicesNotFoundError") {
    return "Microfone não encontrado. Conecte/selecione um microfone padrão no Windows.";
  }
  if (nome === "NotReadableError") return "O microfone está em uso por outro programa.";
  return (e && e.message) || String(e || "Falha ao acessar o microfone.");
}

/* Inicia captura com deteccao de fala. Retorna uma funcao para parar.
   onFala(blob, mime) e chamado para cada trecho de fala encerrado por silencio
   ou por parada manual. O microfone permanece ativo ate parar(). */
export async function iniciarCapturaVoz(opcoes = {}) {
  const onNivel = typeof opcoes.onNivel === "function" ? opcoes.onNivel : () => {};
  const onStatus = typeof opcoes.onStatus === "function" ? opcoes.onStatus : () => {};
  const onFala = typeof opcoes.onFala === "function" ? opcoes.onFala : () => {};
  const onErro = typeof opcoes.onErro === "function" ? opcoes.onErro : () => {};
  const limiarBase = Number(opcoes.limiar) > 0 ? Number(opcoes.limiar) : 0.018;
  const silencioMs = Number(opcoes.silencioMs) > 0 ? Number(opcoes.silencioMs) : 1200;
  const maxFalaMs = Number(opcoes.maxFalaMs) > 0 ? Number(opcoes.maxFalaMs) : 20000;

  if (typeof navigator === "undefined" || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("Captura de áudio não disponível neste ambiente.");
  }
  if (typeof MediaRecorder === "undefined" || !(window.AudioContext || window.webkitAudioContext)) {
    throw new Error("Gravação de áudio não disponível neste ambiente.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, source = null, analyser = null, saida = null, timer = null, parado = false;
  let recorder = null, mime = escolherMimeGravacao();
  let falando = false, inicioFala = 0, ultimaVoz = 0;
  const buffer = new Uint8Array(1024);
  let picoSuave = 0;

  const finalizarGravacao = () => {
    if (!recorder) return;
    const rec = recorder;
    recorder = null;
    try { if (rec.state !== "inactive") rec.stop(); } catch (e) { /* */ }
  };

  const iniciarGravacao = () => {
    if (parado || recorder || typeof MediaRecorder === "undefined") return;
    const pedacos = [];
    try {
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorder = rec;
      mime = rec.mimeType || mime || "audio/webm";
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) pedacos.push(ev.data); };
      rec.onstop = () => {
        if (!pedacos.length) return;
        const tipo = (rec.mimeType || mime || "audio/webm").split(";")[0];
        const blob = new Blob(pedacos, { type: tipo });
        if (blob.size > 800) {
          try { onFala(blob, tipo); } catch (e) { onErro(e); }
        }
      };
      rec.start(250);
    } catch (e) {
      recorder = null;
      onErro(e);
    }
  };

  const encerrarFala = () => {
    falando = false;
    inicioFala = 0;
    finalizarGravacao();
    onStatus("ouvindo");
  };

  const medir = () => {
    if (parado || !analyser) return;
    try {
      analyser.getByteTimeDomainData(buffer);
      let soma = 0;
      for (let i = 0; i < buffer.length; i++) {
        const v = (buffer[i] - 128) / 128;
        soma += v * v;
      }
      const rms = Math.sqrt(soma / buffer.length);
      picoSuave = picoSuave * 0.82 + rms * 0.18;
      const nivel = Math.max(0, Math.min(1, picoSuave / 0.22));
      onNivel(nivel, picoSuave);
      const agora = Date.now();
      const ativo = picoSuave >= limiarBase;
      if (ativo) {
        ultimaVoz = agora;
        if (!falando) {
          falando = true;
          inicioFala = agora;
          iniciarGravacao();
          onStatus("fala");
        }
      }
      if (falando) {
        if (agora - ultimaVoz >= silencioMs) encerrarFala();
        else if (agora - inicioFala >= maxFalaMs) encerrarFala();
      }
    } catch (e) { /* ciclo de medicao */ }
  };

  try {
    ctx = new AC();
    source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.6;
    saida = ctx.createGain();
    saida.gain.value = 0;
    source.connect(analyser);
    analyser.connect(saida);
    saida.connect(ctx.destination);
    if (ctx.state === "suspended") { try { await ctx.resume(); } catch (e) { /* */ } }
  } catch (e) {
    try { stream.getTracks().forEach((t) => t.stop()); } catch (x) { /* */ }
    throw e;
  }
  timer = setInterval(medir, 80);
  onStatus("ouvindo");

  return function pararCaptura() {
    if (parado) return;
    parado = true;
    if (timer) { clearInterval(timer); timer = null; }
    // Processa o trecho em andamento antes de desligar o microfone.
    finalizarGravacao();
    try { if (source) source.disconnect(); } catch (e) { /* */ }
    try { if (analyser) analyser.disconnect(); } catch (e) { /* */ }
    try { if (saida) saida.disconnect(); } catch (e) { /* */ }
    try { stream.getTracks().forEach((t) => t.stop()); } catch (e) { /* */ }
    try { if (ctx && ctx.state !== "closed") ctx.close(); } catch (e) { /* */ }
    onNivel(0);
    onStatus("parado");
  };
}

export function bufferParaBase64(u8) {
  let bin = "";
  const passo = 0x8000;
  for (let i = 0; i < u8.length; i += passo) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, Math.min(u8.length, i + passo)));
  }
  return btoa(bin);
}

export async function montarMultipartWhisper(blob, mime, campos = {}) {
  const boundary = "----NeoGridVoz" + Math.random().toString(36).slice(2, 12);
  const enc = new TextEncoder();
  const partes = [];
  const pushTexto = (s) => partes.push(enc.encode(s));
  for (const [k, v] of Object.entries(campos)) {
    if (v == null || v === "") continue;
    pushTexto(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${String(v)}\r\n`);
  }
  const nome = /ogg/.test(mime) ? "fala.ogg" : /mp4/.test(mime) ? "fala.mp4" : "fala.webm";
  pushTexto(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${nome}"\r\nContent-Type: ${mime || "audio/webm"}\r\n\r\n`);
  const audio = new Uint8Array(await blob.arrayBuffer());
  partes.push(audio);
  pushTexto(`\r\n--${boundary}--\r\n`);
  const total = partes.reduce((s, p) => s + p.length, 0);
  const body = new Uint8Array(total);
  let off = 0;
  for (const p of partes) { body.set(p, off); off += p.length; }
  return { boundary, body };
}
