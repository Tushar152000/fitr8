import {
  CreateBucketCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { InjectEnv, isDeployed, type Env } from "../../config/config.module.js";

/**
 * Photo types the AI can read (Claude, OpenAI and Gemini all take these; HEIC is not accepted by
 * Claude or OpenAI, so it is refused at upload — the apps send JPEG).
 */
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const READABLE_IMAGE_TYPES = new Set<string>(ALLOWED_IMAGE_TYPES);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Private object storage (S3, R2 or MinIO). Clients upload/download with short-lived signed URLs. */
@Injectable()
export class StorageService implements OnApplicationBootstrap {
  private readonly logger = new Logger(StorageService.name);
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(@InjectEnv() private readonly env: Env) {
    this.bucket = env.S3_BUCKET;
    this.s3 = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      // The SDK's default CRC32 checksums are AWS-only: R2 (and GCS) reject them, and they end up in signed URLs.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
  }

  /** Local MinIO starts empty: create the bucket when not deployed so `pnpm dev` just works. */
  async onApplicationBootstrap() {
    if (isDeployed(this.env) || !this.env.S3_ENDPOINT) return;
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      await this.s3
        .send(new CreateBucketCommand({ Bucket: this.bucket }))
        .then(() => this.logger.log(`Created bucket ${this.bucket}`))
        .catch((err: Error) => this.logger.warn(`Storage not reachable: ${err.message}`));
    }
  }

  /** Private per-user key, e.g. meals/<userId>/<uuid>.jpg */
  mealPhotoKey(userId: string, contentType: string): string {
    const ext = contentType.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
    return `meals/${userId}/${randomUUID()}.${ext}`;
  }

  /** Private profile photo key, e.g. avatars/<userId>/<uuid>.jpg (a new key per upload). */
  avatarKey(userId: string, contentType: string): string {
    const ext = contentType.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
    return `avatars/${userId}/${randomUUID()}.${ext}`;
  }

  /**
   * Deletes every photo a user uploaded (meals/<userId>/… and avatars/<userId>/…), page by page,
   * 1,000 keys per request. Returns how many objects were removed.
   */
  async deleteUserPhotos(userId: string): Promise<number> {
    let removed = 0;
    for (const prefix of [`meals/${userId}/`, `avatars/${userId}/`])
      removed += await this.deletePrefix(prefix);
    return removed;
  }

  private async deletePrefix(prefix: string): Promise<number> {
    let removed = 0;
    let token: string | undefined;
    do {
      const page = await this.s3.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (keys.length) {
        // Quiet mode doesn't throw for objects it couldn't delete: it lists them in `Errors`.
        const result = await this.s3.send(
          new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys, Quiet: true } }),
        );
        const failed = result.Errors ?? [];
        if (failed.length) {
          const first = failed[0];
          throw new Error(
            `${failed.length} of ${keys.length} objects under ${prefix} not deleted (${first?.Code ?? "error"}: ${first?.Message ?? "unknown"})`,
          );
        }
        removed += keys.length;
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return removed;
  }

  /** Public blog image key: blog/<uuid>.<ext>. The file name (after "blog/") is its public URL path. */
  blogMediaKey(contentType: string): string {
    const ext = contentType.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
    return `blog/${randomUUID()}.${ext}`;
  }

  /** An object's bytes as a stream (blog images, served through the API). Null when it doesn't exist. */
  async getObject(key: string) {
    try {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!res.Body) return null;
      return {
        body: res.Body as NodeJS.ReadableStream,
        contentType: res.ContentType?.split(";")[0] ?? "application/octet-stream",
        contentLength: res.ContentLength,
        etag: res.ETag,
      };
    } catch (err) {
      const name = (err as { name?: string }).name;
      if (name === "NoSuchKey" || name === "NotFound") return null;
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** The client PUTs the (compressed) image straight to storage with this URL. */
  presignUpload(key: string, contentType: string, expiresIn = 300) {
    return getSignedUrl(
      this.s3,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      {
        expiresIn,
      },
    );
  }

  /**
   * Read URL for the UI, valid for at least `expiresIn` seconds. Signed as of the start of the
   * current hour (and valid one hour longer), so the same photo keeps the same URL for an hour:
   * the app's and browser's image caches hit and API responses keep the same ETag (304), instead
   * of every /dashboard or /me re-downloading every photo.
   */
  presignRead(key: string, expiresIn = 600) {
    const hour = 3_600_000;
    const signingDate = new Date(Math.floor(Date.now() / hour) * hour);
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: expiresIn + 3600,
      signingDate,
    });
  }

  /** Signed read URL, or null if signing fails (a missing photo must never break a screen). */
  async presignReadOrNull(
    key: string | null | undefined,
    expiresIn = 3600,
  ): Promise<string | null> {
    if (!key) return null;
    return this.presignRead(key, expiresIn).catch(() => null);
  }

  /**
   * The object's bytes, for sending an image to the model inline. We read from storage ourselves so the
   * AI provider never needs network access to our bucket (local MinIO works too).
   */
  async getImage(key: string): Promise<{ data: Buffer; mediaType: string }> {
    const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    const body = res.Body as (NodeJS.ReadableStream & { destroy?: () => void }) | undefined;
    const fail = (message: string): never => {
      body?.destroy?.();
      throw new Error(message);
    };
    const mediaType = res.ContentType?.split(";")[0] || "image/jpeg";
    if (!READABLE_IMAGE_TYPES.has(mediaType)) fail(`Stored photo has unexpected type ${mediaType}`);
    // The upload URL can't cap the size, so check before reading: never buffer a huge object.
    if ((res.ContentLength ?? 0) > MAX_IMAGE_BYTES) fail("Photo is larger than 10 MB");
    if (!body) return fail("Stored photo is empty");
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_IMAGE_BYTES) fail("Photo is larger than 10 MB");
      chunks.push(Buffer.from(chunk));
    }
    return { data: Buffer.concat(chunks), mediaType };
  }
}
