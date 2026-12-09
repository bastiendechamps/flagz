// flagz: guess the country from a pie chart of its flag's colors.
// Fully static: flags.json is built offline by scripts/build_flags.py.

const MAX_SLICES = 7;
const NUM_CHOICES = 4;

// Coarse color buckets, used only to find distractors with a similar palette.
const BUCKETS = [
  [0, 0, 0], [255, 255, 255], [128, 128, 128], [206, 17, 38], [255, 140, 0], [252, 209, 22],
  [0, 122, 61], [0, 82, 180], [0, 174, 239], [102, 45, 145], [232, 62, 140], [101, 67, 33],
];
const SAME_PALETTE_EPSILON = 0.05; // closer than this: indistinguishable pies (e.g. Ireland / Côte d'Ivoire)
const SHORTLIST = 12; // distractors are drawn from the N most similar flags

const STRINGS = {
  en: {
    title: "flagz — guess the flag from its colors",
    intro: "Each slice is one of the flag's colors, sized by how much of the flag it covers.",
    streak: "streak",
    best: "best",
    language: "Language",
    pie: "Flag colors",
    correct: "Correct!",
    wrong: (name) => `Nope — it was ${name}.`,
    next: "Next flag",
    coffee: "Buy me a coffee",
    flagOf: (name) => `Flag of ${name}`,
    credits: 'Flags from <a href="https://flagcdn.com">flagcdn</a> (Wikimedia Commons).',
  },
  fr: {
    title: "flagz — devine le drapeau à partir de ses couleurs",
    intro: "Chaque part est une couleur du drapeau, proportionnelle à la surface qu'elle occupe.",
    streak: "série",
    best: "record",
    language: "Langue",
    pie: "Couleurs du drapeau",
    correct: "Bravo !",
    wrong: (name) => `Raté — c'était ${name}.`,
    next: "Drapeau suivant",
    coffee: "Offrez-moi un café",
    flagOf: (name) => `Drapeau : ${name}`,
    credits: 'Drapeaux : <a href="https://flagcdn.com">flagcdn</a> (Wikimedia Commons).',
  },
};

const $ = (id) => document.getElementById(id);
const els = {
  pie: $("pie"), answer: $("answer"), feedback: $("feedback"), next: $("next"),
  streak: $("streak"), best: $("best"), langBtn: $("lang-btn"), langMenu: $("lang-menu"),
  tip: $("tip"),
};

function initialLang() {
  const saved = localStorage.getItem("flagz.lang");
  if (saved in STRINGS) return saved;
  return navigator.language?.toLowerCase().startsWith("fr") ? "fr" : "en";
}

const state = {
  flags: [],
  hist: new Map(),
  round: null,
  lang: initialLang(),
  streak: 0,
  best: Number(localStorage.getItem("flagz.best") || 0),
  recent: [],
};

const t = (key, ...args) => {
  const s = STRINGS[state.lang][key];
  return typeof s === "function" ? s(...args) : s;
};
const nameOf = (flag) => flag.names[state.lang];

// ---------- helpers ----------

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function histogram(colors) {
  const h = new Array(BUCKETS.length).fill(0);
  for (const { hex, ratio } of colors) {
    const rgb = hexToRgb(hex);
    let best = 0, bestD = Infinity;
    BUCKETS.forEach((b, i) => {
      const d = (rgb[0] - b[0]) ** 2 + (rgb[1] - b[1]) ** 2 + (rgb[2] - b[2]) ** 2;
      if (d < bestD) [best, bestD] = [i, d];
    });
    h[best] += ratio;
  }
  return h;
}

const histDistance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const flagUrl = (flag) => `flags/${flag.id}.png`;

// ---------- game ----------

function pickAnswer() {
  const pool = state.flags.filter((f) => !state.recent.includes(f.id));
  const answer = pool[Math.floor(Math.random() * pool.length)];
  state.recent = [answer.id, ...state.recent].slice(0, Math.floor(state.flags.length / 2));
  return answer;
}

function pickDistractors(answer, n) {
  const ref = state.hist.get(answer.id);
  const scored = state.flags
    .filter((f) => f.id !== answer.id)
    .map((f) => [histDistance(ref, state.hist.get(f.id)), f])
    .filter(([d]) => d > SAME_PALETTE_EPSILON)
    .sort((a, b) => a[0] - b[0]);
  return shuffle(scored.slice(0, SHORTLIST)).slice(0, n).map(([, f]) => f);
}

function nextRound() {
  hideTip();
  const answer = pickAnswer();
  const choices = shuffle([answer, ...pickDistractors(answer, NUM_CHOICES - 1)]);
  state.round = { answer, choices, done: false, correct: null, pickedId: null };
  drawPie(answer.colors);
  renderRound();
}

// Renders the current round from state (also used when the language changes).
function renderRound() {
  const { answer, choices, done, correct, pickedId } = state.round;
  els.feedback.textContent = done ? (correct ? t("correct") : t("wrong", nameOf(answer))) : "";
  els.feedback.className = `feedback ${done ? (correct ? "good" : "bad") : ""}`;
  els.next.hidden = !done;

  if (done) {
    els.answer.replaceChildren(
      ...choices.map((f) => flagCard(f, f.id === answer.id ? "good" : f.id === pickedId ? "bad" : "")),
    );
  } else {
    els.answer.replaceChildren(...choices.map(choiceButton));
  }
}

