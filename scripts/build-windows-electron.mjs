import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { packager } from '@electron/packager';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const ELECTRON_DIR = path.join(ROOT, 'electron');
const STAGE_DIR = path.join(ROOT, '.electron-stage');
const PACK_OUT = path.join(ROOT, '.electron-out');
const RELEASE_DIR = path.join(ROOT, 'release');

const README_TXT = `========================================================================
QCVN 02:2022/BXD (SUA DOI 01:2026) - TRA CUU DIEU KIEN TU NHIEN XAY DUNG
========================================================================

1. CACH CHAY PHAN MEM:
   - Giai nen toan bo thu muc nay ra may tinh (khong chay truc tiep ben trong file .zip).
   - Nhap dup chuot vao file: QCVN02-TraCuu.exe

2. TINH NANG CHINH:
   - Du lieu day du 34 Tinh/Thanh pho va 3.321 Xa, Phuong, Dac khu theo Sua doi 01:2026 QCVN 02:2022/BXD:
     + Bang 4.1: Mat do set danh trung binh nam (Ng)
     + Bang 5.1: Phan vung ap luc gio (Vung I-V), W0, V3s,50, V10m,50
     + Bang 6.1: Dinh gia toc nen tham chieu agR (chu ky lap 500 nam, nen A)
     + Bang 6.2: Pho phan ung dong dat chu ky ngan Ss va chu ky dai S1 (2.500 nam, nen B)
     + 11 Ban do phan vung goc trich xuat tu Quy chuan (Hinh 2.1 -> Hinh 6.3)
   - Ket noi Google Maps (Ban do, Ve tinh, Dia hinh) & tra cuu chinh xac theo toa do / link Google Maps
     bang thuat toan kiem tra diem trong da giac ranh gioi cap xa.
   - Chay doc lap hoan toan khong can cai dat Node.js hay may chu.
     (Khi khong co mang Internet, chuyen sang lop "Nen Dia gioi" van tra cuu duoc toan bo 3.321 xa.)

3. LUU Y WINDOWS DEFENDER:
   - Do file .exe chua ky chu ky so thuong mai, lan dau mo Windows SmartScreen co the hien canh bao.
   - Nhan "More info" (Thong tin them) -> "Run anyway" (Van chay) de mo phan mem.
`;

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/ not found. Run `npm run build` first.');
  }

  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.rmSync(PACK_OUT, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  console.log('1. Preparing clean Electron staging folder...');
  const stagePkg = {
    name: 'qcvn02-tracuu',
    productName: 'QCVN02-TraCuu',
    version: '1.0.0',
    description: 'Tra cuu so lieu dieu kien tu nhien xay dung theo Sua doi 01:2026 QCVN 02:2022/BXD',
    main: 'main.cjs',
    author: 'QCVN 02 Lookup App',
  };
  fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagePkg, null, 2));
  fs.copyFileSync(path.join(ELECTRON_DIR, 'main.cjs'), path.join(STAGE_DIR, 'main.cjs'));
  if (fs.existsSync(path.join(ELECTRON_DIR, 'icon.png'))) {
    fs.copyFileSync(path.join(ELECTRON_DIR, 'icon.png'), path.join(STAGE_DIR, 'icon.png'));
  }
  fs.cpSync(DIST_DIR, path.join(STAGE_DIR, 'dist'), { recursive: true });

  // Use a stable Electron version; read from env or default to latest fetched
  const electronVersion = process.env.ELECTRON_VERSION || '45.7.0';
  console.log(`2. Packaging Windows x64 Electron app (Electron v${electronVersion})...`);
  const appPaths = await packager({
    dir: STAGE_DIR,
    out: PACK_OUT,
    name: 'QCVN02-TraCuu',
    platform: 'win32',
    arch: 'x64',
    electronVersion,
    asar: true,
    overwrite: true,
    prune: false,
  });

  const packagedDir = appPaths[0];
  console.log('   Packaged folder:', packagedDir);

  fs.writeFileSync(path.join(packagedDir, 'HUONG_DAN_SU_DUNG.txt'), README_TXT, 'utf-8');

  // Zip using Python zipfile (fast, preserves directory structure, universally available)
  const zipPath = path.join(RELEASE_DIR, 'QCVN02-2026-Windows-x64.zip');
  fs.rmSync(zipPath, { force: true });
  console.log('3. Compressing to QCVN02-2026-Windows-x64.zip...');
  execFileSync(
    'python3',
    [
      '-c',
      `
import os, sys, zipfile
src = sys.argv[1]
dst = sys.argv[2]
root_name = os.path.basename(src)
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for dirpath, _, filenames in os.walk(src):
        for fn in filenames:
            full = os.path.join(dirpath, fn)
            rel = os.path.join(root_name, os.path.relpath(full, src))
            zf.write(full, rel)
print('ZIP created:', dst, f'{os.path.getsize(dst)/(1024*1024):.2f} MB')
`,
      packagedDir,
      zipPath,
    ],
    { stdio: 'inherit' }
  );

  // Clean up temporary staging directories
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.rmSync(PACK_OUT, { recursive: true, force: true });
  console.log('SUCCESS: Windows desktop package ready at', zipPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
