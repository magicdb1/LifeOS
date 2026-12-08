/**
 * Home screen widget for iPhone. Web apps cannot have widgets, so this builds a script for the
 * free "Scriptable" app: it signs in to the same Supabase account once (only a refresh token is
 * kept, in the iOS keychain) and shows today's habits, today's todos and the next exam.
 */
export function widgetScript(opts: { url: string; key: string; app: string; accent: string }) {
  const cfg = JSON.stringify(opts);
  return `// LifeOS Widget für Scriptable (https://scriptable.app)
// Einmal in Scriptable ausführen (▶︎) und anmelden, dann als Widget auf den Home-Bildschirm legen.
const CFG = ${cfg};
const TOKEN = "lifeos.refresh";

async function auth(grant, body) {
  const r = new Request(CFG.url + "/auth/v1/token?grant_type=" + grant);
  r.method = "POST";
  r.headers = { apikey: CFG.key, "Content-Type": "application/json" };
  r.body = JSON.stringify(body);
  const j = await r.loadJSON();
  if (!j.access_token) throw new Error(j.error_description || j.msg || "Anmeldung fehlgeschlagen");
  Keychain.set(TOKEN, j.refresh_token);
  return j.access_token;
}

async function login() {
  const a = new Alert();
  a.title = "LifeOS anmelden";
  a.message = "Dasselbe Konto wie in der App (Einstellungen → Synchronisation). Das Passwort wird nicht gespeichert.";
  a.addTextField("E-Mail");
  a.addSecureTextField("Passwort");
  a.addAction("Anmelden");
  a.addCancelAction("Abbrechen");
  if ((await a.present()) === -1) return null;
  return auth("password", { email: a.textFieldValue(0).trim(), password: a.textFieldValue(1) });
}

async function accessToken() {
  if (Keychain.contains(TOKEN)) {
    try { return await auth("refresh_token", { refresh_token: Keychain.get(TOKEN) }); }
    catch (e) { if (config.runsInWidget) throw e; Keychain.remove(TOKEN); }
  }
  return config.runsInWidget ? null : login();
}

async function rows(jwt, query) {
  const r = new Request(CFG.url + "/rest/v1/records?select=id,data&deleted=eq.false&" + query);
  r.headers = { apikey: CFG.key, Authorization: "Bearer " + jwt };
  const j = await r.loadJSON();
  if (!Array.isArray(j)) throw new Error(j.message || "Laden fehlgeschlagen");
  return j.map((x) => ({ id: x.id, ...x.data }));
}

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const enc = encodeURIComponent;

async function load(jwt) {
  const today = isoDay(new Date());
  const [habits, checks, todos, exams] = await Promise.all([
    rows(jwt, "tbl=eq.habits"),
    rows(jwt, "tbl=eq.habitChecks&id=like." + enc("*|" + today)),
    rows(jwt, "tbl=eq.todos&" + enc("data->>scope") + "=eq.day&" + enc("data->>period") + "=eq." + today),
    rows(jwt, "tbl=eq.exams&" + enc("data->>date") + "=gte." + today),
  ]);
  const done = new Set(checks.map((c) => c.habitId));
  const paused = (h) => (h.pauses || []).some((p) => p.from <= today && today <= p.to);
  const due = habits.filter((h) => !h.archived && !paused(h)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const exam = exams.sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")))[0];
  const examIn = exam ? Math.round((new Date(exam.date + "T00:00:00") - new Date(today + "T00:00:00")) / 864e5) : null;
  return {
    habits: due.map((h) => ({ emoji: h.emoji, name: h.name, done: done.has(h.id) })),
    todos: todos.filter((t) => !t.done).map((t) => t.title),
    todosDone: todos.filter((t) => t.done).length,
    exam: exam ? { title: exam.title, in: examIn } : null,
  };
}

const BG = new Color("#0b0b0f"), FG = new Color("#f0f0f3"), MUTED = new Color("#8b8b95"), ACCENT = new Color(CFG.accent);

function text(stack, s, size, color = FG, bold = false) {
  const t = stack.addText(s);
  t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}

function build(data, error) {
  const w = new ListWidget();
  w.backgroundColor = BG;
  w.url = CFG.app;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  const small = config.widgetFamily === "small";
  if (!data) {
    text(w, "LifeOS", 15, ACCENT, true);
    w.addSpacer(6);
    const t = text(w, error || "Script einmal in Scriptable öffnen und anmelden.", 12, MUTED);
    t.lineLimit = 4;
    return w;
  }
  const head = w.addStack();
  const n = data.habits.filter((h) => h.done).length;
  text(head, "Habits", 13, MUTED, true);
  head.addSpacer();
  text(head, n + "/" + data.habits.length, 13, n === data.habits.length && n > 0 ? ACCENT : FG, true);
  w.addSpacer(4);
  const row = w.addStack();
  row.spacing = 4;
  for (const h of data.habits.slice(0, small ? 6 : 10)) {
    const t = text(row, h.emoji, small ? 18 : 20);
    t.textOpacity = h.done ? 1 : 0.25;
  }
  if (!data.habits.length) text(row, "Keine Habits heute", 12, MUTED);
  w.addSpacer(8);
  if (!small) {
    text(w, "Todos heute" + (data.todosDone ? " · " + data.todosDone + " erledigt" : ""), 13, MUTED, true);
    w.addSpacer(2);
    if (!data.todos.length) text(w, data.todosDone ? "Alles erledigt 🎉" : "Nichts geplant", 13, FG);
    for (const t of data.todos.slice(0, 2)) text(w, "○ " + t, 13);
    if (data.todos.length > 2) text(w, "+" + (data.todos.length - 2) + " weitere", 12, MUTED);
    w.addSpacer();
  } else {
    w.addSpacer();
  }
  if (data.exam) {
    const when = data.exam.in === 0 ? "heute" : data.exam.in === 1 ? "morgen" : "in " + data.exam.in + " Tagen";
    text(w, "📝 " + data.exam.title.replace(/^Prüfung /, ""), small ? 12 : 13, FG, true);
    text(w, when, 12, data.exam.in <= 2 ? new Color("#ff7b72") : MUTED);
  } else {
    text(w, "Keine Prüfungen geplant", 12, MUTED);
  }
  return w;
}

let widget;
try {
  const jwt = await accessToken();
  widget = jwt ? build(await load(jwt)) : build(null);
} catch (e) {
  widget = build(null, "Fehler: " + e.message);
}
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
`;
}
