#!/usr/bin/env sh
# rebuild shared from the synced source. same shape as the ember site's
# build.sh: ci, build, clean up node_modules. outputs to dist/.
set -eu

cd "$(dirname "$0")"

cleanup() {
	rm -rf node_modules
}
trap cleanup EXIT INT TERM

npm ci --no-audit --no-fund
npm run build:all