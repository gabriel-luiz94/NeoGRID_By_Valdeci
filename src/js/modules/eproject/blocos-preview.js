/* Preview 2D de blocos (usado no painel lateral Inserir bloco). */

export function desenharPreviewBloco(canvas, bloco) {
  if (!canvas || !bloco) return;
  const W = 132, H = 88;
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  const c = canvas.getContext && canvas.getContext("2d");
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  const bb = bloco.bbox || null;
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
  c.strokeStyle = "rgba(56,189,248,.55)"; c.lineWidth = 1;
  c.beginPath();
  c.moveTo(tx(0) - 4, ty(0)); c.lineTo(tx(0) + 4, ty(0));
  c.moveTo(tx(0), ty(0) - 4); c.lineTo(tx(0), ty(0) + 4);
  c.stroke();
}
