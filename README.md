# Advanced Usage — a Hermes plugin

![Advanced Usage: every plan limit, credit balance and token you spend, in one expandable widget inside Hermes](assets/cover.png)

**All your AI usage in one expandable widget inside [Hermes Agent](https://github.com/NousResearch/hermes-agent).**

If you run Claude Code, Codex or several model providers through Hermes, your limits live in different places: claude.ai's usage page, the Nous Portal and OpenRouter dashboards, and Hermes' own session store. Advanced Usage puts them side by side as collapsible cards and warns you before you hit a wall. A tool lets your agents check the same numbers before they start heavy work.

## Sources

| Card | What it shows | Where it comes from |
|---|---|---|
| **Claude plan** | 5-hour and weekly limits with reset times, a 24 h history line, this week's split by surface, and what used the plan in each window (Hermes' Anthropic calls from every profile, plus local Claude Code transcripts) by source and model | The endpoint behind Claude Code's `/usage`, using Claude Code's stored sign-in or Hermes' Anthropic OAuth sign-in. Hermes activity comes from each profile's `state.db`; transcripts from `~/.claude/projects`. |
| **Hermes activity** | Sessions, API calls, tokens and estimated cost for today, 7 days and 30 days, broken down by model, surface and provider | Hermes' session store (`state.db`), opened read-only |
| **Nous Portal** | Subscription and credit balance | Hermes' published `agent.account_usage` API |
| **OpenAI Codex** | Codex 5-hour and weekly windows | `agent.account_usage` (shown when connected) |
| **OpenRouter** | Credit balance | `agent.account_usage` (shown when connected) |
| **Anthropic (Hermes route)** | Hermes' own Anthropic credential | `agent.account_usage`. Off by default, because it's usually the same plan as the Claude card. |

Sources that aren't connected are hidden. Turn on **Settings → Show sources that are not connected** to see why each one is missing.

## Surfaces

- **Usage page** at `/usage`, opened from its rail button (like Kanban). Built around the Claude plan:
  - **Limit tiles** for the 5-hour, weekly and any model-scoped weekly limit. Each shows a large percentage, a bar with a white mark for how much of the window has passed (so you can see whether you are ahead of pace), warn/critical ticks, the reset time, and a forecast such as *"At this pace you hit 100% around 13:05"*.
  - **Scoped limits are named after your model.** Anthropic reports some limits under an internal family name (for example "Fable", which covers `claude-mythos-*`); the tile says **Weekly · Mythos**, shows how much of the weekly allowance that model may use, and lists its calls and tokens this week.
  - **What used the plan** for the 5-hour window, today or this week: totals, a stacked share bar, then every Hermes profile and local Claude Code by tokens, and a by-model list with scoped models tagged. Sources under 1% fold into one row. This is an estimate; the tiles are Anthropic's own figures.
  - **Last 24 hours** chart of every limit, with the warn line; gaps while Hermes was closed are left as gaps.
  - **Other sources** (Hermes activity across every profile, Nous Portal, Codex, OpenRouter) as compact cards that expand to stats, breakdowns and tabbed time windows. Expanded states are remembered.
- **Status-bar chip** showing `Usage 93%` for the highest meter across all sources, with every meter listed on hover. It appears in the classic shell; in the redesign it is in the rail's System popover.
- **Alerts** when any meter crosses your warn or critical threshold (80% and 95% by default). You get an in-app toast, plus an OS notification if Hermes is in the background. Each alert fires once per limit window.
- **In-widget settings** for which sources to show, alert thresholds, OS notifications and the refresh interval.
- **⌘K commands**: *Usage: Open*, *Refresh now*, *Expand all cards*, *Collapse all cards*.
- **Agent tool `usage_overview`** returns the same cards as JSON, filtered by `sources`, with optional `detail` breakdowns. Agents can use it to check headroom before delegating, for example before handing a long job to Claude Code.

## Privacy and safety

- **Everything is read-only.** No credential is refreshed, rotated or written. Claude Code's token is only read, so this plugin can't sign Claude Code out. Provider reads go through Hermes with `read_only=True`.
- Credentials never leave the plugin backend. They are not sent to the UI, written to logs or included in tool output.
- Network calls go only to the providers you're signed in to (Anthropic, plus whatever Hermes' account-usage API contacts for Nous, Codex and OpenRouter). Each source is cached for 60 seconds.
- Local state is kept in `$HERMES_HOME/plugin-data/advanced-usage/`: the last Claude reading and a 14-day history with one point every 5 minutes.

> **Notes**
> - The Claude limits come from `/api/oauth/usage`. It is undocumented and used by Anthropic's own clients, so its shape may change without notice. The plugin reads the generic `limits` array first and falls back to the older fields.
> - Hermes costs are estimates at API list prices. On a subscription route, such as Claude Pro through Anthropic OAuth, they show what the usage would have cost; you are not billed per token.
> - Sessions count towards the window they *started* in.

## Install

```bash
hermes plugins install Tjop-Software/hermes-advanced-usage
hermes plugins enable advanced-usage
```

Then, in the desktop app, open **Capabilities → Plugins** and switch on **Advanced Usage**. The desktop half is opt-in. Open it from the sidebar or with ⌘K → *Usage: Open*.

### Requirements

- Hermes Agent with the desktop app. The agent tool also works in the CLI and the gateway.
- For the Claude card: Claude Code signed in with a Claude **Pro / Max / Team** plan. API-key logins have no plan limits. `CLAUDE_CONFIG_DIR` is honoured.

## Layout

```
plugin.yaml                 agent manifest (declares usage_overview)
__init__.py                 registers the tool
_loader.py                  loads the advanced_usage package by path
advanced_usage/
  cards.py                  source registry, caching, overview
  claude_code.py            Claude plan limits, history, transcript scan
  hermes_activity.py        Hermes session store aggregation
  accounts.py               Nous / Codex / OpenRouter via agent.account_usage
  common.py                 card shape helpers
dashboard/plugin_api.py     /api/plugins/advanced-usage/{overview,card/<id>,sources,history,health}
desktop/plugin.js           page, chip, settings, alerts, palette
assets/                     cover and screenshots
catalog/advanced-usage.yaml draft Hermes plugin-catalog entry
```

## Adding a source

Write a `build_card(**kw) -> dict` that returns the card shape documented in `advanced_usage/__init__.py`, then register it in `SOURCES` in `cards.py`. The desktop UI, alerts, chip and agent tool all pick it up automatically.

## Licence

MIT
