// ---------- Data ----------
const ALL_WORDS = [];
for (const [topic, list] of Object.entries(TOPICS)) {
  for (const [de, en, tier] of list) {
    ALL_WORDS.push({ id: topic + "|" + de, de, en: en.split("/"), tier, topic });
  }
}

const STORE_KEY = "gcseGermanMistakes";
const $ = (id) => document.getElementById(id);

function loadMistakes() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
function saveMistakes(m) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(m)); } catch { /* storage unavailable */ }
}

// ---------- Helpers ----------
const ARTICLE_RE = /^(der|die|das) /;
const articleOf = (w) => (w.de.match(ARTICLE_RE) || [])[1] || null;
const stripArticle = (de) => de.replace(ARTICLE_RE, "");
const enShow = (w) => w.en.join(" / ");

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// German comparison: case-insensitive, umlauts may be typed as ae/oe/ue/ss.
function normDe(s) {
  return s.toLowerCase().trim().replace(/[.!?,]/g, "").replace(/\s+/g, " ")
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}
// English comparison: ignore brackets, "to", "the", "a/an", punctuation.
function normEn(s) {
  return s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[.!?,]/g, "")
    .replace(/\s+/g, " ").trim().replace(/^(to|the|a|an) /, "").trim();
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ---------- Speech ----------
const canSpeak = "speechSynthesis" in window;
function speak(text) {
  if (!canSpeak) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "de-DE";
  const v = speechSynthesis.getVoices().find((v) => v.lang && v.lang.startsWith("de"));
  if (v) u.voice = v;
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

// ---------- Start screen ----------
const topicList = $("topic-list");
for (const topic of Object.keys(TOPICS)) {
  const label = document.createElement("label");
  label.innerHTML = `<input type="checkbox" value="${escapeHtml(topic)}" checked> ${escapeHtml(topic)}`;
  topicList.appendChild(label);
}
$("select-all").onclick = () => topicList.querySelectorAll("input").forEach((i) => (i.checked = true));
$("select-none").onclick = () => topicList.querySelectorAll("input").forEach((i) => (i.checked = false));

function refreshMistakeCount() {
  const n = Object.keys(loadMistakes()).length;
  $("mistake-count").textContent = n ? `(${n} saved)` : "(none yet)";
}
refreshMistakeCount();

// Two-click confirm (confirm() is blocked in some embedded viewers).
let resetArmed = null;
$("reset-btn").onclick = () => {
  const btn = $("reset-btn");
  if (!resetArmed) {
    btn.textContent = "Click again to clear all saved mistakes";
    resetArmed = setTimeout(() => { resetArmed = null; btn.textContent = "Clear my saved mistakes"; }, 3000);
    return;
  }
  clearTimeout(resetArmed); resetArmed = null;
  saveMistakes({}); refreshMistakeCount();
  btn.textContent = "Saved mistakes cleared";
  setTimeout(() => (btn.textContent = "Clear my saved mistakes"), 2000);
};

function show(screen) {
  for (const s of ["start-screen", "quiz-screen", "results-screen"]) $(s).hidden = s !== screen;
  window.scrollTo(0, 0);
}

$("start-btn").onclick = () => {
  const topics = [...topicList.querySelectorAll("input:checked")].map((i) => i.value);
  const mode = document.querySelector("input[name=mode]:checked").value;
  const tier = $("tier-select").value;
  const countVal = $("count-select").value;
  const mistakesOnly = $("mistakes-only").checked;
  const mistakes = loadMistakes();

  let pool = ALL_WORDS.filter((w) => topics.includes(w.topic) && (tier === "H" || w.tier === "F"));
  if (mode === "gender") pool = pool.filter(articleOf);
  if (mistakesOnly) pool = pool.filter((w) => mistakes[w.id]);

  const err = $("start-error");
  if (!topics.length) { err.textContent = "Pick at least one topic."; err.hidden = false; return; }
  if (!pool.length) {
    err.textContent = mistakesOnly ? "No saved mistakes for these topics — nice work!" : "No words match those settings.";
    err.hidden = false;
    return;
  }
  err.hidden = true;

  const count = countVal === "all" ? pool.length : Math.min(+countVal, pool.length);
  startQuiz(shuffle(pool).slice(0, count), mode);
};

// ---------- Quiz ----------
let quiz = null;

const INSTRUCTIONS = {
  "mc-de-en": "What does this mean in English?",
  "mc-en-de": "Choose the German word:",
  "type-de-en": "Type the English meaning:",
  "type-en-de": "Type the German (include der/die/das for nouns):",
  "gender": "Is it der, die or das?",
  "flash": "Do you know what this means?",
};

function startQuiz(words, mode) {
  quiz = { words, mode, i: 0, score: 0, missed: [], answered: false };
  show("quiz-screen");
  renderQuestion();
}

function currentWord() { return quiz.words[quiz.i]; }

function promptText(w) {
  switch (quiz.mode) {
    case "mc-en-de":
    case "type-en-de": return enShow(w);
    case "gender": return stripArticle(w.de);
    default: return w.de;
  }
}

function renderQuestion() {
  const w = currentWord();
  const total = quiz.words.length;
  quiz.answered = false;
  quiz.flipped = false;

  $("progress-text").textContent = `Question ${quiz.i + 1} of ${total}`;
  $("score-text").textContent = `Score: ${quiz.score}`;
  $("progress-bar").style.width = `${(quiz.i / total) * 100}%`;
  $("q-topic").textContent = w.topic;
  $("q-instruction").textContent = INSTRUCTIONS[quiz.mode];
  $("q-prompt").textContent = promptText(w);

  const germanShown = !["mc-en-de", "type-en-de"].includes(quiz.mode);
  $("speak-btn").hidden = !canSpeak || !germanShown;

  $("choices").innerHTML = "";
  $("choices").className = "choices";
  $("type-form").hidden = true;
  $("flash-area").hidden = true;
  $("feedback").hidden = true;
  $("next-btn").hidden = true;

  if (quiz.mode.startsWith("mc")) renderChoices(w);
  else if (quiz.mode === "gender") renderGender(w);
  else if (quiz.mode.startsWith("type")) {
    $("type-form").hidden = false;
    const input = $("type-input");
    input.value = "";
    input.disabled = false;
    input.lang = quiz.mode === "type-en-de" ? "de" : "en";
    input.placeholder = quiz.mode === "type-en-de" ? "z.B. der Hund" : "e.g. dog";
    $("type-form").querySelector(".umlauts").hidden = quiz.mode !== "type-en-de";
    $("type-form").querySelector("[type=submit]").hidden = false;
    input.focus();
  } else {
    $("flash-area").hidden = false;
    $("flip-btn").hidden = false;
    $("flash-grade").hidden = true;
  }
}

function pickDistractors(w, n) {
  const isNoun = !!articleOf(w);
  const key = quiz.mode === "mc-de-en" ? (x) => normEn(x.en[0]) : (x) => normDe(x.de);
  const used = new Set([key(w)]);
  const ok = (x) => x !== w && !!articleOf(x) === isNoun && !used.has(key(x));
  const sameTopic = shuffle(ALL_WORDS.filter((x) => x.topic === w.topic && ok(x)));
  const others = shuffle(ALL_WORDS.filter((x) => x.topic !== w.topic && ok(x)));
  const out = [];
  for (const x of [...sameTopic.slice(0, 2), ...others, ...sameTopic.slice(2)]) {
    if (out.length === n) break;
    if (used.has(key(x))) continue;
    used.add(key(x));
    out.push(x);
  }
  return out;
}

function renderChoices(w) {
  const options = shuffle([w, ...pickDistractors(w, 3)]);
  const label = quiz.mode === "mc-de-en" ? (x) => x.en[0] : (x) => x.de;
  options.forEach((opt, idx) => {
    const b = document.createElement("button");
    b.className = "choice";
    b.textContent = `${idx + 1}. ${label(opt)}`;
    b.onclick = () => {
      if (quiz.answered) return;
      const right = opt === w;
      b.classList.add(right ? "correct" : "wrong");
      [...$("choices").children].forEach((c, k) => {
        c.disabled = true;
        if (options[k] === w) c.classList.add("correct");
      });
      finish(right, label(opt));
    };
    $("choices").appendChild(b);
  });
}

function renderGender(w) {
  $("choices").className = "choices gender";
  const correct = articleOf(w);
  for (const g of ["der", "die", "das"]) {
    const b = document.createElement("button");
    b.className = "choice";
    b.dataset.g = g;
    b.textContent = g;
    b.onclick = () => {
      if (quiz.answered) return;
      [...$("choices").children].forEach((c) => {
        c.disabled = true;
        if (c.dataset.g === correct) c.classList.add("correct");
      });
      if (g !== correct) b.classList.add("wrong");
      finish(g === correct, g);
    };
    $("choices").appendChild(b);
  }
}

// Typed answers
$("type-form").onsubmit = (e) => {
  e.preventDefault();
  if (quiz.answered) { next(); return; }
  const input = $("type-input");
  const given = input.value.trim();
  if (!given) { input.focus(); return; }
  const w = currentWord();

  let right, note = "";
  if (quiz.mode === "type-de-en") {
    right = w.en.some((alt) => normEn(alt) === normEn(given));
  } else {
    right = normDe(given) === normDe(w.de);
    if (right && given.toLowerCase() !== w.de.toLowerCase()) {
      note = `Accepted — but in the exam write it exactly: <b>${escapeHtml(w.de)}</b>`;
    }
    const art = articleOf(w);
    if (!right && art) {
      const givenNoArt = normDe(given).replace(/^(der|die|das|den|dem|des) /, "");
      if (givenNoArt === normDe(stripArticle(w.de))) {
        note = /^(der|die|das|den|dem|des) /.test(given.toLowerCase())
          ? `Right word, wrong gender — it's <b>${art}</b>.`
          : `Right word, but you need the article: <b>${art}</b>.`;
      }
    }
  }
  input.disabled = true;
  $("type-form").querySelector("[type=submit]").hidden = true;
  $("type-form").querySelector(".umlauts").hidden = true;
  finish(right, given, note);
};

document.querySelectorAll(".umlauts button").forEach((b) => {
  b.onclick = () => {
    const input = $("type-input");
    const { selectionStart: s, selectionEnd: e, value } = input;
    input.value = value.slice(0, s) + b.dataset.ch + value.slice(e);
    input.focus();
    input.setSelectionRange(s + 1, s + 1);
  };
});

// Flashcards
$("flip-btn").onclick = () => {
  const w = currentWord();
  quiz.flipped = true;
  $("flip-btn").hidden = true;
  $("flash-grade").hidden = false;
  const fb = $("feedback");
  fb.className = "feedback neutral";
  fb.innerHTML = escapeHtml(enShow(w));
  fb.hidden = false;
};
$("flash-yes").onclick = () => gradeFlash(true);
$("flash-no").onclick = () => gradeFlash(false);
function gradeFlash(right) {
  if (quiz.answered) return;
  $("flash-grade").hidden = true;
  record(right, right ? "" : "(didn't know)");
  next();
}

// Shared result handling
function record(right, given) {
  const w = currentWord();
  quiz.answered = true;
  const m = loadMistakes();
  if (right) {
    quiz.score++;
    if (m[w.id]) { m[w.id]--; if (m[w.id] <= 0) delete m[w.id]; }
  } else {
    quiz.missed.push({ w, given });
    m[w.id] = (m[w.id] || 0) + 1;
  }
  saveMistakes(m);
  $("score-text").textContent = `Score: ${quiz.score}`;
}

function finish(right, given, note = "") {
  record(right, given);
  const w = currentWord();
  const fb = $("feedback");
  fb.className = "feedback " + (right ? "ok" : "no");
  fb.innerHTML =
    (right ? "✅ <b>Richtig!</b>" : "❌ <b>Nicht ganz.</b>") +
    `<br><b>${escapeHtml(w.de)}</b> = ${escapeHtml(enShow(w))}` +
    (note ? `<br>${note}` : "");
  fb.hidden = false;
  $("speak-btn").hidden = !canSpeak;
  $("next-btn").hidden = false;
  $("next-btn").textContent = quiz.i + 1 < quiz.words.length ? "Next →" : "See results";
  $("next-btn").focus();
}

function next() {
  quiz.i++;
  if (quiz.i < quiz.words.length) renderQuestion();
  else showResults();
}

$("next-btn").onclick = next;
$("speak-btn").onclick = () => speak(currentWord().de);
$("quit-btn").onclick = () => {
  // Count only the questions actually answered.
  quiz.words = quiz.words.slice(0, quiz.i + (quiz.answered ? 1 : 0));
  showResults();
};

// Keyboard: 1–4 picks a choice, Enter goes to next.
document.addEventListener("keydown", (e) => {
  if ($("quiz-screen").hidden || e.target.tagName === "INPUT") return;
  if (e.key === "Enter" && e.target.tagName === "BUTTON") return; // button handles its own Enter
  const n = parseInt(e.key, 10);
  const btns = $("choices").children;
  if (!quiz.answered && n >= 1 && n <= btns.length) btns[n - 1].click();
  else if (e.key === "Enter" && quiz.answered && !$("next-btn").hidden) { e.preventDefault(); next(); }
});

// ---------- Results ----------
function showResults() {
  const total = quiz.words.length;
  const pct = total ? Math.round((quiz.score / total) * 100) : 0;
  show("results-screen");
  $("result-score").textContent = `${quiz.score} / ${total}`;
  $("result-title").textContent =
    pct >= 90 ? "Ausgezeichnet! 🌟" : pct >= 70 ? "Sehr gut! 👏" : pct >= 50 ? "Gut gemacht! 👍" : "Weiter üben! 💪";
  $("result-msg").textContent = total
    ? `You got ${pct}%. ${quiz.missed.length ? "Missed words are saved — tick “Only words I've got wrong before” to practise them later." : "No mistakes!"}`
    : "No questions answered.";

  const table = $("missed-table");
  table.innerHTML = "";
  for (const { w, given } of quiz.missed) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${escapeHtml(w.de)}</td><td>${escapeHtml(enShow(w))}</td>` +
      `<td class="you">${given ? "you: " + escapeHtml(given) : ""}</td>`;
    table.appendChild(tr);
  }
  $("missed-wrap").hidden = !quiz.missed.length;
  $("retry-missed-btn").hidden = !quiz.missed.length;
  refreshMistakeCount();
}

$("retry-missed-btn").onclick = () => startQuiz(shuffle(quiz.missed.map((m) => m.w)), quiz.mode);
$("home-btn").onclick = () => show("start-screen");
