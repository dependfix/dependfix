/** 凭据配置错误原因（调用方按原因映射 4xx 可读文案；文案留在 i18n） */
export type CredentialConfigurationReason =
    | 'empty-token'
    | 'incomplete'
    | 'private-key-invalid'
    | 'installation-not-found'
    | 'installation-forbidden'
    | 'token-missing'

/**
 * 凭据配置类错误（区别于网络 / 权限错误：由调用方映射为 4xx 可读提示）。
 *
 * 独立成模块的原因：端点测试会整体 mock `credential-auth` 服务，若错误类与其实现在同一模块，
 * `instanceof` 会拿到 undefined 而抛 TypeError；放在 utils 下可被两端点与测试稳定引用。
 */
export class CredentialConfigurationError extends Error {
    readonly reason: CredentialConfigurationReason

    constructor(reason: CredentialConfigurationReason) {
        super(`[credential] ${reason}`)
        this.name = 'CredentialConfigurationError'
        this.reason = reason
    }
}
