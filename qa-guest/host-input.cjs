'use strict';

// For the Electron maintainer, in the application main process only.
// Call after the application's own switch setup, synchronously before ready.
function configureMacTextInput(app, platform = process.platform) {
  if (platform !== 'darwin') return false;
  if (app.isReady()) throw new Error('Configure text input before Electron is ready');
  const name = 'disable-features';
  const feature = 'DelayUpdateWindowsAfterTextInputStateChanged';
  const command = app.commandLine;
  const existing = command.getSwitchValue(name);
  if (existing.split(',').some(entry => entry.trim() === feature)) return false;
  const merged = existing ? existing + ',' + feature : feature;
  command.removeSwitch(name);
  command.appendSwitch(name, merged);
  return true;
}

module.exports = { configureMacTextInput };
