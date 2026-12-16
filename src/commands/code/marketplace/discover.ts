import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {usageError} from '../../../lib/cli-error.js'
import {formatDiscovery} from '../../../lib/marketplace.js'

export default class CodeMarketplaceDiscover extends BaseCommand {
  static description = `What the project can use for one need, in three groups

Exactly one of --category (a key from \`code marketplace categories\`: email, database, crm, …) or --vendor (a vendor or toolkit key: gmail, hubspot, …). Over every source — Norbix built-ins, MCP servers, Composio toolkits — in the current environment:
  ready          functions already added: call them (functions invoke <func_…>)
  onConnection   tools of an enabled connection: add one (functions add --connection <int_…> --key <tool>)
  notConnected   listings to enable first (connections enable --listing <ml_…>); missing names what is still needed: ComposioKey (save one with \`code integration save --provider Composio\`), SignIn (a person signs in to the app), Validation (connections validate)
Each group pages apart, up to --page-size items (1-50, default 20); when there is more, the answer ends with the token for --starting-after. Discovery never calls Composio: it reads the tool lists this host has stored. --json prints the answer as it came.`

  static examples = [
    '<%= config.bin %> code marketplace discover --category email',
    '<%= config.bin %> code marketplace discover --vendor hubspot --json',
    '<%= config.bin %> code marketplace discover --category crm --page-size 10 --starting-after eyJyIjoiMTAifQ',
  ]

  static flags = {
    category: Flags.string({description: 'A category key (email, database, crm, …): see code marketplace categories'}),
    vendor: Flags.string({description: 'A vendor or toolkit key (gmail, hubspot, …), exact or a prefix'}),
    'page-size': Flags.integer({description: 'Items per group, 1-50 (default 20)', min: 1, max: 50}),
    'starting-after': Flags.string({description: 'The paging token the previous answer ended with', aliases: ['after']}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(CodeMarketplaceDiscover)
    if (Boolean(flags.category) === Boolean(flags.vendor)) {
      throw usageError(
        'Pass exactly one of --category or --vendor.',
        'e.g. `code marketplace discover --category email` or `code marketplace discover --vendor hubspot`; the keys come from `code marketplace categories`.',
      )
    }

    const client = this.client(flags)
    const res = await client.hub.code.discoverMarketplace({
      category: flags.category,
      vendor: flags.vendor,
      pageSize: flags['page-size'],
      startingAfter: flags['starting-after'],
    })

    this.print(formatDiscovery(res))
    return res
  }
}
