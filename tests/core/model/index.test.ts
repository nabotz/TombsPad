// Source checks for the core model. They read the files as text through node:fs, so they also
// see type-only imports, which disappear at runtime.
//
// @types/node is not installed, and tsconfig.json lists only vite/client in "types", so tsc
// cannot resolve node: modules. Each directive below hides that one error. Once @types/node is
// added, tsc reports the directives as unused; delete them then.

// @ts-expect-error -- no @types/node, see the note above
import { readdirSync, readFileSync } from 'node:fs';
// @ts-expect-error -- no @types/node, see the note above
import { dirname, join } from 'node:path';
// @ts-expect-error -- no @types/node, see the note above
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TESTS_DIR: string = dirname(fileURLToPath(import.meta.url));
const SRC_DIR: string = join(TESTS_DIR, '..', '..', '..', 'src', 'core', 'model');

/** Entry names in `dir`, sorted. */
function listDir(dir: string): string[] {
  const names: string[] = readdirSync(dir);
  return [...names].sort();
}

function readText(dir: string, name: string): string {
  const text: string = readFileSync(join(dir, name), 'utf8');
  return text;
}

const srcFiles = listDir(SRC_DIR).filter((name) => name.endsWith('.ts'));
const testFiles = listDir(TESTS_DIR);

