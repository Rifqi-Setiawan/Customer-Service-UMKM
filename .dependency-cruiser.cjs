/** Arah dependensi clean architecture. Diuji oleh scripts/check-architecture-rules.mjs. */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      comment: 'Domain hanya boleh mengimpor domain.',
      from: { path: '(^|/)src/domain/' },
      to: { pathNot: '(^|/)src/domain/' },
    },
    {
      name: 'application-no-outer',
      severity: 'error',
      comment: 'Application tidak boleh tahu soal infrastructure atau interface.',
      from: { path: '(^|/)src/application/' },
      to: { path: '(^|/)src/(infrastructure|interface)/' },
    },
    {
      name: 'no-cross-service',
      severity: 'error',
      comment: 'Service tidak boleh mengimpor kode service lain.',
      from: { path: '^services/([^/]+)/' },
      to: { path: '^services/', pathNot: '^services/$1/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)dist/' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'types', 'default'],
    },
  },
};
