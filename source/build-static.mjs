// Builds the Athr office File project into a plain static site for GitHub Pages.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundleSite } from '/skills/platform/files/render/page-kit/bundle.mjs';
import * as esbuild from 'esbuild';

const kitDir = '/skills/platform/files/render/page-kit';
const kit = fs.realpathSync(path.join(kitDir, 'kit.js'));
// The File's own entry mounts FileRouter, which needs the hosted runtime. The static build mounts App directly.
const source = '/downloads/athr-office';
const project = '/downloads/athr-site-build/project';
fs.rmSync(project, { recursive: true, force: true });
fs.cpSync(source, project, { recursive: true });
fs.writeFileSync(path.join(project, 'src/main.tsx'), `import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './style.css';

createRoot(document.getElementById('root')!).render(<App />);
`);
const projectReal = fs.realpathSync(project);
const out = '/downloads/athr-site';

const kitModules = {
    react: 'React',
    'react/jsx-runtime': 'ReactJsxRuntime',
    'react/jsx-dev-runtime': 'ReactJsxRuntime',
    'react-dom': 'ReactDom',
    'react-dom/client': 'ReactDomClient',
    'react-router-dom': 'ReactRouterDom',
    'react-router': 'ReactRouterDom',
    '@instinct/files': 'Files',
};

const names = Object.keys((await import(pathToFileURL(kit).href)).Files);
const plugin = {
    name: 'page-kit',
    setup(build) {
        build.onResolve({ filter: /.*/ }, (a) => (kitModules[a.path] ? { path: a.path, namespace: 'page-kit' } : undefined));
        build.onLoad({ filter: /.*/, namespace: 'page-kit' }, (a) => ({
            contents: a.path === '@instinct/files'
                ? `export const { ${names.join(', ')} } = require(${JSON.stringify(kit)}).Files;`
                : `module.exports = require(${JSON.stringify(kit)}).${kitModules[a.path]};`,
            loader: 'js',
            resolveDir: kitDir,
        }));
    },
};

const site = await bundleSite({ esbuild, root: projectReal, kit: { names, plugin, allowed: (f) => f === kit } });
if (!site.files) {
    console.log(site.diagnostics.join('\n'));
    process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
const kitCss = fs.readFileSync(path.join(kitDir, 'kit.css'), 'utf8').replace(/url\("?\.\/([^")]+)"?\)/g, 'url("_instinct/kit/$1")');
site.files['main.css'] = `${kitCss}\n${new TextDecoder().decode(site.files['main.css'])}`;

for (const [name, contents] of Object.entries(site.files)) {
    const target = path.join(out, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
}
fs.mkdirSync(path.join(out, '_instinct/kit'), { recursive: true });
const fontDirs = [kitDir, '/skills/platform/files/assets/fonts'];
for (const dir of fontDirs) {
    for (const file of fs.readdirSync(dir).filter((n) => /\.(woff2?|ttf|otf)$/.test(n))) {
        fs.copyFileSync(path.join(dir, file), path.join(out, '_instinct/kit', file));
    }
}
// The File's own floor-plan illustration doubles as the tab icon.
fs.copyFileSync(path.join(project, 'src/photos/office-plan.png'), path.join(out, 'favicon.png'));

const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#EFDCC2">
<title>مقر أثر الافتراضي</title>
<link rel="icon" href="favicon.png">
<link rel="stylesheet" href="main.css">
</head>
<body>
<div id="root"></div>
<script src="main.js"></script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);
// GitHub Pages must not run Jekyll, or it drops the _instinct folder.
fs.writeFileSync(path.join(out, '.nojekyll'), '');

console.log('files:', Object.keys(site.files).join(', '));
console.log('--- index.html ---');
console.log(html);
console.log('--- warnings ---');
console.log(site.diagnostics.join('\n') || '(none)');
