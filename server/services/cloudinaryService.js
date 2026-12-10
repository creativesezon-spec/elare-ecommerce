import crypto from 'node:crypto';
import { env } from '../config/env.js';

function signCloudinaryParams(params, apiSecret) {
  const serialized = Object.keys(params)
    .sort()
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto
    .createHash('sha1')
    .update(`${serialized}${apiSecret}`)
    .digest('hex');
}

export function isCloudinaryConfigured() {
  return Boolean(
    env.cloudinary?.cloudName &&
      env.cloudinary?.apiKey &&
      env.cloudinary?.apiSecret
  );
}

export function extractCloudinaryPublicId(imageUrl) {
  const raw = String(imageUrl || '').trim();
  const match = /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-zA-Z0-9]+)?(?:\?.*)?$/.exec(
    raw
  );
  return match ? match[1] : null;
}

function createCloudinaryConfigError(actionLabel) {
  const err = new Error(
    `Cloudinary media storage is not configured for ${actionLabel}. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET on the server.`
  );
  err.statusCode = 503;
  err.code = 'CLOUDINARY_NOT_CONFIGURED';
  err.expose = true;
  return err;
}

function createCloudinaryUpstreamError(message) {
  const err = new Error(message);
  err.statusCode = 502;
  err.code = 'CLOUDINARY_UPSTREAM_ERROR';
  err.expose = true;
  return err;
}

export async function uploadImageToCloudinary({
  dataUrl,
  folder = 'uploads',
  publicIdStem = 'asset',
}) {
  if (!isCloudinaryConfigured()) {
    throw createCloudinaryConfigError('uploading new images');
  }

  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const cloudFolder = `elare/${folder}`;
  const publicId = `${publicIdStem}-${Date.now().toString(36)}`;

  const signable = {
    folder: cloudFolder,
    public_id: publicId,
    timestamp,
  };
  const signature = signCloudinaryParams(signable, apiSecret);

  const form = new FormData();
  form.append('file', dataUrl);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', cloudFolder);
  form.append('public_id', publicId);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cloudName
  )}/image/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const payload = await res.json().catch(() => ({}));

  if (!res.ok || !payload.secure_url) {
    const errMsg = payload?.error?.message || `HTTP ${res.status}`;
    throw createCloudinaryUpstreamError(`Cloudinary upload failed: ${errMsg}`);
  }

  return {
    url: payload.secure_url,
    publicId: payload.public_id,
    bytes: Number(payload.bytes || 0),
    format: payload.format || '',
  };
}

export async function deleteImageFromCloudinary(imageUrl) {
  if (!isCloudinaryConfigured()) {
    throw createCloudinaryConfigError('deleting Cloudinary-hosted images');
  }

  const publicId = extractCloudinaryPublicId(imageUrl);
  if (!publicId) {
    return { result: 'skipped_non_cloudinary' };
  }

  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  const timestamp = Math.floor(Date.now() / 1000);
  const signable = { public_id: publicId, timestamp };
  const signature = signCloudinaryParams(signable, apiSecret);

  const form = new FormData();
  form.append('public_id', publicId);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cloudName
  )}/image/destroy`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const payload = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errMsg = payload?.error?.message || `HTTP ${res.status}`;
    throw createCloudinaryUpstreamError(`Cloudinary deletion failed: ${errMsg}`);
  }

  return payload;
}
