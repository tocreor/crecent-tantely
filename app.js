
import { auth, db } from "./firebase.js";

import { 
  onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

const STORE_KEY = "crecent-tantely-data-v1";
const COLLECTION = "users";
const DOCUMENT = "main";

const emptyData = {
  plans: [],
  tasks: [],
  budget: [],
  courses: [],
  meals: [],
  learning: [],
  notes: [],
  dark: false
};

let data = loadData();
let currentPage = "home";
let activeFilter = "all";
let currentUser = null;
let cloudReady = false;
let cloudUnsubscribe = null;
let saveTimer = null;
let applyingCloudData = false;

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const pages = {
  planning: ["Planning", "📅", "Fandaharana sy fotoana"],
  tasks: ["Tâches", "🧹", "Asa tokony hatao"],
  budget: ["Budget", "💰", "Vola miditra sy mivoaka"],
  courses: ["Courses", "🛒", "Lisitry ny zavatra vidiana"],
  meals: ["Repas", "🍲", "Sakafo kasaina"],
  learning: ["Fianarampianakaviana", "📚", "Zavatra ianarana miaraka"],
  couple: ["Espace Couple", "❤️", "Toerana ifampizarana"],
  accounts: ["Comptes & données", "👤", "Fitantanana ny angona"]
};

const configs = {
  planning: {
    key: "plans",
    fields: [
      ["title", "Lohateny", "text"],
      ["date", "Daty", "date"],
      ["time", "Ora", "time"],
      ["owner", "Ho an’iza?", "text"],
      ["detail", "Fanamarihana", "textarea"]
    ]
  },
  tasks: {
    key: "tasks",
    fields: [
      ["title", "Asa hatao", "text"],
      ["date", "Daty farany", "date"],
      ["owner", "Tompon’andraikitra", "text"],
      ["detail", "Fanamarihana", "textarea"]
    ]
  },
  budget: {
    key: "budget",
    fields: [
      ["title", "Antony", "text"],
      ["amount", "Vola (Ar)", "number"],
      ["type", "Karazana", "select", ["out", "in"]],
      ["date", "Daty", "date"]
    ]
  },
  courses: {
    key: "courses",
    fields: [
      ["title", "Zavatra vidiana", "text"],
      ["quantity", "Isany / habetsahana", "text"],
      ["detail", "Fanamarihana", "textarea"]
    ]
  },
  meals: {
    key: "meals",
    fields: [
      ["title", "Sakafo", "text"],
      ["date", "Daty", "date"],
      ["time", "Fotoana", "select",
        ["Maraina", "Atoandro", "Hariva"]],
      ["detail", "Akora ilaina / fanamarihana", "textarea"]
    ]
  },
  learning: {
    key: "learning",
    fields: [
      ["title", "Zavatra ianarana", "text"],
      ["date", "Daty", "date"],
      ["owner", "Iza no mianatra?", "text"],
      ["detail", "Fanamarihana / lesona", "textarea"]
    ]
  }
};

function loadData() {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    const parsed = saved ? JSON.parse(saved) : {};
    return { ...emptyData, ...parsed };
  } catch (error) {
    console.warn("Load data:", error);
    return { ...emptyData };
  }
}

function saveData() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error("Local save:", error);
    toast("Tsy afaka mitahiry angona.");
    return false;
  }

  if (currentUser && cloudReady && !applyingCloudData) {
    scheduleCloudSave();
  }

  return true;
}

// FIREBASE CLOUD SAVE
function scheduleCloudSave() {
  clearTimeout(saveTimer);

  saveTimer = setTimeout(async () => {
    if (!currentUser || !cloudReady) return;

    try {
      const ref = doc(
        db,
        COLLECTION,
        currentUser.uid,
        "appData",
        DOCUMENT
      );

      await setDoc(ref, {
        data: data,
        updatedAt: serverTimestamp()
      });

      console.log("Firebase: données synchronisées.");
    } catch (error) {
      console.error("Firebase save:", error);
      toast("Tsy tafiditra ao amin'ny Cloud. Jereo ny connexion.");
    }
  }, 700);
}

