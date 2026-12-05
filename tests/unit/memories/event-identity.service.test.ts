jest.mock('@/lib/rsvp/repositories/event.repository', () => ({
	findEventByIdService: jest.fn(),
}));

jest.mock('@/lib/invitation/content-resolver', () => ({
	resolveInvitationContent: jest.fn(),
}));

jest.mock('@/lib/intake/invitation-validity', () => ({
	resolveInvitationSchedule: jest.fn(() => ({ eventDate: '2026-11-28' })),
}));

import { resolveInvitationContent } from '@/lib/invitation/content-resolver';
import { findEventByIdService } from '@/lib/rsvp/repositories/event.repository';
import { resolveMemoriesEventIdentity } from '@/lib/memories/server/event-identity.service';

const mockEvent = findEventByIdService as jest.MockedFunction<typeof findEventByIdService>;
const mockContent = resolveInvitationContent as jest.MockedFunction<
	typeof resolveInvitationContent
>;

const space = { eventId: 'e1', eventTitle: 'Boda de Daniela y Martín' };

function published(hero: Record<string, unknown>, preset = 'jewelry-box-wedding') {
	return {
		source: 'published',
		rawContent: {},
		version: 1,
		viewModel: { hero, theme: { preset } },
	} as unknown as Awaited<ReturnType<typeof resolveInvitationContent>>;
}

describe('resolveMemoriesEventIdentity', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		mockEvent.mockResolvedValue({ slug: 'daniela-y-martin', eventType: 'boda' } as never);
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	it('reads names, date, preset and cover from the published invitation', async () => {
		mockContent.mockResolvedValue(
			published({
				name: 'Daniela',
				secondaryName: 'Martín',
				backgroundImage: { src: '/cover.jpg' },
			}),
		);

		await expect(resolveMemoriesEventIdentity(space)).resolves.toEqual({
			names: 'Daniela & Martín',
			eventDate: '2026-11-28',
			preset: 'jewelry-box-wedding',
			coverImage: '/cover.jpg',
			coverFocalPoint: null,
			eventType: 'boda',
			honoree: 'Daniela & Martín',
		});
		expect(mockContent).toHaveBeenCalledWith('daniela-y-martin', 'boda');
	});

	it('falls back to the space title and default preset without a published invitation', async () => {
		mockContent.mockResolvedValue(null);

		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			names: 'Boda de Daniela y Martín',
			preset: 'jewelry-box',
			coverImage: null,
			// The event type still picks the challenge list; no name is invented.
			eventType: 'boda',
			honoree: null,
		});
	});

	it('never fails the page when the invitation cannot be read', async () => {
		mockContent.mockRejectedValue(new Error('database down'));

		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			names: 'Boda de Daniela y Martín',
			eventType: null,
			honoree: null,
		});
	});

	it("frames the cover on the hero's mobile focal point, then its general one", async () => {
		mockContent.mockResolvedValue(
			published({
				name: 'Naomi',
				backgroundImage: { src: '/xv.jpg' },
				focalPoint: '50% 20%',
				focalPointMobile: '40% 70%',
			}),
		);
		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			coverFocalPoint: '40% 70%',
		});

		mockContent.mockResolvedValue(
			published({
				name: 'Naomi',
				backgroundImage: { src: '/xv.jpg' },
				focalPoint: '50% 20%',
			}),
		);
		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			coverFocalPoint: '50% 20%',
		});
	});

	it('drops a focal point that is not two percentages', async () => {
		mockContent.mockResolvedValue(
			published({
				name: 'Naomi',
				backgroundImage: { src: '/xv.jpg' },
				focalPointMobile: 'center; background: red',
			}),
		);

		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			coverFocalPoint: null,
		});
	});

	it('ignores a preset the theme contract does not know', async () => {
		mockContent.mockResolvedValue(
			published({ name: 'Sofía', backgroundImage: { src: { src: '/xv.jpg' } } }, 'retired'),
		);

		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			names: 'Sofía',
			preset: 'jewelry-box',
			coverImage: '/xv.jpg',
		});
	});

	it('keeps the type but invents no name for an unpublished invitation', async () => {
		mockContent.mockResolvedValue({
			...published({ name: 'Borrador' }),
			source: 'static',
		} as never);

		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			names: 'Boda de Daniela y Martín',
			eventType: 'boda',
			honoree: null,
		});
	});

	it('names nobody when the published hero has no name', async () => {
		mockContent.mockResolvedValue(
			published({ name: '   ', secondaryName: 'Martín', backgroundImage: undefined }),
		);

		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			names: 'Boda de Daniela y Martín',
			eventType: 'boda',
			honoree: null,
			coverImage: null,
		});
	});

	it('gives no type for a missing event or a type the theme contract does not know', async () => {
		mockEvent.mockResolvedValueOnce(null);
		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			eventType: null,
			honoree: null,
		});

		mockEvent.mockResolvedValue({ slug: 'x', eventType: 'kermes' } as never);
		mockContent.mockResolvedValue(null);
		await expect(resolveMemoriesEventIdentity(space)).resolves.toMatchObject({
			eventType: null,
		});
	});
});
