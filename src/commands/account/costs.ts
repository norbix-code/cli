import {BaseCommand} from '../../base.js'
import {CURRENT_MONTH_COSTS_PATH, renderCosts, type CurrentMonthCosts, type Transport} from '../../lib/costs.js'

export default class AccountCosts extends BaseCommand {
  static description = `Show the account's current month costs

The Cloud page "Current month costs" as text, in its order: the plan, this
month's extra usage (money), the database clusters (one line per cluster, its
databases under it), the add-ons and the regions beyond the plan's. A section
with nothing in it is left out. --json prints the whole answer.`

  static examples = ['<%= config.bin %> account costs', '<%= config.bin %> account costs --json']

  async run(): Promise<unknown> {
    const {flags} = await this.parse(AccountCosts)
    const client = this.client(flags, {requireProject: false})
    // GET /account/costs/current-month is not in the published SDK yet.
    const transport = (client.hub.account as unknown as {transport: Transport}).transport
    const res = (await transport.send({
      target: 'hub',
      path: CURRENT_MONTH_COSTS_PATH,
      method: 'GET',
      request: {},
      pathParams: [],
      scope: 'project', // as the SDK sends the other /account routes: the account comes from the sign-in
    })) as {item?: CurrentMonthCosts}

    if (!this.jsonEnabled() && res?.item) this.log(renderCosts(res.item))
    return res
  }
}
