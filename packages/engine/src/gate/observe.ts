// gate 兼容出口：共享 test-only observe 核心已移至 ../waivers/observe（app / gate 共用单一实现）。
export {
    evaluateTestOnlyObserve,
    isTestOnlyCodeScanningLocation,
    type TestOnlyObserveMatch as GateTestOnlyObserveMatch,
} from '../waivers/observe'
