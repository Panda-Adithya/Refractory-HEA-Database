const DATA_URL = "data/hea-data.json";
let DB = null;
let lastResult = null;

const $ = (id) => document.getElementById(id);
const fmt = (x, digits=3) => Number.isFinite(x) ? Number(x).toFixed(digits) : "—";
const safeNum = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v))) ? null : Number(v);

async function init() {
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error(`Could not load data (${response.status}).`);
    DB = await response.json();
    if ($("year")) $("year").textContent = new Date().getFullYear();
    $("modelSelect")?.addEventListener("change", renderSelectedModel);
    buildInputRows(DB.defaultInputs);
    recalculate();
    $("calculateBtn").addEventListener("click", recalculate);
    $("resetBtn").addEventListener("click", () => { buildInputRows(DB.defaultInputs); recalculate(); });
  } catch (err) {
    $("errorBox").textContent = `${err.message} Make sure index.html is served from GitHub Pages or a local web server, not opened directly as a file.`;
    $("errorBox").classList.remove("hidden");
  }
}

function supportedElements() {
  const symbols = new Set(DB.miedemaSymbols);
  return DB.elements.filter(e => e.symbol && symbols.has(e.symbol));
}

function buildInputRows(defaults=[]) {
  const body = $("inputRows");
  body.innerHTML = "";
  const supported = supportedElements();
  const rows = Array.from({length:8}, (_,i) => defaults[i] || {Z:"", at:""});
  rows.forEach((item, idx) => {
    const tr = document.createElement("tr");
    const options = ['<option value="">Choose Z</option>'].concat(
      supported.map(e => `<option value="${e.Z}" ${Number(item.Z)===Number(e.Z)?"selected":""}>${e.Z} · ${e.symbol}</option>`)
    ).join("");
    tr.innerHTML = `
      <td class="row-number">${idx+1}</td>
      <td><select aria-label="Atomic number for element ${idx+1}" class="z-input">${options}</select></td>
      <td class="element-name" data-role="symbol">—</td>
      <td><input class="at-input" aria-label="Atomic percentage for element ${idx+1}" type="number" min="0" max="100" step="0.01" value="${item.at ?? ""}" placeholder="0.00"></td>
      <td data-role="mass">—</td><td data-role="radius">—</td><td data-role="vec">—</td>
      <td data-role="density">—</td><td data-role="tm">—</td><td data-role="chi">—</td>
      <td><button type="button" class="remove-row" title="Clear this row" aria-label="Clear row ${idx+1}">×</button></td>`;
    body.appendChild(tr);
    const select = tr.querySelector(".z-input");
    select.addEventListener("change", () => { updateInputRow(tr); recalculate(); });
    tr.querySelector(".at-input").addEventListener("input", recalculate);
    tr.querySelector(".remove-row").addEventListener("click", () => {
      select.value = ""; tr.querySelector(".at-input").value = ""; updateInputRow(tr); recalculate();
    });
    updateInputRow(tr);
  });
}

function getElementByZ(z) { return DB.elements.find(e => Number(e.Z) === Number(z)); }
function updateInputRow(tr) {
  const el = getElementByZ(tr.querySelector(".z-input").value);
  const set = (role, val) => tr.querySelector(`[data-role="${role}"]`).textContent = val ?? "—";
  set("symbol", el?.symbol || "—");
  set("mass", el ? fmt(el.atomicMass, 3) : "—");
  set("radius", el ? fmt(el.metallicRadius, 3) : "—");
  set("vec", el ? fmt(el.VEC, 2) : "—");
  set("density", el ? fmt(el.density, 3) : "—");
  set("tm", el ? fmt(el.meltingPoint, 1) : "—");
  set("chi", el?.electronegativity != null ? fmt(el.electronegativity, 2) : "—");
}

function readInputs() {
  return [...$("inputRows").querySelectorAll("tr")].map(tr => {
    const z = Number(tr.querySelector(".z-input").value);
    const at = Number(tr.querySelector(".at-input").value);
    const element = z ? getElementByZ(z) : null;
    return element && at > 0 ? { ...element, at } : null;
  }).filter(Boolean);
}

