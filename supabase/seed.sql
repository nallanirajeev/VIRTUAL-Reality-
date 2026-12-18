-- Seed helper: Clean expired rooms when initializing environment.
-- Note: Do NOT hardcode fake users, rooms, or passwords in production seed data.
select public.cleanup_expired_rooms();
