import { supabase } from "@/lib/supabase";

export type NotaRankRow = {
  id: string;
  name: string;
  nivel: number;
  total_estacoes: number;
  media_nota: number;
};

export type AreaRankRow = {
  id: string;
  name: string;
  nivel: number;
  area: string;
  total_estacoes: number;
  media_nota: number;
};

export type XpRankRow = {
  id: string;
  name: string;
  xp_total: number;
  nivel: number;
};

export type StreakRankRow = {
  id: string;
  name: string;
  nivel: number;
  streak_atual: number;
};

export type WeeklyRankRow = {
  id: string;
  name: string;
  nivel: number;
  estacoes_semana: number;
};

/** Ranking Geral — média de notas de todas as estações (papel médico) */
export async function fetchNotaRanking(): Promise<NotaRankRow[]> {
  const { data: sessions, error: sessErr } = await supabase
    .from("sessions")
    .select("user_id, nota")
    .eq("papel", "medico");

  if (sessErr) throw new Error(sessErr.message);
  if (!sessions || sessions.length === 0) return [];

  const byUser: Record<string, number[]> = {};
  for (const s of sessions as { user_id: string; nota: number }[]) {
    if (!byUser[s.user_id]) byUser[s.user_id] = [];
    byUser[s.user_id].push(s.nota);
  }

  const userIds = Object.keys(byUser);

  const { data: profiles, error: profErr } = await supabase
    .from("profiles")
    .select("id, name, nivel")
    .in("id", userIds);

  if (profErr) throw new Error(profErr.message);

  const profileMap = new Map(
    (profiles ?? []).map((p: { id: string; name: string; nivel: number }) => [p.id, p]),
  );

  return userIds
    .map((uid) => {
      const notas = byUser[uid];
      const media = notas.reduce((a, b) => a + b, 0) / notas.length;
      const p = profileMap.get(uid);
      return {
        id: uid,
        name: p?.name ?? "Usuário",
        nivel: p?.nivel ?? 1,
        total_estacoes: notas.length,
        media_nota: Math.round(media * 100) / 100,
      };
    })
    .sort((a, b) => b.media_nota - a.media_nota)
    .slice(0, 50);
}

/** Ranking por Área — média de notas filtrada por especialidade */
export async function fetchAreaRanking(area: string): Promise<AreaRankRow[]> {
  const { data: sessions, error: sessErr } = await supabase
    .from("sessions")
    .select("user_id, nota")
    .eq("papel", "medico")
    .eq("area", area);

  if (sessErr) throw new Error(sessErr.message);
  if (!sessions || sessions.length === 0) return [];

  const byUser: Record<string, number[]> = {};
  for (const s of sessions as { user_id: string; nota: number }[]) {
    if (!byUser[s.user_id]) byUser[s.user_id] = [];
    byUser[s.user_id].push(s.nota);
  }

  const userIds = Object.keys(byUser);

  const { data: profiles, error: profErr } = await supabase
    .from("profiles")
    .select("id, name, nivel")
    .in("id", userIds);

  if (profErr) throw new Error(profErr.message);

  const profileMap = new Map(
    (profiles ?? []).map((p: { id: string; name: string; nivel: number }) => [p.id, p]),
  );

  return userIds
    .map((uid) => {
      const notas = byUser[uid];
      const media = notas.reduce((a, b) => a + b, 0) / notas.length;
      const p = profileMap.get(uid);
      return {
        id: uid,
        name: p?.name ?? "Usuário",
        nivel: p?.nivel ?? 1,
        area,
        total_estacoes: notas.length,
        media_nota: Math.round(media * 100) / 100,
      };
    })
    .sort((a, b) => b.media_nota - a.media_nota)
    .slice(0, 50);
}

/** Ranking de Nível/XP — ordenado por xp_total (fonte oficial de XP de missões) */
export async function fetchXpRanking(): Promise<XpRankRow[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, xp_total, nivel")
    .gt("xp_total", 0)
    .order("xp_total", { ascending: false })
    .limit(50);

  if (error) throw new Error(error.message);
  return (data ?? []) as XpRankRow[];
}

/** Ranking de Constância — dias seguidos */
export async function fetchStreakRanking(): Promise<StreakRankRow[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, nivel, streak_atual")
    .gt("streak_atual", 0)
    .order("streak_atual", { ascending: false })
    .limit(50);

  if (error) throw new Error(error.message);
  return (data ?? []) as StreakRankRow[];
}

/** Ranking Semanal — estações nos últimos 7 dias */
export async function fetchWeeklyRanking(): Promise<WeeklyRankRow[]> {
  const { data, error } = await supabase
    .from("ranking_semana")
    .select("id, name, nivel, estacoes_semana")
    .limit(50);

  if (error) throw new Error(error.message);
  return (data ?? []) as WeeklyRankRow[];
}
