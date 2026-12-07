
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
const SHARED_COLLECTION = "sharedSpaces";

const emptyData = {
  plans: [],
  tasks: [],
  budget: [],
  budgetLimits: [],
  savingsGoals: [],
  courses: [],
  meals: [],
  learning: [],
  notes: [],
  dark: false
};

const BUDGET_CATEGORIES = [
  "Sakafo",
  "Trano",
  "Jiro sy rano",
  "Transport",
  "Internet sy téléphone",
  "Fahasalamana",
  "Fianarana",
  "Fialam-boly",
  "Fiantsenana",
  "Fianakaviana",
  "Tahiry",
  "Hafa"
];

const BUDGET_SCOPES = [
  ["commun", "Budget commun"],
  ["crecent", "Crecent"],
  ["tantely", "Tantely"]
];

let data = loadData();
let currentPage = "home";
let activeFilter = "all";

let calendarDate = new Date();
let selectedCalendarDate = localDateString(new Date());
let calendarView = "week";

let budgetScope = "commun";
let budgetMonth = localDateString(new Date()).slice(0, 7);
let budgetSearch = "";
let budgetTypeFilter = "all";

let currentUser = null;
let cloudReady = false;
let cloudUnsubscribe = null;
let saveTimer = null;
let applyingCloudData = false;
let authConnectionId = 0;
let userProfile = null;

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];

const pages = {
  calendar: ["Calendar", "🗓️", "Asa sy fandaharana amin’ny kalandrie"],
  planning: ["Planning", "📅", "Fandaharana sy fotoana"],
  tasks: ["Tâches", "🧹", "Asa tokony hatao"],
  budget: ["Budget", "💰", "Fitantanana ara-bola"],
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
      ["title", "Antony / Loharano", "text"],
      ["amount", "Vola (Ar)", "number"],
      ["type", "Karazana", "select", ["out", "in"]],
      ["scope", "Tompony", "select", ["commun", "crecent", "tantely"]],
      ["category", "Catégorie", "select", BUDGET_CATEGORIES],
      ["date", "Daty", "date"],
      ["detail", "Fanamarihana", "textarea"]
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
      ["time", "Fotoana", "select", ["Maraina", "Atoandro", "Hariva"]],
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

// ==============================
// LOCAL DATA
// ==============================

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

// ==============================
// FIREBASE SHARED SPACE
// ==============================

function scheduleCloudSave() {
  clearTimeout(saveTimer);

  saveTimer = setTimeout(async () => {
    if (!currentUser || !cloudReady) return;

    const user = currentUser;

    try {
      const sharedRef = doc(
        db,
        SHARED_COLLECTION,
        user.uid
      );

      await setDoc(sharedRef, {
        data: data,
        updatedAt: serverTimestamp()
      }, {
        merge: true
      });

      console.log("Shared Space: données synchronisées.");

    } catch (error) {
      console.error("Shared Space save:", error);

      toast(
        "Tsy tafiditra ao amin'ny Cloud. Jereo ny connexion."
      );
    }
  }, 700);
}

async function connectCloud(user) {
  const connectionId = ++authConnectionId;

  if (cloudUnsubscribe) {
    cloudUnsubscribe();
    cloudUnsubscribe = null;
  }

  clearTimeout(saveTimer);

  currentUser = user;
  cloudReady = false;
  userProfile = null;

  render();

  if (!user) {
    toast("Tsy mbola tafiditra ny kaonty. Mode local.");
    return;
  }

  try {
    // 1. PROFIL AN'NY MPAMPIASA

    const profileRef = doc(
      db,
      COLLECTION,
      user.uid
    );

    const profileSnapshot = await getDoc(profileRef);

    if (connectionId !== authConnectionId) return;

    const profileData = {
      uid: user.uid,
      displayName: user.displayName || "",
      email: user.email || "",
      photoURL: user.photoURL || "",
      phoneNumber: user.phoneNumber || "",

      providers: (user.providerData || []).map(
        provider => provider.providerId
      ),

      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    if (!profileSnapshot.exists()) {
      profileData.createdAt = serverTimestamp();
    }

    await setDoc(
      profileRef,
      profileData,
      { merge: true }
    );

    if (connectionId !== authConnectionId) return;

    userProfile = {
      ...profileData,
      uid: user.uid,
      displayName: user.displayName || "",
      email: user.email || "",
      photoURL: user.photoURL || "",
      phoneNumber: user.phoneNumber || "",

      providers: (user.providerData || []).map(
        provider => provider.providerId
      )
    };

    // 2. VAKIO NY ANGONA TALOHA AO AMIN'NY KAONTY

    const personalRef = doc(
      db,
      COLLECTION,
      user.uid,
      "appData",
      DOCUMENT
    );

    const personalSnapshot = await getDoc(personalRef);

    if (connectionId !== authConnectionId) return;

    if (personalSnapshot.exists()) {
      const personalData = personalSnapshot.data().data;

      if (personalData) {
        data = {
          ...emptyData,
          ...personalData
        };

        data.budgetLimits ||= [];
        data.savingsGoals ||= [];
      }
    }

    // 3. JEREO NY SHARED SPACE

    const sharedRef = doc(
      db,
      SHARED_COLLECTION,
      user.uid
    );

    const sharedSnapshot = await getDoc(sharedRef);

    if (connectionId !== authConnectionId) return;

    if (sharedSnapshot.exists()) {

      // EFA MISY NY SHARED SPACE

      const cloudData = sharedSnapshot.data().data || {};

      data = {
        ...emptyData,
        ...cloudData
      };

      data.budgetLimits ||= [];
      data.savingsGoals ||= [];

      console.log("Shared Space efa misy.");

    } else {

      // MBOLA TSY MISY: MAMORONA HO AN'I CRECENT

      await setDoc(sharedRef, {
        ownerUid: user.uid,
        memberUids: [user.uid],
        data: data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      console.log("Shared Space vaovao noforonina.");
    }

    if (connectionId !== authConnectionId) return;

    // 4. TEHIRIZO AO AMIN'NY TELEPHONE

    applyingCloudData = true;

    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify(data)
      );
    } finally {
      applyingCloudData = false;
    }

    // 5. VITA NY FIFANDRAISANA

    cloudReady = true;

    applyTheme();
    render();

    toast("Shared Space mifandray soa aman-tsara ❤️");

    // 6. AUTOMATIC SYNCHRONISATION

    cloudUnsubscribe = onSnapshot(
      sharedRef,

      snapshot => {
        if (connectionId !== authConnectionId) return;
        if (!snapshot.exists()) return;

        const cloudData = snapshot.data().data;

        if (!cloudData) return;

        applyingCloudData = true;

        try {
          data = {
            ...emptyData,
            ...cloudData
          };

          data.budgetLimits ||= [];
          data.savingsGoals ||= [];

          localStorage.setItem(
            STORE_KEY,
            JSON.stringify(data)
          );

        } catch (error) {
          console.warn("Local storage:", error);

        } finally {
          applyingCloudData = false;
        }

        applyTheme();
        render();
      },

      error => {
        console.error("Cloud listener:", error);

        toast(
          "Nisy olana tamin'ny synchronisation: " +
          (error.code || "unknown")
        );
      }
    );

  } catch (error) {
    applyingCloudData = false;

    console.error("Firebase connection:", error);

    if (connectionId !== authConnectionId) return;

    const errorCode = error.code || "unknown";
    const errorMessage = error.message || "Tsy fantatra ny antony";

    console.error("FIREBASE ERROR CODE:", errorCode);
    console.error("FIREBASE ERROR MESSAGE:", errorMessage);

    cloudReady = false;

    toast("Firebase: " + errorCode);

    render();
  }
}

// ==============================
// UTILITIES
// ==============================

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

function localDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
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

function monthLabel(monthValue) {
  if (!monthValue) return "";

  const [year, month] = monthValue.split("-").map(Number);

  return new Date(year, month - 1, 1).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric"
  });
}

