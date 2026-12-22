import { fireEvent, render, screen } from '@testing-library/react';

import LeadCardNotice, {
	leadCardText,
	pendingLeadCard,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import { dashboardApi } from '@/lib/dashboard/api-client';

const failed: LeadCardOutcome = { orderId: 'o1', leadCard: { status: 'failed' } };
const moved = (orderId: string): LeadCardOutcome => ({
	orderId,
	leadCard: { status: 'moved', stage: 'order_confirmed' },
});

describe('pendingLeadCard', () => {
	it('keeps a failure until the card of that same order moves', () => {
		expect(pendingLeadCard(null, failed)).toBe(failed);
		expect(pendingLeadCard(failed, undefined)).toBe(failed);
		expect(pendingLeadCard(failed, { orderId: 'o1' })).toBe(failed);
		expect(pendingLeadCard(failed, moved('o2'))).toBe(failed);
		expect(pendingLeadCard(failed, moved('o1'))).toBeNull();
	});
});

describe('leadCardText', () => {
	it('names the new stage only when the card moved', () => {
		expect(leadCardText(moved('o1').leadCard)).toMatch(/^Ficha del cliente: .+\.$/);
		expect(leadCardText({ status: 'unchanged', stage: 'order_confirmed' })).toBe('');
		expect(leadCardText(undefined)).toBe('');
	});
});

describe('LeadCardNotice', () => {
	let post: jest.SpyInstance;
	const answer = (leadCard: object) => ({
		ok: true as const,
		status: 200,
		data: { data: { orderId: 'o1', leadCard } },
	});
	const retry = () => fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

	beforeEach(() => {
		post = jest.spyOn(dashboardApi, 'post');
	});
	afterEach(() => jest.restoreAllMocks());

	it('shows nothing without a failure', () => {
		const { container } = render(<LeadCardNotice outcome={null} />);
		expect(container).toBeEmptyDOMElement();
	});

	it('says the sale is saved and retries until the card moves', async () => {
		post.mockResolvedValueOnce(answer({ status: 'failed' })).mockResolvedValueOnce(
			answer({ status: 'moved', stage: 'order_confirmed' }),
		);
		render(<LeadCardNotice outcome={failed} />);
		expect(screen.getByRole('alert')).toHaveTextContent('La venta sí quedó guardada');

		retry();
		await screen.findByText(/Todavía no se pudo mover la ficha/);
		retry();
		expect(await screen.findByRole('status')).toHaveTextContent(/^Ficha del cliente: /);
		expect(screen.queryByRole('button')).toBeNull();
		expect(post).toHaveBeenLastCalledWith('/api/dashboard/commercial/quick-sales/o1', {
			action: 'sync-lead',
		});
	});

	it('keeps the button after a lost connection', async () => {
		post.mockResolvedValueOnce({
			ok: false,
			status: 503,
			code: 'http_error',
			message: 'Sin respuesta',
		});
		render(<LeadCardNotice outcome={failed} />);
		retry();
		await screen.findByText(/No se pudo conectar/);
		expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled();
	});
});
