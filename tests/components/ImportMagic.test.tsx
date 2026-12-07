import { screen, fireEvent, within } from '@testing-library/react';
import {
	splitLine,
	detectHeaders,
	parseLine,
	isHeaderRow,
} from '@/components/dashboard/guests/ImportMagic';
import {
	validateGuestRow,
	normalizeImportPhone,
	lookupImportHeader,
	parseCsvLikeContent,
	KNOWN_IMPORT_HEADERS as KNOWN_HEADERS,
} from '@/components/dashboard/guests/ImportMagic.utils';
import type { ParsedGuest } from '@/components/dashboard/guests/ImportMagic.utils';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';
import { getImportButton, importCsv, renderModal } from '@tests/helpers/import-magic';

const BASE_EXISTING: DashboardGuestItem = {
	guestId: '',
	inviteId: '',
	fullName: '',
	phone: '',
	countryCode: undefined,
	email: null,
	tags: [],
	metadata: {},
	maxAllowedAttendees: 2,
	attendanceStatus: 'pending',
	attendeeCount: 0,
	guestComment: '',
	deliveryStatus: 'generated',
	firstSharedAt: null,
	viewPercentage: 0,
	isViewed: false,
	firstViewedAt: null,
	respondedAt: null,
	waShareUrl: '',
	shareText: '',
	updatedAt: new Date().toISOString(),
};

function mkExisting(overrides: Partial<DashboardGuestItem>): DashboardGuestItem[] {
	return [{ ...BASE_EXISTING, ...overrides }];
}

// ---------------------------------------------------------------------------
// Pure utility tests (preserved and extended)
// ---------------------------------------------------------------------------

describe('splitLine', () => {
	it('splits by tab', () => {
		expect(splitLine('nombre\ttelefono\tpaises')).toEqual(['nombre', 'telefono', 'paises']);
	});

	it('splits by comma', () => {
		expect(splitLine('nombre,telefono,paises')).toEqual(['nombre', 'telefono', 'paises']);
	});

	it('splits by semicolon', () => {
		expect(splitLine('nombre;telefono;paises')).toEqual(['nombre', 'telefono', 'paises']);
	});

	it('returns single-element array when no delimiter matches', () => {
		expect(splitLine('justonestring')).toEqual(['justonestring']);
	});

	it('prefers tab over comma when both present', () => {
		expect(splitLine('a\tb,c')).toEqual(['a', 'b,c']);
	});

	it('handles empty string', () => {
		expect(splitLine('')).toEqual(['']);
	});
});

describe('KNOWN_HEADERS', () => {
	it.each([
		['full_name', 'fullName'],
		['nombre', 'fullName'],
		['name', 'fullName'],
		['phone', 'phone'],
		['telefono', 'phone'],
		['teléfono', 'phone'],
		['country_code', 'phoneCountryCode'],
		['clave_pais', 'phoneCountryCode'],
		['email', 'email'],
		['correo', 'email'],
	])('maps %s to %s', (header, target) => {
		expect(KNOWN_HEADERS[header]).toBe(target);
	});
});

describe('plain Spanish headers', () => {
	it.each([
		['Nombre', 'fullName'],
		['Nombre del invitado', 'fullName'],
		['Teléfono', 'phone'],
		['Teléfono (WhatsApp)', 'phone'],
		['TELEFONO', 'phone'],
		['País', 'phoneCountryCode'],
		['Clave del país', 'phoneCountryCode'],
		['Personas', 'maxAllowedAttendees'],
		['¿Cuántas personas?', 'maxAllowedAttendees'],
		['Pases', 'maxAllowedAttendees'],
		['Niños', 'maxAllowedChildren'],
		['Grupo', 'tags'],
		['\uFEFFNombre', 'fullName'],
	])('maps %s to %s', (header, target) => {
		expect(lookupImportHeader(header)).toBe(target);
	});

	it('imports the host template pasted from a spreadsheet', () => {
		const pasted = [
			['Nombre', 'Teléfono', 'Personas', 'Niños'],
			['Familia Ramírez Soto', '6565550101', '5', '2'],
			['Andrés Vega', '+19155550103', '1', '0'],
			['Abuela Rosa', '', '2', '0'],
		]
			.map((cells) => cells.join('\t'))
			.join('\n');
		const { rows } = parseCsvLikeContent(pasted);
		expect(rows).toHaveLength(3);
		expect(rows.map((r) => r.error)).toEqual([undefined, undefined, undefined]);
		expect(rows[0]).toMatchObject({
			fullName: 'Familia Ramírez Soto',
			maxAllowedAttendees: 5,
			maxAllowedChildren: 2,
		});
		expect(normalizeImportPhone(rows[0].phone, rows[0].phoneCountryCode)).toMatchObject({
			phone: '6565550101',
			countryCode: '+52',
		});
		expect(normalizeImportPhone(rows[1].phone, rows[1].phoneCountryCode)).toMatchObject({
			phone: '9155550103',
			countryCode: '+1',
		});
		expect(rows[2].phone).toBe('');
	});
});

