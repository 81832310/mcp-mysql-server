import { z } from 'zod';
import { resolveConn } from './_common.js';
import { dbQuery } from '../connection.js';
import { pgRelationsSQL, pgInferredRelationsSQL } from '../utils/pg-sql.js';

export const analyzeRelationsSchema = z.object({
  database: z.string().optional().describe('Database name (for PG, this is the schema name)'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type AnalyzeRelationsInput = z.infer<typeof analyzeRelationsSchema>;

export async function analyzeRelations(input: AnalyzeRelationsInput) {
  const { config, pool } = resolveConn(input.profile);

  const relations: Array<{
    from: string;
    to: string;
    type: string;
    columns: string[];
    referenced: string[];
  }> = [];

  if (config.type === 'pg') {
    const schema = input.database || 'public';
    // 1. Foreign key relations
    const { sql: fkSql, params: fkParams } = pgRelationsSQL(schema);
    const fkRows = await dbQuery(pool, 'pg', fkSql, fkParams);

    const fkMap = new Map<string, { from: string; to: string; columns: string[]; referenced: string[] }>();
    for (const row of fkRows) {
      const key = `${row.table_name}.${row.constraint_name}`;
      const existing = fkMap.get(key);
      if (existing) {
        existing.columns.push(row.column_name);
        existing.referenced.push(row.referenced_column_name);
      } else {
        fkMap.set(key, {
          from: row.table_name,
          to: row.referenced_table_name,
          columns: [row.column_name],
          referenced: [row.referenced_column_name],
        });
      }
    }

    for (const rel of fkMap.values()) {
      relations.push({ ...rel, type: 'foreign_key' });
    }

    // 2. Inferred relations from unique indexes on _id columns
    const { sql: idxSql, params: idxParams } = pgInferredRelationsSQL(schema);
    const idxRows = await dbQuery(pool, 'pg', idxSql, idxParams);

    const inferredSet = new Set<string>();
    for (const row of idxRows) {
      const key = `${row.table_name}.${row.column_name}`;
      if (inferredSet.has(key)) continue;
      inferredSet.add(key);

      const alreadyCovered = relations.some(
        r => r.from === row.table_name && r.columns.includes(row.column_name)
      );
      if (alreadyCovered) continue;

      const baseName = row.column_name.replace(/_id$/, '');
      relations.push({
        from: row.table_name,
        to: `*inferred:${baseName}*`,
        type: 'index_inferred',
        columns: [row.column_name],
        referenced: ['id'],
      });
    }
  } else {
    // MySQL
    const db = input.database || config.database;
    if (!db) {
      throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
    }
    // 1. Foreign key relations
    const fkRows = await dbQuery(pool, 'mysql',
      `SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, CONSTRAINT_NAME
       FROM information_schema.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL
       ORDER BY TABLE_NAME, CONSTRAINT_NAME`,
      [db]
    );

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

    // 2. Index-based inference
    const idxRows = await dbQuery(pool, 'mysql',
      `SELECT s.TABLE_NAME, s.COLUMN_NAME, s.INDEX_NAME
       FROM information_schema.STATISTICS s
       JOIN information_schema.TABLES t ON s.TABLE_SCHEMA = t.TABLE_SCHEMA AND s.TABLE_NAME = t.TABLE_NAME
       WHERE s.TABLE_SCHEMA = ? AND s.COLUMN_NAME LIKE '%\_id' AND s.NON_UNIQUE = 0
       ORDER BY s.TABLE_NAME, s.INDEX_NAME`,
      [db]
    );

    const inferredSet = new Set<string>();
    for (const row of idxRows) {
      const key = `${row.TABLE_NAME}.${row.COLUMN_NAME}`;
      if (inferredSet.has(key)) continue;
      inferredSet.add(key);

      const alreadyCovered = relations.some(
        r => r.from === row.TABLE_NAME && r.columns.includes(row.COLUMN_NAME)
      );
      if (alreadyCovered) continue;

      const baseName = row.COLUMN_NAME.replace(/_id$/, '');
      relations.push({
        from: row.TABLE_NAME,
        to: `*inferred:${baseName}*`,
        type: 'index_inferred',
        columns: [row.COLUMN_NAME],
        referenced: ['id'],
      });
    }
  }

  return relations;
}