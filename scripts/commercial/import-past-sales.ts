/**
 * Past sales in one batch.
 *
 *   pnpm sales:past -- --template <file>           write the sheet of invitations without a sale
 *   pnpm sales:past -- --file <file>               validate and show the plan (dry run)
 *   pnpm sales:past -- --file <file> --apply       record the sales
 *
 * `--target local` (default) or `--target preview`. Production is not a target: its sales are
 * recorded through the deployed dashboard. The sheet holds client data, so keep it out of Git.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import {
	addQuickSalePayment,
	listInvitationsForSale,
	listQuickSales,
	registerQuickSale,
	todayInCommercialZone,
} from '../../src/lib/commercial/quick-sale/quick-sale.service';
import { supabaseRestRequest } from '../../src/lib/server/supabase';
import { getPreviewServiceRoleKey, getPreviewSupabaseUrl } from '../db/preview-sync-guards';
import { PREVIEW_SUPABASE_PROJECT_REF } from '../playwright/preview-environment';
import { resolveLocalEnv } from '../provision/local-provision-env';
import { verifyPreviewWriteAuthorization } from '../provision/preview-write-auth';
import {
	formatPastSalesCsv,
	parsePastSalesCsv,
	pastSaleKey,
	planPastSales,
	type LoadedSale,
} from './past-sales-csv';

type Target = 'local' | 'preview';

/** Points the server modules at the chosen database. */
function useTarget(target: Target): void {
	if (target === 'local') {
		const local = resolveLocalEnv();
		process.env.SUPABASE_URL = local.apiUrl;
		process.env.SUPABASE_SERVICE_ROLE_KEY = local.serviceRoleKey;
		return;
	}
	const url = getPreviewSupabaseUrl();
	if (new URL(url).hostname !== `${PREVIEW_SUPABASE_PROJECT_REF}.supabase.co`) {
		throw new Error('La URL de Preview no es la del proyecto Preview. No se hace nada.');
	}
	process.env.SUPABASE_URL = url;
	process.env.SUPABASE_SERVICE_ROLE_KEY = getPreviewServiceRoleKey();
}

async function authorizePreviewApply(): Promise<void> {
	const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
	verifyPreviewWriteAuthorization({
		slug: 'past-sales',
		targets: ['preview'],
		apply: true,
		isInteractive: interactive,
		operation: 'apply',
	});
	if (!interactive) return;
	const prompt = createInterface({ input: process.stdin, output: process.stdout });
	const answer = await prompt.question('Escriba YES para registrar las ventas en Preview: ');
	prompt.close();
	if (answer.trim() !== 'YES') throw new Error('Cancelado.');
}

async function writeTemplate(file: string): Promise<void> {
	const [invitations, events] = await Promise.all([
		listInvitationsForSale(),
		supabaseRestRequest<{ invitation_project_id: string | null; event_date: string | null }[]>({
			pathWithQuery: 'events?select=invitation_project_id,event_date&deleted_at=is.null',
			useServiceRole: true,
		}),
	]);
	const dates = new Map(events.map((event) => [event.invitation_project_id, event.event_date]));
	const rows = invitations
		.filter((item) => !item.order && item.slug)
		.map((item) => ({
			slug: item.slug!,
			tipo_evento: item.eventType,
			cliente: item.clientName ?? '',
			fecha_evento: dates.get(item.id)?.slice(0, 10) ?? '',
			paquete: '',
			precio: '',
			anticipo: '',
			fecha_venta: '',
			origen: '',
			notas: item.title,
		}))
		.sort((a, b) => a.fecha_evento.localeCompare(b.fecha_evento));

	fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
	// `wx` refuses to overwrite a sheet that may already be filled in.
	fs.writeFileSync(file, formatPastSalesCsv(rows), { encoding: 'utf8', flag: 'wx' });
	console.log(`Hoja creada con ${rows.length} invitaciones sin venta: ${path.resolve(file)}`);
}

/** The dashboard records the actor of each sale; without `--actor` it is the only super admin. */
async function resolveActor(actor: string | undefined): Promise<string> {
	if (actor) return actor;
	const admins = await supabaseRestRequest<{ user_id: string }[]>({
		pathWithQuery: 'app_user_roles?role=eq.super_admin&select=user_id&limit=2',
		useServiceRole: true,
	});
	if (admins.length !== 1) throw new Error('Indique el usuario que registra con --actor <uuid>.');
	return admins[0].user_id;
}

