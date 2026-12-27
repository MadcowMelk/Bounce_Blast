// Netlify Function: BOUNCE BLAST leaderboard
// Required environment variables:
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY  (or a Supabase Secret API key)
const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

function reply(statusCode, body) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

function supabaseHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!process.env.SUPABASE_URL || !key) throw new Error("Missing Supabase environment variables");
  return { apikey: key, "Content-Type": "application/json", Prefer: "return=minimal" };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers, body: "" };
  try {
    const base = process.env.SUPABASE_URL.replace(/\/$/, "");
    const h = supabaseHeaders();

    if (event.httpMethod === "GET") {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
      const select = "select=player_name,score,created_at&order=score.desc,created_at.asc&limit=10";
      const [allRes, monthRes] = await Promise.all([
        fetch(`${base}/rest/v1/scores?${select}`, { headers: h }),
        fetch(`${base}/rest/v1/scores?${select}&created_at=gte.${encodeURIComponent(monthStart)}`, { headers: h })
      ]);
      if (!allRes.ok || !monthRes.ok) {
        const detail = !allRes.ok ? await allRes.text() : await monthRes.text();
        return reply(502, { error: "Supabase leaderboard query failed", detail });
      }
      return reply(200, { allTime: await allRes.json(), monthly: await monthRes.json() });
    }

    if (event.httpMethod === "POST") {
      let input;
      try { input = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "Invalid JSON" }); }
      const player_name = String(input.player_name || "").trim().slice(0, 20);
      const score = Number(input.score);
      if (!player_name) return reply(400, { error: "A player name is required" });
      if (!Number.isSafeInteger(score) || score < 0 || score > 1000000000) {
        return reply(400, { error: "Invalid score" });
      }
      const res = await fetch(`${base}/rest/v1/scores`, {
        method: "POST",
        headers: h,
        body: JSON.stringify({ player_name, score })
      });
      if (!res.ok) return reply(502, { error: "Supabase could not save the score", detail: await res.text() });
      return reply(201, { ok: true });
    }

    return reply(405, { error: "Method not allowed" });
  } catch (error) {
    return reply(500, { error: error.message || "Server error" });
  }
};
