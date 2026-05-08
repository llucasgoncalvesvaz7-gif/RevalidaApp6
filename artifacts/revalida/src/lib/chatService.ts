import { supabase } from "@/lib/supabase";

// ── Shared types ───────────────────────────────────────────────────────────────

export type ChatMessage = {
  id: string;
  user_id: string;
  room_type: string;
  room_id: string;
  message: string;
  sender_name: string;
  sender_avatar_url: string | null;
  created_at: string;
};

export type DirectConversation = {
  roomId: string;
  partnerId: string;
  partnerName: string;
  partnerAvatarUrl: string | null;
  lastMessage: string;
  lastMessageAt: string;
};

export type GroupConversation = {
  groupId: string;
  name: string;
  lastMessage: string;
  lastMessageAt: string;
};

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * Builds a deterministic room ID for two users so that A→B and B→A always
 * yield the same room. Sorting the UUIDs alphabetically guarantees this.
 */
export function buildDirectRoomId(userA: string, userB: string): string {
  return ["direct", ...[userA, userB].sort()].join(":");
}

// ── Global chat ────────────────────────────────────────────────────────────────

const GLOBAL_ROOM_TYPE = "global";
const GLOBAL_ROOM_ID = "global";

export async function fetchGlobalMessages(limit = 100): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("room_type", GLOBAL_ROOM_TYPE)
    .eq("room_id", GLOBAL_ROOM_ID)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data ?? []) as ChatMessage[];
}

export async function sendGlobalMessage(
  userId: string,
  message: string,
  senderName: string,
  senderAvatarUrl?: string | null,
): Promise<ChatMessage> {
  const trimmed = message.trim();
  if (!trimmed) throw new Error("Mensagem não pode ser vazia");

  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      user_id: userId,
      room_type: GLOBAL_ROOM_TYPE,
      room_id: GLOBAL_ROOM_ID,
      message: trimmed,
      sender_name: senderName,
      sender_avatar_url: senderAvatarUrl ?? null,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as ChatMessage;
}

export function subscribeToGlobalMessages(
  onMessage: (msg: ChatMessage) => void,
): () => void {
  const channel = supabase
    .channel("chat_global_realtime")
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `room_type=eq.${GLOBAL_ROOM_TYPE}`,
      },
      (payload) => {
        onMessage(payload.new as ChatMessage);
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Direct (1:1) chat ──────────────────────────────────────────────────────────

const DIRECT_ROOM_TYPE = "direct";

export async function fetchDirectMessages(
  roomId: string,
  limit = 100,
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("room_type", DIRECT_ROOM_TYPE)
    .eq("room_id", roomId)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data ?? []) as ChatMessage[];
}

export async function sendDirectMessage(
  userId: string,
  roomId: string,
  message: string,
  senderName: string,
  senderAvatarUrl?: string | null,
): Promise<ChatMessage> {
  const trimmed = message.trim();
  if (!trimmed) throw new Error("Mensagem não pode ser vazia");

  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      user_id: userId,
      room_type: DIRECT_ROOM_TYPE,
      room_id: roomId,
      message: trimmed,
      sender_name: senderName,
      sender_avatar_url: senderAvatarUrl ?? null,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as ChatMessage;
}

