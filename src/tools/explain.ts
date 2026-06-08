import { z } from 'zod';
import { resolveConn } from './_common.js';

export const explainQuerySchema = z.object({
  sql: z.string().describe('SELECT statement to analyze'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type ExplainQueryInput = z.infer<typeof explainQuerySchema>;

export async function explainQuery(input: ExplainQueryInput) {
  const { pool } = resolveConn(input.profile);
  const sql = input.sql.trim();
  const upper = sql.toUpperCase();
  if (!upper.startsWith('SELECT')) {
    throw new Error('explain_query only supports SELECT statements');
  }

  const [rows] = await pool.query<any[]>(`EXPLAIN ${sql}`);

  const analysisLines: string[] = [];
  for (const row of rows) {
    const type = row.type || row.access_type || '';
    const key = row.key || row.possible_keys || null;
    const table = row.table || '';
    const scanned = row.rows || 0;

    if (type === 'ALL') {
      analysisLines.push(`Table "${table}": full table scan (${scanned} rows). Consider adding an index on filtered columns.`);
    } else if (type === 'index') {
      analysisLines.push(`Table "${table}": full index scan on "${key}" (${scanned} rows). May need a more selective index.`);
    } else if (type === 'range' || type === 'ref' || type === 'eq_ref') {
      analysisLines.push(`Table "${table}": uses index "${key}" with type "${type}" (${scanned} rows). Good.`);
    } else if (type === 'const' || type === 'system') {
      analysisLines.push(`Table "${table}": optimal access (${type}). Excellent.`);
    } else {
      analysisLines.push(`Table "${table}": access type "${type}", key "${key}" (${scanned} rows).`);
    }

    if (row.Extra && String(row.Extra).includes('Using filesort')) {
      analysisLines.push(`  Warning: Using filesort on "${table}". Consider optimizing ORDER BY clause.`);
    }
    if (row.Extra && String(row.Extra).includes('Using temporary')) {
      analysisLines.push(`  Warning: Using temporary table on "${table}". Consider optimizing GROUP BY or DISTINCT.`);
    }
  }

  return {
    explain: rows,
    analysis: analysisLines.join('\n'),
  };
}
