import {Args} from '@oclif/core'

import {BaseCommand} from '../../base.js'
import {PROFILES_PATH, isSessionUsable, readProfiles, readSession, sessionPath, writeProfile, writeSession} from '../../lib/profiles.js'

export default class EnvUse extends BaseCommand {
  static description = `Set the default environment for future commands.

Written to the browser session of the host when you are signed in there; with --profile it is
written into that profile in ~/.norbix/config; otherwise to the [default]
profile (created when missing). Override per command with --env.

On a project with more than one environment, a saved default counts as naming the env,
and every project-scoped command prints it on stderr ("env: TEST (saved by norbix env use)").`

  static examples = [
    '<%= config.bin %> env use TEST',
    '<%= config.bin %> env use PROD',
    '<%= config.bin %> env use STAGING --profile fitskin-prod',
    '<%= config.bin %> env use TEST --dry-run',
  ]

  static args = {
    name: Args.string({required: true, description: 'Environment name (e.g. PROD, TEST)'}),
  }

  static flags = {
    ...BaseCommand.dryRunFlags,
  }

  async run(): Promise<unknown> {
    const {args, flags} = await this.parse(EnvUse)
    // The next command reads the project's environment list again.
    if (!flags['dry-run']) this.forgetEnvs(this.resolveContext(flags))
    const dry = (target: string, file: string) =>
      this.dryRun({method: 'env.use', request: {env: args.name, target, file}})

    if (flags.profile) {
      const prof = readProfiles()[flags.profile]
      if (!prof) this.error(`Profile "${flags.profile}" not found. Run \`norbix login --profile ${flags.profile}\` to create it.`)
      if (flags['dry-run']) return dry(`profile [${flags.profile}]`, PROFILES_PATH)
      writeProfile(flags.profile, {...prof, env: args.name})
      this.print(`Profile [${flags.profile}] now defaults to environment ${args.name}.`)
      return {env: args.name, profile: flags.profile}
    }

    const {sessionKey} = this.resolveContext(flags)
    const session = readSession(sessionKey)
    if (isSessionUsable(session)) {
      if (flags['dry-run']) return dry('session', sessionPath(sessionKey))
      writeSession(sessionKey, {...session, env: args.name})
      this.print(`Session now targets environment ${args.name}.`)
      return {env: args.name, target: 'session'}
    }

    if (flags['dry-run']) return dry('profile [default]', PROFILES_PATH)
    writeProfile('default', {...readProfiles().default, env: args.name})
    this.print(`Profile [default] now defaults to environment ${args.name}.`)
    return {env: args.name, profile: 'default'}
  }
}
