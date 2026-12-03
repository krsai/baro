import {
  STARTUP_FORBIDDEN_RUNTIME_COLUMNS,
  STARTUP_FORBIDDEN_RUNTIME_TABLES,
  STARTUP_REQUIRED_MIGRATION_STATE_KEYS,
  STARTUP_REQUIRED_NULLABLE_RUNTIME_COLUMNS,
  STARTUP_REQUIRED_RUNTIME_AUDIT_FK_COLUMNS,
  STARTUP_REQUIRED_RUNTIME_COLUMNS,
  STARTUP_REQUIRED_RUNTIME_CONSTRAINTS,
  STARTUP_REQUIRED_RUNTIME_ENUM_VALUES,
} from './schemaCatalog';
import { prisma } from '../db';


const findMissingRuntimeSchemaColumns = async (): Promise<string[]> => {
  const requiredColumnKeys = Array.from(
    new Set(
      [
        ...STARTUP_REQUIRED_RUNTIME_COLUMNS,
        ...STARTUP_REQUIRED_RUNTIME_AUDIT_FK_COLUMNS,
      ].map((column) => `${column.tableName}.${column.columnName}`)
    )
  );
  const targetTableNames = Array.from(
    new Set(requiredColumnKeys.map((key) => key.split(".")[0]))
  );
  const rows = await prisma.$queryRaw<
    Array<{ table_name: string; column_name: string }>
  >`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = ANY(${targetTableNames}::text[])
  `;
  const available = new Set(
    rows.map((row) => `${row.table_name}.${row.column_name}`)
  );
  return requiredColumnKeys.filter((columnKey) => !available.has(columnKey));
};


const findForbiddenRuntimeSchemaColumns = async (): Promise<string[]> => {
  const targetTableNames = Array.from(
    new Set(STARTUP_FORBIDDEN_RUNTIME_COLUMNS.map((column) => column.tableName))
  );
  const rows = await prisma.$queryRaw<
    Array<{ table_name: string; column_name: string }>
  >`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = ANY(${targetTableNames}::text[])
  `;
  const available = new Set(
    rows.map((row) => `${row.table_name}.${row.column_name}`)
  );
  return STARTUP_FORBIDDEN_RUNTIME_COLUMNS
    .map((column) => `${column.tableName}.${column.columnName}`)
    .filter((columnKey) => available.has(columnKey));
};


const findNonNullableRuntimeSchemaColumns = async (): Promise<string[]> => {
  const targetTableNames = Array.from(
    new Set(STARTUP_REQUIRED_NULLABLE_RUNTIME_COLUMNS.map((column) => column.tableName))
  );
  const rows = await prisma.$queryRaw<
    Array<{ table_name: string; column_name: string; is_nullable: string }>
  >`
    SELECT table_name, column_name, is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = ANY(${targetTableNames}::text[])
  `;
  const nullableByColumn = new Map(
    rows.map((row) => [`${row.table_name}.${row.column_name}`, row.is_nullable === "YES"])
  );
  return STARTUP_REQUIRED_NULLABLE_RUNTIME_COLUMNS
    .map((column) => `${column.tableName}.${column.columnName}`)
    .filter((columnKey) => nullableByColumn.get(columnKey) === false)
    .map((columnKey) => `${columnKey} must be nullable`);
};


