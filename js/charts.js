// Small hand-made SVG charts (no libraries): donut with labelled slices, Monte Carlo fan, horizontal bars.
const f1 = x => (x * 100).toFixed(x < 0.1 ? 1 : 0).replace(/\.0$/, "") + "%";

export function donut(items, opt = {}) {
  // small = no outside labels, so the box hugs the ring; big = room for labels on both sides
  const W = opt.small ? 200 : 420, H = opt.small ? 200 : 280, cx = W / 2, cy = H / 2, R = opt.small ? 96 : 104, r = R * 0.62;
  let a0 = -Math.PI / 2, paths = "", labels = [];
  const pt = (a, rad) => [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad];
  for (const it of items) {
    const a1 = a0 + it.w * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0;
    const gap = items.length > 1 ? 0.012 : 0;
    const s = a0 + gap, e = a1 - gap;
    const [x1, y1] = pt(s, R), [x2, y2] = pt(e, R), [x3, y3] = pt(e, r), [x4, y4] = pt(s, r);
    if (it.w >= 0.999) paths += `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${it.color}" stroke-width="${R - r}"/>`;
    else paths += `<path d="M${x1},${y1} A${R},${R} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${r},${r} 0 ${large} 0 ${x4},${y4} Z" fill="${it.color}"><title>${it.label} · ${it.sub} · ${f1(it.w)}</title></path>`;
    const mid = (a0 + a1) / 2;
    if (it.w >= 0.025) labels.push({ it, mid, right: Math.cos(mid) >= 0 });
    a0 = a1;
  }
  let lab = "";
  if (!opt.small) {
    for (const side of [true, false]) {
      const L = labels.filter(l => l.right === side).map(l => ({ ...l, y: cy + Math.sin(l.mid) * (R + 22) })).sort((a, b) => a.y - b.y);
      const top = 14, bot = H - 16, n = L.length, sp = n > 1 ? Math.min(26, (bot - top) / (n - 1)) : 26;
      for (let i = 0; i < n; i++) L[i].y = Math.max(L[i].y, top + i * sp, i ? L[i - 1].y + sp : -1e9);
      for (let i = n - 1; i >= 0; i--) L[i].y = Math.min(L[i].y, bot - (n - 1 - i) * sp, i < n - 1 ? L[i + 1].y - sp : 1e9);
      for (const l of L) {
        const [ex, ey] = pt(l.mid, R + 4), [kx, ky] = pt(l.mid, R + 16);
        const tx = side ? cx + R + 34 : cx - R - 34;
        lab += `<polyline points="${ex},${ey} ${kx},${ky} ${tx + (side ? -6 : 6)},${l.y}" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1"/>`;
        lab += `<text x="${tx}" y="${l.y - 2}" text-anchor="${side ? "start" : "end"}" class="dl1">${l.it.label}</text><text x="${tx}" y="${l.y + 11}" text-anchor="${side ? "start" : "end"}" class="dl2">${f1(l.it.w)}</text>`;
      }
    }
  }
  const legend = `<ul class="legend">${items.map(it => `<li><i class="dot" style="background:${it.color}"></i><b>${it.label}</b><span class="muted">${it.sub}</span><em>${f1(it.w)}</em></li>`).join("")}</ul>`;
  return `<div class="donut"><svg viewBox="0 0 ${W} ${H}" role="img">${paths}${lab}</svg>${legend}</div>`;
}

export function fan(mc, { goal, fmt, years, startYear, labels }) {
  const axFmt = v => v >= 1e6 ? +(v / 1e6).toFixed(1) + "M" : v >= 1e3 ? Math.round(v / 1e3) + "k" : String(Math.round(v));
  const narrow = typeof window !== "undefined" && window.innerWidth < 600;
  const W = narrow ? 400 : 720, H = narrow ? 280 : 320, L = narrow ? 64 : 74, Rr = 12, T = 16, B = 30;
  const b = mc.bands;
  const raw = Math.max(b[years].p90, goal || 0, mc.invested(years)) * 1.05;
  const mag = Math.pow(10, Math.floor(Math.log10(raw / 4 || 1)));
  const tick = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s * 4 >= raw) || mag * 10;
  const maxV = tick * 4;
  const x = y => L + (W - L - Rr) * y / years, yv = v => T + (H - T - B) * (1 - v / maxV);
  const area = (lo, hi) => `M${b.map(p => `${x(p.y)},${yv(p[hi])}`).join(" L")} L${b.slice().reverse().map(p => `${x(p.y)},${yv(p[lo])}`).join(" L")} Z`;
  const line = (k) => b.map((p, i) => `${i ? "L" : "M"}${x(p.y)},${yv(p[k])}`).join(" ");
  const inv = b.map((p, i) => `${i ? "L" : "M"}${x(p.y)},${yv(mc.invested(p.y))}`).join(" ");
  let grid = "";
  for (let i = 0; i <= 4; i++) { const v = maxV * i / 4; grid += `<line x1="${L}" x2="${W - Rr}" y1="${yv(v)}" y2="${yv(v)}" class="grid"/><text x="${L - 8}" y="${yv(v) + 4}" text-anchor="end" class="ax">${axFmt(v)}</text>`; }
  const step = Math.max(1, Math.ceil(years / (narrow ? 4 : 8)));
  for (let y = 0; y <= years; y += step) grid += `<text x="${x(y)}" y="${H - 12}" text-anchor="middle" class="ax">${startYear + y}</text>`;
  const goalLine = goal ? `<line x1="${L}" x2="${W - Rr}" y1="${yv(goal)}" y2="${yv(goal)}" stroke="#ef5350" stroke-dasharray="4 4" stroke-width="1.2"/><text x="${W - Rr}" y="${yv(goal) - 6}" text-anchor="end" class="ax goal">${labels.goal} ${fmt(goal)}</text>` : "";
  return `<svg class="fan" viewBox="0 0 ${W} ${H}" role="img">${grid}
    <path d="${area("p10", "p90")}" fill="rgba(59,130,246,.16)"/><path d="${area("p25", "p75")}" fill="rgba(59,130,246,.26)"/>
    <path d="${inv}" fill="none" stroke="#6b6b73" stroke-dasharray="3 4" stroke-width="1.5"/>
    <path d="${line("p50")}" fill="none" stroke="#3b82f6" stroke-width="2.4"/>${goalLine}</svg>
    <div class="fan-legend"><span><i style="background:rgba(59,130,246,.35)"></i>${labels.band}</span><span><i style="background:#3b82f6"></i>${labels.median}</span><span><i class="dash"></i>${labels.invested}</span></div>`;
}

export function bars(rows, fmt) {
  const max = Math.max(...rows.map(r => r.v), 0.0001);
  return `<div class="bars">${rows.map(r => `<div class="bar"><span class="bl">${r.label}</span><span class="bt"><i style="width:${r.v / max * 100}%"></i></span><b>${fmt(r.v)}</b></div>`).join("")}</div>`;
}