function calculate(rows) {
  if (!rows.length) throw new Error("Enter at least one element with a positive atomic percentage.");
  const symbols = new Set(DB.miedemaSymbols);
  const unsupported = rows.filter(e => !symbols.has(e.symbol));
  if (unsupported.length) throw new Error(`Miedema interaction data is unavailable for: ${unsupported.map(e=>e.symbol).join(", ")}.`);
  if (rows.some(e => e.electronegativity == null || e.metallicRadius == null || e.density == null || e.atomicMass == null || e.VEC == null || e.meltingPoint == null)) {
    throw new Error("One or more selected elements are missing a property required by the workbook calculations.");
  }
  const totalAt = rows.reduce((s,e)=>s+e.at,0);
  const c = rows.map(e=>e.at/100); // Preserves workbook's direct %At/100 convention.
  const massTotal = rows.reduce((s,e,i)=>s+c[i]*e.atomicMass,0);
  const weightPct = rows.map((e,i)=>100*c[i]*e.atomicMass/massTotal);
  const meanDensity = massTotal / rows.reduce((s,e,i)=>s+c[i]*e.atomicMass/e.density,0);
  const meanRadius = rows.reduce((s,e,i)=>s+c[i]*e.metallicRadius,0);
  const meanChi = rows.reduce((s,e,i)=>s+c[i]*e.electronegativity,0);
  const dchi = 100*Math.sqrt(rows.reduce((s,e,i)=>s+c[i]*Math.pow(1-e.electronegativity/meanChi,2),0));
  const delta = 100*Math.sqrt(rows.reduce((s,e,i)=>s+c[i]*Math.pow(1-e.metallicRadius/meanRadius,2),0));
  const vec = rows.reduce((s,e,i)=>s+c[i]*e.VEC,0);
  const tm = rows.reduce((s,e,i)=>s+c[i]*e.meltingPoint,0);
  const smix = -8.314*rows.reduce((s,e,i)=>s+(c[i]>0?c[i]*Math.log(c[i]):0),0);
  let pairSum = 0;
  const pairMatrix = rows.map((a,i)=>rows.map((b,j)=>{
    if (a.symbol === b.symbol) return 0;
    const value = DB.miedema[a.symbol]?.[b.symbol];
    return Number.isFinite(value) ? value : null;
  }));
  for (let i=0;i<rows.length;i++) for (let j=0;j<rows.length;j++) {
    const hij = pairMatrix[i][j];
    if (hij == null) throw new Error(`Missing Miedema pair value for ${rows[i].symbol}–${rows[j].symbol}.`);
    pairSum += hij*c[i]*c[j];
  }
  const hmix = 2*pairSum; // Same 0.5 × 4 × SUMPRODUCT convention as the workbook.
  const rhoM = meanDensity;
  const rmin = Math.min(...rows.map(e=>e.metallicRadius));
  const rmax = Math.max(...rows.map(e=>e.metallicRadius));
  const wL = 1-Math.sqrt(((rmin+meanRadius)**2-meanRadius**2)/(rmin+meanRadius)**2);
  const wS = 1-Math.sqrt(((rmax+meanRadius)**2-meanRadius**2)/(rmax+meanRadius)**2);
  const gamma = wS !== 0 ? wL/wS : NaN;
  const omega = Math.abs(hmix)>0 ? tm*smix*0.001/Math.abs(hmix) : NaN;
  const lambda = delta!==0 ? smix/(delta**2) : NaN;
  const t = DB.classificationThresholds;
  return {rows,totalAt,weightPct,meanDensity,rhoM,meanRadius,dchi,delta,vec,gamma,tm,smix,hmix,omega,lambda,pairMatrix,criteria:[
    {label:`δ < ${t.delta}`, value:delta<t.delta?"S.S":"Not met", met:delta<t.delta},
    {label:`VEC < ${t.vec}`, value:vec<t.vec?"Ductile":"Not met", met:vec<t.vec},
    {label:`${t.enthalpyMin} ≤ ΔHmix ≤ ${t.enthalpyMax}`, value:hmix>=t.enthalpyMin && hmix<=t.enthalpyMax?"S.S":"Not met", met:hmix>=t.enthalpyMin && hmix<=t.enthalpyMax}
  ]};
}

function recalculate() {
  try {
    const result = calculate(readInputs());
    lastResult = result;
    $("errorBox").classList.add("hidden");
    const sum = result.totalAt;
    $("compositionStatus").textContent = `Atomic percentage total: ${fmt(sum,2)}%`;
    $("compositionStatus").className = "status-message" + (Math.abs(sum-100)>0.01?" warning":"");
    $("compositionStatus").title = Math.abs(sum-100)>0.01 ? "The supplied workbook formulas use %At/100 directly. A total other than 100% may make results inconsistent." : "Atomic percentages sum to 100%.";
    renderResults(result);
  } catch(err) {
    $("errorBox").textContent = err.message;
    $("errorBox").classList.remove("hidden");
  }
}

