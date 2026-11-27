"use client"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { GRINCH_LABEL, grinchIndex, type Deal, type GrinchVerdict } from "@/lib/types"
import { cn } from "@/lib/utils"
import { money } from "./brand"

const STYLE: Record<GrinchVerdict, string> = {
  genuine: "bg-evergreen text-white",
  fair: "bg-secondary text-secondary-foreground",
  inflated: "bg-destructive text-white",
  unverified: "bg-muted text-muted-foreground",
}
const EMOJI: Record<GrinchVerdict, string> = { genuine: "⭐", fair: "👍", inflated: "😾", unverified: "🔍" }

function explain(d: Deal, g: ReturnType<typeof grinchIndex>): string {
  const adv = g.advertised != null && g.advertised > 0 ? `${g.advertised}% off` : null
  switch (g.verdict) {
    case "inflated":
      return `The store says ${adv ?? "it's on sale"}, but it usually sells for about ${money(d.typical_price)}, so the real saving is only ${g.trueDiscount}%. The "was" price looks padded to make the discount seem bigger.`
    case "genuine":
      return g.trueDiscount != null
        ? `${money(d.price)} is ${g.trueDiscount}% below its usual ${money(d.typical_price)}${g.nearLow ? " and close to its lowest recent price" : ""}. A real bargain.`
        : `A price-history site confirms ${money(d.price)} is a genuine low for this item.`
    case "fair":
      return g.trueDiscount != null
        ? `${money(d.price)} is close to its usual ${money(d.typical_price)}. Not a steal, not a rip-off.`
        : `No big discount, but a solid pick at a fair price.`
    default:
      return `We couldn't find price history for this one, so we can't tell whether ${adv ? `"${adv}"` : "the price"} is a real deal. Check before you buy.`
  }
}

export function GrinchBadge({ deal }: { deal: Deal }) {
  const g = grinchIndex(deal)
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        className={cn(
          "inline-flex h-5 cursor-help items-center gap-1 rounded-4xl px-2 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
          STYLE[g.verdict]
        )}
        aria-label={`Grinch Index: ${GRINCH_LABEL[g.verdict]}. What does this mean?`}
      >
        {EMOJI[g.verdict]} {GRINCH_LABEL[g.verdict]}
      </PopoverTrigger>
      <PopoverContent className="w-72 text-sm">
        <div className="font-heading font-semibold">{EMOJI[g.verdict]} {GRINCH_LABEL[g.verdict]}</div>
        <p className="mt-1">{explain(deal, g)}</p>
        <GrinchLegend className="mt-3 border-t pt-2" />
      </PopoverContent>
    </Popover>
  )
}

export function GrinchLegend({ className }: { className?: string }) {
  return (
    <div className={cn("text-xs text-muted-foreground", className)}>
      <p className="mb-1">
        The <span className="font-semibold text-foreground">Grinch Index</span> compares today&apos;s price with what the item
        <em> usually</em> sells for, not the store&apos;s &quot;was&quot; price.
      </p>
      <ul className="flex flex-col gap-0.5">
        <li>⭐ <b>Real deal</b>: clearly below its usual price</li>
        <li>👍 <b>Fair price</b>: about normal, still a good pick</li>
        <li>😾 <b>Grinch alert</b>: the discount is inflated</li>
        <li>🔍 <b>Unverified</b>: no price history found</li>
      </ul>
    </div>
  )
}

export function GrinchHelp() {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        className="grid size-7 cursor-help place-items-center rounded-full border text-sm font-bold text-muted-foreground hover:border-primary hover:text-primary"
        aria-label="What is a Grinch alert?"
      >
        ?
      </PopoverTrigger>
      <PopoverContent className="w-72">
        <div className="mb-1 font-heading font-semibold">😾 What&apos;s a Grinch alert?</div>
        <p className="mb-2 text-sm">
          A deal where the &quot;% off&quot; is mostly marketing: the store raised the &quot;was&quot; price, so the real saving is
          tiny or none.
        </p>
        <GrinchLegend />
      </PopoverContent>
    </Popover>
  )
}
