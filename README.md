# Jawk

An OCLIF command-line interface for GNU AWK 5.1 compiled to WebAssembly.

## Installation

```sh
npm install --global jawk
```

This installs an executable named `jawk`.

Build the standalone Windows x64 executable locally with `npm run build:nexe`.
The build uses nexe to compile Node.js 22.24.0 and requires Python 3 and the
Visual Studio 2022 C++ workload and Windows SDK documented by nexe. The build
uses OpenSSL without assembly optimizations, so NASM is not required.

## Usage

```sh
jawk '{ print $1 }' input.txt
jawk -F: '{ print $1 }' /etc/passwd
jawk -v name=Valerie 'BEGIN { print name }'
jawk -f script.awk input.txt
cat input.txt | jawk '{ print $1 }'
```

Use `jawk --help` for command help and `jawk --version` for the installed version.
The command supports inline programs, `-f` program files, `-F` field separators,
repeated `-v` variable assignments, multiple input files, and stdin.

With no input files, AWK reads records from stdin. An input filename of `-` also
selects stdin. With `-f -`, stdin supplies the AWK program; provide record data in
named input files. The same stdin stream cannot be used for both the program and
data in one invocation.

GNU AWK's exit status becomes the CLI exit status. Output written to stderr does
not itself indicate failure.

## Development

```sh
npm install
npm run dev -- '{ print $1 }' input.txt
npm test
npm run build
npm run build:nexe
npm run package
```

`npm run package` creates an npm tarball after building the command and its
runtime assets. `npm run build:nexe` creates `release/jawk.exe`, embedding its runtime
dependencies and GNU AWK WebAssembly engine.

## Architecture

The OCLIF command handles AWK arguments and reads host files/stdin through
Node.js. The runtime adapter stages those bytes into the Emscripten virtual
filesystem, then calls GNU AWK's main entry point and captures stdout, stderr,
and its exit status. At build time, the adapter glue is derived from the
existing `awkjs` Emscripten runtime; its embedded WebAssembly binary remains
GNU AWK, not a JavaScript interpreter. Each execution gets an isolated runtime
instance so file state and process state cannot leak across calls or concurrent
executions. Both npm and nexe builds include the generated runtime, so execution
does not depend on the repository's development layout or host filesystem
mounts.
