/** Shared audit verdict consumed by standalone CLI and migrate preflight. */
export interface SchemaAuditVerdict {
	lifecycle: string;
	errorCount: number;
	/** Standalone `pnpm db:prod:audit` success (not BEHIND, not drift). */
	passedStandalone: boolean;
	/** Migrate may proceed (CURRENT, or BEHIND with zero unexplained errors). */
	readyForMigrate: boolean;
}

export function buildSchemaAuditVerdict(lifecycle: string, errorCount: number): SchemaAuditVerdict {
	const readyForMigrate = errorCount === 0 && (lifecycle === 'CURRENT' || lifecycle === 'BEHIND');
	const passedStandalone = errorCount === 0 && lifecycle === 'CURRENT';
	return {
		lifecycle,
		errorCount,
		passedStandalone,
		readyForMigrate,
	};
}

/**
 * Parse subprocess audit output into the shared verdict.
 * Used when migrate embeds audit-db as a child process.
 */
export function parseSchemaAuditVerdictFromOutput(
	auditOutput: string,
	status: number,
): SchemaAuditVerdict {
	const lifecycleMatch = /Final schema lifecycle state:\s*(\S+)/.exec(auditOutput);
	const errorsMatch = /Errors:\s*(\d+)/.exec(auditOutput);
	const lifecycle = lifecycleMatch?.[1] ?? (status === 0 ? 'CURRENT' : 'SCHEMA_DRIFT');
	const errorCount = errorsMatch ? Number(errorsMatch[1]) : status === 0 ? 0 : 1;
	return buildSchemaAuditVerdict(lifecycle, errorCount);
}
