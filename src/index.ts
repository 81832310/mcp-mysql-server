#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { initRegistry, getCurrentName, getConfigByName } from './registry.js';
import { closeAllPools, getOrCreatePool } from './connection.js';
import { querySchema, executeQuery } from './tools/query.js';
import { listDatabasesSchema, listDatabases, listTablesSchema, listTables, describeTableSchema, describeTable } from './tools/schema.js';
import { explainQuerySchema, explainQuery } from './tools/explain.js';
import { generateSchemaDocSchema, generateSchemaDoc } from './tools/docs.js';
import { analyzeRelationsSchema, analyzeRelations } from './tools/relations.js';
import { tableStatsSchema, tableStats } from './tools/stats.js';
import { listProfiles, useProfileSchema, useProfile, currentProfile } from './tools/profile.js';

async function main() {
  initRegistry();

  const server = new McpServer({
    name: 'mcp-mysql-server',
    version: '1.3.0',
  });

  // --- Profile tools ---

  server.tool('list_profiles', 'List all available database profiles (MySQL and PostgreSQL, passwords hidden)', {}, async () => {
    try {
      const result = await listProfiles();
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('use_profile', 'Switch the current database profile (validates connectivity before switching). Supports MySQL and PostgreSQL.', useProfileSchema.shape, async (params) => {
    try {
      const result = await useProfile(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('current_profile', 'Show the current active database profile info (type, host, port, user, database)', {}, async () => {
    try {
      const result = await currentProfile();
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // --- Data tools ---

  server.tool('query', 'Execute SQL query on MySQL or PostgreSQL (SELECT, SHOW, etc. In readonly mode, only reads are allowed)', querySchema.shape, async (params) => {
    try {
      const result = await executeQuery(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('list_databases', 'List all accessible databases (MySQL) or schemas (PostgreSQL)', listDatabasesSchema.shape, async (params) => {
    try {
      const result = await listDatabases(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('list_tables', 'List tables in a database (MySQL) or schema (PostgreSQL, defaults to public) with row counts', listTablesSchema.shape, async (params) => {
    try {
      const result = await listTables(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('describe_table', 'Show table structure: columns, types, indexes. For PostgreSQL, "database" param is the schema name (defaults to public).', describeTableSchema.shape, async (params) => {
    try {
      const result = await describeTable(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('explain_query', 'Run EXPLAIN on a SELECT query and provide analysis (MySQL/PostgreSQL)', explainQuerySchema.shape, async (params) => {
    try {
      const result = await explainQuery(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('generate_schema_doc', 'Generate Markdown documentation for database tables (MySQL/PostgreSQL)', generateSchemaDocSchema.shape, async (params) => {
    try {
      const result = await generateSchemaDoc(params);
      return { content: [{ type: 'text' as const, text: result.markdown }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('analyze_relations', 'Analyze table relationships via foreign keys and indexes (MySQL/PostgreSQL)', analyzeRelationsSchema.shape, async (params) => {
    try {
      const result = await analyzeRelations(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  server.tool('table_stats', 'Show table statistics: row counts, data/index sizes (MySQL/PostgreSQL)', tableStatsSchema.shape, async (params) => {
    try {
      const result = await tableStats(params);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    await closeAllPools();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await closeAllPools();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});