/** @type {import('ts-jest').JestConfigWithTsJest} */
const strictRsvpCoverage = process.env.RSVP_STRICT_COVERAGE === 'true';
const sanitizeHtmlEsmPackages =
	'(?:htmlparser2|entities|domhandler|domelementtype|domutils|dom-serializer)';
const nobleHashesEsmPackage = '@noble[\\\\/]hashes';
// age-encryption (off-site backup bundles) and the rest of its pure-ESM crypto graph.
const ageEncryptionEsmPackages =
	'(?:age-encryption|@noble[\\\\/](?:ciphers|curves|post-quantum)|@scure[\\\\/]base)';
// Nested agent worktrees and review fixtures under the ignored agent scratch directory hold full
// repository copies with their own tests and dependencies. Anchored to <rootDir> so a run inside
// one of those copies still collects its own tests.
const nestedRepositoryCopyPatterns = [
	'<rootDir>/.worktrees/',
	'<rootDir>/.claude/worktrees/',
	'<rootDir>/.agent/tmp/',
];
// Several agent sessions run this suite at once in different worktrees. Jest's default (cores
// minus one) lets a single local run take the whole machine, so local runs use half the cores.
// CI runners are dedicated, so they keep Jest's default. `--maxWorkers` on the CLI still wins.
const localMaxWorkers = process.env.CI ? {} : { maxWorkers: '50%' };

// Disposable DB contract suites are excluded from the hermetic run. The DB harness
// (scripts/db/disposable-test-env.ts) selects one group with CELEBRA_DB_CONTRACT_SUITE=rsvp|managed,
// which lifts that group's ignore entries.
const dbContractSuites = {
	rsvp: [
		'/tests/db/public-guest-rsvp-db-boundary\\.test\\.ts$',
		'/tests/db/public-rsvp-http-wiring-db\\.test\\.ts$',
		'/tests/db/dashboard-guest-soft-delete-db\\.test\\.ts$',
		'/tests/db/invitation-event-date-db\\.test\\.ts$',
	],
	managed: [
		'/tests/provision/identity-rekey-disposable-integration\\.test\\.ts$',
		'/tests/provision/superseded-republish-disposable-integration\\.test\\.ts$',
	],
};
const activeDbContractSuite = process.env.CELEBRA_DB_CONTRACT_SUITE;
if (activeDbContractSuite && !(activeDbContractSuite in dbContractSuites)) {
	throw new Error(
		`Unknown CELEBRA_DB_CONTRACT_SUITE "${activeDbContractSuite}" (expected: ${Object.keys(dbContractSuites).join(', ')})`,
	);
}
const dbContractIgnorePatterns = Object.entries(dbContractSuites)
	.filter(([suite]) => suite !== activeDbContractSuite)
	.flatMap(([, patterns]) => patterns);

// `.test.ts` suites that need a DOM; every `.test.tsx`, tests/components and tests/hooks suite is
// also jsdom. All other suites run in the lighter `node` project.
// Paths are relative to `tests/`, without the `.test.ts` suffix. Some entries are not DOM-driven
// but depend on jsdom's Response/fetch behavior (dashboard.guests.export, draft-update.service,
// verify-published-images).
const jsdomTestTsSuites = [
	'api/dashboard.guests.export',
	'lib/client/auth/change-password-bridge',
	'lib/client/auth/password-visibility',
	'lib/client/logout-client',
	'lib/dom/header-scroll',
	'lib/dom/viewport',
	'lib/rsvp-v2/mfa-setup',
	'lib/tracking/meta-pixel',
	'provision/verify-published-images',
	'unit/animations',
	'unit/api-client',
	'unit/calendar/download-calendar-file',
	'unit/countdown-timer-clock',
	'unit/draft-update.service',
	'unit/engagement/invitation-analytics',
	'unit/footer-reveal',
	'unit/ga4-forwarder',
	'unit/ga4-integration',
	'unit/gallery-commercial-slot',
	'unit/gallery-microinteractions',
	'unit/gallery-track-focus',
	'unit/guest-presenter',
	'unit/indication-html',
	'unit/invitation-deferred-css-promotion',
	'unit/memories/client-api',
	'unit/memories/media-prep',
	'unit/memories/upload-queue',
	'unit/meta-phone-match-key',
	'unit/motion-coordinator',
	'unit/music-preload',
	'unit/music-session',
	'unit/quote-family-presentation',
	'unit/reveal-scroll-hold',
	'unit/scroll-scene',
	'unit/section-visual-diff',
	'unit/smooth-scroll',
	'unit/tracking-client',
	'unit/tracking-demo-conversion',
	'unit/use-gated-location',
];
const jsdomTestMatch = [
	'**/tests/**/*.test.tsx',
	'**/tests/components/**/*.test.ts',
	'**/tests/hooks/**/*.test.ts',
	...jsdomTestTsSuites.map((suite) => `**/tests/${suite}.test.ts`),
];