// FIREBASE CLOUD LOAD
async function connectCloud(user) {
  if (cloudUnsubscribe) {
    cloudUnsubscribe();
    cloudUnsubscribe = null;
  }

  currentUser = user;
  cloudReady = false;

  if (!user) {
    toast("Tsy mbola tafiditra ny kaonty. Mode local.");
    render();
    return;
  }

  try {
    const ref = doc(
      db,
      COLLECTION,
      user.uid,
      "appData",
      DOCUMENT
    );

    const snapshot = await getDoc(ref);

    if (snapshot.exists()) {
      const cloudData = snapshot.data().data;

      applyingCloudData = true;
      data = { ...emptyData, ...cloudData };
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
      applyingCloudData = false;

      console.log("Données récupérées depuis Firebase.");
    } else {
      // Première synchronisation:
      // tehirizina ao amin'ny Cloud ny données efa misy.
      await setDoc(ref, {
        data: data,
        updatedAt: serverTimestamp()
      });
    }

    cloudReady = true;
    applyTheme();
    render();
    toast("Firebase mifandray soa aman-tsara ❤️");

    // REAL-TIME SYNCHRONIZATION
    cloudUnsubscribe = onSnapshot(ref, snapshot => {
      if (!snapshot.exists()) return;

      const cloud = snapshot.data().data;
      if (!cloud) return;

      applyingCloudData = true;
      data = { ...emptyData, ...cloud };

      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(data));
      } catch (error) {
        console.warn(error);
      }

      applyingCloudData = false;
      applyTheme();
      render();
    }, error => {
      console.error("Cloud listener:", error);
      toast("Nisy olana tamin'ny synchronisation.");
    });

  } catch (error) {
    applyingCloudData = false;
    console.error("Firebase connection:", error);
    toast("Tsy afaka mifandray amin'ny Firebase.");
    render();
  }
}

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function money(value) {
  return new Intl.NumberFormat("fr-FR")
    .format(Number(value) || 0) + " Ar";
}

function dateLabel(value) {
  if (!value) return "";
  const d = new Date(value + "T00:00:00");
  if (isNaN(d.getTime())) return "";

  return d.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function toast(message) {
  const el = $("#toast");
  if (!el) {
    console.log(message);
    return;
  }

  el.textContent = message;
  el.classList.add("show");

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    el.classList.remove("show");
  }, 2500);
}

function openDialog(dialog) {
  if (!dialog) {
    toast("Tsy hita ny formulaire.");
    return;
  }

  try {
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  } catch (error) {
    dialog.setAttribute("open", "");
  }
}

