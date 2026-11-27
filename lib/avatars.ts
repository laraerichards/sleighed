// Christmas avatars people pick when they join. Shared by client and server.
export const AVATARS = [
  { id: "santa", emoji: "🎅", label: "Santa", bg: "#c6303e" },
  { id: "mrs-claus", emoji: "🤶", label: "Mrs. Claus", bg: "#d9485a" },
  { id: "elf", emoji: "🧝", label: "Elf", bg: "#2f7d4f" },
  { id: "reindeer", emoji: "🦌", label: "Reindeer", bg: "#8a5a3c" },
  { id: "snowman", emoji: "⛄", label: "Snowman", bg: "#7fb2d9" },
  { id: "penguin", emoji: "🐧", label: "Penguin", bg: "#2e3f5c" },
  { id: "polar-bear", emoji: "🐻‍❄️", label: "Polar bear", bg: "#a9c9df" },
  { id: "tree", emoji: "🎄", label: "Tree", bg: "#1f6b43" },
  { id: "cookie", emoji: "🍪", label: "Cookie", bg: "#c98a45" },
  { id: "star", emoji: "🌟", label: "Star", bg: "#e0a92b" },
  { id: "gift", emoji: "🎁", label: "Gift", bg: "#b8323f" },
  { id: "stocking", emoji: "🧦", label: "Stocking", bg: "#3d8b5c" },
] as const

export type AvatarId = (typeof AVATARS)[number]["id"]

export function avatarById(id: string | undefined | null) {
  return AVATARS.find((a) => a.id === id) ?? AVATARS[0]
}

/** A tiny SVG data URI so the avatar also shows in Stream Chat (which renders user.image). */
export function avatarImage(id: string | undefined | null) {
  const a = avatarById(id)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${a.bg}"/><text x="32" y="42" font-size="34" text-anchor="middle">${a.emoji}</text></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}
