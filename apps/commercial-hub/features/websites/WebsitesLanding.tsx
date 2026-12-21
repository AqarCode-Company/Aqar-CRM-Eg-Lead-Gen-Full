'use client';
import { useI18n } from '@aqar/i18n';
import { WebsitePricingLink } from './WebsitePricing';
import { WebsitesView } from './WebsitesView';

export function WebsitesLanding() {
  const { locale } = useI18n();
  return <div className="section-stack min-w-0">
    <div className="flex flex-wrap items-center gap-[var(--space-3)]">
      <WebsitePricingLink />
      <p className="text-xs text-[var(--muted-foreground)]">
        {locale === 'ar'
          ? 'الباقات هنا مرجع لكيت التسليم. الأسعار المنشورة بتتعدّل من شاشة أسعار الموقع.'
          : 'Kit tiers are a delivery reference. The Website pricing editor controls the public price list.'}
      </p>
    </div>
    <WebsitesView />
  </div>;
}
