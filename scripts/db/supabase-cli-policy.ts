/**
 * Supabase CLI argument classifier for the production mutation boundary.
 * SQL read-only detection is injected by the caller to avoid a circular import.
 */

export type SqlClassifier = (sql: string) => boolean;

/**
 * Classification (CLI 3: `--remote[=<ref|branch|url>]`, `migrations`
 * alias; CLI 2 hidden flags `--linked`, `--db-url`, `--project-ref`).
 *
 * - `history`: writes the schema, data or migration history of a database. Needs
 *   an explicit `--db-url`; anything else (unscoped, `--linked`, `--remote`) is denied.
 * - `other`: not recognized as read-only. Allowed only on a local-default command
 *   with no remote target; denied by default on any remote target.
 */
const SUPABASE_GROUP_ALIASES: Readonly<Record<string, string>> = { migrations: 'migration' };

/** Flags that consume the next token as their value (never `--remote`: its value is `=`-only). */
const SUPABASE_VALUE_FLAGS = new Set([
	'--workdir',
	'--profile',
	'--network-id',
	'--dns-resolver',
	'--agent',
	'--output-format',
	'--output',
	'-o',
	'--log-level',
	'--stack',
	'--db-url',
	'--password',
	'-p',
	'--project-ref',
	'--file',
	'-f',
	'--status',
	'--schema',
	'-s',
]);

const SUPABASE_LOCAL_ONLY_COMMANDS = new Set([
	'init',
	'start',
	'stop',
	'status',
	'services',
	'completion',
	'login',
	'logout',
	'whoami',
	'link',
	'unlink',
	'feedback',
	'issue',
	'telemetry',
	'help',
]);

/** Groups whose commands target the local stack unless a remote flag is passed. */
const SUPABASE_LOCAL_DEFAULT_GROUPS = new Set([
	'db',
	'migration',
	'seed',
	'test',
	'gen',
	'inspect',
	'logs',
]);

const SUPABASE_READ_ONLY_SUBCOMMANDS: Readonly<Record<string, ReadonlySet<string> | 'all'>> = {
	db: new Set(['diff', 'dump', 'lint', 'start']),
	migration: new Set(['list', 'new', 'fetch']),
	config: new Set(['diff', 'pull', 'validate', 'convert']),
	storage: new Set(['ls']),
	gen: 'all',
	inspect: 'all',
	logs: 'all',
	projects: new Set(['list', 'api-keys']),
	branches: new Set(['list', 'get']),
	functions: new Set(['list', 'download', 'new', 'serve']),
	secrets: new Set(['list']),
	backups: new Set(['list']),
	orgs: new Set(['list']),
	snippets: new Set(['list', 'download']),
	domains: new Set(['get']),
	'vanity-subdomains': new Set(['get', 'check-availability']),
	'network-restrictions': new Set(['get']),
	'network-bans': new Set(['get']),
	'ssl-enforcement': new Set(['get']),
	'postgres-config': new Set(['get']),
	sso: new Set(['list', 'show', 'info']),
};

const SUPABASE_HISTORY_MUTATIONS: Readonly<Record<string, ReadonlySet<string>>> = {
	db: new Set(['push', 'reset', 'pull', 'query']),
	migration: new Set(['up', 'down', 'repair', 'squash']),
	seed: new Set(['buckets']),
};

interface SupabaseInvocation {
	group?: string;
	sub?: string;
	positionals: string[];
	dbUrl?: string;
	sqlFile?: string;
	remoteFlag: boolean;
	remoteValue?: string;
	linked: boolean;
	projectRef?: string;
	dryRun: boolean;
	local: boolean;
}

/** Boolean flag value as the CLI parses it: bare, or `=true|1|t`. */
function isTrueFlagValue(inlineValue: string | undefined): boolean {
	return inlineValue === undefined || /^(?:true|1|t)$/i.test(inlineValue);
}

