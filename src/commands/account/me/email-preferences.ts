import {BaseCommand} from '../../../base.js'
import {EMAIL_PREFERENCES_PATH, renderEmailPreferences, type EmailPreferences, type Transport} from '../../../lib/costs.js'

export default class AccountMeEmailPreferences extends BaseCommand {
  static description = `Show your own Norbix e-mail switches

The two switches of Cloud → Account → Your profile → Emails: "Getting started
tips" and "News and offers", and the e-mails that are always sent. Change them
with \`account me email-preferences set\`. Always the signed-in person's own.`

  static examples = [
    '<%= config.bin %> account me email-preferences',
    '<%= config.bin %> account me email-preferences --json',
  ]

  async run(): Promise<unknown> {
    const {flags} = await this.parse(AccountMeEmailPreferences)
    const client = this.client(flags, {requireProject: false})
    // GET /account/me/email-preferences is not in the published SDK yet.
    const transport = (client.hub.account as unknown as {transport: Transport}).transport
    const res = (await transport.send({
      target: 'hub',
      path: EMAIL_PREFERENCES_PATH,
      method: 'GET',
      request: {},
      pathParams: [],
      scope: 'project', // as the SDK sends the other /account routes: the account comes from the sign-in
    })) as {item?: EmailPreferences}

    if (!this.jsonEnabled() && res?.item) this.log(renderEmailPreferences(res.item))
    return res
  }
}
