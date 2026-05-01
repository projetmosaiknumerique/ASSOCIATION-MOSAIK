const state = {
  charts: {},
  produits: [],
  clients: [],
  fournisseurs: [],
  commandes: [],
  insights: { alertesPrioritaires: [], topSorties: [] },
  dashboard: { stats: {}, mouvements: [] },
  edit: { produit: null, client: null, fournisseur: null, commande: null },
  search: "",
  soundOn: true,
  sessionStartedAt: 0,
};

const el = {
  login: document.getElementById("login"),
  app: document.getElementById("app"),
  loginForm: document.getElementById("loginForm"),
  username: document.getElementById("username"),
  password: document.getElementById("password"),
  togglePasswordBtn: document.getElementById("togglePasswordBtn"),
  loginBtn: document.getElementById("loginBtn"),
  loginError: document.getElementById("loginError"),
  welcome: document.getElementById("welcome"),
  sessionTimer: document.getElementById("sessionTimer"),
  sessionAverage: document.getElementById("sessionAverage"),
  screenTimeSuggestion: document.getElementById("screenTimeSuggestion"),
  themeSelect: document.getElementById("themeSelect"),
  globalSearch: document.getElementById("globalSearch"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  soundToggleBtn: document.getElementById("soundToggleBtn"),
  refreshBtn: document.getElementById("refreshBtn"),
  logoutBtn: document.getElementById("logoutBtn"),
  stats: document.getElementById("stats"),
  mvtChart: document.getElementById("mvtChart"),
  stockChart: document.getElementById("stockChart"),
  produitsBody: document.getElementById("produitsBody"),
  clientsBody: document.getElementById("clientsBody"),
  fournisseursBody: document.getElementById("fournisseursBody"),
  commandesBody: document.getElementById("commandesBody"),
  produitForm: document.getElementById("produitForm"),
  clientForm: document.getElementById("clientForm"),
  fournisseurForm: document.getElementById("fournisseurForm"),
  commandeForm: document.getElementById("commandeForm"),
  cancelProduitEdit: document.getElementById("cancelProduitEdit"),
  cancelClientEdit: document.getElementById("cancelClientEdit"),
  cancelFournisseurEdit: document.getElementById("cancelFournisseurEdit"),
  cancelCommandeEdit: document.getElementById("cancelCommandeEdit"),
  chatFab: document.getElementById("chatFab"),
  chatWidget: document.getElementById("chatWidget"),
  closeChat: document.getElementById("closeChat"),
  chatBox: document.getElementById("chatBox"),
  typing: document.getElementById("typing"),
  chatForm: document.getElementById("chatForm"),
  chatInput: document.getElementById("chatInput"),
  insightsList: document.getElementById("insightsList"),
  topSortiesList: document.getElementById("topSortiesList"),
  searchMeta: document.getElementById("searchMeta"),
  toastContainer: document.getElementById("toastContainer"),
  appCursor: document.getElementById("appCursor"),
  sidebarPdfBtn: document.getElementById("sidebarPdfBtn"),
  sidebarCsvBtn: document.getElementById("sidebarCsvBtn"),
  csvDialog: document.getElementById("csvDialog"),
  csvDialogForm: document.getElementById("csvDialogForm"),
  csvDialogCancel: document.getElementById("csvDialogCancel"),
  csvEntity: document.getElementById("csvEntity"),
  csvFile: document.getElementById("csvFile"),
  csvSubmitBtn: document.getElementById("csvSubmitBtn"),
  chatStack: document.getElementById("chatStack"),
};

let refreshTimer = null;
let sessionTimerInterval = null;
let sessionMetricsSaved = false;
const isLoginPage = !!document.getElementById("loginForm");
const isDashboardPage = !!document.getElementById("app") && !!document.getElementById("globalSearch");
const AVG_STORAGE_KEY = "senebSessionMetrics";
const appRoot = (() => {
  const p = window.location.pathname;
  const marker = "/backend/public/";
  const i = p.toLowerCase().indexOf(marker);
  if (i >= 0) return p.slice(0, i);
  return p.replace(/\/[^/]*$/, "");
})();

const q = (s) => document.querySelector(s);
const qa = (s) => Array.from(document.querySelectorAll(s));
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
function mark(text) {
  const raw = String(text ?? "");
  if (!state.search) return escapeHtml(raw);
  const safe = escapeHtml(raw);
  const terms = state.search.split(/\s+/).filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!terms.length) return safe;
  const rx = new RegExp(`(${terms.join("|")})`, "gi");
  return safe.replace(rx, "<span class=\"hl\">$1</span>");
}

async function api(path, options = {}) {
  const makeReq = (url) => fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let res = await makeReq(`${appRoot}/api${path}`);
  let contentType = res.headers.get("content-type") || "";
  if (res.status === 404 || contentType.includes("text/html")) {
    res = await makeReq(`${appRoot}/index.php/api${path}`);
    contentType = res.headers.get("content-type") || "";
  }
  const data = contentType.includes("application/json") ? await res.json().catch(() => ({})) : {};
  if (!res.ok) throw new Error(data.message || `Erreur API (${res.status})`);
  return data;
}

