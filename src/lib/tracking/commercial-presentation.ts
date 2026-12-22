export const EVENT_TYPE_LABELS: Record<string, string> = {
	xv: 'XV años',
	boda: 'Boda',
	bautizo: 'Bautizo',
	cumple: 'Cumpleaños',
	graduacion: 'Graduación',
	'baby-shower': 'Baby shower',
	'primera-comunion': 'Primera comunión',
};

export function labelCommercialEventType(eventType?: string | null): string {
	return eventType ? (EVENT_TYPE_LABELS[eventType] ?? eventType) : 'Por definir';
}

const LEAD_CHANNEL_LABELS: Record<string, string> = {
	contact_form: 'Formulario',
	whatsapp: 'WhatsApp',
	manual: 'Manual',
};

export function labelLeadChannel(channel?: string | null): string {
	return channel ? (LEAD_CHANNEL_LABELS[channel] ?? channel) : 'Sin canal';
}
