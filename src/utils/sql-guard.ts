import type { DbConfig } from '../config.js';

const READONLY_KEYWORDS = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN']);
const DML_KEYWORDS = new Set(['INSERT', 'UPDATE', 'DELETE']);
const DDL_KEYWORDS = new Set(['CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'RENAME']);

export class SqlGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SqlGuardError';
  }
}

export function checkSql(sql: string, config: DbConfig): void {
  const trimmed = sql.trim();
  if (trimmed.length === 0) {
    throw new SqlGuardError('Empty SQL statement');
  }

  // Block multi-statement execution
  const statements = trimmed.split(';').filter(s => s.trim().length > 0);
  if (statements.length > 1) {
    throw new SqlGuardError('Multi-statement execution is not allowed');
  }

  // Extract first keyword
  const match = trimmed.match(/^(\w+)/);
  if (!match) {
    throw new SqlGuardError('Cannot parse SQL keyword');
  }
  const keyword = match[1].toUpperCase();

  // Check permissions
  if (READONLY_KEYWORDS.has(keyword)) {
    return; // Always allowed
  }

  if (DML_KEYWORDS.has(keyword)) {
    if (config.readonly) {
      throw new SqlGuardError(`DML statement "${keyword}" is not allowed in readonly mode`);
    }
    return;
  }

  if (DDL_KEYWORDS.has(keyword)) {
    if (config.readonly) {
      throw new SqlGuardError(`DDL statement "${keyword}" is not allowed in readonly mode`);
    }
    if (!config.allowDdl) {
      throw new SqlGuardError(`DDL statement "${keyword}" requires ALLOW_DDL=true`);
    }
    return;
  }

  // Unknown keyword — reject in readonly mode, allow otherwise
  if (config.readonly) {
    throw new SqlGuardError(`Statement "${keyword}" is not allowed in readonly mode`);
  }
}

export function addLimit(sql: string, maxRows: number, _type?: 'mysql' | 'pg'): string {
  const trimmed = sql.trim();
  const upper = trimmed.toUpperCase();

  // Only add LIMIT to SELECT without existing LIMIT
  if (!upper.startsWith('SELECT')) return sql;
  if (/\bLIMIT\s+\d+/i.test(trimmed)) return sql;

  // Remove trailing semicolon, add LIMIT, restore semicolon
  const hasSemicolon = trimmed.endsWith(';');
  const base = hasSemicolon ? trimmed.slice(0, -1) : trimmed;
  return `${base} LIMIT ${maxRows}${hasSemicolon ? ';' : ''}`;
}