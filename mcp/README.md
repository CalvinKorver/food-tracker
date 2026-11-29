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
- `search_foods` — unified search across personal foods/recipes/favorites/recents, USDA catalog, and Open Food Facts packaged foods (`mcp:read`)
- `lookup_barcode` — packaged food lookup + upsert by 8–14 digit UPC/EAN (`mcp:read`)
- `log_food_item` — log via `fdcId` + grams, existing `foodId`, `barcode`, or ad-hoc name + macros (`mcp:tools`)
- `update_food_entry` / `delete_food_entry` — rescale/move or delete logged diary entries (`mcp:tools`)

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
