
const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

function reply(statusCode, body) {
  return {
    statusCode,
    headers,
    body: JSON.stringify(body)
  };
}

exports.handler = async (event) => {
  try {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return reply(500, {
        error: "Missing Supabase environment variables"
      });
    }

    const base = supabaseUrl.replace(/\/$/, "");

    const supabaseHeaders = {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      "Content-Type": "application/json"
    };

    // GET: Retrieve both leaderboards
    if (event.httpMethod === "GET") {
      const weekStart = new Date(
        Date.now() - 7 * 24 * 60 * 60 * 1000
      ).toISOString();

      const select =
        "select=player_name,score,created_at&order=score.desc,created_at.asc&limit=10";

      const [allResponse, weeklyResponse] = await Promise.all([
        fetch(`${base}/rest/v1/scores?${select}`, {
          headers: supabaseHeaders
        }),

        fetch(
          `${base}/rest/v1/scores?${select}&created_at=gte.${encodeURIComponent(weekStart)}`,
          { headers: supabaseHeaders }
        )
      ]);

      if (!allResponse.ok || !weeklyResponse.ok) {
        const errorDetails = !allResponse.ok
          ? await allResponse.text()
          : await weeklyResponse.text();

        return reply(502, {
          error: "Unable to retrieve leaderboard",
          details: errorDetails
        });
      }

      const allTime = await allResponse.json();
      const weekly = await weeklyResponse.json();

      return reply(200, {
        allTime,
        weekly
      });
    }

    // POST: Save a score
    if (event.httpMethod === "POST") {
      let input;

      try {
        input = JSON.parse(event.body || "{}");
      } catch {
        return reply(400, { error: "Invalid JSON" });
      }

      const player_name = String(input.player_name || "")
        .trim()
        .slice(0, 20);

      const score = Number(input.score);

      if (!player_name) {
        return reply(400, { error: "Player name is required" });
      }

      if (
        !Number.isSafeInteger(score) ||
        score < 0 ||
        score > 1000000000
      ) {
        return reply(400, { error: "Invalid score" });
      }

      const saveResponse = await fetch(
        `${base}/rest/v1/scores`,
        {
          method: "POST",
          headers: {
            ...supabaseHeaders,
            Prefer: "return=minimal"
          },
          body: JSON.stringify({
            player_name,
            score
          })
        }
      );

      if (!saveResponse.ok) {
        return reply(502, {
          error: "Unable to save score",
          details: await saveResponse.text()
        });
      }

      return reply(201, { ok: true });
    }

    return reply(405, { error: "Method not allowed" });

  } catch (error) {
    return reply(500, {
      error: error.message || "Server error"
    });
  }
};
