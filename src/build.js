// Rebuilds tools.js and api/_lib/verify.js. The result is the same every time, byte for byte.
// 1. Get esbuild 0.28.2 (npm install esbuild@0.28.2 in a folder outside this project).
// 2. In another folder, get the two libraries at the exact versions that Krutez uses:
//      git clone https://github.com/paulmillr/noble-hashes && git -C noble-hashes checkout c8d739c
//      git clone https://github.com/paulmillr/noble-curves && git -C noble-curves checkout 1c5358e
// 3. NOBLE=/that/folder ESBUILD=/first/folder/node_modules/esbuild node src/build.js
const path = require('path'), esbuild = require(process.env.ESBUILD || 'esbuild'), at = (...p) => path.join(__dirname, '..', ...p);
const noble = { name: 'noble', setup(b) { b.onResolve({ filter: /^@noble\/(hashes|curves)\// }, a => { const [, lib, file] = /^@noble\/(hashes|curves)\/(.*)\.js$/.exec(a.path); return { path: path.join(process.env.NOBLE, 'noble-' + lib, 'src', file + '.ts') }; }); } };
const all = { bundle: true, minify: true, loader: { '.txt': 'text' }, plugins: [noble], tsconfigRaw: '{}', banner: { js: '/* Krutez. Includes @noble/hashes and @noble/curves, (c) 2022 Paul Miller, MIT licence. */' } };
Promise.all([
  esbuild.build({ ...all, entryPoints: [at('src/tools.js')], outfile: at('tools.js'), format: 'iife', globalName: 'KZ', target: 'es2020' }),
  esbuild.build({ ...all, entryPoints: [at('src/verify.js')], outfile: at('api/_lib/verify.js'), format: 'cjs', platform: 'node' })
]).then(() => console.log('Built with esbuild ' + esbuild.version));
