import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const ts = require('typescript');

// Execute actual declarations with explicit boundary doubles, without starting
// the application's HTTP listener or opening its configured database.
export function loadSourceBindings(filename, names, dependencies = {}) {
  const visited = new Set();
  function declaration(file, name) {
    const key = path.resolve(file) + ':' + name;
    if (visited.has(key)) throw new Error(`Cyclic source binding: ${key}`);
    visited.add(key);
    const source = fs.readFileSync(file, 'utf8');
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const found = [];
    function visit(node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) found.push(`const ${node.getText(tree)};`);
      ts.forEachChild(node, visit);
    }
    visit(tree);
    if (found.length > 1) throw new Error(`Ambiguous binding: ${name}`);
    if (found.length) return found[0];
    for (const node of tree.statements) {
      if (!ts.isImportDeclaration(node) || !node.moduleSpecifier.text.startsWith('.')) continue;
      const bindings = node.importClause?.namedBindings;
      const imported = bindings && ts.isNamedImports(bindings) && bindings.elements.find(item => item.name.text === name);
      if (!imported) continue;
      const base = path.resolve(path.dirname(file), node.moduleSpecifier.text);
      const target = [base, ...['.ts','.tsx','.js','.jsx','.mjs'].map(ext => base + ext), ...['.ts','.js'].map(ext => path.join(base,'index'+ext))].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      if (!target) throw new Error(`Missing source module: ${base}`);
      return declaration(target, imported.propertyName?.text || name).replace(/^const \w+/, `const ${name}`);
    }
    throw new Error(`Missing binding: ${name} in ${file}`);
  }
  const code = ts.transpileModule(names.map(name => declaration(filename, name)).join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  return new Function(...Object.keys(dependencies), `${code}\nreturn { ${names.join(',')} };`)(...Object.values(dependencies));
}