function setMetric(id, value, digits=3) { $(id).textContent = Number.isFinite(value) ? fmt(value,digits) : "—"; }
function formulaString(rows, values) {
  return rows.map((e,i)=>`${e.symbol}${Number(e.at.toFixed(3))}`).join("");
}
function renderResults(r) {
  setMetric("m-dchi",r.dchi,3); setMetric("m-rhom",r.rhoM,4); setMetric("m-delta",r.delta,3);
  setMetric("m-vec",r.vec,3); setMetric("m-gamma",r.gamma,4); setMetric("m-tm",r.tm,2);
  setMetric("m-smix",r.smix,4); setMetric("m-hmix",r.hmix,4); setMetric("m-omega",r.omega,4); setMetric("m-lambda",r.lambda,5);
  $("alloyFormula").textContent = formulaString(r.rows);
  $("weightFormula").textContent = r.rows.map((e,i)=>`${e.symbol}${fmt(r.weightPct[i],2)}`).join("");
  renderProperties(r); renderMatrix(r); renderSelectedModel(); renderCharts(r);
}

function renderProperties(r) {
  const table = $("propertiesRows");
  if (!table) return;
  table.innerHTML = r.rows.map((e,i)=>`<tr>
    <td><strong>${e.symbol}</strong></td><td>${e.Z}</td><td>${fmt(e.at,3)}</td><td>${fmt(r.weightPct[i],2)}</td>
    <td>${fmt(e.atomicMass,3)}</td><td>${fmt(e.metallicRadius,4)}</td><td>${fmt(e.VEC,2)}</td>
    <td>${fmt(e.density,4)}</td><td>${fmt(e.meltingPoint,2)}</td><td>${fmt(e.electronegativity,3)}</td></tr>`).join("");
}
function renderMatrix(r) {
  const symbols = r.rows.map(e=>e.symbol);
  let html = `<thead><tr><th>Element</th>${symbols.map(s=>`<th>${s}</th>`).join("")}</tr></thead><tbody>`;
  r.rows.forEach((e,i)=>{
    html += `<tr><td>${e.symbol}</td>`;
    r.rows.forEach((_,j)=>{
      const v=r.pairMatrix[i][j];
      const cls=v==null?"diagonal":v<0?"negative":v>0?"positive":"";
      html += `<td class="${cls}">${v==null?"—":fmt(v,2)}</td>`;
    });
    html += `</tr>`;
  });
  const table = $("miedemaTable");
  if (table) table.innerHTML=html+"</tbody>";
}
const MODEL_INFO = {
  M1: {
    model: "M1 — Yang & Zhang (2012)",
    criterion: "Ω ≥ 1.1 and δ ≤ 6.6%",
    evaluate: r => ({
      assessment: Number.isFinite(r.omega) && Number.isFinite(r.delta)
        ? (r.omega >= 1.1 && r.delta <= 6.6 ? "Criterion met" : "Criterion not met")
        : "Not evaluated"
    })
  },
  M2: {
    model: "M2 — Guo et al. (2013)",
    criterion: "−11.6 < ΔHₘᵢₓ < 3.2 kJ mol⁻¹ and δ < 6.6%",
    evaluate: r => ({
      assessment: Number.isFinite(r.hmix) && Number.isFinite(r.delta)
        ? (r.hmix > -11.6 && r.hmix < 3.2 && r.delta < 6.6 ? "Criterion met" : "Criterion not met")
        : "Not evaluated"
    })
  },
  M3: {
    model: "M3 — Wang et al. (2015)",
    criterion: "γ < 1.175",
    evaluate: r => ({
      assessment: Number.isFinite(r.gamma)
        ? (r.gamma < 1.175 ? "Criterion met" : "Criterion not met")
        : "Not evaluated"
    })
  },
  M4: {
    model: "M4 — Singh et al. (2014)",
    criterion: "Λ > 0.96: solid solution; 0.24 ≤ Λ ≤ 0.96: multiple phases; Λ < 0.24: intermetallic",
    evaluate: r => ({
      assessment: !Number.isFinite(r.lambda) ? "Not evaluated"
        : r.lambda > 0.96 ? `Solid-solution region (Λ = ${fmt(r.lambda,4)})`
        : r.lambda < 0.24 ? `Intermetallic region (Λ = ${fmt(r.lambda,4)})`
        : `Multiple-phase region (Λ = ${fmt(r.lambda,4)})`
    })
  },
  M5: {
    model: "M5 — Cobalt-free RHEA BCC phase-stability model (Li et al., 2024)",
    criterion: "Al-free: −6.50 ≤ ΔHₘᵢₓ ≤ 2.72 kJ mol⁻¹, δ ≤ 7.63%, Ω ≥ 5.40. Al-containing: −16.84 ≤ ΔHₘᵢₓ ≤ −3.99 kJ mol⁻¹, δ ≤ 6.28%, 1.19 ≤ Ω ≤ 8.81.",
    evaluate: r => {
      const containsAl = r.rows.some(e => e.symbol === "Al" && e.at > 0);
      const limits = containsAl
        ? {hMin:-16.84, hMax:-3.99, dMax:6.28, oMin:1.19, oMax:8.81, label:"Al-containing"}
        : {hMin:-6.50, hMax:2.72, dMax:7.63, oMin:5.40, oMax:Infinity, label:"Al-free"};
      const valid = [r.hmix,r.delta,r.omega].every(Number.isFinite);
      if (!valid) return {assessment:"Not evaluated — one or more required descriptors are unavailable"};
      const hPass = r.hmix >= limits.hMin && r.hmix <= limits.hMax;
      const dPass = r.delta <= limits.dMax;
      const oPass = r.omega >= limits.oMin && r.omega <= limits.oMax;
      const passed = [hPass,dPass,oPass].filter(Boolean).length;
      const status = passed === 3
        ? "Within the BCC/solid-solution-favourable region"
        : `${passed}/3 screening conditions satisfied; outside the complete favourable region`;
      return {
        assessment:`${status} (${limits.label}). ΔHₘᵢₓ = ${fmt(r.hmix,3)} kJ mol⁻¹; δ = ${fmt(r.delta,3)}%; Ω = ${fmt(r.omega,3)}.`
      };
    }
  }
};

