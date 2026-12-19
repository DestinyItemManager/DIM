// A jsdom test environment that shares big test data (the Destiny manifest,
// the test profile) between test files.
//
// Jest gives each test file a fresh module registry and global object, so
// every test file that needs the manifest used to read and parse its own copy
// (about 1s and 750MB each). This module, though, is loaded once per worker
// process and stays loaded across test files, so data parsed here is parsed
// once per worker and handed to each test file through `__loadSharedJson`.
//
// The shared data isn't copied or frozen. DIM patches up some definitions as
// it reads them (for example filling in missing item names), and those fixes
// give the same result however many times they're applied, so sharing them is
// like the app, where definitions live for the whole session. A test that
// changes shared data in some other way will affect later test files in the
// same worker, so tests shouldn't do that.
//
// The data also comes from this module's JavaScript realm rather than the test
// file's, so `instanceof Object` and `instanceof Array` are false for it
// (`Array.isArray` still works).

const { TestEnvironment } = require('jest-environment-jsdom');
const fs = require('node:fs');

/** @type {Map<string, unknown>} */
const cache = new Map();

/**
 * Read and parse a JSON file, or return the copy this worker already parsed.
 * @param {string} filename An absolute path
 */
function loadSharedJson(filename) {
  let value = cache.get(filename);
  if (value === undefined) {
    value = /** @type {unknown} */ (JSON.parse(fs.readFileSync(filename, 'utf-8')));
    cache.set(filename, value);
  }
  return value;
}

class SharedDataEnvironment extends TestEnvironment {
  async setup() {
    await super.setup();
    this.global.__loadSharedJson = loadSharedJson;
  }
}

module.exports = SharedDataEnvironment;
