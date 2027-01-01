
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

    // GET: Leaderboards and optional player statistics
    if (event.httpMethod === "GET") {
      const weekStart = new Date(
        Date.now() - 7 * 24 * 60 * 60 * 1000
      ).toISOString();

      const select =
        "select=player_name,player_id,custom_tag,score,created_at&order=score.desc,created_at.asc&limit=10";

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

      const playerId = String(
        event.queryStringParameters?.player_id || ""
      ).trim();

      let playerStats = null;

      if (playerId) {
        const playerUrl =
          `${base}/rest/v1/scores?` +
          `select=score,created_at&` +
          `player_id=eq.${encodeURIComponent(playerId)}&` +
          `order=created_at.desc&limit=10000`;

        const rankingUrl =
          `${base}/rest/v1/scores?` +
          `select=player_id,score&` +
          `player_id=not.is.null&limit=10000`;

        const [playerResponse, rankingResponse] =
          await Promise.all([
            fetch(playerUrl, { headers: supabaseHeaders }),
            fetch(rankingUrl, { headers: supabaseHeaders })
          ]);

        if (!playerResponse.ok || !rankingResponse.ok) {
          return reply(502, {
            error: "Unable to retrieve player statistics"
          });
        }

        const playerScores = await playerResponse.json();
        const rankingScores = await rankingResponse.json();

        if (playerScores.length) {
          const personalBest = Math.max(
            ...playerScores.map(row => Number(row.score))
          );

          const bestByPlayer = new Map();

          for (const row of rankingScores) {
            const id = row.player_id;
            const score = Number(row.score);

            if (
              !bestByPlayer.has(id) ||
              score > bestByPlayer.get(id)
            ) {
              bestByPlayer.set(id, score);
            }
          }

          const sortedBests = [...bestByPlayer.values()]
            .sort((a, b) => b - a);

          const position =
            sortedBests.findIndex(score => score === personalBest) + 1;

          playerStats = {
            gamesPlayed: playerScores.length,
            personalBest,
            latestScore: Number(playerScores[0].score),
            leaderboardPosition: position || null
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

    // POST: Save a completed game score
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

      const player_id = String(input.player_id || "")
        .trim()
        .slice(0, 100);

      const custom_tag = Array.from(
        String(input.custom_tag || "").trim()
      ).slice(0, 10).join("");

      const score = Number(input.score);

      if (!player_name) {
        return reply(400, {
          error: "Player name is required"
        });
      }

      if (!player_id) {
        return reply(400, {
          error: "Player ID is required"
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
            player_id,
            custom_tag,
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

    return reply(405, {
      error: "Method not allowed"
    });

  } catch (error) {
    return reply(500, {
      error: error.message || "Server error"
    });
  }
};
