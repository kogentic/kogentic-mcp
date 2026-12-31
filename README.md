# Kogentic MCP client

Kogentic MCP is a lightweight Model Context Protocol (MCP) client for the Kogentic public API. It runs locally as an MCP server over stdio and lets Claude Desktop, Cursor, and other MCP clients create and follow Kogentic coding and remediation tasks. This repository contains only the API client.

> **Availability:** The hosted Kogentic API for this client is coming soon and is available through early access. For early access, contact [info@kogentic.com](mailto:info@kogentic.com). Kogentic will provide your API key and API base URL.
>
> **This package is not yet available on npm.** Install and run it from this repository as described below.

## Requirements

- Node.js 20 or newer
- Early access to the hosted Kogentic API
- A Kogentic API key (`kg_live_...`) with `projects:read`, plus either `tasks:read` and `tasks:write` or the older `runs:read` and `runs:write` scopes. Remediation also accepts `remediation:trigger` or `runs:write`.

## Set up from source

```bash
git clone https://github.com/kogentic/kogentic-mcp.git
cd kogentic-mcp
npm install
npm test
```

The client is plain JavaScript and does not need a build step. It speaks MCP over stdin and stdout, so start it from an MCP client rather than using it as an interactive command.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `KOGENTIC_API_KEY` | yes | Bearer API key. Treat it as a secret. |
| `KOGENTIC_API_BASE_URL` | yes | API origin provided with your early access, for example `https://api.example.com`. Use the origin only, with no path such as `/api/v1`. |

The API key is sent as `Authorization: Bearer` and is never written to logs. The client reads these variables from its environment; it does not load `.env` files.

## Tools

| Tool | API | Description |
| --- | --- | --- |
| `list_projects` | `GET /api/v1/projects` | List the projects available to the API key. |
| `create_task` | `POST /api/v1/tasks` | Create a coding or fix task. Requires `project_id`, `title`, and `instructions`; optionally accepts `mode` (`code` or `fix`) and `base_branch`. |
| `create_remediation_run` | `POST /api/v1/remediation/triggers` | Create a remediation task for a production alert. Requires `project_id`, `source`, `external_alert_id`, and `title`; optionally accepts `summary` and `severity`. |
| `get_run_status` | `GET /api/v1/tasks/{task_id}` | Get the status and summary of a task or run. |
| `list_runs` | `GET /api/v1/tasks` | List tasks and runs. Optionally filter or paginate with `project_id`, `status`, `limit` (1–100), and `cursor`. |
| `cancel_run` | `POST /api/v1/tasks/{task_id}/cancel` | Cancel a task. Requires `task_id`; optionally accepts a `reason`. |

A new task stays queued unless automatic starts are enabled by Kogentic. When automatic starts are enabled, Kogentic works on the task and can open a draft pull request, unless your account or project requires approval for that severity. Kogentic does not merge these pull requests.

Canceling prevents a task from starting if it has not started yet. It does not stop work that is already running. If that run still produces a verified pull request, it may be billed once.

## Local stdio setup

In each example, replace `/absolute/path/to/kogentic-mcp/src/index.js` with the absolute path to `src/index.js` in your checkout. On Windows, use an absolute path with the backslashes escaped for JSON. If your MCP app cannot find `node`, replace "node" with the absolute path printed by `which node` (macOS or Linux) or `where node` (Windows).

Replace the placeholder API key and base URL with the values from your early access. Store the key in your MCP client's secret store when it has one, and do not commit configuration files containing the key.

### Claude Desktop

Open **Settings → Developer → Edit Config** to edit `claude_desktop_config.json`:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Add or merge the following, then fully quit and reopen Claude Desktop.

```json
{
  "mcpServers": {
    "kogentic": {
      "command": "node",
      "args": [
        "/absolute/path/to/kogentic-mcp/src/index.js"
      ],
      "env": {
        "KOGENTIC_API_KEY": "YOUR_KOGENTIC_API_KEY",
        "KOGENTIC_API_BASE_URL": "https://your-kogentic-api.example"
      }
    }
  }
}
```

### Cursor

Add or merge the following into the user configuration `~/.cursor/mcp.json` for all projects, or `.cursor/mcp.json` for a single project. Restart Cursor or toggle the server in its MCP settings.

```json
{
  "mcpServers": {
    "kogentic": {
      "command": "node",
      "args": [
        "/absolute/path/to/kogentic-mcp/src/index.js"
      ],
      "env": {
        "KOGENTIC_API_KEY": "YOUR_KOGENTIC_API_KEY",
        "KOGENTIC_API_BASE_URL": "https://your-kogentic-api.example"
      }
    }
  }
}
```

### VS Code

Add the following to `.vscode/mcp.json`, or to your user MCP configuration. VS Code prompts for the API key and stores it securely.

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "kogentic-api-key",
      "description": "Kogentic API key",
      "password": true
    }
  ],
  "servers": {
    "kogentic": {
      "type": "stdio",
      "command": "node",
      "args": [
        "/absolute/path/to/kogentic-mcp/src/index.js"
      ],
      "env": {
        "KOGENTIC_API_KEY": "${input:kogentic-api-key}",
        "KOGENTIC_API_BASE_URL": "https://your-kogentic-api.example"
      }
    }
  }
}
```

### Claude Code

Export the variables in your shell, then register the server:

```bash
export KOGENTIC_API_KEY="YOUR_KOGENTIC_API_KEY"
export KOGENTIC_API_BASE_URL="https://your-kogentic-api.example"

claude mcp add --transport stdio \
  --env KOGENTIC_API_KEY="$KOGENTIC_API_KEY" \
  --env KOGENTIC_API_BASE_URL="$KOGENTIC_API_BASE_URL" \
  kogentic -- node /absolute/path/to/kogentic-mcp/src/index.js
```

### Other MCP clients

Add a local stdio server with:

- **Command:** `node`
- **Arguments:** `/absolute/path/to/kogentic-mcp/src/index.js`
- **Environment:** `KOGENTIC_API_KEY` and `KOGENTIC_API_BASE_URL`

## Errors

| Status | Meaning |
| --- | --- |
| 401 | API key missing, invalid, expired, or revoked |
| 403 | API key lacks the required scope |
| 404 | Task, run, or project not found for this account |
| 409 | Task cannot be changed in its current state, for example because it is finished or a draft pull request already exists |
| 429 | Rate limited. The tool result includes `Retry-After` when the API sends it |

If the client exits at startup, check its logs in your MCP client. Both environment variables are required, and the API key must not contain spaces or newlines.

## Tests

```bash
npm test
```

Tests start a local mock API. They do not call a live Kogentic deployment.

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
