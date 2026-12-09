import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import {beforeEach, describe, expect, it} from 'vitest'

import {AGENT_FILES_VERSION, claudeSkill, packVersionOf, recipeBlock} from '../src/lib/agent-files.js'
import {areaSkills, bundledSkillPack} from '../src/lib/skill-pack.js'
import {seedDefaultHost} from '../test/seed.js'
import {cli, makeHome, parseSingleJson} from './_cli.js'

const home = makeHome(1)

/** The area skills of the pack, as `ai init` writes them next to the norbix skill. */
const AREA_FILES = areaSkills(bundledSkillPack()).flatMap((sk) => sk.files.map((f) => `.claude/skills/${sk.name}/${f.path}`))
const CLAUDE_FILES = ['.claude/skills/norbix/SKILL.md', ...AREA_FILES, 'CLAUDE.md']
let project: string

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'norbix-ai-init-'))
})

interface Report {
  dryRun?: boolean
  method?: string
  request?: {files: Array<{path: string; action: string}>}
  files?: Array<{path: string; action: string}>
}

describe('norbix ai init', () => {
  it('--dry-run lists the files and writes nothing', async () => {
    const r = await cli(home, ['ai', 'init', '--dry-run', '--dir', project, '--json'])
    expect(r.code).toBe(0)
    const doc = parseSingleJson(r.stdout) as Report
    expect(doc.dryRun).toBe(true)
    expect(doc.request?.files.map((f) => `${f.action} ${f.path}`)).toEqual(CLAUDE_FILES.map((f) => `create ${f}`))
    expect(existsSync(join(project, '.claude'))).toBe(false)
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(false)
  })

  it('writes the skill and the CLAUDE.md block, then refuses a second run without --force', async () => {
    const first = await cli(home, ['ai', 'init', '--dir', project, '--json'])
    expect(first.code).toBe(0)
    expect((parseSingleJson(first.stdout) as Report).files?.map((f) => f.path)).toEqual(CLAUDE_FILES)

    const skill = readFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'utf8')
    expect(skill).toMatch(/^---\nname: norbix\ndescription: Use before you design a feature or pick a library/)
    expect(skill).toContain('norbix schema --json')
    expect(skill).toContain('--dry-run')
    const claude = readFileSync(join(project, 'CLAUDE.md'), 'utf8')
    expect(claude).toContain('<!-- norbix-cli:start -->')
    expect(claude.split('\n').filter((l) => l.trim()).length).toBeLessThanOrEqual(34)

    const second = await cli(home, ['ai', 'init', '--dir', project, '--json'])
    expect(second.code).toBe(2)
    const err = (parseSingleJson(second.stdout) as {error: {message: string; hint: string}}).error
    expect(err.message).toMatch(/Already set up/)
    expect(err.hint).toMatch(/--force/)
  })

  it('appends the block to an existing CLAUDE.md without touching the rest', async () => {
    writeFileSync(join(project, 'CLAUDE.md'), '# My project\n\nKeep this.\n')
    const r = await cli(home, ['ai', 'init', '--dir', project, '--json'])
    expect(r.code).toBe(0)
    expect((parseSingleJson(r.stdout) as Report).files?.find((f) => f.path === 'CLAUDE.md')?.action).toBe('append')
    const claude = readFileSync(join(project, 'CLAUDE.md'), 'utf8')
    expect(claude.startsWith('# My project\n\nKeep this.\n')).toBe(true)
    expect(claude).toContain('<!-- norbix-cli:end -->')
  })

  it('--force rewrites the skill and replaces the block in place', async () => {
    await cli(home, ['ai', 'init', '--dir', project])
    writeFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'stale')
    const claude = readFileSync(join(project, 'CLAUDE.md'), 'utf8')
    writeFileSync(join(project, 'CLAUDE.md'), `# Top\n\n${claude}\n# Bottom\n`)

    const r = await cli(home, ['ai', 'init', '--dir', project, '--force', '--json'])
    expect(r.code).toBe(0)
    expect(readFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'utf8')).not.toBe('stale')
    const after = readFileSync(join(project, 'CLAUDE.md'), 'utf8')
    expect(after.startsWith('# Top\n')).toBe(true)
    expect(after.endsWith('# Bottom\n')).toBe(true)
    expect(after.split('<!-- norbix-cli:start -->').length).toBe(2)
  })

  it('--target all writes AGENTS.md and the Cursor rule too', async () => {
    const r = await cli(home, ['ai', 'init', '--target', 'all', '--dir', project, '--json'])
    expect(r.code).toBe(0)
    expect((parseSingleJson(r.stdout) as Report).files?.map((f) => f.path)).toEqual([
      ...CLAUDE_FILES,
      'AGENTS.md',
      '.cursor/rules/norbix.mdc',
    ])
    expect(readFileSync(join(project, '.cursor/rules/norbix.mdc'), 'utf8')).toMatch(/^---\ndescription: /)
  })

  it('the block and the skill carry the rules: two-step browser sign-in approved by the user, --json, --dry-run first, no secrets', async () => {
    const r = await cli(home, ['ai', 'init', '--target', 'all', '--dir', project])
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('Signing in: the agent runs `norbix login --no-browser --json` itself and shows you a link')

    const block = readFileSync(join(project, 'AGENTS.md'), 'utf8')
    const bullets = block.split('\n').filter((l) => l.startsWith('- '))
    expect(bullets.map((l) => l.slice(0, 40))).toEqual([
      '- Start with `norbix whoami --json`. `"a',
      '- Pass `--json` to every command whose o',
      '- Project context (your projects, enviro',
      '- Discover, do not guess: `norbix schema',
      '- Before any change, run it with `--dry-',
      '- Designing a database schema? Run `norb',
      '- Environments: build in the lowest one ',
      '- Never print, paste or ask for API keys',
      '- Branch on the exit code: 0 ok · 2 usag',
      '- Full contract: `docs/agent-contract.md',
    ])
    expect(bullets[0]).toContain('run `norbix login --no-browser --json`, show the user the `verificationUriComplete` link and the `userCode`')
    expect(bullets[0]).toContain('pick the roles you get')
    expect(bullets[0]).toContain('Account → AI service users')
    expect(bullets[4]).toContain('show the user the request')
    // ux-fixes item 13: the schema design rules reach the agent.
    expect(bullets[5]).toContain('`norbix db schema rules`')
    expect(bullets[5]).toContain('language / currency / country and every list people pick from are taxonomy pickers')
    expect(block).not.toMatch(/norbix login --api-key|nbk_/)
    expect(block.split('\n').filter((l) => l.trim()).length).toBeLessThanOrEqual(34)

    const skill = readFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'utf8')
    expect(skill).toContain('## Secrets\n\nNever print, echo, paste or ask for API keys, passwords or tokens')
    expect(skill).toContain('Designing a database schema? Run `norbix db schema rules` first')
    expect(skill).toContain('`"auth": "none"` (or exit 4 from any other command) means not signed in: sign in in two steps (your shell commands time out; the code lives 10 minutes):')
    expect(skill).toContain('Show the user the link and the code: they open it, check the code, pick the roles you get, and press Allow. Never open the link yourself.')
    expect(skill).toContain('`norbix <command> ... --dry-run --json` prints the exact request and sends nothing — show it to the user.')
    expect(skill).not.toMatch(/--api-key|nbk_/)
    // Owner round 2026-11-05 (items 73 + 78): the skill carries the build checklist and two tiny
    // examples (~30 lines), so its budget grew from 75; the short block only points at it.
    // Review batch 3: one more checklist line (a new schema comes with its form and list columns).
    // 2026-11-24: one more checklist line (workflow steps: built-in first, then an existing function).
    // Review batch 4: one more build-contract line (the naming rule).
    // 2026-12-02 (sup_5mQE): one more checklist line (social sign-in: start on the project host, native = system browser + mode + PKCE).
    // MCP phase 6: the pack version line and the list of the eight area skills with how to run what they name (~14 lines).
    expect(skill.split('\n').length).toBeLessThanOrEqual(125)
    expect(skill).toContain('Social sign-in (Google, Apple, …): the button opens `auth.socialSignIn[].startUrl`')
    expect(skill).toContain('Workflow steps: built-in first, then an existing function, then your own.')
    expect(skill).toContain('a function that does what a built-in step does')
    expect(skill).toContain('## Build checklist')
    expect(skill).toContain('`@Model.Nbf.RenderProjectLogo("logo")`')
    expect(skill).toContain('{"source":"user","displayField":"displayName","multiple":false}')
    expect(skill).toContain('"meta":{"translateOptions":{"translatable":true}}')
    expect(skill).toContain('Never build your own users, sessions or auth tables')
    expect(bullets[2]).toContain('Follow its **Build checklist**')

    expect(readFileSync(join(project, '.cursor/rules/norbix.mdc'), 'utf8')).toContain(bullets[4])
  })

  it('the block and the skill say what to build on, before the CLI rules', () => {
    for (const text of [recipeBlock(), claudeSkill()]) {
      expect(text).toContain('## Build on Norbix')
      expect(text).toContain('| recurring work | Scheduler')
      expect(text).toContain('App code uses an official Norbix SDK')
      expect(text).toContain('`norbix ai check`')
      expect(text.indexOf('## Build on Norbix')).toBeLessThan(text.indexOf('`norbix whoami --json`'))
    }
  })

  it('--update rewrites an old block and skill in place, then has nothing to do', async () => {
    await cli(home, ['ai', 'init', '--dir', project])
    const old = readFileSync(join(project, 'CLAUDE.md'), 'utf8').replace(`<!-- norbix-cli:version ${AGENT_FILES_VERSION} -->\n`, '').replace('## Build on Norbix', '## Old text')
    writeFileSync(join(project, 'CLAUDE.md'), `# Mine\n\n${old}`)
    writeFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'stale')

    const r = await cli(home, ['ai', 'init', '--update', '--dir', project, '--json'])
    expect(r.code).toBe(0)
    expect((parseSingleJson(r.stdout) as Report).files?.map((f) => f.path)).toEqual(CLAUDE_FILES)
    const after = readFileSync(join(project, 'CLAUDE.md'), 'utf8')
    expect(after.startsWith('# Mine\n')).toBe(true)
    expect(after).toContain('## Build on Norbix')
    expect(after).not.toContain('## Old text')
    expect(readFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'utf8')).not.toBe('stale')

    const again = await cli(home, ['ai', 'init', '--update', '--dir', project, '--json'])
    expect((parseSingleJson(again.stdout) as Report).files).toEqual([])
  })

  it('--update in a folder that was never set up writes nothing', async () => {
    const r = await cli(home, ['ai', 'init', '--update', '--dir', project, '--json'])
    expect(r.code).toBe(0)
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(false)
  })

  it('rejects an unknown target with exit 2', async () => {
    const r = await cli(home, ['ai', 'init', '--target', 'emacs', '--dir', project, '--json'])
    expect(r.code).toBe(2)
  })
})

