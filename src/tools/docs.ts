import { z } from 'zod';
import { resolveConn } from './_common.js';
import { dbQuery } from '../connection.js';
import { pgListTablesSQL, pgDescribeColumnsSQL } from '../utils/pg-sql.js';

export const generateSchemaDocSchema = z.object({
  database: z.string().optional().describe('Database name (for PG, this is the schema name)'),
  tables: z.array(z.string()).optional().describe('Specific table names. Omit for all tables.'),
  profile: z.string().optional().describe('Profile name (defaults to current profile)'),
});

export type GenerateSchemaDocInput = z.infer<typeof generateSchemaDocSchema>;

export async function generateSchemaDoc(input: GenerateSchemaDocInput) {
  const { config, pool } = resolveConn(input.profile);

  if (config.type === 'pg') {
    const schema = input.database || 'public';
    return generatePgSchemaDoc(pool, schema, input.tables);
  }

  const db = input.database || config.database;
  if (!db) {
    throw new Error('No database specified. Pass "database" parameter or configure database in the profile.');
  }
  return generateMysqlSchemaDoc(pool, db, input.tables);
}

async function generatePgSchemaDoc(pool: any, schema: string, tables?: string[]): Promise<{ markdown: string }> {
  const { sql, params } = pgListTablesSQL(schema);
  let allTables = await dbQuery(pool, 'pg', sql, params);

  if (tables && tables.length > 0) {
    const tableSet = new Set(tables.map(t => t.toLowerCase()));
    allTables = allTables.filter((t: any) => tableSet.has(t.table_name.toLowerCase()));
  }

  const lines: string[] = [`# ${schema} Schema (PostgreSQL)\n`];

  lines.push('## Tables\n');
  for (const t of allTables) {
    const comment = t.table_comment ? ` — ${t.table_comment}` : '';
    lines.push(`- [${t.table_name}](#${t.table_name.toLowerCase()})${comment}`);
  }
  lines.push('');

  for (const t of allTables) {
    lines.push(`## ${t.table_name}`);
    if (t.table_comment) lines.push(`> ${t.table_comment}`);
    lines.push('');

    const { sql: colSql, params: colParams } = pgDescribeColumnsSQL(schema, t.table_name);
    const columns = await dbQuery(pool, 'pg', colSql, colParams);

    lines.push('| Column | Type | Nullable | Default | Key | Comment |');
    lines.push('|--------|------|----------|---------|-----|---------|');
    for (const col of columns) {
      const def = col.column_default ?? 'NULL';
      lines.push(`| ${col.column_name} | ${col.column_type} | ${col.is_nullable} | ${def} | ${col.column_key || ''} | ${col.column_comment || ''} |`);
    }
    lines.push('');
  }

  return { markdown: lines.join('\n') };
}

async function generateMysqlSchemaDoc(pool: any, db: string, tables?: string[]): Promise<{ markdown: string }> {
  let tableCondition = 'TABLE_SCHEMA = ?';
  const params: string[] = [db];
  if (tables && tables.length > 0) {
    tableCondition += ` AND TABLE_NAME IN (${tables.map(() => '?').join(', ')})`;
    params.push(...tables);
  }

  const allTables = await dbQuery(pool, 'mysql',
    `SELECT TABLE_NAME, TABLE_COMMENT, ENGINE, TABLE_ROWS
     FROM information_schema.TABLES
     WHERE ${tableCondition}
     ORDER BY TABLE_NAME`,
    params
  );

  const lines: string[] = [`# ${db} Database Schema\n`];

  lines.push('## Tables\n');
  for (const t of allTables) {
    const comment = t.TABLE_COMMENT ? ` — ${t.TABLE_COMMENT}` : '';
    lines.push(`- [${t.TABLE_NAME}](#${t.TABLE_NAME.toLowerCase()})${comment}`);
  }
  lines.push('');

  for (const t of allTables) {
    lines.push(`## ${t.TABLE_NAME}`);
    if (t.TABLE_COMMENT) lines.push(`> ${t.TABLE_COMMENT}`);
    lines.push('');

    const columns = await dbQuery(pool, 'mysql',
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