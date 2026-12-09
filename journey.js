const lessons = [...document.querySelectorAll("[data-lesson]")];
const steps = [...document.querySelectorAll("[data-step]")];
const bar = document.querySelector("#lesson-progress");
const count = document.querySelector("#lesson-count");
const back = document.querySelector("#lesson-back");
const next = document.querySelector("#lesson-next");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
let selected = 0;

function showLesson(id, moveFocus = false) {
  const match = lessons.findIndex(lesson => lesson.id === id);
  selected = Math.max(0, match);
  for (const [i, lesson] of lessons.entries()) lesson.hidden = i !== selected;
  for (const [i, step] of steps.entries()) {
    if (i === selected) step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
  }
  bar.value = selected + 1;
  count.textContent = `Étape ${selected + 1} sur ${lessons.length}`;
  back.disabled = selected === 0;
  next.disabled = selected === lessons.length - 1;
  if (moveFocus) {
    lessons[selected].scrollIntoView({ block: "start" });
    lessons[selected].querySelector("h2").focus({ preventScroll: true });
  }
}

function navigate(index) {
  const { id } = lessons[index];
  if (window.location.hash !== `#${id}`) window.history.pushState(null, "", `#${id}`);
  showLesson(id, true);
}

for (const [index, step] of steps.entries()) step.addEventListener("click", event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
  event.preventDefault();
  navigate(index);
});
window.addEventListener("hashchange", () => showLesson(window.location.hash.slice(1), true));
back.addEventListener("click", () => navigate(selected - 1));
next.addEventListener("click", () => navigate(selected + 1));
document.querySelector("#lesson-controls").hidden = false;
document.querySelector("#lesson-meter").hidden = false;
showLesson(window.location.hash.slice(1));

for (const activity of document.querySelectorAll("[data-checks]")) {
  const items = [...activity.querySelectorAll("button")];
  const status = activity.querySelector("[role=status]");
  for (const item of items) item.addEventListener("click", () => {
    item.setAttribute("aria-pressed", String(item.getAttribute("aria-pressed") !== "true"));
    const complete = items.filter(button => button.getAttribute("aria-pressed") === "true").length;
    status.textContent = complete === items.length
      ? "Vérifications de préparation complètes dans la simulation."
      : `${complete} vérification${complete > 1 ? "s" : ""} sur ${items.length}.`;
  });
}

for (const activity of document.querySelectorAll("[data-pro]")) {
  const button = activity.querySelector("[data-confirm]");
  button.addEventListener("click", () => {
    button.textContent = "Champs confirmés";
    button.disabled = true;
    activity.querySelector("[role=status]").textContent = "Les paramètres fictifs sont prêts pour l’exercice de transfert.";
  });
}

for (const activity of document.querySelectorAll("[data-nfc]")) {
  const button = activity.querySelector("[data-nfc-action]");
  const reset = activity.querySelector("[data-nfc-reset]");
  const path = activity.querySelector(".transfer");
  const readback = activity.querySelector("[data-readback]");
  const status = activity.querySelector("[role=status]");
  let state = 0, sendTimer, receivedTimer;
  function received() {
    path.dataset.advance = "2";
    status.textContent = "Transfert simulé terminé. Relisez les paramètres reçus.";
    button.textContent = "Relire les paramètres";
    button.disabled = false;
    state = 1;
  }
  button.addEventListener("click", () => {
    if (state === 0) {
      button.disabled = true;
      status.textContent = "Ordinateur, station NFC, boîtier…";
      if (reduced.matches) received();
      else {
        sendTimer = setTimeout(() => { path.dataset.advance = "1"; }, 330);
        receivedTimer = setTimeout(received, 920);
      }
    } else if (state === 1) {
      readback.hidden = false;
      status.textContent = "La lecture de retour correspond aux paramètres émis.";
      button.textContent = "Confirmer le verrouillage";
      state = 2;
    } else if (state === 2) {
      button.textContent = "Boîtier verrouillé";
      button.disabled = true;
      status.textContent = "Exercice terminé. Le boîtier factice est verrouillé après la vérification.";
      state = 3;
    }
  });
  reset.addEventListener("click", () => {
    clearTimeout(sendTimer);
    clearTimeout(receivedTimer);
    state = 0;
    path.dataset.advance = "0";
    readback.hidden = true;
    status.textContent = "Boîtier factice SEC-01.";
    button.textContent = "Simuler le transfert NFC";
    button.disabled = false;
  });
}

