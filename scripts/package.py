"""Package only allowlisted dashboard deliverables from an exact Git commit."""
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile

ref = sys.argv[1]
out = Path(sys.argv[2]).resolve()
commit = 'WORKTREE (uncommitted trial)' if ref == 'WORKTREE' else subprocess.check_output(['git', 'rev-parse', ref + '^{commit}'], text=True).strip()
files = ['weather-dashboard/weather-dashboard.html', 'weather-dashboard/run-local-server.bat',
         'README.md', 'PROJECT.md', 'CHANGELOG.md', 'RELEASE-NOTES.md',
         'weather-dashboard/watcher/weather-watcher.js', 'weather-dashboard/watcher/hazard-profile.js',
         'weather-dashboard/watcher/telegram-bot.js', 'weather-dashboard/watcher/config.example.json',
         'weather-dashboard/watcher/install-task.ps1', 'weather-dashboard/watcher/background-radar.js',
         'weather-dashboard/watcher/storm-radar-math.js']
if ref == 'WORKTREE':
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as trial:
        for name in files:
            trial.write(name, name)
    archive = buffer.getvalue()
else:
    archive = subprocess.check_output(['git', 'archive', '--format=zip', commit, '--', *files])
with zipfile.ZipFile(io.BytesIO(archive)) as package:
    assert sorted(name for name in package.namelist() if not name.endswith('/')) == sorted(files)
    html = package.read(files[0]).decode('utf-8')
    inline = html.split('// HAZARD-PROFILE-START\n', 1)[1].split('// HAZARD-PROFILE-END', 1)[0].strip()
    assert inline == package.read('weather-dashboard/watcher/hazard-profile.js').decode('utf-8').strip()
    version = re.search(r"const APP_VERSION='(\d+\.\d+\.\d+)'", html).group(1)
    for name in ['CHANGELOG.md', 'RELEASE-NOTES.md']:
        assert version in package.read(name).decode('utf-8')
out.mkdir(parents=True, exist_ok=True)
artifact = out / f'GitWeather-v{version}.zip'
artifact.write_bytes(archive)
sha = hashlib.sha256(archive).hexdigest()
checksum = artifact.with_suffix('.zip.sha256')
checksum.write_text(f'{sha}  {artifact.name}\n', encoding='ascii')
print(json.dumps({'artifact': str(artifact), 'version': version, 'commit': commit,
                  'sha256': sha, 'bytes': len(archive), 'contents': files}, indent=2))
