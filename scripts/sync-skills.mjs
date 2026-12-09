#!/usr/bin/env node
/**
 * Refresh the bundled skill pack (src/generated/skill-pack.json) — the copy `norbix ai init` writes; the
 * Hub serves the same at /v3/account/ai/skills (`ai init --from-hub`).
 *
 *   npm run sync-skills                       from https://hub.norbix.ai
 *   npm run sync-skills -- https://hub.norbix.io
 *   npm run sync-skills -- ./skill-pack.json  from a file (the gateway test
 *                                             Skill_Pack_Dump_For_The_Npm_Server_And_The_Cli writes one)
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const source = process.argv[2] ?? 'https://hub.norbix.ai';
const target = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'generated', 'skill-pack.json');

const pack = /^https?:\/\//.test(source)
  ? await (await fetch(`${source.replace(/\/+$/, '').replace(/\/v\d+$/, '')}/v3/account/ai/skills`)).json()
  : JSON.parse(fs.readFileSync(source, 'utf8'));

const sha = (t) => `sha256:${createHash('sha256').update(t, 'utf8').digest('hex')}`;
const bad = [];
for (const s of pack.skills ?? []) for (const f of s.files ?? []) if (sha(f.text) !== f.digest) bad.push(f.uri);
if (!pack.version || !pack.skills?.length || !pack.namingRule || !pack.reportIssueRule || bad.length) {
  console.error(`Not a whole skill pack from ${source}${bad.length ? `: digests differ for ${bad.join(', ')}` : ''}.`);
  process.exit(1);
}
const { version, skills, namingRule, reportIssueRule } = pack;
fs.writeFileSync(target, JSON.stringify({ version, skills, namingRule, reportIssueRule }, null, 2) + '\n');
console.log(`Wrote ${skills.length} skills, ${version}, to ${path.relative(process.cwd(), target)}.`);
