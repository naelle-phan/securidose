const productDirectory = new URL("./assets/product/", import.meta.url);

const cards = {
  assembled: {
    title: "Boîtier assemblé",
    description: "L’écran indique la prochaine distribution. L’unité est accessible dans le logement en façade.",
    alt: "Boîtier SecuriDose avec écran, deux voyants, tiroir en façade et panneau photovoltaïque sur le dessus.",
  },
  exploded: {
    title: "Vue éclatée",
    description: "Sous le capot viennent le pont X/Y, la plaquette et son cadre, puis la trémie, le châssis et le tiroir.",
    alt: "Éclaté du boîtier. Le cadre réglable se trouve entre la plaquette et la trémie. Le godet est creusé dans le tiroir, à l’avant du châssis.",
  },
  mechanism: {
    title: "Mécanisme de distribution",
    description: "Le pont aligne le piston, qui descend sur l’alvéole pour expulser l’unité.",
    alt: "Piston au-dessus de la plaquette. La trémie ouverte en coupe montre le passage vers le godet en position fermée.",
  },
  align: {
    title: "Alignement sur l’alvéole",
    description: "Le piston se place à la verticale de l’alvéole choisie par ses déplacements sur les axes X et Y.",
    alt: "Piston relevé, en face de la plaquette.",
  },
  press: {
    title: "Pression du piston",
    description: "Le piston descend sur l’axe Z. Une unité factice traverse l’opercule de l’alvéole.",
    alt: "Descente du piston sur l’alvéole et expulsion d’une unité factice.",
  },
  collect: {
    title: "Récupération de l’unité",
    description: "Le tiroir s’ouvre et rend l’unité factice accessible dans le godet.",
    alt: "Ouverture du tiroir de récupération et accès à une unité factice dans le godet.",
  },
};

const viewButtons = [...document.querySelectorAll("[data-view]")];
const cycleButtons = [...document.querySelectorAll("[data-cycle]")];
const cycleStages = cycleButtons.map(button => button.dataset.cycle);
const playButton = document.querySelector("#cycle-play");
const demoImage = document.querySelector("#demo-image");
const viewerDock = document.querySelector(".viewer-dock");
const viewerStage = viewerDock.querySelector(".viewer-stage");
const explodedLabels = document.querySelector("#exploded-labels");
const partLabels = [...explodedLabels.children];
const imageSource = document.querySelector("#demo-source");
const viewTitle = document.querySelector("#view-title");
const viewDescription = document.querySelector("#view-description");
const dropRoute = document.querySelector("#drop-route");
const modelSlot = document.querySelector("#model-slot");
const modelButton = document.querySelector("#model-toggle");
const modelStatus = document.querySelector("#model-status");
const zoomIn = document.querySelector("#zoom-in");
const zoomOut = document.querySelector("#zoom-out");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const posters = new Map();

let manifest = {};
let currentCard = "assembled";
let cycleTimer;
let cycleFrame;
let cycleTimeline;
let cyclePaused = false;
let cycleFinished = false;
let explodeFrame;
let explodeTime;
let imageRevision = 0;
let modelEnabled = false;
let modelLoading = false;
let viewer;

function updateExplodedLabels() {
  const usingModel = !modelSlot.hidden && Boolean(viewer);
  explodedLabels.hidden = currentCard !== "exploded" || explodeTime !== undefined
    || (!usingModel && (demoImage.hidden || !demoImage.naturalWidth));
  if (explodedLabels.hidden) return;

  const { clientWidth: width, clientHeight: height } = viewerStage;
  const imageRatio = demoImage.naturalWidth / demoImage.naturalHeight;
  const imageWidth = Math.min(width, height * imageRatio);
  const imageHeight = imageWidth / imageRatio;
  for (const label of partLabels) {
    const point = usingModel ? viewer.project(label.dataset.node) : null;
    label.hidden = usingModel && !point;
    if (label.hidden) continue;
    const x = point ? point.x * width : (width - imageWidth) / 2 + label.dataset.x * imageWidth;
    const y = point ? point.y * height : (height - imageHeight) / 2 + label.dataset.y * imageHeight;
    const labelWidth = label.offsetWidth + 16;
    const left = label.dataset.side === "left" ? x >= labelWidth : width - x < labelWidth;
    label.dataset.left = String(left);
    label.style.setProperty("--point-x", `${x}px`);
    label.style.setProperty("--point-y", `${y}px`);
  }
}

