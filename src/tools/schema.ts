import { z } from 'zod';
import { getPool } from '../connection.js';
import type { MysqlConfig } from '../config.js';

// --- list_databases ---

export async function listDatabases(_input: unknown, config: MysqlConfig) {
  const pool = getPool();
  const [rows] = await pool.query<{ Database: string }[]>('SHOW DATABASES');
  return rows.map(r => r.Database);
}

// --- list_tables ---

export const listTablesSchema = z.object({
  database: z.string().optional().describe('Database name (defaults to configured database)'),
});

export type ListTablesInput = z.infer<typeof listTablesSchema>;

export async function listTables(input: ListTablesInput, config: MysqlConfig) {
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or set MYSQL_DATABASE.');
  }
  const pool = getPool();
  const [rows] = await pool.query<
    { TABLE_NAME: string; TABLE_COMMENT: string; ENGINE: string; TABLE_ROWS: number }[]
  >(
    `SELECT TABLE_NAME, TABLE_COMMENT, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ?
     ORDER BY TABLE_NAME`,
    [db]
  );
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
});

export type DescribeTableInput = z.infer<typeof describeTableSchema>;

export async function describeTable(input: DescribeTableInput, config: MysqlConfig) {
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or set MYSQL_DATABASE.');
  }
  const pool = getPool();

  const [colRows] = await pool.query<
    { COLUMN_NAME: string; COLUMN_TYPE: string; IS_NULLABLE: string; COLUMN_DEFAULT: string | null; COLUMN_KEY: string; COLUMN_COMMENT: string }[]
  >(
    `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, COLUMN_COMMENT
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION`,
    [db, input.table]
  );

  const [idxRows] = await pool.query<
    { INDEX_NAME: string; COLUMN_NAME: string; NON_UNIQUE: number }[]
  >(
    `SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    [db, input.table]
  );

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
