'use client';

import { ArrowRight, CalendarClock, Flame, Users } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import type { ShowcaseOffer } from '@/components/home/showcase-offers';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Card ilustrativo: todo número é exemplo, rotulado como tal. */
export function OfferShowcaseCard({
  offer,
  className,
  decorative = false,
}: Readonly<{ offer: ShowcaseOffer; className?: string; decorative?: boolean }>) {
  const t = useTranslations('Showcase');
  const name = t(`offers.${offer.id}`);

  return (
    // decorative: camada de trás da pilha do hero; inert tira do foco e da árvore de acessibilidade.
    <li
      className={cn('w-72 shrink-0 snap-start sm:w-80', className)}
      {...(decorative ? { inert: true, 'aria-hidden': true } : {})}
    >
      <article
        aria-label={`${t('example')}: ${name}`}
        className={cn(
          'flex h-full flex-col gap-3 rounded-lg border bg-card p-4 text-start',
          offer.trending ? 'border-primary' : 'border-border'
        )}
      >
        <div className="flex items-center gap-3">
          <Image src={offer.image} alt="" width={56} height={56} className="rounded-md" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                {t('example')}
              </span>
              {offer.trending && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-primary-foreground">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  {t('trending')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            className="rounded-md px-2 py-1"
            style={{ backgroundColor: `color-mix(in srgb, ${offer.marketplace.color} 25%, white)` }}
          >
            <Image
              src={offer.marketplace.logo}
              alt={offer.marketplace.name}
              width={96}
              height={28}
              className="h-7 w-auto max-w-[8rem] object-contain"
            />
          </span>
          <p className="text-xs text-muted-foreground">
            {t('sales')}:{' '}
            <span className="font-medium text-foreground">{t(`salesTier.${offer.salesTier}`)}</span>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-sm">
          <div data-testid="with-group" className="rounded-md border border-primary p-2">
            <p className="font-medium">
              {t('withGroup')} <span>-{offer.groupDiscountPct}%</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('withGroupText', { pct: offer.groupDiscountPct })}
            </p>
          </div>
          <div data-testid="without-group" className="rounded-md border border-border p-2">
            <p className="font-medium">{t('withoutGroup')}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t('withoutGroupText')}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t('advantage')}</p>

        <dl className="mt-auto space-y-2 text-xs">
          <div className="flex gap-2">
            <dt className="flex shrink-0 items-center gap-1 font-medium">
              <CalendarClock className="h-3 w-3" aria-hidden="true" />
              {t('automation')}
            </dt>
            <dd className="text-muted-foreground">{t(`automationText.${offer.automation}`)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="flex shrink-0 items-center gap-1 font-medium">
              <Users className="h-3 w-3" aria-hidden="true" />
              {t('business')}
            </dt>
            <dd className="text-muted-foreground">{t(`businessText.${offer.businessUse}`)}</dd>
          </div>
        </dl>
        <Link href="/register" className={cn(buttonVariants({ size: 'sm' }), 'w-full')}>
          {t('cta')}
          <ArrowRight className="ms-2 h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
      </article>
    </li>
  );
}
