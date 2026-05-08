import { supabase, isSupabaseConfigured } from "./supabase";
import type { RealtimeChannel } from "@supabase/supabase-js";

// ── Types ──────────────────────────────────────────────────────────────────────

export type UserStatus = "available" | "matchmaking" | "busy" | "in_session";

export type OnlinePresenceUser = {
  user_id: string;
  name: string;
  status: UserStatus;
};

export type IncomingInvite = {
  fromUserId: string;
  fromName: string;
};

export type MatchResult = {
  partnerId: string;
  partnerName: string;
  source: "invite" | "matchmaking";
};

export type SessionRole = "medico" | "paciente";

export type SessionSyncConfig = {
  checklistId: string;
  tempoMin: 8 | 9 | 10;
};

/** Estado sincronizado de sessão entre os dois usuários. */
export type SessionSyncState = {
  /** ID do parceiro nesta sessão. */
  partnerId: string | null;
  /** Papel escolhido por mim nesta sessão. */
  myRole: SessionRole | null;
  /** Papel escolhido pelo parceiro nesta sessão. */
  partnerRole: SessionRole | null;
  /** true quando ambos os papéis foram atribuídos. */
  rolesComplete: boolean;
  /** Configuração da estação (definida pelo paciente, recebida pelo médico). */
  config: SessionSyncConfig | null;
  /** Timestamp do início sincronizado da estação (definido pelo médico). */
  startedAt: number | null;
};

export type RealtimeState = {
  isConnected: boolean;
  onlineUsers: OnlinePresenceUser[];
  pendingInvite: IncomingInvite | null;
  outgoingInviteTargetId: string | null;
  outgoingInviteTargetName: string | null;
  matchmakingActive: boolean;
  matchResult: MatchResult | null;
  /** Estado de sessão sincronizado em tempo real. */
  session: SessionSyncState;
};

export type RealtimeEventType =
  | "INVITE_USER"
  | "INVITE_ACCEPTED"
  | "INVITE_REJECTED"
  | "SESSION_START"
  | "SESSION_END"
  | "USER_STATUS_UPDATE"
  | "MATCHMAKING_JOIN"
  | "MATCHMAKING_MATCH"
  | "ROLE_SELECTED"
  | "SESSION_CONFIG_UPDATED"
  | "IMPRESSO_LIBERADO"
  | "PEP_MARK";

export type RealtimeEvent = {
  id?: string;
  type: RealtimeEventType;
  sender_id: string;
  sender_name?: string;
  target_id?: string;
  timestamp: string;
  payload?: Record<string, unknown>;
};

type StateListener = (state: RealtimeState) => void;

const INVITE_TIMEOUT_MS = 30_000;
const MATCHMAKING_TIMEOUT_MS = 20_000;
const MAX_DEDUP_SIZE = 200;

/**
 * Lightweight djb2 hash of a string — used to discriminate events that share
 * the same sender/type/timestamp but carry different payloads.
 * Returns a fixed-length hex string so the dedup key stays compact.
 */
function hashStr(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
    h = h >>> 0; // keep unsigned 32-bit
  }
  return h.toString(16).padStart(8, "0");
}

function dedupKey(e: RealtimeEvent): string {
  if (e.id) return e.id;
  const payloadFingerprint = e.payload
    ? hashStr(JSON.stringify(e.payload))
    : "no-payload";
  return `${e.sender_id}:${e.type}:${e.timestamp}:${payloadFingerprint}`;
}

const EMPTY_SESSION: SessionSyncState = {
  partnerId: null,
  myRole: null,
  partnerRole: null,
  rolesComplete: false,
  config: null,
  startedAt: null,
};

// ── Manager ────────────────────────────────────────────────────────────────────

export class RealtimeStateManager {
  private _userId: string | null = null;
  private _userName = "Usuário";
  private _myStatus: UserStatus = "available";

  private _presenceChannel: RealtimeChannel | null = null;
  private _eventsChannel: RealtimeChannel | null = null;

  private _matchmakingLocked = false;
  private _matchmakingTimerId: number | null = null;
  private _inviteTimerId: number | null = null;

