/**
 * Support case pictures: the rules the gateway checks (CM-ERRORS-SUPPORT-011…021),
 * checked here first so a wrong file is refused before anything is sent.
 *
 * Only PNG and JPEG screenshots, told by the file's first bytes (not its name).
 * The gateway decodes each picture again, drops all metadata and keeps only
 * the clean copy. A log or a JSON belongs in the message text, not in a file.
 *
 * No oclif import.
 */
import {open, stat} from 'node:fs/promises'
import {basename, extname, resolve} from 'node:path'

export const SUPPORT_FILE_MAX_BYTES = 5 * 1024 * 1024
export const SUPPORT_FILES_PER_MESSAGE = 5
export const SUPPORT_FILES_PER_CASE = 25

const TYPES: Record<string, string> = {
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
}

/** The allowed extensions, in a line for a message. */
export const SUPPORT_FILE_KINDS = 'png jpg jpeg'

/** The content type of an allowed file name; undefined when its kind is not allowed. */
export function supportFileType(fileName: string): string | undefined {
  return TYPES[extname(fileName).slice(1).toLowerCase()]
}

/** `image/png` or `image/jpeg` from the first bytes; undefined for anything else (a text, a PDF, a HEIC…). */
export function supportImageTypeOf(head: Uint8Array): string | undefined {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (head.length >= png.length && png.every((b, i) => head[i] === b)) return 'image/png'
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
  return undefined
}

export interface PlannedSupportImage {
  path: string
  fileName: string
  contentType: string
  sizeBytes: number
}

/** A file that cannot be sent: what is wrong and what to do. */
export class SupportImageRefused extends Error {
  constructor(
    message: string,
    readonly fix: string,
  ) {
    super(message)
  }
}

/**
 * Checks every file before any is sent, so a bad one does not leave half a
 * list sent: it is a file, at most 5 MB, at most 5 of them, and its first
 * bytes are a PNG or a JPEG.
 */
export async function planSupportImages(paths: string[], name?: string): Promise<PlannedSupportImage[]> {
  if (paths.length > SUPPORT_FILES_PER_MESSAGE) {
    throw new SupportImageRefused(
      `${paths.length} files given; a message can carry at most ${SUPPORT_FILES_PER_MESSAGE} screenshots.`,
      'Send fewer screenshots, or spread them over several messages.',
    )
  }

  const planned: PlannedSupportImage[] = []
  for (const p of paths) {
    const full = resolve(p)
    // eslint-disable-next-line no-await-in-loop -- in order, stop at the first bad one
    const info = await stat(full).catch(() => undefined)
    if (!info?.isFile()) throw new SupportImageRefused(`${p} is not a file.`, 'Check the path.')
    if (info.size > SUPPORT_FILE_MAX_BYTES) {
      throw new SupportImageRefused(`${p} is ${info.size} bytes; a support screenshot may be at most 5 MB.`, 'Send a smaller screenshot.')
    }

    if (info.size === 0) throw new SupportImageRefused(`${p} is empty.`, 'Send a PNG or JPEG screenshot.')

    // eslint-disable-next-line no-await-in-loop
    const handle = await open(full, 'r')
    const head = new Uint8Array(8)
    try {
      // eslint-disable-next-line no-await-in-loop
      await handle.read(head, 0, 8, 0)
    } finally {
      // eslint-disable-next-line no-await-in-loop
      await handle.close()
    }

    const contentType = supportImageTypeOf(head)
    if (!contentType) {
      throw new SupportImageRefused(
        `${p} is not a PNG or JPEG picture.`,
        'Only PNG and JPEG screenshots can be added to a support case; put a log or JSON in the message text instead.',
      )
    }

    planned.push({path: full, fileName: name?.trim() || basename(full), contentType, sizeBytes: info.size})
  }

  return planned
}

/** One screenshot's outcome: its id on the case, or why the gateway refused it. */
export interface SupportImageOutcome {
  fileName: string
  sizeBytes: number
  id?: string
  error?: string
}

/** The upload call, as the TS SDK's `hub.support.addSupportCaseAttachment` takes it. */
export type AddSupportImage = (request: {
  caseId: string
  file: Uint8Array
  fileName: string
  contentType: string
  messageId?: string
}) => Promise<{id?: string} | undefined>

/**
 * Sends the planned screenshots one by one, in order, after the case or the
 * message they belong to exists. A refused one does not stop the others; each
 * outcome says what happened (the message itself is already sent).
 */
export async function sendSupportImages(
  add: AddSupportImage,
  caseId: string,
  planned: PlannedSupportImage[],
  messageId?: string,
): Promise<SupportImageOutcome[]> {
  const {readFile} = await import('node:fs/promises')
  const outcomes: SupportImageOutcome[] = []
  for (const f of planned) {
    try {
      // eslint-disable-next-line no-await-in-loop -- one file per call, in order
      const file = new Uint8Array(await readFile(f.path))
      // eslint-disable-next-line no-await-in-loop
      const res = await add({caseId, contentType: f.contentType, file, fileName: f.fileName, ...(messageId ? {messageId} : {})})
      outcomes.push({fileName: f.fileName, id: res?.id, sizeBytes: f.sizeBytes})
    } catch (error) {
      outcomes.push({error: error instanceof Error ? error.message : String(error), fileName: f.fileName, sizeBytes: f.sizeBytes})
    }
  }

  return outcomes
}
