import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Users, Lock, Loader2, Globe, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ChatMessageBubble } from "@/components/chat/ChatMessageBubble";
import { ChatInputBar } from "@/components/chat/ChatInputBar";
import { ChatGlassButton } from "@/components/chat/ChatGlassButton";
import { formatInitials } from "@/lib/format";
import {
  fetchGlobalMessages,
  sendGlobalMessage,
  subscribeToGlobalMessages,
  fetchDirectConversations,
  subscribeToAllDirectMessages,
  type ChatMessage,
  type DirectConversation,
} from "@/lib/chatService";

type ChatTab = "global" | "diretas" | "grupos";

// ── Shared time formatters ─────────────────────────────────────────────────────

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

/** Short time label for conversation list items */
function formatConvTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (isToday(d)) return format(d, "HH:mm");
    if (isYesterday(d)) return "Ontem";
    return format(d, "dd/MM", { locale: ptBR });
  } catch {
    return "";
  }
}

// ── Page ───────────────────────────────────────────────────────────────────────

export default function Conversas() {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<ChatTab>("global");

  return (
    <div className="flex flex-col -mx-4 -mt-6 h-[calc(100dvh-9rem)]">
      {/* Header + Tabs */}
      <div className="flex flex-col gap-3 px-4 pt-5 pb-3 border-b border-border/40 bg-background/80 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-5 w-5 text-primary" strokeWidth={1.8} />
          <h1 className="text-xl font-bold tracking-tight">Conversas</h1>
        </div>
        <div className="flex items-center gap-2">
          <ChatGlassButton
            active={activeTab === "global"}
            onClick={() => setActiveTab("global")}
          >
            <Globe className="h-3.5 w-3.5" />
            Global
          </ChatGlassButton>

          <ChatGlassButton
            active={activeTab === "diretas"}
            onClick={() => setActiveTab("diretas")}
          >
            <Users className="h-3.5 w-3.5" />
            Diretas
          </ChatGlassButton>

          <ChatGlassButton
            active={activeTab === "grupos"}
            onClick={() => setActiveTab("grupos")}
          >
            <Lock className="h-3.5 w-3.5" />
            Grupos
            <Badge
              variant="secondary"
              className="text-[9px] px-1.5 py-0 h-4 ml-0.5 font-semibold"
            >
              em breve
            </Badge>
          </ChatGlassButton>
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0">
        {activeTab === "global" && (
          <GlobalChat
            userId={user?.id ?? null}
            senderName={
              profile?.display_name || profile?.name || user?.name || "Usuário"
            }
          />
        )}
        {activeTab === "diretas" && (
          <DirectConversationList userId={user?.id ?? null} />
        )}
        {activeTab === "grupos" && <ComingSoon label="Grupos de estudo" />}
      </div>
    </div>
  );
}

// ── Global Chat ────────────────────────────────────────────────────────────────

interface GlobalChatProps {
  userId: string | null;
  senderName: string;
}

