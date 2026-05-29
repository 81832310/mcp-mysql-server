import { z } from 'zod';
import { getPool } from '../connection.js';
import type { MysqlConfig } from '../config.js';

export const tableStatsSchema = z.object({
  database: z.string().optional().describe('Database name'),
  table: z.string().optional().describe('Specific table name. Omit for all tables.'),
});

export type TableStatsInput = z.infer<typeof tableStatsSchema>;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export async function tableStats(input: TableStatsInput, config: MysqlConfig) {
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or set MYSQL_DATABASE.');
  }
  const pool = getPool();

  let sql = `
    SELECT TABLE_NAME, TABLE_ROWS, DATA_LENGTH, INDEX_LENGTH, UPDATE_TIME, TABLE_COMMENT
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = ?
  `;
  const params: string[] = [db];

  if (input.table) {
    sql += ' AND TABLE_NAME = ?';
    params.push(input.table);
  }

  sql += ' ORDER BY DATA_LENGTH + INDEX_LENGTH DESC';

  const [rows] = await pool.query<
    { TABLE_NAME: string; TABLE_ROWS: number; DATA_LENGTH: number; INDEX_LENGTH: number; UPDATE_TIME: string | null; TABLE_COMMENT: string }[]
  >(sql, params);

  return {
    database: db,
    tables: rows.map(r => ({
      name: r.TABLE_NAME,
      rows: r.TABLE_ROWS,
      dataSize: formatBytes(r.DATA_LENGTH),
      indexSize: formatBytes(r.INDEX_LENGTH),
      totalSize: formatBytes(r.DATA_LENGTH + r.INDEX_LENGTH),
      updateTime: r.UPDATE_TIME,
      comment: r.TABLE_COMMENT,
    })),
  };
}
