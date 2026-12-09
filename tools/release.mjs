// Cuts a release: checks the tree, runs the tests, builds the UI and the
// packaged exe, zips the artefact the way the published releases are zipped,
// then tags and creates the GitHub release.
//
//   node tools/release.mjs            dry run - verifies, builds, prints the plan
//   node tools/release.mjs --publish  also tags and publishes
//   --skip-build / --skip-tests       shorten the dry run while editing this file
//
// The tag and the release are what drift apart when this is done by hand: a
// version can end up tagged but unpublished, or published without a tag. Both
// are created here from the same version string, so they cannot disagree.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)).replace(/[\\/]tools$/, '');
const args = process.argv.slice(2);
const publish = args.includes('--publish');
const skipBuild = args.includes('--skip-build');
const skipTests = args.includes('--skip-tests');

const run = (cmd, argv) => execFileSync(cmd, argv, { cwd: root, stdio: 'inherit' });
const capture = (cmd, argv) =>
  execFileSync(cmd, argv, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// Node refuses to spawn a .cmd shim without a shell, and a shell would split the
// arguments of the git and gh calls, so npm goes through cmd.exe on Windows only.
const runNpm = (argv) => {
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/c', 'npm', ...argv], { cwd: root, stdio: 'inherit' });
  } else {
    execFileSync('npm', argv, { cwd: root, stdio: 'inherit' });
  }
};

function fail(message) {
  console.error(`\nrelease: ${message}`);
  process.exit(1);
}

function step(message) {
  console.log(`\n== ${message}`);
}

const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const tag = `v${version}`;
const zipName = `Songframe-${version}-win64.zip`;
const zipPath = join(root, 'releases', zipName);

console.log(`Songframe ${version}  ->  ${tag}`);
if (!publish) console.log('dry run - nothing will be tagged or published');

// --- guards --------------------------------------------------------------
step('guards');

const versionFile = (await readFile(join(root, 'VERSION'), 'utf8')).trim();
if (versionFile !== version) fail(`VERSION says ${versionFile} but package.json says ${version}`);

const dirty = capture('git', ['status', '--porcelain']);
if (dirty) fail(`working tree is not clean:\n${dirty}`);

if (capture('git', ['tag', '-l', tag])) fail(`${tag} already exists locally`);
if (capture('git', ['ls-remote', '--tags', 'origin', tag])) fail(`${tag} already exists on origin`);

const [behind, ahead] = capture('git', ['rev-list', '--left-right', '--count', 'origin/main...HEAD'])
  .split(/\s+/)
  .map(Number);
if (ahead > 0) {
  // Publishing from an unpushed commit would leave the tag pointing at a commit
  // main does not have, so only a dry run is allowed to be ahead.
  if (publish) fail(`HEAD is ${ahead} commit(s) ahead of origin/main - push first so the tag points at a published commit`);
  console.log(`note: HEAD is ${ahead} commit(s) ahead of origin/main (fine for a dry run)`);
}
if (behind > 0) console.log(`note: ${behind} commit(s) behind origin/main`);

try {
  capture('gh', ['auth', 'status']);
} catch {
  fail(publish ? 'gh is not authenticated' : 'gh is not authenticated - needed for --publish');
}
const repo = capture('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']);
console.log(`clean tree, ${tag} free, repo ${repo}`);

// --- tests ---------------------------------------------------------------
if (skipTests) {
  step('tests skipped (--skip-tests)');
} else {
  step('typecheck');
  runNpm(['run', 'typecheck']);
  step('smoke');
  runNpm(['run', 'smoke']);
}

// --- build ---------------------------------------------------------------
if (skipBuild) {
  step('build skipped (--skip-build)');
} else {
  step('build the single file UI');
  run('node', ['build.mjs']);
  run('node', ['tools/pack-desktop.mjs']);

  step('package Songframe.exe');
  run('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, 'desktop', 'build_exe.ps1'), '-SkipUi']);

  step(`zip ${zipName}`);
  const stage = join(root, 'releases', `.stage-${version}`);
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  const shipped = [
    [join(root, 'desktop', 'dist', 'Songframe.exe'), 'Songframe.exe'],
    [join(root, 'dist', 'songframe.html'), 'songframe.html'],
    [join(root, 'README.md'), 'README.md'],
    [join(root, 'CHANGELOG.md'), 'CHANGELOG.md'],
    [join(root, 'VERSION'), 'VERSION'],
  ];
  for (const [from, name] of shipped) {
    execFileSync('powershell', [
      '-NoProfile', '-Command',
      `Copy-Item -LiteralPath '${from}' -Destination '${join(stage, name)}' -Force`,
    ]);
  }
  await mkdir(dirname(zipPath), { recursive: true });
  await rm(zipPath, { force: true });
  execFileSync('powershell', [
    '-NoProfile', '-Command',
    `Compress-Archive -Path '${join(stage, '*')}' -DestinationPath '${zipPath}' -CompressionLevel Optimal -Force`,
  ]);
  await rm(stage, { recursive: true, force: true });
  const { size } = await stat(zipPath);
  if (size < 1000000) fail(`${zipName} looks too small (${size} bytes)`);
  console.log(`${zipName}  ${(size / 1048576).toFixed(2)} MB`);
}

// --- release notes -------------------------------------------------------
// The changelog is the source of truth: take the section for this version.
step('release notes');
const changelog = await readFile(join(root, 'CHANGELOG.md'), 'utf8');
const heading = new RegExp(`^## ${version.replace(/\./g, '\\.')}\\b`, 'm');
const start = changelog.search(heading);
if (start === -1) fail(`CHANGELOG.md has no section for ${version}`);
const after = changelog.indexOf('\n## ', start + 1);
const section = changelog.slice(start, after === -1 ? undefined : after).trim();
const notesPath = join(root, 'releases', `.notes-${version}.md`);
await mkdir(dirname(notesPath), { recursive: true });
await writeFile(notesPath, `${section}\n`, 'utf8');
console.log(`notes: ${section.split('\n').length} lines from CHANGELOG.md`);

// --- publish -------------------------------------------------------------
// GitHub rejects a tag whose tagger email is a private address (GH007), so
// tag with the account's noreply identity rather than the local git config.
const identity = (() => {
  try {
    const login = capture('gh', ['api', 'user', '--jq', '.login']);
    const id = capture('gh', ['api', 'user', '--jq', '.id']);
    return { name: login, email: `${id}+${login}@users.noreply.github.com` };
  } catch {
    return { name: capture('git', ['config', 'user.name']), email: capture('git', ['config', 'user.email']) };
  }
})();

if (!publish) {
  step('plan');
  console.log(`  git tag -a ${tag} -m "Songframe Studio ${version}"`);
  console.log(`  git push origin ${tag}`);
  console.log(`  gh release create ${tag} --title "Songframe Studio ${version}" --notes-file ${notesPath} ${zipName}`);
  console.log('\ndry run complete - re-run with --publish to tag and publish');
  process.exit(0);
}

step(`tag ${tag}`);
run('git', ['-c', `user.name=${identity.name}`, '-c', `user.email=${identity.email}`, 'tag', '-a', tag, '-m', `Songframe Studio ${version}`]);
run('git', ['push', 'origin', tag]);

step('create the GitHub release');
run('gh', ['release', 'create', tag, '--title', `Songframe Studio ${version}`, '--notes-file', notesPath, '--verify-tag', zipPath]);
run('gh', ['release', 'edit', tag, '--latest']);
await rm(notesPath, { force: true });

console.log(`\nreleased ${tag}`);