function GlobalChat({ userId, senderName }: GlobalChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const seenIds = useRef<Set<string>>(new Set());
  const bottomRef = useRef<HTMLDivElement>(null);

  const appendMessage = useCallback((msg: ChatMessage) => {
    if (seenIds.current.has(msg.id)) return;
    seenIds.current.add(msg.id);
    setMessages((prev) => [...prev, msg]);
  }, []);

  const scrollToBottom = useCallback((smooth = false) => {
    bottomRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "instant" });
  }, []);

  // Initial fetch
  useEffect(() => {
    setLoading(true);
    fetchGlobalMessages(100)
      .then((msgs) => {
        seenIds.current = new Set(msgs.map((m) => m.id));
        setMessages(msgs);
      })
      .catch(() => toast.error("Não foi possível carregar as mensagens"))
      .finally(() => setLoading(false));
  }, []);

  // Scroll to bottom after initial load
  useEffect(() => {
    if (!loading) {
      scrollToBottom(false);
    }
  }, [loading, scrollToBottom]);

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (messages.length > 0) {
      scrollToBottom(true);
    }
  }, [messages.length, scrollToBottom]);

  // Realtime subscription
  useEffect(() => {
    const unsubscribe = subscribeToGlobalMessages(appendMessage);
    return unsubscribe;
  }, [appendMessage]);

  const handleSend = useCallback(
    async (text: string) => {
      if (!userId) return;
      setSending(true);
      try {
        await sendGlobalMessage(userId, text, senderName);
        // Optimistically the realtime subscription will deliver it back
      } catch {
        toast.error("Não foi possível enviar a mensagem");
      } finally {
        setSending(false);
      }
    },
    [userId, senderName],
  );

  return (
    <div className="flex flex-col h-full">
      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : messages.length === 0 ? (
          <EmptyChat />
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((msg, idx) => {
              const prev = messages[idx - 1];
              const isOwn = msg.user_id === userId;
              const showDayLabel = !prev || !isSameDay(prev.created_at, msg.created_at);
              const isSameSenderAsPrev =
                prev &&
                prev.user_id === msg.user_id &&
                !showDayLabel;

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
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <ChatInputBar
        onSend={handleSend}
        disabled={sending || !userId}
        placeholder="Mensagem para o grupo…"
      />
    </div>
  );
}

// ── Direct Conversation List ───────────────────────────────────────────────────

interface DirectConversationListProps {
  userId: string | null;
}

function DirectConversationList({ userId }: DirectConversationListProps) {
  const [, setLocation] = useLocation();
  const [conversations, setConversations] = useState<DirectConversation[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const convs = await fetchDirectConversations(userId);
      setConversations(convs);
    } catch {
      toast.error("Não foi possível carregar as conversas");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Initial load
  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  // Realtime: when a new direct message arrives that involves the current user,
  // reload the list so it reflects the latest message preview and ordering.
  useEffect(() => {
    if (!userId) return;
    const unsubscribe = subscribeToAllDirectMessages((msg) => {
      // Check if the current user is a participant in this room
      const parts = msg.room_id.split(":");
      if (parts.length === 3 && (parts[1] === userId || parts[2] === userId)) {
        load();
      }
    });
    return unsubscribe;
  }, [userId, load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  if (conversations.length === 0) {
    return <EmptyDirectList />;
  }

  return (
    <div className="overflow-y-auto h-full">
      <div className="divide-y divide-border/40">
        <AnimatePresence initial={false}>
          {conversations.map((conv, i) => (
            <motion.button
              key={conv.roomId}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: i * 0.03 }}
              onClick={() => setLocation(`/conversas/direto/${conv.partnerId}`)}
              className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-muted/40 active:bg-muted/60 transition-colors text-left"
            >
              {/* Avatar */}
              <Avatar className="h-11 w-11 shrink-0 border border-border/60">
                <AvatarFallback className="gradient-primary text-white text-sm font-bold">
                  {formatInitials(conv.partnerName)}
                </AvatarFallback>
              </Avatar>

              {/* Name + preview */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-foreground truncate">
                    {conv.partnerName}
                  </span>
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    {formatConvTime(conv.lastMessageAt)}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground truncate mt-0.5 leading-snug">
                  {conv.lastMessage}
                </p>
              </div>

              {/* Chevron */}
              <ChevronRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ── Empty states ───────────────────────────────────────────────────────────────

function EmptyChat() {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-12">
      <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
        <MessageCircle className="h-7 w-7 text-primary" strokeWidth={1.5} />
      </div>
      <div>
        <p className="font-semibold text-foreground">Canal global</p>
        <p className="text-sm text-muted-foreground mt-1">
          Seja o primeiro a enviar uma mensagem
        </p>
      </div>
    </div>
  );
}

function EmptyDirectList() {
  const [, setLocation] = useLocation();
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-8 py-12">
      <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
        <Users className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
      </div>
      <div>
        <p className="font-semibold text-foreground">Nenhuma conversa ainda</p>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          Inicie uma conversa pela lista de colegas online
        </p>
      </div>
      <button
        onClick={() => setLocation("/treino")}
        className="text-sm font-medium text-primary hover:underline"
      >
        Ver colegas online →
      </button>
    </div>
  );
}

// ── Coming soon ────────────────────────────────────────────────────────────────

function ComingSoon({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-12">
      <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
        <Lock className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
      </div>
      <div>
        <p className="font-semibold text-foreground">{label}</p>
        <p className="text-sm text-muted-foreground mt-1">Em breve disponível</p>
      </div>
    </div>
  );
}