const sharedProjectConfig = {
	// ESM + TypeScript preset
	preset: 'ts-jest/presets/default-esm',

	// Treat TS/TSX as ESM under Jest
	extensionsToTreatAsEsm: ['.ts', '.tsx'],

	transform: {
		// Agent TypeScript consumers share this ESM helper with native Node guard CLIs.
		'[/\\\\]scripts[/\\\\]agent[/\\\\]git-helpers\\.mjs$':
			'<rootDir>/scripts/jest-esm-to-cjs-transform.cjs',
		'^.+\\.tsx?$': [
			'ts-jest',
			{
				useESM: true,
				tsconfig: '<rootDir>/tsconfig.test.json',
			},
		],
		// Transform only sanitize-html's ESM parser graph for Jest's CJS runtime:
		// htmlparser2 parses markup; entities decodes/encodes entities; domhandler builds
		// the DOM; domelementtype classifies nodes; domutils traverses/manipulates it;
		// dom-serializer serializes the sanitized tree.
		[`[\\\\/]node_modules[\\\\/]${sanitizeHtmlEsmPackages}[\\\\/].+\\.jsx?$`]:
			'<rootDir>/scripts/jest-esm-to-cjs-transform.cjs',
		[`[\\\\/]node_modules[\\\\/]${nobleHashesEsmPackage}[\\\\/].+\\.jsx?$`]:
			'<rootDir>/scripts/jest-esm-to-cjs-transform.cjs',
		[`[\\\\/]node_modules[\\\\/]${ageEncryptionEsmPackages}[\\\\/].+\\.jsx?$`]:
			'<rootDir>/scripts/jest-esm-to-cjs-transform.cjs',
	},

	// Match any node_modules segment so nested htmlparser2/node_modules/* is not ignored.
	// The optional sanitize-html/node_modules/ prefix covers installs where the hoisted linker
	// nests sanitize-html's parser graph under it (its domhandler/domutils majors differ from the
	// top-level copies), which would otherwise be ignored at the sanitize-html segment.
	// Remove this exception when Jest can execute this ESM graph directly in the repo pipeline.
	transformIgnorePatterns: [
		`[\\\\/]node_modules[\\\\/](?!(?:sanitize-html[\\\\/]node_modules[\\\\/])?(?:${sanitizeHtmlEsmPackages}|${nobleHashesEsmPackage}|${ageEncryptionEsmPackages}))`,
	],

	moduleNameMapper: {
		// Fix ESM relative imports that may include ".js" extension in compiled output
		'^(\\.{1,2}/.*)\\.js$': '$1',

		// Styles
		'\\.(css|scss)$': 'identity-obj-proxy',

		// Static assets
		'\\.(png|jpg|jpeg|gif|webp|svg)$': '<rootDir>/tests/mocks/fileMock.cjs',

		// Root aliases
		'^@/(.*)$': '<rootDir>/src/$1',
		'^@tests/(.*)$': '<rootDir>/tests/$1',

		// Assets & Styles
		'^@styles/(.*)$': '<rootDir>/src/styles/$1',
		'^@images/(.*)$': '<rootDir>/src/assets/images/$1',

		// Astro virtual modules (tests)
		'^astro:content$': '<rootDir>/tests/mocks/astro-content.ts',
		'^astro:middleware$': '<rootDir>/tests/mocks/astro-middleware.ts',
		'^astro/loaders$': '<rootDir>/tests/mocks/astro-loaders.ts',
	},

	modulePathIgnorePatterns: nestedRepositoryCopyPatterns,

	testPathIgnorePatterns: [
		'/node_modules/',
		'/dist/',
		...nestedRepositoryCopyPatterns,
		'/tests/e2e/',
		...dbContractIgnorePatterns,
	],
};

module.exports = {
	...localMaxWorkers,

	projects: [
		{
			...sharedProjectConfig,
			displayName: 'node',
			testEnvironment: 'node',
			setupFilesAfterEnv: ['<rootDir>/tests/setup-node.ts'],
			testMatch: ['**/tests/**/*.test.ts'],
			// Everything the jsdom project owns is ignored here.
			testPathIgnorePatterns: [
				...sharedProjectConfig.testPathIgnorePatterns,
				'/tests/components/',
				'/tests/hooks/',
				...jsdomTestTsSuites.map((suite) => `/tests/${suite}\\.test\\.ts$`),
			],
		},
		{
			...sharedProjectConfig,
			displayName: 'jsdom',
			testEnvironment: 'jsdom',
			// RTL + browser mocks on top of the shared setup
			setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
			testMatch: jsdomTestMatch,
		},
	],

	// Coverage is opt-in through `pnpm test --coverage`.
	collectCoverageFrom: [
		'src/**/*.{ts,tsx}',
		'!src/**/index.ts',
		'!src/**/*.d.ts',
		'!src/**/*.astro',
	],

	coverageDirectory: '<rootDir>/coverage',
	coverageReporters: ['text', 'lcov'],
	watchPathIgnorePatterns: nestedRepositoryCopyPatterns,

	...(strictRsvpCoverage
		? {
				// When strict coverage is enabled, scope coverage to the RSVP surface
				// to avoid punishing unrelated code paths.
				collectCoverageFrom: [
					'src/lib/rsvp/**/*.{ts,tsx}',
					'src/pages/api/**/*.{ts,tsx}',

					'!src/**/index.ts',
					'!src/**/*.d.ts',
					'!src/**/*.astro',
				],
				coverageThreshold: {
					global: {
						lines: 70,
						branches: 45,
						functions: 60,
						statements: 65,
					},
				},
			}
		: {}),
};
