#!/usr/bin/env node
import { runPatrolCli } from '../../packages/engine/dist/index.mjs'

try {
    process.exitCode = await runPatrolCli(process.argv.slice(2))
} catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`patrol failed: ${message}\n`)
    process.exitCode = 1
}
