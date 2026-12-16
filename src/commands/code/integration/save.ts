import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {usageError} from '../../../lib/cli-error.js'
import {COMPOSIO_KEY_ENV, COMPOSIO_PROVIDER, readComposioKey, refuseKeyInConfig} from '../../../lib/composio.js'
import {integrationBody, KEYLESS_HELP, readJsonObject} from '../../../lib/integrations.js'
import {providerFlag} from '../../../lib/providers.js'

/** The real provider names the server's integration converter accepts (Sandbox is added by providerFlag). */
const PROVIDERS = ['AwsLambda', 'AzureFunctions', 'GoogleCloudFunctions', 'Pipedream', 'Zapier', 'CloudflareWorkers', 'Vercel', 'Netlify', 'SupabaseEdge', 'Modal', COMPOSIO_PROVIDER]

export default class CodeIntegrationSave extends BaseCommand {
  static description = `Create or update a code integration

--provider picks the body shape. Sandbox needs nothing else: it runs no real function and contacts no cloud, so use
it while you develop. Put the provider-specific fields in --config (inline JSON,
@file.json, or - for stdin): the region and — keyless — the role ARN (AWS), the tenant and client id (Azure) or the service-account e-mail (Google); see \`norbix integrations keyless-setup code <cloud>\`.
Composio holds the project's Composio key, which Composio listings of the marketplace use (\`code marketplace connections enable --listing ml_composio_… --config composioIntegrationId=<int_…>\`). The key is never an argument: pipe it in with --api-key-stdin (a hidden prompt when you type it in a terminal) or set ${COMPOSIO_KEY_ENV}; it is never printed, and --dry-run shows it as ***. A new Composio integration needs the key; with --id and no key the stored one stays.

Pass --id to update an existing integration. The output of \`code integration
<id>\` can be fed back as --config (bare or wrapped in {"integration": …}): its
viewId picks the integration to update, so no second one is created.

${KEYLESS_HELP}`

  static examples = [
    '<%= config.bin %> code integration save --provider Sandbox',
    '<%= config.bin %> code integration save --provider AwsLambda --name Lambda --config @lambda.json',
    '<%= config.bin %> code integration save --provider AzureFunctions --name Functions --id int_1 --config @functions.json --dry-run',
    'printf %s "$COMPOSIO_KEY" | <%= config.bin %> code integration save --provider Composio --name Composio --api-key-stdin',
    '<%= config.bin %> code integration save --provider Composio --id int_1 --name "Composio — main"',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    provider: providerFlag('Code', PROVIDERS),
    name: Flags.string({description: 'Integration name'}),
    id: Flags.string({description: 'Integration ID — set it to update instead of create'}),
    disabled: Flags.boolean({description: 'Save it turned off', default: false}),
    config: Flags.string({description: 'Provider-specific fields as a JSON object, @file or -'}),
    'api-key-stdin': Flags.boolean({description: `Composio only: read the key from stdin (else ${COMPOSIO_KEY_ENV}); never an argument`, default: false}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(CodeIntegrationSave)
    const client = this.client(flags)

    const composio = flags.provider === COMPOSIO_PROVIDER
    if (flags['api-key-stdin'] && !composio) {
      throw usageError('--api-key-stdin is for --provider Composio only.', 'Other providers take their fields from --config.')
    }
    if (flags['api-key-stdin'] && flags.config === '-') {
      throw usageError('--api-key-stdin and --config - both want stdin.', 'Give --config as inline JSON or @file.json, and pipe only the key.')
    }
    // --config is read once: `-` (stdin) cannot be read a second time.
    const config = flags.config ? await readJsonObject(flags.config, 'config') : undefined
    if (composio && config) refuseKeyInConfig(config)

    const integration = await integrationBody({...flags, config: config ? JSON.stringify(config) : undefined})
    if (composio) {
      const key = await readComposioKey(flags['api-key-stdin'])
      if (key) integration.apiKey = key
      else if (!integration.integrationId) {
        throw usageError(
          'A new Composio integration needs its key.',
          `Pipe it in with --api-key-stdin, or set ${COMPOSIO_KEY_ENV}. Never pass the key as an argument.`,
        )
      }
    }

    // The provider-specific fields are not on the generated base type, so the
    // body is cast: the server picks the shape from `provider`.
    const res = await client.hub.code.saveCodeIntegration({integration} as unknown as Parameters<
      typeof client.hub.code.saveCodeIntegration
    >[0])

    this.print(res)
    return res
  }
}
