import {Flags} from '@oclif/core'

import {ProjectCommand, projectOf} from '../../lib/project.js'

/** What the gateway uses for a project that never changed it. */
const DEFAULT_MB = 500

export default class FilesMaxUploadSize extends ProjectCommand {
  static description = `Show or change the biggest file the project accepts

With no flag it shows the current limit (500 MB until you change it). --mb sets
it for every environment of the project, 1 to 5120 (5 GB). A bigger upload is
refused when it is committed (CM-ERRORS-FILES-035), and a file brought in from a
link stops at the limit. Files that are already stored are not checked again.`

  static examples = [
    '<%= config.bin %> files max-upload-size',
    '<%= config.bin %> files max-upload-size --mb 1024',
    '<%= config.bin %> files max-upload-size --mb 1024 --dry-run',
  ]

  static flags = {
    mb: Flags.integer({description: 'The new limit for one file, in MB', min: 1, max: 5120}),
    ...ProjectCommand.dryRunFlags,
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(FilesMaxUploadSize)

    if (flags.mb === undefined) {
      const {client, projectId} = this.projectClient(flags)
      const project = projectOf(await client.hub.account.getProject({projectId}))
      const maxUploadSizeMb = project.maxUploadSizeMb ?? DEFAULT_MB
      if (!this.jsonEnabled()) this.log(`Biggest file: ${maxUploadSizeMb} MB.`)
      return {projectId, maxUploadSizeMb}
    }

    await this.client(flags).hub.files.updateFilesMaxUploadSize({maxUploadSizeMb: flags.mb})
    if (!this.jsonEnabled()) this.log(`Biggest file changed: ${flags.mb} MB.`)
    return {maxUploadSizeMb: flags.mb}
  }
}
