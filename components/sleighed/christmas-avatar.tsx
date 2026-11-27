import { avatarById } from "@/lib/avatars"
import { cn } from "@/lib/utils"

export function ChristmasAvatar({ id, size = "md", className }: { id?: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const a = avatarById(id)
  const s = { sm: "size-8 text-base", md: "size-10 text-xl", lg: "size-14 text-3xl" }[size]
  return (
    <span
      className={cn("inline-grid shrink-0 place-items-center rounded-full leading-none shadow-sm ring-2 ring-background", s, className)}
      style={{ backgroundColor: a.bg }}
      aria-hidden
    >
      {a.emoji}
    </span>
  )
}