function closeDialog(dialog) {
  if (!dialog) return;

  try {
    if (typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  } catch (error) {
    dialog.removeAttribute("open");
  }
}

function applyTheme() {
  document.body.classList.toggle("dark", !!data.dark);

  const button = $("#themeBtn");
  if (button) button.textContent = data.dark ? "☀" : "☾";
}

function toggleTheme() {
  data.dark = !data.dark;
  saveData();
  applyTheme();
}

function go(page) {
  if (page !== "home" && !pages[page]) return;

  currentPage = page;
  activeFilter = "all";

  $$(".nav-item").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  $("#sidebar")?.classList.remove("open");
  $("#scrim")?.classList.remove("show");

  render();
}

function render() {
  const date = $("#todayDate");

  if (date) {
    date.textContent = new Date().toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  if (currentPage === "home") {
    renderHome();
    return;
  }

  const page = pages[currentPage];
  if (!page) return;

  const main = $("#main");
  if (!main) return;

  main.innerHTML = `
    <div class="section-page-head">
      <div>
        <p class="eyebrow">${page[1]} ${esc(page[2])}</p>
        <h1>${esc(page[0])}</h1>
      </div>
      ${currentPage !== "accounts" && currentPage !== "couple"
        ? '<button class="btn btn-primary" id="addBtn">＋ Ajouter</button>'
        : ""}
    </div>
    <div id="pageContent"></div>
    <footer>Crecent & Tantely • Fait avec ❤️ pour notre foyer</footer>
  `;

  $("#addBtn")?.addEventListener("click", () => {
    openAdd(currentPage);
  });

  renderPageContent();
}

function renderHome() {
  const main = $("#main");
  if (!main) return;

  main.innerHTML = `
    <section class="welcome-card">
      <div>
        <p class="eyebrow">TONGASOA AO AN-TRANO</p>
        <h1>Andao handamina ny fiainantsika miaraka ❤️</h1>
        <p class="muted">Dingana kely isan’andro, fiainana milamina kokoa.</p>
      </div>
      <div class="welcome-date">
        <span>ANDROANY</span>
        <strong id="todayDate"></strong>
      </div>
    </section>

    <section class="stats-grid" id="statsGrid"></section>

    <section class="section-block">
      <div class="section-title">
        <div>
          <p class="eyebrow">NY TOERANTSIKA</p>
          <h2>Inona no halamina androany?</h2>
        </div>
      </div>
      <div class="dashboard-grid" id="dashboardGrid"></div>
    </section>

    <section class="section-block">
      <div class="section-title">
        <div>
          <p class="eyebrow">FAMINTINANA</p>
          <h2>Asa sy fandaminana akaiky</h2>
        </div>
      </div>
      <div class="two-col">
        <article class="panel">
          <h3>✅ Asa mbola miandry</h3>
          <div id="homeTasks"></div>
        </article>
        <article class="panel">
          <h3>📅 Fandaharana manaraka</h3>
          <div id="homePlans"></div>
        </article>
      </div>
    </section>

    <footer>Crecent & Tantely • Fait avec ❤️ pour notre foyer</footer>
  `;

  const today = $("#todayDate");

  if (today) {
    today.textContent = new Date().toLocaleDateString("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }

  const pending = data.tasks.filter(x => !x.done).length;

  const spent = data.budget
    .filter(x => x.type === "out")
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);

  $("#statsGrid").innerHTML = `
    <div class="stat-card">
      <span>Asa mbola miandry</span>
      <strong>${pending}</strong>
    </div>
    <div class="stat-card">
      <span>Fandaharana</span>
      <strong>${data.plans.length}</strong>
    </div>
    <div class="stat-card">
      <span>Courses mbola vidiana</span>
      <strong>${data.courses.filter(x => !x.done).length}</strong>
    </div>
    <div class="stat-card">
      <span>Vola nivoaka</span>
      <strong style="font-size:18px">${money(spent)}</strong>
    </div>
  `;

  const cards = [
    ["planning", "📅", "Planning", "Alamino ny fotoanantsika"],
    ["tasks", "🧹", "Tâches", "Araho ny asa rehetra"],
    ["budget", "💰", "Budget", "Araho ny vola"],
    ["courses", "🛒", "Courses", "Zavatra ilaina"],
    ["meals", "🍲", "Repas", "Sakafo isan’andro"],
    ["learning", "📚", "Fianarampianakaviana", "Mianara miaraka"],
    ["couple", "❤️", "Espace Couple", "Fotoana ho antsika"],
    ["accounts", "👤", "Comptes & données", "Tehirizo ny angona"]
  ];

  $("#dashboardGrid").innerHTML = cards.map(card => `
    <button class="feature-card" data-go="${card[0]}">
      <span class="feature-icon">${card[1]}</span>
      <strong>${card[2]}</strong>
      <small>${card[3]}</small>
    </button>
  `).join("");

  $$("[data-go]").forEach(button => {
    button.addEventListener("click", () => go(button.dataset.go));
  });

  $("#homeTasks").innerHTML = data.tasks
    .filter(x => !x.done)
    .slice(0, 4)
    .map(x => `
      <div class="list-row">
        <div class="row-main">
          <div class="row-title">${esc(x.title)}</div>
          <div class="row-meta">${esc(x.owner || "")}</div>
        </div>
      </div>
    `).join("") ||
    '<div class="empty-state">Tsy mbola misy asa voasoratra.</div>';

  $("#homePlans").innerHTML = data.plans
    .slice()
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
    .slice(0, 4)
    .map(x => `
      <div class="list-row">
        <div class="row-main">
          <div class="row-title">${esc(x.title)}</div>
          <div class="row-meta">${dateLabel(x.date)} ${esc(x.time || "")}</div>
        </div>
      </div>
    `).join("") ||
    '<div class="empty-state">Tsy mbola misy fandaharana.</div>';
}

function renderPageContent() {
  const el = $("#pageContent");
  if (!el) return;

  if (currentPage === "couple") {
    renderCouple(el);
    return;
  }

  if (currentPage === "accounts") {
    renderAccounts(el);
    return;
  }

  const config = configs[currentPage];
  if (!config) return;

  const arr = data[config.key];
  let shown = arr;

  if (currentPage === "tasks") {
    if (activeFilter === "pending") {
      shown = arr.filter(x => !x.done);
    } else if (activeFilter === "done") {
      shown = arr.filter(x => x.done);
    }
  }

  let extra = "";

  if (currentPage === "budget") {
    const incoming = arr
      .filter(x => x.type === "in")
      .reduce((sum, x) => sum + Number(x.amount || 0), 0);

    const outgoing = arr
      .filter(x => x.type === "out")
      .reduce((sum, x) => sum + Number(x.amount || 0), 0);

    extra = `
      <div class="stats-grid">
        <div class="stat-card"><span>Vola miditra</span><strong>${money(incoming)}</strong></div>
        <div class="stat-card"><span>Vola mivoaka</span><strong>${money(outgoing)}</strong></div>
        <div class="stat-card"><span>Ambiny</span><strong>${money(incoming - outgoing)}</strong></div>
      </div>
    `;
  }

  const filter = currentPage === "tasks" ? `
    <div class="toolbar">
      <button class="btn btn-light" data-filter="all">Rehetra</button>
      <button class="btn btn-light" data-filter="pending">Mbola atao</button>
      <button class="btn btn-light" data-filter="done">Vita</button>
    </div>
  ` : "";

  el.innerHTML = extra + filter + `
    <div class="list">
      ${shown.map(item => {
        const index = arr.indexOf(item);

        return `
          <div class="list-row ${item.done ? "done" : ""}">
            <div class="row-main">
              <div class="row-title">${esc(item.title)}</div>
              <div class="row-meta">
                ${currentPage === "budget"
                  ? `${item.type === "in" ? "Miditra" : "Mivoaka"} • ${dateLabel(item.date)}`
                  : [dateLabel(item.date), esc(item.time || ""), esc(item.owner || ""), esc(item.quantity || "")]
                    .filter(Boolean).join(" • ")}
              </div>
              ${item.detail ? `<div class="row-meta">${esc(item.detail)}</div>` : ""}
            </div>

            ${currentPage === "budget"
              ? `<div class="amount">${money(item.amount)}</div>`
              : ""}

            <div class="row-actions">
              ${["tasks", "courses"].includes(currentPage)
                ? `<button class="small-btn" data-done="${index}">${item.done ? "↶" : "✓"}</button>`
                : ""}
              <button class="small-btn" data-delete="${index}" aria-label="Fafao">✕</button>
            </div>
          </div>
        `;
      }).join("") ||
      '<div class="panel empty-state">Mbola tsy misy zavatra voasoratra. Tsindrio “Ajouter” hanombohana.</div>'}
    </div>
  `;

  $$("[data-filter]", el).forEach(button => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      renderPageContent();
    });
  });

  $$("[data-done]", el).forEach(button => {
    button.addEventListener("click", () => {
      const item = arr[Number(button.dataset.done)];
      if (!item) return;

      item.done = !item.done;
      saveData();
      renderPageContent();

      toast(item.done ? "Voamarika fa vita." : "Naverina ho asa mbola atao.");
    });
  });

  $$("[data-delete]", el).forEach(button => {
    button.addEventListener("click", () => {
      if (!confirm("Fafao ve ity zavatra ity?")) return;

      arr.splice(Number(button.dataset.delete), 1);
      saveData();
      renderPageContent();
      toast("Voafafa.");
    });
  });
}

