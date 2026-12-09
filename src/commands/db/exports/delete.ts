import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {exportsApi} from '../../../lib/exports.js'

export default class DbExportsDelete extends BaseCommand {
  static description = `Delete an export run and its file

The file in the project's Files is deleted too. A run that is still Created or
Processing cannot be deleted (CM-ERRORS-DATABASE-EXPORT-006).`

  static examples = [
    '<%= config.bin %> db exports delete orders exp_4xQm2Rk7TzVbN1cLp9WsAe --yes',
    '<%= config.bin %> db exports delete orders exp_4xQm2Rk7TzVbN1cLp9WsAe --dry-run',
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
    id: Args.string({required: true, description: 'Export ID (exp_…)'}),
  }

  static flags = {
    ...BaseCommand.mutatingFlags,
    'database-integration': Flags.string({description: 'Database integration ID (int_…); the default one of the environment when left out'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbExportsDelete)
    const client = this.client(flags)

    await this.confirmOrFail(`Delete export ${args.id} of ${args.collection} and its file?`, flags)

    const res = await exportsApi(client).delete({
      collectionName: args.collection,
      id: args.id,
      databaseIntegrationId: flags['database-integration'],
    })

    this.print(`Export ${args.id} deleted.`)
    return res
  }
}
