import { z } from 'zod';
import { getPool } from '../connection.js';
import type { MysqlConfig } from '../config.js';

export const analyzeRelationsSchema = z.object({
  database: z.string().optional().describe('Database name'),
});

export type AnalyzeRelationsInput = z.infer<typeof analyzeRelationsSchema>;

interface FkRow {
  TABLE_NAME: string;
  COLUMN_NAME: string;
  REFERENCED_TABLE_NAME: string;
  REFERENCED_COLUMN_NAME: string;
  CONSTRAINT_NAME: string;
}

interface IdxRow {
  TABLE_NAME: string;
  COLUMN_NAME: string;
  INDEX_NAME: string;
}

export async function analyzeRelations(input: AnalyzeRelationsInput, config: MysqlConfig) {
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or set MYSQL_DATABASE.');
  }
  const pool = getPool();

  const relations: Array<{
    from: string;
    to: string;
    type: string;
    columns: string[];
    referenced: string[];
  }> = [];

  // 1. Foreign key relations
  const [fkRows] = await pool.query(
    `SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, CONSTRAINT_NAME
     FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL
     ORDER BY TABLE_NAME, CONSTRAINT_NAME`,
    [db]
  ) as [any[], any];

  // Group by constraint
  const fkMap = new Map<string, { from: string; to: string; columns: string[]; referenced: string[] }>();
  for (const row of fkRows) {
    const key = `${row.TABLE_NAME}.${row.CONSTRAINT_NAME}`;
    const existing = fkMap.get(key);
    if (existing) {
      existing.columns.push(row.COLUMN_NAME);
      existing.referenced.push(row.REFERENCED_COLUMN_NAME);
    } else {
      fkMap.set(key, {
        from: row.TABLE_NAME,
        to: row.REFERENCED_TABLE_NAME,
        columns: [row.COLUMN_NAME],
        referenced: [row.REFERENCED_COLUMN_NAME],
      });
    }
  }

  for (const rel of fkMap.values()) {
    relations.push({ ...rel, type: 'foreign_key' });
  }

  // 2. Index-based inference: find columns ending with `_id` that have indexes
  const [idxRows] = await pool.query(
    `SELECT s.TABLE_NAME, s.COLUMN_NAME, s.INDEX_NAME
     FROM information_schema.STATISTICS s
     JOIN information_schema.TABLES t ON s.TABLE_SCHEMA = t.TABLE_SCHEMA AND s.TABLE_NAME = t.TABLE_NAME
     WHERE s.TABLE_SCHEMA = ? AND s.COLUMN_NAME LIKE '%\_id' AND s.NON_UNIQUE = 0
     ORDER BY s.TABLE_NAME, s.INDEX_NAME`,
    [db]
  ) as [any[], any];

  const inferredSet = new Set<string>();
  for (const row of idxRows) {
    const key = `${row.TABLE_NAME}.${row.COLUMN_NAME}`;
    if (inferredSet.has(key)) continue;
    inferredSet.add(key);

    // Skip if already covered by FK
    const alreadyCovered = relations.some(
      r => r.from === row.TABLE_NAME && r.columns.includes(row.COLUMN_NAME)
    );
    if (alreadyCovered) continue;

    // Infer target table from column name (e.g., goods_id -> g_goods_manage or goods_manage)
    const baseName = row.COLUMN_NAME.replace(/_id$/, '');
    relations.push({
      from: row.TABLE_NAME,
      to: `*inferred:${baseName}*`,
      type: 'index_inferred',
      columns: [row.COLUMN_NAME],
      referenced: ['id'],
    });
  }

  return relations;
}