function renderCouple(el) {
  el.innerHTML = `
    <div class="two-col">
      <article class="panel">
        <h3>💌 Hafatra ho an’ny tsirairay</h3>
        <div class="form-field">
          <label for="coupleNote">Hafatra / zavatra tiana hambara</label>
          <textarea id="coupleNote" placeholder="Soraty eto..."></textarea>
        </div>
        <button class="btn btn-primary" id="saveNote">Tehirizo</button>
      </article>

      <article class="panel">
        <h3>🤍 Hafatra voatahiry</h3>
        <div class="list">
          ${data.notes.map((note, index) => `
            <div class="list-row">
              <div class="row-main">
                <div class="row-title">${esc(note.text)}</div>
                <div class="row-meta">${esc(note.date)}</div>
              </div>
              <button class="small-btn" data-delete-note="${index}">✕</button>
            </div>
          `).join("") ||
          '<div class="empty-state">Mbola tsy misy hafatra.</div>'}
        </div>
      </article>
    </div>
  `;

  $("#saveNote").addEventListener("click", () => {
    const text = $("#coupleNote").value.trim();
    if (!text) return toast("Fenoy aloha ny hafatra.");

    data.notes.unshift({
      text,
      date: new Date().toLocaleString("fr-FR")
    });

    saveData();
    renderPageContent();
    toast("Voatahiry ❤️");
  });

  $$("[data-delete-note]", el).forEach(button => {
    button.addEventListener("click", () => {
      data.notes.splice(Number(button.dataset.deleteNote), 1);
      saveData();
      renderPageContent();
      toast("Voafafa ny hafatra.");
    });
  });
}

