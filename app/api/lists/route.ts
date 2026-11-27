import { handle, isGuest, requireUser } from "@/lib/auth"
import { SAMPLE_LIST } from "@/lib/guard"
import { userFamilies } from "@/lib/membership"

// GET — the families the signed-in user can open: theirs, any they've joined, and the sample.
export const GET = handle(async () => {
  const user = await requireUser()
  const sample = { id: SAMPLE_LIST, name: "Sample family", own: false }
  if (isGuest(user.id)) return Response.json({ lists: [sample] })
  const mine = userFamilies(user.id).map((f) => ({ id: f.id, name: f.name, own: f.role === "owner" }))
  return Response.json({ lists: [...mine.filter((f) => f.id !== SAMPLE_LIST), sample] })
})
