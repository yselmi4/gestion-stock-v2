/**
 * main.js — Electron Main Process
 */

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs   = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#0d0d11',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('closed', () => { mainWindow = null; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// ── Window controls ──────────────────────────────────────────────────────────
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize();
});
ipcMain.on('window-close', () => mainWindow?.close());

// ── Export JSON ──────────────────────────────────────────────────────────────
ipcMain.handle('export-json', async (event, data) => {
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
    title: 'Exporter les produits (JSON)',
    defaultPath: `stock-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return { success: false };
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return { success: true, filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ── Export Excel ─────────────────────────────────────────────────────────────
ipcMain.handle('export-excel', async (event, data) => {
  const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
    title: 'Exporter les produits (Excel)',
    defaultPath: `stock-${new Date().toISOString().slice(0, 10)}.xlsx`,
    filters: [{ name: 'Excel', extensions: ['xlsx'] }],
  });
  if (canceled || !filePath) return { success: false };

  try {
    // Build a minimal XLSX file manually using the Open XML format
    // This avoids needing any npm package in the renderer
    const xlsxBuffer = buildXlsx(data);
    fs.writeFileSync(filePath, xlsxBuffer);
    return { success: true, filePath };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ── Minimal XLSX builder (no external dependencies) ──────────────────────────
function buildXlsx(products) {
  const AdmZip = requireAdmZip();

  // If AdmZip not available, fall back to CSV-in-xlsx trick won't work.
  // We use a pure-Node approach: write raw XML zip (Office Open XML).
  const zip = new AdmZip();

  const rows = [
    ['Nom', 'Catégorie', 'Prix (TND)', 'Quantité', 'Stock Min.', 'Valeur Stock (TND)', 'Date Ajout'],
    ...products.map(p => [
      p.name || '',
      p.category || '',
      p.price || 0,
      p.quantity || 0,
      p.minStock || 0,
      (p.price || 0) * (p.quantity || 0),
      p.createdAt?.toDate ? p.createdAt.toDate().toLocaleDateString('fr-FR') : '—',
    ]),
  ];

  // Build worksheet XML
  const colLetters = ['A','B','C','D','E','F','G'];
  const sharedStrings = [];
  const ssMap = {};

  function getStringIndex(val) {
    const s = String(val);
    if (ssMap[s] === undefined) { ssMap[s] = sharedStrings.length; sharedStrings.push(s); }
    return ssMap[s];
  }

  let sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
           xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetData>`;

  rows.forEach((row, ri) => {
    sheetXml += `<row r="${ri + 1}">`;
    row.forEach((cell, ci) => {
      const ref = `${colLetters[ci]}${ri + 1}`;
      const isNum = typeof cell === 'number';
      if (isNum) {
        sheetXml += `<c r="${ref}" s="${ri === 0 ? 1 : 0}"><v>${cell}</v></c>`;
      } else {
        const idx = getStringIndex(cell);
        sheetXml += `<c r="${ref}" t="s" s="${ri === 0 ? 1 : 0}"><v>${idx}</v></c>`;
      }
    });
    sheetXml += `</row>`;
  });

  sheetXml += `</sheetData>
<autoFilter ref="A1:G1"/>
</worksheet>`;

  // Shared strings XML
  const ssXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
     count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">
${sharedStrings.map(s => `<si><t xml:space="preserve">${escXml(s)}</t></si>`).join('')}
</sst>`;

  // Styles XML (header row bold + amber fill)
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts>
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF000000"/></font>
  </fonts>
  <fills>
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5A623"/></patternFill></fill>
  </fills>
  <borders><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  // Workbook XML
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Produits" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  // Relationships
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml"  ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml"              ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml"     ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml"         ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/styles.xml"                ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  zip.addFile('[Content_Types].xml',        Buffer.from(contentTypes, 'utf8'));
  zip.addFile('_rels/.rels',                Buffer.from(rootRels, 'utf8'));
  zip.addFile('xl/workbook.xml',            Buffer.from(workbookXml, 'utf8'));
  zip.addFile('xl/_rels/workbook.xml.rels', Buffer.from(wbRels, 'utf8'));
  zip.addFile('xl/worksheets/sheet1.xml',   Buffer.from(sheetXml, 'utf8'));
  zip.addFile('xl/sharedStrings.xml',       Buffer.from(ssXml, 'utf8'));
  zip.addFile('xl/styles.xml',              Buffer.from(stylesXml, 'utf8'));

  return zip.toBuffer();
}

function requireAdmZip() {
  try { return require('adm-zip'); } catch (e) {
    // Install on the fly if missing
    require('child_process').execSync('npm install adm-zip --prefix ' + __dirname, { stdio: 'ignore' });
    return require('adm-zip');
  }
}

function escXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
