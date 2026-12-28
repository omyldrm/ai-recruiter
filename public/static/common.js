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
