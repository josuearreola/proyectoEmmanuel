module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/backend/**/*.test.js'],
  // Workers optimizados para ejecución rápida en paralelo
  maxWorkers: 10,
  verbose: true,
  reporters: [
    'default',
    [
      'jest-html-reporters',
      {
        publicPath: './reports/jest-html',
        filename: 'jest-report.html',
        pageTitle: 'Reporte de Pruebas Backend (Jest) - UTEQ IDGS-16',
        expand: true,
        openReport: false,
      },
    ],
    '<rootDir>/tests/reporters/jest-cdmx-reporter.js',
  ],
};
