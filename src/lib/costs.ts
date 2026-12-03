/**
 * `account costs`: the Current month costs page of Cloud as plain text
 * (gateway GET /{version}/account/costs/current-month, review batch 5 item 23).
 * Sections in the page's order; an empty section is left out.
 */

/** These routes are not in the published SDK yet: the commands send them through the module transport. */
export const CURRENT_MONTH_COSTS_PATH = '/{version}/account/costs/current-month'
export const EMAIL_PREFERENCES_PATH = '/{version}/account/me/email-preferences'

/** The SDK transport of a module (same auth, env rule and retry as the SDK methods). */
export type Transport = {send: (call: Record<string, unknown>) => Promise<unknown>}

interface RegionRef {
  code?: string
  name?: string
}

interface Database {
  projectName?: string
  env?: string
  integrationName?: string
}

interface Cluster {
  displayName?: string
  region?: RegionRef
  tierCode?: string
  databaseCount?: number
  thisMonthCents?: number | null
  databases?: Database[]
}

export interface CurrentMonthCosts {
  period?: string
  plan?: {
    bundle?: string | null
    billingPeriod?: string | null
    isTrial?: boolean
    renewsOn?: string | null
    enabledProjects?: number
    projectCap?: number
    includedRegions?: number | null
    regions?: RegionRef[]
  }
  extraUsage?: {totalCents?: number; waived?: string | null; lines?: Array<{name?: string; cents?: number}>} | null
  clusters?: Cluster[]
  addOns?: Array<{name?: string; quantity?: number}>
  otherRegions?: Array<{region?: RegionRef; projectCount?: number; clusters?: Cluster[]}>
}

/** 2143 → "$21.43" (the gateway sends whole cents). */
export function money(cents: number): string {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`
}

const regionName = (region?: RegionRef) => region?.name || region?.code || ''
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function clusterLines(cluster: Cluster, indent: string): string[] {
  const count = cluster.databaseCount ?? cluster.databases?.length ?? 0
  const cost = typeof cluster.thisMonthCents === 'number' ? ` — ${money(cluster.thisMonthCents)} this month` : ''
  const head = `${indent}${cluster.displayName ?? 'Cluster'} (${cluster.tierCode ?? '?'}, ${regionName(cluster.region)}) — ${plural(count, 'database', 'databases')}${cost}`
  const databases = (cluster.databases ?? []).map(
    (d) => `${indent}  · ${d.projectName ?? ''} · ${d.env ?? ''}${d.integrationName ? ` (${d.integrationName})` : ''}`,
  )
  return [head, ...databases]
}

/** The answer as the page reads: plan, extra usage, clusters (databases under each), add-ons, other regions. */
export function renderCosts(costs: CurrentMonthCosts): string {
  const out: string[] = []
  const plan = costs.plan ?? {}
  const name = plan.bundle ? `${plan.bundle}${plan.billingPeriod ? ` (${plan.billingPeriod})` : ''}` : 'No plan'
  out.push(`Current month costs — ${costs.period ?? ''}`, '', `Plan: ${name}${plan.isTrial ? ' — trial' : ''}`)
  out.push(`  Projects: ${plan.enabledProjects ?? 0} of ${plan.projectCap ?? 0}`)
  if (plan.regions?.length) {
    const limit =
      typeof plan.includedRegions === 'number' ? ` (the plan includes ${plural(plan.includedRegions, 'region', 'regions')})` : ''
    out.push(`  Regions: ${plan.regions.map(regionName).join(', ')}${limit}`)
  }

  if (plan.renewsOn) out.push(`  ${plan.isTrial ? 'Trial ends' : 'Renews'}: ${plan.renewsOn.slice(0, 10)}`)

  if (costs.extraUsage) {
    const waived = costs.extraUsage.waived ? ` — not billed (${costs.extraUsage.waived})` : ''
    out.push('', `Extra usage: ${money(costs.extraUsage.totalCents ?? 0)}${waived}`)
    for (const line of costs.extraUsage.lines ?? []) out.push(`  ${line.name ?? ''}: ${money(line.cents ?? 0)}`)
  }

  if (costs.clusters?.length) {
    out.push('', 'Database clusters:')
    for (const cluster of costs.clusters) out.push(...clusterLines(cluster, '  '))
  }

  if (costs.addOns?.length) {
    out.push('', 'Add-ons:')
    for (const addOn of costs.addOns) out.push(`  ${addOn.name ?? ''}: ${addOn.quantity ?? 0}`)
  }

  if (costs.otherRegions?.length) {
    out.push('', 'Other regions:')
    for (const region of costs.otherRegions) {
      out.push(`  ${regionName(region.region)} — ${plural(region.projectCount ?? 0, 'project', 'projects')}`)
      for (const cluster of region.clusters ?? []) out.push(...clusterLines(cluster, '    '))
    }
  }

  return out.join('\n')
}

export interface EmailPreferences {
  gettingStartedTips?: boolean
  newsAndOffers?: boolean
  alwaysSent?: string[]
}

/** Your own Norbix e-mail switches and the e-mails that are always sent. */
export function renderEmailPreferences(prefs: EmailPreferences): string {
  const onOff = (v?: boolean) => (v === false ? 'off' : 'on')
  return [
    `Getting started tips: ${onOff(prefs.gettingStartedTips)}`,
    `News and offers: ${onOff(prefs.newsAndOffers)}`,
    ...(prefs.alwaysSent?.length ? ['Always sent:', ...prefs.alwaysSent.map((name) => `  · ${name}`)] : []),
  ].join('\n')
}
