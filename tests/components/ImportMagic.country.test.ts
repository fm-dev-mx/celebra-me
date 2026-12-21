import {
	parseCsvLikeContent,
	normalizeImportPhone,
} from '@/components/dashboard/guests/ImportMagic.utils';

describe('import country column given by name', () => {
	it.each(['México', 'mexico', 'MEXICO', 'MX', 'mx', ' México '])(
		'reads «%s» as +52',
		(country) => {
			const { rows } = parseCsvLikeContent(
				`Nombre,Teléfono,País\nAna Pérez,6561234567,${country}`,
			);
			expect(rows[0].error).toBeUndefined();
			expect(rows[0].phoneCountryCode).toBe('+52');
		},
	);

	it.each(['Estados Unidos', 'estados unidos', 'EE. UU.', 'EE.UU.', 'EUA', 'USA', 'US'])(
		'reads «%s» as +1',
		(country) => {
			const { rows } = parseCsvLikeContent(
				`Nombre,Teléfono,País\nAna Pérez,6561234567,${country}`,
			);
			expect(rows[0].error).toBeUndefined();
			expect(rows[0].phoneCountryCode).toBe('+1');
		},
	);

	it('reads España as +34', () => {
		const { rows } = parseCsvLikeContent('Nombre,Teléfono,País\nAna Pérez,612345678,España');
		expect(rows[0].phoneCountryCode).toBe('+34');
	});

	it('still accepts the numeric key', () => {
		const { rows } = parseCsvLikeContent('Nombre,Teléfono,País\nAna Pérez,6561234567,+1');
		expect(rows[0].phoneCountryCode).toBe('+1');
		expect(rows[0].error).toBeUndefined();
	});

	it('tells the host what to type when the country is unknown', () => {
		const { rows } = parseCsvLikeContent('Nombre,Teléfono,País\nAna Pérez,6561234567,Narnia');
		expect(rows[0].error).toBe('No reconocemos el país. Escriba la clave, por ejemplo +52.');
		expect(rows[0].fieldErrors?.phoneCountryCode).toBe(rows[0].error);
	});

	it('gives the same message for an unknown key with an international phone', () => {
		const result = normalizeImportPhone('+9996561234567', 'Narnia');
		expect(result).toMatchObject({
			ok: false,
			field: 'phoneCountryCode',
			message: 'No reconocemos el país. Escriba la clave, por ejemplo +52.',
		});
	});
});

describe('two columns pointing at the same phone', () => {
	it('keeps the phone when the later column is empty', () => {
		const { rows } = parseCsvLikeContent('Nombre,Teléfono,WhatsApp\nAna Pérez,6561234567,');
		expect(rows[0].phone).toBe('6561234567');
		expect(rows[0].error).toBeUndefined();
	});

	it('keeps the phone when the earlier column is empty', () => {
		const { rows } = parseCsvLikeContent('Nombre,Teléfono,WhatsApp\nAna Pérez,,6561234567');
		expect(rows[0].phone).toBe('6561234567');
	});

	it('uses the last filled column when both have a value', () => {
		const { rows } = parseCsvLikeContent(
			'Nombre,Teléfono,WhatsApp\nAna Pérez,6561111111,6562222222',
		);
		expect(rows[0].phone).toBe('6562222222');
	});
});
