// Everything runs client-side: packs are static data (manifest.json + images),
// fetched directly, with round selection and grading done here in JS. No
// backend — this is what lets flagz deploy as a free static site anywhere
// (a HF Static Space included), not just behind a paid Docker host.

const PALETTE_BUCKETS = [
  [0, 0, 0],
  [255, 255, 255],
  [128, 128, 128],
  [206, 17, 38],
  [255, 140, 0],
  [252, 209, 22],
  [0, 122, 61],
  [0, 82, 180],
  [0, 174, 239],
  [102, 45, 145],
  [232, 62, 140],
  [101, 67, 33],
];

const DUPLICATE_DISTANCE_EPSILON = 0.05;
const NEIGHBORHOOD_SIZE_FACTOR = 4;
const MIN_NEIGHBORHOOD_SIZE = 12;
const NUM_CHOICES = 4;

function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function sqDist(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

function nearestBucket(rgb) {
  let best = 0;
  let bestDist = Infinity;
  PALETTE_BUCKETS.forEach((bucket, i) => {
    const d = sqDist(rgb, bucket);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

function colorHistogram(colors) {
  const histogram = new Array(PALETTE_BUCKETS.length).fill(0);
  for (const c of colors) histogram[nearestBucket(hexToRgb(c.hex))] += c.ratio;
  return histogram;
}

function histogramDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum);
}

function normalizeAnswer(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function sampleWithoutReplacement(arr, n) {
  const copy = arr.slice();
  const out = [];
  for (let i = 0; i < n && copy.length > 0; i++) {
    const idx = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

function pickDistractors(items, answer, needed, histograms) {
  const answerHist = histograms.get(answer.id);
  const scored = items
    .filter((item) => item.id !== answer.id)
    .map((item) => [histogramDistance(answerHist, histograms.get(item.id)), item]);

  const distinct = scored.filter(([dist]) => dist > DUPLICATE_DISTANCE_EPSILON);
  const pool = distinct.length >= needed ? distinct : scored;
  pool.sort((a, b) => a[0] - b[0]);

  const shortlistSize = Math.min(pool.length, Math.max(needed * NEIGHBORHOOD_SIZE_FACTOR, MIN_NEIGHBORHOOD_SIZE));
  return sampleWithoutReplacement(pool.slice(0, shortlistSize), needed).map(([, item]) => item);
}

const state = {
  packId: null,
  pack: null,
  histograms: null,
  round: null,
  theme: localStorage.getItem("flagz.theme") || "dark",
  mode: localStorage.getItem("flagz.mode") || "choices",
  streak: Number(sessionStorage.getItem("flagz.streak") || 0),
  best: Number(sessionStorage.getItem("flagz.best") || 0),
};

const els = {
  packSelect: document.getElementById("pack-select"),
  streak: document.getElementById("streak"),
  best: document.getElementById("best-streak"),
  choices: document.getElementById("choices"),
  feedback: document.getElementById("feedback"),
  reveal: document.getElementById("reveal"),
  nextBtn: document.getElementById("next-btn"),
  settingsBtn: document.getElementById("settings-btn"),
  settingsPanel: document.getElementById("settings-panel"),
};

let chart;

function imageUrl(image) {
  return `/data/packs/${state.packId}/images/${image}`;
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  document.querySelector(`#theme-field input[value="${state.theme}"]`).checked = true;
}

function applyModeRadio() {
  document.querySelector(`#mode-field input[value="${state.mode}"]`).checked = true;
}

function persistScore() {
  sessionStorage.setItem("flagz.streak", String(state.streak));
  sessionStorage.setItem("flagz.best", String(state.best));
  els.streak.textContent = state.streak;
  els.best.textContent = state.best;
}

async function loadPacks() {
  const res = await fetch("/data/packs/index.json");
  const packs = await res.json();
  els.packSelect.innerHTML = packs
    .map((p) => `<option value="${p.id}">${p.label} (${p.item_count})</option>`)
    .join("");
  if (packs[0]) await selectPack(packs[0].id);
}

async function selectPack(packId) {
  state.packId = packId;
  const res = await fetch(`/data/packs/${packId}/manifest.json`);
  state.pack = await res.json();
  state.histograms = new Map(state.pack.items.map((item) => [item.id, colorHistogram(item.colors)]));
  persistScore();
  nextRound();
}

function nextRound() {
  els.feedback.textContent = "";
  els.feedback.className = "feedback";
  els.reveal.innerHTML = "";
  els.reveal.classList.add("hidden");
  els.nextBtn.classList.add("hidden");

  const items = state.pack.items;
  const answer = items[Math.floor(Math.random() * items.length)];

  if (state.mode === "text") {
    state.round = { answer };
    renderChart(answer.colors);
    renderTextInput();
  } else {
    const distractors = pickDistractors(items, answer, NUM_CHOICES - 1, state.histograms);
    const choices = [...distractors, answer].sort(() => Math.random() - 0.5);
    state.round = { answer, choices };
    renderChart(answer.colors);
    renderChoices(choices);
  }
}

function renderChart(colors) {
  const data = {
    labels: colors.map((c) => c.hex),
    datasets: [
      {
        data: colors.map((c) => c.ratio),
        backgroundColor: colors.map((c) => c.hex),
        borderColor: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
        borderWidth: 2,
      },
    ],
  };
  if (chart) {
    chart.data = data;
    chart.update();
  } else {
    chart = new Chart(document.getElementById("pie"), {
      type: "pie",
      data,
      options: {
        aspectRatio: 1,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
      },
    });
  }
}

function renderChoices(choices) {
  els.choices.innerHTML = "";
  els.choices.className = "choices";
  for (const choice of choices) {
    const card = document.createElement("button");
    card.className = "choice-card";
    card.dataset.itemId = choice.id;

    const label = document.createElement("span");
    label.textContent = choice.name;

    card.append(label);
    card.addEventListener("click", () => submitGuess(choice.id, null));
    els.choices.appendChild(card);
  }
}

function renderTextInput() {
  els.choices.innerHTML = "";
  els.choices.className = "text-guess";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "Country name...";
  input.autocomplete = "off";
  input.autofocus = true;

  const btn = document.createElement("button");
  btn.textContent = "Guess";

  const submit = () => {
    if (!input.value.trim()) return;
    submitGuess(null, input.value.trim());
  };
  btn.addEventListener("click", submit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submit();
  });

  els.choices.appendChild(input);
  els.choices.appendChild(btn);
  input.focus();
}

function revealCard(item, { isCorrect, isWrong }) {
  const card = document.createElement("div");
  card.className = "reveal-card";
  if (isCorrect) card.classList.add("correct");
  else if (isWrong) card.classList.add("wrong");

  const img = document.createElement("img");
  img.src = imageUrl(item.image);
  img.alt = item.name;

  const label = document.createElement("span");
  label.textContent = item.name;

  card.append(img, label);
  return card;
}

function revealChoiceCards(correctId, pickedId) {
  for (const card of els.choices.querySelectorAll(".choice-card")) {
    const choice = state.round.choices.find((c) => c.id === card.dataset.itemId);

    const img = document.createElement("img");
    img.src = imageUrl(choice.image);
    img.alt = choice.name;
    card.prepend(img);

    if (choice.id === correctId) card.classList.add("correct");
    else if (choice.id === pickedId) card.classList.add("wrong");
  }
}

function submitGuess(pickedId, textValue) {
  for (const el of els.choices.querySelectorAll("button, input")) el.disabled = true;

  const answer = state.round.answer;
  const correct =
    pickedId !== null ? pickedId === answer.id : normalizeAnswer(textValue) === normalizeAnswer(answer.name);

  if (correct) {
    state.streak += 1;
    els.feedback.textContent = "Correct !";
    els.feedback.className = "feedback correct";
  } else {
    state.streak = 0;
    els.feedback.textContent = `Raté — c'était ${answer.name}`;
    els.feedback.className = "feedback wrong";
  }

  state.best = Math.max(state.best, state.streak);
  persistScore();

  if (pickedId !== null) {
    revealChoiceCards(answer.id, pickedId);
  } else {
    els.reveal.innerHTML = "";
    els.reveal.appendChild(revealCard(answer, { isCorrect: correct, isWrong: !correct }));
    els.reveal.classList.remove("hidden");
  }
  els.nextBtn.classList.remove("hidden");
}

els.packSelect.addEventListener("change", (e) => selectPack(e.target.value));

els.nextBtn.addEventListener("click", nextRound);

els.settingsBtn.addEventListener("click", () => {
  const isHidden = els.settingsPanel.classList.toggle("hidden");
  els.settingsBtn.setAttribute("aria-expanded", String(!isHidden));
});

document.querySelectorAll('#theme-field input[name="theme"]').forEach((radio) => {
  radio.addEventListener("change", (e) => {
    state.theme = e.target.value;
    localStorage.setItem("flagz.theme", state.theme);
    applyTheme();
    if (chart) renderChart(state.round.answer.colors);
  });
});

document.querySelectorAll('#mode-field input[name="mode"]').forEach((radio) => {
  radio.addEventListener("change", (e) => {
    state.mode = e.target.value;
    localStorage.setItem("flagz.mode", state.mode);
    nextRound();
  });
});

applyTheme();
applyModeRadio();
persistScore();
loadPacks();