function renderAccounts(el) {
  el.innerHTML = `
    <div class="two-col">
      <article class="panel">
        <h3>💾 Angona</h3>
        <p class="muted">
          Ny angona dia tehirizina amin'ny navigateur sy Firebase
          rehefa tafiditra amin'ny kaonty.
        </p>
        <p class="row-meta">
          ${currentUser ? "Firebase: mifandray" : "Firebase: tsy mbola tafiditra"}
        </p>
        <button class="btn btn-primary" id="exportBtn">Misintona sauvegarde (JSON)</button>
        <div style="height:10px"></div>
        <label class="btn btn-light" for="importFile">Mamerina sauvegarde</label>
        <input id="importFile" type="file" accept="application/json" hidden>
      </article>

      <article class="panel">
        <h3>⚙️ Fikirana</h3>
        <p class="muted">Azonao ovaina ny endrika mazava na maizina.</p>
        <button class="btn btn-light" id="toggleTheme">Hanova endrika</button>
        <hr style="border:0;border-top:1px solid var(--line);margin:20px 0">
        <button class="btn btn-light" id="resetBtn">Fafao ny angona rehetra</button>
      </article>
    </div>
  `;

  $("#exportBtn").addEventListener("click", () => {
    try {
      const blob = new Blob(
        [JSON.stringify(data, null, 2)],
        { type: "application/json" }
      );

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "crecent-tantely-backup.json";
      document.body.appendChild(a);
      a.click();
      a.remove();

      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("Vita ny sauvegarde.");
    } catch (error) {
      console.error(error);
      toast("Tsy afaka misintona sauvegarde.");
    }
  });

  $("#importFile").addEventListener("change", async event => {
    try {
      const file = event.target.files[0];
      if (!file) return;

      const obj = JSON.parse(await file.text());

      if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
        throw new Error("Format invalide");
      }

      data = { ...emptyData, ...obj };

      saveData();
      applyTheme();
      go("home");
      toast("Vita ny famerenana sauvegarde.");
    } catch (error) {
      console.error(error);
      toast("Tsy mety ilay fichier sauvegarde.");
    }
  });

  $("#toggleTheme").addEventListener("click", toggleTheme);

  $("#resetBtn").addEventListener("click", () => {
    if (!confirm("Tena hofafana ve ny angona rehetra? Tsy azo averina raha tsy manana sauvegarde.")) {
      return;
    }

    data = { ...emptyData };
    saveData();
    applyTheme();
    go("home");
    toast("Voafafa ny angona.");
  });
}

