import { cn } from "@/lib/utils";

interface ChatGlassPanelProps {
  children: React.ReactNode;
  className?: string;
}

export function ChatGlassPanel({ children, className }: ChatGlassPanelProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border/50 bg-card/60 backdrop-blur-sm shadow-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}
