import { useCallback, useEffect, useRef, useState } from "react";
import {
  MessageCircle,
  Users,
  Lock,
  Loader2,
  Globe,
  ChevronRight,
  Plus,
  Search,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { ChatMessageBubble } from "@/components/chat/ChatMessageBubble";
import { ChatInputBar } from "@/components/chat/ChatInputBar";
import { ChatGlassButton } from "@/components/chat/ChatGlassButton";
import { formatInitials } from "@/lib/format";
import { useDirectUnread } from "@/hooks/useDirectUnread";
import {
  fetchGlobalMessages,
  sendGlobalMessage,
  subscribeToGlobalMessages,
  fetchDirectConversations,
  subscribeToAllDirectMessages,
  fetchUserGroups,
  createGroup,
  type ChatMessage,
  type DirectConversation,
  type GroupConversation,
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
  const currentUserId = user?.id ?? null;
  const senderName =
    profile?.display_name || profile?.name || user?.name || "Usuário";

  const { totalUnread } = useDirectUnread(currentUserId);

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
            {totalUnread > 0 && (
              <span className="ml-1 inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-none">
                {totalUnread > 9 ? "9+" : totalUnread}
              </span>
            )}
          </ChatGlassButton>

          <ChatGlassButton
            active={activeTab === "grupos"}
            onClick={() => setActiveTab("grupos")}
          >
            <Lock className="h-3.5 w-3.5" />
            Grupos
          </ChatGlassButton>
        </div>
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0">
        {activeTab === "global" && (
          <GlobalChat userId={currentUserId} senderName={senderName} />
        )}
        {activeTab === "diretas" && (
          <DirectConversationList userId={currentUserId} />
        )}
        {activeTab === "grupos" && (
          <GroupList userId={currentUserId} senderName={senderName} />
        )}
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
    bottomRef.current?.scrollIntoView({
      behavior: smooth ? "smooth" : "instant",
    });
  }, []);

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

  useEffect(() => {
    if (!loading) scrollToBottom(false);
  }, [loading, scrollToBottom]);

  useEffect(() => {
    if (messages.length > 0) scrollToBottom(true);
  }, [messages.length, scrollToBottom]);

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
        )}
        <div ref={bottomRef} />
      </div>
      <ChatInputBar
        onSend={handleSend}
        disabled={sending || !userId}
        placeholder="Mensagem para o grupo…"
      />
    </div>
  );
}

// ── Direct Conversation List ───────────────────────────────────────────────────

