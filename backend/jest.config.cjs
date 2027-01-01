module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.cjs'],
  modulePathIgnorePatterns: ['<rootDir>/.local/'],
  transform: {},
  testTimeout: 30000,
};