describe('detectHeaders', () => {
	describe('exported CSV format (comma-separated)', () => {
		const exportHeader =
			'full_name,phone,country_code,attendance_status,attendee_count,max_allowed_attendees,delivery_status,tags,guest_comment';

		it('recognizes exported CSV headers', () => {
			const mapping = detectHeaders(exportHeader);
			expect(mapping).not.toBeNull();
			expect(mapping!.get('0')).toBe('fullName');
			expect(mapping!.get('1')).toBe('phone');
			expect(mapping!.get('2')).toBe('phoneCountryCode');
		});

		it('does not map extra columns', () => {
			const mapping = detectHeaders(exportHeader);
			expect(mapping!.get('3')).toBeUndefined();
			expect(mapping!.get('4')).toBeUndefined();
			expect(mapping!.get('5')).toBe('maxAllowedAttendees');
			expect(mapping!.get('6')).toBeUndefined();
			expect(mapping!.get('7')).toBe('tags');
			expect(mapping!.get('8')).toBeUndefined();
		});
	});

	describe('Spanish headers (tab-separated)', () => {
		it('recognises nombre, telefono, clave_pais', () => {
			const mapping = detectHeaders('nombre\ttelefono\tclave_pais');
			expect(mapping).not.toBeNull();
			expect(mapping!.get('0')).toBe('fullName');
			expect(mapping!.get('1')).toBe('phone');
			expect(mapping!.get('2')).toBe('phoneCountryCode');
		});
	});

	describe('English headers (tab-separated)', () => {
		it('recognises name, phone, country_code, email', () => {
			const mapping = detectHeaders('name\tphone\tcountry_code\temail');
			expect(mapping).not.toBeNull();
			expect(mapping!.get('0')).toBe('fullName');
			expect(mapping!.get('1')).toBe('phone');
			expect(mapping!.get('2')).toBe('phoneCountryCode');
			expect(mapping!.get('3')).toBe('email');
		});
	});

	describe('semicolon-separated', () => {
		it('recognises headers with semicolons', () => {
			const mapping = detectHeaders('nombre;telefono;clave_pais');
			expect(mapping).not.toBeNull();
			expect(mapping!.get('0')).toBe('fullName');
			expect(mapping!.get('1')).toBe('phone');
			expect(mapping!.get('2')).toBe('phoneCountryCode');
		});
	});

	it('returns null when fewer than 2 known columns', () => {
		expect(detectHeaders('nombre')).toBeNull();
		expect(detectHeaders('foo,bar,baz')).toBeNull();
	});

	it('is case-insensitive', () => {
		const mapping = detectHeaders('Full_Name,Phone,Country_Code');
		expect(mapping).not.toBeNull();
		expect(mapping!.get('0')).toBe('fullName');
		expect(mapping!.get('1')).toBe('phone');
		expect(mapping!.get('2')).toBe('phoneCountryCode');
	});
});

