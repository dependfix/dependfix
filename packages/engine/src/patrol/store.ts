import { chmodSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
    PATROL_SCHEMA_VERSION,
    type PatrolAuditEvent,
    type PatrolOwnerType,
    type PatrolRepoScope,
    type PatrolRunRecord,
    type PatrolSource,
    type PatrolStoredDispatch,
    type PatrolStoredObservation,
    type PatrolVisibility,
} from './types'

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS patrol_runs (
    run_id TEXT PRIMARY KEY,
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL,
    config_digest TEXT NOT NULL,
    summary_json TEXT
);
CREATE TABLE IF NOT EXISTS repo_snapshots (
    run_id TEXT NOT NULL,
    repo TEXT NOT NULL,
    owner_type TEXT NOT NULL,
    visibility TEXT NOT NULL,
    scope TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    pushed_at TEXT,
    source_status_json TEXT NOT NULL,
    counts_json TEXT NOT NULL,
    PRIMARY KEY (run_id, repo)
);
CREATE TABLE IF NOT EXISTS alert_observations (
    repo TEXT NOT NULL,
    source TEXT NOT NULL,
    alert_number INTEGER NOT NULL,
    alert_id TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    severity TEXT NOT NULL,
    state TEXT NOT NULL,
    present INTEGER NOT NULL,
    change_kind TEXT NOT NULL,
    first_seen_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    first_seen_run_id TEXT NOT NULL,
    last_seen_run_id TEXT NOT NULL,
    PRIMARY KEY (repo, source, alert_number)
);
CREATE TABLE IF NOT EXISTS dispatch_records (
    idempotency_key TEXT PRIMARY KEY,
    repo TEXT NOT NULL,
    source TEXT NOT NULL,
    alert_number INTEGER,
    project TEXT,
    visibility TEXT NOT NULL,
    disposition TEXT NOT NULL,
    priority INTEGER NOT NULL,
    urgent INTEGER NOT NULL,
    importance INTEGER NOT NULL,
    max_attempts INTEGER NOT NULL,
    priority_reason TEXT NOT NULL,
    change_kind TEXT NOT NULL,
    status TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    last_seen_run_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    detail_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alert_obs_repo_source ON alert_observations(repo, source);
CREATE INDEX IF NOT EXISTS idx_audit_events_run ON audit_events(run_id);
`

export interface PatrolRepoSnapshotRecord {
    runId: string
    repo: string
    ownerType: PatrolOwnerType
    visibility: PatrolVisibility
    scope: PatrolRepoScope
    updatedAt: string
    pushedAt: string | null
    sourceStatuses: unknown
    counts: unknown
}

export interface PatrolRepoSnapshotRow {
    runId: string
    repo: string
    ownerType: string
    visibility: string
    scope: string
    updatedAt: string
    pushedAt: string | null
    sourceStatuses: unknown
    counts: unknown
}

export class PatrolStore {
    private readonly db: DatabaseSync

    constructor(dbPath: string) {
        if (dbPath !== ':memory:') {
            mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 })
        }
        this.db = new DatabaseSync(dbPath)
        if (dbPath !== ':memory:') {
            chmodSync(dbPath, 0o600)
        }
        const row = this.db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined
        const version = row?.user_version ?? 0
        if (version > PATROL_SCHEMA_VERSION) {
            this.db.close()
            throw new Error(`patrol database schema version ${version} is newer than supported ${PATROL_SCHEMA_VERSION}`)
        }
        this.db.exec(SCHEMA_SQL)
        if (version < PATROL_SCHEMA_VERSION) {
            this.db.exec(`PRAGMA user_version = ${PATROL_SCHEMA_VERSION}`)
        }
    }

    close(): void {
        this.db.close()
    }

    recordRunStart(runId: string, startedAt: string, configDigest: string): void {
        this.db.prepare(
            'INSERT INTO patrol_runs (run_id, started_at, status, config_digest) VALUES (?, ?, ?, ?)',
        ).run(runId, startedAt, 'running', configDigest)
        this.addAuditEvent(runId, 'run_started', { startedAt }, startedAt)
    }

    recordRunFinish(runId: string, finishedAt: string, status: string, summary: unknown): void {
        this.db.prepare(
            'UPDATE patrol_runs SET finished_at = ?, status = ?, summary_json = ? WHERE run_id = ?',
        ).run(finishedAt, status, JSON.stringify(summary), runId)
        this.addAuditEvent(runId, 'run_finished', { status }, finishedAt)
    }

    getRun(runId: string): PatrolRunRecord | undefined {
        const row = this.db.prepare(
            'SELECT run_id, started_at, finished_at, status, config_digest, summary_json FROM patrol_runs WHERE run_id = ?',
        ).get(runId) as Record<string, unknown> | undefined
        if (!row) {
            return undefined
        }
        return {
            runId: String(row.run_id),
            startedAt: String(row.started_at),
            finishedAt: row.finished_at === null ? null : String(row.finished_at),
            status: String(row.status),
            configDigest: String(row.config_digest),
            summary: row.summary_json ? (JSON.parse(String(row.summary_json)) as unknown) : null,
        }
    }

    upsertRepoSnapshot(record: PatrolRepoSnapshotRecord): void {
        this.db.prepare(
            `INSERT INTO repo_snapshots (run_id, repo, owner_type, visibility, scope, updated_at, pushed_at, source_status_json, counts_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(run_id, repo) DO UPDATE SET
                owner_type = excluded.owner_type,
                visibility = excluded.visibility,
                scope = excluded.scope,
                updated_at = excluded.updated_at,
                pushed_at = excluded.pushed_at,
                source_status_json = excluded.source_status_json,
                counts_json = excluded.counts_json`,
        ).run(
            record.runId,
            record.repo,
            record.ownerType,
            record.visibility,
            record.scope,
            record.updatedAt,
            record.pushedAt,
            JSON.stringify(record.sourceStatuses),
            JSON.stringify(record.counts),
        )
    }

    listRepoSnapshots(runId: string): PatrolRepoSnapshotRow[] {
        const rows = this.db.prepare(
            `SELECT run_id, repo, owner_type, visibility, scope, updated_at, pushed_at, source_status_json, counts_json
             FROM repo_snapshots WHERE run_id = ? ORDER BY repo`,
        ).all(runId) as Array<Record<string, unknown>>
        return rows.map((row) => ({
            runId: String(row.run_id),
            repo: String(row.repo),
            ownerType: String(row.owner_type),
            visibility: String(row.visibility),
            scope: String(row.scope),
            updatedAt: String(row.updated_at),
            pushedAt: row.pushed_at === null ? null : String(row.pushed_at),
            sourceStatuses: JSON.parse(String(row.source_status_json)) as unknown,
            counts: JSON.parse(String(row.counts_json)) as unknown,
        }))
    }

    getObservation(repo: string, source: PatrolSource, alertNumber: number): PatrolStoredObservation | undefined {
        const row = this.db.prepare(
            `SELECT repo, source, alert_number, alert_id, fingerprint, severity, state, present, change_kind,
                    first_seen_at, last_seen_at, first_seen_run_id, last_seen_run_id
             FROM alert_observations WHERE repo = ? AND source = ? AND alert_number = ?`,
        ).get(repo, source, alertNumber) as Record<string, unknown> | undefined
        return row ? toObservation(row) : undefined
    }

    listObservations(): PatrolStoredObservation[] {
        const rows = this.db.prepare(
            `SELECT repo, source, alert_number, alert_id, fingerprint, severity, state, present, change_kind,
                    first_seen_at, last_seen_at, first_seen_run_id, last_seen_run_id
             FROM alert_observations ORDER BY repo, source, alert_number`,
        ).all() as Array<Record<string, unknown>>
        return rows.map(toObservation)
    }

    upsertObservation(record: PatrolStoredObservation): void {
        this.db.prepare(
            `INSERT INTO alert_observations
                (repo, source, alert_number, alert_id, fingerprint, severity, state, present, change_kind,
                 first_seen_at, last_seen_at, first_seen_run_id, last_seen_run_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(repo, source, alert_number) DO UPDATE SET
                alert_id = excluded.alert_id,
                fingerprint = excluded.fingerprint,
                severity = excluded.severity,
                state = excluded.state,
                present = excluded.present,
                change_kind = excluded.change_kind,
                last_seen_at = excluded.last_seen_at,
                last_seen_run_id = excluded.last_seen_run_id`,
        ).run(
            record.repo,
            record.source,
            record.alertNumber,
            record.alertId,
            record.fingerprint,
            record.severity,
            record.state,
            record.present ? 1 : 0,
            record.changeKind,
            record.firstSeenAt,
            record.lastSeenAt,
            record.firstSeenRunId,
            record.lastSeenRunId,
        )
    }

    markMissingObservationsClosed(
        runId: string,
        repo: string,
        source: PatrolSource,
        currentAlertNumbers: number[],
        at: string,
    ): number {
        const current = new Set(currentAlertNumbers)
        const rows = this.db.prepare(
            'SELECT alert_number FROM alert_observations WHERE repo = ? AND source = ? AND present = 1',
        ).all(repo, source) as Array<{ alert_number: number }>
        const update = this.db.prepare(
            `UPDATE alert_observations
             SET present = 0, change_kind = 'closed', last_seen_at = ?, last_seen_run_id = ?
             WHERE repo = ? AND source = ? AND alert_number = ?`,
        )
        let closed = 0
        for (const row of rows) {
            const alertNumber = row.alert_number
            if (!current.has(alertNumber)) {
                update.run(at, runId, repo, source, alertNumber)
                closed += 1
            }
        }
        return closed
    }

    upsertDispatchRecord(record: PatrolStoredDispatch): void {
        this.db.prepare(
            `INSERT INTO dispatch_records
                (idempotency_key, repo, source, alert_number, project, visibility, disposition, priority, urgent,
                 importance, max_attempts, priority_reason, change_kind, status, payload_json, created_at, updated_at,
                 last_seen_run_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(idempotency_key) DO UPDATE SET
                repo = excluded.repo,
                source = excluded.source,
                alert_number = excluded.alert_number,
                project = excluded.project,
                visibility = excluded.visibility,
                disposition = excluded.disposition,
                priority = excluded.priority,
                urgent = excluded.urgent,
                importance = excluded.importance,
                max_attempts = excluded.max_attempts,
                priority_reason = excluded.priority_reason,
                change_kind = excluded.change_kind,
                status = CASE
                    WHEN dispatch_records.status = 'dispatched' AND dispatch_records.project = excluded.project
                        THEN 'dispatched'
                    ELSE excluded.status
                END,
                payload_json = excluded.payload_json,
                updated_at = excluded.updated_at,
                last_seen_run_id = excluded.last_seen_run_id`,
        ).run(
            record.idempotencyKey,
            record.repo,
            record.source,
            record.alertNumber,
            record.project,
            record.visibility,
            record.disposition,
            record.priority,
            record.urgent ? 1 : 0,
            record.importance,
            record.maxAttempts,
            record.priorityReason,
            record.changeKind,
            record.status,
            JSON.stringify(record.payload),
            record.createdAt,
            record.updatedAt,
            record.lastSeenRunId,
        )
    }

    getDispatchRecord(idempotencyKey: string): PatrolStoredDispatch | undefined {
        const row = this.db.prepare(
            `SELECT idempotency_key, repo, source, alert_number, project, visibility, disposition, priority, urgent,
                    importance, max_attempts, priority_reason, change_kind, status, payload_json, created_at,
                    updated_at, last_seen_run_id
             FROM dispatch_records WHERE idempotency_key = ?`,
        ).get(idempotencyKey) as Record<string, unknown> | undefined
        return row ? mapDispatchRow(row) : undefined
    }

    updateDispatchStatus(idempotencyKey: string, status: PatrolStoredDispatch['status'], updatedAt: string): void {
        this.db.prepare(
            'UPDATE dispatch_records SET status = ?, updated_at = ? WHERE idempotency_key = ?',
        ).run(status, updatedAt, idempotencyKey)
    }

    listDispatchRecords(): PatrolStoredDispatch[] {
        const rows = this.db.prepare(
            `SELECT idempotency_key, repo, source, alert_number, project, visibility, disposition, priority, urgent,
                    importance, max_attempts, priority_reason, change_kind, status, payload_json, created_at,
                    updated_at, last_seen_run_id
             FROM dispatch_records ORDER BY idempotency_key`,
        ).all() as Array<Record<string, unknown>>
        return rows.map((row) => mapDispatchRow(row))
    }

    addAuditEvent(runId: string, eventType: string, detail: unknown, createdAt: string): void {
        this.db.prepare(
            'INSERT INTO audit_events (run_id, event_type, detail_json, created_at) VALUES (?, ?, ?, ?)',
        ).run(runId, eventType, JSON.stringify(detail), createdAt)
    }

    listAuditEvents(runId?: string): PatrolAuditEvent[] {
        const rows = runId
            ? this.db.prepare(
                'SELECT id, run_id, event_type, detail_json, created_at FROM audit_events WHERE run_id = ? ORDER BY id',
            ).all(runId)
            : this.db.prepare(
                'SELECT id, run_id, event_type, detail_json, created_at FROM audit_events ORDER BY id',
            ).all()
        return (rows as Array<Record<string, unknown>>).map((row) => ({
            id: Number(row.id),
            runId: String(row.run_id),
            eventType: String(row.event_type),
            detail: JSON.parse(String(row.detail_json)) as unknown,
            createdAt: String(row.created_at),
        }))
    }
}

function toObservation(row: Record<string, unknown>): PatrolStoredObservation {
    return {
        repo: String(row.repo),
        source: String(row.source) as PatrolSource,
        alertNumber: Number(row.alert_number),
        alertId: String(row.alert_id),
        fingerprint: String(row.fingerprint),
        severity: String(row.severity) as PatrolStoredObservation['severity'],
        state: String(row.state) as PatrolStoredObservation['state'],
        present: Number(row.present) === 1,
        changeKind: String(row.change_kind),
        firstSeenAt: String(row.first_seen_at),
        lastSeenAt: String(row.last_seen_at),
        firstSeenRunId: String(row.first_seen_run_id),
        lastSeenRunId: String(row.last_seen_run_id),
    }
}

function mapDispatchRow(row: Record<string, unknown>): PatrolStoredDispatch {
    return {
        idempotencyKey: String(row.idempotency_key),
        repo: String(row.repo),
        source: String(row.source) as PatrolSource,
        alertNumber: row.alert_number === null ? null : Number(row.alert_number),
        project: row.project === null ? null : String(row.project),
        visibility: String(row.visibility) as PatrolVisibility,
        disposition: String(row.disposition) as PatrolStoredDispatch['disposition'],
        priority: Number(row.priority),
        urgent: Number(row.urgent) === 1,
        importance: Number(row.importance),
        maxAttempts: Number(row.max_attempts),
        priorityReason: String(row.priority_reason),
        changeKind: String(row.change_kind),
        status: String(row.status) as PatrolStoredDispatch['status'],
        payload: JSON.parse(String(row.payload_json)) as unknown,
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        lastSeenRunId: String(row.last_seen_run_id),
    }
}