// Each pattern captures a quoted module specifier in group 2. `.` stops at line breaks, so the
// specifier must sit on one line, but the code before `from` may span lines, which covers
// multi-line import and export lists. Comments are scanned as well, so an import-like comment
// counts as an import; that errs toward failing. Non-literal dynamic imports are not detected.
const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /\bfrom\s*(['"])(.*?)\1/g, // import, import type, and export lists that end in from
  /\bimport\s*(['"])(.*?)\1/g, // side-effect import of a module
  /\bimport\s*\(\s*(['"`])(.*?)\1/g, // dynamic import with a literal specifier
];

/** Module specifiers in `source`, in the order they appear. */
function findSpecifiers(source: string): string[] {
  const found: { readonly index: number; readonly specifier: string }[] = [];
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      found.push({ index: match.index, specifier: match[2] });
    }
  }
  return found.sort((a, b) => a.index - b.index).map(({ specifier }) => specifier);
}

// Independent of SPECIFIER_PATTERNS: a line that starts an import, starts a re-export, or closes
// a multi-line list with from. Comment lines start with // or *, so they never match.
const IMPORT_STATEMENT_LINE = /^\s*(?:import\b(?!\.)|export\b.*\bfrom\b|\}\s*from\b)/m;

interface ImportScan {
  /** Files with an import or re-export line but no specifier found, so the scan missed them. */
  readonly unscanned: string[];
  /** `file: specifier` for every specifier the rule rejects. */
  readonly rejected: string[];
}

function scanImports(
  dir: string,
  files: readonly string[],
  isAllowed: (file: string, specifier: string) => boolean,
): ImportScan {
  const unscanned: string[] = [];
  const rejected: string[] = [];
  for (const file of files) {
    const source = readText(dir, file);
    const specifiers = findSpecifiers(source);
    if (IMPORT_STATEMENT_LINE.test(source) && specifiers.length === 0) {
      unscanned.push(file);
    }
    for (const specifier of specifiers) {
      if (!isAllowed(file, specifier)) {
        rejected.push(`${file}: ${specifier}`);
      }
    }
  }
  return { unscanned, rejected };
}

/** Picks the default movement rule, so it alone may import from ../critters/ (Req 6.5). */
const CRITTERS_IMPORTER = 'defaultStep.ts';

/** Requirement 1.9: ./ paths that stay inside src/core/model, plus the one exception. */
function isAllowedModelImport(file: string, specifier: string): boolean {
  const [first, ...rest] = specifier.split('/');
  if (rest.includes('..')) {
    return false; // ./../scale or ../critters/../scale leave the allowed folder
  }
  if (first === '.') {
    return rest.length > 0;
  }
  return file === CRITTERS_IMPORTER && first === '..' && rest[0] === 'critters' && rest.length > 1;
}

const TEST_PACKAGES: readonly string[] = ['vitest', 'fast-check'];

/** Requirement 12.5: vitest, fast-check, node: built-ins, and relative paths. */
function isAllowedTestImport(specifier: string): boolean {
  return (
    TEST_PACKAGES.includes(specifier) ||
    specifier.startsWith('node:') ||
    specifier.startsWith('./') ||
    specifier.startsWith('../')
  );
}

const GENERATOR_FILES: readonly string[] = [
  'arbitraries.ts',
  'arbitraries.test.ts',
  'arbitraries.prop.test.ts',
];
const TEST_FILE_NAME = /^(.+?)(?:\.prop)?\.test\.ts$/;

/** Requirement 12.2: <name>.test.ts or <name>.prop.test.ts for an existing <name>.ts. */
function isAllowedTestFileName(name: string, sourceFiles: readonly string[]): boolean {
  const match = TEST_FILE_NAME.exec(name);
  return (
    GENERATOR_FILES.includes(name) || (match !== null && sourceFiles.includes(`${match[1]}.ts`))
  );
}

// Line-start check. Prettier puts module-level statements at column 0 and indents nested code,
// so a match is a module-level declaration. Limits: it misses a declaration that does not start
// its line (for example after another statement on the same line), and it flags a line inside a
// multi-line string or block comment that starts with let or var.
const MODULE_LEVEL_LET_OR_VAR = /^(?:export\s+)?(?:declare\s+)?(?:let|var)\s/;

describe('src/core/model sources', () => {
  it('are read from the model folder', () => {
    expect(srcFiles).toContain('index.ts');
    expect(srcFiles).toContain('types.ts');
    expect(findSpecifiers(readText(SRC_DIR, 'index.ts'))).toContain('./types');
  });

  it('import only ./ paths, and only defaultStep.ts may also import ../critters/', () => {
    const scan = scanImports(SRC_DIR, srcFiles, isAllowedModelImport);
    expect(scan.unscanned).toEqual([]);
    expect(scan.rejected).toEqual([]);
  });

  it('declare no module-level let or var', () => {
    const found = srcFiles.flatMap((file) =>
      readText(SRC_DIR, file)
        .split('\n')
        .filter((line) => MODULE_LEVEL_LET_OR_VAR.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });
});

describe('tests/core/model files', () => {
  it('are read from the test folder', () => {
    expect(testFiles).toContain('index.test.ts');
    expect(findSpecifiers(readText(TESTS_DIR, 'index.test.ts'))).toContain('vitest');
  });

  it('are named after an existing src/core/model file, or are the shared generators', () => {
    expect(testFiles.filter((name) => !isAllowedTestFileName(name, srcFiles))).toEqual([]);
  });

  it('import only vitest, fast-check, node: modules, and relative paths', () => {
    const scan = scanImports(
      TESTS_DIR,
      testFiles.filter((name) => name.endsWith('.ts')),
      (_file, specifier) => isAllowedTestImport(specifier),
    );
    expect(scan.unscanned).toEqual([]);
    expect(scan.rejected).toEqual([]);
  });
});

describe('the source checks themselves', () => {
  it('find the specifier of every import form, including multi-line lists', () => {
    const sample = [
      "import a from './a';",
      "import type { B } from './b';",
      'import {',
      '  c,',
      '  d,',
      "} from './cd';",
      "export { e } from './e';",
      'export type {',
      '  F,',
      "} from './f';",
      "export * from './g';",
      "import './h';",
      "const i = await import('./i');",
      'const k = await import(`./k`);',
      'import * as j from "./j";',
    ].join('\n');
    expect(findSpecifiers(sample)).toEqual([
      './a',
      './b',
      './cd',
      './e',
      './f',
      './g',
      './h',
      './i',
      './k',
      './j',
    ]);
  });

  it('reject the imports, declarations, and file names that the rules forbid', () => {
    expect(isAllowedModelImport('grid.ts', './types')).toBe(true);
    expect(isAllowedModelImport('defaultStep.ts', '../critters/move')).toBe(true);
    expect(isAllowedModelImport('step.ts', '../critters/move')).toBe(false);
    const outsideModel = ['../scale', './../scale', '../critters/../scale', 'three', 'node:fs'];
    for (const specifier of outsideModel) {
      expect(isAllowedModelImport('defaultStep.ts', specifier), specifier).toBe(false);
    }
    for (const specifier of ['three', 'fs', '@vitest/expect', '/abs/path']) {
      expect(isAllowedTestImport(specifier), specifier).toBe(false);
    }
    expect(MODULE_LEVEL_LET_OR_VAR.test('export let count = 0;')).toBe(true);
    expect(MODULE_LEVEL_LET_OR_VAR.test('var count = 0;')).toBe(true);
    expect(MODULE_LEVEL_LET_OR_VAR.test('  let local = 0;')).toBe(false);
    expect(isAllowedTestFileName('grid.prop.test.ts', ['grid.ts'])).toBe(true);
    expect(isAllowedTestFileName('scale.test.ts', ['grid.ts'])).toBe(false);
    expect(isAllowedTestFileName('grid.spec.ts', ['grid.ts'])).toBe(false);
  });
});
