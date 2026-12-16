const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const DIST_DIR = path.join(__dirname, 'dist');
const ICON_PATH = path.join(__dirname, 'icon.png');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

let localServer = null;
let mainWindow = null;

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const rawPath = (req.url || '/').split('?')[0];
      let relPath = decodeURIComponent(rawPath);
      if (relPath === '/' || relPath === '') relPath = '/index.html';

      const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
      let fullPath = path.join(DIST_DIR, safePath);

      if (!fullPath.startsWith(DIST_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        fullPath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      });
      fs.createReadStream(fullPath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function buildAppMenu() {
  const template = [
    {
      label: 'Tệp',
      submenu: [
        {
          label: 'In phiếu tra cứu',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow) mainWindow.webContents.print();
          },
        },
        { type: 'separator' },
        { label: 'Thoát', role: 'quit' },
      ],
    },
    {
      label: 'Xem',
      submenu: [
        { label: 'Tải lại', role: 'reload' },
        { type: 'separator' },
        { label: 'Phóng to', role: 'zoomIn' },
        { label: 'Thu nhỏ', role: 'zoomOut' },
        { label: 'Kích thước mặc định', role: 'resetZoom' },
        { type: 'separator' },
        { label: 'Toàn màn hình', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Trợ giúp',
      submenu: [
        {
          label: 'Giới thiệu phần mềm',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Giới thiệu QCVN 02:2022/BXD (Sửa đổi 01:2026)',
              message: 'Phần mềm Tra cứu Số liệu Điều kiện Tự nhiên Xây dựng',
              detail:
                'Căn cứ: Sửa đổi 01:2026 QCVN 02:2022/BXD\n' +
                'Phạm vi: 34 Tỉnh/Thành phố và 3.321 Xã, Phường, Đặc khu trên toàn lãnh thổ Việt Nam.\n' +
                'Bao gồm: Bảng 4.1 (Sét), Bảng 5.1 (Gió), Bảng 6.1 & 6.2 (Động đất) và 11 bản đồ phân vùng gốc tích hợp Google Maps.',
              buttons: ['Đóng'],
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const started = await startStaticServer();
    localServer = started.server;

    buildAppMenu();

    mainWindow = new BrowserWindow({
      width: 1380,
      height: 860,
      minWidth: 960,
      minHeight: 640,
      title: 'QCVN 02:2022/BXD (Sửa đổi 01:2026) — Tra cứu Số liệu Điều kiện Tự nhiên',
      icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
      autoHideMenuBar: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    // Open Google Maps links and external URLs in system default browser
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        if (!url.startsWith('http://127.0.0.1')) {
          shell.openExternal(url);
          return { action: 'deny' };
        }
      }
      return { action: 'allow' };
    });

    mainWindow.loadURL(started.url);

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  });

  app.on('window-all-closed', () => {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
