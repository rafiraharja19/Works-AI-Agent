import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function readStdin() {
  try {
    return readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function resolveRepoDir(payload) {
  if (payload?.cwd && existsSync(payload.cwd)) return payload.cwd;
  if (Array.isArray(payload?.workspacePaths) && payload.workspacePaths[0]) {
    return payload.workspacePaths[0];
  }
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '..', '..');
}

function git(repoDir, args, timeout = 8000) {
  try {
    return execFileSync('git', args, {
      cwd: repoDir,
      encoding: 'utf8',
      timeout,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trimEnd();
  } catch {
    return '';
  }
}

function checkMemoryBloat() {
  const MAX_LINES = 15;
  const MAX_BYTES = 2048;
  const issues = [];
  const home = homedir();
  const inspectFile = (label, fp) => {
    try {
      const text = readFileSync(fp, 'utf8');
      const lines = text.replace(/\r\n/g, '\n').trimEnd().split('\n').length;
      const bytes = Buffer.byteLength(text, 'utf8');
      if (lines > MAX_LINES || bytes > MAX_BYTES) issues.push(`${label}(${lines}L/${bytes}B)`);
    } catch {
      // ignore missing/unreadable
    }
  };
  const worksMem = join(home, '.claude', 'projects', 'D--VSCode-Works-AI-Agent', 'memory');
  if (existsSync(worksMem)) {
    try {
      const files = readdirSync(worksMem).filter((n) => statSync(join(worksMem, n)).isFile());
      if (files.length > 1) issues.push(`works-claude(${files.length} file>1)`);
      if (existsSync(join(worksMem, 'MEMORY.md'))) inspectFile('works-claude/MEMORY.md', join(worksMem, 'MEMORY.md'));
    } catch {
      // ignore
    }
  }
  const orcaBots = join(home, '.orca', 'bots');
  if (existsSync(orcaBots)) {
    try {
      for (const name of readdirSync(orcaBots)) {
        if (!name.startsWith('works-')) continue;
        const botDir = join(orcaBots, name);
        const memFile = join(botDir, 'MEMORY.md');
        if (existsSync(memFile)) inspectFile(`${name}/MEMORY.md`, memFile);
        const subDir = join(botDir, 'memory');
        if (existsSync(subDir)) {
          const subs = readdirSync(subDir).filter((n) => n.endsWith('.md'));
          if (subs.length > 0) issues.push(`${name}/memory(${subs.length} subfile)`);
        }
      }
    } catch {
      // ignore
    }
  }
  return issues;
}

function readBlobsBatch(repoDir, specs) {
  if (!specs.length) return new Map();
  const res = spawnSync('git', ['cat-file', '--batch'], {
    cwd: repoDir,
    input: specs.join('\n') + '\n',
    timeout: 8000,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  });
  const out = new Map();
  if (res.status !== 0 || !res.stdout) return out;

  const buf = res.stdout;
  let pos = 0;
  for (const spec of specs) {
    const nl = buf.indexOf(0x0a, pos);
    if (nl === -1) break;
    const header = buf.subarray(pos, nl).toString('utf8').trim();
    pos = nl + 1;
    if (header.endsWith(' missing')) continue;
    const parts = header.split(' ');
    const size = Number(parts[2]);
    if (!Number.isFinite(size)) break;
    out.set(spec, buf.subarray(pos, pos + size).toString('utf8'));
    pos += size + 1; // trailing newline
  }
  return out;
}

function buildStatusBoard(repoDir) {
  const origin = git(repoDir, ['remote', 'get-url', 'origin']);
  if (!/Works-AI-Agent/i.test(origin)) return '';

  const branch = git(repoDir, ['branch', '--show-current']);
  const head = git(repoDir, ['rev-parse', '--short', 'HEAD']);
  const dirty = git(repoDir, ['status', '--short'])
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(0, 8);
  const worktrees = git(repoDir, ['worktree', 'list'])
    .split(/\r?\n/)
    .filter(Boolean);

  const lines = [
    '== Papan kerja Works ==',
    `Branch ini: ${branch} @ ${head}`,
  ];
  if (dirty.length) {
    lines.push('PERINGATAN: ada perubahan belum di-commit di checkout ini:');
    lines.push(...dirty);
  }
  const memIssues = checkMemoryBloat();
  if (memIssues.length) {
    lines.push(`PERINGATAN MEMORI BENGKAK: ${memIssues.join(', ')} (pangkas atau pindahkan ke docs/contracts/)`);
  }
  const MAX_WORKTREES = 8;
  const MAX_ACTIVE = 8;
  const MAX_BODY_LINES = 6;
  const MAX_CHARS = 8000;

  lines.push('-- Worktree:');
  for (const wt of worktrees.slice(0, MAX_WORKTREES)) lines.push(`  ${wt}`);
  if (worktrees.length > MAX_WORKTREES) {
    lines.push(`  ... (+${worktrees.length - MAX_WORKTREES} worktree lainnya)`);
  }

  // Scan only HEAD and refs NOT yet merged into origin/main (avoids hundreds of ghost statuses from merged branches).
  const baseRef = git(repoDir, ['rev-parse', '--verify', 'origin/main']) ? 'origin/main' : 'HEAD';
  const unmergedRefs = git(
    repoDir,
    ['for-each-ref', '--no-merged', baseRef, '--format=%(refname)', 'refs/heads', 'refs/remotes/origin'],
    8000,
  )
    .split(/\r?\n/)
    .filter(Boolean);
  const logOut = git(
    repoDir,
    ['log', 'HEAD', ...unmergedRefs, '--diff-filter=AMR', '--name-only', '--format=C %H\t%D', '--', 'docs/status/'],
    10000,
  );
  const latestByFile = new Map();
  let curSha = '';
  let curRef = '';
  for (const rawLine of logOut.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('C ')) {
      const [shaPart, refPart = ''] = line.slice(2).split('\t');
      curSha = shaPart.trim();
      curRef = refPart.split(',')[0]?.replace(/^HEAD -> /, '').trim() || curSha.slice(0, 8);
    } else if (
      line.startsWith('docs/status/') &&
      line.endsWith('.md') &&
      line !== 'docs/status/README.md' &&
      !latestByFile.has(line)
    ) {
      latestByFile.set(line, { sha: curSha, ref: curRef });
    }
  }

  const entries = [...latestByFile.entries()];
  const specs = entries.map(([file, info]) => `${info.sha}:${file}`);
  const blobs = readBlobsBatch(repoDir, specs);

  lines.push('-- Alur kerja belum selesai (terbaru):');
  let activeCount = 0;
  let shownCount = 0;
  for (const [file, info] of entries) {
    const body = blobs.get(`${info.sha}:${file}`);
    if (!body) continue;
    if (/^- Status:\s*selesai/im.test(body)) continue;
    activeCount += 1;
    if (shownCount < MAX_ACTIVE) {
      shownCount += 1;
      lines.push(`--- ${basename(file, '.md')} (dari ${info.ref})`);
      lines.push(...body.split(/\r?\n/).slice(0, MAX_BODY_LINES));
    }
  }
  if (activeCount === 0) {
    lines.push('  (tidak ada berkas docs/status yang aktif)');
  } else if (activeCount > shownCount) {
    lines.push(`... (+${activeCount - shownCount} berkas status aktif lainnya)`);
  }
  lines.push(
    "Lanjutkan alur: baca berkas status lengkap (git show <ref>:docs/status/<slug>.md), lalu bahan yang ditunjuknya. Aturan: AGENTS.md & docs/contracts/git-ci-release.md.",
  );
  const joined = lines.join('\n');
  return joined.length > MAX_CHARS ? joined.slice(0, MAX_CHARS) + '\n... (dipotong)' : joined;
}

try {
  const raw = readStdin().trim();
  const payload = raw ? JSON.parse(raw) : {};
  const repoDir = resolveRepoDir(payload);
  const output = buildStatusBoard(repoDir);

  if (output) {
    process.stdout.write(
      JSON.stringify({
        injectSteps: [
          {
            systemMessage: {
              systemMessage: output,
            },
          },
        ],
      }) + '\n',
    );
  } else {
    process.stdout.write('{}\n');
  }
} catch {
  process.stdout.write('{}\n');
}
process.exit(0);
