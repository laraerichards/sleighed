import { AuthError, handle, requireUser } from "@/lib/auth"
import { SAMPLE_LIST, assertOwner, createInvite } from "@/lib/guard"

// POST { listId } — the family owner makes an invite link. Whoever opens it (and signs in) joins.
export const POST = handle(async (req: Request) => {
  const user = await requireUser()
  const { listId = "" } = (await req.json()) as { listId?: string }
  if (listId === SAMPLE_LIST) throw new AuthError(403, "The sample family can't take invites.")
  assertOwner(listId, user.id)
  const { token, expiresInDays } = createInvite(listId, user.id)
  return Response.json({ token, expiresInDays })
})
