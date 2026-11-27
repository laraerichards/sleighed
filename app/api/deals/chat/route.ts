import { isHiddenFrom } from "@/lib/people"
import { AuthError, handle, isGuest, requireUser } from "@/lib/auth"
import { SAMPLE_LIST, assertMember } from "@/lib/guard"
import { ensureGiftChannel, secretFeeds, stream } from "@/lib/stream-server"

// POST { listId, activityId } — open the chat for one gift. Members only; secret gifts never
// include the people they're hidden from.
export const POST = handle(async (req: Request) => {
  const me = await requireUser()
  const { listId = "", activityId = "" } = (await req.json()) as { listId?: string; activityId?: string }
  if (isGuest(me.id) || listId === SAMPLE_LIST) throw new AuthError(403, "Gift chats are for your own family. Create an account to try them.")
  await assertMember(listId, me.id)

  const { activity } = await stream().feeds.getActivity({ id: activityId })
  const feeds = activity.feeds ?? []
  const secretFeed = feeds.find((f) => f.startsWith(`secret:${listId}--`))
  if (!secretFeed && !feeds.includes(`deals:${listId}`)) throw new AuthError(404, "That gift isn't on this list.")
  const hiddenFrom = secretFeed ? ((await secretFeeds(listId)).find((s) => `secret:${s.feedId}` === secretFeed)?.hiddenFrom ?? []) : []
  if (isHiddenFrom(hiddenFrom, me.id)) throw new AuthError(404, "That gift isn't on this list.")

  return Response.json({ channelId: await ensureGiftChannel(listId, activity, hiddenFrom) })
})
