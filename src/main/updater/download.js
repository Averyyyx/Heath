'use strict';

function createUpdateDownloader({
  app,
  brand,
  fs,
  path,
  crypto,
  fetch,
  Readable,
  Transform,
  pipeline,
  isSkipUpdateRequested,
  sendUpdateStatus
}) {
  let activeUpdateController = null;

  function requireHttpsUrl(value, label) {
    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      throw new Error(`Некорректная ссылка на ${label}.`);
    }
    const releasePrefix = `/${brand.repo.owner}/${brand.repo.name}/releases/download/`;
    const segments = parsed.pathname.startsWith(releasePrefix)
      ? parsed.pathname.slice(releasePrefix.length).split('/')
      : [];
    let decodedSegments = [];
    try {
      decodedSegments = segments.map((segment) => decodeURIComponent(segment));
    } catch {}
    const safePath = decodedSegments.length === 2 &&
      decodedSegments.every((segment) => segment && segment !== '.' && segment !== '..' && !segment.includes('/') && !segment.includes('\\\\') && ![...segment].some((character) => character.charCodeAt(0) < 32));
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'github.com' ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      parsed.hash ||
      !safePath
    ) {
      throw new Error(`Ссылка на ${label} должна вести на конкретный файл HTTPS GitHub Releases этого проекта.`);
    }
    return parsed.href;
  }

  async function readExpectedSha256(release, asset) {
    if (typeof asset.digest === 'string' && /^sha256:[a-f0-9]{64}$/i.test(asset.digest)) {
      return asset.digest.slice(7).toLowerCase();
    }
    const checksum = (release.assets || []).find((item) => item.name === `${asset.name}.sha256`);
    if (!checksum?.browser_download_url) return null;
    const response = await fetch(requireHttpsUrl(checksum.browser_download_url, 'контрольной суммы'), {
      headers: { 'User-Agent': brand.userAgent },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;
    const body = await response.text();
    if (body.length > 4096) return null;
    const match = body.trim().match(/^([a-f0-9]{64})(?:\s+\*?[^\r\n]+)?$/i);
    return match ? match[1].toLowerCase() : null;
  }

  async function downloadAndVerifyUpdate(asset, expectedHash, version) {
    if (!Number.isSafeInteger(asset.size) || asset.size <= 1024) {
      throw new Error('В релизе указан некорректный размер установщика.');
    }
    if (typeof expectedHash !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
      throw new Error('Для установщика не задана корректная контрольная сумма SHA-256.');
    }
    if (typeof version !== 'string' || !/^\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?(?:\\+[0-9A-Za-z.-]+)?$/.test(version)) {
      throw new Error('Некорректная версия обновления.');
    }
    const downloadUrl = requireHttpsUrl(asset.browser_download_url, 'установщика');
    const updatesDirectory = path.join(app.getPath('userData'), 'updates');
    fs.mkdirSync(updatesDirectory, { recursive: true });
    const safeVersion = String(version).replace(/[^a-zA-Z0-9.-]/g, '_');
    if (!safeVersion) throw new Error('Некорректная версия обновления.');
    const installerPath = path.join(updatesDirectory, `Hearth-${safeVersion}-Setup.exe`);

    if (isSkipUpdateRequested()) {
      sendUpdateStatus('skipped', 'Запуск продолжается без обновления.', version);
      return null;
    }

    try {
      const stat = await fs.promises.stat(installerPath);
      if (stat.isFile() && stat.size === asset.size) {
        const hash = crypto.createHash('sha256');
        for await (const chunk of fs.createReadStream(installerPath)) hash.update(chunk);
        if (hash.digest('hex') === expectedHash) {
          sendUpdateStatus('downloaded', `Установщик Hearth ${version} уже загружен и проверен.`, version, 100);
          return installerPath;
        }
      }
    } catch {}
    await fs.promises.unlink(installerPath).catch(() => {});

    activeUpdateController = new AbortController();
    try {
      const response = await fetch(downloadUrl, {
        headers: { 'User-Agent': brand.userAgent },
        signal: AbortSignal.any([activeUpdateController.signal, AbortSignal.timeout(20 * 60 * 1000)])
      });
      if (!response.ok || !response.body) {
        throw new Error(`Не удалось скачать обновление (HTTP ${response.status}).`);
      }

      const responseLength = Number(response.headers?.get?.('content-length'));
      if (Number.isSafeInteger(responseLength) && responseLength > 0 && responseLength !== asset.size) {
        throw new Error('Размер ответа сервера не совпадает с размером установщика в релизе.');
      }

      let received = 0;
      let lastPercent = -1;
      const hash = crypto.createHash('sha256');
      const meter = new Transform({
        transform(chunk, _encoding, callback) {
          received += chunk.length;
          if (received > asset.size) {
            callback(new Error('Сервер передал больше данных, чем заявлено для установщика.'));
            return;
          }
          hash.update(chunk);
          const percent = Math.floor(received / asset.size * 100);
          if (percent !== lastPercent) {
            lastPercent = percent;
            sendUpdateStatus('downloading', `Скачиваем обновление… ${percent}%`, version, percent);
          }
          callback(null, chunk);
        }
      });

      await pipeline(
        Readable.fromWeb(response.body),
        meter,
        fs.createWriteStream(installerPath, { flags: 'wx' })
      );
      const actualHash = hash.digest('hex');
      const stat = await fs.promises.stat(installerPath);
      if (stat.size !== asset.size) {
        throw new Error('Размер скачанного установщика не совпадает с опубликованным.');
      }
      if (actualHash !== expectedHash) {
        throw new Error('Контрольная сумма установщика не совпала. Файл удалён из соображений безопасности.');
      }
      sendUpdateStatus('downloaded', `Обновление ${version} скачано и проверено.`, version, 100);
      return installerPath;
    } catch (error) {
      await fs.promises.unlink(installerPath).catch(() => {});
      if (isSkipUpdateRequested() || error.name === 'AbortError') {
        sendUpdateStatus('skipped', 'Запуск продолжается без обновления.', version);
        return null;
      }
      throw error;
    } finally {
      activeUpdateController = null;
    }
  }

  function abortDownload() {
    activeUpdateController?.abort();
  }

  return { readExpectedSha256, downloadAndVerifyUpdate, abortDownload };
}

module.exports = { createUpdateDownloader };
