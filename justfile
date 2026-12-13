# QRShare legacy redirect tasks. Run `just` to list recipes.
# Requires: bun (https://bun.sh), just (https://github.com/casey/just)
# The app itself moved to https://github.com/QRSharix/qrsharix.github.io

# Default: show available recipes
default:
    @just --list

# Install dependencies
install:
    bun install

# Build the redirect site into dist/
build:
    bun run build

# Serve a built site at http://localhost:<port>/QRShare/ (like GitHub Pages)
serve root='dist' port='8080':
    bun run serve --root {{root}} --port {{port}}

# Run the test suite
test:
    bun test

# Type-check without emitting
check:
    bun run typecheck

# Everything CLAUDE.md requires before a commit
preflight: check test build
    @echo "typecheck + tests + build passed"
