# MCP MySQL Server

A MySQL MCP Server for Claude Code, built with `@modelcontextprotocol/sdk` and `mysql2/promise`.

## Features

- 8 tools: query, list_databases, list_tables, describe_table, explain_query, generate_schema_doc, analyze_relations, table_stats
- SQL security guard: readonly mode, DML/DDL control
- Connection pool management
- Environment variable and DSN configuration

## Quick Start

```bash
git clone <repo-url> mcp-mysql-server
cd mcp-mysql-server
npm install
npm run build
```

## Configuration

Set environment variables or use `MYSQL_DSN`:

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `MYSQL_HOST` | Yes* | `127.0.0.1` | Database host |
| `MYSQL_PORT` | No | `3306` | Port |
| `MYSQL_USER` | Yes* | - | Username |
| `MYSQL_PASSWORD` | Yes* | - | Password |
| `MYSQL_DATABASE` | No | - | Default database |
| `MYSQL_DSN` | Yes* | - | DSN (alternative to above) |
| `READONLY` | No | `true` | Read-only mode |
| `ALLOW_DDL` | No | `false` | Allow DDL statements |
| `MAX_ROWS` | No | `1000` | Max result rows |
| `QUERY_TIMEOUT` | No | `30000` | Query timeout (ms) |
| `POOL_SIZE` | No | `5` | Connection pool size |

*`MYSQL_DSN` and `MYSQL_HOST/USER/PASSWORD` at least one group must be provided.

## MCP Config Example

Add to `~/.claude/.mcp.json`:

```json
{
  "mcpServers": {
    "mysql": {
      "command": "node",
      "args": ["/path/to/mcp-mysql-server/dist/index.js"],
      "env": {
        "MYSQL_HOST": "127.0.0.1",
        "MYSQL_USER": "root",
        "MYSQL_PASSWORD": "password",
        "MYSQL_DATABASE": "mydb"
      }
    }
  }
}
```

## Tools

| Tool | Description |
|------|-------------|
| `query` | Execute SQL query |
| `list_databases` | List accessible databases |
| `list_tables` | List tables with row counts |
| `describe_table` | Show columns and indexes |
| `explain_query` | EXPLAIN analysis with recommendations |
| `generate_schema_doc` | Markdown schema documentation |
| `analyze_relations` | FK and index-based relation analysis |
| `table_stats` | Table sizes and row counts |

## Security

- **Readonly mode** (default): only SELECT, SHOW, DESCRIBE, EXPLAIN allowed
- **DML mode** (`READONLY=false`): INSERT, UPDATE, DELETE also allowed
- **DDL mode** (`ALLOW_DDL=true`): CREATE, ALTER, DROP also allowed
- Multi-statement execution is always blocked
- SELECT without LIMIT auto-appends LIMIT
