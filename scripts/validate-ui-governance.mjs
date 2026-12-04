import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import ts from 'typescript';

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
	// Lead records: search and stage changes through the browser-safe dashboard API client;
	// imports only labels, zod schemas and types. No server-only modules.
	'LeadRecordsWorkspace',
	// Demo catalog — clipboard copy feedback only; receives serialized demo links as props
	// and imports pure labels/types. No fetch, no server-only modules.
	'DemoCatalog',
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

function validateTsxFile(filePath) {
	const text = fs.readFileSync(filePath, 'utf8');
	const sourceFile = ts.createSourceFile(
		filePath,
		text,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TSX,
	);

	function visit(node) {
		if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
			const importPath = node.moduleSpecifier.text;
			const { line } = sourceFile.getLineAndCharacterOfPosition(
				node.moduleSpecifier.getStart(),
			);

			if (importPath.startsWith('./') || importPath.startsWith('../')) {
				addViolation(filePath, line + 1, `import relativo no permitido: "${importPath}"`);
			}
		}

		if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
			if (node.tagName.getText(sourceFile) === 'button') {
				const hasTypeAttribute = node.attributes.properties.some(
					(attribute) =>
						ts.isJsxAttribute(attribute) &&
						attribute.name.getText(sourceFile) === 'type',
				);

				if (!hasTypeAttribute) {
					const { line } = sourceFile.getLineAndCharacterOfPosition(
						node.getStart(sourceFile),
					);
					addViolation(filePath, line + 1, '<button> sin atributo type explícito');
				}
			}
		}

		ts.forEachChild(node, visit);
	}

	visit(sourceFile);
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

const tsxFiles = walkFiles(srcRoot, (filePath) => filePath.endsWith('.tsx'));
const astroFiles = walkFiles(srcRoot, (filePath) => filePath.endsWith('.astro'));

tsxFiles.forEach(validateTsxFile);
astroFiles.forEach(validateAstroFile);

if (violations.length > 0) {
	console.error('Se detectaron violaciones de gobernanza UI:\n');
	for (const violation of violations) {
		console.error(`- ${violation}`);
	}
	process.exit(1);
}

console.log('Validación UI Governance completada sin hallazgos.');