function renderSelectedModel() {
  if (!lastResult || !$("modelSelect") || !$("modelResult")) return;
  const id = $("modelSelect").value || "M1";
  const model = MODEL_INFO[id];
  if (!model) return;
  const result = model.evaluate(lastResult);
  let criterion = model.criterion;
  if (id === "M5") {
    const containsAl = lastResult.rows.some(e => e.symbol === "Al" && e.at > 0);
    criterion = containsAl
      ? "Al-containing RHEAs: −16.84 ≤ ΔHₘᵢₓ ≤ −3.99 kJ mol⁻¹; δ ≤ 6.28%; 1.19 ≤ Ω ≤ 8.81."
      : "Al-free RHEAs: −6.50 ≤ ΔHₘᵢₓ ≤ 2.72 kJ mol⁻¹; δ ≤ 7.63%; Ω ≥ 5.40.";
  }
  const rows = [
    ["Model", model.model],
    ["Screening Criteria", criterion],
    ["Assessment", result.assessment]
  ];
  $("modelResult").innerHTML = rows.map(([label,value]) =>
    `<tr><th>${label}</th><td>${value}</td></tr>`
  ).join("");
  const note = $("modelNote");
  if (note) note.textContent = "";
}

function plotLayout(title, yTitle) {
  return {
    margin:{l:52,r:18,t:12,b:48}, paper_bgcolor:"rgba(0,0,0,0)", plot_bgcolor:"rgba(0,0,0,0)",
    font:{family:"DM Sans, sans-serif",size:11,color:"#60716a"},
    xaxis:{title:"Element",gridcolor:"#edf1ee",linecolor:"#dce5e1",tickfont:{size:11}},
    yaxis:{title:yTitle,gridcolor:"#edf1ee",zerolinecolor:"#dce5e1",linecolor:"#dce5e1"},
    legend:{orientation:"h",y:1.12,x:0}, hovermode:"x unified"
  };
}
function renderCharts(r) {
  if (!window.Plotly) return;
  const labels=r.rows.map(e=>e.symbol);
  const base={responsive:true,displaylogo:false,modeBarButtonsToRemove:["toImage","sendDataToCloud","editInChartStudio"]};
  Plotly.react("compositionChart",[
    {x:labels,y:r.rows.map(e=>e.at),name:"%At",type:"scatter",mode:"lines+markers",line:{color:"#274d43",width:2},marker:{size:7}},
    {x:labels,y:r.weightPct,name:"%Wt",type:"scatter",mode:"lines+markers",line:{color:"#b9784b",width:2},marker:{size:7}}
  ],{...plotLayout("","Atomic / weight percentage"),legend:{orientation:"h",y:1.12,x:0}},base);
  const specs=[
    ["radiusChart",r.rows.map(e=>e.metallicRadius),"Metallic radius (Å)","#34716d"],
    ["densityChart",r.rows.map(e=>e.density),"Density (g cm⁻³)","#84913c"],
    ["meltingChart",r.rows.map(e=>e.meltingPoint/1000),"Melting point (10³ K)","#9a7442"]
  ];
  specs.forEach(([id,y,title,color])=>Plotly.react(id,[{x:labels,y,name:title,type:"scatter",mode:"lines+markers",line:{color,width:2},marker:{size:7}}],plotLayout("",title),base));
}

document.addEventListener("DOMContentLoaded", init);