async function downloadResumePdf() {
  const candidates = [`${appRoot}/backend/public/resume-donnees-pdf.php`];
  let lastErr = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) {
        lastErr = new Error(`Erreur ${res.status}`);
        continue;
      }
      const blob = await res.blob();
      if (!blob.size || (blob.type && blob.type.includes("text"))) {
        lastErr = new Error("Réponse invalide : reconnectez-vous si besoin.");
        continue;
      }
      const dispo = res.headers.get("Content-Disposition") || "";
      let fname = `resume-donnees-seneb-${new Date().toISOString().slice(0, 10)}.pdf`;
      const m = dispo.match(/filename="?([^";]+)"?/i);
      if (m) fname = m[1].trim();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2500);
      playPdfReadyMelody();
      toast("PDF généré et téléchargé.", "success", 4000);
      return;
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
    }
  }
  throw lastErr || new Error("Téléchargement impossible.");
}

async function apiMultipart(path, formData) {
  const req = (url) => fetch(url, { method: "POST", body: formData, credentials: "include" });
  let res = await req(`${appRoot}/api${path}`);
  let contentType = res.headers.get("content-type") || "";
  if (res.status === 404 || contentType.includes("text/html")) {
    res = await req(`${appRoot}/index.php/api${path}`);
    contentType = res.headers.get("content-type") || "";
  }
  const data = contentType.includes("application/json") ? await res.json().catch(() => ({})) : {};
  if (!res.ok) throw new Error(data.message || `Erreur API (${res.status})`);
  return data;
}

function animateBg() {
  const canvas = document.getElementById("fxCanvas");
  const ctx = canvas?.getContext("2d");
  if (!ctx) return;
  const dots = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.0012, vy: (Math.random() - 0.5) * 0.0012 }));
  const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
  const draw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dots.forEach((d) => {
      d.x += d.vx; d.y += d.vy;
      if (d.x < 0 || d.x > 1) d.vx *= -1;
      if (d.y < 0 || d.y > 1) d.vy *= -1;
      ctx.beginPath();
      ctx.fillStyle = "#0ea5e9";
      ctx.arc(d.x * canvas.width, d.y * canvas.height, 1.2, 0, Math.PI * 2);
      ctx.fill();
    });
    requestAnimationFrame(draw);
  };
  resize();
  draw();
  window.addEventListener("resize", resize);
}

function setTheme(theme) {
  renderCharts();
}

