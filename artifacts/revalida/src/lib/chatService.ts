import { supabase } from "@/lib/supabase";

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
