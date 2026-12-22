import React, { useEffect, useRef, useState } from 'react';
import DemoFollowupForm from '@/components/dashboard/commercial/DemoFollowupForm';
import type { DemoInventoryItem } from '@/lib/tracking/demo-conversion-report';

import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';
import LeadCardNotice, {
	pendingLeadCard,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import CrmTimeline from '@/components/dashboard/commercial/CrmTimeline';
import QuoteReminders from '@/components/dashboard/commercial/QuoteReminders';
import InvitationDataInbox, {
	type InvitationDataInboxItem,
	useInvitationDataInbox,
} from '@/components/dashboard/commercial/InvitationDataInbox';
import CustomerOrdersBox, {
	type SalesOrder,
} from '@/components/dashboard/commercial/CustomerOrdersBox';
import {
	LeadCandidatesList,
	buildSyntheticCustomer,
} from '@/components/dashboard/commercial/LeadCandidatesList';
import type { Customer, LeadCandidate } from '@/lib/commercial/customer.types';
import {
	CustomerCommercialSummary,
	EmptyCommercialDetail,
	ProspectCommercialDetail,
} from '@/components/dashboard/commercial/SalesWorkspaceDetails';
import type { CrmTimelineEntry } from '@/lib/commercial/crm-timeline.service';
import { dashboardApi } from '@/lib/dashboard/api-client';
import {
	CustomerOriginFields,
	CustomerReferralPanel,
	EMPTY_CUSTOMER_ORIGIN,
	buildCustomerOriginPayload,
} from '@/components/dashboard/commercial/ReferralFields';
import { labelLeadStage } from '@/lib/commercial/lead-record';
import { labelCommercialEventType, labelLeadChannel } from '@/lib/tracking/commercial-presentation';

interface ReconciliationResult {
	byLeadCode?: LeadCandidate | null;
	byPhone: LeadCandidate[];
	byEmail: LeadCandidate[];
	recentContext: LeadCandidate[];
}

interface SalesWorkspaceProps {
	initialLeads: LeadCandidate[];
	/** Null when the demo follow-up could not be read. */
	demoInventory?: DemoInventoryItem[] | null;
}

function getSuggestedAction(lead: LeadCandidate): string {
	if (!lead.customerId) return 'Vincular o crear cliente';
	if (lead.stage === 'new') return 'Contactar y calificar';
	if (lead.stage === 'qualified') return 'Preparar cotización';
	return 'Revisar historial comercial';
}

function getCustomerSuggestedAction(orders: SalesOrder[]): string {
	if (orders.length === 0) return 'Crear la primera orden';
	if (orders.some((order) => order.status === 'quoted' || order.status === 'confirmed')) {
		return 'Registrar anticipo o actualizar la cotización';
	}
	if (orders.some((order) => order.totalAmount > order.amountPaid)) {
		return 'Dar seguimiento al saldo pendiente';
	}
	return 'Revisar la actividad comercial';
}

function DemoFollowupSection({ inventory }: { inventory: DemoInventoryItem[] | null }) {
	if (inventory === null)
		return (
			<p role="status">
				El seguimiento por demo no está disponible en este momento. Actualice la página para
				intentarlo de nuevo.
			</p>
		);
	if (inventory.length === 0) return null;
	return (
		<section aria-label="Seguimiento por demo">
			<DemoFollowupForm inventory={inventory} />
		</section>
	);
}

const SalesWorkspace: React.FC<SalesWorkspaceProps> = ({ initialLeads, demoInventory = [] }) => {
	const [searchLeadCode, setSearchLeadCode] = useState('');
	const [searchPhone, setSearchPhone] = useState('');
	const [searchEmail, setSearchEmail] = useState('');
	const [searching, setSearching] = useState(false);
	const [candidates, setCandidates] = useState<ReconciliationResult | null>(null);
	const [selectedLead, setSelectedLead] = useState<LeadCandidate | null>(null);
	const [activeCustomer, setActiveCustomer] = useState<Customer | null>(null);
	const [customerOrders, setCustomerOrders] = useState<SalesOrder[]>([]);
	const [custName, setCustName] = useState('');
	const [custEmail, setCustEmail] = useState('');
	const [custPhone, setCustPhone] = useState('');
	const [custOrigin, setCustOrigin] = useState(EMPTY_CUSTOMER_ORIGIN);
	const [creatingCustomer, setCreatingCustomer] = useState(false);
	const [customerToolOpen, setCustomerToolOpen] = useState(false);
	const [depositAmounts, setDepositAmounts] = useState<Record<string, string>>({});
	const [markingDepositPaid, setMarkingDepositPaid] = useState<Record<string, boolean>>({});
	const [errorMessage, setErrorMessage] = useState('');
	const [successMessage, setSuccessMessage] = useState('');
	const [failedCard, setFailedCard] = useState<LeadCardOutcome | null>(null);
	const [customerLookupError, setCustomerLookupError] = useState('');
	const [timelineEntries, setTimelineEntries] = useState<CrmTimelineEntry[]>([]);
	const [loadingTimeline, setLoadingTimeline] = useState(false);
	const [loadingOrders, setLoadingOrders] = useState(false);
	const [ordersError, setOrdersError] = useState('');
	const [depositIdempotencyKeys, setDepositIdempotencyKeys] = useState<Record<string, string>>(
		{},
	);
	const invitationDataInbox = useInvitationDataInbox();
	const [autoIssueInvitationDataOrderId, setAutoIssueInvitationDataOrderId] = useState<
		string | null
	>(null);
	const customerToolRef = useRef<HTMLDetailsElement>(null);
	const feedbackRef = useRef<HTMLDivElement>(null);
	const pollGenerationRef = useRef(0);
	// Only the newest request of each kind may write: a slow answer for the previous
	// customer must not replace the one on screen.
	const ordersRequestRef = useRef(0);
	const timelineRequestRef = useRef(0);
	const customerRequestRef = useRef(0);

	useEffect(() => {
		if (!customerToolOpen) return;
		customerToolRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		customerToolRef.current?.querySelector<HTMLInputElement>('input')?.focus();
	}, [customerToolOpen]);

	useEffect(() => {
		if (!errorMessage && !successMessage) return;
		feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
	}, [errorMessage, successMessage]);

	// Cleanup polling on unmount
	useEffect(() => {
		return () => {
			pollGenerationRef.current = -1;
		};
	}, []);

	const fetchCustomerOrders = async (customerId: string) => {
		const request = ++ordersRequestRef.current;
		setLoadingOrders(true);
		setOrdersError('');
		try {
			const response = await dashboardApi.get<{ data: SalesOrder[] }>(
				`/api/dashboard/commercial/orders?customerId=${encodeURIComponent(customerId)}`,
			);
			if (request !== ordersRequestRef.current) return;
			if (response.ok) setCustomerOrders(response.data.data);
			else {
				setCustomerOrders([]);
				setOrdersError(response.message || 'No se pudieron cargar las órdenes.');
			}
		} catch (error) {
			console.error('Error fetching orders:', error);
			if (request !== ordersRequestRef.current) return;
			setCustomerOrders([]);
			setOrdersError('No se pudieron cargar las órdenes. Intente de nuevo.');
		} finally {
			if (request === ordersRequestRef.current) setLoadingOrders(false);
		}
	};

	const fetchTimeline = async (id: string, kind: 'customerId' | 'leadId' = 'customerId') => {
		const request = ++timelineRequestRef.current;
		setLoadingTimeline(true);
		try {
			const response = await dashboardApi.get<{ data: CrmTimelineEntry[] }>(
				`/api/dashboard/commercial/timeline?${kind}=${encodeURIComponent(id)}`,
			);
			if (request !== timelineRequestRef.current) return;
			setTimelineEntries(response.ok ? response.data.data : []);
		} catch (error) {
			console.error('Error fetching timeline:', error);
			if (request !== timelineRequestRef.current) return;
			setTimelineEntries([]);
		} finally {
			if (request === timelineRequestRef.current) setLoadingTimeline(false);
		}
	};

	const dropPendingCustomerRequests = () => {
		customerRequestRef.current += 1;
		ordersRequestRef.current += 1;
		setLoadingOrders(false);
	};

	const dropPendingTimelineRequest = () => {
		timelineRequestRef.current += 1;
		setLoadingTimeline(false);
	};

	const fetchRealCustomer = async (customerId: string) => {
		const request = ++customerRequestRef.current;
		try {
			const response = await dashboardApi.get<{ data: Customer }>(
				`/api/dashboard/commercial/customers?id=${encodeURIComponent(customerId)}`,
			);
			if (request !== customerRequestRef.current) return;
			if (response.ok) {
				setActiveCustomer(response.data.data);
				setCustomerLookupError('');
			} else {
				// Clear the synthetic customer — do not display lead data as authoritative
				setActiveCustomer(null);
				setCustomerLookupError(
					'No se pudo cargar la ficha del cliente. Los datos mostrados pueden estar incompletos.',
				);
			}
		} catch {
			if (request !== customerRequestRef.current) return;
			setActiveCustomer(null);
			setCustomerLookupError(
				'No se pudo cargar la ficha del cliente. Los datos mostrados pueden estar incompletos.',
			);
		}
	};

	const pollConversionStatus = async (
		conversionEventId: string,
		formatConversion: (status: string) => string,
	) => {
		const generation = pollGenerationRef.current;
		const maxAttempts = 5;
		const intervalMs = 1000;
		for (let attempt = 0; attempt < maxAttempts; attempt++) {
			await new Promise((resolve) => setTimeout(resolve, intervalMs));
			// Abort if unmounted or a newer poll started
			if (pollGenerationRef.current !== generation) return;
			try {
				const response = await dashboardApi.get<{
					data: { status: string };
				}>(
					`/api/dashboard/commercial/meta-conversions/status?id=${encodeURIComponent(conversionEventId)}`,
				);
				// Re-check after await
				if (pollGenerationRef.current !== generation) return;
				if (response.ok) {
					const latestStatus = response.data.data.status;
					if (latestStatus !== 'pending') {
						setSuccessMessage(`Anticipo registrado. ${formatConversion(latestStatus)}`);
						return;
					}
				}
			} catch {
				// Silently continue polling on transient network errors.
			}
		}
		// All attempts exhausted — keep the original pending message.
	};

	const handleSelectCustomer = (customer: Customer, associatedLead?: LeadCandidate) => {
		setActiveCustomer(customer);
		setCustomerOrders([]);
		setTimelineEntries([]);
		setErrorMessage('');
		setSuccessMessage('');
		setCustomerLookupError('');
		// Without its own lead, the customer must not inherit the one open before.
		setSelectedLead(associatedLead ?? null);
		void fetchCustomerOrders(customer.id);
		void fetchTimeline(customer.id);
		// When the customer was constructed from lead data, fetch the real
		// record so the workspace shows authoritative email / phone values.
		void fetchRealCustomer(customer.id);
	};

	const handleOpenInvitationData = (item: InvitationDataInboxItem) => {
		handleSelectCustomer({
			id: item.customerId,
			displayName: item.customerName || 'Cliente sin nombre',
			phoneE164: item.customerPhoneE164,
		});
	};

	const handleReconcileLead = (lead: LeadCandidate) => {
		dropPendingCustomerRequests();
		setActiveCustomer(null);
		setSelectedLead(lead);
		void fetchTimeline(lead.id, 'leadId');
		setCustName(lead.name || '');
		setCustEmail(lead.email || '');
		setCustPhone(lead.phone || '');
		setCustomerToolOpen(true);
	};

	const handleQueueSelect = (lead: LeadCandidate) => {
		setSelectedLead(lead);
		setErrorMessage('');
		setSuccessMessage('');
		if (lead.customerId) {
			handleSelectCustomer(buildSyntheticCustomer(lead), lead);
		} else {
			handleReconcileLead(lead);
		}
	};

	const handleSearch: React.SubmitEventHandler<HTMLFormElement> = async (event) => {
		event.preventDefault();
		const queryParts: string[] = [];
		if (searchLeadCode.trim())
			queryParts.push(`leadCode=${encodeURIComponent(searchLeadCode.trim())}`);
		if (searchPhone.trim()) queryParts.push(`phone=${encodeURIComponent(searchPhone.trim())}`);
		if (searchEmail.trim()) queryParts.push(`email=${encodeURIComponent(searchEmail.trim())}`);
		if (queryParts.length === 0) {
			setErrorMessage('Especifica al menos un código, teléfono o correo.');
			return;
		}
		setSearching(true);
		setErrorMessage('');
		setSuccessMessage('');
		setCandidates(null);
		try {
			const response = await dashboardApi.get<{ data: ReconciliationResult }>(
				`/api/dashboard/commercial/reconciliation?${queryParts.join('&')}`,
			);
			if (response.ok) setCandidates(response.data.data);
			else setErrorMessage(response.message || 'Error al buscar prospectos.');
		} catch (error) {
			setErrorMessage(
				error instanceof Error ? error.message : 'Error en la conexión al buscar.',
			);
		} finally {
			setSearching(false);
		}
	};

	const handleCreateCustomer: React.SubmitEventHandler<HTMLFormElement> = async (event) => {
		event.preventDefault();
		if (!custName.trim()) {
			setErrorMessage('El nombre del cliente es obligatorio.');
			return;
		}
		setCreatingCustomer(true);
		setErrorMessage('');
		setSuccessMessage('');
		try {
			const response = await dashboardApi.post<{
				data:
					| { outcome: 'created' | 'matched'; customer: Customer }
					| { outcome: 'conflict'; matches: Customer[] };
			}>('/api/dashboard/commercial/customers', {
				displayName: custName.trim(),
				email: custEmail.trim() || undefined,
				phone: custPhone.trim() || undefined,
				createdFromLeadId: selectedLead?.id || undefined,
				...buildCustomerOriginPayload(custOrigin),
			});
			if (response.ok) {
				const result = response.data.data;
				if (result.outcome === 'conflict') {
					setErrorMessage(
						'La identidad coincide con clientes diferentes. Revise correo y teléfono antes de continuar.',
					);
					return;
				}
				const customer = result.customer;
				setSuccessMessage(
					result.outcome === 'created'
						? `Cliente "${customer.displayName}" creado con éxito.`
						: `Cliente existente "${customer.displayName}" vinculado con éxito.`,
				);
				handleSelectCustomer(customer, selectedLead || undefined);
				setCustomerToolOpen(false);
				setCustName('');
				setCustEmail('');
				setCustPhone('');
				setCustOrigin(EMPTY_CUSTOMER_ORIGIN);
			} else setErrorMessage(response.message || 'Error al crear cliente.');
		} catch (error) {
			setErrorMessage(
				error instanceof Error ? error.message : 'Error en la conexión al crear cliente.',
			);
		} finally {
			setCreatingCustomer(false);
		}
	};

	const createOrderHref = activeCustomer?.id
		? `/dashboard/pedidos?cliente=${encodeURIComponent(activeCustomer.id)}${
				selectedLead?.id ? `&lead=${encodeURIComponent(selectedLead.id)}` : ''
			}`
		: '/dashboard/pedidos';

	const handleMarkDepositPaid = async (orderId: string) => {
		const order = customerOrders.find((item) => item.id === orderId);
		const rawAmount =
			depositAmounts[orderId] ?? (order?.depositAmount ? String(order.depositAmount) : '');
		const amount = Number.parseFloat(rawAmount);
		if (!Number.isFinite(amount) || amount <= 0) {
			setErrorMessage('El monto del anticipo debe ser mayor a cero.');
			return;
		}
		setMarkingDepositPaid((current) => ({ ...current, [orderId]: true }));
		const idempotencyKey = depositIdempotencyKeys[orderId] ?? crypto.randomUUID();
		if (!depositIdempotencyKeys[orderId]) {
			setDepositIdempotencyKeys((current) => ({ ...current, [orderId]: idempotencyKey }));
		}
		setErrorMessage('');
		setSuccessMessage('');
		try {
			const response = await dashboardApi.post<{
				data: {
					order: SalesOrder;
					conversionEvent: { id: string; status: string } | null;
					leadCard?: LeadCardSync;
				};
			}>(`/api/dashboard/commercial/orders/${orderId}/deposit-paid`, {
				amountPaid: amount,
				idempotencyKey,
			});
			if (response.ok) {
				setDepositIdempotencyKeys((current) => ({
					...current,
					[orderId]: crypto.randomUUID(),
				}));
				const conversionEvent = response.data.data.conversionEvent;
				const formatConversion = (status: string) =>
					status === 'sent'
						? 'Conversión enviada.'
						: status === 'failed' || status === 'skipped' || status === 'ambiguous'
							? 'Conversión requiere atención.'
							: 'Conversión pendiente.';
				const conversionNote = conversionEvent
					? formatConversion(conversionEvent.status)
					: 'Venta anterior: no se envía a Meta.';
				setSuccessMessage(
					`Anticipo registrado. ${conversionNote} Ya puede enviar el enlace para los datos de la invitación.`,
				);
				const outcome = { orderId, leadCard: response.data.data.leadCard };
				setFailedCard((current) => pendingLeadCard(current, outcome));
				setAutoIssueInvitationDataOrderId(orderId);
				if (activeCustomer) {
					void fetchCustomerOrders(activeCustomer.id);
					void fetchTimeline(activeCustomer.id);
				}
				// Poll the conversion status for a short bounded period so the UI
				// can truthfully reflect the async delivery outcome.
				if (conversionEvent?.status === 'pending' && conversionEvent.id) {
					pollGenerationRef.current += 1;
					void pollConversionStatus(conversionEvent.id, formatConversion);
				}
			} else setErrorMessage(response.message || 'Error al registrar el pago.');
		} catch (error) {
			setErrorMessage(
				error instanceof Error ? error.message : 'Error de red al registrar el pago.',
			);
		} finally {
			setMarkingDepositPaid((current) => ({ ...current, [orderId]: false }));
		}
	};

	const commercialTimeline = timelineEntries.filter(
		(entry) => !entry.eventType.startsWith('capi_'),
	);
	const totalPaid = customerOrders.reduce((sum, order) => sum + order.amountPaid, 0);
	const pendingBalance = customerOrders.reduce(
		(sum, order) => sum + Math.max(0, order.totalAmount - order.amountPaid),
		0,
	);

	return (
		<div className="sales-workspace">
			<DemoFollowupSection inventory={demoInventory} />
			<header className="sales-workspace__intro">
				<div>
					<p className="sales-workspace__eyebrow">CRM comercial</p>
					<h3>Personas y oportunidades que necesitan atención</h3>
					<p>
						Elija un registro para revisar su contexto, dinero pendiente y siguiente
						acción.
					</p>
				</div>
				<span className="sales-workspace__step">
					{initialLeads.length} registros recientes
				</span>
			</header>

			<div ref={feedbackRef}>
				{errorMessage && (
					<div className="dashboard-error" role="alert">
						{errorMessage}
					</div>
				)}
				{customerLookupError && (
					<div className="dashboard-error" role="alert">
						{customerLookupError}
					</div>
				)}
				{successMessage && (
					<div className="dashboard-status sales-success-full" role="status">
						{successMessage}
					</div>
				)}
				<LeadCardNotice outcome={failedCard} />
			</div>

			<div className="sales-workspace-grid">
				<aside className="crm-work-queue" aria-labelledby="crm-queue-title">
					<QuoteReminders
						onPrepared={(leadId, entry) => {
							if (selectedLead?.id === leadId)
								setTimelineEntries((current) => [entry, ...current]);
						}}
					/>
					<InvitationDataInbox
						items={invitationDataInbox.items}
						onOpen={handleOpenInvitationData}
					/>
					<header className="crm-work-queue__header">
						<div>
							<p className="sales-workspace__eyebrow">Cola de trabajo</p>
							<h4 id="crm-queue-title">Seguimientos recientes</h4>
						</div>
						<span>{initialLeads.length}</span>
					</header>
					<div className="crm-record-list">
						{initialLeads.length === 0 ? (
							<div className="sales-empty-state">
								<strong>No hay leads recientes</strong>
								<p>
									Use la búsqueda para localizar un cliente o crear una nueva
									ficha.
								</p>
							</div>
						) : (
							initialLeads.map((lead) => (
								<button
									key={lead.id}
									type="button"
									className="crm-record"
									aria-pressed={selectedLead?.id === lead.id}
									onClick={() => handleQueueSelect(lead)}
								>
									<span className="crm-record__topline">
										<span className="crm-record__identity">
											<strong>{lead.name || 'Prospecto sin nombre'}</strong>
											<small>{lead.leadCode}</small>
										</span>
										<small className="crm-record__status">
											{labelLeadStage(lead.stage)}
										</small>
									</span>
									<span className="crm-record__context">
										{lead.eventType
											? labelCommercialEventType(lead.eventType)
											: 'Evento por definir'}
										{lead.packageInterest ? ` · ${lead.packageInterest}` : ''}
									</span>
									<span className="crm-record__contact">
										{lead.phone || lead.email || 'Sin contacto disponible'} ·{' '}
										{labelLeadChannel(lead.channel)}
									</span>
									<span className="crm-record__action">
										Siguiente: {getSuggestedAction(lead)}
									</span>
								</button>
							))
						)}
					</div>

					<details className="crm-supporting-tool">
						<summary>Buscar prospecto o cliente</summary>
						<form
							className="dashboard-form-grid crm-search-form"
							onSubmit={handleSearch}
						>
							<div className="dashboard-form-field">
								<label htmlFor="search-code">Código de lead</label>
								<input
									id="search-code"
									value={searchLeadCode}
									onChange={(event) => setSearchLeadCode(event.target.value)}
									placeholder="CM-ABC123"
								/>
							</div>
							<div className="dashboard-form-field">
								<label htmlFor="search-phone">Teléfono</label>
								<input
									id="search-phone"
									value={searchPhone}
									onChange={(event) => setSearchPhone(event.target.value)}
									placeholder="6141234567"
								/>
							</div>
							<div className="dashboard-form-field">
								<label htmlFor="search-email">Correo</label>
								<input
									id="search-email"
									value={searchEmail}
									type="email"
									onChange={(event) => setSearchEmail(event.target.value)}
									placeholder="cliente@ejemplo.com"
								/>
							</div>
							<div className="dashboard-actions dashboard-actions--full">
								<button type="submit" className="btn-primary" disabled={searching}>
									{searching ? 'Buscando...' : 'Buscar prospecto o cliente'}
								</button>
							</div>
						</form>
					</details>

					<LeadCandidatesList
						candidates={candidates}
						onSelectCustomer={handleSelectCustomer}
						onReconcileLead={handleReconcileLead}
					/>

					<details
						ref={customerToolRef}
						className="crm-supporting-tool"
						id="customer-form-section"
						open={customerToolOpen}
						onToggle={(event) => setCustomerToolOpen(event.currentTarget.open)}
					>
						<summary>Vincular o crear cliente</summary>
						{selectedLead && (
							<div className="linked-lead-badge">
								<span>
									Vinculando a{' '}
									<strong>{selectedLead.name || selectedLead.leadCode}</strong>
								</span>
								<button
									type="button"
									className="btn-text-clear"
									onClick={() => setSelectedLead(null)}
								>
									Desvincular
								</button>
							</div>
						)}
						<form className="dashboard-form-grid" onSubmit={handleCreateCustomer}>
							<div className="dashboard-form-field">
								<label htmlFor="cust-name">Nombre completo *</label>
								<input
									id="cust-name"
									required
									value={custName}
									onChange={(event) => setCustName(event.target.value)}
								/>
							</div>
							<div className="dashboard-form-field">
								<label htmlFor="cust-email">Correo</label>
								<input
									id="cust-email"
									type="email"
									value={custEmail}
									onChange={(event) => setCustEmail(event.target.value)}
								/>
							</div>
							<div className="dashboard-form-field">
								<label htmlFor="cust-phone">Teléfono</label>
								<input
									id="cust-phone"
									value={custPhone}
									onChange={(event) => setCustPhone(event.target.value)}
								/>
							</div>
							<CustomerOriginFields value={custOrigin} onChange={setCustOrigin} />
							<div className="dashboard-actions dashboard-actions--full">
								<button
									type="submit"
									className="btn-primary"
									disabled={creatingCustomer}
								>
									{creatingCustomer ? 'Guardando...' : 'Vincular o crear cliente'}
								</button>
							</div>
						</form>
					</details>
				</aside>

				<section className="crm-detail" aria-live="polite">
					{activeCustomer ? (
						<div>
							<CustomerCommercialSummary
								customer={activeCustomer}
								lead={selectedLead}
								orders={customerOrders}
								totalPaid={totalPaid}
								pendingBalance={pendingBalance}
								suggestedAction={getCustomerSuggestedAction(customerOrders)}
								onClear={() => {
									dropPendingCustomerRequests();
									dropPendingTimelineRequest();
									setActiveCustomer(null);
									setCustomerOrders([]);
									setTimelineEntries([]);
								}}
								createOrderHref={createOrderHref}
							/>

							<CustomerReferralPanel
								customer={activeCustomer}
								onSuccess={setSuccessMessage}
								onError={setErrorMessage}
							/>

							<section
								className="crm-detail__section"
								aria-labelledby="customer-orders-title"
							>
								<div className="crm-detail__section-heading">
									<div>
										<p className="sales-workspace__eyebrow">Dinero y avance</p>
										<h4 id="customer-orders-title">Órdenes y cobros</h4>
									</div>
									<span>
										{customerOrders.length}{' '}
										{customerOrders.length === 1 ? 'orden' : 'órdenes'}
									</span>
								</div>
								{ordersError && (
									<p className="crm-inline-error" role="alert">
										{ordersError}
									</p>
								)}
								{loadingOrders ? (
									<p className="dashboard-form-help" role="status">
										Cargando órdenes...
									</p>
								) : (
									<CustomerOrdersBox
										customerOrders={customerOrders}
										depositAmounts={depositAmounts}
										onAmountChange={(orderId, value) =>
											setDepositAmounts((current) => ({
												...current,
												[orderId]: value,
											}))
										}
										markingDepositPaid={markingDepositPaid}
										onMarkDepositPaid={handleMarkDepositPaid}
										autoIssueInvitationDataOrderId={
											autoIssueInvitationDataOrderId
										}
										onInvitationDataReviewed={invitationDataInbox.refresh}
									/>
								)}
							</section>

							<p className="crm-supporting-tool">
								<a className="btn-secondary" href={createOrderHref}>
									Crear pedido en Pedidos
								</a>
							</p>

							<section
								className="crm-detail__section"
								aria-labelledby="customer-activity-title"
							>
								<p className="sales-workspace__eyebrow">Historial</p>
								<h4 id="customer-activity-title">Actividad comercial</h4>
								<CrmTimeline
									entries={commercialTimeline}
									loading={loadingTimeline}
								/>
							</section>
						</div>
					) : selectedLead ? (
						<ProspectCommercialDetail
							lead={selectedLead}
							suggestedAction={getSuggestedAction(selectedLead)}
							onOpenCustomerTool={() => setCustomerToolOpen(true)}
							timelineEntries={timelineEntries}
							loadingTimeline={loadingTimeline}
						/>
					) : (
						<EmptyCommercialDetail />
					)}
				</section>
			</div>
		</div>
	);
};
export default SalesWorkspace;
