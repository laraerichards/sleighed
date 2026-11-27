import { AuthError, handle, isGuest, requireUser } from "@/lib/auth"
import { avatarImage } from "@/lib/avatars"
import { SAMPLE_LIST, assertMember, inviteList } from "@/lib/guard"
import { addMember, familyById, userFamilies } from "@/lib/membership"
import { apiKey, ensureFamilyChannel, ensureList, familyChannelId, secretAccessFor, stream } from "@/lib/stream-server"
import { slugify } from "@/lib/types"

/*
 * GET ?list=<familyId>&invite=<token> — opens a family's list for the signed-in user and returns a
 * Stream token (Feeds + Chat) plus the secret feeds/chats they may see. You can open a family you're
 * in, the look-only sample family, or a family whose invite link you hold (which makes you a member).
 * 409 { needsFamily } when you aren't in any family yet.
 */
export const GET = handle(async (req: Request) => {
  const user = await requireUser()
  const { searchParams } = new URL(req.url)
  const inviteToken = searchParams.get("invite")
  const invited = inviteList(inviteToken)
  if (inviteToken && !invited) throw new AuthError(410, "That invite link has expired. Ask for a new one.")
  const asked = searchParams.get("list") ? slugify(searchParams.get("list")!) : null

  let listId: string
  if (isGuest(user.id)) listId = SAMPLE_LIST
  else if (invited) {
    listId = invited
    addMember(listId, user.id)
  } else if (asked && (asked === SAMPLE_LIST || userFamilies(user.id).some((f) => f.id === asked))) listId = asked
  else {
    const mine = userFamilies(user.id)
    if (!mine.length) return Response.json({ needsFamily: true }, { status: 409 })
    listId = mine[0].id
  }
  if (listId !== SAMPLE_LIST) await assertMember(listId, user.id)

  const family = familyById(listId)
  if (!family) throw new AuthError(404, "That family doesn't exist any more.")

  const c = stream()
  await c.upsertUsers([{ id: user.id, name: user.username, role: "user", image: avatarImage(user.avatar), custom: { avatar: user.avatar } }])
  await ensureList(listId, user.id)
  // The sample family is look-only: visitors can read it but aren't added to its chat.
  if (listId !== SAMPLE_LIST && !isGuest(user.id)) await ensureFamilyChannel(listId, [user.id])
  const { secretFeedIds, secretChannels } = await secretAccessFor(listId, user.id)

  return Response.json({
    apiKey: apiKey(),
    userId: user.id,
    userName: user.username,
    avatar: user.avatar,
    listId,
    listName: family.name,
    ownerId: family.owner_id,
    isOwner: family.owner_id === user.id,
    readOnly: listId === SAMPLE_LIST,
    token: c.generateUserToken({ user_id: user.id }),
    channelId: familyChannelId(listId),
    secretFeedIds,
    secretChannels,
  })
})
