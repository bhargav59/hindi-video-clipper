import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { ENV } from "./_core/env";

type StorageConfig = {
  client: S3Client;
  bucket: string;
};

let client: S3Client | null = null;

function getStorageConfig(): StorageConfig {
  if (!ENV.r2Endpoint || !ENV.r2Bucket || !ENV.r2AccessKeyId || !ENV.r2SecretAccessKey) {
    throw new Error(
      "R2 storage is not configured; set R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY"
    );
  }

  client ??= new S3Client({
    region: "auto",
    endpoint: ENV.r2Endpoint,
    credentials: {
      accessKeyId: ENV.r2AccessKeyId,
      secretAccessKey: ENV.r2SecretAccessKey,
    },
  });

  return { client, bucket: ENV.r2Bucket };
}

function normalizeKey(key: string): string {
  const segments = key.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some(segment => segment === "." || segment === "..")) {
    throw new Error("Invalid storage object key");
  }
  return segments.join("/");
}

export async function createUploadUrl(
  key: string,
  contentType: string,
  expiresIn = 600
): Promise<string> {
  const { client: s3, bucket } = getStorageConfig();
  return getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: bucket,
      Key: normalizeKey(key),
      ContentType: contentType,
    }),
    { expiresIn }
  );
}

export async function createDownloadUrl(
  key: string,
  expiresIn = 3600
): Promise<string> {
  const { client: s3, bucket } = getStorageConfig();
  return getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: bucket, Key: normalizeKey(key) }),
    { expiresIn }
  );
}

export async function getObjectMetadata(key: string): Promise<{
  contentLength: number;
  contentType: string | undefined;
}> {
  const { client: s3, bucket } = getStorageConfig();
  const result = await s3.send(
    new HeadObjectCommand({ Bucket: bucket, Key: normalizeKey(key) })
  );
  if (typeof result.ContentLength !== "number") {
    throw new Error("Stored object is missing its content length");
  }
  return {
    contentLength: result.ContentLength,
    contentType: result.ContentType,
  };
}

export async function downloadObjectToFile(key: string, filePath: string): Promise<void> {
  const { client: s3, bucket } = getStorageConfig();
  const result = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: normalizeKey(key) })
  );
  if (!(result.Body instanceof Readable)) {
    throw new Error("Storage returned a non-streaming object body");
  }
  await pipeline(result.Body, createWriteStream(filePath));
}

export async function uploadFile(
  key: string,
  filePath: string,
  contentType: string
): Promise<void> {
  const { client: s3, bucket } = getStorageConfig();
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: normalizeKey(key),
      Body: createReadStream(filePath),
      ContentLength: (await stat(filePath)).size,
      ContentType: contentType,
    })
  );
}

export async function deleteObject(key: string): Promise<void> {
  const { client: s3, bucket } = getStorageConfig();
  await s3.send(
    new DeleteObjectCommand({ Bucket: bucket, Key: normalizeKey(key) })
  );
}

export async function copyObject(sourceKey: string, destinationKey: string): Promise<void> {
  const { client: s3, bucket } = getStorageConfig();
  const source = normalizeKey(sourceKey);
  const destination = normalizeKey(destinationKey);
  const copySource = `${encodeURIComponent(bucket)}/${source
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  await s3.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: destination,
      CopySource: copySource,
    })
  );
}

export async function storagePut(
  key: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream"
): Promise<{ key: string; url: string }> {
  const { client: s3, bucket } = getStorageConfig();
  const objectKey = normalizeKey(key);
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: typeof data === "string" ? Buffer.from(data) : data,
      ContentType: contentType,
    })
  );
  return { key: objectKey, url: await createDownloadUrl(objectKey) };
}

export async function storageGet(key: string): Promise<{ key: string; url: string }> {
  const objectKey = normalizeKey(key);
  return { key: objectKey, url: await createDownloadUrl(objectKey) };
}
