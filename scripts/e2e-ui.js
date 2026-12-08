const { chromium, request } = require('playwright');
const { expect } = require('@playwright/test');
const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');

const baseUrl = process.env.HEARTH_E2E_URL || 'http://127.0.0.1:4000';
const screenshotDir = process.env.HEARTH_E2E_SCREENSHOT_DIR || path.resolve('artifacts/e2e-ui');

async function expectOk(response, label) {
  if (!response.ok()) {
    throw new Error(label + ' failed (' + response.status() + '): ' + (await response.text()).slice(0, 1000));
  }
  return response.json();
}

async function assertNoViewportOverflow(page, label) {
  const result = await page.evaluate(() => {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const offenders = [...document.querySelectorAll('body *')].filter((element) => {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = element.getBoundingClientRect();
      const horizontalOverflow = rect.left < -1 || rect.right > viewportWidth + 1;
      const fixedVerticalOverflow = style.position === 'fixed' && (rect.top < -1 || rect.bottom > viewportHeight + 1);
      return rect.width > 0 && (horizontalOverflow || fixedVerticalOverflow);
    }).slice(0, 20).map((element) => ({
      tag: element.tagName, className: String(element.className || ''),
      left: Math.round(element.getBoundingClientRect().left),
      right: Math.round(element.getBoundingClientRect().right),
      top: Math.round(element.getBoundingClientRect().top),
      bottom: Math.round(element.getBoundingClientRect().bottom)
    }));
    return { viewportWidth, viewportHeight, documentWidth: document.documentElement.scrollWidth, offenders };
  });
  if (result.documentWidth > result.viewportWidth + 1 || result.offenders.length) {
    throw new Error('UI element escaped the viewport in ' + label + ': ' + JSON.stringify(result));
  }
}

async function assertHearthBrand(page) {
  await expect(page).toHaveTitle('Hearth');
  const visibleText = await page.locator('body').innerText();
  const legacyBrand = ['Ne', 'xo'].join('');
  if (new RegExp('\\b' + legacyBrand + '\\b', 'i').test(visibleText)) {
    throw new Error('Legacy product branding is visible in the Hearth interface.');
  }
}

async function loginPage(page, email, password) {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await assertHearthBrand(page);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').first().fill(password);
  await page.locator('form').filter({ has: page.locator('input[type="email"]') }).locator('button[type="submit"]').click();
  await page.locator('.hr-user-dock').waitFor({ state: 'visible', timeout: 30000 });
  await page.locator('.hr-server-rail').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('.hr-navigation-friends').waitFor({ state: 'visible', timeout: 10000 });
  await assertHearthBrand(page);
}

async function openDm(page, otherName) {
  await page.locator('.hr-server-rail-button[aria-label="Друзья"]').click();
  let row = page.locator('.hr-navigation-friend').filter({ hasText: otherName }).first();
  if (await row.count() === 0) {
    row = page.locator('.hr-navigation-conversation').filter({ hasText: otherName }).first();
  }
  await row.waitFor({ state: 'visible', timeout: 20000 });
  await row.click();
  await page.locator('.chat-header:visible').waitFor({ state: 'visible', timeout: 15000 });
}

async function assertActiveDmTabMatchesHeader(page) {
  const header = (await page.locator('.chat-header:visible .title').innerText()).trim();
  const tab = (await page.locator('.hr-tab.active .tab-title').innerText()).trim();
  if (tab !== header) throw new Error('Active DM tab title does not match chat header: tab="' + tab + '", header="' + header + '"');
}