describe('the agent rules: sign in in two steps, CI with a key', () => {
  it('the block tells the agent to start the sign-in, show the link, and wait — never to hand login to the user only', () => {
    const block = recipeBlock()
    expect(block).toContain('`norbix login --no-browser --json`')
    expect(block).toContain('`norbix login --wait --json`')
    expect(block).toContain('`AUTHORIZATION_PENDING`')
    expect(block).toContain('`--host <their dashboard address>`')
    expect(block).toContain('`NORBIX_HOST` + `NORBIX_API_KEY` + `NORBIX_PROJECT_ID`')
    expect(block).not.toContain('Do not run it yourself')
  })

  it('the Claude skill has the same two steps and the exit codes that drive them', () => {
    const skill = claudeSkill()
    expect(skill).toContain('`norbix login --no-browser --json` → `{userCode, verificationUriComplete, expiresIn}`')
    expect(skill).toContain('Exit 4 `AUTHORIZATION_PENDING`: not approved yet, run it again.')
    expect(skill).toContain('`ACCESS_DENIED` or `EXPIRED_TOKEN`: start over with step one.')
    expect(skill).toContain('Context flags on every command: `--host`, `--profile`')
  })

  // Review batch 4: a browser may not open on the person's machine, so the agent shows the link itself.
  it('the block and the skill tell the agent to show the sign-in link in the chat', () => {
    const rule = 'When you run `norbix login` for the person, show them the sign-in link from its output in the chat — a browser may not open.'
    expect(recipeBlock()).toContain(rule)
    expect(claudeSkill()).toContain(rule)
  })
})

