import {
  BadRequestException,
  Inject,
  Injectable,
  NotImplementedException,
  OnModuleInit,
} from '@nestjs/common';
import { Marketplace } from '../../../generated/prisma/client';
import {
  isOfferSearchProvider,
  MarketplaceProvider,
} from './interfaces/marketplace-provider.interface';
import { MARKETPLACE_PROVIDERS } from './marketplace-provider.tokens';

interface MarketplaceProviderClass {
  readonly marketplace: Marketplace;
}

// TIKTOK_SHOP tem uma Affiliate API oficial, mas só cobre produtos já
// cadastrados no programa de afiliados por cada vendedor via OAuth de
// criador — um fluxo bem diferente do "cole a URL do produto" dos outros
// adapters, que precisa de uma decisão de produto própria antes de
// implementar. LAZADA não tem API própria de geração de link de afiliado
// documentada publicamente — o programa de afiliados da Lazada roda através
// de redes terceiras (ex.: Involve Asia, Access Trade), sem endpoint
// first-party equivalente ao da AliExpress/Shopee/JD Union. Nenhum desses
// vira scraping como substituto — fica honestamente não implementado (nenhum
// provider se registra pra eles, então `resolve()` cai no NotImplementedException).
//
// MAGAZINE_LUIZA, AMERICANAS, CASAS_BAHIA, KABUM, NATURA, NETSHOES,
// CENTAURO, DECATHLON, DAFITI, RENNER, CEA, FAST_SHOP, TOK_STOK,
// LEROY_MERLIN e IKEA não têm API própria de afiliados — mas todas rodam o
// programa 100% através da Awin (rede oficial e documentada, não scraping
// nem bypass), então geram link de verdade via AwinLinkBuilderService em
// vez de cair no NotImplementedException do default abaixo. AWIN_OUTRAS é o
// mesmo mecanismo, mas genérico: a Awin tem mais de 30 mil anunciantes no
// mundo, aprovados individualmente por conta de publisher — não dá (nem faz
// sentido) cadastrar um enum por loja, então esse caso aceita qualquer
// advertiserId que a conta Awin do próprio usuário já tenha aprovado.
//
// NIKE, ADIDAS, UNDER_ARMOUR, SAMSUNG, DYSON, EXPEDIA, HILTON, TRIP_COM,
// SEPHORA, LOOKFANTASTIC, DOUGLAS, VODAFONE, SKY, WAYFAIR, NORDVPN,
// BOOKING_COM e HP são marcas globais confirmadas (via merchant-profile
// público na própria Awin) que também rodam o programa de afiliados
// através dela — mesmo mecanismo, alcance internacional.
//
// TEMU também roda o programa de afiliados através da Awin, mas sem
// confirmação ainda (conta Awin real, termos de postagem automática) —
// ver o portão em openspec/changes/adicionar-temu-awin/tasks.md seção 4
// antes de liberar geração em produção. hostPattern cobre só temu.com;
// domínios regionais (ex.: temu.com.br) entram só com evidência.
@Injectable()
export class MarketplaceProviderRegistry implements OnModuleInit {
  private readonly byMarketplace = new Map<Marketplace, MarketplaceProvider>();

  constructor(
    @Inject(MARKETPLACE_PROVIDERS)
    private readonly providers: MarketplaceProvider[],
  ) {}

  /**
   * Registra cada provider recebido sob o marketplace que ele mesmo declara
   * (`static readonly marketplace`). Falha o boot da aplicação se algum
   * provider não declarar o marketplace, ou se dois tentarem se registrar
   * pro mesmo marketplace — mais barato descobrir aqui do que em produção.
   */
  onModuleInit(): void {
    for (const provider of this.providers) {
      const providerClass = provider.constructor as unknown as MarketplaceProviderClass;
      const marketplace = providerClass.marketplace;

      if (!marketplace) {
        throw new Error(
          `Provider de marketplace "${provider.constructor.name}" não declara ` +
            `"static readonly marketplace: Marketplace" — resolve() nunca encontraria esse provider.`,
        );
      }

      const existing = this.byMarketplace.get(marketplace);
      if (existing) {
        throw new Error(
          `Marketplace ${marketplace} já está registrado por ${existing.constructor.name}; ` +
            `${provider.constructor.name} tentou se registrar pro mesmo marketplace.`,
        );
      }

      this.byMarketplace.set(marketplace, provider);
    }
  }

  /**
   * Marketplace dono do host da URL, pela allow-list (`acceptsTargetUrl`) de cada provider. Só devolve
   * se exatamente UM provider aceita: nenhum (loja não suportada, domínio parecido) ou ambíguo viram null.
   * Providers sem allow-list (ex.: Awin genérica) nunca são detectados por URL.
   */
  detect(url: URL): Marketplace | null {
    const matches = [...this.byMarketplace.entries()]
      .filter(([, provider]) => provider.acceptsTargetUrl?.(url) === true)
      .map(([marketplace]) => marketplace);
    return matches.length === 1 ? matches[0] : null;
  }

  /**
   * A loja do link decide: produto da Shopee gera link da Shopee, com o ID de afiliado do usuário naquela loja.
   * Só quando o endereço não é reconhecido (ex.: lojas Awin) vale a loja que o cliente escolheu.
   */
  marketplaceFor(rawUrl: string, chosen?: Marketplace): Marketplace {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new BadRequestException('URL de produto inválida');
    }
    const marketplace = this.detect(url) ?? chosen;
    if (!marketplace) {
      throw new BadRequestException('Não reconhecemos a loja deste link. Escolha a loja na lista.');
    }
    return marketplace;
  }

  /** Marketplaces cujo provider sabe buscar ofertas (ex.: SHOPEE). */
  searchableMarketplaces(): Marketplace[] {
    return [...this.byMarketplace.entries()]
      .filter(([, provider]) => isOfferSearchProvider(provider))
      .map(([marketplace]) => marketplace);
  }

  resolve(marketplace: Marketplace): MarketplaceProvider {
    const provider = this.byMarketplace.get(marketplace);

    if (!provider) {
      throw new NotImplementedException(`Integração com ${marketplace} ainda não está disponível`);
    }

    return provider;
  }
}
