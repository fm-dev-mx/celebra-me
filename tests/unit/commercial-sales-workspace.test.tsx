import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import SalesWorkspace from '@/components/dashboard/commercial/SalesWorkspace';
import { dashboardApi } from '@/lib/dashboard/api-client';
import type { ApiResult } from '@/lib/api-client-shared';

/* ------------------------------------------------------------------ */
/*  Polling constants mirrored from SalesWorkspace                    */
/* ------------------------------------------------------------------ */

const POLL_MAX_ATTEMPTS = 5;
const POLL_INTERVAL_MS = 1000;

/* ------------------------------------------------------------------ */
/*  Typed mock helpers                                                */
/* ------------------------------------------------------------------ */

interface MockGetOpts {
	customerId?: string;
	customerName?: string;
	customerEmail?: string;
	orderId?: string;
	orderNumber?: string;
	totalAmount?: number;
	depositAmount?: number;
	conversionStatus?: string | ((pollCount: number) => string);
}

function createMockGetImplementation(opts: MockGetOpts = {}) {
	let pollCount = 0;
	const {
		customerId = 'c1',
		customerName = 'C',
		customerEmail = 'c@c.com',
		orderId = 'o1',
		orderNumber = 'O1',
		totalAmount = 1000,
		depositAmount = 500,
		conversionStatus = 'pending',
	} = opts;

	return async (url: string): Promise<ApiResult<unknown>> => {
		if (url.includes('/api/dashboard/commercial/customers?')) {
			return {
				ok: true,
				status: 200,
				data: {
					data: { id: customerId, displayName: customerName, email: customerEmail },
				},
			};
		}
		if (url.includes('/api/dashboard/commercial/orders?')) {
			return {
				ok: true,
				status: 200,
				data: {
					data: [
						{
							id: orderId,
							orderNumber,
							customerId,
							status: 'confirmed',
							eventType: 'xv',
							currency: 'MXN',
							totalAmount,
							depositAmount,
							amountPaid: 0,
						},
					],
				},
			};
		}
		if (url.includes('/api/dashboard/commercial/timeline?')) {
			return { ok: true, status: 200, data: { data: [] } };
		}
		if (url.includes('/api/dashboard/commercial/meta-conversions/status?')) {
			if (typeof conversionStatus === 'function') {
				pollCount++;
				return {
					ok: true,
					status: 200,
					data: { data: { status: conversionStatus(pollCount) } },
				};
			}
			return {
				ok: true,
				status: 200,
				data: { data: { status: conversionStatus } },
			};
		}
		return { ok: true, status: 200, data: { data: [] } };
	};
}

describe('SalesWorkspace customer selection', () => {
	afterEach(() => jest.restoreAllMocks());

	it('drops the previous lead when another customer is opened', async () => {
		const first = createMockGetImplementation({ customerName: 'Ana Pérez' });
		const second = createMockGetImplementation({
			customerId: 'c2',
			customerName: 'Beto Ruiz',
			orderId: 'o2',
		});
		jest.spyOn(dashboardApi, 'get').mockImplementation((async (url: string) => {
			if (url.endsWith('/commercial/invitation-data'))
				return {
					ok: true,
					status: 200,
					data: {
						data: [
							{
								orderId: 'o2',
								orderNumber: 'O2',
								customerId: 'c2',
								customerName: 'Beto Ruiz',
								customerPhoneE164: null,
								celebrantNames: null,
								lastSavedAt: null,
								firstReview: true,
							},
						],
					},
				};
			return url.includes('c2') ? second(url) : first(url);
		}) as never);
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-1',
						leadCode: 'L-1',
						name: 'Ana Pérez',
						channel: 'whatsapp',
						status: 'new',
						stage: 'new',
						customerId: 'c1',
						createdAt: '2026-12-01T12:00:00.000Z',
					} as never,
				]}
			/>,
		);
		const orderLink = () => screen.getByRole('link', { name: 'Crear pedido en Pedidos' });
		fireEvent.click(screen.getByRole('button', { name: /Ana Pérez/ }));
		await waitFor(() =>
			expect(orderLink()).toHaveAttribute(
				'href',
				'/dashboard/pedidos?cliente=c1&lead=lead-1',
			),
		);

		fireEvent.click(await screen.findByRole('button', { name: /Beto Ruiz/ }));
		await waitFor(() =>
			expect(orderLink()).toHaveAttribute('href', '/dashboard/pedidos?cliente=c2'),
		);
	});

	it('says so when the demo follow-up could not be read', async () => {
		jest.spyOn(dashboardApi, 'get').mockImplementation(createMockGetImplementation() as never);
		render(<SalesWorkspace initialLeads={[]} demoInventory={null} />);
		expect(await screen.findByText(/seguimiento por demo no está disponible/i)).toBeVisible();
		expect(screen.getByText('No hay leads recientes')).toBeVisible();
	});
});

