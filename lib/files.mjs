/**
 * All output names are planned before conversion. An absent destination is
 * published atomically without replacement. Edits use the version of the bytes
 * actually read. The short-lived lock serializes the final check and rename
 * across the CLI, MCP and sidecar processes.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  chmodSync, closeSync, existsSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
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

// A writer never reclaims a lock just because the file is old. A user may
// suspend their machine, and a slow volume can keep a live writer busy.
const EMPTY_LOCK_GRACE_MS = 2_000;
const RETRY_MS = [4, 8, 16, 32, 48];
const transient = err => ['EPERM', 'EACCES', 'EBUSY'].includes(err.code);
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const busy = () => Object.assign(new Error('Another save is in progress. Wait for it to finish, then reload or save a copy.'), { code: 'LOCK_BUSY' });
const changedDraft = () => Object.assign(new Error('The interrupted draft has changed. Reopen the workbook to review it.'), { code: 'VERSION_CONFLICT' });

function isPidAlive(pid) {
  if (pid === process.pid) return true;
  try { process.kill(pid, 0); return true; }
  catch (err) { return err.code !== 'ESRCH'; }
}

export function lockPathFor(targetPath) {
  const canon = canonicalPath(targetPath);
  const key = basename(canon).normalize('NFC').toLowerCase();
  return join(dirname(canon), `.xmind-${fileDigest(key).slice(0, 24)}.lock`);
}

// Mark ownership only after 'wx' succeeds. On ENOSPC or a failed flush, clean
// up our own partial entry without unlinking an existing file or replacement.
function writeFresh(path, content, encoding = 'utf8', flush = false) {
  const fd = openSync(path, 'wx', 0o600);
  let incomplete;
  try {
    writeFileSync(fd, content, { encoding });
    if (flush) fsyncSync(fd);
  } catch (err) {
    try { incomplete = fstatSync(fd, { bigint: true }); } catch { /* Keep the original write error. */ }
    throw err;
  } finally {
    closeSync(fd);
    if (incomplete) {
      try {
        const now = lstatSync(path, { bigint: true });
        if (now.dev === incomplete.dev && now.ino === incomplete.ino && now.isFile()) unlinkSync(path);
      } catch { /* Do not hide the original write error. */ }
    }
  }
}

