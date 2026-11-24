"use client";

import { useState, useEffect } from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

import {
  AmazonLogo,
  MercadoLivreLogo,
  ShopeeLogo,
  AliExpressLogo,
  EbayLogo,
  EtsyLogo,
  TikTokShopLogo,
  AwinLogo,
} from "./marketplace-logos";

interface Marketplace {
  id: string;
  name: string;
  LogoComponent: React.ComponentType<{ className?: string }>;
  color: string;
  description: string;
}

const MARKETPLACES: Marketplace[] = [
  {
    id: "amazon",
    name: "Amazon",
    LogoComponent: AmazonLogo,
    color: "from-orange-400 to-orange-600",
    description: "Affiliate links with tracking",
  },
  {
    id: "mercado-livre",
    name: "Mercado Livre",
    LogoComponent: MercadoLivreLogo,
    color: "from-yellow-400 to-yellow-600",
    description: "Maior marketplace da América Latina",
  },
  {
    id: "shopee",
    name: "Shopee",
    LogoComponent: ShopeeLogo,
    color: "from-red-400 to-red-600",
    description: "Plataforma de e-commerce asiática",
  },
  {
    id: "aliexpress",
    name: "AliExpress",
    LogoComponent: AliExpressLogo,
    color: "from-red-500 to-red-700",
    description: "Marketplace global de produtos",
  },
  {
    id: "ebay",
    name: "eBay",
    LogoComponent: EbayLogo,
    color: "from-red-600 to-yellow-500",
    description: "Leilões e vendas diretas",
  },
  {
    id: "etsy",
    name: "Etsy",
    LogoComponent: EtsyLogo,
    color: "from-orange-500 to-orange-700",
    description: "Produtos artesanais e únicos",
  },
  {
    id: "tiktok-shop",
    name: "TikTok Shop",
    LogoComponent: TikTokShopLogo,
    color: "from-black to-gray-800",
    description: "Shopping direto do TikTok",
  },
  {
    id: "awin",
    name: "Awin Network",
    LogoComponent: AwinLogo,
    color: "from-blue-500 to-blue-700",
    description: "Rede de afiliados global",
  },
];

export function MarketplaceCarousel() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [itemsToShow, setItemsToShow] = useState(4);

  // Responsive: ajusta items por tela
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 640) {
        setItemsToShow(1);
      } else if (window.innerWidth < 1024) {
        setItemsToShow(2);
      } else if (window.innerWidth < 1536) {
        setItemsToShow(3);
      } else {
        setItemsToShow(4);
      }
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Auto-play
  useEffect(() => {
    if (!autoPlay) {
      return;
    }

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % (MARKETPLACES.length - itemsToShow + 1));
    }, 4000);

    return () => clearInterval(interval);
  }, [autoPlay, itemsToShow]);

  const next = () => {
    setCurrentIndex((prev) => (prev + 1) % (MARKETPLACES.length - itemsToShow + 1));
    setAutoPlay(false);
  };

  const prev = () => {
    setCurrentIndex((prev) => (prev === 0 ? MARKETPLACES.length - itemsToShow : prev - 1));
    setAutoPlay(false);
  };

  const indicatorCount = Math.max(1, MARKETPLACES.length - itemsToShow + 1);
  const visibleMarketplaces = MARKETPLACES.slice(currentIndex, currentIndex + itemsToShow);

  return (
    <Card className="w-full p-6 bg-gradient-to-br from-background to-muted">
      <div className="mb-4">
        <h3 className="text-xl font-semibold text-foreground mb-1">Marketplaces Integrados</h3>
        <p className="text-sm text-muted-foreground">
          Gere links de afiliado em {MARKETPLACES.length}+ plataformas
        </p>
      </div>

      <div className="relative">
        {/* Carousel Container */}
        <div className="overflow-hidden rounded-lg">
          <div className="flex gap-4 transition-transform duration-500 ease-out">
            {visibleMarketplaces.map((marketplace, index) => (
              <div key={marketplace.id} className="flex-1 min-w-0 animate-in fade-in duration-500">
                <div
                  className={`bg-gradient-to-br ${marketplace.color} p-6 rounded-lg h-40 flex flex-col items-center justify-center text-white shadow-lg hover:shadow-xl transition-shadow group cursor-pointer`}
                >
                  <marketplace.LogoComponent className="w-16 h-16 mb-3 group-hover:scale-110 transition-transform drop-shadow-lg" />
                  <h3 className="font-bold text-center text-sm sm:text-base">{marketplace.name}</h3>
                  <p className="text-xs mt-1 text-white/80 text-center hidden sm:block">
                    {marketplace.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Navigation Buttons */}
        <Button
          variant="ghost"
          size="icon"
          onClick={prev}
          aria-label="Marketplaces anteriores"
          className="absolute -left-12 top-1/2 -translate-y-1/2 text-foreground hover:bg-primary/10 hover:text-foreground z-10 hidden lg:flex"
        >
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={next}
          aria-label="Próximos marketplaces"
          className="absolute -right-12 top-1/2 -translate-y-1/2 text-foreground hover:bg-primary/10 hover:text-foreground z-10 hidden lg:flex"
        >
          <ChevronRight className="h-6 w-6" aria-hidden="true" />
        </Button>

        {/* Mobile Navigation */}
        <div className="flex gap-2 mt-4 lg:hidden justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={prev}
            aria-label="Marketplaces anteriores"
            className="flex-1"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={next}
            aria-label="Próximos marketplaces"
            className="flex-1"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Indicators */}
      <div className="flex justify-center gap-2 mt-4">
        {Array.from({ length: indicatorCount }).map((_, idx) => (
          <button
            key={idx}
            type="button"
            aria-label={`Ir para o grupo ${idx + 1} de ${indicatorCount}`}
            aria-current={idx === currentIndex ? "true" : undefined}
            onClick={() => {
              setCurrentIndex(idx);
              setAutoPlay(false);
            }}
            className={`h-2 rounded-full transition-all ${
              idx === currentIndex
                ? "bg-primary w-8"
                : "bg-muted-foreground/30 w-2 hover:bg-muted-foreground/50"
            }`}
          />
        ))}
      </div>

      {/* Auto-play Toggle */}
      <div className="mt-4 text-center">
        <button
          onClick={() => setAutoPlay(!autoPlay)}
          className="text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          {autoPlay ? "⏸ Auto-play ativado" : "▶ Auto-play desativado"}
        </button>
      </div>
    </Card>
  );
}
