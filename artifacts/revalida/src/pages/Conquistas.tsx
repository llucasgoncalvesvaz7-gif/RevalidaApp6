import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useTraining } from "@/contexts/TrainingContext";
import { useAuth } from "@/contexts/AuthContext";
import { Card } from "@/components/ui/card";
import {
  Award,
  Sparkles,
  Lock,
  Flame,
  CheckCircle2,
  Star,
  Zap,
  Trophy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { getLevelInfo } from "@/lib/levelSystem";
import {
  MISSIONS,
  ACHIEVEMENTS,
  TIER_META,
  missionProgress,
  isClaimed,
  claimMission,
  isAchievementUnlocked,
  type Mission,
  type MissionPeriod,
  type Achievement,
} from "@/lib/gamificationStorage";

const PERIOD_LABEL: Record<MissionPeriod, string> = {
  diario: "Diário",
  semanal: "Semanal",
  mensal: "Mensal",
  especial: "Especiais",
};

const PERIOD_TONE: Record<MissionPeriod, string> = {
  diario: "from-blue-500/15 to-blue-500/5 border-blue-400/30 text-blue-700 dark:text-blue-300",
  semanal: "from-violet-500/15 to-violet-500/5 border-violet-400/30 text-violet-700 dark:text-violet-300",
  mensal: "from-amber-500/15 to-amber-500/5 border-amber-400/30 text-amber-700 dark:text-amber-300",
  especial: "from-fuchsia-500/15 to-fuchsia-500/5 border-fuchsia-400/30 text-fuchsia-700 dark:text-fuchsia-300",
};

export default function Conquistas() {
  const { history } = useTraining();
  const { profile, user, reloadProfile } = useAuth();
  const [, force] = useState(0);
  const refresh = () => force((x) => x + 1);
  const [activePeriod, setActivePeriod] = useState<MissionPeriod>("diario");
  const [celebrate, setCelebrate] = useState<{ xp: number; titulo: string } | null>(null);

  // Fonte única de XP: profiles.xp_total (mesma fonte que a Home)
  const xp = profile?.xp_total ?? 0;
  const level = getLevelInfo(xp);
  const streak = profile?.streak_atual ?? 0;

  const missionsByPeriod = useMemo(() => {
    const map: Record<MissionPeriod, Mission[]> = {
      diario: [],
      semanal: [],
      mensal: [],
      especial: [],
    };
    for (const m of MISSIONS) map[m.period].push(m);
    return map;
  }, []);

  const handleClaim = async (m: Mission) => {
    const claimed = claimMission(m);
    if (claimed) {
      // Sincronizar XP com Supabase (fonte oficial)
      if (user?.id) {
        const newXp = (profile?.xp_total ?? 0) + m.xp;
        await supabase
          .from("profiles")
          .update({ xp_total: newXp, updated_at: new Date().toISOString() })
          .eq("id", user.id);
        await reloadProfile();
      }
      setCelebrate({ xp: m.xp, titulo: m.titulo });
      toast.success(`+${m.xp} XP conquistado`);
      window.setTimeout(() => setCelebrate(null), 1800);
      refresh();
    }
  };

  const achievementsUnlockedCount = ACHIEVEMENTS.filter((a) =>
    isAchievementUnlocked(a, history),
  ).length;

  return (
    <div className="flex flex-col gap-5">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-1 pt-2"
      >
        <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold text-muted-foreground">
          <Award className="w-3.5 h-3.5" /> Conquistas
        </div>
        <h1 className="text-3xl font-bold tracking-tight mt-1">Sua progressão</h1>
        <p className="text-muted-foreground mt-1 font-medium">
          Cumpra missões, ganhe XP e desbloqueie medalhas
        </p>
      </motion.div>

      {/* LEVEL CARD - GLASS HIGHLIGHT */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <Card className="relative overflow-hidden rounded-3xl border-white/30 dark:border-white/10 bg-gradient-to-br from-blue-500/30 via-cyan-500/20 to-violet-500/30 backdrop-blur-xl p-6 shadow-2xl">
          <div className="absolute top-0 right-0 w-48 h-48 bg-white/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-40 h-40 bg-violet-400/20 rounded-full blur-3xl pointer-events-none" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex-1">
              <div className="text-[10px] uppercase tracking-wider font-bold opacity-80">
                Nível atual
              </div>
              <div className="flex items-baseline gap-1.5 mt-1">
                <div className="text-5xl font-extrabold tabular-nums leading-none text-gradient-primary">
                  {level.level}
                </div>
                <div className="text-sm font-bold opacity-80">{level.name}</div>
              </div>
              <div className="mt-1 text-xs font-semibold opacity-80">
                {achievementsUnlockedCount} / {ACHIEVEMENTS.length} medalhas conquistadas
              </div>
            </div>
            <div className="w-14 h-14 rounded-2xl gradient-primary glow-primary flex items-center justify-center shrink-0">
              <Trophy className="w-7 h-7 text-white" />
            </div>
          </div>

          {/* XP BAR */}
          <div className="relative mt-5 space-y-2">
            <div className="h-3 w-full rounded-full bg-white/30 dark:bg-white/10 overflow-hidden backdrop-blur-sm">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${level.pct}%` }}
                transition={{ duration: 0.8, ease: "easeOut" }}
                className="h-full gradient-primary rounded-full glow-primary relative overflow-hidden"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-pulse" />
              </motion.div>
            </div>
            <div className="flex justify-between items-center text-xs font-bold">
              <span className="tabular-nums">
                {level.xpInCurrentLevel.toLocaleString("pt-BR")} / {level.xpForCurrentLevel.toLocaleString("pt-BR")} XP
              </span>
              <span className="tabular-nums opacity-80">
                {level.xpRestante > 0
                  ? `${level.xpRestante.toLocaleString("pt-BR")} XP até Nível ${level.level + 1}`
                  : "Nível máximo!"}
              </span>
            </div>
          </div>

          <div className="relative grid grid-cols-3 gap-3 mt-5">
            <MiniStat icon={Zap} label="XP total" value={xp.toLocaleString("pt-BR")} />
            <MiniStat icon={Flame} label="Sequência" value={`${streak}d`} />
            <MiniStat icon={Star} label="Estações" value={String(history.length)} />
          </div>
        </Card>
      </motion.div>

      {/* MISSIONS */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2 px-1">
          <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <h2 className="font-bold text-lg">Missões</h2>
        </div>

        <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 scrollbar-none">
          {(Object.keys(PERIOD_LABEL) as MissionPeriod[]).map((p) => {
            const active = activePeriod === p;
            const count = missionsByPeriod[p].filter((m) => !isClaimed(m.id, m.period)).length;
            return (
              <button
                key={p}
                onClick={() => setActivePeriod(p)}
                className={cn(
                  "shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all border",
                  active
                    ? "bg-primary text-primary-foreground border-primary shadow-md"
                    : "bg-card text-muted-foreground border-border/60 hover:border-primary/40 hover:text-foreground",
                )}
              >
                {PERIOD_LABEL[p]}
                {count > 0 && (
                  <span
                    className={cn(
                      "px-1.5 py-0 rounded-full text-[9px] font-extrabold",
                      active ? "bg-white/20 text-white" : "bg-primary/15 text-primary",
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5">
          <AnimatePresence mode="popLayout">
            {missionsByPeriod[activePeriod].map((m, i) => (
              <motion.div
                key={m.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.25, delay: i * 0.04 }}
              >
                <MissionCard mission={m} history={history} onClaim={() => handleClaim(m)} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>

      {/* ACHIEVEMENTS */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2 px-1">
          <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
            <Award className="w-4 h-4" />
          </div>
          <h2 className="font-bold text-lg">Medalhas</h2>
          <span className="ml-auto text-xs font-bold text-muted-foreground tabular-nums">
            {achievementsUnlockedCount} / {ACHIEVEMENTS.length}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {ACHIEVEMENTS.map((a, i) => {
            const unlocked = isAchievementUnlocked(a, history);
            return (
              <motion.div
                key={a.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.3, delay: i * 0.03 }}
              >
                <AchievementBadge a={a} unlocked={unlocked} />
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* CELEBRATION TOAST */}
      <AnimatePresence>
        {celebrate && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.9 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
          >
            <div className="rounded-3xl px-6 py-4 bg-gradient-to-br from-blue-500 via-cyan-500 to-violet-500 text-white shadow-2xl glow-primary flex items-center gap-3 backdrop-blur-md">
              <Sparkles className="w-6 h-6" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider opacity-90">
                  +{celebrate.xp} XP conquistado
                </div>
                <div className="text-sm font-bold">{celebrate.titulo}</div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Zap;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl bg-white/40 dark:bg-white/10 border border-white/30 dark:border-white/10 backdrop-blur-md px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold opacity-80">
        <Icon className="w-3 h-3" /> {label}
      </div>
      <div className="text-lg font-extrabold tabular-nums mt-0.5 leading-none">{value}</div>
    </div>
  );
}

function MissionCard({
  mission,
  history,
  onClaim,
}: {
  mission: Mission;
  history: ReturnType<typeof useTraining>["history"];
  onClaim: () => void;
}) {
  const progress = missionProgress(mission, history);
  const claimed = isClaimed(mission.id, mission.period);
  const canClaim = progress.done && !claimed;

  return (
    <Card
      className={cn(
        "rounded-2xl p-4 border bg-gradient-to-br backdrop-blur-md flex flex-col gap-3 transition-all",
        PERIOD_TONE[mission.period],
        canClaim && "ring-2 ring-emerald-400/60 shadow-lg",
        claimed && "opacity-60",
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all",
            claimed
              ? "bg-emerald-500 text-white"
              : canClaim
                ? "gradient-primary text-white glow-primary"
                : "bg-white/40 dark:bg-white/10",
          )}
        >
          {claimed ? <CheckCircle2 className="w-5 h-5" /> : <Sparkles className="w-5 h-5" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm leading-tight flex-1 min-w-0">{mission.titulo}</h3>
            <span className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white/40 dark:bg-white/10 backdrop-blur-sm">
              <Zap className="w-3 h-3" />+{mission.xp}
            </span>
          </div>
          <p className="text-xs opacity-80 mt-0.5 leading-snug">{mission.descricao}</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="h-2 w-full rounded-full bg-white/30 dark:bg-white/10 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${progress.pct}%` }}
            transition={{ duration: 0.6, ease: "easeOut" }}
            className={cn(
              "h-full rounded-full",
              claimed
                ? "bg-emerald-500"
                : progress.done
                  ? "bg-gradient-to-r from-emerald-400 to-emerald-600"
                  : "gradient-primary",
            )}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold tabular-nums opacity-80">
            {progress.current} / {progress.goal}
          </span>
          {canClaim ? (
            <button
              onClick={onClaim}
              className="px-3 py-1 rounded-full text-[11px] font-extrabold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors shadow-sm"
            >
              Resgatar
            </button>
          ) : claimed ? (
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Concluída
            </span>
          ) : (
            <span className="text-[11px] font-bold opacity-60">{progress.pct}%</span>
          )}
        </div>
      </div>
    </Card>
  );
}

