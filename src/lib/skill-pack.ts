/**
 * The Norbix skill pack (gateway docs/tasks/mcp-skill-pack-clients.md): the nine skills the Hub MCP
 * server serves, with the same files and digests. `norbix ai init` writes the area skills
 * (`norbix-schema-design`, `norbix-email-templates` …) next to the CLI's own `norbix` skill.
 *
 * The copy in this CLI (src/generated/skill-pack.json, refreshed with `npm run sync-skills`) is used
 * by default, so `ai init` works offline and before sign-in; `--from-hub` reads the Hub's own pack
 * (GET /v3/account/ai/skills, anonymous) instead.
 *
 * No oclif import.
 */
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

export interface SkillPackFile {
  path: string
  uri: string
  digest: string
  size: number
  mimeType: string
  text: string
}

export interface SkillPackSkill {
  name: string
  description: string
  uri: string
  files: SkillPackFile[]
}

export interface SkillPack {
  version: string
  skills: SkillPackSkill[]
  namingRule: string
  reportIssueRule: string
}

/** The pack's own router skill: the CLI writes its own `norbix` skill instead (it speaks of MCP tools). */
export const ROUTER_SKILL = 'norbix'

/** The Hub route of the pack. */
export const SKILL_PACK_ROUTE = '/v3/account/ai/skills'

let cached: SkillPack | undefined

/** The copy of the pack shipped with this CLI. */
export function bundledSkillPack(): SkillPack {
  cached ??= JSON.parse(readFileSync(new URL('../generated/skill-pack.json', import.meta.url), 'utf8')) as SkillPack
  return cached
}

const sha256 = (text: string) => `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`

/**
 * A pack is used only when it is whole: every file's text has the digest it claims, every path stays
 * inside its skill folder, and the rules are there. Anything else → null.
 */
export function checkSkillPack(value: unknown): SkillPack | null {
  const pack = value as Partial<SkillPack> | null
  if (!pack || typeof pack.version !== 'string' || !Array.isArray(pack.skills) || pack.skills.length === 0) return null
  if (typeof pack.namingRule !== 'string' || typeof pack.reportIssueRule !== 'string') return null
  for (const skill of pack.skills) {
    if (!skill || typeof skill.name !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(skill.name)) return null
    if (!Array.isArray(skill.files) || skill.files.length === 0) return null
    for (const f of skill.files) {
      if (typeof f?.text !== 'string' || typeof f.path !== 'string') return null
      if (f.path.startsWith('/') || f.path.includes('\\') || f.path.split('/').includes('..')) return null
      if (sha256(f.text) !== f.digest) return null
    }
  }

  return pack as SkillPack
}

/** Reads the pack from a Hub (base address, with or without a version segment); null when it cannot. */
export async function fetchSkillPack(hubUrl: string, options: {fetch?: typeof fetch; timeoutMs?: number} = {}): Promise<SkillPack | null> {
  const base = hubUrl.replace(/\/+$/, '').replace(/\/v\d+$/, '')
  try {
    const res = await (options.fetch ?? fetch)(`${base}${SKILL_PACK_ROUTE}`, {
      headers: {accept: 'application/json'},
      signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
    })
    if (!res.ok) return null
    return checkSkillPack(await res.json())
  } catch {
    return null
  }
}

/** The area skills: every skill but the router. */
export function areaSkills(pack: SkillPack): SkillPackSkill[] {
  return pack.skills.filter((s) => s.name !== ROUTER_SKILL)
}