function switchTab(id) {
  qa(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
  qa(".panel").forEach((p) => p.classList.toggle("active", p.id === id));
}

function goToEntityTab(tabId) {
  if (!tabId) return;
  switchTab(tabId);
  const panel = document.getElementById(tabId);
  const wrap = panel?.querySelector(".table-wrap");
  requestAnimationFrame(() => {
    wrap?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

function setLoggedIn(username) {
  if (isLoginPage) {
    window.location.href = `${appRoot}/backend/public/app.html`;
    return;
  }
  if (el.login) el.login.classList.add("hidden");
  if (el.app) el.app.classList.remove("hidden");
  if (el.welcome) el.welcome.textContent = `Connecté: ${username}`;
  if (!state.sessionStartedAt) {
    const saved = Number(window.sessionStorage.getItem("senebSessionStartedAt") || 0);
    state.sessionStartedAt = saved || Date.now();
    window.sessionStorage.setItem("senebSessionStartedAt", String(state.sessionStartedAt));
  }
  sessionMetricsSaved = false;
  startSessionTimer();
  if (el.chatBox) {
    el.chatBox.innerHTML = "";
    addChat("bot", "👋 Bonjour ! Je peux vous orienter sur le stock, les clients, les fournisseurs et les commandes. Posez une question ou utilisez les raccourcis ci-dessous.");
  }
}

function setLoggedOut() {
  if (isDashboardPage) {
    window.location.href = `${appRoot}/index.php`;
    return;
  }
  if (el.app) el.app.classList.add("hidden");
  if (el.login) el.login.classList.remove("hidden");
  if (el.chatWidget) el.chatWidget.classList.add("hidden");
  setChatOpenUi(false);
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (sessionTimerInterval) {
    clearInterval(sessionTimerInterval);
    sessionTimerInterval = null;
  }
  saveSessionMetrics();
  state.sessionStartedAt = 0;
  window.sessionStorage.removeItem("senebSessionStartedAt");
  if (el.password) el.password.value = "";
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function readSessionMetrics() {
  try {
    const raw = window.localStorage.getItem(AVG_STORAGE_KEY);
    if (!raw) return { totalMs: 0, sessions: 0 };
    const parsed = JSON.parse(raw);
    const totalMs = Number(parsed?.totalMs || 0);
    const sessions = Number(parsed?.sessions || 0);
    return {
      totalMs: Number.isFinite(totalMs) && totalMs > 0 ? totalMs : 0,
      sessions: Number.isFinite(sessions) && sessions > 0 ? sessions : 0,
    };
  } catch (_) {
    return { totalMs: 0, sessions: 0 };
  }
}

function writeSessionMetrics(metrics) {
  window.localStorage.setItem(AVG_STORAGE_KEY, JSON.stringify(metrics));
}

function renderAverageSession() {
  if (!el.sessionAverage) return;
  const metrics = readSessionMetrics();
  const avgMs = metrics.sessions > 0 ? Math.floor(metrics.totalMs / metrics.sessions) : 0;
  el.sessionAverage.textContent = `Moyenne ${formatDuration(avgMs)}`;
}

function saveSessionMetrics() {
  if (sessionMetricsSaved || !state.sessionStartedAt) return;
  const elapsedMs = Date.now() - state.sessionStartedAt;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 1000) return;
  const metrics = readSessionMetrics();
  writeSessionMetrics({
    totalMs: metrics.totalMs + elapsedMs,
    sessions: metrics.sessions + 1,
  });
  sessionMetricsSaved = true;
}

function startSessionTimer() {
  if (!el.sessionTimer || !state.sessionStartedAt) return;
  if (sessionTimerInterval) clearInterval(sessionTimerInterval);
  renderAverageSession();
  const tick = () => {
    el.sessionTimer.textContent = `Session ${formatDuration(Date.now() - state.sessionStartedAt)}`;
  };
  tick();
  sessionTimerInterval = setInterval(tick, 1000);
}

function addChat(sender, text) {
  const div = document.createElement("div");
  div.className = `bubble ${sender}`;
  const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const prefix = sender === "bot" ? "Assistant" : "Vous";
  div.textContent = `${prefix} · ${stamp}\n${text}`;
  el.chatBox.appendChild(div);
  el.chatBox.scrollTop = el.chatBox.scrollHeight;
}

function toast(message, type = "success", durationMs = 2800) {
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.textContent = message;
  el.toastContainer.appendChild(node);
  if (type !== "success") playAlertSound(type === "error" ? 540 : 740, 0.12);
  setTimeout(() => node.remove(), durationMs);
}

function playAlertSound(freq = 620, duration = 0.08) {
  if (!state.soundOn) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.value = 0.02;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}

/** Double bipe ascendant : export PDF prêt */
function playPdfReadyMelody() {
  if (!state.soundOn) return;
  playAlertSound(660, 0.07);
  window.setTimeout(() => playAlertSound(880, 0.1), 100);
}

/** Triple bipe : import CSV terminé */
function playCsvReadyMelody() {
  if (!state.soundOn) return;
  playAlertSound(523, 0.06);
  window.setTimeout(() => playAlertSound(659, 0.07), 95);
  window.setTimeout(() => playAlertSound(784, 0.09), 210);
}

function notifyStockVariation(previousProduits) {
  if (!Array.isArray(previousProduits) || previousProduits.length === 0 || !Array.isArray(state.produits)) return;
  const prevMap = new Map(previousProduits.map((p) => [String(p.id_produits), Number(p.quantite || 0)]));
  let changes = 0;
  for (const p of state.produits) {
    const key = String(p.id_produits);
    if (!prevMap.has(key)) continue;
    const before = prevMap.get(key);
    const after = Number(p.quantite || 0);
    if (before !== after) changes += 1;
  }
  if (changes > 0) {
    playAlertSound(920, 0.14);
    toast(`Variation de stock détectée sur ${changes} produit(s).`, "success");
  }
}

function withSearch(items, getter) {
  if (!state.search) return items;
  const s = state.search.toLowerCase();
  return items.filter((item) => getter(item).toLowerCase().includes(s));
}

function renderStats() {
  const s = state.dashboard.stats || {};
  const entries = [
    ["Produits", s.produits || 0, "produits"],
    ["Alertes stock", s.faibleStock || 0, "produits"],
    ["Mouvements", s.mouvements || 0, ""],
    ["Clients", s.clients || 0, "clients"],
    ["Fournisseurs", s.fournisseurs || 0, "fournisseurs"],
    ["Commandes", s.commandes || 0, "commandes"],
  ];
  el.stats.innerHTML = entries.map(([k, v, tab]) => {
    const nav = tab ? ` data-nav-tab="${tab}"` : "";
    const cls = tab ? "kpi kpi--nav" : "kpi";
    const hint = tab ? " title=\"Voir le détail dans l'onglet correspondant\"" : "";
    const a11y = tab ? " role=\"button\" tabindex=\"0\"" : "";
    return `<div class="${cls}"${nav}${hint}${a11y}><div class="label">${k}</div><div class="value">${v}</div></div>`;
  }).join("");
}

function upsertChart(key, canvas, config) {
  if (!canvas || typeof Chart === "undefined") return;
  if (state.charts[key]) {
    state.charts[key].data = config.data;
    state.charts[key].options = config.options;
    state.charts[key].update();
  } else {
    state.charts[key] = new Chart(canvas, config);
  }
}

function renderCharts() {
  const text = getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#1f2a44";
  const brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#16c9d6";
  const brand2 = getComputedStyle(document.documentElement).getPropertyValue("--brand2").trim() || "#7357ff";
  const m = state.dashboard.mouvements || [];
  upsertChart("mvt", el.mvtChart, {
    type: "line",
    data: {
      labels: m.map((x) => x.jour),
      datasets: [
        { label: "Entrees", data: m.map((x) => Number(x.entrees || 0)), borderColor: brand, backgroundColor: brand, tension: 0.35, fill: false },
        { label: "Sorties", data: m.map((x) => Number(x.sorties || 0)), borderColor: brand2, backgroundColor: brand2, tension: 0.35, fill: false },
      ],
    },
    options: { responsive: true, plugins: { legend: { labels: { color: text } } }, scales: { x: { ticks: { color: text } }, y: { ticks: { color: text } } } },
  });

  const g = { disponible: 0, faible: 0, rupture: 0 };
  state.produits.forEach((p) => { g[p.statut] = (g[p.statut] || 0) + 1; });
  upsertChart("stock", el.stockChart, {
    type: "doughnut",
    data: { labels: ["Disponible", "Faible", "Rupture"], datasets: [{ data: [g.disponible, g.faible, g.rupture], backgroundColor: ["#22c55e", "#f59e0b", "#ef4444"] }] },
    options: { plugins: { legend: { labels: { color: text } } } },
  });
}

function renderProduits() {
  const rows = withSearch(state.produits, (p) => `${p.nom} ${p.reference} ${p.circuit_vente || ""} ${p.entreprise_recyclage || ""} ${p.categories_noms || ""}`);
  updateSearchMeta();
  if (!rows.length) {
    el.produitsBody.innerHTML = `<tr class="empty-row"><td colspan="7">Aucun produit trouvé.</td></tr>`;
    return;
  }
  el.produitsBody.innerHTML = rows.map((p) => {
    const circuit = p.circuit_vente || (p.etat_recyclage === "a_recycler" ? "Recyclage" : "Revente normale");
    const partenaire = p.entreprise_recyclage ? mark(p.entreprise_recyclage) : "—";
    const cat = (p.categories_noms || "").trim();
    const sub = cat ? `<div class="recycle-sub">${mark(cat)}</div>` : "";
    const circuitClass = circuit === "Recyclage" ? "circuit-recyclage" : "circuit-revente";
    return `<tr>
      <td>${mark(p.nom)}</td><td>${mark(p.reference)}</td><td>${mark(p.quantite)}</td>
      <td><span class="badge ${p.statut}">${mark(p.statut)}</span></td>
      <td><span class="badge ${circuitClass}">${mark(circuit)}</span></td>
      <td><span class="badge-recycle">${partenaire}</span>${sub}</td>
      <td><div class="actions"><button type="button" data-ep="${p.id_produits}">Edit</button><button type="button" data-dp="${p.id_produits}">Del</button></div></td>
    </tr>`;
  }).join("");
}
function renderClients() {
  const rows = withSearch(state.clients, (c) => `${c.nom || ""} ${c.prenom || ""} ${c.email || ""} ${c.entreprise || ""}`);
  if (!rows.length) {
    el.clientsBody.innerHTML = `<tr class="empty-row"><td colspan="5">Aucun client trouvé.</td></tr>`;
    return;
  }
  el.clientsBody.innerHTML = rows.map((c) => `
    <tr>
      <td>${mark(`${c.nom || ""} ${c.prenom || ""}`)}</td><td>${mark(c.email || "")}</td><td>${mark(c.telephone || "")}</td><td>${mark(c.ville || "")}</td>
      <td><div class="actions"><button type="button" data-ec="${c.ID_client}">Edit</button><button type="button" data-dc="${c.ID_client}">Del</button></div></td>
    </tr>`).join("");
}
function renderFournisseurs() {
  const rows = withSearch(state.fournisseurs, (f) => `${f.nom_entreprise || ""} ${f.email || ""} ${f.ville || ""}`);
  if (!rows.length) {
    el.fournisseursBody.innerHTML = `<tr class="empty-row"><td colspan="5">Aucun fournisseur trouvé.</td></tr>`;
    return;
  }
  el.fournisseursBody.innerHTML = rows.map((f) => `
    <tr>
      <td>${mark(f.nom_entreprise || "")}</td><td>${mark(`${f.contact_nom || ""} ${f.contact_prenom || ""}`)}</td><td>${mark(f.email || "")}</td><td>${mark(f.ville || "")}</td>
      <td><div class="actions"><button data-ef="${f.id_fournisseur}">Edit</button><button data-df="${f.id_fournisseur}">Del</button></div></td>
    </tr>`).join("");
}
function renderCommandes() {
  const rows = withSearch(state.commandes, (o) => `${o.ID_commande || ""} ${o.description || ""} ${o.client_nom || ""} ${o.ID_client || ""}`);
  if (!el.commandesBody) return;
  if (!rows.length) {
    el.commandesBody.innerHTML = `<tr class="empty-row"><td colspan="6">Aucune commande trouvée.</td></tr>`;
    return;
  }
  el.commandesBody.innerHTML = rows.map((o) => `
    <tr>
      <td>${mark((o.date_cmd || "").slice(0, 19).replace("T", " "))}</td><td>${mark(o.description || "")}</td><td>${mark(o.client_nom || `#${o.ID_client}`)}</td><td>${mark(o.ID_client || 0)}</td><td>active</td>
      <td><div class="actions"><button type="button" data-eo="${o.ID_commande}">Edit</button><button type="button" data-do="${o.ID_commande}">Del</button></div></td>
    </tr>`).join("");
}
function updateSearchMeta(count) {
  const pCount = withSearch(state.produits, (p) => `${p.nom} ${p.reference}`).length;
  const cCount = withSearch(state.clients, (c) => `${c.nom || ""} ${c.prenom || ""} ${c.email || ""} ${c.entreprise || ""}`).length;
  const fCount = withSearch(state.fournisseurs, (f) => `${f.nom_entreprise || ""} ${f.email || ""} ${f.ville || ""}`).length;
  const oCount = withSearch(state.commandes, (o) => `${o.ID_commande || ""} ${o.description || ""} ${o.client_nom || ""} ${o.ID_client || ""}`).length;
  const total = pCount + cCount + fCount + oCount;
  if (el.searchMeta) el.searchMeta.textContent = `Total ${total} • P:${pCount} C:${cCount} F:${fCount} O:${oCount}`;
}
function renderInsights() {
  if (!el.insightsList || !el.topSortiesList) return;
  el.insightsList.innerHTML = (state.insights.alertesPrioritaires || []).map((x) => `<li>⚠️ <strong>${x.nom}</strong> - ${x.quantite}/${x.seuil_alert}</li>`).join("") || "<li>Aucune alerte</li>";
  el.topSortiesList.innerHTML = (state.insights.topSorties || []).map((x) => `<li>📦 <strong>${x.nom}</strong> - ${x.total_sorties}</li>`).join("") || "<li>Aucune sortie</li>";
}
async function loadAll() {
  const [dashboard, produits, clients, fournisseurs, commandes, insights] = await Promise.all([
    api("/dashboard"),
    api("/produits"),
    api("/clients"),
    api("/fournisseurs"),
    api("/commandes"),
    api("/insights"),
  ]);
  state.dashboard = dashboard;
  state.produits = produits;
  state.clients = clients;
  state.fournisseurs = fournisseurs;
  state.commandes = commandes;
  state.insights = insights;
  renderStats(); renderCharts(); renderProduits(); renderClients(); renderFournisseurs(); renderCommandes(); renderInsights(); updateSearchMeta(0);
}

async function refreshAll(manual = false) {
  const previousProduits = Array.isArray(state.produits) ? [...state.produits] : [];
  if (el.refreshBtn) {
    el.refreshBtn.disabled = true;
    el.refreshBtn.classList.add("refreshing");
    el.refreshBtn.innerHTML = "<span class=\"spin\">🔄</span> Actualisation...";
  }
  try {
    await loadAll();
    notifyStockVariation(previousProduits);
    if (manual) toast("Données synchronisées.");
  } finally {
    if (el.refreshBtn) {
      el.refreshBtn.disabled = false;
      el.refreshBtn.classList.remove("refreshing");
      el.refreshBtn.textContent = "🔄 Actualiser";
    }
  }
}

function resetFormEdit() {
  state.edit = { produit: null, client: null, fournisseur: null, commande: null };
  if (el.produitForm) el.produitForm.reset();
  if (el.clientForm) el.clientForm.reset();
  if (el.fournisseurForm) el.fournisseurForm.reset();
  if (el.commandeForm) el.commandeForm.reset();
  if (el.cancelProduitEdit) el.cancelProduitEdit.classList.add("hidden");
  if (el.cancelClientEdit) el.cancelClientEdit.classList.add("hidden");
  if (el.cancelFournisseurEdit) el.cancelFournisseurEdit.classList.add("hidden");
  if (el.cancelCommandeEdit) el.cancelCommandeEdit.classList.add("hidden");
}

if (el.loginForm) {
  if (el.togglePasswordBtn && el.password) {
    el.togglePasswordBtn.addEventListener("click", () => {
      const isHidden = el.password.type === "password";
      el.password.type = isHidden ? "text" : "password";
      el.togglePasswordBtn.textContent = isHidden ? "🙈" : "👁";
      el.togglePasswordBtn.setAttribute("aria-pressed", isHidden ? "true" : "false");
      el.togglePasswordBtn.setAttribute("aria-label", isHidden ? "Masquer le mot de passe" : "Afficher le mot de passe");
      el.togglePasswordBtn.setAttribute("title", isHidden ? "Masquer le mot de passe" : "Afficher le mot de passe");
    });
  }
  el.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    el.loginError.classList.add("hidden");
    el.loginBtn.disabled = true;
    el.loginBtn.textContent = "Connexion...";
    try {
      const username = el.username.value.trim();
      const password = el.password.value.trim();
      if (!username || !password) throw new Error("Saisis username et mot de passe");
      const res = await api("/login", { method: "POST", body: JSON.stringify({ username, password }) });
      setLoggedIn(res.username);
    } catch (err) {
      el.loginError.textContent = `Connexion refusée. ${err.message}`;
      el.loginError.classList.remove("hidden");
      el.loginError.setAttribute("tabindex", "-1");
      el.loginError.focus();
    } finally {
      el.loginBtn.disabled = false;
      el.loginBtn.textContent = "Se connecter";
    }
  });
}

if (el.refreshBtn) {
  el.refreshBtn.addEventListener("click", () => {
    refreshAll(true).catch((err) => {
      toast(`Actualisation impossible: ${err.message}`, "error");
    });
  });
}
if (el.logoutBtn) el.logoutBtn.addEventListener("click", async () => { try { await api("/logout", { method: "POST", body: "{}" }); } catch (_) {} setLoggedOut(); });
if (el.themeSelect) el.themeSelect.addEventListener("change", () => setTheme("light"));
if (el.globalSearch) {
  el.globalSearch.addEventListener("input", (e) => {
    state.search = e.target.value.trim();
    renderProduits(); renderClients(); renderFournisseurs(); renderCommandes(); updateSearchMeta(0);
    if (el.clearSearchBtn) el.clearSearchBtn.classList.toggle("hidden", !state.search);
  });
}
if (el.clearSearchBtn) {
  el.clearSearchBtn.addEventListener("click", () => {
    state.search = "";
    if (el.globalSearch) el.globalSearch.value = "";
    renderProduits(); renderClients(); renderFournisseurs(); renderCommandes(); updateSearchMeta(0);
    el.clearSearchBtn.classList.add("hidden");
    if (el.globalSearch) el.globalSearch.focus();
  });
}
if (el.soundToggleBtn) {
  el.soundToggleBtn.addEventListener("click", () => {
    state.soundOn = !state.soundOn;
    el.soundToggleBtn.textContent = state.soundOn ? "🔔 Sons" : "🔕 Sons";
    toast(state.soundOn ? "Sons activés." : "Sons coupés.");
  });
}
function setChatOpenUi(open) {
  document.body.classList.toggle("chat-open", !!open);
  if (el.chatFab) {
    el.chatFab.setAttribute("aria-expanded", open ? "true" : "false");
    el.chatFab.setAttribute("title", open ? "Fermer l’assistant" : "Ouvrir l’assistant (⚡)");
  }
  if (el.chatWidget) {
    el.chatWidget.setAttribute("aria-hidden", open ? "false" : "true");
  }
}

function openChatPanel() {
  if (!el.chatWidget) return;
  el.chatWidget.classList.remove("hidden");
  setChatOpenUi(true);
  el.chatInput?.focus();
}

function closeChatPanel() {
  if (!el.chatWidget) return;
  el.chatWidget.classList.add("hidden");
  setChatOpenUi(false);
}

if (el.appCursor && window.matchMedia("(pointer:fine)").matches) {
  el.appCursor.classList.remove("hidden");
  const loginCard = document.querySelector(".login-card");
  document.addEventListener("mousemove", (e) => {
    if (document.body.classList.contains("csv-dialog-open")) {
      el.appCursor.classList.add("hidden");
      return;
    }
    el.appCursor.classList.remove("hidden");
    el.appCursor.style.left = `${e.clientX}px`;
    el.appCursor.style.top = `${e.clientY}px`;
    if (isLoginPage && loginCard instanceof HTMLElement) {
      const r = loginCard.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (inside) {
        const rx = ((e.clientX - r.left) / r.width - 0.5) * 8;
        const ry = ((e.clientY - r.top) / r.height - 0.5) * -8;
        loginCard.style.transform = `perspective(700px) rotateX(${ry}deg) rotateY(${rx}deg) translateY(-2px)`;
        loginCard.classList.add("cursor-touch");
      } else {
        loginCard.style.transform = "";
        loginCard.classList.remove("cursor-touch");
      }
    }
  });
  document.addEventListener("mousedown", () => el.appCursor.classList.add("active"));
  document.addEventListener("mouseup", () => el.appCursor.classList.remove("active"));
}
qa(".tab").forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));

if (el.stats) {
  el.stats.addEventListener("click", (e) => {
    const kpi = e.target.closest(".kpi[data-nav-tab]");
    if (!kpi) return;
    const tab = kpi.getAttribute("data-nav-tab");
    if (tab) goToEntityTab(tab);
  });
  el.stats.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const kpi = e.target.closest(".kpi[data-nav-tab]");
    if (!kpi) return;
    e.preventDefault();
    const tab = kpi.getAttribute("data-nav-tab");
    if (tab) goToEntityTab(tab);
  });
}

if (el.sidebarPdfBtn && isDashboardPage) {
  el.sidebarPdfBtn.addEventListener("click", () => {
    downloadResumePdf().catch((err) => {
      toast(`PDF : ${err.message}`, "error");
    });
  });
}
if (el.sidebarCsvBtn && el.csvDialog) {
  el.sidebarCsvBtn.addEventListener("click", () => {
    document.body.classList.add("csv-dialog-open");
    el.csvDialog.showModal();
  });
}

async function runCsvImport() {
  const file = el.csvFile?.files?.[0];
  if (!file) {
    toast("Choisissez un fichier CSV.", "error");
    return;
  }
  const fd = new FormData();
  fd.append("entity", el.csvEntity.value);
  fd.append("file", file, file.name);
  if (el.csvSubmitBtn) {
    el.csvSubmitBtn.disabled = true;
    el.csvSubmitBtn.textContent = "Injection en cours…";
  }
  try {
    const res = await apiMultipart("/import/csv", fd);
    playCsvReadyMelody();
    toast(`${res.message} (${res.inserted} ligne(s), ${res.skipped} ignorée(s)).`, "success", 4200);
    el.csvDialogForm?.reset();
    el.csvDialog?.close();
    await refreshAll(false);
  } catch (err) {
    toast(`Import : ${err.message}`, "error");
  } finally {
    if (el.csvSubmitBtn) {
      el.csvSubmitBtn.disabled = false;
      el.csvSubmitBtn.textContent = "Injecter dans la base";
    }
  }
}

if (el.csvDialog) {
  el.csvDialog.addEventListener("close", () => {
    document.body.classList.remove("csv-dialog-open");
  });
}
if (el.csvDialogCancel && el.csvDialog) {
  el.csvDialogCancel.addEventListener("click", () => el.csvDialog.close());
}
if (el.csvDialogForm && el.csvEntity && el.csvFile) {
  el.csvDialogForm.addEventListener("submit", (e) => {
    e.preventDefault();
    runCsvImport();
  });
}

if (el.chatFab && el.chatWidget) {
  el.chatFab.addEventListener("click", (e) => {
    e.stopPropagation();
    if (el.chatWidget.classList.contains("hidden")) openChatPanel();
    else closeChatPanel();
  });
}
if (el.closeChat && el.chatWidget) {
  el.closeChat.addEventListener("click", (e) => {
    e.stopPropagation();
    closeChatPanel();
  });
}

if (el.produitForm) el.produitForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = { nom: q("#p_nom").value.trim(), reference: q("#p_ref").value.trim(), quantite: Number(q("#p_qte").value), seuil_alert: Number(q("#p_seuil").value), prix_vente: Number(q("#p_prix").value), etat_recyclage: q("#p_etat_recyclage").value };
  if (state.edit.produit) await api(`/produits/${state.edit.produit}`, { method: "PUT", body: JSON.stringify(payload) });
  else await api("/produits", { method: "POST", body: JSON.stringify(payload) });
  toast("Produit enregistré.");
  resetFormEdit(); await loadAll();
});
if (el.clientForm) el.clientForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = { nom: q("#c_nom").value.trim(), prenom: q("#c_prenom").value.trim(), email: q("#c_email").value.trim(), telephone: q("#c_tel").value.trim(), entreprise: q("#c_ent").value.trim(), ville: q("#c_ville").value.trim(), statut: "actif" };
  if (state.edit.client) await api(`/clients/${state.edit.client}`, { method: "PUT", body: JSON.stringify(payload) });
  else await api("/clients", { method: "POST", body: JSON.stringify(payload) });
  toast("Client enregistré.");
  resetFormEdit(); await loadAll();
});
if (el.fournisseurForm) el.fournisseurForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = { nom_entreprise: q("#f_nom").value.trim(), contact_nom: q("#f_cn").value.trim(), contact_prenom: q("#f_cp").value.trim(), email: q("#f_email").value.trim(), ville: q("#f_ville").value.trim(), pays: q("#f_pays").value.trim(), statut: "actif" };
  if (state.edit.fournisseur) await api(`/fournisseurs/${state.edit.fournisseur}`, { method: "PUT", body: JSON.stringify(payload) });
  else await api("/fournisseurs", { method: "POST", body: JSON.stringify(payload) });
  toast("Fournisseur enregistré.");
  resetFormEdit(); await loadAll();
});
if (el.commandeForm) el.commandeForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = { description: `${q("#o_statut").value} | qte:${Number(q("#o_quantite").value)} | produit:${Number(q("#o_produit_id").value)}`, ID_client: Number(q("#o_client_id").value) };
  if (state.edit.commande) await api(`/commandes/${state.edit.commande}`, { method: "PUT", body: JSON.stringify(payload) });
  else await api("/commandes", { method: "POST", body: JSON.stringify(payload) });
  toast("Commande enregistrée.");
  resetFormEdit(); await loadAll();
});
[el.cancelProduitEdit, el.cancelClientEdit, el.cancelFournisseurEdit, el.cancelCommandeEdit].forEach((b) => b && b.addEventListener("click", resetFormEdit));

document.addEventListener("click", async (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;
  const ep = t.getAttribute("data-ep"), dp = t.getAttribute("data-dp");
  const ec = t.getAttribute("data-ec"), dc = t.getAttribute("data-dc");
  const ef = t.getAttribute("data-ef"), df = t.getAttribute("data-df");
  const eo = t.getAttribute("data-eo"), d0 = t.getAttribute("data-do");

  if (ep) { const r = state.produits.find((x) => String(x.id_produits) === ep); if (!r) return; state.edit.produit = r.id_produits; q("#p_nom").value = r.nom || ""; q("#p_ref").value = r.reference || ""; q("#p_qte").value = r.quantite || 0; q("#p_seuil").value = r.seuil_alert || 5; q("#p_prix").value = r.prix_vente || 0; q("#p_etat_recyclage").value = r.etat_recyclage === "a_recycler" ? "a_recycler" : "reutilisable"; el.cancelProduitEdit.classList.remove("hidden"); }
  if (dp) {
    if (!confirm("Supprimer ce produit ?")) return;
    try {
      await api(`/produits/${dp}`, { method: "DELETE", body: "{}" });
      toast("Produit supprimé.", "error");
      await loadAll();
    } catch (err) { toast(err.message, "error"); }
  }
  if (ec) { const r = state.clients.find((x) => String(x.ID_client) === ec); if (!r) return; state.edit.client = r.ID_client; q("#c_nom").value = r.nom || ""; q("#c_prenom").value = r.prenom || ""; q("#c_email").value = r.email || ""; q("#c_tel").value = r.telephone || ""; q("#c_ent").value = r.entreprise || ""; q("#c_ville").value = r.ville || ""; el.cancelClientEdit.classList.remove("hidden"); }
  if (dc) {
    if (!confirm("Supprimer ce client ? Toutes ses commandes seront supprimées aussi.")) return;
    try {
      const delRes = await api(`/clients/${dc}`, { method: "DELETE", body: "{}" });
      const n = Number(delRes.commandes_supprimees ?? 0);
      toast(n > 0 ? `Client supprimé (${n} commande(s) supprimée(s)).` : "Client supprimé.", "error");
      await loadAll();
    } catch (err) { toast(err.message, "error"); }
  }
  if (ef) { const r = state.fournisseurs.find((x) => String(x.id_fournisseur) === ef); if (!r) return; state.edit.fournisseur = r.id_fournisseur; q("#f_nom").value = r.nom_entreprise || ""; q("#f_cn").value = r.contact_nom || ""; q("#f_cp").value = r.contact_prenom || ""; q("#f_email").value = r.email || ""; q("#f_ville").value = r.ville || ""; q("#f_pays").value = r.pays || ""; el.cancelFournisseurEdit.classList.remove("hidden"); }
  if (df) {
    if (!confirm("Supprimer ce fournisseur ?")) return;
    try {
      await api(`/fournisseurs/${df}`, { method: "DELETE", body: "{}" });
      toast("Fournisseur supprimé.", "error");
      await loadAll();
    } catch (err) { toast(err.message, "error"); }
  }
  if (eo) { const r = state.commandes.find((x) => String(x.ID_commande) === eo); if (!r) return; state.edit.commande = r.ID_commande; q("#o_produit_id").value = 0; q("#o_client_id").value = r.ID_client || 0; q("#o_quantite").value = 1; q("#o_statut").value = "en_cours"; if (el.cancelCommandeEdit) el.cancelCommandeEdit.classList.remove("hidden"); }
  if (d0) {
    if (!confirm("Supprimer cette commande ?")) return;
    try {
      await api(`/commandes/${d0}`, { method: "DELETE", body: "{}" });
      toast("Commande supprimée.", "error");
      await loadAll();
    } catch (err) { toast(err.message, "error"); }
  }
});

if (el.chatForm) el.chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = el.chatInput.value.trim();
  if (!text) return;
  addChat("user", text);
  el.chatInput.value = "";
  el.typing.classList.remove("hidden");
  try {
    const res = await api("/chatbot", { method: "POST", body: JSON.stringify({ message: text }) });
    addChat("bot", res.reply || "🤷 Pas de réponse.");
  } catch (err) {
    addChat("bot", `Erreur: ${err.message}`);
    toast(`Chatbot: ${err.message}`, "error");
  } finally {
    el.typing.classList.add("hidden");
  }
});
qa("[data-q]").forEach((b) => b.addEventListener("click", () => { el.chatInput.value = b.dataset.q || ""; el.chatForm.requestSubmit(); }));

window.addEventListener("beforeunload", saveSessionMetrics);
if (isLoginPage && el.username) {
  window.setTimeout(() => el.username.focus(), 0);
}

(async function bootstrap() {
  animateBg();
  if (el.themeSelect) el.themeSelect.value = "light";
  setTheme("light");
  try {
    const session = await api("/session");
    if (!session.authenticated) return setLoggedOut();
    if (isLoginPage) return setLoggedIn(session.username);
    if (isDashboardPage) {
      const saved = Number(window.sessionStorage.getItem("senebSessionStartedAt") || 0);
      state.sessionStartedAt = saved || Date.now();
      window.sessionStorage.setItem("senebSessionStartedAt", String(state.sessionStartedAt));
      sessionMetricsSaved = false;
      if (el.welcome) el.welcome.textContent = `Connecté: ${session.username}`;
      startSessionTimer();
      if (el.chatBox) {
        el.chatBox.innerHTML = "";
        addChat("bot", "✅ Assistant prêt. Ouvrez la fenêtre ⚡ en bas à droite pour poser vos questions.");
      }
      setChatOpenUi(false);
      await refreshAll(false);
      refreshTimer = setInterval(() => refreshAll(false).catch(() => setLoggedOut()), 25000);
    }
  } catch (_) {
    setLoggedOut();
  }
})();
