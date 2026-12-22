-- mlbb-scout Phase 2: Sharing, Row Level Security (RLS), Sync Triggers, and Narrow RPCs
-- Run in Supabase SQL Editor or via `supabase db push`.

BEGIN;

-- 1. Non-exposed schema for RLS helpers and trigger functions.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- 2. Tables in public (snake_case columns matching Phase 1 Dexie schema).
CREATE TABLE IF NOT EXISTS public.teams (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> ''),
  tag text NOT NULL DEFAULT '',
  region text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  owner_id uuid NOT NULL REFERENCES auth.users(id),
  share_mode text NOT NULL DEFAULT 'cloud_private'
    CHECK (share_mode IN ('cloud_private', 'link_viewer', 'link_editor')),
  share_token text UNIQUE,
  share_token_version integer NOT NULL DEFAULT 0 CHECK (share_token_version >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.team_members (
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  role text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  access_source text NOT NULL CHECK (access_source IN ('owner', 'invite', 'share_link')),
  token_version integer,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id),
  CHECK (
    (access_source = 'share_link' AND token_version IS NOT NULL)
    OR (access_source IN ('owner', 'invite'))
  )
);

CREATE TABLE IF NOT EXISTS public.team_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (btrim(email) <> ''),
  role text NOT NULL CHECK (role IN ('editor', 'viewer')),
  invited_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.players (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  ign text NOT NULL CHECK (btrim(ign) <> ''),
  lane text NOT NULL CHECK (lane IN ('EXP', 'Jungle', 'Mid', 'Gold', 'Roam', 'Sub')),
  total_games_override integer CHECK (total_games_override IS NULL OR total_games_override >= 0),
  notes text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, team_id)
);

