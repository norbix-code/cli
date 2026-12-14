import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {CRON_FIELDS, WORKFLOW_PAYLOAD_HELP, parseCron, parseTaskPayload, taskFlags, taskRequest, workflowTask} from '../../../lib/scheduler.js'
import {EXECUTION_IDENTITY_HELP} from '../../../lib/triggers.js'

export default class SchedulerSaveWorkflow extends BaseCommand {
  static description = `Create or update a "Workflow call" task: start a workflow on a cron

Each time --cron fires (5 fields: ${CRON_FIELDS}, UTC) the task starts a run of --workflow (wf_…; \`norbix code workflows list\`), with source "scheduler". --payload fills the run's @Model.Request.* values: key=value, a JSON object or @file.json (repeat for several; the values are kept as text). \`norbix scheduler save --workflow <wf_id>\` saves the same task. The run acts as the workflow's own execution identity; the task's initiator only has to be allowed to start it (code:execute on the workflow, else CM-ERRORS-SCHEDULER-012). The workflow must exist in the task's environment (CM-ERRORS-WORKFLOWS-002).

Without --id a new task is created; with --id that task is replaced (send every field again). --execution-identity: ${EXECUTION_IDENTITY_HELP}. Prints the task ID.`

  static examples = [
    '<%= config.bin %> scheduler save workflow --name "Nightly onboarding sweep" --cron "0 3 * * *" --workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n --yes',
    '<%= config.bin %> scheduler save workflow --name "Weekly report" --cron "0 8 * * 1" --workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n --payload period=week --payload channel=email --dry-run',
    `<%= config.bin %> scheduler save workflow --name "Weekly report" --cron "0 8 * * 1" --workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n --payload '{"period":"week","limit":50}' --dry-run`,
    '<%= config.bin %> scheduler save workflow --name "Weekly report" --cron "0 8 * * 1" --workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n --payload @payload.json --yes',
  ]

  static flags = {
    ...BaseCommand.mutatingFlags,
    ...taskFlags,
    workflow: Flags.string({required: true, description: 'Workflow ID (wf_…) to start'}),
    payload: Flags.string({description: WORKFLOW_PAYLOAD_HELP, multiple: true}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(SchedulerSaveWorkflow)
    const cron = parseCron(flags.cron, (message) => this.error(message))
    const task = workflowTask(flags.workflow, await parseTaskPayload(flags.payload))

    const client = this.client(flags)
    const what = flags.id ? `Update scheduler task ${flags.id}` : `Create scheduler task "${flags.name}"`
    await this.confirmOrFail(`${what}: start ${flags.workflow} (cron "${cron}" UTC)?`, flags)

    const res = await client.hub.scheduler.saveSchedulerTask(
      taskRequest(flags, cron, task) as unknown as Parameters<typeof client.hub.scheduler.saveSchedulerTask>[0],
    )

    const id = (res as {id?: string} | undefined)?.id ?? flags.id
    this.print(id ? `Task ${id} saved.` : 'Task saved.')
    return res
  }
}