describe('the naming rule (review batch 4, D8)', () => {
  // The same words as gateway NorbixBuildContract.NamingRule and the MCP server's instructions.
  const NAMING_RULE =
    'Names: never put the project name or the environment (PROD, TEST, …) in a name — promotion copies names between environments. Collections and taxonomies are short plural snake_case nouns (`institutions`, `listing_categories`). Functions, workflows, triggers and templates are a few words of what they do (`send-invoice`, "Invoice paid").'

  it('the block and the skill carry it word for word, in the build contract', () => {
    for (const text of [recipeBlock(), claudeSkill()]) {
      expect(text).toContain(NAMING_RULE)
      expect(text.indexOf(NAMING_RULE)).toBeLessThan(text.indexOf('`norbix whoami --json`'))
    }
  })

  it('the agent files version went up for it (and again for the skill pack, MCP phase 6)', () => {
    expect(AGENT_FILES_VERSION).toBe(11)
    expect(recipeBlock()).toContain('<!-- norbix-cli:version 11 -->')
  })

  it('the build contract naming rule is the skill pack rule, word for word', () => {
    expect(bundledSkillPack().namingRule).toBe(NAMING_RULE)
  })
})

describe('the payments row (owner 2026-12-06)', () => {
  // An agent read "payments | Payments" as web checkout only and proposed RevenueCat for a $5/month app
  // subscription. The same words as the gateway NorbixBuildContract payments row.
  it('names App Store and Google Play purchases, the user id on the purchase and the role a trigger sets', () => {
    for (const text of [recipeBlock(), claudeSkill()]) {
      expect(text).toContain('| payments, incl. App Store / Google Play in-app purchases and subscriptions | Payments: Apple In-App and Google In-App integrations')
      expect(text).toContain('StoreKit appAccountToken, Play obfuscatedAccountId')
      expect(text).toContain("A payment trigger changes the buyer's roles (Norbix Membership marketplace function); the app checks the role")
      expect(text).toContain('| direct Stripe SDK, RevenueCat or your own receipt-check server |')
    }
  })
})

