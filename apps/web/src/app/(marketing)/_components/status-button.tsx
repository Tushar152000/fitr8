import Link from "next/link";

/** The lime primary button and the outline one, as on the landing page. */
export function StatusButton({
  href,
  onClick,
  variant = "primary",
  children,
}: {
  href?: string;
  onClick?: () => void;
  variant?: "primary" | "outline";
  children: React.ReactNode;
}) {
  const cls =
    variant === "primary"
      ? "inline-flex h-12 items-center gap-2 rounded-full bg-[#d4f54a] px-6 text-[15px] font-semibold text-black transition-[filter,transform] hover:brightness-95 active:scale-[0.98]"
      : "inline-flex h-12 items-center gap-2 rounded-full border border-white/15 px-6 text-[15px] font-semibold text-white transition-colors hover:border-white/40";
  return href ? (
    <Link href={href} className={cls}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}
