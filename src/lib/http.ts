// Alle Abfragen laufen über eine kleine Warteschlange: Der MVG-Server antwortet bei vielen gleichzeitigen
// Anfragen (z. B. vom Handy aus) zeitweise mit Fehlern oder gar nicht. Deshalb höchstens MAX_PARALLEL
// gleichzeitig, mit Zeitlimit je Versuch und Wiederholung bei Aussetzern.
const MAX_PARALLEL = 3;
const RETRIES = 2;
let running = 0;
const waiting: Array<() => void> = [];

function slot(): Promise<void> {
  if (running < MAX_PARALLEL) { running++; return Promise.resolve(); }
  return new Promise(res => waiting.push(() => { running++; res(); }));
}
function release(): void {
  running--;
  const next = waiting.shift();
  if (next) next();
}
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

class HttpError extends Error {
  constructor(public status: number) { super("HTTP " + status); }
}

async function attempt<T>(url: string, timeoutMs: number, init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal, headers: { Accept: "application/json" } });
    if (!r.ok) throw new HttpError(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

export async function getJSON<T = any>(url: string, timeoutMs = 12000, init?: RequestInit): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= RETRIES; i++) {
    await slot();
    try {
      return await attempt<T>(url, timeoutMs, init);
    } catch (e) {
      lastErr = e;
      // 4xx außer 408/429 sind endgültig (falsche Anfrage), alles andere ist einen weiteren Versuch wert
      if (e instanceof HttpError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) throw e;
    } finally { release(); }
    if (i < RETRIES) await sleep(600 * (i + 1) + Math.random() * 300);
  }
  throw lastErr;
}
