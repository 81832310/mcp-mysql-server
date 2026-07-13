import { z } from 'zod';
import { resolveConn } from './_common.js';
import { dbQuery } from '../connection.js';
import {
  PG_LIST_DATABASES,
  pgListTablesSQL,
  pgDescribeColumnsSQL,
  pgDescribeIndexesSQL,
} from '../utils/pg-sql.js';

// --- list_databases ---

export const listDatabasesSchema = z.object({
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});
export type ListDatabasesInput = z.infer<typeof listDatabasesSchema>;

export async function listDatabases(input: ListDatabasesInput) {
  const { config, pool } = resolveConn(input.profile);

  if (config.type === 'pg') {
    const rows = await dbQuery(pool, 'pg', PG_LIST_DATABASES);
    return rows.map((r: any) => r.database_name);
  }

  const rows = await dbQuery(pool, 'mysql', 'SHOW DATABASES');
  return rows.map((r: any) => r.Database);
}

// --- list_tables ---

export const listTablesSchema = z.object({
  database: z.string().optional().describe('Database name. For PostgreSQL, this is the schema name (defaults to "public").'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type ListTablesInput = z.infer<typeof listTablesSchema>;

export async function listTables(input: ListTablesInput) {
  const { config, pool } = resolveConn(input.profile);

  if (config.type === 'pg') {
    const schema = input.database || 'public';
    const { sql, params } = pgListTablesSQL(schema);
    const rows = await dbQuery(pool, 'pg', sql, params);
    return rows.map((r: any) => ({
      name: r.table_name,
      comment: r.table_comment || '',
      engine: 'PostgreSQL',
      rowCount: Number(r.table_rows),
    }));
  }

  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
  }
  const rows = await dbQuery(pool, 'mysql',
    `SELECT TABLE_NAME, TABLE_COMMENT, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = ?
     ORDER BY TABLE_NAME`,
    [db]
  );
  return rows.map((r: any) => ({
    name: r.TABLE_NAME,
    comment: r.TABLE_COMMENT,
    engine: r.ENGINE,
    rowCount: r.TABLE_ROWS,
  }));
}

// --- describe_table ---

export const describeTableSchema = z.object({
  table: z.string().describe('Table name'),
  database: z.string().optional().describe('Database name. For PostgreSQL, this is the schema name (defaults to "public").'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type DescribeTableInput = z.infer<typeof describeTableSchema>;

export async function describeTable(input: DescribeTableInput) {
  const { config, pool } = resolveConn(input.profile);

  if (config.type === 'pg') {
    const schema = input.database || 'public';
    const { sql: colSql, params: colParams } = pgDescribeColumnsSQL(schema, input.table);
    const colRows = await dbQuery(pool, 'pg', colSql, colParams);

    const { sql: idxSql, params: idxParams } = pgDescribeIndexesSQL(schema, input.table);
    const idxRows = await dbQuery(pool, 'pg', idxSql, idxParams);

    const indexMap = new Map<string, { columns: string[]; unique: boolean }>();
    for (const row of idxRows) {
      const existing = indexMap.get(row.index_name);
      if (existing) {
        existing.columns.push(row.column_name);
      } else {
        indexMap.set(row.index_name, {
          columns: [row.column_name],
          unique: !row.non_unique,
        });
      }
    }

    return {
      columns: colRows.map((r: any) => ({
        name: r.column_name,
        type: r.column_type,
        nullable: r.is_nullable === 'YES',
        default: r.column_default,
        key: r.column_key,
        comment: r.column_comment || '',
      })),
      indexes: Array.from(indexMap.entries()).map(([name, val]) => ({
        name,
        columns: val.columns,
        unique: val.unique,
      })),
    };
  }

  // MySQL
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
  }

  const colRows = await dbQuery(pool, 'mysql',
    `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, COLUMN_COMMENT
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION`,
    [db, input.table]
  );

  const idxRows = await dbQuery(pool, 'mysql',
    `SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    [db, input.table]
  );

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
    columns: colRows.map((r: any) => ({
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