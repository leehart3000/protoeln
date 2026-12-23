// Where files (such as images in entries) are kept: an object store, reached through the S3
// interface (see s3.ts), which Cloudflare R2, Amazon S3 and MinIO all offer. Others, such as
// Google Cloud Storage, can be added by implementing this interface. Each file is kept under a
// key made from its SHA-256, so a file is kept once however many entries show it, and is never
// changed.

export interface StoredFile {
  // Read only as fast as it's wanted, so a large file is never held whole in memory; cancel it
  // if it won't be read to the end
  body: ReadableStream<Uint8Array>
  // How many bytes the body gives, or null if the store didn't say
  size: number | null
  contentType: string
}

export interface FileStore {
  // Keeps the bytes under `key`
  put(key: string, body: Uint8Array<ArrayBuffer>, contentType: string): Promise<void>
  // What's kept under `key`, as a stream, or null if there is nothing
  get(key: string): Promise<StoredFile | null>
  // Whether anything is kept under `key`
  has(key: string): Promise<boolean>
}

// Where a file with this SHA-256 (in hex) is kept
export function fileKey(sha256: string) {
  return `files/sha256/${sha256}`
}

// Keeps files in memory, for tests and for running locally without an object store
export function memoryStore(): FileStore {
  const files = new Map<string, { bytes: Uint8Array<ArrayBuffer>; contentType: string }>()
  return {
    async put(key, bytes, contentType) {
      files.set(key, { bytes, contentType })
    },
    async get(key) {
      const file = files.get(key)
      if (file === undefined) return null
      const { bytes, contentType } = file
      return { body: new Blob([bytes]).stream(), size: bytes.byteLength, contentType }
    },
    async has(key) {
      return files.has(key)
    },
  }
}
