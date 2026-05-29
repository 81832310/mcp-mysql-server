# MCP MySQL Server 使用手册

## 概述

这是一个自研的 MySQL MCP Server，基于 `@modelcontextprotocol/sdk` 官方 SDK + `mysql2/promise` 开发。供 Claude Code 通过 MCP 协议直接操作 MySQL 数据库，代码完全自控，无第三方供应链风险。

---

## 安装与构建

```bash
cd mcp-mysql-server
npm install
npm run build        # 编译 TypeScript 到 dist/
```

构建产物在 `dist/` 目录，入口文件为 `dist/index.js`。

---

## 配置方式

支持两种配置方式：**环境变量** 和 **DSN 连接串**。环境变量优先。

### 方式一：环境变量

| 变量 | 必填 | 默认值 | 说明 |
|------|------|--------|------|
| `MYSQL_HOST` | 是* | `127.0.0.1` | 数据库地址 |
| `MYSQL_PORT` | 否 | `3306` | 端口 |
| `MYSQL_USER` | 是* | — | 用户名 |
| `MYSQL_PASSWORD` | 是* | — | 密码 |
| `MYSQL_DATABASE` | 否 | — | 默认数据库 |

### 方式二：DSN 连接串

| 变量 | 必填 | 说明 |
|------|------|------|
| `MYSQL_DSN` | 是* | 格式：`mysql://user:password@host:port/database` |

> *两种方式至少提供一组。如果同时设置，环境变量优先。密码中的特殊字符需要 URL 编码，例如 `:` 编码为 `%3A`。

### 安全控制参数

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `READONLY` | `true` | 只读模式，仅允许 SELECT/SHOW/DESCRIBE/EXPLAIN |
| `ALLOW_DDL` | `false` | 允许 DDL（需先设 READONLY=false） |
| `MAX_ROWS` | `1000` | 查询结果最大返回行数 |
| `QUERY_TIMEOUT` | `30000` | 查询超时时间（毫秒） |
| `POOL_SIZE` | `5` | 连接池大小 |

### 安全模式说明

| 模式 | 配置 | 允许的 SQL 关键字 |
|------|------|-------------------|
| 只读模式（默认） | `READONLY=true` | SELECT, SHOW, DESCRIBE, EXPLAIN |
| DML 模式 | `READONLY=false` | 上述 + INSERT, UPDATE, DELETE |
| DDL 模式 | `READONLY=false` + `ALLOW_DDL=true` | 全部 |

额外限制：
- 禁止多语句执行（`;` 分隔的多条语句会被拦截）
- SELECT 查询无 LIMIT 时自动追加 `LIMIT {MAX_ROWS}`

---

## 注册到 Claude Code

### 方式一：通过 CLI 注册（推荐）

```bash
# 添加服务器（用户级别，所有项目可用）
claude mcp add mysql node /path/to/mcp-mysql-server/dist/index.js \
  -e MYSQL_HOST=172.16.8.30 \
  -e MYSQL_PORT=3306 \
  -e MYSQL_USER=dev \
  -e MYSQL_PASSWORD=your_password \
  -e MYSQL_DATABASE=your_schema\
  -e READONLY=true \
  -s user

# 查看已注册的服务器
claude mcp list

# 移除服务器
claude mcp remove mysql
```

### 方式二：通过配置文件

编辑 `~/.claude/.mcp.json`：

```json
{
  "mcpServers": {
    "mysql": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-mysql-server/dist/index.js"],
      "env": {
        "MYSQL_HOST": "172.16.8.30",
        "MYSQL_PORT": "3306",
        "MYSQL_USER": "dev",
        "MYSQL_PASSWORD": "your_password",
        "MYSQL_DATABASE": "your_schema",
        "READONLY": "true"
      }
    }
  }
}
```

> 配置变更后需要**重启 Claude Code** 才能生效。

---

## 工具详解

### 1. `query` — 执行 SQL 查询

执行任意 SQL 语句，受安全策略控制。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `sql` | string | 是 | SQL 语句 |
| `maxRows` | number | 否 | 覆盖全局 MAX_ROWS |

**示例：**
```
# 在 Claude Code 中直接使用
> 查一下 g_goods_manage 有多少条数据

# 等价于调用：
query({ sql: "SELECT COUNT(*) AS cnt FROM g_goods_manage" })
```

**返回格式：**
```json
{
  "data": [{ "cnt": 27407 }],
  "rowCount": 1,
  "truncated": false,
  "executionTime": 51
}
```

### 2. `list_databases` — 列出数据库

列出当前用户可访问的所有数据库。

**参数：** 无

**返回：** 数据库名数组
```json
["information_schema", "dst_goods", "test"]
```

### 3. `list_tables` — 列出表

列出指定数据库中的所有表及其基本信息。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `database` | string | 否 | 数据库名，默认使用配置的 MYSQL_DATABASE |

**返回：**
```json
[
  {
    "name": "g_goods_manage",
    "comment": "商品管理",
    "engine": "InnoDB",
    "rowCount": 27110
  }
]
```

### 4. `describe_table` — 查看表结构

查看表的字段定义和索引信息。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `table` | string | 是 | 表名 |
| `database` | string | 否 | 数据库名 |

**返回：**
```json
{
  "columns": [
    {
      "name": "id",
      "type": "bigint(20)",
      "nullable": false,
      "default": null,
      "key": "PRI",
      "comment": "主键"
    }
  ],
  "indexes": [
    {
      "name": "PRIMARY",
      "columns": ["id"],
      "unique": true
    }
  ]
}
```

