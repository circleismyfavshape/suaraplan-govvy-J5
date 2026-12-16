import type { AnchorHTMLAttributes } from "react";
import buttonStyles from "@/components/arc/button/button.module.css";

/** A link that looks like an Arc Button. Use it when the action goes to another page, and Arc's Button when it acts in place. */
export interface LinkButtonProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function LinkButton({ variant = "primary", size = "md", className, children, ...props }: LinkButtonProps) {
  const classes = [buttonStyles.button, buttonStyles[variant], buttonStyles[size], className].filter(Boolean).join(" ");
  return (
    <a {...props} className={classes} style={{ textDecoration: "none", ...props.style }}>
      {children}
    </a>
  );
}
