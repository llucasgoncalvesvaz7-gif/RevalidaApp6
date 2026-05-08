import { useEffect } from "react";
import { Home, TrendingUp, Newspaper, User, MessageCircle } from "lucide-react";
import { Link, useLocation } from "wouter";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useDirectUnread } from "@/hooks/useDirectUnread";
import { subscribeToAllDirectMessages } from "@/lib/chatService";

export function BottomNav() {
  const [location] = useLocation();
  const { user } = useAuth();
  const currentUserId = user?.id ?? null;

  const { totalUnread, increment } = useDirectUnread(currentUserId);

  // Subscribe to ALL incoming direct messages. When one arrives from someone
  // else, increment the unread counter for that partner so the badge appears.
  // The BottomNav is only rendered inside AppShell pages, so this subscription
  // is naturally absent when the user has a full-screen chat open.
  useEffect(() => {
    if (!currentUserId) return;
    const unsubscribe = subscribeToAllDirectMessages((msg) => {
      // Ignore own messages
      if (msg.user_id === currentUserId) return;
      // Confirm the current user is a participant in this room
      const parts = msg.room_id.split(":");
      if (parts.length !== 3) return;
      if (parts[1] !== currentUserId && parts[2] !== currentUserId) return;
      const partnerId =
        parts[1] === currentUserId ? parts[2] : parts[1];
      increment(partnerId);
    }, "badge");
    return unsubscribe;
  }, [currentUserId, increment]);

  const tabs = [
    { name: "Início", path: "/inicio", icon: Home, badge: false },
    { name: "Progresso", path: "/progresso", icon: TrendingUp, badge: false },
    { name: "Notícias", path: "/noticias", icon: Newspaper, badge: false },
    {
      name: "Conversas",
      path: "/conversas",
      icon: MessageCircle,
      badge: totalUnread > 0,
    },
    { name: "Perfil", path: "/perfil", icon: User, badge: false },
  ];

  return (
    <nav className="fixed bottom-0 z-40 w-full backdrop-blur-xl bg-background/80 border-t border-border shadow-[0_-4px_24px_-6px_rgba(0,0,0,0.05)]">
      <div className="flex items-center justify-around h-[68px] max-w-3xl mx-auto px-1">
        {tabs.map((tab) => {
          const isActive =
            location === tab.path ||
            (tab.path === "/conversas" &&
              location.startsWith("/conversas"));
          const Icon = tab.icon;
          return (
            <Link key={tab.path} href={tab.path} className="flex-1">
              <div className="relative flex flex-col items-center justify-center h-full gap-1 cursor-pointer select-none group">
                {isActive && (
                  <div className="absolute top-0 w-7 h-[3px] rounded-b-md gradient-primary glow-primary" />
                )}

                <div className="relative">
                  <Icon
                    className={cn(
                      "h-5 w-5 transition-all duration-300",
                      isActive
                        ? "text-primary scale-110 drop-shadow-[0_0_8px_rgba(6,182,212,0.4)]"
                        : "text-muted-foreground group-hover:text-foreground",
                    )}
                    strokeWidth={isActive ? 2 : 1.5}
                  />
                  {tab.badge && (
                    <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-background" />
                  )}
                </div>

                <span
                  className={cn(
                    "text-[9.5px] font-medium transition-colors leading-none",
                    isActive
                      ? "text-gradient-primary font-bold"
                      : "text-muted-foreground group-hover:text-foreground",
                  )}
                >
                  {tab.name}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
