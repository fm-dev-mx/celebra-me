import { runPsql } from '../../scripts/db/db-workflow-lib.ts';
import { classifyDbTarget } from '../../scripts/db/db-target-config.ts';
import {
	buildSampleChats,
	SAMPLE_CHATS_SCOPE,
	writeSampleChats,
} from '../../scripts/provision/whatsapp-sample-chats.ts';
import { isWhatsAppMediaObjectKey } from '../../src/lib/whatsapp/media-storage.ts';

jest.mock('../../scripts/db/db-workflow-lib.ts', () => ({
	runPsql: jest.fn(),
	sqlLiteral: (value: string) => `'${value.replaceAll("'", "''")}'`,
}));
jest.mock('../../scripts/db/db-target-config.ts', () => ({
	...jest.requireActual<typeof import('../../scripts/db/db-target-config.ts')>(
		'../../scripts/db/db-target-config.ts',
	),
	// Never fall back to a real gitignored secret file under test.
	resolveTargetDbUrl: (_target: string, env: NodeJS.ProcessEnv) => env.PREVIEW_DB_URL ?? '',
	classifyDbTarget: jest.fn(),
	redactDbUrl: () => 'redacted',
}));

const env = {
	PREVIEW_DB_URL: 'postgresql://user:pass@db.iwipdvisoyerfdytuhwi.supabase.co:5432/postgres',
} as unknown as NodeJS.ProcessEnv;
const targetIs = (target: string) =>
	jest
		.mocked(classifyDbTarget)
		.mockReturnValue({ target } as ReturnType<typeof classifyDbTarget>);
const scope = process.env.CELEBRA_TASK_SCOPE;

describe('sample WhatsApp chats', () => {
	beforeEach(() => {
		jest.mocked(runPsql).mockReset();
		targetIs('preview');
		delete process.env.CELEBRA_TASK_SCOPE;
	});
	afterAll(() => {
		if (scope === undefined) delete process.env.CELEBRA_TASK_SCOPE;
		else process.env.CELEBRA_TASK_SCOPE = scope;
	});

	it('writes nothing without --apply', () => {
		expect(writeSampleChats({ apply: false, isInteractive: false, env }).objectKeys).toEqual(
			[],
		);
		expect(runPsql).not.toHaveBeenCalled();
	});

	it('writes to Preview only with its own scope', () => {
		const write = () => writeSampleChats({ apply: true, isInteractive: false, env });
		expect(write).toThrow('PREVIEW_WRITE_AUTH_REQUIRED');
		const { slug, operation } = SAMPLE_CHATS_SCOPE;
		process.env.CELEBRA_TASK_SCOPE = `preview:${slug}:${operation}`;
		write();
		expect(runPsql).toHaveBeenCalledTimes(1);
	});

	it('rejects Production', () => {
		targetIs('production');
		expect(() => writeSampleChats({ apply: true, isInteractive: true, env })).toThrow(
			'PRODUCTION_REJECTED',
		);
		expect(runPsql).not.toHaveBeenCalled();
	});

	it('names the private files as the inbox reads them', () => {
		const { objectKeys, sql } = buildSampleChats({
			photo: { bytes: Buffer.from('photo'), mimeType: 'image/jpeg' },
			audio: { bytes: Buffer.from('audio'), mimeType: 'audio/mpeg' },
			video: { bytes: Buffer.from('video'), mimeType: 'video/mp4' },
		});
		expect(objectKeys).toHaveLength(3);
		expect(sql).toContain('"referral":{"source_type":"ad"');
		for (const key of objectKeys) {
			expect(isWhatsAppMediaObjectKey(key)).toBe(true);
			expect(sql).toContain(key);
		}
	});
});
