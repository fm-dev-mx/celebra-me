import { useCallback, useEffect, useRef, useState } from 'react';
import type { QuickSaleRecord, SalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import LeadCardNotice, {
	leadCardText,
	pendingLeadCard,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import PastSalesImport from '@/components/dashboard/sales/PastSalesImport';
import QuickSaleForm from '@/components/dashboard/sales/QuickSaleForm';
import QuickSaleList from '@/components/dashboard/sales/QuickSaleList';
import SalesSummaryPanel from '@/components/dashboard/sales/SalesSummaryPanel';
import {
	loadInvitationsForSale,
	loadRecentSales,
	type InvitationForSale,
} from '@/components/dashboard/sales/quick-sale-api';
import { todayInCommercialZone } from '@/components/dashboard/sales/quick-sale-form';

interface SalesData {
	sales: QuickSaleRecord[];
	summary: SalesSummary;
}

function presetInvitationId(): string | null {
	return new URLSearchParams(window.location.search).get('invitacion');
}

export default function QuickSaleWorkspace() {
	const [today] = useState(() => todayInCommercialZone());
	const [data, setData] = useState<SalesData | null>(null);
	const [invitations, setInvitations] = useState<InvitationForSale[] | null>(null);
	const [preset, setPreset] = useState<string | null>(null);
	const [error, setError] = useState('');
	const [notice, setNotice] = useState('');
	const [failedCard, setFailedCard] = useState<LeadCardOutcome | null>(null);
	const [formKey, setFormKey] = useState(0);
	const generation = useRef(0);

	const reload = useCallback(async () => {
		const current = ++generation.current;
		try {
			const [sales, available] = await Promise.all([
				loadRecentSales(),
				loadInvitationsForSale(),
			]);
			if (current !== generation.current) return;
			setData(sales);
			setInvitations(available);
			setError('');
		} catch (caught) {
			if (current !== generation.current) return;
			setError(
				caught instanceof Error && caught.message
					? caught.message
					: 'No se pudieron cargar las ventas.',
			);
		}
	}, []);

	useEffect(() => {
		setPreset(presetInvitationId());
		void reload();
	}, [reload]);

	function handleChanged(text: string, outcome?: LeadCardOutcome) {
		setNotice([text, leadCardText(outcome?.leadCard)].filter(Boolean).join(' '));
		setFailedCard((current) => pendingLeadCard(current, outcome));
		void reload();
	}

	return (
		<div className="quick-sales" data-ready={invitations ? 'true' : 'false'}>
			{error ? (
				<div className="quick-sales__error" role="alert">
					<p>{error}</p>
					<button type="button" className="btn-secondary" onClick={() => void reload()}>
						Reintentar
					</button>
				</div>
			) : null}

			<section className="quick-sales__card" aria-labelledby="quick-sale-form-title">
				<h3 id="quick-sale-form-title">Registrar venta</h3>
				{invitations ? (
					<QuickSaleForm
						key={formKey}
						today={today}
						invitations={invitations}
						initialInvitationId={formKey === 0 ? preset : null}
						onSaved={(text, outcome) => {
							setFormKey((value) => value + 1);
							handleChanged(text, outcome);
						}}
					/>
				) : (
					!error && <p className="quick-sale-list__empty">Cargando…</p>
				)}
			</section>

			{notice ? (
				<p className="quick-sales__notice" role="status">
					{notice}
				</p>
			) : null}
			<LeadCardNotice outcome={failedCard} />

			<details className="quick-sales__card">
				<summary>
					<h3 id="past-sales-title">Cargar ventas pasadas desde una hoja</h3>
				</summary>
				<PastSalesImport onLoaded={handleChanged} />
			</details>

			<section className="quick-sales__card" aria-labelledby="sales-summary-title">
				<h3 id="sales-summary-title">Resumen del mes</h3>
				{data ? <SalesSummaryPanel summary={data.summary} /> : null}
			</section>

			<section className="quick-sales__card" aria-labelledby="quick-sale-list-title">
				<h3 id="quick-sale-list-title">Ventas recientes</h3>
				<p className="quick-sales__lead">
					Para filtrar por etapa o saldo y ver el cliente con sus pagos, use{' '}
					<a href="/dashboard/pedidos">Pedidos</a>.
				</p>
				{data ? (
					<QuickSaleList sales={data.sales} today={today} onChanged={handleChanged} />
				) : null}
			</section>
		</div>
	);
}
