import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {usageError} from '../../lib/cli-error.js'
import {planSupportImages, sendSupportImages, SupportImageRefused} from '../../lib/support-files.js'

export default class SupportReply extends BaseCommand {
  static description = `Add a message to one of your support cases (Norbix support reads it)

--attach adds screenshots to the message: PNG or JPEG only (checked by the file's first bytes), at most 5 MB each and 5 per message.
Every file is checked before the message is sent. Never send a screenshot that shows a secret, a key, a token or a password.`

  static examples = [
    '<%= config.bin %> support reply sup_1o5A0SxVXzWo9yqOfmQf8F --message "It happens again since 09:00 UTC"',
    '<%= config.bin %> support reply sup_1o5A0SxVXzWo9yqOfmQf8F --message "The error dialog" --attach ./error.png --attach ./console.png',
  ]

  static args = {
    caseId: Args.string({required: true, description: 'Support case id (sup_…)'}),
  }

  static flags = {
    message: Flags.string({required: true, description: 'The message'}),
    attach: Flags.string({multiple: true, description: 'A PNG or JPEG screenshot to add to the message; repeatable, at most 5'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(SupportReply)
    // Check every screenshot first, so a bad one never leaves a message without its pictures.
    const planned = await planSupportImages(flags.attach ?? []).catch((error: unknown) => {
      if (error instanceof SupportImageRefused) throw usageError(error.message, error.fix, 'norbix support reply --help')
      throw error
    })

    const client = this.client(flags)
    const res = await client.hub.support.appendSupportCaseMessage({caseId: args.caseId, message: flags.message})
    if (planned.length === 0) {
      this.print(res)
      return res
    }

    const attachments = await sendSupportImages((r) => client.hub.support.addSupportCaseAttachment(r), args.caseId, planned, res?.id)
    const result = {...res, attachments}
    this.print(result)
    return result
  }
}
