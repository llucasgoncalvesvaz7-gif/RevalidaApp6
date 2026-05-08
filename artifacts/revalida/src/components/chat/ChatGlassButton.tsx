import { cn } from "@/lib/utils";

interface ChatGlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  active?: boolean;
}

export function ChatGlassButton({ children, active, className, ...props }: ChatGlassButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium",
        "border transition-all duration-200 select-none",
        active
          ? "gradient-primary text-white border-transparent shadow-sm"
          : "bg-background/50 backdrop-blur-sm border-border/60 text-muted-foreground hover:text-foreground hover:bg-background/80",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
