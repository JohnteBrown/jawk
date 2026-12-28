import {readFile} from 'node:fs/promises'

export class InputReadError extends Error {
  constructor(
    readonly path: string,
    cause: unknown,
  ) {
    super(`Cannot read ${path}`, {cause})
    this.name = 'InputReadError'
  }
}

export async function readInputFile(path: string): Promise<Uint8Array> {
  try {
    return await readFile(path)
  } catch (error) {
    throw new InputReadError(`file '${path}'`, error)
  }
}

export async function readStandardInput(): Promise<Uint8Array> {
  const chunks: Buffer[] = []
  try {
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    }
  } catch (error) {
    throw new InputReadError('standard input', error)
  }

  return Buffer.concat(chunks)
}
