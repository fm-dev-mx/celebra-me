import { queryJsonArray } from './db-workflow-lib.ts';
import type {
	ColumnMetadata,
	GrantMetadata,
	PolicyMetadata,
	SchemaMetadata,
	TableMetadata,
	TriggerMetadata,
} from './audit-object-compare.ts';
import {
	normalizeDef,
	type NamedConstraint,
	type NamedIndex,
	type NamedRoutine,
} from './schema-object-contract.ts';
import { DISPOSABLE_DB_URL } from './db-target-config.ts';
import { sha256Hex } from '../shared/hash.ts';

function queryJson<T>(sql: string, dbUrl: string): T[] {
	return queryJsonArray(sql, dbUrl) as T[];
}

function queryTables(dbUrl: string): TableMetadata[] {
	return queryJson<TableMetadata>(
		`select table_name as "tableName", table_type as "tableType"
		 from information_schema.tables
		 where table_schema = 'public'
		   and table_name not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		 order by table_name`,
		dbUrl,
	);
}

function queryColumns(dbUrl: string): ColumnMetadata[] {
	return queryJson<ColumnMetadata>(
		`select table_name as "tableName", column_name as "columnName", data_type as "dataType", is_nullable as "isNullable", column_default as "columnDefault"
		 from information_schema.columns
		 where table_schema = 'public'
		   and table_name not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		 order by table_name, column_name`,
		dbUrl,
	);
}

function queryConstraints(dbUrl: string): NamedConstraint[] {
	return queryJson<NamedConstraint>(
		`select cls.relname as "tableName",
		        con.conname as "constraintName",
		        case con.contype
		          when 'p' then 'PRIMARY KEY'
		          when 'u' then 'UNIQUE'
		          when 'f' then 'FOREIGN KEY'
		          when 'c' then 'CHECK'
		          else con.contype::text
		        end as "constraintType",
		        pg_get_constraintdef(con.oid) as "definition"
		 from pg_constraint con
		 join pg_class cls on cls.oid = con.conrelid
		 join pg_namespace nsp on nsp.oid = cls.relnamespace
		 where nsp.nspname = 'public'
		   and cls.relname not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		   and con.contype in ('p', 'u', 'f', 'c')
		 order by cls.relname, con.conname`,
		dbUrl,
	);
}

function queryIndexes(dbUrl: string): NamedIndex[] {
	return queryJson<NamedIndex>(
		`select tablename as "tableName", indexname as "indexName", indexdef as "indexDef"
		 from pg_indexes
		 where schemaname = 'public'
		   and tablename not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		 order by tablename, indexname`,
		dbUrl,
	);
}

function queryPolicies(dbUrl: string): PolicyMetadata[] {
	return queryJson<PolicyMetadata>(
		`select tablename as "tableName", policyname as "policyName", roles::text as "roles", cmd as "cmd", qual as "qual", with_check as "withCheck"
		 from pg_policies
		 where schemaname = 'public'
		   and tablename not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		 order by tablename, policyname`,
		dbUrl,
	);
}

function queryTriggers(dbUrl: string): TriggerMetadata[] {
	return queryJson<TriggerMetadata>(
		`select event_object_table as "tableName", trigger_name as "triggerName", event_manipulation as "eventManipulation", action_statement as "actionStatement", action_timing as "actionTiming"
		 from information_schema.triggers
		 where trigger_schema = 'public'
		   and event_object_table not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		 order by event_object_table, trigger_name, event_manipulation`,
		dbUrl,
	);
}

function queryRoutines(dbUrl: string): NamedRoutine[] {
	return queryJson<NamedRoutine>(
		`select p.proname as "routineName",
		        case p.prokind
		          when 'f' then 'FUNCTION'
		          when 'p' then 'PROCEDURE'
		          else p.prokind::text
		        end as "routineType",
		        pg_get_function_identity_arguments(p.oid) as "identityArgs",
		        pg_get_functiondef(p.oid) as "definition"
		 from pg_proc p
		 join pg_namespace n on n.oid = p.pronamespace
		 where n.nspname = 'public'
		   and p.prokind in ('f', 'p')
		   -- Disposable may expose pgcrypto wrappers in public; hosted keeps them in extensions.
		   and not exists (
		     select 1
		     from pg_depend d
		     join pg_extension e on e.oid = d.refobjid
		     where d.objid = p.oid and d.deptype = 'e'
		   )
		   and not exists (
		     select 1
		     from pg_proc ext
		     join pg_namespace extn on extn.oid = ext.pronamespace
		     where extn.nspname = 'extensions'
		       and ext.proname = p.proname
		       and pg_get_function_identity_arguments(ext.oid) = pg_get_function_identity_arguments(p.oid)
		   )
		 order by p.proname, pg_get_function_identity_arguments(p.oid)`,
		dbUrl,
	);
}

function queryGrants(dbUrl: string): GrantMetadata[] {
	return queryJson<GrantMetadata>(
		`select grantee, table_name as "tableName", privilege_type as "privilegeType"
		 from information_schema.role_table_grants
		 where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role', 'public')
		   and table_name not in ('_db_sentinel', 'tap_funky', 'pg_all_foreign_keys')
		 order by grantee, table_name, privilege_type`,
		dbUrl,
	);
}

function fingerprintPayload(meta: SchemaMetadata): unknown {
	return {
		tables: meta.tables,
		columns: meta.columns,
		constraints: meta.constraints.map((c) => ({
			...c,
			definition: normalizeDef(c.definition, c.constraintName),
		})),
		indexes: meta.indexes.map((i) => ({
			...i,
			indexDef: normalizeDef(i.indexDef, i.indexName),
		})),
		policies: meta.policies.map((p) => ({
			...p,
			qual: normalizeDef(p.qual || '', p.policyName),
			withCheck: normalizeDef(p.withCheck || '', p.policyName),
		})),
		triggers: meta.triggers,
		routines: meta.routines.map((r) => ({
			...r,
			definition: normalizeDef(r.definition, r.routineName),
		})),
		grants: meta.grants,
	};
}

/** SHA-256 over the deterministic fingerprint payload of a schema snapshot. */
export function schemaFingerprint(meta: SchemaMetadata): string {
	return sha256Hex(JSON.stringify(fingerprintPayload(meta)));
}

/** Read-only introspection of the public schema (forces a read-only PG session). */
export function fetchSchemaMetadata(dbUrl: string): SchemaMetadata {
	const prevEnv = process.env.PGOPTIONS;
	process.env.PGOPTIONS = '-c default_transaction_read_only=on';
	try {
		return {
			tables: queryTables(dbUrl),
			columns: queryColumns(dbUrl),
			constraints: queryConstraints(dbUrl),
			indexes: queryIndexes(dbUrl),
			policies: queryPolicies(dbUrl),
			triggers: queryTriggers(dbUrl),
			routines: queryRoutines(dbUrl),
			grants: queryGrants(dbUrl),
		};
	} finally {
		if (prevEnv === undefined) {
			delete process.env.PGOPTIONS;
		} else {
			process.env.PGOPTIONS = prevEnv;
		}
	}
}

export function fetchLocalSchemaMetadata(): SchemaMetadata {
	return fetchSchemaMetadata(DISPOSABLE_DB_URL);
}
