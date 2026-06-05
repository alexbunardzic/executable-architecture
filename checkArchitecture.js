#!/usr/bin/env node
/*
 * checkArchitecture.js
 *
 * A simple script that enforces architecture constraints defined in an
 * Architecture Constraint Language (ACL) file. The ACL file contains
 * human‑readable rules about dependency, communication, state mutation,
 * temporal and resource constraints. This script parses the rules and
 * inspects the project source tree to detect violations. If any rule
 * fails, the script prints an error message and exits with a non‑zero
 * status code. This makes it suitable for use in CI pipelines and
 * encourages AI coding agents to satisfy constraints before code
 * integration.
 */

const fs = require('fs');
const path = require('path');

// Root directory of the project and source code
const ROOT_DIR = path.resolve(__dirname);
const SRC_DIR = path.join(ROOT_DIR, 'src');
const ACL_FILE = path.join(ROOT_DIR, 'architecture.acl');

// Helper: read all files recursively under a directory
function getAllJsFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  files.forEach((file) => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      getAllJsFiles(fullPath, fileList);
    } else if (file.endsWith('.js')) {
      fileList.push(fullPath);
    }
  });
  return fileList;
}

// Helper: read file and extract import/require statements
function getImports(file) {
  const content = fs.readFileSync(file, 'utf8');
  const importRegex = /import\s+[^';]+['"]([^'"]+)['"];?/g;
  const requireRegex = /require\(['"]([^'"]+)['"]\)/g;
  const imports = [];
  let match;
  while ((match = importRegex.exec(content))) {
    imports.push(match[1]);
  }
  while ((match = requireRegex.exec(content))) {
    imports.push(match[1]);
  }
  return imports;
}

// Helper: get layer name from a file path (controllers/usecases/domain/infrastructure)
function getLayerFromFile(file) {
  const relative = path.relative(SRC_DIR, file).replace(/\\/g, '/');
  const parts = relative.split('/');
  return parts[0];
}

// Parse ACL rules into structured objects
function parseACL(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  const rules = [];
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    rules.push(trimmed);
  });
  return rules;
}

// Rule evaluators