function parseSupabaseArgs(args: readonly string[]): SupabaseInvocation {
	const invocation: SupabaseInvocation = {
		positionals: [],
		remoteFlag: false,
		linked: false,
		dryRun: false,
		local: false,
	};
	for (let index = 0; index < args.length; index += 1) {
		const arg = args[index] ?? '';
		if (arg === '--') {
			invocation.positionals.push(...args.slice(index + 1));
			break;
		}
		if (arg.startsWith('-')) {
			const [flag, inlineValue] = arg.includes('=')
				? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)]
				: [arg, undefined];
			let value = inlineValue;
			if (value === undefined && SUPABASE_VALUE_FLAGS.has(flag)) {
				value = args[index + 1];
				index += 1;
			}
			if (flag === '--remote') {
				invocation.remoteFlag = true;
				invocation.remoteValue = value;
			} else if (flag === '--linked') invocation.linked = true;
			else if (flag === '--db-url') invocation.dbUrl = value;
			else if (flag === '--project-ref') invocation.projectRef = value;
			else if (flag === '--file' || flag === '-f') invocation.sqlFile = value;
			else if (flag === '--dry-run') invocation.dryRun = isTrueFlagValue(inlineValue);
			else if (flag === '--local') invocation.local = isTrueFlagValue(inlineValue);
			continue;
		}
		invocation.positionals.push(arg);
	}
	const [rawGroup, sub] = invocation.positionals;
	if (rawGroup !== undefined) {
		const lowered = rawGroup.toLowerCase();
		invocation.group = SUPABASE_GROUP_ALIASES[lowered] ?? lowered;
	}
	invocation.sub = sub?.toLowerCase();
	return invocation;
}

function isLocalDbUrl(value: string): boolean {
	return /^postgres(?:ql)?:\/\/(?:[^@/]*@)?(?:localhost|127\.0\.0\.1|\[::1\]|host\.docker\.internal)(?::\d+)?(?:\/|$)/i.test(
		value,
	);
}

function supabaseHasRemoteTarget(invocation: SupabaseInvocation): boolean {
	if (invocation.remoteFlag || invocation.linked || invocation.projectRef !== undefined) {
		return true;
	}
	return invocation.dbUrl !== undefined && !isLocalDbUrl(invocation.dbUrl);
}

type SupabaseClass = 'read' | 'history' | 'other';

function classifyDbQuery(
	invocation: SupabaseInvocation,
	input: string | undefined,
	isReadOnlySql: SqlClassifier,
): SupabaseClass {
	if (invocation.sqlFile !== undefined) return 'history';
	const sql = invocation.positionals[2] ?? (input?.trim() ? input : undefined);
	return sql !== undefined && isReadOnlySql(sql) ? 'read' : 'history';
}

function classifySupabase(
	invocation: SupabaseInvocation,
	input: string | undefined,
	isReadOnlySql: SqlClassifier,
): SupabaseClass {
	const { group, sub } = invocation;
	if (!group) return 'read';
	if (SUPABASE_LOCAL_ONLY_COMMANDS.has(group)) return 'read';
	if (group === 'db' && sub === 'push' && invocation.dryRun) return 'read';
	if (group === 'db' && sub === 'query') return classifyDbQuery(invocation, input, isReadOnlySql);
	if (sub !== undefined && SUPABASE_HISTORY_MUTATIONS[group]?.has(sub)) return 'history';
	const readOnly = SUPABASE_READ_ONLY_SUBCOMMANDS[group];
	if (readOnly === 'all' || (sub !== undefined && readOnly?.has(sub))) return 'read';
	return 'other';
}

export type SupabaseVerdict =
	| { kind: 'allow' }
	| { kind: 'linked' }
	| { kind: 'unscoped' }
	| { kind: 'remote' }
	| { kind: 'db-url'; dbUrl: string };

/**
 * Shared verdict for spawn and Shell. `db-url` means a history mutation with an
 * explicit `--db-url`; callers decide by target (spawn allows non-Production,
 * Shell denies every raw mutation).
 */
export function evaluateSupabaseInvocation(
	args: readonly string[],
	isReadOnlySql: SqlClassifier,
	input?: string,
): SupabaseVerdict {
	const invocation = parseSupabaseArgs(args);
	const kind = classifySupabase(invocation, input, isReadOnlySql);
	if (kind === 'read') return { kind: 'allow' };
	if (kind === 'other') {
		if (supabaseHasRemoteTarget(invocation)) return { kind: 'remote' };
		if (
			invocation.local ||
			(invocation.group && SUPABASE_LOCAL_DEFAULT_GROUPS.has(invocation.group))
		) {
			return { kind: 'allow' };
		}
		return { kind: 'remote' };
	}
	if (invocation.linked) return { kind: 'linked' };
	if (invocation.remoteFlag || invocation.projectRef !== undefined) return { kind: 'unscoped' };
	if (invocation.dbUrl) return { kind: 'db-url', dbUrl: invocation.dbUrl };
	return { kind: 'unscoped' };
}

export const SUPABASE_REMOTE_MUTATION_MESSAGE =
	'Raw Supabase CLI commands that may write to a remote project are blocked unless recognized as read-only. Use the canonical `pnpm` workflows.';

