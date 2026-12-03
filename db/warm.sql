-- Keeps the database awake and its search pages in memory (docs/PUBLIC-SITE.md, "Keeping the
-- database warm"). Run every 10 minutes by .github/workflows/warm.yml; read-only, well under a second.
--
-- Supabase's free plan has little memory and a shared, throttled CPU: pages nobody read for a while
-- are swapped out, and the first search after a quiet spell waited for them. This reads the jobs
-- table and walks the jobs_search word index, which every search uses. It does not unpack every
-- job's word lists: that took 11 to 17 s of the shared CPU (measured 2026-12-03) and would use up
-- the CPU that searches need.

set statement_timeout = '30s';

-- The jobs table and its own indexes: what every count and landing page reads.
select count(*) as open_jobs, max(coalesce(published_at, first_seen)) as newest from jobs where closed_at is null;

-- The word index, walked with common words, as searches use it.
set enable_seqscan = off;
select count(*) as common_word_jobs from jobs
where doc @@ to_tsquery('english', 'engineer | developer | manager | analyst | sales | data | java | python | react | senior | intern');
reset enable_seqscan;
