import { WHATSAPP_ICON } from "@/lib/contracts-lite";

/** The WhatsApp logo (brand green by default); decorative, so the link around it names the action. */
export function WhatsAppIcon({
  className,
  color = WHATSAPP_ICON.color,
}: {
  className?: string;
  color?: string;
}) {
  return (
    <svg
      viewBox={WHATSAPP_ICON.viewBox}
      className={className}
      fill={color}
      aria-hidden
      focusable="false"
    >
      <path d={WHATSAPP_ICON.path} />
    </svg>
  );
}
