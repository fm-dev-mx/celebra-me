import { useEffect, useState } from 'react';
import type { MemoriesQueueEntry } from '@/lib/memories/client/upload-queue';

/** Object URLs of picked files, revoked when the set of files changes or the view unmounts. */
export function usePreviewUrls(entries: readonly MemoriesQueueEntry[]): Record<string, string> {
	const [urls, setUrls] = useState<Record<string, string>>({});
	const key = entries.map((entry) => entry.id).join('|');
	useEffect(() => {
		if (typeof URL.createObjectURL !== 'function') return;
		const next: Record<string, string> = {};
		for (const entry of entries) next[entry.id] = URL.createObjectURL(entry.file);
		setUrls(next);
		return () => {
			for (const url of Object.values(next)) URL.revokeObjectURL(url);
		};
		// Object URLs follow the set of picked files, not each status change.
	}, [key]);
	return urls;
}
