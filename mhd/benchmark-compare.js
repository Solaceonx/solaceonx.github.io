const decision = JSON.parse(document.getElementById("decision-data").textContent);
const control = name => document.getElementById(`decision-${name}`);
const inputs = ["choice", "metric", "tolerance", "grid", "hardware"].map(control);

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function bestSetup(test, family, metric, parameter) {
  let best = null;
  let hasCurve = false;
  for (const [method, row] of Object.entries(test.setups)) {
    const setup = decision.setups[method];
    if (setup.family !== family) continue;
    hasCurve ||= metric === "error" || row.time !== null;
    const hit = metric === "time" ? row.time?.[parameter] : null;
    const value = metric === "time" ? hit?.[1] : row.error[parameter];
    if (value !== undefined && (best === null || value < best.value)) {
      best = { setup: setup.label, value, grid: hit?.[0], bound: hit?.[2] };
    }
  }
  return best ?? {
    status: !hasCurve ? "No comparable data" : metric === "time" ? "Target not reached" : "No error at this grid"
  };
}

function formatTime(seconds) {
  if (seconds < 1) return `${(seconds * 1000).toPrecision(3)} ms`;
  if (seconds >= 600) return `${(seconds / 60).toPrecision(3)} min`;
  return `${seconds.toPrecision(3)} s`;
}

function percent(error) {
  return `${(100 * error).toPrecision(3)}%`;
}

function decisionRow(label, test, winner, best, time, showField) {
  const row = element("tr");
  const heading = element("th");
  heading.scope = "row";
  const link = element("a", label);
  link.href = test.page + (time ? "#analysis-03-cost" : "#analysis-02-convergence");
  heading.append(link);
  if (showField && !time) heading.append(element("span", `${test.field} L1`));
  row.append(heading);
  if (winner.status) {
    const note = element("td", winner.status);
    note.colSpan = 3;
    note.className = "decision-muted";
    row.append(note);
    return row;
  }
  const setup = element("td", winner.setup);
  if (time) {
    const resource = decision.families[winner.family].hardware;
    const grid = `${winner.bound ? "≤" : "≈"}${Math.round(winner.grid)} cells per side`;
    setup.append(element("span", `${resource === "GPU" ? "One H100" : "128 cores, estimated"} · ${grid}`));
  }
  const value = time ? formatTime(winner.value) : percent(winner.value);
  const ratio = winner.value === best ? "1×" : best === 0 ? "—" : `${(winner.value / best).toPrecision(3)}×`;
  row.append(setup, element("td", (winner.bound ? "≤ " : "") + value), element("td", ratio));
  return row;
}

function renderDecision() {
  const [mode, id] = control("choice").value.split(":");
  const metric = control("metric").value;
  const time = metric === "time";
  const byCode = mode === "code";
  control("grid-control").hidden = time;
  control("tolerance-control").hidden = !time;
  control("hardware-control").hidden = byCode;
  const parameter = control(time ? "tolerance" : "grid").value;
  const hardware = control("hardware").value;
  const families = Object.entries(decision.families).filter(([, family]) =>
    byCode || hardware === "all" || hardware === family.hardware);
  const tests = byCode ? Object.values(decision.tests) : [decision.tests[id]];
  const comparisons = [];

  for (const test of tests) {
    const results = families.map(([family, { label }]) => ({
      family, label, ...bestSetup(test, family, metric, parameter)
    })).sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity) || a.label.localeCompare(b.label));
    const best = results[0]?.value;
    if (byCode) {
      const winner = results.find(row => row.family === id);
      comparisons.push({ label: test.label, test, winner, best });
    } else {
      for (const winner of results) comparisons.push({ label: winner.label, test, winner, best });
    }
  }
  if (byCode) {
    const relative = ({ winner, best }) => winner.status ? Infinity : winner.value === best ? 1 : winner.value / best;
    comparisons.sort((a, b) => relative(a) - relative(b) || a.label.localeCompare(b.label));
  }
  const available = comparisons.filter(row => !row.winner.status).length;
  const firstTest = tests[0];
  const resultLabel = time ? "reaching the target" : "with a valid endpoint error";
  let description = byCode ? `${decision.families[id].label} · ${available}/${comparisons.length} problems ${resultLabel}` :
    `${firstTest.label} · ${available}/${comparisons.length} code groups ${resultLabel}`;
  if (time && !byCode) description += ` · Target ${percent(firstTest.target * Number(parameter))} relative ${firstTest.field} L1`;
  if (!time) description += ` · ${parameter} cells per side${byCode ? "" : firstTest.dimension === 3 ? " in 3D" : " in 2D"}`;
  if (!time && !byCode) description += ` · Relative ${firstTest.field} L1`;
  if (byCode || id === "current_sheet") {
    description += ". The two current-sheet references differ by more than the typical setup error.";
  }
  control("context").textContent = description;

  const table = element("table");
  table.setAttribute("aria-label", `${byCode ? "Code profile" : "Setup comparison"} · ${time ? "time to target" : "fixed-grid error"}`);
  const header = table.createTHead().insertRow();
  for (const title of [byCode ? "Problem" : "Code", "Best tested setup", time ? "Estimated time" : "Error",
    time ? "Relative to best estimate" : "Relative to lowest error"]) {
    const cell = element("th", title);
    cell.scope = "col";
    header.append(cell);
  }
  const body = table.createTBody();
  for (const { label, test, winner, best } of comparisons) {
    body.append(decisionRow(label, test, winner, best, time, byCode));
  }
  const note = element("p", byCode ? "Relative to the best setup tested on that problem across GPU and CPU." :
    "Relative to the best setup in the selected hardware group.");
  note.className = "small";
  if (time) note.append(" ≤ is an upper bound from the coarsest sampled grid. CPU times assume perfect scaling.");
  control("table").replaceChildren(table, note);
}

for (const input of inputs) input.addEventListener("change", renderDecision);
for (const link of document.querySelectorAll("[data-code-profile]")) {
  link.addEventListener("click", () => {
    control("choice").value = `code:${link.dataset.codeProfile}`;
    renderDecision();
  });
}
renderDecision();
