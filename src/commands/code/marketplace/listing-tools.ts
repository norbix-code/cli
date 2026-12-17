import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'

interface ListingTool {
  key?: string
  name?: string
  description?: string
  readOnly?: boolean
}

export default class CodeMarketplaceListingTools extends BaseCommand {
  static description = `List what a marketplace listing can run, before any connection exists

The tools of one listing (ml_…): a Composio toolkit's tools, or another listing's functions — one per line as its key, name, "read-only" when it only reads, and its one-line description. Sorted by key. A Composio toolkit can have hundreds: --prefix keeps the ones whose key or name starts with it (any case), --page-size sets the page (1-100, default 25) and --starting-after <last key> fetches the next one; when there is more, the output ends with that command and the total. No connection, no Composio key and no call to Composio are needed: the host reads the tool list it ships with. --json prints the answer as it came (tools, total, hasMore).`

  static examples = [
    '<%= config.bin %> code marketplace listing-tools ml_composio_gmail_v1',
    '<%= config.bin %> code marketplace listing-tools ml_composio_gmail_v1 --prefix GMAIL_FETCH',
    '<%= config.bin %> code marketplace listing-tools ml_composio_gmail_v1 --page-size 50 --starting-after GMAIL_CREATE_LABEL',
    '<%= config.bin %> code marketplace listing-tools ml_norbix_database_v1 --json',
  ]

  static args = {
    listingViewId: Args.string({required: true, description: 'Listing ID (ml_…), from code marketplace listings'}),
  }

  static flags = {
    prefix: Flags.string({description: 'Only tools whose key or name starts with this (any case)'}),
    'page-size': Flags.integer({description: 'Tools per page, 1-100 (default 25)', min: 1, max: 100}),
    'starting-after': Flags.string({description: 'The last tool key of the previous page', aliases: ['after']}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(CodeMarketplaceListingTools)
    const client = this.client(flags)

    const res = await client.hub.code.getMarketplaceListingTools({
      listingViewId: args.listingViewId,
      prefix: flags.prefix,
      pageSize: flags['page-size'],
      startingAfter: flags['starting-after'],
    })

    const answer = res as {tools?: ListingTool[]; total?: number; hasMore?: boolean}
    const tools = answer.tools ?? []
    const lines = tools.length
      ? tools.map((t) =>
          [t.key ?? '', t.name ?? '', t.readOnly ? 'read-only' : '', t.description ?? ''].filter(Boolean).join(' — '),
        )
      : [flags.prefix ? `No tool of the listing starts with "${flags.prefix}".` : 'The listing has no tools.']
    const last = tools.at(-1)?.key
    if (answer.hasMore && last) {
      const more = [`norbix code marketplace listing-tools ${args.listingViewId}`]
      if (flags.prefix) more.push(`--prefix ${flags.prefix}`)
      if (flags['page-size']) more.push(`--page-size ${flags['page-size']}`)
      more.push(`--starting-after ${last}`)
      lines.push('', `${answer.total ?? tools.length} in all. More: ${more.join(' ')}`)
    }
    this.print(lines.join('\n'))
    return res
  }
}
