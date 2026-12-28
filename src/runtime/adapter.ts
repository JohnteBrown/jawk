import {isAbsolute, posix, resolve, sep} from 'node:path'

export interface AwkRuntimeFile {
  contents: Uint8Array
  path: string
}

export interface AwkExecutionOptions {
  fieldSeparator?: string
  inputFiles: AwkRuntimeFile[]
  program: string
  programFiles?: AwkRuntimeFile[]
  stdin?: Uint8Array
  variables?: string[]
  workingDirectory: string
}

export interface AwkExecutionResult {
  exitCode: number
  stderr: string
  stdout: string
}

export interface AwkRuntime {
  execute(options: AwkExecutionOptions): Promise<AwkExecutionResult>
}

interface RuntimeFile {
  contents: Uint8Array
  path: string
}

interface RuntimeInstance {
  execute(args: string[], files: RuntimeFile[], workingDirectory: string): {exitCode: number}
}

type RuntimeFactory = (options: Record<string, unknown>) => Promise<RuntimeInstance>
type RuntimeFactoryLoader = () => Promise<RuntimeFactory>

export class AwkRuntimeInitializationError extends Error {
  constructor(cause: unknown) {
    super('Failed to initialize the GNU AWK WebAssembly runtime', {cause})
    this.name = 'AwkRuntimeInitializationError'
  }
}

export class AwkRuntimeExecutionError extends Error {
  constructor(cause: unknown) {
    super('GNU AWK WebAssembly execution failed unexpectedly', {cause})
    this.name = 'AwkRuntimeExecutionError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isRuntimeFactory(value: unknown): value is RuntimeFactory {
  return typeof value === 'function'
}

function isRuntimeInstance(value: unknown): value is RuntimeInstance {
  return isRecord(value) && typeof value.execute === 'function'
}

async function loadRuntimeFactory(): Promise<RuntimeFactory> {
  const runtimeModule: unknown = await import(new URL('../../dist/runtime/gawk.generated.cjs', import.meta.url).href)
  if (!isRecord(runtimeModule) || !isRuntimeFactory(runtimeModule.default)) {
    throw new TypeError('The generated GNU AWK runtime does not export a factory')
  }

  return runtimeModule.default
}

function toVirtualPath(hostPath: string): string {
  const normalized = hostPath.replaceAll(sep, '/')
  if (/^[A-Za-z]:\//.test(normalized)) return `/${normalized}`
  return posix.normalize(normalized)
}

function toAwkPath(inputPath: string): string {
  if (inputPath === '-') return inputPath
  if (isAbsolute(inputPath)) return toVirtualPath(resolve(inputPath))
  return inputPath.replaceAll(sep, '/')
}

function encodeText(text: string, destination: number[]): void {
  destination.push(...new TextEncoder().encode(`${text}\n`))
}

export class EmscriptenAwkRuntime implements AwkRuntime {
  constructor(private readonly runtimeFactoryLoader: RuntimeFactoryLoader = loadRuntimeFactory) {}

  async execute(options: AwkExecutionOptions): Promise<AwkExecutionResult> {
    let createRuntime: RuntimeFactory
    let runtime: RuntimeInstance
    const stdout: number[] = []
    const stderr: number[] = []
    let stdinOffset = 0
    const stdin = options.stdin ?? new Uint8Array()

    try {
      createRuntime = await this.runtimeFactoryLoader()
      const initialized: unknown = await createRuntime({
        print: (text: string) => encodeText(text, stdout),
        printErr: (text: string) => encodeText(text, stderr),
        stderr: (character: number) => stderr.push(character),
        stdin: () => (stdinOffset < stdin.length ? stdin[stdinOffset++] : null),
        stdout: (character: number) => stdout.push(character),
      })
      if (!isRuntimeInstance(initialized)) {
        throw new TypeError('The generated GNU AWK runtime did not initialize correctly')
      }

      runtime = initialized
    } catch (error) {
      throw new AwkRuntimeInitializationError(error)
    }

    const stagedFiles: RuntimeFile[] = []
    const args: string[] = []
    const workingDirectory = toVirtualPath(resolve(options.workingDirectory))
    if (options.fieldSeparator !== undefined) args.push('-F', options.fieldSeparator)
    for (const variable of options.variables ?? []) args.push('-v', variable)

    for (const programFile of options.programFiles ?? []) {
      const virtualProgramPath = toVirtualPath(resolve(options.workingDirectory, programFile.path))
      stagedFiles.push({contents: programFile.contents, path: virtualProgramPath})
      args.push('-f', toAwkPath(programFile.path))
    }

    if (options.programFiles?.length === 0 || !options.programFiles) {
      args.push(options.program)
    } else if (options.program) args.push(options.program)

    for (const file of options.inputFiles) {
      if (file.path === '-') {
        args.push('-')
        continue
      }

      const virtualPath = toVirtualPath(resolve(options.workingDirectory, file.path))
      stagedFiles.push({contents: file.contents, path: virtualPath})
      args.push(toAwkPath(file.path))
    }

    try {
      const result = runtime.execute(args, stagedFiles, workingDirectory)
      return {
        exitCode: result.exitCode,
        stderr: Buffer.from(stderr).toString('utf8'),
        stdout: Buffer.from(stdout).toString('utf8'),
      }
    } catch (error) {
      throw new AwkRuntimeExecutionError(error)
    }
  }
}
