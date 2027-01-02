
// Netlify Function: BOUNCE BLAST leaderboard and player statistics
// Required environment variables: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

const reply = (statusCode, body) => ({
  statusCode,
  headers,
  body: JSON.stringify(body)
});

function supabaseHeaders(extra = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!process.env.SUPABASE_URL || !key) {
    throw new Error("Missing Supabase environment variables");
  }

  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra
  };
}

async function readRows(url) {
  const response = await fetch(url, {
    headers: supabaseHeaders()
  });

  if (!response.ok) {
    throw new Error(`Supabase query failed: ${await response.text()}`);
  }

  return response.json();
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers,
      body: ""
    };
  }

  try {
    const base = process.env.SUPABASE_URL.replace(/\/$/, "");

    if (event.httpMethod === "GET") {
      const playerId = String(
        event.queryStringParameters?.player_id || ""
      ).trim();

      const weekStart = new Date(
        Date.now() - 7 * 24 * 60 * 60 * 1000
      ).toISOString();

      const columns = "select=player_name,custom_tag,score,created_at";
      const order = "&order=score.desc,created_at.asc&limit=10";

      const [allTime, weekly] = await Promise.all([
        readRows(`${base}/rest/v1/scores?${columns}${order}`),
        readRows(
          `${base}/rest/v1/scores?${columns}${order}&created_at=gte.${encodeURIComponent(weekStart)}`
        )
      ]);

      let playerStats = null;

      if (playerId && playerId.length <= 100) {
        const encodedId = encodeURIComponent(playerId);

        const playerRows = await readRows(
          `${base}/rest/v1/scores?select=score,created_at&player_id=eq.${encodedId}&order=created_at.desc&limit=1000`
        );

        if (playerRows.length) {
          const personalBest = Math.max(
            ...playerRows.map(row => Number(row.score) || 0)
          );

          const latestScore = Number(playerRows[0].score) || 0;

          const higherRows = await readRows(
            `${base}/rest/v1/scores?select=id&score=gt.${personalBest}&limit=1000`
          );

          playerStats = {
            gamesPlayed: playerRows.length,
            personalBest,
            latestScore,
            leaderboardPosition: higherRows.length + 1
          };
        } else {
          playerStats = {
            gamesPlayed: 0,
            personalBest: 0,
            latestScore: 0,
            leaderboardPosition: null
          };
        }
      }

      return reply(200, {
        allTime,
        weekly,
        playerStats
      });
    }

    if (event.httpMethod === "POST") {
      let input;

      try {
        input = JSON.parse(event.body || "{}");
      } catch {
        return reply(400, {
          error: "Invalid JSON"
        });
      }

      const player_name = String(
        input.player_name || ""
      ).trim().slice(0, 20);

      const player_id = String(
        input.player_id || ""
      ).trim();

      const custom_tag = String(
        input.custom_tag || ""
      ).trim().slice(0, 10);

      const score = Number(input.score);

      if (!player_name) {
        return reply(400, {
          error: "A player name is required"
        });
      }

      if (player_id.length < 8 || player_id.length > 100) {
        return reply(400, {
          error: "Invalid player identifier"
        });
      }

      if (
        !Number.isSafeInteger(score) ||
        score < 0 ||
        score > 1000000000
      ) {
        return reply(400, {
          error: "Invalid score"
        });
      }

      const response = await fetch(
        `${base}/rest/v1/scores`,
        {
          method: "POST",
          headers: supabaseHeaders({
            Prefer: "return=representation"
          }),
          body: JSON.stringify({
            player_name,
            player_id,
            custom_tag,
            score
          })
        }
      );

      if (!response.ok) {
        return reply(502, {
          error: "Supabase could not save the score",
          detail: await response.text()
        });
      }

      const savedRows = await response.json();

      return reply(201, {
        ok: true,
        score: savedRows[0] || null
      });
    }

    return reply(405, {
      error: "Method not allowed"
    });

  } catch (error) {
    return reply(500, {
      error: error.message || "Server error"
    });
  }
};