  private _processedIds = new Set<string>();
  private _listeners = new Set<StateListener>();

  // ── Notification callbacks ──
  private _onRejectCb: ((name: string) => void) | null = null;
  private _onExpiredCb: (() => void) | null = null;
  private _onTimeoutCb: (() => void) | null = null;
  private _onRolesCompleteCb: ((myRole: SessionRole) => void) | null = null;
  private _onPartnerConfiguredCb: ((config: SessionSyncConfig) => void) | null = null;
  private _onPartnerStartedSessionCb: ((startedAt: number) => void) | null = null;
  private _onImpressoLiberadoCb: ((impressoId: string) => void) | null = null;
  private _onSessionEndCb: (() => void) | null = null;
  private _onPepMarkCb: ((pepId: string, resposta: string) => void) | null = null;
  private _onPartnerDisconnectedCb: (() => void) | null = null;
  private _onPartnerReconnectedCb: (() => void) | null = null;

  // Debounce partner disconnect to ignore transient presence leave/join events
  // (e.g. Supabase fires leave+join when a user calls track() to update their status)
  private _partnerDisconnectTimer: number | null = null;
  private _partnerKnownDisconnected = false;

  /**
   * Rastreia se o canal de presença já conectou ao menos uma vez.
   * isConnected só vira false DEPOIS de uma conexão estabelecida — nunca no estado
   * inicial — para evitar banners de "reconectando" antes de qualquer tentativa real.
   */
  private _wasEverConnected = false;

  private _state: RealtimeState = {
    isConnected: true, // Otimista: não mostrar banner de reconexão antes de conectar
    onlineUsers: [],
    pendingInvite: null,
    outgoingInviteTargetId: null,
    outgoingInviteTargetName: null,
    matchmakingActive: false,
    matchResult: null,
    session: { ...EMPTY_SESSION },
  };

  // ── State management ────────────────────────────────────────────────────────

  private _notify(partial: Partial<RealtimeState>) {
    this._state = { ...this._state, ...partial };
    for (const l of this._listeners) {
      try {
        l(this._state);
      } catch {}
    }
  }

  getState(): RealtimeState {
    return this._state;
  }