demoImage.addEventListener("load", updateExplodedLabels);
new ResizeObserver(updateExplodedLabels).observe(viewerStage);

function productUrl(file, extension) {
  if (typeof file !== "string" || !/^[a-z0-9][a-z0-9._-]*$/i.test(file) || !file.endsWith(extension)) {
    return null;
  }
  return new URL(file, productDirectory);
}

function loadPoster(key) {
  const file = productUrl(manifest.images?.[key], ".webp");
  if (!file) return null;
  if (!posters.has(key)) {
    const image = new Image();
    image.src = file.href;
    posters.set(key, image.decode().then(() => file.href, () => null));
  }
  return posters.get(key);
}

async function showPoster(key, revision) {
  const card = cards[key];
  const pending = loadPoster(key);
  if (pending && demoImage.complete && demoImage.naturalWidth && demoImage.src === productUrl(manifest.images[key], ".webp")?.href) {
    demoImage.alt = card.alt;
    demoImage.hidden = false;
    imageSource.hidden = true;
    updateExplodedLabels();
    return;
  }
  if (pending) {
    demoImage.hidden = true;
    imageSource.hidden = true;
    updateExplodedLabels();
  }
  const poster = pending ? await pending : null;
  if (revision !== imageRevision) return;

  if (poster) {
    demoImage.src = poster;
    demoImage.alt = card.alt;
    demoImage.hidden = false;
    imageSource.hidden = true;
  } else {
    demoImage.hidden = true;
    imageSource.textContent = "Image indisponible pour cette vue.";
    imageSource.hidden = false;
  }
  updateExplodedLabels();
}

function updatePlayButton() {
  if (cycleTimer || cycleFrame) playButton.textContent = "Mettre en pause";
  else if (cycleFinished) playButton.textContent = "Rejouer le cycle";
  else if (reducedMotion.matches && cycleStages.includes(currentCard)) playButton.textContent = "Étape suivante";
  else if (cyclePaused) playButton.textContent = "Reprendre le cycle";
  else playButton.textContent = "Lancer le cycle";
}

function modelPose(key) {
  const { views, cycle, clips } = manifest.model ?? {};
  const settings = cycleStages.includes(key)
    ? cycle?.[key] && { ...views?.mechanism, ...cycle[key] }
    : views?.[key] ?? (key === "assembled" ? {} : null);
  if (!settings) return null;
  let pose;
  if (settings.pose) {
    const clip = clips?.[settings.pose.clip];
    const time = clip?.markers?.[settings.pose.marker];
    if (typeof clip?.name !== "string" || !Number.isFinite(time)) return null;
    pose = { name: clip.name, time };
  }
  return { camera: settings.camera, hide: settings.hide ?? [], pose };
}

function showModel(key, settings) {
  if (!modelEnabled || !viewer) return false;
  if (settings) {
    try {
      modelSlot.hidden = false;
      viewer.show(settings, cards[key].alt);
      modelStatus.textContent = "Tournez la vue avec les flèches, la souris ou le doigt.";
      return true;
    } catch (error) {
      console.warn("Vue 3D SecuriDose indisponible.", error);
    }
  }
  modelStatus.textContent = "Image affichée pour cette vue.";
  return false;
}

function updateCard(key) {
  currentCard = key;
  viewerDock.dataset.mode = key;
  viewTitle.textContent = cards[key].title;
  viewDescription.textContent = cards[key].description;
  dropRoute.hidden = key !== "exploded" && key !== "mechanism";
  for (const button of viewButtons) button.setAttribute("aria-pressed", String(button.dataset.view === key));
  for (const button of cycleButtons) button.setAttribute("aria-pressed", String(button.dataset.cycle === key));
}

function showCard(key, settings = modelPose(key)) {
  const revision = ++imageRevision;
  updateCard(key);
  cancelAnimationFrame(explodeFrame);
  explodeTime = undefined;
  const viewingModel = showModel(key, settings);
  modelSlot.hidden = !viewingModel;
  zoomIn.hidden = zoomOut.hidden = !viewingModel;
  if (viewingModel) {
    demoImage.hidden = true;
    imageSource.hidden = true;
    updateExplodedLabels();
  } else {
    void showPoster(key, revision);
  }
  return viewingModel;
}

