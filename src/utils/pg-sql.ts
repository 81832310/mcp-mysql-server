/**
 * PostgreSQL-specific SQL query builders.
 * PG information_schema uses lowercase column names.
 */

/** List all non-template databases */
export const PG_LIST_DATABASES = `
  SELECT datname AS database_name
  FROM pg_catalog.pg_database
  WHERE datistemplate = false
  ORDER BY datname
`;

/** List tables with row counts and comments for a given schema */
export function pgListTablesSQL(schema: string): { sql: string; params: any[] } {
  return {
    sql: `
      SELECT
        t.table_name,
        pg_catalog.obj_description(pgc.oid) AS table_comment,
        COALESCE(s.n_live_tup, 0) AS table_rows
      FROM information_schema.tables t
      JOIN pg_catalog.pg_class pgc ON pgc.relname = t.table_name
      JOIN pg_catalog.pg_namespace n ON n.oid = pgc.relnamespace AND n.nspname = $1
      LEFT JOIN pg_catalog.pg_stat_user_tables s ON s.relid = pgc.oid AND s.schemaname = $1
      WHERE t.table_schema = $1 AND t.table_type = 'BASE TABLE'
      ORDER BY t.table_name
    `,
    params: [schema],
  };
}

/** Describe columns for a table */
export function pgDescribeColumnsSQL(schema: string, table: string): { sql: string; params: any[] } {
  return {
    sql: `
      SELECT
        c.column_name,
        c.data_type || COALESCE('(' || c.character_maximum_length || ')', '') AS column_type,
        c.is_nullable,
        c.column_default,
        pg_catalog.col_description(pgc.oid, c.ordinal_position) AS column_comment,
        CASE WHEN pk.column_name IS NOT NULL THEN 'PRI' ELSE '' END AS column_key
      FROM information_schema.columns c
      JOIN pg_catalog.pg_class pgc ON pgc.relname = $2
      JOIN pg_catalog.pg_namespace n ON n.oid = pgc.relnamespace AND n.nspname = $1
      LEFT JOIN (
        SELECT ku.column_name
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage ku
          ON tc.constraint_name = ku.constraint_name
          AND tc.table_schema = ku.table_schema
        WHERE tc.constraint_type = 'PRIMARY KEY'
          AND tc.table_schema = $1
          AND tc.table_name = $2
      ) pk ON pk.column_name = c.column_name
      WHERE c.table_schema = $1 AND c.table_name = $2
      ORDER BY c.ordinal_position
    `,
    params: [schema, table],
  };
}

/** Describe indexes for a table */
export function pgDescribeIndexesSQL(schema: string, table: string): { sql: string; params: any[] } {
  return {
    sql: `
      SELECT
        i.relname AS index_name,
        a.attname AS column_name,
        NOT ix.indisunique AS non_unique,
        ix.indisprimary AS is_primary
      FROM pg_index ix
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_class t ON t.oid = ix.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
      WHERE n.nspname = $1 AND t.relname = $2
      ORDER BY i.relname, a.attnum
    `,
    params: [schema, table],
  };
}

/** Foreign key relations */
export function pgRelationsSQL(schema: string): { sql: string; params: any[] } {
  return {
    sql: `
      SELECT
        tc.table_name,
        kcu.column_name,
        ccu.table_name AS referenced_table_name,
        ccu.column_name AS referenced_column_name,
        tc.constraint_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON tc.constraint_name = ccu.constraint_name
        AND tc.table_schema = ccu.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = $1
      ORDER BY tc.table_name, tc.constraint_name
    `,
    params: [schema],
  };
}

/** Inferred relations: unique indexes on columns ending with _id */
export function pgInferredRelationsSQL(schema: string): { sql: string; params: any[] } {
  return {
    sql: `
      SELECT DISTINCT
        t.relname AS table_name,
        a.attname AS column_name,
        i.relname AS index_name
      FROM pg_index ix
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_class t ON t.oid = ix.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
      WHERE n.nspname = $1
        AND ix.indisunique = true
        AND a.attname LIKE '%_id'
      ORDER BY t.relname, i.relname
    `,
    params: [schema],
  };
}

/** Table statistics */
export function pgTableStatsSQL(schema: string, table?: string): { sql: string; params: any[] } {
  const params: any[] = [schema];
  let sql = `
    SELECT
      t.relname AS table_name,
      COALESCE(s.n_live_tup, 0) AS table_rows,
      pg_relation_size(t.oid) AS data_bytes,
      pg_indexes_size(t.oid) AS index_bytes,
      pg_catalog.obj_description(t.oid) AS table_comment
    FROM pg_class t
    JOIN pg_namespace n ON n.oid = t.relnamespace
    LEFT JOIN pg_stat_user_tables s ON s.relid = t.oid AND s.schemaname = $1
    WHERE t.relkind = 'r' AND n.nspname = $1
  `;

  if (table) {
    sql += ' AND t.relname = $2';
    params.push(table);
  }

  sql += ' ORDER BY pg_relation_size(t.oid) + pg_indexes_size(t.oid) DESC';

  return { sql, params };
}