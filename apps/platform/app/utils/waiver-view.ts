import type { ComponentTone } from 'caomei-ui'

type Translator = (key: string, params?: Record<string, string | number>) => string

export interface WaiverDispositionFields {
    disposition?: string | null
    waiverId?: string | null
    waiverCategory?: string | null
    waiverExpiresAt?: string | null
    waiverReviewDue?: boolean
    observedBasis?: string[]
    observedReason?: string | null
}

export const waiverDispositionTone = (disposition?: string | null): ComponentTone => {
    switch (disposition) {
        case 'waived':
            return 'success'
        case 'observed':
            return 'primary'
        default:
            return 'neutral'
    }
}

export const waiverDispositionLabel = (disposition: string | null | undefined, t: Translator): string => {
    switch (disposition) {
        case 'waived':
            return t('common.disposition.waived')
        case 'observed':
            return t('common.disposition.observed')
        default:
            return t('common.disposition.none')
    }
}

export const waiverBasisLabel = (basis: string, t: Translator): string => {
    switch (basis) {
        case 'tests-prefix':
            return t('common.observeBasis.testsPrefix')
        case 'test-filename':
            return t('common.observeBasis.testFilename')
        case 'spec-filename':
            return t('common.observeBasis.specFilename')
        case 'classification-test':
            return t('common.observeBasis.classificationTest')
        case 'legacy-observe':
            return t('common.observeBasis.legacyObserve')
        default:
            return basis
    }
}

export const waiverObservedBasisText = (alert: WaiverDispositionFields, t: Translator): string =>
    (alert.observedBasis ?? []).map((item) => waiverBasisLabel(item, t)).join(' + ')

/** 列表 Tag title / 详情摘要复用：将结构化豁免信息拼成可读文本 */
export const waiverDetailsText = (alert: WaiverDispositionFields, t: Translator): string => {
    if (alert.disposition === 'waived') {
        const parts = [
            alert.waiverId ? `${t('alerts.waiverIdLabel')}: ${alert.waiverId}` : '',
            alert.waiverCategory ? `${t('alerts.waiverCategoryLabel')}: ${alert.waiverCategory}` : '',
            alert.waiverExpiresAt ? `${t('alerts.waiverExpiresAtLabel')}: ${alert.waiverExpiresAt}` : '',
            alert.waiverReviewDue ? t('alerts.waiverReviewDue') : '',
        ].filter(Boolean)
        return parts.join(' · ')
    }
    if (alert.disposition === 'observed') {
        const basis = waiverObservedBasisText(alert, t)
        return [
            basis ? `${t('alerts.observedBasisLabel')}: ${basis}` : '',
            alert.observedReason ? `${t('alerts.observedReasonLabel')}: ${alert.observedReason}` : '',
        ].filter(Boolean).join(' · ')
    }
    return ''
}