const information = {
  clock: "L’écran indique l’heure de la prochaine prise programmée par le pharmacien.",
  battery: "L’écran indique le niveau de la batterie rechargeable.",
  ready: "Le voyant vert indique qu’une unité est disponible.",
  tray: "L’unité factice se récupère dans le godet du tiroir en façade.",
  alert: "Rouge clignotant et alarme sonore signalent un forçage ou une anomalie.",
  solar: "Le panneau fournit un appoint à la batterie quand il reçoit de la lumière.",
  "battery-charge": "La batterie rechargeable est conçue pour la recharge conventionnelle.",
};

for (const activity of document.querySelectorAll("[data-points]")) {
  const pointButtons = [...activity.querySelectorAll("[data-point]")];
  const status = activity.querySelector("[role=status]");
  const illustration = activity.querySelector("[data-product-hotspots]");
  const image = illustration.querySelector("img");
  const pins = [...illustration.querySelectorAll(".hotspot")];

  // Les coordonnées suivent l'image contenue, y compris si le cadre change de format.
  function positionPins() {
    const { clientWidth: width, clientHeight: height } = illustration;
    const imageWidth = Math.min(width, height * 800 / 560) * 1.12;
    const imageHeight = imageWidth * 560 / 800;
    for (const pin of pins) {
      pin.style.setProperty("--x", `${(width - imageWidth) / 2 + Number(pin.dataset.x) * imageWidth}px`);
      pin.style.setProperty("--y", `${(height - imageHeight) / 2 + Number(pin.dataset.y) * imageHeight}px`);
    }
  }
  new ResizeObserver(positionPins).observe(illustration);
  image.addEventListener("load", positionPins);
  for (const button of pointButtons) button.addEventListener("click", () => {
    const point = button.dataset.point;
    for (const control of pointButtons) control.setAttribute("aria-pressed", String(control.dataset.point === point));
    status.textContent = information[point];
  });

  activity.querySelector("[data-sound]")?.addEventListener("click", async () => {
    try {
      const audio = new AudioContext();
      await audio.resume();
      const tone = audio.createOscillator(), volume = audio.createGain();
      tone.connect(volume).connect(audio.destination);
      tone.frequency.value = 620;
      for (const offset of [0, .32]) {
        volume.gain.setValueAtTime(.045, audio.currentTime + offset);
        volume.gain.exponentialRampToValueAtTime(.001, audio.currentTime + offset + .16);
      }
      tone.start();
      tone.stop(audio.currentTime + .5);
      tone.onended = () => { void audio.close(); };
      status.textContent = "Signal sonore simulé. Le voyant rouge clignotant accompagne l’alarme.";
    } catch {
      status.textContent = "L’anomalie est signalée par un voyant rouge clignotant et une alarme sonore.";
    }
  });
}

for (const activity of document.querySelectorAll("[data-return]")) {
  const button = activity.querySelector("[data-return-action]");
  const path = activity.querySelector(".path-return");
  const status = activity.querySelector("[role=status]");
  button.addEventListener("click", () => {
    const done = path.toggleAttribute("data-done");
    activity.toggleAttribute("data-arrived", done);
    button.textContent = done ? "Rejouer le retour" : "Simuler le retour";
    status.textContent = done ? "Retour enregistré en officine dans la simulation." : "";
  });
}

const visualLessons = document.querySelectorAll("[data-install], [data-user-cycle]");
if (visualLessons.length) void import("./lessons-3d.js").then(({ attachLessons }) => attachLessons(reduced));
