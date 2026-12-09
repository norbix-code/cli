import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {exportsApi, renderExport} from '../../../lib/exports.js'

export default class DbExportsGet extends BaseCommand {
  static description = `Show one export run

A Completed run carries a download link that works for 15 minutes (a plain
link, no sign-in needed); run this again for a fresh one.`

  static examples = ['<%= config.bin %> db exports get orders exp_4xQm2Rk7TzVbN1cLp9WsAe']

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
    id: Args.string({required: true, description: 'Export ID (exp_…)'}),
  }

  static flags = {
    'database-integration': Flags.string({description: 'Database integration ID (int_…); the default one of the environment when left out'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbExportsGet)
    const client = this.client(flags)

    const res = await exportsApi(client).get({
      collectionName: args.collection,
      id: args.id,
      databaseIntegrationId: flags['database-integration'],
    })

    if (!this.jsonEnabled() && res?.result) this.log(renderExport(res.result))
    return res
  }
}
