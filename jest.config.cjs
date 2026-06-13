/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.base.json',
        useESM: true,
        diagnostics: false,
      },
    ],
  },
  extensionsToTreatAsEsm: ['.ts'],
  moduleNameMapper: {
    '^@growchief/shared-backend/(.*)$': '<rootDir>/shared/server/$1',
    '^@growchief/shared-both/(.*)$': '<rootDir>/shared/both/$1',
    '^@growchief/frontend/(.*)$': '<rootDir>/apps/frontend/src/$1',
    '^@growchief/backend/(.*)$': '<rootDir>/apps/backend/src/$1',
  },
  testMatch: ['**/*.test.ts', '**/*.spec.ts'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
};
