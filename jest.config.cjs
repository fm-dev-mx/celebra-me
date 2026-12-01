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

module.exports = {
	...localMaxWorkers,

	// ESM + TypeScript preset
	preset: 'ts-jest/presets/default-esm',
	testEnvironment: 'jsdom',

	// Treat TS/TSX as ESM under Jest
	extensionsToTreatAsEsm: ['.ts', '.tsx'],

	// RTL + custom mocks
	setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],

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

	// Correct glob patterns (no regex syntax here)
	testMatch: ['**/tests/**/*.test.ts', '**/tests/**/*.test.tsx'],

	// Coverage is opt-in through `pnpm test --coverage`.
	collectCoverageFrom: [
		'src/**/*.{ts,tsx}',
		'!src/**/index.ts',
		'!src/**/*.d.ts',
		'!src/**/*.astro',
	],

	coverageDirectory: '<rootDir>/coverage',
	coverageReporters: ['text', 'lcov'],
	modulePathIgnorePatterns: nestedRepositoryCopyPatterns,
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

	testPathIgnorePatterns: [
		'/node_modules/',
		'/dist/',
		...nestedRepositoryCopyPatterns,
		'/tests/e2e/',
		// Disposable PostgreSQL/PostgREST contracts — run via `pnpm test:db:rsvp-contracts`.
		'/tests/db/public-guest-rsvp-db-boundary\\.test\\.ts$',
		'/tests/db/public-rsvp-http-wiring-db\\.test\\.ts$',
		'/tests/db/dashboard-guest-soft-delete-db\\.test\\.ts$',
		'/tests/db/invitation-event-date-db\\.test\\.ts$',
		// Disposable managed rekey contracts — run via `pnpm test:db:managed-contracts`.
		'/tests/provision/identity-rekey-disposable-integration\\.test\\.ts$',
		'/tests/provision/superseded-republish-disposable-integration\\.test\\.ts$',
	],
};
