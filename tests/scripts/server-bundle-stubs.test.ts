import {
	SERVER_BUNDLE_STUBS,
	findServerBundleStub,
	renderServerBundleStub,
} from '../../scripts/shared/server-bundle-stubs.ts';

describe('server bundle stubs', () => {
	it('replaces zip.js only for the memories export module', () => {
		expect(
			findServerBundleStub('@zip.js/zip.js', '/repo/src/lib/memories/client/export.ts'),
		).toBe(0);
		expect(findServerBundleStub('@zip.js/zip.js', '/repo/src/lib/memories/other.ts')).toBe(-1);
	});

	it('does not stub unrelated modules or missing importers', () => {
		expect(findServerBundleStub('postcss', '/repo/node_modules/vite/dist/node/index.js')).toBe(
			-1,
		);
		expect(findServerBundleStub('@zip.js/zip.js', undefined)).toBe(-1);
	});

	it('renders stubs whose exports throw when called', () => {
		for (const stub of SERVER_BUNDLE_STUBS) {
			const source = renderServerBundleStub(stub);
			for (const name of stub.exports)
				expect(source).toContain(`export const ${name} = unavailable;`);
			expect(source).toContain(`${stub.source} is stubbed in the server build`);
		}
	});
});
