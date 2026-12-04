// ---------- Terminal parameters ----------
const NUM_STACKS = 10, MAX_H = 6, NUM_BERTHS = 2;
const CRANES_PER_BERTH = 2;   // quay cranes working each berth
const MOVE_MIN = 2;           // minutes per crane move
const RESHUF_MIN = 3;         // minutes a vessel loses per yard reshuffle charged to it
const DEADLINE_SLACK = [45, 75];   // planned departure = arrival + random value in this range (tight, so berth order matters)

// ---------- Seeded random numbers (same scenario for both strategies) ----------
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------- Scenario generation (times in minutes from 0:00) ----------
function makeScenario(seed, nVessels, nExports, nImports) {
  const r = rng(seed);
  const vessels = Array.from({ length: nVessels }, (_, i) => {
    const arrival = Math.floor(r() * 480);
    const slack = DEADLINE_SLACK[0] + Math.floor(r() * (DEADLINE_SLACK[1] - DEADLINE_SLACK[0]));
    return { id: `V${i + 1}`, arrival, moves: 20 + Math.floor(r() * 25), deadline: arrival + slack };
  });
  const exports = Array.from({ length: nExports }, (_, i) => {
    const v = vessels[Math.floor(r() * nVessels)];
    const due = v.arrival + 90 + Math.floor(r() * 180);          // when it must leave the yard for loading
    const receive = Math.max(0, due - 60 - Math.floor(r() * 240)); // when a truck delivers it
    return { id: `E${i + 1}`, kind: 'export', vessel: v.id, receive, due };
  });
  const imports = Array.from({ length: nImports }, (_, i) => ({
    id: `I${i + 1}`, kind: 'import', vessel: null, receive: 0, due: 60 + Math.floor(r() * 1380)
  }));
  return { vessels, exports, imports };
}

// ---------- Yard stacking ----------
function naivePlace(stacks, c) {
  const s = stacks.findIndex(st => st.length < MAX_H);
  if (s < 0) throw new Error('Yard full');
  stacks[s].push(c);
}

// Put c where it blocks the fewest containers: containers already below c
// that leave before c will force c to be moved. Tie-break: lower stack.
function smartPlace(stacks, c) {
  let best = -1, bestCost = Infinity;
  stacks.forEach((st, i) => {
    if (st.length >= MAX_H) return;
    const cost = st.filter(x => x.due < c.due).length;
    if (cost < bestCost || (cost === bestCost && st.length < stacks[best].length)) {
      best = i; bestCost = cost;
    }
  });
  if (best < 0) throw new Error('Yard full');
  stacks[best].push(c);
}

function simulateYard(scn, strategy) {
  const place = strategy === 'smart' ? smartPlace : naivePlace;
  const stacks = Array.from({ length: NUM_STACKS }, () => []);
  let reshuffles = 0, importReshuffles = 0;
  const byVessel = {};

  // Imports are already in the yard at start; both strategies pre-stack them the same way.
  for (const c of scn.imports) naivePlace(stacks, c);

  const events = [];
  for (const c of scn.exports) events.push({ t: c.receive, p: 0, c, type: 'place' });
  for (const c of [...scn.imports, ...scn.exports]) events.push({ t: c.due, p: 1, c, type: 'retrieve' });
  events.sort((a, b) => a.t - b.t || a.p - b.p);

  for (const ev of events) {
    if (ev.type === 'place') { place(stacks, ev.c); continue; }
    const s = stacks.findIndex(st => st.includes(ev.c));
    if (s < 0) continue;
    const idx = stacks[s].indexOf(ev.c);
    const above = stacks[s].splice(idx + 1); // containers blocking the target
    stacks[s].splice(idx, 1);                 // the target leaves
    for (const a of above) {
      reshuffles++;
      if (a.kind === 'export') byVessel[a.vessel] = (byVessel[a.vessel] || 0) + 1;
      else importReshuffles++;
    }
    for (const a of above) place(stacks, a);  // blockers go back in the yard
  }
  return { reshuffles, importReshuffles, byVessel };
}

// ---------- Berth allocation and crane work ----------
function scheduleBerths(scn, byVessel, strategy) {
  const berthFree = Array(NUM_BERTHS).fill(0);
  const vs = scn.vessels.map(v => ({ ...v, reshuffles: byVessel[v.id] || 0 }));
  const order = strategy === 'smart'
    ? [...vs].sort((a, b) => a.deadline - b.deadline || a.arrival - b.arrival) // earliest deadline first
    : [...vs].sort((a, b) => a.arrival - b.arrival);                           // first come, first served

  return order.map(v => {
    let bi = 0;
    for (let i = 1; i < NUM_BERTHS; i++) if (berthFree[i] < berthFree[bi]) bi = i;
    const start = Math.max(v.arrival, berthFree[bi]);
    const duration = Math.ceil(v.moves * MOVE_MIN / CRANES_PER_BERTH) + v.reshuffles * RESHUF_MIN;
    const end = start + duration;
    berthFree[bi] = end;
    return {
      id: v.id, berth: bi + 1, arrival: v.arrival, start, end,
      turnaround: end - v.arrival, deadline: v.deadline,
      late: end > v.deadline, reshuffles: v.reshuffles
    };
  });
}

