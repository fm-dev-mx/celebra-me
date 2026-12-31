import InvitationDataInbox, {
	useInvitationDataInbox,
} from '@/components/dashboard/commercial/InvitationDataInbox';
import type { OrderWork } from '@/lib/commercial/client-view';

/** Forms the clients sent or changed. Opening one shows its order with the data to review. */
export default function DataToReview({
	onOpenWork,
}: {
	onOpenWork: (reference: string, kind: OrderWork, orderId: string) => void;
}) {
	const { items } = useInvitationDataInbox();
	if (!items.length) return null;
	return (
		<div className="clients__wide">
			<InvitationDataInbox
				items={items}
				onOpen={(item) => onOpenWork(item.orderNumber, 'datos', item.orderId)}
			/>
		</div>
	);
}