function currentBudgetScopeName() {
  return BUDGET_SCOPES.find(x => x[0] === budgetScope)?.[1] || "Budget commun";
}

// ==============================
// THEME
// ==============================

function applyTheme() {
  document.body.classList.toggle("dark", !!data.dark);

  const button = $("#themeBtn");

  if (button) {
    button.textContent = data.dark ? "☀" : "☾";
  }
}

function toggleTheme() {
  data.dark = !data.dark;

  saveData();
  applyTheme();
}

// ==============================
// NAVIGATION
// ==============================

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

// ==============================
// HOME
// ==============================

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
    ["calendar", "🗓️", "Calendar", "Jereo ny asa sy daty"],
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
    button.addEventListener("click", () => {
      go(button.dataset.go);
    });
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

// ==============================
// PAGE CONTENT
// ==============================

function renderPageContent() {
  const el = $("#pageContent");

  if (!el) return;

  if (currentPage === "calendar") {
    renderCalendar(el);
    return;
  }

  if (currentPage === "budget") {
    renderBudget(el);
    return;
  }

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

  const filter = currentPage === "tasks" ? `
    <div class="toolbar">
      <button class="btn btn-light" data-filter="all">Rehetra</button>
      <button class="btn btn-light" data-filter="pending">Mbola atao</button>
      <button class="btn btn-light" data-filter="done">Vita</button>
    </div>
  ` : "";

  el.innerHTML = filter + `
    <div class="list">
      ${shown.map(item => {
        const index = arr.indexOf(item);

        return `
          <div class="list-row ${item.done ? "done" : ""}">
            <div class="row-main">
              <div class="row-title">${esc(item.title)}</div>

              <div class="row-meta">
                ${[dateLabel(item.date), esc(item.time || ""), esc(item.owner || ""), esc(item.quantity || "")]
                  .filter(Boolean).join(" • ")}
              </div>

              ${item.detail
                ? `<div class="row-meta">${esc(item.detail)}</div>`
                : ""}
            </div>

            <div class="row-actions">
              ${["tasks", "courses"].includes(currentPage)
                ? `<button class="small-btn" data-done="${index}">${item.done ? "↶" : "✓"}</button>`
                : ""}

              <button class="small-btn" data-edit="${index}" aria-label="Hanova">✏️</button>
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

  $$("[data-edit]", el).forEach(button => {
    button.addEventListener("click", () => {
      openEdit(currentPage, Number(button.dataset.edit));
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

// ==============================
// BUDGET HELPERS
// ==============================

function getBudgetScope(item) {
  return item.scope || "commun";
}

function getBudgetEntries(scope = budgetScope, month = budgetMonth) {
  return data.budget.filter(item =>
    getBudgetScope(item) === scope &&
    (!month || (item.date || "").startsWith(month))
  );
}

function sumBudget(entries, type) {
  return entries
    .filter(item => item.type === type)
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
}

function budgetCategoryTotals(entries) {
  const totals = {};

  entries
    .filter(item => item.type === "out")
    .forEach(item => {
      const category = item.category || "Hafa";
      totals[category] = (totals[category] || 0) + Number(item.amount || 0);
    });

  return Object.entries(totals)
    .sort((a, b) => b[1] - a[1]);
}

function budgetMonthTotals(scope, month) {
  const entries = getBudgetEntries(scope, month);

  return {
    incoming: sumBudget(entries, "in"),
    outgoing: sumBudget(entries, "out"),
    balance: sumBudget(entries, "in") - sumBudget(entries, "out")
  };
}

function getBudgetLimits() {
  return data.budgetLimits.filter(item =>
    item.scope === budgetScope && item.month === budgetMonth
  );
}

function getSavingsGoals() {
  return data.savingsGoals.filter(item =>
    item.scope === budgetScope
  );
}

function renderBudget(el) {
  const entries = getBudgetEntries();
  const incoming = sumBudget(entries, "in");
  const outgoing = sumBudget(entries, "out");
  const balance = incoming - outgoing;

  const goals = getSavingsGoals();

  const totalSaved = goals.reduce((sum, goal) =>
    sum + Number(goal.saved || 0), 0
  );

  const limits = getBudgetLimits();
  const categoryTotals = budgetCategoryTotals(entries);

  const maxCategory = Math.max(
    1,
    ...categoryTotals.map(x => x[1])
  );

  const lastMonths = [];

  for (let i = 5; i >= 0; i--) {
    const [year, month] = budgetMonth.split("-").map(Number);
    const date = new Date(year, month - 1 - i, 1);

    const key =
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

    lastMonths.push({
      key,
      label: date.toLocaleDateString("fr-FR", { month: "short" }),
      ...budgetMonthTotals(budgetScope, key)
    });
  }

  const maxMonthly = Math.max(
    1,
    ...lastMonths.map(x => Math.max(x.incoming, x.outgoing))
  );

  const filteredEntries = entries
    .filter(item => {
      const matchesSearch = (
        (item.title || "").toLowerCase().includes(budgetSearch.toLowerCase()) ||
        (item.category || "").toLowerCase().includes(budgetSearch.toLowerCase())
      );

      const matchesType =
        budgetTypeFilter === "all" || item.type === budgetTypeFilter;

      return matchesSearch && matchesType;
    })
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const scopeTabs = BUDGET_SCOPES.map(([key, label]) => `
    <button class="budget-tab ${budgetScope === key ? "active" : ""}" data-budget-scope="${key}">
      ${label}
    </button>
  `).join("");

  el.innerHTML = `
    <section class="budget-intro">
      <div>
        <p class="eyebrow">GESTION FINANCIÈRE</p>
        <h2>${esc(currentBudgetScopeName())}</h2>
        <p class="muted">Araho tsara ny vola miditra, mivoaka ary tahiry.</p>
      </div>
      <div class="budget-month-box">
        <label for="budgetMonth">Volana</label>
        <input type="month" id="budgetMonth" value="${esc(budgetMonth)}">
      </div>
    </section>

    <div class="budget-tabs">${scopeTabs}</div>

    <section class="budget-overview">
      <article class="budget-total-card">
        <span>Solde / Ambiny</span>
        <strong>${money(balance)}</strong>
        <small>${esc(monthLabel(budgetMonth))}</small>
      </article>

      <article class="budget-stat-card income">
        <span>↗ Vola miditra</span>
        <strong>${money(incoming)}</strong>
        <small>Revenus du mois</small>
      </article>

      <article class="budget-stat-card expense">
        <span>↘ Vola mivoaka</span>
        <strong>${money(outgoing)}</strong>
        <small>Dépenses du mois</small>
      </article>

      <article class="budget-stat-card savings">
        <span>♧ Tahiry voaangona</span>
        <strong>${money(totalSaved)}</strong>
        <small>Tanjona rehetra</small>
      </article>
    </section>

    <section class="budget-action-row">
      <button class="btn btn-primary" id="budgetAddLimit">＋ Mametra budget</button>
      <button class="btn btn-light" id="budgetAddGoal">＋ Tanjona épargne</button>
    </section>

    <section class="budget-analysis-grid">
      <article class="budget-panel">
        <div class="budget-panel-heading">
          <div>
            <p class="eyebrow">ANALYSE MENSUELLE</p>
            <h3>Revenus & Dépenses</h3>
          </div>
        </div>

        <div class="budget-legend">
          <span><i class="legend-income"></i> Revenus</span>
          <span><i class="legend-expense"></i> Dépenses</span>
        </div>

        <div class="budget-month-chart">
          ${lastMonths.map(item => `
            <div class="budget-chart-column">
              <div class="budget-chart-bars">
                <span class="chart-bar income-bar"
                  style="height:${Math.max(2, item.incoming / maxMonthly * 100)}%"
                  title="Revenus: ${money(item.incoming)}"></span>
                <span class="chart-bar expense-bar"
                  style="height:${Math.max(2, item.outgoing / maxMonthly * 100)}%"
                  title="Dépenses: ${money(item.outgoing)}"></span>
              </div>
              <small>${esc(item.label)}</small>
            </div>
          `).join("")}
        </div>
      </article>

      <article class="budget-panel">
        <div class="budget-panel-heading">
          <div>
            <p class="eyebrow">RÉPARTITION</p>
            <h3>Dépenses par catégorie</h3>
          </div>
        </div>

        <div class="budget-category-chart">
          ${categoryTotals.map(([category, amount]) => `
            <div class="category-stat">
              <div class="category-stat-head">
                <strong>${esc(category)}</strong>
                <span>${money(amount)}</span>
              </div>
              <div class="category-track">
                <span style="width:${amount / maxCategory * 100}%"></span>
              </div>
            </div>
          `).join("") ||
          '<div class="empty-state">Mbola tsy misy dépense amin’ity volana ity.</div>'}
        </div>
      </article>
    </section>

    <section class="budget-panel budget-limits-panel">
      <div class="budget-panel-heading">
        <div>
          <p class="eyebrow">CONTRÔLE DES DÉPENSES</p>
          <h3>Plafond de dépenses</h3>
        </div>
      </div>

      <div class="budget-limits-list">
        ${limits.map(limit => {
          const spent = entries
            .filter(item =>
              item.type === "out" &&
              (item.category || "Hafa") === limit.category
            )
            .reduce((sum, item) => sum + Number(item.amount || 0), 0);

          const target = Number(limit.amount) || 0;
          const percent = target > 0 ? Math.min(100, spent / target * 100) : 0;
          const exceeded = spent > target;

          return `
            <div class="budget-limit-item">
              <div class="category-stat-head">
                <strong>${esc(limit.category)}</strong>
                <span>${money(spent)} / ${money(target)}</span>
              </div>
              <div class="category-track limit-track ${exceeded ? "exceeded" : ""}">
                <span style="width:${percent}%"></span>
              </div>
              <div class="limit-footer">
                <small>${exceeded ? "Nihoatra ny fetra!" : `${Math.round(percent)}% nampiasaina`}</small>
                <button class="small-btn" data-delete-limit="${esc(limit.id)}">✕</button>
              </div>
            </div>
          `;
        }).join("") ||
        '<div class="empty-state">Mbola tsy nametraka plafond ho an’ity volana ity.</div>'}
      </div>
    </section>

    <section class="budget-panel budget-goals-panel">
      <div class="budget-panel-heading">
        <div>
          <p class="eyebrow">ÉPARGNE</p>
          <h3>Tanjona hotratrarina</h3>
        </div>
      </div>

      <div class="budget-goals-list">
        ${goals.map(goal => {
          const target = Number(goal.target) || 0;
          const saved = Number(goal.saved) || 0;
          const percent = target > 0 ? Math.min(100, saved / target * 100) : 0;

          return `
            <div class="budget-goal-item">
              <div class="category-stat-head">
                <strong>${esc(goal.title)}</strong>
                <span>${Math.round(percent)}%</span>
              </div>
              <div class="category-track goal-track">
                <span style="width:${percent}%"></span>
              </div>
              <div class="limit-footer">
                <small>${money(saved)} / ${money(target)}</small>
                <div class="row-actions">
                  <button class="small-btn" data-add-saving="${esc(goal.id)}">＋</button>
                  <button class="small-btn" data-delete-goal="${esc(goal.id)}">✕</button>
                </div>
              </div>
            </div>
          `;
        }).join("") ||
        '<div class="empty-state">Mbola tsy misy tanjona épargne.</div>'}
      </div>
    </section>

    <section class="budget-panel budget-history-panel">
      <div class="budget-panel-heading">
        <div>
          <p class="eyebrow">HISTORIQUE</p>
          <h3>Transactions</h3>
        </div>
        <span class="budget-history-count">${filteredEntries.length} opération(s)</span>
      </div>

      <div class="budget-filters">
        <input type="search" id="budgetSearch" placeholder="Mitady transaction..." value="${esc(budgetSearch)}">
        <select id="budgetTypeFilter">
          <option value="all" ${budgetTypeFilter === "all" ? "selected" : ""}>Rehetra</option>
          <option value="in" ${budgetTypeFilter === "in" ? "selected" : ""}>Vola miditra</option>
          <option value="out" ${budgetTypeFilter === "out" ? "selected" : ""}>Vola mivoaka</option>
        </select>
      </div>

      <div class="list">
        ${filteredEntries.map(item => {
          const index = data.budget.indexOf(item);

          return `
            <div class="list-row budget-transaction">
              <div class="transaction-symbol ${item.type === "in" ? "is-income" : "is-expense"}">
                ${item.type === "in" ? "↗" : "↘"}
              </div>

              <div class="row-main">
                <div class="row-title">${esc(item.title)}</div>
                <div class="row-meta">
                  ${esc(item.category || "Hafa")} • ${dateLabel(item.date)}
                </div>
                ${item.detail ? `<div class="row-meta">${esc(item.detail)}</div>` : ""}
              </div>

              <div class="transaction-amount ${item.type === "in" ? "is-income-text" : "is-expense-text"}">
                ${item.type === "in" ? "+" : "−"}${money(item.amount)}
              </div>

              <div class="row-actions">
                <button class="small-btn" data-budget-edit="${index}">✏️</button>
                <button class="small-btn" data-budget-delete="${index}">✕</button>
              </div>
            </div>
          `;
        }).join("") ||
        '<div class="empty-state">Tsy mbola misy transaction amin’ity volana ity.</div>'}
      </div>
    </section>
  `;

  $$("[data-budget-scope]", el).forEach(button => {
    button.addEventListener("click", () => {
      budgetScope = button.dataset.budgetScope;
      renderBudget(el);
    });
  });

  $("#budgetMonth", el).addEventListener("change", event => {
    if (!event.target.value) return;

    budgetMonth = event.target.value;
    renderBudget(el);
  });

  $("#budgetAddLimit", el).addEventListener("click", addBudgetLimit);
  $("#budgetAddGoal", el).addEventListener("click", addSavingsGoal);

  $("#budgetSearch", el).addEventListener("input", event => {
    budgetSearch = event.target.value;

    const position = event.target.selectionStart;

    renderBudget(el);

    const input = $("#budgetSearch", el);

    input.focus();
    input.setSelectionRange(position, position);
  });

  $("#budgetTypeFilter", el).addEventListener("change", event => {
    budgetTypeFilter = event.target.value;
    renderBudget(el);
  });

  $$("[data-budget-edit]", el).forEach(button => {
    button.addEventListener("click", () => {
      openEdit("budget", Number(button.dataset.budgetEdit));
    });
  });

  $$("[data-budget-delete]", el).forEach(button => {
    button.addEventListener("click", () => {
      if (!confirm("Fafao ve ity transaction ity?")) return;

      data.budget.splice(Number(button.dataset.budgetDelete), 1);

      saveData();
      renderBudget(el);

      toast("Voafafa ny transaction.");
    });
  });

  $$("[data-delete-limit]", el).forEach(button => {
    button.addEventListener("click", () => {
      if (!confirm("Fafao ve ity plafond ity?")) return;

      data.budgetLimits = data.budgetLimits.filter(
        x => String(x.id) !== button.dataset.deleteLimit
      );

      saveData();
      renderBudget(el);

      toast("Voafafa ny plafond.");
    });
  });

  $$("[data-delete-goal]", el).forEach(button => {
    button.addEventListener("click", () => {
      if (!confirm("Fafao ve ity tanjona épargne ity?")) return;

      data.savingsGoals = data.savingsGoals.filter(
        x => String(x.id) !== button.dataset.deleteGoal
      );

      saveData();
      renderBudget(el);

      toast("Voafafa ny tanjona.");
    });
  });

  $$("[data-add-saving]", el).forEach(button => {
    button.addEventListener("click", () => {
      const goal = data.savingsGoals.find(
        x => String(x.id) === button.dataset.addSaving
      );

      if (!goal) return;

      const amount = prompt("Ohatrinona ny vola ampiana amin'ny tahiry (Ar)?");

      if (amount === null) return;

      const value = Number(amount);

      if (!Number.isFinite(value) || value <= 0) {
        return toast("Ampidiro vola marina mihoatra ny aotra.");
      }

      goal.saved = Number(goal.saved || 0) + value;

      saveData();
      renderBudget(el);

      toast("Nampiana ny tahiry ❤️");
    });
  });
}

function addBudgetLimit() {
  const category = prompt(
    "Catégorie tiana hametrahana plafond:\n" + BUDGET_CATEGORIES.join(", "),
    "Sakafo"
  );

  if (category === null) return;

  const cleanCategory = category.trim();

  if (!cleanCategory) return toast("Ampidiro ny catégorie.");

  const amount = prompt("Fetra isam-bolana (Ar):");

  if (amount === null) return;

  const value = Number(amount);

  if (!Number.isFinite(value) || value <= 0) {
    return toast("Ampidiro vola marina mihoatra ny aotra.");
  }

  const existing = data.budgetLimits.find(x =>
    x.scope === budgetScope &&
    x.month === budgetMonth &&
    x.category.toLowerCase() === cleanCategory.toLowerCase()
  );

  if (existing) {
    existing.amount = value;
  } else {
    data.budgetLimits.push({
      id: Date.now(),
      scope: budgetScope,
      month: budgetMonth,
      category: cleanCategory,
      amount: value
    });
  }

  saveData();
  renderPageContent();

  toast("Voatahiry ny plafond.");
}

function addSavingsGoal() {
  const title = prompt("Inona ny tanjona hotratrarina?");

  if (title === null) return;

  if (!title.trim()) return toast("Ampidiro ny anaran'ny tanjona.");

  const target = prompt("Ohatrinona ny vola kendrena (Ar)?");

  if (target === null) return;

  const value = Number(target);

  if (!Number.isFinite(value) || value <= 0) {
    return toast("Ampidiro vola marina mihoatra ny aotra.");
  }

  data.savingsGoals.push({
    id: Date.now(),
    scope: budgetScope,
    title: title.trim(),
    target: value,
    saved: 0,
    date: localDateString(new Date())
  });

  saveData();
  renderPageContent();

  toast("Voatahiry ny tanjona épargne ❤️");
}

// ==============================
// CALENDAR
// ==============================

function calendarEntries() {
  return [
    ...data.plans.map((item, index) => ({
      ...item,
      kind: "Planning",
      icon: "📅",
      source: "planning",
      sourceIndex: index
    })),

    ...data.tasks.map((item, index) => ({
      ...item,
      kind: "Tâche",
      icon: "🧹",
      source: "tasks",
      sourceIndex: index
    }))
  ].filter(item => item.date);
}

function shiftCalendar(amount) {
  if (calendarView === "month") {
    calendarDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth() + amount,
      1
    );
  } else {
    const days = calendarView === "three" ? 3 : 7;

    calendarDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      calendarDate.getDate() + amount * days
    );
  }

  selectedCalendarDate = localDateString(calendarDate);

  const el = $("#pageContent");

  if (el) renderCalendar(el);
}

function renderCalendar(el) {
  const entries = calendarEntries();
  const byDate = {};

  entries.forEach(item => {
    (byDate[item.date] ||= []).push(item);
  });

  const today = localDateString(new Date());

  let heading = "";
  let days = [];

  if (calendarView === "month") {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    heading = calendarDate.toLocaleDateString("fr-FR", {
      month: "long",
      year: "numeric"
    });

    const firstDay = new Date(year, month, 1);
    const offset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    for (let i = 0; i < offset; i++) {
      days.push({ empty: true });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const date = localDateString(new Date(year, month, day));

      days.push({ date, day });
    }

  } else {
    const count = calendarView === "three" ? 3 : 7;
    const start = new Date(calendarDate);

    if (calendarView === "week") {
      const offset = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - offset);
    }

    const end = new Date(start);

    end.setDate(end.getDate() + count - 1);

    heading =
      start.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short"
      }) +
      " – " +
      end.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });

    for (let i = 0; i < count; i++) {
      const d = new Date(start);

      d.setDate(start.getDate() + i);

      days.push({
        date: localDateString(d),
        day: d.getDate(),
        weekday: d.toLocaleDateString("fr-FR", {
          weekday: "short"
        })
      });
    }
  }

  const dayContent = days.map(day => {
    if (day.empty) {
      return '<div class="month-cell empty"></div>';
    }

    const date = day.date;
    const items = byDate[date] || [];

    if (calendarView === "month") {
      return `
        <button
          class="month-cell ${date === selectedCalendarDate ? "selected" : ""} ${date === today ? "today" : ""}"
          data-calendar-date="${date}"
        >
          <span class="month-number">${day.day}</span>
          ${items.length
            ? `<span class="month-count">${items.length} asa</span>`
            : ""}
        </button>
      `;
    }

    return `
      <section class="calendar-column ${date === selectedCalendarDate ? "selected" : ""} ${date === today ? "today" : ""}">
        <button class="calendar-column-head" data-calendar-date="${date}">
          <span>${esc(day.weekday)}</span>
          <strong>${day.day}</strong>
          <small>${items.length} asa</small>
        </button>

        <div class="calendar-column-events">
          ${items.map(item => `
            <button
              class="calendar-event ${item.done ? "done" : ""}"
              data-calendar-edit="${item.source}:${item.sourceIndex}"
            >
              <span>${item.icon}</span>
              <strong>${esc(item.title)}</strong>
              ${item.time ? `<small>${esc(item.time)}</small>` : ""}
            </button>
          `).join("")}
        </div>
      </section>
    `;
  }).join("");

  const selectedItems = byDate[selectedCalendarDate] || [];

  el.innerHTML = `
    <div class="calendar-toolbar">
      <div class="calendar-navigation">
        <button class="btn btn-light" id="calendarToday">Today</button>
        <button class="small-btn" id="calendarPrev">‹</button>
        <button class="small-btn" id="calendarNext">›</button>
        <h2>${esc(heading)}</h2>
      </div>

      <div class="calendar-view-switch">
        <button class="${calendarView === "three" ? "active" : ""}" data-view="three">3 jours</button>
        <button class="${calendarView === "week" ? "active" : ""}" data-view="week">Week</button>
        <button class="${calendarView === "month" ? "active" : ""}" data-view="month">1 mois</button>
      </div>
    </div>

    ${calendarView === "month" ? `
      <section class="calendar-panel">
        <div class="calendar-weekdays">
          ${["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"]
            .map(d => `<span>${d}</span>`).join("")}
        </div>
        <div class="month-grid">${dayContent}</div>
      </section>
    ` : `
      <section class="calendar-panel">
        <div class="calendar-days-view ${calendarView === "three" ? "three-days-view" : "week-view"}">
          ${dayContent}
        </div>
      </section>
    `}

    <section class="calendar-agenda">
      <div class="section-title">
        <div>
          <p class="eyebrow">FANDAHARANA</p>
          <h2>${dateLabel(selectedCalendarDate)}</h2>
        </div>
      </div>

      <div class="toolbar">
        <button class="btn btn-primary" id="calendarAddTask">＋ Asa vaovao</button>
        <button class="btn btn-light" id="calendarAddPlan">＋ Planning vaovao</button>
      </div>

      <div class="list">
        ${selectedItems.map(item => `
          <article class="list-row ${item.done ? "done" : ""}">
            <div class="row-main">
              <div class="row-title">${item.icon} ${esc(item.title)}</div>
              <div class="row-meta">
                ${item.kind}
                ${item.time ? " • " + esc(item.time) : ""}
                ${item.owner ? " • " + esc(item.owner) : ""}
              </div>
              ${item.detail ? `<div class="row-meta">${esc(item.detail)}</div>` : ""}
            </div>

            <div class="row-actions">
              ${item.done ? '<span class="row-meta">Vita</span>' : ""}
              <button class="small-btn" data-calendar-edit="${item.source}:${item.sourceIndex}">✏️</button>
            </div>
          </article>
        `).join("") ||
        '<div class="panel empty-state">Tsy mbola misy asa na planning amin’ity daty ity.</div>'}
      </div>
    </section>
  `;

  $("#calendarToday", el).addEventListener("click", () => {
    calendarDate = new Date();
    selectedCalendarDate = localDateString(new Date());

    renderCalendar(el);
  });

  $("#calendarPrev", el).addEventListener("click", () => shiftCalendar(-1));
  $("#calendarNext", el).addEventListener("click", () => shiftCalendar(1));

  $$("[data-view]", el).forEach(button => {
    button.addEventListener("click", () => {
      calendarView = button.dataset.view;
      renderCalendar(el);
    });
  });

  $$("[data-calendar-date]", el).forEach(button => {
    button.addEventListener("click", () => {
      selectedCalendarDate = button.dataset.calendarDate;
      calendarDate = new Date(selectedCalendarDate + "T00:00:00");

      renderCalendar(el);
    });
  });

  $$("[data-calendar-edit]", el).forEach(button => {
    button.addEventListener("click", () => {
      const [page, index] = button.dataset.calendarEdit.split(":");

      openEdit(page, Number(index));
    });
  });

  $("#calendarAddTask", el).addEventListener("click", () => {
    openAdd("tasks", selectedCalendarDate);
  });

  $("#calendarAddPlan", el).addEventListener("click", () => {
    openAdd("planning", selectedCalendarDate);
  });
}

