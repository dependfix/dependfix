import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { resolveGateTokens } from '../gate/tokens'
import {
    PATROL_DEFAULT_KNOWN_PROJECTS,
    PATROL_DEFAULT_OWNERS,
    type PatrolConfig,
} from './types'

const OwnerSchema = z.object({
    login: z.string().min(1),
    type: z.enum(['user', 'org']).optional(),
}).strict()

const RepoNameSchema = z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)

export function isAllowedGatewayUrl(value: string): boolean {
    try {
        const url = new URL(value)
        if (url.username || url.password) {
            return false
        }
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            return false
        }
        const host = url.hostname.toLowerCase()
        return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
    } catch {
        return false
    }
}

const DispatchConfigSchema = z.object({
    gatewayUrl: z.string().url().refine(isAllowedGatewayUrl, 'gatewayUrl must be a loopback http(s) URL').optional(),
    timeoutMs: z.number().int().positive().max(60_000).optional(),
    includeNonBlocking: z.boolean().optional(),
}).strict()

const ConfigSchema = z.object({
    owners: z.array(OwnerSchema).min(1).optional(),
    maxAgeDays: z.number().int().positive().max(3650).optional(),
    includeForks: z.boolean().optional(),
    includeDisabled: z.boolean().optional(),
    knownProjects: z.array(z.string().min(1)).optional(),
    projects: z.record(z.string(), z.string()).optional(),
    repos: z.array(RepoNameSchema).min(1).max(200).optional(),
    dispatch: DispatchConfigSchema.optional(),
    dbPath: z.string().min(1).optional(),
    outputDir: z.string().min(1).optional(),
}).strict()

export interface PatrolTokenResolution {
    token: string
    source: string
}

export interface ResolvePatrolTokenOptions {
    ghToken?: () => string | null
}

export function defaultPatrolConfig(): PatrolConfig {
    return {
        owners: PATROL_DEFAULT_OWNERS.map((owner) => ({ ...owner })),
        maxAgeDays: 365,
        includeForks: false,
        includeDisabled: false,
        knownProjects: [...PATROL_DEFAULT_KNOWN_PROJECTS],
        projects: {},
    }
}

export function defaultPatrolConfigPath(): string {
    return join(homedir(), '.config', 'dependfix', 'patrol.json')
}

export function defaultPatrolDbPath(): string {
    return join(homedir(), '.local', 'share', 'dependfix', 'patrol.sqlite')
}

export function defaultPatrolOutputDir(): string {
    return join(homedir(), '.local', 'share', 'dependfix', 'patrol', 'runs')
}

export function loadPatrolConfig(configPath: string, options: { required?: boolean } = {}): PatrolConfig {
    if (!existsSync(configPath)) {
        if (options.required) {
            throw new Error(`patrol config file not found: ${configPath}`)
        }
        return defaultPatrolConfig()
    }
    let raw: unknown
    try {
        raw = JSON.parse(readFileSync(configPath, 'utf8'))
    } catch {
        throw new Error(`invalid patrol config JSON: ${configPath}`)
    }
    const parsed = ConfigSchema.safeParse(raw)
    if (!parsed.success) {
        throw new Error(`invalid patrol config schema: ${configPath}`)
    }
    const defaults = defaultPatrolConfig()
    return {
        owners: parsed.data.owners ?? defaults.owners,
        maxAgeDays: parsed.data.maxAgeDays ?? defaults.maxAgeDays,
        includeForks: parsed.data.includeForks ?? defaults.includeForks,
        includeDisabled: parsed.data.includeDisabled ?? defaults.includeDisabled,
        knownProjects: parsed.data.knownProjects ?? defaults.knownProjects,
        projects: parsed.data.projects ?? defaults.projects,
        ...(parsed.data.repos ? { repos: dedupeRepos(parsed.data.repos) } : {}),
        ...(parsed.data.dispatch ? { dispatch: parsed.data.dispatch } : {}),
        ...(parsed.data.dbPath ? { dbPath: parsed.data.dbPath } : {}),
        ...(parsed.data.outputDir ? { outputDir: parsed.data.outputDir } : {}),
    }
}

/**
 * 解析唯一一份只读凭据：复用 gate 环境变量优先级；无环境变量时回退 `gh auth token`。
 * 凭据只在内存中使用，不打印、不落盘、不进入报告或本机状态。
 */
export function resolvePatrolToken(
    env: NodeJS.ProcessEnv = process.env,
    options: ResolvePatrolTokenOptions = {},
): PatrolTokenResolution {
    const tokens = resolveGateTokens(env)
    if (tokens.dependabot) {
        return { token: tokens.dependabot, source: tokens.dependabotSource ?? 'env' }
    }
    if (tokens.codeScanning) {
        return { token: tokens.codeScanning, source: tokens.codeScanningSource ?? 'env' }
    }
    const readGhToken = options.ghToken ?? defaultGhToken
    const ghToken = readGhToken()
    if (typeof ghToken === 'string' && ghToken.trim()) {
        return { token: ghToken.trim(), source: 'gh-auth-token' }
    }
    return { token: '', source: 'none' }
}

function dedupeRepos(repos: string[]): string[] {
    const seen = new Set<string>()
    const result: string[] = []
    for (const repo of repos) {
        const key = repo.toLowerCase()
        if (seen.has(key)) {
            continue
        }
        seen.add(key)
        result.push(repo)
    }
    return result
}

function defaultGhToken(): string | null {
    try {
        const output = execFileSync('gh', ['auth', 'token'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 10_000,
        })
        const trimmed = output.trim()
        return trimmed || null
    } catch {
        return null
    }
}
