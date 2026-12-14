import {Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {
  EMAIL_AUDIENCE_HELP,
  emailAudienceFields,
  emailAudienceFlags,
  parseTokens,
  readJsonObject,
} from '../../lib/email.js'
import {parseTaskPayload, taskRequest, workflowTask, workflowTaskFlags} from '../../lib/scheduler.js'
import {EXECUTION_IDENTITY_HELP, executionIdentityFlag} from '../../lib/triggers.js'

/** The flags only an email campaign task takes: refused next to --workflow. */
const EMAIL_ONLY = ['template', 'integration', 'audience', 'validation-integration', 'language', 'on-behalf-of', 'token', 'database-integration', 'config', 'user', 'email', 'cc', 'bcc', 'role', 'tag', 'schema', 'field'] as const

/** Field names of a 5-field cron, for the error message. */
const CRON_FIELDS = 'minute hour day-of-month month day-of-week'

export default class SchedulerSave extends BaseCommand {
  static description = `Create or update a scheduler task

Without --id a new task is created; with --id that task is replaced by what the flags say (send every field again — the server does not merge).

This command saves an email campaign task: each time --cron fires, the task sends the --template to the --audience. With --workflow <wf_id> it saves a Workflow call task instead: each time --cron fires it starts that workflow (no email flags; --payload fills the run's @Model.Request.* values — key=value, a JSON object or @file.json; same as \`scheduler save workflow\`). \`scheduler save code\` saves a task that calls a cloud function, \`scheduler save webhook\` one that calls a web address. --cron has 5 fields (${CRON_FIELDS}) and runs in UTC, e.g. "0 9 * * 1" is every Monday at 09:00 UTC.

--execution-identity says who the task runs as: ${EXECUTION_IDENTITY_HELP}. --initiator is the user the task is attributed to (usr_…): it fills the Initiator.User tokens and gives no rights. Default: you when you are a project user; signed in as an AI service user, the task's run-as identity. If set, it must be you or a service user of this project.

--template, --integration and --audience are required for an email campaign. --integration: name the email provider every run sends through (list them with \`norbix email integrations\`). The server never falls back to the project default; a task without one would fail each time it fires. --language forces one language; it must be one of the project's languages (Project settings), and the template must have a translation for every project language. --on-behalf-of sends each run on behalf of another project user (their details fill the Initiator.User.* tokens; default: the --initiator).

${EMAIL_AUDIENCE_HELP}

Anything the flags do not cover goes in --config as a JSON object and is merged into the campaign. Prints the task ID.`

  static examples = [
    '<%= config.bin %> scheduler save --name "Weekly digest" --cron "0 9 * * 1" --initiator usr_66b2f0a1 --template 66b2f0a1c3d4e5f6a7b8c9d0 --integration 66c1a2b3c4d5e6f7a8b9c0d1 --audience all-users --yes',
    '<%= config.bin %> scheduler save --name "Beta news" --cron "30 7 1 * *" --initiator usr_66b2f0a1 --template 66b2f0a1c3d4e5f6a7b8c9d0 --integration 66c1a2b3c4d5e6f7a8b9c0d1 --audience all-users --tag beta --no-enabled --yes',
    '<%= config.bin %> scheduler save --id 66b2f0a1c3d4e5f6a7b8c9d0 --name "Weekly digest" --cron "0 10 * * 1" --initiator usr_66b2f0a1 --template 66b2f0a1c3d4e5f6a7b8c9d0 --integration 66c1a2b3c4d5e6f7a8b9c0d1 --audience emails --email ada@example.com --yes',
    '<%= config.bin %> scheduler save --name "Weekly digest" --cron "0 9 * * 1" --execution-identity default --template 66b2f0a1c3d4e5f6a7b8c9d0 --integration 66c1a2b3c4d5e6f7a8b9c0d1 --audience all-users --dry-run',
    `<%= config.bin %> scheduler save --name "Nightly sweep" --cron "0 3 * * *" --workflow wf_3kQ9mZ2vXc8LpR4wT7yH1n --payload '{"period":"day"}' --yes`,
  ]

  static flags = {
    ...BaseCommand.mutatingFlags,
    id: Flags.string({description: 'Task ID — set it to update that task instead of creating one'}),
    name: Flags.string({required: true, description: 'Task name'}),
    description: Flags.string({description: 'What the task is for'}),
    cron: Flags.string({required: true, description: `When it runs: a 5-field cron (${CRON_FIELDS}) in UTC`}),
    'execution-identity': executionIdentityFlag,
    initiator: Flags.string({
      description: "User ID (usr_…) the task is attributed to; default: you when you are a project user, otherwise the task's run-as identity",
    }),
    enabled: Flags.boolean({
      description: 'Start firing on the cron right away (--no-enabled saves it switched off)',
      allowNo: true,
      default: true,
    }),
    'stop-on-error': Flags.boolean({description: 'Switch the task off after a run fails', default: false}),
    ...workflowTaskFlags,
    template: Flags.string({description: 'Email template ID (an email campaign task)'}),
    ...emailAudienceFlags,
    // Required for an email campaign only: checked in run(), so --workflow needs none of them.
    audience: {...emailAudienceFlags.audience, required: false},
    integration: Flags.string({
      description: 'Email integration ID every run sends through (an email campaign task); list them with `norbix email integrations`',
    }),
    'validation-integration': Flags.string({description: 'Email-validation integration ID — check every address first'}),
    language: Flags.string({
      description: "Send every message in this language. Must be one of the project's languages (Project settings); default: each recipient's own language, else the project default",
    }),
    'on-behalf-of': Flags.string({
      description: 'Send on behalf of this project user ID — their details fill the Initiator.User.* tokens (default: the --initiator)',
    }),
    notes: Flags.string({description: 'Internal notes'}),
    token: Flags.string({description: 'Token value as key=value (repeat for several)', multiple: true}),
    'database-integration': Flags.string({description: 'Database integration ID (defaults to the project default)'}),
    config: Flags.string({description: 'Extra campaign fields as a JSON object, @file or -'}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(SchedulerSave)
    if (flags.workflow) return this.saveWorkflowTask(flags as typeof flags & {workflow: string})

    const missing = (['template', 'integration', 'audience'] as const).filter((f) => !flags[f])
    if (missing.length > 0) {
      this.error(
        `An email campaign task needs ${missing.map((f) => `--${f}`).join(missing.length > 2 ? ', ' : ' and ').replace(/, (--\w+)$/, ' and $1')}. ` +
          'To start a workflow on the cron instead, pass --workflow <wf_id> (see `norbix scheduler save --help`).',
        {exit: 2},
      )
    }

    const cron = flags.cron.trim().split(/\s+/)
    if (cron.length !== 5) {
      this.error(
        `--cron needs 5 fields (${CRON_FIELDS}), got ${cron.length}: "${flags.cron}". Example: --cron "0 9 * * 1" (Mondays 09:00 UTC).`,
      )
    }

    const extra = flags.config ? await readJsonObject(flags.config, 'config') : {}
    // A flag that is left out must not wipe the same key in --config.
    const fromFlags: Record<string, unknown> = {
      templateId: flags.template,
      integrationId: flags.integration,
      validationIntegrationId: flags['validation-integration'],
      language: flags.language,
      initiatorId: flags['on-behalf-of'],
      notes: flags.notes,
      mappedTokens: parseTokens(flags.token),
      ...emailAudienceFields(flags as typeof flags & {audience: string}, (message) => this.error(message)),
    }
    const campaign = {...extra, ...Object.fromEntries(Object.entries(fromFlags).filter(([, v]) => v !== undefined))}

    const client = this.client(flags)
    const what = flags.id ? `Update scheduler task ${flags.id}` : `Create scheduler task "${flags.name}"`
    await this.confirmOrFail(`${what} (cron "${cron.join(' ')}" UTC)?`, flags)

    // The generated `task` type is the base `SchedulerTaskRequest` ({type}
    // only) until @norbix.ai/ts 4.6.0 exports the email subtype, so the body
    // is cast — the same as `email campaign create`.
    const res = await client.hub.scheduler.saveSchedulerTask({
      taskId: flags.id,
      name: flags.name,
      description: flags.description,
      cron: cron.join(' '),
      executionIdentityId: flags['execution-identity'],
      initiatorUserId: flags.initiator,
      isEnabled: flags.enabled,
      stopOnError: flags['stop-on-error'],
      task: {
        type: 'EmailCampaign',
        campaign,
        databaseIntegrationId: flags['database-integration'],
      },
    } as unknown as Parameters<typeof client.hub.scheduler.saveSchedulerTask>[0])

    const id = (res as {id?: string} | undefined)?.id ?? flags.id
    this.print(id ? `Task ${id} saved.` : 'Task saved.')
    return res
  }

  /** --workflow: a Workflow call task, the same body as `scheduler save workflow` (sup_1YUhNvKFSDCCz1LmFKv3em). */
  private async saveWorkflowTask(flags: Parameters<typeof taskRequest>[0] & {workflow: string; payload?: string[]} & Record<string, unknown>): Promise<unknown> {
    const mixed = EMAIL_ONLY.filter((f) => {
      const v = flags[f]
      return Array.isArray(v) ? v.length > 0 : v !== undefined
    })
    if (mixed.length > 0) {
      this.error(
        `--workflow saves a Workflow call task: drop ${mixed.map((f) => `--${f}`).join(', ')} (they are for an email campaign task).`,
        {exit: 2},
      )
    }

    const cron = flags.cron.trim().split(/\s+/)
    if (cron.length !== 5) {
      this.error(`--cron needs 5 fields (${CRON_FIELDS}), got ${cron.length}: "${flags.cron}". Example: --cron "0 9 * * 1" (Mondays 09:00 UTC).`)
    }

    const task = workflowTask(flags.workflow, await parseTaskPayload(flags.payload))
    const client = this.client(flags as never)
    const what = flags.id ? `Update scheduler task ${flags.id}` : `Create scheduler task "${flags.name}"`
    await this.confirmOrFail(`${what}: start ${flags.workflow} (cron "${cron.join(' ')}" UTC)?`, flags as never)
    const res = await client.hub.scheduler.saveSchedulerTask(
      taskRequest(flags, cron.join(' '), task) as unknown as Parameters<typeof client.hub.scheduler.saveSchedulerTask>[0],
    )
    const id = (res as {id?: string} | undefined)?.id ?? flags.id
    this.print(id ? `Task ${id} saved.` : 'Task saved.')
    return res
  }
}
