// Kleiner Cloudflare Worker als Proxy für die DB-Schnittstelle "OpenBoards" (DB API Marketplace).
// Die Schlüssel liegen als Secrets im Worker, nicht in der Webseite:
//   DB_CLIENT_ID, DB_API_KEY  (Worker → Settings → Variables and Secrets; DB_API_KEY = Client-Secret)
//   ALLOW_ORIGIN              (optional, z. B. https://otrumpf.github.io; Vorgabe "*")
// In der Schulweg-Seite unter Einstellungen → Proxy-Adresse die Worker-URL eintragen (z. B. https://schulweg-db.<name>.workers.dev).
const UPSTREAM = "https://apis.deutschebahn.com/db-api-marketplace/apis/open-boards/v1";

export default {
  async fetch(req, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOW_ORIGIN || "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Accept, Content-Type, DB-Client-ID, DB-Api-Key",
      "Vary": "Origin"
    };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
    const url = new URL(req.url);
    if (!/^\/(departures|arrivals)$/.test(url.pathname)) return new Response("Not found", { status: 404, headers: cors });
    const body = await req.text();
    if (body.length > 4000) return new Response("Request too large", { status: 413, headers: cors });
    const r = await fetch(UPSTREAM + url.pathname, {
      method: "POST",
      headers: {
        "DB-Client-ID": env.DB_CLIENT_ID, "DB-Api-Key": env.DB_API_KEY,
        "Accept": "application/vnd.de.db.ris+json, application/problem+json, application/json;q=0.8", "Content-Type": "application/json"
      },
      body
    });
    return new Response(r.body, {
      status: r.status,
      headers: { ...cors, "Content-Type": r.headers.get("Content-Type") || "application/json" }
    });
  }
};
