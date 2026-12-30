import {Args, Flags} from '@oclif/core'
import {BaseCommand} from '../../base.js'
import {usageError} from '../../lib/cli-error.js'
import {planSupportImages, sendSupportImages, SupportImageRefused} from '../../lib/support-files.js'

export default class SupportAttach extends BaseCommand {
  static description = `Add screenshots to one of your support cases

PNG or JPEG only (checked by the file's first bytes); at most 5 MB each, 5 per message and 25 per case.
Without --message-id the screenshots go with the case itself; to add them to a new message, use \`norbix support reply --attach\`.
Norbix re-encodes each picture and drops its metadata. A log or JSON belongs in the message text, not in a file.
Look at a screenshot before you send it: never send one that shows a secret, a key, a token or a password.`

  static examples = [
    '<%= config.bin %> support attach sup_1o5A0SxVXzWo9yqOfmQf8F ./screen.png',
    '<%= config.bin %> support attach sup_1o5A0SxVXzWo9yqOfmQf8F ./before.png ./after.jpg --json',
    '<%= config.bin %> support attach sup_1o5A0SxVXzWo9yqOfmQf8F ./screen.png --dry-run',
  ]

  static strict = false

  static args = {
    caseId: Args.string({required: true, description: 'Support case id (sup_…)'}),
    file: Args.string({required: true, description: 'Screenshot to add (PNG or JPEG); give several to add several'}),
  }

  static flags = {
    ...BaseCommand.dryRunFlags,
    name: Flags.string({description: "Name shown on the case (one file only; default the file's own name)"}),
    'message-id': Flags.string({description: 'Add the screenshots to this message of yours on the case (msg…), not to the case itself'}),
  }

  async run(): Promise<unknown> {
    const {args, argv, flags} = await this.parse(SupportAttach)
    const paths = (argv as string[]).slice(1)
    if (paths.length === 0) throw usageError('No file given.', 'Name at least one file after the case id.', 'norbix support attach --help')
    if (flags.name && paths.length > 1) {
      throw usageError('--name works with one file only.', 'Drop --name, or add the files one by one.', 'norbix support attach --help')
    }

    // Check every file before sending any, so a bad one does not leave half the list sent.
    const planned = await planSupportImages(paths, flags.name).catch((error: unknown) => {
      if (error instanceof SupportImageRefused) throw usageError(error.message, error.fix, 'norbix support attach --help')
      throw error
    })

    if (flags['dry-run']) {
      return this.dryRun({
        method: 'hub.support.addSupportCaseAttachment',
        request: {
          caseId: args.caseId,
          messageId: flags['message-id'],
          files: planned.map(({fileName, contentType, sizeBytes}) => ({fileName, contentType, sizeBytes})),
        },
      })
    }

    const client = this.client(flags)
    const outcomes = await sendSupportImages((r) => client.hub.support.addSupportCaseAttachment(r), args.caseId, planned, flags['message-id'])
    const added = outcomes.filter((o) => !o.error).map(({fileName, id, sizeBytes}) => ({fileName, id, sizeBytes}))
    const refused = outcomes.filter((o) => o.error)
    if (added.length === 0 && refused.length > 0) {
      throw usageError(refused.map((r) => `${r.fileName}: ${r.error}`).join('\n'), 'Send a PNG or JPEG screenshot of at most 5 MB.', 'norbix support attach --help')
    }

    const result = {caseId: args.caseId, added, ...(refused.length > 0 ? {refused: refused.map(({error, fileName}) => ({error, fileName}))} : {})}
    this.print(
      [
        ...added.map((a) => `Added ${a.fileName} (${a.sizeBytes} bytes) → ${a.id ?? '?'}`),
        ...refused.map((r) => `Not added ${r.fileName}: ${r.error}`),
      ].join('\n'),
    )
    return result
  }
}
