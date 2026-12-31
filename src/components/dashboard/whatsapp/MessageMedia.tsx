import { useEffect, useRef, useState } from 'react';
import { fetchMedia, messageOf } from '@/components/dashboard/whatsapp/inbox-api';
import { PlayIcon } from '@/components/dashboard/whatsapp/InboxIcons';
import { mediaHref } from '@/lib/whatsapp/inbox-view';

/** Downloads the file on request, and says why when it cannot be opened. */
function useMediaFile(messageId: string) {
	const [url, setUrl] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (url) return () => URL.revokeObjectURL(url);
	}, [url]);

	async function open() {
		setIsLoading(true);
		setError(null);
		try {
			setUrl(URL.createObjectURL(await fetchMedia(messageId)));
		} catch (reason) {
			setError(messageOf(reason, 'No se pudo abrir el archivo.'));
		} finally {
			setIsLoading(false);
		}
	}

	return { url, isLoading, error, open };
}

function MediaError({ message, onRetry }: { message: string; onRetry: () => void }) {
	return (
		<div className="inbox__media-error">
			<p>{message}</p>
			<button type="button" className="btn-secondary" onClick={onRetry}>
				Reintentar
			</button>
		</div>
	);
}

export function PhotoMessage({ messageId, label }: { messageId: string; label: string }) {
	const { url, isLoading, error, open } = useMediaFile(messageId);
	if (error) return <MediaError message={error} onRetry={() => void open()} />;
	if (isLoading) return <p className="inbox__hint">Cargando la foto…</p>;
	const source = url ?? mediaHref(messageId);
	return (
		<a className="inbox__photo" href={source} target="_blank" rel="noopener">
			<img
				src={source}
				alt={label}
				loading="lazy"
				// The image alone does not say why it failed.
				onError={() => !url && void open()}
			/>
		</a>
	);
}

export function AudioMessage({ messageId, label }: { messageId: string; label: string }) {
	const { url, isLoading, error, open } = useMediaFile(messageId);
	const [isUnplayable, setIsUnplayable] = useState(false);
	const player = useRef<HTMLAudioElement>(null);

	useEffect(() => {
		if (!url) return;
		player.current?.focus();
		// The browser may ask for another click before it plays.
		void player.current?.play()?.catch(() => undefined);
	}, [url]);

	if (error) return <MediaError message={error} onRetry={() => void open()} />;
	if (url && isUnplayable)
		return (
			<p>
				Este navegador no puede reproducirlo.{' '}
				<a href={url} download="audio-whatsapp.ogg">
					Descargar el audio
				</a>
			</p>
		);
	if (url)
		return (
			<audio
				ref={player}
				controls
				src={url}
				aria-label={label}
				onError={() => setIsUnplayable(true)}
			/>
		);
	return (
		<button
			type="button"
			className="inbox__play"
			aria-label={`Escuchar ${label}`}
			disabled={isLoading}
			onClick={() => void open()}
		>
			<span className="inbox__play-mark">
				<PlayIcon />
			</span>
			{isLoading ? 'Cargando…' : 'Escuchar audio'}
		</button>
	);
}

export function VideoMessage({ messageId, label }: { messageId: string; label: string }) {
	const { url, isLoading, error, open } = useMediaFile(messageId);
	const [isUnplayable, setIsUnplayable] = useState(false);
	const player = useRef<HTMLVideoElement>(null);

	useEffect(() => {
		if (url) player.current?.focus();
	}, [url]);

	if (error) return <MediaError message={error} onRetry={() => void open()} />;
	if (url && isUnplayable)
		return (
			<p>
				Este navegador no puede reproducirlo.{' '}
				<a href={url} download="video-whatsapp.mp4">
					Descargar el video
				</a>
			</p>
		);
	if (url)
		return (
			<video
				ref={player}
				className="inbox__video"
				controls
				playsInline
				src={url}
				aria-label={label}
				onError={() => setIsUnplayable(true)}
			/>
		);
	return (
		<button
			type="button"
			className="inbox__play"
			aria-label={`Ver ${label}`}
			disabled={isLoading}
			onClick={() => void open()}
		>
			<span className="inbox__play-mark">
				<PlayIcon />
			</span>
			{isLoading ? 'Cargando…' : 'Ver video'}
		</button>
	);
}
