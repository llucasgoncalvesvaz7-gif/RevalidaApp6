import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { formatInitials } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ChatMessageBubbleProps {
  message: string;
  senderName: string;
  time: string;
  isOwn: boolean;
  showAvatar?: boolean;
  showName?: boolean;
}

export function ChatMessageBubble({
  message,
  senderName,
  time,
  isOwn,
  showAvatar = true,
  showName = true,
}: ChatMessageBubbleProps) {
  return (
    <div
      className={cn(
        "flex items-end gap-2 group",
        isOwn ? "flex-row-reverse" : "flex-row",
      )}
    >
      {showAvatar ? (
        <Avatar className="h-7 w-7 shrink-0 mb-0.5">
          <AvatarFallback
            className={cn(
              "text-[10px] font-bold",
              isOwn
                ? "gradient-primary text-white"
                : "bg-muted text-muted-foreground",
            )}
          >
            {formatInitials(senderName)}
          </AvatarFallback>
        </Avatar>
      ) : (
        <div className="w-7 shrink-0" />
      )}

      <div
        className={cn(
          "flex flex-col gap-0.5 max-w-[72%]",
          isOwn ? "items-end" : "items-start",
        )}
      >
        {showName && !isOwn && (
          <span className="text-[11px] font-semibold text-muted-foreground px-1">
            {senderName}
          </span>
        )}

        <div
          className={cn(
            "rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap",
            isOwn
              ? "gradient-primary text-white rounded-br-sm shadow-sm"
              : "bg-card border border-border/50 backdrop-blur-sm text-foreground rounded-bl-sm shadow-sm",
          )}
        >
          {message}
        </div>

        <span className="text-[10px] text-muted-foreground px-1 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
          {time}
        </span>
      </div>
    </div>
  );
}
