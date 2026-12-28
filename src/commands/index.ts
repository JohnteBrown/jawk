import {Args, Command, Flags} from '@oclif/core'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

import {InputReadError, readInputFile, readStandardInput} from '../io/files.js'
import {
  AwkRuntimeExecutionError,
  type AwkRuntimeFile,
  AwkRuntimeInitializationError,
  EmscriptenAwkRuntime,
} from '../runtime/adapter.js'

interface AwkCommandOptions {
  fieldSeparator?: string
  inputPaths: string[]
  program: string | undefined
  programPaths: string[]
  variables?: string[]
}

export default class Awk extends Command {
  static args = {
    operands: Args.string({
      description: 'AWK program followed by input files, or input files when using -f',
      multiple: true,
      required: false,
    }),
  }
  static description = 'Run a GNU AWK program'
  static examples = [
    '<%= config.bin %> \'{ print $1 }\' input.txt',
    '<%= config.bin %> -F: \'{ print $1 }\' /etc/passwd',
    '<%= config.bin %> -v name=Valerie \'BEGIN { print name }\'',
    '<%= config.bin %> -f script.awk input.txt',
    'cat input.txt | <%= config.bin %> \'{ print $1 }\'',
  ]
  static flags = {
    assign: Flags.string({
      char: 'v',
      description: 'Set an AWK variable (name=value)',
      multiple: true,
      multipleNonGreedy: true,
    }),
    fieldSeparator: Flags.string({
      char: 'F',
      description: 'Use separator as the input field separator',
    }),
    file: Flags.string({
      char: 'f',
      description: 'Read program from file; use - to read it from stdin',
      multiple: true,
      multipleNonGreedy: true,
    }),
    version: Flags.boolean({description: 'Show CLI version'}),
  }
  static strict = true
  static usage = '[FLAGS] [PROGRAM] [FILE...]'

  async run(): Promise<void> {
    const {args, flags} = await this.parse(Awk)
    if (flags.version) {
      this.log(this.config.userAgent)
      return
    }

    const operands = [...(args.operands ?? [])]
    const programPaths = flags.file ?? []
    const inputPaths = programPaths.length > 0 ? operands : operands.slice(1)
    const program = programPaths.length > 0 ? '' : operands[0]

    if (programPaths.length === 0 && program === undefined) {
      this.error('An AWK program or at least one -f option is required.', {exit: 2})
    }

    if (programPaths.includes('-') && inputPaths.includes('-')) {
      this.error('Cannot read both the AWK program and input data from stdin; provide input data in a file.', {
        exit: 2,
      })
    }

    await this.executeAwk({
      fieldSeparator: flags.fieldSeparator,
      inputPaths,
      program,
      programPaths,
      variables: flags.assign,
    })
  }

  private async executeAwk(options: AwkCommandOptions): Promise<void> {
    try {
      const programFromStdin = options.programPaths.includes('-')
      const programStdin = programFromStdin ? await readStandardInput() : new Uint8Array()
      const programFiles: AwkRuntimeFile[] = await Promise.all(
        options.programPaths.map(async (path) => ({
          contents: path === '-' ? programStdin : await readInputFile(path),
          path: path === '-' ? join(tmpdir(), `awkjs-stdin-${randomUUID()}.awk`) : path,
        })),
      )
      const inputFiles: AwkRuntimeFile[] = await Promise.all(
        options.inputPaths.map(async (path) => ({
          contents: path === '-' ? new Uint8Array() : await readInputFile(path),
          path,
        })),
      )
      const stdin = programFromStdin
        ? new Uint8Array()
        : options.inputPaths.length === 0 || options.inputPaths.includes('-')
          ? await readStandardInput()
          : new Uint8Array()
      const result = await new EmscriptenAwkRuntime().execute({
        fieldSeparator: options.fieldSeparator,
        inputFiles,
        program: options.program ?? '',
        programFiles,
        stdin,
        variables: options.variables,
        workingDirectory: process.cwd(),
      })

      process.stdout.write(result.stdout)
      process.stderr.write(result.stderr)
      process.exitCode = result.exitCode
    } catch (error) {
      if (error instanceof InputReadError) {
        const reason = error.cause instanceof Error ? error.cause.message : String(error.cause)
        this.error(`awkjs: ${error.message}: ${reason}`, {exit: 2})
      }

      if (error instanceof AwkRuntimeInitializationError || error instanceof AwkRuntimeExecutionError) {
        const reason = error.cause instanceof Error ? error.cause.message : String(error.cause)
        this.error(`awkjs: ${error.message}: ${reason}`, {exit: 1})
      }

      throw error
    }
  }
}
