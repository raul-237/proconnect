process.chdir(__dirname);
require('node:fs').cpSync('public', 'dist', { recursive: true });
// Export autonome pour ouvrir l'interface sans serveur ni CDN.
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const read = (path) => readFileSync(path, 'utf8');
const css = read('style.css').replace(
  /url\('([^']+\.woff2)'\)/g,
  (_, path) => "url('data:font/woff2;base64," + readFileSync(path).toString('base64') + "')",
);
const page = read('index.html')
  .replace(
    'src/assets/proconnect-plus.jpeg',
    () => 'data:image/jpeg;base64,' + readFileSync('src/assets/proconnect-plus.jpeg').toString('base64'),
  )
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + css + '</style>')
  .replace(
    /<script src="([^"]+)"><\/script>/g,
    (_, path) => '<script>' + read(path).replace(/<\/script/gi, '<\\/script') + '</script>',
  );
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', page);

function modules(bundle, styles) {
  for (const view of ['products', 'stock', 'orders', 'sales', 'barter', 'finance']) {
    const products = read(view + '.html')
      .replace(
        'src/assets/proconnect-plus.jpeg',
        () =>
          'data:image/jpeg;base64,' + readFileSync('src/assets/proconnect-plus.jpeg').toString('base64'),
      )
      .replace(
        '<link rel="stylesheet" href="products.css">',
        () =>
          '<style>' + css.split('/* Theme Spectrums */')[0] + read('products.css') + styles + '</style>',
      )
      .replace(
        '<script src="' + view + '.js"></script>',
        () => '<script>' + read(view + '.js') + '</script>',
      );
    writeFileSync(
      'dist/' + view + '.html',
      products.replace(
        '</body>',
        () =>
          '<script type="module">' + bundle.replace(/<\/script/gi, '<\\/script') + '</script></body>',
      ),
    );
  }
}

// Keep the dashboard self-contained like the other pages served by the Node API.
async function dashboard() {
  const { build } = await import('vite');
  const { output: shared } = await build({
    configFile: false,
    build: { write: false, assetsInlineLimit: 1000000, rollupOptions: { input: 'src/modules.jsx' } },
  });
  modules(
    shared.find((asset) => asset.isEntry).code,
    shared.find((asset) => asset.fileName.endsWith('.css')).source,
  );
  const { output } = await build({ build: { write: false } });
  const entry = output.find((asset) => asset.isEntry);
  const css = output.find((asset) => asset.fileName.endsWith('.css'));
  if (!entry || !css) throw new Error('Compilation du tableau de bord incomplète.');
  writeFileSync(
    'dist/dashboard.html',
    read('dashboard.html')
      .replace('</head>', () => '<style>' + css.source + '</style></head>')
      .replace(
        '<script type="module" src="/src/dashboard.jsx"></script>',
        () => '<script type="module">' + entry.code.replace(/<\/script/gi, '<\\/script') + '</script>',
      ),
  );
}
dashboard().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
