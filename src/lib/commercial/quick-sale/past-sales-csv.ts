/**
 * Past-sales sheet: CSV reading and writing, row validation and the load plan. Pure logic, no I/O,
 * so the command in `import-past-sales.ts` and its tests share it.
 */
import { createHash } from 'node:crypto';
import type { RegisterQuickSaleInput } from './quick-sale.service';
import {
	QUICK_SALE_PACKAGES,
	RETIRED_QUICK_SALE_PACKAGES,
	SALE_SOURCES,
	SALE_SOURCE_LABELS,
	type SaleSource,
} from './sale-sources';

const PAST_SALES_COLUMNS = [
	'slug',
	'tipo_evento',
	'cliente',
	'fecha_evento',
	'paquete',
	'precio',
	'anticipo',
	'fecha_venta',
	'origen',
	'notas',
] as const;

type PastSalesColumn = (typeof PAST_SALES_COLUMNS)[number];
export type PastSalesRow = Record<PastSalesColumn, string>;

/** The invitation fields the plan needs; `listInvitationsForSale` provides them. */
export interface PlanInvitation {
	id: string;
	slug: string | null;
	eventType: string;
	clientEmail: string | null;
	clientWhatsapp: string | null;
	order: { id: string; orderNumber: string } | null;
}

/** A sale an earlier run created, found by the invitation's key; a cancelled one keeps it. */
export interface LoadedSale {
	orderId: string;
	status: string;
	amountPaid: number;
}

export type PlannedRow = { line: number; key: string } & (
	| { action: 'load'; input: RegisterQuickSaleInput }
	| { action: 'pending'; reason: string }
	| { action: 'cancelled'; reason: string }
	| { action: 'pay'; orderId: string; amount: number; paidAt: string; idempotencyKey: string }
	| { action: 'has-sale'; orderId: string; orderNumber: string; amountPaid: number }
	| { action: 'error'; reason: string }
);

function parseRecords(text: string, delimiter: string): string[][] {
	const records: string[][] = [];
	let record: string[] = [];
	let field = '';
	let quoted = false;
	for (let index = 0; index < text.length; index += 1) {
		const char = text[index];
		if (quoted) {
			if (char !== '"') field += char;
			else if (text[index + 1] === '"') {
				field += '"';
				index += 1;
			} else quoted = false;
		} else if (char === '"') quoted = true;
		else if (char === delimiter) {
			record.push(field);
			field = '';
		} else if (char === '\n') {
			record.push(field);
			records.push(record);
			record = [];
			field = '';
		} else if (char !== '\r') field += char;
	}
	if (quoted) throw new Error('El CSV tiene unas comillas sin cerrar.');
	if (field !== '' || record.length > 0) records.push([...record, field]);
	return records;
}

/** Reads the sheet as Excel or a text editor saves it: optional BOM, comma or semicolon. */
export function parsePastSalesCsv(text: string): PastSalesRow[] {
	const body = text.replace(/^\uFEFF/, '');
	if (body.includes('\uFFFD')) {
		throw new Error('El archivo no está en UTF-8. Guárdelo como «CSV UTF-8».');
	}
	const headerLine = body.split('\n', 1)[0] ?? '';
	const delimiter = headerLine.includes(';') && !headerLine.includes(',') ? ';' : ',';
	const [header = [], ...records] = parseRecords(body, delimiter);
	const names = header.map((name) => name.trim().toLowerCase());
	const missing = PAST_SALES_COLUMNS.filter((column) => !names.includes(column));
	if (missing.length > 0) throw new Error(`Faltan columnas: ${missing.join(', ')}.`);

	return records.map((record) => {
		const row = {} as PastSalesRow;
		for (const column of PAST_SALES_COLUMNS) {
			row[column] = (record[names.indexOf(column)] ?? '').trim();
		}
		return row;
	});
}

