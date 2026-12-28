declare module '*.generated.cjs' {
  interface RuntimeFile {
    contents: Uint8Array
    path: string
  }

  interface RuntimeInstance {
    execute(args: string[], files: RuntimeFile[], workingDirectory: string): {exitCode: number}
  }

  type RuntimeFactory = (options: Record<string, unknown>) => Promise<RuntimeInstance>

  const createRuntime: RuntimeFactory
  export default createRuntime
}
