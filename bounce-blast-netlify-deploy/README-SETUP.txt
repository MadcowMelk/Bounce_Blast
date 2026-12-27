# BOUNCE BLAST — Netlify + Supabase

## Included
- `index.html` — current phone-first game build
- `netlify/functions/scores.js` — secure leaderboard API
- `netlify.toml` — Netlify configuration

## Supabase table
This build expects the existing table:
```sql
create table public.scores (
  id bigint generated always as identity primary key,
  player_name text not null,
  score integer not null check (score >= 0),
  created_at timestamptz not null default now()
);
```
RLS can remain enabled. The function uses a server-side secret/service-role key.

## Deploy to Netlify
1. Sign in to Netlify.
2. Choose **Add new project** / **Deploy manually** (wording may vary).
3. Drag the contents of this folder (or upload the ZIP) to the deploy area. For the first deploy, the site may show a draft URL.
4. In the site's **Project configuration** / **Environment variables**, add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key or Supabase Secret API key
5. Save the variables, then trigger a new deploy so the function receives them.
6. Open the site URL and test a five-shot round. At the end, enter a player name and submit.
7. Open **LEADERBOARD** from the home screen to see all-time and this-month top 10.

## Important security note
Never put the Supabase service-role/secret key in `index.html` or share it in chat. It belongs only in Netlify environment variables. The browser calls the Netlify function, which talks to Supabase.

## Troubleshooting
- If the leaderboard says unavailable, check that the function is deployed and both environment variables are set.
- Confirm the Supabase table is named exactly `public.scores` and has `player_name`, `score`, and `created_at`.
- After changing environment variables, redeploy.
- This is a casual name-and-score leaderboard; it does not prevent score tampering or name impersonation.
