"""Fetch only the vendor's public distribution for the native guest architecture."""
from pathlib import Path
import os,sys,subprocess,hashlib,json,platform,shutil
root=Path(os.environ['RUNNER_TEMP'])/'xmind-official'
root.mkdir(exist_ok=True)
key={'win32':'windows-x64','darwin':'darwin-arm' if platform.machine()=='arm64' else 'darwin-x64','linux':'linux-x64'}[sys.platform]
entry=json.loads(Path(__file__).with_name('host-packages.json').read_text())[key]
assert platform.machine().lower() in (['arm64','aarch64'] if key=='darwin-arm' else ['amd64','x86_64'])
assert entry['url'].startswith('https://storage.googleapis.com/antigravity-public/antigravity-hub/')
def run(*a,**opts):return subprocess.run([str(x)for x in a],check=True,**opts)
inst=root/entry['url'].split('/')[-1]
run('curl','--disable','--proto','=https','-fsSL','--retry','3','--max-time','270',entry['url'],'-o',inst)
h=hashlib.sha256()
with inst.open('rb') as fp:
    for b in iter(lambda:fp.read(1048576), b''):h.update(b)
assert inst.stat().st_size==entry['size'] and h.hexdigest()==entry['sha256']
print('Verified official package',key,entry['sha256'],flush=True)
if sys.platform=='darwin':
    mount=root/'volume'
    run('hdiutil','attach','-nobrowse','-readonly','-mountpoint',mount,inst)
    try:
        app=next(mount.glob('*.app'))
        dest=root/app.name
        run('ditto',app,dest)
    finally:
        run('hdiutil','detach',mount)
    run('codesign','--verify','--deep','--strict',dest)
    import plistlib
    info=plistlib.loads((dest/'Contents/Info.plist').read_bytes())
    exe=dest/'Contents/MacOS'/info['CFBundleExecutable']
    print('Apple application',info['CFBundleShortVersionString'])
elif sys.platform=='win32':
    run('powershell.exe','-NoProfile','-NonInteractive','-Command',"$s = Get-AuthenticodeSignature -FilePath '"+str(inst).replace("'","''")+"'; Write-Output $s.Status; Write-Output $s.SignerCertificate.Subject; if ($s.Status -ne 'Valid') { exit 1 }")
    run('7z','x','-y','-o'+str(root/'nsis'),inst,stdout=subprocess.DEVNULL)
    inner=next((root/'nsis').rglob('app-64.7z'))
    run('7z','x','-y','-o'+str(root/'native'),inner,stdout=subprocess.DEVNULL)
    exe=next(p for p in (root/'native').glob('*.exe') if 'antigravity' in p.name.lower())
else:
    run('sudo','env','DEBIAN_FRONTEND=noninteractive','apt-get','install','--no-install-recommends','-y','-qq',inst)
    exe=Path('/opt/Antigravity/antigravity-app')
assert exe.is_file()
with open(os.environ['GITHUB_ENV'],'a',encoding='utf-8') as f:f.write('ANTIGRAVITY_BIN='+str(exe)+'\n')
Path('evidence/official-package.json').write_text(json.dumps({'target':key,'app':exe.name,**entry},indent=2)+'\n')
