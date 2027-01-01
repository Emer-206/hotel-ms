export function printHtml(title: string, bodyHtml: string) {
  const w = window.open('', '_blank', 'width=800,height=900');
  if (!w) return;
  w.document.write(`<!doctype html><html><head><title>${title}</title>
  <style>
    body{font-family:system-ui,Arial,sans-serif;padding:16px;color:#0f172a;}
    h1{font-size:18px;margin:0 0 8px;}
    .muted{color:#64748b;font-size:12px;margin-bottom:8px;}
    table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px;}
    th,td{border-bottom:1px solid #e2e8f0;padding:6px 4px;text-align:left;}
    td.r,th.r{text-align:right;}
    .tot{margin-top:10px;font-weight:600;display:flex;justify-content:space-between;}
  </style></head><body>${bodyHtml}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 200);
}

export function beep() {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 880; gain.gain.value = 0.08;
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 220);
  } catch { /* ignore */ }
}