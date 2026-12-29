import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";

export type StoredFile = {
  key: string;
  url: string;
};

export interface StorageDriver {
  put(key: string, buffer: Buffer, contentType: string): Promise<StoredFile>;
  delete(key: string): Promise<void>;
}

class LocalStorageDriver implements StorageDriver {
  private readonly root = path.join(process.cwd(), "public", "uploads");

  async put(key: string, buffer: Buffer, _contentType: string) {
    const filePath = this.resolve(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, buffer);
    return { key, url: `/uploads/${key}` };
  }

  async delete(key: string) {
    try {
      await fs.unlink(this.resolve(key));
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: string }).code === "ENOENT"
      ) {
        return;
      }
      throw error;
    }
  }

  private resolve(key: string) {
    const filePath = path.resolve(this.root, key);
    if (!filePath.startsWith(path.resolve(this.root) + path.sep)) {
      throw new Error("Invalid storage key");
    }
    return filePath;
  }
}

function getCloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret };
}

class CloudinaryStorageDriver implements StorageDriver {
  constructor(
    private readonly config: {
      cloudName: string;
      apiKey: string;
      apiSecret: string;
    },
  ) {
    cloudinary.config({
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      api_secret: config.apiSecret,
      secure: true,
    });
  }

  async put(key: string, buffer: Buffer, contentType: string) {
    const dataUri = `data:${contentType};base64,${buffer.toString("base64")}`;
    const publicId = key.replace(/\.[^.]+$/, "");
    const result = await cloudinary.uploader.upload(dataUri, {
      public_id: publicId,
      resource_type: "image",
      overwrite: true,
    });
    return { key, url: result.secure_url };
  }

  async delete(key: string) {
    const publicId = key.replace(/\.[^.]+$/, "");
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    } catch {
      // Best effort; deleting an already-missing asset should not fail the caller.
    }
  }
}

export function getStorageDriver(): StorageDriver {
  const cloudinaryConfig = getCloudinaryConfig();
  if (cloudinaryConfig) {
    return new CloudinaryStorageDriver(cloudinaryConfig);
  }
  return new LocalStorageDriver();
}

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024;

export async function saveProductImage(input: {
  merchantId: string;
  base64: string;
  mimeType: string;
}): Promise<StoredFile> {
  const extension = MIME_EXTENSIONS[input.mimeType.toLowerCase()];
  if (!extension) {
    throw new Error(
      "Format gambar tidak didukung (gunakan JPG, PNG, atau WEBP)",
    );
  }

  const rawBase64 = input.base64.includes(",")
    ? input.base64.slice(input.base64.indexOf(",") + 1)
    : input.base64;
  const buffer = Buffer.from(rawBase64, "base64");

  if (buffer.length === 0) {
    throw new Error("Gambar kosong");
  }
  if (buffer.length > MAX_PRODUCT_IMAGE_BYTES) {
    throw new Error("Ukuran gambar maksimal 2MB");
  }

  const key = `product-images/${input.merchantId}/${crypto.randomUUID()}.${extension}`;
  const driver = getStorageDriver();
  return driver.put(key, buffer, input.mimeType);
}

export const MAX_BILLING_PROOF_BYTES = 4 * 1024 * 1024;

const PROOF_MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export async function saveBillingProof(input: {
  merchantId: string;
  base64: string;
  mimeType: string;
}): Promise<StoredFile> {
  const extension = PROOF_MIME_EXTENSIONS[input.mimeType.toLowerCase()];
  if (!extension) {
    throw new Error("Format bukti tidak didukung (JPG, PNG, WEBP, atau PDF)");
  }

  const rawBase64 = input.base64.includes(",")
    ? input.base64.slice(input.base64.indexOf(",") + 1)
    : input.base64;
  const buffer = Buffer.from(rawBase64, "base64");

  if (buffer.length === 0) {
    throw new Error("File bukti kosong");
  }
  if (buffer.length > MAX_BILLING_PROOF_BYTES) {
    throw new Error("Ukuran bukti maksimal 4MB");
  }

  const key = `billing-proofs/${input.merchantId}/${crypto.randomUUID()}.${extension}`;
  const driver = getStorageDriver();
  return driver.put(key, buffer, input.mimeType);
}
