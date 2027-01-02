from pathlib import Path
import os,hashlib,platform,subprocess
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
run('codesign','--verify','--deep','--strict',app)
exe=app/'Contents/MacOS/Electron'
assert exe.is_file()
Path('evidence/electron-control-sha256.txt').write_text(expected+'  '+zipname+'\n')
with open(os.environ['GITHUB_ENV'],'a',encoding='utf8') as f: f.write('QA_ELECTRON_BIN='+str(exe)+'\n')
