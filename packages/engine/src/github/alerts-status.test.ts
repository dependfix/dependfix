import { afterEach, describe, expect, it } from 'vitest'
import nock from 'nock'
import { createGitHubClient } from './client'
import { classifyAlertStatusProbe, probeAlertStatus } from './alerts-status'

const API_BASE = 'https://api.github.com'
const client = () => createGitHubClient({ token: 'test-token', retry: { maxRetries: 0 } })

afterEach(() => {
    nock.cleanAll()
})

describe('classifyAlertStatusProbe（告警状态只读探测分类）', () => {
    it('maps token missing / non-dependabot / probe HTTP states', () => {
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: false })).toBe('not-configured')
        expect(classifyAlertStatusProbe({ source: 'code-scanning', tokenConfigured: true })).toBe('disabled')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true, httpStatus: 204 })).toBe('enabled')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true, httpStatus: 200 })).toBe('enabled')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true, errorStatus: 404 })).toBe('disabled')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true, errorStatus: 403 })).toBe('permission-denied')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true, errorStatus: 401 })).toBe('permission-denied')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true, errorStatus: 500 })).toBe('unknown')
        expect(classifyAlertStatusProbe({ source: 'dependabot', tokenConfigured: true })).toBe('unknown')
    })
})

describe('probeAlertStatus（只读 vulnerability-alerts 探测）', () => {
    const fixedNow = new Date('2026-12-26T01:02:03.000Z')

    it('returns enabled for 204 and records time/source', async () => {
        nock(API_BASE).get('/repos/foo/bar/vulnerability-alerts').reply(204)
        const result = await probeAlertStatus({
            client: client(),
            owner: 'foo',
            repo: 'bar',
            source: 'dependabot',
            tokenConfigured: true,
            now: fixedNow,
        })
        expect(result).toEqual({
            status: 'enabled',
            probedAt: '2026-12-26T01:02:03.000Z',
            probeSource: 'vulnerability-alerts',
        })
    })

    it('returns disabled on 404 and permission-denied on 403', async () => {
        nock(API_BASE).get('/repos/foo/bar/vulnerability-alerts').reply(404)
        expect((await probeAlertStatus({
            client: client(), owner: 'foo', repo: 'bar', source: 'dependabot', tokenConfigured: true, now: fixedNow,
        })).status).toBe('disabled')

        nock(API_BASE).get('/repos/foo/bar/vulnerability-alerts').reply(403, { message: 'Resource not accessible' })
        const forbidden = await probeAlertStatus({
            client: client(), owner: 'foo', repo: 'bar', source: 'dependabot', tokenConfigured: true, now: fixedNow,
        })
        expect(forbidden.status).toBe('permission-denied')
        expect(forbidden.probeSource).toBe('vulnerability-alerts')
    })

    it('returns unknown on network error and not-configured without token', async () => {
        const network = await probeAlertStatus({
            client: { request: async () => { throw new Error('network down') } } as never,
            owner: 'foo',
            repo: 'bar',
            source: 'dependabot',
            tokenConfigured: true,
            now: fixedNow,
        })
        expect(network).toMatchObject({ status: 'unknown', probeSource: 'probe-error' })

        const noToken = await probeAlertStatus({
            client: null, owner: 'foo', repo: 'bar', source: 'dependabot', tokenConfigured: false, now: fixedNow,
        })
        expect(noToken).toEqual({
            status: 'not-configured',
            probedAt: '2026-12-26T01:02:03.000Z',
            probeSource: 'config',
        })
    })
})
