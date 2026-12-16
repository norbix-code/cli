import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../../../base.js'

interface CatalogFunction {
  functionKey?: string
  displayName?: string
  description?: string
}

export default class CodeMarketplaceConnectionsCatalog extends BaseCommand {
  static description = `List the functions a connection's listing offers

The function definitions of the connection's listing — what \`functions add --key\` takes — one per line as its key, display name and description. A Composio toolkit can offer hundreds of tools: --prefix keeps the ones whose key or name starts with it (any case), --page-size sets the page (1-500, default 500) and --starting-after <last function key> fetches the next one; when there is more, the output ends with that command. --json prints every definition in full (parameters, inputs, form kind) and hasMore.`

  static examples = [
    '<%= config.bin %> code marketplace connections catalog int_6rBACnEaxQ0x1jTiHtAuWV',
    '<%= config.bin %> code marketplace connections catalog int_6rBACnEaxQ0x1jTiHtAuWV --json',
    '<%= config.bin %> code marketplace connections catalog int_6rBACnEaxQ0x1jTiHtAuWV --prefix GMAIL_SEND',
    '<%= config.bin %> code marketplace connections catalog int_6rBACnEaxQ0x1jTiHtAuWV --page-size 50 --starting-after GMAIL_FETCH_EMAILS',
  ]

  static args = {
    id: Args.string({required: true, description: 'Connection ID (int_…)'}),
  }

  static flags = {
    prefix: Flags.string({description: 'Only functions whose key or name starts with this (any case)'}),
    'page-size': Flags.integer({description: 'Functions per page, 1-500 (default 500)', min: 1, max: 500}),
    'starting-after': Flags.string({description: 'The last function key of the previous page', aliases: ['after']}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(CodeMarketplaceConnectionsCatalog)
    const client = this.client(flags)

    const res = await client.hub.code.getMarketplaceFunctionCatalog({
      integrationViewId: args.id,
      prefix: flags.prefix,
      pageSize: flags['page-size'],
      startingAfter: flags['starting-after'],
    })

    const answer = res as {functions?: CatalogFunction[]; hasMore?: boolean}
    const functions = answer.functions ?? []
    const lines = functions.length
      ? functions.map((f) => [f.functionKey ?? '', f.displayName ?? '', f.description ?? ''].filter(Boolean).join(' — '))
      : [flags.prefix ? `No function of the listing starts with "${flags.prefix}".` : 'The listing offers no functions.']
    const last = functions.at(-1)?.functionKey
    if (answer.hasMore && last) {
      const more = [`norbix code marketplace connections catalog ${args.id}`]
      if (flags.prefix) more.push(`--prefix ${flags.prefix}`)
      if (flags['page-size']) more.push(`--page-size ${flags['page-size']}`)
      more.push(`--starting-after ${last}`)
      lines.push('', `More: ${more.join(' ')}`)
    }
    this.print(lines.join('\n'))
    return res
  }
}
