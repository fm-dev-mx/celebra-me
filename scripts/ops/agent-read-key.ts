/**
 * Creates or replaces the key of `GET /api/agent/commercial`. Only the owner runs it: it needs an
 * interactive terminal and a confirmation, and it is refused in agent context. The key is never
 * printed; it is stored in `.env.e2e.local` and uploaded as the Worker secret AGENT_READ_TOKEN.
 *
 * Usage: pnpm ops:numbers:key --env production|preview
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { confirmDanger, isInteractiveSession, runInteractive } from '../lib/cli-prompts.ts';
import { upsertEnvKeys } from '../qa/prueba-celebra-reset-plan.ts';
import { uploadWorkerSecrets } from './cloudflare-worker-secrets.ts';
import {
	agentKeyName,
	parseNumbersEnvironment,
	type NumbersEnvironment,
} from './commercial-numbers.ts';

const ENV_FILE = '.env.e2e.local';

export interface KeyDeps {
	interactive: () => boolean;
	confirm: (environment: NumbersEnvironment) => Promise<boolean>;
	generate: () => string;
	upload: (environment: NumbersEnvironment, secrets: Record<string, string>) => void;
	readFile: () => string;
	writeFile: (content: string) => void;
	log: (line: string) => void;
}

export async function runAgentReadKey(argv: readonly string[], deps: KeyDeps): Promise<void> {
	const { values } = parseArgs({
		args: argv.filter((arg) => arg !== '--'),
		options: { env: { type: 'string' } },
	});
	const environment = parseNumbersEnvironment(values.env);
	if (!deps.interactive()) {
		throw new Error('Este comando solo lo corre Paco (el dueño) en una terminal interactiva.');
	}
	if (!(await deps.confirm(environment))) {
		deps.log('Cancelado. No cambió nada.');
		return;
	}
	// A file that cannot be read stops here, before the previous key is replaced in the Worker.
	deps.readFile();
	const key = deps.generate();
	try {
		deps.upload(environment, { AGENT_READ_TOKEN: key });
	} catch {
		// The upload error is dropped on purpose: it can carry the input, which is the key.
		throw new Error(
			`No se pudo subir la llave a ${environment}. La llave local anterior sigue igual; corra el comando de nuevo.`,
		);
	}
	const name = agentKeyName(environment);
	try {
		deps.writeFile(upsertEnvKeys(deps.readFile(), { [name]: key }));
	} catch {
		throw new Error(
			`La llave se subió a ${environment}, pero no se pudo guardar en ${ENV_FILE}. Corra el comando de nuevo para reemplazarla.`,
		);
	}
	deps.log(`Listo: llave nueva en ${environment} y guardada como ${name} en ${ENV_FILE}.`);
	deps.log(`Compruébela con: pnpm ops:numbers --env ${environment}`);
}

function defaultDeps(): KeyDeps {
	const path = resolve(process.cwd(), ENV_FILE);
	return {
		interactive: () => isInteractiveSession(),
		confirm: (environment) =>
			confirmDanger({
				title: `Llave de lectura de cifras: ${environment}`,
				facts: [
					'Crea una llave nueva e invalida la anterior.',
					`La guarda en ${ENV_FILE} y sube solo AGENT_READ_TOKEN al Worker.`,
				],
				question: `¿Crear y subir la llave de ${environment}?`,
			}),
		generate: () => randomBytes(32).toString('base64url'),
		upload: uploadWorkerSecrets,
		readFile: () => (existsSync(path) ? readFileSync(path, 'utf8') : ''),
		writeFile: (content) => writeFileSync(path, content, 'utf8'),
		log: (line) => console.log(line),
	};
}

if (process.argv[1] && basename(process.argv[1]) === 'agent-read-key.ts') {
	void runInteractive(() => runAgentReadKey(process.argv.slice(2), defaultDeps()));
}
