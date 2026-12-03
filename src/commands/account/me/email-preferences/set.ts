import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../../base.js'
import {EMAIL_PREFERENCES_PATH, renderEmailPreferences, type EmailPreferences, type Transport} from '../../../../lib/costs.js'

export default class AccountMeEmailPreferencesSet extends BaseCommand {
  static description = `Turn your own Norbix e-mail switches on or off

A switch you leave out keeps its value. E-mails that are always sent (team
invitations, security and billing mails) cannot be turned off.`

  static examples = [
    '<%= config.bin %> account me email-preferences set --no-getting-started-tips',
    '<%= config.bin %> account me email-preferences set --news-and-offers --getting-started-tips',
    '<%= config.bin %> account me email-preferences set --no-news-and-offers --dry-run',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    'getting-started-tips': Flags.boolean({description: 'Getting started tips (--no-getting-started-tips turns them off)', allowNo: true}),
    'news-and-offers': Flags.boolean({description: 'News and offers (--no-news-and-offers turns them off)', allowNo: true}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(AccountMeEmailPreferencesSet)
    const tips = flags['getting-started-tips']
    const news = flags['news-and-offers']
    if (tips === undefined && news === undefined) {
      this.error('Pass --getting-started-tips / --no-getting-started-tips or --news-and-offers / --no-news-and-offers.')
    }

    const client = this.client(flags, {requireProject: false})
    // PUT /account/me/email-preferences is not in the published SDK yet.
    const transport = (client.hub.account as unknown as {transport: Transport}).transport
    const res = (await transport.send({
      target: 'hub',
      path: EMAIL_PREFERENCES_PATH,
      method: 'PUT',
      request: {
        ...(tips === undefined ? {} : {gettingStartedTips: tips}),
        ...(news === undefined ? {} : {newsAndOffers: news}),
      },
      pathParams: [],
      scope: 'project', // as the SDK sends the other /account routes: the account comes from the sign-in
    })) as {item?: EmailPreferences}

    if (!this.jsonEnabled() && res?.item) this.log(renderEmailPreferences(res.item))
    return res
  }
}
