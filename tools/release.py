"""Build from a clean checkout with Node, npm and Python 3.9+."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import zipfile


def run(*args):
    return subprocess.check_output(args, text=True).strip()


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def scan(name, data):
    require(not any(part in ('..', '.git', 'runs', 'node_modules') for part in Path(name).parts),
            'Unsafe path: '+name)
    require(name == '.env.example' or not re.search(
        r'(^|/)(\.env[^/]*|\.npmrc|\.DS_Store|id_rsa)$|\.(pem|key|p12|log|pdf|mp4|webm|jpg|tgz|zip)$', name, re.I),
        'Private file: '+name)
    text = data.decode('utf-8')
    for pattern in [
        r'(?:sk-[\w-]{18,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{24,}|npm_[\w-]{30,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16})',
        r'-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----',
        r'/(?:Users|home)/|[a-z]:\\Users\\|https?://[^\s/]+:[^\s/]+@|[\w.+%-]+@[\w.-]+\.[a-z]{2,}',
        r"""^\s*\w*(?:api_key|token|secret|password)[ \t]*[:=][ \t]*["']?[\w./+-]{12,}""",
    ]:
        require(not re.search(pattern, text, re.I | re.M), 'Possible sensitive content: '+name)
    if name == '.env.example':
        require(not re.search(r'^\w*(?:KEY|TOKEN|SECRET|PASS)=.+$', text, re.M), 'Nonempty example credential')


def check():
    version = json.loads(Path('package.json').read_text())['version']
    tag = 'v'+version
    lock = json.loads(Path('package-lock.json').read_text())
    require(re.fullmatch(r'v\d+\.\d+\.\d+', tag) and version == lock['version'] == lock['packages']['']['version'], 'Version mismatch')
    if os.getenv('GITHUB_REF_TYPE') == 'tag':
        require(os.environ['GITHUB_REF_NAME'] == tag, 'Tag does not match package version')
    require(Path('CHANGELOG.md').read_text().split('## ', 1)[1].splitlines()[0] == tag, 'Missing changelog entry')
    for row in run('git','ls-files','-s').splitlines():
        meta, name = row.split('\t', 1)
        path = Path(name)
        require(meta.split()[0] in ('100644','100755') and not path.is_symlink(), 'Unexpected file type: '+name)
        scan(name, path.read_bytes())
    for name in ['README.md','README.zh-CN.md','docs/install.md']:
        require('/releases/latest' in Path(name).read_text(), 'Missing latest release link: '+name)
    print('Version and tracked-file checks passed:',tag)
    return version


def pack(version):
    out = Path('runs/release')/('v'+version)
    out.mkdir(parents=True,exist_ok=True)
    require(run('node','dist/cli.js','--version') == version, 'Wrong CLI version')
    name = run('npm','pack','--ignore-scripts','--silent','--pack-destination',str(out))
    require(name == f'democast-cli-{version}.tgz','Unexpected package name')
    archive = out/name
    expected = set(Path('tools/package-files.txt').read_text().splitlines())
    files = {}
    with tarfile.open(archive) as tar:
        for item in tar:
            key = item.name.removeprefix('package/')
            require(item.isfile() and item.name == 'package/'+key and key in expected and key not in files,
                    'Unexpected archive member: '+item.name)
            files[key] = tar.extractfile(item).read()
            scan(key, files[key])
    require(set(files)==expected, 'Missing release files: '+str(expected-set(files)))
    files['package-lock.json'] = Path('package-lock.json').read_bytes()
    bundle = out/f'DemoCast-{version}.zip'
    with zipfile.ZipFile(bundle,'w') as z:
        for key in sorted(files):
            z.writestr(zipfile.ZipInfo(f'DemoCast-{version}/'+key),files[key],compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(bundle) as z:
        require(z.testzip() is None and len(z.namelist())==len(files), 'Invalid ZIP')
    (out/'SHA256SUMS').write_text(''.join(hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in (bundle,archive)))
    print('Verified release files:',out)


def gap(tag):
    run('git','rev-parse','--verify',tag+'^{commit}')
    print('Changes since', tag, run('git','diff','--shortstat',tag,'HEAD') or 'none')
    if run('git','diff','--name-only',tag,'HEAD','--','src','package.json','package-lock.json','scripts','skills','examples'):
        print('::warning::Unreleased application changes since '+tag)


if __name__ == '__main__':
    if sys.argv[1:] == ['pack']:
        pack(check())
    elif sys.argv[1:] == ['check']:
        check()
    elif len(sys.argv)==3 and sys.argv[1]=='gap':
        gap(sys.argv[2])
    else:
        raise SystemExit('Expected check, pack or gap <release-tag>')