function run(scn, strategy) {
  const yard = simulateYard(scn, strategy);
  const berths = scheduleBerths(scn, yard.byVessel, strategy);
  const avgTurn = berths.reduce((s, b) => s + b.turnaround, 0) / berths.length;
  const makespan = Math.max(...berths.map(b => b.end));
  const late = berths.filter(b => b.late).length;
  const exportReshuffles = Object.values(yard.byVessel).reduce((s, n) => s + n, 0);
  return { strategy, yard, berths, avgTurn, makespan, late, exportReshuffles };
}

// ---------- UI ----------
function fmt(m) { return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n || lo)); }

function renderSummary(a, b) {
  const rows = [
    ['Yard reshuffles (total)', a.yard.reshuffles, b.yard.reshuffles],
    ['Reshuffles on export containers', a.exportReshuffles, b.exportReshuffles],
    ['Average vessel turnaround', fmt(Math.round(a.avgTurn)), fmt(Math.round(b.avgTurn)), a.avgTurn, b.avgTurn],
    ['Makespan (last vessel done)', fmt(a.makespan), fmt(b.makespan), a.makespan, b.makespan],
    ['Vessels finishing after deadline', a.late, b.late]
  ];
  const cmp = (x, y) => (x === y ? ['', ''] : x < y ? ['best', 'worse'] : ['worse', 'best']);
  let html = `<table><tr><th>Metric</th><th>Naive</th><th>Optimized</th></tr>`;
  for (const [label, va, vb, ra, rb] of rows) {
    const [ca, cb] = cmp(ra ?? va, rb ?? vb);
    html += `<tr><td>${label}</td><td class="${ca}">${va}</td><td class="${cb}">${vb}</td></tr>`;
  }
  html += `</table>`;
  document.getElementById('summary').innerHTML = html;
}

function renderGantt(res, elId) {
  const maxT = Math.max(...res.berths.map(x => x.end), 60);
  const pct = m => (m / maxT * 100).toFixed(3) + '%';
  let html = '';
  for (let b = 1; b <= NUM_BERTHS; b++) {
    html += `<div class="gantt-row"><div>Berth ${b}</div><div class="track">`;
    for (const x of res.berths.filter(x => x.berth === b)) {
      const hue = (parseInt(x.id.slice(1), 10) * 67) % 360;
      html += `<div class="wait" style="left:${pct(x.arrival)};width:${pct(x.start - x.arrival)}"></div>`;
      html += `<div class="bar ${x.late ? 'late' : ''}" style="left:${pct(x.start)};width:${pct(x.end - x.start)};background:hsl(${hue} 60% 42%)" title="${x.id}: ${fmt(x.start)} to ${fmt(x.end)}">${x.id} · ${x.reshuffles}R</div>`;
    }
    html += `</div></div>`;
  }
  html += `<div class="axis"><span>0h 00m</span><span style="float:right">${fmt(maxT)}</span></div>`;
  document.getElementById(elId).innerHTML = html;
}

function renderVessels(res) {
  let html = `<table><tr><th>Vessel</th><th>Berth</th><th>Arrives</th><th>Work starts</th><th>Done</th><th>Turnaround</th><th>Reshuffles</th><th>Status</th></tr>`;
  for (const x of [...res.berths].sort((p, q) => p.arrival - q.arrival)) {
    html += `<tr><td>${x.id}</td><td>${x.berth}</td><td>${fmt(x.arrival)}</td><td>${fmt(x.start)}</td><td>${fmt(x.end)}</td><td>${fmt(x.turnaround)}</td><td>${x.reshuffles}</td><td class="${x.late ? 'worse' : 'best'}">${x.late ? 'Late' : 'On time'}</td></tr>`;
  }
  document.getElementById('vessels').innerHTML = html + `</table>`;
}

function runFromInputs() {
  const $ = id => document.getElementById(id);
  const seed = Math.max(1, Math.floor(+$('seed').value) || 1);
  const nV = clamp(Math.floor(+$('vessels').value), 1, 8);
  const nE = clamp(Math.floor(+$('exports').value), 1, 40);
  const nI = clamp(Math.floor(+$('imports').value), 0, 40);
  if (nE + nI > 55) { alert('Keep exports + imports at 55 or fewer (yard capacity is 60).'); return; }
  const scn = makeScenario(seed, nV, nE, nI);
  const naive = run(scn, 'naive');
  const smart = run(scn, 'smart');
  renderSummary(naive, smart);
  renderGantt(naive, 'gantt-naive');
  renderGantt(smart, 'gantt-smart');
  renderVessels(smart);
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('run').onclick = runFromInputs;
    document.getElementById('rand').onclick = () => {
      document.getElementById('seed').value = Math.floor(Math.random() * 9999) + 1;
      runFromInputs();
    };
    runFromInputs();
  });
}
