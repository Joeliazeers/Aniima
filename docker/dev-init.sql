-- Runs once on first start of the dev container: database for `pnpm test:integration`.
CREATE DATABASE animangalist_test;
-- The view behind docs/plan/07's top-10 queries (the library is preloaded in compose.dev.yaml).
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