function DirectConversationList({ userId }: { userId: string | null }) {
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

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    const unsubscribe = subscribeToAllDirectMessages((msg) => {
      const parts = msg.room_id.split(":");
      if (parts.length === 3 && (parts[1] === userId || parts[2] === userId)) {
        load();
      }
    }, "list");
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
              <Avatar className="h-11 w-11 shrink-0 border border-border/60">
                <AvatarFallback className="gradient-primary text-white text-sm font-bold">
                  {formatInitials(conv.partnerName)}
                </AvatarFallback>
              </Avatar>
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
              <ChevronRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ── Group List ─────────────────────────────────────────────────────────────────

function GroupList({
  userId,
  senderName,
}: {
  userId: string | null;
  senderName: string;
}) {
  const [, setLocation] = useLocation();
  const [groups, setGroups] = useState<GroupConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const gs = await fetchUserGroups(userId);
      setGroups(gs);
    } catch {
      toast.error("Não foi possível carregar os grupos");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  const handleGroupCreated = (groupId: string) => {
    setShowModal(false);
    setLocation(`/conversas/grupo/${groupId}`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Sub-header with count + create button */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border/30 shrink-0">
        <span className="text-xs font-medium text-muted-foreground">
          {groups.length === 0
            ? "Nenhum grupo"
            : `${groups.length} grupo${groups.length !== 1 ? "s" : ""}`}
        </span>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80 transition-colors py-1 px-2 rounded-lg hover:bg-primary/10"
        >
          <Plus className="h-3.5 w-3.5" />
          Novo grupo
        </button>
      </div>

      {/* List or empty state */}
      <div className="flex-1 overflow-y-auto">
        {groups.length === 0 ? (
          <EmptyGroupList onNew={() => setShowModal(true)} />
        ) : (
          <div className="divide-y divide-border/40">
            <AnimatePresence initial={false}>
              {groups.map((g, i) => (
                <motion.button
                  key={g.groupId}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: i * 0.03 }}
                  onClick={() =>
                    setLocation(`/conversas/grupo/${g.groupId}`)
                  }
                  className="w-full flex items-center gap-3 px-4 py-3.5 hover:bg-muted/40 active:bg-muted/60 transition-colors text-left"
                >
                  {/* Group icon */}
                  <div className="h-11 w-11 rounded-full gradient-primary flex items-center justify-center shrink-0 border border-border/60">
                    <Users className="h-5 w-5 text-white" strokeWidth={2} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-foreground truncate">
                        {g.name}
                      </span>
                      {g.lastMessageAt && (
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {formatConvTime(g.lastMessageAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground truncate mt-0.5 leading-snug">
                      {g.lastMessage || "Nenhuma mensagem ainda"}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Create Group Modal */}
      {userId && (
        <CreateGroupModal
          open={showModal}
          onClose={() => setShowModal(false)}
          onCreated={handleGroupCreated}
          currentUserId={userId}
          senderName={senderName}
        />
      )}
    </div>
  );
}

// ── Create Group Modal ─────────────────────────────────────────────────────────

type ProfileRow = {
  id: string;
  name: string;
  display_name: string | null;
};

interface CreateGroupModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (groupId: string) => void;
  currentUserId: string;
  senderName: string;
}

function CreateGroupModal({
  open,
  onClose,
  onCreated,
  currentUserId,
}: CreateGroupModalProps) {
  const [groupName, setGroupName] = useState("");
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<ProfileRow[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);

  // Load users when modal opens
  useEffect(() => {
    if (!open) {
      // Reset on close
      setGroupName("");
      setSearch("");
      setSelected(new Set());
      return;
    }
    setUsersLoading(true);
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, name, display_name")
        .neq("id", currentUserId)
        .limit(100);
      setUsers((data ?? []) as ProfileRow[]);
      setUsersLoading(false);
    })();
  }, [open, currentUserId]);

  const filtered = users.filter((u) => {
    const name =
      u.display_name?.trim() || u.name?.trim() || "";
    return name.toLowerCase().includes(search.toLowerCase());
  });

  const toggleUser = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleCreate = async () => {
    if (!groupName.trim() || selected.size === 0) return;
    setCreating(true);
    try {
      const groupId = await createGroup(
        groupName.trim(),
        [...selected],
        currentUserId,
      );
      onCreated(groupId);
    } catch {
      toast.error("Não foi possível criar o grupo");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm mx-auto">
        <DialogHeader>
          <DialogTitle>Novo grupo de estudo</DialogTitle>
        </DialogHeader>

        {/* Group name */}
        <div className="space-y-3">
          <Input
            placeholder="Nome do grupo…"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            maxLength={60}
            className="h-10"
          />

          {/* User search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Buscar colegas…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-9 text-sm"
            />
          </div>

          {/* User list */}
          <div className="border border-border/60 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
            {usersLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
            ) : filtered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">
                Nenhum colega encontrado
              </p>
            ) : (
              filtered.map((u) => {
                const name = u.display_name?.trim() || u.name?.trim() || "Usuário";
                const isSelected = selected.has(u.id);
                return (
                  <button
                    key={u.id}
                    onClick={() => toggleUser(u.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-left transition-colors border-b border-border/40 last:border-0 ${
                      isSelected
                        ? "bg-primary/8"
                        : "hover:bg-muted/40"
                    }`}
                  >
                    <div
                      className={`h-4 w-4 rounded border-2 shrink-0 flex items-center justify-center transition-colors ${
                        isSelected
                          ? "gradient-primary border-primary"
                          : "border-muted-foreground/40"
                      }`}
                    >
                      {isSelected && (
                        <svg
                          className="h-2.5 w-2.5 text-white"
                          viewBox="0 0 10 10"
                          fill="none"
                        >
                          <path
                            d="M2 5l2.5 2.5L8 3"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </div>
                    <Avatar className="h-7 w-7 shrink-0">
                      <AvatarFallback className="text-[10px] font-bold gradient-primary text-white">
                        {formatInitials(name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium truncate">{name}</span>
                  </button>
                );
              })
            )}
          </div>

          {selected.size > 0 && (
            <p className="text-xs text-muted-foreground text-center">
              {selected.size} colega{selected.size !== 1 ? "s" : ""} selecionado{selected.size !== 1 ? "s" : ""}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <button
            onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-border text-sm font-medium hover:bg-muted transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleCreate}
            disabled={!groupName.trim() || selected.size === 0 || creating}
            className="flex-1 h-10 rounded-xl gradient-primary text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-opacity"
          >
            {creating ? (
              <Loader2 className="h-4 w-4 animate-spin mx-auto" />
            ) : (
              "Criar grupo"
            )}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

function EmptyGroupList({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-8 py-12">
      <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
        <Users className="h-6 w-6 text-muted-foreground" strokeWidth={1.5} />
      </div>
      <div>
        <p className="font-semibold text-foreground">Nenhum grupo ainda</p>
        <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
          Crie um grupo para estudar com vários colegas ao mesmo tempo
        </p>
      </div>
      <button
        onClick={onNew}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
      >
        <Plus className="h-4 w-4" />
        Criar meu primeiro grupo
      </button>
    </div>
  );
}

