/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: '<rootDir>/tsconfig.json',
      },
    ],
  },
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: '../coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@prisma/client$': '<rootDir>/test/__mocks__/prisma-client.js',
    '^@prisma/client/default$': '<rootDir>/test/__mocks__/prisma-client.js',
    '^@growchief/backend/(.*)$': '<rootDir>/src/$1',
    '^@growchief/shared-backend/(.*)$':
      '<rootDir>/../../shared/server/$1',
    '^@growchief/shared-both/(.*)$': '<rootDir>/../../shared/both/$1',
    '^@growchief/orchestrator/(.*)$':
      '<rootDir>/../orchestrator/src/$1',
  },
};