// ==============================
// EDIT ITEM
// ==============================

function fieldOptionLabel(option) {
  if (option === "in") return "Vola miditra";
  if (option === "out") return "Vola mivoaka";
  if (option === "commun") return "Budget commun";
  if (option === "crecent") return "Crecent";
  if (option === "tantely") return "Tantely";

  return option;
}

function openEdit(page, index) {
  const config = configs[page];
  const item = config && data[config.key]?.[index];

  if (!config || !item) return;

  const dialog = $("#itemDialog");
  const fieldsBox = $("#dialogFields");
  const title = $("#dialogTitle");

  if (!dialog || !fieldsBox || !title) {
    return toast("Tsy hita ny formulaire.");
  }

  title.textContent = "Modifier — " + pages[page][0];

  fieldsBox.innerHTML = config.fields.map(([id, label, type, options]) => {
    let value = item[id] ?? "";

    if (page === "budget" && id === "scope") {
      value = getBudgetScope(item);
    }

    if (page === "budget" && id === "category") {
      value = item.category || "Hafa";
    }

    return `
      <div class="form-field">
        <label for="f_${id}">${label}</label>

        ${type === "textarea"
          ? `<textarea id="f_${id}" name="${id}">${esc(value)}</textarea>`
          : type === "select"
            ? `<select id="f_${id}" name="${id}">
                ${options.map(option => `
                  <option value="${esc(option)}" ${String(value) === String(option) ? "selected" : ""}>
                    ${esc(fieldOptionLabel(option))}
                  </option>
                `).join("")}
              </select>`
            : `<input id="f_${id}" name="${id}" type="${type}" value="${esc(value)}" ${type === "number" ? 'min="0" step="1"' : ""}>`
        }
      </div>
    `;
  }).join("");

  openDialog(dialog);

  const saveButton = $("#saveItemBtn");

  saveButton.onclick = event => {
    event.preventDefault();

    const updated = { ...item };

    for (const [id] of config.fields) {
      const input = $(`#f_${id}`);

      updated[id] = input ? input.value.trim() : "";
    }

    if (!updated.title) {
      return toast("Fenoy aloha ny lohateny.");
    }

    if (
      page === "budget" &&
      (!updated.amount ||
       !Number.isFinite(Number(updated.amount)) ||
       Number(updated.amount) <= 0)
    ) {
      return toast("Ampidiro ny vola mihoatra ny aotra.");
    }

    if (page === "budget") {
      updated.amount = Number(updated.amount);
    }

    data[config.key][index] = updated;

    if (!saveData()) return;

    closeDialog(dialog);
    render();

    toast("Voatahiry ny fanovana ❤️");
  };
}

