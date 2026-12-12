# Motion MCP Server

A production-ready MCP (Model Context Protocol) Server that integrates with Motion (usemotion.com) task management platform. This server enables AI assistants to manage projects and tasks through Motion's API while maintaining local context in `.claude/motion/` directory using markdown files.

## Features

### 🎯 **Core Functionality**
- **Full Motion API Integration**: Projects, tasks, workspaces, users, comments
- **Local Storage**: Markdown-based task files with YAML frontmatter
- **Bidirectional Sync**: Keep local and remote data in sync with conflict resolution
- **Rate Limited**: Respects Motion's API limits (12/min individual, 120/min team)

### 🤖 **AI-Powered Features**
- **Task Enrichment**: AI-enhanced descriptions and acceptance criteria
- **Goal Breakdown**: Convert high-level goals into actionable task lists
- **Workflow Planning**: Generate comprehensive project plans
- **Status Reports**: Automated progress summaries

### 📁 **MCP Resources**
- **Project Overviews**: Real-time project status and metrics
- **Task Files**: Individual task details as markdown resources
- **Documentation**: Project docs accessible through MCP
- **AI Prompts**: Templates for task planning and reporting

## Installation

### Prerequisites
- Node.js 18+ and npm
- Motion account with API key
- Claude Desktop (for MCP integration)

### Setup

1. **Clone and Install**
```bash
git clone https://github.com/idxstudios/use-motion-mcp-server.git
cd use-motion-mcp-server
npm install
```

2. **Configure Environment**
```bash
# Copy example environment file
cp .env.example .env

# Edit .env with your Motion API key
MOTION_API_KEY=your_motion_api_key_here
MOTION_IS_TEAM_ACCOUNT=false  # true for team accounts
```

3. **Build the Server**
```bash
# Generate OpenAPI routes first (required for first build)
make openapi

# Full build with OpenAPI generation + TypeScript compilation
make build

# OR for TypeScript compilation only (after OpenAPI generated)
npm run build
```

4. **Configure Claude Desktop**
Edit your `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "motion": {
      "command": "node",
      "args": ["/absolute/path/to/motion-mcp-server/dist/server/index.js"],
      "env": {
        "MOTION_API_KEY": "your-motion-api-key"
      }
    }
  }
}
```

## Architecture

