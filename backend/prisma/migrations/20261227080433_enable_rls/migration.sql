-- EnableRowLevelSecurity
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "follows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spot_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "attribute_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spot_attribute_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mood_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spot_mood_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "likes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "folders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bookmarks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "collections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "collection_spots" ENABLE ROW LEVEL SECURITY;

-- Prisma の管理表。マイグレーションの検査に使うシャドーDBには存在しない
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- RevokePrivileges
-- anon・authenticated は Supabase にだけあるロール。開発用の DB と CI には存在しない
DO $$
DECLARE
  api_role TEXT;
BEGIN
  FOR api_role IN
    SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
  LOOP
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
  END LOOP;
END
$$;
