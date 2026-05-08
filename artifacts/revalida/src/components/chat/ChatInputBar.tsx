import { useRef, useState } from "react";
import { Send } from "lucide-react";
import { cn } from "@/lib/utils";

interface ChatInputBarProps {
  onSend: (text: string) => void;
  disabled?: boolean;
  maxLength?: number;
  placeholder?: string;
}

export function ChatInputBar({
  onSend,
  disabled,
  maxLength = 1000,
  placeholder = "Mensagem para o grupo…",
}: ChatInputBarProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    const text = value.trim();
    if (!text || disabled) return;
    onSend(text);
    setValue("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "40px";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    if (v.length > maxLength) return;
    setValue(v);
    const ta = e.target;
    ta.style.height = "40px";
    ta.style.height = Math.min(ta.scrollHeight, 96) + "px";
  };

  const canSend = value.trim().length > 0 && !disabled;

  return (
    <div className="flex items-end gap-2 px-4 py-3 border-t border-border/40 bg-background/80 backdrop-blur-md">
      <textarea
        ref={textareaRef}
        rows={1}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          "flex-1 resize-none rounded-2xl border border-border/60",
          "bg-card/60 backdrop-blur-sm px-4 py-2.5 text-sm leading-5",
          "placeholder:text-muted-foreground text-foreground",
          "focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/50",
          "transition-all duration-200 disabled:opacity-50 overflow-hidden",
        )}
        style={{ minHeight: "40px", maxHeight: "96px" }}
      />
      <button
        onClick={handleSend}
        disabled={!canSend}
        className={cn(
          "h-10 w-10 rounded-full flex items-center justify-center shrink-0",
          "transition-all duration-200",
          canSend
            ? "gradient-primary text-white shadow-md hover:opacity-90 hover:scale-105 active:scale-95"
            : "bg-muted text-muted-foreground cursor-not-allowed opacity-60",
        )}
      >
        <Send className="h-4 w-4" />
      </button>
    </div>
  );
}