### 5. `explain_query` — 执行计划分析

对 SELECT 语句执行 EXPLAIN，返回执行计划及优化建议。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `sql` | string | 是 | SELECT 语句 |

**返回：**
```json
{
  "explain": [{ "id": 1, "select_type": "SIMPLE", "table": "g_goods_manage", "type": "ALL", "key": null, "rows": 15234 }],
  "analysis": "Table \"g_goods_manage\": full table scan (15234 rows). Consider adding an index on filtered columns."
}
```

**分析说明：**
- `ALL` → 全表扫描，建议加索引
- `index` → 全索引扫描，可能需要更精确的索引
- `range`/`ref`/`eq_ref` → 索引使用良好
- `const`/`system` → 最优访问方式
- 额外提示 `Using filesort` 和 `Using temporary` 警告

### 6. `generate_schema_doc` — 生成表结构文档

为指定库或表生成 Markdown 格式的表结构文档。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `database` | string | 否 | 数据库名 |
| `tables` | string[] | 否 | 指定表名列表，不传则生成全部表 |

**示例：**
```
# 在 Claude Code 中
> 生成 dst_goods 数据库中 g_goods_manage 和 g_goods_sales 的表结构文档

# 等价于调用：
generate_schema_doc({ database: "dst_goods", tables: ["g_goods_manage", "g_goods_sales"] })
```

**返回：** Markdown 格式的完整表结构文档，可直接保存为 `.md` 文件。

### 7. `analyze_relations` — 分析表关系

通过外键和索引分析表之间的关联关系。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `database` | string | 否 | 数据库名 |

**返回：**
```json
[
  {
    "from": "g_goods_sales",
    "to": "g_goods_manage",
    "type": "foreign_key",
    "columns": ["goods_id"],
    "referenced": ["id"]
  },
  {
    "from": "g_goods_sales",
    "to": "*inferred:goods*",
    "type": "index_inferred",
    "columns": ["goods_id"],
    "referenced": ["id"]
  }
]
```

**关系类型：**
- `foreign_key` — 真实外键约束
- `index_inferred` — 通过 `_id` 后缀字段 + 索引推断的关系

### 8. `table_stats` — 表统计信息

查看表的数据量、存储大小、更新时间。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `database` | string | 否 | 数据库名 |
| `table` | string | 否 | 指定表名，不传则返回所有表概览 |

**返回：**
```json
{
  "database": "dst_goods",
  "tables": [
    {
      "name": "g_goods_pricing_spec",
      "rows": 243492,
      "dataSize": "45.2 MB",
      "indexSize": "12.8 MB",
      "totalSize": "58.0 MB",
      "updateTime": "2026-05-29 10:30:00",
      "comment": "商品定价规格"
    }
  ]
}
```

---

## 在 Claude Code 中的典型用法

注册完成后，在 Claude Code 对话中直接用自然语言操作数据库：

```
> 看下 dst_goods 数据库有哪些表

> g_goods_manage 的表结构是什么样的

> 查一下上架中的商品有多少个

> 分析一下这条 SQL 的执行计划：SELECT * FROM g_goods_manage WHERE category_id = 100

> 帮我生成 g_activity 相关表的表结构文档

> 看看哪些表占空间最大

> 分析一下 dst_goods 里表和表之间的关联关系
```

Claude Code 会自动选择合适的 MCP 工具来完成任务。

---

## 项目结构

```
mcp-mysql-server/
├── src/
│   ├── index.ts              # 入口：McpServer 创建 + 工具注册 + stdio 传输
│   ├── config.ts             # 配置解析：环境变量 + DSN
│   ├── connection.ts         # MySQL 连接池管理
│   ├── tools/
│   │   ├── query.ts          # query 工具
│   │   ├── schema.ts         # list_databases / list_tables / describe_table
│   │   ├── explain.ts        # explain_query
│   │   ├── docs.ts           # generate_schema_doc
│   │   ├── relations.ts      # analyze_relations
│   │   └── stats.ts          # table_stats
│   └── utils/
│       └── sql-guard.ts      # SQL 安全校验
├── dist/                     # 编译产物
├── package.json
├── tsconfig.json
├── README.md                 # 英文简介
└── docs/
    └── usage-guide.md        # 本使用手册
```

---

## 错误处理

| 场景 | 行为 |
|------|------|
| 连接失败 | 返回友好错误，只显示 host:user，不暴露密码 |
| 查询超时 | 返回超时提示 + 优化建议 |
| SQL 语法错误 | 返回 MySQL 原始错误信息 |
| 权限不足 | 明确提示哪个操作被拒绝及原因 |
| 多语句执行 | 直接拦截，提示不允许 |
| 未传 database | 提示需要传 database 参数或配置 MYSQL_DATABASE |

---

## 常见问题

**Q: 修改配置后不生效？**
A: 需要重启 Claude Code。MCP 服务器在 Claude Code 启动时加载，配置变更不会热更新。

**Q: 密码含特殊字符怎么办？**
A: 使用环境变量方式配置，不要用 DSN。环境变量中的特殊字符不需要额外编码。

**Q: 如何开启写操作？**
A: 设置 `READONLY=false`。如需 DDL，还需设置 `ALLOW_DDL=true`。**生产环境强烈建议保持只读模式。**

**Q: 如何在多项目中复用？**
A: 注册到用户级别（`-s user`），所有项目均可使用。也可以在项目目录的 `.mcp.json` 中单独配置不同的数据库连接。
