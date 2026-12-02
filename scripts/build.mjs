import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Algunos equipos con antivirus bloquean el borrado de los temporales de
// esbuild en %TEMP%. Usamos una carpeta local para que el build sea fiable.
const temp = fileURLToPath(new URL('../.tmp-build/', import.meta.url));
process.env.TEMP = temp;
process.env.TMP = temp;
process.env.TMPDIR = temp;
mkdirSync(temp, { recursive: true });

try {
  const { build } = await import('vite');
  await build();
} finally {
  try {
    rmSync(temp, { recursive: true, force: true });
  } catch {}
}
