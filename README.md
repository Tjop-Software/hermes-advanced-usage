# Advanced Usage — a Hermes plugin

![Advanced Usage: every plan limit, credit balance and token you spend, on one page inside Hermes](assets/cover.png)

**All your AI usage on one page inside [Hermes Agent](https://github.com/NousResearch/hermes-agent).**

If you run Claude Code, Codex or several model providers through Hermes, your limits live in different places: claude.ai's usage page, the Nous Portal and OpenRouter dashboards, and Hermes' own session stores. Advanced Usage puts them side by side, tells you whether you will reach a limit before it resets, and warns you before you hit a wall. A tool lets your agents check the same numbers before they start heavy work.

![The Usage page: limit tiles, what used the plan, limits over time and the other sources](assets/screenshot-page.png)

## Sources

| Card                         | What it shows                                                                                                                                                                   | Where it comes from                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude plan**              | The 5-hour and weekly limits with reset times, up to 14 days of history, Anthropic's split of the week by surface, and what used the plan in each window by source and by model | The endpoint behind Claude Code's `/usage`, with Claude Code's stored sign-in or Hermes' Anthropic OAuth sign-in. What used the plan is counted from every profile's `state.db` and from the transcripts in `~/.claude/projects`. |
| **Hermes activity**          | Sessions, API calls, tokens and estimated cost for today, 7 days and 30 days, a bar per day, and breakdowns by model, surface, provider and profile                             | Every profile's session store (`state.db`), opened read-only                                                                                                                                                                      |
| **Nous Portal**              | Subscription and credit balance                                                                                                                                                 | Hermes' published `agent.account_usage` API                                                                                                                                                                                       |
| **OpenAI Codex**             | The Codex 5-hour and weekly windows                                                                                                                                             | `agent.account_usage`                                                                                                                                                                                                             |
| **OpenRouter**               | Credit balance                                                                                                                                                                  | `agent.account_usage`                                                                                                                                                                                                             |
| **Anthropic (Hermes route)** | Hermes' own Anthropic credential                                                                                                                                                | `agent.account_usage`. Off by default, because it is usually the same plan as the Claude card.                                                                                                                                    |

A source that is not connected is left out. Turn on **Settings → Show sources that are not connected** to see why each one is missing.

## What you get

- **The Usage page** at `/usage`, opened from the sidebar. It is built around the Claude plan:
  - **A tile per limit**: the 5-hour limit, the weekly limit and any model-scoped weekly limit. Each has the percentage, a bar with a mark for how much of the window has passed (so you can see whether you are ahead of pace), ticks at your two thresholds, the reset time, and a forecast such as _"At this pace you hit 100% around 13:05"_.
  - **Scoped limits are named after your model.** Anthropic reports some limits under an internal family name (for example "Fable", which covers `claude-mythos-*`). The tile says **Weekly · Mythos**, shows how much of the weekly allowance that model may use, and lists the models it counts.
  - **What used the plan** in the 5-hour window, today or this week: totals, the mix of token kinds, then every Hermes profile and Claude Code by tokens, and a list by model. Sources under 1% fold into one row. This part is an estimate; the tiles are Anthropic's own figures.
  - **Limits over time** for 24 hours, 7 days or 14 days, with your thresholds drawn in. Hover for the readings at a moment. Time when nothing was reading the plan is left as a gap.
  - **The other sources** as cards that open to their stats, breakdowns and time windows. Which ones are open is remembered.
- **A status-bar chip**, `Usage 82%`, for the fullest meter of any source, with every meter listed on hover. It turns yellow and red at your thresholds.
- **Alerts** when a meter crosses your warning or critical threshold (80% and 95% unless you change them): a toast in the app and, if you leave it on, a notification from the operating system. Each level alerts once per limit window, and a stale reading never alerts.
- **Settings on the page** for which sources to read, the two thresholds, notifications and how often to refresh.
- **Palette commands**: _Usage: Open Advanced Usage_, _Refresh now_, _Expand all source cards_, _Collapse all source cards_.
- **The agent tool `usage_overview`**, which returns the same cards as JSON, filtered by `sources` and with the breakdowns when `detail` is set. Agents use it to check how much room is left before delegating, for example before handing a long job to Claude Code.

| Light theme, the week, seven days of history | Settings and sources that are not connected |
| -------------------------------------------- | ------------------------------------------- |
| ![Light theme](assets/screenshot-light.png)  | ![Settings](assets/screenshot-settings.png) |

The screenshots are of a made-up machine: `tests/preview/fixture.py` builds it and the real backend reads it.

## Privacy and safety

- **Everything is read-only.** No credential is refreshed, rotated or written. Claude Code's sign-in is only read, so this plugin cannot sign Claude Code out; when that sign-in has expired, the page shows the last reading and says so. Provider reads go through Hermes with `read_only=True`.
- Credentials stay in the plugin backend. They are not sent to the page, written to logs or included in tool output, and a failure is reported by its kind only, never by a message that could quote one.
- Network calls go only to the providers you are signed in to: Anthropic, plus whatever Hermes' account-usage API contacts for Nous, Codex and OpenRouter. Each source is read at most once a minute.
- The Claude plan endpoint allows very few calls. The last reading is shared by every Hermes process on the machine, so the app, the gateway and your agents make one call between them, and after a refusal the endpoint is left alone for as long as it asks (five minutes if it does not say).
- Local state lives in `plugin-data/advanced-usage/` under the Hermes home: the last Claude reading and 14 days of history, one point every five minutes.

> **Notes**
>
> - The Claude limits come from `/api/oauth/usage`. It is undocumented and used by Anthropic's own clients, so its shape may change without notice. The plugin reads the `limits` list and falls back to the older fixed windows.
> - Hermes costs are estimates at API list prices. On a subscription route, such as a Claude plan through Anthropic OAuth, they show what the usage would have cost; you are not billed per token.
> - A session that crosses the edge of a window, or midnight, counts for the part inside it, assuming it was used evenly.

## Install

```bash
hermes plugins install Tjop-Software/hermes-advanced-usage
hermes plugins enable advanced-usage
```

Then, in the desktop app, open **Capabilities → Plugins** and switch on **Advanced Usage**; the desktop half is opt-in. Open it from the sidebar or the palette.

After an update, restart the gateway (`hermes gateway restart`) once if the routes changed; changes inside the `advanced_usage` package go live on the next request.

### Requirements

- Hermes Agent with the desktop app. The agent tool also works in the CLI and the gateway.
- For the Claude card: Claude Code, or Hermes' Anthropic route, signed in with a Claude **Pro, Max or Team** plan. API-key logins have no plan limits. `CLAUDE_CONFIG_DIR` is honoured.

## Layout

```
plugin.yaml                 agent manifest (declares usage_overview)
__init__.py                 the usage_overview tool
_loader.py                  one copy of the package per process, reloaded when its files change
advanced_usage/
  registry.py               the sources, the one-minute cache, the overview
  claude_plan.py            the plan's limits: sign-ins, the endpoint, hold-off
  readings.py               the last reading and the history, shared across processes
  claude_card.py            the Claude plan card and what used the plan
  transcripts.py            Claude Code's local transcripts
  hermes_usage.py           every profile's session store
  hermes_card.py            the Hermes activity card
  accounts.py               Nous, Codex, OpenRouter and Anthropic through agent.account_usage
  shape.py tally.py         the card shape and the sums behind it
  clock.py paths.py         time and where things live
dashboard/plugin_api.py     /api/plugins/advanced-usage/{overview,card/<id>,sources,history,health}
desktop/src/                the page, chip, alerts and palette commands (JSX)
desktop/plugin.js           the bundle Hermes loads, built from desktop/src
tests/                      pytest and node tests, and the preview harness
catalog/advanced-usage.yaml draft Hermes plugin-catalog entry
```

## Development

```bash
npm install
npm run build && npm run check    # desktop/src -> desktop/plugin.js
npm run lint && npm test          # eslint, prettier, node tests
python -m pytest tests            # needs fastapi and httpx
ruff check . && ruff format --check .
npm run preview                   # the page in a browser at http://127.0.0.1:8126/tests/preview/
```

`desktop/plugin.js` is generated: edit `desktop/src` and rebuild. The tests run on a throwaway Hermes home with a frozen clock and a stand-in for Anthropic's endpoint, so they never touch your sign-in or the network. The preview takes `?light`, `?hot`, `?stale`, `?missing`, `?empty` and `?fail`.

### Adding a source

Write a `build(force=False) -> dict` that returns the card shape documented in `advanced_usage/__init__.py`, and add it to `SOURCES` in `registry.py`. The page, the chip, the alerts and the agent tool pick it up; add its id to `SOURCE_IDS` in `__init__.py` to offer it to agents by name.

## Licence

MIT
