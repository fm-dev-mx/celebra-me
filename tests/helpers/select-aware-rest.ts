/**
 * Fake `supabaseRestRequest` reads that, like PostgREST, return only the columns the query selects.
 * A loader that stops asking for a column it needs fails its test instead of passing on fixture
 * fields the real answer would not carry.
 */
export function selectAwareRest(tables: Record<string, Array<Record<string, unknown>>>) {
	return async ({ pathWithQuery }: { pathWithQuery: string }): Promise<unknown> => {
		const [table, query = ''] = pathWithQuery.split('?');
		const params = new URLSearchParams(query);
		if (params.has('id')) return []; // the page after the last row
		const columns = (params.get('select') ?? '').split(',').map((column) => {
			const [alias, source = alias] = column.split(':');
			return { alias, source };
		});
		return (tables[table] ?? []).map((row) =>
			Object.fromEntries(columns.map(({ alias, source }) => [alias, row[source] ?? null])),
		);
	};
}
