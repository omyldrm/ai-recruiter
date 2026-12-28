// Kleine hulpfuncties die op meerdere pagina's nodig zijn.
const $ = id => document.getElementById(id);

async function post(url, body) {
  const isForm = body instanceof FormData;
  let res;
  try {
    res = await fetch(url, { method: "POST", body: isForm ? body : JSON.stringify(body),
      headers: isForm ? {} : { "Content-Type": "application/json" } });
  } catch { throw new Error("De app draait niet meer. Start app.py opnieuw."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Er ging iets mis. Kijk in de terminal.");
  return data;
}

// ---------- Lichte en donkere modus ----------
function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const label = theme === "light" ? "Donkere modus" : "Lichte modus";
  $("theme").setAttribute("aria-label", label);
  $("theme").title = label;
}
setTheme(document.documentElement.dataset.theme);
$("theme").onclick = () => {
  const theme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  localStorage.setItem("theme", theme); // onthouden voor elke pagina en het volgende bezoek
  setTheme(theme);
};
// Staat de app in meerdere tabbladen open? Dan wisselen die mee.
addEventListener("storage", e => { if (e.key === "theme" && e.newValue) setTheme(e.newValue); });
