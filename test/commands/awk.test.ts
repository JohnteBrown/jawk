import {expect} from 'chai'
import {spawnSync} from 'node:child_process'
import {mkdtemp, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const repositoryRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const executable = join(repositoryRoot, 'bin', 'run.js')

describe('jawk command', () => {
  let workingDirectory: string

  beforeEach(async () => {
    workingDirectory = await mkdtemp(join(tmpdir(), 'jawk-cli-'))
  })

  afterEach(async () => {
    await rm(workingDirectory, {force: true, recursive: true})
  })

  async function createFile(name: string, contents: string): Promise<void> {
    await writeFile(join(workingDirectory, name), contents)
  }

  function run(args: string[], input?: string) {
    return spawnSync(process.execPath, [executable, ...args], {
      cwd: workingDirectory,
      encoding: 'utf8',
      input,
    })
  }

  it('executes an inline AWK program using stdin', () => {
    const result = run(['{ print $2 }'], 'first second\n')

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('second\n')
    expect(result.stderr).to.equal('')
  })

  it('executes an AWK program from -f', async () => {
    await createFile('script.awk', '{ print $1 }')
    await createFile('input.txt', 'alpha beta\n')
    const result = run(['-f', 'script.awk', 'input.txt'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('alpha\n')
  })

  it('accepts multiple -f program files', async () => {
    await createFile('first.awk', 'BEGIN { name = "Ada" }')
    await createFile('second.awk', '{ print name, $1 }')
    await createFile('input.txt', 'Lovelace\n')
    const result = run(['-f', 'first.awk', '-f', 'second.awk', 'input.txt'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('Ada Lovelace\n')
  })

  it('applies the field separator', async () => {
    await createFile('input.txt', 'alpha:beta\n')
    const result = run(['-F:', '{ print $2 }', 'input.txt'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('beta\n')
  })

  it('applies AWK variable assignments', () => {
    const result = run(['-v', 'name=Valerie', '-v', 'team=Awkjs', 'BEGIN { print name, team }'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('Valerie Awkjs\n')
  })

  it('processes multiple input files as distinct AWK files', async () => {
    await createFile('first.txt', 'one\ntwo\n')
    await createFile('second.txt', 'three\n')
    const result = run(['{ print FILENAME, FNR, $0 }', 'first.txt', 'second.txt'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('first.txt 1 one\nfirst.txt 2 two\nsecond.txt 1 three\n')
  })

  it('opens absolute host input paths', async () => {
    await createFile('absolute.txt', 'absolute path\n')
    const result = run(['{ print $1 }', join(workingDirectory, 'absolute.txt')])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('absolute\n')
  })

  it('reads data from stdin when no input files are provided', () => {
    const result = run(['{ print $1 }'], 'piped input\n')

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('piped\n')
  })

  it('uses stdin when - is an explicit input file', () => {
    const result = run(['{ print $1 }', '-'], 'dash input\n')

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('dash\n')
  })

  it('reads an AWK program from stdin with -f - without consuming named input', async () => {
    await createFile('input.txt', 'hello world\n')
    const result = run(['-f', '-', 'input.txt'], '{ print $2 }\n')

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('world\n')
  })

  it('keeps stdout, stderr, and exit status independent', () => {
    const result = run(['BEGIN { print "out"; print "notice" > "/dev/stderr" }'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('out\n')
    expect(result.stderr).to.equal('notice\n')
  })

  it('preserves printf output without adding a newline', () => {
    const result = run(['BEGIN { printf "exact" }'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('exact')
  })

  it('preserves a nonzero AWK exit code', () => {
    const result = run(['BEGIN { exit 7 }'])

    expect(result.status).to.equal(7)
  })

  it('reports missing input files on stderr with a nonzero status', () => {
    const result = run(['{ print }', 'missing.txt'])

    expect(result.status).to.equal(2)
    expect(result.stdout).to.equal('')
    expect(result.stderr).to.contain("file 'missing.txt'")
    expect(result.stderr).to.contain('ENOENT')
  })

  it('runs the package-built CLI from outside the repository', async () => {
    await createFile('external.txt', 'outside workspace\n')
    const result = run(['{ print $1 }', 'external.txt'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.equal('outside\n')
  })

  it('supports --version', () => {
    const result = run(['--version'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.contain('jawk/0.0.1')
  })

  it('supports --help', () => {
    const result = run(['--help'])

    expect(result.status).to.equal(0)
    expect(result.stdout).to.contain('Run a GNU AWK program')
    expect(result.stdout).to.contain('$ jawk')
    expect(result.stdout).to.contain('-F')
    expect(result.stdout).to.contain('-f')
    expect(result.stdout).to.contain('-v')
  })
})
