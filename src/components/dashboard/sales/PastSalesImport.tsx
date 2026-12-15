import { useState, type ChangeEvent } from 'react';
import { sendPastSales, type PastSalesAnswer } from '@/components/dashboard/sales/quick-sale-api';

interface Props {
	onLoaded: (text: string) => void;
}

const ACTION_LABELS: Record<string, string> = {
	load: 'Se registra',
	pay: 'Se registra el pago',
	'has-sale': 'Ya tiene venta',
	pending: 'Pendiente',
	cancelled: 'Omitida',
	error: 'Error',
};

/** The panel stops a load that makes no progress, so a bug cannot loop forever. */
const MAX_ROUNDS = 100;

function messageOf(error: unknown, fallback: string): string {
	return error instanceof Error && error.message ? error.message : fallback;
}

export default function PastSalesImport({ onLoaded }: Props) {
	const [csv, setCsv] = useState('');
	const [fileName, setFileName] = useState('');
	const [plan, setPlan] = useState<PastSalesAnswer | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [progress, setProgress] = useState('');

	function reset() {
		setCsv('');
		setFileName('');
		setPlan(null);
		setError('');
		setProgress('');
	}

	async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = '';
		if (!file) return;
		setPlan(null);
		setError('');
		setProgress('');
		setBusy(true);
		try {
			const text = await file.text();
			setCsv(text);
			setFileName(file.name);
			setPlan(await sendPastSales(text, false));
		} catch (caught) {
			setCsv('');
			setFileName('');
			setError(messageOf(caught, 'No se pudo revisar la hoja.'));
		} finally {
			setBusy(false);
		}
	}

	async function confirm() {
		setBusy(true);
		setError('');
		let total = 0;
		let failed = false;
		try {
			for (let round = 0; round < MAX_ROUNDS; round += 1) {
				setProgress(total > 0 ? `Registradas ${total}…` : 'Registrando…');
				const answer = await sendPastSales(csv, true);
				total += answer.applied;
				if (answer.failure) {
					const { line, key, message } = answer.failure;
					setError(
						`Línea ${line} (${key}): ${message} Se registraron ${total}. ` +
							'Vuelva a subir la hoja para ver lo que falta; lo ya registrado no se repite.',
					);
					failed = true;
					break;
				}
				if (answer.applied === 0 || !answer.remaining) break;
			}
			onLoaded(
				failed
					? `Se registraron ${total} antes del error.`
					: `Hoja cargada: ${total} registradas.`,
			);
			setPlan(await sendPastSales(csv, false));
		} catch (caught) {
			setError(messageOf(caught, 'No se pudo registrar.'));
		} finally {
			setProgress('');
			setBusy(false);
		}
	}

	const toRecord = plan ? plan.counts.load + plan.counts.pay : 0;
	const canConfirm = Boolean(plan) && plan!.counts.error === 0 && toRecord > 0 && !busy;

	return (
		<div className="past-sales">
			<p className="quick-sales__lead">
				Suba la hoja CSV de ventas pasadas (la misma que usa el comando de ventas pasadas).
				Primero se muestra qué haría cada fila; no se registra nada hasta que confirme.
				Estas ventas nunca se envían a Meta.
			</p>
			<label className="past-sales__file">
				<span>Hoja de ventas pasadas (.csv)</span>
				<input
					type="file"
					accept=".csv,text/csv"
					onChange={(event) => void chooseFile(event)}
					disabled={busy}
				/>
			</label>

			{error ? (
				<p className="quick-sales__error" role="alert">
					{error}
				</p>
			) : null}
			{progress ? <p role="status">{progress}</p> : null}

			{plan ? (
				<>
					<p role="status" className="past-sales__counts">
						{fileName}: por registrar {plan.counts.load} · pagos faltantes{' '}
						{plan.counts.pay} · con venta {plan.counts['has-sale']} · pendientes{' '}
						{plan.counts.pending} · omitidas {plan.counts.cancelled} · con error{' '}
						{plan.counts.error}
					</p>
					<div className="past-sales__table-wrap">
						<table className="past-sales__table">
							<thead>
								<tr>
									<th scope="col">Línea</th>
									<th scope="col">Invitación</th>
									<th scope="col">Qué pasa</th>
									<th scope="col">Detalle</th>
								</tr>
							</thead>
							<tbody>
								{plan.rows.map((row) => (
									<tr key={row.line} data-action={row.action}>
										<td>{row.line}</td>
										<td>{row.key}</td>
										<td>{ACTION_LABELS[row.action] ?? row.action}</td>
										<td>{row.detail}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					{plan.counts.error > 0 ? (
						<p>Corrija las filas con error en la hoja y vuelva a subirla.</p>
					) : null}
					<div className="past-sales__actions">
						<button
							type="button"
							className="btn-primary"
							disabled={!canConfirm}
							onClick={() => void confirm()}
						>
							{toRecord > 0
								? `Confirmar y registrar ${toRecord}`
								: 'Nada por registrar'}
						</button>
						<button
							type="button"
							className="btn-secondary"
							onClick={reset}
							disabled={busy}
						>
							Descartar
						</button>
					</div>
				</>
			) : null}
		</div>
	);
}
