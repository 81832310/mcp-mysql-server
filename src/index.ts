#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { createPool, closePool } from './connection.js';
import { querySchema, executeQuery } from './tools/query.js';
import { listDatabases, listTablesSchema, listTables, describeTableSchema, describeTable } from './tools/schema.js';
import { explainQuerySchema, explainQuery } from './tools/explain.js';
import { generateSchemaDocSchema, generateSchemaDoc } from './tools/docs.js';
import { analyzeRelationsSchema, analyzeRelations } from './tools/relations.js';
import { tableStatsSchema, tableStats } from './tools/stats.js';

async function main() {
  const config = loadConfig();
  createPool(config);

  const server = new McpServer({
    name: 'mcp-mysql-server',
    version: '1.0.0',
  });

  // query
  server.tool('query', 'Execute SQL query (SELECT, SHOW, etc. In readonly mode, only reads are allowed)', querySchema.shape, async (params) => {
    try {
      const result = await executeQuery(params, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // list_databases
  server.tool('list_databases', 'List all accessible databases', {}, async () => {
    try {
      const result = await listDatabases({}, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // list_tables
  server.tool('list_tables', 'List tables in a database with row counts', listTablesSchema.shape, async (params) => {
    try {
      const result = await listTables(params, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // describe_table
  server.tool('describe_table', 'Show table structure: columns, types, indexes', describeTableSchema.shape, async (params) => {
    try {
      const result = await describeTable(params, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // explain_query
  server.tool('explain_query', 'Run EXPLAIN on a SELECT query and provide analysis', explainQuerySchema.shape, async (params) => {
    try {
      const result = await explainQuery(params, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // generate_schema_doc
  server.tool('generate_schema_doc', 'Generate Markdown documentation for database tables', generateSchemaDocSchema.shape, async (params) => {
    try {
      const result = await generateSchemaDoc(params, config);
      return { content: [{ type: 'text' as const, text: result.markdown }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // analyze_relations
  server.tool('analyze_relations', 'Analyze table relationships via foreign keys and indexes', analyzeRelationsSchema.shape, async (params) => {
    try {
      const result = await analyzeRelations(params, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  // table_stats
  server.tool('table_stats', 'Show table statistics: row counts, data/index sizes, update time', tableStatsSchema.shape, async (params) => {
    try {
      const result = await tableStats(params, config);
      return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ error: err.message }) }], isError: true };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Graceful shutdown
  process.on('SIGINT', async () => {
    await closePool();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await closePool();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Fatal error:', err.message);
  process.exit(1);
});
