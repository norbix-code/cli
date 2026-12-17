import {Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'

export default class SupportList extends BaseCommand {
  static description = `List your account's support cases — the ones you opened and the issues you reported

--for-project keeps the cases of one project. --needs-you keeps the cases that wait for you: waiting on your answer, resolved and waiting for you to close or reopen, or open with Norbix's message last. Each row says who wrote last (lastMessageAuthorKind: Customer, Staff, Ai or System).`

  static examples = [
    '<%= config.bin %> support list',
    '<%= config.bin %> support list --needs-you',
    '<%= config.bin %> support list --for-project pr_3dmq99Q8Qqk93jitChgNGW --needs-you --json',
  ]

  static flags = {
    'for-project': Flags.string({description: 'Only the cases of this project (pr_…)'}),
    'needs-you': Flags.boolean({description: 'Only the cases that wait for you'}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(SupportList)
    const res = await this.client(flags).hub.support.getSupportCases({
      ...(flags['for-project'] ? {projectId: flags['for-project']} : {}),
      ...(flags['needs-you'] ? {needsCustomer: true} : {}),
    })
    this.print(res)
    return res
  }
}