describe('the skill pack (MCP phase 6)', () => {
  it('writes the area skills byte for byte, lists them in the norbix skill, and stamps the pack version', async () => {
    const r = await cli(home, ['ai', 'init', '--dir', project, '--json'])
    expect(r.code).toBe(0)
    expect((parseSingleJson(r.stdout) as {skillPack: string}).skillPack).toBe(bundledSkillPack().version)
    const differ = areaSkills(bundledSkillPack()).flatMap((sk) =>
      sk.files.filter((f) => readFileSync(join(project, `.claude/skills/${sk.name}/${f.path}`), 'utf8') !== f.text).map((f) => f.uri),
    )
    expect(differ).toEqual([])
    const skill = readFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'utf8')
    expect(packVersionOf(skill)).toBe(bundledSkillPack().version)
    for (const sk of areaSkills(bundledSkillPack())) expect(skill).toContain(`- \`${sk.name}\` — `)
    expect(skill).toContain('norbix ai tool call <name>')
    expect(existsSync(join(project, '.claude/skills/norbix/references'))).toBe(false)
  })

  it('--update rewrites the skills when only the pack changed', async () => {
    await cli(home, ['ai', 'init', '--dir', project])
    const path = join(project, '.claude/skills/norbix/SKILL.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace(/<!-- norbix-cli:pack \S+ -->/, '<!-- norbix-cli:pack sha256:old -->'))
    const r = await cli(home, ['ai', 'init', '--update', '--dir', project, '--json'])
    expect((parseSingleJson(r.stdout) as Report).files?.map((f) => f.path)).toEqual(CLAUDE_FILES)
    expect(packVersionOf(readFileSync(path, 'utf8'))).toBe(bundledSkillPack().version)
  })

  it('--from-hub refuses with exit 7 when the Hub serves no pack, and writes nothing', async () => {
    const r = await cli(home, ['ai', 'init', '--from-hub', '--host', 'http://127.0.0.1:9', '--dir', project, '--json'])
    expect(r.code).toBe(7)
    expect((parseSingleJson(r.stdout) as {error: {code: string}}).error.code).toBe('SKILL_PACK_UNAVAILABLE')
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(false)
  })
})

