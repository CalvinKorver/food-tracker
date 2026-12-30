# Food-tracker MCP

## Remote (Claude / ChatGPT / Gemini)

HTTPS URL (production Railway origin):

```text
https://<your-host>/api/mcp
```

Sign in with your Hungry account when the host opens the browser OAuth flow. Approve access on `/consent`.

### Claude

Customize → Connectors → Add custom connector → paste the MCP URL → complete OAuth.

### ChatGPT

Settings → Security and login → enable Developer mode → Plugins → add the MCP URL with OAuth → in a chat enable Developer mode and pick the app.

### Gemini

Connected Apps / custom app (or Gemini CLI `gemini mcp add --transport http`) → paste the MCP URL → complete OAuth.

### Discovery

- Protected resource: `GET /.well-known/oauth-protected-resource`
- Authorization server: `GET /.well-known/oauth-authorization-server`

Tools:

- `get_diary_day` — diary totals + meals (`mcp:read`)
- `get_goals` / `update_goals` — daily calorie / macro goals (`mcp:read` / `mcp:tools`)
- `search_foods` — the user's saved foods first; USDA only when none is a decent match, and Open Food Facts only when USDA has nothing. `source` searches one catalog directly (`mcp:read`)
- `lookup_barcode` — packaged food nutrition by 8–14 digit UPC/EAN; saves nothing (`mcp:read`)
- `log_food_item` — log one food to a meal by `food_name`, `foodId`, `fdcId`, or `barcode` (`mcp:tools`)
- `update_food_entry` / `delete_food_entry` — rescale/move or delete logged diary entries (`mcp:tools`)

### Logging by name

"Add 2 boiled eggs to breakfast" is one `log_food_item` call with `food_name: "boiled eggs"`, `quantity: 2`, `meal: "breakfast"`. The result's `status` says what happened:

- `logged` — a saved food matched (favorites, then the user's own foods, then foods logged before) and is in the diary. No outside request was made.
- `choose_saved_food` — several saved foods fit, or only loosely. Nothing is logged.
- `needs_confirmation` — the food is new to the user. The result has its nutrition per serving. After the user says yes, repeat the call with `confirmWith` and `confirmed: true`; that logs it and adds it to favorites.
- `needs_amount` — the food is known, but the count can't be turned into an amount. Nothing is logged.
- `not_found` — no saved or outside food matched.

## Local stdio (Cursor / Claude Desktop on this machine)

Trusted local path — no OAuth. Uses `FOODTRACKER_USER_EMAIL` (default `calvin@foodtracker.local`) against your local Postgres.

```bash
npm run setup
npm run mcp
```

Claude Desktop / Cursor example:

```json
{
  "mcpServers": {
    "food-tracker": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "/Users/calvinkorver/Code/food-tracker",
      "env": {
        "DATABASE_URL": "postgresql://foodtracker:foodtracker@127.0.0.1:5433/foodtracker?schema=public",
        "FOODTRACKER_USER_EMAIL": "calvin@foodtracker.local"
      }
    }
  }
}
```

Keep stdout free for JSON-RPC; diagnostics go to stderr.
