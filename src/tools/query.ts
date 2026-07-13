import { z } from 'zod';
import { resolveConn } from './_common.js';
import { dbQuery } from '../connection.js';
import { checkSql, addLimit } from '../utils/sql-guard.js';

export const querySchema = z.object({
  sql: z.string().describe('SQL statement to execute'),
  maxRows: z.number().optional().describe('Override global MAX_ROWS for this query'),
  profile: z.string().optional().describe('Profile name to use for this query (defaults to current profile)'),
});

export type QueryInput = z.infer<typeof querySchema>;

export async function executeQuery(input: QueryInput) {
  const { config, pool } = resolveConn(input.profile);
  const sql = input.sql.trim();
  checkSql(sql, config);

  const maxRows = input.maxRows ?? config.maxRows;
  const finalSql = addLimit(sql, maxRows, config.type);

  const start = Date.now();
  const rows = await dbQuery(pool, config.type, finalSql, undefined, config.queryTimeout);
  const executionTime = Date.now() - start;

  const data = Array.isArray(rows) ? rows : [rows];
  return {
    data: data.slice(0, maxRows),
    rowCount: Array.isArray(rows) ? rows.length : 1,
    truncated: Array.isArray(rows) && rows.length > maxRows,
    executionTime,
  };
}