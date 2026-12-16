import {BaseCommand} from '../../../base.js'
import {formatCategories} from '../../../lib/marketplace.js'

export default class CodeMarketplaceCategories extends BaseCommand {
  static description = `The marketplace by category: what there is, and what the project already uses

One row per category key (email, crm, database, …): the listings this host shows in it — Norbix built-ins, MCP servers and Composio toolkits — the project's enabled connections and its enabled functions in the current environment. The last line is the catalog size this host reports (totalListings); it changes with the host, so read it here rather than from any document. Next: \`code marketplace discover --category <key>\`. --json prints the answer as it came.`

  static examples = [
    '<%= config.bin %> code marketplace categories',
    '<%= config.bin %> code marketplace categories --json',
  ]

  async run(): Promise<unknown> {
    const {flags} = await this.parse(CodeMarketplaceCategories)
    const client = this.client(flags)

    const res = await client.hub.code.getMarketplaceCategories({})

    this.print(formatCategories(res))
    return res
  }
}
