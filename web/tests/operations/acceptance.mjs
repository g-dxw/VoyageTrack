// Run only against a disposable local stack. No legacy Test-account setup/teardown.
// OPERATIONS_FIXTURE points to a private JSON generated for the isolated stack.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
const file = process.env.OPERATIONS_FIXTURE;
if (!file) throw new Error('OPERATIONS_FIXTURE must point to disposable local fixture configuration');
const fixture = JSON.parse(await readFile(file, 'utf8'));
for (const field of ['baseURL', 'pocketbaseURL']) {
  const url = new URL(fixture[field]);
  if (!['localhost','127.0.0.1'].includes(url.hostname)) throw new Error('Acceptance requires a loopback-only stack');
}
const base = fixture.baseURL;
const pb = fixture.pocketbaseURL;
const catalog = JSON.parse(await readFile(new URL('../../src/lib/i18n/locales/zh.json', import.meta.url), 'utf8'));
const t = key => catalog[key] ?? key;
const output = process.env.CI ? resolve('test-results/operations') : resolve(dirname(file), 'screenshots');
await mkdir(output, { recursive:true });
const checks = [];
function pass(name) { checks.push(name); console.log(`PASS ${name}`); }
async function request(path, {token, body, ...init} = {}) {
  const response = await fetch(pb+path, {...init, headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:token}:{}),...init.headers}, ...(body?{body:JSON.stringify(body)}:{})});
  if (!response.ok) throw new Error(`Fixture request ${path} failed with ${response.status}`);
  return response.json();
}
const admin = await request('/api/collections/_superusers/auth-with-password', {method:'POST',body:{identity:fixture.adminEmail,password:fixture.adminPassword}});
const users = {};
const suffix = Date.now().toString(36);
for (const role of ['operator','reviewer','reader']) {
  const username = `acceptance_${role}_${suffix}`;
  const user = await request('/api/collections/users/records',{method:'POST',token:admin.token,body:{username,email:`${username}@example.invalid`,password:fixture.password,passwordConfirm:fixture.password,verified:true}});
  if (role !== 'reader') await request(`/api/collections/content_${role === 'operator'?'operators':'reviewers'}/records`,{method:'POST',token:admin.token,body:{user:user.id}});
  users[role] = {...user,username};
}
const browser = await chromium.launch({headless:true});
const contexts = [];
const errors = [];
const pages = {};
const auths = {};
async function pageFor(role) {
  const context = await browser.newContext({viewport:{width:1440,height:1000},locale:'zh-CN'});
  contexts.push(context);
  if (process.env.CI) {
    // Keep MapLibre and tile readiness real without depending on external tile servers.
    await context.route('**/styles/ofm.json', route => route.fulfill({json: {
      version: 8, sources: {basemap: {type:'raster', tiles:[`${base}/fixture-tiles/{z}/{x}/{y}.png`], tileSize:256}},
      layers: [{id:'base', type:'raster', source:'basemap'}],
    }}));
    await context.route('**/fixture-tiles/**', route => route.fulfill({contentType:'image/png',
      body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO49fQ+AAU7Ap8mN9tNAAAAAElFTkSuQmCC','base64')}));
  }
  await context.addCookies([{name:'wanderer_locale',value:'zh',url:base}]);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  if (role) {
    // The web login sets this browser context's cookie and returns the native
    // token. The separate login suite already exercises the form and redirect.
    const login = await page.request.post(base+'/api/v1/auth/login', {
      data: {username:users[role].username, password:fixture.password}, maxRedirects:0,
    });
    expect(login.status(), `Sign in ${role}`).toBe(200);
    auths[role] = await login.json();
    expect(auths[role].record.id).toBe(users[role].id);
  }
  return page;
}
async function api(page,path, method='GET',data) {
  const r=await page.request.fetch(base+'/api/v1/operations/'+path,{method,headers:{Origin:base},...(data?{data}:{})});
  return {status:r.status(),body:await r.json()};
}
async function shot(page,name) {
  const tracks=page.locator('section > div[aria-busy]');
  for (let i=0;i<await tracks.count();i++) await expect(tracks.nth(i)).toHaveAttribute('aria-busy','false',{timeout:20000});
  const maps=page.locator('[data-map-state]');
  for (let i=0;i<await maps.count();i++) {
    await maps.nth(i).scrollIntoViewIfNeeded();
    await expect(maps.nth(i)).toHaveAttribute('data-map-state','ready',{timeout:30000});
  }
  await page.evaluate(()=>scrollTo(0,0));
  if (!process.env.CI || name.endsWith('-failure')) {
    await page.screenshot({path:resolve(output,`${name}.png`),fullPage:true});
  }
}
async function clickAndWait(page,name,suffix,method='POST',expectedStatus=200) {
  const result=page.waitForResponse(r=>r.url().endsWith(suffix) && r.request().method()===method);
  await page.getByRole('button',{name,exact:true}).click();
  const response=await result;
  expect(response.status()).toBe(expectedStatus);
  return response.json();
}
try {
  pages.operator=await pageFor('operator');
  pages.reviewer=await pageFor('reviewer');
  pages.reader=await pageFor('reader');
  pages.public=await pageFor();
  const op=pages.operator, manager=pages.reviewer, reader=pages.reader, visitor=pages.public;
  await op.goto(base+'/admin');
  await expect(op.getByTestId('workspace')).toBeVisible();
  await expect(op.locator('[data-app-header], footer.platform-footer')).toHaveCount(0);
  await expect(op.locator('a[href="/admin/plugins"],a[href="/admin/similar-trails"]')).toHaveCount(2);
  await expect(op.locator('a[href^="/admin/reviews"],a[href="/admin/resources"],a[href="/admin/featured"]')).toHaveCount(0);
  await op.goto(base+'/operations');
  await expect(op.getByRole('link',{name:t('operations-new-trail'),exact:true}).first()).toBeVisible();
  await shot(op,'operations-empty');
  for (const [page,path] of [[reader,'/admin'],[reader,'/operations'],[reader,'/admin/reviews'],[op,'/admin/reviews'],[manager,'/operations'],[manager,'/admin/plugins'],[manager,'/admin/similar-trails']]) {
    // Assert the route's own status with the same session, without loading an
    // error page or accepting a redirect to another route.
    const response=await page.request.get(base+path,{headers:{Accept:'text/html'},maxRedirects:0});
    expect(response.status(), `Expected access denial for ${path}`).toBe(403);
  }
  expect((await api(reader,'drafts','POST',{name:'forbidden'})).status).toBe(403);
  const actors=await request('/api/collections/activitypub_actors/records?filter='+encodeURIComponent(`user='${users.operator.id}'`),{token:admin.token});
  const native=await fetch(pb+'/api/collections/trails/records',{method:'POST',headers:{authorization:auths.operator.token,'content-type':'application/json'},body:JSON.stringify({name:'bypass',public:true,author:actors.items[0].id})});
  expect(native.status).toBe(403);
  pass('independent roles and native/online permission guards');
  // Wait for the client layout effect: SSR inputs are visible before file handlers attach.
  await op.goto(base+'/operations/new');
  await expect(op.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await op.getByLabel(t('operations-trail-name'),{exact:true}).fill('四姑娘山 · 长坪沟内容验收');
  const gpx=`<?xml version="1.0"?><gpx version="1.1" creator="operations-acceptance" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="31.10" lon="102.90"><name>木骡子观景点</name><desc>沿途观景点，合成验收数据</desc></wpt><trk><name>合成验收轨迹</name><trkseg><trkpt lat="31.10" lon="102.90"><ele>3000</ele><time>2026-11-01T01:00:00Z</time></trkpt><trkpt lat="31.11" lon="102.91"><ele>3100</ele><time>2026-11-01T01:30:00Z</time></trkpt><trkpt lat="31.12" lon="102.92"><ele>3050</ele><time>2026-11-01T02:00:00Z</time></trkpt></trkseg></trk></gpx>`;
  await op.getByLabel(t('operations-track-file'),{exact:true}).setInputFiles({name:'acceptance.gpx',mimeType:'application/gpx+xml',buffer:Buffer.from(gpx)});
  await op.getByRole('button',{name:t('operations-import-and-edit'),exact:true}).click();
  await op.waitForURL(/\/operations\/[a-z0-9]{15}$/);
  const id=new URL(op.url()).pathname.split('/').pop();
  let draft=(await api(op,`drafts/${id}`)).body;
  expect(draft.track.duration).toBe(3600);
  expect(draft.document.blocks.some(b=>b.type==='waypoint')).toBeTruthy();
  const tab = key => op.getByTestId('operations-editor').getByRole('button',{name:t(`composer-${key}`),exact:true}).click();
  await expect(op.getByRole('heading',{name:draft.name,exact:true})).toBeVisible();
  await expect(op.getByTestId('waypoint-list')).toContainText('木骡子观景点');
  await tab('article');
  pass('real GPX upload, metrics in seconds and imported point');
  await op.getByRole('button',{name:'+ '+t('operations-insert-media'),exact:true}).click();
  const media=op.getByRole('region',{name:t('operations-media-library'),exact:true});
  await media.locator('select[id$="-upload-category"]').selectOption('diagram');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600" viewBox="0 0 1200 600"><rect width="1200" height="600" fill="#f2f3ef"/><path d="M80 480 310 170 450 350 680 95 850 360 1120 145" fill="none" stroke="#b6bcb3" stroke-width="5"/><path d="M90 470 Q260 360 440 350 T680 270 T1080 155" fill="none" stroke="#252a26" stroke-width="9"/><circle cx="90" cy="470" r="14" fill="#252a26"/><circle cx="1080" cy="155" r="14" fill="#252a26"/><text x="60" y="65" font-family="sans-serif" font-size="26" fill="#333">VoyageTrack / Synthetic route illustration</text></svg>';
  let upload=op.waitForResponse(r=>r.url().endsWith(`/drafts/${id}/assets`) && r.request().method()==='POST');
  await media.getByLabel(t('operations-upload-media'),{exact:true}).setInputFiles({name:'route-diagram.svg',mimeType:'image/svg+xml',buffer:Buffer.from(svg)});
  expect((await upload).status()).toBe(200);
  await expect(media.getByText(t('operations-upload-complete'),{exact:true})).toBeVisible();
  const sample=await op.context().newPage();
  await sample.setViewportSize({width:1200,height:600});await sample.setContent(svg);
  const png=await sample.screenshot();await sample.close();
  await media.locator('select[id$="-upload-category"]').selectOption('sandbox');
  upload=op.waitForResponse(r=>r.url().endsWith(`/drafts/${id}/assets`) && r.request().method()==='POST');
  await media.getByLabel(t('operations-upload-media'),{exact:true}).setInputFiles({name:'sandbox-preview-fixture.png',mimeType:'image/png',buffer:png});
  expect((await upload).status()).toBe(200);
  await expect(media.getByText('sandbox-preview-fixture',{exact:true})).toBeVisible();
  draft=(await api(op,`drafts/${id}`)).body;
  expect(draft.assets.map(a=>a.category).sort()).toEqual(['diagram','sandbox']);
  const asset=draft.assets[0];
  expect((await visitor.request.get(base+asset.url)).status()).toBe(404);
  const raw=await visitor.request.get(`${pb}/api/files/trail_assets/${asset.id}/${encodeURIComponent(asset.filename)}`);
  expect(raw.status()).toBe(404);
  const selection=media.getByLabel(t('operations-select-for-insertion'),{exact:true});
  await selection.last().check();
  await selection.first().check();
  await media.getByRole('combobox',{name:t('operations-insert-position'),exact:true}).selectOption(draft.document.blocks[0].id);
  await media.getByRole('button',{name:t('operations-insert-selected'),exact:true}).click();
  const gallery=op.getByTestId('operations-block-media');
  await expect(gallery.locator('figure img').first()).toHaveAttribute('src',draft.assets[1].url);
  await gallery.locator('figure').last().getByRole('button').first().click();
  await expect(gallery.locator('figure img').first()).toHaveAttribute('src',asset.url);
  await tab('basic');
  await op.getByLabel(t('operations-summary'),{exact:true}).fill('从沟口进入高山河谷，沿林间步道到达开阔草甸。此页面使用合成轨迹与示意素材验收线上内容流程。');
  await op.locator('select[id$="-cover"]').selectOption(draft.assets.find(a=>a.category==='sandbox').id);
  await tab('article');
  await op.getByRole('button',{name:'+ '+t('operations-add-section'),exact:true}).click();
  const section=op.getByTestId('operations-block-text').last();
  await section.getByLabel(t('operations-section-title'),{exact:true}).fill('路线介绍与行前准备');
  await section.locator('[contenteditable="true"]').fill('沿途介绍、交通准备和分段信息可由运营在线维护。这里验证富文本会保存并按章节顺序展示。');
  await section.locator('[contenteditable="true"]').press('ControlOrMeta+a');
  await section.getByRole('button',{name:t('editor-bold'),exact:true}).click();
  await section.getByRole('button',{name:new RegExp('^'+t('operations-move-up'))}).click();
  draft=await clickAndWait(op,t('operations-save-draft'),`/drafts/${id}`,'PUT');
  expect(draft.document.blocks.map(block=>block.type)).toEqual(['media','text','waypoint']);
  expect(draft.document.blocks[0].assetIds).toEqual(draft.assets.map(item=>item.id));
  expect(draft.document.blocks.find(b=>b.type==='text').html).toContain('<strong>');
  const order=draft.document.blocks.map(b=>b.id);
  await op.reload();
  await expect(op.locator('html')).toHaveAttribute('lang', 'zh-CN');
  expect((await api(op,`drafts/${id}`)).body.document.blocks.map(b=>b.id)).toEqual(order);
  await tab('article');
  await expect(op.getByTestId('operations-block-text').locator('[contenteditable="true"]')).toContainText('分段信息');
  await shot(op,'operations-editor-desktop');
  await op.setViewportSize({width:390,height:844});
  expect(await op.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await shot(op,'operations-editor-mobile');await op.setViewportSize({width:1440,height:1000});
  pass('categorized SVG/PNG assets, private files, rich text, cover and ordered persistence');
  // A genuine concurrent revision must leave unsaved browser text intact.
  const newerSummary='另一处保存的路线介绍';
  const concurrent=await api(op,`drafts/${id}`,'PUT',{revision:draft.revision,name:draft.name,document:{...draft.document,summary:newerSummary}});
  expect(concurrent.status).toBe(200);
  await tab('basic');
  await op.getByLabel(t('operations-summary'),{exact:true}).fill('本地编辑仍保留的冲突文本');
  await clickAndWait(op,t('operations-save-draft'),`/drafts/${id}`,'PUT',409);
  await expect(op.getByTestId('operations-editor').getByRole('alert')).toContainText(t('operations-error-conflict'));
  await expect(op.getByLabel(t('operations-summary'),{exact:true})).toHaveValue('本地编辑仍保留的冲突文本');
  await op.getByRole('button',{name:t('operations-upload-and-insert'),exact:true}).click();
  await selection.last().check();
  await media.locator('article').first().getByRole('button').click();
  const mediaTitle=media.getByLabel(t('operations-media-title'),{exact:true});
  await mediaTitle.fill('只在本地修改的标题');
  await clickAndWait(op,t('operations-save-media'),`/assets/${asset.id}`,'PATCH',409);
  await expect(mediaTitle).toHaveValue('只在本地修改的标题');
  await expect(op.getByLabel(t('operations-summary'),{exact:true})).toHaveValue('本地编辑仍保留的冲突文本');
  await media.getByRole('button',{name:t('operations-discard-reload'),exact:true}).click();
  await expect(op.getByLabel(t('operations-summary'),{exact:true})).toHaveValue(newerSummary);
  await expect(selection.last()).toBeChecked();
  await expect(op.getByRole('button',{name:t('operations-save-draft'),exact:true})).toBeDisabled();
  pass('real article and media conflicts preserve edits until explicit reload');
  draft=await clickAndWait(op,t('operations-submit-review'),`/drafts/${id}/submit`);
  expect(draft.status).toBe('pending');
  await expect(op.getByRole('button',{name:t('operations-save-draft'),exact:true})).toHaveCount(0);
  expect((await api(op,`drafts/${id}`,'PUT',{revision:draft.revision,name:draft.name,document:draft.document})).status).toBe(409);
  expect((await api(op,'reviews')).status).toBe(403);
  await manager.goto(base+'/admin');
  await expect(manager.getByTestId('workspace')).toBeVisible();
  await expect(manager.locator('a[href^="/operations"],a[href="/admin/featured"],a[href="/admin/plugins"],a[href="/admin/similar-trails"]')).toHaveCount(0);
  await expect(manager.locator('a[href^="/admin/reviews/"]').filter({hasText:draft.name}).first()).toBeVisible();
  await manager.goto(base+'/admin/reviews');
  let reviews=(await api(manager,'reviews?status=pending')).body.items;
  let review=reviews.find(r=>r.draftId===id);
  await manager.goto(base+'/admin/reviews/'+review.id);
  await expect(manager.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await shot(manager,'manager-review-desktop');
  await manager.goto(base+'/admin/resources');
  await shot(manager,'manager-resources-desktop');
  await manager.goto(base+'/admin/reviews/'+review.id);
  await expect(manager.locator('html')).toHaveAttribute('lang', 'zh-CN');
  expect((await manager.request.get(base+asset.url)).status()).toBe(200);
  await manager.getByLabel(t('publishing-return-reason'),{exact:true}).fill('请补充交通和路线说明后重新提交。');
  review=await clickAndWait(manager,t('publishing-return-for-changes'),`/reviews/${review.id}/decision`);
  expect(review.status).toBe('returned');
  await op.reload();
  await expect(op.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await expect(op.getByText('请补充交通和路线说明后重新提交。',{exact:true})).toBeVisible();
  await tab('basic');
  await op.getByLabel(t('operations-summary'),{exact:true}).fill('补充后：沟口可到达，沿河谷行进，包含交通说明与分段介绍。验收使用合成轨迹，不作真实出行依据。');
  await clickAndWait(op,t('operations-submit-review'),`/drafts/${id}/submit`);
  reviews=(await api(manager,'reviews?status=pending')).body.items;
  review=reviews.find(r=>r.draftId===id);
  await manager.goto(base+'/admin/reviews/'+review.id);
  await expect(manager.locator('html')).toHaveAttribute('lang', 'zh-CN');
  review=await clickAndWait(manager,t('publishing-approve-and-publish'),`/reviews/${review.id}/decision`);
  expect(review.status).toBe('approved');
  pass('immutable submission, return reason, edit/resubmit and approve/publish');
  const publication=(await api(visitor,`published/${review.trailId}`)).body;
  expect(publication.document.summary).toContain('补充后');
  expect((await visitor.request.get(base+asset.url)).status()).toBe(200);
  const article=`/trail/view/${encodeURIComponent(publication.author.handle)}/${review.trailId}`;
  await visitor.goto(base+'/trails');
  const card=visitor.locator(`a[data-testid="public-trail-card"][href$="/${review.trailId}"]`);
  await expect(card.getByRole('heading',{name:publication.name,exact:true})).toBeVisible();
  await expect(card).toContainText(publication.document.summary);
  await expect(card.locator('img')).toHaveAttribute('src',/\/api\/v1\/files\/.*\?thumb=600x0$/);
  await expect.poll(()=>card.locator('img').evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
  await shot(visitor,'public-plaza-desktop');
  await visitor.goto(base+article);
  await expect(visitor.getByRole('heading',{name:'路线介绍与行前准备',exact:true})).toBeVisible();
  await shot(visitor,'public-article-desktop');
  await visitor.setViewportSize({width:390,height:844});
  expect(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await shot(visitor,'public-article-mobile');await visitor.setViewportSize({width:1440,height:1000});
  const mapHref=`/map/trail/${encodeURIComponent(publication.author.handle)}/${review.trailId}`;
  await expect(visitor.getByTestId('readonly-map-frame')).toHaveCount(1);
  await visitor.goto(base+mapHref);
  await expect(visitor.getByTestId('readonly-map-frame')).toHaveCount(1);
  await expect(visitor.getByRole('heading',{name:publication.name,exact:true})).toBeVisible();
  await shot(visitor,'public-map-desktop');
  await reader.goto(base+article);
  await expect(reader.locator('a[href^="/trail/edit"],a[href="/operations"]')).toHaveCount(0);
  pass('anonymous plaza, rich article and map; mobile no horizontal overflow');
  await op.reload();
  await expect(op.locator('html')).toHaveAttribute('lang', 'zh-CN');
  const published=(await api(op,`drafts/${id}`)).body;
  const modified=await api(op,`drafts/${id}`,'PUT',{revision:published.revision,name:'未审核的新标题',document:{...published.document,summary:'未审核的新正文'}});
  expect(modified.status).toBe(200);expect(modified.body.status).toBe('draft');
  const stillPublic=(await api(visitor,`published/${review.trailId}`)).body;
  expect(stillPublic.name).toBe(publication.name);expect(stillPublic.document.summary).toBe(publication.document.summary);
  const frozen=await manager.request.get(base+`/api/v1/operations/reviews/${review.id}/track`);
  expect(frozen.status()).toBe(200);expect(await frozen.text()).toContain('合成验收轨迹');
  expect((await manager.request.get(base+`/api/v1/operations/drafts/${id}/track`)).status()).toBe(403);
  pass('published edits stay private and reviewer GPX is submission-bound');
  const jwt=await visitor.request.get(base+'/api/v1/operations/permissions',{headers:{authorization:'Bearer '+auths.operator.token}});
  expect(jwt.status()).toBe(200);expect((await jwt.json()).canOperate).toBe(true);
  pass('verified native Bearer API identity');
  await op.goto(base+'/operations');
  await shot(op,'operations-list-desktop');
  expect(errors).toEqual([]);
  await writeFile(resolve(dirname(file),'acceptance-results.json'),JSON.stringify({checks,screenshots:process.env.CI ? null : output,consoleErrors:errors},null,2));
  console.log(`Complete: ${checks.length} end-to-end groups passed.`);
} catch (error) {
  for (const [role,page] of Object.entries(pages)) await shot(page,`${role}-failure`).catch(()=>{});
  console.log('Runtime errors:', errors);
  throw error;
} finally {
  await Promise.all(contexts.map(c=>c.close()));await browser.close();
}
