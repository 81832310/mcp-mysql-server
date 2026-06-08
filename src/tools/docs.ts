import { z } from 'zod';
import { resolveConn } from './_common.js';

export const generateSchemaDocSchema = z.object({
  database: z.string().optional().describe('Database name'),
  tables: z.array(z.string()).optional().describe('Specific table names. Omit for all tables.'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type GenerateSchemaDocInput = z.infer<typeof generateSchemaDocSchema>;

export async function generateSchemaDoc(input: GenerateSchemaDocInput) {
  const { config, pool } = resolveConn(input.profile);
  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
  }

  // Get table list
  let tableCondition = 'TABLE_SCHEMA = ?';
  const params: string[] = [db];
  if (input.tables && input.tables.length > 0) {
    tableCondition += ` AND TABLE_NAME IN (${input.tables.map(() => '?').join(', ')})`;
    params.push(...input.tables);
  }

  const [tables] = await pool.query(
    `SELECT TABLE_NAME, TABLE_COMMENT, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE ${tableCondition}
     ORDER BY TABLE_NAME`,
    params
  ) as [any[], any];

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

    const [columns] = await pool.query(
      `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, COLUMN_COMMENT
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
       ORDER BY ORDINAL_POSITION`,
      [db, t.TABLE_NAME]
    ) as [any[], any];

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