function defaultPostResponse(overrides?: {
	conversionEvent?: { id: string; status: string };
}): ApiResult<unknown> {
	return {
		ok: true as const,
		status: 200,
		data: {
			data: {
				order: {
					id: 'o1',
					orderNumber: 'O1',
					customerId: 'c1',
					status: 'deposit_paid',
					eventType: 'xv',
					currency: 'MXN',
					totalAmount: 1000,
					depositAmount: 500,
					amountPaid: 500,
				},
				conversionEvent: overrides?.conversionEvent ?? {
					id: 'conv-1',
					status: 'pending',
				},
			},
		},
	};
}

const defaultLead = {
	id: 'l1',
	leadCode: 'L1',
	channel: 'whatsapp' as const,
	status: 'new' as const,
	name: 'T',
	customerId: 'c1',
};

/* ------------------------------------------------------------------ */
/*  Tests                                                             */
/* ------------------------------------------------------------------ */

describe('SalesWorkspace', () => {
	let savedScrollIntoView: typeof HTMLElement.prototype.scrollIntoView;
	beforeEach(() => {
		jest.spyOn(dashboardApi, 'get').mockResolvedValue({
			ok: true,
			status: 200,
			data: { data: [] },
		} as never);
	});
	afterEach(() => jest.restoreAllMocks());

	beforeAll(() => {
		savedScrollIntoView = HTMLElement.prototype.scrollIntoView;
		HTMLElement.prototype.scrollIntoView = jest.fn();
	});

	afterAll(() => {
		HTMLElement.prototype.scrollIntoView = savedScrollIntoView;
	});

	it('starts with a commercial work queue instead of an open form', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-1',
						leadCode: 'CM-ABC123',
						channel: 'whatsapp',
						status: 'new',
						name: 'María Ejemplo',
						phone: '1000000005',
						eventType: 'xv',
					},
				]}
			/>,
		);
		await act(async () => {});

		expect(screen.getByRole('heading', { name: 'Seguimientos recientes' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: /María Ejemplo/ })).toHaveTextContent(
			'Siguiente: Vincular o crear cliente',
		);
		expect(screen.getByText('Seleccione una persona u oportunidad')).toBeInTheDocument();
		expect(screen.getAllByText('Buscar prospecto o cliente')).toHaveLength(2);
		expect(screen.queryByLabelText('Código de lead')).not.toBeVisible();
	});

	it.each([
		['new', 'Contactar y calificar'],
		['qualified', 'Preparar cotización'],
		['paid_delivered', 'Revisar historial comercial'],
	])('suggests the next step of a linked lead in stage %s', async (stage, action) => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-1',
						leadCode: 'CM-ABC123',
						channel: 'whatsapp',
						status: 'new',
						stage,
						customerId: 'c1',
						name: 'María Ejemplo',
					},
				]}
			/>,
		);
		await act(async () => {});
		expect(screen.getByRole('button', { name: /María Ejemplo/ })).toHaveTextContent(
			`Siguiente: ${action}`,
		);
	});

	it('moves focus to identity resolution when the operator chooses the next action', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-focus',
						leadCode: 'CM-FOCUS',
						channel: 'contact_form',
						status: 'new',
						name: 'Persona Enfoque',
					},
				]}
			/>,
		);
		await act(async () => {});

		fireEvent.click(screen.getByRole('button', { name: /Persona Enfoque/ }));
		await act(async () => {});
		const nextAction = screen
			.getAllByRole('button', { name: 'Vincular o crear cliente' })
			.find((button) => button.getAttribute('type') === 'button');
		expect(nextAction).toBeDefined();
		fireEvent.click(nextAction!);
		await act(async () => {});

		expect(screen.getByLabelText('Nombre completo *')).toHaveFocus();
		expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
	});

	it('presents an incomplete prospect as an intentional commercial record', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-incomplete',
						leadCode: 'CM-INCOMPLETE',
						channel: 'manual',
						status: 'new',
					},
				]}
			/>,
		);
		await act(async () => {});

		fireEvent.click(screen.getByRole('button', { name: /Prospecto sin nombre/ }));
		await act(async () => {});

		expect(screen.getByRole('heading', { name: 'Prospecto sin nombre' })).toBeInTheDocument();
		expect(screen.getAllByText('CM-INCOMPLETE')).toHaveLength(3);
		expect(screen.getByText('Sin contacto registrado')).toBeInTheDocument();
		expect(
			screen.getByText('La ficha habilita órdenes, cobros e historial comercial.'),
		).toBeInTheDocument();
	});

	it('shows WhatsApp CTA for a prospect with a valid E.164 phoneE164', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-valid',
						leadCode: 'CM-VALID',
						channel: 'whatsapp',
						status: 'contacted',
						name: 'Ana Ejemplo',
						phone: '10 0000 0011',
						phoneE164: '+521000000011',
					},
				]}
			/>,
		);
		await act(async () => {});

		fireEvent.click(screen.getByRole('button', { name: /Ana Ejemplo/ }));
		await act(async () => {});

		expect(screen.getByRole('link', { name: 'Abrir WhatsApp' })).toHaveAttribute(
			'href',
			'https://wa.me/521000000011',
		);
	});

	it('hides WhatsApp CTA for a prospect with a local / incomplete phone (no country code)', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-local',
						leadCode: 'CM-LOCAL',
						channel: 'manual',
						status: 'new',
						name: 'Luis Incompleto',
						phone: '1000000005',
					},
				]}
			/>,
		);
		await act(async () => {});

		fireEvent.click(screen.getByRole('button', { name: /Luis Incompleto/ }));
		await act(async () => {});
		expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).not.toBeInTheDocument();
	});

	it('hides WhatsApp CTA for a prospect with a masked phoneE164', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-masked',
						leadCode: 'CM-MASKED',
						channel: 'whatsapp',
						status: 'contacted',
						name: 'Sofía Masked',
						phone: '10 0000 0023',
						phoneE164: '+525****0103',
					},
				]}
			/>,
		);
		await act(async () => {});

		fireEvent.click(screen.getByRole('button', { name: /Sofía Masked/ }));
		await act(async () => {});
		expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).not.toBeInTheDocument();
	});

	it('hides WhatsApp CTA for a prospect with no phone data', async () => {
		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-nophone',
						leadCode: 'CM-NOPHONE',
						channel: 'email',
						status: 'new',
						name: 'Claudia SinTeléfono',
						email: 'claudia@ejemplo.com',
					},
				]}
			/>,
		);
		await act(async () => {});

		fireEvent.click(screen.getByRole('button', { name: /Claudia SinTeléfono/ }));
		await act(async () => {});
		expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).not.toBeInTheDocument();
	});
});

