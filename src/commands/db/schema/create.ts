import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {fileSource, readJsonObject, readJsonText, type SchemaSettings} from '../../../lib/database.js'
import {printSchemaWarnings} from '../../../lib/schema-rules.js'

export default class DbSchemaCreate extends BaseCommand {
  static description = `Create a database schema (a collection) from a JSON file

--file is the data schema (JSON Schema of one record). --ui-file is the
optional UI schema the dashboard form uses. The new collection takes records
right away. Until you publish the schema once (\`db schema publish <id>\`) a
record is saved as sent: not checked against the schema (types, required
fields, defaults, references) and its unique indexes are not built yet. After
the first publish, every \`db schema update\` is saved as a draft and goes live
when you publish it.

Before you write the file, run \`db schema rules\`: emails and links need a
format, language / currency / country are taxonomy pickers, user ids are user
references. When a field breaks one of these rules the Hub still saves the
schema and answers with "warnings"; they are printed on stderr (with --json
they are also in the JSON on stdout).`

  static examples = [
    '<%= config.bin %> db schema create --name orders --file orders.schema.json',
    '<%= config.bin %> db schema create --name orders --file orders.schema.json --ui-file orders.ui.json',
    '<%= config.bin %> db schema create --name orders --file orders.schema.json --dry-run',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    name: Flags.string({required: true, description: 'Schema (collection) name'}),
    file: Flags.string({required: true, description: 'Data schema JSON file (or `-` for stdin)'}),
    'ui-file': Flags.string({description: 'UI schema JSON file'}),
    settings: Flags.string({description: 'Schema settings as a JSON object — inline, @file or -'}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(DbSchemaCreate)
    const client = this.client(flags)

    const res = await client.hub.database.saveDatabaseSchema({
      schemaName: flags.name,
      dataSchema: await readJsonText(fileSource(flags.file), 'file'),
      visualSchema: flags['ui-file'] ? await readJsonText(fileSource(flags['ui-file']), 'ui-file') : undefined,
      // The server validates the settings; the file may hold only some of them.
      settings: flags.settings ? ((await readJsonObject(flags.settings, 'settings')) as unknown as SchemaSettings) : undefined,
    })

    this.print(res)
    if (!this.jsonEnabled()) this.log(afterCreateNote(flags.name, (res as {id?: string} | undefined)?.id))
    printSchemaWarnings(res)
    return res
  }
}


/**
 * What the new collection does now (sup_6dKKe7vI255q8ls4q6GNm4 part 3): it takes records at once, but the
 * Hub checks them only against a PUBLISHED version (gateway InsertRecordCommand: "Pre-publish inserts are
 * allowed, unstamped and unvalidated"), and builds the unique indexes on publish.
 */
export function afterCreateNote(name: string, id: string | undefined): string {
  const ref = id ?? '<id>'
  return [
    `Collection "${name}" created${id ? ` (${id})` : ''}: it takes records now.`,
    `Publish it once so records are checked: norbix db schema publish ${ref} --yes. Until then a record is saved as sent —`,
    'not checked against the schema, no defaults, no unique indexes.',
    'After that, schema changes (`norbix db schema update`) are saved as a draft and go live when you publish them.',
  ].join('\n')
}