function checkDependency(rule) {
  // e.g. "domain has no dependencies" or "controllers depend on usecases"
  const noDepMatch = rule.match(/^(\w+) has no dependencies$/);
  if (noDepMatch) {
    const layer = noDepMatch[1];
    const files = getAllJsFiles(path.join(SRC_DIR, layer));
    let passed = true;
    const violations = [];
    files.forEach((file) => {
      const imports = getImports(file);
      imports.forEach((imp) => {
        // relative imports starting with '..' or './'
        if (imp.startsWith('..') || imp.startsWith('./')) {
          const importPath = path.resolve(path.dirname(file), imp);
          const importLayer = getLayerFromFile(importPath);
          if (importLayer && importLayer !== layer) {
            passed = false;
            violations.push(`${path.relative(ROOT_DIR, file)} imports ${imp}`);
          }
        }
      });
    });
    if (!passed) {
      return `Dependency rule failed: ${layer} has no dependencies\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  const depMatch = rule.match(/^(\w+) depend[s]? on (\w+)$/);
  if (depMatch) {
    const fromLayer = depMatch[1];
    const toLayer = depMatch[2];
    // ensure fromLayer files import only toLayer (and allowed infra/domain) but not to domain/infrastructure if not specified.
    const files = getAllJsFiles(path.join(SRC_DIR, fromLayer));
    const violations = [];
    files.forEach((file) => {
      const imports = getImports(file);
      imports.forEach((imp) => {
        if (imp.startsWith('..') || imp.startsWith('./')) {
          const importPath = path.resolve(path.dirname(file), imp);
          const importLayer = getLayerFromFile(importPath);
          if (importLayer && importLayer !== fromLayer && importLayer !== toLayer) {
            // ignore imports into node_modules (undefined)
            violations.push(`${path.relative(ROOT_DIR, file)} imports ${imp} (unexpected layer '${importLayer}')`);
          }
        }
      });
    });
    if (violations.length > 0) {
      return `Dependency rule failed: ${fromLayer} depend on ${toLayer}\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  return null;
}

function checkCommunication(rule) {
  // e.g. "all usecases publish domain events" or "domain events are asynchronous"
  if (/^all \w+ publish domain events$/.test(rule)) {
    const layer = rule.split(' ')[1];
    const files = getAllJsFiles(path.join(SRC_DIR, layer));
    const violations = [];
    files.forEach((file) => {
      const content = fs.readFileSync(file, 'utf8');
      // Search for publishEvent or publish pattern and ensure there's at least one call
      const publishRegex = /await\s+publish(Event)?\w*\s*\(/;
      if (!publishRegex.test(content)) {
        violations.push(`${path.relative(ROOT_DIR, file)} does not publish a domain event`);
      }
    });
    if (violations.length > 0) {
      return `Communication rule failed: ${rule}\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  if (/^domain events are asynchronous$/.test(rule)) {
    // We cannot statically verify that event handlers run asynchronously, but we can enforce that event publishing is awaited
    // Check usecase files for "await publishEvent("
    const layer = 'usecases';
    const files = getAllJsFiles(path.join(SRC_DIR, layer));
    const violations = [];
    files.forEach((file) => {
      const content = fs.readFileSync(file, 'utf8');
      if (content.includes('publishEvent(') && !content.match(/await\s+publishEvent\s*\(/)) {
        violations.push(`${path.relative(ROOT_DIR, file)} publishes domain events without awaiting`);
      }
    });
    if (violations.length > 0) {
      return `Communication rule failed: domain events are asynchronous\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  return null;
}

function checkState(rule) {
  // e.g. "only usecases mutate state"
  const match = rule.match(/^only (\w+) mutate state$/);
  if (match) {
    const allowedLayer = match[1];
    const dbCallPattern = /save\w*\(|db\.query\(/; // naive detection of DB operations
    const allFiles = getAllJsFiles(SRC_DIR);
    const violations = [];
    allFiles.forEach((file) => {
      const layer = getLayerFromFile(file);
      const content = fs.readFileSync(file, 'utf8');
      if (dbCallPattern.test(content) && layer !== allowedLayer && layer !== 'infrastructure') {
        violations.push(`${path.relative(ROOT_DIR, file)} performs database operation`);
      }
    });
    if (violations.length > 0) {
      return `State rule failed: only ${allowedLayer} mutate state\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  return null;
}

function checkTemporal(rule) {
  // e.g. "event handlers must be async"
  if (/^event handlers must be async$/.test(rule)) {
    // Inspect files under infrastructure for registrations via on(event, handler) and ensure handler is async
    const infraFiles = getAllJsFiles(path.join(SRC_DIR, 'infrastructure'));
    const violations = [];
    infraFiles.forEach((file) => {
      const content = fs.readFileSync(file, 'utf8');
      // find occurrences of on( ... )
      const onRegex = /on\s*\(\s*['"`][^'"`]+['"`],\s*(async\s+)?(\(?\w*\)?\s*=>|function)/g;
      let match;
      while ((match = onRegex.exec(content))) {
        const isAsync = Boolean(match[1]);
        if (!isAsync) {
          violations.push(`${path.relative(ROOT_DIR, file)} registers a synchronous event handler`);
        }
      }
    });
    if (violations.length > 0) {
      return `Temporal rule failed: event handlers must be async\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  return null;
}

function checkResource(rule) {
  // e.g. "max db queries per request = 3"
  const match = rule.match(/^max db queries per request\s*=\s*(\d+)$/);
  if (match) {
    const maxQueries = parseInt(match[1], 10);
    const layer = 'usecases';
    const files = getAllJsFiles(path.join(SRC_DIR, layer));
    const violations = [];
    files.forEach((file) => {
      const content = fs.readFileSync(file, 'utf8');
      const queryMatches = content.match(/save\w*\(|db\.query\(/g);
      const count = queryMatches ? queryMatches.length : 0;
      if (count > maxQueries) {
        violations.push(`${path.relative(ROOT_DIR, file)} performs ${count} DB operations (limit ${maxQueries})`);
      }
    });
    if (violations.length > 0) {
      return `Resource rule failed: max db queries per request = ${maxQueries}\n  Violations:\n    - ${violations.join('\n    - ')}`;
    }
    return null;
  }
  return null;
}

/**
 * Evaluate dependency rules collectively. Unify multiple dependency declarations
 * for the same layer. For example, if the ACL contains both
 * "usecases depend on domain" and "usecases depend on infrastructure" then
 * imports from either domain or infrastructure are permitted.
 *
 * @param {string[]} rules
 * @returns {string[]} list of error messages
 */
function checkDependencies(rules) {
  const failures = [];
  const noDeps = [];
  const depMap = {};
  // Collect declarations
  rules.forEach((rule) => {
    const noDepMatch = rule.match(/^(\w+) has no dependencies$/);
    const depMatch = rule.match(/^(\w+) depend[s]? on (\w+)$/);
    if (noDepMatch) {
      noDeps.push(noDepMatch[1]);
    } else if (depMatch) {
      const from = depMatch[1];
      const to = depMatch[2];
      if (!depMap[from]) depMap[from] = [];
      depMap[from].push(to);
    }
  });
  // Evaluate "has no dependencies"
  noDeps.forEach((layer) => {
    const files = getAllJsFiles(path.join(SRC_DIR, layer));
    const violations = [];
    files.forEach((file) => {
      const imports = getImports(file);
      imports.forEach((imp) => {
        if (imp.startsWith('..') || imp.startsWith('./')) {
          const importPath = path.resolve(path.dirname(file), imp);
          const importLayer = getLayerFromFile(importPath);
          if (importLayer && importLayer !== layer) {
            violations.push(`${path.relative(ROOT_DIR, file)} imports ${imp}`);
          }
        }
      });
    });
    if (violations.length > 0) {
      failures.push(`Dependency rule failed: ${layer} has no dependencies\n  Violations:\n    - ${violations.join('\n    - ')}`);
    }
  });
  // Evaluate "depend on"
  Object.entries(depMap).forEach(([fromLayer, allowedLayers]) => {
    const files = getAllJsFiles(path.join(SRC_DIR, fromLayer));
    const violations = [];
    files.forEach((file) => {
      const imports = getImports(file);
      imports.forEach((imp) => {
        if (imp.startsWith('..') || imp.startsWith('./')) {
          const importPath = path.resolve(path.dirname(file), imp);
          const importLayer = getLayerFromFile(importPath);
          if (
            importLayer &&
            importLayer !== fromLayer &&
            !allowedLayers.includes(importLayer)
          ) {
            violations.push(`${path.relative(ROOT_DIR, file)} imports ${imp} (unexpected layer '${importLayer}')`);
          }
        }
      });
    });
    if (violations.length > 0) {
      failures.push(`Dependency rule failed: ${fromLayer} depend on ${allowedLayers.join(' & ')}\n  Violations:\n    - ${violations.join('\n    - ')}`);
    }
  });
  return failures;
}

function runChecks(rules) {
  const failures = [];
  // Check dependency rules collectively
  failures.push(...checkDependencies(rules));
  // Check other rules individually
  rules.forEach((rule) => {
    // Skip dependency rules since they are processed above
    if (/^(\w+) has no dependencies$/.test(rule) || /^(\w+) depend[s]? on (\w+)$/.test(rule)) {
      return;
    }
    let msg = null;
    msg = msg || checkCommunication(rule);
    msg = msg || checkState(rule);
    msg = msg || checkTemporal(rule);
    msg = msg || checkResource(rule);
    if (msg) failures.push(msg);
  });
  return failures;
}

function main() {
  if (!fs.existsSync(ACL_FILE)) {
    console.error(`ACL file not found at ${ACL_FILE}`);
    process.exit(1);
  }
  const rules = parseACL(ACL_FILE);
  const failures = runChecks(rules);
  if (failures.length > 0) {
    console.error('Architecture constraint violations found:\n');
    failures.forEach((f) => console.error(f + '\n'));
    process.exit(1);
  }
  console.log('All architecture constraints satisfied ✅');
}

if (require.main === module) {
  main();
}