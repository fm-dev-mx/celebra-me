jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import { findCommercialLeadByCode } from '@/lib/commercial/customer.repository';
import { selectAwareRest } from '../helpers/select-aware-rest';

const rest = jest.mocked(supabaseRestRequest);

it('reads the stage of a lead, not only the status that never changes', async () => {
	rest.mockImplementation(
		selectAwareRest({
			leads: [{ id: 'lead-1', lead_code: 'CM-ABC123', status: 'new', stage: 'qualified' }],
		}) as never,
	);
	await expect(findCommercialLeadByCode('CM-ABC123')).resolves.toMatchObject({
		stage: 'qualified',
	});
});
