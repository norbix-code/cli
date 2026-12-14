import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {readJsonInput} from '../../../lib/json.js'
import {POLICY_RESOURCE_HELP, fillPolicyPlaceholders} from '../../../lib/membership.js'

export default class UsersPoliciesCreate extends BaseCommand {
  static description = `Create a policy (a set of permissions)

--document is the permission document (required): inline JSON, @file.json, or
- for stdin. Its shape:

  {"version": "2026-09-17", "pid": "orders-read",
   "permissions": [{"effect": "Allow", "actions": ["database:read"],
                    "resources": ["*:*:database:collection:orders"]}]}

${POLICY_RESOURCE_HELP}

pid is optional on create (the gateway makes one) but needed on update. Look
at a built-in policy first: \`norbix users policies <id> --json\`.`

  static examples = [
    '<%= config.bin %> users policies create --name "Orders read" --document @orders-read.json',
    '<%= config.bin %> users policies create --name "Orders read" --description "Read orders" --document @orders-read.json --dry-run',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    name: Flags.string({required: true, description: 'Policy name, unique in the project'}),
    description: Flags.string({description: 'What the policy allows'}),
    document: Flags.string({required: true, description: 'Permission document: JSON, @file.json or -'}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(UsersPoliciesCreate)
    const ctx = this.resolveContext(flags)
    // {account} / {project} in a resource → the ids this command works for (sup_SJh87mbyHvMAx5qxsY9iL).
    const policyDocumentJson = fillPolicyPlaceholders(await readJsonInput(flags.document, 'document'), ctx)
    const client = this.client(flags)

    const res = await client.hub.membership.createPolicy({
      policyName: flags.name,
      ...(flags.description ? {description: flags.description} : {}),
      policyDocumentJson,
    })
    const id = (res as {id?: string} | undefined)?.id
    this.print(id ? `Policy ${flags.name} created (${id}).` : `Policy ${flags.name} created.`)
    return res
  }
}
