import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {parseKeyValues} from '../../../lib/marketplace.js'
import {CRON_FIELDS, parseCron, taskFlags, taskRequest} from '../../../lib/scheduler.js'
import {EXECUTION_IDENTITY_HELP} from '../../../lib/triggers.js'

export default class SchedulerSaveWebhook extends BaseCommand {
  static description = `Create or update a "Webhook call" task: call a web address on a cron

Each time --cron fires (5 fields: ${CRON_FIELDS}, UTC) Norbix POSTs the signed webhook envelope (event "scheduler.task.fired", data { task: { taskId, name, firedAt }, payload }) to --destination, one of the project's webhook destinations (whd_…; \`norbix webhooks show\`, or create one in Project Settings → Webhooks). The destination does not have to subscribe to any event. --payload key=value fills data.payload (strings; repeat for several). A failed call is tried 5 times over about 40 minutes; \`norbix scheduler runs <id>\` shows the receiver's answer. A missing destination is refused (CM-ERRORS-INTEGRATIONS-012).

Without --id a new task is created; with --id that task is replaced (send every field again). --execution-identity: ${EXECUTION_IDENTITY_HELP}. Prints the task ID.`

  static examples = [
    '<%= config.bin %> scheduler save webhook --name "Nightly cleanup call" --cron "0 2 * * *" --destination whd_6MNOZWyAljFQ0jygfIZcGW --yes',
    '<%= config.bin %> scheduler save webhook --name "Hourly sync" --cron "0 * * * *" --destination whd_6MNOZWyAljFQ0jygfIZcGW --payload job=sync --dry-run',
  ]

  static flags = {
    ...BaseCommand.mutatingFlags,
    ...taskFlags,
    destination: Flags.string({required: true, description: 'Webhook destination ID (whd_…) to call'}),
    payload: Flags.string({description: 'A value sent as data.payload, key=value (repeat for several)', multiple: true}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(SchedulerSaveWebhook)
    const cron = parseCron(flags.cron, (message) => this.error(message))
    const payload = parseKeyValues(flags.payload, 'payload')

    const task: Record<string, unknown> = {
      type: 'WebhookCall',
      destinationId: flags.destination,
      ...(payload ? {payload} : {}),
    }

    const client = this.client(flags)
    const what = flags.id ? `Update scheduler task ${flags.id}` : `Create scheduler task "${flags.name}"`
    await this.confirmOrFail(`${what}: call ${flags.destination} (cron "${cron}" UTC)?`, flags)

    const res = await client.hub.scheduler.saveSchedulerTask(
      taskRequest(flags, cron, task) as unknown as Parameters<typeof client.hub.scheduler.saveSchedulerTask>[0],
    )

    const id = (res as {id?: string} | undefined)?.id ?? flags.id
    this.print(id ? `Task ${id} saved.` : 'Task saved.')
    return res
  }
}
