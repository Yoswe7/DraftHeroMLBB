-- mlbb-scout Phase 2 RLS & Sharing RPC smoke checks.
-- Run inside the Supabase SQL Editor (postgres role) after applying:
--   supabase/migrations/20261222000000_phase2_sharing_sync.sql
-- Everything executes inside a transaction that ROLLS BACK so zero test rows remain.

BEGIN;

DO $$
DECLARE
  v_owner uuid := gen_random_uuid();
  v_stranger uuid := gen_random_uuid();
  v_editor uuid := gen_random_uuid();
  v_anon_viewer uuid := gen_random_uuid();
  v_team_id uuid := gen_random_uuid();
  v_other_team_id uuid := gen_random_uuid();
  v_player_id uuid := gen_random_uuid();
  v_other_player_id uuid := gen_random_uuid();
  v_stat_id uuid := gen_random_uuid();
  v_res jsonb;
  v_count integer;
  v_token text;
  v_token_v2 text;
  v_failed boolean;
BEGIN
  -- Seed minimal auth.users fixtures (real users + one anonymous user).
  INSERT INTO auth.users (id, aud, role, email, email_confirmed_at, is_anonymous)
  VALUES
    (v_owner, 'authenticated', 'authenticated', 'owner@example.test', now(), false),
    (v_stranger, 'authenticated', 'authenticated', 'stranger@example.test', now(), false),
    (v_editor, 'authenticated', 'authenticated', 'editor@example.test', now(), false),
    (v_anon_viewer, 'authenticated', 'authenticated', NULL, NULL, true);

  -- 1. Owner creates a cloud_private team; auto-membership trigger adds owner row.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  PERFORM set_config('role', 'authenticated', true);

  INSERT INTO public.teams (id, name, owner_id, share_mode)
  VALUES (v_team_id, 'Alpha Esports', v_owner, 'cloud_private');

  INSERT INTO public.players (id, team_id, ign, lane)
  VALUES (v_player_id, v_team_id, 'Ace', 'Jungle');

  SELECT count(*) INTO v_count
  FROM public.team_members
  WHERE team_id = v_team_id AND user_id = v_owner AND role = 'owner' AND access_source = 'owner';
  ASSERT v_count = 1, 'Expected auto-created owner row in team_members';

  -- Owner creates an invite for editor@example.test (mixed case normalized by trigger).
  INSERT INTO public.team_invites (team_id, email, role)
  VALUES (v_team_id, '  Editor@Example.TEST ', 'editor');

  -- 2. Private isolation: stranger sees zero rows.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_stranger, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  SELECT count(*) INTO v_count FROM public.teams WHERE id = v_team_id;
  ASSERT v_count = 0, 'Stranger must not read cloud_private team';
  SELECT count(*) INTO v_count FROM public.players WHERE team_id = v_team_id;
  ASSERT v_count = 0, 'Stranger must not read cloud_private players';
  SELECT count(*) INTO v_count FROM public.team_invites WHERE team_id = v_team_id;
  ASSERT v_count = 0, 'Stranger must not read team_invites';

  -- Stranger also creates their own team (used for cross-team FK check).
  INSERT INTO public.teams (id, name, owner_id, share_mode)
  VALUES (v_other_team_id, 'Beta Esports', v_stranger, 'cloud_private');
  INSERT INTO public.players (id, team_id, ign, lane)
  VALUES (v_other_player_id, v_other_team_id, 'Other', 'Mid');

  -- 3. Owner enables link_viewer and captures generated 48-char hex token.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  v_res := public.rotate_team_share_token(v_team_id, 'link_viewer', false);
  v_token := v_res ->> 'share_token';
  ASSERT v_token IS NOT NULL AND length(v_token) = 48, 'Expected 24-byte hex share token';

  -- 4. Anonymous user joins link_viewer team, can read, CANNOT write.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anon_viewer, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  v_res := public.join_team_by_share_token(v_token);
  ASSERT (v_res ->> 'role') = 'viewer', 'Anonymous link viewer must receive viewer role';

  SELECT count(*) INTO v_count FROM public.players WHERE team_id = v_team_id;
  ASSERT v_count = 1, 'Anonymous link viewer should read shared players';

  v_failed := false;
  BEGIN
    INSERT INTO public.players (id, team_id, ign, lane)
    VALUES (gen_random_uuid(), v_team_id, 'Hack', 'Mid');
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'Anonymous viewer must be rejected on INSERT';

  v_failed := false;
  BEGIN
    UPDATE public.teams SET name = 'Hijacked' WHERE id = v_team_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN
    SELECT count(*) INTO v_count FROM public.teams WHERE id = v_team_id AND name = 'Hijacked';
    ASSERT v_count = 0, 'Anonymous viewer must not update teams';
  END IF;

  -- 5. Anonymous user is rejected when mode switches to link_editor.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  v_res := public.rotate_team_share_token(v_team_id, 'link_editor', true);
  v_token_v2 := v_res ->> 'share_token';
  ASSERT v_token_v2 <> v_token, 'Regenerate must rotate token';

  -- Old anonymous viewer loses access immediately after rotation.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_anon_viewer, 'role', 'authenticated', 'is_anonymous', true)::text, true);
  SELECT count(*) INTO v_count FROM public.players WHERE team_id = v_team_id;
  ASSERT v_count = 0, 'Revoked token viewer must immediately lose read access';
  ASSERT public.get_team_membership(v_team_id) IS NULL, 'Revoked membership RPC must return NULL';

  v_failed := false;
  BEGIN
    PERFORM public.join_team_by_share_token(v_token_v2);
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'Anonymous user must be rejected from link_editor';

  -- 6. Real user claims pending invite, can edit scouting rows, CANNOT change owner/sharing fields or delete team.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_editor, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  v_count := public.claim_pending_invites();
  ASSERT v_count = 1, 'Editor should claim 1 pending invite';

  INSERT INTO public.hero_stats (id, team_id, player_id, hero_id, manual_games, manual_wins)
  VALUES (v_stat_id, v_team_id, v_player_id, 'fanny', 4, 3);

  v_failed := false;
  BEGIN
    UPDATE public.teams SET share_mode = 'cloud_private' WHERE id = v_team_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'Editor must not modify teams.share_mode';

  v_failed := false;
  BEGIN
    UPDATE public.teams SET owner_id = v_editor WHERE id = v_team_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'Editor must not reassign teams.owner_id';

  v_failed := false;
  BEGIN
    UPDATE public.teams SET deleted_at = now() WHERE id = v_team_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'Editor must not soft-delete team';

  -- Cross-team FK injection check (editor tries pairing team_id=Alpha with player_id=Beta).
  v_failed := false;
  BEGIN
    INSERT INTO public.hero_stats (id, team_id, player_id, hero_id, manual_games, manual_wins)
    VALUES (gen_random_uuid(), v_team_id, v_other_player_id, 'ling', 1, 1);
  EXCEPTION WHEN foreign_key_violation THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'Composite FK must reject cross-team player_id reference';

  -- 7. Verify anon role has no direct table access.
  PERFORM set_config('role', 'anon', true);
  v_failed := false;
  BEGIN
    PERFORM 1 FROM public.teams LIMIT 1;
  EXCEPTION WHEN insufficient_privilege THEN
    v_failed := true;
  END;
  ASSERT v_failed, 'anon role must not have SELECT grant on public.teams';

  RAISE NOTICE 'ALL PHASE 2 RLS & SHARING CHECKS PASSED';
END;
$$;

ROLLBACK;