function transitionView(key) {
  const from = currentCard;
  const interruptedAt = explodeTime;
  const exploded = modelPose("exploded");
  const end = exploded?.pose?.time;
  const opening = key === "exploded" && from !== key;
  const closing = key === "assembled" && from === "exploded";
  if (!modelEnabled || reducedMotion.matches || !(opening || closing) || !(end > 0)) {
    showCard(key);
    return;
  }

  const start = interruptedAt ?? (opening ? 0 : end);
  const target = opening ? end : 0;
  if (!showCard(key, { ...exploded, pose: { ...exploded.pose, time: start } })) return;
  explodeTime = start;
  updateExplodedLabels();
  const started = performance.now();

  function advance(timestamp) {
    const distance = Math.min(Math.abs(target - start), Math.max(0, (timestamp - started) / 1000));
    explodeTime = start + Math.sign(target - start) * distance;
    viewer.seek(explodeTime);
    if (explodeTime !== target && distance < Math.abs(target - start)) {
      explodeFrame = requestAnimationFrame(advance);
    } else if (closing) {
      showCard("assembled");
    } else {
      explodeTime = undefined;
      updateExplodedLabels();
    }
  }

  explodeFrame = requestAnimationFrame(advance);
}

function stopCycleClock() {
  clearTimeout(cycleTimer);
  cancelAnimationFrame(cycleFrame);
  cycleTimer = undefined;
  cycleFrame = undefined;
}

function interruptCycle() {
  if (cycleTimer || cycleFrame) cyclePaused = true;
  stopCycleClock();
  cycleTimeline = undefined;
  updatePlayButton();
}

function selectView(key) {
  stopCycleClock();
  cycleTimeline = undefined;
  cyclePaused = false;
  cycleFinished = key === cycleStages.at(-1);
  transitionView(key);
  updatePlayButton();
}

function finishCycle() {
  stopCycleClock();
  cycleTimeline = undefined;
  cycleFinished = true;
  updatePlayButton();
}

function scheduleNextStage() {
  cycleTimer = setTimeout(() => {
    const index = cycleStages.indexOf(currentCard) + 1;
    showCard(cycleStages[index]);
    if (index === cycleStages.length - 1) finishCycle();
    else scheduleNextStage();
  }, 2700);
}

function prepareModelCycle() {
  if (!modelEnabled || !viewer) return false;
  const settings = cycleStages.map(modelPose);
  const name = settings[0]?.pose?.name;
  if (!name || settings.some(state => state?.pose?.name !== name)) return false;
  const markers = settings.map(state => state.pose.time);
  const { phaseStarts, pressCloseUp } = manifest.model?.clips?.dispense ?? {};
  const starts = phaseStarts ? cycleStages.map(key => phaseStarts[key]) : markers;
  const duration = viewer.duration(name);
  if (!(markers[0] >= 0 && markers[0] < markers[1] && markers[1] < markers[2] && markers[2] <= duration + .001)) {
    return false;
  }
  if (!starts.every((time, index) => Number.isFinite(time) && time >= 0 && time <= markers[index]
    && (index === 0 || time > starts[index - 1]))) return false;
  const index = cyclePaused ? Math.max(0, cycleStages.indexOf(currentCard)) : 0;
  const time = index ? markers[index] : 0;
  const framing = modelPose("mechanism") ?? settings[0];
  if (!showCard(cycleStages[index], { ...framing, pose: { name, time } })) return false;
  const [detailStart, detailEnd] = pressCloseUp ?? [];
  const detail = Number.isFinite(detailStart) && detailStart < detailEnd
    && detailEnd <= duration && settings[1].camera
    ? { start: detailStart, end: detailEnd, camera: settings[1].camera }
    : null;
  cycleTimeline = { starts, duration, time, detail, wideCamera: framing.camera, lookingClose: false };
  return true;
}

