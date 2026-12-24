jest.mock('@/lib/commercial/customer.repository', () => ({
	...jest.requireActual('@/lib/commercial/customer.repository'),
	findCommercialCustomerById: jest.fn(),
	findCommercialCustomerByReferralCode: jest.fn(),
}));

import {
	findCommercialCustomerById,
	findCommercialCustomerByReferralCode,
} from '@/lib/commercial/customer.repository';
import type { CommercialCustomer } from '@/lib/commercial/customer.types';
import { describeLeadOrigin, saleSourceFromLead } from '@/lib/commercial/quick-sale/sale-lead';
import { findLeadReferral, isSameCustomer } from '@/lib/commercial/quick-sale/sale-lead.service';

type Lead = Parameters<typeof saleSourceFromLead>[0];

describe('origin of a sale from its card', () => {
	it.each<[string, Partial<Lead>, string | null, string]>([
		[
			'a per-ad code',
			{ channel: 'whatsapp', utmSource: 'meta', utmCampaign: 'XV' },
			'meta_whatsapp',
			'Llegó por meta / XV',
		],
		[
			'a paid Facebook click',
			{ channel: 'whatsapp', utmSource: 'facebook', utmMedium: 'paid_social' },
			'meta_whatsapp',
			'Llegó por facebook / paid_social',
		],
		[
			'an organic post',
			{ channel: 'whatsapp', utmSource: 'instagram', utmMedium: 'social' },
			'organic',
			'Llegó por instagram / social',
		],
		[
			'a referral, whatever the campaign says',
			{ channel: 'whatsapp', utmSource: 'meta', referralCodeUsed: 'ANA10' },
			'referral',
			'Llegó por recomendación',
		],
		[
			'a paid click that did not go to WhatsApp',
			{ channel: 'form', utmSource: 'meta' } as Partial<Lead>,
			null,
			'Llegó por meta',
		],
		['no campaign', { channel: 'whatsapp' }, null, 'Sin campaña registrada'],
	])('reads %s', (_label, lead, source, text) => {
		expect(saleSourceFromLead(lead as Lead)).toBe(source);
		expect(describeLeadOrigin(lead as Lead)).toBe(text);
	});
});

describe('findLeadReferral', () => {
	const byId = jest.mocked(findCommercialCustomerById);
	const byCode = jest.mocked(findCommercialCustomerByReferralCode);
	const ana = {
		id: 'ana',
		displayName: 'Ana Pérez',
		referralCode: 'ANA24',
	} as CommercialCustomer;
	const find = (lead: object) => findLeadReferral(lead as Parameters<typeof findLeadReferral>[0]);

	beforeEach(() => {
		byId.mockReset().mockResolvedValue(ana);
		byCode.mockReset().mockResolvedValue(ana);
	});

	it.each([
		['the referrer', { referredByCustomerId: 'ana', referralCodeUsed: 'VIEJO' }],
		['only the code', { referralCodeUsed: 'ANA24' }],
	])('names who recommended a lead that has %s', async (_case, lead) => {
		expect(await find(lead)).toEqual({ name: 'Ana Pérez', code: 'ANA24' });
	});

	it('names nobody for a lead without a referral, or who recommended themself', async () => {
		expect(await find({})).toBeNull();
		expect(byId).not.toHaveBeenCalled();
		expect(await find({ referredByCustomerId: 'ana', customerId: 'ana' })).toBeNull();
	});

	it('names nobody when the lookup fails, so the folio still opens', async () => {
		const log = jest.spyOn(console, 'error').mockImplementation(() => {});
		byId.mockRejectedValue(new Error('down'));
		expect(await find({ referredByCustomerId: 'ana' })).toBeNull();
		log.mockRestore();
	});
});

describe('isSameCustomer', () => {
	const customer = {
		displayName: 'Ana Pérez',
		phoneE164: '+526681112233',
		email: 'ana@example.com',
	} as CommercialCustomer;

	it.each([
		['the same phone', { customerName: 'Otra', customerPhone: '668 111 2233' }, true],
		['the same email', { customerName: 'Otra', customerEmail: 'ANA@example.com' }, true],
		['another phone', { customerName: 'Ana Pérez', customerPhone: '668 999 8877' }, false],
		['the same name and no contact', { customerName: ' ana pérez ' }, true],
		['another name and no contact', { customerName: 'Beto Ruiz' }, false],
	])('compares %s', (_label, client, expected) => {
		expect(isSameCustomer(customer, client)).toBe(expected);
	});
});
