-- Migration: tambah priority/recurrence/tags ke personal_reminders
--
-- Dashboard (tasku-buddy-frontend) selama ini pakai localStorage palsu
-- yang punya field priority/recurrence/tags -- tabel asli
-- (20260911090000_personal_reminders.sql) belum punya kolom ini.
-- Migrasi ini menambah kolom yang hilang supaya dashboard bisa dipindah
-- ke persistensi Supabase asli tanpa kehilangan field yang sudah
-- dipakai UI. `due_date`/`due_time` TIDAK dijadikan kolom terpisah --
-- tetap satu `due_at` (timestamptz) yang sudah ada, dipecah/digabung di
-- sisi frontend supaya tidak ada dua sumber kebenaran yang bisa
-- tidak sinkron.

ALTER TABLE public.personal_reminders
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS recurrence text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'personal_reminders_priority_check'
  ) THEN
    ALTER TABLE public.personal_reminders
      ADD CONSTRAINT personal_reminders_priority_check
      CHECK (priority IN ('low', 'medium', 'high'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'personal_reminders_recurrence_check'
  ) THEN
    ALTER TABLE public.personal_reminders
      ADD CONSTRAINT personal_reminders_recurrence_check
      CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly'));
  END IF;
END $$;
