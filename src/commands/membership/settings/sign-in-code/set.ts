import {Flags} from '@oclif/core'

import {BaseCommand} from '../../../../base.js'
import {usageError} from '../../../../lib/cli-error.js'

/** The single-setting save this command sends. */
export function signInCodeSave(flags: {on?: boolean; off?: boolean}): Record<string, unknown> | undefined {
  if (!flags.on && !flags.off) return undefined
  return {setting: 'RequireSignInEmailCode', requireSignInEmailCode: flags.on === true}
}

export default class MembershipSettingsSignInCodeSet extends BaseCommand {
  static description = `Ask your users for an e-mailed code after the password, or stop asking

--on: after the right password, every password sign-in of this project's users
also needs a 6-digit code sent to the login's e-mail address. The code works
once and for 10 minutes. A login with no e-mail address is not asked; passkey
and social sign-in are not asked. The save is refused
(CM-ERRORS-MEMBERSHIP-USERS-060) while an environment has no default e-mail
provider or e-mail + password sign-in is off. --off stops asking.
\`norbix membership settings authorization\` shows the result
(requireSignInEmailCode).

Your app: the password sign-in answers HTTP 401 CM-ERRORS-MEMBERSHIP-USERS-055
(a code was sent; responseStatus.meta.sentTo is the masked address). Send the
same user name and password again with meta.signInCode. In the SDKs: the
sign-in code error (kind codeNeeded) and the signInCode input.`

  static examples = [
    '<%= config.bin %> membership settings sign-in-code set --on',
    '<%= config.bin %> membership settings sign-in-code set --off',
    '<%= config.bin %> membership settings sign-in-code set --on --dry-run',
  ]

  static flags = {
    ...BaseCommand.dryRunFlags,
    on: Flags.boolean({description: 'Ask for an e-mailed 6-digit code after the password', exclusive: ['off']}),
    off: Flags.boolean({description: 'Stop asking: the password alone signs in', exclusive: ['on']}),
  }

  async run(): Promise<unknown> {
    const {flags} = await this.parse(MembershipSettingsSignInCodeSet)
    const save = signInCodeSave(flags)
    if (!save) throw usageError('Pass --on or --off.')

    if (flags['dry-run']) return this.dryRun({method: 'membership settings sign-in-code set', request: save})

    const res = await this.client(flags).hub.membership.updateAuthorizationSettings(save as never)
    this.print(
      flags.on
        ? 'Saved: a password sign-in now also needs the 6-digit code sent by e-mail.'
        : 'Saved: the password alone signs in.',
    )
    return res
  }
}
