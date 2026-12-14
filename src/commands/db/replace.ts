import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {readJsonInput} from '../../lib/json.js'
import {missingRecordId, recordIdOf} from '../../lib/records.js'

export default class DbReplace extends BaseCommand {
  static description = 'Replace one record fully (unlike update, the whole document is swapped)'

  static examples = [
    `<%= config.bin %> db replace orders --id 66b2f0a1c3d4e5f6a7b8c9d0 --doc '{"status":"new"}'`,
    `<%= config.bin %> db replace orders --id 66b2f0a1c3d4e5f6a7b8c9d0 --doc '{"status":"new"}' --dry-run`,
  ]

  static args = {
    collection: Args.string({required: true, description: 'Collection name'}),
    id: Args.string({description: 'Record ID (or --id)'}),
  }

  static flags = {
    ...BaseCommand.dryRunFlags,
    id: Flags.string({description: 'Record ID (or give it as the argument after the collection)'}),
    doc: Flags.string({char: 'd', required: true, description: 'JSON replacement document (inline, @file or `-` for stdin)'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(DbReplace)
    const id = recordIdOf('replace', args.id, flags.id)
    if (!id) this.error(missingRecordId('replace'), {exit: 2})
    const client = this.client(flags)

    const res = await client.api.database.replaceOne({
      collectionName: args.collection,
      id,
      replacement: await readJsonInput(flags.doc, 'doc'),
    })

    this.print(res)
    return res
  }
}