function AchievementBadge({ a, unlocked }: { a: Achievement; unlocked: boolean }) {
  const meta = TIER_META[a.tier];
  const reqText = a.requiredStreak
    ? `${a.requiredStreak} dias seguidos`
    : a.requiredEstacoes
      ? `${a.requiredEstacoes} estações`
      : a.requiredMedia
        ? `Média ${a.requiredMedia.toFixed(1)}`
        : "";
  return (
    <Card
      className={cn(
        "rounded-2xl p-4 border-border/60 flex flex-col items-center text-center gap-2 transition-all",
        unlocked
          ? "bg-card/80 backdrop-blur-md hover:-translate-y-0.5"
          : "bg-muted/40 grayscale opacity-70",
      )}
    >
      <div
        className={cn(
          "w-14 h-14 rounded-2xl flex items-center justify-center bg-gradient-to-br ring-2",
          unlocked ? `${meta.glow} ${meta.bg} ${meta.ring} text-white` : "from-muted to-muted ring-border text-muted-foreground",
        )}
      >
        {unlocked ? <Award className="w-7 h-7" /> : <Lock className="w-6 h-6" />}
      </div>
      <div className="space-y-0.5">
        <div
          className={cn(
            "text-[9px] uppercase tracking-wider font-extrabold",
            unlocked ? meta.text : "text-muted-foreground",
          )}
        >
          {meta.label}
        </div>
        <h3 className="text-xs font-bold leading-tight">{a.titulo}</h3>
        <p className="text-[10px] text-muted-foreground leading-snug line-clamp-2">
          {unlocked ? a.descricao : reqText}
        </p>
      </div>
    </Card>
  );
}
