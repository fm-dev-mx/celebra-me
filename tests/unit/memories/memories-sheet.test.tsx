/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import MemoriesSheet from '@/components/memories/MemoriesSheet';

function Harness() {
	const [open, setOpen] = useState(false);
	return (
		<div data-page="memories">
			<button type="button" onClick={() => setOpen(true)}>
				Abrir
			</button>
			<button type="button">Detrás</button>
			{open ? (
				<MemoriesSheet title="Retos" onClose={() => setOpen(false)}>
					<button type="button">Uno</button>
					<button type="button" onClick={() => setOpen(false)}>
						Listo
					</button>
				</MemoriesSheet>
			) : null}
		</div>
	);
}

describe('MemoriesSheet', () => {
	it('pulls Shift+Tab back inside the sheet when the focus is outside it', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.click(screen.getByRole('button', { name: 'Abrir' }));
		screen.getByRole('button', { name: 'Detrás' }).focus();

		await user.tab({ shift: true });

		const panel = screen.getByRole('dialog');
		expect(panel).toContainElement(document.activeElement as HTMLElement);
	});

	it('keeps Tab inside the sheet and returns focus to the opener', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		const opener = screen.getByRole('button', { name: 'Abrir' });
		await user.click(opener);

		expect(screen.getByRole('heading', { name: 'Retos' })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole('button', { name: 'Listo' })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole('button', { name: 'Uno' })).toHaveFocus();
		await user.tab({ shift: true });
		expect(screen.getByRole('button', { name: 'Listo' })).toHaveFocus();

		await user.keyboard('{Escape}');
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		expect(opener).toHaveFocus();
	});
});
