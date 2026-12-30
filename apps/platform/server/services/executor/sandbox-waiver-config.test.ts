import { describe, expect, it } from 'vitest'
import { SpyRuntimeAdapter } from './runtime-adapter'
import { SandboxExecutor } from './sandbox-executor'
import { defaultRuntimeConfig, makeCtx } from './sandbox-test-fixtures'

describe('SandboxExecutor waiver / Code Scanning flags', () => {
    it('passes --code-scanning and --waiver-mode report when platform opt-in is enabled', () => {
        const script = new SandboxExecutor({ runtimeAdapter: new SpyRuntimeAdapter() })
            .buildCmd(makeCtx({
                config: { ...defaultRuntimeConfig, codeScanningEnabled: true, waiverMode: 'report' },
            })).join(' ')
        expect(script).toContain('--code-scanning')
        expect(script).toMatch(/--waiver-mode.*report/)
    })

    it('does not pass waiver / Code Scanning flags when default off', () => {
        const script = new SandboxExecutor({ runtimeAdapter: new SpyRuntimeAdapter() })
            .buildCmd(makeCtx()).join(' ')
        expect(script).not.toContain('--waiver-mode')
        expect(script).not.toContain('--code-scanning')
    })
})
