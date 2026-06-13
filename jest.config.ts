import type { Config } from 'jest';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': 'ts-jest',
  },
  collectCoverageFrom: ['**/*.(t|j)s'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  moduleNameMapper: {
    '^@growchief/shared-backend/(.*)$': '<rootDir>/shared/server/$1',
    '^@growchief/shared-both/(.*)$': '<rootDir>/shared/both/$1',
    '^@growchief/backend/(.*)$': '<rootDir>/apps/backend/src/$1',
    '^@growchief/frontend/(.*)$': '<rootDir>/apps/frontend/src/$1',
    '^@growchief/orchestrator/(.*)$': '<rootDir>/apps/orchestrator/src/$1',
  },
};

export default config;