async function verifyWhatsNew(page, screenshotDir, userId) {
  const initialModalCount = await page.getByRole('dialog', { name: 'Что нового' }).count();
  if (initialModalCount !== 0) throw new Error("The first-ever launch must not show the What's New modal.");

  await page.evaluate(() => {
    localStorage.setItem('hearth.installed-version', '0.0.8-alpha');
    localStorage.removeItem('hearth.pending-release-version');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.hr-user-dock').waitFor({ state: 'visible', timeout: 20000 });

  const modal = page.getByRole('dialog', { name: 'Что нового' });
  await modal.waitFor({ state: 'visible', timeout: 15000 });
  await expect(modal).toContainText('Знакомься с Hearth');
  await page.screenshot({ path: path.join(screenshotDir, 'whats-new-hearth-0.0.9.png'), fullPage: false });
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden', timeout: 5000 });

  const seenVersion = await page.evaluate((id) => localStorage.getItem('hearth.last-seen-version.' + id), userId);
  if (seenVersion !== '0.0.9-alpha') throw new Error("Closing the What's New modal did not save the current version.");
  await assertHearthBrand(page);
}

async function waitForStableModal(page, modal) {
  await modal.waitFor({ state: 'visible' });
  await page.waitForTimeout(450);
  await expect.poll(async () => Number(await modal.evaluate((element) => getComputedStyle(element).opacity))).toBe(1);
}

(async () => {
  fs.mkdirSync(screenshotDir, { recursive: true });
  const suffix = Date.now().toString().slice(-9);
  const emailA = 'hearth-e2e-host-' + suffix + '@example.test';
  const emailB = 'hearth-e2e-guest-' + suffix + '@example.test';
  const emailC = 'hearth-e2e-third-' + suffix + '@example.test';
  const passwordA = 'HearthE2E-' + suffix + '!a1';
  const passwordB = 'HearthE2E-' + suffix + '!b2';
  const passwordC = 'HearthE2E-' + suffix + '!c3';
  const handleA = 'e2ehost' + suffix;
  const handleB = 'e2e' + suffix;
  const handleC = 'e2ethird' + suffix;
  const displayNameA = 'Hearth E2E Host';
  const displayNameB = 'Hearth E2E Guest';
  const displayNameC = 'Hearth E2E Third';
  const apiA = await request.newContext({ baseURL: baseUrl });
  const apiB = await request.newContext({ baseURL: baseUrl });
  const apiC = await request.newContext({ baseURL: baseUrl });
  let browser;

  try {
    const registeredA = await expectOk(await apiA.post('/api/auth/register', {
      data: { email: emailA, password: passwordA, remember: true }
    }), 'First test account registration');
    const profileA = await expectOk(await apiA.post('/api/profile', {
      data: {
        displayName: displayNameA,
        username: handleA,
        bio: 'Temporary Playwright account',
        avatarColor: '#D97757',
        avatarPreset: 1
      }
    }), 'First test account profile setup');
    const userA = profileA.user || registeredA.user;

    const registeredB = await expectOk(await apiB.post('/api/auth/register', {
      data: { email: emailB, password: passwordB, remember: true }
    }), 'Second test account registration');
    const profileB = await expectOk(await apiB.post('/api/profile', {
      data: {
        displayName: displayNameB,
        username: handleB,
        bio: 'Temporary Playwright account',
        avatarColor: '#D97757',
        avatarPreset: 2
      }
    }), 'Second test account profile setup');
    const userB = profileB.user || registeredB.user;

    const registeredC = await expectOk(await apiC.post('/api/auth/register', {
      data: { email: emailC, password: passwordC, remember: true }
    }), 'Third test account registration');
    const profileC = await expectOk(await apiC.post('/api/profile', {
      data: {
        displayName: displayNameC,
        username: handleC,
        bio: 'Temporary Playwright group-call account',
        avatarColor: '#D97757',
        avatarPreset: 3
      }
    }), 'Third test account profile setup');
    const userC = profileC.user || registeredC.user;

    const friendRequest = await expectOk(await apiA.post('/api/friends/request', {
      data: { username: userB.username }
    }), 'Friend request');
    await expectOk(await apiB.post('/api/friends/respond', {
      data: { requestId: friendRequest.request.id, action: 'accept' }
    }), 'Friend request acceptance');

    const directConversationResult = await expectOk(await apiA.post('/api/conversations/dm', {
      data: { username: userB.username }
    }), 'Direct conversation creation');
    const directConversationId = Number(directConversationResult.conversation?.id);
    if (!Number.isSafeInteger(directConversationId) || directConversationId <= 0) {
      throw new Error('The direct conversation did not return a valid ID.');
    }

    if (!process.env.DB_PATH) throw new Error('DB_PATH is required to seed a temporary group conversation.');
    const groupTitle = 'E2E Group ' + suffix;
    const db = new Database(process.env.DB_PATH);
    db.pragma('busy_timeout = 5000');
    const performanceFixture = db.transaction(() => {
      const insertMessage = db.prepare('INSERT INTO messages (conversation_id, author_id, content) VALUES (?, ?, ?)');
      let firstMessageId = 0;
      for (let index = 0; index < 5000; index += 1) {
        const content = 'Virtualization fixture #' + (index + 1) + ' — ' + 'sample content '.repeat(index % 5);
        const inserted = insertMessage.run(directConversationId, Number(userA.id), content);
        if (index === 0) firstMessageId = Number(inserted.lastInsertRowid);
      }
      const insertedGroup = db.prepare("INSERT INTO conversations (type, title) VALUES ('group', ?)").run(groupTitle);
      const groupConversationId = Number(insertedGroup.lastInsertRowid);
      const insertParticipant = db.prepare('INSERT INTO conversation_participants (conversation_id, user_id, role) VALUES (?, ?, ?)');
      [userA, userB, userC].forEach((participant) => insertParticipant.run(groupConversationId, Number(participant.id), 'member'));
      return { groupConversationId, firstMessageId };
    })();
    db.close();

    const initialPerformancePage = await expectOk(
      await apiA.get('/api/conversations/' + directConversationId + '/messages?limit=40'),
      'Initial performance fixture page'
    );
    const firstPageCursor = initialPerformancePage.messages?.[0]?.id;
    const olderPerformancePage = await expectOk(
      await apiA.get('/api/conversations/' + directConversationId + '/messages?limit=40&beforeId=' + firstPageCursor),
      'Older performance fixture page'
    );
    const olderPageNewestId = olderPerformancePage.messages?.[olderPerformancePage.messages.length - 1]?.id;
    if (!performanceFixture.firstMessageId || !olderPageNewestId) {
      throw new Error('The 5,000-message performance fixture could not be paged.');
    }
    const groupConversationId = performanceFixture.groupConversationId;

    const serverResult = await expectOk(await apiA.post('/api/servers', {
      data: { name: 'E2E Space ' + suffix, description: 'Temporary Playwright voice-channel test space' }
    }), 'Test server creation');
    const server = serverResult.server;
    const channelResult = await expectOk(await apiA.post('/api/servers/' + server.id + '/channels', {
      data: { name: 'voice-lobby', type: 'voice', userLimit: 8 }
    }), 'Voice channel creation');
    await expectOk(await apiA.post('/api/servers/' + server.id + '/channels', { data: { name: 'e2e-chat', type: 'text', topic: 'Temporary channel settings test' } }), 'Text channel creation');
    const channelList = await expectOk(await apiA.get('/api/servers/' + server.id + '/channels'), 'Voice channel list');
    const voiceChannel = channelList.channels.find((channel) => channel.type === 'voice' && channel.name === 'voice-lobby');
    if (!voiceChannel) throw new Error('The created voice channel was not returned by the server.');
    const serverName = channelResult.server?.name || server.name;

    browser = await chromium.launch({
      headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns', '--js-flags=--expose-gc']
    });
    const contextA = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      permissions: ['microphone', 'camera']
    });
    const contextB = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      permissions: ['microphone', 'camera']
    });
    const contextC = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      permissions: ['microphone', 'camera']
    });
    // Web fonts come from a CDN; tests must not depend on the network.
    for (const context of [contextA, contextB, contextC]) {
      await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
    }
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    const pageC = await contextC.newPage();
    for (const [label, page] of [['A', pageA], ['B', pageB], ['C', pageC]]) {
      page.on('console', (message) => { if (message.type() === 'error') console.error('[page ' + label + ' console]', message.text()); });
      page.on('pageerror', (error) => console.error('[page ' + label + ' error]', error.stack || error.message));
    }

    await Promise.all([
      loginPage(pageA, emailA, passwordA),
      loginPage(pageB, emailB, passwordB),
      loginPage(pageC, emailC, passwordC)
    ]);
    await verifyWhatsNew(pageA, screenshotDir, userA.id);

    await pageA.locator('.hr-navigation-friend').filter({ hasText: userB.display_name || userB.username }).first().click({ button: 'right' });
    await pageA.getByRole('button', { name: 'Создать группу с другом' }).click();
    const groupCreator = pageA.locator('.hr-friends-group-card');
    await groupCreator.waitFor({ state: 'visible', timeout: 10000 });
    const preselectedFriend = groupCreator.locator('input[type="checkbox"]').first();
    await preselectedFriend.waitFor({ state: 'attached', timeout: 10000 });
    await expect(preselectedFriend).toBeChecked();
    await groupCreator.locator('.hr-friends-back').click();

    const mediaCheck = await pageB.evaluate(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
        return { ok: true };
      } catch (error) {
        return { ok: false, name: error.name, message: error.message };
      }
    });
    if (!mediaCheck.ok) throw new Error('Fake microphone is unavailable in Playwright: ' + JSON.stringify(mediaCheck));

    await Promise.all([
      openDm(pageA, userB.display_name || userB.username),
      openDm(pageB, userA.display_name || userA.username)
    ]);
    await Promise.all([assertActiveDmTabMatchesHeader(pageA), assertActiveDmTabMatchesHeader(pageB)]);

    const profileTrigger = pageA.locator('.hr-navigation-friend').first();
    if (await profileTrigger.count()) {
      await profileTrigger.hover();
      await pageA.locator('.hr-profile-hover-card').waitFor({ state: 'visible', timeout: 5000 });
      await assertNoViewportOverflow(pageA, 'profile-hover-card');
      await pageA.mouse.move(8, 8);
    }
    const serverTrigger = pageA.locator('.hr-server-rail-button.server').first();
    if (await serverTrigger.count()) {
      await serverTrigger.hover();
      await pageA.locator('.hr-server-hover-card').waitFor({ state: 'visible', timeout: 5000 });
      await assertNoViewportOverflow(pageA, 'server-hover-card');
      await pageA.mouse.move(8, 8);
    }

    await expect.poll(() => pageA.locator('.message-stream.virtualized-message-stream .virtual-message-item').count()).toBeGreaterThan(0);
    await expect.poll(() => pageA.locator('.message-stream.virtualized-message-stream .virtual-message-item').count()).toBeLessThanOrEqual(60);
    await pageA.locator('.message-stream.virtualized-message-stream').evaluate((stream) => { stream.scrollTop = 0; });
    // After the older page loads, any rendered row older than the first page proves it was prepended.
    await expect.poll(() => pageA.evaluate((cursor) => [...document.querySelectorAll('.virtualized-message-stream .virtual-message-item')]
      .filter((node) => Number(node.dataset.virtualKey) < cursor).length, firstPageCursor), { timeout: 15000 }).toBeGreaterThan(0);
    const virtualizationMetrics = await pageA.evaluate(async () => {
      const stream = document.querySelector('.message-stream.virtualized-message-stream');
      if (!stream) throw new Error('Virtualized message stream was not mounted.');
      const longTasks = [];
      let frames = 0;
      let firstFrame = 0;
      let lastFrame = 0;
      let running = true;
      let observer = null;
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          observer = new PerformanceObserver((entries) => {
            for (const entry of entries.getEntries()) longTasks.push(entry.duration);
          });
          observer.observe({ type: 'longtask', buffered: true });
        } catch { observer = null; }
      }
      const frame = (time) => {
        if (!firstFrame) firstFrame = time;
        lastFrame = time;
        frames += 1;
        if (running) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      for (let index = 0; index < 50; index += 1) {
        stream.scrollTop = index % 2 === 0 ? 0 : stream.scrollHeight;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
      running = false;
      observer?.disconnect();
      const elapsed = Math.max(1, lastFrame - firstFrame);
      return {
        renderedRows: stream.querySelectorAll('.virtual-message-item').length,
        averageFps: frames / (elapsed / 1000),
        longTaskCount: longTasks.length,
        longestTaskMs: Math.max(0, ...longTasks)
      };
    });
    if (virtualizationMetrics.renderedRows > 60) throw new Error('Virtualization rendered too many rows: ' + JSON.stringify(virtualizationMetrics));
    if (virtualizationMetrics.averageFps < 30) throw new Error('Message list average FPS fell below 30: ' + JSON.stringify(virtualizationMetrics));
    if (virtualizationMetrics.longTaskCount > 5 || virtualizationMetrics.longestTaskMs > 200) {
      throw new Error('Message list exceeded the long-task budget: ' + JSON.stringify(virtualizationMetrics));
    }
    console.log('[message virtualization performance]', JSON.stringify(virtualizationMetrics));

    const heapBeforeCycles = await pageA.evaluate(() => {
      if (typeof window.gc === 'function') window.gc();
      return performance.memory?.usedJSHeapSize || 0;
    });
    for (let cycle = 0; cycle < 200; cycle += 1) {
      await pageA.locator('.hr-tab.active .tab-close').click();
      await pageA.locator('.message-stream.virtualized-message-stream').waitFor({ state: 'detached', timeout: 5000 });
      await openDm(pageA, userB.display_name || userB.username);
      await pageA.locator('.message-stream.virtualized-message-stream .virtual-message-item').first().waitFor({ state: 'attached', timeout: 10000 });
    }
    const memoryAfterCycles = await pageA.evaluate(() => {
      if (typeof window.gc === 'function') window.gc();
      return performance.memory?.usedJSHeapSize || 0;
    });
    const mountedStreamCount = await pageA.locator('.message-stream.virtualized-message-stream').count();
    if (mountedStreamCount !== 1) throw new Error('Expected exactly one mounted message stream after 200 open/close cycles; found ' + mountedStreamCount);
    if (heapBeforeCycles > 0 && memoryAfterCycles - heapBeforeCycles > 64 * 1024 * 1024) {
      throw new Error('Renderer heap grew by more than 64 MiB after 200 chat mount/unmount cycles: ' + JSON.stringify({ heapBeforeCycles, memoryAfterCycles }));
    }
    console.log('[message view lifecycle]', JSON.stringify({ cycles: 200, heapBeforeCycles, memoryAfterCycles, mountedStreamCount }));
    if (await pageA.locator('.sidebar-section-toggle small').filter({ hasText: '0' }).count()) {
      throw new Error('An empty sidebar section still displays a zero counter.');
    }

    await pageA.locator('.chat-header:visible .chat-actions button').filter({ hasText: 'Голос' }).click();
    const incomingCard = pageB.locator('.incoming-call-card');
    await incomingCard.waitFor({ state: 'visible', timeout: 20000 });
    await pageB.waitForTimeout(450);
    await expect.poll(async () => Number(await incomingCard.evaluate((element) => getComputedStyle(element).opacity))).toBe(1);
    await pageA.locator('.call-overlay').waitFor({ state: 'visible', timeout: 15000 });
    await assertHearthBrand(pageA);
    if (await pageA.locator('.call-banner-person.pending').count() < 1) {
      throw new Error('The caller did not show the remote participant as pending before acceptance.');
    }
    await pageB.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pageB.screenshot({ path: path.join(screenshotDir, 'incoming-call-light-1440x900.png'), fullPage: false });
    await pageB.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await pageB.screenshot({ path: path.join(screenshotDir, 'incoming-call-dark-1440x900.png'), fullPage: false });
    const incomingBeforeDrag = await incomingCard.boundingBox();
    if (!incomingBeforeDrag) throw new Error('Incoming-call window has no bounding box.');
    await pageB.mouse.move(incomingBeforeDrag.x + incomingBeforeDrag.width / 2, incomingBeforeDrag.y + 22);
    await pageB.mouse.down();
    await pageB.mouse.move(20 + incomingBeforeDrag.width / 2, 82, { steps: 16 });
    await pageB.mouse.up();
    await expect.poll(async () => {
      const moved = await incomingCard.boundingBox();
      // The window may reach the top-left corner of the content area but never the tab strip (78 px).
      return Boolean(moved && moved.x <= 35 && moved.y >= 78 && moved.y <= 130
        && moved.x < incomingBeforeDrag.x - 100 && moved.y < incomingBeforeDrag.y - 100);
    }).toBe(true);
    await pageB.screenshot({ path: path.join(screenshotDir, 'incoming-call-dragged-dark-1440x900.png'), fullPage: false });
    await pageB.locator('.incoming-call-actions .call-accept').click();
    await Promise.all([
      pageA.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }),
      pageB.evaluate(() => { document.documentElement.dataset.theme = 'dark'; })
    ]);
    await pageB.locator('.call-overlay').waitFor({ state: 'visible', timeout: 15000 });
    await pageA.screenshot({ path: path.join(screenshotDir, 'call-after-accept-a.png'), fullPage: false });
    await pageB.screenshot({ path: path.join(screenshotDir, 'call-after-accept-b.png'), fullPage: false });
    await pageA.locator('.call-banner-person.connected').nth(1).waitFor({ state: 'visible', timeout: 30000 });
    await pageB.locator('.call-banner-person.connected').nth(1).waitFor({ state: 'visible', timeout: 30000 });
    if (await pageA.locator('.call-banner-controls .call-control-group').count() !== 2) {
      throw new Error('The connected call does not show both control groups.');
    }
    if (await pageA.locator('.call-banner-controls .call-hangup').count() !== 1) {
      throw new Error('The connected call does not show its separate hang-up control.');
    }
    await pageA.screenshot({ path: path.join(screenshotDir, 'call-connected-dark-1440x900.png'), fullPage: false });
    await pageA.locator('.call-overlay button[aria-label="Развернуть звонок"]').click();
    await pageA.waitForFunction(() => Boolean(document.fullscreenElement), null, { timeout: 5000 });
    await pageA.screenshot({ path: path.join(screenshotDir, 'call-fullscreen-dark-1440x900.png'), fullPage: false });
    await pageA.locator('.call-overlay button[aria-label="Свернуть звонок"]').click();
    await pageA.waitForFunction(() => !document.fullscreenElement, null, { timeout: 5000 });
    await pageA.locator('.call-overlay button[aria-label="Свернуть панель звонка"]').click();
    await pageA.locator('.call-overlay-collapsed').waitFor({ state: 'visible', timeout: 5000 });
    await pageA.screenshot({ path: path.join(screenshotDir, 'call-collapsed-dark-1440x900.png'), fullPage: false });
    await pageA.locator('.call-overlay-collapsed button').filter({ hasText: 'Развернуть' }).click();
    await pageA.locator('.call-overlay-collapsed').waitFor({ state: 'hidden', timeout: 5000 });
    await pageA.locator('.call-hangup').click();
    await pageA.locator('.call-overlay').waitFor({ state: 'hidden', timeout: 15000 });
    await pageB.locator('.call-overlay').waitFor({ state: 'hidden', timeout: 15000 });
    await pageA.locator('.active-call-strip').waitFor({ state: 'hidden', timeout: 10000 });

    await Promise.all([
      openDm(pageA, groupTitle),
      openDm(pageB, groupTitle),
      openDm(pageC, groupTitle)
    ]);
    await Promise.all([assertActiveDmTabMatchesHeader(pageA), assertActiveDmTabMatchesHeader(pageB), assertActiveDmTabMatchesHeader(pageC)]);
    await pageA.locator('.chat-header:visible .chat-actions button').filter({ hasText: 'Голос' }).click();
    await Promise.all([
      pageB.locator('.incoming-call-card').waitFor({ state: 'visible', timeout: 20000 }),
      pageC.locator('.incoming-call-card').waitFor({ state: 'visible', timeout: 20000 })
    ]);
    await Promise.all([
      pageB.locator('.incoming-call-actions .call-accept').click(),
      pageC.locator('.incoming-call-actions .call-accept').click()
    ]);
    await Promise.all([
      pageA.locator('.call-overlay').waitFor({ state: 'visible', timeout: 15000 }),
      pageB.locator('.call-overlay').waitFor({ state: 'visible', timeout: 15000 }),
      pageC.locator('.call-overlay').waitFor({ state: 'visible', timeout: 15000 })
    ]);
    for (const page of [pageA, pageB, pageC]) {
      await page.waitForFunction(() => document.querySelectorAll('.call-banner-person.connected').length >= 3, null, { timeout: 30000 });
    }
    await Promise.all([
      pageA.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }),
      pageB.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }),
      pageC.evaluate(() => { document.documentElement.dataset.theme = 'dark'; })
    ]);
    await pageA.locator('.active-call-strip').filter({ hasText: groupTitle }).waitFor({ state: 'visible', timeout: 5000 });
    await pageA.locator('.active-call-strip').getByText('Групповой диалог').waitFor({ state: 'visible', timeout: 5000 });
    await pageA.screenshot({ path: path.join(screenshotDir, 'group-call-three-participants-dark-1440x900.png'), fullPage: false });
    await pageA.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pageA.screenshot({ path: path.join(screenshotDir, 'group-call-three-participants-light-1440x900.png'), fullPage: false });
    await pageA.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await pageA.locator('.call-hangup').click();
    await Promise.all([
      pageA.locator('.call-overlay').waitFor({ state: 'hidden', timeout: 15000 }),
      pageB.locator('.call-overlay').waitFor({ state: 'hidden', timeout: 15000 }),
      pageC.locator('.call-overlay').waitFor({ state: 'hidden', timeout: 15000 })
    ]);
    await pageA.locator('.active-call-strip').waitFor({ state: 'hidden', timeout: 10000 });

    const serverHead = pageA.locator('.hr-server-rail-button.server[aria-label="' + serverName + '"]');
    await serverHead.waitFor({ state: 'visible', timeout: 15000 });
    await pageA.locator('.hr-server-rail-button.add').click();
    const createSpaceModal = pageA.locator('.modal-panel').filter({ hasText: 'Создать пространство' });
    await waitForStableModal(pageA, createSpaceModal);
    await pageA.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pageA.screenshot({ path: path.join(screenshotDir, 'create-space-light-1440x900.png'), fullPage: false });
    await createSpaceModal.locator('button[aria-label="Закрыть"]').click();
    await serverHead.click();
    await serverHead.click({ button: 'right' });
    await pageA.locator('.hr-context-menu').getByRole('button', { name: 'Настройки пространства' }).click();
    await pageA.locator('.settings-shell.server-context').waitFor({ state: 'visible', timeout: 10000 });
    await pageA.locator('.server-manager-context').waitFor({ state: 'visible', timeout: 10000 });
    const serverSettingsNav = pageA.locator('.hr-server-settings-nav');
    await serverSettingsNav.waitFor({ state: 'visible', timeout: 10000 });
    const serverSettingCategories = ['Обзор', 'Основные настройки', 'Каналы', 'Роли и участники', 'Журнал аудита', 'Опасная зона'];
    for (const category of serverSettingCategories) {
      await serverSettingsNav.getByRole('button', { name: new RegExp(category) }).waitFor({ state: 'visible', timeout: 5000 });
    }
    const serverSettingsSearch = serverSettingsNav.locator('input[type="search"]');
    await serverSettingsSearch.fill('Журнал аудита');
    await expect(serverSettingsNav.locator('nav > button')).toHaveCount(1);
    await serverSettingsSearch.fill('');
    await serverSettingsNav.getByRole('button', { name: /Журнал аудита/ }).click();
    await pageA.locator('.hr-server-audit').waitFor({ state: 'visible', timeout: 10000 });
    await serverSettingsNav.getByRole('button', { name: /Опасная зона/ }).click();
    await pageA.locator('.hr-server-danger-zone').waitFor({ state: 'visible', timeout: 10000 });
    await serverSettingsNav.getByRole('button', { name: /Обзор/ }).click();
    const profileNameInput = pageA.locator('.hr-server-settings-content .manager-card input').first();
    const originalServerName = await profileNameInput.inputValue();
    await profileNameInput.fill(originalServerName + ' draft');
    await pageA.getByText('Есть несохранённые изменения').waitFor({ state: 'visible', timeout: 5000 });
    await profileNameInput.fill(originalServerName);
    await pageA.getByText('Есть несохранённые изменения').waitFor({ state: 'hidden', timeout: 5000 });
    await pageA.locator('.hr-server-settings-context-header .settings-close').click();
    await serverHead.waitFor({ state: 'visible', timeout: 10000 });
    await serverHead.click({ button: 'right' });
    await pageA.locator('.hr-context-menu').getByRole('button', { name: 'Создать канал' }).click();
    const createChannelModal = pageA.locator('.modal-panel').filter({ hasText: 'Создать канал' });
    await waitForStableModal(pageA, createChannelModal);
    await pageA.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pageA.screenshot({ path: path.join(screenshotDir, 'create-channel-light-1440x900.png'), fullPage: false });
    await createChannelModal.locator('button[aria-label="Закрыть"]').click();
    await pageA.locator('.sidebar-row').filter({ hasText: 'e2e-chat' }).click({ button: 'right' });
    await pageA.locator('.hr-context-menu').getByRole('button', { name: 'Настройки канала' }).click();
    const channelSettingsModal = pageA.locator('.modal-panel').filter({ hasText: 'Настройки канала' });
    await waitForStableModal(pageA, channelSettingsModal);
    await pageA.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await pageA.screenshot({ path: path.join(screenshotDir, 'channel-settings-light-1440x900.png'), fullPage: false });
    await channelSettingsModal.locator('button[aria-label="Закрыть"]').click();
    await pageA.locator('.voice-channel-row').filter({ hasText: 'voice-lobby' }).click();
    await pageA.locator('.active-voice-panel').waitFor({ state: 'visible', timeout: 20000 });
    await pageA.locator('.voice-room').waitFor({ state: 'visible', timeout: 20000 });
    if (await pageA.locator('.sidebar-voice-member').count() < 1) {
      throw new Error('The joined user is missing from the voice channel participant list.');
    }
    await pageA.screenshot({ path: path.join(screenshotDir, 'voice-channel-dark-1440x900.png'), fullPage: false });
    await pageA.locator('.active-voice-panel button[data-tooltip="Камера"]').click();
    await pageA.locator('.voice-room video').first().waitFor({ state: 'visible', timeout: 15000 });
    await pageA.screenshot({ path: path.join(screenshotDir, 'voice-channel-camera-dark-1440x900.png'), fullPage: false });
    await pageA.locator('.active-voice-panel button[data-tooltip="Камера"]').click();
    await pageA.locator('.voice-room-hangup').click();
    await pageA.locator('.active-voice-panel').waitFor({ state: 'hidden', timeout: 15000 });

    for (const height of [700, 768, 800, 900, 1080]) {
      for (const zoom of [1, 1.25, 1.5]) {
        await pageA.setViewportSize({ width: 1440, height });
        await pageA.evaluate((factor) => { document.body.style.zoom = String(factor); }, zoom);
        await pageA.waitForTimeout(100);
        const metrics = await pageA.evaluate(() => {
          const dock = document.querySelector('.sidebar-user-area');
          const card = document.querySelector('.hr-user-dock');
          const actions = document.querySelectorAll('.hr-user-dock .dock-actions > button');
          const zoomFactor = Number(document.body.style.zoom) || 1;
          return {
            bottom: (dock?.getBoundingClientRect().bottom ?? Infinity) / zoomFactor,
            height: card?.offsetHeight ?? 0,
            buttons: actions.length,
            viewport: window.innerHeight
          };
        });
        if (metrics.bottom > metrics.viewport + 1) throw new Error('Dock overflow at ' + height + 'px / ' + (zoom * 100) + '%: ' + JSON.stringify(metrics));
        if (metrics.buttons !== 3) throw new Error('Expected three dock actions: ' + JSON.stringify(metrics));
        if (Math.abs(metrics.height - 52) > 2) throw new Error('Unexpected dock height: ' + JSON.stringify(metrics));
      }
    }

    await pageA.evaluate(() => { document.body.style.zoom = '1'; });
    const sidebar = pageA.locator('.hr-workspace-sidebar');
    const originalSidebarWidth = await sidebar.evaluate((element) => element.getBoundingClientRect().width);
    for (const width of [320, 360, 440]) {
      await sidebar.evaluate((element, nextWidth) => { element.style.width = nextWidth + 'px'; }, width);
      await pageA.waitForTimeout(180);
      const dockLayout = await sidebar.evaluate((element) => {
        const dock = element.querySelector('.hr-user-dock');
        const avatar = dock?.querySelector('.hr-avatar');
        const copy = dock?.querySelector('.dock-user-copy');
        const name = dock?.querySelector('.dock-user-copy strong');
        const identity = dock?.querySelector('.dock-user');
        const previousName = name?.textContent || '';
        if (name) name.textContent = 'ABCDEFGHIJKL';
        const twelveCharNameFits = Boolean(name) && name.scrollWidth <= name.clientWidth + 1;
        if (name) name.textContent = previousName;
        const buttons = Array.from(dock?.querySelectorAll('.dock-actions > button') || []);
        const dockRect = dock?.getBoundingClientRect();
        return {
          width: element.getBoundingClientRect().width,
          avatarWidth: avatar?.getBoundingClientRect().width || 0,
          copyWidth: copy?.getBoundingClientRect().width || 0,
          twelveCharNameFits,
          ariaLabel: identity?.getAttribute('aria-label') || '',
          titleTooltip: identity?.getAttribute('data-tooltip') || '',
          loginTooltip: identity?.querySelector('small')?.getAttribute('data-tooltip') || '',
          buttons: buttons.length,
          buttonsInside: Boolean(dockRect) && buttons.every((button) => button.getBoundingClientRect().left >= dockRect.left && button.getBoundingClientRect().right <= dockRect.right)
        };
      });
      if (Math.abs(dockLayout.width - width) > 1 || dockLayout.avatarWidth < 35 || dockLayout.copyWidth < 1 || dockLayout.buttons !== 3 || !dockLayout.buttonsInside || (width >= 340 && !dockLayout.twelveCharNameFits) || !dockLayout.ariaLabel.includes('@') || !dockLayout.titleTooltip.includes('@') || !dockLayout.loginTooltip.includes('@')) {
        throw new Error('User dock layout failed at sidebar width ' + width + 'px: ' + JSON.stringify(dockLayout));
      }
    }
    await sidebar.evaluate((element, width) => { element.style.width = width + 'px'; }, originalSidebarWidth);
    await pageA.waitForTimeout(180);
    await pageA.locator('.dock-user').click();
    if (await pageA.locator('.dock-account-menu, .dock-menu-profile').count()) {
      throw new Error('Legacy account menu is still present.');
    }

    await pageA.locator('.hr-user-dock button[aria-label="Настройки"]').click();
    await pageA.locator('.settings-shell').waitFor({ state: 'visible', timeout: 15000 });
    await assertHearthBrand(pageA);
    const settingsPages = [
      ['account', 'Моя учётная запись'],
      ['profile', 'Профиль'],
      ['appearance', 'Оформление'],
      ['voice', 'Голос и видео'],
      ['hotkeys', 'Горячие клавиши'],
      ['notifications', 'Уведомления и звуки'],
      ['accessibility', 'Специальные возможности'],
      ['premium', 'Hearth Plus'],
      ['updates', 'Обновления']
    ];
    for (const theme of ['light', 'dark']) {
      await pageA.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      for (const [key, label] of settingsPages) {
        await pageA.locator('.settings-nav nav button').filter({ hasText: label }).click();
        if (key === 'updates') {
          await pageA.getByRole('button', { name: 'Что нового в этой версии' }).waitFor({ state: 'visible', timeout: 5000 });
        }
        if (key === 'premium') {
          if (await pageA.getByRole('button', { name: 'Активировать' }).count()) {
            throw new Error('Hearth Plus must not offer a free activation button.');
          }
          await pageA.getByText('Покупка скоро станет доступна').first().waitFor({ state: 'visible', timeout: 5000 });
        }
        if (key === 'voice') {
          const dropdown = pageA.locator('.settings-device-row .hr-select-trigger').first();
          if (await dropdown.count()) {
            await dropdown.click();
            await pageA.locator('.hr-select-menu').waitFor({ state: 'visible', timeout: 5000 });
            await assertNoViewportOverflow(pageA, 'custom-dropdown-' + theme);
            await pageA.keyboard.press('Escape');
          }
        }
        await pageA.waitForTimeout(500);
        await pageA.screenshot({
          path: path.join(screenshotDir, 'settings-' + key + '-' + theme + '-1440x900.png'),
          fullPage: false
        });
        await assertNoViewportOverflow(pageA, 'settings-' + key + '-' + theme);
        const unstyledFields = await pageA.locator('input:not(.hr-input):not(.hr-slider):not([type="hidden"]), select:not(.hr-select-native), textarea:not(.hr-textarea)').evaluateAll((nodes) =>
          nodes.filter((node) => node.getClientRects().length > 0)
            .map((node) => ({ tag: node.tagName, type: node.getAttribute('type'), className: node.className }))
        );
        if (unstyledFields.length) throw new Error('Unstyled fields in settings section ' + key + ': ' + JSON.stringify(unstyledFields));
      }
    }
    await pageA.locator('.settings-nav nav button').filter({ hasText: 'Специальные возможности' }).click();
    const reduceMotionToggle = pageA.locator('.settings-section').getByRole('checkbox');
    await expect(reduceMotionToggle).toBeEnabled();
    const initialReduceMotion = await reduceMotionToggle.isChecked();
    // Переключатель блокируется на время сохранения, поэтому ждём доступности перед каждым кликом.
    for (const expected of [!initialReduceMotion, initialReduceMotion]) {
      await reduceMotionToggle.click();
      await expect.poll(() => reduceMotionToggle.isChecked(), { timeout: 15000 }).toBe(expected);
      await expect(pageA.locator('.settings-section .status')).toHaveText('Saved');
      await expect(reduceMotionToggle).toBeEnabled();
      await pageA.waitForTimeout(150);
    }
    await pageA.locator('.settings-nav-footer button').filter({ hasText: 'Закрыть' }).click();

    for (const theme of ['light', 'dark']) {
      await pageA.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      for (const height of [768, 900]) {
        await pageA.setViewportSize({ width: 1440, height });
        await pageA.waitForTimeout(120);
        await pageA.screenshot({
          path: path.join(screenshotDir, 'workspace-' + theme + '-1440x' + height + '.png'),
          fullPage: false
        });
        await assertNoViewportOverflow(pageA, 'workspace-' + theme + '-1440x' + height);
      }
    }

    console.log('Two-account DM call, three-person group mesh call, voice-channel join/leave/camera, channel dialogs, settings themes, dock, and workspace screenshot checks passed. Screenshots: ' + screenshotDir);
    await contextA.close();
    await contextB.close();
    await contextC.close();
  } finally {
    await browser?.close();
    await apiA.dispose();
    await apiB.dispose();
    await apiC.dispose();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