/* ------------------------------------------------------------------ */
/*  Customer lookup & CAPI polling                                    */
/* ------------------------------------------------------------------ */

describe('SalesWorkspace — customer lookup & CAPI polling', () => {
	let getSpy: jest.SpiedFunction<typeof dashboardApi.get>;
	let postSpy: jest.SpiedFunction<typeof dashboardApi.post>;
	let savedScrollIntoView: typeof HTMLElement.prototype.scrollIntoView;

	beforeAll(() => {
		savedScrollIntoView = HTMLElement.prototype.scrollIntoView;
		HTMLElement.prototype.scrollIntoView = jest.fn();
	});

	afterAll(() => {
		HTMLElement.prototype.scrollIntoView = savedScrollIntoView;
	});

	beforeEach(() => {
		getSpy = jest
			.spyOn(dashboardApi, 'get')
			.mockResolvedValue({ ok: true, status: 200, data: { data: [] } });
		postSpy = jest
			.spyOn(dashboardApi, 'post')
			.mockResolvedValue({ ok: true, status: 200, data: { data: {} } });
	});

	afterEach(() => {
		getSpy.mockRestore();
		postSpy.mockRestore();
		jest.useRealTimers();
	});

	it('fetches real customer data after selecting a linked lead', async () => {
		getSpy.mockImplementation(async (url: string): Promise<ApiResult<unknown>> => {
			if (url.includes('/api/dashboard/commercial/customers?')) {
				return {
					ok: true,
					status: 200,
					data: {
						data: {
							id: 'cust-real-123',
							displayName: 'Cliente Real',
							email: 'real@customer.com',
						},
					},
				};
			}
			return { ok: true, status: 200, data: { data: [] } };
		});

		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-linked',
						leadCode: 'CM-LINKED',
						channel: 'whatsapp',
						status: 'new',
						name: 'Cliente Vinculado',
						email: 'lead@example.com',
						customerId: 'cust-real-123',
					},
				]}
			/>,
		);

		fireEvent.click(screen.getByRole('button', { name: /Cliente Vinculado/ }));

		await waitFor(() => {
			expect(screen.getByText('real@customer.com')).toBeInTheDocument();
		});

		expect(getSpy).toHaveBeenCalledWith(
			expect.stringContaining('/api/dashboard/commercial/customers?id=cust-real-123'),
		);

		expect(screen.queryByText('lead@example.com')).not.toBeInTheDocument();
	});

	it('shows error when customer lookup fails', async () => {
		getSpy.mockImplementation(async (url: string): Promise<ApiResult<unknown>> => {
			if (url.includes('/api/dashboard/commercial/customers?')) {
				return {
					ok: false,
					status: 404,
					code: 'not_found',
					message: 'No se pudo cargar la ficha del cliente.',
				};
			}
			return { ok: true, status: 200, data: { data: [] } };
		});

		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-linked',
						leadCode: 'CM-LINKED',
						channel: 'whatsapp',
						status: 'new',
						name: 'Cliente Vinculado',
						email: 'lead@example.com',
						customerId: 'cust-real-123',
					},
				]}
			/>,
		);

		fireEvent.click(screen.getByRole('button', { name: /Cliente Vinculado/ }));

		await waitFor(() => {
			expect(screen.getByRole('alert')).toHaveTextContent(
				'No se pudo cargar la ficha del cliente. Los datos mostrados pueden estar incompletos.',
			);
		});
	});

	it('failed lookup does not show lead email as authoritative customer data', async () => {
		getSpy.mockImplementation(async (url: string): Promise<ApiResult<unknown>> => {
			if (url.includes('/api/dashboard/commercial/customers?')) {
				return {
					ok: false,
					status: 404,
					code: 'not_found',
					message: 'Not found',
				};
			}
			return { ok: true, status: 200, data: { data: [] } };
		});

		render(
			<SalesWorkspace
				initialLeads={[
					{
						id: 'lead-orphan',
						leadCode: 'CM-ORPHAN',
						channel: 'whatsapp',
						status: 'new',
						name: 'Huerfano',
						email: 'orphan@lead.com',
						customerId: 'cust-ghost',
					},
				]}
			/>,
		);

		fireEvent.click(screen.getByRole('button', { name: /Huerfano/ }));

		await waitFor(() => {
			expect(screen.getByRole('alert')).toBeInTheDocument();
		});

		expect(screen.queryByText('Ficha comercial')).not.toBeInTheDocument();
	});

	it('polls conversion status and updates message on success', async () => {
		jest.useFakeTimers();

		getSpy.mockImplementation(
			createMockGetImplementation({
				customerId: 'cust-1',
				customerName: 'Test',
				customerEmail: 't@c.com',
				orderId: 'order-1',
				orderNumber: 'ORD-001',
				totalAmount: 10000,
				depositAmount: 5000,
				conversionStatus: 'sent',
			}),
		);

		postSpy.mockResolvedValue(defaultPostResponse());

		render(<SalesWorkspace initialLeads={[defaultLead]} />);

		fireEvent.click(screen.getByRole('button', { name: /T/ }));
		await screen.findByText('Registrar anticipo');
		fireEvent.click(screen.getByRole('button', { name: 'Registrar anticipo' }));

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');
		});

		const statusCallsBefore = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		).length;

		await act(async () => {
			await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
		});

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión enviada');
		});

		const statusCallsAfter = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		).length;

		expect(statusCallsAfter).toBe(statusCallsBefore + 1);

		expect(getSpy).toHaveBeenCalledWith(
			expect.stringContaining('/meta-conversions/status?id=conv-1'),
		);
	});

	it('polls up to max attempts and keeps pending message when status never resolves', async () => {
		jest.useFakeTimers();

		getSpy.mockImplementation(createMockGetImplementation());
		postSpy.mockResolvedValue(defaultPostResponse());

		render(<SalesWorkspace initialLeads={[defaultLead]} />);

		fireEvent.click(screen.getByRole('button', { name: /T/ }));
		await screen.findByText('Registrar anticipo');
		fireEvent.click(screen.getByRole('button', { name: 'Registrar anticipo' }));

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');
		});

		await act(async () => {
			await jest.advanceTimersByTimeAsync(POLL_MAX_ATTEMPTS * POLL_INTERVAL_MS + 500);
		});

		expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');

		const statusCalls = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		);
		expect(statusCalls).toHaveLength(POLL_MAX_ATTEMPTS);

		const callsBefore = statusCalls.length;

		await act(async () => {
			await jest.advanceTimersByTimeAsync(5000);
		});

		const callsAfter = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		).length;

		expect(callsAfter).toBe(callsBefore);
	});

	it('failed status shows attention message', async () => {
		jest.useFakeTimers();

		getSpy.mockImplementation(
			createMockGetImplementation({
				conversionStatus: (n) => (n >= 5 ? 'failed' : 'pending'),
			}),
		);

		postSpy.mockResolvedValue(defaultPostResponse());

		render(<SalesWorkspace initialLeads={[defaultLead]} />);

		fireEvent.click(screen.getByRole('button', { name: /T/ }));
		await screen.findByText('Registrar anticipo');
		fireEvent.click(screen.getByRole('button', { name: 'Registrar anticipo' }));

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');
		});

		await act(async () => {
			await jest.advanceTimersByTimeAsync(POLL_MAX_ATTEMPTS * POLL_INTERVAL_MS + 500);
		});

		expect(screen.getByRole('status')).toHaveTextContent('Conversión requiere atención');
	});

	it('unmount during polling stops further status requests', async () => {
		jest.useFakeTimers();

		getSpy.mockImplementation(createMockGetImplementation());
		postSpy.mockResolvedValue(defaultPostResponse());

		const { unmount } = render(<SalesWorkspace initialLeads={[defaultLead]} />);

		fireEvent.click(screen.getByRole('button', { name: /T/ }));
		await screen.findByText('Registrar anticipo');
		fireEvent.click(screen.getByRole('button', { name: 'Registrar anticipo' }));

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');
		});

		const callsBefore = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		).length;

		unmount();

		await act(async () => {
			await jest.advanceTimersByTimeAsync(POLL_MAX_ATTEMPTS * POLL_INTERVAL_MS * 2);
		});

		const callsAfter = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		).length;

		expect(callsAfter).toBe(callsBefore);
	});

	it('second poll invalidates first — stale poll never reaches the API', async () => {
		jest.useFakeTimers();

		let postCallCount = 0;

		postSpy.mockImplementation(async (): Promise<ApiResult<unknown>> => {
			postCallCount++;
			const convId = postCallCount === 1 ? 'conv-old' : 'conv-new';
			return defaultPostResponse({ conversionEvent: { id: convId, status: 'pending' } });
		});

		getSpy.mockImplementation(async (url: string): Promise<ApiResult<unknown>> => {
			if (url.includes('/api/dashboard/commercial/customers?')) {
				return {
					ok: true,
					status: 200,
					data: {
						data: { id: 'c1', displayName: 'C', email: 'c@c.com' },
					},
				};
			}
			if (url.includes('/api/dashboard/commercial/orders?')) {
				return {
					ok: true,
					status: 200,
					data: {
						data: [
							{
								id: 'o1',
								orderNumber: 'O1',
								customerId: 'c1',
								status: 'confirmed',
								eventType: 'xv',
								currency: 'MXN',
								totalAmount: 1000,
								depositAmount: 500,
								amountPaid: 0,
							},
						],
					},
				};
			}
			if (url.includes('/api/dashboard/commercial/timeline?')) {
				return { ok: true, status: 200, data: { data: [] } };
			}
			if (url.includes('/api/dashboard/commercial/meta-conversions/status?')) {
				if (url.includes('conv-new')) {
					return { ok: true, status: 200, data: { data: { status: 'sent' } } };
				}
				// conv-old should never be reached — the generation check aborts first
				return { ok: true, status: 200, data: { data: { status: 'failed' } } };
			}
			return { ok: true, status: 200, data: { data: [] } };
		});

		render(<SalesWorkspace initialLeads={[defaultLead]} />);

		fireEvent.click(screen.getByRole('button', { name: /T/ }));
		await screen.findByText('Registrar anticipo');

		// First deposit — returns conv-old, starts poll with generation=1
		fireEvent.click(screen.getByRole('button', { name: 'Registrar anticipo' }));
		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');
		});

		// Before the first poll's setTimeout resolves, trigger a second deposit
		// This increments generation to 2, which will invalidate the first poll
		fireEvent.click(screen.getByRole('button', { name: 'Registrar anticipo' }));
		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión pendiente');
		});

		// Advance timers — both polls' setTimeouts resolve, but:
		// - First poll checks generation (1 !== 2) → aborts BEFORE calling API
		// - Second poll checks generation (2 === 2) → calls API for conv-new → gets 'sent'
		await act(async () => {
			await jest.advanceTimersByTimeAsync(POLL_INTERVAL_MS);
		});

		await waitFor(() => {
			expect(screen.getByRole('status')).toHaveTextContent('Conversión enviada');
		});

		// Only conv-new should have been polled — conv-old was invalidated before its API call
		const statusCalls = getSpy.mock.calls.filter(
			([url]) => typeof url === 'string' && url.includes('/meta-conversions/status?'),
		);
		const urls = statusCalls.map(([url]) => url as string);
		expect(urls.some((u) => u.includes('conv-old'))).toBe(false);
		expect(urls.some((u) => u.includes('conv-new'))).toBe(true);
		expect(statusCalls).toHaveLength(1);
	});

	it('ignores a slow answer for the previously selected customer', async () => {
		const pending: Array<{ url: string; resolve: (value: ApiResult<unknown>) => void }> = [];
		getSpy.mockImplementation((url: string) => {
			if (/commercial\/(customers|orders|timeline)\?/.test(url)) {
				return new Promise((resolve) => pending.push({ url, resolve }));
			}
			return Promise.resolve({ ok: true, status: 200, data: { data: [] } });
		});
		const answer = (customerId: string, name: string) => {
			for (const { url, resolve } of pending.filter((entry) =>
				entry.url.includes(customerId),
			)) {
				const data = url.includes('/customers?')
					? { id: customerId, displayName: name, email: `${customerId}@example.com` }
					: url.includes('/orders?')
						? [
								{
									id: `order-${customerId}`,
									orderNumber: `ORD-${customerId}`,
									customerId,
									status: 'confirmed',
									eventType: 'xv',
									currency: 'MXN',
									totalAmount: 1000,
									depositAmount: 500,
									amountPaid: 0,
								},
							]
						: [];
				resolve({ ok: true, status: 200, data: { data } });
			}
		};
		render(
			<SalesWorkspace
				initialLeads={[
					{ ...defaultLead, id: 'lA', leadCode: 'LA', name: 'Ana', customerId: 'cust-a' },
					{
						...defaultLead,
						id: 'lB',
						leadCode: 'LB',
						name: 'Berta',
						customerId: 'cust-b',
					},
				]}
			/>,
		);

		fireEvent.click(screen.getByRole('button', { name: /Ana/ }));
		fireEvent.click(screen.getByRole('button', { name: /Berta/ }));
		await act(async () => answer('cust-b', 'Berta'));
		expect((await screen.findAllByText(/ORD-cust-b/)).length).toBeGreaterThan(0);
		await act(async () => answer('cust-a', 'Ana'));

		expect(screen.getAllByText(/ORD-cust-b/).length).toBeGreaterThan(0);
		expect(screen.queryByText(/ORD-cust-a/)).not.toBeInTheDocument();
	});
});
