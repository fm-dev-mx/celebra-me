import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { valueOrNull } from '@/lib/server/settled-read';

const VIEWS = ['SalesView', 'NumbersView', 'DemosView', 'TechnicalView'].map(
	(name) => `src/components/dashboard/commercial/${name}.astro`,
);

describe('Comercial page reads', () => {
	afterEach(() => jest.restoreAllMocks());

	it('turns a failed read into null and logs which one failed', () => {
		const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		expect(
			valueOrNull({ status: 'rejected', reason: new Error('down') }, 'demo links'),
		).toBeNull();
		expect(log).toHaveBeenCalledWith(expect.stringContaining('demo links'), expect.anything());
		expect(valueOrNull({ status: 'fulfilled', value: [1] }, 'demo links')).toEqual([1]);
	});

	it.each(VIEWS)('%s survives a failed read and says what is missing', (path) => {
		const view = readFileSync(join(process.cwd(), path), 'utf8');
		expect(view).not.toMatch(/\bthrow\b/);
		// `loadCommercialNumbers` settles its own reads; any other loader awaited on its own would
		// take the whole page down when it fails.
		const awaited = [...view.matchAll(/\bawait ([\w.]+)/g)].map(([, call]) => call);
		expect(awaited.length).toBeGreaterThan(0);
		for (const call of awaited)
			expect(['Promise.allSettled', 'loadCommercialNumbers']).toContain(call);
		expect(view).toMatch(/No se pud(?:o|ieron) leer/);
	});
});