/** Sales an earlier run created, cancelled ones included. */
async function findLoadedSales(invitationIds: string[]): Promise<Map<string, LoadedSale>> {
	if (invitationIds.length === 0) return new Map();
	const orders = await supabaseRestRequest<
		{ id: string; status: string; amount_paid: number | null; idempotency_key: string }[]
	>({
		pathWithQuery: `sales_orders?idempotency_key=in.(${invitationIds.map(pastSaleKey).join(',')})&select=id,status,amount_paid,idempotency_key`,
		useServiceRole: true,
	});
	return new Map(
		orders.map((order) => [
			order.idempotency_key,
			{ orderId: order.id, status: order.status, amountPaid: Number(order.amount_paid ?? 0) },
		]),
	);
}

async function loadSales(file: string, apply: boolean, actor: string | undefined): Promise<void> {
	const rows = parsePastSalesCsv(fs.readFileSync(file, 'utf8'));
	const invitations = await listInvitationsForSale();
	const loaded = await findLoadedSales(invitations.map((item) => item.id));
	const plan = planPastSales(rows, invitations, todayInCommercialZone(), loaded);

	const sales = plan.some((row) => row.action === 'has-sale') ? await listQuickSales() : [];
	for (const row of plan) {
		const prefix = `línea ${row.line} · ${row.key}:`;
		if (row.action === 'load') {
			const { chargedAmount, amountPaid, soldAt, packageId } = row.input;
			console.log(
				`${prefix} registrar ${packageId}, precio ${chargedAmount}, cobrado ${amountPaid}, ${soldAt}`,
			);
		} else if (row.action === 'pay') {
			console.log(`${prefix} registrar el pago que faltaba: ${row.amount}, ${row.paidAt}`);
		} else if (row.action === 'has-sale') {
			const paid = sales.find((sale) => sale.id === row.orderId)?.amountPaid;
			const differs =
				paid !== undefined && paid !== row.amountPaid
					? ` Cobrado en la venta ${paid}, en la hoja ${row.amountPaid}: revise en el panel.`
					: '';
			console.log(`${prefix} ya tiene la venta ${row.orderNumber}.${differs}`);
		} else {
			const labels = { error: 'ERROR', pending: 'pendiente', cancelled: 'omitida' };
			console.log(`${prefix} ${labels[row.action]}. ${row.reason}`);
		}
	}

	const count = (action: string) => plan.filter((row) => row.action === action).length;
	console.log(
		`\nPor registrar: ${count('load')} · pagos faltantes: ${count('pay')} · ` +
			`pendientes: ${count('pending')} · con venta: ${count('has-sale')} · ` +
			`canceladas: ${count('cancelled')} · con error: ${count('error')}`,
	);
	if (count('error') > 0) {
		throw new Error('Corrija las filas con error. No se registró ninguna venta.');
	}
	if (!apply) {
		console.log('Ensayo: no se registró nada. Repita con --apply para registrar.');
		return;
	}
	if (count('load') + count('pay') === 0) return;

	const actorId = await resolveActor(actor);
	let done = 0;
	for (const row of plan) {
		if (row.action !== 'load' && row.action !== 'pay') continue;
		try {
			if (row.action === 'pay') {
				const { orderId, amount, paidAt, idempotencyKey } = row;
				await addQuickSalePayment(orderId, { amount, paidAt, idempotencyKey }, { actorId });
				console.log(`línea ${row.line} · ${row.key}: pago registrado`);
			} else {
				const { orderNumber } = await registerQuickSale(row.input, { actorId });
				console.log(`línea ${row.line} · ${row.key}: venta ${orderNumber}`);
			}
			done += 1;
		} catch (error) {
			console.error(
				`línea ${row.line} · ${row.key}: falló. Filas completas antes: ${done}. ` +
					'Esta pudo quedar sin pago: repita el ensayo para verlo.',
			);
			throw error;
		}
	}
	console.log(`Filas registradas: ${done}.`);
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		args: process.argv.slice(2).filter((arg) => arg !== '--'),
		options: {
			file: { type: 'string' },
			template: { type: 'string' },
			target: { type: 'string', default: 'local' },
			apply: { type: 'boolean', default: false },
			actor: { type: 'string' },
		},
	});
	const { file, template, target, apply, actor } = values;
	if (target !== 'local' && target !== 'preview') {
		throw new Error('--target admite local o preview. Producción se registra en el panel.');
	}
	if (Boolean(file) === Boolean(template)) {
		throw new Error('Use --template <archivo> o --file <archivo>.');
	}

	useTarget(target);
	if (template) return writeTemplate(template);
	if (apply && target === 'preview') await authorizePreviewApply();
	await loadSales(file!, apply, actor);
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