  subscribe(listener: StateListener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  // ── Lifecycle ───────────────────────────────────────────────────────────────

  init(userId: string, userName: string) {
    if (this._userId === userId) {
      if (this._userName !== userName) this._userName = userName;
      return;
    }
    this._teardown();
    this._userId = userId;
    this._userName = userName;
    this._myStatus = "available";
    this._setupPresence();
    this._setupEvents();
  }

  destroy() {
    this._teardown();
    this._userId = null;
    this._myStatus = "available";
    this._matchmakingLocked = false;
    this._wasEverConnected = false;
    this._processedIds.clear();
    this._notify({
      isConnected: false,
      onlineUsers: [],
      pendingInvite: null,
      outgoingInviteTargetId: null,
      outgoingInviteTargetName: null,
      matchmakingActive: false,
      matchResult: null,
      session: { ...EMPTY_SESSION },
    });
  }

  private _teardown() {
    this._clearTimer("invite");
    this._clearTimer("matchmaking");
    this._cancelPartnerDisconnectDebounce();
    this._partnerKnownDisconnected = false;
    if (this._presenceChannel) {
      try { this._presenceChannel.unsubscribe(); } catch {}
      this._presenceChannel = null;
    }
    if (this._eventsChannel) {
      try { this._eventsChannel.unsubscribe(); } catch {}
      this._eventsChannel = null;
    }
  }

  private _cancelPartnerDisconnectDebounce() {
    if (this._partnerDisconnectTimer !== null) {
      window.clearTimeout(this._partnerDisconnectTimer);
      this._partnerDisconnectTimer = null;
    }
  }

  // ── Presence channel ────────────────────────────────────────────────────────

  private _setupPresence() {
    if (!isSupabaseConfigured || !this._userId) return;

    const uid = this._userId;
    const ch = supabase.channel("online-users", {
      config: { presence: { key: uid } },
    });
    this._presenceChannel = ch;

    const extract = (): OnlinePresenceUser[] => {
      const st = ch.presenceState<OnlinePresenceUser>();
      const list: OnlinePresenceUser[] = [];
      for (const arr of Object.values(st)) {
        if (Array.isArray(arr) && arr.length > 0) {
          const p = arr[0] as OnlinePresenceUser;
          if (p.user_id && p.user_id !== uid) list.push(p);
        }
      }
      return list;
    };

    ch
      .on("presence", { event: "sync" }, () => {
        this._notify({ onlineUsers: extract() });
      })
      .on("presence", { event: "join" }, ({ newPresences }) => {
        const incoming = (newPresences as unknown as OnlinePresenceUser[]).filter(
          (p) => p.user_id && p.user_id !== uid,
        );
        const map = new Map(this._state.onlineUsers.map((u) => [u.user_id, u]));
        incoming.forEach((u) => map.set(u.user_id, u));
        this._notify({ onlineUsers: Array.from(map.values()) });

        // Partner reconnect / debounce logic
        const partnerId = this._state.session.partnerId;
        if (partnerId && incoming.some((p) => p.user_id === partnerId)) {
          if (this._partnerDisconnectTimer !== null) {
            // Partner came back within the debounce window — transient leave/join
            // (e.g. from a track() call). Cancel the timer; never notify disconnect.
            this._cancelPartnerDisconnectDebounce();
          } else if (this._partnerKnownDisconnected) {
            // Partner was genuinely disconnected and is now back.
            this._partnerKnownDisconnected = false;
            this._onPartnerReconnectedCb?.();
          }
        }
      })
      .on("presence", { event: "leave" }, ({ leftPresences }) => {
        const left = new Set(
          (leftPresences as unknown as OnlinePresenceUser[]).map((p) => p.user_id),
        );
        this._notify({
          onlineUsers: this._state.onlineUsers.filter((u) => !left.has(u.user_id)),
        });

        // Partner disconnect debounce — wait 6 s before treating as a real disconnect.
        // Supabase fires leave+join in quick succession when track() is called or
        // when the channel resubscribes; the debounce filters those out.
        const partnerId = this._state.session.partnerId;
        if (partnerId && left.has(partnerId)) {
          if (this._partnerDisconnectTimer === null && !this._partnerKnownDisconnected) {
            this._partnerDisconnectTimer = window.setTimeout(() => {
              this._partnerDisconnectTimer = null;
              this._partnerKnownDisconnected = true;
              this._onPartnerDisconnectedCb?.();
            }, 6000);
          }
        }
      })
      .subscribe(async (subStatus) => {
        if (subStatus === "SUBSCRIBED") {
          this._wasEverConnected = true;
          this._notify({ isConnected: true });
          try {
            await ch.track({ user_id: uid, name: this._userName, status: this._myStatus });
            // Força releitura imediata após track — captura usuários que já estavam presentes
            // antes da nossa subscrição (sync pode ter chegado antes do track completar)
            this._notify({ onlineUsers: extract() });
          } catch {}
          // Segunda releitura com delay: Supabase pode levar até ~2s para propagar
          // presença existente ao novo subscriber
          window.setTimeout(() => {
            if (this._presenceChannel === ch) {
              this._notify({ onlineUsers: extract() });
            }
          }, 2000);
        } else if (subStatus === "CLOSED" || subStatus === "CHANNEL_ERROR") {
          // Só marcar como desconectado se já teve uma conexão estabelecida.
          // Isso evita o banner "reconectando" durante o carregamento inicial.
          if (this._wasEverConnected) {
            this._notify({ isConnected: false });
          }
        }
      });
  }

  // ── Events channel ──────────────────────────────────────────────────────────

  private _setupEvents() {
    if (!isSupabaseConfigured || !this._userId) return;

    const uid = this._userId;
    const ch = supabase.channel("global-events");
    this._eventsChannel = ch;

    ch
      .on("broadcast", { event: "*" }, ({ payload }) => {
        const e = payload as RealtimeEvent | undefined;
        if (!e?.type || !e?.sender_id) return;
        if (e.target_id && e.target_id !== uid) return;
        if (e.sender_id === uid) return;

        const key = dedupKey(e);
        if (this._processedIds.has(key)) return;
        this._processedIds.add(key);
        if (this._processedIds.size > MAX_DEDUP_SIZE) {
          const oldest = this._processedIds.values().next().value;
          if (oldest) this._processedIds.delete(oldest);
        }

        this._handleEvent(e);
      })
      .subscribe();
  }

  private _handleEvent(e: RealtimeEvent) {
    switch (e.type) {
      case "INVITE_USER":            this._onReceiveInvite(e); break;
      case "INVITE_ACCEPTED":        this._onInviteAccepted(e); break;
      case "INVITE_REJECTED":        this._onInviteRejected(e); break;
      case "MATCHMAKING_JOIN":       this._onMatchmakingJoin(e); break;
      case "MATCHMAKING_MATCH":      this._onMatchmakingMatch(e); break;
      case "ROLE_SELECTED":          this._onRoleSelectedEvent(e); break;
      case "SESSION_CONFIG_UPDATED": this._onSessionConfigUpdatedEvent(e); break;
      case "SESSION_START":          this._onSessionStartEvent(e); break;
      case "IMPRESSO_LIBERADO":      this._onImpressoLiberadoEvent(e); break;
      case "SESSION_END":            this._onSessionEndEvent(e); break;
      case "PEP_MARK":               this._onPepMarkEvent(e); break;
    }
  }

  // ── Broadcast helper ────────────────────────────────────────────────────────

  private _broadcast(
    partial: Omit<RealtimeEvent, "id" | "sender_id" | "sender_name" | "timestamp">,
  ) {
    if (!this._userId || !this._eventsChannel) return;
    const event: RealtimeEvent = {
      ...partial,
      id: `${this._userId}:${partial.type}:${Date.now()}`,
      sender_id: this._userId,
      sender_name: this._userName,
      timestamp: new Date().toISOString(),
    };
    this._eventsChannel
      .send({ type: "broadcast", event: event.type, payload: event })
      .catch(() => {});
  }

  // ── Status ──────────────────────────────────────────────────────────────────

  setStatus(status: UserStatus) {
    this._myStatus = status;
    if (!this._presenceChannel || !this._state.isConnected || !this._userId) return;
    this._presenceChannel
      .track({ user_id: this._userId, name: this._userName, status })
      .catch(() => {});
  }

  // ── Invites ─────────────────────────────────────────────────────────────────

  sendInvite(targetId: string, targetName: string) {
    this._notify({ outgoingInviteTargetId: targetId, outgoingInviteTargetName: targetName });
    this._broadcast({ type: "INVITE_USER", target_id: targetId });
    this._clearTimer("invite");
    this._inviteTimerId = window.setTimeout(() => {
      this._notify({ outgoingInviteTargetId: null, outgoingInviteTargetName: null });
      this._onExpiredCb?.();
    }, INVITE_TIMEOUT_MS);
  }

  cancelOutgoingInvite() {
    this._clearTimer("invite");
    this._notify({ outgoingInviteTargetId: null, outgoingInviteTargetName: null });
  }

  acceptInvite() {
    const invite = this._state.pendingInvite;
    if (!invite) return;
    this._broadcast({ type: "INVITE_ACCEPTED", target_id: invite.fromUserId });
    const result: MatchResult = {
      partnerId: invite.fromUserId,
      partnerName: invite.fromName,
      source: "invite",
    };
    this._notify({ pendingInvite: null, matchResult: result });
    this.setStatus("in_session");
  }

  rejectInvite() {
    const invite = this._state.pendingInvite;
    if (invite) {
      this._broadcast({ type: "INVITE_REJECTED", target_id: invite.fromUserId });
    }
    this._notify({ pendingInvite: null });
    this.setStatus("available");
  }

  private _onReceiveInvite(e: RealtimeEvent) {
    this._notify({
      pendingInvite: { fromUserId: e.sender_id, fromName: e.sender_name ?? "Usuário" },
    });
    this.setStatus("busy");
  }

  private _onInviteAccepted(e: RealtimeEvent) {
    this._clearTimer("invite");
    const result: MatchResult = {
      partnerId: e.sender_id,
      partnerName: e.sender_name ?? "Usuário",
      source: "invite",
    };
    this._notify({
      outgoingInviteTargetId: null,
      outgoingInviteTargetName: null,
      matchResult: result,
    });
    this.setStatus("in_session");
  }

  private _onInviteRejected(e: RealtimeEvent) {
    this._clearTimer("invite");
    this._notify({ outgoingInviteTargetId: null, outgoingInviteTargetName: null });
    this._onRejectCb?.(e.sender_name ?? "Usuário");
  }

  // ── Matchmaking ─────────────────────────────────────────────────────────────

  joinMatchmaking() {
    this._matchmakingLocked = false;
    this._notify({ matchmakingActive: true });
    this.setStatus("matchmaking");
    this._broadcast({ type: "MATCHMAKING_JOIN" });
    this._clearTimer("matchmaking");
    this._matchmakingTimerId = window.setTimeout(() => {
      if (this._matchmakingLocked) return;
      this._notify({ matchmakingActive: false });
      this.setStatus("available");
      this._onTimeoutCb?.();
    }, MATCHMAKING_TIMEOUT_MS);
  }

  leaveMatchmaking() {
    this._clearTimer("matchmaking");
    this._matchmakingLocked = false;
    this._notify({ matchmakingActive: false });
    this.setStatus("available");
  }

  private _onMatchmakingJoin(e: RealtimeEvent) {
    if (!this._state.matchmakingActive) return;
    if (this._matchmakingLocked) return;
    this._matchmakingLocked = true;
    this._clearTimer("matchmaking");
    const result: MatchResult = {
      partnerId: e.sender_id,
      partnerName: e.sender_name ?? "Colega",
      source: "matchmaking",
    };
    this._notify({ matchmakingActive: false, matchResult: result });
    this.setStatus("in_session");
    this._broadcast({ type: "MATCHMAKING_MATCH", target_id: e.sender_id });
  }

  private _onMatchmakingMatch(e: RealtimeEvent) {
    if (!this._state.matchmakingActive) return;
    if (this._matchmakingLocked) return;
    this._matchmakingLocked = true;
    this._clearTimer("matchmaking");
    const result: MatchResult = {
      partnerId: e.sender_id,
      partnerName: e.sender_name ?? "Colega",
      source: "matchmaking",
    };
    this._notify({ matchmakingActive: false, matchResult: result });
    this.setStatus("in_session");
  }

  // ── Session role sync ───────────────────────────────────────────────────────

  /**
   * Inicializa o estado de sessão quando um parceiro real é encontrado.
   * Chamado logo após matchResult ser processado no TrainingContext.
   */
  openSession(partnerId: string) {
    // Reset disconnect tracking whenever a new session opens
    this._cancelPartnerDisconnectDebounce();
    this._partnerKnownDisconnected = false;
    this._notify({
      session: { ...EMPTY_SESSION, partnerId },
    });
  }

  /**
   * Transmite o papel escolhido pelo usuário.
   * O parceiro recebe automaticamente o papel oposto.
   * Regra anti-conflito: se ambos escolherem o mesmo papel,
   * o user com ID lexicograficamente menor mantém o escolhido.
   */
  broadcastRole(role: SessionRole) {
    this._notify({ session: { ...this._state.session, myRole: role } });
    this._broadcast({
      type: "ROLE_SELECTED",
      target_id: this._state.session.partnerId ?? undefined,
      payload: { role },
    });
    this._checkRolesComplete();
  }

  private _onRoleSelectedEvent(e: RealtimeEvent) {
    const partnerRole = e.payload?.role as SessionRole | undefined;
    if (!partnerRole) return;

    const currentMyRole = this._state.session.myRole;
    let myRole: SessionRole;
    let shouldBroadcastBack = false;

    if (!currentMyRole) {
      // Ainda não escolhi: recebo o papel oposto automaticamente e aviso o parceiro
      myRole = partnerRole === "medico" ? "paciente" : "medico";
      shouldBroadcastBack = true;
    } else if (currentMyRole === partnerRole) {
      // Race condition: ambos escolheram o mesmo papel
      // Tiebreaker determinístico: ID lexicograficamente maior cede o papel
      myRole =
        (this._userId ?? "") > e.sender_id
          ? (partnerRole === "medico" ? "paciente" : "medico")
          : currentMyRole;
    } else {
      // Papéis diferentes → sem conflito, mantenho o meu
      myRole = currentMyRole;
    }

    this._notify({
      session: { ...this._state.session, partnerRole, myRole },
    });

    // Broadcast de volta o papel auto-atribuído para que o parceiro (que escolheu
    // primeiro) receba partnerRole e _checkRolesComplete dispare para ele também.
    if (shouldBroadcastBack) {
      this._broadcast({
        type: "ROLE_SELECTED",
        target_id: e.sender_id,
        payload: { role: myRole },
      });
    }

    this._checkRolesComplete();
  }

  private _checkRolesComplete() {
    const s = this._state.session;
    if (s.myRole && s.partnerRole && !s.rolesComplete) {
      this._notify({ session: { ...this._state.session, rolesComplete: true } });
      this._onRolesCompleteCb?.(s.myRole);
    }
  }

  // ── Session config sync (paciente → médico) ─────────────────────────────────

  /**
   * Paciente envia a configuração da estação.
   * Médico recebe via onPartnerConfigured callback.
   */
  broadcastConfig(config: SessionSyncConfig) {
    this._notify({ session: { ...this._state.session, config } });
    this._broadcast({
      type: "SESSION_CONFIG_UPDATED",
      target_id: this._state.session.partnerId ?? undefined,
      payload: config as unknown as Record<string, unknown>,
    });
  }

  private _onSessionConfigUpdatedEvent(e: RealtimeEvent) {
    const checklistId = e.payload?.checklistId as string | undefined;
    const tempoMin = e.payload?.tempoMin as number | undefined;
    if (!checklistId || tempoMin === undefined) return;
    const config: SessionSyncConfig = {
      checklistId,
      tempoMin: tempoMin as 8 | 9 | 10,
    };
    this._notify({ session: { ...this._state.session, config } });
    this._onPartnerConfiguredCb?.(config);
  }

  // ── Session start sync (médico → paciente) ──────────────────────────────────

  /**
   * Médico inicia a estação com timestamp sincronizado.
   * Paciente recebe via onPartnerStartedSession callback.
   * @param startedAt — timestamp local do médico (Date.now())
   */
  startSession(startedAt?: number) {
    const ts = startedAt ?? Date.now();
    this.setStatus("in_session");

    if (startedAt !== undefined) {
      // Sessão real: persiste timestamp e broadcast para o parceiro
      this._notify({ session: { ...this._state.session, startedAt: ts } });
      this._broadcast({
        type: "SESSION_START",
        target_id: this._state.session.partnerId ?? undefined,
        payload: { startedAt: ts },
      });
    }
    // Sessão mock: só atualiza presença, sem broadcast
  }

  private _onSessionStartEvent(e: RealtimeEvent) {
    const startedAt = e.payload?.startedAt as number | undefined;
    if (!startedAt) return;
    this._notify({ session: { ...this._state.session, startedAt } });
    this.setStatus("in_session");
    this._onPartnerStartedSessionCb?.(startedAt);
  }

  // ── PEP mark sync (paciente → médico) ──────────────────────────────────────

  /**
   * Paciente transmite cada marcação PEP ao médico em tempo real.
   * O médico armazena pepRespostas mas só vê o PEP após encerramento.
   */
  broadcastPepMark(pepId: string, resposta: string) {
    this._broadcast({
      type: "PEP_MARK",
      target_id: this._state.session.partnerId ?? undefined,
      payload: { pepId, resposta },
    });
  }

  private _onPepMarkEvent(e: RealtimeEvent) {
    const pepId = e.payload?.pepId as string | undefined;
    const resposta = e.payload?.resposta as string | undefined;
    if (!pepId || !resposta) return;
    this._onPepMarkCb?.(pepId, resposta);
  }

  // ── Impresso sync (paciente → médico) ──────────────────────────────────────

  /**
   * Paciente libera um impresso e transmite ao médico em tempo real.
   */
  broadcastImpresso(impressoId: string) {
    this._broadcast({
      type: "IMPRESSO_LIBERADO",
      target_id: this._state.session.partnerId ?? undefined,
      payload: { impressoId },
    });
  }

  private _onImpressoLiberadoEvent(e: RealtimeEvent) {
    const impressoId = e.payload?.impressoId as string | undefined;
    if (!impressoId) return;
    this._onImpressoLiberadoCb?.(impressoId);
  }

  // ── Session end ─────────────────────────────────────────────────────────────

  /**
   * Encerra a sessão: faz broadcast do SESSION_END ao parceiro e atualiza presença.
   * O estado de sessão do manager é limpo; TrainingContext mantém suas próprias cópias.
   */
  endSession() {
    this._broadcast({ type: "SESSION_END" });
    this.setStatus("available");
    this._notify({ matchResult: null, session: { ...EMPTY_SESSION } });
  }

  private _onSessionEndEvent(_e: RealtimeEvent) {
    this.setStatus("available");
    this._onSessionEndCb?.();
  }

  clearMatchResult() {
    this._notify({ matchResult: null });
  }

  /**
   * Reseta todo o estado multiplayer sem broadcasts.
   * Usado em exitTraining / repeatStation para reset local.
   */
  resetMultiplayerState() {
    this._clearTimer("invite");
    this._clearTimer("matchmaking");
    this._cancelPartnerDisconnectDebounce();
    this._partnerKnownDisconnected = false;
    this._matchmakingLocked = false;
    this._notify({
      pendingInvite: null,
      outgoingInviteTargetId: null,
      outgoingInviteTargetName: null,
      matchmakingActive: false,
      matchResult: null,
      session: { ...EMPTY_SESSION },
    });
    this.setStatus("available");
  }

  // ── Notification callbacks ──────────────────────────────────────────────────

  onInviteRejected(cb: (name: string) => void) { this._onRejectCb = cb; }
  onInviteExpired(cb: () => void) { this._onExpiredCb = cb; }
  onMatchmakingTimeout(cb: () => void) { this._onTimeoutCb = cb; }

  /** Ambos os papéis foram atribuídos — avançar para a próxima fase. */
  onRolesComplete(cb: (myRole: SessionRole) => void) { this._onRolesCompleteCb = cb; }

  /** Paciente enviou a configuração — médico pode iniciar a estação. */
  onPartnerConfigured(cb: (config: SessionSyncConfig) => void) { this._onPartnerConfiguredCb = cb; }

  /** Médico iniciou a estação — paciente deve iniciar com o mesmo timestamp. */
  onPartnerStartedSession(cb: (startedAt: number) => void) { this._onPartnerStartedSessionCb = cb; }

  /** Paciente liberou um impresso — médico deve exibi-lo. */
  onImpressoLiberado(cb: (impressoId: string) => void) { this._onImpressoLiberadoCb = cb; }

  /** Parceiro encerrou a estação — encerrar localmente sem re-broadcast. */
  onSessionEnded(cb: () => void) { this._onSessionEndCb = cb; }

  /** Paciente marcou um bloco PEP — médico sincroniza pepRespostas. */
  onPepMark(cb: (pepId: string, resposta: string) => void) { this._onPepMarkCb = cb; }

  /** Parceiro saiu do canal de presença durante uma sessão ativa. */
  onPartnerDisconnected(cb: () => void) { this._onPartnerDisconnectedCb = cb; }

  /** Parceiro voltou ao canal de presença após desconexão. */
  onPartnerReconnected(cb: () => void) { this._onPartnerReconnectedCb = cb; }

  // ── Timer helpers ───────────────────────────────────────────────────────────

  private _clearTimer(which: "invite" | "matchmaking") {
    if (which === "invite" && this._inviteTimerId !== null) {
      window.clearTimeout(this._inviteTimerId);
      this._inviteTimerId = null;
    } else if (which === "matchmaking" && this._matchmakingTimerId !== null) {
      window.clearTimeout(this._matchmakingTimerId);
      this._matchmakingTimerId = null;
    }
  }
}