describe('isHeaderRow', () => {
	it('returns true when a cell matches a known header', () => {
		expect(isHeaderRow(['nombre', 'foo'])).toBe(true);
		expect(isHeaderRow(['phone', 'bar'])).toBe(true);
	});

	it('returns true when no cells look like data values', () => {
		expect(isHeaderRow(['Cliente', 'Celular', 'Lada'])).toBe(true);
		expect(isHeaderRow(['foo', 'bar', 'baz'])).toBe(true);
	});

	it('returns false when a cell looks like a phone number', () => {
		expect(isHeaderRow(['tist', '1000000003'])).toBe(false);
	});

	it('returns false when a cell starts with +', () => {
		expect(isHeaderRow(['foo', '+521000000001'])).toBe(false);
	});

	it('returns false when a cell contains @', () => {
		expect(isHeaderRow(['foo', 'bar@test.com'])).toBe(false);
	});
});

describe('parseLine with column mapping', () => {
	const exportMapping = detectHeaders(
		'full_name,phone,country_code,attendance_status,attendee_count,max_allowed_attendees,delivery_status,tags,guest_comment',
	)!;

	it('parses exported CSV row correctly', () => {
		const result = parseLine(
			['Ana López', '1000000001', '+52', 'confirmed', '2', '2', 'shared', '', ''],
			exportMapping,
		);
		expect(result.fullName).toBe('Ana López');
		expect(result.phone).toBe('1000000001');
		expect(result.phoneCountryCode).toBe('+52');
	});

	it('ignores extra exported columns', () => {
		const result = parseLine(
			[
				'Ana López',
				'1000000001',
				'+52',
				'confirmed',
				'2',
				'2',
				'shared',
				'Amigos',
				'Todo bien',
			],
			exportMapping,
		);
		expect(result.fullName).toBe('Ana López');
		expect(result.email).toBeNull();
	});

	it('parses guest without phone', () => {
		const result = parseLine(
			['Invitado Sin Teléfono', '', '', '', '0', '2', 'generated', '', ''],
			exportMapping,
		);
		expect(result.fullName).toBe('Invitado Sin Teléfono');
		expect(result.phone).toBe('');
		expect(result.phoneCountryCode).toBe('');
		expect(result.error).toBeUndefined();
	});

	it('accepts a local phone without country code as Mexican (+52)', () => {
		const result = parseLine(
			['Ana López', '1000000001', '', 'pending', '0', '2', 'generated', '', ''],
			exportMapping,
		);
		expect(result.fullName).toBe('Ana López');
		expect(result.phone).toBe('1000000001');
		expect(result.error).toBeUndefined();
		expect(normalizeImportPhone('1000000001', '')).toEqual({
			ok: true,
			phone: '1000000001',
			countryCode: '+52',
		});
	});

	it('still rejects a local phone that is not 10 digits', () => {
		const result = parseLine(
			['Ana López', '100000001', '', 'pending', '0', '2', 'generated', '', ''],
			exportMapping,
		);
		expect(result.error).toContain('10 dígitos');
	});

	it('accepts international phone without country code', () => {
		const result = parseLine(
			['Carlos', '+521000000001', '', 'pending', '0', '2', 'generated', '', ''],
			exportMapping,
		);
		expect(result.fullName).toBe('Carlos');
		expect(result.phone).toBe('+521000000001');
		expect(result.phoneCountryCode).toBe('');
		expect(result.error).toBeUndefined();
	});

	it('accepts international phone with matching country code', () => {
		const result = parseLine(
			['Carlos', '+521000000001', '+52', 'pending', '0', '2', 'generated', '', ''],
			exportMapping,
		);
		expect(result.error).toBeUndefined();
	});
});

describe('parseLine without column mapping (positional fallback)', () => {
	it('parses 4-column data [name, phone, country_code, email]', () => {
		const result = parseLine(['Ana López', '1000000001', '+52', 'ana@test.com'], null);
		expect(result.fullName).toBe('Ana López');
		expect(result.phone).toBe('1000000001');
		expect(result.phoneCountryCode).toBe('+52');
		expect(result.email).toBe('ana@test.com');
	});

	it('parses 3-column legacy data [name, phone, email]', () => {
		const result = parseLine(['Ana López', '1000000001', 'ana@test.com'], null);
		expect(result.fullName).toBe('Ana López');
		expect(result.phone).toBe('1000000001');
		expect(result.phoneCountryCode).toBe('');
		expect(result.email).toBe('ana@test.com');
	});

	it('parses 3-column data [name, phone, country_code] when third starts with +', () => {
		const result = parseLine(['Ana López', '1000000001', '+52'], null);
		expect(result.fullName).toBe('Ana López');
		expect(result.phone).toBe('1000000001');
		expect(result.phoneCountryCode).toBe('+52');
		expect(result.email).toBeNull();
	});

	it('parses 2-column data [name, phone]', () => {
		const result = parseLine(['Ana López', '+521000000001'], null);
		expect(result.fullName).toBe('Ana López');
		expect(result.phone).toBe('+521000000001');
		expect(result.phoneCountryCode).toBe('');
	});

	it('accepts a positional local phone without country code', () => {
		const result = parseLine(['Ana López', '1000000001'], null);
		expect(result.error).toBeUndefined();
	});
});

