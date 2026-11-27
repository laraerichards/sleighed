import { HugeiconsIcon } from "@hugeicons/react"
import { GiftIcon } from "@hugeicons/core-free-icons"
import { cn } from "@/lib/utils"

export function Logo({ size = "md", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  const s = { sm: "size-9", md: "size-12", lg: "size-20" }[size]
  const icon = { sm: 20, md: 26, lg: 44 }[size]
  return (
    <div
      className={cn(
        "relative grid shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-md -rotate-6",
        s,
        className
      )}
    >
      <HugeiconsIcon icon={GiftIcon} size={icon} strokeWidth={2} />
      <span className="absolute -right-1 -top-1 size-3 rounded-full bg-gold ring-2 ring-background" />
    </div>
  )
}

export function Wordmark({ tagline = true, className }: { tagline?: boolean; className?: string }) {
  return (
    <div className={cn("leading-none", className)}>
      <div className="font-heading text-2xl font-bold tracking-tight">
        <span className="text-primary">Sleigh</span>
        <span className="text-evergreen">ed</span>
      </div>
      {tagline && <div className="mt-1 text-xs font-semibold text-muted-foreground">Christmas shopping, conquered.</div>}
    </div>
  )
}

export function money(n: number | null | undefined) {
  if (n == null) return "—"
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 })
}