function csvCell(value: string): string {
	// A leading =, +, - or @ would run as a formula in a spreadsheet.
	const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
	return /[",;\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The BOM makes Excel read the accents. */
export function formatPastSalesCsv(rows: PastSalesRow[]): string {
	const lines = [
		PAST_SALES_COLUMNS.join(','),
		...rows.map((row) => PAST_SALES_COLUMNS.map((column) => csvCell(row[column])).join(',')),
	];
	return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** `1899`, `$1,899.00` or empty (0). Null when the text is not an amount. */
function parseAmount(value: string): number | null {
	const plain = value.replace(/[$\s]/g, '');
	if (plain === '') return 0;
	if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(plain)) return null;
	return Number(plain.replace(/,/g, ''));
}

/** `YYYY-MM-DD`, or `DD/MM/YYYY` as Excel rewrites it in Mexico. Null when it is not a real day. */
function parseDay(value: string): string | null {
	const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
	if (!iso && !local) return null;
	const [year, month, day] = iso
		? [iso[1], iso[2], iso[3]]
		: [local![3], local![2].padStart(2, '0'), local![1].padStart(2, '0')];
	const result = `${year}-${month}-${day}`;
	const date = new Date(`${result}T12:00:00.000Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(result) ? result : null;
}

function findPackageId(value: string): string | null {
	if (value === '') return 'custom';
	const wanted = value.toLowerCase();
	// Past sales may name a retired package, so both lists resolve here.
	const found = [...QUICK_SALE_PACKAGES, ...RETIRED_QUICK_SALE_PACKAGES].find(
		(pkg) => pkg.id.toLowerCase() === wanted || pkg.name.toLowerCase() === wanted,
	);
	return found?.id ?? null;
}

function findSaleSource(value: string): SaleSource | null {
	if (value === '') return 'unknown';
	const wanted = value.toLowerCase();
	return (
		SALE_SOURCES.find(
			(source) => source === wanted || SALE_SOURCE_LABELS[source].toLowerCase() === wanted,
		) ?? null
	);
}

/** The same invitation always gets the same key, so a repeated run cannot sell it twice. */
export function pastSaleKey(invitationId: string): string {
	const hex = createHash('sha256').update(`past-sale:${invitationId}`).digest('hex');
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		`4${hex.slice(13, 16)}`,
		`8${hex.slice(17, 20)}`,
		hex.slice(20, 32),
	].join('-');
}

function rowKey(eventType: string, slug: string): string {
	return `${eventType}/${slug}`;
}

const CANCELLED_REASON =
	'Ya tuvo una venta cargada que se canceló; si vuelve a venderse, regístrela en el panel.';

/** A row whose invitation has a sale: only a payment an earlier run could not record is added. */
function planSoldRow(
	row: PastSalesRow,
	amountPaid: number,
	sold: {
		order: NonNullable<PlanInvitation['order']>;
		earlier: LoadedSale | undefined;
		idempotencyKey: string;
		today: string;
	},
) {
	const { order, earlier, idempotencyKey, today } = sold;
	const paidAt = parseDay(row.fecha_venta);
	const unpaid =
		earlier?.orderId === order.id && earlier.status === 'confirmed' && earlier.amountPaid === 0;
	if (unpaid && amountPaid > 0 && paidAt && paidAt <= today) {
		return {
			action: 'pay' as const,
			orderId: order.id,
			amount: amountPaid,
			paidAt,
			// The key `registerQuickSale` uses, so the payment cannot be recorded twice.
			idempotencyKey: `${idempotencyKey}:payment`,
		};
	}
	return {
		action: 'has-sale' as const,
		orderId: order.id,
		orderNumber: order.orderNumber,
		amountPaid,
	};
}

/**
 * Decides what each row does. A row without `fecha_venta` is left for later. A row whose invitation
 * already has a sale, or had one that was cancelled, is never loaded again; the only thing a repeated
 * run adds is the payment an earlier run could not record. Empty rows are ignored. `loaded` maps
 * `pastSaleKey` to the sale holding it.
 */
export function planPastSales(
	rows: PastSalesRow[],
	invitations: PlanInvitation[],
	today: string,
	loaded: ReadonlyMap<string, LoadedSale> = new Map(),
): PlannedRow[] {
	const byKey = new Map(
		invitations.map((item) => [rowKey(item.eventType, item.slug ?? ''), item] as const),
	);
	const seen = new Set<string>();

	const planRow = (row: PastSalesRow, index: number): PlannedRow => {
		const base = { line: index + 2, key: rowKey(row.tipo_evento, row.slug) };
		const fail = (reason: string): PlannedRow => ({ ...base, action: 'error', reason });

		if (seen.has(base.key)) return fail('La invitación está repetida en la hoja.');
		seen.add(base.key);

		if (row.fecha_venta === '') {
			const started = row.precio !== '' || row.anticipo !== '';
			return {
				...base,
				action: 'pending',
				reason: started ? 'Tiene montos, pero falta fecha_venta.' : 'Sin fecha_venta.',
			};
		}

		const invitation = byKey.get(base.key);
		if (!invitation) return fail('No hay una invitación activa con ese tipo_evento y slug.');

		const amountPaid = parseAmount(row.anticipo);
		if (amountPaid === null) return fail('anticipo no es un monto.');
		const idempotencyKey = pastSaleKey(invitation.id);
		const earlier = loaded.get(idempotencyKey);
		if (invitation.order) {
			const sold = { order: invitation.order, earlier, idempotencyKey, today };
			return { ...base, ...planSoldRow(row, amountPaid, sold) };
		}
		if (earlier) return { ...base, action: 'cancelled', reason: CANCELLED_REASON };

		const chargedAmount = parseAmount(row.precio);
		if (chargedAmount === null) return fail('precio no es un monto.');
		if (amountPaid > chargedAmount) return fail('anticipo es mayor que precio.');
		const soldAt = parseDay(row.fecha_venta);
		if (!soldAt) return fail('fecha_venta debe ser AAAA-MM-DD o DD/MM/AAAA.');
		if (soldAt > today) return fail('fecha_venta es posterior a hoy.');
		const packageId = findPackageId(row.paquete);
		if (!packageId) {
			const names = QUICK_SALE_PACKAGES.map((pkg) => pkg.id).join(', ');
			return fail(`paquete no existe; use uno de: ${names}.`);
		}
		const saleSource = findSaleSource(row.origen);
		if (!saleSource) return fail(`origen no existe; use uno de: ${SALE_SOURCES.join(', ')}.`);
		if (row.cliente.length < 2) return fail('Falta el nombre en cliente.');

		return {
			...base,
			action: 'load',
			input: {
				invitationId: invitation.id,
				customerName: row.cliente,
				customerEmail: invitation.clientEmail || undefined,
				customerPhone: invitation.clientWhatsapp || undefined,
				eventType: invitation.eventType,
				packageId,
				chargedAmount,
				amountPaid,
				soldAt,
				saleSource,
				isRetroactive: true,
				idempotencyKey,
			},
		};
	};

	return rows.flatMap((row, index) =>
		PAST_SALES_COLUMNS.every((column) => row[column] === '') ? [] : [planRow(row, index)],
	);
}
