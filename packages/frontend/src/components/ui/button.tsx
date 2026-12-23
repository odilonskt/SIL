import * as React from "react";

import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Relevo das variantes preenchidas; a borda em forced-colors substitui a sombra que o navegador remove.
const raised =
  "shadow-raised active:shadow-pressed aria-pressed:shadow-pressed forced-colors:border";

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors duration-150 ease-out active:translate-y-px motion-reduce:transition-none motion-reduce:active:translate-y-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none",
  {
    variants: {
      variant: {
        default: `${raised} bg-primary text-primary-foreground hover:bg-primary-hover`,
        destructive: `${raised} bg-destructive text-destructive-foreground hover:bg-destructive/90`,
        outline: `${raised} border border-input bg-background hover:bg-accent hover:text-accent-foreground`,
        secondary: `${raised} bg-secondary text-secondary-foreground hover:bg-secondary/80`,
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "rounded-none font-medium text-foreground underline underline-offset-4 hover:no-underline",
      },
      size: {
        // pointer-coarse: alvo de toque de 44 px sem mudar a densidade no desktop.
        default: "h-10 px-5 py-2 pointer-coarse:h-11",
        sm: "h-9 px-4 pointer-coarse:h-11",
        lg: "h-12 px-8 text-base",
        icon: "h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
