import { register } from 'node:module';

const loaderCode = `
import { pathToFileURL } from 'node:url';
import path from 'node:path';

export async function resolve(specifier, resolveOrigin, nextResolve) {
  if (specifier === 'three') {
    const resolved = path.resolve(process.cwd(), 'vendor/three.module.min.js');
    return { shortCircuit: true, url: pathToFileURL(resolved).href };
  }
  return nextResolve(specifier, resolveOrigin);
}
`;

register('data:text/javascript,' + encodeURIComponent(loaderCode), import.meta.url);
