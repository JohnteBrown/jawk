import childProcess from 'node:child_process'
import {mkdir, readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const {compile} = require('nexe')
const packageJson = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'))
const packageLock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'))
const outputDirectory = resolve(root, 'release')
const outputPath = resolve(outputDirectory, 'jawk.exe')

if (process.platform !== 'win32' || process.arch !== 'x64') {
  throw new Error('The jawk nexe build must run on Windows x64 with the native Node.js build toolchain')
}

await mkdir(outputDirectory, {recursive: true})

const {spawn} = childProcess
childProcess.spawn = (command, args, options) => {
  if (process.platform === 'win32' && command.toLowerCase() === 'vcbuild.bat') {
    const commandLine = `call ${command} ${args.map((argument) => `"${argument}"`).join(' ')}`
    return spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', commandLine], options)
  }

  return spawn(command, args, options)
}

const resources = [
  'package.json',
  'oclif.manifest.json',
  'dist/**/*',
  ...Object.entries(packageLock.packages)
    .filter(([path, item]) => path.startsWith('node_modules/') && item.dev !== true)
    .map(([path]) => `${path}/**/*`),
]

await compile({
  build: true,
  cwd: root,
  input: resolve(root, 'bin', 'run.js'),
  name: packageJson.name,
  output: outputPath,
  python: process.env.PYTHON,
  resources,
  target: 'windows-x64-22.24.0',
  vcBuild: ['nosign', 'release', 'openssl-no-asm'],
})

console.log(`Built ${outputPath}`)
