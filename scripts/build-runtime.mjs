import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = resolve(root, 'node_modules', 'awkjs', 'src', 'gawk.js')
const outputDirectory = resolve(root, 'dist', 'runtime')
const outputPath = resolve(outputDirectory, 'gawk.generated.cjs')
const source = await readFile(sourcePath, 'utf8')

function replaceOnce(input, search, replacement) {
  const index = input.indexOf(search)
  if (index === -1 || input.includes(search, index + search.length)) {
    throw new Error(`Expected exactly one runtime patch point: ${search}`)
  }

  return `${input.slice(0, index)}${replacement}${input.slice(index + search.length)}`
}

let adapted = replaceOnce(
  source,
  'function callMain(args) {',
  'var lastExitStatus = 0; function callMain(args) {',
)
adapted = replaceOnce(
  adapted,
  'if (e instanceof ExitStatus) { return }',
  'if (e instanceof ExitStatus) { lastExitStatus = e.status; return }',
)
adapted = replaceOnce(
  adapted,
  'return awkjs.ready',
  `awkjs.execute = function (args, files, workingDirectory) {
        FS.mkdirTree(workingDirectory);
        FS.chdir(workingDirectory);
        for (var i = 0; i < files.length; i++) {
          var file = files[i];
          var separator = file.path.lastIndexOf("/");
          if (separator > 0) FS.mkdirTree(file.path.slice(0, separator));
          FS.writeFile(file.path, file.contents);
        }
        lastExitStatus = 0;
        callMain(args);
        return { exitCode: lastExitStatus };
      };

      return awkjs.ready`,
)
adapted = replaceOnce(adapted, 'export default awkjs;', 'module.exports = awkjs;')

await mkdir(outputDirectory, {recursive: true})
await writeFile(outputPath, adapted)
await copyFile(
  resolve(root, 'node_modules', 'awkjs', 'LICENSE'),
  resolve(outputDirectory, 'LICENSE.awkjs'),
)
