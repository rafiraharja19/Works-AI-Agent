-- 15.9-a: skill dengan `disable-model-invocation: true` tidak ditawarkan ke model dan tidak bisa dimuat lewat tool use_skill.
ALTER TABLE agent_skills ADD COLUMN disable_model_invocation INTEGER NOT NULL DEFAULT 0 CHECK (disable_model_invocation IN (0, 1));