The server follows a **Domain Controllers → App (Commands/Queries) → Services** pattern with Functional/Reactive Programming (FRP) principles:

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│Domain Controllers│───▶│   App Layer     │───▶│    Services     │
│  (MCP Handlers) │    │ Commands/Queries│    │ Motion/Storage  │
└─────────────────┘    └─────────────────┘    └─────────────────┘
```

### 🗂️ **Directory Structure**
```
src/
├── api/mcp/v1-routes/     # Generated OpenAPI code
│   ├── models/            # Generated TypeScript interfaces
│   ├── routes/            # Generated controller interfaces
│   └── tools.ts           # Generated MCP tool schemas
├── api/mcp/v1-controllers/# Domain controller implementations
│   ├── project-controller.ts
│   ├── task-controller.ts
│   ├── workflow-controller.ts
│   ├── sync-controller.ts
│   ├── context-controller.ts
│   └── docs-controller.ts
├── app/                   # Business logic layer
│   ├── motion/            # Motion API commands & queries
│   ├── projects/          # Project commands & queries
│   ├── tasks/             # Task commands & queries
│   ├── workflow/          # Workflow planning
│   ├── sync/              # Synchronization logic
│   ├── context/           # Context management
│   └── docs/              # Documentation generation
├── services/              # External service integrations
│   ├── motion-service.ts  # Motion API client
│   ├── storage/           # Local file management
│   └── ai/                # AI enhancements
├── setup/                 # Configuration and DI
│   └── dependencies.ts    # Dependency injection
└── server/index.ts        # MCP server entry point
```

### 🔧 **OpenAPI-Based Code Generation**
Tools and interfaces are generated from YAML schemas:

- Define tools in `schemas/mcp/v1/mcp-tools.yaml`
- Custom Handlebars templates in `schemas/api-gen/server/`
- Generated code in `src/api/mcp/v1-routes/`
- Run `make openapi` to regenerate

## Available Tools

Every Motion endpoint in Motion's public API reference has a tool. Motion's API
can't rename, archive or delete projects, change a recurring task, or manage
labels; those are done in the Motion app.

### 📋 **Projects**
- `motion_project_list` - List projects in one workspace or all of them
- `motion_project_get` - Read one project, with custom field values
- `motion_project_create` - Create a project, optionally from a template
- `motion_project_bind` - Bind project to local storage
- `motion_project_sync` - Sync project with Motion

### ✅ **Tasks**
- `motion_task_list` - List tasks in every status; filter by workspace, project, assignee, label, name, status or priority
- `motion_task_get` - Read one task in full
- `motion_task_create` - Create a task in a project or workspace (status, labels, assignee, due date, duration, auto-scheduling)
- `motion_task_update` - Change any task field, including moving it to a project in another workspace
- `motion_task_complete` - Set a task to its workspace's completed status
- `motion_task_move` - Move a task into a project or another workspace
- `motion_task_unassign` - Remove a task's assignee
- `motion_task_delete` - Delete a task
- `motion_task_search` - Search tasks saved in local storage

### 🔁 **Recurring tasks**
- `motion_recurring_task_list` - List recurring task series
- `motion_recurring_task_create` - Create a recurring task (Motion frequency strings)
- `motion_recurring_task_delete` - Delete a recurring task series

### 💬 **Comments**
- `motion_comment_list` - List a task's comments
- `motion_comment_create` - Comment on a task

### 🏷️ **Custom fields** (Motion beta API)
- `motion_custom_field_list` / `motion_custom_field_create` / `motion_custom_field_delete` - Manage a workspace's fields
- `motion_custom_field_set_value` / `motion_custom_field_remove_value` - Set or clear a value on a task or project

### 📚 **Reference data**
- `motion_status_list` - A workspace's task statuses
- `motion_user_list` / `motion_user_me` - People and their ids, and the account owner
- `motion_schedule_list` - Schedules such as Work Hours

Statuses can be given as `TODO`, `IN_PROGRESS`, `COMPLETED` or `CANCELLED`, or as a
workspace's own status name. Priorities are Motion's `ASAP`, `HIGH`, `MEDIUM` and
`LOW` (`URGENT` is read as `ASAP`).

### 🤖 **AI Features**
- `motion_task_enrich` - AI-enhance task descriptions
- `motion_task_batch_create` - Create multiple tasks from goals
- `motion_task_analyze` - Analyze task complexity
- `motion_workflow_plan` - Generate comprehensive plans

### 🔄 **Sync & Context**
- `motion_sync_all` - Sync all bound projects
- `motion_sync_check` - Check sync status
- `motion_context_save` - Save project context for AI
- `motion_context_load` - Load project context

### 📄 **Documentation**
- `motion_docs_create` - Generate project documentation
- `motion_docs_update` - Update existing docs
- `motion_status_report` - Generate status reports

### 🏢 **Workspace Management**
- `motion_workspace_list` - List all available workspaces
- `motion_workspace_set_default` - Set default workspace for new projects
- `motion_workspace_get_settings` - Get workspace-specific settings
- `motion_workspace_update_settings` - Update workspace preferences

## Local Storage Structure

The server maintains local context in `.claude/motion/`:

```
.claude/motion/
├── workspace-settings/
│   ├── default.json      # Default workspace configuration
│   └── [workspace-id].json # Workspace-specific settings
└── [project-id]/
    ├── meta.json         # Project metadata
    ├── tasks/
    │   └── [task-id].md  # Task files with YAML frontmatter
    └── docs/
        └── *.md          # Project documentation
```

### Task File Format
```markdown
---
id: task_123
projectId: proj_456
status: In Progress
priority: HIGH
duration: 120
# ... other metadata
---

# Task Title

## Description
Detailed task description...