function readLock(path) {
  try {
    const st = lstatSync(path);
    if (!st.isFile() || st.size > 512 || st.nlink > 1) throw busy();
    const raw = readFileSync(path, 'utf8');
    const [owner, , token, digest] = raw.split('\n');
    const pid = Number(owner);
    const valid = Number.isSafeInteger(pid) && pid > 0 && pid <= 0x7fffffff;
    const abandoned = valid ? !isPidAlive(pid) : Date.now() - st.mtimeMs > EMPTY_LOCK_GRACE_MS;
    return { raw, token, digest, abandoned };
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

function removeOwned(path, raw) {
  for (let n = 0; ; n++) {
    try {
      if (readLock(path)?.raw !== raw) return false;
      unlinkSync(path);
      return true;
    } catch (err) {
      if (err.code === 'ENOENT') return false;
      if (!transient(err) || n >= RETRY_MS.length) throw err;
      pause(RETRY_MS[n]);
    }
  }
}

// A lock names exactly one staging file in its own directory. Never take a
// path from the record or glob for other users' files, including older builds'
// unassociated .tmp files. Read-only calls only advertise a verified draft.
const stagePath = (lock, token) => lock.slice(0, -5) + '-' + token + '.tmp';

function draftAt(lock, record) {
  if (!record?.abandoned || !/^[a-f0-9]{32}$/.test(record.token) || !/^[a-f0-9]{64}$/.test(record.digest)) return null;
  const path = stagePath(lock, record.token);
  const st = entry(path);
  if (!st) return null;
  if (!st.isFile() || st.nlink > 1 || st.size > 100 * 1024 * 1024) throw changedDraft();
  const version = fileVersion(path);
  if (version === null) return null;
  return { path, version, complete: version === record.digest };
}

export function interruptedDraft(target) {
  try {
    const lock = lockPathFor(target);
    const record = readLock(lock);
    const draft = draftAt(lock, record);
    if (draft?.complete) return { id: record.token, file_version: draft.version, file_path: draft.path };
  } catch { /* A busy writer or an inaccessible lock must not prevent reading. */ }
  return null;
}

function preserveDraft(lock, record, target) {
  // A process can die between publishing with link() and removing its staging
  // name. The destination is already complete in that case.
  if (/^[a-f0-9]{32}$/.test(record.token)) {
    const temp = stagePath(lock, record.token);
    const st = entry(temp);
    if (st?.isFile() && st.nlink > 1 && entry(target)?.isFile() && sameFile(temp, target) &&
        record.digest === fileVersion(target) && readLock(lock)?.raw === record.raw) {
      unlinkSync(temp);
      return null;
    }
  }
  const draft = draftAt(lock, record);
  if (!draft) return null;
  // An interrupted copy is never silently substituted for the original.
  // A deterministic name allows the next recovery to resume after a crash.
  let copy = join(dirname(lock), `Recovered-${record.token}.${draft.complete ? 'xmind' : 'partial'}`);
  const bytes = readFileSync(draft.path);
  if (fileDigest(bytes) !== draft.version) throw changedDraft();
  try { writeFresh(copy, bytes, undefined, true); }
  catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const st = entry(copy);
    if (!st?.isFile() || st.size !== bytes.length || fileVersion(copy) !== draft.version) {
      // Preserve a colliding user file or a partial recovery from a second crash.
      copy = nextFreePath(copy);
      writeFresh(copy, bytes, undefined, true);
    }
  }
  if (readLock(lock)?.raw !== record.raw) throw busy();
  unlinkSync(draft.path);
  return { file_path: copy, file_version: draft.version, complete: draft.complete };
}

function ownerRecord(token = randomUUID().replaceAll('-', ''), digest = '') {
  return `${process.pid}\n${Date.now()}\n${token}\n${digest}`;
}

// Only the holder of the recovery gate may retire an abandoned lock. A
// contender that saw the same dead PID must re-read the lock *under* that
// gate. If the recovery itself was interrupted, the same rule applies to its
// gate. Bound nesting to avoid unbounded work on damaged directories.
function retire(lock, observed, recover, depth) {
  if (depth >= 5) throw busy();
  const gate = lock + '.reap', ticket = ownerRecord();
  acquire(gate, ticket, null, depth + 1);
  try {
    const current = readLock(lock);
    if (!current?.abandoned || current.raw !== observed.raw) return;
    if (recover) recover(current);
    removeOwned(lock, current.raw);
  } finally { removeOwned(gate, ticket); }
}

function acquire(lock, raw, recover, depth = 0) {
  let contention = false;
  for (let n = 0; ; n++) {
    try {
      try {
        writeFresh(lock, raw);
        return;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
      contention = true;
      const owner = readLock(lock);
      if (owner && !owner.abandoned) throw busy();
      if (owner) retire(lock, owner, recover, depth);
      if (n >= RETRY_MS.length) throw busy();
    } catch (err) {
      // NTFS can briefly reject a new open while a previous handle is
      // being closed. Don't turn a permanent access denial into a conflict.
      if (!transient(err)) throw err;
      if (n >= RETRY_MS.length) throw contention ? busy() : err;
      pause(RETRY_MS[n]);
    }
  }
}

export function recoverInterruptedDraft(target, id) {
  const lock = lockPathFor(target);
  const observed = readLock(lock);
  if (!observed?.abandoned || !id || observed.token !== id) throw changedDraft();
  let result;
  retire(lock, observed, current => {
    if (current.token !== id || !draftAt(lock, current)?.complete) throw changedDraft();
    result = preserveDraft(lock, current, target);
  }, 0);
  if (!result) throw changedDraft();
  return result;
}

export function atomicWriteFileSync(targetPath, content, encoding = 'utf8', { expectedVersion, workbookDigest } = {}) {
  const target = resolve(expandUserPath(targetPath));
  const dir = dirname(target);
  mkdirSync(dir, { recursive: true });
  const lock = lockPathFor(target);
  const token = randomUUID().replaceAll('-', '');
  const ticket = ownerRecord(token, workbookDigest);
  const tmp = stagePath(lock, token);
  let locked = false, staged = false, recovery;
  try {
    if (expectedVersion !== undefined) {
      acquire(lock, ticket, record => { recovery = preserveDraft(lock, record, target) ?? recovery; });
      locked = true;
      if (expectedVersion === null && entry(target)) checkVersion(target, null, 'exists');
      if (expectedVersion !== null) checkVersion(target, expectedVersion);
    }
    writeFresh(tmp, content, encoding, true);
    staged = true;
    if (locked && readLock(lock)?.raw !== ticket) throw busy();
    if (expectedVersion === null) {
      // link(2) refuses to replace a destination created by a different app.
      try {
        linkSync(tmp, target);
        return recovery;
      } catch (err) {
        if (err.code === 'EEXIST') checkVersion(target, null, 'exists');
        if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'ENOSYS', 'EINVAL', 'EXDEV'].includes(err.code)) throw err;
      }
      if (entry(target)) checkVersion(target, null, 'exists');
      try { renameSync(tmp, target); }
      catch (err) {
        if (err.code !== 'EXDEV') throw err;
        try { writeFileSync(target, content, { encoding, mode: 0o600, flag: 'wx', flush: true }); }
        catch (wxErr) {
          if (wxErr.code === 'EEXIST') checkVersion(target, null, 'exists');
          throw wxErr;
        }
      }
      return recovery;
    }
    for (let attempt = 0; ; attempt++) {
      const old = entry(target);
      if (old && !old.isFile()) throw new Error(`Refusing to replace a non-regular file: ${target}`);
      if (old) chmodSync(tmp, old.mode & 0o777);
      if (locked) {
        checkVersion(target, expectedVersion);
        if (readLock(lock)?.raw !== ticket) throw busy();
      }
      try { renameSync(tmp, target); return recovery; }
      catch (err) {
        if (attempt >= RETRY_MS.length || !transient(err)) throw err;
        pause(RETRY_MS[attempt]);
      }
    }
  } catch (err) {
    if (recovery) err.recovery = recovery;
    throw err;
  } finally {
    if (staged) { try { unlinkSync(tmp); } catch {} }
    if (locked) { try { removeOwned(lock, ticket); } catch {} }
  }
}
