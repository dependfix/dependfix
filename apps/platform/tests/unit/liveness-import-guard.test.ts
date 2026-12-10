import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * liveness 依赖图门禁（源码文本断言）：
 * `server/services/view/health.ts` 的静态 import 面必须保持「只读、不碰 DB / worker」——
 * 仅允许 `build-info`、`schema-drift`、`queue/queue-status` 三个模块。把 `queue.service`
 * 或其它数据库模块拉回该文件，会连带把 worker / orchestrator / TypeORM 带进 `/api/health`
 * 的模块图，liveness 端点就不再能独立于数据库存活（队列快照拆成独立无依赖模块的初衷）。
 *
 * 为什么用文本断言：该模块依赖 `#server/*` 别名与 `useRuntimeConfig()`，在 vitest 里无法安全
 * import；而本门禁的对象正是「静态 import 面」本身，文本形态即被测事实。
 * 边界：只断言静态导入，不覆盖手写 `import()` / 打包期注入（运行时依赖面由 CI 构建观察）。
 */
const platformRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const healthModule = 'server/services/view/health.ts'

const readSource = (file: string): string => fs.readFileSync(path.join(platformRoot, file), 'utf8')

/**
 * 去掉注释后再提取：块注释里写的 import 形态不该被当成真实依赖；行注释里的分号
 * （如 `a, // 见 ADR; 说明`）也不该把跨行 import 语句的说明符扫描提前截断。
 */
const stripComments = (source: string): string => source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')

/**
 * 提取静态 import / re-export 的模块说明符，覆盖三种真实形态：
 * - `import … from '<spec>'` / `export … from '<spec>'`（含跨行、单双引号、`from` 与引号间无空白）；
 * - 裸副作用导入 `import '<spec>'`；
 * - 多说明符跨行写法（`import {\n a,\n b,\n} from '<spec>'`）。
 * 间隔段在 `;` / 下一个 import / 下一个 export 处截断，避免跨语句误配。
 * 边界：同一物理行写两条 import、`import x = require()`（无 `from`）、动态 `import()` 不在覆盖面内；
 * 说明符本身含 `//`（如 `https://`）会被行注释剥离吃掉（本仓 health.ts 全为 `#server/*` 别名，不可达）。
 */
const extractStaticImports = (source: string): string[] => {
    const code = stripComments(source)
    const specifiers: string[] = []
    const patterns = [
        /^\s*(?:import|export)\b(?:(?!;|\bimport\b|\bexport\b)[\s\S])*?\bfrom\s*['"]([^'"]+)['"]/gm,
        /^\s*import\s+['"]([^'"]+)['"]/gm,
    ]
    for (const pattern of patterns) {
        for (const match of code.matchAll(pattern)) {
            if (typeof match[1] === 'string') {
                specifiers.push(match[1])
            }
        }
    }
    return specifiers
}

const ALLOWED_IMPORTS = [
    '#server/utils/build-info',
    '#server/database/schema-drift',
    '#server/services/queue/queue-status',
]

/** 把说明符包成源码里的字符串字面量（标定用例用：避免在断言里写嵌套引号）。 */
const quoted = (specifier: string, quote: string = '\'') => `${quote}${specifier}${quote}`

describe('静态 import 提取（守卫自身的标定）', () => {
    it('识别跨行 import / 单双引号 / 裸副作用导入', () => {
        const source = [
            'import {',
            '    resolveBuildInfo,',
            `} from ${quoted('#server/utils/build-info')}`,
            `import { getSchemaStatus } from ${quoted('#server/database/schema-drift', '"')}`,
            `import ${quoted('#server/utils/side-effect')}`,
            `export { something } from ${quoted('#server/utils/reexported')}`,
        ].join('\n')
        expect(extractStaticImports(source).sort()).toEqual([
            '#server/database/schema-drift',
            '#server/utils/build-info',
            '#server/utils/reexported',
            '#server/utils/side-effect',
        ].sort())
    })

    it('不计入块注释里的 import 形态', () => {
        const source = [
            '/*',
            `import { listWorkers } from ${quoted('#server/services/queue/queue.service')}`,
            '*/',
            `import { getSchemaStatus } from ${quoted('#server/database/schema-drift')}`,
        ].join('\n')
        expect(extractStaticImports(source)).toEqual(['#server/database/schema-drift'])
    })

    it('行注释里的分号不截断跨行 import 的说明符', () => {
        const source = [
            'import {',
            '    listWorkers, // 见 ADR; 该模块不得进入 liveness',
            `} from ${quoted('#server/services/queue/queue.service')}`,
        ].join('\n')
        expect(extractStaticImports(source)).toEqual(['#server/services/queue/queue.service'])
    })

    it('不会被 export 普通字符串常量误伤（防止提取器退化为无 from 的宽匹配）', () => {
        const source = [
            `export const title = ${quoted('not-an-import')}`,
            `import { getSchemaStatus } from ${quoted('#server/database/schema-drift')}`,
        ].join('\n')
        expect(extractStaticImports(source)).toEqual(['#server/database/schema-drift'])
    })
})

describe('liveness 依赖图门禁', () => {
    it('health.ts 的静态 import 只含三个只读模块', () => {
        const specifiers = extractStaticImports(readSource(healthModule))
        /* 精确集合断言（而非「包含」）：新增任何一个 import 都必须先在这里显式登记，
           否则门禁失效。顺序不参与比较，避免无意义的行序约束。 */
        expect([...specifiers].sort()).toEqual([...ALLOWED_IMPORTS].sort())
    })

    it('health.ts 不把 queue.service / 数据库非漂移模块拉进模块图', () => {
        const specifiers = extractStaticImports(readSource(healthModule))
        expect(specifiers.some((specifier) => specifier.includes('queue.service'))).toBe(false)
        /* 数据库面只允许「读状态枚举」的 schema-drift；repository / entity 等一律不得出现。 */
        expect(specifiers.filter((specifier) => specifier.includes('database'))).toEqual(['#server/database/schema-drift'])
        expect(specifiers.filter((specifier) => /repositor|entity/i.test(specifier))).toEqual([])
    })
})
