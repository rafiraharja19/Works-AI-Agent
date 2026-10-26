-- 15.12 audit: sidik jari berkas .git berbahaya (config, hooks, attributes, exclude) di repo utama saat run dimulai. Bila berubah setelah run,
-- agent (yang tidak dikurung) menulis di luar worktree-nya: run ditandai gagal (repo_tampered) dan tidak bisa digabung.
ALTER TABLE agent_runs ADD COLUMN guard TEXT;
