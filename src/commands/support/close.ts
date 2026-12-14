import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {caseStatus, closeRefusal, explainTransitionError} from '../../lib/support-case.js'

export default class SupportClose extends BaseCommand {
  static description = `Close one of your support cases — confirm that the fix works

Only a resolved case can be closed (Norbix support marks a case resolved when the fix is in). The case
is read first: a case that is not resolved is left as it is, and the answer says what to do instead.
--message adds your words to the case before it is closed. A closed case can be reopened within 30
days: \`norbix support reopen <caseId> --message "…"\`.`

  static examples = [
    '<%= config.bin %> support close sup_1o5A0SxVXzWo9yqOfmQf8F',
    '<%= config.bin %> support close sup_1o5A0SxVXzWo9yqOfmQf8F --message "Works now, thank you"',
  ]

  static args = {
    caseId: Args.string({required: true, description: 'Support case id (sup_…)'}),
  }

  static flags = {
    message: Flags.string({description: 'Words to add to the case before it is closed'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(SupportClose)
    const support = this.client(flags).hub.support
    const refusal = closeRefusal(args.caseId, caseStatus(await support.getSupportCase({caseId: args.caseId})))
    if (refusal) throw refusal

    try {
      if (flags.message) await support.appendSupportCaseMessage({caseId: args.caseId, message: flags.message})
      const res = await support.closeSupportCase({caseId: args.caseId})
      this.print(`Case ${args.caseId} closed. Thank you for confirming. If the problem comes back within 30 days: norbix support reopen ${args.caseId} --message "…"`)
      return {caseId: args.caseId, status: 'Closed', ...(flags.message ? {messageAdded: true} : {}), response: res}
    } catch (error) {
      throw explainTransitionError(error, args.caseId, 'close')
    }
  }
}
