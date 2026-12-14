import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {missingRecordId, recordIdOf} from '../../lib/records.js'

export default class DbGet extends BaseCommand {
  static description = 'Get one record by ID'

  static examples = [
    '<%= config.bin %> db get orders 66b2f0a1c3d4e5f6a7b8c9d0',
    '<%= config.bin %> db get articles 66b2f0a1c3d4e5f6a7b8c9d0 --expand',
    '<%= config.bin %> db get orders --id 66b2f0a1c3d4e5f6a7b8c9d0',
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
    id: Args.string({description: 'Record ID (or --id)'}),
  }

  static flags = {
    id: Flags.string({description: 'Record ID (or give it as the argument after the collection)'}),
    expand: Flags.boolean({
      description: 'Read every reference field (user, role, term, record, file) as {id, display} instead of the bare id',
      default: false,
    }),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbGet)
    const id = recordIdOf('get', args.id, flags.id)
    if (!id) this.error(missingRecordId('get'), {exit: 2})
    const client = this.client(flags)

    const res = await client.api.database.findOne({
      collectionName: args.collection,
      id,
      expandReferences: flags.expand,
    })

    this.print(res)
    return res
  }
}
