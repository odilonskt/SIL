import { screen, within } from '@testing-library/react';

import { SHOWCASE_OFFERS } from '@/components/home/showcase-offers';
import { renderWithIntl } from '@/test-utils/intl';

import { OfferShowcaseCard } from './offer-showcase-card';

const trending = SHOWCASE_OFFERS.find((o) => o.trending)!;
const calm = SHOWCASE_OFFERS.find((o) => !o.trending)!;

describe('OfferShowcaseCard', () => {
  it('mostra o selo Exemplo e nunca preço em R$', () => {
    const { container } = renderWithIntl(
      <ul>
        <OfferShowcaseCard offer={trending} />
      </ul>
    );
    const card = screen.getByRole('article');
    expect(within(card).getByText('Exemplo')).toBeVisible();
    expect(container.textContent).not.toMatch(/R\$|US\$/);
  });

  it('badge Em alta só quando trending', () => {
    const { unmount } = renderWithIntl(
      <ul>
        <OfferShowcaseCard offer={trending} />
      </ul>
    );
    expect(screen.getByText('Em alta')).toBeInTheDocument();
    unmount();
    renderWithIntl(
      <ul>
        <OfferShowcaseCard offer={calm} />
      </ul>
    );
    expect(screen.queryByText('Em alta')).not.toBeInTheDocument();
  });

  it('bloco com grupo traz o desconto em % e sem grupo não', () => {
    renderWithIntl(
      <ul>
        <OfferShowcaseCard offer={trending} />
      </ul>
    );
    expect(screen.getByTestId('with-group')).toHaveTextContent(`-${trending.groupDiscountPct}%`);
    expect(screen.getByTestId('without-group')).toHaveTextContent('Sem grupo');
    expect(screen.getByTestId('without-group')).not.toHaveTextContent('%');
  });

  it('mostra o logo do marketplace e leva o CTA para /register', () => {
    renderWithIntl(
      <ul>
        <OfferShowcaseCard offer={trending} />
      </ul>
    );
    expect(screen.getByRole('img', { name: trending.marketplace.name })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Gerar meu link/ })).toHaveAttribute(
      'href',
      '/register'
    );
  });
});
