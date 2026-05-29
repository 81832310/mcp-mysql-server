import { z } from 'zod';
import { getPool } from '../connection.js';
import type { MysqlConfig } from '../config.js';

export const generateSchemaDocSchema = z.object({
  database: z.string().optional().describe('Database name'),
  tables: z.array(z.string()).optional().describe('Specific table names. Omit for all tables.'),
});

export type GenerateSchemaDocInput = z.infer<typeof generateSchemaDocSchema>;

export async function generateSchemaDoc(input: GenerateSchemaDocInput, config: MysqlConfig) {
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or set MYSQL_DATABASE.');
  }
  const pool = getPool();

  // Get table list
  let tableCondition = 'TABLE_SCHEMA = ?';
  const params: string[] = [db];
  if (input.tables && input.tables.length > 0) {
    tableCondition += ` AND TABLE_NAME IN (${input.tables.map(() => '?').join(', ')})`;
    params.push(...input.tables);
  }

  const [tables] = await pool.query<
    { TABLE_NAME: string; TABLE_COMMENT: string; ENGINE: string; TABLE_ROWS: number }[]
  >(
    `SELECT TABLE_NAME, TABLE_COMMENT, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE ${tableCondition}
     ORDER BY TABLE_NAME`,
    params
  );

  const lines: string[] = [`# ${db} Database Schema\n`];

  // Table of contents
  lines.push('## Tables\n');
  for (const t of tables) {
    const comment = t.TABLE_COMMENT ? ` — ${t.TABLE_COMMENT}` : '';
    lines.push(`- [${t.TABLE_NAME}](#${t.TABLE_NAME.toLowerCase()})${comment}`);
  }
  lines.push('');

  // Per-table details
  for (const t of tables) {
    lines.push(`## ${t.TABLE_NAME}`);
    if (t.TABLE_COMMENT) lines.push(`> ${t.TABLE_COMMENT}`);
    lines.push('');

    const [columns] = await pool.query<
      { COLUMN_NAME: string; COLUMN_TYPE: string; IS_NULLABLE: string; COLUMN_DEFAULT: string | null; COLUMN_KEY: string; COLUMN_COMMENT: string }[]
    >(
      `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, COLUMN_COMMENT
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
       ORDER BY ORDINAL_POSITION`,
      [db, t.TABLE_NAME]
    );

    lines.push('| Column | Type | Nullable | Default | Key | Comment |');
    lines.push('|--------|------|----------|---------|-----|---------|');
    for (const col of columns) {
      const def = col.COLUMN_DEFAULT ?? 'NULL';
      lines.push(`| ${col.COLUMN_NAME} | ${col.COLUMN_TYPE} | ${col.IS_NULLABLE} | ${def} | ${col.COLUMN_KEY || ''} | ${col.COLUMN_COMMENT} |`);
    }
    lines.push('');
  }

  return { markdown: lines.join('\n') };
}