export function isSupabaseExecutable(token: string): boolean {
	const base = token.split(/[\\/]/).pop() ?? '';
	return /^supabase(?:\.(?:exe|cmd|ps1))?(?:@[\w.^~-]+)?$/i.test(base);
}

/** Tokens that run the next command (`npx supabase`, `pnpm exec supabase`, `env X=1 supabase`). */
const SHELL_COMMAND_WRAPPERS = new Set([
	'npx',
	'pnpx',
	'bunx',
	'yarn',
	'dlx',
	'exec',
	'env',
	'sudo',
	'time',
	'command',
	'cross-env',
	'call',
	'&',
]);

/** Split a shell command into segments of tokens, honoring quotes and control operators. */
export function tokenizeShellSegments(text: string): string[][] {
	const segments: string[][] = [];
	let tokens: string[] = [];
	let current = '';
	let hasToken = false;
	let quote: '"' | "'" | null = null;
	const pushToken = () => {
		if (hasToken) tokens.push(current);
		current = '';
		hasToken = false;
	};
	const pushSegment = () => {
		pushToken();
		if (tokens.length > 0) segments.push(tokens);
		tokens = [];
	};
	for (let index = 0; index < text.length; index += 1) {
		const char = text[index] ?? '';
		if (quote) {
			if (char === quote) quote = null;
			else current += char;
			continue;
		}
		if (char === '"' || char === "'") {
			quote = char;
			hasToken = true;
			continue;
		}
		if (/\s/.test(char)) {
			if (char === '\n' || char === '\r') pushSegment();
			else pushToken();
			continue;
		}
		if (';&|()`'.includes(char)) {
			pushSegment();
			continue;
		}
		current += char;
		hasToken = true;
	}
	pushSegment();
	return segments;
}

/** Every top-level command the CLI knows, used to confirm an out-of-position `supabase` token. */
const SUPABASE_KNOWN_GROUPS: ReadonlySet<string> = new Set([
	...Object.keys(SUPABASE_GROUP_ALIASES),
	...SUPABASE_LOCAL_ONLY_COMMANDS,
	...SUPABASE_LOCAL_DEFAULT_GROUPS,
	...Object.keys(SUPABASE_READ_ONLY_SUBCOMMANDS),
	...Object.keys(SUPABASE_HISTORY_MUTATIONS),
	'storage',
]);

/** Arguments after a `supabase` executable in command position, or null. */
function supabaseArgsInCommandPosition(tokens: readonly string[]): string[] | null {
	let index = 0;
	while (index < tokens.length) {
		const token = tokens[index] ?? '';
		const lowered = token.toLowerCase().replace(/\.(?:exe|cmd)$/i, '');
		// `npx -p supabase@x supabase db ...`: the package spec precedes the binary.
		if (isSupabaseExecutable(token) && !isSupabaseExecutable(tokens[index + 1] ?? '')) {
			return tokens.slice(index + 1);
		}
		if (
			isSupabaseExecutable(token) ||
			/^[A-Za-z_][\w]*=/.test(token) ||
			token.startsWith('-') ||
			token === '$'
		) {
			index += 1;
			continue;
		}
		if (SHELL_COMMAND_WRAPPERS.has(lowered) || /(?:^|[\\/])(?:pnpm|npm|bun)$/.test(lowered)) {
			index += 1;
			continue;
		}
		return null;
	}
	return null;
}

/**
 * Fallback for launchers the wrapper list does not know (`cmd /c`, `powershell -Command`,
 * `timeout 5`, `Start-Process supabase -ArgumentList "..."`): any `supabase` token
 * followed by a known CLI command counts. Quoted argument strings are split on whitespace.
 */
function supabaseArgsAnywhere(tokens: readonly string[]): string[] | null {
	for (let index = 0; index < tokens.length; index += 1) {
		if (!isSupabaseExecutable(tokens[index] ?? '')) continue;
		const rest = tokens
			.slice(index + 1)
			.flatMap((token) => token.split(/[\s,]+/))
			.filter((token) => token.length > 0);
		const group = rest.find((token) => !token.startsWith('-'))?.toLowerCase();
		if (group !== undefined && SUPABASE_KNOWN_GROUPS.has(group)) return rest;
	}
	return null;
}

/** Arguments of a Supabase CLI invocation in a command segment, or null. */
export function supabaseArgsFromSegment(tokens: readonly string[]): string[] | null {
	return supabaseArgsInCommandPosition(tokens) ?? supabaseArgsAnywhere(tokens);
}
