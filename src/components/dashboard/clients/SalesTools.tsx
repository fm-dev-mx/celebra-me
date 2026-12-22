import { useCallback, useEffect, useState } from 'react';
import ChatCapture from '@/components/dashboard/clients/ChatCapture';
import { Disclosure } from '@/components/dashboard/clients/ClientRecords';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import DemoFollowupForm from '@/components/dashboard/commercial/DemoFollowupForm';
import InvitationDataInbox, {
	useInvitationDataInbox,
} from '@/components/dashboard/commercial/InvitationDataInbox';
import {
	AdCodesSection,
	ChatLeadForm,
} from '@/components/dashboard/commercial/LeadRecordsWorkspace';
import QuoteReminders from '@/components/dashboard/commercial/QuoteReminders';
import { OrdersAgenda, OrdersStageBoard } from '@/components/dashboard/orders/OrdersFollowUp';
import { API, getData } from '@/components/dashboard/orders/orders-api';
import PastSalesImport from '@/components/dashboard/sales/PastSalesImport';
import { loadRecentSales } from '@/components/dashboard/sales/quick-sale-api';
import { todayInCommercialZone } from '@/components/dashboard/sales/quick-sale-form';
import SalesSummaryPanel from '@/components/dashboard/sales/SalesSummaryPanel';
import { clientHref, type OrderWork } from '@/lib/commercial/client-view';
import { commercialViewPath } from '@/lib/commercial/commercial-views';
import type { LeadAdCode, LeadRecord } from '@/lib/commercial/lead-record.service';
import type { FollowUpOrder } from '@/lib/commercial/order-follow-up';
import type { SalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import type { DemoInventoryItem } from '@/lib/tracking/demo-conversion-report';

const LOAD_FAILED = 'No se pudo cargar. Intente de nuevo.';

function Failure({ onRetry }: { onRetry: () => void }) {
	return (
		<div role="alert" className="clients__error">
			<p>{LOAD_FAILED}</p>
			<button type="button" className="btn-secondary" onClick={onRetry}>
				Reintentar
			</button>
		</div>
	);
}

function MonthSummary() {
	const [summary, setSummary] = useState<SalesSummary | null>(null);
	const [failed, setFailed] = useState(false);
	const load = useCallback(() => {
		setFailed(false);
		loadRecentSales(api).then(
			(recent) => setSummary(recent.summary),
			() => setFailed(true),
		);
	}, []);
	useEffect(load, [load]);
	if (failed) return <Failure onRetry={load} />;
	return summary ? <SalesSummaryPanel summary={summary} /> : <p role="status">Cargando…</p>;
}

interface OrderPage {
	items: FollowUpOrder[];
	nextOffset: number | null;
}

/** The orders with an event in the chosen days: by date, and by stage. */
function UpcomingEvents() {
	const [today] = useState(() => todayInCommercialZone());
	const [from, setFrom] = useState(today);
	const [to, setTo] = useState('');
	const [page, setPage] = useState<OrderPage | null>(null);
	const [failed, setFailed] = useState(false);

	const read = useCallback(
		(offset: number) => {
			const params = new URLSearchParams({ view: 'orders', offset: String(offset) });
			if (from) params.set('eventFrom', from);
			if (to) params.set('eventTo', to);
			return getData<OrderPage>(`${API}/orders?${params}`, api);
		},
		[from, to],
	);
	const load = useCallback(() => {
		let current = true;
		setPage(null);
		setFailed(false);
		read(0).then(
			(first) => current && setPage(first),
			() => current && setFailed(true),
		);
		return () => {
			current = false;
		};
	}, [read]);
	useEffect(load, [load]);

	const loadMore = (shown: OrderPage) => {
		if (shown.nextOffset === null) return;
		read(shown.nextOffset).then(
			(next) =>
				// Another range may have been chosen while this page was on its way.
				setPage((current) =>
					current === shown
						? { ...next, items: [...shown.items, ...next.items] }
						: current,
				),
			() => setFailed(true),
		);
	};

	return (
		<div className="clients__options">
			<Field id="events-from" label="Desde">
				{(control) => (
					<input
						{...control}
						type="date"
						value={from}
						onChange={(event) => setFrom(event.target.value)}
					/>
				)}
			</Field>
			<Field id="events-to" label="Hasta (opcional)">
				{(control) => (
					<input
						{...control}
						type="date"
						value={to}
						onChange={(event) => setTo(event.target.value)}
					/>
				)}
			</Field>
			{failed && <Failure onRetry={() => void load()} />}
			{!page && !failed && <p role="status">Cargando…</p>}
			{page && (
				<>
					<OrdersAgenda orders={page.items} today={today} hrefOf={clientHref} />
					<OrdersStageBoard orders={page.items} today={today} hrefOf={clientHref} />
					{page.nextOffset !== null && (
						<button
							type="button"
							className="btn-secondary"
							onClick={() => loadMore(page)}
						>
							Cargar más pedidos
						</button>
					)}
				</>
			)}
		</div>
	);
}

/** Prospects that wrote from an ad, and the codes that tell the ads apart. */
function AdLeads({ onChanged }: { onChanged: () => void }) {
	const [adCodes, setAdCodes] = useState<LeadAdCode[] | null>(null);
	const [failed, setFailed] = useState(false);
	const [created, setCreated] = useState<LeadRecord | null>(null);
	const load = useCallback(() => {
		setFailed(false);
		getData<LeadAdCode[]>(`${API}/lead-ad-codes`, api).then(setAdCodes, () => setFailed(true));
	}, []);
	useEffect(load, [load]);
	if (failed) return <Failure onRetry={load} />;
	if (!adCodes) return <p role="status">Cargando…</p>;
	return (
		<div className="clients__options">
			{created && (
				<p role="status" className="clients__notice">
					Ficha {created.leadCode} creada. Use este folio en el chat.{' '}
					<a href={clientHref(created.leadCode)}>Abrir su ficha</a>
				</p>
			)}
			<ChatLeadForm
				adCodes={adCodes.filter((code) => code.active)}
				onCreated={(record) => {
					setCreated(record);
					onChanged();
				}}
			/>
			<AdCodesSection adCodes={adCodes} onSaved={load} />
		</div>
	);
}

function PastSales({ onChanged }: { onChanged: () => void }) {
	const [notice, setNotice] = useState('');
	return (
		<>
			{notice && (
				<p role="status" className="clients__notice">
					{notice}
				</p>
			)}
			<PastSalesImport
				onLoaded={(text) => {
					setNotice(text);
					onChanged();
				}}
			/>
		</>
	);
}

/** Forms the clients sent or changed. Opening one shows its order with the data to review. */
export function DataToReview({
	onOpenWork,
}: {
	onOpenWork: (reference: string, kind: OrderWork, orderId: string) => void;
}) {
	const { items } = useInvitationDataInbox();
	if (!items.length) return null;
	return (
		<div className="clients__wide">
			<InvitationDataInbox
				items={items}
				onOpen={(item) => onOpenWork(item.orderNumber, 'datos', item.orderId)}
			/>
		</div>
	);
}

const OLD_VIEWS = [
	['Pedidos', '/dashboard/pedidos'],
	['Ventas anteriores', '/dashboard/ventas'],
	['Fichas', '/dashboard/fichas'],
	['Comercial: ventas', commercialViewPath('ventas')],
] as const;

interface Props {
	demoInventory: DemoInventoryItem[] | null;
	onChanged: () => void;
}

/** What is not about one client. Each tool is loaded when it is opened. */
export default function SalesTools({ demoInventory, onChanged }: Props) {
	return (
		<section className="clients__wide clients__tools" aria-labelledby="sales-tools-title">
			<h3 id="sales-tools-title">Herramientas</h3>
			<Disclosure title="Resumen del mes">
				<MonthSummary />
			</Disclosure>
			<Disclosure title="Próximos eventos y etapas">
				<UpcomingEvents />
			</Disclosure>
			<Disclosure title="Cotizaciones sin respuesta">
				<QuoteReminders onPrepared={onChanged} />
			</Disclosure>
			<Disclosure title="Registrar un chat">
				<ChatCapture onChanged={onChanged} />
			</Disclosure>
			<Disclosure title="Prospectos y códigos de anuncios">
				<AdLeads onChanged={onChanged} />
			</Disclosure>
			<Disclosure title="Seguimiento de demos">
				{demoInventory ? (
					<DemoFollowupForm inventory={demoInventory} />
				) : (
					<p role="status">
						El seguimiento por demo no está disponible en este momento. Actualice la
						página para intentarlo de nuevo.
					</p>
				)}
			</Disclosure>
			<Disclosure title="Importar ventas pasadas">
				<PastSales onChanged={onChanged} />
			</Disclosure>
			<Disclosure title="Archivo de clientes para Meta">
				<p>Clientes con permiso de publicidad, listos para subir como audiencia.</p>
				<a className="btn-secondary" href={`${API}/customers?export=meta-csv`} download>
					Descargar archivo (CSV)
				</a>
			</Disclosure>
			<Disclosure title="Vistas anteriores">
				<p>Siguen aquí mientras se prueba esta pantalla. Los datos son los mismos.</p>
				<ul className="clients__row">
					{OLD_VIEWS.map(([label, href]) => (
						<li key={href}>
							<a className="btn-secondary" href={href}>
								{label}
							</a>
						</li>
					))}
				</ul>
			</Disclosure>
		</section>
	);
}
