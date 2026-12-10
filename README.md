# Claude Code Usage — a Hermes plugin

Track your Claude plan usage limits for **Claude Code** from inside [Hermes Agent](https://github.com/NousResearch/hermes-agent).

If you drive Claude Code from Hermes (for example through the `claude-code` skill or a team of role agents), you burn through the same 5-hour and weekly limits that claude.ai shows under **Settings → Usage**. This plugin puts that card in Hermes and lets your agents check it too.

## What you get

| Surface | What it shows |
|---|---|
| **Desktop pane** ("Claude usage") | The "Plan usage limits" card: 5-hour limit, weekly limit(s), reset times, percentage bars. Also a 24-hour sparkline of the 5-hour limit, this week's split by surface (Claude Code, chats, …), and local token activity. |
| **Page** at `/claude-usage` + sidebar entry | The same panel, full size. |
| **Status-bar chip** | `Claude 58% · 8%`, with reset times on hover (classic shell; in the redesign it appears in the rail's System popover). |
| **⌘K commands** | *Claude usage: Open*, *Refresh now*, *Open claude.ai usage settings*. |
| **Alerts** | An in-app toast (and an OS notification if you are away) when a limit crosses 80% and 95%. Each fires once per limit window. |
| **Agent tool** `claude_code_usage` | Returns the same data as JSON so an agent can check headroom before delegating heavy work to Claude Code. `include_local: true` adds token totals by model. |

### Local activity

Token totals (input, output, cache read/write) come from Claude Code's own transcripts in `~/.claude/projects/**/*.jsonl`, including subagent transcripts. They are grouped by model and entry point (CLI, headless `claude -p`, Agent SDK, Claude desktop app), for the current 5-hour window, today, and this week.

## How it works

- **Plan limits** come from the endpoint behind Claude Code's `/usage` command and claude.ai's usage card (`GET https://api.anthropic.com/api/oauth/usage`). The request is authenticated with the OAuth token Claude Code already stores in `~/.claude/.credentials.json`.
- The plugin **only reads** that token. It never refreshes, rotates or writes it, because doing that behind Claude Code's back could sign Claude Code out. If the token has expired, the plugin shows the last good reading marked *stale*. Run any `claude` command to refresh the token.
- The endpoint is called at most once a minute; the desktop polls every 2 minutes. The last reading and a 14-day history (one point per 5 minutes) are stored under `$HERMES_HOME/plugin-data/claude-code-usage/`.
- The token never leaves the plugin backend. It is never sent to the desktop UI, logged, or included in tool output.

> **Note:** `/api/oauth/usage` is undocumented and used by Anthropic's own clients. Its shape may change without notice. The plugin reads the generic `limits` array first and falls back to the older `five_hour` / `seven_day` fields.

## Requirements

- Hermes Agent with the desktop app (the agent tool also works on the CLI and gateway).
- Claude Code signed in with a Claude **Pro / Max / Team** plan. API-key logins have no plan limits to show.
- Honours `CLAUDE_CONFIG_DIR` if you have moved Claude Code's config directory.

## Install

```bash
hermes plugins install tjopsec/hermes-claude-code-usage
hermes plugins enable claude-code-usage
```

Then, in the desktop app, open **Capabilities → Plugins** and switch on **Claude Code Usage**. The desktop half is opt-in. Open the pane from ⌘K → *Claude usage: Open*, or from the sidebar.

### Manual install

Clone the repo into `$HERMES_HOME/plugins/claude-code-usage/` (the folder name must match), then run the enable step above.

## Layout

```
plugin.yaml              agent-side manifest (declares the claude_code_usage tool)
__init__.py              registers the tool
usage_core.py            shared logic: fetch, normalise, cache, history, transcript scan
dashboard/manifest.json  backend manifest
dashboard/plugin_api.py  FastAPI routes at /api/plugins/claude-code-usage/{usage,local,history,health}
desktop/plugin.js        desktop UI (pane, page, chip, palette, alerts)
```

## Licence

MIT
