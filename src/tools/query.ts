import { z } from 'zod';
import { getPool } from '../connection.js';
import type { MysqlConfig } from '../config.js';
import { checkSql, addLimit } from '../utils/sql-guard.js';

export const querySchema = z.object({
  sql: z.string().describe('SQL statement to execute'),
  maxRows: z.number().optional().describe('Override global MAX_ROWS for this query'),
});

export type QueryInput = z.infer<typeof querySchema>;

export async function executeQuery(input: QueryInput, config: MysqlConfig) {
  const sql = input.sql.trim();
  checkSql(sql, config);

  const maxRows = input.maxRows ?? config.maxRows;
  const finalSql = addLimit(sql, maxRows);

  const start = Date.now();
  const pool = getPool();
  const [rows] = await pool.query({ sql: finalSql, timeout: config.queryTimeout, rowsAsArray: false });
  const executionTime = Date.now() - start;

  const data = Array.isArray(rows) ? rows : [rows];
  return {
    data: data.slice(0, maxRows),
    rowCount: Array.isArray(rows) ? rows.length : 1,
    truncated: Array.isArray(rows) && rows.length > maxRows,
    executionTime,
  };
}
