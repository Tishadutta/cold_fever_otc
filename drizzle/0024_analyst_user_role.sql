-- The baseline user_role enum predates analyst accounts. Add the role so
-- admin-created analyst users can be stored by the existing account workflow.
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'analyst';
