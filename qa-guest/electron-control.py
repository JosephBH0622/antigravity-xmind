from pathlib import Path
import os,hashlib,platform,subprocess,tarfile,base64,json,plistlib
assert os.environ['GITHUB_ACTIONS']=='true' and os.environ['RUNNER_ENVIRONMENT']=='github-hosted'
cpu='arm64' if platform.machine()=='arm64' else 'x64'
zipname='electron-v44.9.1-darwin-'+cpu+'.zip'
expected={'arm64':'ff597552c9c7b0b16c39a7fb93a346ee7148afbd372ebcf0c18415482c49fbea','x64':'27afc06d37b32b637d27fb20730a4ae7c2ce5a4d9351d84b9faf42f1f9dd6017'}[cpu]
out=Path(os.environ['RUNNER_TEMP'])/'xmind-official/electron-control'
out.mkdir()
def run(*cmd):subprocess.run([str(x) for x in cmd],check=True)
run('curl','--disable','--proto','=https','-fsSL','--retry','3','--max-time','260','https://github.com/electron/electron/releases/download/v44.9.1/'+zipname,'-o',out/zipname)
assert hashlib.sha256((out/zipname).read_bytes()).hexdigest()==expected
run('ditto','-x','-k',out/zipname,out)
app=out/'Electron.app'
# The stock development ZIP is distributed as a runtime for apps to
# package. Pin its digest to BOTH GitHub Releases and the npm manifest.
manifest=out/'electron-44.9.1.tgz'
run('curl','--disable','--proto','=https','-fsSL','--retry','3','--max-time','60','https://registry.npmjs.org/electron/-/electron-44.9.1.tgz','-o',manifest)
assert base64.b64encode(hashlib.sha512(manifest.read_bytes()).digest()).decode()=='x/tECFFDa2OFNjMObFH0EGKWrCnFZPOR1wP2iMIVt0STecGl8FmDXdaiaryY0kf8mtw9kSLP2yK8dfdaWkfDmw=='
with tarfile.open(manifest,'r:gz') as t:assert json.load(t.extractfile('package/checksums.json'))[zipname]==expected
assert plistlib.loads((app/'Contents/Info.plist').read_bytes())['CFBundleShortVersionString']=='44.9.1'
exe=app/'Contents/MacOS/Electron'
assert exe.is_file()
Path('evidence/electron-control-sha256.txt').write_text(expected+'  '+zipname+'\n')
with open(os.environ['GITHUB_ENV'],'a',encoding='utf8') as f: f.write('QA_ELECTRON_BIN='+str(exe)+'\n')

if Path('qa-guest/own-window.m').is_file():
    header=Path(subprocess.check_output(['node','-p','process.execPath'],text=True).strip()).resolve().parent.parent/'include/node'
    assert (header/'node_api.h').is_file()
    run('clang','-bundle','-undefined','dynamic_lookup','-fobjc-arc','-framework','Cocoa','-I'+str(header),'qa-guest/own-window.m','-o','qa-guest/own-window.node')
