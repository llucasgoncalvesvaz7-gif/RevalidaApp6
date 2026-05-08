import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, Loader2, Users } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useLocation, useParams } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { ChatMessageBubble } from "@/components/chat/ChatMessageBubble";
import { ChatInputBar } from "@/components/chat/ChatInputBar";
import {
  fetchGroupMessages,
  sendGroupMessage,
  subscribeToGroupMessages,
  type ChatMessage,
} from "@/lib/chatService";

// ── Formatting helpers ─────────────────────────────────────────────────────────

function formatMessageTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (isToday(d)) return format(d, "HH:mm");
    if (isYesterday(d)) return `ontem ${format(d, "HH:mm")}`;
    return format(d, "dd/MM HH:mm", { locale: ptBR });
  } catch {
    return "";
  }
}

function formatDayLabel(iso: string): string {
  try {
    const d = new Date(iso);
    if (isToday(d)) return "Hoje";
    if (isYesterday(d)) return "Ontem";
    return format(d, "EEEE, dd 'de' MMMM", { locale: ptBR });
  } catch {
    return "";
  }
}

function isSameDay(a: string, b: string): boolean {
  try {
    return new Date(a).toDateString() === new Date(b).toDateString();
  } catch {
    return false;
  }
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function ChatGroup() {
  const { groupId } = useParams<{ groupId: string }>();
  const { user, profile } = useAuth();
  const [, setLocation] = useLocation();

  const currentUserId = user?.id ?? null;
  const senderName =
    profile?.display_name || profile?.name || user?.name || "Usuário";

  const [groupName, setGroupName] = useState<string | null>(null);
  const [groupLoading, setGroupLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const seenIds = useRef<Set<string>>(new Set());
  const bottomRef = useRef<HTMLDivElement>(null);

  // Fetch group metadata + verify membership
  useEffect(() => {
    if (!groupId || !currentUserId) return;
    setGroupLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("chat_groups")
        .select("id, name")
        .eq("id", groupId)
        .single();
      if (error || !data) {
        toast.error("Grupo não encontrado");
        setLocation("/conversas");
      } else {
        setGroupName((data as { id: string; name: string }).name);
      }
      setGroupLoading(false);
    })();
  }, [groupId, currentUserId, setLocation]);

  const appendMessage = useCallback((msg: ChatMessage) => {
    if (seenIds.current.has(msg.id)) return;
    seenIds.current.add(msg.id);
    setMessages((prev) => [...prev, msg]);
  }, []);

  const scrollToBottom = useCallback((smooth = false) => {
    bottomRef.current?.scrollIntoView({
      behavior: smooth ? "smooth" : "instant",
    });
  }, []);

  // Fetch messages
  useEffect(() => {
    if (!groupId) return;
    setMessagesLoading(true);
    seenIds.current = new Set();
    fetchGroupMessages(groupId, 100)
      .then((msgs) => {
        seenIds.current = new Set(msgs.map((m) => m.id));
        setMessages(msgs);
      })
      .catch(() => toast.error("Não foi possível carregar as mensagens"))
      .finally(() => setMessagesLoading(false));
  }, [groupId]);

  useEffect(() => {
    if (!messagesLoading) scrollToBottom(false);
  }, [messagesLoading, scrollToBottom]);

  useEffect(() => {
    if (messages.length > 0) scrollToBottom(true);
  }, [messages.length, scrollToBottom]);

  // Realtime subscription for this group
  useEffect(() => {
    if (!groupId) return;
    const unsubscribe = subscribeToGroupMessages(groupId, appendMessage);
    return unsubscribe;
  }, [groupId, appendMessage]);

  const handleSend = useCallback(
    async (text: string) => {
      if (!currentUserId || !groupId) return;
      setSending(true);
      try {
        await sendGroupMessage(currentUserId, groupId, text, senderName);
      } catch {
        toast.error("Não foi possível enviar a mensagem");
      } finally {
        setSending(false);
      }
    },
    [currentUserId, groupId, senderName],
  );

  return (
    <div className="min-h-[100dvh] flex flex-col bg-background text-foreground">
      {/* ── Header ────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 backdrop-blur-xl bg-background/80 border-b border-border shadow-sm shrink-0">
        <div className="flex items-center gap-3 h-16 max-w-3xl mx-auto px-4">
          <button
            onClick={() => setLocation("/conversas")}
            className="p-2 -ml-2 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0"
            aria-label="Voltar"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          {groupLoading ? (
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-muted animate-pulse shrink-0" />
              <div className="h-4 w-32 bg-muted rounded animate-pulse" />
            </div>
          ) : (
            <>
              <div className="h-9 w-9 rounded-full gradient-primary flex items-center justify-center shrink-0 border border-border/60">
                <Users className="h-4 w-4 text-white" strokeWidth={2} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-sm leading-tight truncate">
                  {groupName ?? "Grupo"}
                </span>
                <span className="text-xs text-muted-foreground leading-tight mt-0.5">
                  Grupo de estudo
                </span>
              </div>
            </>
          )}
        </div>
      </header>

      {/* ── Messages ──────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-4 py-3 max-w-3xl w-full mx-auto">
        {messagesLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : messages.length === 0 ? (
          <EmptyGroup groupName={groupName ?? "Grupo"} />
        ) : (
          <div className="space-y-0.5">
            <AnimatePresence initial={false}>
              {messages.map((msg, idx) => {
                const prev = messages[idx - 1];
                const isOwn = msg.user_id === currentUserId;
                const showDayLabel =
                  !prev || !isSameDay(prev.created_at, msg.created_at);
                const isSameSenderAsPrev =
                  prev && prev.user_id === msg.user_id && !showDayLabel;

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    {showDayLabel && (
                      <div className="flex items-center justify-center py-3">
                        <span className="text-[11px] font-medium text-muted-foreground bg-muted/60 px-3 py-1 rounded-full border border-border/40">
                          {formatDayLabel(msg.created_at)}
                        </span>
                      </div>
                    )}
                    <div className={isSameSenderAsPrev ? "mt-0.5" : "mt-3"}>
                      <ChatMessageBubble
                        message={msg.message}
                        senderName={msg.sender_name}
                        time={formatMessageTime(msg.created_at)}
                        isOwn={isOwn}
                        showAvatar={!isSameSenderAsPrev}
                        showName={!isSameSenderAsPrev}
                      />
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* ── Input ─────────────────────────────────────────────────────────── */}
      <div className="sticky bottom-0 w-full bg-background/80 backdrop-blur-md border-t border-border/40">
        <div className="max-w-3xl mx-auto">
          <ChatInputBar
            onSend={handleSend}
            disabled={sending || !currentUserId || !groupId}
            placeholder={`Mensagem para ${groupName ?? "o grupo"}…`}
          />
        </div>
      </div>
    </div>
  );
}

// ── Empty state ────────────────────────────────────────────────────────────────

function EmptyGroup({ groupName }: { groupName: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
      <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
        <Users className="h-7 w-7 text-primary" strokeWidth={1.5} />
      </div>
      <div>
        <p className="font-semibold text-foreground">{groupName}</p>
        <p className="text-sm text-muted-foreground mt-1">
          Seja o primeiro a enviar uma mensagem no grupo
        </p>
      </div>
    </div>
  );
}
