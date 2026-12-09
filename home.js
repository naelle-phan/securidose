const stage = document.querySelector("[data-home-stage]");
const story = document.querySelector("[data-story]");
const steps = [...story.querySelectorAll("[data-story-step]")];
const mount = document.querySelector("#home-model");
const poster = document.querySelector("#home-poster");
const labels = document.querySelector("#home-labels");
const pins = [...labels.querySelectorAll("[data-pin]")];
const caption = document.querySelector("#home-caption");
const status = document.querySelector("#home-status");
const controls = document.querySelector("#home-controls");
const links = document.querySelector("#story-links");
const useImages = document.querySelector("#home-images");
const enable = document.querySelector("#home-enable");
const next = document.querySelector("#home-next");
const phaseButtons = [...controls.querySelectorAll("[data-home-phase]")];
const mobileLinks = [...story.querySelectorAll("[data-mobile-phase]")];
const desktop = matchMedia("(min-width: 46.01rem)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const assets = new URL("./assets/product/", import.meta.url);

const names = { assembled: "Boîtier assemblé", exploded: "Vue éclatée", cycle: "Cycle de distribution", closed: "Boîtier réassemblé" };
const captions = { assembled: "Boîtier assemblé", exploded: "Plaquette, cadre et chariot", cycle: "Une unité factice par cycle", closed: "Boîtier réassemblé" };
const descriptions = {
  assembled: "Boîtier de trois quarts. L’écran, les voyants et le tiroir sont en façade. Le panneau photovoltaïque se trouve sur le dessus.",
  exploded: "La coque avec le panneau photovoltaïque se soulève au-dessus du piston, de la plaquette et de son cadre. Le godet se trouve dans le tiroir.",
  cycle: "En coupe, le piston s’aligne sur l’alvéole et expulse une unité factice qui rejoint le godet par la trémie.",
  closed: "La coque se referme et le tiroir rentre dans le boîtier."
};
const cycleStages = ["align", "press", "collect"];
const cycleCaptions = ["Alignement sur l’alvéole", "Appui sur l’alvéole", "Unité disponible dans le godet"];
let manifest, viewer, pending, animation, forced = false, failed = false, active = false;
let phase = "assembled", cycleIndex = 0, displayPhase = "assembled", labeledPhase = "assembled";
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const ease = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
const auto = () => desktop.matches && !reduced.matches && !forced && !failed;
const stretch = (p, a, b) => ease((p - a) / (b - a));

function mixCamera(a, b, t) {
  const mix = (x, y) => x.map((n, i) => n + (y[i] - n) * t);
  return { position: mix(a.position, b.position), target: mix(a.target, b.target) };
}

function showLabels() {
  const isSolar = displayPhase === "assembled";
  labels.hidden = !viewer || mount.hidden || (!isSolar && labeledPhase !== "exploded");
  if (labels.hidden) return;
  for (const pin of pins) {
    const solarPin = pin.dataset.pin === "SolarPanel";
    const point = solarPin === isSolar ? viewer.project(solarPin ? "Cellule photovoltaïque 2-6" : pin.dataset.pin) : null;
    pin.hidden = !point;
    if (!point) continue;
    const edge = (pin.offsetWidth + (solarPin ? 26 : 18)) / stage.clientWidth;
    pin.dataset.left = String(pin.dataset.pin === "Alvéole 2-2" || point.x + edge > .98);
    pin.style.setProperty("--pin-x", `${point.x * 100}%`);
    pin.style.setProperty("--pin-y", `${point.y * 100}%`);
  }
}

function describe(key, isDetailed = false) {
  stage.dataset.phase = key;
  if (displayPhase !== key || isDetailed) {
    caption.textContent = isDetailed && key === "cycle" ? cycleCaptions[cycleIndex] : captions[key];
    displayPhase = key;
  }
}

function syncControls() {
  const playing = active && auto();
  controls.hidden = playing;
  links.hidden = !playing;
  useImages.hidden = !active;
  enable.hidden = active || failed || !manifest;
  for (const button of mobileLinks) button.hidden = playing;
  for (const button of phaseButtons) button.setAttribute("aria-pressed", String(button.dataset.homePhase === phase));
  next.hidden = playing || phase !== "cycle";
  next.textContent = cycleIndex === 2 ? "Revoir le cycle" : "Étape suivante";
}

function drawManual() {
  describe(phase, true);
  syncControls();
  const key = phase === "cycle" ? cycleStages[cycleIndex] : phase === "closed" ? "assembled" : phase;
  labeledPhase = phase;
  const alt = phase === "cycle" ? cycleCaptions[cycleIndex] + ", démonstration sur factice."
    : phase === "closed" ? names[phase] : descriptions[phase];
  poster.alt = alt;
  if (!active && manifest) {
    const src = new URL(manifest.images[key], assets).href;
    if (poster.src !== src) poster.src = src;
  }
  if (active) {
    viewer.describe(alt);
    const { clips, views, cycle } = manifest.model;
    if (key === "exploded") viewer.sequence({ name: clips.explode.name, time: clips.explode.markers.open, camera: views.exploded.camera });
    else if (phase === "cycle") viewer.sequence({
      name: clips.dispense.name, time: clips.dispense.markers[key],
      camera: cycle[key].camera ?? views.mechanism.camera, cut: views.mechanism.hide, opacity: 1
    });
    else viewer.sequence({ camera: views.assembled.camera });
  }
}

function drawStory() {
  animation = undefined;
  if (!active || !auto()) return;
  const { views, cycle, clips } = manifest.model;
  const a = views.assembled.camera, b = views.exploded.camera, c = views.mechanism.camera;
  const cut = views.mechanism.hide;
  const { name: explode, markers } = clips.explode;
  const { name: dispense, pressCloseUp } = clips.dispense;
  const open = markers.open, duration = viewer.duration(dispense);
  const position = -story.getBoundingClientRect().top + .08 * window.innerHeight;
  const start = steps.map(item => item.offsetTop);
  const i = Math.max(0, start.findLastIndex(offset => position >= offset));
  const ending = start[i + 1] ?? start[i] + steps[i].offsetHeight;
  const p = clamp((position - start[i]) / Math.max(1, ending - start[i]));
  const key = ["assembled", "exploded", "cycle", "closed"][i];
  if (displayPhase !== key) viewer.describe(descriptions[key]);
  describe(key);
  labeledPhase = i === 1 && p < .54 ? "exploded" : key;
  if (i === 1 && p >= .54) labeledPhase = "transit";
  for (const [index, link] of [...links.children].entries()) {
    if (index === i) link.setAttribute("aria-current", "step");
    else link.removeAttribute("aria-current");
  }
  story.style.setProperty("--progress", (i + p) / 4);

  if (i === 0) {
    const opening = stretch(p, .16, .86);
    viewer.sequence({ name: explode, time: open * opening, camera: mixCamera(a, b, opening) });
  } else if (i === 1) {
    const close = stretch(p, .50, .98);
    viewer.sequence({ name: explode, time: open * (1 - close), camera: mixCamera(b, c, close),
      cut, opacity: stretch(close, .15, .95) });
  } else if (i === 2 && p < .84) {
    const time = duration * clamp(p / .81);
    const detail = stretch(time, pressCloseUp[0] - .28, pressCloseUp[0] + .12)
      * (1 - stretch(time, pressCloseUp[1] - .12, pressCloseUp[1] + .45));
    viewer.sequence({ name: dispense, time, camera: mixCamera(c, cycle.press.camera, detail * .72),
      cut, opacity: 1 });
  } else {
    const close = ease(i === 2 ? (p - .84) / .41 : (.16 + 1.7 * p) / .41);
    viewer.sequence({ name: dispense, time: duration, camera: mixCamera(c, a, close), cut,
      opacity: 1 - close, moves: { ShellUpper: [0, .11 * (1 - close), 0],
        RecoveryDrawer: [0, 0, -.091 * close] } });
  }
}

function requestStory() {
  if (animation === undefined && active && auto()) animation = requestAnimationFrame(drawStory);
}

async function startModel() {
  if (pending || active || failed || !manifest) return;
  pending = true;
  enable.disabled = true;
  status.textContent = "Chargement de la vue 3D…";
  try {
    const { createViewer } = await import("./viewer.js");
    viewer ??= await createViewer(mount, new URL(manifest.model.file, assets), modelLost, showLabels, { passive: true });
    viewer.describe(descriptions[displayPhase]);
    active = true;
    mount.hidden = false;
    poster.hidden = true;
    status.textContent = "";
    syncControls();
    if (auto()) requestStory();
    else drawManual();
  } catch {
    modelLost();
  } finally {
    pending = false;
    enable.disabled = false;
  }
}

function modelLost() {
  failed = true;
  active = false;
  mount.hidden = true;
  poster.hidden = false;
  labels.hidden = true;
  phase = displayPhase;
  status.textContent = "Les vues fixes restent accessibles.";
  drawManual();
}

function selectPhase(key) {
  phase = key;
  cycleIndex = 0;
  drawManual();
}

for (const button of phaseButtons) button.addEventListener("click", () => selectPhase(button.dataset.homePhase));
for (const button of mobileLinks) button.addEventListener("click", () => {
  selectPhase(button.dataset.mobilePhase);
  stage.scrollIntoView({ block: "start" });
  phaseButtons.find(item => item.dataset.homePhase === phase)?.focus({ preventScroll: true });
});
next.addEventListener("click", () => { cycleIndex = (cycleIndex + 1) % cycleStages.length; drawManual(); });
enable.addEventListener("click", () => { if (desktop.matches && !reduced.matches) forced = false; void startModel(); });
useImages.addEventListener("click", () => {
  forced = true;
  active = false;
  phase = displayPhase;
  mount.hidden = true;
  poster.hidden = false;
  labels.hidden = true;
  drawManual();
  phaseButtons.find(button => button.dataset.homePhase === phase)?.focus();
});
function mediaChanged() {
  if (auto() && active) { syncControls(); requestStory(); }
  else if (auto()) void startModel();
  else {
    if (active) phase = displayPhase;
    drawManual();
  }
}
desktop.addEventListener("change", mediaChanged);
reduced.addEventListener("change", mediaChanged);
window.addEventListener("scroll", requestStory, { passive: true });
window.addEventListener("resize", requestStory, { passive: true });

controls.hidden = false;
fetch(new URL("manifest.json", assets))
  .then(response => { if (!response.ok) throw new Error("Manifeste indisponible"); return response.json(); })
  .then(data => { manifest = data; drawManual(); if (auto()) void startModel(); })
  .catch(() => { status.textContent = "Le premier visuel reste accessible."; });