const findForbiddenRuntimeSchemaTables = async (): Promise<string[]> => {
  const targetTableNames = Array.from(STARTUP_FORBIDDEN_RUNTIME_TABLES);
  if (targetTableNames.length === 0) return [];
  const rows = await prisma.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = ANY(${targetTableNames}::text[])
  `;
  const available = new Set(rows.map((row) => row.table_name));
  return targetTableNames.filter((tableName) => available.has(tableName));
};


const findMissingRuntimeSchemaConstraints = async (): Promise<string[]> => {
  const rows = await prisma.$queryRaw<Array<{ constraint_name: string }>>`
    SELECT conname AS constraint_name
    FROM pg_constraint
    WHERE conname = ANY(${[...STARTUP_REQUIRED_RUNTIME_CONSTRAINTS]}::text[])
      AND (conname <> 'TransactionCost_style_scope_fkey' OR pg_get_constraintdef(oid) LIKE '%REFERENCES "Style"(id, "orgId")%')
      AND (conname NOT IN ('SalaryItemRate_payType_check','EmployeeCompensationPolicy_payType_check','EmployeePayTypePolicy_payType_check') OR pg_get_constraintdef(oid) LIKE '%OUTPUT_FIXED%')
    UNION
    SELECT indexname AS constraint_name
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname = ANY(${[...STARTUP_REQUIRED_RUNTIME_CONSTRAINTS]}::text[])
    UNION
    SELECT tgname AS constraint_name
    FROM pg_trigger
    WHERE NOT tgisinternal AND tgenabled <> 'D'
      AND tgname = ANY(${[...STARTUP_REQUIRED_RUNTIME_CONSTRAINTS]}::text[])
    UNION
    SELECT proname AS constraint_name FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname = ANY(${[...STARTUP_REQUIRED_RUNTIME_CONSTRAINTS]}::text[])
  `;
  const available = new Set(rows.map((row) => row.constraint_name));
  const deletionReady=available.has('baro_delete_policy_ready')&&(await prisma.$queryRawUnsafe<any[]>('SELECT baro_delete_policy_ready() AS ready'))[0]?.ready===true;
  const contactsReady=available.has('baro_shipping_contact_snapshots_ready')&&(await prisma.$queryRawUnsafe<any[]>('SELECT baro_shipping_contact_snapshots_ready() AS ready'))[0]?.ready===true;
  return [...(!contactsReady?['SHIPPING_CONTACT_SNAPSHOTS']:[]),...(!deletionReady?['DELETE_POLICY_GUARDS']:[]),...STARTUP_REQUIRED_RUNTIME_CONSTRAINTS
    .filter((name) => !available.has(name))
    .map((name) => `constraint ${name} missing`)];
};


const findRuntimeSchemaDriftReasons = async (): Promise<string[]> => {
  const driftReasons = await findMissingRuntimeSchemaColumns();
  driftReasons.push(...await findMissingRuntimeSchemaConstraints());
  driftReasons.push(...await findNonNullableRuntimeSchemaColumns());
  const forbiddenColumns = await findForbiddenRuntimeSchemaColumns();
  forbiddenColumns.forEach((column) => {
    driftReasons.push(`${column} still present`);
  });
  const forbiddenTables = await findForbiddenRuntimeSchemaTables();
  forbiddenTables.forEach((table) => {
    driftReasons.push(`${table} table still present`);
  });

  const migrationStateTableRows = await prisma.$queryRaw<
    Array<{ table_exists: boolean }>
  >`
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = '_BaroMigrationState'
    ) AS table_exists
  `;
  if (migrationStateTableRows[0]?.table_exists !== true) {
    driftReasons.push("_BaroMigrationState table missing");
  } else {
    const migrationStateRows = await prisma.$queryRaw<Array<{ key: string }>>`
      SELECT "key"
      FROM "_BaroMigrationState"
      WHERE "key" = ANY(${[...STARTUP_REQUIRED_MIGRATION_STATE_KEYS]}::text[])
    `;
    const appliedMigrationStateKeys = new Set(
      migrationStateRows.map((row) => row.key)
    );
    STARTUP_REQUIRED_MIGRATION_STATE_KEYS.forEach((key) => {
      if (!appliedMigrationStateKeys.has(key)) {
        driftReasons.push(`migration state ${key} missing`);
      }
    });
  }

  const enumNames = Array.from(
    new Set(STARTUP_REQUIRED_RUNTIME_ENUM_VALUES.map((item) => item.enumName))
  );
  const enumRows = await prisma.$queryRaw<
    Array<{ enum_name: string; enumlabel: string }>
  >`
    SELECT t.typname AS enum_name, e.enumlabel
    FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = ANY(${enumNames}::text[])
  `;
  const availableEnumValues = new Set(
    enumRows.map((row) => `${row.enum_name}.${row.enumlabel}`)
  );
  STARTUP_REQUIRED_RUNTIME_ENUM_VALUES.forEach((item) => {
    const key = `${item.enumName}.${item.value}`;
    if (!availableEnumValues.has(key)) {
      driftReasons.push(key);
    }
  });

  return driftReasons;
};


export const ensureRuntimeSchemaReady = async () => {
  const driftReasons = await findRuntimeSchemaDriftReasons();
  if (driftReasons.length) throw new Error(
    '[startup] Required DB schema updates are missing: ' + driftReasons.join(', ') +
    '. Run npm run database:prepare before starting the API. Older installations may require npm run database:upgrade:legacy.'
  );
};