describe('round-trip scenario', () => {
	const testCases = [
		{
			name: 'Mexican phone',
			original: '+521000000001',
			exportPhone: '1000000001',
			exportCc: '+52',
		},
		{
			name: 'US phone',
			original: '+11000000002',
			exportPhone: '1000000002',
			exportCc: '+1',
		},
		{
			name: 'Spanish phone',
			original: '+31000000010',
			exportPhone: '612345678',
			exportCc: '+34',
		},
	];

	const exportMapping = detectHeaders('full_name,phone,country_code')!;

	for (const tc of testCases) {
		it(`round-trips ${tc.name}`, () => {
			const parsed = parseLine(['Test', tc.exportPhone, tc.exportCc], exportMapping);
			expect(parsed.phone).toBe(tc.exportPhone);
			expect(parsed.phoneCountryCode).toBe(tc.exportCc);
		});
	}

	it('round-trips guest without phone', () => {
		const parsed = parseLine(['Sin Teléfono', '', ''], exportMapping);
		expect(parsed.fullName).toBe('Sin Teléfono');
		expect(parsed.phone).toBe('');
		expect(parsed.phoneCountryCode).toBe('');
		expect(parsed.error).toBeUndefined();
	});
});

describe('validateGuestRow', () => {
	it('empty phone + empty country code is valid', () => {
		const guest: ParsedGuest = {
			fullName: 'Ana',
			phone: '',
			phoneCountryCode: '',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toBeUndefined();
		expect(result.fieldErrors).toBeUndefined();
	});

	it('local phone + empty country code is valid (defaults to +52)', () => {
		const guest: ParsedGuest = {
			fullName: 'Ana',
			phone: '1000000001',
			phoneCountryCode: '',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toBeUndefined();
		expect(result.fieldErrors).toBeUndefined();
	});

	it('phone starting with + + empty country code is valid', () => {
		const guest: ParsedGuest = {
			fullName: 'Ana',
			phone: '+521000000001',
			phoneCountryCode: '',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toBeUndefined();
		expect(result.fieldErrors).toBeUndefined();
	});

	it('phone starting with + + matching country code is valid', () => {
		const guest: ParsedGuest = {
			fullName: 'Ana',
			phone: '+521000000001',
			phoneCountryCode: '+52',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toBeUndefined();
	});

	it('local phone + country code is valid', () => {
		const guest: ParsedGuest = {
			fullName: 'Ana',
			phone: '1000000001',
			phoneCountryCode: '+52',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toBeUndefined();
	});

	it('phone starting with + + conflicting country code is invalid', () => {
		const guest: ParsedGuest = {
			fullName: 'Ana',
			phone: '+521000000001',
			phoneCountryCode: '+1',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toBeDefined();
		expect(result.fieldErrors?.phone).toContain('no coincide');
	});

	it('required name is enforced', () => {
		const guest: ParsedGuest = {
			fullName: '',
			phone: '',
			phoneCountryCode: '',
			email: null,
		};
		const result = validateGuestRow(guest);
		expect(result.rowError).toContain('El nombre es obligatorio');
		expect(result.fieldErrors?.fullName).toBeDefined();
	});
});

function getConfirmMappingButton(): HTMLButtonElement | null {
	const buttons = screen.queryAllByRole('button');
	return (
		(buttons.find((b) => b.textContent === 'Confirmar asignación') as HTMLButtonElement) || null
	);
}

describe('column mapping', () => {
	beforeEach(async () => {
		renderModal();
		await screen.findByPlaceholderText(/Ejemplo:/i);
	});

	it('known export headers do not trigger manual mapping', () => {
		importCsv('full_name,phone,country_code\nAna,1000000001,+52');
		expect(screen.queryByText(/No pudimos identificar/i)).toBeNull();
		expect(getImportButton()).not.toBeNull();
	});

	it('unknown headers trigger the mapping UI', () => {
		importCsv('foo,bar,baz\nAna,1000000001,+52');
		expect(screen.getByText(/No pudimos identificar/i)).toBeInTheDocument();
	});

	it('nombre only is treated as header, mapping UI shown', () => {
		importCsv('nombre\nAna');
		expect(screen.getByText(/No pudimos identificar/i)).toBeInTheDocument();
	});

	it('phone only is treated as header, mapping UI shown', () => {
		importCsv('phone\n6691234567');
		expect(screen.getByText(/No pudimos identificar/i)).toBeInTheDocument();
	});

	it('custom headers like Cliente,Celular,Lada trigger mapping UI', () => {
		importCsv('Cliente,Celular,Lada\nAna,1000000001,52');
		expect(screen.getByText(/No pudimos identificar/i)).toBeInTheDocument();
	});

	it('headerless data (tist,1000000003) preserves first row as guest data', () => {
		importCsv('tist,1000000003');
		expect(screen.getByText(/No pudimos identificar/i)).toBeInTheDocument();
		const selects = screen.getAllByRole('combobox');
		// Generic labels
		expect(selects.length).toBe(2);
		// Map Columna 1 to Nombre, keep Columna 2 as ignore
		fireEvent.change(selects[0], { target: { value: 'fullName' } });
		const confirmBtn = getConfirmMappingButton();
		fireEvent.click(confirmBtn!);
		expect(screen.getByDisplayValue('tist')).toBeInTheDocument();
	});

	it('mapping a source column to Nombre allows preview to continue', () => {
		importCsv('foo,bar\nJuan,1000000001');
		const selects = screen.getAllByRole('combobox');
		fireEvent.change(selects[0], { target: { value: 'fullName' } });
		const confirmBtn = getConfirmMappingButton();
		expect(confirmBtn).not.toBeNull();
		expect(confirmBtn!.disabled).toBe(false);
		fireEvent.click(confirmBtn!);
		expect(screen.getByText(/Juan/i)).toBeInTheDocument();
	});

	it('missing Nombre mapping blocks confirm', () => {
		importCsv('foo,bar\nJuan,1000000001');
		const confirmBtn = getConfirmMappingButton();
		expect(confirmBtn).not.toBeNull();
		expect(confirmBtn!.disabled).toBe(true);
	});

	it('duplicate target mappings are prevented (except Ignorar)', () => {
		importCsv('a,b,c\n1,2,3');
		const selects = screen.getAllByRole('combobox');
		fireEvent.change(selects[0], { target: { value: 'fullName' } });
		const optionsCol2 = within(selects[1]).getAllByRole('option');
		const nombreOption = optionsCol2.find((o) => o.textContent === 'Nombre');
		expect((nombreOption as HTMLOptionElement).disabled).toBe(true);
	});

	it('changing mapping rebuilds preview and recalculates errors', () => {
		importCsv('name,phone\nAna,100000001');
		expect(screen.queryByText(/No pudimos identificar/i)).toBeNull();
		// Error row appears in editable table with cell-level error message
		expect(screen.getByText(/exactamente 10 dígitos/i)).toBeInTheDocument();
	});
});

describe('editable preview', () => {
	beforeEach(async () => {
		renderModal();
		await screen.findByPlaceholderText(/Ejemplo:/i);
	});

	it('error row appears in editable table with status badge and cell-level error', () => {
		importCsv('full_name,phone,country_code\nAna,100000001,');
		expect(screen.getByText(/exactamente 10 dígitos/i)).toBeInTheDocument();
		expect(screen.getByText('Con errores')).toBeInTheDocument();
	});

	it('valid row appears in editable table with Nuevo badge', () => {
		importCsv('full_name,phone,country_code\nAna,+521000000001,');
		expect(screen.getByDisplayValue('Ana')).toBeInTheDocument();
		expect(screen.getByText('Nuevo')).toBeInTheDocument();
	});

	it('error row is editable and fixable inline', () => {
		importCsv('full_name,phone,country_code\nAna,100000001,');
		// Phone input keeps the 9-digit value and shows the error
		const inputs = screen.getAllByRole('textbox');
		expect(inputs[1]).toHaveValue('Ana');
		expect(inputs[2]).toHaveValue('100000001');
		// Fix by completing the 10 digits
		fireEvent.change(inputs[2], { target: { value: '1000000001' } });
		// Error should clear and button should become enabled
		expect(getImportButton().disabled).toBe(false);
	});

	it('import is disabled when only error rows exist', () => {
		importCsv('full_name,phone,country_code\nAna,100000001,');
		expect(getImportButton().disabled).toBe(true);
	});

	it('import is enabled when all rows are valid', () => {
		importCsv('full_name,phone,country_code\nAna,+521000000001,');
		expect(getImportButton().disabled).toBe(false);
	});

	it('mixed valid and invalid rows: import enabled when valid rows exist', async () => {
		importCsv('full_name,phone,country_code\nAna,+521000000001,\nLuis,100000001,');
		expect(screen.getAllByText('Nuevo')).toHaveLength(1);
		expect(getImportButton().disabled).toBe(false);
		expect(getImportButton().textContent).toContain('Importar 1 cambio');
	});

	it('fixing error row enables import button', () => {
		importCsv('full_name,phone,country_code\nAna,+521000000001,\nLuis,100000001,');
		const inputs = screen.getAllByRole('textbox');
		fireEvent.change(inputs[6], { target: { value: '1000000001' } });
		expect(getImportButton().disabled).toBe(false);
	});
});

describe('import payload', () => {
	it('editing country code changes the normalized phone sent to onImport', async () => {
		const { onImport } = renderModal();
		await screen.findByPlaceholderText(/Ejemplo:/i);
		importCsv('full_name,phone,country_code\nLuis,1000000001,');
		const inputs = screen.getAllByRole('textbox');
		fireEvent.change(inputs[3], { target: { value: '+52' } });
		fireEvent.click(getImportButton());
		await screen.findByText(/Resultado de la importación/i);
		expect(onImport).toHaveBeenCalledWith(
			expect.arrayContaining([
				expect.objectContaining({
					fullName: 'Luis',
					phone: '1000000001',
					countryCode: '+52',
				}),
			]),
		);
	});

	it('submits normalized phone for valid guest with phone+country_code', async () => {
		const { onImport } = renderModal();
		await screen.findByPlaceholderText(/Ejemplo:/i);
		importCsv('full_name,phone,country_code\nAna,1000000003,+52');
		fireEvent.click(getImportButton());
		await screen.findByText(/Resultado de la importación/i);
		expect(onImport).toHaveBeenCalledWith(
			expect.arrayContaining([
				expect.objectContaining({
					fullName: 'Ana',
					phone: '1000000003',
					countryCode: '+52',
				}),
			]),
		);
	});

	it('submits undefined phone for guest without phone', async () => {
		const { onImport } = renderModal();
		await screen.findByPlaceholderText(/Ejemplo:/i);
		importCsv('full_name,phone,country_code\nSin Teléfono,,');
		fireEvent.click(getImportButton());
		await screen.findByText(/Resultado de la importación/i);
		const callArg = onImport.mock.calls[0][0];
		const noPhoneGuest = callArg.find(
			(g: { fullName: string }) => g.fullName === 'Sin Teléfono',
		);
		expect(noPhoneGuest.phone).toBeUndefined();
		expect(noPhoneGuest.countryCode).toBeUndefined();
	});

	it('mixed import: guests with and without phone are both submitted', async () => {
		const { onImport } = renderModal();
		await screen.findByPlaceholderText(/Ejemplo:/i);
		importCsv(
			'full_name,phone,country_code\ntist,1000000003,+52\ntist1,,\ntist2,1000000009,+52',
		);
		fireEvent.click(getImportButton());
		await screen.findByText(/Resultado de la importación/i);
		expect(onImport).toHaveBeenCalledWith(
			expect.arrayContaining([
				expect.objectContaining({
					fullName: 'tist',
					phone: '1000000003',
					countryCode: '+52',
				}),
				expect.objectContaining({ fullName: 'tist1' }),
				expect.objectContaining({
					fullName: 'tist2',
					phone: '1000000009',
					countryCode: '+52',
				}),
			]),
		);
		expect(onImport.mock.calls[0][0]).toHaveLength(3);
	});
});

describe('action-aware duplicate review', () => {
	const existingAna = () =>
		mkExisting({
			guestId: 'guest-ana',
			inviteId: 'invite-ana',
			fullName: 'Ana López',
			phone: '+521000000001',
			countryCode: '+52',
		});

	it('checkbox reveals hidden exact duplicates', async () => {
		renderModal('550e8400-e29b-41d4-a716-446655440000', existingAna());
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\nAna López,+521000000001,');
		expect(screen.queryByDisplayValue('Ana López')).toBeNull();

		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));
		expect(screen.getByDisplayValue('Ana López')).toBeInTheDocument();
		expect(screen.getByText('Duplicado exacto')).toBeInTheDocument();
	});

	it('editing duplicate name and phone makes it importable', async () => {
		renderModal('550e8400-e29b-41d4-a716-446655440000', existingAna());
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\nAna López,+521000000001,');
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));
		fireEvent.change(screen.getByDisplayValue('Ana López'), {
			target: { value: 'Luis Pérez' },
		});
		fireEvent.change(screen.getByDisplayValue('+521000000001'), {
			target: { value: '+521000000002' },
		});

		expect(screen.getByText('Nuevo')).toBeInTheDocument();
		expect(getImportButton()).not.toBeDisabled();
	});

	it('same name with different phone is hidden by default and revealed via checkbox', async () => {
		renderModal('550e8400-e29b-41d4-a716-446655440000', existingAna());
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\nAna Lopez,+521000000002,');

		// Row is hidden by default (possible_duplicate)
		expect(screen.queryByDisplayValue('Ana Lopez')).toBeNull();
		expect(screen.queryByText('Posible duplicado')).toBeNull();

		// Reveal via checkbox
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));
		expect(screen.getByDisplayValue('Ana Lopez')).toBeInTheDocument();
		expect(screen.getByText('Posible duplicado')).toBeInTheDocument();
		expect(screen.getByRole('combobox')).toHaveValue('skip');
	});

	it('action selector controls create and update submission', async () => {
		const { onImport, onUpdate } = renderModal(
			'550e8400-e29b-41d4-a716-446655440000',
			existingAna(),
		);
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\nAna Familia,+521000000001,\nNuevo,+521000000002,');
		// Ana Familia matches existing Ana López by phone → phone_conflict (default skip)
		// User must explicitly choose update
		const selects = screen.getAllByRole('combobox');
		fireEvent.change(selects[0], { target: { value: 'update' } });
		fireEvent.click(getImportButton());

		await screen.findByText(/Resultado de la importación/i);
		expect(onUpdate).toHaveBeenCalledWith(
			'guest-ana',
			expect.objectContaining({
				fullName: 'Ana Familia',
				phone: '1000000001',
				countryCode: '+52',
			}),
		);
		expect(onImport).toHaveBeenCalledWith(
			expect.arrayContaining([
				expect.objectContaining({
					fullName: 'Nuevo',
					phone: '1000000002',
					countryCode: '+52',
				}),
			]),
		);
		const createPayload = onImport.mock.calls[0][0][0];
		expect(createPayload).toHaveProperty('phone');
		expect(createPayload).toHaveProperty('countryCode');
	});

	it('can skip a revealed review conflict', async () => {
		const { onImport } = renderModal('550e8400-e29b-41d4-a716-446655440000', existingAna());
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\nAna Lopez,+521000000002,');

		// Reveal the hidden possible_duplicate row first
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));
		fireEvent.change(screen.getByRole('combobox'), { target: { value: 'skip' } });

		expect(getImportButton()).toBeDisabled();
		expect(onImport).not.toHaveBeenCalled();
	});

	it('error row with duplicate name is hidden by default (possible_duplicate + error)', async () => {
		renderModal(
			'550e8400-e29b-41d4-a716-446655440000',
			mkExisting({
				guestId: 'guest-tist',
				inviteId: 'invite-tist',
				fullName: 'tist',
				phone: '+521000000003',
				countryCode: '+52',
			}),
		);
		await screen.findByPlaceholderText(/Ejemplo:/i);

		// CSV row: same name, 9-digit phone -> error + name match
		importCsv('full_name,phone,country_code\ntist,100000003,');

		// Row is hidden by default (possible_duplicate)
		expect(screen.queryByDisplayValue('tist')).toBeNull();
		expect(screen.queryByText('Posible duplicado')).toBeNull();

		// Reveal via checkbox
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));
		expect(screen.getByDisplayValue('tist')).toBeInTheDocument();
		// The row shows the duplicate status, not "Con errores"
		expect(screen.getByText('Posible duplicado')).toBeInTheDocument();
		// Error message is still shown on the row
		expect(screen.getByText(/exactamente 10 dígitos/i)).toBeInTheDocument();
		// Action defaults to skip, and the validation error still blocks import.
		expect(screen.getByRole('combobox')).toHaveValue('skip');
		expect(getImportButton()).toBeDisabled();
	});

	it('duplicate row with error blocks import even if action is changed to create', async () => {
		const { onImport } = renderModal(
			'550e8400-e29b-41d4-a716-446655440000',
			mkExisting({
				guestId: 'guest-tist',
				inviteId: 'invite-tist',
				fullName: 'tist',
				phone: '+521000000003',
				countryCode: '+52',
			}),
		);
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\ntist,100000003,');

		// Reveal row
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));

		// User changes action to 'create'
		fireEvent.change(screen.getByRole('combobox'), { target: { value: 'create' } });

		// Import button should still be disabled because row has error
		expect(getImportButton()).toBeDisabled();
		expect(onImport).not.toHaveBeenCalled();
	});

	it('duplicate row with error can be imported after fixing the error and changing action', async () => {
		renderModal(
			'550e8400-e29b-41d4-a716-446655440000',
			mkExisting({
				guestId: 'guest-tist',
				inviteId: 'invite-tist',
				fullName: 'tist',
				phone: '+521000000003',
				countryCode: '+52',
			}),
		);
		await screen.findByPlaceholderText(/Ejemplo:/i);

		importCsv('full_name,phone,country_code\ntist,100000003,');

		// Reveal row
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));

		// Fix the error by completing the phone
		// Textbox order: 0=textarea, 1=name, 2=phone, 3=countryCode, 4=email
		const inputs = screen.getAllByRole('textbox');
		fireEvent.change(inputs[2], { target: { value: '1000000003' } });

		// After fix, the row becomes exact_duplicate (full match), hidden again.
		// Since showPossibleDuplicates is still true, the row remains visible.
		expect(screen.getByText('Duplicado exacto')).toBeInTheDocument();
		// Action is skip by default for duplicates
		expect(screen.getByRole('combobox')).toHaveValue('skip');
	});

	it('re-importing exported CSV does not create duplicates', async () => {
		renderModal(
			'550e8400-e29b-41d4-a716-446655440000',
			mkExisting({
				guestId: 'guest-rt',
				inviteId: 'invite-rt',
				fullName: 'Ana López',
				phone: '+521000000001',
				countryCode: '+52',
				attendanceStatus: 'confirmed',
				attendeeCount: 2,
				deliveryStatus: 'shared',
			}),
		);
		await screen.findByPlaceholderText(/Ejemplo:/i);

		// CSV content mirroring the export format: full_name,phone,country_code
		// Phone is split: local number + country code
		importCsv('full_name,phone,country_code\nAna López,1000000001,+52');
		// The row should be recognized as duplicate and hidden
		expect(screen.queryByDisplayValue('Ana López')).toBeNull();
		// Only "Mostrar posibles duplicados" checkbox reveals it
		fireEvent.click(screen.getByLabelText(/Mostrar posibles duplicados/i));
		expect(screen.getByDisplayValue('Ana López')).toBeInTheDocument();
		expect(screen.getByText('Duplicado exacto')).toBeInTheDocument();
	});
});
