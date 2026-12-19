import { createRequire } from 'module';
import { pathsToModuleNameMapper } from 'ts-jest';
import tsconfig from './tsconfig.json' with { type: 'json' };

// Resolve babel-jest from the project root so it uses @babel/core@8 (the project's
// version) rather than the @babel/core@7 version bundled with jest-config.
const require = createRequire(import.meta.url);

const tsconfigPaths = { ...tsconfig.compilerOptions.paths };
delete tsconfigPaths['*'];

export default {
  testEnvironment: 'jsdom',
  reporters: ['default', 'jest-junit'],
  verbose: true,
  testTimeout: 60000,
  // Many test files load the full Destiny manifest, and Jest reuses worker
  // processes across files, so memory piles up until a worker runs out of heap.
  // Restart any worker that's still holding a lot of memory after a test file.
  workerIdleMemoryLimit: '1GB',
  roots: ['<rootDir>'],
  // Only look in src: the Playwright tests in e2e/ are run separately with `pnpm test:e2e`
  testMatch: ['<rootDir>/src/**/?(*.)+(spec|test).[jt]s?(x)'],
  extensionsToTreatAsEsm: ['.ts', '.tsx', '.mts'],
  modulePaths: tsconfig.compilerOptions.baseUrl ? [tsconfig.compilerOptions.baseUrl] : [],
  moduleNameMapper: {
    '\\.(jpg|jpeg|png|gif|eot|otf|webp|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)(\\?react)?$':
      '<rootDir>/src/__mocks__/fileMock.js',
    '\\.svg$': '<rootDir>/src/__mocks__/svgMock.mjs',
    '\\.apng$': '<rootDir>/src/__mocks__/svgMock.mjs',
    // Automatically include paths from tsconfig
    ...pathsToModuleNameMapper(tsconfigPaths, { prefix: '<rootDir>/' }),
    '^.+\\.s?css$': 'identity-obj-proxy',
    'Library\\.mjs$': 'identity-obj-proxy',
    // @fortawesome/fontawesome-svg-core's "import" export condition points at an
    // ESM-syntax file in a package without "type": "module", so Jest
    // misclassifies it as CJS and cjs-module-lexer chokes on its export
    // statements. Force the real CJS build.
    '^@fortawesome/fontawesome-svg-core$':
      '<rootDir>/node_modules/@fortawesome/fontawesome-svg-core/index.js',
  },
  setupFiles: ['./src/testing/jest-setup.cjs'],
  // Redirects ESM-syntax-.js resolutions (e.g. @react-hook/* dist/module) to
  // their real ESM (.mjs) builds - see the file for why.
  resolver: '<rootDir>/config/jest-resolver.cjs',
  // Explicitly resolve babel-jest from the project root to ensure @babel/core@8 is used.
  // Without this, jest-config resolves babel-jest from its own node_modules which uses @babel/core@7.
  transform: {
    '\\.[jt]sx?$': require.resolve('babel-jest'),
    '\\.mjs$': require.resolve('babel-jest'),
  },
  // Babel transform is required to handle some es modules?
  transformIgnorePatterns: [
    'node_modules/.pnpm/(?!bungie-api-ts|@destinyitemmanager|@floating-ui|@react-hook|react-router|cookie-es)',
  ],
  globals: {
    $BROWSERS: [],
    $DIM_FLAVOR: 'test',
    $DIM_WEB_API_KEY: 'xxx',
    $DIM_API_KEY: 'xxx',
    $DIM_VERSION: '1.0.0',
    $featureFlags: {
      dimApi: true,
      runLoInBackground: true,
      sentry: false,
    },
  },
};
