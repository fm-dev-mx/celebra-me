import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * New SCSS sizes screens with `svh` and breaks layouts at the shared breakpoints. Files that
 * already used `vh` heights or one-off breakpoints are listed in `.stylelintrc.json` overrides so
 * published invitations keep their look; new files stay out of those lists.
 */
const ROOT = process.cwd();
const STYLELINT_BIN = path.join(ROOT, 'node_modules/stylelint/bin/stylelint.mjs');
const NEW_FILE = 'src/styles/components/_viewport-lint-probe.scss';
const VH_RULE = 'declaration-property-unit-disallowed-list';
const BREAKPOINT_RULE = 'media-feature-name-value-allowed-list';

function lint(code: string, file = NEW_FILE): string[] {
	const result = spawnSync(
		process.execPath,
		[STYLELINT_BIN, '--stdin-filename', file, '--formatter', 'json'],
		{ cwd: ROOT, input: code, encoding: 'utf8' },
	);
	const reports = JSON.parse(result.stdout || result.stderr) as Array<{
		warnings: Array<{ rule: string }>;
	}>;
	return reports.flatMap((report) => report.warnings.map((warning) => warning.rule));
}

function legacyFiles(rule: string): string[] {
	const config = JSON.parse(fs.readFileSync(path.join(ROOT, '.stylelintrc.json'), 'utf8')) as {
		overrides: Array<{ files: string[]; rules: Record<string, unknown> }>;
	};
	return config.overrides
		.filter((override) => override.rules[rule] === null)
		.flatMap((override) => override.files);
}

describe('viewport heights', () => {
	it('refuse vh in heights of new files', () => {
		expect(lint('.a {\n\tmin-height: 100vh;\n}\n')).toEqual([VH_RULE]);
		expect(lint('.a {\n\tmax-height: min(400px, 45vh);\n}\n')).toEqual([VH_RULE]);
		expect(lint('.a {\n\theight: 100vh;\n}\n')).toEqual([VH_RULE]);
		expect(lint('.a {\n\tblock-size: 100vh;\n}\n')).toEqual([VH_RULE]);
	});

	it('stay allowed in legacy files', () => {
		const [legacy] = legacyFiles(VH_RULE);
		expect(lint('.a {\n\tmin-height: 100vh;\n}\n', legacy)).toEqual([]);
	});

	it('accept svh and dvh', () => {
		expect(lint('.a {\n\tmin-height: 100svh;\n\tmax-height: 90dvh;\n}\n')).toEqual([]);
	});
});

describe('media breakpoints', () => {
	it('refuse a one-off width breakpoint in new files', () => {
		expect(lint('.a {\n\t@media (width >= 900px) {\n\t\tcolor: red;\n\t}\n}\n')).toEqual([
			BREAKPOINT_RULE,
		]);
	});

	it('stay allowed in legacy files', () => {
		const [legacy] = legacyFiles(BREAKPOINT_RULE);
		expect(
			lint('.a {\n\t@media (width >= 900px) {\n\t\tcolor: red;\n\t}\n}\n', legacy),
		).toEqual([]);
	});

	it('accept the shared breakpoints and non-width features', () => {
		const code =
			'.a {\n\t@media (width >= 48rem) {\n\t\tcolor: red;\n\t}\n\n' +
			'\t@media (width < 768px) {\n\t\tcolor: red;\n\t}\n\n' +
			'\t@media (hover: hover) and (height <= 34rem) {\n\t\tcolor: red;\n\t}\n}\n';
		expect(lint(code)).toEqual([]);
	});
});

describe('legacy override lists', () => {
	it.each([VH_RULE, BREAKPOINT_RULE])('%s lists only files that exist', (rule) => {
		const files = legacyFiles(rule);
		expect(files.length).toBeGreaterThan(0);
		expect(files.filter((file) => !fs.existsSync(path.join(ROOT, file)))).toEqual([]);
	});
});
