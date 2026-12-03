//==========================================================================================================================================
//                                                        THREERESOLVER.MJS
//==========================================================================================================================================
// 🧩 The levels load three.js through the bare specifiers an import map provides in the browser. Node has no
//    import map, so this hook teaches it the same two names and points them at the one vendored build in the
//    repository — the generators under test are then byte-identical to the ones the page runs.

import path from 'node:path';
import { pathToFileURL } from 'node:url';

const Vendor = path.resolve(import.meta.dirname, '..', '..', 'Tools', 'StudioKitViewer', 'vendor', 'three');
const AddonPrefix = 'three/addons/';

export async function resolve(Specifier, Context, NextResolve) {
  if (Specifier === 'three') {
    return { url: pathToFileURL(path.join(Vendor, 'three.module.js')).href, shortCircuit: true };
  }
  if (Specifier.startsWith(AddonPrefix)) {
    const Tail = Specifier.slice(AddonPrefix.length);
    return { url: pathToFileURL(path.join(Vendor, 'examples', 'jsm', Tail)).href, shortCircuit: true };
  }
  return NextResolve(Specifier, Context);
}
