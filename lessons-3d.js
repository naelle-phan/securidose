const assetRoot = new URL("./assets/product/", import.meta.url);
let configPromise;

function mountLesson(mount, image, button, status, draw) {
  let viewer, config, enabled = false;
  const lost = () => {
    viewer = undefined;
    enabled = false;
    mount.hidden = true;
    image.hidden = false;
    button.textContent = "Réessayer la 3D";
    draw();
    status.textContent = "La démonstration reste accessible en images.";
  };
  button.addEventListener("click", async () => {
    if (enabled) {
      enabled = false;
      mount.hidden = true;
      image.hidden = false;
      button.textContent = "Voir en 3D";
      draw();
      return;
    }
    button.disabled = true;
    status.textContent = "Chargement de la vue 3D…";
    try {
      configPromise ??= fetch(new URL("manifest.json", assetRoot)).then(response => {
        if (!response.ok) throw new Error("Manifeste indisponible");
        return response.json();
      });
      config = await configPromise;
      const { createViewer } = await import("./viewer.js");
      viewer ??= await createViewer(mount, new URL(config.model.file, assetRoot), lost, undefined, { passive: true });
      enabled = true;
      mount.hidden = false;
      image.hidden = true;
      button.textContent = "Revenir aux images";
      draw();
    } catch {
      configPromise = undefined;
      lost();
    } finally {
      button.disabled = false;
    }
  });
  return { get viewer() { return enabled ? viewer : undefined; }, get config() { return config; } };
}

function install(activity, reduced) {
  const img = activity.querySelector("[data-install-poster]");
  const mount = activity.querySelector(".install-model");
  const button = activity.querySelector("[data-install-action]");
  const status = activity.querySelector("[role=status]");
  const messages = ["Boîtier fermé.", "Accès ouvert. Orientez l’opercule vers le bas.",
    "Plaquette insérée à plat. Le trajet d’éjection reste dégagé."];
  let step = 0, flight;
  const model = mountLesson(mount, img, activity.querySelector("[data-install-3d]"), status, update);
  const camera = { position: [.205, .29, .41], target: [0, .092, .035] };

  function pose(open, seated) {
    const cap = [0, .066 * open, -.083 * open];
    const blister = [0, .013 * open * (1 - seated), .102 * open * (1 - seated)];
    model.viewer.sequence({ camera: open ? camera : model.config.model.views.assembled.camera,
      cut: ["XYModule"], opacity: .8 * open, moves: { ShellUpper: cap, DummyBlister: blister } });
  }

  function update() {
    cancelAnimationFrame(flight);
    status.textContent = messages[step];
    button.textContent = ["Ouvrir l’accès", "Insérer la plaquette", "Plaquette en place"][step];
    button.disabled = step === 2;
    img.src = new URL(["assembled.webp", "install-open.webp", "install-seated.webp"][step], assetRoot);
    img.alt = messages[step];
    if (model.viewer) {
      model.viewer.describe(messages[step]);
      pose(Number(step > 0), Number(step === 2));
    }
  }

  button.addEventListener("click", () => {
    step += 1;
    update();
    if (!model.viewer || reduced.matches) return;
    const began = performance.now();
    function glide(now) {
      if (!model.viewer) return;
      const fraction = Math.min(1, (now - began) / 720);
      const smooth = fraction * fraction * (3 - 2 * fraction);
      pose(step === 1 ? smooth : 1, step === 2 ? smooth : 0);
      if (fraction < 1) flight = requestAnimationFrame(glide);
    }
    flight = requestAnimationFrame(glide);
  });
  activity.querySelector("[data-install-reset]").addEventListener("click", () => {
    step = 0;
    update();
  });
}

function distribution(activity, reduced) {
  const img = activity.querySelector("[data-user-poster]");
  const mount = activity.querySelector(".learner-model");
  const play = activity.querySelector("[data-user-play]");
  const take = activity.querySelector("[data-user-collect]");
  const status = activity.querySelector("[role=status]");
  const keys = [null, "align", "press", "collect"];
  const messages = ["Une seule unité sort à chaque cycle.", "Le piston se place sur l’alvéole.",
    "L’appui expulse une unité factice.", "Une unité est accessible dans le godet."];
  const images = ["assembled.webp", "cycle-align.webp", "cycle-press.webp", "cycle-collect.webp"];
  let step = 0, flight, complete = false;
  const model = mountLesson(mount, img, activity.querySelector("[data-user-3d]"), status, update);

  function update() {
    cancelAnimationFrame(flight);
    img.src = new URL(images[step], assetRoot);
    img.alt = messages[step];
    status.textContent = step === 0 && complete ? "Retrait confirmé dans la simulation." : messages[step];
    play.textContent = step ? "Étape suivante" : complete ? "Rejouer la distribution" : "Observer la distribution";
    play.disabled = step === 3;
    take.disabled = step !== 3;
    if (!model.viewer) return;
    model.viewer.describe(status.textContent);
    const { clips, views, cycle } = model.config.model;
    if (step === 0) model.viewer.sequence({ camera: views.assembled.camera });
    else model.viewer.sequence({ name: clips.dispense.name, time: clips.dispense.markers[keys[step]],
      camera: cycle[keys[step]].camera ?? views.mechanism.camera, cut: views.mechanism.hide, opacity: 1 });
  }

  play.addEventListener("click", () => {
    if (step || reduced.matches || !model.viewer) {
      step += 1;
      update();
      return;
    }

    const { clips, views } = model.config.model;
    const duration = model.viewer.duration(clips.dispense.name);
    const started = performance.now();
    play.textContent = "Distribution simulée…";
    play.disabled = true;
    function run(now) {
      if (!model.viewer) return;
      const time = Math.min(duration, (now - started) / 1000);
      const phase = time < clips.dispense.phaseStarts.press ? 1 : time < clips.dispense.phaseStarts.collect ? 2 : 3;
      if (phase !== step) {
        step = phase;
        status.textContent = phase === 3 ? "Le tiroir s’ouvre pour la récupération." : messages[step];
        model.viewer.describe(status.textContent);
      }
      model.viewer.sequence({ name: clips.dispense.name, time, camera: views.mechanism.camera,
        cut: views.mechanism.hide, opacity: 1 });
      if (time < duration) flight = requestAnimationFrame(run);
      else update();
    }
    flight = requestAnimationFrame(run);
  });

  reduced.addEventListener("change", () => {
    if (reduced.matches) update();
  });
  take.addEventListener("click", () => {
    if (step !== 3) return;
    complete = true;
    step = 0;
    update();
  });
}

export function attachLessons(reduced) {
  for (const activity of document.querySelectorAll("[data-install]")) install(activity, reduced);
  for (const activity of document.querySelectorAll("[data-user-cycle]")) distribution(activity, reduced);
}
