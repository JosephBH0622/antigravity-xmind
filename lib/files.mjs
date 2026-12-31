/**
 * All output names are planned before conversion. An absent destination is
 * published atomically without replacement. Edits use the version of the bytes
 * actually read. The short-lived lock serializes the final check and rename
 * across the CLI, MCP and sidecar processes.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync,
  realpathSync, renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, resolve } from 'node:path';

export function expandUserPath(rawPath) {
  const s = String(rawPath || '').trim();
  if (s === '~') return homedir();
  return /^~[\\/]/.test(s) ? join(homedir(), s.slice(2)) : s;
}

export const fileDigest = bytes => createHash('sha256').update(bytes).digest('hex');
export function fileVersion(file) {
  try { return fileDigest(readFileSync(file)); }
  catch (err) { if (err.code === 'ENOENT') return null; throw err; }
}

function entry(file) {
  try { return lstatSync(file); }
  catch (err) { if (err.code === 'ENOENT') return null; throw err; }
}

const realpath = typeof realpathSync.native === 'function' ? realpathSync.native : realpathSync;

export function canonicalPath(file) {
  const resolved = resolve(expandUserPath(file));
  try { return realpath(resolved); }
  catch {
    try { return join(realpath(dirname(resolved)), basename(resolved)); }
    catch { return resolved; }
  }
}

/** True for symlink/firmlink/APFS-Unicode/case aliases of the same directory entry, false for distinct hardlinks. */
export function samePathAlias(a, b) {
  if (!a || !b) return false;
  const ca = canonicalPath(a);
  const cb = canonicalPath(b);
  if (ca === cb) return true;
  return ca.normalize('NFC') === cb.normalize('NFC') && sameFile(a, b);
}

export function sameFile(a, b) {
  if (!a || !b) return false;
  a = resolve(expandUserPath(a));
  b = resolve(expandUserPath(b));
  if (a === b) return true;
  if (!existsSync(a) || !existsSync(b)) return false;
  if (realpathSync(a) === realpathSync(b)) return true;
  const x = statSync(a, { bigint: true });
  const y = statSync(b, { bigint: true });
  return x.ino !== 0n && x.dev === y.dev && x.ino === y.ino;
}

export function nextFreePath(candidate, inputs = []) {
  const original = resolve(expandUserPath(candidate));
  const ext = extname(original);
  const stem = basename(original, ext);
  let out = original;
  for (let n = 2; entry(out) || inputs.some(src => sameFile(out, src)); n++) {
    out = join(dirname(original), `${stem}_${n}${ext}`);
  }
  return out;
}

/** A default name never grants overwrite permission, even with --overwrite. */
export function planOutput(candidate, { automatic = false, inputs = [], overwrite = false } = {}) {
  if (!expandUserPath(candidate)) throw new Error('An output path is required.');
  const path = automatic ? nextFreePath(candidate, inputs) : resolve(expandUserPath(candidate));
  if (inputs.some(src => sameFile(path, src))) {
    throw new Error(`The output must be different from every input file: ${path}`);
  }
  const existing = entry(path);
  if (!existing) return { path, expectedVersion: null };
  if (existing.isSymbolicLink() || !existing.isFile()) throw new Error(`Expected a regular output file: ${path}`);
  if (overwrite !== true) {
    throw Object.assign(new Error(`Output already exists. Choose another name or explicitly enable overwrite: ${path}`), { code: 'OUTPUT_EXISTS' });
  }
  return { path, expectedVersion: fileVersion(path) };
}

export function checkVersion(file, expected, actual = fileVersion(file)) {
  if (expected !== actual) {
    throw Object.assign(new Error(`File changed on disk. Reload or save a separate copy: ${file}`), { code: 'VERSION_CONFLICT' });
  }
}

const STALE_LOCK_AGE_MS = 30_000;

function isPidAlive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

export function lockPathFor(targetPath) {
  const canon = canonicalPath(targetPath);
  const key = basename(canon).normalize('NFC').toLowerCase();
  return join(dirname(canon), `.xmind-${fileDigest(key).slice(0, 24)}.lock`);
}

function acquireWriteLock(lock) {
  const payload = `${process.pid}\n${Date.now()}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(lock, payload, { flag: 'wx', mode: 0o600 });
      return;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      let raw = '';
      let st = null;
      try {
        st = lstatSync(lock);
        raw = st.isFile() ? readFileSync(lock, 'utf8') : '';
      } catch (readErr) {
        if (readErr.code === 'ENOENT') continue;
      }
      const [pidStr, tsStr] = String(raw || '').trim().split(/\s+/);
      const pid = Number(pidStr);
      const ts = Number(tsStr);
      const age = st ? Date.now() - (Number.isFinite(ts) && ts > 0 ? ts : st.mtimeMs) : 0;
      const deadPid = Number.isSafeInteger(pid) && pid > 0 && !isPidAlive(pid);
      const corruptOrExpired = (!Number.isSafeInteger(pid) || pid <= 0) ? age > 2000 : age > STALE_LOCK_AGE_MS;
      if (deadPid || corruptOrExpired) {
        try { unlinkSync(lock); continue; } catch {}
      }
      throw new Error(`Another save is in progress. Retry after it finishes: ${lock}`);
    }
  }
  throw new Error(`Another save is in progress. Retry after it finishes: ${lock}`);
}

export function atomicWriteFileSync(targetPath, content, encoding = 'utf8', { expectedVersion } = {}) {
  const target = resolve(expandUserPath(targetPath));
  const dir = dirname(target);
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `.xmind-${randomUUID()}.tmp`);
  const lock = lockPathFor(target);
  let locked = false;
  try {
    writeFileSync(tmp, content, { encoding, mode: 0o600, flag: 'wx', flush: true });
    if (expectedVersion === null) {
      // link(2) fails atomically if another writer claimed the same name.
      // Fall back to a locked non-overwrite publish on ExFAT, SMB and CloudStorage mounts.
      try {
        linkSync(tmp, target);
        return;
      } catch (err) {
        if (err.code === 'EEXIST') checkVersion(target, null, 'exists');
        if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'ENOSYS', 'EINVAL', 'EXDEV'].includes(err.code)) throw err;
      }
      acquireWriteLock(lock);
      locked = true;
      if (entry(target)) checkVersion(target, null, 'exists');
      try {
        renameSync(tmp, target);
      } catch (err) {
        if (err.code !== 'EXDEV') throw err;
        try { writeFileSync(target, content, { encoding, mode: 0o600, flag: 'wx', flush: true }); }
        catch (wxErr) {
          if (wxErr.code === 'EEXIST') checkVersion(target, null, 'exists');
          throw wxErr;
        }
      }
      return;
    }
    if (expectedVersion !== undefined) {
      acquireWriteLock(lock);
      locked = true;
    }
    for (let attempt = 0; ; attempt++) {
      const old = entry(target);
      if (old && !old.isFile()) throw new Error(`Refusing to replace a non-regular file: ${target}`);
      if (old) chmodSync(tmp, old.mode & 0o777);
      if (expectedVersion !== undefined) checkVersion(target, expectedVersion);
      try { renameSync(tmp, target); return; }
      catch (err) {
        if (attempt >= 3 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 8 * (attempt + 1));
      }
    }
  } finally {
    if (locked) { try { unlinkSync(lock); } catch {} }
    try { unlinkSync(tmp); } catch {}
  }
}
