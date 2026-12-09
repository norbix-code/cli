import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {exportsApi, renderExports} from '../../lib/exports.js'

export default class DbExports extends BaseCommand {
  static description = `List the export runs of a collection, newest first

Each run: id, status (Created, Processing, Completed, Failed), records
written, format. Start one with \`db export <collection>\`; read one (with a
fresh download link) with \`db exports get <collection> <id>\`.`

  static examples = [
    '<%= config.bin %> db exports orders',
    '<%= config.bin %> db exports orders --page-size 10 --json',
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
  }

  static flags = {
    'database-integration': Flags.string({description: 'Database integration ID (int_…); the default one of the environment when left out'}),
    'page-size': Flags.integer({min: 1, description: 'Runs per page'}),
    after: Flags.string({description: 'Cursor: fetch the page after this run (exp_…)', exclusive: ['before']}),
    before: Flags.string({description: 'Cursor: fetch the page before this run (exp_…)', exclusive: ['after']}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbExports)
    const client = this.client(flags)

    const res = await exportsApi(client).list({
      collectionName: args.collection,
      databaseIntegrationId: flags['database-integration'],
      pageSize: flags['page-size'],
      startingAfter: flags.after,
      endingBefore: flags.before,
    })

    if (!this.jsonEnabled()) this.log(renderExports(res?.result?.items ?? []))
    return res
  }
}
