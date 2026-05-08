-- ============================================================
-- Revalida 2ª Fase — Migration pré-lançamento
-- Execute este arquivo inteiro no Supabase SQL Editor
-- ============================================================

-- 1. Avatar URL em profiles
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_url text;

-- ============================================================
-- 2. Logs de erro do app
-- ============================================================
CREATE TABLE IF NOT EXISTS app_error_logs (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  type        text        NOT NULL,
  user_id     uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  message     text        NOT NULL,
  context     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_error_logs ENABLE ROW LEVEL SECURITY;

-- Qualquer usuário autenticado (ou anônimo) pode inserir seu próprio log
DROP POLICY IF EXISTS "insert_error_log" ON app_error_logs;
CREATE POLICY "insert_error_log" ON app_error_logs
  FOR INSERT WITH CHECK (true);

-- Apenas admins podem ler
DROP POLICY IF EXISTS "admin_read_error_logs" ON app_error_logs;
CREATE POLICY "admin_read_error_logs" ON app_error_logs
  FOR SELECT USING (
    auth.uid() IN (SELECT id FROM profiles WHERE is_admin = true)
  );

-- ============================================================
-- 3. Eventos de uso / analytics
-- ============================================================
CREATE TABLE IF NOT EXISTS app_events (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  event_type  text        NOT NULL,
  stage       text,
  payload     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insert_event" ON app_events;
CREATE POLICY "insert_event" ON app_events
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "admin_read_events" ON app_events;
CREATE POLICY "admin_read_events" ON app_events
  FOR SELECT USING (
    auth.uid() IN (SELECT id FROM profiles WHERE is_admin = true)
  );

-- ============================================================
-- 4. Feedback dos usuários
-- ============================================================
CREATE TABLE IF NOT EXISTS user_feedback (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid        REFERENCES profiles(id) ON DELETE SET NULL,
  message        text        NOT NULL,
  current_screen text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "insert_feedback" ON user_feedback;
CREATE POLICY "insert_feedback" ON user_feedback
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "admin_read_feedback" ON user_feedback;
CREATE POLICY "admin_read_feedback" ON user_feedback
  FOR SELECT USING (
    auth.uid() IN (SELECT id FROM profiles WHERE is_admin = true)
  );

-- ============================================================
-- 5. Habilitar Realtime nas novas tabelas
--    (necessário para o painel de Observabilidade atualizar ao vivo)
-- ============================================================
ALTER PUBLICATION supabase_realtime ADD TABLE app_events;
ALTER PUBLICATION supabase_realtime ADD TABLE app_error_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE user_feedback;

-- ============================================================
-- FEITO! Próximos passos manuais no painel do Supabase:
--
-- A) Storage → New bucket → nome: "avatars" → marcar "Public"
--    Isso permite upload e exibição de fotos de perfil.
--
-- B) Authentication → URL Configuration → Redirect URLs
--    Adicionar: https://SEU-DOMINIO/redefinir-senha
--    (Substitua SEU-DOMINIO pelo domínio real, ex: abc.replit.app)
--    Isso permite que os links de recuperação de senha funcionem.
-- ============================================================
