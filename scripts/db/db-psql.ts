import { LOCAL_DB_URL } from './db-target-config.ts';
import {
	runCommand,
	runCommandAsync,
	type CommandJob,
	type CommandResult,
	type RunOptions,
} from './db-command-runner.ts';

export interface PsqlOptions extends RunOptions {
	isFile?: boolean;
	tuplesOnly?: boolean;
	/** Send SQL via `--command` (one implicit transaction) instead of stdin. */
	asCommand?: boolean;
	/** Skip the operator's ~/.psqlrc. */
	noPsqlrc?: boolean;
}

function buildPsqlJob(sqlOrFile: string, targetUrl: string, runOpts: PsqlOptions): CommandJob {
	const args = ['--set', 'ON_ERROR_STOP=1'];
	if (runOpts.noPsqlrc) args.push('--no-psqlrc');
	if (runOpts.tuplesOnly !== false) {
		args.push('--tuples-only', '--no-align');
	}
	args.push('--dbname', targetUrl);
	let inputStr: string | undefined;

	if (runOpts.isFile) {
		args.push('--file', sqlOrFile);
	} else if (runOpts.asCommand) {
		args.push('--command', sqlOrFile);
	} else {
		inputStr = sqlOrFile;
	}

	return {
		command: 'psql',
		args,
		options: {
			...runOpts,
			input: inputStr,
			redact: [targetUrl, ...(runOpts.redact ?? [])],
		},
	};
}

export function runPsql(
	sqlOrFile: string,
	dbUrl?: string | PsqlOptions,
	options?: PsqlOptions | string[],
): CommandResult {
	let targetUrl = LOCAL_DB_URL;
	let runOpts: PsqlOptions = {};

	if (typeof dbUrl === 'string') {
		targetUrl = dbUrl;
		if (Array.isArray(options)) {
			runOpts = { redact: options };
		} else if (options) {
			runOpts = options;
		}
	} else if (typeof dbUrl === 'object' && dbUrl !== null) {
		runOpts = dbUrl;
	}

	const job = buildPsqlJob(sqlOrFile, targetUrl, runOpts);
	return runCommand(job.command, job.args, job.options);
}

/** Non-blocking `runPsql` for scripts that race concurrent sessions. */
export function runPsqlAsync(
	sql: string,
	dbUrl: string,
	options: PsqlOptions = {},
): Promise<CommandResult> {
	const job = buildPsqlJob(sql, dbUrl, options);
	return runCommandAsync(job.command, job.args, job.options);
}

/**
 * Parse the JSON value psql printed. Command tags (e.g. `SET`) may surround the payload,
 * so the outermost object/array is sliced out. Empty output yields null.
 */
export function parsePsqlJson(stdout: string): unknown {
	const text = stdout.trim();
	if (!text) return null;
	const objectStart = text.indexOf('{');
	const arrayStart = text.indexOf('[');
	if (objectStart >= 0 && (arrayStart < 0 || objectStart < arrayStart)) {
		const end = text.lastIndexOf('}');
		if (end > objectStart) return JSON.parse(text.slice(objectStart, end + 1)) as unknown;
	}
	if (arrayStart >= 0) {
		const end = text.lastIndexOf(']');
		if (end > arrayStart) return JSON.parse(text.slice(arrayStart, end + 1)) as unknown;
	}
	return JSON.parse(text) as unknown;
}

/** Like `parsePsqlJson`, but anything other than a JSON array yields []. */
export function parsePsqlJsonArray(stdout: string): unknown[] {
	const parsed = parsePsqlJson(stdout);
	return Array.isArray(parsed) ? parsed : [];
}

/** Run a query whose single output value is JSON and parse it (null when empty). */
export function queryJson(sql: string, dbUrl: string, options: PsqlOptions = {}): unknown {
	return parsePsqlJson(runPsql(sql, dbUrl, { tuplesOnly: true, ...options }).stdout);
}

/** Run a row-returning query and return its rows as JSON objects (json_agg). */
export function queryJsonArray(sql: string, dbUrl: string, options: PsqlOptions = {}): unknown[] {
	const aggregated = `select coalesce(json_agg(t), '[]'::json)::text from (${sql}) t;`;
	return parsePsqlJsonArray(runPsql(aggregated, dbUrl, { tuplesOnly: true, ...options }).stdout);
}
