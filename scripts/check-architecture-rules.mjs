// Membuktikan tiap aturan dependency-cruiser benar-benar menolak pelanggaran.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const A = 'services/__arch_a';
const B = 'services/__arch_b';

const cases = [
  {
    rule: 'domain-is-pure',
    files: {
      [`${A}/src/domain/bad.ts`]: "import '../application/thing.js';\n",
      [`${A}/src/application/thing.ts`]: 'export {};\n',
    },
  },
  {
    rule: 'application-no-outer',
    files: {
      [`${A}/src/application/bad.ts`]: "import '../infrastructure/db.js';\n",
      [`${A}/src/infrastructure/db.ts`]: 'export {};\n',
    },
  },
  {
    rule: 'no-cross-service',
    files: {
      [`${A}/src/application/bad.ts`]: "import '../../../__arch_b/src/domain/secret.js';\n",
      [`${B}/src/domain/secret.ts`]: 'export {};\n',
    },
  },
];

let failed = false;
for (const { rule, files } of cases) {
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
    const result = spawnSync(
      'pnpm',
      ['exec', 'depcruise', '--config', '.dependency-cruiser.cjs', 'services'],
      { encoding: 'utf8' },
    );
    const rejected = result.status !== 0 && result.stdout.includes(rule);
    console.log(`${rejected ? 'ok  ' : 'FAIL'} ${rule}`);
    if (!rejected) {
      failed = true;
      console.log(result.stdout, result.stderr);
    }
  } finally {
    rmSync(A, { recursive: true, force: true });
    rmSync(B, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);
