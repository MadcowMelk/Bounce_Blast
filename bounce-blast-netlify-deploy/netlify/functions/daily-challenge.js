
// Netlify Function: BOUNCE BLAST daily one-shot challenge
// Uses the same SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables as scores.js.

const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

const reply = (statusCode, body) => ({
  statusCode,
  headers,
  body: JSON.stringify(body)
});

function supabaseHeaders() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!process.env.SUPABASE_URL || !key) {
    throw new Error("Missing Supabase environment variables");
  }

  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Prefer: "return=representation"
  };
}

function centralDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function dateSeed(date) {
  let h = 2166136261;

  for (const c of date) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }

  return h >>> 0;
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  try {
    const base = process.env.SUPABASE_URL.replace(/\/$/, "");
    const h = supabaseHeaders();
    const today = centralDate();

    if (event.httpMethod === "GET") {
      const playerId = String(
        event.queryStringParameters?.player_id || ""
      );

      const select =
        "select=player_name,score,created_at&status=eq.submitted&order=score.desc,created_at.asc&limit=10";

      const [boardRes, playerRes] = await Promise.all([
        fetch(
          `${base}/rest/v1/daily_challenge_scores?${select}&challenge_date=eq.${today}`,
          { headers: h }
        ),
        playerId
          ? fetch(
              `${base}/rest/v1/daily_challenge_scores?select=id,status&challenge_date=eq.${today}&player_id=eq.${encodeURIComponent(playerId)}&limit=1`,
              { headers: h }
            )
          : Promise.resolve(null)
      ]);

      if (!boardRes.ok || (playerRes && !playerRes.ok)) {
        return reply(502, {
          error: "Could not load daily challenge data"
        });
      }

      const leaderboard = await boardRes.json();
      const playerRows = playerRes ? await playerRes.json() : [];

      return reply(200, {
        date: today,
        seed: dateSeed(today),
        played: playerRows.length > 0,
        leaderboard
      });
    }

    if (event.httpMethod === "POST") {
      let input;

      try {
        input = JSON.parse(event.body || "{}");
      } catch {
        return reply(400, { error: "Invalid JSON" });
      }

      const player_id = String(input.player_id || "").trim();
      const challenge_date = String(input.challenge_date || "");

      if (challenge_date !== today) {
        return reply(409, {
          error: "This daily challenge has expired. Load today's challenge."
        });
      }

      if (player_id.length < 8 || player_id.length > 100) {
        return reply(400, { error: "Invalid player identifier" });
      }

      if (input.action === "start") {
        const res = await fetch(
          `${base}/rest/v1/daily_challenge_scores`,
          {
            method: "POST",
            headers: h,
            body: JSON.stringify({
              challenge_date,
              player_id,
              status: "started"
            })
          }
        );

        if (res.status === 409) {
          return reply(409, {
            error: "You have already used today's shot."
          });
        }

        if (!res.ok) {
          return reply(502, {
            error: "Could not reserve today's attempt",
            detail: await res.text()
          });
        }

        return reply(201, { ok: true });
      }

      if (input.action === "submit") {
        const player_name = String(input.player_name || "")
          .trim()
          .slice(0, 20);

        const score = Number(input.score);

        if (!player_name) {
          return reply(400, { error: "A player name is required" });
        }

        if (
          !Number.isSafeInteger(score) ||
          score < 0 ||
          score > 1000000000
        ) {
          return reply(400, { error: "Invalid score" });
        }

        const url =
          `${base}/rest/v1/daily_challenge_scores?challenge_date=eq.${today}` +
          `&player_id=eq.${encodeURIComponent(player_id)}&status=eq.started`;

        const res = await fetch(url, {
          method: "PATCH",
          headers: {
            ...h,
            Prefer: "return=representation"
          },
          body: JSON.stringify({
            player_name,
            score,
            status: "submitted"
          })
        });

        if (!res.ok) {
          return reply(502, {
            error: "Could not save daily score",
            detail: await res.text()
          });
        }

        const rows = await res.json();

        if (!rows.length) {
          return reply(409, {
            error: "No active attempt was found. Today's shot may already have been submitted."
          });
        }

        return reply(200, { ok: true });
      }

      return reply(400, { error: "Unknown action" });
    }

    return reply(405, { error: "Method not allowed" });

  } catch (error) {
    return reply(500, {
      error: error.message || "Server error"
    });
  }
};
