import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'

import {Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {AGENT_FILES_VERSION, hasBlock, packVersionOf, planTarget, targetFile, versionOf, type PlannedFile, type Target} from '../../lib/agent-files.js'
import {bundledSkillPack, fetchSkillPack, type SkillPack} from '../../lib/skill-pack.js'
import {CliError, usageError} from '../../lib/cli-error.js'
import {EXIT} from '../../lib/exit-codes.js'

const TARGETS: Target[] = ['claude', 'agents', 'cursor']

export default class AiInit extends BaseCommand {
  static discoversHost = false

  static description = `Set up this project so a coding agent uses the norbix CLI correctly.

Writes, into the current folder:
  claude   .claude/skills/norbix/SKILL.md (a Claude Code skill), the Norbix
           area skills next to it (.claude/skills/norbix-schema-design/,
           norbix-email-templates/ … — the same skills the Norbix MCP server
           serves) and a short block in CLAUDE.md
  agents   the same block in AGENTS.md (Codex, OpenCode, Cursor and others
           read it)
  cursor   .cursor/rules/norbix.mdc
  all      all of the above

The files are short on purpose: \`norbix schema --json\` and \`--help\` are the
source of truth. An existing file is never overwritten without --force; a
block that is already present is left alone. --update brings the files already
here to this CLI's version (and its skill pack) and keeps the rest of the file.
--dry-run lists what would be written. The skills come from the copy in this
CLI; --from-hub reads the Hub's own (GET /v3/account/ai/skills, no sign-in).`

  static examples = [
    '<%= config.bin %> ai init',
    '<%= config.bin %> ai init --dry-run',
    '<%= config.bin %> ai init --target all',
    '<%= config.bin %> ai init --target agents --force',
    '<%= config.bin %> ai init --update',
    '<%= config.bin %> ai init --from-hub',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    target: Flags.string({
      char: 't',
      description: 'Which agent files to write',
      options: [...TARGETS, 'all'],
      default: 'claude',
    }),
    force: Flags.boolean({description: 'Overwrite an existing skill / rule file and rewrite an existing block', default: false}),
    update: Flags.boolean({description: 'Rewrite only the Norbix files and blocks already here, when they are older than this CLI', default: false, exclusive: ['force', 'target']}),
    dir: Flags.string({description: 'Project folder (default: current folder)'}),
    'from-hub': Flags.boolean({description: "Read the skills from the Hub (--host / profile) instead of this CLI's copy", default: false}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(AiInit)
    const root = resolve(flags.dir ?? process.cwd())
    const exists = (p: string) => existsSync(join(root, p))
    const read = (p: string) => readFileSync(join(root, p), 'utf8')
    const pack = flags['from-hub'] ? await this.hubPack(flags) : bundledSkillPack()
    const skill = '.claude/skills/norbix/SKILL.md'
    const stale = (t: Target) =>
      exists(targetFile(t)) &&
      hasBlock(read(targetFile(t))) &&
      (versionOf(read(targetFile(t))) < AGENT_FILES_VERSION || (t === 'claude' && exists(skill) && packVersionOf(read(skill)) !== pack.version))
    const targets: Target[] = flags.update ? TARGETS.filter((t) => stale(t)) : flags.target === 'all' ? TARGETS : [flags.target as Target]
    const planned = targets.flatMap((t) => planTarget(t, exists, read, flags.force || flags.update, pack))

    if (flags.update && planned.length === 0) {
      this.print(`Already on version ${AGENT_FILES_VERSION} with skill pack ${pack.version.slice(0, 19)}, or not set up here (run \`norbix ai init\`).`)
      return {dir: root, targets, files: []}
    }

    const refused = planned.filter((f) => {
      if (f.action === 'create' && exists(f.path) && !flags.force) return true
      if (f.action === 'append' && hasBlock(read(f.path))) return true
      return false
    })
    if (refused.length > 0) {
      throw usageError(
        `Already set up: ${refused.map((f) => f.path).join(', ')}.`,
        'Pass --force to rewrite the skill / rule file and the block, or --dry-run to see what would change.',
        'norbix ai init --help',
      )
    }

    const files = planned.map((f) => ({path: f.path, action: f.action, bytes: Buffer.byteLength(f.content)}))
    if (flags['dry-run']) {
      return this.dryRun({method: 'ai.init', request: {dir: root, targets, skillPack: pack.version, files}})
    }

    for (const f of planned) this.write(root, f)

    this.print(
      [
        ...files.map((f) => `${f.action === 'append' ? 'updated' : f.action === 'replace' ? 'replaced' : 'wrote'}  ${f.path}`),
        '',
        'Done. The agent now knows to build on Norbix, and to use `norbix` with --json, --dry-run first, and --yes only for destructive changes.',
        'Signing in: the agent runs `norbix login --no-browser --json` itself and shows you a link — open it, check the code, pick the roles it gets, press Allow; it finishes with `norbix login --wait`. Or sign in yourself with `norbix login`.',
        'CI and scripts: NORBIX_HOST + NORBIX_API_KEY + NORBIX_PROJECT_ID, or `norbix login --api-key ... [--host <host>] --profile <name>`.',
      ].join('\n'),
    )
    return {dir: root, targets, skillPack: pack.version, files}
  }

  /** The Hub's pack; refused (exit 7) when the Hub has none or answers a broken one — never a silent fallback. */
  private async hubPack(flags: Record<string, unknown>): Promise<SkillPack> {
    const global = flags as Parameters<typeof this.resolveContext>[0]
    // ai init skips discovery (it works offline); --from-hub needs the Hub behind --host / the profile.
    try {
      await this.prepareHost(global)
    } catch {
      // Unreachable host: the fetch below fails and says so.
    }

    const {hubUrl} = this.resolveContext(global)
    const pack = await fetchSkillPack(hubUrl)
    if (pack) return pack
    throw new CliError({
      exit: EXIT.NETWORK,
      code: 'SKILL_PACK_UNAVAILABLE',
      message: `Could not read the skill pack from ${hubUrl}/v3/account/ai/skills.`,
      hint: 'That Norbix may not serve it yet: run `norbix ai init` without --from-hub to use the skills in this CLI.',
    })
  }

  private write(root: string, f: PlannedFile): void {
    const full = join(root, f.path)
    mkdirSync(dirname(full), {recursive: true})
    writeFileSync(full, f.content)
  }
}
