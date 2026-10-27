// SVG Logos para os Marketplaces
// Use como: <AmazonLogo className="w-12 h-12" />

export function AmazonLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      <path
        d="M5 45c0-5.52 4.48-10 10-10s10 4.48 10 10v10c0 5.52-4.48 10-10 10S5 60.52 5 55V45z"
        fill="#FF9900"
      />
      <path
        d="M30 35c0-5.52 4.48-10 10-10s10 4.48 10 10v20c0 5.52-4.48 10-10 10s-10-4.48-10-10V35z"
        fill="#FF9900"
      />
      <path
        d="M55 25c0-5.52 4.48-10 10-10s10 4.48 10 10v30c0 5.52-4.48 10-10 10s-10-4.48-10-10V25z"
        fill="#FF9900"
      />
      <path
        d="M50 70c-13.81 0-25-11.19-25-25s11.19-25 25-25 25 11.19 25 25-11.19 25-25 25z"
        fill="none"
        stroke="#000"
        strokeWidth="2"
      />
    </svg>
  );
}

export function MercadoLivreLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Yellow background */}
      <rect width="100" height="100" fill="#FFE600" />
      {/* M shape */}
      <path
        d="M20 35L35 55L35 75M50 35L50 75M65 35L50 55L65 75"
        stroke="#000"
        strokeWidth="8"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ShopeeLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Red background */}
      <rect width="100" height="100" fill="#EE3D2B" />
      {/* Shopee text - stylized S */}
      <path d="M45 30C45 30 55 25 60 30C65 35 60 40 55 42C50 44 45 40 45 35Z" fill="#FFF" />
      <circle cx="50" cy="50" r="12" fill="#FFF" />
      <path
        d="M45 60C45 65 50 70 55 70C60 70 65 65 65 60"
        stroke="#FFF"
        strokeWidth="3"
        fill="none"
      />
    </svg>
  );
}

export function AliExpressLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Red background */}
      <rect width="100" height="100" fill="#E02E04" />
      {/* Stylized A */}
      <path
        d="M30 70L50 25L70 70M40 55H60"
        stroke="#FFF"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function EbayLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* eBay colored squares */}
      <rect x="10" y="25" width="20" height="20" fill="#E53238" />
      <rect x="35" y="25" width="20" height="20" fill="#F5AF2D" />
      <rect x="60" y="25" width="20" height="20" fill="#F1B220" />

      <rect x="10" y="50" width="20" height="20" fill="#F1B220" />
      <rect x="35" y="50" width="20" height="20" fill="#E53238" />
      <rect x="60" y="50" width="20" height="20" fill="#F5AF2D" />
    </svg>
  );
}

export function EtsyLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Green background */}
      <rect width="100" height="100" fill="#F1641E" />
      {/* E shape */}
      <path
        d="M25 30H70M25 50H65M25 70H70M25 30V70"
        stroke="#FFF"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TikTokShopLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Black background */}
      <rect width="100" height="100" fill="#000" />
      {/* TikTok musical notes */}
      <path
        d="M45 30L45 70M55 25L55 65"
        stroke="#00D9FF"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="45" cy="30" r="4" fill="#25F4EE" />
      <circle cx="55" cy="25" r="4" fill="#FE2C55" />
    </svg>
  );
}

export function AwinLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Blue background */}
      <rect width="100" height="100" fill="#0066FF" />
      {/* Network nodes */}
      <circle cx="50" cy="40" r="6" fill="#FFF" />
      <circle cx="35" cy="60" r="6" fill="#FFF" />
      <circle cx="65" cy="60" r="6" fill="#FFF" />
      <circle cx="50" cy="75" r="6" fill="#FFF" />
      {/* Connections */}
      <line x1="50" y1="40" x2="35" y2="60" stroke="#FFF" strokeWidth="2" />
      <line x1="50" y1="40" x2="65" y2="60" stroke="#FFF" strokeWidth="2" />
      <line x1="35" y1="60" x2="50" y2="75" stroke="#FFF" strokeWidth="2" />
      <line x1="65" y1="60" x2="50" y2="75" stroke="#FFF" strokeWidth="2" />
    </svg>
  );
}

export function ShopeeAfiliadoLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Orange background */}
      <rect width="100" height="100" fill="#FF6B6B" />
      {/* Shopee bag shape */}
      <path
        d="M35 35C35 35 35 25 50 25C65 25 65 35 65 35L65 60C65 70 60 75 50 75C40 75 35 70 35 60Z"
        stroke="#FFF"
        strokeWidth="3"
        fill="none"
      />
      <line x1="40" y1="40" x2="60" y2="40" stroke="#FFF" strokeWidth="2" />
    </svg>
  );
}

// Map para fácil acesso
export const MARKETPLACE_LOGOS: Record<string, React.ComponentType<{ className?: string }>> = {
  amazon: AmazonLogo,
  "mercado-livre": MercadoLivreLogo,
  shopee: ShopeeLogo,
  aliexpress: AliExpressLogo,
  ebay: EbayLogo,
  etsy: EtsyLogo,
  "tiktok-shop": TikTokShopLogo,
  awin: AwinLogo,
};
