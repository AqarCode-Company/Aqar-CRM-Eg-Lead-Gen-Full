import type { Metadata } from 'next';
import { OpportunityDiscoveryView } from '../../../features/opportunity-discovery/OpportunityDiscoveryView';

export const metadata: Metadata = { title: 'Opportunity discovery · Venture Studio' };

export default function OpportunityDiscoveryPage() {
  return <OpportunityDiscoveryView />;
}
