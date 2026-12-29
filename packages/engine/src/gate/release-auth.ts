import { lstatSync, realpathSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { PLACEHOLDER_PATTERN, hasSecretPattern, isPlainObject, validateText, validateTicket } from '../waivers/validate'
import type { GateReleaseAuthorizationMetadata } from './types'

const ALLOWED_KEYS = new Set(['authorizedBy', 'authorizedAt', 'authorizationRef', 'auditRecord'])
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const RISK_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export interface GateReleaseAuthorizationValidation {
    authorization?: GateReleaseAuthorizationMetadata
    reasons: string[]
}

/**
 * 校验受控 release repo-v1 的审批 / 审计元数据（fail-closed，只做格式校验，不代填审批）。
 * - 四项必填且不得含未知字段；
 * - authorizedBy / authorizationRef / auditRecord 遵循豁免文本 / ticket 规则（禁 secret / 占位符）；
 * - authorizedAt 必须是真实日历日期且不得晚于当前 UTC 日期。
 */
export function validateReleaseAuthorizationMetadata(
    input: unknown,
    options: { today?: Date, workDir?: string } = {},
): GateReleaseAuthorizationValidation {
    const reasons: string[] = []
    if (!isPlainObject(input)) {
        return { reasons: ['release authorization metadata must be an object'] }
    }
    const keys = Object.keys(input)
    if (keys.some((key) => RISK_KEYS.has(key))) {
        return { reasons: ['release authorization metadata contains forbidden prototype key'] }
    }
    const unknownKeys = keys.filter((key) => !ALLOWED_KEYS.has(key))
    if (unknownKeys.length > 0) {
        reasons.push('unknown field in release authorization metadata')
    }
    for (const key of ALLOWED_KEYS) {
        if (!Object.hasOwn(input, key) || input[key] === undefined) {
            reasons.push(`missing ${key}`)
        }
    }
    const authorizedByRaw = validateText(input.authorizedBy, 'authorizedBy', 1, 100, reasons)
    const authorizedBy = authorizedByRaw?.trim()
    const authorizationRef = validateMetadataRef(input.authorizationRef, 'authorizationRef', reasons)
    const auditRecord = validateMetadataRef(input.auditRecord, 'auditRecord', reasons)
    const authorizedAt = typeof input.authorizedAt === 'string' ? input.authorizedAt.trim() : ''
    if (!isValidDate(authorizedAt)) {
        reasons.push('invalid authorizedAt date')
    } else {
        const today = (options.today ?? new Date()).toISOString().slice(0, 10)
        if (authorizedAt > today) {
            reasons.push('authorizedAt must not be in the future')
        }
    }
    if (authorizedBy && PLACEHOLDER_PATTERN.test(authorizedBy)) {
        reasons.push('placeholder authorizedBy is not allowed')
    }
    if (authorizedBy && hasSecretPattern(authorizedBy)) {
        reasons.push('secret-like text detected in authorizedBy')
    }
    if (reasons.length > 0 || !authorizedBy || !authorizationRef || !auditRecord || !isValidDate(authorizedAt)) {
        return { reasons }
    }
    if (options.workDir !== undefined) {
        if (options.workDir.trim() === '') {
            reasons.push('workDir must not be empty')
        } else {
            checkLocalMetadataRef(authorizationRef, 'authorizationRef', options.workDir, reasons)
            checkLocalMetadataRef(auditRecord, 'auditRecord', options.workDir, reasons)
        }
        if (reasons.length > 0) {
            return { reasons }
        }
    }
    return {
        authorization: {
            authorizedBy,
            authorizedAt,
            authorizationRef,
            auditRecord,
        },
        reasons: [],
    }
}

/** 仓库相对文档引用必须指向 workDir 内真实存在的普通文件（拒绝软链 / 越界）；https 链接不在本地校验。 */
function checkLocalMetadataRef(ref: string, field: string, workDir: string, reasons: string[]): void {
    if (/^https:\/\//.test(ref)) {
        return
    }
    const pathPart = ref.split('#')[0] ?? ref
    try {
        const fullPath = resolve(workDir, pathPart)
        const realWorkDir = realpathSync(workDir)
        const realFile = realpathSync(fullPath)
        if (!realFile.startsWith(realWorkDir + sep)) {
            reasons.push(`${field} resolves outside workDir`)
            return
        }
        const stat = lstatSync(fullPath)
        if (stat.isSymbolicLink() || !stat.isFile()) {
            reasons.push(`${field} must be a regular file`)
        }
    } catch {
        reasons.push(`${field} file not found`)
    }
}

function validateMetadataRef(value: unknown, field: string, reasons: string[]): string | undefined {
    const candidate = typeof value === 'string' ? value.trim() : value
    const ref = validateTicket(candidate, reasons)
    if (!ref && candidate === undefined) {
        reasons.push(`missing ${field}`)
    }
    return ref
}

function isValidDate(value: string): boolean {
    const match = DATE_PATTERN.exec(value)
    if (!match) {
        return false
    }
    const year = Number(match[1])
    const month = Number(match[2])
    const day = Number(match[3])
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
