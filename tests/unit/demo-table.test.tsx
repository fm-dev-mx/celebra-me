import { act, fireEvent, render, screen } from '@testing-library/react';
import DemoTable from '@/components/dashboard/commercial/DemoTable';
import type { DemoRow } from '@/lib/tracking/demo-view';

const row = {
	slug: 'demo-brisa',
	title: 'Brisa',
	eventType: 'boda',
	href: '/brisa',
	inShowroom: false,
	views: '23',
	opened: 'Sin dato',
	contacted: '4',
	followup: 'Sin registro',
} as DemoRow;

describe('DemoTable', () => {
	const writeText = jest.fn();
	beforeEach(() => {
		writeText.mockReset();
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
		render(<DemoTable rows={[row]} shareOrigin="https://www.celebra-me.com" />);
	});

	it('shows the figures of the demo and whether the site lists it', () => {
		expect(screen.getByRole('rowheader')).toHaveTextContent('Boda · no aparece en el sitio');
		expect(screen.getByRole('cell', { name: '23' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: /Ver Brisa/ })).toHaveAttribute('href', '/brisa');
	});

	it('copies the public address, never the one of the dashboard', async () => {
		writeText.mockResolvedValue(undefined);
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Copiar enlace de Brisa' }));
		});
		expect(writeText).toHaveBeenCalledWith('https://www.celebra-me.com/brisa');
		expect(screen.getByText('Copiado')).toBeInTheDocument();
	});

	it('says what to do when the browser refuses to copy', async () => {
		writeText.mockRejectedValue(new Error('denied'));
		await act(async () => {
			fireEvent.click(screen.getByRole('button', { name: 'Copiar enlace de Brisa' }));
		});
		expect(screen.getByRole('alert')).toHaveTextContent('Abra la demo y copie la dirección');
	});
});
