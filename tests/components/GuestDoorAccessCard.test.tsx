import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import GuestDoorAccessCard from '@/components/dashboard/guests/GuestDoorAccessCard';
import { dashboardApi } from '@/lib/dashboard/api-client';

jest.mock('@/lib/dashboard/api-client', () => ({
	dashboardApi: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const api = jest.mocked(dashboardApi);
const ok = (data: unknown) => ({ ok: true, data }) as never;
const failed = { ok: false } as never;
const status = (enabled: boolean, available = true) => ok({ available, enabled, createdAt: null });
const LINK = 'https://celebra-me.com/puerta/secret';

const renderCard = () => render(<GuestDoorAccessCard show eventId="e1" eventTitle="XV" />);
const find = (name: string) => screen.findByRole('button', { name });

beforeEach(() => {
	jest.resetAllMocks();
	api.get.mockResolvedValue(status(false));
});

describe('GuestDoorAccessCard', () => {
	it('stays hidden when the passes print no door QR', async () => {
		api.get.mockResolvedValue(status(false, false));
		const { container } = renderCard();
		await waitFor(() => expect(api.get).toHaveBeenCalled());
		expect(container).toBeEmptyDOMElement();
	});

	it('creates a link and offers to copy or send it', async () => {
		const writeText = jest.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value: { writeText },
		});
		api.post.mockResolvedValue(ok({ url: LINK, qr: { size: 21, path: 'M0 0' } }));
		renderCard();
		fireEvent.click(await find('Crear enlace'));
		expect(await screen.findByText(LINK)).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Enviar por WhatsApp' })).toHaveAttribute(
			'href',
			expect.stringContaining(encodeURIComponent(LINK)),
		);
		fireEvent.click(await find('Copiar enlace'));
		expect(await find('Copiado')).toBeInTheDocument();
		expect(writeText).toHaveBeenCalledWith(LINK);
	});

	it('says so when the link cannot be created', async () => {
		api.post.mockResolvedValue(failed);
		renderCard();
		fireEvent.click(await find('Crear enlace'));
		expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo crear el enlace.');
	});

	it('turns an active link off, or says it could not', async () => {
		api.get.mockResolvedValue(status(true));
		api.delete.mockResolvedValueOnce(failed).mockResolvedValue(ok({}));
		renderCard();
		fireEvent.click(await find('Desactivar'));
		expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo desactivar');
		api.get.mockResolvedValue(status(false));
		fireEvent.click(await find('Desactivar'));
		expect(await find('Crear enlace')).toBeInTheDocument();
	});
});
