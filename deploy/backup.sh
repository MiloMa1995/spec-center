#!/bin/sh
set -eu
# Run only after Stage2 approval. Destination outside active data, same filesystem.
test "$#" -eq 1
node scripts/backup.mjs create "$1"
node scripts/backup.mjs verify "$1"
