import {Flags} from '@oclif/core'

import {BaseCommand} from '../../base.js'

export default class PushDevices extends BaseCommand {
  static description = `List the devices registered for push

Narrow the list with --user, --token, --platform or --integration. Devices are stored
inside their user, so a page is a page of users carrying every matching
device they hold — follow hasMore rather than stopping at a short page.`

  static examples = [
    '<%= config.bin %> push devices',
    '<%= config.bin %> push devices --platform ios',
    '<%= config.bin %> push devices --user usr_123',
    '<%= config.bin %> push devices --integration int_3vpkyO4MyVs5Yn4yTlEHCr',
  ]

  static flags = {
    user: Flags.string({description: 'Only the devices of this user'}),
    token: Flags.string({description: 'Only the device registered with this provider token'}),
    platform: Flags.string({
      description: 'Only devices of this platform',
      options: ['ios', 'android', 'chrome', 'safari', 'expo'],
    }),
    integration: Flags.string({
      description:
        'Only the devices this push integration can deliver to (its platform and token kind); a test or campaign with another device is refused with CM-ERRORS-PUSH-020',
    }),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(PushDevices)
    const client = this.client(flags)

    // integrationId is newer than the published SDK's GetPushDevices type; the transport sends it as a query field.
    const res = await client.hub.notifications.getPushDevices({
      userId: flags.user,
      deviceKey: flags.token,
      platform: flags.platform,
      ...(flags.integration ? {integrationId: flags.integration} : {}),
    } as Parameters<typeof client.hub.notifications.getPushDevices>[0])

    this.print(res)
    return res
  }
}
