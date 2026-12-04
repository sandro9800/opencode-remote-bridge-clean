# OpenCode Remote Bridge

An authenticated [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) bridge for controlling a local [OpenCode](https://opencode.ai/) instance remotely. It exposes OpenCode session, filesystem, terminal, and Git operations over Streamable HTTP and publishes the endpoint through a persistent, reserved **zrok v2** public name.

> **Security warning:** This project provides powerful access to the machine running OpenCode. Filesystem tools can read, create, overwrite, and delete files; terminal tools can execute commands through OpenCode. Only connect trusted MCP clients, protect your bearer token, and review OpenCode permissions. Keep the bridge bound to localhost.

## Features

- Bearer-token authentication with timing-safe comparison
- MCP Streamable HTTP transport
- OpenCode session and prompt management
- File read, write, list, search, and delete tools
- Terminal commands through an OpenCode session
- Git status and diff tools
- One-command manager for OpenCode, the bridge, and a persistent zrok share
- Updates the existing OpenCode MCP configuration while preserving other servers such as Composio

## Requirements

- Debian/Ubuntu Linux (Debian in Termux/PRoot is supported)
- Node.js 20+ and npm
- OpenCode CLI available as `opencode`
- zrok v2 CLI available as `zrok2`
- An enabled zrok account and a reserved public name of your choice
- Python 3, OpenSSL, curl, and Git
- Network access

Ports **4096** (OpenCode API) and **8787** (MCP bridge) must be available on localhost.

## Install system requirements (Debian/Ubuntu)

Run as root, or prefix commands with `sudo` on a normal Debian/Ubuntu installation.

Install basic utilities:

```bash
apt-get update
apt-get install -y ca-certificates curl git openssl python3
```

Install Node.js 22 and npm:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
node --version
npm --version
```

Install OpenCode CLI:

```bash
curl -fsSL https://opencode.ai/v2/install | bash
export PATH="$HOME/.opencode/bin:$PATH"
opencode --version
```

Add the PATH export to your shell profile (for Bash, `~/.bashrc`) if the installer did not do so.

Install zrok v2:

```bash
curl -sSf https://get.openziti.io/install.bash | bash -s zrok2
zrok2 version
```

Official references: [OpenCode documentation](https://opencode.ai/docs/) · [zrok reserved names](https://netfoundry.io/docs/zrok/how-tos/shares/manage-reserved-names/).

## One-time zrok setup

Enable your zrok account using the enable token from your zrok account:

```bash
zrok2 enable YOUR_ZROK_ENABLE_TOKEN
zrok2 status
zrok2 list namespaces
zrok2 create name -n public YOUR_UNIQUE_NAME
zrok2 list names
```

Replace `YOUR_UNIQUE_NAME` with a name you choose. Use that exact name in the manager configuration below. Your endpoint will be `https://YOUR_UNIQUE_NAME.shares.zrok.io/mcp`. Every installation must use its own reserved name and endpoint. The reserved name persists across share restarts. Do not publish your zrok enable token.

## Personalize your zrok name

Open the `mcp` script and set `ZROK_RESERVED_NAME="public:YOUR_UNIQUE_NAME"` near the top, using the exact name you reserved above. The manager automatically constructs the matching HTTPS endpoint. Do not use another person's reserved name or endpoint.

## Install this project

```bash
git clone https://github.com/sandro9800/opencode-remote-bridge.git
cd opencode-remote-bridge
chmod +x mcp scripts/install.sh
./scripts/install.sh
```

The installer installs npm dependencies and creates a unique local `.bridge-token` with restricted permissions. The token is ignored by Git. Never commit or share it.

## Start

```bash
./mcp start
./mcp client
```

The manager starts the OpenCode API at `http://127.0.0.1:4096`, the MCP bridge at `http://127.0.0.1:8787/mcp`, and a zrok share targeting the local bridge.

The manager derives your public MCP endpoint from your own reserved zrok name configured in the `mcp` script. It updates the existing `opencode-remote-bridge` entry in `~/.config/opencode/opencode.jsonc`, preserving other MCP entries and settings, including Composio. `./mcp client` opens the regular OpenCode client with that same configuration.

## Connect other AI assistants

External assistants can connect using **MCP Streamable HTTP** if they support remote HTTP MCP servers and custom headers.

- **URL:** `https://YOUR_UNIQUE_NAME.shares.zrok.io/mcp`
- **HTTP header:** `Authorization: Bearer YOUR_BRIDGE_TOKEN`

Read the token locally from the project directory:

```bash
cat .bridge-token
```

Treat this token like a password. Do not paste it into chats, publish it, or commit it. Keep `./mcp start` running while an external assistant is connected.

### Cursor

Add a remote MCP server in Cursor's MCP settings. A configuration entry has this shape:

```json
{
  "mcpServers": {
    "opencode-remote-bridge": {
      "url": "https://YOUR_UNIQUE_NAME.shares.zrok.io/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_BRIDGE_TOKEN"
      }
    }
  }
}
```

### VS Code

In `.vscode/mcp.json`, configure a remote HTTP MCP server. VS Code supports secret input variables:

```json
{
  "inputs": [
    {
      "type": "promptString",
      "id": "bridge-token",
      "description": "OpenCode Remote Bridge token",
      "password": true
    }
  ],
  "servers": {
    "opencode-remote-bridge": {
      "type": "http",
      "url": "https://YOUR_UNIQUE_NAME.shares.zrok.io/mcp",
      "headers": {
        "Authorization": "Bearer ${input:bridge-token}"
      }
    }
  }
}
```

### Claude Code

```bash
claude mcp add --transport http opencode-remote-bridge https://YOUR_UNIQUE_NAME.shares.zrok.io/mcp --header "Authorization: Bearer YOUR_BRIDGE_TOKEN"
claude mcp list
```

Command-line arguments may be stored in shell history. Use a safer credential method where available.

### Other MCP clients

For clients that support stdio MCP servers but not remote HTTP, an HTTP-to-stdio proxy such as `mcp-remote` may work:

```json
{
  "mcpServers": {
    "opencode-remote-bridge": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://YOUR_UNIQUE_NAME.shares.zrok.io/mcp",
        "--header",
        "Authorization: Bearer YOUR_BRIDGE_TOKEN"
      ]
    }
  }
}
```

Merge the entry into the client's existing MCP configuration; do not replace unrelated servers. Protect the token in the configuration file.

### Skills, agents, and project instructions

MCP connects an assistant to OpenCode's tools; it does **not** automatically copy skills or agents between AI products.

- External assistant skills remain installed in that assistant's environment.
- OpenCode skills and agents must be installed/configured in the OpenCode environment running this bridge.
- Project instructions such as `AGENTS.md` remain in the project and are read by OpenCode according to its configuration.

## Autonomous Goal Runner

The bridge includes a persistent autonomous goal loop. Submit one high-level goal and it coordinates three OpenCode sessions:

1. **Orchestrator** breaks the goal into concrete tasks and decides what remains.
2. **Worker** performs the task using the configured OpenCode tools, skills and agents.
3. **Reviewer** independently inspects the project and checks whether the original goal is actually complete.

The loop continues asynchronously until the reviewer verifies completion, the goal is cancelled, an error occurs, or the iteration limit is reached. Goal state is persisted in `.goal-runner/goals.json` with restrictive file permissions.

### MCP goal tools

- `list_goal_models`: discover the providers and models currently available in OpenCode.
- `start_goal`: start a goal with optional working directory, iteration limit and per-role model choices.
- `get_goal_status`: inspect progress, sessions, selected models, review and errors.
- `list_goals`: list recent goals.
- `control_goal`: pause, resume or cancel a goal.

Use `auto` for any role's model to select from the connected OpenCode model catalog, or use the exact `providerID/modelID` returned by `list_goal_models`. Example request to an MCP client:

```text
Start a goal: make this project production-ready. Use auto model selection, work in the current project, and run tests. Keep working until an independent review verifies every acceptance criterion.
```

### Providers, including NVIDIA

The Goal Runner uses OpenCode's live provider/model catalog rather than maintaining a fixed provider list. Configure providers in OpenCode first; any provider and model exposed by the OpenCode API can be selected for the orchestrator, worker or reviewer. This includes cloud providers, local model servers and custom providers supported by your OpenCode version.

**NVIDIA NIM / build.nvidia.com:** configure NVIDIA credentials and the NVIDIA provider in OpenCode using its current provider setup instructions. Once connected, NVIDIA models appear in `list_goal_models` and can be selected like any other provider. The Goal Runner does not hardcode an NVIDIA model name or require a separate NVIDIA key field.

Provider setup: [OpenCode providers documentation](https://opencode.ai/docs/providers/) · [NVIDIA API Catalog](https://build.nvidia.com/).

### Model selection

- **Auto:** choose a model from the available catalog using role-aware capability hints.
- **Manual:** select a provider/model independently for orchestrator, worker and reviewer.
- **Fallback:** configure multiple providers in OpenCode and change the role's selected model if a provider is unavailable. Automatic cross-provider retries are not yet enabled.

### Limits and safety

- Default maximum: 20 iterations; configurable from 1 to 100.
- Each goal runs in the background and can be paused, resumed or cancelled.
- The worker inherits the permissions of the OpenCode instance. Review its permissions before starting autonomous work.
- The reviewer is a separate model/session, but it is not a formal proof system; inspect important changes and test results yourself.
- Goal state survives bridge restarts, but an in-flight goal is not automatically resumed after a process restart. Use `list_goals` and resume it.
- Avoid running multiple goals against the same working directory simultaneously.

## Commands

| Command | Action |
|---|---|
| `./mcp start` | Start all services |
| `./mcp stop` | Stop managed services |
| `./mcp restart` | Restart all services |
| `./mcp status` | Show service state and zrok URL |
| `./mcp logs` | Show recent logs |
| `./mcp client` | Open isolated OpenCode client |

Logs/PIDs: `~/.local/state/opencode-remote-bridge/`. Client profile: `~/.config/opencode-remote-bridge/`.

## Termux + Debian (PRoot)

In Termux:

```bash
pkg update && pkg upgrade
pkg install proot-distro git
proot-distro install debian
proot-distro login debian --shared-tmp
```

Inside Debian, follow **Install system requirements** and **Install this project** above. Run `./mcp start` and `./mcp client` from the Debian shell. Keep Termux alive: Android battery management or force-stopping Termux can terminate background processes. Consider excluding Termux from battery optimization.

## Configuration

The bundled `./mcp` manager currently uses the default local ports (4096 and 8787). Keep these defaults when using the manager. The server also accepts these environment variables when run directly with `npm start`:

| Variable | Default | Meaning |
|---|---|---|
| `BRIDGE_HOST` | `127.0.0.1` | MCP bind interface |
| `BRIDGE_PORT` | `8787` | MCP port |
| `OPENCODE_URL` | `http://127.0.0.1:4096` | Local OpenCode API |
| `BRIDGE_TOKEN_FILE` | `.bridge-token` | Private token file |

Keep the bridge bound to localhost when using zrok. `.env.example` lists the variables; export them in the shell before running the server directly.

## MCP tools (17)

**OpenCode sessions:** `opencode_health`, `list_sessions`, `get_session_messages`, `create_session`, `send_prompt`, `get_session_status`, `send_prompt_async`, `abort_session`, `delete_session` (requires `confirm: "DELETE"`).

**Filesystem:** `read_file`, `write_file`, `list_files`, `search_files`, `delete_file` (requires `confirm: "DELETE"`).

**Terminal:** `run_command` (runs through an OpenCode session and its configured permissions).

**Git:** `git_status`, `git_diff`.

## Project layout

```text
src/
  config.js
  server.js
  lib/                 # OpenCode API, output, path helpers
  middleware/          # Bearer authentication
  tools/               # OpenCode, filesystem, terminal, Git tools
scripts/
  install.sh
mcp                    # service manager
.github/workflows/
  ci.yml
```

## Development

```bash
npm install
npm run check
npm start
```

GitHub Actions runs JavaScript and shell syntax checks on pushes and pull requests.

## Security

- Every installation must use its own unpredictable bearer token.
- Never publish `.bridge-token`, client configuration, or credentials.
- OpenCode and the bridge bind to localhost; zrok provides the public ingress.
- Anyone with the bearer token can invoke all exposed MCP tools. Treat it like a password.
- Filesystem and terminal tools are powerful. This is not a hardened sandbox or per-tool authorization system.

## Troubleshooting

- **Port in use:** stop the conflicting service before starting.
- **zrok share not starting:** check `zrok2 status`, `zrok2 list names`, and `./mcp logs`.
- **401 Unauthorized:** an unauthenticated request may return 401 by design; verify the Authorization header and bearer token.
- **OpenCode unavailable:** check the OpenCode CLI and logs.
- **Termux stops services:** keep Termux alive and review Android battery optimization.

## License

MIT. See [LICENSE](LICENSE).
