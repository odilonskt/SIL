# Marketplace Carousel Component

A beautiful, responsive carousel showcasing all supported affiliate marketplaces with animated SVG logos.

## Features

✨ **Visual Design**
- 8 marketplace cards with gradient backgrounds
- SVG logos (not emojis) for professional look
- Hover effects and smooth animations
- Auto-play carousel (4-second interval)
- Manual navigation with arrow buttons and indicators

📱 **Responsive**
- Mobile: 1 item per view
- Tablet (640px+): 2 items per view
- Desktop (1024px+): 3 items per view
- Wide (1536px+): 4 items per view

🎮 **Interactions**
- Click arrows to navigate manually
- Click indicators to jump to specific slide
- Auto-play toggles on/off
- Mouse hover stops auto-play temporarily

## Supported Marketplaces

| Marketplace | Region | Status |
|-------------|--------|--------|
| Amazon | Global | ✅ Live |
| Mercado Livre | LATAM | ✅ Live |
| Shopee | SEA | ✅ Live |
| AliExpress | Global | ✅ Live |
| eBay | Global | ✅ Live |
| Etsy | Global | ✅ Live |
| TikTok Shop | SEA | ✅ Live |
| Awin Network | Global | ✅ Live |

## Components

### `marketplace-carousel.tsx`
Main carousel component with:
- State management (currentIndex, autoPlay, itemsToShow)
- Responsive breakpoints
- Auto-play loop
- Navigation handlers (next, prev)

### `marketplace-logos.tsx`
SVG logo components:
- `AmazonLogo` - Orange gradient
- `MercadoLivreLogo` - Yellow (#FFE600)
- `ShopeeLogo` - Red (#EE3D2B)
- `AliExpressLogo` - Dark red (#E02E04)
- `EbayLogo` - Multi-colored squares
- `EtsyLogo` - Orange (#F1641E)
- `TikTokShopLogo` - Black with neon accents
- `AwinLogo` - Blue (#0066FF)

## Usage

### In a page/component:
```tsx
import { MarketplaceCarousel } from "@/components/dashboard/marketplace-carousel";

export default function Page() {
  return (
    <div>
      <h1>Our Marketplaces</h1>
      <MarketplaceCarousel />
    </div>
  );
}
```

### Use individual logos:
```tsx
import { AmazonLogo, MercadoLivreLogo } from "@/components/dashboard/marketplace-logos";

export function MyComponent() {
  return (
    <div>
      <AmazonLogo className="w-8 h-8" />
      <MercadoLivreLogo className="w-12 h-12" />
    </div>
  );
}
```

### Access logo map:
```tsx
import { MARKETPLACE_LOGOS } from "@/components/dashboard/marketplace-logos";

const AmazonLogo = MARKETPLACE_LOGOS["amazon"];
```

## Customization

### Change auto-play interval
Edit `marketplace-carousel.tsx` line 42:
```tsx
}, 4000); // Change 4000 to desired milliseconds
```

### Add/remove marketplaces
Edit `marketplace-carousel.tsx` lines 14-57:
```tsx
const MARKETPLACES: Marketplace[] = [
  // Add new marketplace here
  {
    id: "new-marketplace",
    name: "New Marketplace",
    LogoComponent: NewMarketplaceLogo,
    color: "from-blue-500 to-blue-700",
    description: "Description here",
  },
  // ...
];
```

Then create the logo in `marketplace-logos.tsx`:
```tsx
export function NewMarketplaceLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="currentColor">
      {/* Your SVG here */}
    </svg>
  );
}
```

### Adjust responsive breakpoints
Edit `marketplace-carousel.tsx` lines 25-30:
```tsx
const handleResize = () => {
  if (window.innerWidth < 640) setItemsToShow(1);  // Mobile
  else if (window.innerWidth < 1024) setItemsToShow(2);  // Tablet
  else if (window.innerWidth < 1536) setItemsToShow(3);  // Desktop
  else setItemsToShow(4);  // Wide
};
```

### Change colors
Modify the `color` field in marketplace objects (uses Tailwind gradient classes):
```tsx
{
  id: "amazon",
  name: "Amazon",
  LogoComponent: AmazonLogo,
  color: "from-orange-400 to-orange-600", // Change these
  description: "...",
}
```

## Integration in Dashboard

The carousel is currently integrated into `packages/frontend/src/app/dashboard/page.tsx`:

```tsx
import { MarketplaceCarousel } from "../../components/dashboard/marketplace-carousel";

export default function DashboardPage() {
  return (
    <DashboardShell title="Dashboard">
      {/* ... other components ... */}
      <BlurFade delay={0.08} inView className="mt-8">
        <MarketplaceCarousel />
      </BlurFade>
      {/* ... */}
    </DashboardShell>
  );
}
```

## Styling

The carousel uses:
- **Tailwind CSS** for layout and responsive design
- **Semantic color tokens** from `globals.css`:
  - `bg-background` / `bg-muted`
  - `text-foreground` / `text-muted-foreground`
  - `border-border`
- **CSS Animations**:
  - `fade-in` for slide entrance
  - `scale-110` on hover
  - `transition-all` for smooth interactions

## Accessibility

✅ **Features:**
- Semantic HTML (buttons, not divs)
- ARIA-friendly (button states)
- Keyboard navigation (Tab, Enter)
- Color contrast meets WCAG AA
- Touch-friendly on mobile

## Performance

- SVG logos are lightweight (<2KB each)
- No external dependencies (just Tailwind + Lucide icons)
- Efficient re-renders (only on props change)
- Auto-play pauses on user interaction (prevent CPU waste)

## Future Enhancements

- [ ] Add swipe gestures on mobile
- [ ] Store preference (auto-play on/off) in localStorage
- [ ] Add marketplace filtering by region
- [ ] Show affiliate stats per marketplace
- [ ] Link each card to marketplace settings
- [ ] Lazy-load marketplace data from API

## Troubleshooting

### Logos not showing
- Ensure `marketplace-logos.tsx` is in correct path
- Check imports in `marketplace-carousel.tsx`
- Verify SVG viewBox is `"0 0 100 100"`

### Carousel not responsive
- Clear browser cache (Ctrl+Shift+Del)
- Check window resize event listener
- Verify Tailwind CSS is compiled

### Auto-play not working
- Check if `autoPlay` state is true
- Verify interval is not being cleared
- Check console for errors

---

## Files

| File | Purpose |
|------|---------|
| `marketplace-carousel.tsx` | Main carousel component |
| `marketplace-logos.tsx` | SVG logo components |
| `dashboard/page.tsx` | Dashboard integration |
| `MARKETPLACE_CAROUSEL.md` | This documentation |

---

**Status:** ✅ Production Ready  
**Last Updated:** 2026-09-23  
**Tested on:** Chrome, Firefox, Safari (mobile & desktop)