function playModelCycle() {
  const { starts, duration, detail, wideCamera } = cycleTimeline;
  const started = performance.now() - cycleTimeline.time * 1000;

  function advance(timestamp) {
    const time = Math.min(duration, Math.max(cycleTimeline.time, (timestamp - started) / 1000));
    cycleTimeline.time = time;
    const lookingClose = detail !== null && time >= detail.start && time < detail.end;
    if (lookingClose !== cycleTimeline.lookingClose) {
      viewer.frame(lookingClose ? detail.camera : wideCamera);
      cycleTimeline.lookingClose = lookingClose;
    }
    viewer.seek(time);
    const index = Math.max(0, starts.findLastIndex(start => start <= time));
    const key = cycleStages[index];
    if (key !== currentCard) {
      updateCard(key);
      viewer.describe(cards[key].alt);
    }
    if (time >= duration) finishCycle();
    else cycleFrame = requestAnimationFrame(advance);
  }

  cycleFrame = requestAnimationFrame(advance);
}

for (const button of viewButtons) {
  button.addEventListener("click", () => selectView(button.dataset.view));
  button.disabled = false;
}
for (const button of cycleButtons) {
  button.addEventListener("click", () => selectView(button.dataset.cycle));
  button.disabled = false;
}

for (const link of document.querySelectorAll('a[href="#demonstration"]')) {
  link.addEventListener("click", event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    requestAnimationFrame(() => viewButtons[0].focus({ preventScroll: true }));
  });
}

playButton.addEventListener("click", () => {
  if (cycleTimer || cycleFrame) {
    stopCycleClock();
    cyclePaused = true;
  } else if (reducedMotion.matches) {
    const index = cycleFinished ? 0 : cycleStages.indexOf(currentCard) + 1;
    selectView(cycleStages[index]);
  } else {
    cycleFinished = false;
    if (cycleTimeline || prepareModelCycle()) {
      playModelCycle();
    } else {
      if (!cyclePaused) showCard(cycleStages[0]);
      scheduleNextStage();
    }
    cyclePaused = false;
  }
  updatePlayButton();
});
playButton.disabled = false;

reducedMotion.addEventListener("change", () => {
  if (reducedMotion.matches) {
    interruptCycle();
    showCard(currentCard);
  }
  updatePlayButton();
});

function modelLost(restoreFocus) {
  interruptCycle();
  modelEnabled = false;
  viewer = undefined;
  modelButton.textContent = "Activer la 3D";
  modelStatus.textContent = "Vue 3D interrompue. Les images restent disponibles.";
  showCard(currentCard);
  if (restoreFocus) modelButton.focus({ preventScroll: true });
}

modelButton.addEventListener("click", async () => {
  if (modelLoading) return;
  if (modelEnabled) {
    interruptCycle();
    modelEnabled = false;
    modelButton.textContent = "Activer la 3D";
    modelStatus.textContent = "";
    showCard(currentCard);
    return;
  }

  const url = productUrl(manifest.model?.file, ".glb");
  if (!url) return;
  if (!viewer) {
    modelLoading = true;
    modelButton.setAttribute("aria-disabled", "true");
    modelStatus.textContent = "Chargement de la vue 3D…";
    try {
      const { createViewer } = await import("./viewer.js");
      viewer = await createViewer(modelSlot, url, modelLost, updateExplodedLabels);
    } catch (error) {
      console.warn("Impossible de charger la 3D SecuriDose.", error);
      modelStatus.textContent = "Vue 3D indisponible. Les images restent disponibles.";
      return;
    } finally {
      modelLoading = false;
      modelButton.removeAttribute("aria-disabled");
    }
  }
  interruptCycle();
  modelEnabled = true;
  modelButton.textContent = "Revenir aux images";
  showCard(currentCard);
});
zoomIn.addEventListener("click", () => viewer?.zoom(.82));
zoomOut.addEventListener("click", () => viewer?.zoom(1.22));

async function initializeProduct() {
  try {
    const response = await fetch(new URL("manifest.json", productDirectory));
    if (!response.ok) return;
    const config = await response.json();
    if (config?.version !== 1) return;
    manifest = config;
  } catch {
    return;
  }
  if (productUrl(manifest.model?.file, ".glb")) modelButton.hidden = false;
  showCard(currentCard);
}

initializeProduct();
