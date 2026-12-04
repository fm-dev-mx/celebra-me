/**
 * Door check-in QR printed on a guest's personalized pass. Pure: the same URL always yields the
 * same modules, so the pass renders identically on every request.
 */

import QRCode from 'qrcode';

export interface DoorPassQr {
	/** Modules per side, without the quiet zone. */
	size: number;
	/** SVG path of the dark modules, one unit per module. */
	path: string;
}

/** Path of the door page a pass QR opens: `/puerta/p/<inviteId>`. */
export function buildDoorPassPath(inviteId: string): string {
	return `/puerta/p/${encodeURIComponent(inviteId)}`;
}

export function buildDoorPassUrl(origin: string, inviteId: string): string {
	return `${origin.replace(/\/+$/, '')}${buildDoorPassPath(inviteId)}`;
}

/** Medium error correction keeps the code small enough to scan from a phone screen. */
export function buildDoorPassQrPath(url: string): DoorPassQr {
	const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
	const size = modules.size;
	let path = '';
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			if (modules.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
		}
	}
	return { size, path };
}