CREATE TABLE IF NOT EXISTS public.hero_stats (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  hero_id text NOT NULL CHECK (btrim(hero_id) <> ''),
  manual_games integer NOT NULL DEFAULT 0 CHECK (manual_games >= 0),
  manual_wins integer NOT NULL DEFAULT 0 CHECK (manual_wins >= 0 AND manual_wins <= manual_games),
  comfort_tier text CHECK (comfort_tier IS NULL OR comfort_tier IN ('signature', 'comfort', 'pocket')),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  -- Composite FK blocks cross-team player_id references even if an editor belongs to two teams.
  FOREIGN KEY (player_id, team_id) REFERENCES public.players(id, team_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.matches (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  played_at timestamptz NOT NULL,
  opponent_label text NOT NULL DEFAULT '',
  result text NOT NULL CHECK (result IN ('win', 'loss')),
  side text NOT NULL DEFAULT 'unknown' CHECK (side IN ('blue', 'red', 'unknown')),
  scouted_bans text[] NOT NULL DEFAULT '{}',
  opponent_bans text[] NOT NULL DEFAULT '{}',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, team_id)
);

CREATE TABLE IF NOT EXISTS public.match_picks (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  hero_id text NOT NULL CHECK (btrim(hero_id) <> ''),
  kills integer CHECK (kills IS NULL OR kills >= 0),
  deaths integer CHECK (deaths IS NULL OR deaths >= 0),
  assists integer CHECK (assists IS NULL OR assists >= 0),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  FOREIGN KEY (match_id, team_id) REFERENCES public.matches(id, team_id) ON DELETE CASCADE,
  FOREIGN KEY (player_id, team_id) REFERENCES public.players(id, team_id) ON DELETE CASCADE
);

-- 3. Indexes (FKs, uniqueness, RLS lookups, and delta sync cursors).
CREATE INDEX IF NOT EXISTS teams_owner_id_idx ON public.teams (owner_id);
CREATE INDEX IF NOT EXISTS team_members_user_id_idx ON public.team_members (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS team_invites_team_lower_email_idx
  ON public.team_invites (team_id, lower(email));
CREATE INDEX IF NOT EXISTS team_invites_invited_by_idx ON public.team_invites (invited_by);

CREATE INDEX IF NOT EXISTS players_team_updated_at_idx ON public.players (team_id, updated_at);
CREATE INDEX IF NOT EXISTS hero_stats_team_updated_at_idx ON public.hero_stats (team_id, updated_at);
CREATE INDEX IF NOT EXISTS hero_stats_player_id_idx ON public.hero_stats (player_id);
CREATE UNIQUE INDEX IF NOT EXISTS hero_stats_active_player_hero_idx
  ON public.hero_stats (player_id, hero_id)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS matches_team_updated_at_idx ON public.matches (team_id, updated_at);
CREATE INDEX IF NOT EXISTS match_picks_team_updated_at_idx ON public.match_picks (team_id, updated_at);
CREATE INDEX IF NOT EXISTS match_picks_match_id_idx ON public.match_picks (match_id);
CREATE INDEX IF NOT EXISTS match_picks_player_id_idx ON public.match_picks (player_id);

-- 4. Non-recursive authorization helpers in private schema.
CREATE OR REPLACE FUNCTION private.is_real_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false;
$$;

CREATE OR REPLACE FUNCTION private.is_team_owner(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_real_user()
    AND EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.id = p_team_id
        AND t.owner_id = (select auth.uid())
    );
$$;

CREATE OR REPLACE FUNCTION private.can_read_team(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (select auth.uid()) IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.teams t
      LEFT JOIN public.team_members m
        ON m.team_id = t.id
       AND m.user_id = (select auth.uid())
      WHERE t.id = p_team_id
        AND (
          (t.owner_id = (select auth.uid()) AND private.is_real_user())
          OR (
            m.user_id IS NOT NULL
            AND (
              (m.role IN ('editor', 'viewer') AND m.access_source = 'invite' AND private.is_real_user())
              OR (
                m.role = 'editor'
                AND m.access_source = 'share_link'
                AND private.is_real_user()
                AND t.share_mode = 'link_editor'
                AND m.token_version = t.share_token_version
              )
              OR (
                m.role = 'viewer'
                AND m.access_source = 'share_link'
                AND t.share_mode IN ('link_viewer', 'link_editor')
                AND m.token_version = t.share_token_version
              )
            )
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION private.can_edit_team(p_team_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_real_user()
    AND EXISTS (
      SELECT 1
      FROM public.teams t
      LEFT JOIN public.team_members m
        ON m.team_id = t.id
       AND m.user_id = (select auth.uid())
      WHERE t.id = p_team_id
        AND (
          t.owner_id = (select auth.uid())
          OR (
            m.user_id IS NOT NULL
            AND (
              (m.role = 'editor' AND m.access_source = 'invite')
              OR (
                m.role = 'editor'
                AND m.access_source = 'share_link'
                AND t.share_mode = 'link_editor'
                AND m.token_version = t.share_token_version
              )
            )
          )
        )
    );
$$;

REVOKE ALL ON FUNCTION private.is_real_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_team_owner(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_team(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_edit_team(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_real_user() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_team_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_edit_team(uuid) TO authenticated;

-- 5. Triggers: server-assigned updated_at, owner membership bootstrap, and immutable field guards.
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- Always stamp on the server so client clock skew cannot break LWW delta sync.
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.handle_new_team()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT u.email INTO v_email
  FROM auth.users u
  WHERE u.id = NEW.owner_id;

  INSERT INTO public.team_members (team_id, user_id, email, role, access_source, token_version)
  VALUES (NEW.id, NEW.owner_id, v_email, 'owner', 'owner', NULL)
  ON CONFLICT (team_id, user_id) DO UPDATE
    SET role = 'owner',
        access_source = 'owner',
        token_version = NULL,
        email = coalesce(EXCLUDED.email, public.team_members.email);

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_team_owner_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_authenticated_req boolean := coalesce(pg_catalog.current_setting('role', true), '') = 'authenticated';
  v_is_owner boolean := coalesce(OLD.owner_id = (select auth.uid()) AND private.is_real_user(), false);
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'teams.id cannot be changed' USING ERRCODE = '42501';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    NEW.created_at := OLD.created_at;
  END IF;

  IF v_is_authenticated_req THEN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'teams.owner_id cannot be reassigned' USING ERRCODE = '42501';
    END IF;

    IF NOT v_is_owner AND (
      NEW.share_mode IS DISTINCT FROM OLD.share_mode
      OR NEW.share_token IS DISTINCT FROM OLD.share_token
      OR NEW.share_token_version IS DISTINCT FROM OLD.share_token_version
      OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
    ) THEN
      RAISE EXCEPTION 'Only the team owner can modify sharing or delete this team'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_team_id_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.team_id IS DISTINCT FROM OLD.team_id THEN
    RAISE EXCEPTION 'Row id and team_id cannot be changed' USING ERRCODE = '42501';
  END IF;
  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.normalize_invite_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.email := pg_catalog.lower(pg_catalog.btrim(NEW.email));
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.handle_new_team() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_team_owner_fields() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_team_id_immutable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.normalize_invite_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS teams_set_updated_at ON public.teams;
CREATE TRIGGER teams_set_updated_at
  BEFORE INSERT OR UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

DROP TRIGGER IF EXISTS teams_handle_new_team ON public.teams;
CREATE TRIGGER teams_handle_new_team
  AFTER INSERT ON public.teams
  FOR EACH ROW EXECUTE FUNCTION private.handle_new_team();

DROP TRIGGER IF EXISTS teams_guard_owner_fields ON public.teams;
CREATE TRIGGER teams_guard_owner_fields
  BEFORE UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION private.guard_team_owner_fields();

DROP TRIGGER IF EXISTS team_invites_normalize_email ON public.team_invites;
CREATE TRIGGER team_invites_normalize_email
  BEFORE INSERT OR UPDATE ON public.team_invites
  FOR EACH ROW EXECUTE FUNCTION private.normalize_invite_email();

DROP TRIGGER IF EXISTS players_set_updated_at ON public.players;
CREATE TRIGGER players_set_updated_at
  BEFORE INSERT OR UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

DROP TRIGGER IF EXISTS players_guard_team_id ON public.players;
CREATE TRIGGER players_guard_team_id
  BEFORE UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION private.guard_team_id_immutable();

DROP TRIGGER IF EXISTS hero_stats_set_updated_at ON public.hero_stats;
CREATE TRIGGER hero_stats_set_updated_at
  BEFORE INSERT OR UPDATE ON public.hero_stats
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

DROP TRIGGER IF EXISTS hero_stats_guard_team_id ON public.hero_stats;
CREATE TRIGGER hero_stats_guard_team_id
  BEFORE UPDATE ON public.hero_stats
  FOR EACH ROW EXECUTE FUNCTION private.guard_team_id_immutable();

DROP TRIGGER IF EXISTS matches_set_updated_at ON public.matches;
CREATE TRIGGER matches_set_updated_at
  BEFORE INSERT OR UPDATE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

DROP TRIGGER IF EXISTS matches_guard_team_id ON public.matches;
CREATE TRIGGER matches_guard_team_id
  BEFORE UPDATE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION private.guard_team_id_immutable();

DROP TRIGGER IF EXISTS match_picks_set_updated_at ON public.match_picks;
CREATE TRIGGER match_picks_set_updated_at
  BEFORE INSERT OR UPDATE ON public.match_picks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

DROP TRIGGER IF EXISTS match_picks_guard_team_id ON public.match_picks;
CREATE TRIGGER match_picks_guard_team_id
  BEFORE UPDATE ON public.match_picks
  FOR EACH ROW EXECUTE FUNCTION private.guard_team_id_immutable();

-- 6. Explicit Data API grants (anon gets zero direct table access; link viewers use Anonymous Auth).
REVOKE ALL ON TABLE
  public.teams,
  public.team_members,
  public.team_invites,
  public.players,
  public.hero_stats,
  public.matches,
  public.match_picks
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.teams,
  public.team_members,
  public.team_invites,
  public.players,
  public.hero_stats,
  public.matches,
  public.match_picks
TO authenticated;

-- 7. Enable Row Level Security on every table.
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hero_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_picks ENABLE ROW LEVEL SECURITY;

-- teams policies
DROP POLICY IF EXISTS teams_select ON public.teams;
CREATE POLICY teams_select ON public.teams
  FOR SELECT TO authenticated
  USING (private.can_read_team(id));

DROP POLICY IF EXISTS teams_insert ON public.teams;
CREATE POLICY teams_insert ON public.teams
  FOR INSERT TO authenticated
  WITH CHECK (private.is_real_user() AND owner_id = (select auth.uid()));

DROP POLICY IF EXISTS teams_update ON public.teams;
CREATE POLICY teams_update ON public.teams
  FOR UPDATE TO authenticated
  USING (private.can_edit_team(id))
  WITH CHECK (private.can_edit_team(id));

DROP POLICY IF EXISTS teams_delete ON public.teams;
CREATE POLICY teams_delete ON public.teams
  FOR DELETE TO authenticated
  USING (private.is_team_owner(id));

-- team_members policies
DROP POLICY IF EXISTS team_members_select ON public.team_members;
CREATE POLICY team_members_select ON public.team_members
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id OR private.is_team_owner(team_id));

DROP POLICY IF EXISTS team_members_insert ON public.team_members;
CREATE POLICY team_members_insert ON public.team_members
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_team_owner(team_id)
    AND role IN ('editor', 'viewer')
    AND access_source = 'invite'
    AND user_id <> (select auth.uid())
  );

DROP POLICY IF EXISTS team_members_update ON public.team_members;
CREATE POLICY team_members_update ON public.team_members
  FOR UPDATE TO authenticated
  USING (
    private.is_team_owner(team_id)
    AND role IN ('editor', 'viewer')
  )
  WITH CHECK (
    private.is_team_owner(team_id)
    AND role IN ('editor', 'viewer')
    AND user_id <> (select auth.uid())
  );

DROP POLICY IF EXISTS team_members_delete ON public.team_members;
CREATE POLICY team_members_delete ON public.team_members
  FOR DELETE TO authenticated
  USING (
    role <> 'owner'
    AND (
      private.is_team_owner(team_id)
      OR (select auth.uid()) = user_id
    )
  );

-- team_invites policies (owner-only)
DROP POLICY IF EXISTS team_invites_select ON public.team_invites;
CREATE POLICY team_invites_select ON public.team_invites
  FOR SELECT TO authenticated
  USING (private.is_team_owner(team_id));

DROP POLICY IF EXISTS team_invites_insert ON public.team_invites;
CREATE POLICY team_invites_insert ON public.team_invites
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_team_owner(team_id)
    AND invited_by = (select auth.uid())
  );

DROP POLICY IF EXISTS team_invites_update ON public.team_invites;
CREATE POLICY team_invites_update ON public.team_invites
  FOR UPDATE TO authenticated
  USING (private.is_team_owner(team_id))
  WITH CHECK (
    private.is_team_owner(team_id)
    AND invited_by = (select auth.uid())
  );

DROP POLICY IF EXISTS team_invites_delete ON public.team_invites;
CREATE POLICY team_invites_delete ON public.team_invites
  FOR DELETE TO authenticated
  USING (private.is_team_owner(team_id));

-- players policies
DROP POLICY IF EXISTS players_select ON public.players;
CREATE POLICY players_select ON public.players
  FOR SELECT TO authenticated
  USING (private.can_read_team(team_id));

DROP POLICY IF EXISTS players_insert ON public.players;
CREATE POLICY players_insert ON public.players
  FOR INSERT TO authenticated
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS players_update ON public.players;
CREATE POLICY players_update ON public.players
  FOR UPDATE TO authenticated
  USING (private.can_edit_team(team_id))
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS players_delete ON public.players;
CREATE POLICY players_delete ON public.players
  FOR DELETE TO authenticated
  USING (private.can_edit_team(team_id));

-- hero_stats policies
DROP POLICY IF EXISTS hero_stats_select ON public.hero_stats;
CREATE POLICY hero_stats_select ON public.hero_stats
  FOR SELECT TO authenticated
  USING (private.can_read_team(team_id));

DROP POLICY IF EXISTS hero_stats_insert ON public.hero_stats;
CREATE POLICY hero_stats_insert ON public.hero_stats
  FOR INSERT TO authenticated
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS hero_stats_update ON public.hero_stats;
CREATE POLICY hero_stats_update ON public.hero_stats
  FOR UPDATE TO authenticated
  USING (private.can_edit_team(team_id))
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS hero_stats_delete ON public.hero_stats;
CREATE POLICY hero_stats_delete ON public.hero_stats
  FOR DELETE TO authenticated
  USING (private.can_edit_team(team_id));

-- matches policies
DROP POLICY IF EXISTS matches_select ON public.matches;
CREATE POLICY matches_select ON public.matches
  FOR SELECT TO authenticated
  USING (private.can_read_team(team_id));

DROP POLICY IF EXISTS matches_insert ON public.matches;
CREATE POLICY matches_insert ON public.matches
  FOR INSERT TO authenticated
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS matches_update ON public.matches;
CREATE POLICY matches_update ON public.matches
  FOR UPDATE TO authenticated
  USING (private.can_edit_team(team_id))
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS matches_delete ON public.matches;
CREATE POLICY matches_delete ON public.matches
  FOR DELETE TO authenticated
  USING (private.can_edit_team(team_id));

-- match_picks policies
DROP POLICY IF EXISTS match_picks_select ON public.match_picks;
CREATE POLICY match_picks_select ON public.match_picks
  FOR SELECT TO authenticated
  USING (private.can_read_team(team_id));

DROP POLICY IF EXISTS match_picks_insert ON public.match_picks;
CREATE POLICY match_picks_insert ON public.match_picks
  FOR INSERT TO authenticated
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS match_picks_update ON public.match_picks;
CREATE POLICY match_picks_update ON public.match_picks
  FOR UPDATE TO authenticated
  USING (private.can_edit_team(team_id))
  WITH CHECK (private.can_edit_team(team_id));

DROP POLICY IF EXISTS match_picks_delete ON public.match_picks;
CREATE POLICY match_picks_delete ON public.match_picks
  FOR DELETE TO authenticated
  USING (private.can_edit_team(team_id));

-- 8. Narrow SECURITY DEFINER RPCs (explicit auth checks, empty search_path, no PUBLIC execute).
CREATE OR REPLACE FUNCTION public.join_team_by_share_token(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (select auth.uid());
  v_clean_token text := pg_catalog.btrim(coalesce(p_token, ''));
  v_team public.teams%ROWTYPE;
  v_existing public.team_members%ROWTYPE;
  v_role text;
  v_email text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF v_clean_token = '' THEN
    RAISE EXCEPTION 'INVALID_SHARE_TOKEN' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_team
  FROM public.teams t
  WHERE t.share_token = v_clean_token
    AND t.deleted_at IS NULL
    AND t.share_mode IN ('link_viewer', 'link_editor');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVALID_SHARE_TOKEN' USING ERRCODE = '42501';
  END IF;

  IF v_team.share_mode = 'link_editor' AND NOT private.is_real_user() THEN
    RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  IF v_team.owner_id = v_uid AND private.is_real_user() THEN
    RETURN pg_catalog.jsonb_build_object('team_id', v_team.id, 'role', 'owner');
  END IF;

  SELECT * INTO v_existing
  FROM public.team_members m
  WHERE m.team_id = v_team.id
    AND m.user_id = v_uid;

  IF FOUND AND v_existing.access_source IN ('owner', 'invite') THEN
    RETURN pg_catalog.jsonb_build_object('team_id', v_team.id, 'role', v_existing.role);
  END IF;

  v_role := CASE WHEN v_team.share_mode = 'link_editor' THEN 'editor' ELSE 'viewer' END;

  IF private.is_real_user() THEN
    SELECT u.email INTO v_email
    FROM auth.users u
    WHERE u.id = v_uid;
  END IF;

  INSERT INTO public.team_members (team_id, user_id, email, role, access_source, token_version, joined_at)
  VALUES (v_team.id, v_uid, v_email, v_role, 'share_link', v_team.share_token_version, pg_catalog.now())
  ON CONFLICT (team_id, user_id) DO UPDATE
    SET email = EXCLUDED.email,
        role = EXCLUDED.role,
        access_source = 'share_link',
        token_version = EXCLUDED.token_version,
        joined_at = pg_catalog.now()
    WHERE public.team_members.access_source = 'share_link';

  RETURN pg_catalog.jsonb_build_object('team_id', v_team.id, 'role', v_role);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_pending_invites()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (select auth.uid());
  v_email text;
  v_claimed integer := 0;
  v_invite record;
BEGIN
  IF NOT private.is_real_user() THEN
    RAISE EXCEPTION 'SIGN_IN_REQUIRED' USING ERRCODE = '42501';
  END IF;

  SELECT u.email INTO v_email
  FROM auth.users u
  WHERE u.id = v_uid
    AND u.email_confirmed_at IS NOT NULL;

  IF v_email IS NULL OR pg_catalog.btrim(v_email) = '' THEN
    RETURN 0;
  END IF;

  FOR v_invite IN
    SELECT i.id, i.team_id, i.role
    FROM public.team_invites i
    JOIN public.teams t ON t.id = i.team_id
    WHERE lower(i.email) = lower(v_email)
      AND i.accepted_at IS NULL
      AND t.deleted_at IS NULL
    FOR UPDATE OF i
  LOOP
    INSERT INTO public.team_members (team_id, user_id, email, role, access_source, token_version, joined_at)
    VALUES (v_invite.team_id, v_uid, v_email, v_invite.role, 'invite', NULL, pg_catalog.now())
    ON CONFLICT (team_id, user_id) DO UPDATE
      SET email = EXCLUDED.email,
          role = EXCLUDED.role,
          access_source = 'invite',
          token_version = NULL,
          joined_at = pg_catalog.now()
      WHERE public.team_members.role <> 'owner';

    UPDATE public.team_invites
    SET accepted_at = pg_catalog.now()
    WHERE id = v_invite.id;

    v_claimed := v_claimed + 1;
  END LOOP;

  RETURN v_claimed;
END;
$$;

CREATE OR REPLACE FUNCTION public.rotate_team_share_token(
  p_team_id uuid,
  p_share_mode text,
  p_regenerate boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_team public.teams%ROWTYPE;
  v_new_token text;
  v_new_version integer;
  v_downgraded boolean;
  v_generated text;
BEGIN
  IF NOT private.is_team_owner(p_team_id) THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF p_share_mode NOT IN ('cloud_private', 'link_viewer', 'link_editor') THEN
    RAISE EXCEPTION 'INVALID_SHARE_MODE' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_team
  FROM public.teams t
  WHERE t.id = p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TEAM_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF p_share_mode = 'cloud_private' THEN
    v_new_token := NULL;
    v_new_version := CASE
      WHEN v_team.share_mode <> 'cloud_private' OR v_team.share_token IS NOT NULL
        THEN v_team.share_token_version + 1
      ELSE v_team.share_token_version
    END;
  ELSE
    -- Built-in pg_catalog CSPRNG (24-byte uniform hex) avoids schema-qualified extension dependencies.
    v_generated := pg_catalog.substr(
      pg_catalog.encode(
        pg_catalog.sha256(
          pg_catalog.convert_to(
            pg_catalog.gen_random_uuid()::text || ':' || pg_catalog.gen_random_uuid()::text,
            'UTF8'
          )
        ),
        'hex'
      ),
      1,
      48
    );
    v_downgraded := (v_team.share_mode = 'link_editor' AND p_share_mode = 'link_viewer');
    v_new_token := CASE
      WHEN coalesce(p_regenerate, false) OR v_team.share_token IS NULL THEN v_generated
      ELSE v_team.share_token
    END;
    v_new_version := CASE
      WHEN coalesce(p_regenerate, false) OR v_downgraded THEN v_team.share_token_version + 1
      ELSE v_team.share_token_version
    END;
  END IF;

  UPDATE public.teams
  SET share_mode = p_share_mode,
      share_token = v_new_token,
      share_token_version = v_new_version
  WHERE id = p_team_id
  RETURNING * INTO v_team;

  RETURN pg_catalog.jsonb_build_object(
    'team_id', v_team.id,
    'share_mode', v_team.share_mode,
    'share_token', v_team.share_token,
    'share_token_version', v_team.share_token_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_team_membership(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (select auth.uid());
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  IF private.is_team_owner(p_team_id) THEN
    RETURN pg_catalog.jsonb_build_object('role', 'owner', 'access_source', 'owner');
  END IF;

  IF NOT private.can_read_team(p_team_id) THEN
    RETURN NULL;
  END IF;

  SELECT pg_catalog.jsonb_build_object('role', m.role, 'access_source', m.access_source)
    INTO v_result
  FROM public.team_members m
  WHERE m.team_id = p_team_id
    AND m.user_id = v_uid;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.join_team_by_share_token(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_pending_invites() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rotate_team_share_token(uuid, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_team_membership(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.join_team_by_share_token(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_team_share_token(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_membership(uuid) TO authenticated;

-- 9. Realtime publication (idempotent; Supabase Realtime enforces table RLS policies).
DO $$
DECLARE
  v_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['teams', 'players', 'hero_stats', 'matches', 'match_picks'] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END;
$$;

COMMIT;
