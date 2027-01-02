// Independent upstream Electron control. No access to the user's host app.
const {app, BrowserWindow} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
assert.equal(process.versions.electron,'44.9.1');
assert.equal(process.versions.chrome,'152.0.7977.167');
assert.ok(process.execPath.includes('/xmind-official/electron-control/'));
const file = path.resolve(app.commandLine.getSwitchValue('qa-sample'),'window.html');
assert.ok(file.includes('/keyboard-electron') && fs.existsSync(file));
const option = 'DelayUpdateWindowsAfterTextInputStateChanged';
const pair = app.commandLine.getSwitchValue('qa-control');
assert.ok(['electronStock','electronOverwritten','electronImmediate','electronBundled','electronMerged'].includes(pair));
if (pair==='electronBundled'||pair==='electronMerged') {
  // Reproduce the two feature lists observed in the disposable desktop app.
  app.commandLine.appendSwitch('disable-features','FedCm');
  app.commandLine.appendSwitch('disable-features','FedCm,CalculateNativeWinOcclusion');
}
const before = app.commandLine.getSwitchValue('disable-features');
if(pair==='electronMerged'){
  const {configureMacTextInput}=require('./host-input.cjs');
  assert.equal(configureMacTextInput(app),true);
  assert.equal(configureMacTextInput(app),false);
  assert.equal(app.commandLine.getSwitchValue('disable-features'),before+','+option);
}
if (pair === 'electronOverwritten') app.commandLine.appendSwitch('disable-features', 'ThrottleResizeIpc');
if (pair === 'electronImmediate') {
  const retained = before.split(',').filter(Boolean);
  const options = new Set([...retained,option]);
  app.commandLine.removeSwitch('disable-features');
  app.commandLine.appendSwitch('disable-features',[...options].join(','));
}
const checked = () => app.commandLine.getSwitchValue('disable-features').split(',').includes(option);
const after = checked();
let main;
app.whenReady().then(async()=>{
  fs.writeFileSync(path.join(path.dirname(file),'effective.json'),JSON.stringify({pair,before:before.split(',').includes(option),after,ready:checked(),retained:app.commandLine.getSwitchValue('disable-features'),electron:process.versions.electron,chrome:process.versions.chrome}));
  main=new BrowserWindow({width:1140,height:950,show:true,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
  await main.loadFile(file); main.show();main.focus();
});
app.on('window-all-closed',()=>app.quit());
