import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MAX_JSDELIVR_BYTES = 20 * 1024 * 1024;

function parseFlag(name) {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : '';
}

function expandGlobs(patternStr) {
  if (!patternStr.includes('*')) return fs.existsSync(patternStr) ? [patternStr] : [];
  const dir = path.dirname(patternStr);
  const ext = path.extname(patternStr);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => !ext || f.endsWith(ext))
    .map((f) => path.join(dir, f));
}

function assertBoundedSizes(files) {
  for (const f of files) {
    const size = fs.statSync(f).size;
    if (size > MAX_JSDELIVR_BYTES) {
      throw new Error(`Shard ${f} (${size} bytes) exceeds jsDelivr 20 MB limit!`);
    }
  }
}

function getOriginUrl() {
  try {
    const out = execFileSync('git', ['remote', 'get-url', 'origin'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

export function computeNextReleaseTag(existingTags = [], date = new Date()) {
  const prefix = `data-${date.getUTCFullYear()}.${String(date.getUTCMonth() + 1).padStart(2, '0')}.${String(date.getUTCDate()).padStart(2, '0')}-`;
  let maxSeq = 0;
  for (const tag of existingTags) {
    if (!tag.startsWith(prefix)) continue;
    const seq = Number(tag.slice(prefix.length));
    if (Number.isInteger(seq) && seq > maxSeq) maxSeq = seq;
  }
  return `${prefix}${maxSeq + 1}`;
}

function listExistingTags(originUrl) {
  if (!originUrl) return [];
  try {
    const raw = execFileSync('git', ['ls-remote', '--tags', '--refs', originUrl], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return raw
      .split('\n')
      .map((line) => line.split('refs/tags/')[1]?.trim() ?? '')
      .filter(Boolean);
  } catch {
    return [];
  }
}

function releaseExists(tag, repoArg) {
  try {
    execFileSync('gh', ['release', 'view', tag, ...repoArg], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function pushGhDataOrphan(files, extraManifest = null) {
  const workDir = fs.mkdtempSync('/tmp/vinylx-gh-data-');
  const originUrl = getOriginUrl();
  const cloneTarget = originUrl ?? '.';
  try {
    execFileSync('git', ['clone', '--depth', '1', '--branch', 'gh-data', cloneTarget, workDir], {
      stdio: 'ignore',
    });
  } catch {
    execFileSync('git', ['init', workDir], { stdio: 'ignore' });
    if (originUrl) {
      execFileSync('git', ['-C', workDir, 'remote', 'add', 'origin', originUrl], {
        stdio: 'ignore',
      });
    }
  }

  for (const f of files) {
    const dest = path.join(workDir, f);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f, dest);
  }
  if (extraManifest) {
    fs.writeFileSync(
      path.join(workDir, 'latest.json'),
      JSON.stringify(extraManifest, null, 2) + '\n',
      'utf8',
    );
  }

  // Keep gh-data pruned to a single orphan commit (C18 keepalive + zero history bloat)
  const env = { ...process.env, GIT_DIR: path.join(workDir, '.git'), GIT_WORK_TREE: workDir };
  execFileSync('git', ['checkout', '--orphan', 'gh-data-tmp'], { env });
  execFileSync('git', ['add', '-A'], { env });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=vinylx-bot',
      '-c',
      'user.email=bot@vinylx.local',
      'commit',
      '-m',
      `data: update ${new Date().toISOString()}`,
    ],
    { env },
  );
  execFileSync('git', ['branch', '-M', 'gh-data'], { env });
  if (process.env.GITHUB_ACTIONS === 'true') {
    execFileSync('git', ['push', 'origin', 'gh-data', '--force'], { env });
  }
  fs.rmSync(workDir, { recursive: true, force: true });
}

export function splitReleaseArtifacts(files = []) {
  const names = files.map((f) => path.basename(f));
  const popular = names.includes('popular.json') ? 'popular.json' : null;
  const analytics = names.filter((b) => b.endsWith('.parquet'));
  const shards = names.filter((b) => b !== 'popular.json' && !b.endsWith('.parquet'));
  return { shards, analytics, popular };
}

async function main() {
  const lane = parseFlag('lane');
  const pathsArg = parseFlag('paths');
  const files = pathsArg.split(',').flatMap(expandGlobs).filter((f) => fs.existsSync(f));
  assertBoundedSizes(files);

  if (lane === 'gh-data') {
    pushGhDataOrphan(files);
    console.log(`Published ${files.length} files to gh-data lane.`);
    return;
  }

  if (lane === 'release') {
    const originUrl = getOriginUrl();
    const tag = computeNextReleaseTag(listExistingTags(originUrl));
    const { shards, analytics, popular } = splitReleaseArtifacts(files);
    const manifest = {
      tag,
      generated_at: new Date().toISOString(),
      shards,
      analytics,
      popular,
    };
    const repoArg = process.env.GITHUB_REPOSITORY ? ['--repo', process.env.GITHUB_REPOSITORY] : [];
    if (process.env.GITHUB_ACTIONS === 'true' && process.env.GH_TOKEN && files.length > 0) {
      if (!releaseExists(tag, repoArg)) {
        execFileSync(
          'gh',
          [
            'release',
            'create',
            tag,
            ...files,
            ...repoArg,
            '--title',
            tag,
            '--notes',
            'Automated VinylX-AI data release',
          ],
          { stdio: 'inherit' },
        );
      }
    }
    pushGhDataOrphan([], manifest);
    console.log(`Prepared release manifest ${tag} (${files.length} shards).`);
    return;
  }

  throw new Error(`Unknown --lane=${lane}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
