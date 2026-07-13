import { z } from 'zod';
import { resolveConn } from './_common.js';
import { dbQuery } from '../connection.js';

export const explainQuerySchema = z.object({
  sql: z.string().describe('SELECT statement to analyze'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type ExplainQueryInput = z.infer<typeof explainQuerySchema>;

export async function explainQuery(input: ExplainQueryInput) {
  const { config, pool } = resolveConn(input.profile);
  const sql = input.sql.trim();
  const upper = sql.toUpperCase();
  if (!upper.startsWith('SELECT')) {
    throw new Error('explain_query only supports SELECT statements');
  }

  if (config.type === 'pg') {
    const rows = await dbQuery(pool, 'pg', `EXPLAIN (ANALYZE false, FORMAT JSON) ${sql}`);
    const plan = rows[0]?.['QUERY PLAN'] || rows[0];

    const analysisLines: string[] = [];
    if (Array.isArray(plan)) {
      extractPgAnalysis(plan[0]?.Plan || plan[0], analysisLines);
    }

    return {
      explain: rows,
      analysis: analysisLines.join('\n') || 'See EXPLAIN JSON output for details.',
    };
  }

  // MySQL
  const rows = await dbQuery(pool, 'mysql', `EXPLAIN ${sql}`);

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

function extractPgAnalysis(node: any, lines: string[], depth: number = 0): void {
  if (!node) return;

  const indent = '  '.repeat(depth);
  const rel = node['Relation Name'] || '?';
  const strategy = node['Node Type'] || '?';
  const rows = node['Plan Rows'] || 0;
  const cost = node['Total Cost'] || 0;

  if (strategy === 'Seq Scan') {
    lines.push(`${indent}Table "${rel}": sequential scan (~${rows} rows, cost ${cost}). Consider adding an index.`);
  } else if (strategy === 'Index Scan' || strategy === 'Index Only Scan') {
    const idx = node['Index Name'] || '?';
    lines.push(`${indent}Table "${rel}": ${strategy} using "${idx}" (~${rows} rows, cost ${cost}).`);
  } else if (strategy === 'Bitmap Heap Scan') {
    lines.push(`${indent}Table "${rel}": bitmap heap scan (~${rows} rows, cost ${cost}).`);
  } else {
    lines.push(`${indent}${strategy} on "${rel}" (~${rows} rows, cost ${cost}).`);
  }

  if (node.Plans) {
    for (const sub of node.Plans) {
      extractPgAnalysis(sub, lines, depth + 1);
    }
  }
}