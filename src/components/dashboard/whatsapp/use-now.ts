import { useEffect, useState } from 'react';

const TICK_MS = 15_000;

/** The current time, so the time left to reply runs down on screen. */
export function useNow(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const tick = () => setNow(Date.now());
		const timer = setInterval(tick, TICK_MS);
		// A page in the background does not run its timers on time.
		document.addEventListener('visibilitychange', tick);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', tick);
		};
	}, []);
	return now;
}
