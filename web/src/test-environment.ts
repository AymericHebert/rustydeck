// Node, but compiled as for a browser. The tests bring along what they need of a page.
import type { Environment } from 'vitest/runtime'

export default { name: 'page', viteEnvironment: 'client', setup: () => ({ teardown() {} }) } satisfies Environment
