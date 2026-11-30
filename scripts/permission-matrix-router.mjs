// Express 4 conserva el nombre original de cada parámetro del montaje en layer.keys.
function mountPath(layer) {
  if (layer.regexp.fast_slash) return '';
  let key = 0;
  const path = layer.regexp.source.replace(/^\^/, '').replace(/\\\/\?\(\?=\\\/\|\$\)$/, '')
    .replaceAll('(?:\\/([^/]+?))', () => '/:' + layer.keys[key++].name)
    .replaceAll('\\/', '/');
  if (key !== layer.keys.length || /[()[\]|^$\\]/.test(path)) {
    throw new Error(`Montaje Express sin interpretar: ${layer.regexp}`);
  }
  return path;
}

export function inspectMountedRoutes(router) {
  const rows = [];
  function visit(stack, prefix, inherited) {
    const previous = [...inherited];
    for (const layer of stack) {
      if (layer.route) {
        for (const path of [].concat(layer.route.path)) {
          if (typeof path !== 'string') throw new Error(`Ruta sin interpretar: ${path}`);
          const fullPath = prefix + (path === '/' ? '' : path) || '/';
          const applicable = previous.filter(entry => entry.layer.regexp.test(fullPath.slice(entry.prefix.length) || '/'));
          for (const method of Object.keys(layer.route.methods).filter(method => layer.route.methods[method])) {
            const own = layer.route.stack.filter(step => !step.method || step.method === method);
            rows.push({ method: method.toUpperCase(), path: fullPath, handlers: [
              ...applicable.map(entry => entry.layer.handle), ...own.map(step => step.handle)
            ] });
          }
        }
      } else if (layer.handle.stack && layer.name === 'router') {
        visit(layer.handle.stack, prefix + mountPath(layer), previous);
      } else {
        previous.push({ layer, prefix });
      }
    }
  }
  visit(router.stack, '', []);
  return rows;
}

// server.js también monta rutas literales directamente en app. No iniciar el listener ni los workers.
export function directServerRoutes(source) {
  const matches = source.matchAll(/^\s*app\.(get|post|put|patch|delete|all|head|options)\(\s*([^\n,]+)/gm);
  const rows = [];
  for (const [, method, argument] of matches) {
    const literal = /^(['"])([^'"]+)\1$/.exec(argument.trim());
    if (!literal) throw new Error(`Revisar el montaje directo app.${method}(${argument})`);
    if (literal[2].startsWith('/api/')) rows.push({ method: method.toUpperCase(), path: literal[2].slice(4) });
  }
  return rows;
}
