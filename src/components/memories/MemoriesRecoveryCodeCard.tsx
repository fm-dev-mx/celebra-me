import { useId, useState } from 'react';
import { memoriesCaptureCopy as copy } from '@/lib/memories/copy';

/** Shows a just-issued recovery code once; the server keeps only its hash. */
export default function MemoriesRecoveryCodeCard({
	recoveryCode,
}: {
	recoveryCode: string | null;
}) {
	const titleId = useId();
	const [copied, setCopied] = useState(false);
	if (!recoveryCode) return null;
	const copyCode = async () => {
		if (!navigator.clipboard) return;
		try {
			await navigator.clipboard.writeText(recoveryCode);
			setCopied(true);
		} catch {
			setCopied(false);
		}
	};
	return (
		<aside className="status-page__recovery-code" aria-labelledby={titleId}>
			<strong id={titleId}>{copy.recoveryCodeTitle}</strong>
			<div className="status-page__recovery-code-row">
				<code tabIndex={0} translate="no">
					{recoveryCode}
				</code>
				<button
					type="button"
					className="status-page__btn status-page__btn--outline"
					onClick={() => void copyCode()}
				>
					{copied ? copy.recoveryCodeCopied : copy.copyRecoveryCode}
				</button>
			</div>
			<span>{copy.recoveryCodeHint}</span>
		</aside>
	);
}
