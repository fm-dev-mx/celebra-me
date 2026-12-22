import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';

import DemoCatalog from '@/components/dashboard/commercial/DemoCatalog';
import { valueOrNull } from '@/lib/server/settled-read';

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

	it('never lets one failed read take the whole page down', () => {
		const page = readFileSync(
			join(process.cwd(), 'src/pages/dashboard/commercial.astro'),
			'utf8',
		);
		expect(page).not.toMatch(/\bthrow\b/);
	});

	it('tells an unreadable demo catalog from an empty one', () => {
		const { rerender } = render(
			<DemoCatalog demos={null} shareOrigin="https://www.celebra-me.com" />,
		);
		expect(screen.getByRole('status')).toHaveTextContent(
			'No se pudo leer el catálogo de demos',
		);
		rerender(<DemoCatalog demos={[]} shareOrigin="https://www.celebra-me.com" />);
		expect(screen.getByRole('status')).toHaveTextContent('No hay demos registradas.');
	});
});
