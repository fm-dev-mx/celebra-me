import type { CommercialRecordClassification } from '@/lib/tracking/commercial-classification';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';

/** Records marked as QA tests. One read serves every figure that has to leave them out. */
export function loadTestRecords(): Promise<CommercialRecordClassification[]> {
	return readAllPages<CommercialRecordClassification>(
		'commercial_record_classifications?classification=eq.test_qa&revoked_at=is.null&select=record_type,record_id&order=id.asc',
	);
}
