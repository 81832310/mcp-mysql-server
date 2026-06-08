import { z } from 'zod';
import { resolveConn } from './_common.js';

// --- list_databases ---

export const listDatabasesSchema = z.object({
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});
export type ListDatabasesInput = z.infer<typeof listDatabasesSchema>;

export async function listDatabases(input: ListDatabasesInput) {
  const { pool } = resolveConn(input.profile);
  const [rows] = await pool.query('SHOW DATABASES') as [any[], any];
  return rows.map(r => r.Database);
}

// --- list_tables ---

export const listTablesSchema = z.object({
  database: z.string().optional().describe('Database name (defaults to profile database)'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type ListTablesInput = z.infer<typeof listTablesSchema>;

export async function listTables(input: ListTablesInput) {
  const { config, pool } = resolveConn(input.profile);
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
  }
  const [rows] = await pool.query(
    `SELECT TABLE_NAME, TABLE_COMMENT, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ?
     ORDER BY TABLE_NAME`,
    [db]
  ) as [any[], any];
  return rows.map(r => ({
    name: r.TABLE_NAME,
    comment: r.TABLE_COMMENT,
    engine: r.ENGINE,
    rowCount: r.TABLE_ROWS,
  }));
}

// --- describe_table ---

export const describeTableSchema = z.object({
  table: z.string().describe('Table name'),
  database: z.string().optional().describe('Database name'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type DescribeTableInput = z.infer<typeof describeTableSchema>;

export async function describeTable(input: DescribeTableInput) {
  const { config, pool } = resolveConn(input.profile);
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
  }

  const [colRows] = await pool.query(
    `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, COLUMN_COMMENT
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION`,
    [db, input.table]
  ) as [any[], any];

  const [idxRows] = await pool.query(
    `SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    [db, input.table]
  ) as [any[], any];

  // Group index columns
  const indexMap = new Map<string, { columns: string[]; unique: boolean }>();
  for (const row of idxRows) {
    const existing = indexMap.get(row.INDEX_NAME);
    if (existing) {
      existing.columns.push(row.COLUMN_NAME);
    } else {
      indexMap.set(row.INDEX_NAME, { columns: [row.COLUMN_NAME], unique: row.NON_UNIQUE === 0 });
    }
  }

  return {
    columns: colRows.map(r => ({
      name: r.COLUMN_NAME,
      type: r.COLUMN_TYPE,
      nullable: r.IS_NULLABLE === 'YES',
      default: r.COLUMN_DEFAULT,
      key: r.COLUMN_KEY,
      comment: r.COLUMN_COMMENT,
    })),
    indexes: Array.from(indexMap.entries()).map(([name, val]) => ({
      name,
      columns: val.columns,
      unique: val.unique,
    })),
  };
}
