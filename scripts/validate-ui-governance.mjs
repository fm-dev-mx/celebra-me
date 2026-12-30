import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const projectRoot = process.cwd();
const srcRoot = path.join(projectRoot, 'src');

const allowedHydratedComponents = new Set([
	// Dashboard app shells own browser-only state, fetch calls, modals, or editor interactions.
	'GuestDashboardApp',
	'EventsAdminTable',
	'UsersAdminTable',
	'InvitationEditor',
	'MemoriesOrganizer',
	'MemoriesAdmin',
	// Platform usage console — read-only fetch via @/lib/platform/client/api
	// (browser-safe @/lib/dashboard/api-client). No mutations, no server-only
	// modules in the island: provider tokens stay on the server.
	'PlatformUsagePanel',
	// Administrator engagement ranking — read-only fetch via
	// @/lib/dashboard/engagement-ranking-api (browser-safe api-client). Aggregates only,
	// no mutations, no guest data, no server-only modules in the island.
	'EngagementRankingPanel',
	// Commercial CRM islands — SalesWorkspace drives lead reconciliation, order creation,
	// and deposit tracking; CapiOutboxPanel provides CAPI outbox monitoring and manual
	// retry. Both only import the browser-safe @/lib/dashboard/api-client (fetch via
	// @/lib/api-client-shared + csrf) and child components — no server-only modules,
	// service-role helpers, Meta tokens, or node:* dependencies.
	'SalesWorkspace',
	// Owner order entry uses the browser-safe dashboard API client for customer, order,
	// first-payment and private form-link requests. No runtime server imports.
	'OrdersWorkspace',
	// Quick sale registry: create, pay, edit, cancel and mark-test through the browser-safe
	// dashboard API client; imports only catalog prices, labels and pure summary helpers.
	'QuickSaleWorkspace',
	'CapiOutboxPanel',
	// Clients in one list: reads people and payments, saves interest and lost reason, through the
	// browser-safe dashboard API client; imports only labels, formats and types.
	'ClientsWorkspace',
	// WhatsApp inbox: reads chats and sends replies through the browser-safe dashboard API client;
	// imports only labels, formats and types — Meta tokens and media storage stay on the server.
	'WhatsAppInbox',
	// Demo table — clipboard copy feedback only; receives serialized demo rows as props
	// and imports pure labels/types. No fetch, no server-only modules.
	'DemoTable',
	// Small behavior islands and public interactive surfaces.
	'DashboardUserMenu',
	'MfaSetupBehavior',
	'LoginFlowBehavior',
	'ChangePasswordBehavior',
	'RSVP',
	'MemoriesCapture',
	'MemoriesRecovery',
	// Read-only shared gallery: fetches its own token-scoped API; imports only contract,
	// copy and pure client helpers — no server modules.
	'MemoriesSharedGallery',
	// Door check-in app: talks only to the cookie-scoped /api/puerta routes with fetch and
	// decodes the camera frames with jsQR; imports pure helpers and types — no server modules.
	'DoorApp',
	// «Datos de su invitación» form: loads and autosaves through its token-scoped API with
	// fetch; imports only the pure field definitions in @/lib/invitation-data/form — no zod
	// schema, repository or server modules.
	'InvitationDataForm',
	'InvitationList',
	'InvitationDetail',
	'DraftReview',
]);

const violations = [];

function walkFiles(rootDir, predicate) {
	const results = [];
	const stack = [rootDir];

	while (stack.length > 0) {
		const currentDir = stack.pop();
		if (!currentDir) {
			continue;
		}

		for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
			const fullPath = path.join(currentDir, entry.name);
			if (entry.isDirectory()) {
				stack.push(fullPath);
				continue;
			}
			if (predicate(fullPath)) {
				results.push(fullPath);
			}
		}
	}

	return results;
}

function toRelativePath(filePath) {
	return path.relative(projectRoot, filePath).replaceAll('\\', '/');
}

function getLineNumber(text, index) {
	let line = 1;
	for (let currentIndex = 0; currentIndex < index; currentIndex += 1) {
		if (text[currentIndex] === '\n') {
			line += 1;
		}
	}
	return line;
}

function addViolation(filePath, line, message) {
	violations.push(`${toRelativePath(filePath)}:${line} ${message}`);
}

function validateAstroFile(filePath) {
	const text = fs.readFileSync(filePath, 'utf8');
	const hydrationPattern =
		/<([A-Z][A-Za-z0-9]*)\b[^>]*\bclient:(?:load|idle|visible|only)(?:=|(?=[\s>]))/g;

	for (const match of text.matchAll(hydrationPattern)) {
		const componentName = match[1];
		const matchIndex = match.index ?? 0;

		if (!allowedHydratedComponents.has(componentName)) {
			addViolation(
				filePath,
				getLineNumber(text, matchIndex),
				`client:* no permitido para ${componentName}`,
			);
		}
	}
}

const astroFiles = walkFiles(srcRoot, (filePath) => filePath.endsWith('.astro'));

astroFiles.forEach(validateAstroFile);

if (violations.length > 0) {
	console.error('Se detectaron violaciones de gobernanza UI:\n');
	for (const violation of violations) {
		console.error(`- ${violation}`);
	}
	process.exit(1);
}

console.log('Validación UI Governance completada sin hallazgos.');
