import {expect} from 'chai'

import {
  type AwkExecutionOptions,
  AwkRuntimeInitializationError,
  EmscriptenAwkRuntime,
} from '../../src/runtime/adapter.js'

const baseOptions: AwkExecutionOptions = {
  inputFiles: [],
  program: '{ print $0 }',
  workingDirectory: process.cwd(),
}

function executionOptions(program: string, input: string): AwkExecutionOptions {
  return {
    ...baseOptions,
    program,
    stdin: Buffer.from(input),
  }
}

describe('EmscriptenAwkRuntime', () => {
  it('reports runtime initialization failures explicitly', async () => {
    const runtime = new EmscriptenAwkRuntime(async () => {
      throw new Error('runtime asset unavailable')
    })

    let failure: unknown
    try {
      await runtime.execute(baseOptions)
    } catch (error) {
      failure = error
    }

    expect(failure).to.be.instanceOf(AwkRuntimeInitializationError)
    if (failure instanceof Error) expect(failure.message).to.contain('Failed to initialize')
  })

  it('supports repeated and concurrent executions without sharing runtime state', async () => {
    const runtime = new EmscriptenAwkRuntime()

    const [first, second, repeated] = await Promise.all([
      runtime.execute(executionOptions('{ print $1 }', 'one two\n')),
      runtime.execute(executionOptions('{ print $2 }', 'one two\n')),
      runtime.execute(executionOptions('{ print $1 }', 'three four\n')),
    ])

    expect(first.stdout).to.equal('one\n')
    expect(second.stdout).to.equal('two\n')
    expect(repeated.stdout).to.equal('three\n')
    expect([first.exitCode, second.exitCode, repeated.exitCode]).to.deep.equal([0, 0, 0])
  })
})