export function subscribeToDirectMessages(
  roomId: string,
  onMessage: (msg: ChatMessage) => void,
): () => void {
  // Channel name must be unique per room — replace colons which Supabase
  // treats as special characters in some contexts.
  const channelName = `chat_direct_${roomId.replace(/:/g, "_")}`;
  const channel = supabase
    .channel(channelName)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `room_id=eq.${roomId}`,
      },
      (payload) => {
        onMessage(payload.new as ChatMessage);
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

/**
 * Subscribes to ALL new direct messages (any room).
 * `uid` makes the channel name unique per call-site to avoid conflicts
 * when multiple components subscribe independently.
 */
export function subscribeToAllDirectMessages(
  onMessage: (msg: ChatMessage) => void,
  uid = "default",
): () => void {
  const channel = supabase
    .channel(`chat_all_direct_${uid}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `room_type=eq.${DIRECT_ROOM_TYPE}`,
      },
      (payload) => {
        onMessage(payload.new as ChatMessage);
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Direct conversation list ───────────────────────────────────────────────────

/**
 * Returns all direct conversations the current user has participated in,
 * each with the partner's profile and the last message preview.
 * Uses 2 queries: one for messages, one for partner profiles (no N+1).
 */
export async function fetchDirectConversations(
  currentUserId: string,
): Promise<DirectConversation[]> {
  const { data, error } = await supabase
    .from("chat_messages")
    .select("id, user_id, room_id, message, created_at")
    .eq("room_type", DIRECT_ROOM_TYPE)
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) throw new Error(error.message);

  type Row = {
    id: string;
    user_id: string;
    room_id: string;
    message: string;
    created_at: string;
  };
  const rows = (data ?? []) as Row[];

  const seenRooms = new Map<string, Row>();
  for (const row of rows) {
    const parts = row.room_id.split(":");
    if (parts.length !== 3 || parts[0] !== "direct") continue;
    if (parts[1] !== currentUserId && parts[2] !== currentUserId) continue;
    if (!seenRooms.has(row.room_id)) {
      seenRooms.set(row.room_id, row);
    }
  }

  if (seenRooms.size === 0) return [];

  type Pending = {
    roomId: string;
    partnerId: string;
    lastMessage: string;
    lastMessageAt: string;
  };
  const pending: Pending[] = [];
  for (const [roomId, last] of seenRooms.entries()) {
    const parts = roomId.split(":");
    const partnerId = parts[1] === currentUserId ? parts[2] : parts[1];
    pending.push({
      roomId,
      partnerId,
      lastMessage: last.message,
      lastMessageAt: last.created_at,
    });
  }

  const partnerIds = pending.map((p) => p.partnerId);
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, name, display_name, avatar_url")
    .in("id", partnerIds);

  type Profile = {
    id: string;
    name: string;
    display_name: string | null;
    avatar_url: string | null;
  };
  const profileMap = new Map<string, Profile>();
  for (const p of (profiles ?? []) as Profile[]) {
    profileMap.set(p.id, p);
  }

  return pending
    .map((c) => {
      const prof = profileMap.get(c.partnerId);
      return {
        roomId: c.roomId,
        partnerId: c.partnerId,
        partnerName:
          prof?.display_name?.trim() || prof?.name?.trim() || "Usuário",
        partnerAvatarUrl: prof?.avatar_url ?? null,
        lastMessage: c.lastMessage,
        lastMessageAt: c.lastMessageAt,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.lastMessageAt).getTime() -
        new Date(a.lastMessageAt).getTime(),
    );
}

// ── Group chat ─────────────────────────────────────────────────────────────────

const GROUP_ROOM_TYPE = "group";

/**
 * Creates a group and adds all members (currentUserId is always included).
 * Returns the new group's ID.
 */
export async function createGroup(
  name: string,
  memberIds: string[],
  currentUserId: string,
): Promise<string> {
  const { data: group, error: gErr } = await supabase
    .from("chat_groups")
    .insert({ name: name.trim(), created_by: currentUserId })
    .select("id")
    .single();

  if (gErr) throw new Error(gErr.message);
  const groupId = (group as { id: string }).id;

  const allMembers = [...new Set([currentUserId, ...memberIds])];
  const { error: mErr } = await supabase
    .from("chat_group_members")
    .insert(allMembers.map((uid) => ({ group_id: groupId, user_id: uid })));

  if (mErr) throw new Error(mErr.message);
  return groupId;
}

/**
 * Returns all groups the current user belongs to, each with the last message
 * preview. Uses 3 queries (memberships → groups → messages).
 */
export async function fetchUserGroups(
  currentUserId: string,
): Promise<GroupConversation[]> {
  // 1. Group IDs for this user
  const { data: memberships, error: mErr } = await supabase
    .from("chat_group_members")
    .select("group_id")
    .eq("user_id", currentUserId);

  if (mErr) throw new Error(mErr.message);

  type Membership = { group_id: string };
  const groupIds = (memberships ?? []).map((m: Membership) => m.group_id);
  if (groupIds.length === 0) return [];

  // 2. Group metadata
  const { data: groups, error: gErr } = await supabase
    .from("chat_groups")
    .select("id, name")
    .in("id", groupIds);

  if (gErr) throw new Error(gErr.message);

  // 3. Most recent message per group (client-side grouping)
  const { data: messages } = await supabase
    .from("chat_messages")
    .select("room_id, message, created_at")
    .eq("room_type", GROUP_ROOM_TYPE)
    .in("room_id", groupIds)
    .order("created_at", { ascending: false })
    .limit(groupIds.length * 20);

  type MsgRow = { room_id: string; message: string; created_at: string };
  const lastMsgMap = new Map<string, MsgRow>();
  for (const m of (messages ?? []) as MsgRow[]) {
    if (!lastMsgMap.has(m.room_id)) lastMsgMap.set(m.room_id, m);
  }

  return ((groups ?? []) as { id: string; name: string }[])
    .map((g) => {
      const last = lastMsgMap.get(g.id);
      return {
        groupId: g.id,
        name: g.name,
        lastMessage: last?.message ?? "",
        lastMessageAt: last?.created_at ?? "",
      };
    })
    .sort((a, b) => {
      if (!a.lastMessageAt && !b.lastMessageAt) return 0;
      if (!a.lastMessageAt) return 1;
      if (!b.lastMessageAt) return -1;
      return (
        new Date(b.lastMessageAt).getTime() -
        new Date(a.lastMessageAt).getTime()
      );
    });
}

export async function fetchGroupMessages(
  groupId: string,
  limit = 100,
): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from("chat_messages")
    .select("*")
    .eq("room_type", GROUP_ROOM_TYPE)
    .eq("room_id", groupId)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data ?? []) as ChatMessage[];
}

export async function sendGroupMessage(
  userId: string,
  groupId: string,
  message: string,
  senderName: string,
  senderAvatarUrl?: string | null,
): Promise<ChatMessage> {
  const trimmed = message.trim();
  if (!trimmed) throw new Error("Mensagem não pode ser vazia");

  const { data, error } = await supabase
    .from("chat_messages")
    .insert({
      user_id: userId,
      room_type: GROUP_ROOM_TYPE,
      room_id: groupId,
      message: trimmed,
      sender_name: senderName,
      sender_avatar_url: senderAvatarUrl ?? null,
    })
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data as ChatMessage;
}

export function subscribeToGroupMessages(
  groupId: string,
  onMessage: (msg: ChatMessage) => void,
): () => void {
  const channel = supabase
    .channel(`chat_group_${groupId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "chat_messages",
        filter: `room_id=eq.${groupId}`,
      },
      (payload) => {
        onMessage(payload.new as ChatMessage);
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