function openAdd(page) {
  const config = configs[page];
  if (!config) return;

  const dialog = $("#itemDialog");
  const fieldsBox = $("#dialogFields");
  const title = $("#dialogTitle");

  if (!dialog || !fieldsBox || !title) {
    toast("Tsy hita ny formulaire ao amin'ny index.html.");
    return;
  }

  title.textContent = "Ajouter — " + pages[page][0];

  fieldsBox.innerHTML = config.fields.map(([id, label, type, options]) => `
    <div class="form-field">
      <label for="f_${id}">${label}</label>
      ${type === "textarea"
        ? `<textarea id="f_${id}" name="${id}"></textarea>`
        : type === "select"
          ? `<select id="f_${id}" name="${id}">
              ${options.map(option => `
                <option value="${option}">
                  ${option === "in" ? "Vola miditra"
                    : option === "out" ? "Vola mivoaka"
                    : option}
                </option>
              `).join("")}
            </select>`
          : `<input id="f_${id}" name="${id}" type="${type}" ${type === "number" ? 'min="0" step="1"' : ""}>`
      }
    </div>
  `).join("");

  openDialog(dialog);

  const saveButton = $("#saveItemBtn");
  if (!saveButton) return;

  saveButton.onclick = event => {
    event.preventDefault();

    const item = {};

    for (const [id] of config.fields) {
      const input = $(`#f_${id}`);
      item[id] = input ? input.value.trim() : "";
    }

    if (!item.title) {
      toast("Fenoy aloha ny lohateny.");
      return;
    }

    if (
      page === "budget" &&
      (!item.amount ||
       !Number.isFinite(Number(item.amount)) ||
       Number(item.amount) <= 0)
    ) {
      toast("Ampidiro ny vola mihoatra ny aotra.");
      return;
    }

    data[config.key].unshift({
      ...item,
      done: false,
      id: Date.now()
    });

    if (!saveData()) return;

    closeDialog(dialog);
    render();
    toast("Voatahiry soa aman-tsara ❤️");
  };
}

function init() {
  const menuBtn = $("#menuBtn");
  const scrim = $("#scrim");
  const sidebar = $("#sidebar");

  menuBtn?.addEventListener("click", () => {
    sidebar?.classList.add("open");
    scrim?.classList.add("show");
  });

  scrim?.addEventListener("click", () => {
    sidebar?.classList.remove("open");
    scrim?.classList.remove("show");
  });

  $$(".nav-item").forEach(button => {
    button.addEventListener("click", () => {
      go(button.dataset.page);
    });
  });

  $("#homeLink")?.addEventListener("click", event => {
    event.preventDefault();
    go("home");
  });

  $("#themeBtn")?.addEventListener("click", toggleTheme);

  $("#itemDialog")?.addEventListener("click", event => {
    const dialog = $("#itemDialog");
    if (event.target === dialog) {
      closeDialog(dialog);
    }
  });

  applyTheme();
  go("home");

  // Firebase Authentication: fantaro raha efa tafiditra ny user
  onAuthStateChanged(auth, user => {
    connectCloud(user);
  });

  // Service Worker
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js")
        .catch(error => console.warn("Service Worker:", error));
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
