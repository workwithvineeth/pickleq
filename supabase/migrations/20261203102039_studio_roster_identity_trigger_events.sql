-- UPDATE OF only considers the statement's SET list, not columns changed by a
-- BEFORE trigger. A DUPR correction can change studio_profile_id implicitly.
-- Run these guarded routines after every update so new identity anchors are
-- initialized and unused old IDs released. anchor_initialized still prevents a
-- later roster from replacing the immutable original verification record.
drop trigger studio_original_roster on public.club_players;
create trigger studio_original_roster after insert or update on public.club_players
for each row execute function public.studio_set_original_roster();
drop trigger studio_identity_release on public.club_players;
create trigger studio_identity_release after update on public.club_players
for each row execute function public.studio_release_unused_identity();