function drawPie(colors) {
  const slices = colors.slice(0, MAX_SLICES);
  const total = slices.reduce((s, c) => s + c.ratio, 0);
  const ns = "http://www.w3.org/2000/svg";
  els.pie.replaceChildren();

  let angle = -Math.PI / 2;
  for (const { hex, ratio } of slices) {
    const frac = ratio / total;
    let el;
    if (frac > 0.9999) {
      el = document.createElementNS(ns, "circle");
      el.setAttribute("r", "1");
    } else {
      const end = angle + frac * 2 * Math.PI;
      const large = frac > 0.5 ? 1 : 0;
      el = document.createElementNS(ns, "path");
      el.setAttribute(
        "d",
        `M0 0L${Math.cos(angle)} ${Math.sin(angle)}A1 1 0 ${large} 1 ${Math.cos(end)} ${Math.sin(end)}Z`,
      );
      angle = end;
    }
    el.setAttribute("fill", hex);
    el.classList.add("slice");
    el.dataset.pct = `${(frac * 100).toFixed(1)}%`;
    els.pie.append(el);
  }
  const ring = document.createElementNS(ns, "circle");
  ring.setAttribute("r", "1");
  ring.classList.add("ring");
  els.pie.append(ring);
}

function choiceButton(flag, i) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "card";
  btn.innerHTML = `<kbd>${i + 1}</kbd><span></span>`;
  btn.querySelector("span").textContent = nameOf(flag);
  btn.addEventListener("click", () => guess(flag.id));
  return btn;
}

function flagCard(flag, cls) {
  const card = document.createElement("div");
  card.className = `card ${cls}`;
  const img = document.createElement("img");
  img.src = flagUrl(flag);
  img.alt = t("flagOf", nameOf(flag));
  const name = document.createElement("span");
  name.textContent = nameOf(flag);
  card.append(img, name);
  return card;
}

function guess(pickedId) {
  if (state.round.done) return;
  const correct = pickedId === state.round.answer.id;
  Object.assign(state.round, { done: true, correct, pickedId });

  state.streak = correct ? state.streak + 1 : 0;
  if (state.streak > state.best) {
    state.best = state.streak;
    localStorage.setItem("flagz.best", String(state.best));
  }
  updateScore();
  renderRound();
  els.next.focus();
}

function updateScore() {
  els.streak.textContent = state.streak;
  els.best.textContent = state.best;
}

// Instant percentage tooltip (the native <title> tooltip waits ~1s).
function showTip(e) {
  const slice = e.target.closest(".slice");
  if (!slice) return hideTip();
  els.tip.textContent = slice.dataset.pct;
  els.tip.style.left = `${e.clientX}px`;
  els.tip.style.top = `${e.clientY}px`;
  els.tip.hidden = false;
}
const hideTip = () => (els.tip.hidden = true);
els.pie.addEventListener("pointermove", showTip);
els.pie.addEventListener("pointerdown", showTip); // touch
els.pie.addEventListener("pointerleave", hideTip);

// ---------- language ----------

function applyLang() {
  document.documentElement.lang = state.lang;
  document.title = t("title");
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-html]").forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
  document.querySelectorAll("[data-i18n-label]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nLabel)));

  const current = els.langMenu.querySelector(`[data-lang="${state.lang}"]`);
  els.langMenu.querySelectorAll("[data-lang]").forEach((o) => o.setAttribute("aria-selected", String(o === current)));
  els.langBtn.querySelector("img").src = current.querySelector("img").src;
  if (state.round) renderRound();
}

function setLangMenu(open) {
  els.langMenu.hidden = !open;
  els.langBtn.setAttribute("aria-expanded", String(open));
  if (open) els.langMenu.querySelector('[aria-selected="true"]').focus();
}

els.langBtn.addEventListener("click", () => setLangMenu(els.langMenu.hidden));

els.langMenu.querySelectorAll("[data-lang]").forEach((o) =>
  o.addEventListener("click", () => {
    state.lang = o.dataset.lang;
    localStorage.setItem("flagz.lang", state.lang);
    setLangMenu(false);
    els.langBtn.focus();
    applyLang();
  }),
);

document.addEventListener("click", (e) => {
  if (!els.langMenu.hidden && !e.target.closest(".lang")) setLangMenu(false);
});

// ---------- keyboard ----------

els.next.addEventListener("click", nextRound);

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!els.langMenu.hidden) {
    const items = [...els.langMenu.querySelectorAll("[data-lang]")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape") {
      setLangMenu(false);
      els.langBtn.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
    return;
  }
  if (state.round?.done && e.key === "Enter" && document.activeElement !== els.next) {
    nextRound();
  } else if (!state.round?.done && /^[1-4]$/.test(e.key)) {
    els.answer.querySelectorAll("button")[Number(e.key) - 1]?.click();
  }
});

async function init() {
  updateScore();
  const res = await fetch("flags.json");
  state.flags = await res.json();
  for (const f of state.flags) state.hist.set(f.id, histogram(f.colors));
  applyLang();
  nextRound();
}

init();
