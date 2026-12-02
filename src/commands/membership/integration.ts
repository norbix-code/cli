import {Args} from '@oclif/core'

import {BaseCommand} from '../../base.js'

export default class MembershipIntegration extends BaseCommand {
  static description = `Show one membership integration

The item's \`callbackUrl\` is the redirect URI to register at the provider
(Google, Apple, …) for the environment you ask for (\`--env\`). It is on the
project's own API host and names the environment:
https://pr-<32 hex>.api.<domain>/v3/membership/auth/social/<provider>/callback/<projectId>/<ENV>
Register one URI per environment that signs users in. An environment without
its own copy of the integration uses the PROD copy, so that OAuth client must
also list the other environment's URI. For Apple, also add the project host
under the Services ID's "Domains and Subdomains".`

  static examples = [
    '<%= config.bin %> membership integration 66b2f0a1c3d4e5f6a7b8c9d0',
    '<%= config.bin %> membership integration 66b2f0a1c3d4e5f6a7b8c9d0 --env TEST --json   # item.callbackUrl = the TEST redirect URI',
  ]

  static args = {
    id: Args.string({required: true, description: 'Integration ID'}),
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(MembershipIntegration)
    const client = this.client(flags)

    const res = await client.hub.membership.getMembershipIntegration({id: args.id})

    this.print(res)
    return res
  }
}
