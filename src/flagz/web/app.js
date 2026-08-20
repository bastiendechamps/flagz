const state = {
  packId: null,
  round: null,
  streak: 0,
  best: Number(localStorage.getItem("flagz.best") || 0),
};

const els = {
  packSelect: document.getElementById("pack-select"),
  streak: document.getElementById("streak"),
  best: document.getElementById("best-streak"),
  choices: document.getElementById("choices"),
  feedback: document.getElementById("feedback"),
};

let chart;

async function loadPacks() {
  const res = await fetch("/api/packs");
  const packs = await res.json();
  els.packSelect.innerHTML = packs
    .map((p) => `<option value="${p.id}">${p.label} (${p.item_count})</option>`)
    .join("");
  state.packId = packs[0]?.id ?? null;
  els.best.textContent = state.best;
  if (state.packId) await nextRound();
}

async function nextRound() {
  els.feedback.textContent = "";
  els.feedback.className = "feedback";
  const res = await fetch(`/api/packs/${state.packId}/round`);
  state.round = await res.json();
  renderChart(state.round.colors);
  renderChoices(state.round.choices);
}

function renderChart(colors) {
  const data = {
    labels: colors.map((c) => c.hex),
    datasets: [
      {
        data: colors.map((c) => c.ratio),
        backgroundColor: colors.map((c) => c.hex),
        borderColor: "#12141a",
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
  for (const choice of choices) {
    const btn = document.createElement("button");
    btn.textContent = choice.name;
    btn.addEventListener("click", () => submitGuess(choice.id, btn));
    els.choices.appendChild(btn);
  }
}

async function submitGuess(itemId, btn) {
  for (const b of els.choices.querySelectorAll("button")) b.disabled = true;

  const res = await fetch(`/api/packs/${state.packId}/guess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ round_id: state.round.round_id, item_id: itemId }),
  });
  const result = await res.json();

  if (result.correct) {
    state.streak += 1;
    btn.classList.add("correct");
    els.feedback.textContent = "Correct !";
    els.feedback.className = "feedback correct";
  } else {
    state.streak = 0;
    btn.classList.add("wrong");
    for (const b of els.choices.querySelectorAll("button")) {
      if (b.textContent === result.correct_item.name) b.classList.add("correct");
    }
    els.feedback.textContent = `Raté — c'était ${result.correct_item.name}`;
    els.feedback.className = "feedback wrong";
  }

  state.best = Math.max(state.best, state.streak);
  localStorage.setItem("flagz.best", String(state.best));
  els.streak.textContent = state.streak;
  els.best.textContent = state.best;

  setTimeout(nextRound, 1100);
}

els.packSelect.addEventListener("change", (e) => {
  state.packId = e.target.value;
  nextRound();
});

loadPacks();
