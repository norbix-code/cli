/**
 * The Composio key of `code integration save --provider Composio`. A key is
 * a secret: it never comes from a command-line argument (shell history,
 * `ps`, CI logs). It comes from stdin (`--api-key-stdin`; a prompt with the
 * input hidden when stdin is a terminal) or from the environment variable
 * COMPOSIO_API_KEY, and it is never printed.
 */
import {usageError} from './cli-error.js'

export const COMPOSIO_PROVIDER = 'Composio'
export const COMPOSIO_KEY_ENV = 'COMPOSIO_API_KEY'

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer))
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * The key, or undefined when none was given (an update keeps the stored
 * one). Stdin wins over the environment variable when both are there.
 */
export async function readComposioKey(fromStdin: boolean): Promise<string | undefined> {
  if (fromStdin) {
    let key: string
    if (process.stdin.isTTY) {
      const {password} = await import('@inquirer/prompts')
      key = await password({message: 'Composio API key', mask: '*'})
    } else {
      key = await readStdin()
    }
    key = key.trim()
    if (!key) throw usageError('--api-key-stdin read an empty key.', `Pipe the key in, e.g. \`printf %s "$KEY" | norbix code integration save --provider Composio --api-key-stdin\`.`)
    return key
  }
  const fromEnv = process.env[COMPOSIO_KEY_ENV]?.trim()
  return fromEnv || undefined
}

/** A key typed into --config would sit in the shell history like an argument: refused. */
export function refuseKeyInConfig(config: Record<string, unknown>): void {
  const inner =
    typeof config.integration === 'object' && config.integration !== null ? (config.integration as Record<string, unknown>) : config
  if ('apiKey' in inner || 'apiKey' in config) {
    throw usageError(
      'The Composio key is never read from --config.',
      `Pipe it in with --api-key-stdin, or set ${COMPOSIO_KEY_ENV} in the environment.`,
    )
  }
}
