import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../base.js'
import {
  callTestEmailIntegration,
  emailTestFailureMessage,
  emailTestProcessingMessage,
  renderEmailTest,
  summariseEmailTest,
} from '../../../lib/emailIntegrationTest.js'

export default class EmailIntegrationTest extends BaseCommand {
  static description = `Send a test e-mail through an integration

The test is sent as a real campaign to one address. The gateway waits up to
12 seconds for the message and answers its outcome: OK (the provider accepted
it — the detail line has the provider's message id), FAILED (with the
provider's error), or PROCESSING (still being sent: not a pass yet). The
campaign id is printed with the commands that read the message, its attempts
and later delivery events.

Point this at the Sandbox integration while you are developing — it accepts the
send and contacts no mail service, so nothing reaches a real inbox. With a real
provider, run \`email integration confirm-delivery\` once the e-mail arrived.

Exits 0 only when the test passed; a failed test and a message that is still
being sent both exit 2. With --json, "status" says which: passed, failed or
processing.`

  static examples = [
    '<%= config.bin %> email integration test --integration 66b2f0a1c3d4e5f6a7b8c9d0 --to dev@example.com',
    '<%= config.bin %> email integration test --integration 66b2f0a1c3d4e5f6a7b8c9d0 --to dev@example.com --json',
    '<%= config.bin %> email integration test --integration 66b2f0a1c3d4e5f6a7b8c9d0 --to dev@example.com --dry-run',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    integration: Flags.string({required: true, description: 'Integration ID to send through'}),
    to: Flags.string({required: true, description: 'E-mail address to send the test to'}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(EmailIntegrationTest)
    const client = this.client(flags)

    const res = await callTestEmailIntegration(client, flags.integration, flags.to)
    const output = summariseEmailTest(flags.integration, flags.to, res)

    if (this.jsonEnabled()) {
      // oclif prints the returned value; the exit code still tells a script
      // whether the test passed.
      if (!output.ok) process.exitCode = 2
      return output
    }

    for (const line of renderEmailTest(output)) this.log(line)

    if (output.status === 'processing') {
      // Not a failure, so no "Error:" line; still not a pass, so not exit 0.
      this.log('')
      this.log(emailTestProcessingMessage(output))
      process.exitCode = 2
      return output
    }

    if (!output.ok) {
      this.error(emailTestFailureMessage(output))
    }

    this.log('')
    this.log('The test passed.')
    return output
  }
}