// ==============================
// COUPLE
// ==============================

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

              <button class="small-btn" data-edit-note="${index}">✏️</button>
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

  $$("[data-edit-note]", el).forEach(button => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.editNote);
      const note = data.notes[index];

      if (!note) return;

      const updated = prompt("Ovay ny hafatra:", note.text);

      if (updated === null) return;

      if (!updated.trim()) {
        return toast("Tsy azo avela ho foana ny hafatra.");
      }

      note.text = updated.trim();

      saveData();
      renderPageContent();

      toast("Voatahiry ny fanovana ❤️");
    });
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

// ==============================
// ACCOUNTS
// ==============================

function renderAccounts(el) {
  const providerNames = {
    "google.com": "Google",
    "phone": "Téléphone",
    "password": "Email / Mot de passe"
  };

  const providers = currentUser
    ? (currentUser.providerData || [])
        .map(provider => providerNames[provider.providerId] || provider.providerId)
        .join(", ")
    : "";

  const connectionStatus = cloudReady
    ? "Firebase: mifandray ✅"
    : currentUser
      ? "Firebase: mbola mampifandray..."
      : "Firebase: tsy mbola tafiditra";

  el.innerHTML = `
    <div class="two-col">
      <article class="panel">
        <h3>💾 Angona</h3>

        <p class="muted">
          Ny angona dia tehirizina amin'ny navigateur sy Firebase
          rehefa tafiditra amin'ny kaonty.
        </p>

        <p class="row-meta" id="firebaseStatus">
          ${connectionStatus}
        </p>

        ${currentUser ? `
          <p class="row-meta">
            Kaonty: ${esc(currentUser.email || currentUser.displayName || "Google")}
          </p>

          <p class="row-meta">
            Fomba fidirana: ${esc(providers || "Tsy fantatra")}
          </p>
        ` : ""}

        <button class="btn btn-primary" id="exportBtn">
          Misintona sauvegarde (JSON)
        </button>

        <div style="height:10px"></div>

        <label class="btn btn-light" for="importFile">
          Mamerina sauvegarde
        </label>

        <input id="importFile" type="file" accept="application/json" hidden>
      </article>

      <article class="panel">
        <h3>⚙️ Fikirana</h3>

        <p class="muted">Azonao ovaina ny endrika mazava na maizina.</p>

        <button class="btn btn-light" id="toggleTheme">
          Hanova endrika
        </button>

        <hr style="border:0;border-top:1px solid var(--line);margin:20px 0">

        <button class="btn btn-light" id="resetBtn">
          Fafao ny angona rehetra
        </button>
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

      data.budgetLimits ||= [];
      data.savingsGoals ||= [];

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

    data = {
      ...emptyData,
      plans: [],
      tasks: [],
      budget: [],
      budgetLimits: [],
      savingsGoals: [],
      courses: [],
      meals: [],
      learning: [],
      notes: []
    };

    saveData();
    applyTheme();
    go("home");

    toast("Voafafa ny angona.");
  });
}

// ==============================
// ADD ITEM
// ==============================

function openAdd(page, presetDate = "") {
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

  fieldsBox.innerHTML = config.fields.map(([id, label, type, options]) => {
    let defaultValue = "";

    if (page === "budget" && id === "scope") {
      defaultValue = budgetScope;
    }

    if (page === "budget" && id === "category") {
      defaultValue = "Sakafo";
    }

    return `
      <div class="form-field">
        <label for="f_${id}">${label}</label>

        ${type === "textarea"
          ? `<textarea id="f_${id}" name="${id}"></textarea>`
          : type === "select"
            ? `<select id="f_${id}" name="${id}">
                ${options.map(option => `
                  <option value="${esc(option)}" ${defaultValue === option ? "selected" : ""}>
                    ${esc(fieldOptionLabel(option))}
                  </option>
                `).join("")}
              </select>`
            : `<input id="f_${id}" name="${id}" type="${type}" ${type === "number" ? 'min="0" step="1"' : ""}>`
        }
      </div>
    `;
  }).join("");

  if (presetDate) {
    const dateInput = fieldsBox.querySelector('input[name="date"]');

    if (dateInput) dateInput.value = presetDate;
  }

  if (page === "budget") {
    const dateInput = fieldsBox.querySelector('input[name="date"]');

    if (dateInput) dateInput.value = localDateString(new Date());
  }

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
      return toast("Fenoy aloha ny lohateny.");
    }

    if (
      page === "budget" &&
      (!item.amount ||
       !Number.isFinite(Number(item.amount)) ||
       Number(item.amount) <= 0)
    ) {
      return toast("Ampidiro ny vola mihoatra ny aotra.");
    }

    if (page === "budget") {
      item.amount = Number(item.amount);
      item.scope ||= "commun";
      item.category ||= "Hafa";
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

// ==============================
// INITIALIZATION
// ==============================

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

  onAuthStateChanged(auth, user => {
    connectCloud(user);
  });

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
