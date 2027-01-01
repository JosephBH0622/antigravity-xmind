// Imported only by test child processes, before the unmodified packaged CLI.
// Limit synthetic filesystem faults to that process's disposable test directory.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, resolve } from 'node:path';

const mode = process.env.XMIND_TEST_FAULT;
// The runner can expose one directory as both RUNNER~1 and runneradmin.
// The writer uses the native canonical spelling for its staging file.
const cwd = fs.statSync('.', { bigint: true });
function local(path) {
  if (typeof path !== 'string') return false;
  const parent = dirname(resolve(path));
  const dir = fs.statSync(parent, { bigint: true });
  return cwd.ino !== 0n ? cwd.dev === dir.dev && cwd.ino === dir.ino
    : fs.realpathSync.native(parent) === fs.realpathSync.native('.');
}
const { renameSync, openSync, fsyncSync, linkSync } = fs;
let errors = 0;
const fail = code => { throw Object.assign(new Error('Simulated ' + code), { code }); };
fs.openSync = (path, flags, ...rest) => {
  if (flags === 'wx' && String(path).endsWith('.lock') && local(path)) {
    if (mode === 'temporary' && errors++ < 2) fail('EPERM');
    if (mode === 'denied') fail('EACCES');
  }
  return openSync(path, flags, ...rest);
};
fs.fsyncSync = fd => {
  if (mode === 'disk-full') fail('ENOSPC');
  return fsyncSync(fd);
};
fs.renameSync = (from, to) => {
  if (mode === 'interrupt' && local(from) && from.endsWith('.tmp') && local(to)) process.exit(79);
  return renameSync(from, to);
};
fs.linkSync = (from, to) => {
  const result = linkSync(from, to);
  if (mode === 'after-link' && local(from) && from.endsWith('.tmp') && local(to)) process.exit(78);
  return result;
};
syncBuiltinESMExports();
