import { getAccessToken } from './graphAuth.mjs';
import { upsertEnvLocal } from './envLocal.mjs';
import { fetchWorkbookRows, graphGet, resolveDriveItem } from './workbookReader.mjs';
const e = process.env;
const { accessToken, refreshToken } = await getAccessToken({ tenantId: e.AZURE_TENANT_ID, clientId: e.AZURE_CLIENT_ID, refreshToken: e.AZURE_REFRESH_TOKEN });
if (refreshToken && refreshToken !== e.AZURE_REFRESH_TOKEN) await upsertEnvLocal({ AZURE_REFRESH_TOKEN: refreshToken });
const urls = { Bhiwani: e.SHAREPOINT_SHARE_URL, Noida: 'https://goyalsonsautomobilespvtl083-my.sharepoint.com/:x:/g/personal/edp_bhiwani_pridetoyota_in/IQBfYklr29nRQ7uICcxtgZG0Aaf0DJ2hHrZweIrUCgCLRSw?e=WdE78x' };
const col = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
const tally = (arr) => arr.reduce((m, v) => (m[v] = (m[v] || 0) + 1, m), {});
for (const [name, url] of Object.entries(urls)) {
  const it = await resolveDriveItem(accessToken, url);
  const base = `https://graph.microsoft.com/v1.0/drives/${it.parentReference.driveId}/items/${it.id}/workbook`;
  const sheets = (await graphGet(accessToken, base + '/worksheets')).value.map((s) => s.name);
  console.log('\n=====', name, 'sheets:', JSON.stringify(sheets));
  const { rows } = await fetchWorkbookRows(accessToken, url);
  console.log('ALL STOCK customerStatus', JSON.stringify(tally(rows.map((r) => r.customerStatus ?? '(blank)'))));
  console.log('ALL STOCK stockStatus', JSON.stringify(tally(rows.map((r) => r.stockStatus ?? '(blank)'))));
  console.log('cust x stock', JSON.stringify(tally(rows.map((r) => (r.customerStatus ?? '-') + '/' + (r.stockStatus ?? '-')))));
  for (const s of sheets.filter((x) => /mddp/i.test(x))) {
    const u = await graphGet(accessToken, `${base}/worksheets('${encodeURIComponent(s)}')/usedRange(valuesOnly=true)?$select=address,values,text`);
    console.log('--', s, u.address, 'rows', u.values.length);
    u.values.slice(0, 4).forEach((r, i) => console.log('R' + (i + 1), JSON.stringify(u.text[i].map((v, c) => col(c) + '=' + v))));
    u.values[0].forEach((h, c) => { if (/status|remark/i.test(String(h))) console.log('  dist', col(c), h, JSON.stringify(tally(u.text.slice(1).map((r) => r[c] || '(blank)')))); });
    const have = new Set(rows.map((r) => (r.chassis ?? '').trim().toUpperCase()));
    const ci = u.values[0].findIndex((h) => /chassis|vin|frame/i.test(String(h)));
    if (ci >= 0) console.log('  chassis col', col(ci), 'overlap with ALL STOCK:', u.text.slice(1).filter((r) => r[ci] && have.has(r[ci].trim().toUpperCase())).length, 'of', u.text.slice(1).filter((r) => r[ci]).length);
  }
}
