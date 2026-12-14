import {Args, Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {caseStatus, explainTransitionError, reopenRefusal} from '../../lib/support-case.js'

export default class SupportReopen extends BaseCommand {
  static description = `Reopen one of your support cases — the fix did not work, or the problem is back

Works on a resolved case, and on a closed case within 30 days of closing. --message says what still
happens; it goes onto the case for Norbix support. The case is read first: a case that is still open
is left as it is (add to it with \`norbix support reply\`).`

  static examples = ['<%= config.bin %> support reopen sup_1o5A0SxVXzWo9yqOfmQf8F --message "It fails again since 09:00 UTC"']

  static args = {
    caseId: Args.string({required: true, description: 'Support case id (sup_…)'}),
  }

  static flags = {
    message: Flags.string({required: true, description: 'What still happens — why the case is reopened'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(SupportReopen)
    const support = this.client(flags).hub.support
    const refusal = reopenRefusal(args.caseId, caseStatus(await support.getSupportCase({caseId: args.caseId})))
    if (refusal) throw refusal

    try {
      const res = await support.reopenSupportCase({caseId: args.caseId, reason: flags.message})
      this.print(`Case ${args.caseId} reopened. Norbix support will look at it again.`)
      return {caseId: args.caseId, status: 'InProgress', response: res}
    } catch (error) {
      throw explainTransitionError(error, args.caseId, 'reopen')
    }
  }
}