## Acceptance Criteria
- [ ] Criteria 1
- [ ] Criteria 2
```

### Workspace Settings Format
```json
{
  "workspaceId": "workspace_123",
  "defaultProjectId": "project_456",
  "defaultPriority": "MEDIUM",
  "defaultDuration": 60,
  "aiProvider": "openai"
}
```

## Development

### 🛠️ **Build Commands (Make)**
```bash
make help          # Show all available commands
make install       # Install dependencies
make build         # Build the project
make test          # Run tests
make lint          # Run linter
make dev           # Start development server
make check         # Run all quality checks
make docker-build  # Build Docker image
```

### 🔍 **Testing**
```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run specific test files
npm test -- --testPathPattern=tasks
```

### 📊 **Monitoring**
The server includes comprehensive error handling and logging:
- Request/response logging
- Rate limit monitoring
- Sync conflict detection
- Validation error reporting

## Hosting as a Remote Connector (HTTP)

Set `MCP_TRANSPORT=http` to serve MCP over Streamable HTTP at `/mcp`, so Claude can use the server as a custom connector. HTTP mode will not start without sign-in protection:

- `MCP_OAUTH_PASSWORD` + `MCP_OAUTH_SECRET`: built-in single-owner OAuth sign-in, for Claude custom connectors (claude.ai, Desktop, mobile)
- `MCP_AUTH_TOKEN`: static bearer token, for clients that can send headers (Claude Code)

See [docs/deploy-cloud-run.md](docs/deploy-cloud-run.md) for how it works, the trade-offs, and step-by-step Google Cloud Run deployment with Secret Manager.

## Docker Deployment

### Build and Run
```bash
# Build image
make docker-build

# Run container (the image defaults to HTTP mode, which needs sign-in protection)
docker run -it --rm -p 4000:4000 \
  -v "${PWD}/.claude:/app/.claude" \
  -e MOTION_API_KEY="your-api-key" \
  -e MCP_AUTH_TOKEN="$(openssl rand -hex 32)" \
  motion-mcp-server
```

### Docker Compose
```yaml
version: '3.8'
services:
  motion-mcp:
    build: .
    volumes:
      - ./.claude:/app/.claude
    environment:
      - MOTION_API_KEY=${MOTION_API_KEY}
      - MOTION_IS_TEAM_ACCOUNT=false
```

## Configuration

### Environment Variables
```bash
MOTION_API_KEY=              # Required: Your Motion API key
MOTION_IS_TEAM_ACCOUNT=      # Rate limit configuration
MOTION_BASE_URL=             # Motion API base URL
REQUEST_TIMEOUT=             # API request timeout (ms)
CLAUDE_DATA_DIR=             # Local storage directory
LOG_LEVEL=                   # Logging verbosity

MCP_TRANSPORT=               # stdio (default) or http
MCP_PORT=                    # HTTP port (falls back to PORT, then 4000)
MCP_AUTH_TOKEN=              # HTTP: static bearer token
MCP_OAUTH_PASSWORD=          # HTTP: sign-in page password
MCP_OAUTH_SECRET=            # HTTP: token signing key
MCP_PUBLIC_URL=              # HTTP: public base URL (optional)
```

### Rate Limiting
The server automatically detects account type and applies appropriate limits:
- **Individual accounts**: 12 requests/minute
- **Team accounts**: 120 requests/minute

## Troubleshooting

### Common Issues

#### ❌ **"Motion API key not found"**
```bash
# Check environment variables
echo $MOTION_API_KEY

# Verify .env file
cat .env
```

#### ❌ **"Project not bound locally"**
```bash
# First bind the project
# Use motion_project_bind tool in Claude
```

#### ❌ **Rate limit exceeded**
```bash
# Check if team account flag is correct
MOTION_IS_TEAM_ACCOUNT=true  # For team accounts
```

### Debug Mode
```bash
# Enable debug logging
export LOG_LEVEL=debug
npm start
```

## API Reference

The server implements all major Motion API endpoints:
- [Projects API](https://docs.usemotion.com/api-reference/projects/)
- [Tasks API](https://docs.usemotion.com/api-reference/tasks/)
- [Workspaces API](https://docs.usemotion.com/api-reference/workspaces/)
- [Users API](https://docs.usemotion.com/api-reference/users/)
- [Comments API](https://docs.usemotion.com/api-reference/comments/)

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests for new functionality
5. Run quality checks: `make check`
6. Submit a pull request

### Code Style
- TypeScript with strict mode
- Functional/Reactive Programming patterns
- Immutable data structures
- Pure functions without side effects

## License

MIT License - see LICENSE file for details.

## Support

- 📚 [Motion API Documentation](https://docs.usemotion.com/)
- 🔧 [MCP Specification](https://spec.modelcontextprotocol.io/)
- 🐛 [Report Issues](https://github.com/idxstudios/use-motion-mcp-server/issues)

---

**Built with ❤️ for the Claude ecosystem**