describe('the signed-out signal the agent rules name', () => {
  it('whoami --json says "auth": "none" and exits 0 when signed out; a real command exits 4', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'norbix-signed-out-'))
    seedDefaultHost(empty)
    const who = await cli(empty, ['whoami', '--json'])
    expect(who.code).toBe(0)
    expect((parseSingleJson(who.stdout) as {auth: string}).auth).toBe('none')
    expect(recipeBlock()).toContain('`"auth": "none"` there (or exit code 4 from any other command) means not signed in.')

    const find = await cli(empty, ['db', 'find', 'books', '--project', 'p1', '--region', 'nb-eu-germany', '--json'])
    expect(find.code).toBe(4)
    expect((parseSingleJson(find.stdout) as {error: {code: string}}).error.code).toBe('UNAUTHENTICATED')
  })
})

describe('norbix --version', () => {
  it('prints the oclif-style user agent', async () => {
    const r = await cli(home, ['--version'])
    expect(r.code).toBe(0)
    expect(r.stdout).toMatch(/^@norbix\.ai\/cli\/\d+\.\d+\.\d+ \w+-\w+ node-v\d+/)
  })
  // Promotion phase 2: an agent asked to "set up PROD like TEST" promotes — preview first,
  // then --yes after the user agreed, rollback as the anchor — and never builds PROD by hand.
  it('the block and the skill say: build in TEST, preview the promotion, promote, roll back — never build PROD by hand', async () => {
    const r = await cli(home, ['ai', 'init', '--target', 'all', '--dir', project])
    expect(r.code).toBe(0)

    const block = readFileSync(join(project, 'AGENTS.md'), 'utf8')
    const env = block.split('\n').find((l) => l.startsWith('- Environments:'))!
    expect(env).toContain('never in PROD by hand')
    expect(env).toContain('`norbix env promote --from TEST --to PROD --json` (a preview, changes nothing)')
    expect(env).toContain('the same command with `--yes`')
    expect(env).toContain('`norbix env rollback --to PROD --version <fromVersion>`')
    expect(readFileSync(join(project, 'CLAUDE.md'), 'utf8')).toContain(env)

    const skill = readFileSync(join(project, '.claude/skills/norbix/SKILL.md'), 'utf8')
    expect(skill).toMatch(/^description: .*moving TEST to PROD \(promotion\)/m)
    const section = skill.slice(skill.indexOf('## Environments'), skill.indexOf('## Secrets'))
    expect(section).toContain('never build PROD by hand')
    expect(section).toContain('2. Preview: `norbix env promote --from TEST --to PROD --json` — the default is a preview, nothing changes.')
    expect(section).toContain('3. Promote, only after the user agreed: the same command with `--yes`.')
    expect(section).toContain('`norbix env rollback --to PROD --version <fromVersion>`')
    expect(section).toContain('Note: PROD is promoted from TEST')
  })
})
