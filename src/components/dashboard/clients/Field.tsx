import type { ReactNode } from 'react';

interface ControlProps {
	id: string;
	'aria-invalid': boolean;
	'aria-describedby': string;
}

interface Props {
	id: string;
	label: string;
	error?: string;
	hint?: ReactNode;
	/** The note changes on its own, without the person leaving the field. */
	live?: boolean;
	children: (control: ControlProps) => ReactNode;
}

/** A label, its control and, below it, what is wrong with it or a hint. */
export default function Field({ id, label, error, hint, live, children }: Props) {
	const note = `${id}-note`;
	return (
		<div className="clients__field">
			<label htmlFor={id}>{label}</label>
			{children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': note })}
			<p
				id={note}
				role={live ? 'status' : undefined}
				className={error ? 'clients__field-error' : 'clients__meta'}
			>
				{error ?? hint}
			</p>
		</div>
	);
}
